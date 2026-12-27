// The four checks on the Setup screen, plus looking up the user's Figma teams.
import { access, readdir } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { runClaude } from './claude.mjs'
import { HOME, getSettings, updateSettings } from './store.mjs'

const EXTENSION_ID = 'fcoeoabgfenejglbffodgkkbkcdhcgfn'
const NATIVE_HOST = 'com.anthropic.claude_code_browser_extension.json'

async function exists(path) {
  try {
    await access(path)
    return true
  } catch {
    return false
  }
}

function chromeDirs() {
  const home = homedir()
  if (process.platform === 'darwin') return [join(home, 'Library', 'Application Support', 'Google', 'Chrome')]
  if (process.platform === 'win32') {
    const local = process.env.LOCALAPPDATA || join(home, 'AppData', 'Local')
    return [join(local, 'Google', 'Chrome', 'User Data')]
  }
  return [join(home, '.config', 'google-chrome'), join(home, '.config', 'chromium')]
}

async function checkClaudeCode() {
  const r = await runClaude(['--version'], { timeout: 15_000 })
  if (!r.ok) {
    return {
      ok: false,
      label: 'Not installed',
      fix: 'Install Claude Code, then check again.',
      command: 'curl -fsSL https://claude.ai/install.sh | bash',
    }
  }
  const version = r.stdout.match(/\d+\.\d+\.\d+/)?.[0] ?? r.stdout.trim()
  return { ok: true, label: `v${version}` }
}

async function checkAccount() {
  const r = await runClaude(['auth', 'status'], { timeout: 15_000 })
  let status = null
  try {
    status = JSON.parse(r.stdout)
  } catch {
    // Older versions print text, not JSON.
  }
  if (!status?.loggedIn) {
    return {
      ok: false,
      label: 'Signed out',
      fix: 'Sign in to Claude Code with your own Claude account.',
      command: 'claude auth login',
    }
  }
  const plan = status.subscriptionType ? status.subscriptionType[0].toUpperCase() + status.subscriptionType.slice(1) : null
  const viaKey = status.authMethod && status.authMethod !== 'claude.ai'
  return { ok: true, label: 'Signed in', detail: viaKey ? 'Using an API key' : plan ? `${plan} plan` : 'Claude account' }
}

async function checkChrome() {
  for (const dir of chromeDirs()) {
    let profiles = []
    try {
      profiles = await readdir(dir)
    } catch {
      continue
    }
    let hasExtension = false
    for (const p of profiles) {
      if (await exists(join(dir, p, 'Extensions', EXTENSION_ID))) {
        hasExtension = true
        break
      }
    }
    if (!hasExtension) continue
    // Windows registers the native host in the registry, so only the extension can be checked there.
    if (process.platform !== 'win32' && !(await exists(join(dir, 'NativeMessagingHosts', NATIVE_HOST)))) {
      return {
        ok: false,
        label: 'Not linked',
        fix: 'The extension is installed but Claude Code has not linked to it yet. Run Claude Code once with Chrome turned on.',
        command: 'claude --chrome',
      }
    }
    return { ok: true, label: 'Linked', detail: 'Keep Chrome open' }
  }
  return {
    ok: false,
    label: 'Not installed',
    fix: 'Install Claude in Chrome from the Chrome Web Store and sign in to it with your Claude account.',
    link: 'https://chromewebstore.google.com/detail/claude/fcoeoabgfenejglbffodgkkbkcdhcgfn',
  }
}

let figmaCache = { at: 0, value: null }

async function checkFigma(fresh) {
  if (!fresh && figmaCache.value && Date.now() - figmaCache.at < 5 * 60_000) return figmaCache.value
  // `claude mcp list` health-checks every server, which takes a few seconds.
  const r = await runClaude(['mcp', 'list'], { timeout: 60_000, cwd: HOME })
  const lines = r.stdout.split('\n').filter((l) => /figma/i.test(l))
  const connected = lines.find((l) => /connected/i.test(l) && !/needs|failed|not /i.test(l))
  let value
  if (connected) value = { ok: true, label: 'Connected' }
  else if (lines.length) {
    value = {
      ok: false,
      label: 'Sign in',
      fix: 'Figma is added but not signed in. In Claude Code, type /mcp, pick Figma and sign in.',
      command: 'claude',
      then: '/mcp',
    }
  } else {
    value = {
      ok: false,
      label: 'Connect',
      fix: 'Connect Figma to Claude: add the Figma connector in claude.ai under Settings › Connectors, then check again.',
      link: 'https://claude.ai/settings/connectors',
    }
  }
  figmaCache = { at: Date.now(), value }
  return value
}

export async function checkSetup({ fresh = false } = {}) {
  const [claude, account, chrome, figma, settings] = await Promise.all([
    checkClaudeCode(),
    checkAccount(),
    checkChrome(),
    checkFigma(fresh),
    getSettings(),
  ])
  return {
    claude,
    account,
    chrome,
    figma,
    figmaTeam: settings.figmaTeam ?? null,
    figmaPlans: settings.figmaPlans ?? [],
    ready: claude.ok && account.ok && chrome.ok && figma.ok,
  }
}

const TEAMS_PROMPT = `Call the Figma whoami tool once (load it with ToolSearch first if you need to). Then reply with only a JSON object and nothing else, no prose and no code fences, in exactly this shape:
{"plans":[{"key":"...","name":"...","seat":"..."}]}
Copy key, name and seat for every plan exactly as whoami returns them.`

/** Asks Claude Code to call Figma's whoami and keeps the list of plans (teams). */
export async function lookupFigmaTeams() {
  const r = await runClaude(
    [
      '-p',
      '--output-format',
      'json',
      '--max-turns',
      '6',
      '--allowedTools',
      'mcp__claude_ai_Figma__whoami',
      'mcp__plugin_figma_figma__whoami',
      'ToolSearch',
    ],
    { timeout: 180_000, cwd: HOME, input: TEAMS_PROMPT },
  )
  let text = ''
  try {
    text = JSON.parse(r.stdout).result ?? ''
  } catch {
    text = r.stdout
  }
  const json = text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)
  let plans = []
  try {
    plans = (JSON.parse(json).plans ?? [])
      .filter((p) => p && typeof p.key === 'string' && typeof p.name === 'string')
      .map((p) => ({ key: p.key, name: p.name, seat: String(p.seat ?? '') }))
  } catch {
    // Fall through to the error below.
  }
  if (!plans.length) {
    throw new Error('Claude could not read your Figma teams. Check that Figma is connected, then try again.')
  }
  const settings = await getSettings()
  // Never pick a team for the user: some of their teams may belong to clients.
  const keep = plans.find((p) => p.key === settings.figmaTeam?.key) ?? null
  await updateSettings({ figmaPlans: plans, figmaTeam: keep })
  return plans
}
