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

| Fixture | Why |
|---|---|
| Linear history | Baseline: one lane |
| Single branch and merge | Fork and merge lines |
| Two long-lived branches | Lane stability over many rows |
| Octopus merge | A commit with three or more parents |
| Criss-cross merges | Lines that cross |
| Multiple root commits | Lanes that start unrelated |
| Detached HEAD | Ref labels without a branch |
| Many tags and branches on one commit | Label layout |
| Shallow clone | Parents that are missing from the list |

Each fixture is built by a script in `tests/fixtures/`, so the history is reproducible.

## Known hard parts

- Keeping the lane count small on busy histories (lane reuse and compaction).
- Handling parents that lie beyond the current page when paging.
- Stable colors when new commits are added at the top after a refresh.
