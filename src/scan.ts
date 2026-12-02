import type { App, TAbstractFile, TFile, TFolder } from "obsidian";
import type { FlareVoiceNotesSettings } from "./types.ts";
import { formatDailyNoteName, resolveNoteDate } from "./date.ts";
import { ensureEmbed } from "./embed.ts";

/**
 * Structural checks instead of `instanceof`, so this module has no runtime
 * dependency on the Obsidian bundle and can be tested with a fake vault.
 */
function isFile(value: TAbstractFile | null): value is TFile {
	return value !== null && "extension" in value;
}

function isFolder(value: TAbstractFile | null): value is TFolder {
	return value !== null && "children" in value;
}

export interface DailyConfig {
	folder: string;
	format: string;
}

interface DailyNotesCoreOptions {
	folder?: string;
	format?: string;
}

interface InternalPlugins {
	getPluginById?: (
		id: string,
	) => { instance?: { options?: DailyNotesCoreOptions } } | undefined;
}

export type EmbedOutcome =
	| "embedded"
	| "created"
	| "already-embedded"
	| "no-date"
	| "daily-note-missing"
	| "skipped-self"
	| "error";

export interface ScanSummary {
	total: number;
	embedded: number;
	created: number;
	alreadyEmbedded: number;
	noDate: number;
	dailyNoteMissing: number;
	skippedSelf: number;
	errors: number;
}

/** Trim slashes so config and vault paths compare cleanly. */
export function normaliseFolderPath(path: string): string {
	return path.trim().replace(/^\/+|\/+$/g, "");
}

/**
 * Resolve where daily notes live.
 *
 * An explicit setting wins. Otherwise the Daily notes core plugin supplies the
 * folder and format, which keeps the plugin in step with settings the user
 * already controls. The date format defaults to YYYY-MM-DD.
 */
export function resolveDailyConfig(app: App, settings: FlareVoiceNotesSettings): DailyConfig {
	const internal = (app as App & { internalPlugins?: InternalPlugins }).internalPlugins;
	const core = internal?.getPluginById?.("daily-notes")?.instance?.options;
	const folder = normaliseFolderPath(settings.dailyNotesFolder || core?.folder || "");
	const format = settings.dailyNoteDateFormat.trim() || core?.format?.trim() || "YYYY-MM-DD";
	return { folder, format };
}

/** True when the file is a Markdown note directly inside the configured voice folder. */
export function isVoiceNoteFile(file: TFile, settings: FlareVoiceNotesSettings): boolean {
	if (file.extension !== "md") {
		return false;
	}
	const folder = normaliseFolderPath(settings.voiceNotesFolder);
	const parent = normaliseFolderPath(file.parent?.path ?? "");
	return parent === folder;
}

export function listVoiceNoteFiles(app: App, settings: FlareVoiceNotesSettings): TFile[] {
	const folder = normaliseFolderPath(settings.voiceNotesFolder);
	const root = folder.length === 0 ? app.vault.getRoot() : app.vault.getAbstractFileByPath(folder);

	if (!isFolder(root)) {
		throw new Error(`Voice notes folder not found: ${folder || "/"}`);
	}

	return root.children
		.filter((child): child is TFile => isFile(child) && child.extension === "md")
		.sort((a, b) => a.basename.localeCompare(b.basename));
}

/**
 * Front-matter is the source of truth, but a just-synced file may not be in the
 * metadata cache yet. Fall back to the file name, then to the raw front-matter.
 */
