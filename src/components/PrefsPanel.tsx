import type { Place } from '../lib/geocode.ts'
import { fmtMiles } from '../lib/describe.ts'
import type { TripChoice } from '../lib/history.ts'
import { AddressBox } from './AddressBox.tsx'
import { neighborhoodOf } from '../lib/describe.ts'
import { targetGainPerMile } from '../lib/score.ts'
import type { LatLon, Level, Prefs } from '../lib/types.ts'
import { StartPicker } from './StartPicker.tsx'

function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} role="radio" aria-checked={value === o.value} className={value === o.value ? 'on' : ''} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

const LEVELS = (some: string): { value: Level; label: string }[] => [
  { value: 'none', label: 'None' },
  { value: 'some', label: some },
  { value: 'lots', label: 'Lots' },
]

interface Props {
  prefs: Prefs
  start: LatLon
  busy: boolean
  locating: boolean
  notice: string | null
  startLabel: string | null
  recent: Place[]
  onAddress: (p: Place) => void
  trip: TripChoice
  onTrip: (t: TripChoice) => void
  onRemember: (p: Place) => void
  /** shortest the walk can be with the places chosen, in meters (0 when it's a plain loop) */
  minM: number
  onPrefs: (p: Prefs) => void
  onStart: (p: LatLon) => void
  onLocate: () => void
  onGo: () => void
}

export function PrefsPanel({ prefs, start, busy, locating, notice, startLabel, recent, onAddress, trip, onTrip, onRemember, minM, onPrefs, onStart, onLocate, onGo }: Props) {
  const setTrip = (t: Partial<TripChoice>) => onTrip({ ...trip, ...t })
  const needsEnd = trip.finish === 'else' && !trip.end
  const pickPlace = (k: 'through' | 'end') => (p: Place) => (onRemember(p), setTrip({ [k]: p }))
  const set = <K extends keyof Prefs>(k: K, v: Prefs[K]) => onPrefs({ ...prefs, [k]: v })
  const hillWord = prefs.hilliness < 0.2 ? 'Flat as possible' : prefs.hilliness < 0.45 ? 'Mostly flat' : prefs.hilliness < 0.7 ? 'Some hills' : 'Bring on the hills'
  return (
    <div className="page">
      <header className="hero">
        <h1>Detour</h1>
        <p>A walk you haven't done yet, with the terrain you're in the mood for.</p>
      </header>

      <section className="card field">
        <div className="field-head">
          <label>Start</label>
          <button className="link" onClick={onLocate} disabled={locating}>{locating ? 'Finding you…' : 'Use my location'}</button>
        </div>
        <AddressBox recent={recent} onPick={onAddress} />
        {startLabel && <p className="addr-at">Starting at <b>{startLabel}</b></p>}
        <StartPicker start={start} onChange={onStart} />
        <p className="fine">{neighborhoodOf(start)}. Type an address, tap the map or drag the dot to move it.</p>
        {notice && <p className="notice">{notice}</p>}
      </section>

      <section className="card field">
        <div className="field-head"><label>Go through <span className="opt">optional</span></label></div>
        {trip.through ? (
          <p className="chosen">{trip.through.line ? 'Along' : 'Through'} <b>{trip.through.label}</b> <button className="link" onClick={() => setTrip({ through: null })} aria-label="Remove go-through place">Remove</button></p>
        ) : (
          <AddressBox recent={recent} onPick={pickPlace('through')} label="Go through" placeholder="A place or street, like the Embarcadero" preferStreet />
        )}

        <div className="field-head"><label>Finish</label></div>
        <Segmented label="Finish" value={trip.finish} onChange={(v) => setTrip({ finish: v })} options={[{ value: 'start', label: 'Back to start' }, { value: 'else', label: 'Somewhere else' }]} />
        {trip.finish === 'else' &&
          (trip.end ? (
            <p className="chosen">Finishing at <b>{trip.end.label}</b> <button className="link" onClick={() => setTrip({ end: null })} aria-label="Change finish">Change</button></p>
          ) : (
            <AddressBox recent={recent} onPick={pickPlace('end')} label="Finish" placeholder="Where to finish, like your hotel" />
          ))}
        {minM > prefs.miles * 1609.34 && (
          <p className="fine">Getting through those places takes at least {fmtMiles(minM)}, so walks will be about that long.</p>
        )}
      </section>

      <section className="card field">
        <Segmented label="Activity" value={prefs.mode} onChange={(v) => set('mode', v)} options={[{ value: 'walk', label: 'Walk' }, { value: 'run', label: 'Run' }]} />
        <div className="field-head">
          <label htmlFor="miles">Distance</label>
          <b>{prefs.miles.toFixed(1)} mi</b>
        </div>
        <input id="miles" type="range" min="1" max="8" step="0.5" value={prefs.miles} onChange={(e) => set('miles', +e.target.value)} />
      </section>

      <section className="card field">
        <div className="field-head">
          <label htmlFor="hills">Terrain</label>
          <b>{hillWord}</b>
        </div>
        <input id="hills" type="range" min="0" max="1" step="0.05" value={prefs.hilliness} onChange={(e) => set('hilliness', +e.target.value)} />
        <p className="fine">Aiming for about {Math.round(targetGainPerMile(prefs.hilliness) / 5) * 5} ft of climbing per mile.</p>

        <div className="field-head"><label>Stairs</label></div>
        <Segmented label="Stairs" value={prefs.stairs} onChange={(v) => set('stairs', v)} options={LEVELS('Some')} />

        <div className="field-head"><label>Steep hills to climb</label></div>
        <Segmented label="Steep hills" value={prefs.climbs} onChange={(v) => set('climbs', v)} options={LEVELS('One or two')} />
      </section>

      <section className="card field toggle-row">
        <div>
          <label htmlFor="new">Show me somewhere new</label>
          <p className="fine">Steer away from streets on routes you've marked done.</p>
        </div>
        <input id="new" type="checkbox" className="switch" checked={prefs.preferNew} onChange={(e) => set('preferNew', e.target.checked)} />
      </section>

      {needsEnd && <p className="fine center">Pick where to finish, or choose Back to start.</p>}
      <button className="btn btn-primary btn-big" onClick={onGo} disabled={busy || needsEnd}>
        {startLabel ? `Find walks from ${startLabel.split(',')[0]}` : 'Find walks'}
      </button>
    </div>
  )
}
