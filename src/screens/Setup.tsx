import { useState } from 'react'
import { DotPanel } from '../components/DotPanel'
import { GLYPHS } from '../lib/dots'
import { CopyButton } from '../components/CopyButton'
import { api, type Check, type SetupStatus } from '../lib/api'

interface Props {
  setup: SetupStatus | null
  checking: boolean
  onRecheck: () => void
  onSetupChange: () => void
  onTestStarted: (runId: string) => void
  runActive: boolean
}

type CheckKey = 'claude' | 'account' | 'chrome' | 'figma'

const CHECKS: { key: CheckKey; name: string; tone: string; glyph: string }[] = [
  { key: 'claude', name: 'Claude Code', tone: 'graphite', glyph: GLYPHS.prompt },
  { key: 'account', name: 'Your Claude account', tone: 'blue', glyph: GLYPHS.check },
  { key: 'chrome', name: 'Claude in Chrome', tone: 'bone', glyph: GLYPHS.globe },
  { key: 'figma', name: 'Figma', tone: 'lime', glyph: GLYPHS.frame },
]

const INK: Record<string, string> = {
  graphite: '#f5f5f3',
  blue: '#ffffff',
  bone: '#1a1a1a',
  lime: '#111111',
  orange: '#1a0b03',
}

function CheckTile({ name, tone, glyph, check }: { name: string; tone: string; glyph: string; check?: Check }) {
  const state = !check ? 'checking' : check.ok ? 'ok' : 'todo'
  const t = state === 'todo' ? 'orange' : state === 'checking' ? 'graphite' : tone
  const light = t === 'graphite' || t === 'blue'
  return (
    <article className={`tile tile--${t}`} aria-busy={state === 'checking'}>
      <DotPanel
        d={state === 'checking' ? GLYPHS.waiting : state === 'todo' ? GLYPHS.arrow : glyph}
        lit={INK[t]}
        grid={light ? 'light' : 'dark'}
        className={state === 'checking' ? 'is-pulsing' : ''}
      />
      <div className="tile-text">
        <span className="tile-label">
          {name}
          {check?.detail && check.ok ? ` · ${check.detail}` : ''}
        </span>
        <span className="tile-value">{check ? check.label : 'Checking'}</span>
      </div>
    </article>
  )
}

function NextStep({ name, check, onRecheck, checking }: { name: string; check: Check; onRecheck: () => void; checking: boolean }) {
  return (
    <div className="card next-card">
      <div className="stack-6">
        <span className="eyebrow is-orange">Next step · {name}</span>
        <h2 className="card-title">{check.fix}</h2>
      </div>
      {check.command && (
        <div className="cmd">
          <span className="cmd-prompt" aria-hidden="true">
            $
          </span>
          <code>{check.command}</code>
          <CopyButton text={check.command} label="Copy command" />
        </div>
      )}
      {check.then && (
        <p className="muted small">
          Then type <code className="inline-code">{check.then}</code> inside Claude Code.
        </p>
      )}
      <div className="btn-row">
        <button type="button" className="btn btn--lime" onClick={onRecheck} disabled={checking}>
          {checking ? 'Checking…' : 'Check again'}
        </button>
        {check.link && (
          <a className="btn btn--ghost" href={check.link} target="_blank" rel="noreferrer">
            Open the page
          </a>
        )}
      </div>
    </div>
  )
}

