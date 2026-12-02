// Commit details panel: opens on the right, shows the full message, people, dates and changed files.

import { errorText } from "./api.js";
import { absoluteTime, shortHash, statusLetter } from "./render.js";

const STATUS_NAMES = { A: "Added", M: "Modified", D: "Deleted", R: "Renamed", C: "Copied", T: "Type changed", U: "Unmerged" };

// Creates an element with a class and optional text.
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// Adds a label and value row to a definition list.
function field(list, label, value) {
  list.append(el("dt", "", label));
  const dd = el("dd");
  if (value instanceof Node) dd.append(value);
  else dd.textContent = value;
  list.append(dd);
  return dd;
}

// Formats a person as "Name <email>".
function person(name, email) {
  return email ? `${name} <${email}>` : name;
}

// Builds the details panel inside `panel`; `load` fetches details and `onSelectParent` selects a commit by hash.
export function createDetails({ panel, load, onSelectParent, onClose }) {
  const header = el("div", "details-header");
  const title = el("h2", "details-title", "Commit");
  title.id = "details-title";
  const closeButton = el("button", "icon-button", "×");
  closeButton.type = "button";
  closeButton.title = "Close (Esc)";
  closeButton.setAttribute("aria-label", "Close details");
  header.append(title, closeButton);
  const body = el("div", "details-body");
  panel.setAttribute("aria-labelledby", title.id);
  panel.replaceChildren(header, body);

  let token = 0;
  let current = null;

  closeButton.addEventListener("click", () => close());

  // Tells whether the panel is open.
  function isOpen() {
    return !panel.hidden;
  }

  // Closes the panel.
  function close() {
    if (!isOpen()) return;
    panel.hidden = true;
    current = null;
    token++;
    onClose?.();
  }

  // Opens the panel for a commit and loads its details.
  async function show(commit) {
    panel.hidden = false;
    if (current === commit.hash) return;
    current = commit.hash;
    const mine = ++token;
    renderSummary(commit, null);
    try {
      const details = await load(commit.hash);
      if (mine === token) renderSummary(commit, details);
    } catch (err) {
      if (mine === token) renderSummary(commit, null, err);
    }
  }

  // Draws the panel content for a commit; `details` is null while loading.
  function renderSummary(commit, details, error) {
    const message = details?.message ?? commit.subject;
    const [subject, ...rest] = message.split("\n");
    const content = [];
    content.push(el("h3", "details-subject", subject || commit.subject));
    const text = rest.join("\n").trim();
    if (text) content.push(el("p", "details-message", text));

    const list = el("dl", "details-fields");
    const hashButton = el("button", "hash-button mono", commit.hash);
    hashButton.type = "button";
    hashButton.title = "Copy hash";
    hashButton.addEventListener("click", () => copyHash(commit.hash, hashButton));
    field(list, "Hash", hashButton);

    const parents = el("div", "details-parents");
    if (!commit.parents.length) parents.textContent = "None";
    for (const p of commit.parents) {
      const b = el("button", "link-button mono", shortHash(p));
      b.type = "button";
      b.title = `Select parent ${p}`;
      b.addEventListener("click", () => onSelectParent(p));
      parents.append(b);
    }
    field(list, commit.parents.length > 1 ? "Parents" : "Parent", parents);
    field(list, "Author", person(commit.author, commit.email));
    field(list, "Authored", absoluteTime(commit.timestamp));
    if (details) {
      const sameCommitter = details.committer === commit.author && details.committerEmail === commit.email;
      if (!sameCommitter) field(list, "Committer", person(details.committer, details.committerEmail));
      if (details.commitTimestamp && details.commitTimestamp !== commit.timestamp) {
        field(list, "Committed", absoluteTime(details.commitTimestamp));
      }
    }
    content.push(list);

    if (error) {
      content.push(el("p", "details-error", `Could not load details: ${errorText(error)}`));
    } else if (!details) {
      content.push(el("p", "details-note", "Loading changes…"));
    } else {
      const files = details.files ?? [];
      content.push(el("h4", "details-section", files.length === 1 ? "1 changed file" : `${files.length} changed files`));
      const ul = el("ul", "file-list");
      for (const f of files) {
        const li = el("li", "file");
        const letter = statusLetter(f.status);
        const badge = el("span", `file-status status-${letter.toLowerCase()}`, letter);
        badge.title = STATUS_NAMES[letter] ?? f.status;
        li.append(badge, el("span", "file-path", f.path));
        li.title = f.path;
        ul.append(li);
      }
      content.push(ul);
    }
    body.replaceChildren(...content);
  }

  // Copies a hash to the clipboard and confirms it briefly on the button.
  async function copyHash(hash, button) {
    try {
      await navigator.clipboard.writeText(hash);
      button.dataset.copied = "Copied";
    } catch {
      button.dataset.copied = "Copy failed";
    }
    setTimeout(() => delete button.dataset.copied, 1400);
  }

  // Forgets the shown commit so the next show reloads it.
  function reset() {
    current = null;
    token++;
  }

  return { show, close, isOpen, reset, focus: () => closeButton.focus() };
}
