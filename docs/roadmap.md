# Roadmap

Rough sprint targets. Dates are estimates, not promises. Each milestone is tracked as a
GitHub Milestone with its own issues. The look and behavior of the app are in the
[design notes](design.md).

| Milestone | Target | Goal | Done when | Status |
|---|---|---|---|---|
| M0: Foundation | Week 1 | Repo, docs, CI, an empty Tauri window | App builds and opens on Windows; CI is green | Done |
| M1: Data layer | Week 2 | Parse `git log`, fixture repos, and backend commands that run git | Parser passes tests on all fixture repos; backend returns the log and a commit's details for a chosen folder | Done |
| M1.5: App shell | Week 3 | Top bar with the repository switcher, recent list, scan folders, light and dark themes, empty graph pane | A repository can be picked from the list or opened by folder, and the choice is remembered | Done |
| M2: Graph layout | Weeks 3-4 | Lane assignment, branch colors, merge and fork lines | Layout passes tests on all fixture shapes | Done; lane compaction is still open |
| M3: v0.1.0 | Week 5 | SVG graph, ref labels, commit details panel, refresh | Tagged release with a Windows installer | Release candidate: features done, installers built in CI; tag after the release PR is merged |
| M4: v0.2.0 | Weeks 6-7 | Branch filter, search, diff view, large-repo paging, compact layout storage and lane compaction | Usable on a repository with 50k+ commits | Planned |
| M5: v0.3.0 | Weeks 8+ | First git actions: checkout, new branch, copy hash | Chosen from open feature requests | Planned |

M1.5 and M2 do not depend on each other, so they can be built in parallel once the backend
commands from M1 exist.

## v0.1.0 release check

The app was run inside Tauri on local repositories and on a clone of git/git (86,479
commits, up to 282 lanes). Everything works, including the folder picker, settings, lane
highlight and commit details. The large repository showed what v0.2 has to fix:

| Step on git/git | Time |
|---|---|
| `git log` in the backend | 2.1 s |
| Parse | 0.1 s |
| Layout | 1.4 s |
| Open to first rows drawn | 3.7 s |

- **Memory.** The layout keeps a segment for every lane in every row, about 21 million
  segments for git/git, and the page used about 0.9 GB. Repositories with a few thousand
  commits and a handful of lanes are not affected.
- **Lanes.** Without lane compaction a history like git/git's spreads to hundreds of lanes.
  The lane column is capped at 40% of the window so messages stay readable.

Left before the tag: merge the release pull request, tag `v0.1.0` and publish the draft
release that the Release workflow creates.

## Principles

- Stay small. A new dependency must clearly pay for itself.
- Keep the layout algorithm pure (no I/O) so it is easy to test.
- Windows first, then macOS and Linux.
- Display before actions. Nothing that changes a repository ships before v0.3.

## Decisions

- **Folder dialog.** The first-party Tauri dialog plugin provides the native folder picker
  (added for v0.1.0). A full path can still be typed or pasted into the switcher.
- **Installers.** Built by the Release workflow in GitHub Actions, not on a developer
  machine, so every release is built the same way.

## Open questions for v0.2

- **Layout storage.** Store each lane as one vertical run with a start and end row, and
  build a row's segments only when the row is drawn. This changes the layout output
  described in [graph layout](graph-layout.md), so it is planned before it is built.

## Out of scope for now

Merge and rebase UIs, conflict resolution, hosting-service integrations (pull requests,
issues), tabs for several repositories, and anything that rewrites history.
