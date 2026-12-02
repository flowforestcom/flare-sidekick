import assert from "node:assert/strict";
import { test } from "node:test";
import {
	dateFromBasename,
	dateFromFrontmatter,
	formatDailyNoteName,
	isValidCalendarDate,
	resolveNoteDate,
} from "../src/date.ts";

test("reads the default Flare file name pattern", () => {
	assert.equal(dateFromBasename("2026-08-30_22-05-14"), "2026-08-30");
});

test("reads the compact Flare file name pattern", () => {
	assert.equal(dateFromBasename("20260315-094207"), "2026-03-15");
});

test("reads the spaced Flare file name pattern", () => {
	assert.equal(dateFromBasename("2026-03-15 09.42.07"), "2026-03-15");
});

test("reads a date-only file name", () => {
	assert.equal(dateFromBasename("2026-03-15"), "2026-03-15");
});

test("ignores names without a leading date", () => {
	assert.equal(dateFromBasename("meeting notes"), null);
	assert.equal(dateFromBasename("2026 ideas"), null);
});

test("keeps the written calendar date of an offset timestamp", () => {
	assert.equal(dateFromFrontmatter("2026-11-13T23:53:15-08:00"), "2026-11-13");
	assert.equal(dateFromFrontmatter("2026-11-13T00:05:00+11:00"), "2026-11-13");
});

test("accepts quoted front matter timestamps", () => {
	assert.equal(dateFromFrontmatter('"2026-09-11T11:06:34+10:00"'), "2026-09-11");
});

test("accepts Date and epoch values from YAML parsers", () => {
	assert.equal(dateFromFrontmatter(new Date(2026, 0, 2, 23, 30)), "2026-01-02");
	assert.match(dateFromFrontmatter(Date.UTC(2026, 0, 2, 12, 0)) ?? "", /^\d{4}-\d{2}-\d{2}$/);
});

test("rejects impossible calendar dates", () => {
	assert.equal(dateFromFrontmatter("2026-02-31T10:00:00+10:00"), null);
	assert.equal(dateFromBasename("2026-02-31_10-00-00"), null);
	assert.equal(isValidCalendarDate(2026, 13, 1), false);
	assert.equal(isValidCalendarDate(2026, 2, 29), false);
	assert.equal(isValidCalendarDate(2024, 2, 29), true);
});

test("prefers the front matter date over the file name", () => {
	assert.equal(resolveNoteDate("2026-05-01T23:59:00+10:00", "2026-04-30_23-59-00"), "2026-05-01");
});

test("falls back to the file name", () => {
	assert.equal(resolveNoteDate(undefined, "2026-05-01_10-00-00"), "2026-05-01");
});

test("formats the default daily note name", () => {
	assert.equal(formatDailyNoteName("2026-08-30", "YYYY-MM-DD"), "2026-08-30");
});

test("formats longer tokens and literals", () => {
	assert.equal(formatDailyNoteName("2026-08-30", "YYYY/MM/MMMM dddd"), "2026/08/August Sunday");
	assert.equal(formatDailyNoteName("2026-01-02", "[Week] YYYY-[W]DD"), "Week 2026-W02");
});

test("leaves an unknown format untouched", () => {
	assert.equal(formatDailyNoteName("2026-08-30", "journal"), "journal");
});
