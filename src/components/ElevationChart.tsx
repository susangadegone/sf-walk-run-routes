import { FT_PER_M, M_PER_MI } from '../lib/geo.ts'
import type { Route } from '../lib/types.ts'
import { gradeColor } from './gradeColor.ts'

/** Elevation profile, colored by steepness, with stairways marked. */
export function ElevationChart({ route }: { route: Route }) {
  const W = 600
  const H = 150
  const padL = 44
  const padB = 22
  const padT = 10
  const pts = route.pts
  const total = route.distanceM
  const eles = pts.map((p) => p.ele)
  const lo = Math.min(...eles)
  const hi = Math.max(...eles, lo + 15)
  const x = (d: number) => padL + (d / total) * (W - padL - 6)
  const y = (e: number) => padT + (1 - (e - lo) / (hi - lo)) * (H - padT - padB)
  const base = H - padB
  const chunk = Math.max(1, Math.round(pts.length / 150))
  const strips = []
  for (let i = 0; i + chunk < pts.length; i += chunk) {
    const a = pts[i]
    const b = pts[Math.min(pts.length - 1, i + chunk)]
    let steepest = 0
    for (let k = i; k <= i + chunk && k < pts.length; k++) if (Math.abs(pts[k].g) > Math.abs(steepest)) steepest = pts[k].g
    strips.push(
      <polygon key={i} points={`${x(a.d)},${base} ${x(a.d)},${y(a.ele)} ${x(b.d)},${y(b.ele)} ${x(b.d)},${base}`} fill={gradeColor(steepest)} opacity="0.85" />,
    )
  }
  const line = pts.filter((_, i) => i % chunk === 0).map((p, i) => (i ? 'L' : 'M') + x(p.d).toFixed(1) + ' ' + y(p.ele).toFixed(1)).join('')
  const miles = total / M_PER_MI
  const ticks = []
  for (let m = 0; m <= miles; m += miles > 4 ? 1 : 0.5) ticks.push(m)
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Elevation along the route">
      {strips}
      <path d={line} fill="none" stroke="#1f2a24" strokeWidth="1.5" />
      {route.stairs.map((s, i) => (
        <g key={i} transform={`translate(${x(s.atM)},${padT})`}>
          <line y2={base - padT} stroke="#7a3fd1" strokeWidth="1.5" strokeDasharray="3 3" />
          <circle r="4" fill="#7a3fd1" />
        </g>
      ))}
      <text x={padL - 6} y={y(hi) + 4} textAnchor="end" className="chart-label">{Math.round(hi * FT_PER_M)} ft</text>
      <text x={padL - 6} y={y(lo) + 2} textAnchor="end" className="chart-label">{Math.round(lo * FT_PER_M)} ft</text>
      {ticks.map((m) => (
        <text key={m} x={x(m * M_PER_MI)} y={H - 6} textAnchor="middle" className="chart-label">{m ? m + ' mi' : 'Start'}</text>
      ))}
    </svg>
  )
}
