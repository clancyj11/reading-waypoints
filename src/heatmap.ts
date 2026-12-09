import { App, Component, Keymap, MarkdownRenderChild, Menu, TFile, debounce, setTooltip } from "obsidian";
import { frontmatterOf, listBooks } from "./books";
import { WaypointSettings } from "./settings";
import { BookReading, ReadingDay, collectReadingDays, currentStreak, dateValue, dayInText, headingTarget, heatLevel, heatmapWeeks, waypointTimes } from "./waypoint";

export const HEATMAP_CODE_BLOCK = "reading-heatmap";

// Keep in step with styles.css.
const CELL = 10;
const GAP = 2;
const LABEL_WIDTH = 28;
const MAX_WEEKS = 53;
const MIN_WEEKS = 8;

/** The days read, keyed "YYYY-MM-DD". Each day lists the paths of the books read. */
export async function readReadingDays(app: App, settings: WaypointSettings): Promise<Map<string, ReadingDay>> {
	const target = headingTarget(settings);
	const books = await Promise.all(listBooks(app, settings).map(async (file): Promise<BookReading> => {
		const content = await app.vault.cachedRead(file);
		return {
			name: file.path,
			waypointDays: waypointTimes(content, target).map((text) => waypointDay(text, settings.dateTimeFormat)),
			lastRead: dateValue(frontmatterOf(app, file)[settings.lastReadProperty]),
		};
	}));
	return collectReadingDays(books);
}

/** Reads the date with the waypoint format, or failing that any "YYYY-MM-DD" in the text. */
function waypointDay(text: string, format: string): string {
	const parsed = window.moment(text, format, true);
	return parsed.isValid() ? parsed.format("YYYY-MM-DD") : dayInText(text);
}

/** A GitHub-style grid of reading days that shows as many weeks as fit its width. */
export class Heatmap extends Component {
	private weeks = 0;

	constructor(private app: App, private containerEl: HTMLElement, private days: Map<string, ReadingDay>) {
		super();
	}

	onload(): void {
		const root = this.containerEl.createDiv({ cls: "reading-waypoints-heatmap" });
		this.register(() => root.remove());
		const fit = () => {
			const width = root.clientWidth;
			if (!width) return;
			const weeks = Math.min(MAX_WEEKS, Math.max(MIN_WEEKS, Math.floor((width - LABEL_WIDTH + GAP) / (CELL + GAP))));
			if (weeks !== this.weeks) this.draw(root, weeks);
		};
		const observer = new ResizeObserver(() => fit());
		observer.observe(root);
		this.register(() => observer.disconnect());
		this.draw(root, MAX_WEEKS); // until the first measurement arrives
		fit();
	}

	private draw(root: HTMLElement, weeks: number): void {
		this.weeks = weeks;
		root.empty();
		const { moment } = window;
		const today = moment().format("YYYY-MM-DD");
		const weekStart = moment.localeData().firstDayOfWeek();
		const columns = heatmapWeeks(today, weeks, weekStart);

		const grid = root.createDiv({ cls: "reading-waypoints-heatmap-grid" });
		const labels = grid.createDiv({ cls: "reading-waypoints-heatmap-week reading-waypoints-heatmap-labels" });
		labels.createDiv({ cls: "reading-waypoints-heatmap-month" });
		moment.weekdaysShort(true).forEach((name, i) => {
			labels.createDiv({ cls: "reading-waypoints-heatmap-label", text: i % 2 === 1 ? name : "" });
		});

		let lastMonthAt = -3;
		columns.forEach((column, w) => {
			const week = grid.createDiv({ cls: "reading-waypoints-heatmap-week" });
			const month = week.createDiv({ cls: "reading-waypoints-heatmap-month" });
			const firstOfMonth = column.find((day) => day.endsWith("-01"));
			if ((firstOfMonth || w === 0) && w - lastMonthAt >= 3) {
				month.setText(moment(firstOfMonth || column[0]).format("MMM"));
				lastMonthAt = w;
			}
			for (const day of column) this.drawDay(week, day);
		});

		const shown = columns.flat().filter((day) => day && this.days.has(day)).length;
		const streak = currentStreak(this.days, today);
		const footer = root.createDiv({ cls: "reading-waypoints-heatmap-footer" });
		footer.createSpan({
			text: `${plural(shown, "day")} read in the last ${plural(weeks, "week")}` + (streak ? `, ${plural(streak, "day")} in a row` : ""),
		});
		const legend = footer.createDiv({ cls: "reading-waypoints-heatmap-legend" });
		legend.createSpan({ text: "Less" });
		for (let level = 0; level <= 4; level++) {
			legend.createDiv({ cls: "reading-waypoints-heatmap-cell", attr: { "data-level": String(level) } });
		}
		legend.createSpan({ text: "More" });
	}

