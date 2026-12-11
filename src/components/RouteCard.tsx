import { fmtFeet, fmtMiles, fmtTime, isOneWay } from '../lib/describe.ts'
import type { Route } from '../lib/types.ts'
import { RouteThumb } from './RouteThumb.tsx'

export function RouteCard({ route, hasHistory, onOpen }: { route: Route; hasHistory: boolean; onOpen: () => void }) {
  return (
    <button className="card route-card" onClick={onOpen}>
      <RouteThumb path={route.pts.filter((_, i) => i % 4 === 0).map((p) => [p.lat, p.lon])} stairs={route.stairs.map((s) => s.pos)} />
      <div className="route-card-body">
        <div className="route-card-top">
          <span className={'badge diff-' + route.difficulty.toLowerCase()}>{route.difficulty}</span>
          <span className="match">{route.match}% match</span>
        </div>
        <h3>{route.name}</h3>
        <p className="stats-line">
          {fmtMiles(route.distanceM)} · {fmtFeet(route.gainM)} gain · {fmtTime(route.minutes)} · {isOneWay(route) ? 'One way' : 'Loop'}
        </p>
        <p className="summary">{route.summary}</p>
        <div className="tags">
          {route.tags.map((t) => (
            <span key={t} className={'tag' + (t === 'New to you' ? ' tag-new' : '')}>
              {t}
            </span>
          ))}
          {hasHistory && route.novelty < 0.85 && <span className="tag">{Math.round(route.novelty * 100)}% new</span>}
        </div>
      </div>
    </button>
  )
}
