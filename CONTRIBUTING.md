# Contributing to gitlane

Thanks for helping. The project is small on purpose, so a few rules keep it that way.

## Ground rules

- Keep it lightweight. Avoid new dependencies unless they clearly pay for themselves.
- Keep the layout code pure (no file, process or UI access) so it stays testable.
- Open an issue before starting anything larger than a small fix.

## Branches

| Branch | Purpose |
|---|---|
| `main` | Released or release-ready work. Changes arrive only through pull requests from `dev`. |
| `dev` | Integration branch. Finished task branches are merged here. |
| `docs` | Integration branch for documentation. Merged into `dev` when a batch of docs is ready. |
| `<type>/<topic>` | Short-lived code branches cut from `dev`, for example `feat/lane-assignment`. |
| `docs-<topic>` | Short-lived documentation branches cut from `docs`, for example `docs-architecture`. |

```
docs-<topic> ──▶ docs ──▶ dev ◀── feat/<topic>
                          │
                          ▼
                         main
```

Documentation branches use a dash instead of a slash because git cannot hold both a
branch named `docs` and one named `docs/...`.

Never commit directly to `main`, `dev` or `docs`.

## Workflow

1. Pick or open an issue.
2. Cut a branch. Code branches come from `dev`: `git switch -c feat/lane-assignment dev`.
   Documentation branches come from `docs`: `git switch -c docs-architecture docs`.
3. Make small, focused commits.
4. Open a pull request into the branch you cut from (`dev` for code, `docs` for docs).
   Fill in the template.
5. Maintainers merge with a merge commit (no squash, no rebase).
6. When a batch of docs is ready, `docs` is merged into `dev`.
7. Release-ready work goes from `dev` to `main` in a pull request, then gets tagged.

## Commit messages

[Conventional Commits](https://www.conventionalcommits.org/), lowercase, imperative, no
trailing period:

```
feat(layout): assign lanes to first-parent chains
fix(parser): handle commits with no parents
docs: describe the fixture repos
```

Types: `feat`, `fix`, `refactor`, `docs`, `test`, `chore`, `perf`, `build`, `ci`.

## Tests

Run the checks listed in the [development guide](docs/development.md) before opening a
pull request. Changes to the parser or layout need a test, ideally a new fixture repo
that reproduces the history shape.

## Reporting bugs and requesting features

Use the issue templates. For bugs, include your OS, git version and, if possible, the
history shape that breaks (a description of the branches and merges is enough).
