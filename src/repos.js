// Repository list state (recent repositories, scan folders) and the switcher dropdown in the top bar.

export const MAX_RECENT = 10;
export const THEMES = ["system", "light", "dark"];
export const DATE_STYLES = ["relative", "absolute"];

// Returns the default settings.
export function defaultSettings() {
  return { theme: "system", dates: "relative" };
}

// Returns a fresh app state.
export function emptyState() {
  return { version: 1, recent: [], scanFolders: [], lastRepo: null, settings: defaultSettings() };
}

// Returns valid settings from saved data, using the default for anything missing or unknown.
function normalizeSettings(raw) {
  const settings = defaultSettings();
  if (raw && typeof raw === "object") {
    if (THEMES.includes(raw.theme)) settings.theme = raw.theme;
    if (DATE_STYLES.includes(raw.dates)) settings.dates = raw.dates;
  }
  return settings;
}

// Returns a comparison key for a path: no trailing separator, case-insensitive.
export function pathKey(path) {
  return String(path ?? "").trim().replace(/[\\/]+$/, "").toLowerCase();
}

// Returns the last segment of a path, used as the repository's display name.
export function repoName(path) {
  const parts = String(path ?? "").replace(/[\\/]+$/, "").split(/[\\/]/);
  return parts[parts.length - 1] || String(path ?? "");
}

// Parses saved state JSON, falling back to a fresh state for "" or anything malformed.
export function normalizeState(text) {
  let raw;
  try { raw = JSON.parse(text); } catch { return emptyState(); }
  if (!raw || typeof raw !== "object" || raw.version !== 1) return emptyState();
  const recent = Array.isArray(raw.recent)
    ? raw.recent
      .filter((r) => r && typeof r.path === "string" && r.path)
      .map((r) => ({ path: r.path, openedAt: Number(r.openedAt) || 0 }))
      .sort((a, b) => b.openedAt - a.openedAt)
      .slice(0, MAX_RECENT)
    : [];
  const scanFolders = Array.isArray(raw.scanFolders) ? raw.scanFolders.filter((p) => typeof p === "string" && p) : [];
  const lastRepo = typeof raw.lastRepo === "string" && raw.lastRepo ? raw.lastRepo : null;
  return { version: 1, recent, scanFolders, lastRepo, settings: normalizeSettings(raw.settings) };
}

// Returns the state with one setting changed; unknown keys or values leave it unchanged.
export function setSetting(state, key, value) {
  const next = normalizeSettings({ ...state.settings, [key]: value });
  if (next[key] !== value) return state;
  return { ...state, settings: next };
}

// Returns the state without a scan folder.
export function removeScanFolder(state, path) {
  const key = pathKey(path);
  return { ...state, scanFolders: state.scanFolders.filter((p) => pathKey(p) !== key) };
}

// Returns the state with a repository moved to the top of the recent list and set as the last one opened.
export function addRecent(state, path, openedAt) {
  const key = pathKey(path);
  const recent = [{ path, openedAt }, ...state.recent.filter((r) => pathKey(r.path) !== key)].slice(0, MAX_RECENT);
  return { ...state, recent, lastRepo: path };
}

// Returns the state without a recent repository.
export function removeRecent(state, path) {
  const key = pathKey(path);
  const lastRepo = state.lastRepo && pathKey(state.lastRepo) === key ? null : state.lastRepo;
  return { ...state, recent: state.recent.filter((r) => pathKey(r.path) !== key), lastRepo };
}

// Returns the state with a scan folder added once.
export function addScanFolder(state, path) {
  const key = pathKey(path);
  if (!key || state.scanFolders.some((p) => pathKey(p) === key)) return state;
  return { ...state, scanFolders: [...state.scanFolders, path.trim()] };
}

// Tells whether text looks like an absolute path (drive, UNC or POSIX), so it can be opened directly.
export function looksLikePath(text) {
  return /^(?:[a-zA-Z]:[\\/]|\\\\|\/)/.test(String(text ?? "").trim());
}

// Returns the paths that match a search query by name or path.
export function filterPaths(paths, query) {
  const q = String(query ?? "").trim().toLowerCase();
  if (!q) return paths;
  return paths.filter((p) => p.toLowerCase().includes(q));
}

let menuIds = 0;

