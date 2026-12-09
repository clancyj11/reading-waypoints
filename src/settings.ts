import { App, PluginSettingTab, Setting, TFile, normalizePath } from "obsidian";
import type ReadingWaypointsPlugin from "./main";
import { NotePickerModal } from "./modals";
import { listTemplateCandidates } from "./templates";
import { BookMode, HeadingSettings, HeadingSource, LocationType, listHeadingTargets, parseFolderList, pathLabel, samePath, templateHasPath } from "./waypoint";

export interface WaypointSettings extends HeadingSettings {
	dateTimeFormat: string;
	bookMode: BookMode;
	bookValue: string;
	excludedFolders: string[];
	locationTypeProperty: string;
	defaultLocationType: LocationType;
	updateFrontmatter: boolean;
	currentLocationProperty: string;
	lastReadProperty: string;
	finishedProperty: string;
	totalPagesProperty: string;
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
	updateFrontmatter: true,
	currentLocationProperty: "current-location",
	lastReadProperty: "last-read",
	finishedProperty: "completed",
	totalPagesProperty: "total-pages",
};

const BOOK_VALUE_HELP: Record<BookMode, string> = {
	tag: "Notes with this tag are books. Nested tags count too: books also matches books/fiction.",
	folder: "Notes in this folder, or its subfolders, are books.",
	property: "Notes with this property are books. To require a value, write it as property=value, for example type=book.",
};

type TextKey = {
	[K in keyof WaypointSettings]: WaypointSettings[K] extends string ? (string extends WaypointSettings[K] ? K : never) : never;
}[keyof WaypointSettings];

export class WaypointSettingTab extends PluginSettingTab {
	constructor(app: App, private plugin: ReadingWaypointsPlugin) {
		super(app, plugin);
	}

