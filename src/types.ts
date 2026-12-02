export interface FlareVoiceNotesSettings {
	/** Vault folder Flare exports Markdown notes into. */
	voiceNotesFolder: string;
	/** Daily note folder. Empty means "use the Daily notes core plugin setting". */
	dailyNotesFolder: string;
	/** Moment-style date format for daily note names. Empty means "use the core plugin setting". */
	dailyNoteDateFormat: string;
	/** Heading written above the embeds. Empty means "write embeds with no heading". */
	heading: string;
	/** React to new and changed voice notes while Obsidian is open. */
	autoEmbedNewNotes: boolean;
	/** Run one reconciliation pass when the workspace finishes loading. */
	embedMissingOnStartup: boolean;
	/** Create the daily note when it does not exist yet. */
	createDailyNoteIfMissing: boolean;
}

export const DEFAULT_SETTINGS: FlareVoiceNotesSettings = {
	voiceNotesFolder: "Notes/Voice",
	dailyNotesFolder: "",
	dailyNoteDateFormat: "",
	heading: "## Voice note",
	autoEmbedNewNotes: true,
	embedMissingOnStartup: true,
	createDailyNoteIfMissing: true,
};
