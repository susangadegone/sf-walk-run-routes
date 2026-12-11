import { useEffect, useRef, useState } from 'react'
import { lookup, suggest, type Place } from '../lib/geocode.ts'

interface Props {
  recent: Place[]
  onPick: (p: Place) => void
  placeholder?: string
  label?: string
  /** treat a typed name as a street when one matches (for places to go through) */
  preferStreet?: boolean
}

/** Type an address and pick from suggestions; with the box empty, shows recent starts. */
export function AddressBox({ recent, onPick, placeholder = 'Address or place, like 24th & Church', label = 'Start address', preferStreet = false }: Props) {
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [hits, setHits] = useState<Place[]>([])
  const [active, setActive] = useState(0)
  const [state, setState] = useState<'idle' | 'looking' | 'none' | 'down'>('idle')
  const timer = useRef<number>(0)
  const moved = useRef(false)
  const ctl = useRef<AbortController | null>(null)

  const typed = q.trim().length >= 3
  const list = typed ? hits : q.trim() ? [] : recent

  useEffect(() => {
    clearTimeout(timer.current)
    ctl.current?.abort()
    if (!typed) {
      setHits([])
      setState('idle')
      return
    }
    setState('looking')
    timer.current = window.setTimeout(async () => {
      const c = new AbortController()
      ctl.current = c
      try {
        const r = await suggest(q.trim(), c.signal)
        setHits(r)
        setActive(0)
        setState(r.length ? 'idle' : 'none')
      } catch (e) {
        // suggestions are a nice-to-have: if Photon is busy, Go still works
        if ((e as Error).name !== 'AbortError') (setHits([]), setState('idle'))
      }
    }, 450)
    return () => clearTimeout(timer.current)
  }, [q, typed])

  const pick = (p: Place) => {
    setQ('')
    setState('idle')
    setOpen(false)
    setHits([])
    onPick(p)
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    // arrow keys chose a suggestion: take it; otherwise look up exactly what was typed
    if (moved.current && list[active]) return pick(list[active])
    if (!q.trim()) return list[0] && pick(list[0])
    setState('looking')
    try {
      const p = await lookup(q.trim(), preferStreet)
      if (p) pick(p)
      else if (hits[0]) pick(hits[0])
      else setState('none')
    } catch {
      if (hits[0]) pick(hits[0])
      else setState('down')
    }
  }

  const key = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') (e.preventDefault(), (moved.current = true), setActive((a) => Math.min(a + 1, list.length - 1)))
    else if (e.key === 'ArrowUp') (e.preventDefault(), (moved.current = true), setActive((a) => Math.max(a - 1, 0)))
    else if (e.key === 'Escape') setOpen(false)
  }

  return (
    <form className="addr" onSubmit={submit} role="search">
      <div className="addr-row">
        <input
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          placeholder={placeholder}
          aria-label={label}
          aria-expanded={open && list.length > 0}
          aria-controls={label + '-list'}
          role="combobox"
          value={q}
          onChange={(e) => (setQ(e.target.value), setOpen(true), setActive(0), (moved.current = false))}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={key}
        />
        <button className="btn" type="submit" disabled={state === 'looking' && !typed}>Go</button>
      </div>
      {open && list.length > 0 && (
        <ul id={label + '-list'} className="addr-list" role="listbox">
          {!typed && <li className="addr-head">Recent places</li>}
          {list.map((p, i) => (
            <li key={p.label + i} role="option" aria-selected={i === active}>
              <button type="button" className={i === active ? 'on' : ''} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(p)}>
                {p.label}
              </button>
            </li>
          ))}
        </ul>
      )}
      {typed && state === 'looking' && !hits.length && <p className="fine addr-msg">Looking…</p>}
      {state === 'none' && <p className="notice">Couldn't find that in San Francisco. Try a street address, a cross street or a park.</p>}
      {state === 'down' && <p className="notice">Address search isn't answering right now. Tap the map instead.</p>}
    </form>
  )
}
