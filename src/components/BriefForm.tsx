import { GROUP_TITLES, type FieldGroup } from '../presets/fields'
import type { Preset, PresetField } from '../presets'
import type { Brief } from '../lib/prompt'

interface Props {
  preset: Preset
  brief: Brief
  onChange: (brief: Brief) => void
  onReset: () => void
}

const GROUP_ORDER: FieldGroup[] = ['brand', 'research', 'materials', 'client']

/**
 * The doc's hint, minus what the form already says: "Optional." and the
 * "leave blank to …" / "or write: …" clauses, which the fallback line covers.
 */
function cleanHint(field: PresetField): string | null {
  const hint = field.hint
    .replace(/^Optional\.\s*/i, '')
    .replace(/[,.]?\s*(or )?leave blank\b.*$/i, '')
    .replace(/,?\s*or write:.*$/i, '')
    .trim()
  // Short hints ("Website link", "Font names") only repeat the label; a select already shows its options.
  if (field.type === 'select' || hint.split(/\s+/).length < 3) return null
  return hint
}

function FieldInput({ field, brief, onChange }: { field: PresetField; brief: Brief; onChange: (b: Brief) => void }) {
  const id = `f-${field.key}`
  const value = brief.values[field.key] ?? ''
  const set = (v: string) => onChange({ ...brief, values: { ...brief.values, [field.key]: v } })
  const attached = !!brief.attached[field.key]
  const hint = cleanHint(field)

  let control
  if (field.type === 'select') {
    control = (
      <div className="segmented" role="radiogroup" aria-labelledby={`${id}-label`}>
        {field.options!.map((o) => (
          <button
            key={o}
            type="button"
            role="radio"
            aria-checked={value === o}
            className={value === o ? 'is-on' : ''}
            onClick={() => set(value === o ? '' : o)}
          >
            {o}
          </button>
        ))}
      </div>
    )
  } else if (field.type === 'textarea' || field.type === 'list') {
    const rows = field.key === 'clientPointers' ? 6 : 3
    control = (
      <textarea
        id={id}
        rows={rows}
        value={value}
        placeholder={field.placeholder}
        onChange={(e) => set(e.target.value)}
      />
    )
  } else {
    control = (
      <input
        id={id}
        type={field.type === 'url' ? 'url' : 'text'}
        inputMode={field.type === 'url' ? 'url' : undefined}
        value={value}
        placeholder={field.placeholder}
        onChange={(e) => set(e.target.value)}
        autoComplete="off"
        spellCheck={field.type !== 'url'}
      />
    )
  }

  return (
    <div className={`field${field.type === 'textarea' || field.type === 'list' ? ' is-wide' : ''}`}>
      <div className="field-head">
        <label id={`${id}-label`} htmlFor={field.type === 'select' ? undefined : id}>
          {field.label}
          {field.required ? <span className="req" aria-label="required">*</span> : <span className="opt">Optional</span>}
        </label>
        {field.attachable && (
          <label className="attach-toggle">
            <input
              type="checkbox"
              aria-label={`I'll attach the ${field.label.toLowerCase()} in Claude`}
              checked={attached}
              onChange={(e) => onChange({ ...brief, attached: { ...brief.attached, [field.key]: e.target.checked } })}
            />
            <span>I'll attach the file</span>
          </label>
        )}
      </div>
      {control}
      {hint && <p className="hint">{hint}</p>}
      {!field.required && !value.trim() && !attached && (
        <p className="fallback">
          Left blank, Claude gets: <q>{field.fallback}</q>
        </p>
      )}
    </div>
  )
}

export function BriefForm({ preset, brief, onChange, onReset }: Props) {
  return (
    <main className="form-col" id="main">
      <header className="preset-head">
        <p className="eyebrow">{preset.category} preset</p>
        <h1>{preset.title}</h1>
        <p className="lede">{preset.whatItDoes}</p>
        <details className="about">
          <summary>When to use it and what you get</summary>
          <div className="about-grid">
            <div>
              <h3>When to use it</h3>
              <ul>
                {preset.whenToUse.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </div>
            <div>
              <h3>What you get</h3>
              <ul>
                {preset.whatYouGet.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </div>
          </div>
        </details>
      </header>

      <form className="brief" onSubmit={(e) => e.preventDefault()} aria-label="Brief">
        {GROUP_ORDER.map((group) => {
          const fields = preset.fields.filter((f) => f.group === group)
          if (fields.length === 0) return null
          return (
            <fieldset key={group} className="group">
              <legend>
                <span className="group-title">{GROUP_TITLES[group].title}</span>
                <span className="group-blurb">{GROUP_TITLES[group].blurb}</span>
              </legend>
              <div className="fields">
                {fields.map((f) => (
                  <FieldInput key={f.key} field={f} brief={brief} onChange={onChange} />
                ))}
              </div>
            </fieldset>
          )
        })}
        <div className="form-foot">
          <button type="button" className="link-button" onClick={onReset}>
            Clear this brief
          </button>
          <span className="muted small">Your brief is saved in this browser as you type.</span>
        </div>
      </form>
    </main>
  )
}
