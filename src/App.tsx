import { useEffect, useMemo, useRef, useState } from 'react'
import { PrefsPanel } from './components/PrefsPanel.tsx'
import { RouteCard } from './components/RouteCard.tsx'
import { RouteDetail } from './components/RouteDetail.tsx'
import { Walks } from './components/Walks.tsx'
import { inSF, loadGrid } from './lib/elevation.ts'
import { finish, generate, rank, tripMinimumM, type Trip } from './lib/generate.ts'
import { historyIndex, loadDone, loadPrefs, loadSaved, loadRecentStarts, loadStart, loadStartLabel, loadTrip, saveTrip, savePrefs, saveRecentStarts, saveStart, saveStartLabel, storeDone, storeSaved, toSaved } from './lib/history.ts'
import { analyze } from './lib/stats.ts'
import { streetLine, type Place } from './lib/geocode.ts'
import type { LatLon, Prefs, Route, SavedRoute } from './lib/types.ts'

type Sort = 'match' | 'short' | 'climb' | 'stairs' | 'new'
const SORTS: { id: Sort; label: string }[] = [
  { id: 'match', label: 'Best match' },
  { id: 'short', label: 'Shortest' },
  { id: 'climb', label: 'Most climbing' },
  { id: 'stairs', label: 'Most stairs' },
  { id: 'new', label: 'Most new' },
]

