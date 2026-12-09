import { App, PluginSettingTab, Setting, SettingDefinition, SettingDefinitionItem, TFile, normalizePath, requireApiVersion } from "obsidian";
import type ReadingWaypointsPlugin from "./main";
import { NotePickerModal } from "./modals";
import { listTemplateCandidates } from "./templates";
import { BookMode, HeadingSettings, LocationType, listHeadingTargets, parseFolderList, pathLabel, samePath, templateHasPath } from "./waypoint";

export interface WaypointSettings extends HeadingSettings {
	dateTimeFormat: string;
	bookMode: BookMode;
	bookValue: string;
	excludedFolders: string[];
	locationTypeProperty: string;
	defaultLocationType: LocationType;
	trackProgress: boolean;
	updateCurrentLocation: boolean;
	updateLastRead: boolean;
	currentLocationProperty: string;
	lastReadProperty: string;
	finishedProperty: string;
	totalPagesProperty: string;
	showHeatmap: boolean;
}

export const DEFAULT_SETTINGS: WaypointSettings = {
	headingSource: "manual",
	manualHeadingText: "Waypoints",
	manualHeadingLevel: 2,
	templatePath: "",
	templateHeading: null,
	dateTimeFormat: "YYYY-MM-DD HH:mm",
	bookMode: "tag",
	bookValue: "book",
	excludedFolders: [],
	locationTypeProperty: "location-type",
	defaultLocationType: "page",
	trackProgress: true,
	updateCurrentLocation: true,
	updateLastRead: true,
	currentLocationProperty: "current-location",
	lastReadProperty: "last-read",
	finishedProperty: "completed",
	totalPagesProperty: "total-pages",
	showHeatmap: false,
};

const BOOK_VALUE_HELP: Record<BookMode, string> = {
	tag: "Notes with this tag are books. Nested tags count too: books also matches books/fiction.",
	folder: "Notes in this folder, or its subfolders, are books.",
	property: "Notes with this property are books. To require a value, write it as property=value, for example type=book.",
};

type Key = keyof WaypointSettings;
type TextKey = {
	[K in Key]: WaypointSettings[K] extends string ? (string extends WaypointSettings[K] ? K : never) : never;
}[Key];
type Row = SettingDefinition<Key>;

interface Section {
	heading?: string;
	rows: Row[];
}

/** Changing these alters what other rows show, so the tab has to be redrawn. */
const REDRAW_KEYS: string[] = ["headingSource", "bookMode", "trackProgress"] satisfies Key[];

/**
 * The settings are described once, in sections(). Obsidian 1.13 and later draws them from
 * getSettingDefinitions(), which also puts them in settings search. Older versions call
 * display(), which draws the same rows.
 */
export class WaypointSettingTab extends PluginSettingTab {
	constructor(app: App, private plugin: ReadingWaypointsPlugin) {
		super(app, plugin);
	}

