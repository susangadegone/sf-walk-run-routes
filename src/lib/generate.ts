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

/** Distance from p to the segment a-b, flat-earth approximation (fine across a city). */
function segDist(p: LatLon, a: LatLon, b: LatLon): number {
  const k = Math.cos(a[0] * (Math.PI / 180))
  const ax = a[1] * k, ay = a[0], bx = b[1] * k, by = b[0], px = p[1] * k, py = p[0]
  const dx = bx - ax, dy = by - ay
  const len2 = dx * dx + dy * dy
  const t = len2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0
  return dist(p, [ay + t * dy, (ax + t * dx) / k])
}

function straight(points: LatLon[]): number {
  return points.reduce((s, p, i) => (i ? s + dist(points[i - 1], p) : 0), 0)
}

/** A point on the planned route; `lock` means the leg to the next point follows a chosen street, so leave it alone. */
interface Node {
  p: LatLon
  lock?: boolean
}

const pts = (nodes: Node[]) => nodes.map((n) => n.p)

/** Nearest leg that isn't a locked street stretch. */
function freeLeg(nodes: Node[], p: LatLon): { leg: number; d: number } {
  let leg = 0
  let d = Infinity
  for (let i = 0; i < nodes.length - 1; i++) {
    if (nodes[i].lock) continue
    const x = segDist(p, nodes[i].p, nodes[i + 1].p)
    if (x < d) (d = x), (leg = i)
  }
  return { leg, d }
}

/** Put each stop into the free leg it sits closest to, so the route meets it on the way. */
function insertStops(spine: Node[], stops: LatLon[][]): Node[] {
  let out = [...spine]
  for (const stop of stops) {
    const { leg } = freeLeg(out, stop[0])
    out = [...out.slice(0, leg + 1), ...stop.map((p) => ({ p })), ...out.slice(leg + 1)]
  }
  return out
}

/**
 * Stretch a route to use up its distance budget: push out one corner off its longest free leg,
 * on the given side. The corner sits where the extra two sides add up to what's left over.
 */
function widen(nodes: Node[], budgetM: number, side: 1 | -1, rank = 0): LatLon[] | null {
  const points = pts(nodes)
  const spare = budgetM / DETOUR - straight(points)
  if (spare < 150) return points
  // free legs, longest first; `rank` picks which one swings out
  const legs = nodes.map((_, i) => i).filter((i) => i < nodes.length - 1 && !nodes[i].lock && dist(points[i], points[i + 1]) > 120)
  legs.sort((x, y) => dist(points[y], points[y + 1]) - dist(points[x], points[x + 1]))
  const leg = legs[rank]
  if (leg === undefined) return rank ? null : points
  const a = points[leg]
  const b = points[leg + 1]
  const half = dist(a, b) / 2
  const h = Math.sqrt(((spare + 2 * half) / 2) ** 2 - half ** 2)
  const midp: LatLon = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
  const corner = landward(midp, offset(midp, h, (half > 20 ? bearing(a, b) : 0) + side * 90))
  if (!corner) return null
  return [...points.slice(0, leg + 1), corner, ...points.slice(leg + 1)]
}

/**
 * Pick a stretch along a street: enter and leave it where that best fits the way
 * from `prev` to `next`, walking 400 m to 1.1 km along it.
 */
function stretch(line: LatLon[], prev: LatLon, next: LatLon): Node[] {
  let best: [LatLon, LatLon] | null = null
  let cost = Infinity
  // thin the street out so this stays quick
  const step = Math.max(1, Math.floor(line.length / 120))
  const cand = line.filter((_, i) => i % step === 0)
  for (const a of cand)
    for (const b of cand) {
      const len = dist(a, b)
      if (len < 400 || len > 1100) continue
      const c = dist(prev, a) + dist(b, next) - len * 0.2
      if (c < cost) (cost = c), (best = [a, b])
    }
  if (!best) {
    const near = [...line].sort((x, y) => dist(prev, x) - dist(prev, y))[0]
    return [{ p: near }]
  }
  return [{ p: best[0], lock: true }, { p: best[1] }]
}

/** The bare route: start, each place to go through (a stretch for a street), finish. */
function spineOf(start: LatLon, through: LatLon[][], end: LatLon): Node[] {
  const out: Node[] = [{ p: start }]
  through.forEach((stop, i) => {
    const prev = out[out.length - 1].p
    const next = through[i + 1]?.[0] ?? end
    out.push(...(stop.length > 1 ? stretch(stop, prev, next) : [{ p: stop[0] }]))
  })
  out.push({ p: end })
  return out
}

