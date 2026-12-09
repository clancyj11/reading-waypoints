import assert from "node:assert/strict";
import { test } from "node:test";
import * as w from "../build-test/waypoint.mjs";

const block = w.renderWaypoint({ dateTime: "2026-12-09 20:15", locationType: "page", location: "142", note: "Grain as taxable" });
const B = "- 2026-12-09 20:15\n\t- p. 142: Grain as taxable";

test("render format", () => assert.equal(block, B));
test("render without note / location", () => {
  assert.equal(w.renderWaypoint({ dateTime: "D", locationType: "percent", location: "42", note: "" }), "- D\n\t- 42%");
  assert.equal(w.renderWaypoint({ dateTime: "D", locationType: "page", location: "", note: "" }), "- D");
});

test("formatLocation strips typed prefixes", () => {
  assert.equal(w.formatLocation("chapter", "chapter 3"), "ch. 3");
  assert.equal(w.formatLocation("location", "location 512"), "loc. 512");
  assert.equal(w.formatLocation("page", "pages 10-12"), "p. 10-12");
  assert.equal(w.formatLocation("page", "p 142"), "p. 142");
  assert.equal(w.formatLocation("page", "p.142"), "p. 142");
  assert.equal(w.formatLocation("percent", "42%"), "42%");
});

test("formatLocation leaves words that merely start like a prefix", () => {
  assert.equal(w.formatLocation("chapter", "Prologue"), "ch. Prologue");
  assert.equal(w.formatLocation("chapter", "Childhood"), "ch. Childhood");
  assert.equal(w.formatLocation("page", "page"), "");
});

test("manual: appends to existing section, before next heading", () => {
  const src = "# Book\n\n## Waypoints\n\n- old\n\t- p. 1: x\n\n## Quotes\n\nq\n";
  const out = w.insertWaypoint(src, block, { path: ["Waypoints"], level: 2 });
  assert.equal(out, "# Book\n\n## Waypoints\n\n- old\n\t- p. 1: x\n" + B + "\n\n## Quotes\n\nq\n");
});

test("level change does not orphan (### in note, H2 configured)", () => {
  const src = "### Waypoints\n";
  assert.equal(w.insertWaypoint(src, block, { path: ["Waypoints"], level: 2 }), "### Waypoints\n\n" + B + "\n");
});

test("duplicates disambiguated by path", () => {
  const src = "# Inspectional\n## Notes\n\n# Analytical\n## Notes\n\n# End\n";
  const out = w.insertWaypoint(src, block, { path: ["Analytical", "Notes"], level: 2 });
  assert.equal(out, "# Inspectional\n## Notes\n\n# Analytical\n## Notes\n\n" + B + "\n\n# End\n");
});

test("path ignores levels", () => {
  const src = "## Analytical\n#### Notes\n";
  assert.ok(w.insertWaypoint(src, block, { path: ["Analytical", "Notes"], level: 2 }).startsWith("## Analytical\n#### Notes\n\n- 2026"));
});

test("fallback: unique text match when parent renamed", () => {
  const src = "# Reading\n## Notes\n";
  assert.equal(w.insertWaypoint(src, block, { path: ["Analytical", "Notes"], level: 2 }), "# Reading\n## Notes\n\n" + B + "\n");
});

test("ambiguous text, parent missing: appended at end of note", () => {
  const src = "# A\n## Notes\n# B\n## Notes\n";
  assert.equal(w.insertWaypoint(src, block, { path: ["Analytical", "Notes"], level: 2 }), src + "\n## Notes\n\n" + B + "\n");
});

test("parent exists without child: created under parent, not borrowed from another parent", () => {
  const src = "# A\n## Notes\n# Analytical\nbody\n## Other\nx\n# Z\n";
  const out = w.insertWaypoint(src, block, { path: ["Analytical", "Notes"], level: 2 });
  assert.equal(out, "# A\n## Notes\n# Analytical\nbody\n## Other\nx\n\n## Notes\n\n" + B + "\n\n# Z\n");
});

test("missing everything: appended at end of note", () => {
  const src = "---\ntitle: x\n---\n# Book\n\ntext\n\n\n";
  assert.equal(w.insertWaypoint(src, block, { path: ["Waypoints"], level: 2 }), "---\ntitle: x\n---\n# Book\n\ntext\n\n## Waypoints\n\n" + B + "\n");
});

test("appends before subheadings of the target", () => {
  const src = "## Waypoints\n- old\n### Archive\nstuff\n## Next\n";
  assert.equal(w.insertWaypoint(src, block, { path: ["Waypoints"], level: 2 }), "## Waypoints\n- old\n" + B + "\n\n### Archive\nstuff\n## Next\n");
});