	private drawDay(week: HTMLElement, day: string): void {
		const cell = week.createDiv({ cls: "reading-waypoints-heatmap-cell" });
		if (!day) {
			cell.addClass("is-future");
			return;
		}
		const reading = this.days.get(day);
		const date = window.moment(day).format("ll");
		cell.setAttr("data-level", String(heatLevel(reading?.count ?? 0)));
		if (!reading) {
			setTooltip(cell, `No reading on ${date}`);
			return;
		}
		const files = reading.books
			.map((path) => this.app.vault.getAbstractFileByPath(path))
			.filter((file): file is TFile => file instanceof TFile);
		setTooltip(cell, [date, ...files.map((file) => file.basename)].join("\n"));
		cell.addClass("is-clickable");
		cell.addEventListener("click", (evt) => {
			const open = (file: TFile, e: MouseEvent | KeyboardEvent) => void this.app.workspace.getLeaf(Keymap.isModEvent(e)).openFile(file);
			if (files.length === 1) {
				open(files[0], evt);
				return;
			}
			const menu = new Menu();
			for (const file of files) menu.addItem((item) => item.setTitle(file.basename).setIcon("book").onClick((e) => open(file, e)));
			menu.showAtMouseEvent(evt);
		});
	}
}

function plural(n: number, word: string): string {
	return `${n} ${word}${n === 1 ? "" : "s"}`;
}

/** Draws a heatmap and keeps it current. Each refresh replaces the previous one. */
export class HeatmapHolder {
	private current: Heatmap | null = null;

	constructor(private app: App, private owner: Component) {}

	show(containerEl: HTMLElement, days: Map<string, ReadingDay>): void {
		this.clear();
		this.current = this.owner.addChild(new Heatmap(this.app, containerEl, days));
	}

	clear(): void {
		if (this.current) this.owner.removeChild(this.current);
		this.current = null;
	}
}

interface HeatmapHost {
	app: App;
	settings: WaypointSettings;
	heatmapBlocks: Set<HeatmapBlock>;
}

/** A `reading-heatmap` code block in a note. */
export class HeatmapBlock extends MarkdownRenderChild {
	private run = 0;
	private holder: HeatmapHolder;
	readonly refreshSoon = debounce(() => void this.refresh(), 500, true);

	constructor(containerEl: HTMLElement, private host: HeatmapHost) {
		super(containerEl);
		this.holder = new HeatmapHolder(host.app, this);
	}

	onload(): void {
		this.host.heatmapBlocks.add(this);
		this.register(() => this.host.heatmapBlocks.delete(this));
		this.registerEvent(this.host.app.metadataCache.on("changed", this.refreshSoon));
		void this.refresh();
	}

	onunload(): void {
		this.refreshSoon.cancel();
		this.run++;
	}

	async refresh(): Promise<void> {
		const run = ++this.run;
		const { app, settings } = this.host;
		if (!settings.showHeatmap) {
			this.holder.clear();
			this.containerEl.empty();
			this.containerEl.createEl("p", {
				cls: "reading-waypoints-empty",
				text: "The reading heatmap is turned off. Turn it on in the Reading Waypoints settings.",
			});
			return;
		}
		const days = await readReadingDays(app, settings);
		if (run !== this.run) return;
		this.containerEl.empty();
		this.holder.show(this.containerEl, days);
	}
}