/**
 * Plans for a walk from start, through any places you named, to a finish
 * (the start again for a loop). Stairs and hills near the way get worked in
 * when the terrain settings ask for them, then the leftover distance is spent
 * on a side swing.
 */
function tripPlans(start: LatLon, through: LatLon[][], end: LatLon, targetM: number, prefs: Prefs, shuffle: number): Plan[] {
  const spine = spineOf(start, through, end)
  const spare = Math.max(0, targetM / DETOUR - straight(pts(spine)))
  // how far off the way a stairway or hill can be and still get worked in (a bit longer is fine)
  const reach = Math.max(spare / 2 + 250, 600)
  const plans: Plan[] = []
  const plan = (kind: Plan['kind'], stops: LatLon[][], side: 1 | -1, rank = 0) => {
    const base = insertStops(spine, stops)
    const build = (scale: number) => widen(base, targetM * scale, side, rank)
    const w = build(1)
    if (w) plans.push({ kind, waypoints: w, rescale: build })
  }
  const near = <T,>(items: T[], pos: (t: T) => LatLon) => items.map((t) => ({ t, d: freeLeg(spine, pos(t)).d })).filter((x) => x.d <= reach)

  // plain versions: swing out from each of the longest parts of the walk, on either side
  for (let rank = 0; rank < 2; rank++) {
    plan('loop', [], shuffle % 2 ? -1 : 1, rank)
    plan('loop', [], shuffle % 2 ? 1 : -1, rank)
  }

  if (prefs.stairs !== 'none') {
    const cands = near(SF_STAIRS.filter((st) => st.l >= 35), mid).sort((a, b) => b.t.l - a.t.l)
    const k = shuffle % Math.max(1, Math.min(4, cands.length))
    const picks = pickSpread(cands.slice(k).concat(cands.slice(0, k)), (x) => mid(x.t), prefs.stairs === 'lots' ? 3 : 2, 350)
    const ends = (st: StairWay): LatLon[] => [st.p[0], st.p[st.p.length - 1]]
    picks.forEach((x, i) => plan('stairs', [ends(x.t)], i % 2 ? -1 : 1))
    if (prefs.stairs === 'lots' && picks.length >= 2) plan('stairs', picks.map((x) => ends(x.t)), 1)
  }

  if (prefs.climbs !== 'none' || prefs.hilliness >= 0.6) {
    const hills = near(LANDMARKS.filter((l) => l.kind === 'hill'), (l) => l.pos).sort((a, b) => a.d - b.d)
    const k = hills.length ? shuffle % hills.length : 0
    hills.slice(k).concat(hills.slice(0, k)).slice(0, 2).forEach((x, i) => plan('hill', [[x.t.pos]], i % 2 ? 1 : -1))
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
export interface Trip {
  /** places to pass on the way, in order: one point, or points along a street to follow for a stretch */
  through: LatLon[][]
  /** where to finish; null means back at the start */
  end: LatLon | null
}

/** Shortest a walk through these points can be, as a share of the asked-for distance. */
export function tripMinimumM(start: LatLon, trip: Trip): number {
  return straight(pts(spineOf(start, trip.through, trip.end ?? start))) * DETOUR
}

export async function generate(
  start: LatLon,
  prefs: Prefs,
  history: PointIndex,
  shuffle = 0,
  onProgress?: (done: number, total: number) => void,
  signal?: AbortSignal,
  trip: Trip = { through: [], end: null },
): Promise<Route[]> {
  const custom = trip.through.length > 0 || trip.end !== null
  const end = trip.end ?? start
  // if the places named are further apart than the distance asked for, the walk has to be longer
  const targetM = Math.max(prefs.miles * M_PER_MI, custom ? tripMinimumM(start, trip) * 1.08 : 0)
  const plans = custom ? tripPlans(start, trip.through, end, targetM, prefs, shuffle) : buildPlans(start, prefs, shuffle)
  const fitPrefs = { ...prefs, miles: targetM / M_PER_MI }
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
  const routes = paths.map((path, i) => finish({ ...analyze(path), id: `${Date.now().toString(36)}-${i}`, start, end, source: 'live' }, fitPrefs, history))
  return rank(routes.filter((r) => Math.abs(r.distanceM / targetM - 1) < 0.35))
}
