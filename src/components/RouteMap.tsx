import L from 'leaflet'
import { useEffect, useRef } from 'react'
import { isOneWay } from '../lib/describe.ts'
import type { Route } from '../lib/types.ts'
import { gradeColor } from './gradeColor.ts'
import { startIcon, TILE_ATTR, TILE_OPTS, TILES } from './StartPicker.tsx'

const endIcon = L.divIcon({ className: '', html: '<div class="pin-end"></div>', iconSize: [22, 22], iconAnchor: [11, 11] })

const stairIcon = L.divIcon({
  className: '',
  html: '<div class="pin-stair"><svg viewBox="0 0 16 16" width="12" height="12"><path d="M1 14h4v-4h4V6h4V2h2" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg></div>',
  iconSize: [24, 24],
  iconAnchor: [12, 12],
})

/** The route on a real map: line colored by steepness, stairways pinned. */
export function RouteMap({ route }: { route: Route }) {
  const el = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const m = L.map(el.current!, { zoomControl: false })
    m.attributionControl.setPrefix(false)
    L.tileLayer(TILES, { ...TILE_OPTS, attribution: TILE_ATTR }).addTo(m)
    const pts = route.pts
    L.polyline(pts.map((p): [number, number] => [p.lat, p.lon]), { color: '#fff', weight: 9, opacity: 0.9 }).addTo(m)
    let from = 0
    for (let i = 1; i <= pts.length; i++) {
      if (i === pts.length || gradeColor(pts[i].g) !== gradeColor(pts[from].g)) {
        L.polyline(pts.slice(from, Math.min(pts.length, i + 1)).map((p): [number, number] => [p.lat, p.lon]), { color: gradeColor(pts[from].g), weight: 5, lineCap: 'round' }).addTo(m)
        from = i
      }
    }
    for (const s of route.stairs) L.marker(s.pos, { icon: stairIcon }).addTo(m).bindPopup(`<b>${s.name}</b><br>${s.steps ? s.steps + ' steps' : Math.round(s.lengthM * 3.28) + ' ft of stairs'}`)
    L.marker(route.start, { icon: startIcon, interactive: false }).addTo(m)
    if (route.end && isOneWay(route)) L.marker(route.end, { icon: endIcon, interactive: false }).addTo(m)
    m.fitBounds(L.latLngBounds(pts.map((p) => [p.lat, p.lon] as [number, number])), { padding: [24, 24] })
    return () => {
      m.remove()
    }
  }, [route])
  return <div ref={el} className="route-map" />
}
