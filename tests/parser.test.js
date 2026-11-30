// Tests for the git log parser, using hand-written log text built with the real separators.
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseLog, parseRefs, LOG_FORMAT, LOG_ARGS } from "../src/parser.js";

const h = (c) => c.repeat(40);

// Builds one log record the way git prints it with LOG_FORMAT.
function rec({ hash, parents = [], author = "Ada", email = "ada@example.com", at = 1700000000, refs = "", subject = "msg" }) {
  return `\x1e${hash}\x1f${parents.join(" ")}\x1f${author}\x1f${email}\x1f${at}\x1f${refs}\x1f${subject}\n`;
}

test("format constants match the contract", () => {
  assert.equal(LOG_FORMAT, "%x1e%H%x1f%P%x1f%an%x1f%ae%x1f%at%x1f%D%x1f%s");
  assert.deepEqual(LOG_ARGS, ["log", "--all", "--date-order", `--format=${LOG_FORMAT}`]);
});

test("empty input returns an empty list", () => {
  assert.deepEqual(parseLog(""), []);
  assert.deepEqual(parseLog("\n"), []);
  assert.deepEqual(parseLog(undefined), []);
});

test("linear history keeps input order and all fields", () => {
  const text = rec({ hash: h("c"), parents: [h("b")], subject: "third", at: 300 })
    + rec({ hash: h("b"), parents: [h("a")], subject: "second", at: 200 })
    + rec({ hash: h("a"), subject: "first", at: 100 });
  const commits = parseLog(text);
  assert.deepEqual(commits.map((c) => c.subject), ["third", "second", "first"]);
  assert.deepEqual(commits[0], {
    hash: h("c"), parents: [h("b")], author: "Ada", email: "ada@example.com",
    timestamp: 300, refs: [], subject: "third",
  });
});

test("root commit has no parents", () => {
  const [c] = parseLog(rec({ hash: h("a") }));
  assert.deepEqual(c.parents, []);
});

test("merge commit has two parents in order", () => {
  const [c] = parseLog(rec({ hash: h("m"), parents: [h("a"), h("b")] }));
  assert.deepEqual(c.parents, [h("a"), h("b")]);
});

test("octopus merge has three parents", () => {
  const [c] = parseLog(rec({ hash: h("m"), parents: [h("a"), h("b"), h("c")] }));
  assert.deepEqual(c.parents, [h("a"), h("b"), h("c")]);
});

test("HEAD -> branch yields a head ref and a current branch", () => {
  assert.deepEqual(parseRefs("HEAD -> main"), [
    { type: "head", name: "HEAD" },
    { type: "branch", name: "main", current: true },
  ]);
});

test("detached HEAD yields only the head ref", () => {
  assert.deepEqual(parseRefs("HEAD"), [{ type: "head", name: "HEAD" }]);
});

test("tags, remotes and local branches are classified", () => {
  assert.deepEqual(parseRefs("HEAD -> main, tag: v1.0, origin/main, origin/HEAD, dev"), [
    { type: "head", name: "HEAD" },
    { type: "branch", name: "main", current: true },
    { type: "tag", name: "v1.0" },
    { type: "remote", name: "origin/main" },
    { type: "remote", name: "origin/HEAD" },
    { type: "branch", name: "dev" },
  ]);
});

test("empty decoration yields no refs", () => {
  assert.deepEqual(parseRefs(""), []);
});

test("remotes option separates local branches containing a slash", () => {
  assert.deepEqual(parseRefs("feat/x, origin/feat/x", ["origin"]), [
    { type: "branch", name: "feat/x" },
    { type: "remote", name: "origin/feat/x" },
  ]);
});

test("HEAD -> a/b stays a local branch", () => {
  assert.deepEqual(parseRefs("HEAD -> feat/x")[1], { type: "branch", name: "feat/x", current: true });
});

test("multiple refs on one commit are parsed through parseLog", () => {
  const [c] = parseLog(rec({ hash: h("a"), refs: "HEAD -> main, tag: v1.0, origin/main" }));
  assert.equal(c.refs.length, 4);
});

test("subjects may contain colons, quotes and unicode", () => {
  const subjects = ['fix: handle "quoted" text', "it's a 'test': yes", "añadir soporte para 日本語 🚀", "tag: not a ref, a, b"];
  const text = subjects.map((s, i) => rec({ hash: h(String(i)), subject: s })).join("");
  assert.deepEqual(parseLog(text).map((c) => c.subject), subjects);
});

test("author names with unicode and odd characters survive", () => {
  const [c] = parseLog(rec({ hash: h("a"), author: "Zoë O'Brien", email: "zoe+git@example.com" }));
  assert.equal(c.author, "Zoë O'Brien");
  assert.equal(c.email, "zoe+git@example.com");
});

test("CRLF line endings do not corrupt fields", () => {
  const text = (rec({ hash: h("b"), parents: [h("a")], subject: "two" }) + rec({ hash: h("a"), subject: "one" })).replace(/\n/g, "\r\n");
  const commits = parseLog(text);
  assert.deepEqual(commits.map((c) => c.subject), ["two", "one"]);
  assert.equal(commits[1].hash, h("a"));
  assert.equal(commits[0].timestamp, 1700000000);
});

test("empty subject is kept as an empty string", () => {
  const [c] = parseLog(rec({ hash: h("a"), subject: "" }));
  assert.equal(c.subject, "");
});

test("garbage and incomplete records are skipped without throwing", () => {
  const text = "leading junk\n"
    + "\x1e\n"
    + "\x1enot enough fields\x1fx\n"
    + rec({ hash: "" })
    + rec({ hash: h("a"), subject: "ok" })
    + "\x1e\x1e\x1e";
  const commits = parseLog(text);
  assert.equal(commits.length, 1);
  assert.equal(commits[0].subject, "ok");
});

test("non-numeric timestamp falls back to 0", () => {
  const [c] = parseLog(rec({ hash: h("a"), at: "abc" }));
  assert.equal(c.timestamp, 0);
});

test("the grafted marker at a shallow boundary is not a ref", () => {
  assert.deepEqual(parseRefs("grafted"), []);
  assert.deepEqual(parseRefs("HEAD -> main, grafted"), [
    { type: "head", name: "HEAD" },
    { type: "branch", name: "main", current: true },
  ]);
});