	display(): void {
		const { containerEl, plugin } = this;
		const { settings } = plugin;
		containerEl.empty();

		new Setting(containerEl)
			.setName("Heading source")
			.setDesc("Type the heading yourself, or choose one from your book template.")
			.addDropdown((d) => d
				.addOptions({ manual: "Manual", template: "From book template" })
				.setValue(settings.headingSource)
				.onChange(async (v) => {
					settings.headingSource = v as HeadingSource;
					await plugin.saveSettings();
					this.display();
				}));

		if (settings.headingSource === "manual") this.manualHeadingSettings();
		else this.templateHeadingSettings();

		const format = new Setting(containerEl).setName("Date and time format");
		format.descEl.appendText("Preview: ");
		const sample = format.descEl.createEl("b");
		format.addMomentFormat((m) => m
			.setDefaultFormat(DEFAULT_SETTINGS.dateTimeFormat)
			.setSampleEl(sample)
			.setValue(settings.dateTimeFormat)
			.onChange(async (v) => {
				settings.dateTimeFormat = v.trim() || DEFAULT_SETTINGS.dateTimeFormat;
				await plugin.saveSettings();
			}));

		new Setting(containerEl).setName("Books").setHeading();

		new Setting(containerEl)
			.setName("Identify books by")
			.addDropdown((d) => d
				.addOptions({ tag: "Tag", folder: "Folder", property: "Property" })
				.setValue(settings.bookMode)
				.onChange(async (v) => {
					settings.bookMode = v as BookMode;
					await plugin.saveSettings();
					this.display(); // the help text below depends on the mode
				}));

		// No fallback to the default here: an empty value means "no books", not "tag is book".
		new Setting(containerEl)
			.setName({ tag: "Book tag", folder: "Book folder", property: "Book property" }[settings.bookMode])
			.setDesc(BOOK_VALUE_HELP[settings.bookMode])
			.addText((t) => t
				.setValue(settings.bookValue)
				.onChange(async (v) => {
					settings.bookValue = v.trim();
					await plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName("Excluded folders")
			.setDesc("Notes in these folders, or their subfolders, are never books. Enter one folder path per line. Your template folder (from Templates or Templater) and your chosen book template are always excluded.")
			.addTextArea((t) => {
				t.inputEl.rows = 4;
				t
					.setPlaceholder("Archive\nReference/Reviews")
					.setValue(settings.excludedFolders.join("\n"))
					.onChange(async (v) => {
						settings.excludedFolders = parseFolderList(v).map((f) => normalizePath(f));
						await plugin.saveSettings();
					});
			});


		new Setting(containerEl)
			.setName("Default location type")
			.setDesc("Used when a book doesn't set its own.")
			.addDropdown((d) => d
				.addOptions({ page: "Page", percent: "Percent", location: "Location (Kindle)", chapter: "Chapter" })
				.setValue(settings.defaultLocationType)
				.onChange(async (v) => {
					settings.defaultLocationType = v as LocationType;
					await plugin.saveSettings();
				}));

		this.textSetting("Location type property", "Set this in a book note to page, percent, location or chapter.", "locationTypeProperty");

		new Setting(containerEl).setName("Progress properties").setHeading();

		new Setting(containerEl)
			.setName("Update properties")
			.setDesc("Save the current location and the date in the book note with each waypoint.")
			.addToggle((t) => t
				.setValue(settings.updateFrontmatter)
				.onChange(async (v) => {
					settings.updateFrontmatter = v;
					await plugin.saveSettings();
				}));

		this.textSetting("Current location property", "", "currentLocationProperty");
		this.textSetting("Last read property", "Books with a date here are listed in the currently reading panel.", "lastReadProperty");
		this.textSetting("Finished property", "Books where this is checked are left out of the panel. Never changed.", "finishedProperty");
		this.textSetting("Total pages property", "Read to work out progress. Never changed.", "totalPagesProperty");
	}

	private manualHeadingSettings(): void {
		const { settings } = this.plugin;
		this.textSetting("Waypoint heading", "Waypoints are added under this heading. It is created if a note doesn't have it.", "manualHeadingText",
			(v) => v.replace(/^#+\s*/, ""));

		new Setting(this.containerEl)
			.setName("Heading level")
			.setDesc("Only used when the heading has to be created.")
			.addDropdown((d) => d
				.addOptions({ "1": "H1", "2": "H2", "3": "H3" })
				.setValue(String(settings.manualHeadingLevel))
				.onChange(async (v) => {
					settings.manualHeadingLevel = Number(v);
					await this.plugin.saveSettings();
				}));
	}

	private templateHeadingSettings(): void {
		const { app, plugin } = this;
		const { settings } = plugin;

		new Setting(this.containerEl)
			.setName("Book template note")
			.setDesc(settings.templatePath || "No note chosen.")
			.addButton((b) => b
				.setButtonText(settings.templatePath ? "Change" : "Choose")
				.onClick(() => new NotePickerModal(app, listTemplateCandidates(app), "Choose your book template…", (f) => f.path, (file) => {
					void (async () => {
						settings.templatePath = file.path;
						await plugin.saveSettings();
						this.display();
					})();
				}).open()));

		if (!settings.templatePath) return;
		const heading = new Setting(this.containerEl).setName("Waypoint heading");
		void this.fillTemplateHeading(heading);
	}

	/** Reads the template afresh each time the tab is drawn, so edits to it show up here. */
	private async fillTemplateHeading(setting: Setting): Promise<void> {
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

	/** A text field that falls back to its default when cleared. */
	private textSetting(name: string, desc: string, key: TextKey, clean: (v: string) => string = (v) => v): void {
		new Setting(this.containerEl)
			.setName(name)
			.setDesc(desc)
			.addText((t) => t
				.setPlaceholder(DEFAULT_SETTINGS[key])
				.setValue(this.plugin.settings[key])
				.onChange(async (v) => {
					this.plugin.settings[key] = clean(v.trim()).trim() || DEFAULT_SETTINGS[key];
					await this.plugin.saveSettings();
				}));
	}
}
