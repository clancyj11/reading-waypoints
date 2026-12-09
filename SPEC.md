# Reading Waypoints — Obsidian Plugin Spec (v1)

## Purpose
A standalone Obsidian plugin for quickly logging reading "waypoints" (where you are in a book, when, and a short thought) into the book's own note, and for seeing every book in progress at a glance. Not tied to a particular reading method; works the same for paper books and ebooks.

Origin: grew out of a broader idea for an Adler-style reading companion. That was dropped as too prescriptive for most users. Waypoints is the general-purpose piece.

## Decisions made
- **Standalone plugin, fresh folder.** It doesn't reuse the Simple Flashcards codebase. Stack: Obsidian's standard TypeScript sample-plugin setup (TypeScript + esbuild, `obsidian` package as an external).
- **Storage lives inside the user's book note.** No separate log files.
- **Waypoints are appended under a configurable heading.** There are two ways to choose it:
  - **Manual (default):** heading text (default `Waypoints`) and heading size (H1, H2 or H3).
  - **From a book template:** the user picks their book template note, then picks one of its headings from a dropdown. Waypoints go under that heading in each book note.
- **Ignore any personal vault SOP for now.** Defaults should be generic.

## Waypoint format (as specified by the user)
```
## Waypoints

- <DATETIME>
	- <PAGE #>: <NOTE>
- <DATETIME>
	- <PAGE #>: <NOTE>
```
- Top-level bullet = datetime (format configurable, default `YYYY-MM-DD HH:mm`, using moment format).
- Nested bullet = `<location>: <note>`, indented with a tab (Obsidian's default list indent).
- The location label depends on the book's location type: `p. 142`, `42%`, `loc. 1234`, `ch. 3`.
- If the note is empty, the nested bullet shows only the location. If the location is empty, it shows only the note. If both are empty, the entry is just the datetime bullet.
- Multi-line notes are collapsed to one line.
- New entries go at the end of the section (chronological order, newest last).

## Heading target
- The target is stored as a **heading path**: the heading texts from the outermost ancestor down to the chosen heading, e.g. `["Analytical", "Notes"]` (shown as `Analytical > Notes`). Manual mode uses a one-element path, `["Waypoints"]`.
- Why a path rather than the heading text alone: a template can repeat the same heading text under different parents (e.g. `## Notes` under both `# Inspectional` and `# Analytical`). A text-only match would pick the first one.
- The chosen heading's level is stored too, but it is **only used when the heading has to be created**.

## Insertion rules
- **Levels are ignored when matching** (only texts are compared, case-insensitively), so changing a heading's size doesn't orphan existing notes.
- Skip YAML frontmatter and fenced code blocks when scanning for headings.
- Resolution order:
  1. **Full path match.** If there are several, the first one wins.
  2. **End of path match.** The path may sit under extra headings in the note, such as the book title that a template's `# {{title}}` becomes. Match a heading whose path ends with the stored path, but only if **exactly one** does.
  3. **Parent exists, child missing.** Create the heading at the end of the parent's section (before the next heading of the same or a higher level than the parent), at the stored level. Don't borrow a same-named heading from a different parent.
  4. **Parent missing** (e.g. renamed in an older note). Match the heading text alone, but only if **exactly one** heading in the note has that text.
  5. **Otherwise** create the heading at the end of the note, at the stored level. Later waypoints reuse it: if the note's last heading is at least the third with that text, it is the match.
- Entries are appended at the end of the target heading's **own** content: before its first subheading if it has any, otherwise before the next heading of any level. This keeps the list contiguous.
- Trailing blank lines are trimmed before appending. A blank line is kept between the heading and the first entry, and before the next heading.
- Preserve the file's line endings (LF or CRLF).
- Use `app.vault.process()` for body edits (atomic) and `app.fileManager.processFrontMatter()` for frontmatter.

## Features (v1)
1. **Add waypoint** (command + ribbon icon):
   - If the active note is a book note, use that book. Otherwise open a fuzzy book picker.
   - A modal with a location input (placeholder shows the last location) and a note textarea. Enter submits; Shift+Enter adds a newline.
   - Must work on mobile.
2. **Add waypoint to current book** (command, only available when the active note is a book).
3. **Currently Reading panel** (sidebar ItemView + "open panel" command):
   - Lists books in progress: the last-read property has a date **and** the finished property is not true. Every waypoint sets the last-read date (when that update is on), so books appear without any setup.
   - Finished means a ticked checkbox, `true`, `yes` or a date. Missing, empty or `false` means not finished.
   - Sorted by last-read date, newest first.
   - Each row shows the title (click to open), a progress bar when it can be computed, the last waypoint, days since last read, and a "+" button to add a waypoint.
   - Refreshes on metadata-cache changes (debounced).
4. **Frontmatter updates** (one toggle each, since 0.2; the old single toggle carries over to both). On each waypoint, set `current-location` and `last-read`. Read `total-pages` for progress. All property names are configurable.

## Book identification (configurable)
Mode: **tag** (default, e.g. `book`, matching nested tags like `books/non-fiction` if the value is `books`), **folder** (path prefix) or **frontmatter property** (property exists, or equals a value).

Notes in a template folder (core Templates or Templater), and the chosen book template note, are never treated as books. Neither are notes in the **excluded folders** set by the user. These are matched on folder boundaries: `Templates` excludes `Templates/x.md` but not `Templates2/x.md`.

## Location types
`page` (default), `percent`, `location` (Kindle), `chapter`. Set per book through a frontmatter property (default name `location-type`). Accepted aliases: paper/print/pdf → page; kindle/loc → location; % → percent; ch → chapter. Falls back to the default type in settings.

Progress:
- percent → the value itself
- page/location → `current-location / total-pages` (for Kindle locations, `total-location` is used instead if present)
- chapter → no bar

## Template-based heading selection (settings UI)
- **Heading source** toggle: Manual / From book template.
- **Book template note:** a fuzzy file picker over markdown files. If the core Templates plugin or Templater has a template folder set, list that folder's files first.
- **Waypoint heading:** a dropdown of the template's headings, indented by level and shown as `## Notes`. Selecting one stores its path and level.
- Headings containing template placeholders (`{{…}}` or Templater's `<%…%>`) are **shown but not selectable**. Their text changes per note, so they can't be matched reliably.
- Headings that sit under a placeholder heading **are selectable**. The placeholder is left out of the stored path: `## Scratchpad` under `# {{title}}` is stored as `["Scratchpad"]`.
- The selection is stored as a path, not as a link to the template. Later edits to the template don't move existing waypoints.
- When the settings tab opens, re-read the template. If the stored path no longer exists there (or the template file is gone), show a warning under the dropdown. Insertion still works with the stored path, following the resolution order above.
- Manual mode stays available and is the default. Nobody needs a template.

## Settings list
| Setting | Default |
|---|---|
| Heading source | Manual (choices: Manual, From book template) |
| Waypoint heading text (manual) | `Waypoints` |
| Heading level (manual) | H2 (choices: H1, H2, H3) |
| Book template note (template mode) | none |
| Waypoint heading from template (template mode) | none; stored as `{ path: string[], level: number }` |
| Datetime format | `YYYY-MM-DD HH:mm` |
| Book identification mode | tag |
| Book identification value | `book` |
| Excluded folders | none (one folder path per line) |
| Location-type property | `location-type` |
| Default location type | page |
| Track progress (progress bars; hides location/total settings when off) | on |
| Update current location on waypoint | on |
| Update last-read date on waypoint | on |
| Current-location property | `current-location` |
| Last-read property | `last-read` (date only) |
| Finished property | `completed` (read only) |
| Total-pages property | `total-pages` |

## Reading heatmap (0.2)
- Off by default, behind the **Show reading heatmap** setting.
- Shown at the top of the currently reading panel, and in notes through a `reading-heatmap` code block.
- A day is read when any book (finished or not) has a waypoint dated that day, or has that day as its last-read date. Waypoint dates are read with the date and time format, falling back to the first `YYYY-MM-DD` in the line.
- Shade = waypoints that day (a last-read date with no waypoint that day counts as one), capped at four levels. Uses the theme accent colour.
- Shows as many weeks as fit, up to 53. Weeks start on the locale's first day. Footer: days read in the range, current streak, legend.
- Hover lists the books; click opens the book, or a menu when there are several.

## Out of scope for v1
Reading statistics, highlight import, export to Simple Flashcards, reading-method structure (Adler), syncing with external services.

## Later ideas
- Export waypoints or notes as Simple Flashcards cards.
- Embedding today's waypoints in the daily note.
- An optional Adler template layered on top (personal use).
