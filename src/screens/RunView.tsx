import { useEffect, useState } from 'react'
import { CopyButton } from '../components/CopyButton'
import { DotPanel, Logo } from '../components/DotPanel'
import { api, type Activity, type RunMeta } from '../lib/api'
import { GLYPHS, countPath, phasePath } from '../lib/dots'
import { formatDuration, timeAgo } from '../lib/format'

interface Props {
  id: string
  onRunEnded: () => void
  onRunAgain: (saved: unknown) => void
}

function title(meta: RunMeta) {
  return meta.kind === 'test' ? 'Connection test' : meta.brandName || 'Untitled brand'
}

function headline(meta: RunMeta) {
  if (meta.kind === 'test') {
    if (meta.status === 'done') return 'The test worked.'
    return meta.status === 'stopped' ? 'You stopped the test.' : 'The test didn’t finish.'
  }
  switch (meta.status) {
    case 'done':
      return `${title(meta)} is ready.`
    case 'stopped':
      return 'You stopped this run.'
    case 'interrupted':
      return 'This run was cut off.'
    default:
      return 'This run didn’t finish.'
  }
}

function ActivityList({ items, limit }: { items: Activity[]; limit?: number }) {
  const shown = limit ? items.slice(-limit) : items
  return (
    <ol className="activity">
      {shown.map((a) => (
        <li key={a.id} className={`act act--${a.kind} is-${a.status}`}>
          <span className="act-time">{formatDuration(a.at)}</span>
          <span className="act-icon" aria-hidden="true">
            {a.status === 'running' ? (
              <span className="pulse-dot" />
            ) : a.status === 'error' || a.kind === 'error' ? (
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" />
              </svg>
            ) : a.kind === 'note' || a.kind === 'warn' ? (
              <span className="note-dot" />
            ) : (
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 8.5l3 3 7-7" />
              </svg>
            )}
          </span>
          <span className="act-text">
            {a.text}
            {a.detail && <span className="act-detail">{a.detail}</span>}
          </span>
          {a.status === 'running' && <span className="act-now">Now</span>}
        </li>
      ))}
    </ol>
  )
}

function RecentRuns({ currentId, runs }: { currentId: string; runs: RunMeta[] }) {
  return (
    <section className="card recent-card" aria-label="Recent runs">
      <h2 className="card-title card-title--sm">Recent runs</h2>
      {runs.length === 0 && <p className="faint small">Runs you start show up here.</p>}
      {runs.slice(0, 8).map((r) => (
        <a key={r.id} href={`#/runs/${r.id}`} className={`run-row${r.id === currentId ? ' is-current' : ''}`} aria-current={r.id === currentId ? 'true' : undefined}>
          <span className={`status-dot is-${r.status}`} />
          <span className="run-row-text">
            <span className="run-row-title">{title(r)}</span>
            <span className="run-row-meta">
              {r.kind === 'test' ? 'Setup test' : r.presetTitle} · {r.status === 'running' ? 'running now' : timeAgo(r.startedAt)}
            </span>
          </span>
          <span className="mono faint">{r.endedAt ? formatDuration(r.endedAt - r.startedAt) : '··'}</span>
        </a>
      ))}
    </section>
  )
}

