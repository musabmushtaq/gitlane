// Tests for the graph layout: hand-built histories, every fixture repo and a large synthetic history.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { performance } from "node:perf_hooks";
import { buildAll, EXPECTED } from "./fixtures/build.js";
import { LOG_ARGS, parseLog } from "../src/parser.js";
import { computeLayout } from "../src/layout.js";

// Builds a commit with the given hash and parent hashes.
const c = (hash, ...parents) => ({ hash, parents });

// Returns the top and bottom segments of a row.
const tops = (row) => row.lines.filter((s) => s.half === "top");
const bottoms = (row) => row.lines.filter((s) => s.half === "bottom");

// Returns a map of lane -> "color/track" for one side of a row boundary, failing if one lane has two of either.
function laneColors(segments, key, where) {
  const map = new Map();
  for (const s of segments) {
    const lane = s[key];
    const id = `${s.color}/${s.track}`;
    if (map.has(lane)) assert.equal(map.get(lane), id, `${where}: lane ${lane} has two colors or tracks`);
    map.set(lane, id);
  }
  return map;
}

// Follows a line that leaves row i at lane `lane` down the rows; returns the row it enters, or rows.length.
function follow(rows, i, lane, color, where) {
  let pos = lane;
  for (let r = i + 1; r < rows.length; r += 1) {
    const top = tops(rows[r]).filter((s) => s.from === pos);
    assert.equal(top.length, 1, `${where}: row ${r} has ${top.length} top segments from lane ${pos}`);
    assert.equal(top[0].color, color, `${where}: color changes at row ${r} lane ${pos}`);
    if (top[0].to === rows[r].lane) return r;
    const down = bottoms(rows[r]).filter((s) => s.from === pos && s.to === pos);
    assert.equal(down.length, 1, `${where}: lane ${pos} stops inside row ${r}`);
    assert.equal(down[0].color, color, `${where}: color changes in row ${r} lane ${pos}`);
  }
  return rows.length;
}

// Asserts every structural rule of a layout: shape, bounds, continuity, colors and parent edges.
function checkLayout(commits, layout, { colors = 8, edges = true } = {}) {
  const { rows, laneCount } = layout;
  assert.equal(rows.length, commits.length, "one row per commit");
  if (commits.length === 0) {
    assert.equal(laneCount, 0, "empty input has no lanes");
    return;
  }

  let maxLane = -1;
  rows.forEach((row, i) => {
    const where = `row ${i}`;
    assert.equal(row.hash, commits[i].hash, `${where}: hash`);
    assert.ok(Number.isInteger(row.lane) && row.lane >= 0, `${where}: lane is a non-negative integer`);
    assert.ok(Number.isInteger(row.color) && row.color >= 0 && row.color < colors, `${where}: node color in palette`);
    maxLane = Math.max(maxLane, row.lane);
    for (const s of row.lines) {
      assert.ok(s.half === "top" || s.half === "bottom", `${where}: half`);
      assert.ok(Number.isInteger(s.from) && s.from >= 0 && Number.isInteger(s.to) && s.to >= 0, `${where}: lanes`);
      assert.ok(Number.isInteger(s.color) && s.color >= 0 && s.color < colors, `${where}: segment color in palette`);
      maxLane = Math.max(maxLane, s.from, s.to);
      if (s.half === "top") {
        assert.ok(s.to === row.lane || (s.from === s.to && s.from !== row.lane), `${where}: top segment either enters the node or passes straight`);
      } else {
        assert.ok(s.from === row.lane || (s.from === s.to && s.from !== row.lane), `${where}: bottom segment either leaves the node or passes straight`);
      }
    }
  });
  assert.equal(laneCount, maxLane + 1, "laneCount is one more than the highest lane used");
  for (const row of rows) assert.ok(row.lane < laneCount, "node lane below laneCount");

  assert.equal(tops(rows[0]).length, 0, "first row has no top segments");
  for (let i = 0; i + 1 < rows.length; i += 1) {
    const where = `boundary ${i}/${i + 1}`;
    const down = bottoms(rows[i]);
    const up = tops(rows[i + 1]);
    const upLanes = up.map((s) => s.from);
    assert.equal(new Set(upLanes).size, upLanes.length, `${where}: one top segment per lane`);
    for (const lane of new Set(down.map((s) => s.to))) {
      const into = down.filter((s) => s.to === lane);
      const straight = into.filter((s) => s.from === s.to && s.from !== rows[i].lane);
      assert.ok(into.length === 1 || (into.length === 2 && straight.length === 1), `${where}: lane ${lane} is reached by a single line or a merge joining a straight line`);
    }
    const below = laneColors(down, "to", where);
    const above = laneColors(up, "from", where);
    assert.deepEqual([...below].sort((a, b) => a[0] - b[0]), [...above].sort((a, b) => a[0] - b[0]), `${where}: lanes, colors and tracks match`);
  }

  rows.forEach((row, i) => {
    const where = `row ${i}`;
    for (const s of tops(row)) {
      if (s.from === s.to && s.from !== row.lane) {
        const next = bottoms(row).filter((b) => b.from === s.from && b.to === s.from);
        assert.equal(next.length, 1, `${where}: lane ${s.from} passes through`);
        assert.equal(next[0].color, s.color, `${where}: lane ${s.from} keeps its color`);
        assert.equal(next[0].track, s.track, `${where}: lane ${s.from} keeps its track`);
      }
      if (s.from === row.lane) {
        assert.equal(s.color, row.color, `${where}: node takes the color of its lane`);
        if (s.to === row.lane) assert.equal(s.track, row.track, `${where}: node takes the track of its lane`);
      }
    }
  });

  if (!edges) return;
  const rowOf = new Map(commits.map((commit, i) => [commit.hash, i]));
  rows.forEach((row, i) => {
    const where = `row ${i} (${row.hash})`;
    const parents = [...new Set(commits[i].parents)];
    const leaving = bottoms(row).filter((s) => s.from === row.lane);
    assert.equal(leaving.length, parents.length, `${where}: one line per parent`);
    if (parents.length === 0) return;
    const first = leaving.find((s) => s.to === row.lane);
    assert.ok(first, `${where}: first parent continues straight down`);
    assert.equal(first.color, row.color, `${where}: first parent line keeps the node color`);
    assert.equal(first.track, row.track, `${where}: first parent line keeps the node track`);
    const expect = (p) => (rowOf.has(p) ? rowOf.get(p) : rows.length);
    assert.equal(follow(rows, i, first.to, first.color, where), expect(parents[0]), `${where}: first parent reached`);
    const reached = leaving.map((s) => follow(rows, i, s.to, s.color, where)).sort((a, b) => a - b);
    assert.deepEqual(reached, parents.map(expect).sort((a, b) => a - b), `${where}: every parent reached`);
  });
}

