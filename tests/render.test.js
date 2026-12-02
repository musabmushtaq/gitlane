// Tests for the pure rendering helpers and the repository list state.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  escapeHtml, lanePath, lanesWidth, laneColumnWidth, rowSvg, trackCss, sortRefs, refPills, relativeTime, matchesFilter,
  visibleRange, shortHash, statusLetter,
} from "../src/render.js";
import {
  normalizeState, addRecent, removeRecent, addScanFolder, removeScanFolder, setSetting, repoName, looksLikePath, MAX_RECENT,
} from "../src/repos.js";
import { buildLog } from "../src/mock.js";
import { parseLog } from "../src/parser.js";

test("lanePath draws straight top and bottom segments in one lane", () => {
  assert.equal(lanePath({ from: 0, to: 0, half: "top" }, 14, 28), "M7 0 L7 14");
  assert.equal(lanePath({ from: 2, to: 2, half: "bottom" }, 14, 28), "M35 14 L35 28");
});

test("lanePath draws a cubic curve when the line changes lane", () => {
  assert.equal(lanePath({ from: 0, to: 1, half: "bottom" }, 14, 28), "M7 14 C7 21 21 21 21 28");
  assert.equal(lanePath({ from: 2, to: 0, half: "top" }, 14, 28), "M35 0 C35 7 7 7 7 14");
});

test("lanePath keeps coordinates short for odd sizes", () => {
  assert.equal(lanePath({ from: 1, to: 0, half: "top" }, 13, 27), "M19.5 0 C19.5 6.75 6.5 6.75 6.5 13.5");
});

test("rowSvg draws every line and a node, hollow for merges", () => {
  const row = { hash: "a", lane: 1, color: 3, track: 4, lines: [
    { from: 1, to: 1, half: "top", color: 3, track: 4 },
    { from: 1, to: 0, half: "bottom", color: 9, track: 2 },
  ] };
  const svg = rowSvg(row, 2, { merge: true });
  assert.equal((svg.match(/<path /g) ?? []).length, 2);
  assert.match(svg, /class="ln c3" data-t="4" d="M21 0 L21 14"/);
  assert.match(svg, /class="ln c1" data-t="2"/);
  assert.match(svg, /class="ln c1"/, "colors are masked into the 8-color palette");
  assert.match(svg, /<circle class="node merge c3" data-t="4" cx="21" cy="14" r="4"\/>/);
  assert.match(svg, new RegExp(`width="${lanesWidth(2)}"`));
  assert.doesNotMatch(rowSvg(row, 2), /merge/);
  assert.match(rowSvg(row, 2, { head: true }), /class="halo c3"/);
});

test("rowSvg and trackCss only ever write whole numbers as track ids", () => {
  const row = { lane: 0, color: 0, track: '1"><script>', lines: [{ from: 0, to: 0, half: "top", color: 0, track: -3 }] };
  const svg = rowSvg(row, 1);
  assert.doesNotMatch(svg, /script/);
  assert.match(svg, /data-t="0"/);
  assert.equal(trackCss(7), '.graph.tracing .lanes [data-t="7"]{opacity:1}.graph.tracing .lanes .ln[data-t="7"]{stroke-width:2.5}');
  assert.match(trackCss("x}body{"), /data-t="0"/);
});

test("escapeHtml escapes markup and quotes", () => {
  assert.equal(escapeHtml(`<a href="x">'&'</a>`), "&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;");
  assert.equal(escapeHtml(null), "");
});

test("sortRefs puts HEAD and the current branch first, then branches, remotes and tags", () => {
  const refs = [
    { type: "tag", name: "v1" },
    { type: "remote", name: "origin/main" },
    { type: "branch", name: "dev" },
    { type: "branch", name: "main", current: true },
    { type: "head", name: "HEAD" },
    { type: "branch", name: "feat/x" },
  ];
  assert.deepEqual(sortRefs(refs).map((r) => r.name), ["HEAD", "main", "dev", "feat/x", "origin/main", "v1"]);
  assert.equal(refs[0].name, "v1", "input is not changed");
});

