import type { LatLon } from './types.ts'

// Walking directions along real streets and paths. Three interchangeable services:
// two free community servers (no key, about one request a second each is polite)
// and OpenRouteService when VITE_ORS_KEY is set. If one is down the others cover.
const ORS_KEY: string | undefined = (import.meta as { env?: Record<string, string> }).env?.VITE_ORS_KEY

interface Provider {
  name: string
  route: (waypoints: LatLon[], signal?: AbortSignal) => Promise<LatLon[]>
  downUntil: number
  fails: number
}

async function getJson(url: string, init: RequestInit): Promise<any> {
  const res = await fetch(url, init)
  if (!res.ok) throw new Error('Routing server said ' + res.status)
  return res.json()
}

async function osrm(waypoints: LatLon[], signal?: AbortSignal): Promise<LatLon[]> {
  const coords = waypoints.map((p) => p[1].toFixed(6) + ',' + p[0].toFixed(6)).join(';')
  const j = await getJson(`https://routing.openstreetmap.de/routed-foot/route/v1/foot/${coords}?geometries=geojson&overview=full&continue_straight=false`, { signal })
  if (j.code !== 'Ok' || !j.routes?.[0]) throw new Error('No route found')
  return (j.routes[0].geometry.coordinates as [number, number][]).map(([lon, lat]) => [lat, lon])
}

/** Valhalla packs its line as a "polyline6" string. */
function decodePolyline6(str: string): LatLon[] {
  const out: LatLon[] = []
  let i = 0
  let lat = 0
  let lon = 0
  const next = () => {
    let result = 0
    let shift = 0
    let b: number
    do {
      b = str.charCodeAt(i++) - 63
      result |= (b & 0x1f) << shift
      shift += 5
    } while (b >= 0x20)
    return result & 1 ? ~(result >> 1) : result >> 1
  }
  while (i < str.length) {
    lat += next()
    lon += next()
    out.push([lat / 1e6, lon / 1e6])
  }
  return out
}

async function valhalla(waypoints: LatLon[], signal?: AbortSignal): Promise<LatLon[]> {
  const last = waypoints.length - 1
  const body = {
    locations: waypoints.map((p, i) => ({ lat: p[0], lon: p[1], type: i === 0 || i === last ? 'break' : 'through' })),
    costing: 'pedestrian',
    directions_type: 'none',
  }
  const j = await getJson('https://valhalla1.openstreetmap.de/route?json=' + encodeURIComponent(JSON.stringify(body)), { signal })
  const legs = j.trip?.legs as { shape: string }[] | undefined
  if (!legs?.length) throw new Error('No route found')
  return legs.flatMap((l) => decodePolyline6(l.shape))
}

async function ors(waypoints: LatLon[], signal?: AbortSignal): Promise<LatLon[]> {
  const j = await getJson('https://api.openrouteservice.org/v2/directions/foot-walking/geojson', {
    method: 'POST',
    signal,
    headers: { Authorization: ORS_KEY!, 'Content-Type': 'application/json' },
    body: JSON.stringify({ coordinates: waypoints.map((p) => [p[1], p[0]]), instructions: false }),
  })
  return (j.features[0].geometry.coordinates as number[][]).map((c) => [c[1], c[0]])
}

const providers: Provider[] = [
  ...(ORS_KEY ? [{ name: 'OpenRouteService', route: ors, downUntil: 0, fails: 0 }] : []),
  { name: 'Valhalla', route: valhalla, downUntil: 0, fails: 0 },
  { name: 'OSRM', route: osrm, downUntil: 0, fails: 0 },
]

/** How many requests to run side by side: one lane per service, so no server gets a burst. */
export const LANES = providers.length

/**
 * Walk through the waypoints in order and return the path.
 * `lane` picks which service to try first, so parallel requests spread across services.
 */
export async function routeVia(waypoints: LatLon[], lane = 0, signal?: AbortSignal): Promise<LatLon[]> {
  let lastError: unknown = new Error('No routing service available')
  for (let k = 0; k < providers.length; k++) {
    const p = providers[(lane + k) % providers.length]
    if (Date.now() < p.downUntil) continue
    try {
      const path = await p.route(waypoints, signal)
      p.fails = 0
      return path
    } catch (e) {
      if ((e as Error).name === 'AbortError') throw e
      lastError = e
      // "no route" is about the request, anything else is about the server: rest it for a minute
      if ((e as Error).message !== 'No route found' && ++p.fails >= 2) p.downUntil = Date.now() + 60_000
    }
  }
  throw lastError
}