async function resolveFileDate(app: App, file: TFile): Promise<string | null> {
	const frontmatter = app.metadataCache.getFileCache(file)?.frontmatter;
	const fromCache = resolveNoteDate(frontmatter?.date ?? frontmatter?.created, file.basename);
	if (fromCache) {
		return fromCache;
	}

	const fromName = resolveNoteDate(undefined, file.basename);
	if (fromName) {
		return fromName;
	}

	const text = await app.vault.cachedRead(file);
	const block = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
	if (!block) {
		return null;
	}
	const line = /^date:\s*(.+)$/m.exec(block[1]);
	if (!line) {
		return null;
	}
	return resolveNoteDate(line[1].trim().replace(/^["']|["']$/g, ""), file.basename);
}

async function ensureFolder(app: App, path: string): Promise<void> {
	if (path.length === 0) {
		return;
	}
	const existing = app.vault.getAbstractFileByPath(path);
	if (isFolder(existing)) {
		return;
	}
	if (existing) {
		throw new Error(`Cannot create daily notes folder, a file is in the way: ${path}`);
	}
	await app.vault.createFolder(path);
}

/**
 * Embed one voice note into the daily note for its date.
 *
 * The write goes through `Vault.process` where available so a concurrent edit
 * of the same daily note cannot clobber the embed. The embed check is repeated
 * inside the process callback for that reason.
 */
export async function embedVoiceNote(
	app: App,
	file: TFile,
	settings: FlareVoiceNotesSettings,
	daily: DailyConfig = resolveDailyConfig(app, settings),
): Promise<EmbedOutcome> {
	const date = await resolveFileDate(app, file);
	if (date === null) {
		return "no-date";
	}

	const dailyName = formatDailyNoteName(date, daily.format);
	const dailyPath = daily.folder.length > 0 ? `${daily.folder}/${dailyName}.md` : `${dailyName}.md`;
	if (dailyPath === file.path) {
		return "skipped-self";
	}

	const existing = app.vault.getAbstractFileByPath(dailyPath);
	if (isFolder(existing)) {
		return "error";
	}

	if (isFile(existing)) {
		const current = await app.vault.read(existing);
		if (ensureEmbed(current, settings.heading, file.basename) === null) {
			return "already-embedded";
		}
		await writeEmbed(app, existing, settings, file.basename);
		return "embedded";
	}

	if (!settings.createDailyNoteIfMissing) {
		return "daily-note-missing";
	}

	await ensureFolder(app, daily.folder);
	const initial = ensureEmbed("", settings.heading, file.basename);
	await app.vault.create(dailyPath, initial ?? "");
	return "created";
}

async function writeEmbed(
	app: App,
	daily: TFile,
	settings: FlareVoiceNotesSettings,
	stem: string,
): Promise<void> {
	const vault = app.vault as App["vault"] & {
		process?: (file: TFile, fn: (data: string) => string) => Promise<string>;
	};

	if (typeof vault.process === "function") {
		await vault.process(daily, (data: string) => {
			const next = ensureEmbed(data, settings.heading, stem);
			return next ?? data;
		});
		return;
	}

	const data = await app.vault.read(daily);
	const next = ensureEmbed(data, settings.heading, stem);
	if (next !== null) {
		await app.vault.modify(daily, next);
	}
}

/** Reconcile every note in the voice folder. Safe to run repeatedly. */
export async function embedAllVoiceNotes(
	app: App,
	settings: FlareVoiceNotesSettings,
): Promise<ScanSummary> {
	const daily = resolveDailyConfig(app, settings);
	const files = listVoiceNoteFiles(app, settings);
	const summary: ScanSummary = {
		total: files.length,
		embedded: 0,
		created: 0,
		alreadyEmbedded: 0,
		noDate: 0,
		dailyNoteMissing: 0,
		skippedSelf: 0,
		errors: 0,
	};

	for (const file of files) {
		try {
			const outcome = await embedVoiceNote(app, file, settings, daily);
			switch (outcome) {
				case "embedded":
					summary.embedded += 1;
					break;
				case "created":
					summary.created += 1;
					break;
				case "already-embedded":
					summary.alreadyEmbedded += 1;
					break;
				case "no-date":
					summary.noDate += 1;
					console.warn(`Flare Sidekick: no date found for ${file.path}, skipped`);
					break;
				case "daily-note-missing":
					summary.dailyNoteMissing += 1;
					break;
				case "skipped-self":
					summary.skippedSelf += 1;
					break;
				case "error":
					summary.errors += 1;
					break;
			}
		} catch (error) {
			summary.errors += 1;
			console.error(`Flare Sidekick: failed to embed ${file.path}`, error);
		}
	}

	return summary;
}
