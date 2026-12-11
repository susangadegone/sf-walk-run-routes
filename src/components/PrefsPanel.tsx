import type { Place } from '../lib/geocode.ts'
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
  onPrefs: (p: Prefs) => void
  onStart: (p: LatLon) => void
  onLocate: () => void
  onGo: () => void
}

export function PrefsPanel({ prefs, start, busy, locating, notice, startLabel, recent, onAddress, onPrefs, onStart, onLocate, onGo }: Props) {
  const set = <K extends keyof Prefs>(k: K, v: Prefs[K]) => onPrefs({ ...prefs, [k]: v })
  const hillWord = prefs.hilliness < 0.2 ? 'Flat as possible' : prefs.hilliness < 0.45 ? 'Mostly flat' : prefs.hilliness < 0.7 ? 'Some hills' : 'Bring on the hills'
  return (
    <div className="page">
      <header className="hero">
        <h1>Detour</h1>
        <p>A loop you haven't done yet, with the terrain you're in the mood for.</p>
      </header>

      <section className="card field">
        <div className="field-head">
          <label>Start and finish</label>
          <button className="link" onClick={onLocate} disabled={locating}>{locating ? 'Finding you…' : 'Use my location'}</button>
        </div>
        <AddressBox recent={recent} onPick={onAddress} />
        {startLabel && <p className="addr-at">Starting at <b>{startLabel}</b></p>}
        <StartPicker start={start} onChange={onStart} />
        <p className="fine">{neighborhoodOf(start)}. Type an address, tap the map or drag the dot to move it.</p>
        {notice && <p className="notice">{notice}</p>}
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

      <button className="btn btn-primary btn-big" onClick={onGo} disabled={busy}>Find routes</button>
    </div>
  )
}
