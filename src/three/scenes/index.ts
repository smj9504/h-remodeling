import type { SceneDef, SceneId } from '../engine/types'

/** Lazy registry: each scene is its own chunk. */
export const SCENES: Record<SceneId, () => Promise<SceneDef>> = {
  exterior: () => import('./exterior').then((m) => m.exterior),
  basement: () => import('./basement').then((m) => m.basement),
  bathroom: () => import('./bathroom').then((m) => m.bathroom),
  kitchen: () => import('./kitchen').then((m) => m.kitchen),
  decking: () => import('./decking').then((m) => m.decking),
  garage: () => import('./garage').then((m) => m.garage),
  hardwood: () => import('./hardwood').then((m) => m.hardwood),
  powerwash: () => import('./powerwash').then((m) => m.powerwash),
  lab: () => import('./lab').then((m) => m.lab),
}
