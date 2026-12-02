# Obsidian companion plugin

Design note for this repository, the Obsidian plugin that embeds Flare voice
notes into daily notes. It ships separately from the Android app so it can be
installed through Obsidian and released on its own schedule.

## Why it exists

Flare saves one Markdown file per recording into a folder the user chooses, which
is usually an Obsidian vault. Reading those notes one at a time loses the point
of a daily journal. This plugin closes the loop by linking each note into the
daily note for the day it was recorded.

Before this plugin the same job was done outside Obsidian by a launchd agent that
ran `~/bin/append-voice-notes.py` every 15 minutes through the Obsidian CLI. That
worked, but it had three problems:

1. It silently did nothing whenever Obsidian was not running.
2. It lived outside every repo, so it was invisible to the project and to git.
3. It could not run on mobile, which is where Flare is used.

The plugin fixes all three. It runs inside Obsidian, so the vault is already open
and indexed, and it ships with the app it complements.

## Requirements

- Embed each voice note into the daily note matching the note's date.
- Be idempotent. Startup scans, event handling and manual reconciliation may all
  see the same file.
- Never rewrite a daily note, only extend it.
- Follow the Daily notes core plugin settings by default.
- Work on mobile with no Node.js APIs.
- Make recovery easy after Obsidian was closed for a while.

## Design

### Triggering

There are three entry points that share one write queue:

1. `Vault.on("create")` and `Vault.on("modify")` for files in the voice folder,
   debounced per path so a sync burst or a save produces one write.
2. One reconciliation pass on `workspace.onLayoutReady`, which is the
   catch-up path for notes added while Obsidian was closed.
3. A command and ribbon icon for manual runs.

A single promise chain serialises writes. That removes the class of bug where two
voice notes from the same day race to create the same daily note.

### Deciding the date

The front-matter `date` field is authoritative. It is an ISO 8601 timestamp with
the recording device's offset, and the plugin uses the calendar date as written
rather than converting it to the current time zone. A note recorded at 11pm stays
on that day even when read from another zone.

If Obsidian has not indexed a freshly synced file, the metadata cache is empty.
The plugin then reads the date from the file name, which Flare always stamps, and
finally from the raw front-matter block. A file with none of these is skipped:
guessing from the file's creation time would put notes on the wrong day after a
sync.

### Writing

The plugin appends `![[stem]]` to the end of the daily note, adding a heading
when the note does not already contain it. Appending was also the old script's
behaviour, and it means the plugin never reorders a user's journal. The embed
check happens inside `Vault.process`, so the decision is made against the current
file contents rather than a read taken earlier.

Plain `[[stem]]` links count as already embedded. If the user linked a voice note
by hand, the plugin does not add a second reference.

### Daily note resolution

An explicit setting wins. Otherwise the plugin reads
`app.internalPlugins.getPluginById("daily-notes").instance.options` for the folder
and date format. That keeps it aligned with settings the user already maintains,
without duplicating them. The formatter supports the common Moment tokens and
square-bracket escapes; weekly notes are out of scope.

## Repository layout

The plugin repository lives inside the `flowforest` workspace next to the app
repositories, but keeps its own git history and release cadence because
distribution differs from the Android app: Obsidian plugins need a public
repository with `manifest.json` at the root and release assets, while Flare's
repository is private and builds an APK. The Android app remains in
`flowforestcom/flare` and only depends on the file format documented in
`docs/storage-spec.md` there.

## Parity with the old script

| Behaviour | Old launchd script | Plugin |
|---|---|---|
| Where it runs | macOS launchd, every 15 minutes | Inside Obsidian |
| Requires Obsidian open | Yes, skipped otherwise | Structural: Obsidian is the host |
| Detects new notes | Polling the folder | Vault events plus startup scan |
| Date source | File name only | Front-matter, then file name, then raw front-matter |
| Daily note folder | Hard-coded `Notes/Daily` | Daily notes core plugin, or override |
| Heading | Hard-coded `## Voice note` | Configurable |
| Idempotency | String match on the embed | Embed, alias, heading and plain link match |
| Backfill | Same code path | Same code path |
| Mobile | No | Yes |

## Migration

1. Build and install the plugin (see `README.md`).
2. Enable it and run **Embed missing voice notes into daily notes** once. It will
   report how many notes it added.
3. Unload and delete the launchd agent so the two mechanisms cannot both write:

   ```sh
   launchctl bootout gui/"$(id -u)"/com.john.append-voice-notes 2>/dev/null
   rm ~/Library/LaunchAgents/com.john.append-voice-notes.plist
   rm ~/bin/append-voice-notes.py
   ```

The agent was already unloaded and its last successful run was 2026-09-07, so the
backfill is expected to add every voice note from 2026-09-04 onward.

## Open questions

- Should the plugin also offer to convert a voice note into a task line, mirroring
  the `task` tag Flare can attach? That belongs with the task extraction work
  rather than here.
- Should a created daily note apply the Daily notes template? The core plugin
  exposes no public API for that, so it would need a hand-rolled template read.
- Weekly and monthly note formats are not supported. No current workflow uses
  them.

## Testing

The date and Markdown rules are pure functions in `src/date.ts` and
`src/embed.ts` and are covered by `node:test` under `test/`. The vault-facing code
in `src/scan.ts` and `src/main.ts` is exercised manually against a scratch vault
because the Obsidian API has no headless harness.
