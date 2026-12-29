import * as THREE from 'three'
import type { BuildContext, Lamp, SceneDef, SceneInstance } from '../engine/types'
import { clamp01, inCubic, lerp, seg, smooth, stagger, type FieldItem, type Stage } from '../engine/stage'
import { at, box, cyl, lathe, merge, metricUV, rng, type V3 } from '../kit/geo'
import { doorSlab } from '../kit/envelope'
import { Garden, GREEN } from '../kit/foliage'
import { buildHouse, Kit, lantern, laps, PANEL_RECTS, ridgeCaps, setHouseGlow, shingles, win, type Mats } from '../kit/house'
import { FRONT_SUN, REAR_SUN } from './house-plan'

const ramp = (a: number, b: number, x: number) => smooth(clamp01((x - a) / (b - a)))
/** Retaining wall and garden steps on the east side */
const RW = { z: 3.4, x0: 8.28, x1: 8.62, x2: 9.86, x3: 10.2, foot: 1.6, n: 13, run: 0.3 }
const riser = 2.25 / RW.n

/** Ground height of the lot in world metres */
export function ground(x: number, z: number): number {
  const front = lerp(-0.55, -1.02, ramp(8.2, 14.2, z)), rear = -2.8 - 0.35 * ramp(-13, -26, z)
  const t = x > RW.x2 ? ramp(1.2, 7, z) : x > 6.9 ? (z > RW.z + 0.11 ? 1 : 0) : x < -6.9 ? ramp(-4.9, 4.4, z) : z > 0 ? 1 : 0
  const far = Math.max(0, Math.hypot(x, z) - 24), roll = (Math.sin(x * 0.11 + 1) + Math.sin(z * 0.13 + x * 0.05)) * 0.12 * clamp01(far / 12)
  return lerp(rear, front, t) + roll * (z > 13 && z < 26 ? 0 : 1)
}
const inBed = (x: number, z: number) => z > 4.7 && z < bedEdge(x) + 0.12 && Math.abs(x) > 1.62 && x < 8.3 && x > -7.9
const bedEdge = (x: number) => 6.35 + 0.22 * Math.sin(x * 0.9 + 0.6) + 0.35 * ramp(5.6, 7.4, Math.abs(x))
/** Stepping stones from the garden steps to the front walk */
const STEP = (i: number): [number, number] => { const t = i / 11; return [lerp(9.24, 1.15, t), 6.05 + 3.1 * Math.sin(t * 1.5)] }
/** Where grass grows, or null */
function grass(x: number, z: number): number | null {
  if (z > 13.95 && z < 15.45) return null
  if (z > 16.75 && z < 25.2) return null
  if (Math.abs(x) < 0.8 && z > 4 && z < 14) return null
  if (x > -7.05 && x < 7.05 && z > -4.95 && z < 4.9) return null
  if (inBed(x, z)) return null
  if (z > 5.8 && z < 9.6 && x > 0.8 && x < 9.6) for (let i = 0; i < 12; i++) { const [a, b] = STEP(i); if (Math.hypot(x - a, (z - b) * 1.25) < 0.25) return null }
  if (x > 6.9 && x < 8.2 && z > -5 && z < RW.z + 0.1) return null
  if (x > RW.x0 - 0.05 && x < RW.x3 + 0.05 && z > RW.foot - 0.4 && z < 5.7) return null
  if (x > RW.x3 - 0.1 && x < 11.46 && z > 1.15 && z < 5.85) return null
  if (x > 3.3 && x < 5.9 && z < -4.7 && z > -6.5) return null
  if (x > -7.05 && x < -0.3 && z < -4.7 && z > -6.05) return null
  return ground(x, z)
}

