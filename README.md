# Flare Sidekick

An Obsidian plugin that embeds each Flare voice note into the daily note for the
day it was recorded, once, under a single heading.

Flare exports a Markdown file per recording into a folder in your vault, for
example `Notes/Voice/2026-08-30_22-05-14.md`. This plugin finds those files,
works out the recording date, and adds `![[2026-08-30_22-05-14]]` to
`Notes/Daily/2026-08-30.md`. It is the Obsidian side of the capture loop, so the
day's spoken notes are readable in context without any manual linking.

The plugin lives in its own repository, `flowforestcom/flare-sidekick`, inside
the `flowforest` workspace next to Flare, because Obsidian plugins are
distributed independently of the Android app in `flowforestcom/flare`. It
replaces the older launchd job that ran `~/bin/append-voice-notes.py` every 15
minutes through the Obsidian CLI. Nothing outside Obsidian is needed any more.

## Install

The plugin is not in the community store yet. Clone the repository, build it and
copy it into a vault:

```sh
git clone https://github.com/flowforestcom/flare-sidekick.git
cd flare-sidekick
npm install
npm run build
npm run install:vault -- /path/to/your/vault
```

Then open the vault, go to **Settings → Community plugins**, reload if needed,
and enable **Flare Sidekick**.

To update, pull, run the build and install commands again, then reload the plugin
in Obsidian. Releases on the repository attach `main.js`, `manifest.json` and
`versions.json`, so BRAT can install a tagged version directly.

## Settings

| Setting | Default | Meaning |
|---|---|---|
| Voice notes folder | `Notes/Voice` | Vault folder Flare writes to. Only Markdown files directly inside it are embedded; subfolders are ignored. |
| Daily notes folder | empty | Empty follows the **Daily notes** core plugin. Set a value to override it. |
| Daily note date format | empty | Empty follows the core plugin. Supports `YYYY`, `YY`, `MMMM`, `MMM`, `MM`, `M`, `DD`, `D`, `dddd`, `ddd`, and `[literal]` escapes. |
| Heading | `## Voice note` | Heading written above the embeds. Empty writes bare embeds. |
| Embed new voice notes | on | Watch for new and changed voice notes while Obsidian is open. |
| Embed missing voice notes on startup | on | Run one reconciliation pass when the workspace loads. |
| Create daily notes | on | Create a missing daily note containing the heading and embed. No template is applied. |

The settings tab also has an **Embed missing** button, which is useful after a
bulk export from Flare.

There is one command, **Embed missing voice notes into daily notes**, and a
microphone ribbon icon that runs the same reconciliation.

## How it behaves

- **Date source.** The front-matter `date` field wins. If the file is not indexed
  yet, the file name is used: `YYYY-MM-DD_HH-mm-ss`, `YYYYMMDD-HHmmss`, or
  `YYYY-MM-DD HH.mm.ss`. A file with no discoverable date is skipped and logged
  to the developer console.
- **Idempotent.** Before writing, the plugin checks for `![[note]]`,
  `![[note|alias]]`, `![[note#heading]]` or a plain `[[note]]`. Any of those count
  as already embedded, so running reconciliation twice changes nothing.
- **Append only.** Existing daily note content is never rewritten. The embed is
  appended to the end of the file, and the heading is added only when missing.
  Line endings are preserved.
- **Safe writes.** Where the Obsidian API offers it, writes go through
  `Vault.process`, so a concurrent edit of the same daily note cannot be
  overwritten by a stale copy.
- **No templates on creation.** A created daily note contains only the heading
  and embed. Use the Daily notes core command if you want template properties.
- **Mobile.** There is no desktop-only API and no Node.js usage, so the plugin
  runs on Obsidian mobile as well, which matters because Flare is an Android app.

## Limitations

- The daily note heading is written in one position. The plugin does not move
  existing embeds, so a heading added by an earlier tool stays where it is.
- Voice notes are only read from the top level of the voice folder.
- Renaming a voice note does not update existing embeds. Obsidian's own link
  update handles that when both files are open in the vault.
- If two devices write different nightly batches at the same time, Dropbox or
  Obsidian Sync decides the conflict. The plugin itself only appends.
- A daily note created by this plugin is not automatically dated or templated by
  the core Daily notes plugin.

## Development

```sh
npm install
npm run typecheck   # tsc --noEmit
npm test            # node:test over the pure date and Markdown helpers
npm run build       # typecheck, then bundle to main.js
npm run dev         # esbuild watch mode
```

Source layout:

| Path | Purpose |
|---|---|
| `src/main.ts` | Plugin lifecycle, vault events, write queue, notices |
| `src/scan.ts` | Daily note resolution, folder scanning, per-note embedding |
| `src/date.ts` | Pure date parsing and daily note name formatting |
| `src/embed.ts` | Pure Markdown embed detection and insertion |
| `src/settings.ts` | Settings tab |
| `src/types.ts` | Settings shape and defaults |
| `test/` | Unit tests for the pure modules |
| `scripts/install.mjs` | Copies the built plugin into a vault |

`main.js` is generated and gitignored. Attach it to a release if you want to
install through BRAT.

## Licence

MIT, matching the rest of Flare.
