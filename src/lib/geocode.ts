import { neighborhoodOf } from './describe.ts'
import { dist } from './geo.ts'
import { FAMOUS_STAIRS, LANDMARKS, NEIGHBORHOODS } from '../data/sfSpots.ts'
import type { LatLon } from './types.ts'

export interface Place {
  label: string
  at: LatLon
  /** set when the place is a street: its name, so a walk can follow it for a stretch */
  street?: string
  /** points along that street, filled in once it's chosen as a place to go through */
  line?: LatLon[]
}

interface PhotonFeature {
  geometry: { coordinates: [number, number] }
  properties: { name?: string; housenumber?: string; street?: string; district?: string; locality?: string; osm_value?: string; osm_key?: string }
}

/** Short, readable name for a Photon result: "3801 24th Street, Noe Valley". */
function labelOf(p: PhotonFeature['properties'], at: LatLon): string {
  const street = p.street ? (p.housenumber ? p.housenumber + ' ' : '') + p.street : ''
  const main = p.name && p.name !== p.street ? p.name : street || p.name || 'Unnamed spot'
  const area = neighborhoodOf(at)
  return area && area !== main ? main + ', ' + area : main
}

/**
 * Address and place suggestions inside San Francisco, from Photon
 * (Komoot's free OpenStreetMap search, which allows search-as-you-type).
 */
const cache = new Map<string, Place[]>()
const NOISE = new Set(['taxi', 'platform', 'stop_position'])

export async function suggest(q: string, signal?: AbortSignal): Promise<Place[]> {
  const k = q.toLowerCase()
  const hit = cache.get(k)
  if (hit) return hit
  const url =
    'https://photon.komoot.io/api/?limit=6&lang=en&bbox=-122.52,37.70,-122.35,37.82&q=' + encodeURIComponent(q)
  // Photon's free server sometimes hangs for seconds before failing: give each try 2 s, and try twice
  const once = async () => {
    const c = new AbortController()
    const stop = () => c.abort()
    signal?.addEventListener('abort', stop)
    const t = setTimeout(stop, 2000)
    try {
      return await fetch(url, { signal: c.signal })
    } catch (e) {
      if (signal?.aborted) throw e
      return null
    } finally {
      clearTimeout(t)
      signal?.removeEventListener('abort', stop)
    }
  }
  const res = (await once()) ?? (await once())
  if (!res?.ok) throw new Error('search failed')
  const { features } = (await res.json()) as { features: PhotonFeature[] }
  const seen = new Set<string>()
  const out: Place[] = []
  for (const f of features) {
    if (NOISE.has(f.properties.osm_value ?? '')) continue
    const at: LatLon = [f.geometry.coordinates[1], f.geometry.coordinates[0]]
    const label = labelOf(f.properties, at)
    if (seen.has(label)) continue
    seen.add(label)
    const street = f.properties.osm_key === 'highway' && f.properties.name ? f.properties.name : undefined
    out.push({ label, at, ...(street && { street }) })
  }
  const top = out.slice(0, 5)
  cache.set(k, top)
  return top
}

const STREETY = /\b(street|st|avenue|ave|boulevard|blvd|way|drive|road|the embarcadero|great highway)$/i

/** Places the app already knows (parks, hills, sights, famous stairs, neighborhoods): instant, no network. */
const KNOWN: Place[] = (() => {
  const out: Place[] = []
  const seen = new Set<string>()
  const add = (name: string, at: LatLon) => {
    if (seen.has(name)) return
    seen.add(name)
    const area = neighborhoodOf(at)
    out.push({ label: area !== name ? name + ', ' + area : name, at, ...(STREETY.test(name) && { street: name }) })
  }
  for (const l of LANDMARKS) add(l.name, l.pos)
  for (const s of FAMOUS_STAIRS) add(s.name, s.pos)
  for (const n of NEIGHBORHOODS) add(n.name, n.pos)
  return out
})()