export const exterior: SceneDef = {
  id: 'exterior',
  build({ stage, style, density }: BuildContext): SceneInstance {
    stage.lapse = false
    const dusk = style === 'dusk', house = buildHouse(stage), m = house.mats
    // Dozens of large textures are baked here: let the driver free its scratch targets between steps, or late ones (and the first sky light) can come out black
    const drain = () => stage.mats.baker.finish()
    drain(); lot(stage, m); drain(); hardscape(stage, m); drain(); planting(stage, density)
    neighbour(stage, m, [-27, -0.75, 1.5], 0.06, '#a9aca3', '#2a3338'); neighbour(stage, m, [-50, -0.6, 4], -0.05, '#d8ccb0', '#3b2c25'); neighbour(stage, m, [33, -0.9, 3], -0.08, '#b9b7ab', '#23302b'); neighbour(stage, m, [-14, -1, 38], Math.PI, '#dcd6c6', '#26313c')
    opening(stage, m, house.panels, house.section)
    if (dusk) setHouseGlow(stage.group, 1)
    const night: Lamp[] = [
      { pos: [0, 2.32, 5.62], target: [0, 0, 5.9], intensity: 26, angle: 1.25, shadow: true, distance: 7, color: '#ffc07a' }, { pos: [-1.7, 1.15, 12.7], target: [-1.3, -0.9, 12.4], intensity: 26, angle: 1.35, shadow: true, distance: 8, color: '#ffbf78' },
      ...[-6.2, -3.9, 3.9, 6.2].map((x): Lamp => ({ pos: [x, -0.45, 6.05], target: [x * 0.98, 4.2, 4.8], intensity: 15, angle: 0.62, penumbra: 1, distance: 8, color: '#ffc98c' })), { pos: [11.4, -1.2, 3.4], target: [16.2, 6, 7], intensity: 18, angle: 0.8, distance: 11, color: '#ffd29a' },
    ]
    return {
      camera: [
        { p: 0, pos: [12.6, 0.9, 20.2], look: [-1.4, 2.9, 3.4], fov: 36, blur: 0.2, focus: 17, exposure: 1.05 },
        { p: 0.25, pos: [12.4, 0.95, 14.2], look: [0.6, 2.4, 2.6], fov: 38, blur: 0.2, focus: 14, exposure: 1.05 },
        { p: 0.5, pos: [15.4, 1.4, 7], look: [5, 2.15, 0.35], fov: 47, blur: 0.08, focus: 11, exposure: 1.05 },
        { p: 0.7, pos: [17.3, 1.5, 1], look: [6.6, 1.5, -0.8], fov: 49, blur: 0.05, focus: 10, exposure: 1.05 },
        { p: 0.85, pos: [17.7, 1.5, -1], look: [6.8, 1.4, -1], fov: 49, blur: 0.05, focus: 10.7, exposure: 1.08 },
        { p: 1, pos: [17.2, 1.5, -1.1], look: [6.8, 1.35, -1.1], fov: 49, blur: 0.05, focus: 10.2, exposure: 1.08 },
      ],
      lamps: () => (dusk ? night : []),
      // the back of the house faces away from the afternoon sun: its still is taken in the morning (p just below 0)
      sun: (p) => (dusk ? { dir: [-0.8, 0.16, 0.3], day: 0, dusk: 0.8, color: '#93a9dc', intensity: 4, cloud: 0.55 } : { dir: p < 0 ? REAR_SUN : FRONT_SUN, day: 0.92, cloud: 1, color: '#ffe6c8', intensity: 14 }),
      notes: [{ p: [0.8, 1], at: [7, 4.35, -2.8], text: 'Bathroom' }, { p: [0.8, 1], at: [7, 1.35, -2], text: 'Kitchen' }, { p: [0.8, 1], at: [7, -1.6, -0.8], text: 'Basement' }, { p: [0.8, 1], at: [6.9, 0.4, -7], text: 'Deck' }],
      stills: {
        hero: { p: 0, pos: [12.6, 0.9, 20.2], look: [-1.4, 2.9, 3.4], fov: 36, blur: 0.2, focus: 17, exposure: dusk ? 2.6 : 1.05 },
        card: { p: 0, pos: [8.6, 0.75, 17.2], look: [0.3, 2.35, 4.2], fov: 41, blur: 0.2, focus: 15, exposure: dusk ? 2.6 : 1.05 },
        dusk: { p: 0, pos: [10.2, 0.8, 17.4], look: [-0.5, 2.5, 3.6], fov: 37, blur: 0.2, focus: 16, exposure: dusk ? 2.6 : 1.05 },
        section: { p: 1, pos: [17.2, 1.5, -1.1], look: [6.8, 1.35, -1.1], fov: 49, blur: 0.05, focus: 10.2, exposure: 1.08 },
        rear: { p: -0.001, pos: [14.2, -0.3, -18.6], look: [0.6, 2.15, -4], fov: 43, blur: 0.12, focus: 18, exposure: dusk ? 2.8 : 0.84 },
      },
    }
  },
}

/** Panels lift off top to bottom and slide north out of frame; the cut structure appears behind them. */
function opening(stage: Stage, m: Mats, panels: THREE.Group[], section: THREE.Object3D[]) {
  const win: [number, number][] = [[0.55, 0.635], [0.61, 0.695], [0.67, 0.75]], M = stage.mats
  // the planting strip over the foundation cut leaves with the basement panel
  const lid = new Kit(stage, m), L = (a: V3, b: V3, mat: Parameters<Kit['add']>[0]) => lid.add(mat, at(box(b[0] - a[0], b[1] - a[1], b[2] - a[2], { bevel: 0.002 }), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2))
  L([7.02, -2.9, -4.9], [8.08, -2.79, 3.2], M.surface('gravel', { scale: 0.7 })); L([7.02, -3.5, -4.9], [8.08, -2.9, 3.2], M.surface('soil')); L([8.08, -3, -4.9], [8.1, -2.77, 3.2], m.iron); L([7.02, -3, -4.92], [8.1, -2.77, -4.9], m.iron)
  lid.build(panels[2])
  panels.forEach((g, i) => stage.tween((p) => {
    const t = seg(p, ...win[i]), up = smooth(clamp01(t / 0.3)), out = smooth(clamp01((t - (i === 2 ? 0.16 : 0)) / 0.3)), go = inCubic(clamp01((t - 0.22) / 0.78))
    g.visible = t < 1; g.position.set(0.85 * out, (i === 2 ? 0.95 : 0.1) * up, -15 * go); g.rotation.set(0, 0.03 * out, -0.02 * out * (1 - go))
  }))
  // painter's tape marks the three cuts before anything moves
  const tape = M.plain({ color: '#2f6fc4', rough: 0.75 })
  PANEL_RECTS.forEach(([a, b, c, d], i) => { const w = 0.05, x = 7.021, e = 0.03, cy = (b + d) / 2, cz = (a + c) / 2, H = d - b - 2 * e, L = c - a - 2 * e; [[cy, a + e, H, w], [cy, c - e, H, w], [b + e, cz, w, L], [d - e, cz, w, L]].forEach(([y, z, h, l], k) => stage.add(stage.mesh(box(0.0015, h, l, { bevel: 0 }), tape, [x, y, z]), { in: stagger(i * 4 + k, 12, 0.36, 0.53, 0.2), grow: 0.01 }, panels[i])) })
  section.forEach((o) => stage.show(o, 0.54))
}

