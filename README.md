# gitlane

A small, fast git graph viewer for the desktop, inspired by the VS Code extension
[Git Graph](https://github.com/mhutchie/vscode-git-graph).

> **Status:** early development (pre-0.1). A first working build shows the commit graph,
> ref labels and commit details for any local repository. There is no installer yet. See
> the [roadmap](docs/roadmap.md).

## Goals

- **Lightweight.** Built with [Tauri](https://tauri.app) and plain HTML, CSS and JavaScript.
  No frontend framework, no bundled browser, no runtime dependencies beyond Tauri itself.
- **Readable graph.** Branch lanes, merges, tags and HEAD drawn clearly as SVG.
- **Uses your git.** It runs the `git` already installed on your machine and never
  reimplements git.
- **Read-only first.** v0.1 only displays history. Actions (checkout, new branch and so on)
  come later, driven by feature requests.

## Planned features

| Version | Scope |
|---|---|
| v0.1 | Repository switcher, commit graph, ref labels (branches, tags, HEAD), commit details, refresh |
| v0.2 | Branch filter, search, diff view, large-repo paging |
| v0.3+ | Basic git actions, based on requests |

Full plan and dates: [docs/roadmap.md](docs/roadmap.md).

## Documentation

- [Roadmap](docs/roadmap.md): milestones and timeline
- [Design](docs/design.md): how the app should look and behave
- [Architecture](docs/architecture.md): how the app is put together
- [Graph layout](docs/graph-layout.md): how commits are placed into lanes
- [Development guide](docs/development.md): build, run, test
- [Contributing](CONTRIBUTING.md): branches, commits, pull requests
- [Changelog](CHANGELOG.md)

## Feature requests and bugs

Open an issue using one of the templates. Requests after v0.2 decide what gets built next.

## License

[MIT](LICENSE)
