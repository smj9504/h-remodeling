import type { Spot } from '../content/finishes.ts'

/** A picture to look around in: how far it reaches (radians), and what it shows from bottom to top (slopes against the horizon) */
export interface Turn { left: number; span: number; low: number; high: number; full: boolean }
const RAD = Math.PI / 180
export function turnOf({ pos, look, fov, left, right }: Spot): Turn {
  const up = (look[1] - pos[1]) / Math.hypot(look[0] - pos[0], look[2] - pos[2]), half = Math.tan((fov / 2) * RAD)
  return { left: left * RAD, span: (left + right) * RAD, low: up - half, high: up + half, full: left + right >= 360 }
}
/** Half the width of the window onto the picture, as a slope: it shows the picture's whole height */
export const reachOf = (t: Turn, aspect: number) => ((t.high - t.low) / 2) * aspect
/** Where to look, kept inside the picture. A full turn has no end. */
export const hold = (t: Turn, yaw: number, reach: number) => { if (t.full) return yaw; const edge = Math.atan(reach), a = edge - t.left, b = t.span - t.left - edge; return a > b ? (a + b) / 2 : Math.min(b, Math.max(a, yaw)) }
/** The direction that brings what was `from` under the finger to where the finger is now. x runs from -1 to 1 across the window. */
export const drag = (yaw: number, from: number, to: number, reach: number) => yaw + Math.atan(from * reach) - Math.atan(to * reach)
/** Where in the picture (0..1 from the left and from the top) a spot of the window lies; x and y from -1 to 1, up is 1. The shader in LookAround.tsx does the same. */
export function spotAt(t: Turn, yaw: number, reach: number, x: number, y: number): [number, number] {
  const sx = x * reach, sy = (t.high + t.low) / 2 + (y * (t.high - t.low)) / 2, u = (yaw + Math.atan(sx) + t.left) / t.span
  return [t.full ? u - Math.floor(u) : u, (t.high - sy / Math.hypot(1, sx)) / (t.high - t.low)]
}
