# Pitcher

A local helper for briefing pitch decks. Pick a preset, fill in the brief and press **Run with Claude**. Pitcher runs Claude Code on your own computer, with your own Claude account: Claude researches the brand in your **Chrome** through Claude in Chrome and builds the deck in your **Figma** through its Figma connection. You watch it work, step by step, and get the Figma link at the end.

Everything runs on the computer where you start it. Nothing goes through anyone else's account, and each person uses their own Claude plan.

The presets are the prompts from the 3Minds prompt library ("Prompts | 3minds"), kept word for word:

| Category | Preset |
| --- | --- |
| Website | Website audit · Website redesign · Audit + recommendations |
| 360° | 360° pitch (brand, digital and marketing plan) |
| Social | Social media audit |
| SEO | SEO audit with Semrush · SEO audit on public data |

CRO deck and Performance marketing plan are listed as "Soon": their tabs in the doc are still empty.

## What you need

- **Node.js 20 or later**
- **Claude Code**, signed in with your own Claude account (`claude auth login`)
- **Claude in Chrome**, installed in Chrome and signed in, and linked to Claude Code (run `claude --chrome` once)
- **Figma connected to Claude**, through the Figma connector in claude.ai (Settings › Connectors) or `/mcp` in Claude Code

The Setup screen checks all four and tells you how to fix anything missing.

## Start it

**Public site:** https://shivamtiwari619.github.io/pitcher/

Anyone can open it to fill a brief and copy the prompt. To run briefs from it, start the helper on your own computer:

```bash
npx github:ShivamTiwari619/pitcher
```

The site finds the helper on its own (Chrome may ask whether the site can connect to apps on your device: choose Allow). Keep the Terminal window open while you use it; press Ctrl+C to stop.

**From a clone of this repo,** the helper serves the app itself at http://localhost:4545:

```bash
npm install
npm run helper
```

After the first build, `npm start` starts it again without rebuilding.

**Publishing the site:** `npm run deploy:pages` builds the app and adds it to the `gh-pages` branch as a new commit. GitHub Pages serves that branch.

## How it works

1. **Setup.** Four checks: Claude Code, your Claude sign-in, Claude in Chrome and Figma. Then pick the Figma team new files go into, and run the one-minute test: Claude opens example.com in Chrome and checks Figma without changing anything.
2. **Brief.** Pick a preset and fill the inputs. Blank optional fields get the prompt's own default, shown under each field. Files the brief needs (Semrush exports, brand guidelines, the logo) can be added right there.
3. **Live run.** Press **Run with Claude** (or ⌘↵). The helper starts `claude -p --chrome` and shows what Claude is doing in plain English: pages opened, screenshots, Figma steps, elapsed time and the Figma link as soon as the file exists. You can stop it at any time.
4. **Results.** Claude's summary, the Figma link, counts and a list of recent runs. **Run again** brings the brief back.

Runs never stop to ask questions: the helper adds a short note telling Claude to work unattended, make and note sensible assumptions, create new files only in the team you picked, and end with a summary and the Figma link.

You can still **copy the prompt** from the Brief screen and paste it into the Claude in Chrome side panel yourself.

### What Claude is allowed to do in a run

Only Claude in Chrome, Figma, web search and fetch, reading the files you attached, and loading skills. Shell commands and writing or editing files on your computer are turned off.

### Where things are kept

`~/.pitcher/`: settings (your Figma team), uploads, and one folder per run with the full prompt, Claude's raw output and the activity list. Your brief draft stays in the browser.

### Why a helper as well as a website?

The Claude Chrome extension only accepts messages from `claude.ai` pages, so no other website can hand it a prompt. And Anthropic's terms don't allow one person's Claude plan to run requests for other people. So the public site does no work itself: it talks to the helper on the visitor's own computer, which runs Claude Code with that person's own sign-in.

The helper only answers its own page and the public site's origin (`https://shivamtiwari619.github.io`). Browsers send only the origin with these requests, so any GitHub Pages site under that account counts as the public site. Set `PITCHER_URL` and `PITCHER_ALLOWED_ORIGINS` to move it elsewhere.

## Develop

```bash
npm run dev:server   # the helper's API on :4545, restarting on changes
npm run dev          # the app on http://localhost:5179, proxying /api
npm run build        # type-check and build to dist/
npm run lint         # oxlint
```

## Updating the presets from the doc

The templates in `src/presets/templates/` and the preset details in `src/presets/presets.generated.json` are generated from the Google Doc. To pull in changes to the doc:

1. Get the doc as Google Docs API JSON (`documents.get` with `includeTabsContent=true`), for example by asking Claude to read it with the Google Docs connector and save the result to a file.
2. Run the importer:

   ```bash
   npm run import-doc -- path/to/doc.json
   ```

The importer stops with a message if a tab has a prompt it has no id for, or an input it does not recognise, so nothing new in the doc is dropped silently. To support a new input, add it to `INPUT_KEYS` in `scripts/import_doc.py` and to `FIELD_SPECS` in `src/presets/fields.ts`. To add a new tab, add it to `TAB_IDS` in the script and to `DISPLAY` in `src/presets/index.ts`.

## Project layout

```
bin/pitcher.mjs                  starts the helper and opens the app
server/config.mjs                the public site's URL and the origins allowed to call the helper
server/index.mjs                 local HTTP server on 127.0.0.1: the app and /api
server/setup.mjs                 the four setup checks and the Figma team lookup
server/runs.mjs                  starts, streams and stops claude -p --chrome runs
server/events.mjs                Claude's stream-json -> plain-English activity
server/store.mjs                 ~/.pitcher settings and run folders
scripts/import_doc.py            Google Doc JSON -> templates + preset details
scripts/deploy-pages.sh          builds and publishes the app to gh-pages
src/presets/                     templates, preset details, input specs
src/lib/prompt.ts                fills a template from a brief
src/lib/api.ts                   calls to the helper's /api
src/lib/dots.ts                  dot-matrix glyphs for the tiles
src/screens/                     Setup, Brief, RunView (live run and results)
src/components/                  DotPanel, CopyButton
```
