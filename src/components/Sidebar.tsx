import { CATEGORY_ORDER, COMING_SOON, PRESETS, getPreset } from '../presets'
import type { HistoryEntry } from '../lib/storage'

interface Props {
  activeId: string
  onSelect: (id: string) => void
  history: HistoryEntry[]
  onRestore: (entry: HistoryEntry) => void
  onClearHistory: () => void
}

function timeAgo(at: number): string {
  const mins = Math.round((Date.now() - at) / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  const hours = Math.round(mins / 60)
  if (hours < 24) return `${hours}h ago`
  return new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
}

export function Sidebar({ activeId, onSelect, history, onRestore, onClearHistory }: Props) {
  return (
    <aside className="sidebar" aria-label="Presets">
      <nav>
        {CATEGORY_ORDER.map((category) => {
          const presets = PRESETS.filter((p) => p.category === category)
          const soon = COMING_SOON.filter((p) => p.category === category)
          return (
            <section key={category} className="side-group">
              <h2 className="eyebrow">{category}</h2>
              <ul>
                {presets.map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      className={`preset-link${p.id === activeId ? ' is-active' : ''}`}
                      aria-current={p.id === activeId ? 'page' : undefined}
                      onClick={() => onSelect(p.id)}
                    >
                      {p.shortTitle}
                    </button>
                  </li>
                ))}
                {soon.map((p) => (
                  <li key={p.title}>
                    <span className="preset-link is-soon" title="This tab of the prompt doc is still empty">
                      {p.title}
                      <span className="tag">Soon</span>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )
        })}
      </nav>

      <section className="side-group history">
        <div className="history-head">
          <h2 className="eyebrow">Recent briefs</h2>
          {history.length > 0 && (
            <button type="button" className="link-button" onClick={onClearHistory}>
              Clear
            </button>
          )}
        </div>
        {history.length === 0 ? (
          <p className="muted small">Briefs you copy show up here, so you can rerun or tweak them.</p>
        ) : (
          <ul>
            {history.map((h) => (
              <li key={h.id}>
                <button type="button" className="history-item" onClick={() => onRestore(h)}>
                  <span className="history-brand">{h.brandName || 'Untitled brand'}</span>
                  <span className="history-meta">
                    {getPreset(h.presetId).shortTitle} · {timeAgo(h.at)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </aside>
  )
}
