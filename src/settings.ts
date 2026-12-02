import { App, PluginSettingTab, Setting } from "obsidian";
import type FlareVoiceNotesPlugin from "./main.ts";

export class FlareVoiceNotesSettingTab extends PluginSettingTab {
	private readonly plugin: FlareVoiceNotesPlugin;

	constructor(app: App, plugin: FlareVoiceNotesPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();
		containerEl.createEl("h2", { text: "Flare Sidekick" });

		new Setting(containerEl)
			.setName("Voice notes folder")
			.setDesc(
				"Vault folder Flare exports Markdown notes into. Only Markdown files directly inside this folder are embedded; subfolders are ignored.",
			)
			.addText((text) =>
				text
					.setPlaceholder("Notes/Voice")
					.setValue(this.plugin.settings.voiceNotesFolder)
					.onChange(async (value) => {
						this.plugin.settings.voiceNotesFolder = value;
						await this.plugin.saveSettings();
					}),
			);

		new Setting(containerEl)
			.setName("Daily notes folder")
			.setDesc(
				"Leave empty to follow the Daily notes core plugin. Set a folder to override it.",
			)
			.addText((text) =>
				text
					.setPlaceholder("Notes/Daily")
					.setValue(this.plugin.settings.dailyNotesFolder)
					.onChange(async (value) => {
						this.plugin.settings.dailyNotesFolder = value;
						await this.plugin.saveSettings();
					}),
			);

		new Setting(containerEl)
			.setName("Daily note date format")
			.setDesc(
				"Leave empty to follow the Daily notes core plugin. Tokens: YYYY, YY, MMMM, MMM, MM, M, DD, D, dddd, ddd. Square brackets escape literal text.",
			)
			.addText((text) =>
				text
					.setPlaceholder("YYYY-MM-DD")
					.setValue(this.plugin.settings.dailyNoteDateFormat)
					.onChange(async (value) => {
						this.plugin.settings.dailyNoteDateFormat = value;
						await this.plugin.saveSettings();
					}),
			);

		new Setting(containerEl)
			.setName("Heading")
			.setDesc(
				"Heading written above the voice note embeds. Leave empty to write embeds with no heading.",
			)
			.addText((text) =>
				text
					.setPlaceholder("## Voice note")
					.setValue(this.plugin.settings.heading)
					.onChange(async (value) => {
						this.plugin.settings.heading = value;
						await this.plugin.saveSettings();
					}),
			);

		new Setting(containerEl)
			.setName("Embed new voice notes")
			.setDesc("Embed a voice note into its daily note shortly after it appears.")
			.addToggle((toggle) =>
				toggle
					.setValue(this.plugin.settings.autoEmbedNewNotes)
					.onChange(async (value) => {
						this.plugin.settings.autoEmbedNewNotes = value;
						await this.plugin.saveSettings();
					}),
			);

		new Setting(containerEl)
			.setName("Embed missing voice notes on startup")
			.setDesc(
				"Run one reconciliation pass when the workspace loads, so notes added while Obsidian was closed are picked up.",
			)
			.addToggle((toggle) =>
				toggle
					.setValue(this.plugin.settings.embedMissingOnStartup)
					.onChange(async (value) => {
						this.plugin.settings.embedMissingOnStartup = value;
						await this.plugin.saveSettings();
					}),
			);

		new Setting(containerEl)
			.setName("Create daily notes")
			.setDesc(
				"Create a missing daily note when a voice note needs one. It contains only the heading and embed; no template is applied.",
			)
			.addToggle((toggle) =>
				toggle
					.setValue(this.plugin.settings.createDailyNoteIfMissing)
					.onChange(async (value) => {
						this.plugin.settings.createDailyNoteIfMissing = value;
						await this.plugin.saveSettings();
					}),
			);

		new Setting(containerEl)
			.setName("Reconcile now")
			.setDesc("Embed every voice note in the folder that is not embedded yet.")
			.addButton((button) =>
				button
					.setButtonText("Embed missing")
					.setCta()
					.onClick(() => this.plugin.reconcile(true)),
			);
	}
}
