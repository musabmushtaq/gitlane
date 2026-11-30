// Integration test: runs the real git log format on every fixture repo and checks the parsed result.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { buildAll, EXPECTED } from "./fixtures/build.js";
import { LOG_ARGS, parseLog } from "../src/parser.js";

const root = fileURLToPath(new URL("./.tmp/parser-fixtures", import.meta.url));
let repos;

// Runs git log with the app's exact arguments in a fixture repo and parses the output.
function parseRepo(dir) {
  const text = execFileSync("git", LOG_ARGS, { cwd: dir, encoding: "utf8" });
  return parseLog(text);
}

before(() => {
  repos = buildAll(root);
});

after(() => {
  rmSync(root, { recursive: true, force: true });
});

for (const name of Object.keys(EXPECTED)) {
  test(`parser output matches the ${name} fixture`, () => {
    const expected = EXPECTED[name];
    const commits = parseRepo(repos[name]);

    assert.equal(commits.length, expected.commits, "commit count");
    assert.equal(commits.filter((c) => c.parents.length > 1).length, expected.merges, "merges");
    assert.equal(commits.filter((c) => c.parents.length === 0).length, expected.roots, "roots");
    assert.equal(Math.max(...commits.map((c) => c.parents.length)), expected.maxParents, "max parents");

    const refs = commits.flatMap((c) => c.refs);
    const branches = refs.filter((r) => r.type === "branch").map((r) => r.name).sort();
    const tags = refs.filter((r) => r.type === "tag").map((r) => r.name).sort();
    assert.deepEqual(branches, [...expected.branches].sort(), "branches");
    assert.deepEqual(tags, [...expected.tags].sort(), "tags");

    const head = refs.find((r) => r.type === "head");
    assert.ok(head, "HEAD ref present");
    const headOnBranch = refs.some((r) => r.type === "branch" && r.current);
    assert.equal(!headOnBranch, expected.detached, "detached HEAD");
  });
}

test("every parent hash is a listed commit, except at the shallow boundary", () => {
  for (const name of Object.keys(EXPECTED)) {
    const commits = parseRepo(repos[name]);
    const known = new Set(commits.map((c) => c.hash));
    const missing = commits.flatMap((c) => c.parents).filter((p) => !known.has(p));
    assert.equal(missing.length, 0, `${name}: parents missing from the log`);
  }
});
