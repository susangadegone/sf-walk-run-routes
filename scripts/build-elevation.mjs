// Samples a 50 m elevation grid over San Francisco from USGS NED 10m (via Open Topo Data).
import fs from 'node:fs'
const out = process.argv[2]
const S = 37.70, N = 37.815, W = -122.52, E = -122.355
const ROWS = 256, COLS = 290
const dLat = (N - S) / (ROWS - 1), dLon = (E - W) / (COLS - 1)
const partial = out + '.partial.json'
let vals = fs.existsSync(partial) ? JSON.parse(fs.readFileSync(partial, 'utf8')) : []
const total = ROWS * COLS
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
while (vals.length < total) {
  const pts = []
  for (let i = vals.length; i < Math.min(total, vals.length + 100); i++) {
    const r = Math.floor(i / COLS), c = i % COLS
    pts.push((S + r * dLat).toFixed(5) + ',' + (W + c * dLon).toFixed(5))
  }
  let ok = false
  for (let attempt = 0; attempt < 6 && !ok; attempt++) {
    try {
      const res = await fetch('https://api.opentopodata.org/v1/ned10m?locations=' + pts.join('|'))
      const j = await res.json()
      if (j.status !== 'OK') throw new Error(JSON.stringify(j).slice(0, 200))
      for (const x of j.results) vals.push(x.elevation == null ? 0 : Math.max(0, Math.round(x.elevation * 10)))
      ok = true
    } catch (e) { console.error('retry', vals.length, String(e).slice(0, 120)); await sleep(3000 * (attempt + 1)) }
  }
  if (!ok) { console.error('giving up at', vals.length); process.exit(1) }
  if (vals.length % 5000 < 100) { fs.writeFileSync(partial, JSON.stringify(vals)); console.log(vals.length, '/', total) }
  await sleep(1100)
}
fs.writeFileSync(out, Buffer.from(new Uint16Array(vals).buffer))
fs.writeFileSync(out.replace(/\.bin$/, '.meta.json'), JSON.stringify({ S, N, W, E, ROWS, COLS, unit: 'decimeters', source: 'USGS NED 10m via opentopodata.org' }))
console.log('done', vals.length)
