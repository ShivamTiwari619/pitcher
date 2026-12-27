/**
 * How each input of the prompt library is asked for in the form and written
 * into the prompt. Labels and hints come from the doc (presets.generated.json);
 * this file adds the input type, whether it is required, and the text Claude
 * gets when the field is left blank.
 */

export type FieldType = 'text' | 'url' | 'textarea' | 'list' | 'select'

export type FieldGroup = 'brand' | 'research' | 'materials' | 'client'

export interface FieldSpec {
  type: FieldType
  group: FieldGroup
  required?: boolean
  /** Written into the prompt when the field is blank. */
  fallback: string
  placeholder?: string
  options?: string[]
  /** How a list is written: on one line, or as bullet points. */
  listStyle?: 'inline' | 'bullets'
  /** Shows an "I'll attach this file" switch; on, it joins the attachments checklist. */
  attachable?: boolean
}

export const FIELD_SPECS: Record<string, FieldSpec> = {
  brandName: {
    type: 'text',
    group: 'brand',
    required: true,
    fallback: '[Brand name]',
    placeholder: 'Acme Living',
  },
  website: {
    type: 'url',
    group: 'brand',
    required: true,
    fallback: '[Website link]',
    placeholder: 'https://acme.com',
  },
  brandFonts: {
    type: 'text',
    group: 'brand',
    fallback: 'Not given. Extract them from the website.',
    placeholder: 'Leave blank to extract from the website',
  },
  pitchType: {
    type: 'select',
    group: 'research',
    required: true,
    fallback: '[Launch, relaunch, rebrand or growth mandate]',
    options: ['Launch', 'Relaunch', 'Rebrand', 'Growth mandate'],
  },
  audienceSegments: {
    type: 'list',
    group: 'research',
    listStyle: 'inline',
    fallback: 'Not given. Identify them yourself.',
    placeholder: 'Channel partners\nEnterprise\nConsumers',
  },
  competitors: {
    type: 'list',
    group: 'research',
    listStyle: 'inline',
    fallback: 'Not given. Identify up to five yourself.',
    placeholder: 'One per line, up to five',
  },
  socialHandles: {
    type: 'list',
    group: 'research',
    listStyle: 'bullets',
    required: true,
    fallback: '[The channels to audit with their links]',
    placeholder: 'Instagram: https://instagram.com/acme\nYouTube: https://youtube.com/@acme',
  },
  goalAudience: {
    type: 'textarea',
    group: 'research',
    fallback: 'Not given. Work it out from the website.',
    placeholder: 'Leave blank to let Claude work it out from the website',
  },
  timeframeData: {
    type: 'textarea',
    group: 'research',
    attachable: true,
    fallback: 'Not given. Audit from public data only.',
    placeholder: 'Followers, reach and engagement for the last 90 days',
  },
  semrushData: {
    type: 'textarea',
    group: 'research',
    required: true,
    attachable: true,
    fallback: '[Confirm the connected Semrush project or attach the exports]',
    placeholder: 'Connected project, market database used, date pulled',
  },
  marketLocations: {
    type: 'text',
    group: 'research',
    required: true,
    fallback: '[The country and cities or regions the brand sells in]',
    placeholder: 'India: Mumbai and Mira Road',
  },
  priorityCategories: {
    type: 'list',
    group: 'research',
    listStyle: 'inline',
    fallback: 'Not given. Pick them yourself.',
    placeholder: 'One per line, or leave blank',
  },
  analyticsAccess: {
    type: 'textarea',
    group: 'research',
    attachable: true,
    fallback: 'None. Use only public pages and free checkers.',
    placeholder: 'Search Console or Analytics export, if you have one',
  },
  brandGuidelines: {
    type: 'text',
    group: 'materials',
    attachable: true,
    fallback: 'None.',
    placeholder: 'Link or note, or attach it in Claude',
  },
  brandArchitecture: {
    type: 'text',
    group: 'materials',
    attachable: true,
    fallback: 'None.',
    placeholder: 'Link or note, or attach it in Claude',
  },
  finalCreatives: {
    type: 'url',
    group: 'materials',
    fallback: 'Not given.',
    placeholder: 'Link to the Figma section or folder',
  },
  scopeSheet: {
    type: 'text',
    group: 'materials',
    attachable: true,
    fallback: 'Not attached.',
    placeholder: 'Link or note, or attach it in Claude',
  },
  figmaFile: {
    type: 'url',
    group: 'materials',
    fallback: 'Not given. Create a new Figma file.',
    placeholder: 'https://www.figma.com/design/… (blank creates a new file)',
  },
  doNots: {
    type: 'list',
    group: 'client',
    listStyle: 'bullets',
    fallback: 'None given.',
    placeholder: 'One per line, e.g. Do not mention pricing',
  },
  clientPointers: {
    type: 'list',
    group: 'client',
    listStyle: 'bullets',
    fallback: 'None shared.',
    placeholder: 'One pointer per line, as the client shared them',
  },
}

export const GROUP_TITLES: Record<FieldGroup, { title: string; blurb: string }> = {
  brand: { title: 'Brand', blurb: 'Who the deck is for.' },
  research: { title: 'Scope and research', blurb: 'What Claude should look at.' },
  materials: { title: 'Files and Figma', blurb: 'Where the work comes from and where it goes.' },
  client: { title: 'Client notes', blurb: 'Pointers to weave in, and lines not to cross.' },
}
