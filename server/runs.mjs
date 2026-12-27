// Starting, watching and stopping runs of `claude -p --chrome`, one at a time.
import { spawn } from 'node:child_process'
import { appendFile, copyFile, mkdir, readdir, writeFile } from 'node:fs/promises'
import { basename, join, resolve, sep } from 'node:path'
import { createInterface } from 'node:readline'
import { findClaude } from './claude.mjs'
import { PHASES, RunTracker, parseFinal, slimEvent } from './events.mjs'
import { RUNS_DIR, UPLOADS_DIR, readJson, writeJson } from './store.mjs'

// Chrome, Figma and reading the files the user attached. Nothing that can
// change this computer: no shell, no writing files.
const ALLOWED_TOOLS = [
  'mcp__claude-in-chrome',
  'mcp__claude_ai_Figma',
  'mcp__plugin_figma_figma',
  'Skill',
  'Read',
  'WebSearch',
  'WebFetch',
  'TodoWrite',
]
const BLOCKED_TOOLS = ['Bash', 'Write', 'Edit', 'NotebookEdit']
const MAX_TURNS = String(process.env.PITCHER_MAX_TURNS || 400)

export const TEST_PROMPT = `This is a short connection test from the Pitcher helper. Do exactly these steps and nothing else:
1. In Chrome, open https://example.com in a new tab, read the page title, then close that tab.
2. Call the Figma whoami tool to check Figma is connected. Do not create or change any Figma file.
Then reply in two short lines: whether Chrome worked (with the page title), and whether Figma worked (with how many Figma teams you can see).`

/** Runs that are going now, by id. */
const live = new Map()

function newId() {
  const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)
  return `${stamp}-${Math.random().toString(36).slice(2, 6)}`
}

function insideUploads(path) {
  return resolve(String(path)).startsWith(resolve(UPLOADS_DIR) + sep)
}

function runInstructions({ brandName, presetTitle, figmaTeam, files }) {
  const name = `${brandName || 'Untitled brand'} — ${presetTitle}`
  const figma = figmaTeam
    ? `If the brief gives no Figma file link, create a new Figma Design file named “${name}” in the Figma team “${figmaTeam.name}” (plan key ${figmaTeam.key}). Never create files in any other team.`
    : 'If the brief gives no Figma file link, do not create a file anywhere: stop and say that no Figma team is set in Pitcher.'
  const fileLines = files.length
    ? [
        '- The files the brief calls attached are saved in this folder. Read them with the Read tool:',
        ...files.map((f) => `  - ${f.label}: ./${f.relPath}`),
      ]
    : ['- No files were attached. Where the brief expects a file, work from the website and say what was missing.']
  return [
    '',
    '---',
    '',
    '## How this run works',
    '',
    '- You are running unattended from the Pitcher helper. Nobody can answer questions, approve anything or click anything for you, so never stop to ask. When something is unclear, make a sensible assumption, note it, and keep going.',
    '- Browse with Claude in Chrome. Close the tabs you open when you are done with them.',
    `- ${figma}`,
    ...fileLines,
    '- When you finish, end your final message with these two parts, exactly:',
    '  SUMMARY: then 3 to 5 bullet points on what you found and made, including any assumptions you had to make.',
    '  FIGMA_URL: then the link to the Figma file you worked in.',
    '',
  ].join('\n')
}

function publicMeta(run) {
  const t = run.tracker
  return {
    ...run.meta,
    phase: t.phase,
    phases: PHASES,
    counts: t.counts,
    figmaUrl: t.figmaUrl,
    todos: t.todos,
    warnings: t.warnings,
  }
}

async function persist(run) {
  run.meta = publicMeta(run)
  await writeJson(join(run.dir, 'meta.json'), run.meta)
  await writeJson(join(run.dir, 'activity.json'), run.tracker.activity)
}

function emit(run, event, data) {
  for (const send of run.listeners) send(event, data)
}

export function activeRun() {
  for (const run of live.values()) if (run.meta.status === 'running') return run.meta
  return null
}

/**
 * Starts a run. kind "brief" runs a filled preset prompt; kind "test" runs the
 * short connection test from the Setup screen.
 */