// ---- ground ------------------------------------------------------------------------------------------------

function grid(xs: number[], zs: number[], y: (x: number, z: number) => number, shade?: (x: number, z: number) => [number, number, number]): THREE.BufferGeometry {
  const P: number[] = [], C: number[] = [], I: number[] = [], w = xs.length
  for (const z of zs) for (const x of xs) { P.push(x, y(x, z), z); C.push(...(shade?.(x, z) ?? [1, 1, 1])) }
  for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < w - 1; i++) { const a = j * w + i; I.push(a, a + w, a + 1, a + 1, a + w, a + w + 1) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I); g.computeVertexNormals()
  const uv = new Float32Array(P.length / 3 * 2); for (let i = 0; i < uv.length / 2; i++) { uv[i * 2] = P[i * 3]; uv[i * 2 + 1] = P[i * 3 + 2] } g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  return g
}
const lines = (a: number, b: number, near: [number, number], step: number, extra: number[]) => { const s = new Set<number>(extra.map((q) => +q.toFixed(3))); for (let q = near[0]; q <= near[1] + 1e-6; q += step) s.add(+q.toFixed(3)); let d = step; for (let q = near[1]; q < b; q += d) { s.add(+q.toFixed(3)); d *= 1.25 } s.add(b); d = step; for (let q = near[0]; q > a; q -= d) { s.add(+q.toFixed(3)); d *= 1.25 } s.add(a); return [...s].sort((p, q) => p - q) }
/** Broad tone changes in the turf: mowing bands, dry spots, shade against walls */
const tone = (x: number, z: number) => { const band = Math.sin((x * 0.86 + z * 0.5) * Math.PI / 0.62) > 0 ? 0.035 : -0.035, n = Math.sin(x * 0.7 + Math.sin(z * 0.9) * 1.4) * Math.sin(z * 0.6 + x * 0.23 + 2); return 1 + band + n * 0.09 }

function lot(stage: Stage, m: Mats) {
  const M = stage.mats, xs = lines(-95, 95, [-16, 18], 0.5, [-7.02, -6.9, 6.9, 6.99, 7.0, 8.09, 8.1, RW.x0 + 0.1, RW.x1 - 0.1, RW.x2 + 0.1, RW.x3 - 0.12, RW.x3 - 0.08, 3.3, 3.5, 5.7, 5.9]), zs = lines(-90, 16.7, [-14, 16], 0.5, [-4.92, -4.91, -4.78, -4.7, 3.2, 3.21, RW.z + 0.08, RW.z + 0.14, 4.7, 4.78, 1.3, 1.6, 5.6, -6.3, -6.5])
  const y = (x: number, z: number) => {
    if (x > -6.95 && x < 6.95 && z > -4.75 && z < 4.75) return -3.75
    if (x >= 6.95 && x <= 8.095 && z >= -4.915 && z <= 3.205) return -3.5 // pit under the removable strip
    if (x > RW.x1 - 0.15 && x < RW.x2 + 0.15 && z > RW.foot && z < 5.6) return -2.95 + ramp(0, 1, (z - RW.foot) / 4) * 2
    if (x > 3.4 && x < 5.8 && z < -4.75 && z > -6.4) return -2.95
    return ground(x, z) - (inBed(x, z) ? 0.03 : 0)
  }
  const turf = M.surface('turf', { vertexColors: true })
  stage.add(stage.mesh(grid(xs, zs, y, (x, z) => { const t = tone(x, z), wall = Math.max(Math.abs(x) - 7, Math.abs(z) - 4.8), k = t * lerp(0.55, 1, clamp01(wall / 0.6 + 0.1)); return [k, k * 1.01, k * 0.97] }), turf))
  stage.add(stage.mesh(grid(lines(-95, 95, [-16, 16], 4, []), lines(25, 100, [25, 40], 3, []), (x, z) => ground(x, z)), turf))
}

const S = (k: Kit, mat: Parameters<Kit['add']>[0], a: V3, b: V3, bevel = 0.004, uv?: [number, number]) => k.add(mat, at(box(b[0] - a[0], b[1] - a[1], b[2] - a[2], { bevel, uv }), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2))

