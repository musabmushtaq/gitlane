# Roadmap

Rough sprint targets. Dates are estimates, not promises. Each milestone is tracked as a
GitHub Milestone with its own issues.

| Milestone | Target | Goal | Done when |
|---|---|---|---|
| M0: Foundation | Week 1 | Repo, docs, CI, an empty Tauri window | App builds and opens on Windows; CI is green |
| M1: Data layer | Week 2 | Run `git log` and parse commits, parents, refs, HEAD | Parser passes tests on all fixture repos |
| M2: Graph layout | Weeks 3-4 | Lane assignment, branch colors, merge and fork lines | Layout passes tests on all fixture shapes |
| M3: v0.1.0 | Week 5 | SVG graph, ref labels, commit details, refresh | Tagged release with a Windows installer |
| M4: v0.2.0 | Weeks 6-7 | Branch filter, search, diff view, large-repo paging | Usable on a repo with 50k+ commits |
| M5: v0.3.0 | Weeks 8+ | First git actions: checkout, new branch, copy hash | Chosen from open feature requests |

## Principles

- Stay small. A new dependency must clearly pay for itself.
- Keep the layout algorithm pure (no I/O) so it is easy to test.
- Windows first, then macOS and Linux.
- Display before actions. Nothing that changes a repository ships before v0.3.

## Out of scope for now

Merge and rebase UIs, conflict resolution, hosting-service integrations (pull requests,
issues), and anything that rewrites history.
