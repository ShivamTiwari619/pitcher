// The Pitcher helper's local server: serves the app and the /api the app
// uses to check setup and run Claude Code. It only listens on 127.0.0.1.
import { randomUUID } from 'node:crypto'
import { createReadStream, readFileSync } from 'node:fs'
import { mkdir, stat, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join, normalize, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { HOSTED_ORIGINS, HOSTED_URL } from './config.mjs'
import { activeRun, getRun, listRuns, recoverRuns, startRun, stopRun, subscribe } from './runs.mjs'
import { checkSetup, lookupFigmaTeams } from './setup.mjs'
import { UPLOADS_DIR, ensureDirs, getSettings, updateSettings } from './store.mjs'

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)))
const DIST = join(ROOT, 'dist')
export const PORT = Number(process.env.PITCHER_PORT || 4545)
const HOST = '127.0.0.1'
const DEV = process.env.PITCHER_DEV === '1'

const VERSION = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version

const ALLOWED_HOSTS = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`])
const ALLOWED_ORIGINS = new Set([`http://127.0.0.1:${PORT}`, `http://localhost:${PORT}`, ...HOSTED_ORIGINS])
if (DEV) {
  for (const h of ['localhost:5179', '127.0.0.1:5179']) {
    ALLOWED_HOSTS.add(h)
    ALLOWED_ORIGINS.add(`http://${h}`)
  }
}

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
}

const MAX_JSON = 2 * 1024 * 1024
const MAX_UPLOAD = 50 * 1024 * 1024

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(body))
}

async function readBody(req, limit) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > limit) throw Object.assign(new Error('That is too large.'), { status: 413 })
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}

async function readJsonBody(req) {
  const raw = await readBody(req, MAX_JSON)
  try {
    return JSON.parse(raw.toString('utf8') || '{}')
  } catch {
    throw Object.assign(new Error('The request was not valid JSON.'), { status: 400 })
  }
}

/**
 * Only this app, served here or from the hosted site, may call the API.
 * - The Host check stops DNS rebinding.
 * - A request from another site must carry an allowed Origin. Browsers mark
 *   cross-site requests with Sec-Fetch-Site, so an <img> or form from some
 *   other page, which sends no Origin, is turned away too.
 * - Changes need the X-Pitcher header, which another site can only send after
 *   a CORS preflight, and preflights are only approved for allowed origins.
 */
function allowed(req) {
  if (!ALLOWED_HOSTS.has(req.headers.host ?? '')) return false
  const origin = req.headers.origin
  if (origin && !ALLOWED_ORIGINS.has(origin)) return false
  const site = req.headers['sec-fetch-site']
  if (site && site !== 'same-origin' && site !== 'none' && !origin) return false
  if (req.method === 'GET') return true
  return req.headers['x-pitcher'] === '1'
}

/** Lets the hosted site read responses from the helper on this computer. */
function setCors(req, res) {
  const origin = req.headers.origin
  if (!origin || !ALLOWED_ORIGINS.has(origin)) return
  res.setHeader('Access-Control-Allow-Origin', origin)
  res.setHeader('Vary', 'Origin')
}

function preflight(req, res) {
  const origin = req.headers.origin
  if (!ALLOWED_HOSTS.has(req.headers.host ?? '') || !origin || !ALLOWED_ORIGINS.has(origin)) {
    res.writeHead(403)
    return res.end()
  }
  res.writeHead(204, {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Pitcher',
    'Access-Control-Max-Age': '600',
    // Chrome asks before a public site talks to this computer; this answers its preflight.
    'Access-Control-Allow-Private-Network': 'true',
    Vary: 'Origin',
  })
  res.end()
}

function safeName(name) {
  const base = String(name || 'file').split(/[\\/]/).pop() ?? 'file'
  return base.replace(/[^\w.\- ()]+/g, '_').slice(0, 120) || 'file'
}

async function streamRun(req, res, id) {
  const run = await getRun(id)
  if (!run) return send(res, 404, { error: 'No such run.' })
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-store',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  })
  const write = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
  write('snapshot', run)
  if (run.meta.status !== 'running') {
    write('end', run.meta)
    return res.end()
  }
  const ping = setInterval(() => res.write(': ping\n\n'), 15_000)
  const unsubscribe = subscribe(id, (event, data) => {
    write(event, data)
    if (event === 'end') res.end()
  })
  if (!unsubscribe) {
    clearInterval(ping)
    return res.end()
  }
  req.on('close', () => {
    clearInterval(ping)
    unsubscribe()
  })
}

