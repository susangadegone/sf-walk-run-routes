import { LANDMARKS } from '../data/sfSpots.ts'
import { SF_STAIRS, type StairWay } from '../data/sfStairs.ts'
import { describe } from './describe.ts'
import { onLand } from './elevation.ts'
import { bearing, dist, M_PER_MI, offset, PointIndex } from './geo.ts'
import { novelty } from './history.ts'
import { LANES, routeVia } from './router.ts'
import { matchScore } from './score.ts'
import { analyze } from './stats.ts'
import type { LatLon, Prefs, Route } from './types.ts'

/** Streets wander: a loop drawn on the map comes out about this much longer once it follows real streets. */
const DETOUR = 1.38

interface Plan {
  kind: 'loop' | 'stairs' | 'hill'
  waypoints: LatLon[]
  /** how to stretch or shrink the plan if the routed distance misses the target */
  rescale?: (factor: number) => LatLon[] | null
}

const mid = (s: StairWay) => s.p[Math.floor(s.p.length / 2)]

/** Pull a corner back toward the start until it sits on land (keeps loops out of the ocean and bay). */
function landward(start: LatLon, p: LatLon): LatLon | null {
  for (const f of [1, 0.8, 0.6, 0.45]) {
    const q: LatLon = [start[0] + (p[0] - start[0]) * f, start[1] + (p[1] - start[1]) * f]
    if (onLand(q[0], q[1])) return q
  }
  return null
}

function loopPlan(start: LatLon, targetM: number, heading: number, clockwise: boolean): Plan | null {
  const build = (scale: number): LatLon[] | null => {
    const r = (targetM * scale) / (DETOUR * 2 * Math.PI)
    const center = offset(start, r, heading)
    const a = landward(start, offset(center, r, heading + 60))
    const b = landward(start, offset(center, r, heading - 60))
    if (!a || !b) return null
    return clockwise ? [start, b, a, start] : [start, a, b, start]
  }
  const waypoints = build(1)
  return waypoints ? { kind: 'loop', waypoints, rescale: build } : null
}

/** Go out to a place, swing wide on the way home so it is a loop and not an out-and-back. */
function viaPlan(kind: Plan['kind'], start: LatLon, targetM: number, through: LatLon[], side: 1 | -1): Plan {
  const anchor = through[through.length - 1]
  const out = dist(start, through[0]) + through.slice(1).reduce((s, p, i) => s + dist(through[i], p), 0)
  const home = dist(anchor, start)
  const build = (scale: number): LatLon[] | null => {
    // straight-line budget left after going out and back; spend it on a detour corner
    const spare = (targetM * scale) / DETOUR - out - home
    if (spare < 150) return [start, ...through, start]
    const corner = landward(start, offset(start, Math.max(250, home * 0.75 + spare * 0.35), bearing(start, anchor) + side * 62))
    return corner ? [start, ...through, corner, start] : [start, ...through, start]
  }
  return { kind, waypoints: build(1)!, rescale: build }
}

function pickSpread<T>(items: T[], pos: (t: T) => LatLon, count: number, minApartM: number): T[] {
  const out: T[] = []
  for (const it of items) {
    if (out.every((o) => dist(pos(o), pos(it)) > minApartM)) out.push(it)
    if (out.length === count) break
  }
  return out
}

function buildPlans(start: LatLon, prefs: Prefs, shuffle: number): Plan[] {
  const targetM = prefs.miles * M_PER_MI
  const plans: Plan[] = []
  const reachMin = targetM * 0.07
  const reachMax = targetM * 0.34

  // 1. plain loops fanned out in five directions
  for (let k = 0; k < 5; k++) {
    const p = loopPlan(start, targetM, (k * 72 + shuffle * 29) % 360, k % 2 === 0)
    if (p) plans.push(p)
  }

  // 2. loops that go find stairs
  if (prefs.stairs !== 'none') {
    const near = SF_STAIRS.filter((s) => s.l >= 35)
      .map((s) => ({ s, d: dist(start, mid(s)) }))
      .filter((x) => x.d >= reachMin && x.d <= reachMax)
      .sort((a, b) => b.s.l - a.s.l)
    const rotated = near.slice(shuffle % Math.max(1, Math.min(4, near.length))).concat(near.slice(0, shuffle % Math.max(1, Math.min(4, near.length))))
    const anchors = pickSpread(rotated, (x) => mid(x.s), prefs.stairs === 'lots' ? 3 : 2, 350)
    anchors.forEach(({ s }, i) => {
      const through: LatLon[] = []
      const addStair = (st: StairWay, from: LatLon) => {
        const a = st.p[0]
        const b = st.p[st.p.length - 1]
        if (dist(from, a) <= dist(from, b)) through.push(a, b)
        else through.push(b, a)
      }
      addStair(s, start)
      if (prefs.stairs === 'lots') {
        // chain up to two more stairways close to the first
        const extra = SF_STAIRS.filter((o) => o !== s && o.l >= 30 && dist(mid(o), mid(s)) > 80 && dist(mid(o), mid(s)) < 520)
          .sort((a, b) => b.l - a.l)
          .slice(0, 6)
        const chain = pickSpread(extra, mid, 2, 150)
        for (const o of chain) addStair(o, through[through.length - 1])
      }
      plans.push(viaPlan('stairs', start, targetM, through, i % 2 === 0 ? 1 : -1))
    })
  }

  // 3. loops that go climb a hill
  if (prefs.climbs !== 'none' || prefs.hilliness >= 0.6) {
    const hills = LANDMARKS.filter((l) => l.kind === 'hill')
      .map((l) => ({ l, d: dist(start, l.pos) }))
      .filter((x) => x.d >= reachMin && x.d <= reachMax)
      .sort((a, b) => a.d - b.d)
    const offsetBy = hills.length ? shuffle % hills.length : 0
    hills
      .slice(offsetBy)
      .concat(hills.slice(0, offsetBy))
      .slice(0, 2)
      .forEach(({ l }, i) => plans.push(viaPlan('hill', start, targetM, [l.pos], i % 2 === 0 ? -1 : 1)))
  }

  return plans
}

