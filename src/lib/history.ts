import { DEFAULT_START } from '../data/sfSpots.ts'
import { FT_PER_M, M_PER_MI, PointIndex } from './geo.ts'
import type { Place } from './geocode.ts'
import type { LatLon, Prefs, Route, SavedRoute } from './types.ts'

const KEYS = { done: 'detour.done', saved: 'detour.saved', prefs: 'detour.prefs', start: 'detour.start', startLabel: 'detour.startLabel', recent: 'detour.recentStarts', trip: 'detour.trip' }

function read<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key)
    return v ? (JSON.parse(v) as T) : fallback
  } catch {
    return fallback
  }
}
function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // storage full or blocked: the app still works, it just forgets
  }
}

export const DEFAULT_PREFS: Prefs = { mode: 'walk', miles: 3, hilliness: 0.25, stairs: 'some', climbs: 'some', preferNew: true }

export const loadPrefs = () => ({ ...DEFAULT_PREFS, ...read<Partial<Prefs>>(KEYS.prefs, {}) })
export const savePrefs = (p: Prefs) => write(KEYS.prefs, p)
export const loadStart = () => read<LatLon>(KEYS.start, DEFAULT_START)
export const saveStart = (s: LatLon) => write(KEYS.start, s)
export const loadStartLabel = () => read<string | null>(KEYS.startLabel, null)
export const saveStartLabel = (s: string | null) => write(KEYS.startLabel, s)
export const loadRecentStarts = () => read<Place[]>(KEYS.recent, [])
export const saveRecentStarts = (r: Place[]) => write(KEYS.recent, r)
export interface TripChoice {
  through: Place | null
  finish: 'start' | 'else'
  end: Place | null
}
export const loadTrip = () => ({ through: null, finish: 'start', end: null, ...read<Partial<TripChoice>>(KEYS.trip, {}) }) as TripChoice
export const saveTrip = (t: TripChoice) => write(KEYS.trip, t)
export const loadDone = () => read<SavedRoute[]>(KEYS.done, [])
export const loadSaved = () => read<SavedRoute[]>(KEYS.saved, [])
export const storeDone = (l: SavedRoute[]) => write(KEYS.done, l)
export const storeSaved = (l: SavedRoute[]) => write(KEYS.saved, l)

/** Compact copy of a route for storage: one point every 30 m. */
export function toSaved(r: Route, mode: Prefs['mode']): SavedRoute {
  return {
    id: r.id,
    name: r.name,
    when: Date.now(),
    miles: r.distanceM / M_PER_MI,
    gainFt: r.gainM * FT_PER_M,
    difficulty: r.difficulty,
    mode,
    path: r.pts.filter((_, i) => i % 3 === 0).map((p) => [+p.lat.toFixed(5), +p.lon.toFixed(5)]),
  }
}

export function historyIndex(done: SavedRoute[]): PointIndex {
  const idx = new PointIndex()
  for (const r of done) for (const p of r.path) idx.add(p)
  return idx
}

/** Share of the route (0 to 1) on streets not covered by anything in history. */
export function novelty(r: Pick<Route, 'pts'>, idx: PointIndex): number {
  if (idx.size === 0) return 1
  let fresh = 0
  let total = 0
  for (let i = 0; i < r.pts.length; i += 2) {
    total++
    if (idx.nearest([r.pts[i].lat, r.pts[i].lon]) > 30) fresh++
  }
  return total ? fresh / total : 1
}
