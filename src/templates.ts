import { App, TFile } from "obsidian";
import { folderFilesFirst, isTemplatePath } from "./waypoint";

/** The parts of Obsidian's undocumented plugin registries read below. Any of it may be missing. */
interface PluginRegistries {
	internalPlugins?: { getPluginById?(id: string): { instance?: { options?: { folder?: unknown } } } | null | undefined };
	plugins?: { plugins?: Record<string, { settings?: { templates_folder?: unknown } } | undefined> };
}

/** Template folders set in the core Templates plugin and in Templater. */
function templateFolders(app: App): string[] {
	const { internalPlugins, plugins } = app as unknown as PluginRegistries;
	return [
		internalPlugins?.getPluginById?.("templates")?.instance?.options?.folder,
		plugins?.plugins?.["templater-obsidian"]?.settings?.templates_folder,
	].filter((f): f is string => typeof f === "string" && f.trim() !== "");
}

/** True for the chosen book template and anything in a template folder. */
export function isTemplate(app: App, file: TFile, templatePath: string): boolean {
	return isTemplatePath(file.path, templateFolders(app), templatePath);
}

/** All markdown notes by path, with those in a template folder first. */
export function listTemplateCandidates(app: App): TFile[] {
	const files = app.vault.getMarkdownFiles().sort((a, b) => a.path.localeCompare(b.path));
	return folderFilesFirst(files, templateFolders(app));
}
