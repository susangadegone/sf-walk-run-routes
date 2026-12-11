import type { LatLon } from './types.ts'

/** Look up a San Francisco address or place name with OpenStreetMap's free search (Nominatim). */
export async function findAddress(q: string): Promise<{ at: LatLon; label: string } | null> {
  const url =
    'https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&bounded=1' +
    '&viewbox=-122.52,37.82,-122.35,37.70&q=' + encodeURIComponent(q)
  const res = await fetch(url, { headers: { Accept: 'application/json' } })
  if (!res.ok) throw new Error('search failed')
  const [hit] = (await res.json()) as { lat: string; lon: string; display_name: string }[]
  if (!hit) return null
  return { at: [+hit.lat, +hit.lon], label: hit.display_name.split(',').slice(0, 2).join(',') }
}
