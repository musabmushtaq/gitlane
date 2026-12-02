# Roadmap

Rough sprint targets. Dates are estimates, not promises. Each milestone is tracked as a
GitHub Milestone with its own issues. The look and behavior of the app are in the
[design notes](design.md).

| Milestone | Target | Goal | Done when | Status |
|---|---|---|---|---|
| M0: Foundation | Week 1 | Repo, docs, CI, an empty Tauri window | App builds and opens on Windows; CI is green | Done |
| M1: Data layer | Week 2 | Parse `git log`, fixture repos, and backend commands that run git | Parser passes tests on all fixture repos; backend returns the log and a commit's details for a chosen folder | Done |
| M1.5: App shell | Week 3 | Top bar with the repository switcher, recent list, scan folders, light and dark themes, empty graph pane | A repository can be picked from the list or opened by folder, and the choice is remembered | Done, without a native folder dialog (paths are typed or pasted) |
| M2: Graph layout | Weeks 3-4 | Lane assignment, branch colors, merge and fork lines | Layout passes tests on all fixture shapes | Done; lane compaction is still open |
| M3: v0.1.0 | Week 5 | SVG graph, ref labels, commit details panel, refresh | Tagged release with a Windows installer | In progress: graph, labels, details and refresh work; installer and release remain |
| M4: v0.2.0 | Weeks 6-7 | Branch filter, search, diff view, large-repo paging | Usable on a repository with 50k+ commits | Planned |
| M5: v0.3.0 | Weeks 8+ | First git actions: checkout, new branch, copy hash | Chosen from open feature requests | Planned |

M1.5 and M2 do not depend on each other, so they can be built in parallel once the backend
commands from M1 exist.

## Left for v0.1.0

- Windows installer build and a first tagged release.
- Highlight a commit's lane on hover (from the design notes).
- A settings button in the top bar; refresh currently sits there instead.
- Check the app inside Tauri on several real repositories, including a large one.

## Principles

- Stay small. A new dependency must clearly pay for itself.
- Keep the layout algorithm pure (no I/O) so it is easy to test.
- Windows first, then macOS and Linux.
- Display before actions. Nothing that changes a repository ships before v0.3.

## Open decisions

- **Folder dialog.** Opening an arbitrary folder needs a native picker. The first-party
  Tauri dialog plugin is the proposed way. It adds one dependency and is not added until
  approved. Until then, a path can be typed or pasted.

## Out of scope for now

Merge and rebase UIs, conflict resolution, hosting-service integrations (pull requests,
issues), tabs for several repositories, and anything that rewrites history.
