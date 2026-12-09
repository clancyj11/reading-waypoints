import { MarkdownView, Notice, Plugin, TFile, WorkspaceLeaf, moment } from "obsidian";
import { bookLocationType, frontmatterOf, isBook, listBooks } from "./books";
import { NotePickerModal, WaypointModal } from "./modals";
import { PANEL_VIEW_TYPE, ReadingPanel } from "./panel";
import { HEATMAP_CODE_BLOCK, HeatmapBlock } from "./heatmap";
import { DEFAULT_SETTINGS, WaypointSettingTab, WaypointSettings } from "./settings";
import { LocationType, formatLocation, migrateSettings, headingTarget, insertWaypoint, lastLocation, locationValue, renderWaypoint, textValue } from "./waypoint";

declare global {
	interface Window {
		moment: typeof moment; // provided by Obsidian
	}
}

export default class ReadingWaypointsPlugin extends Plugin {
	settings: WaypointSettings = { ...DEFAULT_SETTINGS };
	readonly heatmapBlocks = new Set<HeatmapBlock>();

	async onload(): Promise<void> {
		await this.loadSettings();
		this.addSettingTab(new WaypointSettingTab(this.app, this));

		this.registerView(PANEL_VIEW_TYPE, (leaf) => new ReadingPanel(leaf, this));

		this.registerMarkdownCodeBlockProcessor(HEATMAP_CODE_BLOCK, (_source, el, ctx) => {
			ctx.addChild(new HeatmapBlock(el, this));
		});

		this.addRibbonIcon("bookmark-plus", "Add waypoint", () => this.addWaypoint());

		this.addCommand({
			id: "add-waypoint",
			name: "Add waypoint",
			callback: () => this.addWaypoint(),
		});

		this.addCommand({
			id: "add-waypoint-to-current-book",
			name: "Add waypoint to current book",
			checkCallback: (checking) => {
				const book = this.activeBook();
				if (!book) return false;
				if (!checking) void this.openWaypointModal(book);
				return true;
			},
		});

		this.addCommand({
			id: "open-currently-reading-panel",
			name: "Open currently reading panel",
			callback: () => void this.openPanel(),
		});
	}

	async loadSettings(): Promise<void> {
		const saved = migrateSettings((await this.loadData()) as Record<string, unknown> | null);
		this.settings = { ...DEFAULT_SETTINGS, ...(saved as Partial<WaypointSettings>) };
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
		for (const leaf of this.app.workspace.getLeavesOfType(PANEL_VIEW_TYPE)) {
			if (leaf.view instanceof ReadingPanel) leaf.view.refreshSoon();
		}
		for (const block of this.heatmapBlocks) block.refreshSoon();
	}

	private async openPanel(): Promise<void> {
		const { workspace } = this.app;
		let leaf: WorkspaceLeaf | null = workspace.getLeavesOfType(PANEL_VIEW_TYPE)[0] ?? null;
		if (!leaf) {
			leaf = workspace.getRightLeaf(false);
			if (!leaf) return;
			await leaf.setViewState({ type: PANEL_VIEW_TYPE, active: true });
		}
		await workspace.revealLeaf(leaf);
	}

	private activeBook(): TFile | null {
		const file = this.app.workspace.getActiveFile();
		return file && isBook(this.app, file, this.settings) ? file : null;
	}

	private addWaypoint(): void {
		const active = this.activeBook();
		if (active) {
			void this.openWaypointModal(active);
			return;
		}
		const books = listBooks(this.app, this.settings);
		if (!books.length) {
			const { bookMode, bookValue } = this.settings;
			new Notice(`No book notes found with the ${bookMode} "${bookValue}". You can change this in the Reading Waypoints settings.`);
			return;
		}
		new NotePickerModal(this.app, books, "Choose a book…", (book) => book.basename, (book) => void this.openWaypointModal(book)).open();
	}

	async openWaypointModal(book: TFile): Promise<void> {
		const type = bookLocationType(this.app, book, this.settings);
		const content = await this.app.vault.cachedRead(book);
		const stored = this.settings.trackProgress ? frontmatterOf(this.app, book)[this.settings.currentLocationProperty] : undefined;
		new WaypointModal(this.app, {
			title: book.basename,
			locationType: type,
			// The note's own list is the record; the property may be stale or switched off.
			lastLocation: lastLocation(content, headingTarget(this.settings)) || formatLocation(type, textValue(stored)),
			onSubmit: (location, note) => this.saveWaypoint(book, type, location, note),
		}).open();
	}

	async saveWaypoint(book: TFile, type: LocationType, location: string, note: string): Promise<void> {
		const { settings } = this;
		const now = window.moment();
		const block = renderWaypoint({ dateTime: now.format(settings.dateTimeFormat), locationType: type, location, note });

		// Flush unsaved typing first, so the edit below starts from what is on screen.
		for (const leaf of this.app.workspace.getLeavesOfType("markdown")) {
			if (leaf.view instanceof MarkdownView && leaf.view.file?.path === book.path) await leaf.view.save();
		}
		await this.app.vault.process(book, (content) => insertWaypoint(content, block, headingTarget(settings)));

		const updateLocation = settings.trackProgress && settings.updateCurrentLocation;
		if (updateLocation || settings.updateLastRead) {
			try {
				await this.app.fileManager.processFrontMatter(book, (fm: Record<string, unknown>) => {
					const value = locationValue(location);
					if (updateLocation && value !== "") fm[settings.currentLocationProperty] = value;
					if (settings.updateLastRead) fm[settings.lastReadProperty] = now.format("YYYY-MM-DD");
				});
			} catch (e) {
				// The waypoint itself is saved. Rethrowing would invite a retry and a duplicate entry.
				console.error("Reading Waypoints: could not update properties", e);
				new Notice("Waypoint added, but the note's properties couldn't be updated. Check that they are valid.");
				return;
			}
		}
		new Notice(`Waypoint added to ${book.basename}`);
	}
}