test("ignores headings in code fences and frontmatter", () => {
  const src = "---\n# not: heading\n---\n```\n## Waypoints\n```\n";
  const out = w.insertWaypoint(src, block, { path: ["Waypoints"], level: 2 });
  assert.ok(out.endsWith("```\n\n## Waypoints\n\n" + B + "\n"));
});

test("CRLF preserved", () => {
  const out = w.insertWaypoint("## Waypoints\r\n", block, { path: ["Waypoints"], level: 2 });
  assert.ok(out.includes("\r\n") && !/[^\r]\n/.test(out));
});

test("template listing flags placeholder headings", () => {
  const t = w.listHeadingTargets("# {{title}}\n## Waypoints\n# Notes\n");
  assert.deepEqual(t.map(x => [x.path.join(">"), x.selectable]), [["{{title}}", false], ["Waypoints", true], ["Notes", true]]);
});

test("template listing: headings under a title placeholder are selectable", () => {
  const t = w.listHeadingTargets("# {{title}}\n\n## Scratchpad\n\n## Related Notes\n").filter(x => x.selectable);
  assert.deepEqual(t.map(x => [x.path, x.level]), [[["Scratchpad"], 2], [["Related Notes"], 2]]);
  const nested = w.listHeadingTargets("# <% tp.file.title %>\n## Analytical\n### Notes\n");
  assert.deepEqual(nested[2].path, ["Analytical", "Notes"]);
});

test("path chosen under a placeholder is found under the real title, every time", () => {
  const src = "# My Book\n## Inspectional\n### Notes\n## Analytical\n### Notes\n";
  const t = { path: ["Analytical", "Notes"], level: 3 };
  const once = w.insertWaypoint(src, block, t);
  assert.equal(once, src + "\n" + B + "\n");
  assert.equal(w.insertWaypoint(once, block, t), src + "\n" + B + "\n" + B + "\n");
});

test("two headings with the name: one is added at the end, then reused", () => {
  const src = "# My Book\n## Scratchpad\n## Part\n### Scratchpad\n";
  const t = { path: ["Scratchpad"], level: 2 };
  const once = w.insertWaypoint(src, block, t);
  assert.equal(once, src + "\n## Scratchpad\n\n" + B + "\n");
  assert.equal(w.insertWaypoint(once, block, t), src + "\n## Scratchpad\n\n" + B + "\n" + B + "\n");
});

test("lastWaypoint reads newest entry", () => {
  const src = "## Waypoints\n- a\n\t- p. 1: one\n- b\n\t- p. 9: two\n";
  assert.deepEqual(w.lastWaypoint(src, { path: ["Waypoints"], level: 2 }), { dateTime: "b", detail: "p. 9: two" });
});

test("progress", () => {
  assert.equal(w.progressFraction("page", 50, 200), 0.25);
  assert.equal(w.progressFraction("percent", "42", null), 0.42);
  assert.equal(w.progressFraction("chapter", 3, 10), null);
});

test("locationValue: numbers become numbers, other text is kept", () => {
  assert.equal(w.locationValue("p. 142"), 142);
  assert.equal(w.locationValue("42.5%"), 42.5);
  assert.equal(w.locationValue("pages 10-12"), "10-12");
  assert.equal(w.locationValue("xii"), "xii");
  assert.equal(w.locationValue("  "), "");
});

test("lastLocation skips entries without a location", () => {
  const t = { path: ["Waypoints"], level: 2 };
  assert.equal(w.lastLocation("## Waypoints\n- a\n\t- p. 9: two: parts\n- b\n\t- just a note: here\n- c\n", t), "p. 9");
  assert.equal(w.lastLocation("## Waypoints\n- a\n\t- 42%\n", t), "42%");
  assert.equal(w.lastLocation("## Waypoints\n\n## Other\n- a\n\t- p. 3\n", t), "");
  assert.equal(w.lastLocation("# Book\n", t), "");
});

test("matchesTag: exact and nested, not partial", () => {
  assert.ok(w.matchesTag(["#books/non-fiction"], "books"));
  assert.ok(w.matchesTag(["#Book"], "#book"));
  assert.ok(!w.matchesTag(["#books/non-fiction"], "book"));
  assert.ok(!w.matchesTag(["#book"], ""));
});

