# Graph layout

How commits become lanes and lines. `src/layout.js` takes the parsed commit list and
returns, for each row, the commit's lane and the line segments to draw in that row. It is a
pure ES module: no I/O, no DOM and no Node APIs, so it runs in the browser and in tests.

## Input and output

```
computeLayout(commits, options?) -> { rows, laneCount }
```

Input: the array from `parseLog`, in display order (newest first, children before parents,
as `git log --date-order` prints them). Only `hash` and `parents` are read. A parent that is
not in the list (shallow clone, or a later page) is drawn as a line that runs to the bottom
of the list. Duplicate parent hashes on one commit are drawn once.

`options.colors` is the palette size (default 8). Color indexes are `0..colors-1`.

Output: `rows[i]` belongs to `commits[i]`:

```
Row     = { hash, lane, color, track, lines: Segment[] }
Segment = { from, to, half: 'top' | 'bottom', color, track }
```

- `lane`: the column of the commit's node, 0 being the leftmost.
- `color`: the color index of the node, which is the color of the lane it sits in.
- `track`: an id for one run of a lane, from the commit that opens it down its first
  parents until it ends or joins another lane. A segment has the track of the lane it
  belongs to; a merge line has the track of the lane it runs into. The app highlights a
  track when the pointer is over one of its commits. Colors repeat, tracks do not.
- `lines`: the segments drawn inside this row's band. The band runs from y=0 (top) to y=1
  (bottom) and the node sits at y=0.5. A `top` segment runs from (x=`from`, y=0) to
  (x=`to`, y=0.5); a `bottom` segment from (x=`from`, y=0.5) to (x=`to`, y=1). x values
  are lane indexes.

Every segment is one of four kinds:

| Kind | Half | Shape |
|---|---|---|
| Pass-through | top and bottom | `from === to`, not the node lane |
| Line into the node | top | `to === lane` (a child's line arriving) |
| First parent | bottom | `from === to === lane` |
| Other parent | bottom | `from === lane`, `to` is the lane of that parent's line |

`laneCount` is one more than the highest lane used by any node or segment: 0 for an empty
list, at least 1 otherwise.

Rules the output keeps, checked by `tests/layout.test.js` on every fixture:

- The first row has no top segments. The last row has bottom segments only for parents
  that are missing from the list.
- Continuity: at every row boundary, the lanes reached by row i's bottom segments are
  exactly the lanes that row i+1's top segments start from, with the same color per lane.
  Row i+1 has one top segment per lane. Row i usually has one bottom segment per lane too;
  the one exception is a merge line that joins a lane already waiting for that parent, where
  the merge line and the straight pass-through both end on that lane, in its color.
- Every parent in the list is reached by following its line down from the child, and a
  line keeps its color from the row it opens in to the row it ends in.

## Algorithm

Walk the commits top to bottom while keeping a list of lanes. A lane is either free or
holds the hash it is waiting for and its color. For each commit:

1. Its lane is the leftmost lane waiting for its hash. If no lane is waiting, the commit is
   a branch tip: it takes the leftmost free lane (or a new one on the right) and a new color.
2. Top segments: every busy lane draws one. Lanes waiting for this commit bend into the node
   and are freed; all others pass straight through.
3. The node's lane now waits for the **first parent** and keeps its color, so a first-parent
   chain is a straight line in one color. This happens even if another lane already waits
   for the same parent; the two meet at the parent's row (step 1), where the leftmost wins.
4. Each further parent (a merge) joins the leftmost lane already waiting for it. If there is
   none, it opens the leftmost free lane with a new color. Lanes freed in step 2 count as
   free, which keeps the graph narrow.
5. Bottom segments: every busy lane passes straight down, except lanes opened in step 4,
   which start at the node. Then one segment runs from the node to each further parent's
   lane, in that lane's color.
6. A commit with no parents leaves its lane free. Free lanes at the right edge are dropped.

Linear history therefore uses exactly one lane, and a lane freed by a converging or ending
branch is the first one reused.

Colors are picked when a lane opens and kept until it ends. The picker walks the palette
from a rotating start and takes the first color not used by the lanes on either side (nor,
for a merge line, by the merging node), preferring one that no busy lane uses. With more
busy lanes than colors some lanes share a color, but neighbours rarely do.

Each row costs O(busy lanes), so the whole layout is O(commits × lanes). A synthetic
history of 50,000 commits with up to 16 concurrent branches lays out in under 100 ms in
Node; the tests assert 20,000 commits finish in under a second.

## Shapes the tests must cover

| Fixture | Builder | Why |
|---|---|---|
| Linear history | `buildLinear` | Baseline: one lane |
| Single branch and merge | `buildBranchMerge` | Fork and merge lines |
| Two long-lived branches | `buildLongLivedBranches` | Lane stability over many rows |
| Octopus merge | `buildOctopus` | A commit with three or more parents |
| Criss-cross merges | `buildCrissCross` | Lines that cross |
| Multiple root commits | `buildMultipleRoots` | Lanes that start unrelated |
| Detached HEAD | `buildDetachedHead` | Ref labels without a branch |
| Many tags and branches on one commit | `buildManyRefs` | Label layout |
| Shallow clone | `buildShallow` | Parents that are missing from the list |

Each fixture is built by a function in `tests/fixtures/build.js`, so the history is
reproducible: dates, author and git config are fixed, and the same code gives the same
hashes. `node tests/fixtures/build.js [outDir]` generates all of them (default
`tests/.tmp/fixtures`). `EXPECTED` in the same file records the commit, merge and root
counts, branches and tags of each shape for the tests to check.

## Known hard parts

- Keeping the lane count small on busy histories (lane reuse and compaction).
- Handling parents that lie beyond the current page when paging.
- Stable colors when new commits are added at the top after a refresh.
