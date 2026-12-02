// Entry point: app state, repository loading, the virtual commit list, filtering and keyboard shortcuts.

import * as api from "./api.js";
import { parseLog } from "./parser.js";
import { computeLayout } from "./layout.js";
import {
  ROW_HEIGHT, absoluteTime, laneColumnWidth, matchesFilter, refPills, relativeTime, rowSvg, shortDate, trackCss, visibleRange,
} from "./render.js";
import {
  addRecent, addScanFolder, createSwitcher, emptyState, normalizeState, pathKey, removeRecent, removeScanFolder,
  repoName, setSetting,
} from "./repos.js";
import { createSettings } from "./settings.js";
import { createDetails } from "./details.js";

const $ = (id) => document.getElementById(id);
const graph = $("graph");
const spacer = $("graph-spacer");
const statusBox = $("status");
const filterInput = $("filter");
const filterCount = $("filter-count");
const refreshButton = $("refresh");
const repoLabel = $("repo-name");

const app = {
  state: emptyState(),
  repo: null,
  commits: [],
  rows: [],
  laneCount: 1,
  byHash: new Map(),
  view: [],
  positions: new Int32Array(0),
  selected: -1,
  loadToken: 0,
  now: 0,
};

const rendered = new Map();
let frame = 0;
let traced = -1;
const traceStyle = document.head.appendChild(document.createElement("style"));

const switcher = createSwitcher({
  button: $("repo-button"),
  menu: $("repo-menu"),
  getState: () => app.state,
  scan: (root) => api.scanRepos(root),
  pickFolder: (title) => api.pickFolder(title),
  onOpen: (path) => openRepo(path),
  onRemoveRecent: (path) => updateState(removeRecent(app.state, path)),
  onAddScanFolder: (path) => updateState(addScanFolder(app.state, path)),
});

const settings = createSettings({
  button: $("settings-button"),
  menu: $("settings-menu"),
  getState: () => app.state,
  onSetting: (key, value) => {
    updateState(setSetting(app.state, key, value));
    applySettings();
  },
  onAddScanFolder: async () => {
    const path = await api.pickFolder("Add a folder to scan for repositories").catch(() => null);
    if (path) updateState(addScanFolder(app.state, path));
  },
  onRemoveScanFolder: (path) => updateState(removeScanFolder(app.state, path)),
  getVersion: () => api.appVersion(),
});

const details = createDetails({
  panel: $("details"),
  load: (hash) => api.commitDetails(app.repo, hash),
  onSelectParent: (hash) => selectHash(hash),
  onClose: () => graph.focus(),
});

// Replaces the app state and saves it in the background.
function updateState(next) {
  app.state = next;
  api.saveState(JSON.stringify(next)).catch((err) => console.warn("Could not save state:", api.errorText(err)));
}

// Applies the theme and date settings to the page, the window and the drawn rows.
function applySettings() {
  const { theme } = app.state.settings;
  if (theme === "system") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
  api.setWindowTheme(theme === "system" ? null : theme).catch((err) => console.warn("Could not set the window theme:", api.errorText(err)));
  clearRows();
  renderRows();
}

// Shows a message in place of the graph: the empty, loading and error states.
function showStatus({ title, message, hint, actions = [] }) {
  graph.hidden = true;
  details.close();
  const parts = [Object.assign(document.createElement("p"), { className: "status-title", textContent: title })];
  if (message) parts.push(Object.assign(document.createElement("p"), { className: "status-message mono", textContent: message }));
  if (hint) parts.push(Object.assign(document.createElement("p"), { className: "status-hint", textContent: hint }));
  if (actions.length) {
    const row = document.createElement("div");
    row.className = "status-actions";
    for (const { label, run } of actions) {
      const b = Object.assign(document.createElement("button"), { type: "button", className: "text-button", textContent: label });
      b.addEventListener("click", run);
      row.append(b);
    }
    parts.push(row);
  }
  statusBox.replaceChildren(...parts);
  statusBox.hidden = false;
}

// Shows the state for when no repository is chosen yet.
function showNoRepo() {
  showStatus({
    title: "Choose a repository to see its history",
    hint: "Open the switcher at the top left, or press Ctrl+O.",
    actions: [{ label: "Choose repository", run: () => switcher.open() }],
  });
}

// Shows a backend error, with a way to retry or pick another repository.
function showError(title, err) {
  const actions = [{ label: "Choose another repository", run: () => switcher.open() }];
  if (app.repo) actions.unshift({ label: "Try again", run: () => refresh() });
  showStatus({ title, message: api.errorText(err), actions });
}

