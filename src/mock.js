// In-memory stand-in for the Tauri backend, used only when index.html is opened in a plain browser.

const RS = "\x1e";
const US = "\x1f";
const STORAGE_KEY = "gitlane-mock-state";

const REPOS = [
  { path: "C:\\src\\gitlane", commits: 300 },
  { path: "C:\\src\\website", commits: 60 },
  { path: "C:\\src\\notes", commits: 12 },
  { path: "C:\\src\\empty-repo", commits: 0 },
  { path: "D:\\work\\api-server", commits: 180 },
];

const AUTHORS = [
  ["Ada Lovelace", "ada@example.com"],
  ["Grace Hopper", "grace@example.com"],
  ["Linus Pauling", "linus@example.com"],
  ["Mary Jackson", "mary@example.com"],
];

const VERBS = ["add", "fix", "update", "remove", "refactor", "rename", "document", "test"];
const NOUNS = ["lane assignment", "parser edge case", "row height", "ref labels", "details panel",
  "scan folder list", "date formatting", "keyboard shortcuts", "theme colors", "error message",
  "merge lines", "filter field", "<script>alert(1)</script> escaping", "settings file"];
const FILES = ["src/main.js", "src/render.js", "src/styles.css", "src/parser.js", "README.md",
  "src-tauri/src/main.rs", "tests/render.test.js", "docs/design.md"];

const logs = new Map();
let memoryState = "";

// Returns a small deterministic pseudo-random generator for a seed.
function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

// Returns a numeric seed for a string.
function seedOf(text) {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

// Returns a fake 40-character hash.
function fakeHash(rand) {
  let out = "";
  for (let i = 0; i < 40; i++) out += Math.floor(rand() * 16).toString(16);
  return out;
}

// Builds a fake history with feature branches, merges, tags and a remote, as raw log text.
export function buildLog(count, seed = 1, now = Math.floor(Date.now() / 1000)) {
  if (count <= 0) return "";
  const rand = rng(seed);
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const commits = [];
  const branches = [{ name: "main", tip: null }];
  let featureNo = 0;
  let time = now - count * 9000;

  for (let i = 0; i < count; i++) {
    time += 600 + Math.floor(rand() * 14000);
    const roll = rand();
    const main = branches[0];
    const features = branches.slice(1);
    let parents;
    let branch;
    let subject;
    if (i > 3 && roll < 0.12 && features.length < 4) {
      branch = { name: `feat/${pick(NOUNS).split(" ")[0].replace(/\W/g, "") || "x"}-${++featureNo}`, tip: main.tip };
      branches.push(branch);
      parents = [branch.tip];
      subject = `${pick(VERBS)} ${pick(NOUNS)}`;
    } else if (roll < 0.24 && features.length > 0) {
      const feature = pick(features);
      parents = [main.tip, feature.tip];
      branch = main;
      subject = `Merge branch '${feature.name}'`;
      if (rand() < 0.8) branches.splice(branches.indexOf(feature), 1);
    } else {
      branch = roll < 0.6 || features.length === 0 ? main : pick(features);
      parents = branch.tip ? [branch.tip] : [];
      subject = `${pick(VERBS)} ${pick(NOUNS)}`;
    }
    const [author, email] = pick(AUTHORS);
    const commit = { hash: fakeHash(rand), parents: parents.filter(Boolean), author, email, time, subject, refs: [] };
    branch.tip = commit.hash;
    commits.push(commit);
  }

  const byHash = new Map(commits.map((c) => [c.hash, c]));
  const mainTip = byHash.get(branches[0].tip);
  mainTip.refs.push("HEAD -> main");
  for (const b of branches.slice(1)) byHash.get(b.tip).refs.push(b.name);
  let remoteTip = mainTip;
  for (let i = 0; i < 3 && remoteTip.parents[0]; i++) remoteTip = byHash.get(remoteTip.parents[0]);
  remoteTip.refs.push("origin/main");
  let tagged = mainTip;
  let version = 6;
  for (let step = 0; tagged && version > 0; step++) {
    if (step % 25 === 7) tagged.refs.push(`tag: v0.${version--}.0`);
    tagged = byHash.get(tagged.parents[0]);
  }

  return commits
    .slice()
    .reverse()
    .map((c) => `${RS}${c.hash}${US}${c.parents.join(" ")}${US}${c.author}${US}${c.email}${US}${c.time}${US}${c.refs.join(", ")}${US}${c.subject}\n`)
    .join("");
}

// Finds a mock repository by path, ignoring case and trailing separators.
function findRepo(path) {
  const key = String(path ?? "").trim().replace(/[\\/]+$/, "").toLowerCase();
  return REPOS.find((r) => r.path.toLowerCase() === key);
}

// Returns the cached log text of a mock repository.
function logFor(repo) {
  if (!logs.has(repo.path)) logs.set(repo.path, buildLog(repo.commits, seedOf(repo.path)));
  return logs.get(repo.path);
}

// Returns fake details for a commit of a mock repository.
function detailsFor(repo, hash) {
  const record = logFor(repo).split(RS).find((r) => r.startsWith(hash));
  if (!record) throw `Unknown commit: ${hash}`;
  const fields = record.split(US);
  const rand = rng(seedOf(hash));
  const files = [];
  const n = 1 + Math.floor(rand() * 5);
  for (let i = 0; i < n; i++) {
    const path = FILES[Math.floor(rand() * FILES.length)];
    if (!files.some((f) => f.path === path)) files.push({ status: "MMMAD"[Math.floor(rand() * 5)], path });
  }
  const subject = fields[6].trim();
  const body = rand() < 0.6 ? "\n\nExplains what changed and why, in a short body\nwrapped at a sensible width." : "";
  return {
    hash,
    message: subject + body,
    committer: fields[2],
    committerEmail: fields[3],
    commitTimestamp: Number(fields[4]) + (rand() < 0.3 ? 3600 : 0),
    files,
  };
}

// Reads the saved mock state from browser storage when it is available.
function readState() {
  try { return localStorage.getItem(STORAGE_KEY) ?? memoryState; } catch { return memoryState; }
}

// Writes the mock state to browser storage when it is available.
function writeState(text) {
  memoryState = text;
  try { localStorage.setItem(STORAGE_KEY, text); } catch { /* storage unavailable */ }
}

// Waits a little, so loading states can be seen in the browser.
function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Handles one backend command the way the Tauri backend would, rejecting with a string on error.
export async function mockInvoke(command, args = {}) {
  await delay(80);
  switch (command) {
    case "repo_open": {
      const repo = findRepo(args.path);
      if (!repo) throw `Not a git repository: ${args.path}`;
      return repo.path;
    }
    case "git_log": {
      const repo = findRepo(args.repoPath);
      if (!repo) throw `Not a git repository: ${args.repoPath}`;
      return logFor(repo);
    }
    case "git_remotes":
      return findRepo(args.repoPath)?.commits ? ["origin"] : [];
    case "commit_details": {
      const repo = findRepo(args.repoPath);
      if (!repo) throw `Not a git repository: ${args.repoPath}`;
      return detailsFor(repo, args.hash);
    }
    case "scan_repos": {
      const root = String(args.root ?? "").replace(/[\\/]+$/, "").toLowerCase();
      if (!root) throw "No folder given";
      return REPOS.filter((r) => r.path.toLowerCase().startsWith(root + "\\")).map((r) => r.path);
    }
    case "load_state":
      return readState();
    case "save_state":
      writeState(String(args.state ?? ""));
      return null;
    default:
      throw `Unknown command: ${command}`;
  }
}
