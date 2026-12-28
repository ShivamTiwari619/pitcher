// Talking to the helper's local server (server/index.mjs).

/**
 * Served by the helper itself (or Vite in development), the API is on the same
 * origin. Opened from the hosted site, the app talks to the helper running on
 * the visitor's own computer.
 */
const SAME_ORIGIN = ['localhost', '127.0.0.1'].includes(window.location.hostname)
export const HELPER_URL = SAME_ORIGIN ? '' : 'http://localhost:4545'
export const IS_HOSTED = !SAME_ORIGIN
export const INSTALL_COMMAND = 'npx github:ShivamTiwari619/pitcher'

export interface Check {
  ok: boolean
  label: string
  detail?: string
  fix?: string
  command?: string
  then?: string
  link?: string
}

export interface FigmaTeam {
  key: string
  name: string
}

export interface FigmaPlan extends FigmaTeam {
  seat: string
}

export interface SetupStatus {
  claude: Check
  account: Check
  chrome: Check
  figma: Check
  figmaTeam: FigmaTeam | null
  figmaPlans: FigmaPlan[]
  ready: boolean
}

export type RunStatus = 'running' | 'done' | 'failed' | 'stopped' | 'interrupted'

export interface RunMeta {
  id: string
  kind: 'brief' | 'test'
  presetId: string | null
  presetTitle: string
  brandName: string
  figmaTeam: FigmaTeam | null
  status: RunStatus
  startedAt: number
  endedAt: number | null
  summary: string[]
  resultText: string | null
  turns: number | null
  error: string | null
  phase: number
  phases: string[]
  counts: { pages: number; screenshots: number; figma: number }
  figmaUrl: string | null
  todos: { text: string; status: string }[]
  warnings: string[]
  brief?: unknown
}

export interface Activity {
  id: number
  at: number
  status: 'running' | 'done' | 'error'
  kind: 'step' | 'note' | 'warn' | 'error'
  text: string
  detail?: string
}

export interface UploadedFile {
  name: string
  path: string
  size: number
}

export interface StartRunBody {
  prompt: string
  presetId: string
  presetTitle: string
  brandName: string
  files: { label: string; name: string; path: string }[]
  brief: unknown
}

export class ApiError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

async function request<T>(path: string, init: { method?: string; json?: unknown; body?: Blob } = {}): Promise<T> {
  const headers: Record<string, string> = { 'X-Pitcher': '1' }
  let body: BodyInit | undefined
  if (init.json !== undefined) {
    headers['Content-Type'] = 'application/json'
    body = JSON.stringify(init.json)
  } else if (init.body) {
    headers['Content-Type'] = 'application/octet-stream'
    body = init.body
  }
  let res: Response
  try {
    res = await fetch(HELPER_URL + path, { method: init.method ?? 'GET', headers, body })
  } catch {
    throw new ApiError('Can’t reach the Pitcher helper on this computer. Is it running in Terminal?', 0)
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new ApiError(data.error ?? `Request failed (${res.status})`, res.status)
  return data as T
}

export const api = {
  health: () => request<{ ok: boolean; version: string }>('/api/health'),
  streamUrl: (id: string) => `${HELPER_URL}/api/runs/${id}/stream`,
  setup: (fresh = false) => request<SetupStatus>(`/api/setup${fresh ? '?fresh=1' : ''}`),
  testRun: () => request<RunMeta>('/api/setup/test', { method: 'POST' }),
  findTeams: () => request<{ plans: FigmaPlan[] }>('/api/figma/teams', { method: 'POST' }),
  saveTeam: (team: FigmaTeam | null) => request('/api/settings', { method: 'PUT', json: { figmaTeam: team } }),
  upload: (file: File) =>
    request<UploadedFile>(`/api/uploads?name=${encodeURIComponent(file.name)}`, { method: 'POST', body: file }),
  runs: () => request<{ runs: RunMeta[]; active: RunMeta | null }>('/api/runs'),
  run: (id: string) => request<{ meta: RunMeta; activity: Activity[] }>(`/api/runs/${id}`),
  startRun: (body: StartRunBody) => request<RunMeta>('/api/runs', { method: 'POST', json: body }),
  stopRun: (id: string) => request(`/api/runs/${id}/stop`, { method: 'POST' }),
}