function hardscape(stage: Stage, m: Mats) {
  const M = stage.mats, k = new Kit(stage, m), r = rng(42), asphalt = M.surface('asphalt'), mulch = M.surface('mulch'), walk = M.surface('concrete', { k: [0.15, 0.08, 0, 0], color: '#f2efe8' })
  // street, curb, sidewalk
  k.add(asphalt, at(metricUV(new THREE.PlaneGeometry(190, 8.4), 'x'), 0, -1.17, 21, -Math.PI / 2))
  for (let x = -60; x < 60; x += 3) for (const z of [16.72, 25.02]) S(k, walk, [x + 0.004, -1.4, z], [x + 2.996, -1.03, z + 0.16], 0.02)
  for (let x = -60; x < 60; x += 1.5) S(k, walk, [x + 0.004, -1.12, 14], [x + 1.496, -1.005, 15.4], 0.008, [r() * 3, r() * 3])
  // bluestone front walk
  for (let z = 7.22; z < 13.95;) { const d = Math.min(14 - z, 0.42 + r() * 0.34), c = -0.72 + 0.4 + r() * 0.64, y = ground(0, z + d / 2) + 0.022; for (const [a, b] of [[-0.72, c], [c, 0.72]]) k.add(m.stone, at(box(b - a - 0.012, 0.05, d - 0.012, { bevel: 0.005, uv: [r() * 2, r() * 2] }), (a + b) / 2, y - 0.025 + (r() - 0.5) * 0.004, z + d / 2, 0.078 * ramp(8.4, 9.5, z), 0, 0)); z += d }
  // stepping stones
  for (let i = 0; i < 12; i++) { const [x, z] = STEP(i), w = 0.5 + r() * 0.12, s = new THREE.Shape(); for (let a = 0; a < 7; a++) { const q = (a / 7) * 6.283 + r() * 0.35, d = w * (0.46 + r() * 0.1); if (a) s.lineTo(Math.cos(q) * d, Math.sin(q) * d * 0.78); else s.moveTo(Math.cos(q) * d, Math.sin(q) * d * 0.78) } const g = new THREE.ExtrudeGeometry(s, { depth: 0.04, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.01, bevelSegments: 1 }); k.add(m.stone, at(metricUV(g, 'x', [r() * 2, r()]), x, ground(x, z) - 0.028, z, -Math.PI / 2, 0, r() * 6)) }
  // mulch beds with brick edging
  for (const [a, b] of [[-7.8, -1.6], [1.6, 8.26]]) { const xs = Array.from({ length: 40 }, (_, i) => lerp(a, b, i / 39)), g = grid(xs, Array.from({ length: 9 }, (_, i) => i / 8), () => 0), p = g.attributes.position as THREE.BufferAttribute, uv = g.attributes.uv as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) { const x = p.getX(i), t = p.getZ(i), z = lerp(Math.abs(x) > 7 ? 3.45 : 4.72, bedEdge(x), t); p.setXYZ(i, x, ground(x, Math.max(z, 4.9)) + 0.075 * Math.sin(Math.min(1, t * 1.02) * Math.PI) ** 0.6 + 0.012 + 0.02 * Math.sin(x * 9 + z * 5), z); uv.setXY(i, x, z) } g.computeVertexNormals(); k.add(mulch, g); for (let x = a + 0.1; x < b; x += 0.1) { const z = bedEdge(x); k.brick(new THREE.Matrix4(), [x, ground(x, z) + 0.012, z + 0.05], [1.45, 0.42, 1.8], 0, 0); } }
  { const g = grid(Array.from({ length: 30 }, (_, i) => lerp(-7, -0.35, i / 29)), [-6, -5.8, -5.4, -5, -4.8], (_, z) => -2.8 + 0.07 * Math.sin(clamp01((z + 6) / 1.3) * 3.14)); k.add(mulch, g) }
  { const g = grid(Array.from({ length: 7 }, (_, i) => RW.x3 - 0.05 + i * 0.22), Array.from({ length: 16 }, (_, i) => 1.2 + i * 0.31), (x, z) => ground(x, z) + 0.05 * Math.sin(clamp01((x - RW.x3 + 0.1) / 1.4) * 3.0) + 0.004); k.add(mulch, g) }
  S(k, walk, [3.42, -3.05, -6.38], [5.78, -2.862, -4.82], 0.01); k.add(m.iron, at(box(0.5, 0.02, 0.8), 4.6, -2.855, -5.25))
  // stone retaining wall, cheek walls and steps
  const stones: FieldItem[] = [], tint = ['#ffffff', '#d9d2c6', '#c5bfb6', '#efe2cc', '#b3aca4', '#d2c0a8']
  const course = (x0: number, z0: number, x1: number, z1: number, base: number, top: (t: number) => number, depth: number) => { // dry-laid courses along a line
    const L = Math.hypot(x1 - x0, z1 - z0), ry = -Math.atan2(z1 - z0, x1 - x0); let y = base
    for (let c = 0; c < 40 && y < Math.max(top(0), top(1)) - 0.03; c++) { const h = 0.1 + r() * 0.1; for (let s = -r() * 0.2; s < L - 0.02;) { const w = Math.min(0.2 + r() * 0.34, L - s + 0.02), a = Math.max(0, s), t = (a + (s + w - a) / 2) / L, hh = Math.min(h, top(t) - y); if (hh > 0.04 && s + w - a > 0.05) stones.push({ p: [lerp(x0, x1, t), y + hh / 2, lerp(z0, z1, t)], r: [(r() - 0.5) * 0.03, ry + (r() - 0.5) * 0.04, (r() - 0.5) * 0.025], s: [(s + w - a - 0.008) / 0.3, (hh - 0.006) / 0.14, (depth + (r() - 0.5) * 0.05) / 0.3], color: tint[Math.floor(r() * 6)] }); s += w } y += h }
  }
  const slope = (t: number, z0: number, z1: number, west: boolean) => { const z = lerp(z0, z1, t), i = Math.floor((z - RW.foot) / (RW.run * 3) + 1e-6); return west && z > RW.z - 0.12 ? -0.46 : Math.min(-0.46, -2.8 + (i + 1) * 3 * riser + 0.3) }
  course(7.02, RW.z + 0.17, RW.x0 + 0.1, RW.z + 0.17, -2.95, () => -0.46, 0.32)
  const zt = RW.foot + RW.n * RW.run
  for (const x of [(RW.x0 + RW.x1) / 2, (RW.x2 + RW.x3) / 2]) {
    const west = x < 9, cuts = [RW.foot - 0.35, ...Array.from({ length: 5 }, (_, i) => RW.foot + i * 3 * RW.run), zt + 0.1].filter((z) => !west || z < RW.z - 0.12); if (west) cuts.push(RW.z - 0.12, zt + 0.1)
    for (let i = 1; i < cuts.length; i++) { const z0 = cuts[i - 1], z1 = cuts[i], y = slope(0.5, z0, z1, west); if (z1 - z0 < 0.08) continue; course(x, z0, x, z1, -2.95, () => y, 0.34); S(k, m.stone, [x - 0.21, y - 0.005, z0 - 0.03], [x + 0.21, y + 0.055, z1 + 0.012], 0.008, [i * 0.7, x]) }
  }
  S(k, m.stone, [7.03, -0.465, RW.z - 0.04], [RW.x0 - 0.03, -0.405, RW.z + 0.38], 0.008)
  for (let i = 0; i < RW.n; i++) { const y = -2.8 + (i + 1) * riser, z = RW.foot + i * RW.run; S(k, m.stone, [RW.x1 - 0.02, y - 0.05, z - 0.025], [RW.x2 + 0.02, y, z + RW.run + 0.02], 0.007, [i * 0.4, i * 0.77]); S(k, M.surface('fieldstone', { color: '#cfc8bd' }), [RW.x1 - 0.02, y - riser - 0.05, z], [RW.x2 + 0.02, y - 0.05, z + RW.run + 0.1], 0.003, [i * 0.5, i * 0.3]) }
  stage.field(box(0.3, 0.14, 0.3, { bevel: 0.016 }), M.surface('fieldstone'), stones, { uvJitter: [1.6, 1.6] })
  k.add(M.surface('soil'), at(box(1.3, 2.35, 0.1), 7.65, -1.75, RW.z + 0.3))
  // lamp post by the walk, mailbox at the curb, condenser behind the house
  const lp: V3 = [-1.7, ground(-1.7, 12.7), 12.7], PL = (g: THREE.BufferGeometry, mat = m.iron) => k.add(mat, at(g, ...lp)); PL(lathe([[0.075, -0.1], [0.075, 0.05], [0.055, 0.09], [0.05, 0.4], [0.062, 0.43], [0.04, 0.47], [0.034, 1.72], [0.05, 1.76], [0.03, 1.8], [0, 1.8]], 20)); PL(at(cyl(0.009, 0.009, 0.46, 8, 'x'), 0, 1.6, 0)); lantern(k, [lp[0], lp[1] + 1.82, lp[2]], 0.105, 0.3)
  const mb: V3 = [-2.6, ground(-2.6, 16.35), 16.35], MB = (g: THREE.BufferGeometry, mat = m.white) => k.add(mat, at(g, ...mb)); MB(at(box(0.1, 1.35, 0.1, { bevel: 0.006 }), 0, 0.6, 0)); MB(at(box(0.09, 0.09, 0.62, { bevel: 0.006 }), 0, 1.0, 0.16)); MB(at(box(0.05, 0.36, 0.05, { bevel: 0.004 }), 0, 0.86, 0.17, 0.78)); MB(at(lathe([[0, 1.37], [0.075, 1.27], [0.075, 1.25], [0, 1.25]], 4), 0, 0.02, 0, 0, Math.PI / 4))
  { const s = new THREE.Shape(); s.moveTo(-0.085, 0); s.lineTo(0.085, 0); s.lineTo(0.085, 0.11); s.absarc(0, 0.11, 0.085, 0, Math.PI, false); s.lineTo(-0.085, 0); const g = new THREE.ExtrudeGeometry(s, { depth: 0.48, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 2, curveSegments: 14 }); MB(at(metricUV(g), 0, 1.055, -0.02), m.door); MB(at(box(0.008, 0.16, 0.03), 0.094, 1.2, 0.08), M.plain({ color: '#a5231c', rough: 0.4 })) }
  { const c: V3 = [-6.1, -2.76, -5.5], q = M.plain({ color: '#8d8f8b', rough: 0.55 }), C = (g: THREE.BufferGeometry, mat = q) => k.add(mat, at(g, ...c)); C(at(box(1, 0.08, 1, { bevel: 0.01 }), 0, 0, 0), m.concrete); C(at(box(0.62, 0.68, 0.62, { bevel: 0.01 }), 0, 0.42, 0), m.iron); for (let i = 0; i < 17; i++) C(at(box(0.76, 0.012, 0.76, { bevel: 0.002 }), 0, 0.12 + i * 0.038, 0)); for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) C(at(box(0.05, 0.74, 0.05), x * 0.37, 0.42, z * 0.37)); C(at(box(0.8, 0.05, 0.8, { bevel: 0.02 }), 0, 0.79, 0)); C(at(cyl(0.3, 0.3, 0.02, 32), 0, 0.815, 0), m.iron); for (let i = 1; i < 7; i++) C(at(new THREE.TorusGeometry(i * 0.048, 0.003, 5, 36), 0, 0.83, 0, Math.PI / 2)) }
  // doormat and planters on the stoop
  k.add(M.surface('kraft', { color: '#a5906c' }), at(box(0.82, 0.018, 0.5, { bevel: 0.004 }), 0, -0.02, 5.2))
  for (const s of [-1, 1]) { const g = lathe([[0, 0], [0.15, 0], [0.155, 0.03], [0.13, 0.05], [0.185, 0.36], [0.205, 0.375], [0.205, 0.41], [0.18, 0.41], [0.17, 0.36], [0, 0.36]], 36); k.add(M.plain({ color: '#2b2d2e', rough: 0.55 }), at(g, s * 1.24, -0.03, 5.28)) }
  k.build()
  fence(stage)
}

