// Backend calls: Tauri commands inside the app, an in-memory mock when opened in a plain browser.

let backendPromise = null;

// Returns the invoke function to use, loading the mock only when Tauri is absent.
function backend() {
  if (!backendPromise) {
    const invoke = globalThis.window?.__TAURI__?.core?.invoke;
    backendPromise = invoke
      ? Promise.resolve(invoke)
      : import("./mock.js").then((m) => m.mockInvoke);
  }
  return backendPromise;
}

// Calls one backend command with its arguments.
async function call(command, args) {
  const invoke = await backend();
  return invoke(command, args);
}

// Tells whether the app runs on the browser mock instead of the Tauri backend.
export function usingMock() {
  return !globalThis.window?.__TAURI__?.core?.invoke;
}

// Turns a rejected backend call (a string from Tauri, or an Error) into a message.
export function errorText(err) {
  if (typeof err === "string") return err;
  if (err && typeof err.message === "string") return err.message;
  return String(err);
}

// Resolves a folder to its repository top-level path, or rejects when it is not a repository.
export async function repoOpen(path) {
  return call("repo_open", { path });
}

// Returns the raw `git log` text of a repository, for parseLog.
export async function gitLog(repoPath) {
  return call("git_log", { repoPath });
}

// Returns the remote names of a repository.
export async function gitRemotes(repoPath) {
  return call("git_remotes", { repoPath });
}

// Returns the full message, committer and changed files of one commit.
export async function commitDetails(repoPath, hash) {
  return call("commit_details", { repoPath, hash });
}

// Returns the absolute paths of repositories found under a folder.
export async function scanRepos(root) {
  return call("scan_repos", { root });
}

// Returns the saved app state as JSON text, or "" when nothing is saved.
export async function loadState() {
  return call("load_state");
}

// Saves the app state, given as JSON text.
export async function saveState(state) {
  return call("save_state", { state });
}

// Shows the native folder picker and returns the chosen path, null when cancelled, or
// undefined when there is no native picker (the browser mock).
export async function pickFolder(title) {
  if (usingMock()) return undefined;
  const picked = await call("plugin:dialog|open", { options: { directory: true, multiple: false, title } });
  return typeof picked === "string" ? picked : null;
}

// Returns the app version, or "" in the browser mock.
export async function appVersion() {
  if (usingMock()) return "";
  return call("plugin:app|version");
}

// Sets the native window theme ("light", "dark", or null to follow the system). Does nothing in the mock.
export async function setWindowTheme(theme) {
  if (usingMock()) return;
  await call("plugin:window|set_theme", { label: "main", value: theme });
}