async function api(req, res, url) {
  const path = url.pathname
  const m = path.match(/^\/api\/runs\/([\w-]+)(\/stream|\/stop)?$/)

  if (path === '/api/health' && req.method === 'GET') {
    return send(res, 200, { ok: true, version: VERSION })
  }
  if (path === '/api/setup' && req.method === 'GET') {
    return send(res, 200, await checkSetup({ fresh: url.searchParams.get('fresh') === '1' }))
  }
  if (path === '/api/setup/test' && req.method === 'POST') {
    return send(res, 201, await startRun({ kind: 'test' }))
  }
  if (path === '/api/figma/teams' && req.method === 'POST') {
    return send(res, 200, { plans: await lookupFigmaTeams(), settings: await getSettings() })
  }
  if (path === '/api/settings' && req.method === 'GET') {
    return send(res, 200, await getSettings())
  }
  if (path === '/api/settings' && req.method === 'PUT') {
    const body = await readJsonBody(req)
    const patch = {}
    if ('figmaTeam' in body) {
      const t = body.figmaTeam
      patch.figmaTeam = t && typeof t.key === 'string' && typeof t.name === 'string' ? { key: t.key, name: t.name } : null
    }
    return send(res, 200, await updateSettings(patch))
  }
  if (path === '/api/uploads' && req.method === 'POST') {
    const name = safeName(url.searchParams.get('name'))
    const data = await readBody(req, MAX_UPLOAD)
    const dir = join(UPLOADS_DIR, randomUUID())
    await mkdir(dir, { recursive: true })
    const file = join(dir, name)
    await writeFile(file, data)
    return send(res, 201, { name, path: file, size: data.length })
  }
  if (path === '/api/runs' && req.method === 'GET') {
    return send(res, 200, { runs: await listRuns(), active: activeRun() })
  }
  if (path === '/api/runs' && req.method === 'POST') {
    const body = await readJsonBody(req)
    if (typeof body.prompt !== 'string' || body.prompt.length < 20) {
      return send(res, 400, { error: 'The brief is empty.' })
    }
    const settings = await getSettings()
    return send(
      res,
      201,
      await startRun({
        kind: 'brief',
        prompt: body.prompt,
        presetId: String(body.presetId ?? ''),
        presetTitle: String(body.presetTitle ?? 'Brief'),
        brandName: String(body.brandName ?? ''),
        figmaTeam: settings.figmaTeam ?? null,
        files: Array.isArray(body.files) ? body.files : [],
        brief: body.brief && typeof body.brief === 'object' ? body.brief : null,
      }),
    )
  }
  if (m && !m[2] && req.method === 'GET') {
    const run = await getRun(m[1])
    return run ? send(res, 200, run) : send(res, 404, { error: 'No such run.' })
  }
  if (m && m[2] === '/stream' && req.method === 'GET') return streamRun(req, res, m[1])
  if (m && m[2] === '/stop' && req.method === 'POST') {
    return stopRun(m[1]) ? send(res, 200, { ok: true }) : send(res, 404, { error: 'That run is not going.' })
  }
  return send(res, 404, { error: 'Not found.' })
}

async function serveStatic(req, res, url) {
  let rel = decodeURIComponent(url.pathname)
  if (rel === '/') rel = '/index.html'
  let file = normalize(join(DIST, rel))
  if (!file.startsWith(DIST + sep)) {
    res.writeHead(403)
    return res.end()
  }
  let info = await stat(file).catch(() => null)
  if (!info?.isFile()) {
    // The app routes with #hashes, so any other path gets the app itself.
    file = join(DIST, 'index.html')
    info = await stat(file).catch(() => null)
    if (!info) {
      // No built app here (for example when started with npx): use the hosted one.
      res.writeHead(302, { Location: HOSTED_URL })
      return res.end()
    }
  }
  const immutable = file.includes(`${sep}assets${sep}`)
  res.writeHead(200, {
    'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream',
    'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
  })
  createReadStream(file).pipe(res)
}

export async function startServer() {
  await ensureDirs()
  await recoverRuns()
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', `http://${HOST}:${PORT}`)
    try {
      if (url.pathname.startsWith('/api/')) {
        if (req.method === 'OPTIONS') return preflight(req, res)
        if (!allowed(req)) return send(res, 403, { error: 'Only the Pitcher app can use this.' })
        setCors(req, res)
        return await api(req, res, url)
      }
      if (!ALLOWED_HOSTS.has(req.headers.host ?? '')) {
        res.writeHead(403)
        return res.end()
      }
      return await serveStatic(req, res, url)
    } catch (err) {
      if (!res.headersSent) send(res, err.status ?? 500, { error: err.message ?? 'Something went wrong.' })
      else res.end()
    }
  })
  await new Promise((ok, fail) => {
    server.once('error', fail)
    server.listen(PORT, HOST, ok)
  })
  return server
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  startServer().then(
    () => console.log(`Pitcher helper: http://localhost:${PORT}`),
    (err) => {
      console.error(err.code === 'EADDRINUSE' ? `Port ${PORT} is in use. Is the helper already running?` : err)
      process.exit(1)
    },
  )
}
