import { neighborhoodOf } from './describe.ts'
import type { LatLon } from './types.ts'

export interface Place {
  label: string
  at: LatLon
}

interface PhotonFeature {
  geometry: { coordinates: [number, number] }
  properties: { name?: string; housenumber?: string; street?: string; district?: string; locality?: string; osm_value?: string }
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
  const res = await fetch(url, { signal })
  if (!res.ok) throw new Error('search failed')
  const { features } = (await res.json()) as { features: PhotonFeature[] }
  const seen = new Set<string>()
  const out: Place[] = []
  for (const f of features) {
    if (NOISE.has(f.properties.osm_value ?? '')) continue
    const at: LatLon = [f.geometry.coordinates[1], f.geometry.coordinates[0]]
    const label = labelOf(f.properties, at)
    if (seen.has(label)) continue
    seen.add(label)
    out.push({ label, at })
  }
  const top = out.slice(0, 5)
  cache.set(k, top)
  return top
}

/**
 * One full lookup when you press Go, from OpenStreetMap's own search (Nominatim).
 * Better than Photon at cross streets like "24th and Church". Not used while typing:
 * Nominatim's rules don't allow search-as-you-type.
 */
export async function lookup(q: string): Promise<Place | null> {
  const url =
    'https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&bounded=1&addressdetails=1' +
    '&viewbox=-122.52,37.82,-122.35,37.70&q=' + encodeURIComponent(q)
  const res = await fetch(url, { headers: { Accept: 'application/json' } })
  if (!res.ok) throw new Error('search failed')
  const [h] = (await res.json()) as { lat: string; lon: string; name?: string; display_name: string; address?: Record<string, string> }[]
  if (!h) return null
  const a = h.address ?? {}
  const main = h.name || [a.house_number, a.road].filter(Boolean).join(' ') || h.display_name.split(',')[0]
  const at: LatLon = [+h.lat, +h.lon]
  const area = neighborhoodOf(at)
  return { label: area !== main ? main + ', ' + area : main, at }
}
