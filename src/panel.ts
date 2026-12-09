import { ItemView, Keymap, TFile, WorkspaceLeaf, debounce, setIcon } from "obsidian";
import { bookLocationType, frontmatterOf, listCurrentBooks } from "./books";
import { HeatmapHolder, readReadingDays } from "./heatmap";
import type ReadingWaypointsPlugin from "./main";
import { ReadingDay, dateValue, daysBetween, daysLabel, headingTarget, lastLocation, lastWaypoint, progressFraction } from "./waypoint";

export const PANEL_VIEW_TYPE = "reading-waypoints-panel";

interface BookRow {
	file: TFile;
	progress: number | null; // 0-1
	last: string; // newest waypoint, "" if none
	lastRead: string; // "today", "3 days ago"
}

export class ReadingPanel extends ItemView {
	/** Counts refreshes, so a slow one can't overwrite the result of a newer one. */
	private run = 0;
	private heatmap: HeatmapHolder;
	readonly refreshSoon = debounce(() => void this.refresh(), 500, true);

	constructor(leaf: WorkspaceLeaf, private plugin: ReadingWaypointsPlugin) {
		super(leaf);
		this.heatmap = new HeatmapHolder(this.app, this);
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
		const books = listCurrentBooks(this.app, settings);
		const [rows, days] = await Promise.all([
			Promise.all(books.map((file) => this.readRow(file))),
			settings.showHeatmap ? readReadingDays(this.app, settings) : null,
		]);
		if (run === this.run) this.render(rows, days);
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

		const days = daysBetween(dateValue(fm[settings.lastReadProperty]), window.moment().format("YYYY-MM-DD"));

		return {
			file,
			progress: settings.trackProgress ? progressFraction(type, current, total) : null,
			last: waypoint ? waypoint.detail || waypoint.dateTime : "",
			lastRead: days === null ? "" : daysLabel(days),
		};
	}

	private render(rows: BookRow[], days: Map<string, ReadingDay> | null): void {
		const { contentEl, plugin } = this;
		this.heatmap.clear();
		contentEl.empty();

		if (days) {
			const section = contentEl.createDiv({ cls: "reading-waypoints-heatmap-section" });
			this.heatmap.show(section, days);
		}

		if (!rows.length) {
			const { lastReadProperty, finishedProperty } = plugin.settings;
			contentEl.createEl("p", {
				cls: "reading-waypoints-empty",
				text: `No books in progress. A book shows here once its "${lastReadProperty}" property has a date, until "${finishedProperty}" is checked.`,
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