test("refPills folds HEAD into the current branch and escapes names", () => {
  const html = refPills([
    { type: "tag", name: "<b>v1</b>" },
    { type: "head", name: "HEAD" },
    { type: "branch", name: "main", current: true },
  ]);
  assert.equal(
    html,
    '<span class="pill pill-branch pill-current" title="HEAD -&gt; main">main</span>'
      + '<span class="pill pill-tag" title="tag: &lt;b&gt;v1&lt;/b&gt;">&lt;b&gt;v1&lt;/b&gt;</span>',
  );
  assert.match(refPills([{ type: "head", name: "HEAD" }]), /pill-head/, "a detached HEAD keeps its pill");
  assert.equal(refPills([]), "");
});

test("relativeTime describes how long ago a time was", () => {
  const now = 1_700_000_000;
  const cases = [
    [0, "just now"], [-30, "just now"], [59, "just now"],
    [60, "1 minute ago"], [150, "2 minutes ago"],
    [3600, "1 hour ago"], [5 * 3600, "5 hours ago"],
    [86400, "yesterday"], [3 * 86400, "3 days ago"],
    [7 * 86400, "1 week ago"], [20 * 86400, "2 weeks ago"],
    [45 * 86400, "1 month ago"], [200 * 86400, "6 months ago"],
    [365 * 86400, "1 year ago"], [3 * 365 * 86400, "3 years ago"],
  ];
  for (const [ago, text] of cases) assert.equal(relativeTime(now - ago, now), text, `${ago}s ago`);
});

test("matchesFilter checks subject, author, hash prefix and ref names", () => {
  const c = {
    hash: "abc123def", subject: "Fix Parser edge case", author: "Grace Hopper",
    refs: [{ type: "tag", name: "v0.2.0" }],
  };
  assert.ok(matchesFilter(c, ""));
  assert.ok(matchesFilter(c, "parser"));
  assert.ok(matchesFilter(c, "hopper"));
  assert.ok(matchesFilter(c, "ABC1"));
  assert.ok(matchesFilter(c, "v0.2"));
  assert.ok(!matchesFilter(c, "123"), "hash matches by prefix only");
  assert.ok(!matchesFilter(c, "lane"));
});

test("visibleRange covers the viewport plus a buffer, clamped to the list", () => {
  assert.deepEqual(visibleRange(0, 280, 28, 1000, 5), { start: 0, end: 16 });
  assert.deepEqual(visibleRange(2800, 280, 28, 1000, 5), { start: 95, end: 116 });
  assert.deepEqual(visibleRange(27_720, 280, 28, 1000, 5), { start: 985, end: 1000 });
  assert.deepEqual(visibleRange(0, 280, 28, 0, 5), { start: 0, end: 0 });
});

test("shortHash and statusLetter", () => {
  assert.equal(shortHash("0123456789abcdef"), "0123456");
  assert.equal(statusLetter("R100"), "R");
  assert.equal(statusLetter("m"), "M");
  assert.equal(statusLetter(""), "?");
});

test("normalizeState starts fresh on empty or bad input", () => {
  const fresh = { version: 1, recent: [], scanFolders: [], lastRepo: null, settings: { theme: "system", dates: "relative" } };
  assert.deepEqual(normalizeState(""), fresh);
  assert.deepEqual(normalizeState("{oops"), fresh);
  assert.deepEqual(normalizeState("null"), fresh);
  assert.deepEqual(normalizeState('{"version":2}'), fresh);
  const s = normalizeState(JSON.stringify({
    version: 1, lastRepo: "C:\\a",
    recent: [{ path: "C:\\a", openedAt: 1 }, { path: 5 }, { path: "C:\\b", openedAt: 2 }],
    scanFolders: ["C:\\src", null],
  }));
  assert.deepEqual(s.recent.map((r) => r.path), ["C:\\b", "C:\\a"]);
  assert.deepEqual(s.scanFolders, ["C:\\src"]);
  assert.equal(s.lastRepo, "C:\\a");
});

