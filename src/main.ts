import { Notice, Plugin, TAbstractFile, TFile } from "obsidian";
import { DEFAULT_SETTINGS, type FlareVoiceNotesSettings } from "./types.ts";
import { FlareVoiceNotesSettingTab } from "./settings.ts";
import {
	embedAllVoiceNotes,
	embedVoiceNote,
	isVoiceNoteFile,
	normaliseFolderPath,
	type ScanSummary,
} from "./scan.ts";

/** Long enough for a synced or saved file to settle before the daily note is touched. */
const DEBOUNCE_MS = 1200;

export default class FlareVoiceNotesPlugin extends Plugin {
	settings: FlareVoiceNotesSettings = { ...DEFAULT_SETTINGS };

	/** Debounced work keyed by file path, so a burst of saves produces one write. */
	private readonly pending = new Map<string, number>();

	/** Serialises all vault writes: startup, events and commands share one queue. */
	private writes: Promise<void> = Promise.resolve();

	async onload(): Promise<void> {
		await this.loadSettings();
		this.addSettingTab(new FlareVoiceNotesSettingTab(this.app, this));

		this.addRibbonIcon("mic", "Embed missing Flare voice notes", () => this.reconcile(true));

		this.addCommand({
			id: "embed-missing-voice-notes",
			name: "Embed missing voice notes into daily notes",
			callback: () => this.reconcile(true),
		});

		this.registerEvent(this.app.vault.on("create", (file) => this.schedule(file)));
		this.registerEvent(this.app.vault.on("modify", (file) => this.schedule(file)));

		this.app.workspace.onLayoutReady(() => {
			if (this.settings.embedMissingOnStartup) {
				this.reconcile(false);
			}
		});
	}

	onunload(): void {
		for (const timer of this.pending.values()) {
			window.clearTimeout(timer);
		}
		this.pending.clear();
	}

	async loadSettings(): Promise<void> {
		const stored = (await this.loadData()) as Partial<FlareVoiceNotesSettings> | null;
		this.settings = { ...DEFAULT_SETTINGS, ...(stored ?? {}) };
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}

	/**
	 * Reconcile the whole voice folder.
	 *
	 * Manual runs always report the result. Automatic runs stay quiet unless
	 * something changed or a note could not be embedded.
	 */
	reconcile(manual: boolean): void {
		this.enqueue(async () => {
			try {
				const summary = await embedAllVoiceNotes(this.app, this.settings);
				const message = summarise(summary, manual, this.settings.voiceNotesFolder);
				if (message !== null) {
					new Notice(message);
				}
			} catch (error) {
				const message = error instanceof Error ? error.message : String(error);
				new Notice(`Flare Sidekick: ${message}`);
				console.error("Flare Sidekick: reconciliation failed", error);
			}
		});
	}

	private schedule(file: TAbstractFile): void {
		if (!this.settings.autoEmbedNewNotes) {
			return;
		}
		if (!(file instanceof TFile) || !isVoiceNoteFile(file, this.settings)) {
			return;
		}

		const timer = this.pending.get(file.path);
		if (timer !== undefined) {
			window.clearTimeout(timer);
		}

		const next = window.setTimeout(() => {
			this.pending.delete(file.path);
			this.enqueue(async () => {
				try {
					const outcome = await embedVoiceNote(this.app, file, this.settings);
					if (outcome === "embedded" || outcome === "created") {
						console.debug(`Flare Sidekick: ${outcome} for ${file.path}`);
					}
				} catch (error) {
					console.error(`Flare Sidekick: failed to embed ${file.path}`, error);
				}
			});
		}, DEBOUNCE_MS);

		this.pending.set(file.path, next);
	}

	private enqueue(task: () => Promise<void>): void {
		this.writes = this.writes.then(task).catch((error) => {
			console.error("Flare Sidekick: queued task failed", error);
		});
	}
}

function summarise(summary: ScanSummary, manual: boolean, folder: string): string | null {
	const changes = summary.embedded + summary.created;
	const failure = summary.errors > 0 ? `, ${summary.errors} failed` : "";

	if (summary.total === 0) {
		return manual ? `Flare: no voice notes found in ${normaliseFolderPath(folder) || "/"}` : null;
	}

	if (changes === 0) {
		if (!manual) {
			return null;
		}
		return `Flare: all ${summary.total} voice notes already embedded${failure}`;
	}

	const noun = changes === 1 ? "voice note" : "voice notes";
	const daily = summary.created > 0 ? `, created ${summary.created} daily notes` : "";
	return `Flare: embedded ${changes} new ${noun}${daily}${failure}`;
}
