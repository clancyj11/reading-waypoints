// Pure logic: no Obsidian imports, so it can be unit-tested in Node.

export type LocationType = "page" | "percent" | "location" | "chapter";

export const LOCATION_TYPES: LocationType[] = ["page", "percent", "location", "chapter"];

export interface WaypointEntry {
	dateTime: string; // already formatted
	locationType: LocationType;
	location: string; // raw user input, e.g. "142"
	note: string;
}

/**
 * Where waypoints go. `path` is the heading texts from the outermost ancestor down to the
 * target heading, e.g. ["Analytical", "Notes"]. Manual mode uses a one-element path.
 * `level` is only used when the heading has to be created.
 */
export interface HeadingTarget {
	path: string[];
	level: number;
}

export function normaliseLocationType(value: unknown, fallback: LocationType): LocationType {
	if (typeof value !== "string") return fallback;
	const v = value.trim().toLowerCase();
	const aliases: Record<string, LocationType> = {
		page: "page", pages: "page", paper: "page", print: "page", pdf: "page",
		percent: "percent", percentage: "percent", "%": "percent",
		location: "location", loc: "location", kindle: "location",
		chapter: "chapter", ch: "chapter",
	};
	return aliases[v] ?? fallback;
}

/** The location as typed, minus any prefix or "%" sign: "p. 142" and "page 142" both give "142". */
export function stripLocation(raw: string): string {
	// A prefix only counts when followed by ".", whitespace, a digit or nothing, so words like "Prologue" stay intact.
	return raw.trim().replace(/^(?:chapter|ch|location|loc|pages|page|pg|p)(?:\.\s*|\s+|(?=\d)|$)/i, "").replace(/%$/, "").trim();
}

/** The location as stored in frontmatter: a number when it is one, otherwise the text. */
export function locationValue(raw: string): number | string {
	const value = stripLocation(raw);
	return /^\d+(\.\d+)?$/.test(value) ? Number(value) : value;
}

export function formatLocation(type: LocationType, raw: string): string {
	const value = stripLocation(raw);
	if (!value) return "";
	switch (type) {
		case "page": return `p. ${value}`;
		case "percent": return `${value}%`;
		case "location": return `loc. ${value}`;
		case "chapter": return `ch. ${value}`;
	}
}

/** Renders the two-line nested list item for one waypoint. */
export function renderWaypoint(entry: WaypointEntry, indent = "\t"): string {
	const loc = formatLocation(entry.locationType, entry.location);
	const note = entry.note.trim().replace(/\s*\n\s*/g, " ");
	let detail: string;
	if (loc && note) detail = `${loc}: ${note}`;
	else detail = loc || note;
	const lines = [`- ${entry.dateTime}`];
	if (detail) lines.push(`${indent}- ${detail}`);
	return lines.join("\n");
}

export function headingLine(text: string, level: number): string {
	const lvl = Math.min(Math.max(Math.round(level), 1), 6);
	return `${"#".repeat(lvl)} ${text.trim()}`;
}

export interface HeadingInfo {
	line: number;
	level: number;
	text: string;
	path: string[]; // ancestor texts + own text
}