export function RunView({ id, onRunEnded, onRunAgain }: Props) {
  const [meta, setMeta] = useState<RunMeta | null>(null)
  const [activity, setActivity] = useState<Activity[]>([])
  const [error, setError] = useState<string | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [runs, setRuns] = useState<RunMeta[]>([])
  const [stopping, setStopping] = useState(false)

  useEffect(() => {
    let closed = false
    const es = new EventSource(`/api/runs/${id}/stream`)
    const upsert = (item: Activity) =>
      setActivity((list) => {
        const i = list.findIndex((a) => a.id === item.id)
        if (i === -1) return [...list, item]
        const next = list.slice()
        next[i] = item
        return next
      })
    es.addEventListener('snapshot', (e) => {
      const data = JSON.parse((e as MessageEvent).data) as { meta: RunMeta; activity: Activity[] }
      setMeta(data.meta)
      setActivity(data.activity)
      setError(null)
    })
    es.addEventListener('activity', (e) => upsert(JSON.parse((e as MessageEvent).data)))
    es.addEventListener('meta', (e) => setMeta(JSON.parse((e as MessageEvent).data)))
    es.addEventListener('end', (e) => {
      closed = true
      es.close()
      setMeta(JSON.parse((e as MessageEvent).data))
      // The final activity list is saved when the run ends; fetch it once.
      void api.run(id).then((r) => {
        setMeta(r.meta)
        setActivity(r.activity)
      })
      void api.runs().then((r) => setRuns(r.runs))
      onRunEnded()
    })
    es.onerror = () => {
      if (closed) return
      if (es.readyState === EventSource.CLOSED) {
        api.run(id).then(
          (r) => {
            setMeta(r.meta)
            setActivity(r.activity)
          },
          (err) => setError((err as Error).message),
        )
      }
    }
    return () => {
      closed = true
      es.close()
    }
    // onRunEnded only refreshes the app's run state; a new function each render shouldn't reconnect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  useEffect(() => {
    void api.runs().then((r) => setRuns(r.runs), () => undefined)
  }, [id])

  const running = meta?.status === 'running'
  useEffect(() => {
    if (!running) return
    const t = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(t)
  }, [running])

  if (error && !meta) {
    return (
      <main className="main" id="main">
        <div className="card empty-card">
          <h1 className="card-title">Can’t open this run</h1>
          <p className="muted">{error}</p>
          <a className="btn btn--ghost" href="#/brief">
            Back to the brief
          </a>
        </div>
      </main>
    )
  }
  if (!meta) {
    return (
      <main className="main" id="main">
        <p className="faint" role="status">
          Opening the run…
        </p>
      </main>
    )
  }

  const elapsed = (meta.endedAt ?? now) - meta.startedAt
  const stop = async () => {
    setStopping(true)
    try {
      await api.stopRun(meta.id)
    } catch {
      setStopping(false)
    }
  }

  if (running) {
    const { lit, cursor } = phasePath(meta.phase, meta.phases.length, false)
    return (
      <main className="main" id="main">
        <div className="page-head">
          <div className="stack-8">
            <span className="eyebrow">Runs / {meta.kind === 'test' ? 'Setup test' : meta.presetTitle}</span>
            <h1 className="display display--md">{title(meta)}</h1>
          </div>
          <div className="btn-row">
            <span className="running-chip">
              <span className="pulse-dot" />
              Running
            </span>
            <button type="button" className="btn btn--danger" onClick={stop} disabled={stopping}>
              {stopping ? 'Stopping…' : 'Stop run'}
            </button>
          </div>
        </div>

        <section className="tiles" aria-label="Progress">
          <article className="tile tile--graphite tile--wide">
            <DotPanel d={lit} lit="#d7f04a" grid="light" width={520} accent={{ d: cursor, color: '#ffffff' }} />
            <div className="phase-labels" style={{ gridTemplateColumns: `repeat(${meta.phases.length}, minmax(0, 1fr))` }}>
              {meta.phases.map((p, i) => (
                <span key={p} className={i === meta.phase ? 'is-now' : ''}>
                  {p}
                </span>
              ))}
            </div>
            <div className="tile-text">
              <span className="tile-label">Now</span>
              <span className="tile-value">{meta.phases[meta.phase]}</span>
            </div>
          </article>
          <article className="tile tile--lime">
            <DotPanel d={GLYPHS.clock} lit="#111111" grid="dark" />
            <div className="tile-text">
              <span className="tile-label">Elapsed</span>
              <span className="tile-value tabular">{formatDuration(elapsed)}</span>
            </div>
          </article>
          <article className="tile tile--bone">
            <DotPanel d={GLYPHS.page} lit="#1a1a1a" grid="dark" />
            <div className="tile-text">
              <span className="tile-label">Pages read</span>
              <span className="tile-value">{meta.counts.pages}</span>
            </div>
          </article>
          <article className="tile tile--blue">
            <DotPanel d={GLYPHS.brackets} lit="#ffffff" grid="light" />
            <div className="tile-text">
              <span className="tile-label">Screenshots</span>
              <span className="tile-value">{meta.counts.screenshots}</span>
            </div>
          </article>
        </section>

        <div className="row row--top">
          <section className="card activity-card" aria-label="Activity" aria-live="polite">
            <h2 className="card-title card-title--sm">What Claude is doing</h2>
            {activity.length === 0 ? <p className="faint small">Starting Claude Code…</p> : <ActivityList items={activity} limit={40} />}
            <p className="faint small">Chrome may open tabs on its own while this runs. Leave them be until it finishes.</p>
          </section>

          <section className="card figma-card" aria-label="Figma">
            <div className="card-head">
              <h2 className="card-title card-title--sm">In Figma</h2>
              <span className="faint small">{meta.figmaTeam?.name ?? ''}</span>
            </div>
            <div className="figma-count">
              <span className="tile-value">{meta.counts.figma}</span>
              <span className="muted small">{meta.counts.figma === 1 ? 'Figma step so far' : 'Figma steps so far'}</span>
            </div>
            {meta.todos.length > 0 && (
              <div className="stack-6">
                <span className="eyebrow">Claude’s plan</span>
                <ul className="todo-list">
                  {meta.todos.map((t) => (
                    <li key={t.text} className={`todo is-${t.status}`}>
                      {t.text}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {meta.figmaUrl ? (
              <a className="btn btn--ghost btn--block" href={meta.figmaUrl} target="_blank" rel="noreferrer">
                Open in Figma ↗
              </a>
            ) : (
              <p className="faint small">The Figma link shows up here as soon as Claude makes the file.</p>
            )}
          </section>
        </div>
      </main>
    )
  }

  // Finished, stopped or failed.
  const ok = meta.status === 'done'
  return (
    <main className="main" id="main">
      <div className="page-head">
        <div className="stack-8">
          <span className="eyebrow">
            Runs / {meta.kind === 'test' ? 'Setup test' : meta.presetTitle} · {meta.status === 'done' ? 'finished' : meta.status}{' '}
            {timeAgo(meta.endedAt ?? meta.startedAt)}
          </span>
          <h1 className="display">{headline(meta)}</h1>
        </div>
        <div className="btn-row">
          {meta.figmaUrl && (
            <a className="btn btn--lime" href={meta.figmaUrl} target="_blank" rel="noreferrer">
              Open in Figma ↗
            </a>
          )}
          {meta.figmaUrl && <CopyButton text={meta.figmaUrl} label="Copy link" className="btn btn--ghost" />}
          {meta.kind === 'brief' && meta.brief != null && (
            <button type="button" className="btn btn--ghost" onClick={() => onRunAgain(meta.brief)}>
              Run again
            </button>
          )}
          {meta.kind === 'test' && (
            <a className="btn btn--ghost" href="#/brief">
              Go to the brief
            </a>
          )}
        </div>
      </div>

      <div className="row">
        <section className="card cover-card" aria-label="Figma file">
          <div className={`cover${ok ? '' : ' cover--muted'}`}>
            <div className="cover-top">
              <span>{meta.kind === 'test' ? 'Setup test' : meta.presetTitle}</span>
              <Logo size={28} tile="#1a1a1a" ink="#d7f04a" />
            </div>
            <div className="cover-bottom">
              <span className="cover-title">{title(meta)}</span>
              <span className="cover-sub">
                {meta.figmaUrl
                  ? `Built in Figma${meta.figmaTeam ? ` · ${meta.figmaTeam.name}` : ''}`
                  : meta.kind === 'test'
                    ? 'Nothing was created in Figma.'
                    : 'No Figma file came out of this run.'}
              </span>
            </div>
          </div>
          <div className="cover-caption">
            <div className="stack-4">
              <span className="strong">{meta.kind === 'test' ? 'Chrome and Figma check' : `${title(meta)} — ${meta.presetTitle}`}</span>
              <span className="faint small">
                {meta.turns ? `${meta.turns} turns · ` : ''}
                {new Date(meta.startedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
              </span>
            </div>
            {meta.figmaUrl && (
              <a className="accent-link" href={meta.figmaUrl} target="_blank" rel="noreferrer">
                Open file ↗
              </a>
            )}
          </div>
        </section>

        <section className="stat-grid" aria-label="Run stats">
          <article className="tile tile--blue">
            <DotPanel d={countPath(meta.counts.figma)} lit="#ffffff" grid="light" height={40} />
            <div className="tile-text">
              <span className="tile-label">Figma steps</span>
              <span className="tile-value">{meta.counts.figma}</span>
            </div>
          </article>
          <article className="tile tile--orange">
            <DotPanel d={countPath(meta.counts.pages)} lit="#1a0b03" grid="dark" height={40} />
            <div className="tile-text">
              <span className="tile-label">Pages read</span>
              <span className="tile-value">{meta.counts.pages}</span>
            </div>
          </article>
          <article className="tile tile--graphite">
            <DotPanel d={countPath(Math.ceil(elapsed / 60000))} lit="#d7f04a" grid="light" height={40} />
            <div className="tile-text">
              <span className="tile-label">Run time</span>
              <span className="tile-value tabular">{formatDuration(elapsed)}</span>
            </div>
          </article>
          <article className="tile tile--bone">
            <DotPanel d={countPath(meta.counts.screenshots)} lit="#1a1a1a" grid="dark" height={40} />
            <div className="tile-text">
              <span className="tile-label">Screenshots</span>
              <span className="tile-value">{meta.counts.screenshots}</span>
            </div>
          </article>
        </section>
      </div>

      <div className="row row--top">
        <section className="card summary-card" aria-label="Summary">
          <h2 className="card-title card-title--sm">{ok ? 'Claude’s summary' : 'What happened'}</h2>
          {meta.error && (
            <p className="warn" role="alert">
              {meta.error}
            </p>
          )}
          {meta.summary.length > 0 && (
            <ol className="summary">
              {meta.summary.map((s, i) => (
                <li key={i}>
                  <span className="mono faint">{String(i + 1).padStart(2, '0')}</span>
                  <span>{s}</span>
                </li>
              ))}
            </ol>
          )}
          {meta.warnings.map((w) => (
            <p key={w} className="warn small">
              {w}
            </p>
          ))}
          <details className="about">
            <summary>Everything Claude did ({activity.length} steps)</summary>
            <ActivityList items={activity} />
          </details>
        </section>
        <RecentRuns currentId={meta.id} runs={runs} />
      </div>
    </main>
  )
}

export function RunsIndex() {
  const [state, setState] = useState<'loading' | 'empty' | 'error'>('loading')
  const [message, setMessage] = useState('')
  useEffect(() => {
    api.runs().then(
      (r) => {
        if (r.runs[0]) window.location.replace(`#/runs/${r.runs[0].id}`)
        else setState('empty')
      },
      (e) => {
        setMessage((e as Error).message)
        setState('error')
      },
    )
  }, [])
  return (
    <main className="main" id="main">
      {state === 'loading' && <p className="faint">Loading runs…</p>}
      {state !== 'loading' && (
        <div className="card empty-card">
          <h1 className="card-title">{state === 'empty' ? 'No runs yet' : 'Can’t load runs'}</h1>
          <p className="muted">{state === 'empty' ? 'Fill a brief and press Run with Claude. Its progress and results show up here.' : message}</p>
          <a className="btn btn--lime" href="#/brief">
            Write a brief
          </a>
        </div>
      )}
    </main>
  )
}
