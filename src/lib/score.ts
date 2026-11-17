import { FT_PER_M, M_PER_MI } from './geo.ts'
import type { Level, Prefs, Route } from './types.ts'

/** Feet of climbing per mile the hilliness slider is asking for. */
export const targetGainPerMile = (hilliness: number) => 25 + hilliness * 275

function levelPenalty(level: Level, count: number): number {
  if (level === 'none') return Math.min(30, count * 14)
  if (level === 'some') return count === 0 ? 24 : count <= 2 ? 0 : Math.min(18, (count - 2) * 6)
  return count === 0 ? 30 : count === 1 ? 16 : count === 2 ? 6 : 0
}

/** 0 to 100: how well a route fits what was asked for. Every part is a plain penalty you can explain. */
export function matchScore(r: Pick<Route, 'distanceM' | 'gainM' | 'stairs' | 'climbs' | 'novelty'>, prefs: Prefs, hasHistory: boolean): number {
  const miles = r.distanceM / M_PER_MI
  const distancePenalty = Math.min(35, (Math.abs(miles - prefs.miles) / prefs.miles) * 70)
  const perMile = (r.gainM * FT_PER_M) / Math.max(0.5, miles)
  const want = targetGainPerMile(prefs.hilliness)
  const hillPenalty = Math.min(28, (Math.abs(perMile - want) / Math.max(want, 90)) * 28)
  const stairPenalty = levelPenalty(prefs.stairs, r.stairs.length)
  const climbPenalty = levelPenalty(prefs.climbs, r.climbs.length) * 0.8
  const noveltyPenalty = hasHistory ? (1 - r.novelty) * (prefs.preferNew ? 40 : 6) : 0
  return Math.max(0, Math.round(100 - distancePenalty - hillPenalty - stairPenalty - climbPenalty - noveltyPenalty))
}
