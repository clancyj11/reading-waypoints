import { App, PluginSettingTab, Setting } from "obsidian";
import type ReadingWaypointsPlugin from "./main";
import { BookMode, HeadingTarget, LocationType } from "./waypoint";

export type HeadingSource = "manual" | "template";

export interface WaypointSettings {
	headingSource: HeadingSource;
	manualHeadingText: string;
	manualHeadingLevel: number; // 1-3
	templatePath: string; // "" = none chosen
	templateHeading: HeadingTarget | null;
	dateTimeFormat: string;
	bookMode: BookMode;
	bookValue: string;
	statusProperty: string;
	readingValue: string;
	locationTypeProperty: string;
	defaultLocationType: LocationType;
	updateFrontmatter: boolean;
	currentLocationProperty: string;
	lastReadProperty: string;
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
	statusProperty: "status",
	readingValue: "reading",
	locationTypeProperty: "location-type",
	defaultLocationType: "page",
	updateFrontmatter: true,
	currentLocationProperty: "current-location",
	lastReadProperty: "last-read",
	totalPagesProperty: "total-pages",
};

/** The heading waypoints go under. Template mode without a chosen heading behaves like manual mode. */
export function headingTarget(settings: WaypointSettings): HeadingTarget {
	if (settings.headingSource === "template" && settings.templateHeading?.path.length) {
		return settings.templateHeading;
	}
	return { path: [settings.manualHeadingText], level: settings.manualHeadingLevel };
}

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

		this.textSetting("Waypoint heading", "Waypoints are added under this heading. It is created if a note doesn't have it.", "manualHeadingText",
			(v) => v.replace(/^#+\s*/, ""));

		new Setting(containerEl)
			.setName("Heading level")
			.setDesc("Only used when the heading has to be created.")
			.addDropdown((d) => d
				.addOptions({ "1": "H1", "2": "H2", "3": "H3" })
				.setValue(String(settings.manualHeadingLevel))
				.onChange(async (v) => {
					settings.manualHeadingLevel = Number(v);
					await plugin.saveSettings();
				}));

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

		this.textSetting("Status property", "Holds a book's reading status.", "statusProperty");
		this.textSetting("Reading value", "The status of a book you are currently reading.", "readingValue");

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
		this.textSetting("Last read property", "", "lastReadProperty");
		this.textSetting("Total pages property", "Read to work out progress. Never changed.", "totalPagesProperty");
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