// Sets the repository name in the top bar and the window title.
function setRepoLabel(path) {
  const name = path ? repoName(path) : "Choose repository";
  repoLabel.textContent = name;
  repoLabel.title = path ?? "";
  document.title = path ? `${name} · gitlane` : "gitlane";
}

// Enables or disables the controls that need an open repository.
function setRepoControls(enabled) {
  filterInput.disabled = !enabled;
  refreshButton.disabled = !enabled;
}

// Opens a repository by path, remembers it and loads its history.
async function openRepo(path) {
  const token = ++app.loadToken;
  showStatus({ title: "Opening repository…", message: path });
  let top;
  try {
    top = await api.repoOpen(path);
  } catch (err) {
    if (token !== app.loadToken) return;
    if (/not a git repository/i.test(api.errorText(err)) && app.state.recent.some((r) => pathKey(r.path) === pathKey(path))) {
      updateState(removeRecent(app.state, path));
    }
    app.repo = null;
    setRepoLabel(null);
    setRepoControls(false);
    showError("Could not open this folder", err);
    return;
  }
  if (token !== app.loadToken) return;
  updateState(addRecent(app.state, top, Date.now()));
  app.repo = top;
  setRepoLabel(top);
  filterInput.value = "";
  await loadHistory(token, { keep: false });
}

// Reloads the current repository, keeping the selection and scroll position when possible.
async function refresh() {
  if (!app.repo) return;
  const token = ++app.loadToken;
  refreshButton.classList.add("spinning");
  await loadHistory(token, { keep: true });
  refreshButton.classList.remove("spinning");
}

// Loads the log of the current repository, parses it, lays it out and draws it.
async function loadHistory(token, { keep }) {
  const selectedHash = keep ? app.commits[app.selected]?.hash : null;
  const scrollTop = keep ? graph.scrollTop : 0;
  if (!keep) showStatus({ title: "Loading history…", message: app.repo });
  let commits;
  let layout;
  try {
    const [log, remotes] = await Promise.all([
      api.gitLog(app.repo),
      api.gitRemotes(app.repo).catch(() => []),
    ]);
    if (token !== app.loadToken) return;
    commits = parseLog(log, { remotes });
    layout = computeLayout(commits, { colors: 8 });
  } catch (err) {
    if (token !== app.loadToken) return;
    setRepoControls(true);
    showError("Could not read the history", err);
    return;
  }
  const wasTracing = traced >= 0;
  trace(-1);
  app.commits = commits;
  app.rows = layout.rows;
  app.laneCount = layout.laneCount;
  app.byHash = new Map(commits.map((c, i) => [c.hash, i]));
  app.now = Date.now() / 1000;
  setRepoControls(true);
  if (!commits.length) {
    app.selected = -1;
    applyFilter();
    showStatus({ title: "This repository has no commits yet", message: app.repo });
    return;
  }
  statusBox.hidden = true;
  graph.hidden = false;
  sizeLanes();
  const kept = selectedHash ? app.byHash.get(selectedHash) : undefined;
  app.selected = kept ?? 0;
  applyFilter({ resetScroll: !keep });
  graph.scrollTop = scrollTop;
  select(app.selected, { scroll: !keep, reveal: false, highlight: keep && wasTracing && kept !== undefined });
  if (details.isOpen()) {
    details.reset();
    details.show(app.commits[app.selected]);
  }
  if (!keep) graph.focus();
}

// Recomputes the visible commits for the filter text and redraws the list.
function applyFilter({ resetScroll = true } = {}) {
  const query = filterInput.value.trim();
  const total = app.commits.length;
  app.view = [];
  app.positions = new Int32Array(total).fill(-1);
  for (let i = 0; i < total; i++) {
    if (!query || matchesFilter(app.commits[i], query)) {
      app.positions[i] = app.view.length;
      app.view.push(i);
    }
  }
  graph.classList.toggle("filtered", Boolean(query));
  filterCount.textContent = !total ? "" : query ? `${app.view.length} of ${total}` : `${total} commits`;
  spacer.style.height = `${app.view.length * ROW_HEIGHT}px`;
  clearRows();
  if (resetScroll) graph.scrollTop = 0;
  if (app.selected >= 0 && app.positions[app.selected] < 0 && app.view.length) select(app.view[0], { reveal: false });
  renderRows();
}

