import type { SavedRoute } from '../lib/types.ts'
import { RouteThumb } from './RouteThumb.tsx'

function Row({ r, onRemove }: { r: SavedRoute; onRemove: () => void }) {
  return (
    <div className="card walk-row">
      <RouteThumb path={r.path} size={64} />
      <div>
        <h3>{r.name}</h3>
        <p className="stats-line">
          {r.miles.toFixed(1)} mi · {Math.round(r.gainFt / 5) * 5} ft gain · {r.difficulty}
        </p>
        <p className="fine">{new Date(r.when).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })} · {r.mode}</p>
      </div>
      <button className="remove" onClick={onRemove} aria-label={'Remove ' + r.name}>×</button>
    </div>
  )
}

export function Walks({ done, saved, onRemoveDone, onRemoveSaved }: { done: SavedRoute[]; saved: SavedRoute[]; onRemoveDone: (id: string) => void; onRemoveSaved: (id: string) => void }) {
  const miles = done.reduce((s, r) => s + r.miles, 0)
  const gain = done.reduce((s, r) => s + r.gainFt, 0)
  return (
    <div className="page">
      <h1>Your walks</h1>
      <div className="stat-grid totals">
        <div><b>{done.length}</b><span>Routes done</span></div>
        <div><b>{miles.toFixed(1)} mi</b><span>Total distance</span></div>
        <div><b>{Math.round(gain).toLocaleString()} ft</b><span>Total climbing</span></div>
      </div>
      <h4>Done</h4>
      {done.length === 0 && <p className="empty">Nothing yet. Mark a route as done and new suggestions will steer away from those streets.</p>}
      {done.map((r) => <Row key={r.id} r={r} onRemove={() => onRemoveDone(r.id)} />)}
      <h4>Saved for later</h4>
      {saved.length === 0 && <p className="empty">Routes you save show up here.</p>}
      {saved.map((r) => <Row key={r.id} r={r} onRemove={() => onRemoveSaved(r.id)} />)}
    </div>
  )
}
