import type * as THREE from 'three'
import type { CamKey } from './camera-path'
import type { GIState } from './gi'
import type { MaterialSet } from './materials'
import type { Stage } from './stage'
import type { V3 } from '../kit/geo'

export type ChapterId = 'basement' | 'bathroom' | 'kitchen' | 'decking'
export type SceneId = ChapterId | 'exterior' | 'garage' | 'hardwood' | 'powerwash' | 'lab'

/**
 * Every chapter tells the same story on the same clock.
 * before 0-.14, design .14-.30, demolition .30-.44, construction .44-.84, finished .84-1
 */
export const PHASES = { before: [0, 0.14], design: [0.14, 0.3], demolition: [0.3, 0.44], construction: [0.44, 0.84], finished: [0.84, 1] } as const
export type Phase = keyof typeof PHASES

/** A strip of blue painter's tape stuck to a spot in the room, shown as an HTML label while p is in range. */
export interface Note { p: [number, number]; at: V3; text: string }

/** A can light, pendant, work light or skylight beam. The engine maps these onto a fixed pool. */
export interface Lamp {
  pos: V3
  target: V3
  color?: THREE.ColorRepresentation
  /** Candela-like intensity; interiors typically 4..40 */
  intensity: number
  /** Half cone angle in radians */
  angle?: number
  penumbra?: number
  distance?: number
  /** Only the first few shadowed lamps of a room get a shadow map */
  shadow?: boolean
  /** Stands in for a group of recessed lights in the live view. The path tracer lights each of them by itself (userData.can on their lenses) and leaves this one out. */
  stand?: boolean
}

export interface SunState {
  /** Direction from the ground toward the sun, world space */
  dir: V3
  /** Where the sun stands in the photographed surroundings seen through the windows, when they are turned to another side than `dir` (path tracer only) */
  view?: V3
  color?: THREE.ColorRepresentation
  intensity?: number
  /** 0 golden hour, 1 high day */
  day?: number
  dusk?: number
  cloud?: number
}

export interface BuildContext {
  mats: MaterialSet
  stage: Stage
  /** Style variant id, used for the estimator renders. Undefined = the story's default look. */
  style?: string
  /** 0.35 (phones) .. 1 (desktop): scale instance counts of dressing such as leaves and grass */
  density: number
}

export interface SceneInstance {
  /** Camera for the scroll story, local coordinates */
  camera: CamKey[]
  /** What an upright phone picture changes about that path: added to position, look and fov at each moment (a phone shows only the middle of the wide picture, so it may have to turn to the subject) */
  upright?: { p: number; pos?: V3; look?: V3; fov?: number }[]
  /** Artificial lights at progress p, local coordinates */
  lamps(p: number): Lamp[]
  sun(p: number): SunState
  /** Lighting states to bake (interiors only) */
  gi?: GIState[]
  /** Progress at which the room's reflection cube switches from the "before" capture to the "after" one */
  envSwitch?: number
  notes?: Note[]
  /** Extra still cameras for renders: name -> camera at a given progress */
  stills?: Record<string, { p: number; pos: V3; look: V3; fov: number; exposure?: number; blur?: number; focus?: number }>
}

export interface SceneDef {
  id: SceneId
  /** Interior box in local coordinates (x min, y min, z min, x max, y max, z max). Interiors only. */
  room?: [number, number, number, number, number, number]
  build(ctx: BuildContext): SceneInstance
}