/** Lists markdown headings with their outline path, skipping YAML frontmatter and fenced code blocks. */
export function findHeadings(lines: string[]): HeadingInfo[] {
	const out: HeadingInfo[] = [];
	let i = 0;
	if (lines[0]?.trim() === "---") {
		let closed = false;
		for (i = 1; i < lines.length; i++) {
			if (lines[i].trim() === "---" || lines[i].trim() === "...") { i++; closed = true; break; }
		}
		if (!closed) i = 0; // unterminated "---": treat as normal content
	}
	let fence: string | null = null;
	const stack: HeadingInfo[] = [];
	for (; i < lines.length; i++) {
		const line = lines[i];
		const fenceMatch = line.match(/^\s{0,3}(`{3,}|~{3,})/);
		if (fenceMatch) {
			const marker = fenceMatch[1];
			if (fence === null) fence = marker;
			else if (marker[0] === fence[0] && marker.length >= fence.length) fence = null;
			continue;
		}
		if (fence !== null) continue;
		const m = line.match(/^(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/);
		if (!m) continue;
		const level = m[1].length;
		const text = m[2].trim();
		while (stack.length && stack[stack.length - 1].level >= level) stack.pop();
		const h: HeadingInfo = { line: i, level, text, path: [...stack.map(s => s.text), text] };
		stack.push(h);
		out.push(h);
	}
	return out;
}

/** True if a heading contains template placeholder syntax (core Templates or Templater). */
export function hasTemplateSyntax(text: string): boolean {
	return /\{\{|<%/.test(text);
}

/**
 * Headings offered in the settings dropdown when a book template is selected. Placeholder
 * ancestors such as "# {{title}}" are left out of `path`, as their text differs in every note.
 */
export function listHeadingTargets(content: string): Array<HeadingTarget & { label: string; selectable: boolean }> {
	return findHeadings(content.split(/\r?\n/)).map(h => ({
		path: hasTemplateSyntax(h.text) ? h.path : h.path.filter(t => !hasTemplateSyntax(t)),
		level: h.level,
		label: `${"\u00a0\u00a0".repeat(h.level - 1)}${"#".repeat(h.level)} ${h.text}`,
		selectable: !hasTemplateSyntax(h.text),
	}));
}

/** True if the template still offers a heading with this path (case-insensitive). */
export function templateHasPath(content: string, path: string[]): boolean {
	return listHeadingTargets(content).some(t => t.selectable && samePath(t.path, path));
}

export type HeadingSource = "manual" | "template";

export interface HeadingSettings {
	headingSource: HeadingSource;
	manualHeadingText: string;
	manualHeadingLevel: number; // 1-3
	templatePath: string; // "" = none chosen
	templateHeading: HeadingTarget | null;
}

/** The heading waypoints go under. Template mode without a chosen heading behaves like manual mode. */
export function headingTarget(settings: HeadingSettings): HeadingTarget {
	if (settings.headingSource === "template" && settings.templateHeading?.path.length) {
		return settings.templateHeading;
	}
	return { path: [settings.manualHeadingText], level: settings.manualHeadingLevel };
}

export function pathLabel(path: string[]): string {
	return path.join(" > ");
}

const eqi = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export function samePath(a: string[], b: string[]): boolean {
	return a.length === b.length && a.every((t, k) => eqi(t, b[k]));
}

interface Section {
	heading: HeadingInfo;
	ownEnd: number;  // exclusive: next heading of any level, or EOF
	fullEnd: number; // exclusive: next heading of same or higher level, or EOF
}

function sectionFor(headings: HeadingInfo[], idx: number, lineCount: number): Section {
	const h = headings[idx];
	const nextAny = headings[idx + 1];
	const nextSibling = headings.slice(idx + 1).find(n => n.level <= h.level);
	return {
		heading: h,
		ownEnd: nextAny ? nextAny.line : lineCount,
		fullEnd: nextSibling ? nextSibling.line : lineCount,
	};
}

/**
 * Resolves a heading path in a note. Levels are ignored throughout, so changing the
 * heading size doesn't orphan existing notes.
 *   1. Full path match on heading texts (case-insensitive). First match wins.
 *   2. Otherwise, the one heading whose path ends with the target path. This covers notes with
 *      an extra heading on top, such as the book title that a template's "# {{title}}" becomes.
 *   3. Otherwise, if the parent path still exists in the note, null (the heading belongs
 *      under that parent and will be created there, not borrowed from another parent).
 *   4. Otherwise, the target text alone, but only if exactly one heading has that text.
 *   5. Otherwise, the note's last heading, if it is at least the third with that text. With two,
 *      insertWaypoint adds another at the end, and later waypoints have to find that one.
 *   6. Otherwise null.
 */
export function resolveSection(lines: string[], path: string[], headings = findHeadings(lines)): Section | null {
	if (!path.length) return null;
	const full = headings.findIndex(h => samePath(h.path, path));
	if (full !== -1) return sectionFor(headings, full, lines.length);
	const bySuffix = headings.map((h, k) => (samePath(h.path.slice(-path.length), path) ? k : -1)).filter(k => k !== -1);
	if (bySuffix.length === 1) return sectionFor(headings, bySuffix[0], lines.length);
	if (path.length > 1 && resolveSection(lines, path.slice(0, -1), headings)) return null;
	const last = path[path.length - 1];
	const byText = headings.map((h, k) => (eqi(h.text, last) ? k : -1)).filter(k => k !== -1);
	if (byText.length === 1) return sectionFor(headings, byText[0], lines.length);
	if (byText.length > 2 && byText[byText.length - 1] === headings.length - 1) {
		return sectionFor(headings, headings.length - 1, lines.length);
	}
	return null;
}

/** Splices `insert` in at `end`, trimming blank lines back to (not past) `floor`. */
function spliceAt(lines: string[], floor: number, end: number, insert: string[]): string[] {
	let lastContent = end - 1;
	while (lastContent > floor && lines[lastContent].trim() === "") lastContent--;
	const before = lines.slice(0, lastContent + 1);
	const after = lines.slice(end);
	const tail = after.length ? ["", ...after] : [""];
	return [...before, ...insert, ...tail];
}

/**
 * Inserts a rendered waypoint block.
 * - Found heading: appended at the end of the heading's own content, before any subheadings.
 * - Missing heading, parent found: heading created at the end of the parent's section.
 * - Otherwise: heading created at the end of the note.
 */
export function insertWaypoint(content: string, block: string, target: HeadingTarget): string {
	const eol = content.includes("\r\n") ? "\r\n" : "\n";
	const lines = content.split(/\r?\n/);
	const headings = findHeadings(lines);
	const blockLines = block.split("\n");
	const name = target.path[target.path.length - 1] ?? "Waypoints";
	const newHeading = headingLine(name, target.level);

	const section = resolveSection(lines, target.path, headings);
	if (section) {
		const h = section.heading.line;
		// keep one blank line between the heading and the first entry
		let lastContent = section.ownEnd - 1;
		while (lastContent > h && lines[lastContent].trim() === "") lastContent--;
		const spacer = lastContent === h ? [""] : [];
		return spliceAt(lines, h, section.ownEnd, [...spacer, ...blockLines]).join(eol);
	}

	if (target.path.length > 1) {
		const parent = resolveSection(lines, target.path.slice(0, -1), headings);
		if (parent) {
			return spliceAt(lines, parent.heading.line, parent.fullEnd, ["", newHeading, "", ...blockLines]).join(eol);
		}
	}

	while (lines.length && lines[lines.length - 1].trim() === "") lines.pop();
	const prefix = lines.length ? [...lines, ""] : [];
	return [...prefix, newHeading, "", ...blockLines, ""].join(eol);
}

/** Returns the most recent waypoint (last entry) in the target section, for display. */
export function lastWaypoint(content: string, target: HeadingTarget): { dateTime: string; detail: string } | null {
	const lines = content.split(/\r?\n/);
	const section = resolveSection(lines, target.path);
	if (!section) return null;
	let result: { dateTime: string; detail: string } | null = null;
	for (let i = section.heading.line + 1; i < section.ownEnd; i++) {
		const top = lines[i].match(/^[-*+]\s+(.*)$/);
		if (top) {
			const child = lines[i + 1]?.match(/^\s+[-*+]\s+(.*)$/);
			result = { dateTime: top[1].trim(), detail: child ? child[1].trim() : "" };
		}
	}
	return result;
}

/** Returns the newest location in the target section, e.g. "p. 142", skipping entries without one. "" if none. */
export function lastLocation(content: string, target: HeadingTarget): string {
	const lines = content.split(/\r?\n/);
	const section = resolveSection(lines, target.path);
	if (!section) return "";
	for (let i = section.ownEnd - 1; i > section.heading.line; i--) {
		const m = lines[i].match(/^\s+[-*+]\s+((?:p|loc|ch)\. [^:]+|\d+(?:\.\d+)?%)(?::|\s*$)/);
		if (m) return m[1].trim();
	}
	return "";
}

/** A frontmatter value as text. Lists, objects and empty values give "". */
export function textValue(value: unknown): string {
	return typeof value === "string" || typeof value === "number" ? String(value) : "";
}

/** Parses a numeric location for progress tracking; null if not numeric. */
export function numericLocation(raw: string): number | null {
	const m = raw.trim().replace(/,/g, "").match(/(\d+(?:\.\d+)?)/);
	return m ? Number(m[1]) : null;
}

export function progressFraction(type: LocationType, current: unknown, total: unknown): number | null {
	if (type === "chapter") return null;
	const cur = typeof current === "number" ? current : numericLocation(textValue(current));
	if (cur === null) return null;
	if (type === "percent") return Math.min(Math.max(cur / 100, 0), 1);
	const tot = typeof total === "number" ? total : numericLocation(textValue(total));
	if (!tot || tot <= 0) return null;
	return Math.min(Math.max(cur / tot, 0), 1);
}

/** The "YYYY-MM-DD" day of a frontmatter value, or "" if it isn't a date. */
export function dateValue(value: unknown): string {
	if (value instanceof Date) return isNaN(value.getTime()) ? "" : value.toISOString().slice(0, 10);
	if (typeof value !== "string") return "";
	const day = value.trim().match(/^\d{4}-\d{2}-\d{2}(?!\d)/)?.[0] ?? "";
	return day && !isNaN(Date.parse(day)) ? day : "";
}

/** True for a ticked checkbox, "true", "yes", or the date the book was finished. */
export function isFinishedValue(value: unknown): boolean {
	return value === true || (typeof value === "string" && /^(true|yes)$/i.test(value.trim())) || dateValue(value) !== "";
}

/** A book is being read once it has a last-read date, until it is marked as finished. */
export function isCurrentlyReading(
	frontmatter: Record<string, unknown>,
	settings: { lastReadProperty: string; finishedProperty: string },
): boolean {
	return dateValue(frontmatter[settings.lastReadProperty]) !== "" && !isFinishedValue(frontmatter[settings.finishedProperty]);
}

const DAY_MS = 86_400_000;

/** Days since 1970-01-01 for a string starting "YYYY-MM-DD", or null. */
function dayNumber(s: string): number | null {
	const m = s.trim().match(/^(\d{4})-(\d{2})-(\d{2})(?!\d)/);
	return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / DAY_MS : null;
}

/** Whole days from one date to another, both starting "YYYY-MM-DD". Null if either isn't a date. */
export function daysBetween(from: string, to: string): number | null {
	const a = dayNumber(from);
	const b = dayNumber(to);
	return a === null || b === null ? null : b - a;
}

/** The "YYYY-MM-DD" date `n` days after `day` (before, if negative). */
export function addDays(day: string, n: number): string {
	return new Date(((dayNumber(day) ?? 0) + n) * DAY_MS).toISOString().slice(0, 10);
}

/** The first "YYYY-MM-DD" date anywhere in the text, or "". */
export function dayInText(text: string): string {
	const m = text.match(/(?<!\d)\d{4}-\d{2}-\d{2}(?!\d)/);
	return m ? dateValue(m[0]) : "";
}

/** The first line of each waypoint in the target section, which holds its date and time. */
export function waypointTimes(content: string, target: HeadingTarget): string[] {
	const lines = content.split(/\r?\n/);
	const section = resolveSection(lines, target.path);
	if (!section) return [];
	const out: string[] = [];
	for (let i = section.heading.line + 1; i < section.ownEnd; i++) {
		const top = lines[i].match(/^[-*+]\s+(.*)$/);
		if (top) out.push(top[1].trim());
	}
	return out;
}

export interface BookReading {
	name: string;
	waypointDays: string[]; // "YYYY-MM-DD" per waypoint, "" when unreadable
	lastRead: string; // "YYYY-MM-DD" or ""
}

export interface ReadingDay {
	count: number; // waypoints that day, plus one per book read that day without a waypoint
	books: string[]; // in the order first seen
}

/**
 * The days something was read. Each waypoint counts once. A book's last-read date counts too,
 * but only when the book has no waypoint that day, so adding a waypoint isn't counted twice.
 */
export function collectReadingDays(books: BookReading[]): Map<string, ReadingDay> {
	const days = new Map<string, ReadingDay>();
	const add = (day: string, name: string) => {
		let entry = days.get(day);
		if (!entry) days.set(day, (entry = { count: 0, books: [] }));
		entry.count++;
		if (!entry.books.includes(name)) entry.books.push(name);
	};
	for (const book of books) {
		for (const day of book.waypointDays) if (day) add(day, book.name);
		if (book.lastRead && !book.waypointDays.includes(book.lastRead)) add(book.lastRead, book.name);
	}
	return days;
}

/**
 * The heatmap's columns, oldest first: `weeks` weeks of 7 days, the last one holding `today`.
 * `weekStart` is 0 for Sunday, 1 for Monday. Days after today are "".
 */
export function heatmapWeeks(today: string, weeks: number, weekStart: number): string[][] {
	const weekday = new Date((dayNumber(today) ?? 0) * DAY_MS).getUTCDay();
	const first = addDays(today, -((weekday - weekStart + 7) % 7) - 7 * (weeks - 1));
	return Array.from({ length: weeks }, (_, w) => Array.from({ length: 7 }, (_, d) => {
		const day = addDays(first, w * 7 + d);
		return day > today ? "" : day;
	}));
}

/** Shade from 0 (nothing read) to 4. */
export function heatLevel(count: number): number {
	return Math.min(Math.max(Math.floor(count), 0), 4);
}

/** Days in a row with some reading, up to today. A streak still counts if today has none yet. */
export function currentStreak(days: { has(day: string): boolean }, today: string): number {
	let day = days.has(today) ? today : addDays(today, -1);
	let streak = 0;
	while (days.has(day)) {
		streak++;
		day = addDays(day, -1);
	}
	return streak;
}

export function daysLabel(days: number): string {
	if (days <= 0) return "today";
	return days === 1 ? "yesterday" : `${days} days ago`;
}

export type BookMode = "tag" | "folder" | "property";

/** True if any tag equals `value` or is nested under it. A leading "#" and case are ignored. */
export function matchesTag(tags: string[], value: string): boolean {
	const norm = (t: string) => t.trim().replace(/^#/, "").replace(/\/+$/, "").toLowerCase();
	const want = norm(value);
	return want !== "" && tags.map(norm).some(t => t === want || t.startsWith(want + "/"));
}

/** True if the file is in `folder` or one of its subfolders. */
export function matchesFolder(path: string, folder: string): boolean {
	const want = folder.trim().replace(/^\/+|\/+$/g, "");
	return want !== "" && path.startsWith(want + "/");
}

/** True if the file is in any of the folders or their subfolders. */
export function inAnyFolder(path: string, folders: string[]): boolean {
	return folders.some(folder => matchesFolder(path, folder));
}

/** Reads a list of folders typed one per line, dropping blank lines and outer slashes. */
export function parseFolderList(text: string): string[] {
	return text.split(/\r?\n/).map(f => f.trim().replace(/^\/+|\/+$/g, "")).filter(f => f !== "");
}

/** True if the path is the chosen template note or is inside a template folder. */
export function isTemplatePath(path: string, folders: string[], templatePath: string): boolean {
	return path === templatePath || inAnyFolder(path, folders);
}

/** Moves files in any of `folders` to the front, otherwise keeping the order. */
export function folderFilesFirst<T extends { path: string }>(files: T[], folders: string[]): T[] {
	const inFolder = (f: T) => inAnyFolder(f.path, folders);
	return [...files.filter(inFolder), ...files.filter(f => !inFolder(f))];
}

/** `rule` is "name" (the property exists) or "name=value" (it equals the value, or is a list containing it). */
export function matchesProperty(frontmatter: Record<string, unknown>, rule: string): boolean {
	const eq = rule.indexOf("=");
	const name = (eq === -1 ? rule : rule.slice(0, eq)).trim();
	if (!name || !Object.prototype.hasOwnProperty.call(frontmatter, name)) return false;
	if (eq === -1) return true;
	const actual = frontmatter[name];
	return (Array.isArray(actual) ? actual : [actual]).some(v => eqi(String(v ?? ""), rule.slice(eq + 1)));
}

/**
 * Brings saved settings from older versions up to date. Before 0.2, one "updateFrontmatter"
 * toggle covered both properties; each now has its own, starting from the old value.
 */
export function migrateSettings(saved: Record<string, unknown> | null): Record<string, unknown> {
	if (!saved) return {};
	const { updateFrontmatter, ...rest } = saved;
	if (typeof updateFrontmatter === "boolean") {
		rest.updateCurrentLocation ??= updateFrontmatter;
		rest.updateLastRead ??= updateFrontmatter;
	}
	return rest;
}