	private sections(): Section[] {
		const { settings } = this.plugin;
		const manual = () => settings.headingSource === "manual";
		const tracking = () => settings.trackProgress;
		return [
			{
				rows: [
					{
						name: "Heading source",
						desc: "Type the heading yourself, or choose one from your book template.",
						control: { type: "dropdown", key: "headingSource", options: { manual: "Manual", template: "From book template" } },
					},
					{
						...this.textRow("Waypoint heading", "Waypoints are added under this heading. It is created if a note doesn't have it.", "manualHeadingText"),
						visible: manual,
					},
					{
						name: "Heading level",
						desc: "Only used when the heading has to be created.",
						control: { type: "dropdown", key: "manualHeadingLevel", options: { "1": "H1", "2": "H2", "3": "H3" } },
						visible: manual,
					},
					{
						name: "Book template note",
						desc: settings.templatePath || "No note chosen.",
						visible: () => !manual(),
						render: (setting) => this.drawTemplateNote(setting),
					},
					{
						name: "Waypoint heading from template",
						visible: () => !manual() && settings.templatePath !== "",
						render: (setting) => void this.drawTemplateHeading(setting),
					},
					{
						name: "Date and time format",
						render: (setting) => this.drawDateTimeFormat(setting),
					},
				],
			},
			{
				heading: "Books",
				rows: [
					{
						name: "Identify books by",
						control: { type: "dropdown", key: "bookMode", options: { tag: "Tag", folder: "Folder", property: "Property" } },
					},
					{
						name: { tag: "Book tag", folder: "Book folder", property: "Book property" }[settings.bookMode],
						desc: BOOK_VALUE_HELP[settings.bookMode],
						control: { type: "text", key: "bookValue" },
					},
					{
						name: "Excluded folders",
						desc: "Notes in these folders, or their subfolders, are never books. Enter one folder path per line. Your template folder (from Templates or Templater) and your chosen book template are always excluded.",
						control: { type: "textarea", key: "excludedFolders", rows: 4, placeholder: "Archive\nReference/Reviews" },
					},
					{
						name: "Default location type",
						desc: "Used when a book doesn't set its own.",
						control: {
							type: "dropdown",
							key: "defaultLocationType",
							options: { page: "Page", percent: "Percent", location: "Location (Kindle)", chapter: "Chapter" },
						},
					},
					this.textRow("Location type property", "Set this in a book note to page, percent, location or chapter.", "locationTypeProperty"),
				],
			},
			{
				heading: "Reading properties",
				rows: [
					{
						name: "Update last read date",
						desc: "Save today's date in the book note with each waypoint.",
						control: { type: "toggle", key: "updateLastRead" },
					},
					this.textRow("Last read property", "Books with a date here are listed in the currently reading panel, even when the toggle above is off.", "lastReadProperty"),
					this.textRow("Finished property", "Books where this is checked are left out of the panel. Never changed.", "finishedProperty"),
				],
			},
			{
				heading: "Progress",
				rows: [
					{
						name: "Track progress",
						desc: "Show a progress bar for each book in the currently reading panel, worked out from the current location and total pages.",
						control: { type: "toggle", key: "trackProgress" },
					},
					{
						name: "Update current location",
						desc: "Save the location in the book note with each waypoint.",
						control: { type: "toggle", key: "updateCurrentLocation" },
						visible: tracking,
					},
					{ ...this.textRow("Current location property", "Read to work out progress, even when the toggle above is off.", "currentLocationProperty"), visible: tracking },
					{ ...this.textRow("Total pages property", "Read to work out progress. Never changed.", "totalPagesProperty"), visible: tracking },
				],
			},
			{
				heading: "Reading heatmap",
				rows: [
					{
						name: "Show reading heatmap",
						desc: "Show the days you read as a grid at the top of the currently reading panel. You can also put it in any note with a reading-heatmap code block. Days come from the dates of your waypoints and from the last read property.",
						control: { type: "toggle", key: "showHeatmap" },
					},
				],
			},
		];
	}

	/** A text field that shows its default when cleared. */
	private textRow(name: string, desc: string, key: TextKey): Row {
		return { name, desc, control: { type: "text", key, placeholder: DEFAULT_SETTINGS[key] } };
	}

	getSettingDefinitions(): SettingDefinitionItem[] {
		return this.sections().flatMap(({ heading, rows }): SettingDefinitionItem[] =>
			heading ? [{ type: "group", heading, items: rows }] : rows);
	}

	getControlValue(key: string): unknown {
		return this.readValue(key);
	}

	async setControlValue(key: string, value: unknown): Promise<void> {
		await this.writeValue(key, value);
	}

	/** A setting as its control shows it. */
	private readValue(key: string): unknown {
		const { settings } = this.plugin;
		if (key === "manualHeadingLevel") return String(settings.manualHeadingLevel);
		if (key === "excludedFolders") return settings.excludedFolders.join("\n");
		return settings[key as Key];
	}

