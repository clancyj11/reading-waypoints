# Reading Waypoints

Log where you are in a book, when, and a short thought, straight into the
book's own note in Obsidian. Then see every book you're reading in one panel.
Works the same for paper books and ebooks.

## Install

Copy `main.js`, `manifest.json`, and `styles.css` into
`<your-vault>/.obsidian/plugins/reading-waypoints/`, then enable
**Reading Waypoints** under Settings → Community plugins. Requires Obsidian
1.7.2 or later.

## Set up your books

The plugin needs to know which notes are books. By default, that's every note
tagged `#book`. In settings you can change the tag, or use a folder or a
property instead. Nested tags count: `books` also matches `books/fiction`.

Notes in your template folder are never treated as books. To skip other folders
too, list them under **Excluded folders** in settings, one per line.

## Add a waypoint

Run **Add waypoint** from the command palette, or click the bookmark icon in
the ribbon. If the open note is a book, the waypoint goes there. Otherwise you
pick a book first. **Add waypoint to current book** is available only when a
book is open.

Type your location and, if you like, a note. `Enter` saves, and `Shift+Enter`
adds a new line. Either field can be left empty.

Waypoints are added to the end of a list in the book note:

```markdown
## Waypoints

- 2026-12-09 20:15
	- p. 142: Grain as taxable
- 2026-12-10 21:40
	- p. 168
```

## Choose the heading

Waypoints go under a `## Waypoints` heading, which is created if the note
doesn't have one. To use another heading, set **Heading source** in settings:

- **Manual**: type the heading, and pick the level to use if it has to be
  created.
- **From book template**: choose your template note, then one of its headings.
  Headings containing a placeholder, such as `# {{title}}`, can't be chosen,
  but the headings under them can.

## Currently reading panel

Run **Open currently reading panel** to list the books you're reading, most
recent first. A book appears once its `last-read` property has a date, which
happens with your first waypoint. It leaves the list when you check its
`completed` property. Each book shows its progress, last waypoint and when you last
read it. Click the title to open the note, or **+** to add a waypoint.

## Reading heatmap

Turn on **Show reading heatmap** in the settings to see the days you read as a GitHub-style grid. It shows at the top of the currently reading panel, as many weeks as fit, and in any note where you add this code block:

````
```reading-heatmap
```
````

A day counts as read when a book has a waypoint dated that day, or when that day is the book's last read date. Darker squares mean more waypoints. Hover over a square to see which books you read, and click it to open them. The heatmap is off by default.

## Properties

| Property | Example | Used for |
|----------|---------|----------|
| `location-type` | `percent` | `page` (default), `percent`, `location` (Kindle) or `chapter` |
| `total-pages` | `336` | Works out progress for pages and Kindle locations |
| `total-location` | `5120` | Used instead of `total-pages` for Kindle locations, if present |
| `current-location` | `142` | Set with each waypoint that has a location |
| `last-read` | `2026-12-09` | Set with each waypoint. Puts the book in the panel |
| `completed` | `true` | Takes the book out of the panel. Also accepts `yes` or a date |

You can rename all of these except `total-location` in settings. To stop the
plugin changing a property, turn off **Update current location** or **Update
last read date**. If you don't want progress bars at all, turn off **Track
progress**, which also hides the current location and total pages settings. With the last read date off, new books only appear in the
panel if you fill in `last-read` yourself. Books tracked by
chapter don't show a progress bar.

## Development

```sh
npm ci          # install dependencies
npm run dev     # rebuild main.js on change
npm run build   # type-check and build main.js
npm test        # run the test suite
```

Releases are built by CI: push a tag matching the version in `manifest.json`
(e.g. `0.1.1`) and the release workflow publishes `main.js`, `manifest.json`
and `styles.css`.
