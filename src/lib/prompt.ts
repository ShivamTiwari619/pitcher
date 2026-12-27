import type { Preset, PresetField } from '../presets'

export interface Brief {
  values: Record<string, string>
  /** Fields whose file the user will attach in Claude. */
  attached: Record<string, boolean>
}

export const EMPTY_BRIEF: Brief = { values: {}, attached: {} }

export type Segment =
  | { kind: 'text'; text: string }
  | { kind: 'value'; key: string; text: string; filled: boolean }

const ATTACHED_NOTE = 'Attached to this chat.'

function listItems(raw: string): string[] {
  return raw
    .split('\n')
    .map((s) => s.replace(/^\s*[-•*]\s*/, '').trim())
    .filter(Boolean)
}

/** The text a field puts into the prompt, and whether it came from the user. */
export function renderField(field: PresetField, brief: Brief): { text: string; filled: boolean } {
  const raw = (brief.values[field.key] ?? '').trim()
  const attached = field.attachable && brief.attached[field.key]

  let text = raw
  if (raw && field.type === 'list') {
    const items = listItems(raw)
    if (field.listStyle === 'inline') text = items.join(', ')
    else if (field.key === 'clientPointers') text = items.map((i) => `- ${i}`).join('\n')
    else text = items.length === 1 ? items[0] : '\n' + items.map((i) => `- ${i}`).join('\n')
  }
  if (attached) text = text ? `${ATTACHED_NOTE} ${text}` : ATTACHED_NOTE
  if (!text) return { text: field.fallback, filled: false }
  return { text, filled: true }
}

export function buildSegments(preset: Preset, brief: Brief): Segment[] {
  const byKey = new Map(preset.fields.map((f) => [f.key, f]))
  const segments: Segment[] = []
  const re = /\{\{(\w+)\}\}/g
  let last = 0
  for (const m of preset.template.matchAll(re)) {
    if (m.index > last) segments.push({ kind: 'text', text: preset.template.slice(last, m.index) })
    const field = byKey.get(m[1])
    const rendered = field ? renderField(field, brief) : { text: `[${m[1]}]`, filled: false }
    segments.push({ kind: 'value', key: m[1], ...rendered })
    last = m.index + m[0].length
  }
  if (last < preset.template.length) segments.push({ kind: 'text', text: preset.template.slice(last) })
  return segments
}

export function buildPrompt(preset: Preset, brief: Brief): string {
  return buildSegments(preset, brief)
    .map((s) => s.text)
    .join('')
}

export function missingRequired(preset: Preset, brief: Brief): PresetField[] {
  return preset.fields.filter(
    (f) => f.required && !(brief.values[f.key] ?? '').trim() && !(f.attachable && brief.attached[f.key]),
  )
}

/** Everything to attach in Claude before sending: the preset's standard files plus any switched on. */
export function attachmentList(preset: Preset, brief: Brief): string[] {
  const extra = preset.fields.filter((f) => f.attachable && brief.attached[f.key]).map((f) => f.label)
  return [...preset.attachments, ...extra]
}

export function filledCount(preset: Preset, brief: Brief): { filled: number; total: number } {
  const total = preset.fields.length
  const filled = preset.fields.filter((f) => renderField(f, brief).filled).length
  return { filled, total }
}