/** Board-on-board cedar fence along the back and part of the sides */
function fence(stage: Stage) {
  const M = stage.mats, r = rng(12), items: FieldItem[] = [], rails: THREE.BufferGeometry[] = [], post = M.surface('cedar', { cA: '#a3978a', cB: '#7b7065', color: '#d8d0c4' })
  const line = (a: [number, number], b: [number, number]) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.round(L / 0.115), ry = -Math.atan2(b[1] - a[1], b[0] - a[0]), nx = Math.sin(ry), nz = Math.cos(ry); for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, x = lerp(a[0], b[0], t), z = lerp(a[1], b[1], t), s = i % 2 ? 0.045 : -0.045; items.push({ p: [x + nx * s, ground(x, z) + 0.96 + (r() - 0.5) * 0.012, z + nz * s], r: [0, ry, Math.PI / 2 + (r() - 0.5) * 0.008], color: ['#ffffff', '#d8cfc2', '#c4b7a6', '#e8ddcc'][Math.floor(r() * 4)] }) } for (let i = 0; i <= Math.round(L / 2.4); i++) { const t = i / Math.round(L / 2.4), x = lerp(a[0], b[0], t), z = lerp(a[1], b[1], t); rails.push(at(box(0.1, 2.1, 0.1, { grain: 'y' }), x, ground(x, z) + 0.95, z, 0, ry), at(box(0.13, 0.03, 0.13), x, ground(x, z) + 2.02, z, 0, ry)) } }
  line([-20, -21], [21, -21]); line([-20, -21], [-20, -4]); line([21, -21], [21, -7])
  stage.field(box(1.84, 0.14, 0.018, { bevel: 0.002 }), M.surface('cedar', { cA: '#a3978a', cB: '#7b7065', color: '#e9e2d8' }), items, { uvJitter: [2.4, 0.6] }); stage.add(stage.mesh(merge(rails), post))
}

