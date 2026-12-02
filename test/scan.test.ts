import assert from "node:assert/strict";
import { test } from "node:test";
import type { App } from "obsidian";
import { embedAllVoiceNotes, resolveDailyConfig } from "../src/scan.ts";
import { DEFAULT_SETTINGS, type FlareVoiceNotesSettings } from "../src/types.ts";

interface FakeFile {
	kind: "file";
	path: string;
	name: string;
	basename: string;
	extension: "md";
	parent: FakeFolder;
}

interface FakeFolder {
	kind: "folder";
	path: string;
	name: string;
	children: Array<FakeFile | FakeFolder>;
}

class FakeVault {
	readonly contents = new Map<string, string>();
	readonly files = new Map<string, FakeFile>();
	readonly folders = new Map<string, FakeFolder>();
	readonly root: FakeFolder;

	constructor(files: Record<string, string> = {}, folders: string[] = []) {
		this.root = { kind: "folder", path: "", name: "", children: [] };
		this.folders.set("", this.root);
		for (const folder of folders) {
			this.ensureFolder(folder);
		}
		for (const [path, text] of Object.entries(files)) {
			this.addFile(path, text);
		}
	}

	ensureFolder(path: string): FakeFolder {
		const existing = this.folders.get(path);
		if (existing) {
			return existing;
		}
		const parentPath = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
		const parent = this.ensureFolder(parentPath);
		const folder: FakeFolder = {
			kind: "folder",
			path,
			name: path.split("/").pop() ?? path,
			children: [],
		};
		this.folders.set(path, folder);
		parent.children.push(folder);
		return folder;
	}

	addFile(path: string, text: string): FakeFile {
		const parentPath = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
		const parent = this.ensureFolder(parentPath);
		const name = path.split("/").pop() ?? path;
		const file: FakeFile = {
			kind: "file",
			path,
			name,
			basename: name.replace(/\.md$/, ""),
			extension: "md",
			parent,
		};
		this.files.set(path, file);
		this.contents.set(path, text);
		parent.children.push(file);
		return file;
	}

	getRoot(): FakeFolder {
		return this.root;
	}

	getAbstractFileByPath(path: string): FakeFile | FakeFolder | null {
		return this.files.get(path) ?? this.folders.get(path) ?? null;
	}

	async read(file: FakeFile): Promise<string> {
		const text = this.contents.get(file.path);
		if (text === undefined) {
			throw new Error(`No such file: ${file.path}`);
		}
		return text;
	}

	async cachedRead(file: FakeFile): Promise<string> {
		return this.read(file);
	}

	async create(path: string, data: string): Promise<FakeFile> {
		if (this.getAbstractFileByPath(path)) {
			throw new Error(`Already exists: ${path}`);
		}
		return this.addFile(path, data);
	}

	async createFolder(path: string): Promise<FakeFolder> {
		return this.ensureFolder(path);
	}

	async modify(file: FakeFile, data: string): Promise<void> {
		this.contents.set(file.path, data);
	}
}

/** Fake vault that also exposes Vault.process, to exercise the atomic write path. */
class ProcessingFakeVault extends FakeVault {
	async process(file: FakeFile, fn: (data: string) => string): Promise<string> {
		const next = fn(await this.read(file));
		await this.modify(file, next);
		return next;
	}
}

type Frontmatter = Record<string, unknown>;

function makeApp(
	vault: FakeVault,
	options: {
		frontmatter?: Map<string, Frontmatter>;
		coreDaily?: { folder?: string; format?: string };
	} = {},
): App {
	return {
		vault,
		metadataCache: {
			getFileCache: (file: FakeFile) => {
				const frontmatter = options.frontmatter?.get(file.path);
				return frontmatter ? { frontmatter } : null;
			},
		},
		internalPlugins: {
			getPluginById: (id: string) =>
				id === "daily-notes"
					? { instance: { options: options.coreDaily ?? {} } }
					: undefined,
		},
	} as unknown as App;
}

function settings(overrides: Partial<FlareVoiceNotesSettings> = {}): FlareVoiceNotesSettings {
	return {
		...DEFAULT_SETTINGS,
		voiceNotesFolder: "Notes/Voice",
		dailyNotesFolder: "Notes/Daily",
		...overrides,
	};
}

