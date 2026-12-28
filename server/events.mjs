// Turns Claude Code's stream-json output into the plain-English activity
// list, counters and phase that the Live run screen shows.
import { basename } from 'node:path'

export const PHASES = ['Getting ready', 'Researching', 'Building in Figma', 'Wrapping up']

const FIGMA_URL = /https:\/\/(?:www\.)?figma\.com\/(?:design|file|board|slides|proto)\/[A-Za-z0-9]+[^\s"'\\)<>]*/

function prettyUrl(raw) {
  try {
    const u = new URL(raw)
    const path = u.pathname === '/' ? '' : u.pathname.replace(/\/$/, '')
    const text = u.hostname.replace(/^www\./, '') + path
    return text.length > 70 ? text.slice(0, 67) + '…' : text
  } catch {
    return String(raw).slice(0, 70)
  }
}

function clip(text, n = 110) {
  const t = String(text ?? '').replace(/\s+/g, ' ').trim()
  return t.length > n ? t.slice(0, n - 1) + '…' : t
}

function humanize(tool) {
  const t = tool.replace(/_mcp$/, '').replace(/[_-]+/g, ' ').trim()
  return t.charAt(0).toUpperCase() + t.slice(1)
}

function splitName(name) {
  if (!name.startsWith('mcp__')) return { server: '', tool: name }
  const [, server = '', ...rest] = name.split('__')
  return { server, tool: rest.join('__') }
}

/**
 * What a tool call means for the person watching: a sentence (or null to keep
 * it out of the list), which counters it bumps and the phase it implies.
 */
export function describeTool(name, input = {}) {
  const { server, tool } = splitName(name)
  const out = { text: null, pages: 0, screenshots: 0, figma: 0, phase: 0 }

  if (/chrome/i.test(server)) {
    out.phase = 1
    switch (tool) {
      case 'navigate':
        if (input.url === 'back' || input.url === 'forward') out.text = `Went ${input.url}`
        else {
          out.text = `Opened ${prettyUrl(input.url)}`
          out.pages = 1
        }
        break
      case 'computer': {
        const a = input.action
        if (a === 'screenshot') {
          out.text = 'Took a screenshot'
          out.screenshots = 1
        } else if (a === 'scroll' || a === 'scroll_to') out.text = 'Scrolled the page'
        else if (a === 'zoom') out.text = 'Zoomed in on a detail'
        else if (a === 'type') out.text = 'Typed on the page'
        else if (a === 'key') out.text = 'Pressed a key'
        else if (a === 'hover') out.text = 'Hovered over part of the page'
        else if (a?.includes('click')) out.text = 'Clicked on the page'
        break
      }
      case 'browser_batch': {
        const actions = Array.isArray(input.actions) ? input.actions : []
        for (const step of actions) {
          const sub = describeTool(`mcp__${server}__${step?.name ?? ''}`, step?.input ?? {})
          out.pages += sub.pages
          out.screenshots += sub.screenshots
        }
        const opened = actions.find((s) => s?.name === 'navigate' && s.input?.url)?.input.url
        out.text = opened ? `Opened ${prettyUrl(opened)} and ran ${actions.length} steps` : `Ran ${actions.length} browser steps`
        break
      }
      case 'get_page_text':
        out.text = 'Read the page text'
        break
      case 'read_page':
        out.text = 'Read the page layout'
        break
      case 'find':
        out.text = input.query ? `Looked for “${clip(input.query, 60)}”` : 'Searched the page'
        break
      case 'javascript_tool':
        out.text = 'Inspected the page'
        break
      case 'tabs_create_mcp':
        out.text = 'Opened a new tab'
        break
      case 'tabs_close_mcp':
        out.text = 'Closed a tab'
        break
      case 'resize_window':
        out.text = input.width ? `Resized the window to ${input.width} × ${input.height}` : 'Resized the window'
        break
      case 'tabs_context_mcp':
      case 'list_connected_browsers':
        break
      default:
        out.text = humanize(tool)
    }
    return out
  }

  if (/figma/i.test(server)) {
    switch (tool) {
      case 'whoami':
        out.text = 'Checked your Figma account'
        break
      case 'create_new_file':
        out.text = `Created the Figma file “${clip(input.fileName ?? 'Untitled', 60)}”`
        out.phase = 2
        break
      case 'use_figma':
        out.text = input.description ? `Figma: ${clip(input.description)}` : 'Worked in Figma'
        out.figma = 1
        out.phase = 2
        break
      case 'get_screenshot':
        out.text = 'Checked a frame in Figma'
        break
      case 'get_metadata':
        out.text = 'Read the Figma file layout'
        break
      case 'upload_assets':
        out.text = 'Uploaded images to Figma'
        out.phase = 2
        break
      case 'create_session':
        break
      default:
        out.text = `Figma: ${humanize(tool).toLowerCase()}`
    }
    return out
  }

  switch (name) {
    case 'WebSearch':
      out.text = `Searched the web for “${clip(input.query, 60)}”`
      out.phase = 1
      break
    case 'WebFetch':
      out.text = `Read ${prettyUrl(input.url)}`
      out.pages = 1
      out.phase = 1
      break
    case 'Read':
      out.text = `Read ${basename(String(input.file_path ?? 'a file'))}`
      break
    case 'Skill':
      out.text = `Loaded the ${String(input.skill ?? '').replace(/^[^:]+:/, '').replace(/-/g, ' ')} guide`
      break
    case 'ToolSearch':
    case 'TodoWrite':
      break
    default:
      out.text = humanize(name)
  }
  return out
}

function resultText(content) {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content
    .filter((c) => c?.type === 'text')
    .map((c) => c.text)
    .join('\n')
}

/** Large tool results (screenshots) are not worth keeping on disk. */
export function slimEvent(ev) {
  if (ev?.type !== 'user' || !Array.isArray(ev.message?.content)) return ev
  const content = ev.message.content.map((b) => {
    if (b?.type !== 'tool_result' || !Array.isArray(b.content)) return b
    return { ...b, content: b.content.map((c) => (c?.type === 'image' ? { type: 'image', omitted: true } : c)) }
  })
  return { ...ev, message: { ...ev.message, content } }
}

/** Reads the SUMMARY and FIGMA_URL lines the run instructions ask Claude to end with. */
export function parseFinal(text) {
  const out = { summary: [], figmaUrl: null }
  if (!text) return out
  const urlLine = text.match(/FIGMA_URL:\s*(\S+)/)
  if (urlLine && FIGMA_URL.test(urlLine[1])) out.figmaUrl = urlLine[1].replace(/[.,)]+$/, '')
  const summaryBlock = text.split(/SUMMARY:/)[1]?.split(/FIGMA_URL:/)[0] ?? ''
  out.summary = summaryBlock
    .split('\n')
    .map((l) => l.replace(/^\s*[-•*\d.)]+\s*/, '').trim())
    .filter(Boolean)
    .slice(0, 8)
  return out
}

