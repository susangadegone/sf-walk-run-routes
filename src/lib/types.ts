export type LatLon = [number, number]

export type Mode = 'walk' | 'run'
export type Level = 'none' | 'some' | 'lots'

export interface Prefs {
  mode: Mode
  miles: number
  /** 0 = as flat as possible, 1 = bring on the hills */
  hilliness: number
  stairs: Level
  climbs: Level
  preferNew: boolean
}

export interface StairSection {
  name: string
  atM: number
  lengthM: number
  steps?: number
  pos: LatLon
}

export interface Climb {
  atM: number
  lengthM: number
  gainM: number
  grade: number
}

export interface Landmark {
  name: string
  pos: LatLon
  kind: 'park' | 'water' | 'hill' | 'view' | 'sight'
  atM?: number
}

export interface Route {
  id: string
  /** points every ~10 m: lat, lon, elevation (m), distance from start (m), grade (fraction) */
  pts: { lat: number; lon: number; ele: number; d: number; g: number }[]
  distanceM: number
  gainM: number
  flatShare: number
  stairs: StairSection[]
  climbs: Climb[]
  landmarks: Landmark[]
  start: LatLon
  /** where it finishes; missing or same as start means a loop */
  end?: LatLon
  source: 'live' | 'demo'
  // filled in by describe + score
  name: string
  summary: string
  difficulty: 'Easy' | 'Moderate' | 'Hard'
  minutes: number
  tags: string[]
  novelty: number
  match: number
}

export interface SavedRoute {
  id: string
  name: string
  when: number
  miles: number
  gainFt: number
  difficulty: Route['difficulty']
  mode: Mode
  /** downsampled path, lat/lon */
  path: LatLon[]
}