// ---- planting ------------------------------------------------------------------------------------------------

function planting(stage: Stage, density: number) {
  const g = new Garden(stage, density), r = rng(77), G = (x: number, z: number): V3 => [x, ground(x, z), z]
  // specimen trees: the first one frames the hero from the right
  g.tree({ p: G(15.2, 11.8), h: 11.8, r: 4.6, seed: 11, n: 9000, card: 0.4, hue: GREEN.oak, trunk: 0.27, clear: 0.3, limbs: 11 })
  g.tree({ p: G(-13.5, -2.5), h: 14.5, r: 5.8, seed: 23, n: 11500, card: 0.4, hue: GREEN.maple, trunk: 0.3, clear: 0.24, limbs: 11 })
  g.tree({ p: G(-14.5, 10.5), h: 7.6, r: 3.1, seed: 31, n: 6000, card: 0.29, hue: GREEN.maple, trunk: 0.14, clear: 0.28 })
  g.tree({ p: G(1.5, -24), h: 17, r: 6.2, seed: 37, n: 4200, card: 0.72, hue: GREEN.oak }); g.tree({ p: G(-9, -18), h: 14.5, r: 5.4, seed: 41, n: 4200, card: 0.7, hue: GREEN.far })
  // wood lots around the block, coarser the farther they are
  const belt: [number, number, number][] = [[13, -27, 17], [21, -26, 15], [-16, -27, 16], [-25, -24, 14], [-3, -30, 18], [6, -33, 17], [28, -18, 15], [36, -12, 16], [31, -30, 17], [-34, -20, 16], [-40, -9, 15], [-38, 12, 13], [-60, -6, 17], [-62, 12, 15], [-47, -22, 17], [-20, -38, 18], [15, -40, 18], [27, 10, 13], [44, 4, 16], [42, 22, 15], [-22, 31, 13], [2, 34, 15], [16, 31, 14], [28, 34, 15], [-38, 32, 15], [-6, 46, 16], [12, 47, 17], [-72, 2, 18], [-78, 20, 17], [-70, -20, 19], [-54, 34, 16]]
  belt.forEach(([x, z, h], i) => g.tree({ p: G(x, z), h: h * (0.92 + r() * 0.16), r: h * (0.33 + r() * 0.07), seed: 100 + i, n: 950, card: 1.25, hue: i === 9 || i === 21 ? GREEN.turning : i % 3 === 2 ? GREEN.maple : GREEN.far, clear: 0.14, limbs: 7 }))
  for (const [x, z, h] of [[-19.4, -8, 7], [-20, -12, 8.5], [-19.6, -16, 7.6], [22.4, -13, 8], [22.6, -17, 9], [22.2, -9.6, 7]]) g.conifer(G(x, z), h, h * 0.24, 420, 0.95, x + z)
  // foundation planting in front
  for (const [x, z, s] of [[-6.7, 5.55, 1.9], [7.15, 5.5, 1.9]]) g.conifer(G(x, z), s, 0.5, 520, 0.34, x, GREEN.fir)
  for (const [x, z, s, q] of [[-5.75, 6.05, 0.4, 1], [-3.92, 5.95, 0.43, 2], [-2.2, 5.9, 0.4, 3], [2.2, 5.9, 0.4, 4], [3.92, 5.95, 0.43, 5], [5.75, 6.05, 0.4, 6]]) g.boxwood(G(x, z), s, 0.94, q)
  for (const [x, z, c, q] of [[-4.85, 5.5, '#aeb9e2', 1], [-3.02, 5.45, '#c7c4e0', 2], [3.02, 5.45, '#b3bce4', 3], [4.85, 5.5, '#cfc6e2', 4]] as [number, number, string, number][]) g.hydrangea(G(x, z), 0.5, c, q)
  for (let x = -7.4; x < 7.9; x += 0.42) if (Math.abs(x) > 1.8) g.clump([x, ground(x, 6.2) + 0.01, bedEdge(x) - 0.24 + (r() - 0.5) * 0.08], 0.26, 0.42, Math.round(x * 10) + 90)
  for (const s of [-1, 1]) g.boxwood([s * 1.24, 0.3, 5.28], 0.235, 1, 9 + s, GREEN.box, 0.02)
  // back foundation and the stone wall
  for (const [x, q] of [[-4.6, 1], [-3.3, 2], [-2.0, 3], [-0.9, 4]]) if (q % 2) g.boxwood([x, -2.78, -5.45], 0.4, 0.9, q + 20); else g.hydrangea([x, -2.78, -5.45], 0.46, '#e6e4d6', q + 9)
  for (let i = 0; i < 6; i++) g.clump([7.25 + i * 0.18, -0.5, 3.95 + (i % 2) * 0.2], 0.34, 0.45, i + 300)
  for (const [x, z, q] of [[10.75, 1.75, 1], [10.8, 3.35, 2], [10.75, 4.95, 3]]) g.boxwood(G(x, z), 0.38, 0.88, q + 40); for (const [x, z, q] of [[10.8, 2.55, 4], [10.85, 4.15, 5]]) g.hydrangea(G(x, z), 0.42, '#e8e6da', q + 40)
  for (let i = 0; i < 11; i++) g.clump(G(11.28 + 0.1 * Math.sin(i * 1.9), 1.35 + i * 0.41), 0.26, 0.42, i + 320)
  // lawn: dense where the camera travels, thinner behind
  g.lawn({ x: [-14, 13.5], z: [5, 14], n: 40000, seed: 5, where: grass, shade: tone, w: 0.25, h: 0.062 })
  g.lawn({ x: [8, 17], z: [-8, 14], n: 20000, seed: 6, where: grass, shade: tone, w: 0.25, h: 0.066 })
  g.lawn({ x: [-12, 14], z: [15.4, 16.7], n: 3000, seed: 7, where: grass, shade: tone, w: 0.23, h: 0.075 })
  g.lawn({ x: [-14, 18], z: [-18, 5], n: 13000, seed: 8, where: grass, shade: tone, w: 0.3, h: 0.075 })
  const near = (x: number, z: number) => (x > -14 && x < 13.5 && z > 5 && z < 14) || (x > 8 && x < 17 && z > -8 && z < 14) || (x > -14 && x < 18 && z > -18 && z < 5) || (x > -12 && x < 14 && z > 15.4 && z < 16.7)
  g.meadow({ x: [-46, 40], z: [-32, 38], n: 52000, seed: 12, where: (x, z) => (near(x, z) ? null : grass(x, z)), size: 0.42, h: 0.085 })
  // the lawns down the block, seen over the deck railing: fewer, bigger tufts
  for (const [x0, x1, z1, n, seed] of [[40, 94, 90, 30000, 13], [-94, -46, 38, 17000, 14]]) g.meadow({ x: [x0, x1], z: [-44, z1], n, seed, where: grass, size: 0.8, h: 0.11 })
  g.fallen(420, 9, (q) => { for (;;) { const x = lerp(-13, 17, q()), z = lerp(-10, 15.6, q() ** 0.6), y = grass(x, z); if (y !== null && z > (x > 8 ? -8 : 6)) return [x, y + 0.045, z] } })
  g.plant()
}

