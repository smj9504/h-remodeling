import type { Opening, Room6 } from '../kit/envelope'
import type { V3 } from '../kit/geo'

/**
 * One house, shared by every scene. World axes in metres: +x east, +y up, +z toward the street (front).
 * The four remodeled spaces are stacked at the rear-east corner, so opening the EAST gable shows them all
 * in section: bathroom over kitchen over walkout basement, with the deck off the back (north, -z).
 * Interior scenes are built in local coordinates (origin = centre of their floor) and placed at `origin`.
 */
export const HOUSE = {
  /** Outside faces of the exterior walls */
  x: [-7, 7] as const, z: [-4.8, 4.8] as const,
  floor: { basement: -2.85, main: 0, second: 3.1 },
  eave: 5.85, ridge: 8.9,
  grade: { front: -0.55, rear: -2.8 },
}

export interface RoomPlan {
  origin: V3
  /** Interior box in local coordinates */
  room: Room6
  /** Exterior openings on the north (rear) wall, wall coordinates [x0,y0,x1,y1] from the west end */
  north: { windows: Opening[]; doors: Opening[] }
}
export const PLAN: Record<'kitchen' | 'bathroom' | 'basement', RoomPlan> = {
  kitchen: { origin: [3.7, 0, -2], room: [-3.1, 0, -2.6, 3.1, 2.74, 2.6], north: { windows: [[1.5, 1.07, 3.1, 2.2]], doors: [[4.2, 0, 6.0, 2.08]] } },
  bathroom: { origin: [4.7, 3.1, -2.8], room: [-2.1, 0, -1.8, 2.1, 2.6, 1.8], north: { windows: [[2.2, 1.0, 3.3, 2.15]], doors: [] } },
  basement: { origin: [2.65, -2.85, -0.8], room: [-4.15, 0, -3.8, 4.15, 2.46, 3.8], north: { windows: [[1.4, 1.0, 2.6, 1.95]], doors: [[5.2, 0, 7.0, 2.05]] } },
}
/** Skylight over the bathroom shower, local bathroom x/z: [x0,z0,x1,z1] */
export const SKYLIGHT: [number, number, number, number] = [-1.55, -1.25, -0.65, -0.15]
/** Deck platform in world coordinates: x range, z range (house wall is z=-4.8), walking surface height */
export const DECK = { x: [0.6, 6.9] as const, z: [-9.1, -4.8] as const, y: -0.05 }
/** Afternoon sun from the rear-east: rakes in through every rear window and across the deck */
export const REAR_SUN: V3 = [0.45, 0.6, -0.66]
export const FRONT_SUN: V3 = [0.55, 0.5, 0.67]
export const placeOf = (id: string): V3 => (id in PLAN ? PLAN[id as keyof typeof PLAN].origin : [0, 0, 0])
