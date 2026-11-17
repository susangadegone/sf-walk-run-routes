// Elevation comes from a 50 m grid of San Francisco baked into the app
// (public/sf-elevation.bin, USGS 10 m data), so hills work with no network call.
export const GRID = { S: 37.7, N: 37.815, W: -122.52, E: -122.355, ROWS: 256, COLS: 290 }

let grid: Uint16Array | null = null

export function setGrid(buf: ArrayBuffer) {
  grid = new Uint16Array(buf)
}

export async function loadGrid(): Promise<void> {
  if (grid) return
  const res = await fetch('/sf-elevation.bin')
  if (!res.ok) throw new Error('Could not load the elevation map')
  setGrid(await res.arrayBuffer())
}

export function inSF(lat: number, lon: number): boolean {
  return lat >= GRID.S && lat <= GRID.N && lon >= GRID.W && lon <= GRID.E
}

/** Elevation in meters (bilinear). 0 over water or outside the grid. */
export function elevationAt(lat: number, lon: number): number {
  if (!grid || !inSF(lat, lon)) return 0
  const r = ((lat - GRID.S) / (GRID.N - GRID.S)) * (GRID.ROWS - 1)
  const c = ((lon - GRID.W) / (GRID.E - GRID.W)) * (GRID.COLS - 1)
  const r0 = Math.min(GRID.ROWS - 2, Math.floor(r))
  const c0 = Math.min(GRID.COLS - 2, Math.floor(c))
  const fr = r - r0
  const fc = c - c0
  const v = (rr: number, cc: number) => grid![rr * GRID.COLS + cc] / 10
  return (
    v(r0, c0) * (1 - fr) * (1 - fc) + v(r0, c0 + 1) * (1 - fr) * fc + v(r0 + 1, c0) * fr * (1 - fc) + v(r0 + 1, c0 + 1) * fr * fc
  )
}

/** True when a point is on land (used to keep loop corners out of the ocean and bay). */
export function onLand(lat: number, lon: number): boolean {
  return inSF(lat, lon) && elevationAt(lat, lon) > 1
}
