// Finding and calling the Claude Code CLI that is installed on this computer.
import { execFile } from 'node:child_process'
import { access, constants } from 'node:fs/promises'
import { homedir } from 'node:os'
import { delimiter, join } from 'node:path'

const IS_WIN = process.platform === 'win32'
const NAMES = IS_WIN ? ['claude.exe', 'claude.cmd'] : ['claude']

let cached = null

async function isExecutable(file) {
  try {
    await access(file, IS_WIN ? constants.F_OK : constants.X_OK)
    return true
  } catch {
    return false
  }
}

/** The claude binary: $PITCHER_CLAUDE, then PATH, then the places the installers use. */
export async function findClaude() {
  if (cached) return cached
  const candidates = []
  if (process.env.PITCHER_CLAUDE) candidates.push(process.env.PITCHER_CLAUDE)
  for (const dir of (process.env.PATH || '').split(delimiter).filter(Boolean)) {
    for (const name of NAMES) candidates.push(join(dir, name))
  }
  const home = homedir()
  for (const dir of [join(home, '.local', 'bin'), join(home, '.claude', 'local'), '/opt/homebrew/bin', '/usr/local/bin']) {
    for (const name of NAMES) candidates.push(join(dir, name))
  }
  for (const file of candidates) {
    if (await isExecutable(file)) {
      cached = file
      return file
    }
  }
  return null
}

/** Runs claude with arguments and resolves with its output; never rejects. */
export async function runClaude(args, { timeout = 30_000, cwd, input } = {}) {
  const bin = await findClaude()
  if (!bin) return { ok: false, code: -1, stdout: '', stderr: 'Claude Code is not installed.' }
  return new Promise((resolve) => {
    const child = execFile(
      bin,
      args,
      { timeout, cwd, maxBuffer: 20 * 1024 * 1024, env: process.env, shell: IS_WIN && bin.endsWith('.cmd') },
      (err, stdout, stderr) => {
        resolve({ ok: !err, code: err ? (err.code ?? 1) : 0, stdout: String(stdout), stderr: String(stderr) })
      },
    )
    if (input != null) {
      child.stdin?.end(input)
    }
  })
}