// Runs the layout and the structural checks, returning the layout.
function layoutOf(commits, options) {
  const layout = computeLayout(commits, options);
  checkLayout(commits, layout, options);
  return layout;
}

// Returns the node lanes of a layout, row by row.
const lanesOf = (layout) => layout.rows.map((r) => r.lane);

// Returns a row's segments as compact strings, sorted, for exact comparisons.
const shape = (row) => row.lines.map((s) => `${s.half[0]}${s.from}>${s.to}`).sort();

// Builds a deterministic synthetic history of n commits with branches, merges and new roots, newest first.
function syntheticHistory(n, seed = 7) {
  let state = seed;
  const rand = () => {
    state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff;
    return state / 0x80000000;
  };
  const created = [];
  const make = (parents) => {
    const hash = `c${created.length}`;
    created.push({ hash, parents });
    return hash;
  };
  const heads = [make([])];
  while (created.length < n) {
    const r = rand();
    const b = Math.floor(rand() * heads.length);
    if (r < 0.08 && heads.length < 16) {
      heads.push(make([heads[b]]));
    } else if (r < 0.16 && heads.length > 1) {
      const o = (b + 1 + Math.floor(rand() * (heads.length - 1))) % heads.length;
      heads[b] = make([heads[b], heads[o]]);
      heads.splice(o, 1);
    } else if (r < 0.161) {
      heads.push(make([]));
    } else {
      heads[b] = make([heads[b]]);
    }
  }
  return created.reverse();
}

test("empty input gives no rows and no lanes", () => {
  assert.deepEqual(computeLayout([]), { rows: [], laneCount: 0 });
  assert.deepEqual(computeLayout(undefined), { rows: [], laneCount: 0 });
});