const VOICE_NOTE =
	"---\ndate: 2026-08-30T22:05:14+10:00\nduration_sec: 4.1\ntags: [voice-note]\n---\n\nHello Jenna.\n";

test("creates the daily note with a heading and embed", async () => {
	const vault = new FakeVault(
		{ "Notes/Voice/2026-08-30_22-05-14.md": VOICE_NOTE },
		["Notes/Voice", "Notes/Daily"],
	);

	const summary = await embedAllVoiceNotes(makeApp(vault), settings());

	assert.equal(summary.created, 1);
	assert.equal(summary.total, 1);
	assert.equal(
		vault.contents.get("Notes/Daily/2026-08-30.md"),
		"## Voice note\n\n![[2026-08-30_22-05-14]]\n",
	);
});

test("appends to an existing daily note and is idempotent", async () => {
	const vault = new FakeVault(
		{
			"Notes/Voice/2026-08-30_22-05-14.md": VOICE_NOTE,
			"Notes/Voice/2026-08-30_22-05-36.md": VOICE_NOTE,
			"Notes/Daily/2026-08-30.md": "## Voice note\n\n![[2026-08-30_22-05-14]]\n",
		},
		["Notes/Voice", "Notes/Daily"],
	);

	const app = makeApp(vault);
	const first = await embedAllVoiceNotes(app, settings());
	assert.equal(first.embedded, 1);
	assert.equal(first.alreadyEmbedded, 1);
	assert.equal(
		vault.contents.get("Notes/Daily/2026-08-30.md"),
		"## Voice note\n\n![[2026-08-30_22-05-14]]\n\n![[2026-08-30_22-05-36]]\n",
	);

	const before = vault.contents.get("Notes/Daily/2026-08-30.md");
	const second = await embedAllVoiceNotes(app, settings());
	assert.equal(second.embedded, 0);
	assert.equal(second.created, 0);
	assert.equal(second.alreadyEmbedded, 2);
	assert.equal(vault.contents.get("Notes/Daily/2026-08-30.md"), before);
});

test("adds a heading to a daily note that has none", async () => {
	const vault = new FakeVault(
		{
			"Notes/Voice/2026-08-30_22-05-14.md": VOICE_NOTE,
			"Notes/Daily/2026-08-30.md": "Morning pages.",
		},
		["Notes/Voice", "Notes/Daily"],
	);

	await embedAllVoiceNotes(makeApp(vault), settings());

	assert.equal(
		vault.contents.get("Notes/Daily/2026-08-30.md"),
		"Morning pages.\n\n## Voice note\n\n![[2026-08-30_22-05-14]]\n",
	);
});

test("prefers the front matter date over the file name", async () => {
	const path = "Notes/Voice/2026-08-30_23-59-00.md";
	const vault = new FakeVault({ [path]: VOICE_NOTE }, ["Notes/Voice", "Notes/Daily"]);
	const frontmatter = new Map([[path, { date: "2026-08-31T00:05:00+10:00" }]]);

	await embedAllVoiceNotes(makeApp(vault, { frontmatter }), settings());

	assert.ok(vault.contents.has("Notes/Daily/2026-08-31.md"));
	assert.equal(vault.contents.has("Notes/Daily/2026-08-30.md"), false);
});

test("reads the date from raw front matter when the cache is cold", async () => {
	const path = "Notes/Voice/recording.md";
	const vault = new FakeVault(
		{ [path]: "---\ndate: 2026-09-11T11:06:34+10:00\n---\n\nIs this one working?\n" },
		["Notes/Voice", "Notes/Daily"],
	);

	const summary = await embedAllVoiceNotes(makeApp(vault), settings());

	assert.equal(summary.created, 1);
	assert.ok(vault.contents.has("Notes/Daily/2026-09-11.md"));
});

