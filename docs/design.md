# Design

How gitlane should look and behave. This is a plan, not a description of what exists yet.
The milestones that build it are in the [roadmap](roadmap.md).

## Principles

- **Minimal.** The graph is the product. Everything else stays quiet until it is needed.
- **One window, no sidebar.** Repositories are chosen from a switcher at the top, so the
  graph gets the full width.
- **Calm and readable.** Thin lines, soft colors, generous spacing, no heavy boxes.
- **Fast to use from the keyboard.** Every common action has a shortcut.
- **Light and dark.** Both follow the operating system setting.

## Layout

```
┌──────────────────────────────────────────────────────────┐
│ gitlane ▾ [repo-name]            filter…            ⚙     │  top bar
├──────────────────────────────────────────────┬───────────┤
│  ●─┐  add lane assignment      main  v0.1    │ details   │
│  │ ●  fix parser edge case                   │ (opens on │
│  ●─┘  merge branch 'feature'                 │  select)  │
│  ●    initial commit                          │           │
└──────────────────────────────────────────────┴───────────┘
```

- **Top bar.** The repository switcher on the left, a filter field in the middle, and a
  settings button on the right.
- **Graph.** One row per commit with the lanes on the left, then the message, ref labels,
  author and date. It takes the full width.
- **Details panel.** Slides in from the right when a commit is selected and closes with
  `Esc`. It shows the full message, hash, parents, author, date and changed files.

## Repository switcher

The repository name in the top bar opens a dropdown, in the same style as a title menu:

1. A search field that filters the list as you type.
2. **Recent**: repositories opened before, most recent first.
3. **Found**: repositories discovered in the scan folders (see below).
4. **Open folder…** to pick any repository.
5. **Add scan folder…** to add a parent folder, such as `C:\src`, to scan.

Selecting a repository loads its graph. The last repository opened is restored on start.

### Finding repositories

- A scan folder is searched two levels deep for directories that contain `.git`. The scan
  is read-only and runs in the backend, so the interface stays responsive.
- Repositories that no longer exist are dropped from the list the next time it is shown.
- The list of recent repositories and scan folders is stored as a small JSON file in the
  application's config folder. No database and no extra plugin are needed for that.
- The folder picker for **Open folder…** needs a native dialog. The first-party Tauri
  dialog plugin does this. It is a proposed dependency and is not added until it is
  approved. Without it, a path can be pasted into a text field.

## Look

- **Type.** System fonts, 14 px body text, a monospace face for hashes.
- **Color.** A warm neutral palette. Branch colors are muted and distinct enough to tell
  apart, with the current branch emphasised.
- **Shape.** Small round commit nodes, thin lines with rounded corners at forks and merges.
  Ref labels are small pills.
- **Depth.** Thin 1 px borders and light dividers instead of shadows and boxes.
- **Motion.** Short, subtle transitions for the details panel and the dropdown. Respect the
  reduced-motion setting.
- **Themes.** All colors are CSS variables, with a light and a dark set selected by the
  operating system preference.

## Keyboard

| Key | Action |
|---|---|
| `j` / `k` or arrows | Move the selection down and up |
| `Enter` | Open the details panel |
| `Esc` | Close the details panel or the dropdown |
| `/` | Focus the filter |
| `Ctrl+O` | Open the repository switcher |
| `Ctrl+R` | Refresh |

## Accessibility

- All controls reachable by keyboard, with a visible focus ring.
- Text contrast meets WCAG AA in both themes.
- Colors are never the only way to tell branches apart; hovering a commit highlights its
  lane.

## Out of scope for the first release

Tabs for several repositories at once, drag and drop of folders, themes beyond light and
dark, and any control that changes a repository (those arrive from v0.3, see the roadmap).
