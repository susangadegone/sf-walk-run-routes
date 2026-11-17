import { SF_STAIRS } from '../data/sfStairs.ts'
import { FAMOUS_STAIRS, LANDMARKS } from '../data/sfSpots.ts'
import { elevationAt } from './elevation.ts'
import { dist, PointIndex } from './geo.ts'
import type { Climb, Landmark, LatLon, Route, StairSection } from './types.ts'

const STEP = 10 // meters between profile points

function resample(path: LatLon[]): { lat: number; lon: number; d: number }[] {
  const out = [{ lat: path[0][0], lon: path[0][1], d: 0 }]
  let carried = 0
  let total = 0
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]
    const b = path[i]
    const seg = dist(a, b)
    if (seg === 0) continue
    let t = STEP - carried
    while (t <= seg) {
      const f = t / seg
      out.push({ lat: a[0] + (b[0] - a[0]) * f, lon: a[1] + (b[1] - a[1]) * f, d: total + t })
      t += STEP
    }
    carried = (carried + seg) % STEP
    total += seg
  }
  return out
}

function stairLabel(name: string | undefined, mid: LatLon): string {
  for (const f of FAMOUS_STAIRS) if (dist(f.pos, mid) < 90) return f.name
  if (!name) return 'Stairway'
  return /(steps|stairs|stairway|ladder)$/i.test(name) ? name : name + ' Steps'
}

/** Turn a raw path into a full profile: elevation, grades, climbs, stairs and landmarks. */
export function analyze(path: LatLon[]): Omit<Route, 'id' | 'name' | 'summary' | 'difficulty' | 'minutes' | 'tags' | 'novelty' | 'match' | 'source' | 'start'> {
  const base = resample(path)
  const n = base.length
  const raw = base.map((p) => elevationAt(p.lat, p.lon))
  // smooth over about 60 m so grid steps and bridges do not read as cliffs
  const ele = raw.map((_, i) => {
    let s = 0
    let c = 0
    for (let k = Math.max(0, i - 3); k <= Math.min(n - 1, i + 3); k++) {
      s += raw[k]
      c++
    }
    return s / c
  })
  const pts = base.map((p, i) => {
    const a = Math.max(0, i - 2)
    const b = Math.min(n - 1, i + 2)
    const run = base[b].d - base[a].d
    return { ...p, ele: ele[i], g: run > 0 ? (ele[b] - ele[a]) / run : 0 }
  })
  const distanceM = pts[n - 1].d

  // total climbing, ignoring wiggles under 1.5 m
  let gainM = 0
  let ref = ele[0]
  for (const e of ele) {
    if (e > ref + 1.5) {
      gainM += e - ref
      ref = e
    } else if (e < ref) ref = e
  }

  const flatShare = pts.filter((p) => Math.abs(p.g) < 0.03).length / n

  // steep climbs: uphill stretches averaging 8%+ for at least 80 m
  const climbs: Climb[] = []
  let i = 0
  while (i < n) {
    if (pts[i].g < 0.07) {
      i++
      continue
    }
    let j = i
    let gap = 0
    let end = i
    while (j < n && gap <= 3) {
      if (pts[j].g >= 0.07) {
        gap = 0
        end = j
      } else gap++
      j++
    }
    const lengthM = pts[end].d - pts[i].d
    const gain = pts[end].ele - pts[i].ele
    if (lengthM >= 80 && gain >= 8 && gain / lengthM >= 0.08) {
      climbs.push({ atM: pts[i].d, lengthM, gainM: gain, grade: gain / lengthM })
    }
    i = end + 1
  }

  // stairs: real stairways from OpenStreetMap that the route runs along
  const index = new PointIndex()
  for (const p of pts) index.add([p.lat, p.lon])
  const nearestIdx = (q: LatLon) => {
    let best = 0
    let bd = Infinity
    for (let k = 0; k < n; k++) {
      const d = Math.abs(pts[k].lat - q[0]) + Math.abs(pts[k].lon - q[1])
      if (d < bd) {
        bd = d
        best = k
      }
    }
    return best
  }
  const hits: StairSection[] = []
  for (const s of SF_STAIRS) {
    if (!s.n && s.l < 25) continue // a few park steps are not a stairway worth counting
    const mid = s.p[Math.floor(s.p.length / 2)]
    if (index.nearest(mid) > 14) continue
    if (index.nearest(s.p[0]) > 22 && index.nearest(s.p[s.p.length - 1]) > 22) continue
    const k = nearestIdx(mid)
    hits.push({ name: stairLabel(s.n, mid), atM: pts[k].d, lengthM: s.l, steps: s.sc, pos: mid })
  }
  hits.sort((a, b) => a.atM - b.atM)
  const stairs: StairSection[] = []
  for (const h of hits) {
    const last = stairs[stairs.length - 1]
    if (last && h.atM - last.atM < 90 && dist(h.pos, last.pos) < 120) {
      // pieces of the same staircase
      last.lengthM += h.lengthM
      if (h.steps) last.steps = (last.steps ?? 0) + h.steps
      if (last.name === 'Stairway') last.name = h.name
    } else stairs.push({ ...h })
  }

  // landmarks passed, first time each
  const landmarks: Landmark[] = []
  for (const lm of LANDMARKS) {
    const reach = lm.kind === 'park' || lm.kind === 'water' ? 260 : 170
    let best = -1
    let bd = reach
    for (let k = 0; k < n; k += 3) {
      const d = dist([pts[k].lat, pts[k].lon], lm.pos)
      if (d < bd) {
        bd = d
        best = k
      }
    }
    if (best >= 0 && !landmarks.some((x) => x.name === lm.name)) landmarks.push({ ...lm, atM: pts[best].d })
  }
  landmarks.sort((a, b) => (a.atM ?? 0) - (b.atM ?? 0))

  return { pts, distanceM, gainM, flatShare, stairs, climbs, landmarks }
}