// Removes every drawn row.
function clearRows() {
  for (const el of rendered.values()) el.remove();
  rendered.clear();
}

// Builds the element for the row at a list position.
function buildRow(pos) {
  const index = app.view[pos];
  const commit = app.commits[index];
  const layoutRow = app.rows[index];
  const row = document.createElement("div");
  row.className = index === app.selected ? "row selected" : "row";
  row.id = `commit-${index}`;
  row.dataset.index = String(index);
  row.setAttribute("role", "option");
  row.setAttribute("aria-selected", index === app.selected ? "true" : "false");
  row.style.transform = `translateY(${pos * ROW_HEIGHT}px)`;

  const lanes = document.createElement("span");
  lanes.className = "cell-lanes";
  if (layoutRow) {
    lanes.innerHTML = rowSvg(layoutRow, app.laneCount, {
      merge: commit.parents.length > 1,
      head: commit.refs.some((r) => r.type === "head"),
    });
  }

  const message = document.createElement("span");
  message.className = "cell-message";
  const subject = document.createElement("span");
  subject.className = "subject";
  subject.textContent = commit.subject;
  message.append(subject);
  if (commit.refs.length) {
    const refs = document.createElement("span");
    refs.className = "refs";
    refs.innerHTML = refPills(commit.refs);
    message.append(refs);
  }

  const author = document.createElement("span");
  author.className = "cell-author";
  author.textContent = commit.author;
  author.title = commit.email ? `${commit.author} <${commit.email}>` : commit.author;

  const date = document.createElement("span");
  date.className = "cell-date";
  date.textContent = app.state.settings.dates === "absolute" ? shortDate(commit.timestamp) : relativeTime(commit.timestamp, app.now);
  date.title = absoluteTime(commit.timestamp);

  row.append(lanes, message, author, date);
  return row;
}

// Draws the rows inside the viewport plus a buffer and drops the rest.
function renderRows() {
  frame = 0;
  if (graph.hidden) return;
  const { start, end } = visibleRange(graph.scrollTop, graph.clientHeight, ROW_HEIGHT, app.view.length);
  for (const [pos, el] of rendered) {
    if (pos < start || pos >= end) {
      el.remove();
      rendered.delete(pos);
    }
  }
  const fragment = document.createDocumentFragment();
  for (let pos = start; pos < end; pos++) {
    if (rendered.has(pos)) continue;
    const el = buildRow(pos);
    rendered.set(pos, el);
    fragment.append(el);
  }
  spacer.append(fragment);
}

// Sets the lane column width for the current lane count and graph width.
function sizeLanes() {
  graph.style.setProperty("--lanes-width", `${laneColumnWidth(app.laneCount, graph.clientWidth)}px`);
}

// Schedules a redraw for the next animation frame.
function scheduleRender() {
  if (!frame) frame = requestAnimationFrame(renderRows);
}

// Highlights the track of the chosen commit's lane and dims the others; a negative index clears it.
function trace(index) {
  const track = index >= 0 ? app.rows[index]?.track ?? -1 : -1;
  if (track === traced) return;
  traced = track;
  traceStyle.textContent = track >= 0 ? trackCss(track) : "";
  graph.classList.toggle("tracing", track >= 0);
}

// Selects a commit by index, scrolls it into view and updates the open details panel.
// `highlight` brings the commit's lane forward; it is set when the user picks the commit.
function select(index, { scroll = true, reveal = true, highlight = false } = {}) {
  if (index < 0 || index >= app.commits.length) return;
  if (highlight) trace(index);
  const previous = app.selected;
  app.selected = index;
  for (const el of rendered.values()) {
    const on = Number(el.dataset.index) === index;
    el.classList.toggle("selected", on);
    el.setAttribute("aria-selected", on ? "true" : "false");
  }
  const pos = app.positions[index];
  if (pos >= 0) {
    graph.setAttribute("aria-activedescendant", `commit-${index}`);
    if (scroll) scrollToPosition(pos);
  } else {
    graph.removeAttribute("aria-activedescendant");
  }
  if (reveal && details.isOpen() && previous !== index) details.show(app.commits[index]);
}

// Scrolls the list just enough to show a position.
function scrollToPosition(pos) {
  const top = pos * ROW_HEIGHT;
  const bottom = top + ROW_HEIGHT;
  if (top < graph.scrollTop) graph.scrollTop = top;
  else if (bottom > graph.scrollTop + graph.clientHeight) graph.scrollTop = bottom - graph.clientHeight;
  renderRows();
}

