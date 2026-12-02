/**
 * Date handling for Flare voice notes.
 *
 * Flare writes an ISO 8601 `date` field in the front-matter and one of three
 * file-name patterns:
 *
 *   YYYY-MM-DD_HH-mm-ss.md   (default)
 *    YYYYMMDD-HHmmss.md      (compact)
 *   YYYY-MM-DD HH.mm.ss.md   (spaced)
 *
 * The front-matter value is authoritative because it records the moment
 * recording stopped in the recording device's time zone. The file name is the
 * fallback, which matters when Obsidian has not indexed a freshly synced file
 * yet. Everything here is pure so it can be unit tested without Obsidian.
 */

const MONTH_NAMES = [
	"January",
	"February",
	"March",
	"April",
	"May",
	"June",
	"July",
	"August",
	"September",
	"October",
	"November",
	"December",
];

const MONTH_NAMES_SHORT = MONTH_NAMES.map((name) => name.slice(0, 3));

const DAY_NAMES = [
	"Sunday",
	"Monday",
	"Tuesday",
	"Wednesday",
	"Thursday",
	"Friday",
	"Saturday",
];

const DAY_NAMES_SHORT = DAY_NAMES.map((name) => name.slice(0, 3));

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

function pad2(value: number): string {
	return String(value).padStart(2, "0");
}

export function isValidCalendarDate(year: number, month: number, day: number): boolean {
	if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
		return false;
	}
	if (month < 1 || month > 12 || day < 1 || day > 31) {
		return false;
	}
	const probe = new Date(Date.UTC(year, month - 1, day));
	return (
		probe.getUTCFullYear() === year &&
		probe.getUTCMonth() === month - 1 &&
		probe.getUTCDate() === day
	);
}

function toIsoDate(year: string | number, month: string | number, day: string | number): string | null {
	const y = Number(year);
	const m = Number(month);
	const d = Number(day);
	if (!isValidCalendarDate(y, m, d)) {
		return null;
	}
	return `${String(y).padStart(4, "0")}-${pad2(m)}-${pad2(d)}`;
}

/**
 * Read a calendar date out of the front-matter `date` value.
 *
 * Accepts the ISO strings Flare writes, `Date` objects (some YAML parsers
 * promote timestamps), and plain `YYYY-MM-DD` strings. The leading calendar
 * date is used as written instead of being converted to the viewer's time zone,
 * so a note recorded at 11pm on the 30th stays on the 30th.
 */
export function dateFromFrontmatter(value: unknown): string | null {
	if (value instanceof Date) {
		if (Number.isNaN(value.getTime())) {
			return null;
		}
		return toIsoDate(value.getFullYear(), value.getMonth() + 1, value.getDate());
	}
	if (typeof value === "number" && Number.isFinite(value)) {
		const asDate = new Date(value);
		if (Number.isNaN(asDate.getTime())) {
			return null;
		}
		return toIsoDate(asDate.getFullYear(), asDate.getMonth() + 1, asDate.getDate());
	}
	if (typeof value !== "string") {
		return null;
	}
	const trimmed = value.trim().replace(/^["']|["']$/g, "");
	const match = /^(\d{4})-(\d{2})-(\d{2})(?:$|[T\s])/.exec(trimmed);
	if (!match) {
		return null;
	}
	return toIsoDate(match[1], match[2], match[3]);
}

/** Read a calendar date out of a Flare file name, allowing for the three patterns. */
export function dateFromBasename(basename: string): string | null {
	const dashed = /^(\d{4})-(\d{2})-(\d{2})(?:$|[_ T])/.exec(basename);
	if (dashed) {
		return toIsoDate(dashed[1], dashed[2], dashed[3]);
	}
	const compact = /^(\d{4})(\d{2})(\d{2})(?:$|[-_ T])/.exec(basename);
	if (compact) {
		return toIsoDate(compact[1], compact[2], compact[3]);
	}
	return null;
}

/** Prefer the front-matter date, then the file name. Null means "not a dated note". */
export function resolveNoteDate(frontmatterDate: unknown, basename: string): string | null {
	return dateFromFrontmatter(frontmatterDate) ?? dateFromBasename(basename);
}

/**
 * Expand a daily note date format for one ISO date.
 *
 * Supported tokens: YYYY, YY, MMMM, MMM, MM, M, DD, D, dddd, ddd. Square
 * brackets escape literal text, matching Moment. Unknown text is left alone.
 */
export function formatDailyNoteName(isoDate: string, format: string): string {
	const match = ISO_DATE.exec(isoDate.trim());
	if (!match) {
		return isoDate;
	}
	const year = Number(match[1]);
	const month = Number(match[2]);
	const day = Number(match[3]);
	const probe = new Date(Date.UTC(year, month - 1, day));
	const weekday = probe.getUTCDay();
	const tokens: Record<string, string> = {
		YYYY: String(year),
		YY: String(year).slice(-2),
		MMMM: MONTH_NAMES[month - 1],
		MMM: MONTH_NAMES_SHORT[month - 1],
		MM: pad2(month),
		M: String(month),
		DD: pad2(day),
		D: String(day),
		dddd: DAY_NAMES[weekday],
		ddd: DAY_NAMES_SHORT[weekday],
	};
	return format.replace(
		/\[([^\]]*)\]|YYYY|YY|MMMM|MMM|MM|M|DD|D|dddd|ddd/g,
		(whole, literal: string | undefined) => {
			if (literal !== undefined) {
				return literal;
			}
			return tokens[whole] ?? whole;
		},
	);
}
