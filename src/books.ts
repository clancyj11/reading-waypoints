import { App, TFile, getAllTags } from "obsidian";
import { WaypointSettings } from "./settings";
import { isTemplate } from "./templates";
import { LocationType, inAnyFolder, matchesFolder, matchesProperty, matchesTag, normaliseLocationType } from "./waypoint";

export function frontmatterOf(app: App, file: TFile): Record<string, unknown> {
	return app.metadataCache.getFileCache(file)?.frontmatter ?? {};
}

export function isBook(app: App, file: TFile, settings: WaypointSettings): boolean {
	if (file.extension !== "md" || inAnyFolder(file.path, settings.excludedFolders)) return false;
	// Book templates usually carry the same tag or properties as real books.
	if (isTemplate(app, file, settings.templatePath)) return false;
	switch (settings.bookMode) {
		case "folder":
			return matchesFolder(file.path, settings.bookValue);
		case "property":
			return matchesProperty(frontmatterOf(app, file), settings.bookValue);
		case "tag": {
			const cache = app.metadataCache.getFileCache(file);
			return matchesTag((cache && getAllTags(cache)) ?? [], settings.bookValue);
		}
	}
}

export function isReading(app: App, file: TFile, settings: WaypointSettings): boolean {
	return matchesProperty(frontmatterOf(app, file), `${settings.statusProperty}=${settings.readingValue}`);
}

/** All book notes: those being read first, then most recently edited first. */
export function listBooks(app: App, settings: WaypointSettings): TFile[] {
	return app.vault.getMarkdownFiles()
		.filter((file) => isBook(app, file, settings))
		.map((file) => ({ file, reading: isReading(app, file, settings) }))
		.sort((a, b) => Number(b.reading) - Number(a.reading) || b.file.stat.mtime - a.file.stat.mtime)
		.map(({ file }) => file);
}

export function bookLocationType(app: App, file: TFile, settings: WaypointSettings): LocationType {
	return normaliseLocationType(frontmatterOf(app, file)[settings.locationTypeProperty], settings.defaultLocationType);
}
