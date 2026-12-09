import { ItemView, Keymap, TFile, WorkspaceLeaf, debounce, setIcon } from "obsidian";
import { bookLocationType, frontmatterOf, isReading, listBooks } from "./books";
import type ReadingWaypointsPlugin from "./main";
import { daysBetween, daysLabel, headingTarget, lastLocation, lastWaypoint, progressFraction } from "./waypoint";

export const PANEL_VIEW_TYPE = "reading-waypoints-panel";

interface BookRow {
	file: TFile;
	progress: number | null; // 0-1
	last: string; // newest waypoint, "" if none
	lastRead: string; // "today", "3 days ago", "" if unknown
}

export class ReadingPanel extends ItemView {
	/** Counts refreshes, so a slow one can't overwrite the result of a newer one. */
	private run = 0;
	readonly refreshSoon = debounce(() => void this.refresh(), 500, true);

	constructor(leaf: WorkspaceLeaf, private plugin: ReadingWaypointsPlugin) {
		super(leaf);
		this.icon = "book-open";
	}

	getViewType(): string {
		return PANEL_VIEW_TYPE;
	}

	getDisplayText(): string {
		return "Currently reading";
	}

	async onOpen(): Promise<void> {
		this.contentEl.addClass("reading-waypoints-panel");
		const { metadataCache, vault } = this.app;
		this.registerEvent(metadataCache.on("changed", this.refreshSoon));
		this.registerEvent(metadataCache.on("resolved", this.refreshSoon));
		this.registerEvent(vault.on("rename", this.refreshSoon));
		this.registerEvent(vault.on("delete", this.refreshSoon));
		await this.refresh();
	}

	async onClose(): Promise<void> {
		this.refreshSoon.cancel();
		this.run++;
	}

	async refresh(): Promise<void> {
		const run = ++this.run;
		const { settings } = this.plugin;
		const books = listBooks(this.app, settings).filter((file) => isReading(this.app, file, settings));
		const rows = await Promise.all(books.map((file) => this.readRow(file)));
		if (run === this.run) this.render(rows);
	}

	private async readRow(file: TFile): Promise<BookRow> {
		const { settings } = this.plugin;
		const content = await this.app.vault.cachedRead(file);
		const fm = frontmatterOf(this.app, file);
		const target = headingTarget(settings);
		const type = bookLocationType(this.app, file, settings);

		const current = fm[settings.currentLocationProperty] ?? lastLocation(content, target);
		const total = (type === "location" ? fm["total-location"] : undefined) ?? fm[settings.totalPagesProperty];
		const waypoint = lastWaypoint(content, target);

		const now = window.moment();
		let lastRead = String(fm[settings.lastReadProperty] ?? "");
		if (!lastRead && waypoint) {
			const parsed = window.moment(waypoint.dateTime, settings.dateTimeFormat, true);
			if (parsed.isValid()) lastRead = parsed.format("YYYY-MM-DD");
		}
		const days = daysBetween(lastRead, now.format("YYYY-MM-DD"));

		return {
			file,
			progress: progressFraction(type, current, total),
			last: waypoint ? waypoint.detail || waypoint.dateTime : "",
			lastRead: days === null ? "" : daysLabel(days),
		};
	}

	private render(rows: BookRow[]): void {
		const { contentEl, plugin } = this;
		contentEl.empty();

		if (!rows.length) {
			const { statusProperty, readingValue } = plugin.settings;
			contentEl.createEl("p", {
				cls: "reading-waypoints-empty",
				text: `No books in progress. Set the property "${statusProperty}" to "${readingValue}" in a book note to show it here.`,
			});
			return;
		}

		for (const { file, progress, last, lastRead } of rows) {
			const row = contentEl.createDiv({ cls: "reading-waypoints-book" });

			const header = row.createDiv({ cls: "reading-waypoints-book-header" });
			const title = header.createEl("a", { text: file.basename, href: "#" });
			title.addEventListener("click", (evt) => {
				evt.preventDefault();
				void this.app.workspace.getLeaf(Keymap.isModEvent(evt)).openFile(file);
			});
			const add = header.createEl("button", {
				cls: "clickable-icon",
				attr: { "aria-label": `Add waypoint to ${file.basename}` },
			});
			setIcon(add, "plus");
			add.addEventListener("click", () => void plugin.openWaypointModal(file));

			if (progress !== null) {
				const percent = `${Math.round(progress * 100)}%`;
				const bar = row.createDiv({ cls: "reading-waypoints-progress" });
				bar.createEl("progress", { attr: { max: "1", value: String(progress), "aria-label": `${percent} read` } });
				bar.createSpan({ text: percent });
			}
			if (last) row.createDiv({ cls: "reading-waypoints-last", text: last });
			if (lastRead) row.createDiv({ cls: "reading-waypoints-days", text: `Last read ${lastRead}` });
		}
	}
}
