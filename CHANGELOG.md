# Changelog

All notable changes are listed here. Format follows
[Keep a Changelog](https://keepachangelog.com/), versions follow
[Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.1.0] - 2026-12-02

### Added
- Tauri application skeleton that opens an empty window.
- CI workflow running the frontend tests and a Rust check.
- Reproducible fixture repositories for each history shape the layout must handle.
- Project documentation: README, roadmap, contributing guide, architecture and layout notes.
- Git log parser that turns `git log` output into commit objects with parents and refs.
- Integration test that parses every fixture repository with the real git log format.
- Backend commands to open a repository, read its log, remotes and commit details, scan a
  folder for repositories, and save the app state.
- Graph layout that places commits in lanes and computes the lines between them, with
  stable branch colors.
- App shell: top-bar repository switcher with recent and found repositories, commit filter,
  SVG graph with virtual scrolling, commit details panel, light and dark themes, and
  keyboard shortcuts.
- Selecting a commit (by click or keyboard) highlights its lane from where it starts to
  where it ends and dims the others. `Esc` clears it.
- Native folder picker for "Open folder…" and "Add scan folder…", and an Open item for a
  full path typed into the switcher search.
- Settings popover in the top bar: theme (system, light or dark), relative or absolute dates,
  scan folder management and the app version.