/**
 * Keeps the running picture of one run. feed() takes one stream-json event and
 * returns the activity items it added or changed, so they can be sent live.
 */
export class RunTracker {
  constructor(startedAt) {
    this.startedAt = startedAt
    this.activity = []
    this.byToolId = new Map()
    this.counts = { pages: 0, screenshots: 0, figma: 0 }
    this.phase = 0
    this.todos = []
    this.figmaUrl = null
    this.result = null
    this.warnings = []
    this.seq = 0
  }

  add(item) {
    const full = { id: ++this.seq, at: Date.now() - this.startedAt, status: 'done', kind: 'step', ...item }
    this.activity.push(full)
    return full
  }

  noteFigmaUrl(text) {
    if (this.figmaUrl) return
    const m = String(text).match(FIGMA_URL)
    if (m) this.figmaUrl = m[0].replace(/[.,)]+$/, '')
  }

  feed(ev) {
    const changed = []
    if (ev.type === 'system' && ev.subtype === 'init') {
      const chrome = (ev.mcp_servers ?? []).find((s) => /chrome/i.test(s.name))
      if (!chrome || chrome.status !== 'connected') {
        const w = 'Chrome is not connected. Open Chrome and check the Claude extension is signed in.'
        this.warnings.push(w)
        changed.push(this.add({ kind: 'warn', text: w }))
      }
      changed.push(this.add({ text: 'Started Claude Code', kind: 'note' }))
      return changed
    }

    if (ev.type === 'assistant') {
      for (const block of ev.message?.content ?? []) {
        if (block.type === 'text' && block.text?.trim()) {
          // Claude's own narration between steps, kept short.
          const text = clip(block.text.split('\n').find((l) => l.trim()) ?? '', 160)
          if (text && !/^(SUMMARY|FIGMA_URL):/.test(text)) changed.push(this.add({ kind: 'note', text }))
        }
        if (block.type !== 'tool_use') continue
        if (block.name === 'TodoWrite' && Array.isArray(block.input?.todos)) {
          this.todos = block.input.todos.map((t) => ({ text: String(t.content ?? ''), status: String(t.status ?? '') }))
        }
        const d = describeTool(block.name, block.input)
        this.counts.pages += d.pages
        this.counts.screenshots += d.screenshots
        this.counts.figma += d.figma
        this.phase = Math.max(this.phase, d.phase)
        if (!d.text) continue
        const item = this.add({ text: d.text, status: 'running', tool: block.name })
        this.byToolId.set(block.id, item)
        changed.push(item)
      }
      return changed
    }

    if (ev.type === 'user') {
      for (const block of ev.message?.content ?? []) {
        if (block?.type !== 'tool_result') continue
        const text = resultText(block.content)
        this.noteFigmaUrl(text)
        const item = this.byToolId.get(block.tool_use_id)
        if (!item) continue
        item.status = block.is_error ? 'error' : 'done'
        if (block.is_error) item.detail = clip(text, 180)
        changed.push(item)
      }
      return changed
    }

    if (ev.type === 'result') {
      this.result = ev
      this.phase = PHASES.length - 1
      const final = parseFinal(ev.result)
      if (final.figmaUrl) this.figmaUrl = final.figmaUrl
      else this.noteFigmaUrl(ev.result ?? '')
      for (const item of this.activity) if (item.status === 'running') item.status = 'done'
      for (const d of ev.permission_denials ?? []) {
        const w = `Claude was not allowed to use ${d.tool_name}.`
        if (!this.warnings.includes(w)) this.warnings.push(w)
      }
      changed.push(
        this.add({
          kind: ev.subtype === 'success' ? 'note' : 'error',
          text: ev.subtype === 'success' ? 'Finished' : ev.subtype === 'error_max_turns' ? 'Stopped: ran out of turns' : 'Stopped with an error',
        }),
      )
      return changed
    }
    return changed
  }
}
