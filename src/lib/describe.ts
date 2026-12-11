import { FAMOUS_STAIRS, NEIGHBORHOODS } from '../data/sfSpots.ts'
import { bearing, dist, FT_PER_M, M_PER_MI } from './geo.ts'
import type { LatLon, Prefs, Route } from './types.ts'

export function neighborhoodOf(p: LatLon): string {
  let best = NEIGHBORHOODS[0]
  let bd = Infinity
  for (const n of NEIGHBORHOODS) {
    const d = dist(p, n.pos)
    if (d < bd) {
      bd = d
      best = n
    }
  }
  return best.name
}

const WELL_KNOWN = new Set([...FAMOUS_STAIRS.map((f) => f.name), 'Vulcan Stairway', 'Filbert Steps', 'Greenwich Steps'])
const OCEAN = ['Ocean Beach', 'Lands End', 'Sutro Baths', 'Baker Beach', 'Sutro Heights']
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many.replace('#', String(n)))

type Core = Omit<Route, 'name' | 'summary' | 'difficulty' | 'minutes' | 'tags' | 'match'>

/** Trail-guide details for a route: name, one-line summary, difficulty, time and tags. */
export function describe(r: Core, prefs: Prefs, hasHistory: boolean): Pick<Route, 'name' | 'summary' | 'difficulty' | 'minutes' | 'tags'> {
  const miles = r.distanceM / M_PER_MI
  const gainFt = r.gainM * FT_PER_M

  const minutes = Math.round(prefs.mode === 'walk' ? miles * 20 + gainFt / 60 : miles * 10.5 + gainFt / 90)

  const effort = miles + gainFt / 250 + r.climbs.length * 0.5 + r.stairs.length * 0.3
  const [easy, hard] = prefs.mode === 'walk' ? [4, 7] : [3.5, 6]
  const difficulty = effort < easy ? 'Easy' : effort < hard ? 'Moderate' : 'Hard'

  // name: the two most interesting things on the route
  const namedStair = [...r.stairs].filter((s) => s.name !== 'Stairway' && s.lengthM >= 35).sort((a, b) => Number(WELL_KNOWN.has(b.name)) - Number(WELL_KNOWN.has(a.name)) || b.lengthM - a.lengthM)[0]
  const hill = r.landmarks.find((l) => l.kind === 'hill')
  const water = r.landmarks.find((l) => l.kind === 'water')
  const park = r.landmarks.find((l) => l.kind === 'park')
  const sight = r.landmarks.find((l) => l.kind === 'view' || l.kind === 'sight')
  const features = [namedStair?.name, hill?.name, water?.name, sight?.name, park?.name].filter(Boolean) as string[]
  let far = r.pts[0]
  let farD = 0
  for (const p of r.pts) {
    const d = dist(r.start, [p.lat, p.lon])
    if (d > farD) {
      farD = d
      far = p
    }
  }
  const farHood = neighborhoodOf([far.lat, far.lon])
  let name: string
  if (features.length >= 2) name = `${features[0]} and ${features[1]} ${features[0] === hill?.name ? 'Climb' : 'Loop'}`
  else if (features.length === 1) name = `${features[0]} ${features[0] === hill?.name ? 'Climb' : 'Loop'}`
  else if (r.stairs.length >= 2) name = `${farHood} Stair Hunt`
  else if (farHood !== neighborhoodOf(r.start)) name = `${farHood} Wander`
  else name = `${farHood} ${compass(bearing(r.start, [far.lat, far.lon]))} Side Streets`
  if (name.length > 44 && features.length >= 2) name = `${features[0]} Loop`
  if (isOneWay(r)) name = name.replace(/ Loop$/, ' Walk')

  const terrain = r.flatShare >= 0.68 ? 'Mostly flat' : r.flatShare >= 0.45 ? 'Rolling' : 'Hilly'
  const bits: string[] = []
  if (r.stairs.length) bits.push(plural(r.stairs.length, '1 stairway', '# stairways'))
  if (r.climbs.length) bits.push(plural(r.climbs.length, '1 steep climb', '# steep climbs'))
  let summary = terrain + (bits.length ? ' with ' + bits.join(' and ') : r.flatShare >= 0.68 ? ', easy on the legs' : '')
  const through = [...new Set(r.landmarks.map((l) => l.name))].filter((n) => !name.includes(n)).slice(0, 2)
  summary += through.length ? `. Passes ${through.join(' and ')}.` : '.'

  const tags: string[] = []
  if (hasHistory && r.novelty >= 0.85) tags.push('New to you')
  if (r.stairs.length >= 3) tags.push('Lots of stairs')
  else if (r.stairs.length) tags.push('Stairs')
  if (r.climbs.length >= 3) tags.push('Big hills')
  else if (r.climbs.length) tags.push('Steep climb')
  if (r.flatShare >= 0.68) tags.push('Mostly flat')
  if (r.landmarks.some((l) => OCEAN.includes(l.name))) tags.push('Ocean')
  else if (water) tags.push('Waterfront')
  if (hill || sight) tags.push('Views')
  if (park) tags.push('Park')

  return { name, summary, difficulty, minutes, tags }
}

/** True when the route finishes somewhere other than where it started. */
export const isOneWay = (r: Pick<Route, 'start' | 'end'>) => !!r.end && dist(r.start, r.end) > 150

export function compass(deg: number): string {
  return ['North', 'Northeast', 'East', 'Southeast', 'South', 'Southwest', 'West', 'Northwest'][Math.round(deg / 45) % 8]
}

export const fmtMiles = (m: number) => (m / M_PER_MI).toFixed(1) + ' mi'
export const fmtFeet = (m: number) => Math.round((m * FT_PER_M) / 5) * 5 + ' ft'
export const fmtTime = (min: number) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} hr` + (min % 60 ? ` ${min % 60} min` : ''))
