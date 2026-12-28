import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { CopyButton } from '../components/CopyButton'
import { DotPanel } from '../components/DotPanel'
import { barsPath } from '../lib/dots'
import { api, type SetupStatus } from '../lib/api'
import {
  GENERAL_FILES,
  buildPrompt,
  buildSegments,
  filledCount,
  missingRequired,
  type Brief as BriefData,
  type BriefFile,
} from '../lib/prompt'
import { CATEGORY_ORDER, COMING_SOON, PRESETS, type Preset, type PresetField } from '../presets'

interface Props {
  preset: Preset
  onSelectPreset: (id: string) => void
  brief: BriefData
  setBrief: Dispatch<SetStateAction<BriefData>>
  setup: SetupStatus | null
  helperOnline: boolean
  runActive: boolean
  onStarted: (runId: string) => void
}

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)

/** The doc's hint, minus "Optional." and the "leave blank…" clause the fallback line covers. */
function cleanHint(field: PresetField): string | null {
  const hint = field.hint
    .replace(/^Optional\.\s*/i, '')
    .replace(/[,.]?\s*(or )?leave blank\b.*$/i, '')
    .replace(/,?\s*or write:.*$/i, '')
    .trim()
  if (field.type === 'select' || hint.split(/\s+/).length < 3) return null
  return hint
}

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

function FileChips({ files, onRemove }: { files: BriefFile[]; onRemove: (path: string) => void }) {
  if (!files.length) return null
  return (
    <ul className="file-chips">
      {files.map((f) => (
        <li key={f.path} className="file-chip">
          <span className="file-name">{f.name}</span>
          <span className="faint">{formatSize(f.size)}</span>
          <button type="button" className="chip-x" aria-label={`Remove ${f.name}`} onClick={() => onRemove(f.path)}>
            ×
          </button>
        </li>
      ))}
    </ul>
  )
}

function FilePicker({ label, busy, disabled = false, onFiles, multiple = true }: { label: string; busy: boolean; disabled?: boolean; onFiles: (f: FileList) => void; multiple?: boolean }) {
  const ref = useRef<HTMLInputElement>(null)
  return (
    <>
      <button
        type="button"
        className="btn btn--ghost btn--small"
        onClick={() => ref.current?.click()}
        disabled={busy || disabled}
        title={disabled ? 'Files go to the helper: start it first' : undefined}
      >
        {busy ? 'Uploading…' : label}
      </button>
      <input
        ref={ref}
        type="file"
        multiple={multiple}
        hidden
        onChange={(e) => {
          if (e.target.files?.length) onFiles(e.target.files)
          e.target.value = ''
        }}
      />
    </>
  )
}

interface FieldProps {
  field: PresetField
  brief: BriefData
  setBrief: Dispatch<SetStateAction<BriefData>>
  uploading: boolean
  canUpload: boolean
  onFiles: (key: string, files: FileList) => void
  onRemoveFile: (key: string, path: string) => void
}

function FieldInput({ field, brief, setBrief, uploading, canUpload, onFiles, onRemoveFile }: FieldProps) {
  const id = `f-${field.key}`
  const value = brief.values[field.key] ?? ''
  const set = (v: string) => setBrief((b) => ({ ...b, values: { ...b.values, [field.key]: v } }))
  const files = brief.files?.[field.key] ?? []
  const hint = cleanHint(field)
  const wide = field.type === 'textarea' || field.type === 'list'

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
  } else if (wide) {
    control = (
      <textarea
        id={id}
        rows={field.key === 'clientPointers' ? 5 : 3}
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
        className={value.trim() ? 'is-filled' : ''}
      />
    )
  }

  return (
    <div className={`field${wide ? ' is-wide' : ''}`}>
      <div className="field-head">
        <label id={`${id}-label`} htmlFor={field.type === 'select' ? undefined : id}>
          {field.label}
          {field.required && (
            <span className="req" aria-label="required">
              {' '}
              *
            </span>
          )}
        </label>
        {field.attachable && (
          <FilePicker label="Add file" busy={uploading} disabled={!canUpload} onFiles={(f) => onFiles(field.key, f)} />
        )}
      </div>
      {control}
      <FileChips files={files} onRemove={(p) => onRemoveFile(field.key, p)} />
      {hint && <p className="hint">{hint}</p>}
      {!field.required && !value.trim() && !files.length && <p className="fallback">Blank: {field.fallback}</p>}
    </div>
  )
}

