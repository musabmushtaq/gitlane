# Graph layout

How commits become lanes and lines. The layout takes the parsed commit list and returns,
for each row, the commit's lane and the edges to draw. It does no I/O.

## Input and output

Input: commits in display order (newest first, children before parents), each with
`hash` and `parents[]`.

Output per commit (row):

- `lane`: the column where the commit's node sits
- `edges`: segments entering from above, passing through, and leaving below, each with a
  `from` lane, a `to` lane and a color index

## Algorithm (first version)

Walk the commits top to bottom while keeping a list of **active lanes**. Each active lane
holds the hash of the commit it is waiting for.

For each commit:

1. Find all active lanes waiting for this hash. If none, open a new lane (a branch tip).
   If several, the commit is where lines converge (a fork seen from below).
2. The commit's lane is the leftmost waiting lane. Other waiting lanes end here.
3. Replace the commit's lane with its **first parent**. Give each further parent
   (a merge) a lane: reuse one already waiting for that parent, else open a new lane to
   the right.
4. Record edges for this row from the lane state before and after.
5. If a commit has no parents, close its lane.

Colors are assigned per lane when it opens and kept while it continues, so a branch keeps
its color down the page.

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