test("addRecent moves a repo to the top, dedupes by path and caps the list", () => {
  let s = normalizeState("");
  for (let i = 0; i < MAX_RECENT + 3; i++) s = addRecent(s, `C:\\r${i}`, i);
  assert.equal(s.recent.length, MAX_RECENT);
  assert.equal(s.recent[0].path, `C:\\r${MAX_RECENT + 2}`);
  s = addRecent(s, "c:\\R5\\", 100);
  assert.equal(s.recent.length, MAX_RECENT);
  assert.equal(s.recent.filter((r) => r.path.toLowerCase().startsWith("c:\\r5")).length, 1);
  assert.equal(s.lastRepo, "c:\\R5\\");
  s = removeRecent(s, "C:\\r5");
  assert.ok(!s.recent.some((r) => r.path.toLowerCase().startsWith("c:\\r5")));
  assert.equal(s.lastRepo, null);
});

test("addScanFolder adds a folder once", () => {
  let s = addScanFolder(normalizeState(""), "C:\\src");
  s = addScanFolder(s, "c:\\SRC\\");
  s = addScanFolder(s, "  ");
  assert.deepEqual(s.scanFolders, ["C:\\src"]);
});

test("repoName takes the last path segment", () => {
  assert.equal(repoName("C:\\src\\gitlane"), "gitlane");
  assert.equal(repoName("/home/me/proj/"), "proj");
});

test("the mock log parses into a history with merges, tags and a current branch", () => {
  const commits = parseLog(buildLog(300, 42, 1_700_000_000), { remotes: ["origin"] });
  assert.equal(commits.length, 300);
  const hashes = new Set(commits.map((c) => c.hash));
  assert.ok(commits.every((c) => c.parents.every((p) => hashes.has(p))), "every parent is in the log");
  assert.ok(commits.some((c) => c.parents.length > 1), "has merges");
  assert.ok(commits.some((c) => c.refs.some((r) => r.type === "tag")), "has tags");
  assert.ok(commits.some((c) => c.refs.some((r) => r.type === "remote")), "has a remote branch");
  assert.ok(commits.some((c) => c.refs.some((r) => r.current)), "has the current branch");
  const index = new Map(commits.map((c, i) => [c.hash, i]));
  assert.ok(commits.every((c, i) => c.parents.every((p) => index.get(p) > i)), "children come before parents");
});

test("looksLikePath accepts absolute drive, UNC and POSIX paths only", () => {
  for (const p of ["C:\\src\\gitlane", "d:/work", "\\\\server\\share", "/home/me/repo", "  C:\\x"]) assert.ok(looksLikePath(p), p);
  for (const p of ["gitlane", "src\\gitlane", "C:", "", null]) assert.ok(!looksLikePath(p), String(p));
});

test("laneColumnWidth shows every lane when it fits and caps wide histories at 40% of the width", () => {
  assert.equal(laneColumnWidth(3, 1000), lanesWidth(3));
  assert.equal(laneColumnWidth(40, 600), 240);
  assert.equal(laneColumnWidth(40, 2000), lanesWidth(40), "still capped at the most lanes shown");
  assert.equal(laneColumnWidth(40, 100), lanesWidth(6), "never fewer than six lanes");
  assert.equal(laneColumnWidth(2, 0), lanesWidth(2));
});

test("settings keep known values, fall back to defaults and survive a save and load", () => {
  const base = normalizeState("");
  const dark = setSetting(base, "theme", "dark");
  assert.equal(dark.settings.theme, "dark");
  assert.equal(setSetting(dark, "theme", "neon"), dark, "unknown value is ignored");
  assert.equal(setSetting(dark, "font", "big"), dark, "unknown key is ignored");
  const dated = setSetting(dark, "dates", "absolute");
  assert.deepEqual(normalizeState(JSON.stringify(dated)).settings, { theme: "dark", dates: "absolute" });
  assert.deepEqual(normalizeState('{"version":1,"settings":{"theme":7,"dates":"absolute"}}').settings, { theme: "system", dates: "absolute" });
});

test("removeScanFolder drops a folder regardless of case or trailing separator", () => {
  const s = addScanFolder(addScanFolder(normalizeState(""), "C:\\src"), "D:\\work");
  assert.deepEqual(removeScanFolder(s, "c:\\SRC\\").scanFolders, ["D:\\work"]);
});