test("linear history uses one lane with straight lines", () => {
  const commits = [c("d", "c"), c("c", "b"), c("b", "a"), c("a")];
  const layout = layoutOf(commits);
  assert.equal(layout.laneCount, 1);
  assert.deepEqual(lanesOf(layout), [0, 0, 0, 0]);
  assert.deepEqual(layout.rows.map(shape), [["b0>0"], ["b0>0", "t0>0"], ["b0>0", "t0>0"], ["t0>0"]]);
  assert.equal(new Set(layout.rows.map((r) => r.color)).size, 1, "one color down the line");
});

test("a branch and merge forks into a second lane and converges back", () => {
  const commits = [
    c("m", "c", "f2"),
    c("c", "b"),
    c("f2", "f1"),
    c("f1", "b"),
    c("b", "a"),
    c("a"),
  ];
  const layout = layoutOf(commits);
  assert.equal(layout.laneCount, 2);
  assert.deepEqual(lanesOf(layout), [0, 0, 1, 1, 0, 0]);
  assert.deepEqual(shape(layout.rows[0]), ["b0>0", "b0>1"]);
  assert.deepEqual(shape(layout.rows[4]), ["b0>0", "t0>0", "t1>0"]);
  assert.notEqual(layout.rows[2].color, layout.rows[1].color, "the branch has its own color");
  const tracks = layout.rows.map((r) => r.track);
  assert.deepEqual(tracks, [tracks[0], tracks[0], tracks[2], tracks[2], tracks[0], tracks[0]], "main and branch each keep one track");
  assert.notEqual(tracks[2], tracks[0], "the branch is its own track");
  assert.equal(layout.rows[0].lines.find((s) => s.to === 1).track, tracks[2], "the merge line belongs to the branch");
  assert.equal(layout.rows[4].lines.find((s) => s.from === 1).track, tracks[2], "the fork line belongs to the branch");
});

test("an octopus merge opens one lane per extra parent", () => {
  const commits = [
    c("m", "w", "ta", "tb", "tc"),
    c("w", "base"),
    c("tc", "base"),
    c("tb", "base"),
    c("ta", "base"),
    c("base"),
  ];
  const layout = layoutOf(commits);
  assert.equal(layout.laneCount, 4);
  assert.deepEqual(shape(layout.rows[0]), ["b0>0", "b0>1", "b0>2", "b0>3"]);
  assert.deepEqual(lanesOf(layout), [0, 0, 3, 2, 1, 0]);
  assert.deepEqual(shape(layout.rows[5]), ["t0>0", "t1>0", "t2>0", "t3>0"]);
  const colors = layout.rows[0].lines.map((s) => s.color);
  assert.equal(new Set(colors).size, 4, "each octopus line has its own color");
});

test("criss-cross merges join an existing lane and converge at the shared base", () => {
  const commits = [
    c("m2", "m1", "s1"),
    c("s2", "s1", "m1"),
    c("m1", "base"),
    c("s1", "base"),
    c("base"),
  ];
  const layout = layoutOf(commits);
  assert.equal(layout.laneCount, 3);
  assert.deepEqual(lanesOf(layout), [0, 2, 0, 1, 0]);
  assert.deepEqual(shape(layout.rows[1]), ["b0>0", "b1>1", "b2>0", "b2>2", "t0>0", "t1>1"]);
  assert.deepEqual(shape(layout.rows[3]), ["b0>0", "b1>1", "t0>0", "t1>1", "t2>1"]);
});

test("multiple roots close their lanes and unrelated histories start fresh", () => {
  const commits = [
    c("m", "a2", "b2"),
    c("a2", "a1"),
    c("b2", "b1"),
    c("a1"),
    c("b1"),
    c("lone"),
  ];
  const layout = layoutOf(commits);
  assert.equal(layout.laneCount, 2);
  assert.deepEqual(lanesOf(layout), [0, 0, 1, 0, 1, 0]);
  assert.equal(bottoms(layout.rows[3]).filter((s) => s.from === 0).length, 0, "a root draws nothing below");
  assert.deepEqual(shape(layout.rows[5]), [], "an unrelated root after every lane closed starts in lane 0");
});

test("missing parents continue to the bottom of the list", () => {
  const commits = [c("b", "a", "gone"), c("a", "older")];
  const layout = layoutOf(commits);
  assert.equal(layout.laneCount, 2);
  assert.deepEqual(shape(layout.rows[0]), ["b0>0", "b0>1"]);
  assert.deepEqual(shape(layout.rows[1]), ["b0>0", "b1>1", "t0>0", "t1>1"]);
  const last = layoutOf([c("x")]);
  assert.deepEqual(last.rows[0].lines, [], "a list with no missing parents ends with no bottom lines");
});

