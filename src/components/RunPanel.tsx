import { useEffect, useMemo, useRef, useState } from 'react'
import type { Preset } from '../presets'
import {
  attachmentList,
  buildPrompt,
  buildSegments,
  filledCount,
  missingRequired,
  type Brief,
} from '../lib/prompt'

interface Props {
  preset: Preset
  brief: Brief
  onCopied: () => void
}

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
const MOD = isMac ? '⌘' : 'Ctrl'

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    // Clipboard API blocked (e.g. not a secure context): fall back to a hidden textarea.
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    const ok = document.execCommand('copy')
    ta.remove()
    return ok
  }
}

function slug(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'brief'
}

export function RunPanel({ preset, brief, onCopied }: Props) {
  const prompt = useMemo(() => buildPrompt(preset, brief), [preset, brief])
  const segments = useMemo(() => buildSegments(preset, brief), [preset, brief])
  const missing = missingRequired(preset, brief)
  const attachments = attachmentList(preset, brief)
  const { filled, total } = filledCount(preset, brief)

  // The checklist resets when the preset changes: App keys this panel by preset id.
  const [checked, setChecked] = useState<Record<string, boolean>>({})
  const [lastCopy, setLastCopy] = useState<{ prompt: string; ok: boolean } | null>(null)
  const dialogRef = useRef<HTMLDialogElement>(null)
  // "Copied" only holds while the prompt is still the one that was copied.
  const copied = lastCopy?.prompt === prompt ? (lastCopy.ok ? 'ok' : 'fail') : 'idle'

  const handleCopy = async () => {
    const ok = await copyText(prompt)
    setLastCopy({ prompt, ok })
    if (ok) onCopied()
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault()
        void handleCopy()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const handleDownload = () => {
    const blob = new Blob([prompt], { type: 'text/markdown' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${slug(brief.values.brandName ?? '')}-${preset.id}.md`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  const allAttached = attachments.every((a) => checked[a])

  return (
    <aside className="run-col" aria-label="Run in Claude">
      <div className="run-card">
        <div className="run-status">
          <div className="meter" aria-hidden="true">
            <span style={{ width: `${(filled / total) * 100}%` }} />
          </div>
          <p className="small">
            <strong>{filled}</strong> of {total} inputs filled · {prompt.length.toLocaleString()} characters
          </p>
          {missing.length > 0 && (
            <p className="warn small" role="status">
              Still needed: {missing.map((f) => f.label).join(', ')}
            </p>
          )}
        </div>

        <ol className="steps">
          <li className={allAttached ? 'is-done' : ''}>
            <h3>Have these files ready</h3>
            <p className="muted small">The prompt tells Claude they are attached. Drop them into the chat with the prompt.</p>
            <ul className="checklist">
              {attachments.map((a) => (
                <li key={a}>
                  <label>
                    <input
                      type="checkbox"
                      checked={!!checked[a]}
                      onChange={(e) => setChecked({ ...checked, [a]: e.target.checked })}
                    />
                    <span>{a}</span>
                  </label>
                </li>
              ))}
            </ul>
          </li>

          <li className={copied === 'ok' ? 'is-done' : ''}>
            <h3>Copy the prompt</h3>
            <button type="button" className="primary" onClick={handleCopy}>
              {copied === 'ok' ? 'Copied. Copy again' : 'Copy prompt'}
              <kbd>{MOD}+Enter</kbd>
            </button>
            {copied === 'fail' && (
              <p className="warn small" role="alert">
                Your browser blocked the clipboard. Open the preview below, select all and copy it.
              </p>
            )}
            {missing.length > 0 && copied !== 'ok' && (
              <p className="muted small">You can copy now; missing inputs go in as [placeholders].</p>
            )}
          </li>

          <li>
            <h3>Run it in Claude in Chrome</h3>
            <p className="small">
              Press <kbd>{MOD}+E</kbd> to open the Claude side panel, paste with <kbd>{MOD}+V</kbd>, attach the files
              and send. Claude builds the deck in your Figma file through its Figma connection.
            </p>
          </li>
        </ol>

        <div className="preview-bar">
          <button type="button" className="link-button" onClick={() => dialogRef.current?.showModal()}>
            Preview prompt
          </button>
          <button type="button" className="link-button" onClick={handleDownload}>
            Download .md
          </button>
        </div>
      </div>

      <dialog
        ref={dialogRef}
        className="preview-dialog"
        aria-labelledby="preview-title"
        onClick={(e) => e.target === dialogRef.current && dialogRef.current.close()}
      >
        <div className="preview-inner">
          <header className="preview-head">
            <div>
              <h2 id="preview-title">{brief.values.brandName?.trim() || 'Untitled brand'} · {preset.shortTitle}</h2>
              <p className="small muted">
                <mark className="is-filled">Your inputs</mark> and <mark className="is-fallback">prompt defaults</mark>{' '}
                are highlighted. {prompt.length.toLocaleString()} characters.
              </p>
            </div>
            <div className="preview-actions">
              <button type="button" className="primary compact" onClick={handleCopy}>
                {copied === 'ok' ? 'Copied' : 'Copy prompt'}
              </button>
              <button type="button" className="ghost" onClick={() => dialogRef.current?.close()}>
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
    </aside>
  )
}