// Builds the switcher dropdown and wires its keyboard and mouse behavior.
// `getState` supplies the state; `scan` lists repositories in a folder; `pickFolder` shows the native
// folder picker (resolving to undefined when there is none); the callbacks act on the user's choice.
export function createSwitcher({ button, menu, getState, scan, pickFolder, onOpen, onRemoveRecent, onAddScanFolder }) {
  const search = document.createElement("input");
  search.type = "text";
  search.className = "menu-search";
  search.placeholder = "Search repositories";
  search.setAttribute("aria-label", "Search repositories");
  search.setAttribute("role", "combobox");
  search.setAttribute("aria-expanded", "true");
  search.setAttribute("autocomplete", "off");
  search.spellcheck = false;

  const list = document.createElement("div");
  list.className = "menu-list";
  list.setAttribute("role", "listbox");
  list.id = `repo-list-${++menuIds}`;
  search.setAttribute("aria-controls", list.id);

  const prompt = document.createElement("div");
  prompt.className = "menu-prompt";
  prompt.hidden = true;
  const promptLabel = document.createElement("label");
  promptLabel.className = "menu-prompt-label";
  const promptInput = document.createElement("input");
  promptInput.type = "text";
  promptInput.className = "menu-search";
  promptInput.spellcheck = false;
  promptInput.setAttribute("autocomplete", "off");
  promptInput.id = `repo-prompt-${menuIds}`;
  promptLabel.htmlFor = promptInput.id;
  const promptHint = document.createElement("p");
  promptHint.className = "menu-hint";
  promptHint.textContent = "Enter to confirm, Esc to go back";
  prompt.append(promptLabel, promptInput, promptHint);

  menu.replaceChildren(search, list, prompt);

  let items = [];
  let active = -1;
  let found = [];
  let scanning = false;
  let promptMode = null;
  let returnFocus = null;
  let navigated = false;
  let pendingEnter = false;

  // Tells whether the dropdown is open.
  function isOpen() {
    return !menu.hidden;
  }

  // Opens the dropdown, clears the search and refreshes the found list.
  function open() {
    if (isOpen()) { search.focus(); return; }
    returnFocus = document.activeElement;
    menu.hidden = false;
    button.setAttribute("aria-expanded", "true");
    closePrompt();
    search.value = "";
    navigated = false;
    pendingEnter = false;
    renderList();
    search.focus();
    refreshFound();
  }

  // Closes the dropdown and returns focus to where it was.
  function close({ restoreFocus = true } = {}) {
    if (!isOpen()) return;
    pendingEnter = false;
    menu.hidden = true;
    button.setAttribute("aria-expanded", "false");
    if (restoreFocus) (returnFocus && document.contains(returnFocus) ? returnFocus : button).focus();
  }

  // Rescans every scan folder and redraws the list when done.
  async function refreshFound() {
    const folders = getState().scanFolders;
    if (!folders.length) { found = []; renderList(); return; }
    scanning = true;
    renderList();
    const results = await Promise.all(folders.map((f) => scan(f).catch(() => [])));
    const seen = new Set();
    found = results.flat().filter((p) => {
      const k = pathKey(p);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    }).sort((a, b) => repoName(a).localeCompare(repoName(b)));
    scanning = false;
    if (!isOpen()) return;
    const keep = navigated ? items[active]?.key : null;
    renderList();
    if (keep) {
      const i = items.findIndex((item) => item.key === keep);
      if (i >= 0) setActive(i);
    }
    if (pendingEnter) {
      pendingEnter = false;
      if (items[active]?.kind === "repo") items[active].action();
    }
  }

  // Runs the active item. While a scan is running and the user has not picked an item, a
  // repository match may still arrive, so Enter waits for the scan instead of running an action.
  function enter() {
    if (scanning && !navigated && items[active]?.kind !== "repo") { pendingEnter = true; return; }
    items[active]?.action();
  }

  // Adds a section heading to the list.
  function heading(text) {
    const h = document.createElement("div");
    h.className = "menu-heading";
    h.setAttribute("role", "presentation");
    h.textContent = text;
    list.append(h);
  }

  // Adds one selectable item to the list.
  function addItem({ label, detail, action, removable, kind, key }) {
    const el = document.createElement("div");
    el.className = `menu-item ${kind}`;
    el.id = `${list.id}-${items.length}`;
    el.setAttribute("role", "option");
    const name = document.createElement("span");
    name.className = "menu-item-name";
    name.textContent = label;
    el.append(name);
    if (detail) {
      const sub = document.createElement("span");
      sub.className = "menu-item-detail";
      sub.textContent = detail;
      el.append(sub);
    }
    const item = { el, action, removable, kind, key: key ?? label };
    if (removable) {
      const x = document.createElement("button");
      x.type = "button";
      x.className = "menu-remove";
      x.tabIndex = -1;
      x.textContent = "×";
      x.title = "Remove from recent (Delete)";
      x.setAttribute("aria-label", `Remove ${label} from recent`);
      x.addEventListener("click", (e) => { e.stopPropagation(); removable(); });
      el.append(x);
    }
    const index = items.length;
    el.addEventListener("mousemove", () => { if (active !== index) { navigated = true; setActive(index); } });
    el.addEventListener("click", () => action());
    items.push(item);
    list.append(el);
  }

  // Redraws the recent, found and action sections for the current search.
  function renderList() {
    const query = search.value;
    const state = getState();
    const recentKeys = new Set(state.recent.map((r) => pathKey(r.path)));
    const recent = filterPaths(state.recent.map((r) => r.path), query);
    const others = filterPaths(found.filter((p) => !recentKeys.has(pathKey(p))), query);
    list.replaceChildren();
    items = [];
    if (recent.length) {
      heading("Recent");
      for (const path of recent) {
        addItem({ kind: "repo", key: pathKey(path), label: repoName(path), detail: path, action: () => choose(path), removable: () => remove(path) });
      }
    }
    if (others.length || scanning) {
      heading("Found");
      for (const path of others) addItem({ kind: "repo", key: pathKey(path), label: repoName(path), detail: path, action: () => choose(path) });
      if (scanning) {
        const note = document.createElement("div");
        note.className = "menu-note";
        note.textContent = "Scanning…";
        list.append(note);
      }
    }
    if (!recent.length && !others.length && !scanning) {
      const note = document.createElement("div");
      note.className = "menu-note";
      note.textContent = query ? "No matching repositories" : "No repositories yet";
      list.append(note);
    }
    const typed = search.value.trim().replace(/^"(.*)"$/, "$1");
    if (looksLikePath(typed)) {
      addItem({ kind: "repo", key: `typed:${pathKey(typed)}`, label: `Open ${typed}`, action: () => choose(typed) });
    }
    const sep = document.createElement("div");
    sep.className = "menu-sep";
    sep.setAttribute("role", "separator");
    list.append(sep);
    addItem({ kind: "action", label: "Open folder…", action: () => pick("open") });
    addItem({ kind: "action", label: "Add scan folder…", action: () => pick("scan") });
    setActive(items.length ? 0 : -1);
  }

  // Marks one item as active for keyboard navigation.
  function setActive(index) {
    items[active]?.el.classList.remove("active");
    items[active]?.el.setAttribute("aria-selected", "false");
    active = index;
    const item = items[active];
    if (item) {
      item.el.classList.add("active");
      item.el.setAttribute("aria-selected", "true");
      item.el.scrollIntoView({ block: "nearest" });
      search.setAttribute("aria-activedescendant", item.el.id);
    } else {
      search.removeAttribute("aria-activedescendant");
    }
  }

  // Opens a repository and closes the dropdown.
  function choose(path) {
    close({ restoreFocus: false });
    onOpen(path);
  }

  // Removes a recent entry and redraws the list.
  function remove(path) {
    onRemoveRecent(path);
    const keep = active;
    renderList();
    setActive(Math.min(keep, items.length - 1));
    search.focus();
  }

  // Asks for a folder with the native picker, or the inline path field when there is no picker.
  async function pick(mode) {
    let path;
    try {
      path = await pickFolder?.(mode === "open" ? "Open repository" : "Add a folder to scan for repositories");
    } catch (err) {
      console.warn("Folder picker failed:", err);
    }
    if (path === undefined) { openPrompt(mode); return; }
    if (!isOpen()) return;
    if (!path) { search.focus(); return; }
    await usePath(mode, path);
  }

  // Opens a chosen folder as a repository, or adds it as a scan folder and rescans.
  async function usePath(mode, path) {
    if (mode === "open") {
      choose(path);
      return;
    }
    onAddScanFolder(path);
    search.value = "";
    search.focus();
    await refreshFound();
  }

  // Shows the inline path field for "Open folder…" or "Add scan folder…".
  function openPrompt(mode) {
    promptMode = mode;
    promptLabel.textContent = mode === "open" ? "Repository folder" : "Folder to scan for repositories";
    promptInput.placeholder = mode === "open" ? "C:\\src\\my-repo" : "C:\\src";
    promptInput.value = "";
    search.hidden = true;
    list.hidden = true;
    prompt.hidden = false;
    promptInput.focus();
  }

  // Hides the inline path field and shows the list again.
  function closePrompt() {
    promptMode = null;
    prompt.hidden = true;
    search.hidden = false;
    list.hidden = false;
  }

  // Confirms the typed path in the inline field.
  async function confirmPrompt() {
    const path = promptInput.value.trim().replace(/^"(.*)"$/, "$1");
    if (!path) return;
    const mode = promptMode;
    closePrompt();
    await usePath(mode, path);
  }

  // Moves the active item by a step, wrapping around.
  function move(step) {
    if (!items.length) return;
    navigated = true;
    setActive((active + step + items.length) % items.length);
  }

  search.addEventListener("input", () => { navigated = false; pendingEnter = false; renderList(); });
  search.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); move(1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); move(-1); }
    else if (e.key === "Home" && e.ctrlKey) { e.preventDefault(); navigated = true; setActive(0); }
    else if (e.key === "End" && e.ctrlKey) { e.preventDefault(); navigated = true; setActive(items.length - 1); }
    else if (e.key === "Enter") { e.preventDefault(); enter(); }
    else if (e.key === "Delete" && !search.value && items[active]?.removable) { e.preventDefault(); items[active].removable(); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === "Tab") { close({ restoreFocus: false }); }
  });
  promptInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); confirmPrompt(); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closePrompt(); renderList(); search.focus(); }
    else if (e.key === "Tab") { close({ restoreFocus: false }); }
  });
  button.addEventListener("click", () => (isOpen() ? close() : open()));
  document.addEventListener("mousedown", (e) => {
    if (isOpen() && !menu.contains(e.target) && !button.contains(e.target)) close({ restoreFocus: false });
  });

  return { open, close, isOpen };
}
