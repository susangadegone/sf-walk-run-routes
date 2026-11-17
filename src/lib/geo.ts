import type { LatLon } from './types.ts'

const R = 6371000
const RAD = Math.PI / 180

export function dist(a: LatLon, b: LatLon): number {
  const dLat = (b[0] - a[0]) * RAD
  const dLon = (b[1] - a[1]) * RAD
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * RAD) * Math.cos(b[0] * RAD) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

/** Point `meters` away from `p` heading `bearingDeg` (0 = north, 90 = east). */
export function offset(p: LatLon, meters: number, bearingDeg: number): LatLon {
  const b = bearingDeg * RAD
  const dLat = (meters * Math.cos(b)) / R / RAD
  const dLon = (meters * Math.sin(b)) / (R * Math.cos(p[0] * RAD)) / RAD
  return [p[0] + dLat, p[1] + dLon]
}

export function bearing(a: LatLon, b: LatLon): number {
  const y = Math.sin((b[1] - a[1]) * RAD) * Math.cos(b[0] * RAD)
  const x =
    Math.cos(a[0] * RAD) * Math.sin(b[0] * RAD) -
    Math.sin(a[0] * RAD) * Math.cos(b[0] * RAD) * Math.cos((b[1] - a[1]) * RAD)
  return (Math.atan2(y, x) / RAD + 360) % 360
}

/** Grid index of points for quick "is anything within r meters" lookups. */
export class PointIndex {
  private cells = new Map<string, LatLon[]>()
  private static CELL = 0.0005 // about 50 m
  private key(lat: number, lon: number) {
    return Math.floor(lat / PointIndex.CELL) + ':' + Math.floor(lon / PointIndex.CELL)
  }
  add(p: LatLon) {
    const k = this.key(p[0], p[1])
    const c = this.cells.get(k)
    if (c) c.push(p)
    else this.cells.set(k, [p])
  }
  /** Distance in meters to the nearest indexed point, or Infinity if none within ~50 m. */
  nearest(p: LatLon): number {
    let best = Infinity
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const c = this.cells.get(this.key(p[0] + i * PointIndex.CELL, p[1] + j * PointIndex.CELL))
        if (!c) continue
        for (const q of c) {
          const d = dist(p, q)
          if (d < best) best = d
        }
      }
    return best
  }
  get size() {
    return this.cells.size
  }
}

export const M_PER_MI = 1609.344
export const FT_PER_M = 3.28084