export function knownPlaces(q: string, limit = 3): Place[] {
  const k = q.trim().toLowerCase().replace(/^the /, '')
  if (k.length < 2) return []
  const name = (p: Place) => p.label.split(',')[0].toLowerCase().replace(/^the /, '')
  return KNOWN.filter((p) => name(p).includes(k))
    .sort((a, b) => Number(name(b).startsWith(k)) - Number(name(a).startsWith(k)))
    .slice(0, limit)
}

/**
 * One full lookup when you press Go, from OpenStreetMap's own search (Nominatim).
 * Better than Photon at cross streets like "24th and Church". Not used while typing:
 * Nominatim's rules don't allow search-as-you-type.
 */
interface NomHit {
  lat: string
  lon: string
  name?: string
  category?: string
  type?: string
  display_name: string
  address?: Record<string, string>
  geojson?: { type: string; coordinates: any }
}

const NOM = 'https://nominatim.openstreetmap.org/search?format=jsonv2&bounded=1&viewbox=-122.52,37.82,-122.35,37.70'

/**
 * `preferStreet`: for a place to go through, "embarcadero" should mean the street
 * along the water, not the train station named after it.
 */
export async function lookup(q: string, preferStreet = false): Promise<Place | null> {
  const search = async (text: string) => {
    const res = await fetch(NOM + '&addressdetails=1&limit=' + (preferStreet ? 10 : 1) + '&q=' + encodeURIComponent(text), { headers: { Accept: 'application/json' } })
    if (!res.ok) throw new Error('search failed')
    return (await res.json()) as NomHit[]
  }
  const want = q.toLowerCase().replace(/^the /, '')
  // a street you can walk on (not a freeway) whose name matches what was typed
  const isRoad = (x: NomHit) => x.category === 'highway' && !/^motorway|^trunk/.test(x.type ?? '') && !!x.name?.toLowerCase().includes(want)
  const hits = await search(q)
  let road = preferStreet ? hits.find(isRoad) : undefined
  if (preferStreet && !road && !/^the /i.test(q)) {
    // "embarcadero" finds the station; "the embarcadero" finds the street. Nominatim asks for a second between calls.
    await new Promise((r) => setTimeout(r, 1000))
    road = (await search('The ' + q)).find(isRoad)
  }
  const h = road ?? hits[0]
  if (!h) return null
  const a = h.address ?? {}
  const street = [a.house_number, a.road].filter(Boolean).join(' ')
  // typed a street address: show it as an address, not the business that happens to be there
  const main = (/^\d/.test(q.trim()) && a.house_number ? street : h.name || street) || h.display_name.split(',')[0]
  const at: LatLon = [+h.lat, +h.lon]
  const area = neighborhoodOf(at)
  return { label: area !== main ? main + ', ' + area : main, at, ...(road?.name && { street: road.name }) }
}

/** Points along every piece of a named street in the city (OpenStreetMap stores long streets in many pieces). */
export async function streetLine(name: string): Promise<LatLon[]> {
  const res = await fetch(NOM + '&limit=40&polygon_geojson=1&polygon_threshold=0.0002&q=' + encodeURIComponent(name), { headers: { Accept: 'application/json' } })
  if (!res.ok) throw new Error('search failed')
  const pts: LatLon[] = []
  for (const h of (await res.json()) as NomHit[]) {
    if (h.category !== 'highway' || h.name !== name || !h.geojson) continue
    const g = h.geojson
    const lines: [number, number][][] = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : []
    for (const l of lines)
      for (let i = 0; i < l.length; i++) {
        const b: LatLon = [l[i][1], l[i][0]]
        if (i) {
          // fill in a point every 30 m, so a walk can tell when it's on the street
          const a: LatLon = [l[i - 1][1], l[i - 1][0]]
          const n = Math.floor(dist(a, b) / 30)
          for (let k = 1; k < n; k++) pts.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n])
        }
        pts.push(b)
      }
  }
  return pts
}
