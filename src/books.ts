import { App, TFile, getAllTags, normalizePath } from "obsidian";
import { WaypointSettings } from "./settings";
import { isTemplate } from "./templates";
import { LocationType, dateValue, inAnyFolder, isCurrentlyReading, matchesFolder, matchesProperty, matchesTag, normaliseLocationType } from "./waypoint";

export function frontmatterOf(app: App, file: TFile): Record<string, unknown> {
	return app.metadataCache.getFileCache(file)?.frontmatter ?? {};
}

export function isBook(app: App, file: TFile, settings: WaypointSettings): boolean {
	if (file.extension !== "md" || inAnyFolder(file.path, settings.excludedFolders)) return false;
	// Book templates usually carry the same tag or properties as real books.
	if (isTemplate(app, file, settings.templatePath)) return false;
	switch (settings.bookMode) {
		case "folder":
			return matchesFolder(file.path, normalizePath(settings.bookValue));
		case "property":
			return matchesProperty(frontmatterOf(app, file), settings.bookValue);
		case "tag": {
			const cache = app.metadataCache.getFileCache(file);
			return matchesTag((cache && getAllTags(cache)) ?? [], settings.bookValue);
		}
	}
}

/** All book notes, most recently edited first. */
export function listBooks(app: App, settings: WaypointSettings): TFile[] {
	return app.vault.getMarkdownFiles()
		.filter((file) => isBook(app, file, settings))
		.sort((a, b) => b.stat.mtime - a.stat.mtime);
}

/** Books in progress, most recently read first. */
export function listCurrentBooks(app: App, settings: WaypointSettings): TFile[] {
	const lastRead = (file: TFile) => dateValue(frontmatterOf(app, file)[settings.lastReadProperty]);
	return listBooks(app, settings)
		.filter((file) => isCurrentlyReading(frontmatterOf(app, file), settings))
		.sort((a, b) => lastRead(b).localeCompare(lastRead(a)));
}

export function bookLocationType(app: App, file: TFile, settings: WaypointSettings): LocationType {
	return normaliseLocationType(frontmatterOf(app, file)[settings.locationTypeProperty], settings.defaultLocationType);
}
