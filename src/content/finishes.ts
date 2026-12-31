/**
 * "Try your finishes": every part of a room and every material a visitor can pick for it. This list is behind the swatches,
 * the shared link, the quote form and the pictures. The first material of a part is what the room opens with.
 *
 * To add a material: add it here, say what it looks like in 3D (PICKS in src/three/scenes/kitchen.ts, `picked` in src/three/scenes/bathroom.ts),
 * then run `node tools/stills.mjs finishes <room>` and `npm run manifest`. No prices here: those are in src/lib/pricing.ts.
 */
export interface Material {
  id: string; name: string
  /** What the bare room shows by itself, so it has no layer (see STACKS) */
  bare?: true
}
export interface Part {
  id: string; name: string
  /** Where in the picture the round sample is cut out: centre from the left and from the top, and width, as shares of the picture's width and height */
  sample: readonly [number, number, number]
  /** Those spots lie in the shade. This takes the shade and its tint out (red, green, blue), so that white looks white. The same for all materials of the part. */
  light: readonly [number, number, number]
  /** Other picks that give the sample a clear view: no slats in front of the tile, for one */
  sampleWith?: Readonly<Record<string, string>>
  /** Also an option of the price tool, under the same id: picture and price always give the same answer. The material `none` leaves it out. */
  priced?: true
  options: readonly [Material, ...Material[]]
}

/** Parts higher in the list lie over the ones below where they meet in the picture (rooms without a stack of their own). */
export const FINISHES = {
  kitchen: [
    { id: 'cabinets', name: 'Cabinets', sample: [0.166, 0.605, 0.026], light: [1.26, 1.22, 1.15], options: [{ id: 'white', name: 'White' }, { id: 'navy', name: 'Navy' }, { id: 'green', name: 'Deep green' }, { id: 'oak', name: 'Natural oak' }, { id: 'paleoak', name: 'Light oak' }] },
    { id: 'countertop', name: 'Countertop', sample: [0.745, 0.745, 0.08], light: [1.22, 1.21, 1.18], options: [{ id: 'veined', name: 'Veined quartz' }, { id: 'plain', name: 'White quartz' }, { id: 'dark', name: 'Dark stone look' }] },
    { id: 'backsplash', name: 'Backsplash', sample: [0.954, 0.444, 0.055], light: [1.31, 1.31, 1.29], options: [{ id: 'zellige', name: 'Zellige' }, { id: 'subway', name: 'Subway' }, { id: 'stacked', name: 'Stacked' }, { id: 'large', name: 'Large format' }] },
    { id: 'floor', name: 'Floor', sample: [0.08, 0.85, 0.09], light: [1.15, 1.15, 1.15], options: [{ id: 'oak', name: 'Light oak' }, { id: 'walnut', name: 'Walnut' }, { id: 'stone', name: 'Stone-look tile' }] },
  ],
  bathroom: [
    { id: 'walls', name: 'Wall tile', sample: [0.385, 0.4, 0.1], light: [1.07, 1.07, 1.07], sampleWith: { screen: 'tile' }, options: [{ id: 'warm', name: 'Warm stone', bare: true }, { id: 'matte', name: 'Matte beige' }, { id: 'charcoal', name: 'Charcoal stone' }, { id: 'subway', name: 'White subway' }] },
    { id: 'floor', name: 'Floor', sample: [0.42, 0.79, 0.1], light: [1.1, 1.1, 1.1], sampleWith: { screen: 'tile' }, options: [{ id: 'warm', name: 'Warm stone', bare: true }, { id: 'matte', name: 'Matte beige' }, { id: 'charcoal', name: 'Charcoal stone' }, { id: 'hex', name: 'Marble hex' }] },
    { id: 'tub', name: 'Bathtub', sample: [0.83, 0.79, 0.3], light: [1.15, 1.15, 1.15], options: [{ id: 'slipper', name: 'Slipper' }, { id: 'oval', name: 'Modern oval' }, { id: 'builtin', name: 'Built-in' }, { id: 'tiled', name: 'Tiled built-in' }] },
    { id: 'vanity', name: 'Vanity', sample: [0.14, 0.75, 0.26], light: [1.1, 1.1, 1.1], options: [{ id: 'standing', name: 'Standing' }, { id: 'floating', name: 'Floating' }] },
    { id: 'wood', name: 'Vanity finish', sample: [0.15, 0.7, 0.045], light: [1.15, 1.15, 1.15], sampleWith: { vanity: 'floating' }, options: [{ id: 'oak', name: 'Oak' }, { id: 'white', name: 'White' }, { id: 'walnut', name: 'Walnut' }] },
    { id: 'shower', name: 'Shower', sample: [0.63, 0.42, 0.34], light: [1.25, 1.25, 1.25], options: [{ id: 'panel', name: 'Walk-in glass' }, { id: 'booth', name: 'Glass booth' }, { id: 'open', name: 'No glass', bare: true }] },
    { id: 'niche', name: 'Shower niche', sample: [0.61, 0.405, 0.27], light: [1.2, 1.2, 1.2], sampleWith: { shower: 'open' }, priced: true, options: [{ id: 'with', name: 'With niche', bare: true }, { id: 'none', name: 'No niche' }] },
    { id: 'screen', name: 'Partition', sample: [0.37, 0.4, 0.16], light: [1, 1, 1], options: [{ id: 'slats', name: 'Wood slats' }, { id: 'tile', name: 'Tile', bare: true }] },
    { id: 'trim', name: 'Trim', sample: [0.115, 0.555, 0.058], light: [1.12, 1.12, 1.12], options: [{ id: 'gold', name: 'Gold' }, { id: 'chrome', name: 'Chrome', bare: true }, { id: 'black', name: 'Black' }] },
    { id: 'light', name: 'Lighting', sample: [0.11, 0.36, 0.2], light: [1, 1, 1], options: [{ id: 'led', name: 'LED accent' }, { id: 'ceiling', name: 'Ceiling only' }] },
  ],
} as const satisfies Record<string, readonly Part[]>

