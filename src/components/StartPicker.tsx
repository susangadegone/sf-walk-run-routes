import L from 'leaflet'
import { useEffect, useRef } from 'react'
import type { LatLon } from '../lib/types.ts'

export const TILES = 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png'
export const TILE_OPTS = { maxZoom: 19, subdomains: 'abcd' }
export const TILE_ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>'

export const startIcon = L.divIcon({ className: '', html: '<div class="pin-start"></div>', iconSize: [22, 22], iconAnchor: [11, 11] })

/** Small map: tap anywhere or drag the dot to choose where the loop starts and ends. */
export function StartPicker({ start, onChange }: { start: LatLon; onChange: (p: LatLon) => void }) {
  const el = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const marker = useRef<L.Marker | null>(null)
  const cb = useRef(onChange)
  cb.current = onChange

  useEffect(() => {
    const m = L.map(el.current!, { zoomControl: false, attributionControl: false }).setView(start, 14)
    L.tileLayer(TILES, TILE_OPTS).addTo(m)
    const mk = L.marker(start, { icon: startIcon, draggable: true }).addTo(m)
    mk.on('dragend', () => cb.current([mk.getLatLng().lat, mk.getLatLng().lng]))
    m.on('click', (e) => cb.current([e.latlng.lat, e.latlng.lng]))
    map.current = m
    marker.current = mk
    return () => {
      m.remove()
      map.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    marker.current?.setLatLng(start)
    map.current?.panTo(start)
  }, [start])

  return <div ref={el} className="start-map" />
}
