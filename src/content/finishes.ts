/**
 * "Try your finishes": every part of a room and every material a visitor can pick for it. This list is behind the swatches,
 * the shared link, the quote form and the pictures. The first material of a part is what the room opens with.
 *
 * To add a material: add it here, say what it looks like in 3D (PICKS in src/three/scenes/<room>.ts),
 * then run `node tools/stills.mjs finishes <room>` and `npm run manifest`. No prices here: those are in src/lib/pricing.ts.
 */
export interface Material { id: string; name: string }
export interface Part {
  id: string; name: string
  /** Where in the picture the round sample is cut out: centre from the left and from the top, and width, as shares of the picture's width and height */
  sample: readonly [number, number, number]
  /** Those spots lie in the shade. This takes the shade and its tint out (red, green, blue), so that white looks white. The same for all materials of the part. */
  light: readonly [number, number, number]
  options: readonly [Material, ...Material[]]
}

/** Parts higher in the list lie over the ones below where they meet in the picture. */
export const FINISHES = {
  kitchen: [
    { id: 'cabinets', name: 'Cabinets', sample: [0.186, 0.317, 0.045], light: [1.19, 1.19, 1.18], options: [{ id: 'white', name: 'White' }, { id: 'navy', name: 'Navy' }, { id: 'green', name: 'Deep green' }, { id: 'oak', name: 'Natural oak' }, { id: 'paleoak', name: 'Light oak' }] },
    { id: 'countertop', name: 'Countertop', sample: [0.76, 0.8, 0.07], light: [1.18, 1.15, 1.11], options: [{ id: 'veined', name: 'Veined quartz' }, { id: 'plain', name: 'White quartz' }, { id: 'dark', name: 'Dark stone look' }] },
    { id: 'backsplash', name: 'Backsplash', sample: [0.955, 0.46, 0.07], light: [1.25, 1.27, 1.28], options: [{ id: 'zellige', name: 'Zellige' }, { id: 'subway', name: 'Subway' }, { id: 'stacked', name: 'Stacked' }] },
    { id: 'floor', name: 'Floor', sample: [0.08, 0.85, 0.09], light: [1.15, 1.15, 1.15], options: [{ id: 'oak', name: 'Light oak' }, { id: 'walnut', name: 'Walnut' }, { id: 'stone', name: 'Stone-look tile' }] },
  ],
} as const satisfies Record<string, readonly Part[]>

export type RoomId = keyof typeof FINISHES
type PartOf<R extends RoomId> = (typeof FINISHES)[R][number]
/** For the 3D scenes: one entry for every material of every part, so that none can be forgotten */
export type PickTable<R extends RoomId, Look> = { [P in PartOf<R> as P['id']]: Record<P['options'][number]['id'], Partial<Look>> }
