// Where the helper keeps its state on this computer: ~/.pitcher by default.
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

export const HOME = process.env.PITCHER_HOME || join(homedir(), '.pitcher')
export const RUNS_DIR = join(HOME, 'runs')
export const UPLOADS_DIR = join(HOME, 'uploads')
const SETTINGS_FILE = join(HOME, 'settings.json')

export async function ensureDirs() {
  await mkdir(RUNS_DIR, { recursive: true })
  await mkdir(UPLOADS_DIR, { recursive: true })
}

export async function readJson(file, fallback) {
  try {
    return JSON.parse(await readFile(file, 'utf8'))
  } catch {
    return fallback
  }
}

/** Writes through a temp file so a crash never leaves half a JSON file behind. */
export async function writeJson(file, data) {
  const tmp = `${file}.${process.pid}.tmp`
  await writeFile(tmp, JSON.stringify(data, null, 2))
  await rename(tmp, file)
}

export async function getSettings() {
  return readJson(SETTINGS_FILE, {})
}

export async function updateSettings(patch) {
  const next = { ...(await getSettings()), ...patch }
  await writeJson(SETTINGS_FILE, next)
  return next
}
