import { useCallback, useEffect, useState } from 'react'
import { Logo } from './components/DotPanel'
import { api, type RunMeta, type SetupStatus } from './lib/api'
import { EMPTY_BRIEF, type Brief as BriefData } from './lib/prompt'
import { useStoredState } from './lib/storage'
import { PRESETS, getPreset } from './presets'
import { Brief } from './screens/Brief'
import { RunView, RunsIndex } from './screens/RunView'
import { HelperNeeded, Setup } from './screens/Setup'

type Route = { name: 'setup' } | { name: 'brief' } | { name: 'runs' } | { name: 'run'; id: string } | { name: 'none' }

function parseHash(hash: string): Route {
  const h = hash.replace(/^#\/?/, '')
  if (h === 'setup') return { name: 'setup' }
  if (h === 'brief') return { name: 'brief' }
  if (h === 'runs') return { name: 'runs' }
  const m = h.match(/^runs\/([\w-]+)$/)
  if (m) return { name: 'run', id: m[1] }
  return { name: 'none' }
}

function useRoute() {
  const [route, setRoute] = useState(() => parseHash(window.location.hash))
  useEffect(() => {
    const onHash = () => setRoute(parseHash(window.location.hash))
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  return route
}

const go = (hash: string) => {
  window.location.hash = hash
}

export default function App() {
  const route = useRoute()
  const [presetId, setPresetId] = useStoredState('preset', PRESETS[0].id)
  // One brief across presets, so the brand name and website carry over when you switch.
  const [brief, setBrief] = useStoredState<BriefData>('brief', EMPTY_BRIEF)
  const [setup, setSetup] = useState<SetupStatus | null>(null)
  const [checking, setChecking] = useState(false)
  const [setupError, setSetupError] = useState<string | null>(null)
  const [active, setActive] = useState<RunMeta | null>(null)
  // Whether the helper is running on this computer. From the hosted site it may not be.
  const [helper, setHelper] = useState<'checking' | 'online' | 'offline'>('checking')

  const preset = getPreset(presetId)

  const refreshSetup = useCallback(async (fresh: boolean) => {
    setChecking(true)
    try {
      setSetup(await api.setup(fresh))
      setSetupError(null)
    } catch (e) {
      setSetupError((e as Error).message)
    } finally {
      setChecking(false)
    }
  }, [])

  const refreshActive = useCallback(async () => {
    try {
      setActive((await api.runs()).active)
    } catch {
      // The header just won't show the running chip.
    }
  }, [])

  // Find the helper, then load the checks it has cached and any run that is going.
  // While it isn't running, look again every few seconds, so starting it is enough.
  useEffect(() => {
    let stopped = false
    let timer: number | undefined
    const look = () => {
      api.health().then(
        () => {
          if (stopped) return
          setHelper('online')
          api.setup(false).then(setSetup, (e: Error) => setSetupError(e.message))
          api.runs().then(
            (r) => setActive(r.active),
            () => undefined,
          )
        },
        () => {
          if (stopped) return
          setHelper('offline')
          timer = window.setTimeout(look, 4000)
        },
      )
    }
    look()
    return () => {
      stopped = true
      window.clearTimeout(timer)
    }
  }, [])

  // With no route, land on the brief when this computer is ready, else on Setup.
  useEffect(() => {
    if (route.name !== 'none') return
    if (helper === 'offline') window.location.replace('#/setup')
    else if (setup) window.location.replace(setup.ready && setup.figmaTeam ? '#/brief' : '#/setup')
  }, [route.name, setup, helper])

  const onStarted = (runId: string) => {
    void refreshActive()
    go(`/runs/${runId}`)
  }

  const runAgain = (saved: unknown) => {
    const s = saved as { presetId?: string; brief?: BriefData } | null
    if (s?.presetId) setPresetId(s.presetId)
    if (s?.brief) setBrief(s.brief)
    go('/brief')
  }

  const chip = (name: string, ok: boolean | undefined) => (
    <span className="chip">
      <span className={`chip-dot${ok === undefined ? '' : ok ? ' is-ok' : ' is-todo'}`} />
      {name}
      <span className="sr-only">{ok === undefined ? ' checking' : ok ? ' ready' : ' needs attention'}</span>
    </span>
  )

  const tab = (hash: string, label: string, current: boolean) => (
    <a href={hash} className={`nav-link${current ? ' is-current' : ''}`} aria-current={current ? 'page' : undefined}>
      {label}
    </a>
  )

  return (
    <div className="app">
      <a className="skip" href="#main">
        Skip to content
      </a>
      <header className="topbar">
        <a className="brand" href="#/brief" aria-label="Pitcher helper, go to the brief">
          <Logo />
          <span className="wordmark">Pitcher</span>
          <span className="tag">Helper</span>
        </a>
        <nav aria-label="Main" className="nav">
          {tab('#/setup', 'Setup', route.name === 'setup')}
          {tab('#/brief', 'Brief', route.name === 'brief')}
          {tab('#/runs', 'Runs', route.name === 'runs' || route.name === 'run')}
        </nav>
        <div className="chips" aria-label="Connections">
          {active && (
            <a className="chip chip--running" href={`#/runs/${active.id}`}>
              <span className="pulse-dot" />
              Running · {active.kind === 'test' ? 'test' : active.brandName || active.presetTitle}
            </a>
          )}
          {helper === 'offline' ? (
            chip('Helper not running', false)
          ) : (
            <>
              {chip('Claude', setup ? setup.claude.ok && setup.account.ok : undefined)}
              {chip('Chrome', setup?.chrome.ok)}
              {chip('Figma', setup?.figma.ok)}
            </>
          )}
        </div>
      </header>

      {setupError && helper === 'online' && (
        <div className="banner" role="alert">
          {setupError}
        </div>
      )}

      {(route.name === 'setup' || route.name === 'none') && (
        <Setup
          helper={helper}
          setup={setup}
          checking={checking}
          onRecheck={() => void refreshSetup(true)}
          onSetupChange={() => void refreshSetup(false)}
          onTestStarted={onStarted}
          runActive={!!active}
        />
      )}
      {route.name === 'brief' && (
        <Brief
          preset={preset}
          onSelectPreset={setPresetId}
          brief={brief}
          setBrief={setBrief}
          setup={setup}
          helperOnline={helper === 'online'}
          runActive={!!active}
          onStarted={onStarted}
        />
      )}
      {(route.name === 'runs' || route.name === 'run') && helper === 'offline' && <HelperNeeded />}
      {route.name === 'runs' && helper !== 'offline' && <RunsIndex />}
      {route.name === 'run' && helper !== 'offline' && (
        <RunView key={route.id} id={route.id} onRunEnded={() => void refreshActive()} onRunAgain={runAgain} />
      )}
    </div>
  )
}