// ---- neighbours ------------------------------------------------------------------------------------------------

/** A simpler two-storey house for the middle distance. */
function neighbour(stage: Stage, m: Mats, p: V3, ry: number, siding: string, shutter: string) {
  const M = stage.mats, W = 5.6, D = 4, H = 5.6, R = 8.3, base = new THREE.Matrix4().makeRotationY(ry).setPosition(...p), k = new Kit(stage, { ...m, siding: M.surface('vinylLap', { color: siding, vertexColors: true }) }, base), F = (x: number, z: number, a: number) => new THREE.Matrix4().makeRotationY(a).setPosition(x, 0, z), shut = M.plain({ color: shutter, rough: 0.6 }), pitch = (R - H) / D
  const s = F(0, D, 0), n = F(0, -D, Math.PI), e = F(W, 0, Math.PI / 2), w = F(-W, 0, -Math.PI / 2), row = (y0: number, y1: number, xs: number[]) => xs.map((x) => [x - 0.45, y0, x + 0.45, y1] as [number, number, number, number]), up = row(3.6, 5, [-4.1, -2, 0, 2, 4.1]), lo = row(0.75, 2.35, [-4.1, -2, 2, 4.1]), side = row(3.6, 5, [-1.9, 1.9]).concat(row(0.75, 2.35, [-1.9, 1.9]))
  const wallOf = (f: THREE.Matrix4, hw: number, cut: typeof up, gable: boolean) => { k.laps(k.m.siding, laps({ u: (y) => { const q = gable && y > H ? Math.max(0, (R - 0.05 - y) / pitch) : hw; return [-Math.min(hw, q), Math.min(hw, q)] }, y: [-1.2, gable ? R - 0.1 : H], grid: -1.2, e: 0.17, lip: 0.02, cut }), f); cut.forEach((c, i) => { win(k, f, c, { simple: true, cover: 'none', seed: i, nook: 0.5 }); for (const q of [c[0] - 0.36, c[2] + 0.02]) k.add(shut, at(box(0.32, c[3] - c[1], 0.03, { bevel: 0 }), q + 0.17, (c[1] + c[3]) / 2, 0.045), f) }); for (const u of [-hw, hw]) k.add(m.white, at(box(0.14, H + 1.2, 0.04, { bevel: 0 }), u - Math.sign(u) * 0.07, (H - 1.2) / 2, 0.02), f) }
  wallOf(s, W, [...up, ...lo, [-0.5, 0, 0.5, 2.15]], false); wallOf(n, W, [...up, ...lo], false); wallOf(e, D, side, true); wallOf(w, D, side, true)
  k.add(shut, at(doorSlab(0.98, 2.13), -0.49, 0, -0.03), s); k.add(m.concrete, at(box(2.2, 1.2, 1.3), 0, -0.62, 0.65), s); k.add(m.white, at(box(2.3, 0.3, 1.2), 0, 2.6, 0.6), s); for (const x of [-1, 1]) k.add(m.white, at(cyl(0.09, 0.1, 2.45, 16), x, 1.2, 1.05), s)
  const L = Math.hypot(D + 0.35, (D + 0.35) * pitch), y = H - 0.35 * pitch, B = (o: V3, x: V3, yy: V3) => { const X = new THREE.Vector3(...x), Y = new THREE.Vector3(...yy).normalize(); return new THREE.Matrix4().makeBasis(X, Y, X.clone().cross(Y)).setPosition(...o) }
  shingles(k, B([0, y + 0.06, D + 0.35], [1, 0, 0], [0, pitch, -1]), [-W - 0.3, W + 0.3], L, { tabs: false }); shingles(k, B([0, y + 0.06, -D - 0.35], [-1, 0, 0], [0, pitch, 1]), [-W - 0.3, W + 0.3], L, { tabs: false }); ridgeCaps(k, [-W - 0.3, R + 0.06, 0], [W + 0.3, R + 0.06, 0], Math.atan(pitch))
  for (const z of [-1, 1]) k.add(m.white, at(box(2 * W + 0.6, 0.24, 0.36, { bevel: 0 }), 0, H - 0.2, z * (D + 0.17))); const an = Math.atan(pitch); for (const f of [e, w]) for (const q of [-1, 1]) k.add(m.white, at(box(L, 0.2, 0.3, { bevel: 0 }), q * (D + 0.35) / 2, (y + R) / 2 - 0.1, 0.15, 0, 0, -q * an), f)
  // the lots fall away toward the back: carry the foundation down to meet the ground
  k.add(m.brick, at(box(2 * W - 0.1, 2.8, 2 * D - 0.1, { bevel: 0 }), 0, -2.55, 0))
  k.add(m.brick, at(box(1.1, 2.6, 0.7, { bevel: 0 }), -2.4, R + 0.3, -0.5)); k.build()
}