function pathLength(path: LatLon[]): number {
  let d = 0
  for (let i = 1; i < path.length; i++) d += dist(path[i - 1], path[i])
  return d
}

/**
 * The router walks to each corner point and doubles back if the corner sits mid-block.
 * Snip those little dead-end stubs out so a loop reads as a loop.
 */
function trimSpurs(path: LatLon[]): LatLon[] {
  const out = [...path]
  let c = 1
  while (c < out.length - 1) {
    let m = 0
    while (c - m - 1 >= 0 && c + m + 1 < out.length && dist(out[c - m - 1], out[c + m + 1]) < 4) m++
    if (m >= 1) {
      out.splice(c - m + 1, 2 * m)
      c = Math.max(1, c - m)
    } else c++
  }
  return out
}

async function runPlan(plan: Plan, targetM: number, lane: number, signal?: AbortSignal): Promise<LatLon[] | null> {
  try {
    // stair and hill plans keep their stubs: a dead-end staircase up to a view is the point
    const tidy = (p: LatLon[]) => (plan.kind === 'loop' ? trimSpurs(p) : p)
    let path = tidy(await routeVia(plan.waypoints, lane, signal))
    let scale = 1
    // one correction toward the requested distance, if it missed by much
    for (let pass = 0; pass < 1; pass++) {
      const ratio = pathLength(path) / targetM
      if (Math.abs(ratio - 1) <= 0.12 || !plan.rescale) break
      scale = scale / ratio
      const next = plan.rescale(Math.max(0.35, Math.min(2.5, scale)))
      if (!next) break
      const retry = tidy(await routeVia(next, lane, signal))
      if (Math.abs(pathLength(retry) / targetM - 1) < Math.abs(ratio - 1)) path = retry
      else break
    }
    return path
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e
    return null
  }
}

/** Share of b that runs along a (0 to 1). */
function overlap(a: Route, b: Route): number {
  const idx = new PointIndex()
  for (const p of a.pts) idx.add([p.lat, p.lon])
  let same = 0
  let total = 0
  for (let i = 0; i < b.pts.length; i += 4) {
    total++
    if (idx.nearest([b.pts[i].lat, b.pts[i].lon]) < 20) same++
  }
  return same / total
}

export function finish(core: Omit<Route, 'name' | 'summary' | 'difficulty' | 'minutes' | 'tags' | 'match' | 'novelty'>, prefs: Prefs, history: PointIndex): Route {
  const withNovelty = { ...core, novelty: novelty(core, history) }
  const hasHistory = history.size > 0
  return { ...withNovelty, ...describe(withNovelty, prefs, hasHistory), match: matchScore(withNovelty, prefs, hasHistory) }
}

/** Keep the best version of each distinct route and give repeats of a name a direction. */
export function rank(routes: Route[], limit = 5): Route[] {
  const sorted = [...routes].sort((a, b) => b.match - a.match)
  const kept: Route[] = []
  for (const r of sorted) {
    if (kept.every((k) => overlap(k, r) < 0.62)) kept.push(r)
    if (kept.length === limit) break
  }
  const seen = new Map<string, number>()
  for (const r of kept) {
    const n = (seen.get(r.name) ?? 0) + 1
    seen.set(r.name, n)
    if (n > 1) r.name = r.name.replace(/ (Loop|Climb|Wander|Side Streets|Stair Hunt)$/, '') + ` ${['', 'Long Way', 'Back Way', 'Scenic Way', 'Other Way'][Math.min(n - 1, 4)]}`
  }
  return kept
}

/**
 * Make fresh loops from `start` that fit the preferences.
 * `shuffle` changes which directions and stairways get tried, so asking again gives new options.
 */
export async function generate(
  start: LatLon,
  prefs: Prefs,
  history: PointIndex,
  shuffle = 0,
  onProgress?: (done: number, total: number) => void,
  signal?: AbortSignal,
): Promise<Route[]> {
  const targetM = prefs.miles * M_PER_MI
  const plans = buildPlans(start, prefs, shuffle)
  const paths: LatLon[][] = []
  let done = 0
  let next = 0
  const worker = async (lane: number) => {
    while (next < plans.length) {
      const plan = plans[next++]
      const path = await runPlan(plan, targetM, lane, signal)
      if (path && path.length > 3) paths.push(path)
      onProgress?.(++done, plans.length)
    }
  }
  await Promise.all(Array.from({ length: LANES }, (_, lane) => worker(lane)))
  if (!paths.length) throw new Error('No routes came back from the routing server')
  const routes = paths.map((path, i) => finish({ ...analyze(path), id: `${Date.now().toString(36)}-${i}`, start, source: 'live' }, prefs, history))
  return rank(routes.filter((r) => Math.abs(r.distanceM / targetM - 1) < 0.35))
}