// Moves the selection by a number of visible rows.
function moveSelection(step) {
  if (!app.view.length) return;
  const pos = app.positions[app.selected];
  const from = pos >= 0 ? pos : 0;
  const next = Math.max(0, Math.min(app.view.length - 1, from + step));
  select(app.view[next], { highlight: true });
}

// Selects a commit by hash, clearing the filter when it hides that commit.
function selectHash(hash) {
  const index = app.byHash.get(hash);
  if (index === undefined) return;
  if (app.positions[index] < 0) {
    filterInput.value = "";
    applyFilter({ resetScroll: false });
  }
  select(index, { highlight: true });
}

// Opens the details panel for the selected commit.
function openDetails() {
  const commit = app.commits[app.selected];
  if (commit) details.show(commit);
}

// Tells whether a key event target is a text field, where letter shortcuts must not fire.
function isTyping(target) {
  return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target?.isContentEditable;
}

// Handles the global keyboard shortcuts.
function onKeyDown(e) {
  const key = e.key;
  const ctrl = e.ctrlKey || e.metaKey;
  if (ctrl && !e.altKey && !e.shiftKey && key.toLowerCase() === "o") {
    e.preventDefault();
    switcher.open();
    return;
  }
  if ((ctrl && !e.altKey && !e.shiftKey && key.toLowerCase() === "r") || key === "F5") {
    e.preventDefault();
    refresh();
    return;
  }
  if (ctrl && !e.altKey && !e.shiftKey && key === ",") {
    e.preventDefault();
    if (switcher.isOpen()) switcher.close({ restoreFocus: false });
    settings.isOpen() ? settings.close() : settings.open();
    return;
  }
  if (switcher.isOpen()) {
    if (key === "Escape") { e.preventDefault(); switcher.close(); }
    return;
  }
  if (settings.isOpen()) return;
  if (ctrl || e.altKey) return;
  const typing = isTyping(e.target);
  const inFilter = e.target === filterInput;
  if (key === "Escape") {
    if (details.isOpen()) { e.preventDefault(); details.close(); }
    else if (traced >= 0 && !inFilter) { e.preventDefault(); trace(-1); }
    else if (inFilter) {
      e.preventDefault();
      if (filterInput.value) { filterInput.value = ""; applyFilter({ resetScroll: false }); select(app.selected); }
      else if (!graph.hidden) graph.focus();
    }
    return;
  }
  if (graph.hidden && !inFilter) return;
  if (typing && !inFilter) return;
  if (key === "/" && !typing) { e.preventDefault(); filterInput.focus(); filterInput.select(); return; }
  if (key === "ArrowDown" || (key === "j" && !typing)) { e.preventDefault(); moveSelection(1); return; }
  if (key === "ArrowUp" || (key === "k" && !typing)) { e.preventDefault(); moveSelection(-1); return; }
  if (key === "Enter" && (inFilter || e.target === graph || e.target === document.body)) {
    e.preventDefault();
    if (inFilter && app.view.length) graph.focus();
    openDetails();
    return;
  }
  if (typing) return;
  const page = Math.max(1, Math.floor(graph.clientHeight / ROW_HEIGHT) - 1);
  if (key === "PageDown") { e.preventDefault(); moveSelection(page); }
  else if (key === "PageUp") { e.preventDefault(); moveSelection(-page); }
  else if (key === "Home") { e.preventDefault(); moveSelection(-app.view.length); }
  else if (key === "End") { e.preventDefault(); moveSelection(app.view.length); }
}

// Wires the DOM events and restores the last repository.
async function start() {
  if (api.usingMock()) filterInput.placeholder = "Filter commits (mock data)";
  document.addEventListener("keydown", onKeyDown);
  graph.addEventListener("scroll", scheduleRender, { passive: true });
  new ResizeObserver(() => { sizeLanes(); scheduleRender(); }).observe(graph);
  spacer.addEventListener("click", (e) => {
    const row = e.target.closest(".row");
    if (!row) return;
    select(Number(row.dataset.index), { scroll: true, reveal: false, highlight: true });
    openDetails();
  });
  filterInput.addEventListener("input", () => {
    applyFilter();
    if (app.selected >= 0) select(app.selected, { reveal: false });
  });
  refreshButton.addEventListener("click", () => refresh());

  const text = await api.loadState().catch(() => "");
  app.state = normalizeState(text);
  applySettings();
  if (app.state.lastRepo) openRepo(app.state.lastRepo);
  else showNoRepo();
}

start();
