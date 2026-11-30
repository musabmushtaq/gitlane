# Architecture

gitlane is a [Tauri](https://tauri.app) app: a small Rust backend and a plain
HTML/CSS/JavaScript frontend rendered by the operating system's own webview.

## Layers

```
 frontend (webview)             backend (Rust)             your machine
┌──────────────────┐  invoke  ┌───────────────────┐  exec  ┌─────────┐
│ ui: list + SVG   │ ───────▶ │ commands          │ ─────▶ │  git    │
│ layout (pure JS) │ ◀─────── │ run git, return   │ ◀───── │  CLI    │
└──────────────────┘   JSON   │ raw text          │  text  └─────────┘
                              └───────────────────┘
```

| Layer | Responsibility | Notes |
|---|---|---|
| Backend commands | Run `git` with fixed arguments in a chosen repository and return its output | No parsing logic; no git library |
| Parser | Turn `git log` output into commit objects (hash, parents, refs, author, date, subject) | Pure JS, tested on fixture repos |
| Layout | Assign each commit a lane and compute the lines between commits | Pure JS, no I/O, see [graph-layout.md](graph-layout.md) |
| Renderer | Draw rows and SVG lanes, labels and selection | Only layer that touches the DOM |

## Proposed layout

```
src/                 frontend
  index.html
  main.js            wiring and state
  parser.js          git log text -> commits
  layout.js          commits -> lanes and edges (pure)
  render.js          lanes and rows -> DOM/SVG
  style.css
src-tauri/           backend
  src/main.rs        command definitions
tests/
  fixtures/          scripts that build repos with specific histories
  parser.test.js
  layout.test.js
docs/
```

Tests use Node's built-in test runner, so there are no JS test dependencies.

## Data flow

1. The user picks a repository from the switcher or opens a folder.
2. The frontend asks the backend for the log and the ref list.
3. The backend runs `git log --all --date-order` with a fixed `--format` and returns text.
4. The parser produces commit objects. The layout assigns lanes. The renderer draws rows.
5. Selecting a commit asks the backend for `git show` details, shown in a side panel.

## Log format

The backend runs this command and returns the output untouched:

```
git log --all --date-order --format=%x1e%H%x1f%P%x1f%an%x1f%ae%x1f%at%x1f%D%x1f%s
```

`src/parser.js` exports the format as `LOG_FORMAT` and the arguments as `LOG_ARGS`, so the
backend and the parser share one definition.

Each record starts with the Record Separator (U+001E). Fields inside a record are split by
the Unit Separator (U+001F). Neither character can appear in a subject, name or ref, so no
quoting is needed. Fields, in order:

| Field | Git placeholder | Notes |
|---|---|---|
| hash | `%H` | Full hash |
| parents | `%P` | Space-separated full hashes; empty for a root commit |
| author | `%an` | Author name |
| email | `%ae` | Author email |
| timestamp | `%at` | Author time, unix seconds |
| refs | `%D` | For example `HEAD -> main, tag: v1.0, origin/main` |
| subject | `%s` | First line of the message |

`parseLog(text)` returns commits in the order git printed them (newest first):

```
Commit = { hash, parents: string[], author, email, timestamp: number, refs: Ref[], subject }
Ref    = { type: 'head' | 'branch' | 'remote' | 'tag', name: string, current?: boolean }
```

Ref rules:

- `HEAD -> main` gives a `head` ref named `HEAD` and a `branch` ref `main` with `current: true`.
- A bare `HEAD` (detached) gives only the `head` ref.
- `tag: v1.0` gives a `tag` ref named `v1.0`.
- A name with a slash, such as `origin/main` or `origin/HEAD`, is a `remote` ref and keeps its
  prefix. Any other name is a local `branch`.
- `%D` does not say which names are remotes, so a local branch like `feat/x` looks like a
  remote. Pass the remote names, `parseLog(text, { remotes: ['origin'] })`, to classify
  by remote name instead. Backend code that knows the remotes should do this.

The parser skips records with no hash or too few fields, accepts CRLF line endings, and
returns `[]` for empty input.

## Design decisions

- **Shell out to git.** It matches what users already trust, supports every repo feature,
  and avoids bundling a git library.
- **No frontend framework.** The UI is one list plus SVG. A framework would be the largest
  dependency in the project for very little benefit.
- **Pure layout.** The layout is the hardest part to get right and the easiest to test
  when it takes data in and returns data out.
- **Read-only until v0.3.** The backend exposes read commands only.
- **Paging.** Large histories are loaded in pages, so opening a big repo stays fast.
