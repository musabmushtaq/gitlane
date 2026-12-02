// Settings popover in the top bar: theme, date style, scan folders and the app version.

import { repoName } from "./repos.js";

const THEME_LABELS = [["system", "System"], ["light", "Light"], ["dark", "Dark"]];
const DATE_LABELS = [["relative", "Relative"], ["absolute", "Date"]];

// Builds the settings popover and wires it to the button.
// `getState` supplies the state; the callbacks apply a change; `getVersion` resolves to the app version.
export function createSettings({ button, menu, getState, onSetting, onAddScanFolder, onRemoveScanFolder, getVersion }) {
  let returnFocus = null;

  // Tells whether the popover is open.
  function isOpen() {
    return !menu.hidden;
  }

  // Builds one labelled group of radio buttons that changes a setting.
  function choiceGroup(title, key, options) {
    const group = document.createElement("div");
    group.className = "settings-group";
    group.setAttribute("role", "radiogroup");
    const label = document.createElement("div");
    label.className = "menu-heading";
    label.id = `settings-${key}`;
    label.textContent = title;
    group.setAttribute("aria-labelledby", label.id);
    const row = document.createElement("div");
    row.className = "segmented";
    const current = getState().settings[key];
    for (const [value, text] of options) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "segment";
      b.textContent = text;
      b.setAttribute("role", "radio");
      b.setAttribute("aria-checked", value === current ? "true" : "false");
      b.tabIndex = value === current ? 0 : -1;
      b.addEventListener("click", () => { onSetting(key, value); render(); menu.querySelector(`#settings-${key} + .segmented [aria-checked="true"]`)?.focus(); });
      b.addEventListener("keydown", (e) => {
        if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
        e.preventDefault();
        const i = options.findIndex(([v]) => v === value);
        const next = options[(i + (e.key === "ArrowRight" ? 1 : options.length - 1)) % options.length][0];
        onSetting(key, next);
        render();
        menu.querySelector(`#settings-${key} + .segmented [aria-checked="true"]`)?.focus();
      });
      row.append(b);
    }
    group.append(label, row);
    return group;
  }

  // Builds the list of scan folders with remove buttons and an add button.
  function scanGroup() {
    const group = document.createElement("div");
    group.className = "settings-group";
    const label = document.createElement("div");
    label.className = "menu-heading";
    label.textContent = "Scan folders";
    group.append(label);
    const folders = getState().scanFolders;
    if (!folders.length) {
      const note = document.createElement("div");
      note.className = "menu-note";
      note.textContent = "None yet. Repositories in a scan folder show up in the switcher.";
      group.append(note);
    }
    for (const path of folders) {
      const item = document.createElement("div");
      item.className = "settings-folder";
      const name = document.createElement("span");
      name.className = "menu-item-detail";
      name.textContent = path;
      name.title = path;
      const x = document.createElement("button");
      x.type = "button";
      x.className = "folder-remove";
      x.textContent = "×";
      x.title = "Remove scan folder";
      x.setAttribute("aria-label", `Remove scan folder ${repoName(path)}`);
      x.addEventListener("click", () => { onRemoveScanFolder(path); render(); menu.querySelector(".add-folder")?.focus(); });
      item.append(name, x);
      group.append(item);
    }
    const add = document.createElement("button");
    add.type = "button";
    add.className = "text-button add-folder";
    add.textContent = "Add scan folder…";
    add.addEventListener("click", async () => {
      await onAddScanFolder();
      if (isOpen()) { render(); menu.querySelector(".add-folder")?.focus(); }
    });
    group.append(add);
    return group;
  }

  // Redraws the popover from the current state.
  function render() {
    const version = document.createElement("div");
    version.className = "settings-version";
    version.textContent = "gitlane";
    getVersion().then((v) => { if (v) version.textContent = `gitlane ${v}`; }).catch(() => {});
    menu.replaceChildren(
      choiceGroup("Theme", "theme", THEME_LABELS),
      choiceGroup("Dates", "dates", DATE_LABELS),
      scanGroup(),
      version,
    );
  }

  // Opens the popover and focuses its first control.
  function open() {
    if (isOpen()) return;
    returnFocus = document.activeElement;
    render();
    menu.hidden = false;
    button.setAttribute("aria-expanded", "true");
    menu.querySelector('[aria-checked="true"]')?.focus();
  }

  // Closes the popover and returns focus to where it was.
  function close({ restoreFocus = true } = {}) {
    if (!isOpen()) return;
    menu.hidden = true;
    button.setAttribute("aria-expanded", "false");
    if (restoreFocus) (returnFocus && document.contains(returnFocus) ? returnFocus : button).focus();
  }

  button.addEventListener("click", () => (isOpen() ? close() : open()));
  menu.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); }
  });
  document.addEventListener("mousedown", (e) => {
    if (isOpen() && !menu.contains(e.target) && !button.contains(e.target)) close({ restoreFocus: false });
  });

  return { open, close, isOpen };
}