test("follows the Daily notes core plugin folder and format", async () => {
	const vault = new FakeVault(
		{ "Notes/Voice/2026-08-30_22-05-14.md": VOICE_NOTE },
		["Notes/Voice"],
	);
	const app = makeApp(vault, { coreDaily: { folder: "Journal", format: "YYYY/MM/DD" } });
	const config = resolveDailyConfig(app, settings({ dailyNotesFolder: "" }));

	assert.deepEqual(config, { folder: "Journal", format: "YYYY/MM/DD" });

	const summary = await embedAllVoiceNotes(app, settings({ dailyNotesFolder: "" }));
	assert.equal(summary.created, 1);
	assert.ok(vault.contents.has("Journal/2026/08/30.md"));
});

test("does not create a daily note when the setting is off", async () => {
	const vault = new FakeVault(
		{ "Notes/Voice/2026-08-30_22-05-14.md": VOICE_NOTE },
		["Notes/Voice", "Notes/Daily"],
	);

	const summary = await embedAllVoiceNotes(
		makeApp(vault),
		settings({ createDailyNoteIfMissing: false }),
	);

	assert.equal(summary.dailyNoteMissing, 1);
	assert.equal(vault.contents.has("Notes/Daily/2026-08-30.md"), false);
});

test("skips notes with no discoverable date", async () => {
	const vault = new FakeVault(
		{ "Notes/Voice/unsorted thought.md": "No front matter here.\n" },
		["Notes/Voice", "Notes/Daily"],
	);

	const summary = await embedAllVoiceNotes(makeApp(vault), settings());

	assert.equal(summary.noDate, 1);
	assert.equal(summary.created, 0);
});

test("treats a plain wikilink as already embedded", async () => {
	const vault = new FakeVault(
		{
			"Notes/Voice/2026-08-30_22-05-14.md": VOICE_NOTE,
			"Notes/Daily/2026-08-30.md": "Saw [[2026-08-30_22-05-14]] earlier.\n",
		},
		["Notes/Voice", "Notes/Daily"],
	);

	const summary = await embedAllVoiceNotes(makeApp(vault), settings());

	assert.equal(summary.alreadyEmbedded, 1);
	assert.equal(
		vault.contents.get("Notes/Daily/2026-08-30.md"),
		"Saw [[2026-08-30_22-05-14]] earlier.\n",
	);
});

test("never embeds a note into itself", async () => {
	const vault = new FakeVault({ "Notes/Voice/2026-08-30.md": "Daily note in the voice folder." }, [
		"Notes/Voice",
	]);

	const summary = await embedAllVoiceNotes(
		makeApp(vault),
		settings({ dailyNotesFolder: "Notes/Voice" }),
	);

	assert.equal(summary.skippedSelf, 1);
	assert.equal(summary.errors, 0);
	assert.equal(vault.contents.get("Notes/Voice/2026-08-30.md"), "Daily note in the voice folder.");
});

test("writes through Vault.process when the API is available", async () => {
	const vault = new ProcessingFakeVault(
		{
			"Notes/Voice/2026-08-30_22-05-14.md": VOICE_NOTE,
			"Notes/Daily/2026-08-30.md": "## Voice note\n",
		},
		["Notes/Voice", "Notes/Daily"],
	);

	const summary = await embedAllVoiceNotes(makeApp(vault), settings());

	assert.equal(summary.embedded, 1);
	assert.equal(
		vault.contents.get("Notes/Daily/2026-08-30.md"),
		"## Voice note\n\n![[2026-08-30_22-05-14]]\n",
	);
});

test("creates a missing daily notes folder", async () => {
	const vault = new FakeVault({ "Notes/Voice/2026-08-30_22-05-14.md": VOICE_NOTE }, [
		"Notes/Voice",
	]);

	await embedAllVoiceNotes(makeApp(vault), settings());

	assert.ok(vault.folders.has("Notes/Daily"));
	assert.ok(vault.contents.has("Notes/Daily/2026-08-30.md"));
});

test("uses a custom heading", async () => {
	const vault = new FakeVault({ "Notes/Voice/2026-08-30_22-05-14.md": VOICE_NOTE }, [
		"Notes/Voice",
		"Notes/Daily",
	]);

	await embedAllVoiceNotes(makeApp(vault), settings({ heading: "### Spoken" }));

	assert.equal(
		vault.contents.get("Notes/Daily/2026-08-30.md"),
		"### Spoken\n\n![[2026-08-30_22-05-14]]\n",
	);
});
