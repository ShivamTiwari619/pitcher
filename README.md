# Pitcher

A small web tool for briefing pitch decks. Pick a preset, fill in the brief, copy the prompt, and run it in **Claude in Chrome**. Claude then researches the brand and builds the deck in **Figma** through its Figma connection.

The presets are the prompts from the 3Minds prompt library ("Prompts | 3minds"), kept word for word:

| Category | Preset |
| --- | --- |
| Website | Website audit · Website redesign · Audit + recommendations |
| 360° | 360° pitch (brand, digital and marketing plan) |
| Social | Social media audit |
| SEO | SEO audit with Semrush · SEO audit on public data |

CRO deck and Performance marketing plan are listed as "Soon": their tabs in the doc are still empty.

## How it works

1. **Pick a preset.** The sidebar lists every prompt in the library.
2. **Fill the brief.** Each input drops into the prompt's Inputs section. Leave an optional field blank and Claude gets the prompt's own default, such as "identify up to five competitors yourself". The form shows that default under each blank field.
3. **Copy and run.** Press **Copy prompt** (or ⌘+Enter), open the Claude side panel with **⌘E** (Ctrl+E on Windows), paste, attach the files on the checklist, and send.

Your brief is saved in the browser as you type, and every brief you copy goes into **Recent briefs** so you can rerun or tweak it. Nothing leaves your machine.

### Why copy and paste?

The Claude Chrome extension only accepts messages from `claude.ai` pages (its `externally_connectable` setting), so no other website, this one included, can hand it a prompt directly. Pitcher prepares the prompt and the attachment checklist; you paste it into the side panel.

## Run it

Needs Node.js 20 or later.

```bash
npm install
npm run dev
```

Then open the address Vite prints (usually http://localhost:5173).

Other scripts:

```bash
npm run build      # type-check and build to dist/
npm run lint       # oxlint
npm run preview    # serve the built app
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
scripts/import_doc.py            Google Doc JSON -> templates + preset details
src/presets/templates/*.md       one prompt per preset, with {{field}} placeholders
src/presets/presets.generated.json  titles, "about" text and input order, from the doc
src/presets/fields.ts            input types, required fields and blank defaults
src/presets/index.ts             builds the preset list the app uses
src/lib/prompt.ts                fills a template from a brief
src/lib/storage.ts               drafts and recent briefs in localStorage
src/components/                  Sidebar, BriefForm, RunPanel
```