export interface Stack {
  /** From the bottom up. The picture of a layer depends on the materials of these parts; it is left out when the first of them is `bare`. */
  layers: readonly {
    id: string; by: readonly string[]
    /** One material of the first part whose picture depends on another part too: a tub clad in the tile of the walls. Goes second in the name of the picture. */
    also?: Readonly<Record<string, string>>
  }[]
  /** Every picture exists twice, for the two choices of this part: the second one ends in "-dim" */
  dim: string
}
/**
 * In the bathroom things change their shape, not only their color. So its pictures start from a bare room (`room`): no tub, vanity,
 * glass or slats. Each of those is a layer of its own, with the shadow it casts. The bare room has the shower niche; without it, a piece of wall lies over it. Without an entry here, every part of a room is one layer.
 */
export const STACKS: Partial<Record<RoomId, Stack>> = {
  bathroom: { dim: 'light', layers: [{ id: 'floor', by: ['floor'] }, { id: 'walls', by: ['walls'] }, { id: 'trim', by: ['trim'] }, { id: 'niche', by: ['niche', 'walls'] }, { id: 'screen', by: ['screen'] }, { id: 'shower', by: ['shower', 'trim'] }, { id: 'vanity', by: ['vanity', 'wood', 'trim'] }, { id: 'tub', by: ['tub', 'trim'], also: { tiled: 'walls' } }] },
}

export type RoomId = keyof typeof FINISHES
/**
 * Rooms a visitor can look around in, by dragging the picture. One wide picture per material instead of a flat one (`node tools/stills.mjs finishes <room> --around`), all from this spot:
 * where they stand and what they look at first, in metres; the field of view from top to bottom and how far the pictures reach to the left and to the right of that, in degrees. The two ends of a full turn meet on a bare wall.
 */
export interface Spot { pos: readonly [number, number, number]; look: readonly [number, number, number]; fov: number; left: number; right: number }
export const AROUND: Partial<Record<RoomId, Spot>> = { kitchen: { pos: [-0.1, 1.5, 2.75], look: [-1.4, 1.15, -0.75], fov: 60, left: 226, right: 134 } }
type PartOf<R extends RoomId> = (typeof FINISHES)[R][number]
/** For the 3D scenes: one entry for every material of every part, so that none can be forgotten */
export type PickTable<R extends RoomId, Look> = { [P in PartOf<R> as P['id']]: Record<P['options'][number]['id'], Partial<Look>> }
/** The materials of one part of a room */
export type PickOf<R extends RoomId, P extends PartOf<R>['id']> = Extract<PartOf<R>, { id: P }>['options'][number]['id']
