// Parser for `git log` output: turns the raw text into commit objects. Pure, no I/O.

const RS = "\x1e";
const US = "\x1f";

export const LOG_FORMAT = "%x1e%H%x1f%P%x1f%an%x1f%ae%x1f%at%x1f%D%x1f%s";

export const LOG_ARGS = ["log", "--all", "--date-order", `--format=${LOG_FORMAT}`];

// Classifies one decoration item (without the "HEAD -> " prefix) as a tag, remote or branch.
function classify(name, remotes) {
  if (name.startsWith("tag: ")) return { type: "tag", name: name.slice(5) };
  const slash = name.indexOf("/");
  if (slash > 0) {
    const isRemote = remotes ? remotes.has(name.slice(0, slash)) : true;
    if (isRemote) return { type: "remote", name };
  }
  return { type: "branch", name };
}

// Parses a %D decoration string into a list of head, branch, remote and tag refs.
// Without `remotes`, any name containing a slash counts as a remote branch.
// The "grafted" marker git adds at a shallow clone boundary is not a ref and is skipped.
export function parseRefs(decoration, remotes) {
  const refs = [];
  const remoteSet = remotes ? new Set(remotes) : null;
  for (const raw of String(decoration ?? "").split(",")) {
    const item = raw.trim();
    if (!item || item === "grafted") continue;
    if (item === "HEAD") {
      refs.push({ type: "head", name: "HEAD" });
    } else if (item.startsWith("HEAD -> ")) {
      const name = item.slice(8).trim();
      if (!name) continue;
      refs.push({ type: "head", name: "HEAD" });
      refs.push({ type: "branch", name, current: true });
    } else {
      refs.push(classify(item, remoteSet));
    }
  }
  return refs;
}

// Parses the full `git log` text (see LOG_FORMAT) into commits, newest first as git printed them.
export function parseLog(text, options = {}) {
  if (!text) return [];
  const commits = [];
  for (const record of String(text).split(RS)) {
    const fields = record.split(US);
    if (fields.length < 7) continue;
    const hash = fields[0].trim();
    if (!hash) continue;
    const timestamp = Number(fields[4]);
    commits.push({
      hash,
      parents: fields[1].split(" ").filter(Boolean),
      author: fields[2],
      email: fields[3],
      timestamp: Number.isFinite(timestamp) ? timestamp : 0,
      refs: parseRefs(fields[5], options.remotes),
      subject: fields.slice(6).join(US).replace(/(\r?\n)+$/, ""),
    });
  }
  return commits;
}
