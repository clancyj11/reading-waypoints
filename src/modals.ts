import { App, FuzzySuggestModal, Modal, Notice, Setting, TFile } from "obsidian";
import { LocationType } from "./waypoint";

export class NotePickerModal extends FuzzySuggestModal<TFile> {
	constructor(
		app: App,
		private notes: TFile[],
		placeholder: string,
		private textOf: (note: TFile) => string,
		private onPick: (note: TFile) => void,
	) {
		super(app);
		this.setPlaceholder(placeholder);
	}

	getItems(): TFile[] {
		return this.notes;
	}

	getItemText(note: TFile): string {
		return this.textOf(note);
	}

	onChooseItem(note: TFile): void {
		this.onPick(note);
	}
}

const LOCATION_LABELS: Record<LocationType, string> = {
	page: "Page",
	percent: "Percent",
	location: "Location",
	chapter: "Chapter",
};

export interface WaypointModalOptions {
	title: string;
	locationType: LocationType;
	lastLocation: string; // already formatted, "" if none
	/** Saves the waypoint. If it throws, the modal stays open so nothing typed is lost. */
	onSubmit: (location: string, note: string) => Promise<void>;
}

export class WaypointModal extends Modal {
	private saving = false;

	constructor(app: App, private options: WaypointModalOptions) {
		super(app);
	}

	onOpen(): void {
		const { title, locationType, lastLocation } = this.options;
		this.titleEl.setText(title);
		this.contentEl.addClass("reading-waypoints-modal");

		const label = LOCATION_LABELS[locationType];
		const location = this.contentEl.createEl("input", {
			type: "text",
			placeholder: lastLocation ? `Last: ${lastLocation}` : label,
			attr: {
				"aria-label": label,
				autocomplete: "off",
				// Pages and chapters keep the full keyboard: "xii", "10-12" and "Prologue" are all valid.
				inputmode: locationType === "percent" ? "decimal" : locationType === "location" ? "numeric" : "text",
				enterkeyhint: "done",
			},
		});
		const note = this.contentEl.createEl("textarea", {
			placeholder: "Note (optional)",
			attr: { "aria-label": "Note", rows: "4", enterkeyhint: "done" },
		});

		const submit = () => void this.submit(location.value, note.value);
		const fields: HTMLElement[] = [location, note];
		for (const el of fields) {
			el.addEventListener("keydown", (evt) => {
				// isComposing: Enter is confirming an IME suggestion, not submitting.
				if (evt.key !== "Enter" || evt.shiftKey || evt.isComposing) return;
				evt.preventDefault();
				submit();
			});
		}

		new Setting(this.contentEl).addButton((b) => b.setButtonText("Add waypoint").setCta().onClick(submit));
		location.focus();
	}

	onClose(): void {
		this.contentEl.empty();
	}

	private async submit(location: string, note: string): Promise<void> {
		if (this.saving) return;
		this.saving = true;
		try {
			await this.options.onSubmit(location, note);
			this.close();
		} catch (e) {
			console.error("Reading Waypoints: could not save waypoint", e);
			new Notice("Couldn't save the waypoint. Your text is still here, so you can try again.");
		} finally {
			this.saving = false;
		}
	}
}
