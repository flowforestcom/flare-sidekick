import assert from "node:assert/strict";
import { test } from "node:test";
import { addEmbed, embedFor, ensureEmbed, hasEmbed } from "../src/embed.ts";

test("builds the embed Flare uses", () => {
	assert.equal(embedFor("2026-08-30_22-05-14"), "![[2026-08-30_22-05-14]]");
});

test("detects embeds, aliases and plain links", () => {
	assert.equal(hasEmbed("![[2026-08-30_22-05-14]]", "2026-08-30_22-05-14"), true);
	assert.equal(hasEmbed("![[2026-08-30_22-05-14|voice]]", "2026-08-30_22-05-14"), true);
	assert.equal(hasEmbed("[[2026-08-30_22-05-14]]", "2026-08-30_22-05-14"), true);
});

test("does not confuse a longer stem for the note", () => {
	assert.equal(hasEmbed("![[2026-08-30_22-05-140]]", "2026-08-30_22-05-14"), false);
	assert.equal(hasEmbed("![[2026-08-30_22-05-14 extra]]", "2026-08-30_22-05-14"), false);
});

test("writes a heading and embed into an empty daily note", () => {
	assert.equal(addEmbed("", "## Voice note", "![[a]]"), "## Voice note\n\n![[a]]\n");
});

test("adds a new section after existing content", () => {
	assert.equal(
		addEmbed("Morning pages.", "## Voice note", "![[a]]"),
		"Morning pages.\n\n## Voice note\n\n![[a]]\n",
	);
});

test("appends under an existing heading without repeating it", () => {
	const before = "## Voice note\n\n![[a]]";
	assert.equal(addEmbed(before, "## Voice note", "![[b]]"), "## Voice note\n\n![[a]]\n\n![[b]]\n");
});

test("adds the embed at the end, preserving later sections", () => {
	const before = "## Voice note\n\n![[a]]\n\n## Done\n\nStuff.";
	assert.equal(
		addEmbed(before, "## Voice note", "![[b]]"),
		"## Voice note\n\n![[a]]\n\n## Done\n\nStuff.\n\n![[b]]\n",
	);
});

test("supports notes with no heading", () => {
	assert.equal(addEmbed("", "", "![[a]]"), "![[a]]\n");
	assert.equal(addEmbed("Existing", "", "![[a]]"), "Existing\n\n![[a]]\n");
});

test("preserves CRLF line endings", () => {
	assert.equal(
		addEmbed("Line one\r\n", "## Voice note", "![[a]]"),
		"Line one\r\n\r\n## Voice note\r\n\r\n![[a]]\r\n",
	);
});

test("ensureEmbed reports already embedded notes as null", () => {
	assert.equal(ensureEmbed("![[a]]", "## Voice note", "a"), null);
	assert.equal(ensureEmbed("[[a]]", "## Voice note", "a"), null);
});

test("ensureEmbed returns the new note when the embed is missing", () => {
	assert.equal(
		ensureEmbed("Some text", "## Voice note", "2026-08-30_22-05-14"),
		"Some text\n\n## Voice note\n\n![[2026-08-30_22-05-14]]\n",
	);
});

test("re-running ensureEmbed on its own output is a no-op", () => {
	const once = ensureEmbed("", "## Voice note", "a");
	assert.notEqual(once, null);
	assert.equal(ensureEmbed(once as string, "## Voice note", "a"), null);
});
