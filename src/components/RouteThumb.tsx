import type { LatLon } from '../lib/types.ts'

/** Small drawing of a route's shape, no map tiles needed. */
export function RouteThumb({ path, stairs = [], size = 96 }: { path: LatLon[]; stairs?: LatLon[]; size?: number }) {
  const lats = path.map((p) => p[0])
  const lons = path.map((p) => p[1])
  const minLat = Math.min(...lats)
  const maxLat = Math.max(...lats)
  const minLon = Math.min(...lons)
  const maxLon = Math.max(...lons)
  const kx = Math.cos((minLat * Math.PI) / 180)
  const w = Math.max(1e-6, (maxLon - minLon) * kx)
  const h = Math.max(1e-6, maxLat - minLat)
  const pad = 12
  const s = (100 - pad * 2) / Math.max(w, h)
  const x = (lon: number) => pad + ((lon - minLon) * kx * s) + (100 - pad * 2 - w * s) / 2
  const y = (lat: number) => pad + ((maxLat - lat) * s) + (100 - pad * 2 - h * s) / 2
  const d = path.map((p, i) => (i ? 'L' : 'M') + x(p[1]).toFixed(1) + ' ' + y(p[0]).toFixed(1)).join('')
  return (
    <svg className="thumb" width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
      <rect width="100" height="100" rx="14" className="thumb-bg" />
      <path d={d} className="thumb-line" />
      {stairs.map((p, i) => (
        <circle key={i} cx={x(p[1])} cy={y(p[0])} r="4" className="thumb-stair" />
      ))}
      <circle cx={x(path[0][1])} cy={y(path[0][0])} r="5" className="thumb-start" />
    </svg>
  )
}