test("a merge whose second parent already has a lane joins that lane", () => {
  const commits = [
    c("x", "p"),
    c("m", "q", "p"),
    c("q", "p"),
    c("p"),
  ];
  const layout = layoutOf(commits);
  assert.equal(layout.laneCount, 2);
  assert.deepEqual(lanesOf(layout), [0, 1, 1, 0]);
  const join = bottoms(layout.rows[1]).find((s) => s.from === 1 && s.to === 0);
  assert.ok(join, "merge line goes into the open lane");
  assert.equal(join.color, layout.rows[0].color, "merge line takes the color of the lane it joins");
  assert.deepEqual(shape(layout.rows[1]), ["b0>0", "b1>0", "b1>1", "t0>0"]);
  assert.deepEqual(shape(layout.rows[3]), ["t0>0", "t1>0"]);
});

test("several children of one commit converge into the leftmost lane", () => {
  const commits = [c("a", "p"), c("b", "p"), c("d", "p"), c("p")];
  const layout = layoutOf(commits);
  assert.deepEqual(lanesOf(layout), [0, 1, 2, 0]);
  assert.deepEqual(shape(layout.rows[3]), ["t0>0", "t1>0", "t2>0"]);
});

test("freed lanes are reused leftmost first", () => {
  const commits = [
    c("m3", "m2"),
    c("f2", "f1"),
    c("g1", "m1"),
    c("f1", "m2"),
    c("m2", "m1"),
    c("h1", "m1"),
    c("m1"),
  ];
  const layout = layoutOf(commits);
  assert.deepEqual(lanesOf(layout), [0, 1, 2, 1, 0, 1, 0]);
  assert.equal(layout.laneCount, 3);
});

test("duplicate parents draw one line", () => {
  const layout = layoutOf([c("m", "a", "a"), c("a")]);
  assert.deepEqual(shape(layout.rows[0]), ["b0>0"]);
});

test("colors stay inside the palette and adjacent new lanes differ", () => {
  const commits = [c("m", "a", "b", "d", "e", "f"), c("a"), c("b"), c("d"), c("e"), c("f")];
  const layout = layoutOf(commits, { colors: 3 });
  const colors = layout.rows[0].lines.map((s) => s.color);
  for (let k = 1; k < colors.length; k += 1) assert.notEqual(colors[k], colors[k - 1], `lanes ${k - 1} and ${k}`);
  const single = layoutOf(commits, { colors: 1 });
  assert.ok(single.rows.every((r) => r.color === 0));
});

const fixtureRoot = fileURLToPath(new URL("./.tmp/layout-fixtures", import.meta.url));
let repos;

before(() => {
  repos = buildAll(fixtureRoot);
});

after(() => {
  rmSync(fixtureRoot, { recursive: true, force: true });
});

const FIXTURE_LANES = {
  "linear": 1,
  "branch-merge": 2,
  "long-lived-branches": 2,
  "octopus": 4,
  "criss-cross": 3,
  "multiple-roots": 3,
  "detached-head": 1,
  "many-refs": 1,
  "shallow": 1,
};

for (const name of Object.keys(EXPECTED)) {
  test(`layout of the ${name} fixture is continuous and connects every parent`, () => {
    const text = execFileSync("git", LOG_ARGS, { cwd: repos[name], encoding: "utf8" });
    const commits = parseLog(text);
    assert.equal(commits.length, EXPECTED[name].commits);
    const layout = layoutOf(commits);
    assert.equal(layout.laneCount, FIXTURE_LANES[name], "lane count");
    for (let i = 0; i + 1 < layout.rows.length; i += 1) {
      const lanes = [...laneColors(bottoms(layout.rows[i]), "to", `row ${i}`)].sort((a, b) => a[0] - b[0]);
      for (let k = 1; k < lanes.length; k += 1) {
        if (lanes[k][0] === lanes[k - 1][0] + 1) assert.notEqual(lanes[k][1], lanes[k - 1][1], `row ${i}: adjacent lanes share a color`);
      }
    }
  });
}

test("a 20,000 commit synthetic history lays out in under a second", () => {
  const commits = syntheticHistory(20000);
  const start = performance.now();
  const layout = computeLayout(commits);
  const elapsed = performance.now() - start;
  assert.ok(elapsed < 1000, `took ${elapsed.toFixed(0)} ms`);
  assert.equal(layout.rows.length, 20000);
  checkLayout(commits, layout);
});