test("matchesFolder: subfolders, not similar names", () => {
  assert.ok(w.matchesFolder("Books/Fiction/A.md", "/Books/"));
  assert.ok(!w.matchesFolder("Bookshelf/A.md", "Books"));
  assert.ok(!w.matchesFolder("A.md", ""));
});

test("matchesProperty: exists, equals, list contains", () => {
  assert.ok(w.matchesProperty({ isbn: null }, "isbn"));
  assert.ok(w.matchesProperty({ type: "Book" }, "type = book"));
  assert.ok(w.matchesProperty({ type: ["note", "book"] }, "type=book"));
  assert.ok(!w.matchesProperty({ type: "film" }, "type=book"));
  assert.ok(!w.matchesProperty({}, "type"));
});

test("headingTarget: template heading only in template mode, manual otherwise", () => {
  const manual = { path: ["Waypoints"], level: 2 };
  const templateHeading = { path: ["Analytical", "Notes"], level: 3 };
  const s = { headingSource: "template", manualHeadingText: "Waypoints", manualHeadingLevel: 2, templatePath: "T.md", templateHeading };
  assert.deepEqual(w.headingTarget(s), templateHeading);
  assert.deepEqual(w.headingTarget({ ...s, headingSource: "manual" }), manual);
  assert.deepEqual(w.headingTarget({ ...s, templateHeading: null }), manual);
});

test("templateHasPath: full path, ignoring case and level", () => {
  const t = "# A\n### notes\n# B\n";
  assert.ok(w.templateHasPath(t, ["A", "Notes"]));
  assert.ok(!w.templateHasPath(t, ["Notes"]));
  assert.ok(!w.templateHasPath(t, ["B", "Notes"]));
});

test("folderFilesFirst: template folders first, order kept, no duplicates", () => {
  const files = ["a.md", "t/x.md", "b.md", "t/sub/y.md"].map(path => ({ path }));
  const order = folders => w.folderFilesFirst(files, folders).map(f => f.path);
  assert.deepEqual(order(["t", "t/sub"]), ["t/x.md", "t/sub/y.md", "a.md", "b.md"]);
  assert.deepEqual(order([]), files.map(f => f.path));
});

test("isTemplatePath: template folders and the chosen template note", () => {
  assert.ok(w.isTemplatePath("bins/templates/book.md", ["bins/templates"], ""));
  assert.ok(w.isTemplatePath("My book template.md", [], "My book template.md"));
  assert.ok(!w.isTemplatePath("bins/templates-old/book.md", ["bins/templates"], ""));
  assert.ok(!w.isTemplatePath("Book.md", [], ""));
});

test("daysBetween and daysLabel", () => {
  assert.equal(w.daysBetween("2026-12-05", "2026-12-09"), 4);
  assert.equal(w.daysBetween("2026-02-28T23:59", "2026-03-01"), 1);
  assert.equal(w.daysBetween("", "2026-12-09"), null);
  assert.equal(w.daysBetween("Dec 5", "2026-12-09"), null);
  assert.deepEqual([-1, 0, 1, 4].map(w.daysLabel), ["today", "today", "yesterday", "4 days ago"]);
});

test("excluded folders: parsed one per line, matched on folder boundaries", () => {
  const folders = w.parseFolderList(" /Templates/ \r\n\n  Archive/Old books\n/\n");
  assert.deepEqual(folders, ["Templates", "Archive/Old books"]);
  assert.deepEqual(w.parseFolderList(""), []);
  assert.ok(w.inAnyFolder("Templates/x.md", folders));
  assert.ok(w.inAnyFolder("Archive/Old books/sub/x.md", folders));
  assert.ok(!w.inAnyFolder("Templates2/x.md", folders));
  assert.ok(!w.inAnyFolder("Archive/x.md", folders));
  assert.ok(!w.inAnyFolder("Templates/x.md", []));
});

test("dateValue: date strings, datetimes and Date objects only", () => {
  assert.equal(w.dateValue("2026-12-05"), "2026-12-05");
  assert.equal(w.dateValue(" 2026-12-05T20:15:00 "), "2026-12-05");
  assert.equal(w.dateValue(new Date("2026-12-05T00:00:00Z")), "2026-12-05");
  for (const v of [null, undefined, "", "soon", "2026-13-45", 2026, true, new Date("x")]) assert.equal(w.dateValue(v), "", String(v));
});

