// Tries the route generator from the command line and stores a few real loops in the app
// as an offline fallback.  Run:  node scripts/bake-demo.ts
import fs from 'node:fs'
import { DEFAULT_START } from '../src/data/sfSpots.ts'
import { fmtFeet, fmtMiles } from '../src/lib/describe.ts'
import { setGrid } from '../src/lib/elevation.ts'
import { generate } from '../src/lib/generate.ts'
import { PointIndex } from '../src/lib/geo.ts'
import type { LatLon, Prefs, Route } from '../src/lib/types.ts'

const root = new URL('..', import.meta.url)
const bin = fs.readFileSync(new URL('public/sf-elevation.bin', root))
setGrid(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength))

const cases: Prefs[] = [
  { mode: 'run', miles: 3, hilliness: 0.2, stairs: 'some', climbs: 'some', preferNew: true },
  { mode: 'walk', miles: 2, hilliness: 0, stairs: 'none', climbs: 'none', preferNew: true },
  { mode: 'walk', miles: 4, hilliness: 0.8, stairs: 'lots', climbs: 'lots', preferNew: true },
  { mode: 'run', miles: 6, hilliness: 0.3, stairs: 'none', climbs: 'some', preferNew: true },
]

const keep: Route[] = []
for (const prefs of cases) {
  console.log(`\n== ${prefs.mode} ${prefs.miles} mi, hills ${prefs.hilliness}, stairs ${prefs.stairs}, climbs ${prefs.climbs}`)
  const t = Date.now()
  const routes = await generate(DEFAULT_START, prefs, new PointIndex())
  for (const r of routes) {
    console.log(
      `${String(r.match).padStart(3)}%  ${r.name.padEnd(46)} ${fmtMiles(r.distanceM).padStart(7)} ${fmtFeet(r.gainM).padStart(7)}  flat ${Math.round(r.flatShare * 100)}%  stairs ${r.stairs.length} [${r.stairs.map((s) => s.name).join(', ')}]  climbs ${r.climbs.length}  ${r.difficulty}  ${r.minutes} min`,
    )
    console.log('      ' + r.summary + '  #' + r.tags.join(' #'))
  }
  console.log(`   (${((Date.now() - t) / 1000).toFixed(1)} s)`)
  keep.push(...routes.slice(0, 3))
}

const out = keep.map((r) => ({ path: r.pts.filter((_, i) => i % 2 === 0 || i === r.pts.length - 1).map((p): LatLon => [+p.lat.toFixed(5), +p.lon.toFixed(5)]) }))
fs.writeFileSync(
  new URL('src/data/demoRoutes.ts', root),
  `import type { LatLon } from '../lib/types.ts'\n\n// Written by scripts/bake-demo.ts: real routed loops kept in the app for when routing is unreachable.\nexport const DEMO_ROUTES: { path: LatLon[] }[] = ${JSON.stringify(out)}\n`,
)
console.log(`\nSaved ${out.length} demo routes`)
