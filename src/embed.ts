/**
 * Markdown assembly for daily notes.
 *
 * The job is small but it has to be idempotent: the plugin runs on startup, on
 * vault events and on demand, and all three paths may see the same voice note.
 * These helpers are pure so the rules can be tested without an Obsidian vault.
 */

function escapeRegExp(value: string): string {
	return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** The embed Flare voice notes use, for example `![[2026-08-30_22-05-14]]`. */
export function embedFor(stem: string): string {
	return `![[${stem}]]`;
}

/**
 * True when the note already references the voice note.
 *
 * A plain `[[stem]]` link counts as referenced, as does an aliased embed, so a
 * hand-written link is never duplicated.
 */
export function hasEmbed(content: string, stem: string): boolean {
	if (stem.length === 0) {
		return false;
	}
	const pattern = new RegExp(`!?\\[\\[${escapeRegExp(stem)}(?:[|#][^\\]]*)?\\]\\]`);
	return pattern.test(content);
}

function normalise(content: string): string {
	return content.replace(/\r\n/g, "\n").replace(/\n+$/, "");
}

/**
 * Append an embed to a note.
 *
 * When the heading is missing it is added with the embed. When the heading is
 * present the embed goes on the end of the file, which keeps the list of voice
 * notes together and preserves anything written after the heading. Existing
 * content is never rewritten, only extended, and CRLF notes keep their line
 * endings.
 */
export function addEmbed(content: string, heading: string, embed: string): string {
	const usesCrlf = content.includes("\r\n");
	const body = normalise(content);
	const trimmedHeading = heading.trim();
	const headingPattern =
		trimmedHeading.length > 0
			? new RegExp(`^${escapeRegExp(trimmedHeading)}\\s*$`, "m")
			: null;
	const headingPresent = headingPattern !== null && headingPattern.test(body);
	const section = trimmedHeading.length > 0 ? `${trimmedHeading}\n\n${embed}` : embed;

	let next: string;
	if (body.length === 0) {
		next = `${section}\n`;
	} else if (headingPresent) {
		next = `${body}\n\n${embed}\n`;
	} else {
		next = `${body}\n\n${section}\n`;
	}

	return usesCrlf ? next.replace(/\n/g, "\r\n") : next;
}

/**
 * Return the note with the embed added, or null when it is already there.
 * This is the single entry point the vault writer uses.
 */
export function ensureEmbed(content: string, heading: string, stem: string): string | null {
	if (hasEmbed(content, stem)) {
		return null;
	}
	return addEmbed(content, heading, embedFor(stem));
}