export async function startRun({
  kind = 'brief',
  prompt,
  presetId = null,
  presetTitle = 'Test run',
  brandName = '',
  figmaTeam = null,
  files = [],
  brief = null,
}) {
  if (activeRun()) {
    const err = new Error('A run is already going. Wait for it to finish or stop it first.')
    err.status = 409
    throw err
  }
  const bin = await findClaude()
  if (!bin) throw Object.assign(new Error('Claude Code is not installed.'), { status: 400 })

  const id = newId()
  const dir = join(RUNS_DIR, id)
  await mkdir(join(dir, 'files'), { recursive: true })

  // Copy the attached files into the run folder, so Claude reads them inside its own working folder.
  const copied = []
  for (const f of kind === 'brief' ? files : []) {
    if (!f?.path || !insideUploads(f.path)) continue
    const fileName = `${copied.length + 1}-${basename(f.path)}`
    await copyFile(f.path, join(dir, 'files', fileName))
    copied.push({ label: String(f.label || f.name || fileName), relPath: `files/${fileName}` })
  }

  const fullPrompt =
    kind === 'test' ? TEST_PROMPT : String(prompt) + runInstructions({ brandName, presetTitle, figmaTeam, files: copied })
  await writeFile(join(dir, 'prompt.md'), fullPrompt)

  const startedAt = Date.now()
  const run = {
    dir,
    child: null,
    stopping: false,
    listeners: new Set(),
    tracker: new RunTracker(startedAt),
    stderr: '',
    meta: {
      id,
      kind,
      presetId,
      presetTitle,
      brandName,
      figmaTeam,
      status: 'running',
      startedAt,
      endedAt: null,
      summary: [],
      resultText: null,
      turns: null,
      error: null,
      // The form as it was, so "Run again" can bring it back.
      brief,
    },
  }
  live.set(id, run)

  const args = [
    '-p',
    '--chrome',
    '--output-format',
    'stream-json',
    '--verbose',
    '--max-turns',
    kind === 'test' ? '20' : MAX_TURNS,
    '--allowedTools',
    ...ALLOWED_TOOLS,
    '--disallowedTools',
    ...BLOCKED_TOOLS,
  ]
  const child = spawn(bin, args, {
    cwd: dir,
    env: process.env,
    stdio: ['pipe', 'pipe', 'pipe'],
    shell: process.platform === 'win32' && bin.endsWith('.cmd'),
  })
  run.child = child
  child.stdin.end(fullPrompt)
  child.stderr.on('data', (d) => {
    run.stderr = (run.stderr + d).slice(-4000)
  })

  let lastSave = 0
  const lines = createInterface({ input: child.stdout })
  lines.on('line', (line) => {
    if (!line.trim()) return
    let ev
    try {
      ev = JSON.parse(line)
    } catch {
      return
    }
    void appendFile(join(dir, 'events.jsonl'), JSON.stringify(slimEvent(ev)) + '\n')
    const changed = run.tracker.feed(ev)
    for (const item of changed) emit(run, 'activity', item)
    if (changed.length) emit(run, 'meta', publicMeta(run))
    if (Date.now() - lastSave > 3000) {
      lastSave = Date.now()
      void persist(run)
    }
  })

  child.on('error', (err) => {
    run.stderr += `\n${err.message}`
  })

  child.on('close', async () => {
    const result = run.tracker.result
    const meta = run.meta
    meta.endedAt = Date.now()
    if (result) {
      meta.status = result.subtype === 'success' ? 'done' : 'failed'
      meta.turns = result.num_turns ?? null
      meta.resultText = result.result ?? null
      const final = parseFinal(result.result)
      meta.summary = final.summary.length
        ? final.summary
        : String(result.result ?? '')
            .split('\n')
            .map((l) => l.trim())
            .filter(Boolean)
            .slice(0, 5)
      if (meta.status === 'failed') {
        meta.error = result.subtype === 'error_max_turns' ? 'Claude ran out of turns before finishing.' : 'Claude stopped with an error.'
      }
    } else if (run.stopping) {
      meta.status = 'stopped'
    } else {
      meta.status = 'failed'
      const tail = run.stderr.trim().split('\n').slice(-3).join(' ')
      meta.error = tail || 'Claude Code stopped before it started working.'
      run.tracker.add({ kind: 'error', text: meta.error })
    }
    if (meta.status === 'stopped') run.tracker.add({ kind: 'warn', text: 'You stopped the run' })
    await persist(run)
    emit(run, 'meta', run.meta)
    emit(run, 'end', run.meta)
    run.listeners.clear()
    live.delete(id)
  })

  await persist(run)
  return run.meta
}

export function stopRun(id) {
  const run = live.get(id)
  if (!run) return false
  run.stopping = true
  run.child?.kill('SIGTERM')
  setTimeout(() => {
    if (live.has(id)) run.child?.kill('SIGKILL')
  }, 5000).unref()
  return true
}

export async function getRun(id) {
  const run = live.get(id)
  if (run) return { meta: publicMeta(run), activity: run.tracker.activity }
  if (!/^[\w-]+$/.test(id)) return null
  const meta = await readJson(join(RUNS_DIR, id, 'meta.json'), null)
  if (!meta) return null
  const activity = await readJson(join(RUNS_DIR, id, 'activity.json'), [])
  return { meta, activity }
}

/** Sends a run's events to one listener until it ends; returns an unsubscribe function. */
export function subscribe(id, send) {
  const run = live.get(id)
  if (!run) return null
  run.listeners.add(send)
  return () => run.listeners.delete(send)
}

export async function listRuns(limit = 50) {
  let ids = []
  try {
    ids = await readdir(RUNS_DIR)
  } catch {
    return []
  }
  const metas = await Promise.all(
    ids.map((id) => (live.has(id) ? publicMeta(live.get(id)) : readJson(join(RUNS_DIR, id, 'meta.json'), null))),
  )
  return metas
    .filter(Boolean)
    .sort((a, b) => b.startedAt - a.startedAt)
    .slice(0, limit)
}

/** A run still marked running from before a restart can no longer be watched. */
export async function recoverRuns() {
  for (const meta of await listRuns(500)) {
    if (meta.status === 'running' && !live.has(meta.id)) {
      await writeJson(join(RUNS_DIR, meta.id, 'meta.json'), {
        ...meta,
        status: 'interrupted',
        endedAt: meta.endedAt ?? Date.now(),
        error: 'The helper closed while this run was going.',
      })
    }
  }
}