export function Brief({ preset, onSelectPreset, brief, setBrief, setup, helperOnline, runActive, onStarted }: Props) {
  const prompt = useMemo(() => buildPrompt(preset, brief), [preset, brief])
  const segments = useMemo(() => buildSegments(preset, brief), [preset, brief])
  const missing = missingRequired(preset, brief)
  const { filled, total } = filledCount(preset, brief)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [uploadingKey, setUploadingKey] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [starting, setStarting] = useState(false)

  const hasFigmaLink = /figma\.com\//.test(brief.values.figmaFile ?? '') && preset.fields.some((f) => f.key === 'figmaFile')
  const team = setup?.figmaTeam ?? null

  let blocker: string | null = null
  if (!helperOnline) blocker = 'Start the helper to run briefs from here. You can still copy the prompt.'
  else if (missing.length) blocker = `Fill in ${missing.map((f) => f.label.toLowerCase()).join(', ')} first.`
  else if (!setup) blocker = 'Checking setup…'
  else if (!setup.ready) blocker = 'Finish setup first.'
  else if (!team && !hasFigmaLink) blocker = 'Pick a Figma team in Setup, or paste a Figma file link.'
  else if (runActive) blocker = 'A run is going. Wait for it to finish first.'

  const addFiles = async (key: string, list: FileList) => {
    setUploadingKey(key)
    setError(null)
    try {
      for (const file of Array.from(list)) {
        const up = await api.upload(file)
        setBrief((b) => ({
          ...b,
          attached: key === GENERAL_FILES ? b.attached : { ...b.attached, [key]: true },
          files: { ...b.files, [key]: [...(b.files?.[key] ?? []), up] },
        }))
      }
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setUploadingKey(null)
    }
  }

  const removeFile = (key: string, path: string) =>
    setBrief((b) => {
      const left = (b.files?.[key] ?? []).filter((f) => f.path !== path)
      return {
        ...b,
        attached: key === GENERAL_FILES ? b.attached : { ...b.attached, [key]: left.length > 0 },
        files: { ...b.files, [key]: left },
      }
    })

  const start = async () => {
    if (blocker || starting) return
    setStarting(true)
    setError(null)
    const files = Object.entries(brief.files ?? {}).flatMap(([key, list]) =>
      list.map((f) => ({
        label: key === GENERAL_FILES ? f.name : (preset.fields.find((x) => x.key === key)?.label ?? f.name),
        name: f.name,
        path: f.path,
      })),
    )
    try {
      const run = await api.startRun({
        prompt,
        presetId: preset.id,
        presetTitle: preset.shortTitle,
        brandName: brief.values.brandName?.trim() ?? '',
        files,
        brief: { presetId: preset.id, brief },
      })
      onStarted(run.id)
    } catch (e) {
      setError((e as Error).message)
      setStarting(false)
    }
  }

  // ⌘↵ / Ctrl+Enter runs the brief from anywhere on the screen.
  const startRef = useRef(start)
  useEffect(() => {
    startRef.current = start
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault()
        void startRef.current()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const generalFiles = brief.files?.[GENERAL_FILES] ?? []

  return (
    <main className="main brief-layout" id="main">
      <nav aria-label="Presets" className="preset-nav">
        {CATEGORY_ORDER.map((category) => (
          <div key={category} className="preset-group">
            <span className="preset-group-title">{category.toUpperCase()}</span>
            {PRESETS.filter((p) => p.category === category).map((p) => (
              <button
                key={p.id}
                type="button"
                className={`preset-link${p.id === preset.id ? ' is-active' : ''}`}
                aria-current={p.id === preset.id ? 'true' : undefined}
                onClick={() => onSelectPreset(p.id)}
              >
                {p.shortTitle}
              </button>
            ))}
            {COMING_SOON.filter((p) => p.category === category).map((p) => (
              <span key={p.title} className="preset-link is-soon">
                {p.title}
                <span className="soon-tag">Soon</span>
              </span>
            ))}
          </div>
        ))}
      </nav>

      <section className="card brief-card" aria-label="Brief">
        <div className="stack-10">
          <span className="eyebrow">{preset.category} · preset</span>
          <h1 className="display display--md">{preset.title}</h1>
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
        </div>

        <form className="fields" onSubmit={(e) => e.preventDefault()}>
          {preset.fields.map((f) => (
            <FieldInput
              key={f.key}
              field={f}
              brief={brief}
              setBrief={setBrief}
              uploading={uploadingKey === f.key}
              canUpload={helperOnline}
              onFiles={addFiles}
              onRemoveFile={removeFile}
            />
          ))}
          {preset.attachments.length > 0 && (
            <div className="field is-wide files-field">
              <div className="field-head">
                <span className="field-label">Files for Claude</span>
                <FilePicker
                  label="Add files"
                  busy={uploadingKey === GENERAL_FILES}
                  disabled={!helperOnline}
                  onFiles={(f) => addFiles(GENERAL_FILES, f)}
                />
              </div>
              <p className="hint">This brief mentions: {preset.attachments.join(', ').toLowerCase()}.</p>
              <FileChips files={generalFiles} onRemove={(p) => removeFile(GENERAL_FILES, p)} />
            </div>
          )}
        </form>
        <div className="form-foot">
          <button type="button" className="link-button small" onClick={() => setBrief({ values: {}, attached: {}, files: {} })}>
            Clear this brief
          </button>
          <span className="faint small">Saved in this browser as you type.</span>
        </div>
      </section>

      <aside className="run-aside" aria-label="Run">
        <div className="tile tile--lime">
          <DotPanel d={barsPath(filled, total)} lit="#111111" grid="dark" />
          <div className="tile-text">
            <span className="tile-label">
              Inputs filled{total - filled > 0 ? ` · ${total - filled} left blank` : ''}
            </span>
            <span className="tile-value tile-value--lg">
              {filled} / {total}
            </span>
          </div>
        </div>

        <dl className="card facts">
          <div>
            <dt>Browses in</dt>
            <dd>Your Chrome</dd>
          </div>
          <div>
            <dt>Builds in</dt>
            <dd>{hasFigmaLink ? 'Your Figma file' : team ? `Figma · ${team.name}` : <a href="#/setup">Pick a team</a>}</dd>
          </div>
          <div>
            <dt>Runs on</dt>
            <dd>{/ plan$/.test(setup?.account.detail ?? '') ? `Your Claude ${setup?.account.detail}` : 'Your Claude account'}</dd>
          </div>
        </dl>

        <button type="button" className="btn btn--light btn--run" onClick={start} disabled={!!blocker || starting}>
          <span>{starting ? 'Starting…' : 'Run with Claude'}</span>
          <kbd>{isMac ? '⌘ ↵' : 'Ctrl ↵'}</kbd>
        </button>
        {(blocker || error) && (
          <p className={error ? 'warn small' : 'faint small'} role="status">
            {error ?? blocker}
            {!error && (!helperOnline || (setup && !setup.ready)) && (
              <>
                {' '}
                <a href="#/setup">Open Setup</a>
              </>
            )}
          </p>
        )}
        <div className="btn-row">
          <button type="button" className="btn btn--ghost btn--grow" onClick={() => dialogRef.current?.showModal()}>
            Preview prompt
          </button>
          <CopyButton text={prompt} label="Copy prompt" className="btn btn--ghost btn--grow" />
        </div>
      </aside>

      <dialog
        ref={dialogRef}
        className="preview-dialog"
        aria-labelledby="preview-title"
        onClick={(e) => e.target === dialogRef.current && dialogRef.current.close()}
      >
        <div className="preview-inner">
          <header className="preview-head">
            <div className="stack-6">
              <h2 id="preview-title" className="card-title">
                {brief.values.brandName?.trim() || 'Untitled brand'} · {preset.shortTitle}
              </h2>
              <p className="small muted">
                <mark className="is-filled">Your inputs</mark> and <mark className="is-fallback">prompt defaults</mark> are
                highlighted. {prompt.length.toLocaleString()} characters. The run adds a short note on how to work
                unattended.
              </p>
            </div>
            <div className="btn-row">
              <CopyButton text={prompt} label="Copy prompt" className="btn btn--lime btn--small" />
              <button type="button" className="btn btn--ghost btn--small" onClick={() => dialogRef.current?.close()}>
                Close
              </button>
            </div>
          </header>
          <pre className="preview-body" tabIndex={0}>
            {segments.map((s, i) =>
              s.kind === 'text' ? (
                <span key={i}>{s.text}</span>
              ) : (
                <mark key={i} className={s.filled ? 'is-filled' : 'is-fallback'} title={s.key}>
                  {s.text}
                </mark>
              ),
            )}
          </pre>
        </div>
      </dialog>
    </main>
  )
}