export default function App() {
  const [tab, setTab] = useState<'explore' | 'walks'>('explore')
  const [view, setView] = useState<'prefs' | 'results' | 'detail'>('prefs')
  const [prefs, setPrefs] = useState<Prefs>(loadPrefs)
  const [start, setStart] = useState<LatLon>(loadStart)
  const [startLabel, setStartLabel] = useState<string | null>(loadStartLabel)
  const [recent, setRecent] = useState<Place[]>(loadRecentStarts)
  const [trip, setTrip] = useState(loadTrip)
  const [routes, setRoutes] = useState<Route[]>([])
  const [selected, setSelected] = useState<Route | null>(null)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [offline, setOffline] = useState(false)
  const [locating, setLocating] = useState(false)
  const [sort, setSort] = useState<Sort>('match')
  const [done, setDone] = useState<SavedRoute[]>(loadDone)
  const [saved, setSaved] = useState<SavedRoute[]>(loadSaved)
  const shuffle = useRef(0)
  const history = useMemo(() => historyIndex(done), [done])
  const hasHistory = done.length > 0

  useEffect(() => savePrefs(prefs), [prefs])
  useEffect(() => saveStart(start), [start])
  useEffect(() => saveStartLabel(startLabel), [startLabel])
  useEffect(() => saveRecentStarts(recent), [recent])
  useEffect(() => saveTrip(trip), [trip])
  useEffect(() => storeDone(done), [done])
  useEffect(() => storeSaved(saved), [saved])
  useEffect(() => {
    loadGrid().catch(() => setError('The elevation map did not load. Refresh to try again.'))
  }, [])

  const moveStart = (p: LatLon, label: string | null = null) => {
    if (!inSF(p[0], p[1])) {
      setNotice('Detour only knows San Francisco for now, so the start stayed where it was.')
      return false
    }
    setNotice(null)
    setStart(p)
    setStartLabel(label)
    return true
  }

  const remember = (p: Place) => setRecent((r) => [p, ...r.filter((x) => x.label !== p.label)].slice(0, 6))
  // a street to go through: fetch where it runs so the walk can follow it for a stretch
  const changeTrip = async (t: typeof trip) => {
    setTrip(t)
    const v = t.through
    if (v?.street && !v.line) {
      const line = await streetLine(v.street).catch(() => [])
      if (line.length > 1) setTrip((cur) => (cur.through?.label === v.label ? { ...cur, through: { ...v, line } } : cur))
    }
  }
  const pickAddress = (p: Place) => {
    if (moveStart(p.at, p.label)) remember(p)
  }
  const route: Trip = {
    through: trip.through ? [trip.through.line?.length ? trip.through.line : [trip.through.at]] : [],
    end: trip.finish === 'else' && trip.end ? trip.end.at : null,
  }
  const minM = route.through.length || route.end ? tripMinimumM(start, route) : 0

  const locate = () => {
    if (!navigator.geolocation) return setNotice('This browser will not share a location. Tap the map instead.')
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false)
        moveStart([pos.coords.latitude, pos.coords.longitude], 'your location')
      },
      () => {
        setLocating(false)
        setNotice('Could not get your location. Tap the map to set a start instead.')
      },
      { enableHighAccuracy: true, timeout: 8000 },
    )
  }

  const find = async (again = false, from: LatLon = start) => {
    if (again) shuffle.current++
    setBusy(true)
    setError(null)
    setProgress(0)
    setSort('match')
    setView('results')
    try {
      await loadGrid()
      let found: Route[]
      try {
        found = await generate(from, prefs, history, shuffle.current, (d, t) => setProgress(d / t), undefined, route)
        setOffline(false)
      } catch {
        // live routing is down or the wifi is: fall back to routes stored in the app
        const { DEMO_ROUTES } = await import('./data/demoRoutes.ts')
        found = rank(DEMO_ROUTES.map((d, i) => finish({ ...analyze(d.path), id: 'demo-' + i, start: d.path[0], source: 'demo' }, prefs, history)))
        setOffline(true)
      }
      setRoutes(found)
      if (!found.length) setError('Nothing fit that. Try a different distance or loosen the terrain settings.')
    } catch (e) {
      setRoutes([])
      setError((e as Error).message || 'Something went wrong making routes.')
    } finally {
      setBusy(false)
    }
  }

  // re-score what is on screen when history changes, so "new to you" stays honest
  useEffect(() => {
    setRoutes((rs) => rs.map((r) => finish(r, prefs, history)))
    setSelected((s) => (s ? finish(s, prefs, history) : s))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [history])

  const sorted = useMemo(() => {
    const by: Record<Sort, (a: Route, b: Route) => number> = {
      match: (a, b) => b.match - a.match,
      short: (a, b) => a.distanceM - b.distanceM,
      climb: (a, b) => b.gainM - a.gainM,
      stairs: (a, b) => b.stairs.length - a.stairs.length || b.match - a.match,
      new: (a, b) => b.novelty - a.novelty,
    }
    return [...routes].sort(by[sort])
  }, [routes, sort])

  const toggle = (list: SavedRoute[], set: (l: SavedRoute[]) => void, r: Route) =>
    set(list.some((x) => x.id === r.id) ? list.filter((x) => x.id !== r.id) : [toSaved(r, prefs.mode), ...list])

  return (
    <div className="app">
      <main>
        {tab === 'walks' && (
          <Walks done={done} saved={saved} onRemoveDone={(id) => setDone(done.filter((r) => r.id !== id))} onRemoveSaved={(id) => setSaved(saved.filter((r) => r.id !== id))} />
        )}

        {tab === 'explore' && view === 'prefs' && (
          <PrefsPanel prefs={prefs} start={start} busy={busy} locating={locating} notice={notice} startLabel={startLabel} recent={recent} onAddress={pickAddress} trip={trip} onTrip={changeTrip} onRemember={remember} minM={minM} onPrefs={setPrefs} onStart={(p) => moveStart(p)} onLocate={locate} onGo={() => find()} />
        )}

        {tab === 'explore' && view === 'results' && (
          <div className="page">
            <div className="results-head">
              <button className="link" onClick={() => setView('prefs')}>‹ Change settings</button>
              <button className="link" onClick={() => find(true)} disabled={busy}>Shuffle</button>
            </div>
            <h1>{busy ? 'Scouting routes…' : `${routes.length} ${prefs.mode === 'run' ? 'runs' : 'walks'} for you`}</h1>
            <p className="sub">
              {startLabel && <>From {startLabel.split(',')[0]} · </>}
              {trip.through && <>through {trip.through.label.split(',')[0]} · </>}
              {route.end ? <>to {trip.end!.label.split(',')[0]} · </> : trip.through ? <>back to start · </> : null}
              About {prefs.miles.toFixed(1)} mi · stairs: {prefs.stairs} · steep hills: {prefs.climbs === 'some' ? 'one or two' : prefs.climbs}
            </p>
            {busy && (
              <div className="loading">
                <div className="bar"><i style={{ width: Math.max(6, progress * 100) + '%' }} /></div>
                <p className="fine">Trying loops in every direction, then checking each one for hills and stairs.</p>
              </div>
            )}
            {offline && !busy && <p className="notice">Live routing was not reachable, so these are sample routes stored in the app.</p>}
            {error && !busy && <p className="notice">{error}</p>}
            {!busy && routes.length > 0 && (
              <>
                <div className="chips">
                  {SORTS.filter((s) => s.id !== 'new' || hasHistory).map((s) => (
                    <button key={s.id} className={'chip' + (sort === s.id ? ' on' : '')} onClick={() => setSort(s.id)}>{s.label}</button>
                  ))}
                </div>
                {sorted.map((r) => (
                  <RouteCard key={r.id} route={r} hasHistory={hasHistory} onOpen={() => { setSelected(r); setView('detail') }} />
                ))}
              </>
            )}
          </div>
        )}

        {tab === 'explore' && view === 'detail' && selected && (
          <RouteDetail
            route={selected}
            hasHistory={hasHistory}
            isDone={done.some((r) => r.id === selected.id)}
            isSaved={saved.some((r) => r.id === selected.id)}
            onBack={() => setView('results')}
            onDone={() => toggle(done, setDone, selected)}
            onSave={() => toggle(saved, setSaved, selected)}
          />
        )}
      </main>

      <nav className="tabs">
        <button className={tab === 'explore' ? 'on' : ''} onClick={() => setTab('explore')}>Explore</button>
        <button className={tab === 'walks' ? 'on' : ''} onClick={() => setTab('walks')}>Your walks{done.length ? ` (${done.length})` : ''}</button>
      </nav>
    </div>
  )
}
