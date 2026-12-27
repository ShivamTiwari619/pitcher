import generated from './presets.generated.json'
import { FIELD_SPECS, type FieldSpec } from './fields'

const templates = import.meta.glob<string>('./templates/*.md', {
  query: '?raw',
  import: 'default',
  eager: true,
})

export type Category = 'Website' | '360°' | 'Social' | 'SEO'

export interface PresetField extends FieldSpec {
  key: string
  label: string
  hint: string
}

export interface Preset {
  id: string
  title: string
  shortTitle: string
  category: Category
  whatItDoes: string
  whenToUse: string[]
  whatYouGet: string[]
  fields: PresetField[]
  /** Files the prompt says are attached, from its "Attached files:" line. */
  attachments: string[]
  template: string
}

/** What the app shows for each preset in the doc, beyond what the doc says. */
const DISPLAY: Record<string, { shortTitle: string; category: Category; fallbacks?: Record<string, string> }> = {
  'ux-audit': { shortTitle: 'Website audit', category: 'Website' },
  'ux-redesign': { shortTitle: 'Website redesign', category: 'Website' },
  'ux-audit-recs': { shortTitle: 'Audit + recommendations', category: 'Website' },
  'pitch-360': {
    shortTitle: '360° pitch',
    category: '360°',
    fallbacks: { brandFonts: 'Not given. Take them from the brand guidelines or the website.' },
  },
  'social-audit': { shortTitle: 'Social media audit', category: 'Social' },
  'seo-semrush': {
    shortTitle: 'SEO audit · Semrush',
    category: 'SEO',
    fallbacks: { competitors: 'Not given. Identify up to five direct search competitors yourself.' },
  },
  'seo-public': {
    shortTitle: 'SEO audit · public data',
    category: 'SEO',
    fallbacks: { competitors: 'Not given. Identify up to five direct search competitors yourself.' },
  },
}

/** Tabs in the doc that have no prompt yet. */
export const COMING_SOON: { title: string; category: Category }[] = [
  { title: 'CRO deck', category: 'Website' },
  { title: 'Performance marketing plan', category: '360°' },
]

export const CATEGORY_ORDER: Category[] = ['Website', '360°', 'Social', 'SEO']

function parseAttachments(template: string): string[] {
  const line = template.match(/^Attached files:\s*(.+?)\.?\s*$/m)?.[1]
  if (!line) return []
  return line
    .split(/,\s*(?:and\s+)?|\s+and\s+/)
    .map((s) => s.replace(/^the\s+/i, '').trim())
    .filter(Boolean)
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
}

function buildPreset(raw: (typeof generated.presets)[number]): Preset {
  const display = DISPLAY[raw.id]
  if (!display) throw new Error(`No display settings for preset ${raw.id}`)
  const template = templates[`./templates/${raw.id}.md`]
  if (!template) throw new Error(`No template for preset ${raw.id}`)

  const field = (key: string, label: string, hint: string): PresetField => {
    const spec = FIELD_SPECS[key]
    if (!spec) throw new Error(`No field spec for ${key} in ${raw.id}`)
    const fallback = display.fallbacks?.[key] ?? spec.fallback
    return { ...spec, fallback, key, label, hint }
  }

  const fields = raw.inputs.map((i) => field(i.key, i.label, i.hint))
  fields.push(
    field(
      'clientPointers',
      'Client pointers and additional information',
      'Requirements, priorities, feedback and references the client shared. One per line.',
    ),
  )

  return {
    id: raw.id,
    title: raw.title,
    shortTitle: display.shortTitle,
    category: display.category,
    whatItDoes: raw.whatItDoes,
    whenToUse: raw.whenToUse,
    whatYouGet: raw.whatYouGet,
    fields,
    attachments: parseAttachments(template),
    template,
  }
}

export const PRESETS: Preset[] = generated.presets.map(buildPreset)

export const PRESET_SOURCE = generated.source

export function getPreset(id: string): Preset {
  return PRESETS.find((p) => p.id === id) ?? PRESETS[0]
}