export function Setup({ setup, checking, onRecheck, onSetupChange, onTestStarted, runActive }: Props) {
  const [findingTeams, setFindingTeams] = useState(false)
  const [teamError, setTeamError] = useState<string | null>(null)
  const [testError, setTestError] = useState<string | null>(null)
  const [startingTest, setStartingTest] = useState(false)

  const readyCount = setup ? CHECKS.filter((c) => setup[c.key].ok).length : 0
  const firstTodo = setup ? CHECKS.find((c) => !setup[c.key].ok) : undefined

  const findTeams = async () => {
    setFindingTeams(true)
    setTeamError(null)
    try {
      await api.findTeams()
      onSetupChange()
    } catch (e) {
      setTeamError((e as Error).message)
    } finally {
      setFindingTeams(false)
    }
  }

  const pickTeam = async (key: string) => {
    const plan = setup?.figmaPlans.find((p) => p.key === key) ?? null
    await api.saveTeam(plan ? { key: plan.key, name: plan.name } : null)
    onSetupChange()
  }

  const startTest = async () => {
    setStartingTest(true)
    setTestError(null)
    try {
      const run = await api.testRun()
      onTestStarted(run.id)
    } catch (e) {
      setTestError((e as Error).message)
    } finally {
      setStartingTest(false)
    }
  }

  return (
    <main className="main" id="main">
      <div className="page-head">
        <div className="stack-12 head-copy">
          <span className="eyebrow">Setup</span>
          <h1 className="display">Get this computer ready to pitch.</h1>
          <p className="lede">
            Pitcher runs on your own Claude, Chrome and Figma, right here on this computer. Nothing goes through anyone
            else.
          </p>
        </div>
        <div className="progress-head">
          <div className="pips" aria-hidden="true">
            {CHECKS.map((c) => (
              <span key={c.key} className={setup?.[c.key].ok ? 'is-on' : ''} />
            ))}
          </div>
          <span role="status">{setup ? `${readyCount} of 4 ready` : 'Checking…'}</span>
        </div>
      </div>

      <div className="stack-16">
        <section className="tiles" aria-label="Checks">
          {CHECKS.map((c) => (
            <CheckTile key={c.key} name={c.name} tone={c.tone} glyph={c.glyph} check={setup?.[c.key]} />
          ))}
        </section>

        <section className="row" aria-label="Next step">
          {setup && firstTodo ? (
            <NextStep name={firstTodo.name} check={setup[firstTodo.key]} onRecheck={onRecheck} checking={checking} />
          ) : (
            <div className="card next-card">
              <div className="stack-6">
                <span className="eyebrow is-lime">{setup ? 'All four ready' : 'Checking this computer'}</span>
                <h2 className="card-title">
                  {setup
                    ? 'Run a quick test to see Claude open a page in Chrome and reach Figma.'
                    : 'Looking for Claude Code, your sign-in, Chrome and Figma.'}
                </h2>
              </div>
              <p className="muted small">The test takes about a minute. It opens example.com, then checks Figma without changing anything.</p>
              {testError && (
                <p className="warn small" role="alert">
                  {testError}
                </p>
              )}
              <div className="btn-row">
                <button
                  type="button"
                  className="btn btn--lime"
                  onClick={startTest}
                  disabled={!setup || startingTest || runActive}
                >
                  {runActive ? 'A run is going' : startingTest ? 'Starting…' : 'Run the test'}
                </button>
                <button type="button" className="btn btn--ghost" onClick={onRecheck} disabled={checking}>
                  {checking ? 'Checking…' : 'Check again'}
                </button>
              </div>
            </div>
          )}

          <div className="card team-card">
            <label htmlFor="team" className="eyebrow">
              New Figma files go to
            </label>
            {setup?.figmaPlans.length ? (
              <select id="team" value={setup.figmaTeam?.key ?? ''} onChange={(e) => void pickTeam(e.target.value)}>
                <option value="">Choose a team…</option>
                {setup.figmaPlans.map((p) => (
                  <option key={p.key} value={p.key} disabled={/view/i.test(p.seat)}>
                    {p.name}
                    {/view/i.test(p.seat) ? ' (view only)' : ''}
                  </option>
                ))}
              </select>
            ) : (
              <button
                type="button"
                className="btn btn--ghost btn--block"
                onClick={findTeams}
                disabled={!setup?.figma.ok || findingTeams}
              >
                {findingTeams ? 'Asking Figma…' : setup?.figma.ok ? 'Find my Figma teams' : 'Connect Figma first'}
              </button>
            )}
            {teamError && (
              <p className="warn small" role="alert">
                {teamError}
              </p>
            )}
            <p className="muted small">
              {findingTeams
                ? 'Claude is asking Figma which teams you’re in. This takes about half a minute.'
                : 'Pick a team once. Every run makes a new file there, so nothing stops to ask.'}
            </p>
            {setup?.figmaPlans.length ? (
              <button type="button" className="link-button small" onClick={findTeams} disabled={findingTeams}>
                {findingTeams ? 'Refreshing…' : 'Refresh the list'}
              </button>
            ) : null}
          </div>

          <a className={`tile tile--navy next-tile${setup?.ready ? '' : ' is-locked'}`} href="#/brief">
            <span className="tile-label">Up next</span>
            <span className="next-tile-row">
              <span className="tile-value">Brief</span>
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M5 12h14M13 6l6 6-6 6" />
              </svg>
            </span>
            <span className="tile-label">
              {setup?.ready ? (setup.figmaTeam ? 'Ready when you are' : 'Pick a Figma team first') : 'Unlocks when all four are ready'}
            </span>
          </a>
        </section>
      </div>
    </main>
  )
}
