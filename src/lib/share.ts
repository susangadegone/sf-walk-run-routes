import type { Route } from './types.ts'

/** Google Maps walking directions that follow the loop (Maps allows 9 stops in between). */
export function mapsUrl(r: Route): string {
  const n = r.pts.length
  const stops: string[] = []
  for (let i = 1; i <= 9; i++) {
    const p = r.pts[Math.floor((i * n) / 10)]
    stops.push(p.lat.toFixed(5) + ',' + p.lon.toFixed(5))
  }
  const s = r.start[0].toFixed(5) + ',' + r.start[1].toFixed(5)
  const end = r.end ?? r.start
  const e = end[0].toFixed(5) + ',' + end[1].toFixed(5)
  return `https://www.google.com/maps/dir/?api=1&travelmode=walking&origin=${s}&destination=${e}&waypoints=${encodeURIComponent(stops.join('|'))}`
}

/** GPX file for a watch or another running app. */
export function downloadGpx(r: Route) {
  const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;')
  const body = r.pts.map((p) => `<trkpt lat="${p.lat.toFixed(6)}" lon="${p.lon.toFixed(6)}"><ele>${p.ele.toFixed(1)}</ele></trkpt>`).join('')
  const gpx = `<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1" creator="Detour" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>${esc(r.name)}</name><trkseg>${body}</trkseg></trk></gpx>`
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([gpx], { type: 'application/gpx+xml' }))
  a.download = r.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase() + '.gpx'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}
