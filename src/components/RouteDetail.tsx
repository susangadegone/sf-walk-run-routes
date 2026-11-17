import { fmtFeet, fmtMiles, fmtTime } from '../lib/describe.ts'
import { FT_PER_M, M_PER_MI } from '../lib/geo.ts'
import { downloadGpx, mapsUrl } from '../lib/share.ts'
import type { Route } from '../lib/types.ts'
import { ElevationChart } from './ElevationChart.tsx'
import { GRADE_LEGEND } from './gradeColor.ts'
import { RouteMap } from './RouteMap.tsx'

interface Props {
  route: Route
  hasHistory: boolean
  isDone: boolean
  isSaved: boolean
  onBack: () => void
  onDone: () => void
  onSave: () => void
}

export function RouteDetail({ route, hasHistory, isDone, isSaved, onBack, onDone, onSave }: Props) {
  const at = (m: number) => (m / M_PER_MI).toFixed(1) + ' mi in'
  const highlights = [
    ...route.stairs.map((s) => ({ at: s.atM, icon: 'stair', title: s.name, note: s.steps ? `${s.steps} steps` : `${Math.round((s.lengthM * FT_PER_M) / 5) * 5} ft of stairs` })),
    ...route.climbs.map((c) => ({ at: c.atM, icon: 'climb', title: 'Steep climb', note: `${fmtFeet(c.gainM)} up over ${fmtMiles(c.lengthM)}, about ${Math.round(c.grade * 100)}% grade` })),
    ...route.landmarks.map((l) => ({ at: l.atM ?? 0, icon: l.kind, title: l.name, note: { park: 'Park', water: 'By the water', hill: 'Hilltop', view: 'Viewpoint', sight: 'Worth a look' }[l.kind] })),
  ].sort((a, b) => a.at - b.at)

  return (
    <div className="detail">
      <div className="detail-map">
        <RouteMap route={route} />
        <button className="back" onClick={onBack} aria-label="Back to routes">
          ‹ Routes
        </button>
      </div>
      <div className="detail-body">
        <div className="route-card-top">
          <span className={'badge diff-' + route.difficulty.toLowerCase()}>{route.difficulty}</span>
          <span className="match">{route.match}% match</span>
        </div>
        <h2>{route.name}</h2>
        <p className="summary">{route.summary}</p>
        <div className="tags">
          {route.tags.map((t) => (
            <span key={t} className={'tag' + (t === 'New to you' ? ' tag-new' : '')}>{t}</span>
          ))}
        </div>

        <div className="stat-grid">
          <div><b>{fmtMiles(route.distanceM)}</b><span>Length</span></div>
          <div><b>{fmtFeet(route.gainM)}</b><span>Elevation gain</span></div>
          <div><b>{fmtTime(route.minutes)}</b><span>Est. time</span></div>
          <div><b>{route.stairs.length}</b><span>Stairways</span></div>
          <div><b>{route.climbs.length}</b><span>Steep climbs</span></div>
          <div><b>{Math.round(route.flatShare * 100)}%</b><span>Flat</span></div>
          {hasHistory && <div><b>{Math.round(route.novelty * 100)}%</b><span>New to you</span></div>}
        </div>

        <h4>Elevation</h4>
        <ElevationChart route={route} />
        <div className="legend">
          {GRADE_LEGEND.map((g) => (
            <span key={g.label}><i style={{ background: g.color }} />{g.label}</span>
          ))}
          <span><i style={{ background: '#7a3fd1' }} />Stairs</span>
        </div>

        {highlights.length > 0 && (
          <>
            <h4>Along the way</h4>
            <ul className="highlights">
              {highlights.map((h, i) => (
                <li key={i}>
                  <span className={'dot dot-' + h.icon} />
                  <div><b>{h.title}</b><span>{h.note}</span></div>
                  <em>{at(h.at)}</em>
                </li>
              ))}
            </ul>
          </>
        )}

        <div className="actions">
          <a className="btn btn-primary" href={mapsUrl(route)} target="_blank" rel="noreferrer">Start in Google Maps</a>
          <div className="actions-row">
            <button className={'btn' + (isDone ? ' btn-on' : '')} onClick={onDone}>{isDone ? '✓ Done' : 'I did this one'}</button>
            <button className={'btn' + (isSaved ? ' btn-on' : '')} onClick={onSave}>{isSaved ? '✓ Saved' : 'Save for later'}</button>
            <button className="btn" onClick={() => downloadGpx(route)}>GPX</button>
          </div>
        </div>
        {route.source === 'demo' && <p className="fine">This is a stored sample route. Live routing was not reachable.</p>}
      </div>
    </div>
  )
}