	/** Saves what a control holds, cleaned up. */
	private async writeValue(key: string, value: unknown): Promise<void> {
		const { settings } = this.plugin;
		if (key === "manualHeadingLevel") {
			settings.manualHeadingLevel = Number(value);
		} else if (key === "excludedFolders") {
			settings.excludedFolders = parseFolderList(String(value)).map((f) => normalizePath(f));
		} else if (key === "bookValue") {
			// No fallback to the default: an empty value means "no books", not "tag is book".
			settings.bookValue = String(value).trim();
		} else if (typeof value === "string") {
			const text = key === "manualHeadingText" ? value.trim().replace(/^#+\s*/, "") : value.trim();
			Object.assign(settings, { [key]: text || DEFAULT_SETTINGS[key as Key] });
		} else {
			Object.assign(settings, { [key]: value });
		}
		await this.plugin.saveSettings();
		if (REDRAW_KEYS.includes(key)) this.redraw();
	}

	private redraw(): void {
		if (requireApiVersion("1.13.0")) this.update();
		else this.drawAll();
	}

	/** Only called by Obsidian before 1.13. */
	display(): void {
		this.drawAll();
	}

	private drawAll(): void {
		const { containerEl } = this;
		containerEl.empty();
		for (const { heading, rows } of this.sections()) {
			if (heading) new Setting(containerEl).setName(heading).setHeading();
			for (const row of rows) {
				if (typeof row.visible === "function" && !row.visible()) continue;
				this.drawRow(new Setting(containerEl).setName(row.name).setDesc(row.desc ?? ""), row);
			}
		}
	}

	private drawRow(setting: Setting, row: Row): void {
		if (row.render) {
			// The second argument is a class that older versions don't have. The rows here don't use it.
			row.render(setting, undefined as never);
			return;
		}
		const { control } = row;
		if (!control) return;
		const value = this.readValue(control.key);
		const save = (v: unknown) => this.writeValue(control.key, v);
		switch (control.type) {
			case "toggle":
				setting.addToggle((t) => t.setValue(value === true).onChange(save));
				break;
			case "dropdown":
				setting.addDropdown((d) => d.addOptions(control.options).setValue(String(value)).onChange(save));
				break;
			case "text":
				setting.addText((t) => t.setPlaceholder(control.placeholder ?? "").setValue(String(value)).onChange(save));
				break;
			case "textarea":
				setting.addTextArea((t) => {
					t.inputEl.rows = control.rows ?? 4;
					t.setPlaceholder(control.placeholder ?? "").setValue(String(value)).onChange(save);
				});
				break;
		}
	}

	private drawDateTimeFormat(setting: Setting): void {
		setting.descEl.empty();
		setting.descEl.appendText("Preview: ");
		const sample = setting.descEl.createEl("b");
		setting.addMomentFormat((m) => m
			.setDefaultFormat(DEFAULT_SETTINGS.dateTimeFormat)
			.setSampleEl(sample)
			.setValue(this.plugin.settings.dateTimeFormat)
			.onChange((v) => this.writeValue("dateTimeFormat", v)));
	}

	private drawTemplateNote(setting: Setting): void {
		const { app, plugin } = this;
		setting.addButton((b) => b
			.setButtonText(plugin.settings.templatePath ? "Change" : "Choose")
			.onClick(() => new NotePickerModal(app, listTemplateCandidates(app), "Choose your book template…", (f) => f.path, (file) => {
				plugin.settings.templatePath = file.path;
				void plugin.saveSettings().then(() => this.redraw());
			}).open()));
	}

	/** Reads the template afresh each time the tab is drawn, so edits to it show up here. */
	private async drawTemplateHeading(setting: Setting): Promise<void> {
		const { app, plugin } = this;
		const { settings } = plugin;
		const file = app.vault.getAbstractFileByPath(settings.templatePath);
		const content = file instanceof TFile ? await app.vault.cachedRead(file) : null;
		const targets = content === null ? [] : listHeadingTargets(content);

		const describe = () => {
			const stored = settings.templateHeading;
			setting.descEl.empty();
			setting.descEl.createDiv({
				text: stored
					? `Waypoints go under: ${pathLabel(stored.path)}`
					: `Until you choose a heading, waypoints go under: ${settings.manualHeadingText}`,
			});
			let warning = "";
			if (content === null) {
				warning = "The template note can't be found.";
			} else if (stored && !templateHasPath(content, stored.path)) {
				warning = "This heading is no longer in the template.";
			} else if (!targets.length) {
				warning = "This template has no headings.";
			} else if (!targets.some((t) => t.selectable)) {
				warning = "None of these headings can be chosen, because each one contains a placeholder such as {{title}}. Set the heading source to manual and type the heading instead.";
			}
			if (warning) setting.descEl.createDiv({ text: warning, cls: "mod-warning" });
		};
		describe();
		if (!targets.length) return;

		setting.addDropdown((d) => {
			d.addOption("", "Choose a heading…");
			d.selectEl.options[0].disabled = true;
			targets.forEach((t, i) => {
				d.addOption(String(i), t.label);
				d.selectEl.options[i + 1].disabled = !t.selectable;
			});
			const stored = settings.templateHeading;
			const current = stored ? targets.findIndex((t) => samePath(t.path, stored.path)) : -1;
			d.setValue(current === -1 ? "" : String(current));
			d.onChange(async (v) => {
				const { path, level } = targets[Number(v)];
				settings.templateHeading = { path, level };
				await plugin.saveSettings();
				describe();
			});
		});
	}
}