test("isCurrentlyReading: has a last-read date and isn't finished", () => {
  const s = { lastReadProperty: "last", finishedProperty: "completed" };
  const reading = fm => w.isCurrentlyReading(fm, s);
  for (const completed of [false, "false", "no", null, "", undefined]) assert.ok(reading({ last: "2026-12-05", completed }), String(completed));
  assert.ok(reading({ last: "2026-12-05" }));
  for (const completed of [true, "true", "Yes", "2026-12-06"]) assert.ok(!reading({ last: "2026-12-05", completed }), String(completed));
  for (const last of [null, "", "soon", undefined]) assert.ok(!reading({ last, completed: false }), String(last));
  assert.ok(!reading({ "last-read": "2026-12-05" }));
});

test("textValue: text and numbers only", () => {
  assert.deepEqual(["xii", 142, null, undefined, {}, ["a"]].map(w.textValue), ["xii", "142", "", "", "", ""]);
});

test("heatmap: waypointTimes lists the first line of each waypoint", () => {
  const src = "# Book\n\n## Waypoints\n\n- 2026-12-01 20:15\n\t- p. 10\n- 2026-12-03 08:00\n\n## Quotes\n\n- 2026-01-01 not a waypoint\n";
  assert.deepEqual(w.waypointTimes(src, { path: ["Waypoints"], level: 2 }), ["2026-12-01 20:15", "2026-12-03 08:00"]);
  assert.deepEqual(w.waypointTimes("# Book\n", { path: ["Waypoints"], level: 2 }), []);
});

test("heatmap: dayInText finds a date anywhere", () => {
  assert.equal(w.dayInText("[[2026-12-09]] 20:15"), "2026-12-09");
  assert.equal(w.dayInText("Introduction"), "");
  assert.equal(w.dayInText("12026-12-09"), "");
});

test("heatmap: collectReadingDays counts waypoints, and last-read only when no waypoint that day", () => {
  const days = w.collectReadingDays([
    { name: "A", waypointDays: ["2026-12-01", "2026-12-01", ""], lastRead: "2026-12-01" },
    { name: "B", waypointDays: [], lastRead: "2026-12-01" },
    { name: "C", waypointDays: ["2026-11-30"], lastRead: "2026-12-02" },
  ]);
  assert.deepEqual(days.get("2026-12-01"), { count: 3, books: ["A", "B"] });
  assert.deepEqual(days.get("2026-11-30"), { count: 1, books: ["C"] });
  assert.deepEqual(days.get("2026-12-02"), { count: 1, books: ["C"] });
  assert.equal(days.size, 3);
});

test("heatmap: weeks end with today's week and blank out the future", () => {
  // 2026-12-09 is a Wednesday.
  const sun = w.heatmapWeeks("2026-12-09", 2, 0);
  assert.deepEqual(sun[0], ["2026-11-29", "2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"]);
  assert.deepEqual(sun[1], ["2026-12-06", "2026-12-07", "2026-12-08", "2026-12-09", "", "", ""]);
  const mon = w.heatmapWeeks("2026-12-09", 53, 1);
  assert.equal(mon.length, 53);
  assert.equal(mon[52][0], "2026-12-07");
  assert.equal(mon[52][2], "2026-12-09");
  assert.equal(mon[0][0], "2025-12-08");
  assert.equal(w.heatmapWeeks("2027-01-03", 1, 0)[0][0], "2027-01-03"); // crosses a year
});

test("heatmap: levels and streaks", () => {
  assert.deepEqual([0, 1, 2, 3, 4, 9].map(w.heatLevel), [0, 1, 2, 3, 4, 4]);
  const days = new Set(["2026-12-06", "2026-12-07", "2026-12-08"]);
  assert.equal(w.currentStreak(days, "2026-12-09"), 3); // today not read yet
  assert.equal(w.currentStreak(new Set([...days, "2026-12-09"]), "2026-12-09"), 4);
  assert.equal(w.currentStreak(days, "2026-12-10"), 0);
  assert.equal(w.addDays("2026-12-31", 1), "2027-01-01");
});

test("settings: the old single toggle carries over to both new toggles", () => {
  assert.deepEqual(w.migrateSettings({ updateFrontmatter: false, lastReadProperty: "last" }),
    { updateCurrentLocation: false, updateLastRead: false, lastReadProperty: "last" });
  assert.deepEqual(w.migrateSettings({ updateFrontmatter: true }), { updateCurrentLocation: true, updateLastRead: true });
  assert.deepEqual(w.migrateSettings({ updateFrontmatter: true, updateLastRead: false }), { updateCurrentLocation: true, updateLastRead: false });
  assert.deepEqual(w.migrateSettings({ bookValue: "books" }), { bookValue: "books" });
  assert.deepEqual(w.migrateSettings(null), {});
});
