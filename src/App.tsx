import { useState } from 'react'
import { BriefForm } from './components/BriefForm'
import { RunPanel } from './components/RunPanel'
import { Sidebar } from './components/Sidebar'
import { EMPTY_BRIEF, type Brief } from './lib/prompt'
import { addToHistory, useStoredState, type HistoryEntry } from './lib/storage'
import { PRESETS, PRESET_SOURCE, getPreset } from './presets'

export default function App() {
  const [presetId, setPresetId] = useStoredState('preset', PRESETS[0].id)
  // One brief across presets, so the brand name and website carry over when you switch.
  const [brief, setBrief] = useStoredState<Brief>('brief', EMPTY_BRIEF)
  const [history, setHistory] = useStoredState<HistoryEntry[]>('history', [])
  const [showHelp, setShowHelp] = useState(false)

  const preset = getPreset(presetId)

  const restore = (entry: HistoryEntry) => {
    setPresetId(entry.presetId)
    setBrief(entry.brief)
  }

  const recordCopy = () =>
    setHistory((h) => addToHistory(h, { presetId: preset.id, brandName: brief.values.brandName ?? '', brief }))

  return (
    <div className="app">
      <a className="skip" href="#main">
        Skip to the brief
      </a>
      <header className="topbar">
        <div className="brand">
          <span className="logo" aria-hidden="true">
            P
          </span>
          <span className="wordmark">Pitcher</span>
          <span className="tagline">Pitch deck briefs for Claude in Chrome and Figma</span>
        </div>
        <div className="topbar-right">
          <span className="muted small source">Prompts from “{PRESET_SOURCE}”</span>
          <button type="button" className="ghost" onClick={() => setShowHelp((v) => !v)} aria-expanded={showHelp}>
            How it works
          </button>
        </div>
      </header>

      {showHelp && (
        <section className="help" aria-label="How it works">
          <ol>
            <li>
              <strong>Pick a preset.</strong> Each one is a prompt from the 3Minds prompt library, kept word for word.
            </li>
            <li>
              <strong>Fill the brief.</strong> Your inputs drop into the prompt. Anything left blank gets the prompt’s
              own default, like “identify the competitors yourself”.
            </li>
            <li>
              <strong>Copy and run.</strong> Open Claude in Chrome with ⌘E, paste, attach the logo and reference
              images, and send. Claude researches the brand and builds the deck in Figma.
            </li>
          </ol>
          <p className="muted small">
            Why copy and paste? The Claude extension only accepts messages from claude.ai, so no other page can hand it a
            prompt directly.
          </p>
        </section>
      )}

      <div className="layout">
        <Sidebar
          activeId={preset.id}
          onSelect={setPresetId}
          history={history}
          onRestore={restore}
          onClearHistory={() => setHistory([])}
        />
        <BriefForm preset={preset} brief={brief} onChange={setBrief} onReset={() => setBrief(EMPTY_BRIEF)} />
        <RunPanel key={preset.id} preset={preset} brief={brief} onCopied={recordCopy} />
      </div>
    </div>
  )
}
