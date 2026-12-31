import * as THREE from 'three'
import { at, box, cyl, extrude, lathe, merge, metricUV, pipe, rng, softBox, tube, type V3 } from './geo'
import type { FieldItem, Stage } from '../engine/stage'
import type { LitMaterial } from '../engine/materials'
import type { Opening } from './envelope'
import { laserStand } from './bench'
import { letters } from './cellar'

/**
 * Work going in, the way a crew does it: boards screwed up and mudded in three coats, paint cut in and rolled, tile set in
 * a combed bed with spacers and grouted later, cabinet boxes clamped together before their doors go on, and the tools
 * that lie around meanwhile. Wall parts use the frame of the wall: x along it, y up, z into the room.
 */
type V2 = [number, number]
type Geo = THREE.BufferGeometry
type Frame = { g: THREE.Object3D; w: number; h: number }

// ---- swipes: mud and paint --------------------------------------------------------------------------

/** One pull of a knife or roller: a strip from a to b with slightly uneven edges and ends, in the plane of the wall. */
function swipe([x0, y0]: V2, [x1, y1]: V2, w: number, seed: number, rough = 0.006, /** Rounded, tapering ends: a dab over a screw */ dab = false): Geo {
  const r = rng(Math.round(seed * 97) + 3), L = Math.hypot(x1 - x0, y1 - y0), n = Math.max(dab ? 14 : 3, Math.round(L / 0.05)), ux = (x1 - x0) / L, uy = (y1 - y0) / L, pos: number[] = [], idx: number[] = [], ph = [r() * 6, r() * 6, r() * 6, r() * 6]
  for (let i = 0; i <= n; i++) { const t = (i / n) * L; for (const [k, s] of [[0, -1], [1, 1]] as const) { const e = (w / 2 + rough * (Math.sin(t * 9 + ph[k]) + 0.7 * Math.sin(t * 31 + ph[k + 2]) + (r() - 0.5))) * (dab ? Math.sqrt(1 - 0.86 * Math.abs((2 * i) / n - 1) ** 5) : 1), end = (i === 0 ? -1 : i === n ? 1 : 0) * rough * r() * 2; pos.push(x0 + ux * (t + end) - uy * s * e, y0 + uy * (t + end) + ux * s * e, 0) } if (i < n) idx.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setIndex(idx); g.computeVertexNormals(); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(pos.flatMap((_, i) => (i % 3 === 0 ? [pos[i], pos[i + 1]] : []))), 2)); return g
}
/** The parts of a line that do not cross an opening */
function clear(len: number, ops: V2[]): V2[] { let at0 = 0; const o: V2[] = []; for (const [a, b] of [...ops].sort((p, q) => p[0] - q[0])) { if (a - at0 > 0.03) o.push([at0, a]); at0 = Math.max(at0, b) } if (len - at0 > 0.03) o.push([at0, len]); return o }
const rowAt = (ops: Opening[], y: number): V2[] => ops.filter((q) => y > q[1] - 0.005 && y < q[3] + 0.005).map((q) => [q[0], q[2]])
const colAt = (ops: Opening[], x: number): V2[] => ops.filter((q) => x > q[0] - 0.005 && x < q[2] + 0.005).map((q) => [q[1], q[3]])

/**
 * Joint compound over seams and screws in three coats, each wider than the one before. `rows`: heights of the long seams,
 * `butts`: vertical joints as [x, y0, y1], `screws`: every screw head.
 */
export function mud(s: Stage, f: Frame, o: { openings?: Opening[]; rows: number[]; butts: [number, number, number][]; screws: V2[]; coats: number[]; until?: number; /** Width and colour of each coat: one narrow grey one for cement board */ widths?: number[]; tones?: string[] }) {
  const ops = o.openings ?? [], until = o.until ?? 9, tone = o.tones ?? ['#d9d4c8', '#e8e4da', '#f1eee7']
  o.coats.forEach((t, k) => {
    const z = 0.0004 + 0.0004 * k, end = o.coats[k + 1] ?? until
    // twice: a wider pass half as strong in colour, then the coat itself, so the mud feathers out into the board
    for (const thin of o.tones ? [0] : [0.03, 0]) {
    const w = (o.widths ?? [0.09, 0.19, 0.29])[k] + thin, g: Geo[] = [], q = rng(11)
    for (const y of o.rows) for (const [a, b] of clear(f.w, rowAt(ops, y))) for (let x = a; x < b - 0.02; x += 1.1) g.push(swipe([x, y], [Math.min(b, x + 1.16), y], w, x + y + k))
    for (const [x, y0, y1] of o.butts) for (const [a, b] of clear(f.h, colAt(ops, x))) { const p = Math.max(a, y0), q = Math.min(b, y1); if (q - p > 0.05) g.push(swipe([x, p], [x, q], w * 1.15, x + k)) }
    // corners and ceiling line, half a knife wide on this side
    for (const x of [w / 4, f.w - w / 4]) for (const [a, b] of clear(f.h, colAt(ops, x))) g.push(swipe([x, a], [x, b], w / 2, x + k * 2)); for (const [a, b] of clear(f.w, rowAt(ops, f.h - 0.02))) g.push(swipe([a, f.h - w / 4], [b, f.h - w / 4], w / 2, 3 + k))
    // screws: every spot keeps its place and character from coat to coat; now and then two are covered in one pull
    for (let i = 0; i < o.screws.length; i++) {
      const [x, y] = o.screws[i], nx = o.screws[i + 1], a = (q() - 0.5) * 0.3, l = (0.045 + 0.022 * k) * (0.6 + q()) + thin * 0.4, sw = (0.04 + 0.02 * k) * (0.7 + 0.7 * q()) + thin * 0.7, dx = (q() - 0.5) * 0.02
      if (q() < 0.3 && nx && Math.abs(nx[0] - x) < 0.03 && nx[1] > y && nx[1] - y < 0.36) { g.push(swipe([x + dx, Math.max(0.016, y - l)], [nx[0] - dx, nx[1] + l], sw, x * 3 + y, 0.006, true)); i++; continue }
      g.push(swipe([x + dx - Math.sin(a) * l, Math.max(0.016, y - Math.cos(a) * l)], [x + dx + Math.sin(a) * l, y + Math.cos(a) * l], sw, x * 3 + y, 0.005, true))
    }
    const m = s.mesh(merge(g), s.mats.surface('plaster', { color: thin ? ['#d2cdc2', '#dad6cb', '#dfdbd1'][k] : tone[k], rough: k ? 1 : 0.75, normal: 0.5 }), [0, 0, z - (thin ? 0.0002 : 0)]); m.castShadow = false; f.g.add(m); s.show(m, t, end)
    }
  })
}

/** Paint the way it goes on: edges cut in with a brush first, then one roller width after the other, floor to ceiling. Ends as the finished `skin`, which the caller keeps from `in[1]` on. */
export function rollOn(s: Stage, f: Frame, m: LitMaterial, o: { openings?: Opening[]; in: V2; z?: number; until?: number; from?: 'left' | 'right'; hide?: (x: number) => boolean; /** Upper half ahead of the lower one, so the front of the coat is stepped by roller widths */ steps?: boolean; /** Roller widths that meet the side of an opening stop at it */ tight?: boolean }) {
  const ops = o.openings ?? [], [a, b] = o.in, z = o.z ?? 0.0022, cut: Geo[] = [], n = Math.ceil(f.w / 0.235), add = (g: Geo[], t: number) => { if (!g.length) return; const q = s.mesh(merge(g), m, [0, 0, z]); q.castShadow = false; f.g.add(q); s.show(q, t, o.until ?? b) }
  for (const y of [0.035, f.h - 0.035]) for (const [p, q] of clear(f.w, rowAt(ops, y))) cut.push(swipe([p, y], [q, y], 0.08, y, 0.008)); for (const x of [0.035, f.w - 0.035]) for (const [p, q] of clear(f.h, colAt(ops, x))) cut.push(swipe([x, p], [x, q], 0.08, x, 0.008))
  for (const q of ops) { for (const x of [q[0] - 0.04, q[2] + 0.04]) cut.push(swipe([x, Math.max(0, q[1] - 0.08)], [x, q[3] + 0.08], 0.08, x, 0.008)); cut.push(swipe([q[0] - 0.08, q[3] + 0.04], [q[2] + 0.08, q[3] + 0.04], 0.08, q[3], 0.008)); if (q[1] > 0.1) cut.push(swipe([q[0] - 0.08, q[1] - 0.04], [q[2] + 0.08, q[1] - 0.04], 0.08, q[1], 0.008)) }
  add(cut, a)
  for (let i = 0; i < n; i++) { const x = ((o.from === 'right' ? n - 1 - i : i) + 0.5) * (f.w / n), g: Geo[] = [], up: Geo[] = [], w = f.w / n + 0.03, t = (k: number) => a + (b - a) * (0.12 + (0.86 * Math.max(0, k)) / n), y = o.steps ? f.h * (0.4 + 0.07 * ((i * 3) % 5)) : -1, l = x - w / 2, r = x + w / 2, by = o.tight ? ops.find((q) => q[0] < r && q[2] > l) : undefined
    if (by) { for (const [p, q] of [[0, by[1]], [by[3], f.h]]) if (q - p > 0.05) g.push(swipe([x, p + 0.02], [x, q - 0.02], w, i + 0.3, 0.004)); for (const [p, q] of [[l, by[0]], [by[2], r]]) if (q - p > 0.02) g.push(swipe([(p + q) / 2, by[1] - 0.04], [(p + q) / 2, by[3] + 0.04], q - p, i + 0.6, 0.004)) }
    else for (const [p, q] of clear(f.h, colAt(ops, x))) if (y > p + 0.2 && y < q - 0.2) { up.push(swipe([x, y - 0.04], [x, q - 0.02], w, i + 0.3, 0.004)); g.push(swipe([x, p + 0.02], [x, y], w, i + 0.7, 0.004)) } else g.push(swipe([x, p + 0.02], [x, q - 0.02], w, i + 0.3, 0.004)); add(up, t(i - 1 - ((i * 5) % 3))); add(g, t(i)) }
}

// ---- tile -------------------------------------------------------------------------------------------

/** Small plastic crosses left in the joints until the mortar holds. `pts`: joint crossings in wall or floor coordinates. */
export function spacers(s: Stage, parent: THREE.Object3D, pts: V2[], o: { joint?: number; z?: number; size?: number; color?: string; at: (x: number, y: number) => number; until: number }) {
  const l = o.size ?? 0.018, t = o.joint ?? 0.003, g = merge([box(l, t, 0.004, { bevel: 0 }), box(t, l, 0.004, { bevel: 0 })])
  return s.field(g, s.mats.plain({ color: o.color ?? '#f2f3f1', rough: 0.5 }), pts.map(([x, y]) => { const q = o.at(x, y); return { p: [x, y, o.z ?? 0.011] as V3, in: [q, q] as V2, out: [o.until, o.until] as V2 } }), { castShadow: false }, parent)
}
/** Levelling clips and wedges that hold big tiles flush: `pts` as [x, y, along] with along = 0 for a joint running along x, 1 for y. Same plane as the tile. */
export function levelClips(s: Stage, parent: THREE.Object3D, pts: [number, number, 0 | 1][], o: { z: number; color?: string; at: (x: number, y: number) => number; until: number }) {
  // the strap comes up out of the joint, the toothed wedge is pushed through its window by hand: no two sit alike, and mortar gets on some
  const r = rng(pts.length * 7 + 1), teeth: V2[] = [[-0.036, 0], [0.036, 0], [0.036, 0.0155]]; for (let i = 0; i < 9; i++) teeth.push([0.03 - i * 0.0066, 0.0146 - i * 0.0013], [0.0274 - i * 0.0066, 0.0128 - i * 0.0013]); teeth.push([-0.036, 0.0022])
  const wedge = metricUV(extrude(teeth, 0.0155, { bevel: 0.0005 }).rotateX(Math.PI / 2)), strap = merge([-1, 1].map((q) => at(box(0.0013, 0.0042, 0.027, { bevel: 0 }), 0, q * 0.0104, 0.0135)).concat([at(box(0.0013, 0.025, 0.0052, { bevel: 0 }), 0, 0, 0.0244), at(box(0.0013, 0.025, 0.004, { bevel: 0 }), 0, 0, 0.002)]))
  const it = pts.map(([x, y, k]) => { const q = o.at(x, y), a = (r() - 0.5) * 0.3, d = (r() - 0.5) * 0.03, s0 = (r() - 0.5) * 0.014, turn = r() < 0.4 ? Math.PI : 0, dir = (k ? 0 : Math.PI / 2) + a, px = x + (k ? 0 : d), py = y + (k ? d : 0); return { p: [px + Math.cos(dir) * s0, py + Math.sin(dir) * s0, o.z] as V3, r: [0, 0, dir + turn] as V3, in: [q, q] as V2, out: [o.until, o.until] as V2, j: [px, py, k ? 0 : Math.PI / 2] as V3 } })
  s.field(strap, s.mats.plain({ color: '#dcdeda', rough: 0.35 }), it.map((q) => ({ ...q, p: [q.j[0], q.j[1], o.z] as V3, r: [0, 0, q.j[2]] as V3 })), {}, parent)
  const w = metricUV(new THREE.CircleGeometry(1, 13)), smear = it.filter(() => r() < 0.6).map((q) => ({ ...q, p: [q.j[0] + (r() - 0.5) * 0.03, q.j[1] + (r() - 0.5) * 0.04, o.z + 0.0004] as V3, r: [0, 0, r() * 6] as V3, s: [0.008 + 0.018 * r(), 0.005 + 0.007 * r(), 1] as V3 })); s.field(w, s.mats.surface('plaster', { color: '#b3b0a9' }), smear, { castShadow: false }, parent)
  return s.field(wedge, s.mats.plain({ color: o.color ?? '#b23a2b', rough: 0.5 }), it, {}, parent)
}
/** Freshly combed mortar waiting for the next tiles: a ragged patch of ridges, flat on the wall or floor plane. */
export function mortarBed(s: Stage, x0: number, y0: number, x1: number, y1: number, o: { z?: number; color?: string; seed?: number; /** Coarser trowel for big stone */ scale?: number; /** How far apart the strokes end at x1 */ end?: number; normal?: number } = {}): THREE.Mesh {
  const r = rng(o.seed ?? 1), n = 40, p: V2[] = [], rag = (a: number, b: number) => a + (b - a) * (0.4 + r()), k = 0.02
  for (let i = 0; i < n; i++) p.push([x0 + ((x1 - x0) * i) / n, y0 + rag(0, k)]); if (o.end) { let e = 0; for (let i = 0; i < n; i++) { if (i % 9 === 0) e = o.end * r(); p.push([x1 - e - rag(0, k * 0.6) - 0.02 * Math.abs((i % 9) / 4.5 - 1), y0 + ((y1 - y0) * i) / n]) } } else for (let i = 0; i < n; i++) p.push([x1 - rag(0, k), y0 + ((y1 - y0) * i) / n]); for (let i = 0; i < n; i++) p.push([x1 - ((x1 - x0) * i) / n, y1 - rag(0, k)]); for (let i = 0; i < n; i++) p.push([x0 + rag(0, k), y1 - ((y1 - y0) * i) / n])
  const g = metricUV(extrude(p, 0.004, { bevel: 0 })), m = s.mesh(g, s.mats.surface('mortarComb', { color: o.color ?? '#ffffff', scale: o.scale, normal: o.normal }), [0, 0, (o.z ?? 0) + 0.002]); m.castShadow = false; return m
}

/** What the flat of the trowel leaves round a combed patch: thin strokes past its right end x1 and over its top y1 (none above `top`), a few dabs. Facing +z, about 1 mm thick. */
export function mortarStrokes(s: Stage, x0: number, y0: number, x1: number, y1: number, seed: number, top: number): THREE.Mesh {
  const r = rng(seed * 13 + 1), g: Geo[] = [], put = (x: number, y: number, l: number, w: number, a: number) => { const n = 15, up: V2[] = [], dn: V2[] = [], cut = 0.55 + 0.4 * r(); for (let i = 0; i <= n; i++) { const t = i / n, k = Math.min(1, 9 * t) * (t > cut ? Math.max(0.12, 1 - ((t - cut) / (1 - cut)) ** 2) : 1), j = l * (t - 0.5); up.push([j, (w / 2) * k * (0.8 + 0.4 * r())]); dn.unshift([j + 0.006 * r(), -(w / 2) * k * (0.8 + 0.4 * r())]) } if (y + w / 2 + (l / 2) * Math.abs(Math.sin(a)) < top) g.push(at(extrude([...dn.reverse(), ...up.reverse()], 0.0011, { bevel: 0 }), x, y, g.length * 0.00004, 0, 0, a)) }
  for (let i = 0; i < 6; i++) put(x1 - 0.17 + 0.2 * r(), y0 + ((y1 - y0) * (i + 0.5)) / 6, 0.24 + 0.2 * r(), 0.045 + 0.035 * r(), (r() - 0.5) * 0.5)
  for (let i = 0; i < 5; i++) put(x0 + 0.2 + ((x1 - x0 - 0.45) * (i + r() * 0.6)) / 5, y1 - 0.02 + 0.008 * r(), 0.14 + 0.24 * r(), 0.03 + 0.016 * r(), (r() - 0.5) * 0.1)
  for (let i = 0; i < 6; i++) put(x1 + 0.02 + 0.22 * r(), y0 + (y1 - y0) * r(), 0.02 + 0.05 * r(), 0.008 + 0.012 * r(), r() * 3)
  const m = s.mesh(merge(g), s.mats.surface('plaster', { color: '#c3bfb5', normal: 1.3 })); m.castShadow = false; return m
}

// ---- cabinets and stone -----------------------------------------------------------------------------

export interface OpenBox { w: number; y0: number; y1: number; d: number; toe?: number; shelves?: number; mid?: boolean; drawers?: number; /** Hole in the back for a box in the wall behind: x0, y0, x1, y1 */ cut?: Opening }
/** Cabinet box before its doors and drawer fronts go on: face frame, birch inside, shelves. Origin like `cabinet`: left end, wall side. Two groups: painted frame, birch. */
export function openBox(o: OpenBox): [Geo, Geo] {
  const { w, d } = o, y0 = o.y0 + (o.toe ?? 0), h = o.y1 - y0, t = 0.018, f = 0.038, B = (x: number, y: number, z: number, a: number, b: number, c: number) => at(box(a, b, c, { bevel: 0, grain: a > b ? 'x' : 'y' }), x, y, z)
  const frame = [B(f / 2, y0 + h / 2, d - 0.01, f, h, 0.019), B(w - f / 2, y0 + h / 2, d - 0.01, f, h, 0.019), B(w / 2, y0 + f / 2, d - 0.01, w - 2 * f, f, 0.019), B(w / 2, o.y1 - f / 2, d - 0.01, w - 2 * f, f, 0.019)]
  if (o.mid) frame.push(B(w / 2, y0 + h / 2, d - 0.01, f, h - 2 * f, 0.019)); const n = o.drawers ?? 0; for (let i = 1; i < n; i++) frame.push(B(w / 2, y0 + (h * i) / n, d - 0.01, w - 2 * f, 0.022, 0.019)); if (o.toe) frame.push(B(w / 2, o.y0 + o.toe / 2, d - 0.08, w, o.toe, 0.016))
  const bk = (a: number, b: number, c: number, e: number) => at(box(c - a, e - b, 0.006, { bevel: 0, grain: 'x', uv: [(a + c - w) / 2, (b + e - h) / 2 - y0] }), (a + c) / 2, (b + e) / 2, 0.004), q = o.cut, back = q ? [bk(t, y0, w - t, q[1]), bk(t, q[3], w - t, y0 + h), bk(t, q[1], q[0], q[3]), bk(q[2], q[1], w - t, q[3])] : [B(w / 2, y0 + h / 2, 0.004, w - 2 * t, h, 0.006)]
  const inside = [B(t / 2, y0 + h / 2, (d - 0.02) / 2, t, h, d - 0.02), B(w - t / 2, y0 + h / 2, (d - 0.02) / 2, t, h, d - 0.02), B(w / 2, y0 + t / 2, (d - 0.02) / 2, w - 2 * t, t, d - 0.02), ...back, ...(o.toe ? [B(w / 2, o.y1 - 0.009, 0.05, w, t, 0.09), B(w / 2, o.y1 - 0.009, d - 0.07, w, t, 0.09)] : [B(w / 2, o.y1 - t / 2, (d - 0.02) / 2, w - 2 * t, t, d - 0.02)])]
  for (let i = 1; i <= (o.shelves ?? 1); i++) inside.push(B(w / 2, y0 + (h * i) / ((o.shelves ?? 1) + 1), (d - 0.05) / 2, w - 2 * t - 0.004, t, d - 0.06)); return [merge(frame), merge(inside)]
}
/** Bar clamp of length l lying along x, jaws pointing to -z. Origin: middle of the bar. */
export function clamp(s: Stage, l = 0.3): THREE.Group {
  const g = new THREE.Group(); g.add(s.mesh(box(l + 0.12, 0.006, 0.019, { bevel: 0.0005 }), s.mats.surface('brushed', { color: '#8f9294' })))
  g.add(s.mesh(merge([at(softBox(0.026, 0.03, 0.09, 0.007), -l / 2 - 0.013, 0, -0.035), at(softBox(0.032, 0.034, 0.1, 0.008), l / 2 + 0.016, 0, -0.03), at(softBox(0.028, 0.028, 0.11, 0.01), l / 2 + 0.035, 0, 0.055, 0.25)]), s.mats.plain({ color: '#22272d', rough: 0.55 })), s.mesh(merge([at(cyl(0.013, 0.013, 0.01, 18, 'x'), -l / 2 + 0.005, 0, -0.068), at(cyl(0.013, 0.013, 0.01, 18, 'x'), l / 2 - 0.005, 0, -0.068)]), s.mats.plain({ color: '#d8a01d', rough: 0.6 }))); return g
}
/** Two suction cups and a bar that pull a stone seam tight. Stands on the stone, bar along x. */
export function seamSetter(s: Stage): THREE.Group {
  const g = new THREE.Group(); g.add(s.mesh(merge([-1, 1].flatMap((q) => [at(lathe([[0, 0], [0.07, 0], [0.072, 0.006], [0.05, 0.022], [0.03, 0.03], [0, 0.032]], 32), q * 0.13, 0, 0), at(softBox(0.03, 0.03, 0.12, 0.008), q * 0.13, 0.045, 0)])), s.mats.plain({ color: '#1c1d1f', rough: 0.5 })), s.mesh(merge([at(cyl(0.008, 0.008, 0.34, 14, 'x'), 0, 0.062, 0.03), at(cyl(0.008, 0.008, 0.34, 14, 'x'), 0, 0.062, -0.03), at(cyl(0.016, 0.016, 0.03, 18, 'x'), 0.17, 0.062, 0)]), s.mats.surface('brushed', { color: '#c9ccce' }))); return g
}
/** Counter pattern: thin plywood strips hot-glued to the outline of the cabinet tops. `runs`: rectangles x0, z0, x1, z1; lies at y = 0. */
export function template(s: Stage, runs: Opening[]): THREE.Mesh {
  const w = 0.05, p: Geo[] = []; for (const [a, b, c, d] of runs) { p.push(at(box(c - a, 0.004, w, { bevel: 0 }), (a + c) / 2, 0.002, b + w / 2), at(box(c - a, 0.004, w, { bevel: 0 }), (a + c) / 2, 0.002, d - w / 2), at(box(w, 0.004, d - b, { bevel: 0, grain: 'z' }), a + w / 2, 0.0045, (b + d) / 2), at(box(w, 0.004, d - b, { bevel: 0, grain: 'z' }), c - w / 2, 0.0045, (b + d) / 2)); const l = Math.max(c - a, d - b); for (let i = 1; i < Math.round(l / 0.6); i++) p.push(c - a > d - b ? at(box(w, 0.004, d - b, { bevel: 0, grain: 'z' }), a + (i * 0.6 * (c - a)) / l, 0.0045, (b + d) / 2, 0, i % 2 ? 0.2 : -0.12) : at(box(c - a, 0.004, w, { bevel: 0 }), (a + c) / 2, 0.0045, b + i * 0.6, 0, i % 2 ? 0.15 : -0.1)) }
  return s.mesh(merge(p), s.mats.surface('pine', { color: '#dcc7a0' }))
}

// ---- measuring --------------------------------------------------------------------------------------

/** Cross-line laser on a small tripod with the line it throws on the walls. `line`: strips on the walls as [from, to] in room coordinates, just off the surface. */
export function laser(s: Stage, line: [V3, V3][], color = '#ff2a1c'): THREE.Group {
  const g = new THREE.Group(), p = line.map(([a, b]) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), l = A.distanceTo(B), q = box(l, 0.0022, 0.0012, { bevel: 0 }); q.applyMatrix4(new THREE.Matrix4().compose(A.clone().lerp(B, 0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), B.sub(A).normalize()), new THREE.Vector3(1, 1, 1))); return q })
  const m = s.mesh(merge(p), s.mats.plain({ color: '#000000', emissive: color, emissiveIntensity: 5 })); m.castShadow = false; g.add(m); return g
}
/** The laser itself on its stand. `face`: where it looks, 0 toward +z; left alone it looks into the corner at -x, -z. Its beam leaves 67 mm above `h`. */
export const tripod = (s: Stage, h = 1.2, face = -2.36): THREE.Group => laserStand(s, h, face)
/** Box level, l long along x */
export function level(s: Stage, l = 1.2): THREE.Group {
  const g = new THREE.Group(); g.add(s.mesh(merge([at(box(l, 0.06, 0.004, { bevel: 0.0005 }), 0, 0.03, 0), at(box(l, 0.006, 0.024), 0, 0.003, 0), at(box(l, 0.006, 0.024), 0, 0.057, 0)]), s.mats.plain({ color: '#d8b21c', rough: 0.42, metal: 0.2 })), s.mesh(merge([-1, 1].map((q) => at(softBox(0.025, 0.064, 0.028, 0.006), (q * l) / 2, 0.03, 0))), s.mats.plain({ color: '#1b1c1e', rough: 0.6 })), s.mesh(merge([at(cyl(0.007, 0.007, 0.05, 14, 'x'), 0, 0.046, 0), at(cyl(0.007, 0.007, 0.045, 14), l * 0.38, 0.03, 0), at(cyl(0.007, 0.007, 0.045, 14), -l * 0.38, 0.03, 0)]), s.mats.plain({ color: '#c8e04a', rough: 0.1, emissive: '#5c6a10', emissiveIntensity: 0.3 }))); return g
}

// ---- tools and material -----------------------------------------------------------------------------

/** Compound miter saw on a folding stand */
export function miterSaw(s: Stage): THREE.Group {
  const g = new THREE.Group(), alu = s.mats.surface('brushed', { color: '#b9bcbe', rough: 1.5 }), dark = s.mats.plain({ color: '#232527', rough: 0.55 }), y = 0.86
  g.add(s.mesh(merge([...[-1, 1].flatMap((q) => [tube([[q * 0.5, y - 0.05, -0.05], [q * 0.62, 0, -0.32]], 0.014, { radial: 10, seg: 2 }), tube([[q * 0.5, y - 0.05, 0.05], [q * 0.62, 0, 0.32]], 0.014, { radial: 10, seg: 2 }), tube([[q * 0.58, 0.26, -0.24], [q * 0.58, 0.26, 0.24]], 0.01, { radial: 8, seg: 2 })]), at(box(1.75, 0.05, 0.07), 0, y - 0.03, -0.09), at(box(1.75, 0.05, 0.07), 0, y - 0.03, 0.09)]), s.mats.plain({ color: '#d2a11f', rough: 0.5, metal: 0.3 })))
  g.add(s.mesh(merge([at(box(0.52, 0.06, 0.3, { bevel: 0.006 }), 0, y + 0.03, 0), at(cyl(0.15, 0.15, 0.03, 40), 0, y + 0.07, 0.03), at(box(0.25, 0.09, 0.012), -0.15, y + 0.12, -0.08), at(box(0.25, 0.09, 0.012), 0.15, y + 0.12, -0.08), at(cyl(0.125, 0.125, 0.002, 48, 'x'), 0, y + 0.29, 0.02)]), alu))
  g.add(s.mesh(merge([at(extrude([...Array.from({ length: 13 }, (_, i): V2 => [Math.cos((i / 12) * Math.PI) * 0.145, Math.sin((i / 12) * Math.PI) * 0.145]), [-0.13, -0.02], [0.13, -0.02]], 0.05, { bevel: 0.005 }), 0, y + 0.3, 0.02, 0, Math.PI / 2), at(cyl(0.05, 0.055, 0.17, 24, 'x', 0.008), 0.11, y + 0.33, 0.02), at(softBox(0.05, 0.14, 0.05, 0.015), 0, y + 0.27, -0.16), pipe([[0, y + 0.42, 0.06], [0, y + 0.5, 0.14], [0, y + 0.43, 0.22], [0, y + 0.38, 0.14]], 0.014, 0.04)]), s.mats.plain({ color: '#1f5fa6', rough: 0.45 })), s.mesh(merge([at(softBox(0.09, 0.13, 0.09, 0.03), -0.02, y + 0.32, -0.23)]), dark)); g.add(s.mesh(merge([at(box(0.1, 0.2, 0.07, { bevel: 0.006 }), 0, y + 0.11, -0.175), at(cyl(0.024, 0.024, 0.13, 20, 'x', 0.003), 0, y + 0.215, -0.17), at(box(0.045, 0.055, 0.2, { bevel: 0.006 }), 0, y + 0.33, -0.09, 0.12)]), alu)); return g // hinge at the back of the table and the arm that carries the head
}
/** Pail of paint, lid off, drips down the side */
export function paintCan(s: Stage, color: string, r = 0.083, h = 0.19): THREE.Group {
  const g = new THREE.Group(), q = rng(5); g.add(s.mesh(lathe([[0, 0], [r, 0], [r, 0.004], [r - 0.002, 0.008], [r - 0.002, h - 0.008], [r + 0.002, h - 0.002], [r, h], [r - 0.008, h - 0.004], [r - 0.006, 0.006], [0, 0.006]], 40), s.mats.surface('brushed', { color: '#b9bdc0', rough: 1.4 })), s.mesh(at(cyl(r - 0.007, r - 0.007, 0.002, 36), 0, h * 0.72, 0), s.mats.plain({ color, rough: 0.18 }))); g.add(s.mesh(merge(Array.from({ length: 6 }, () => { const a = 0.35 + q() * 1.5, l = (0.02 + q() * 0.09) * (h / 0.19), v = 0.005 + q() * 0.004, c = cyl(v, v * 0.6, l, 10), e = new THREE.IcosahedronGeometry(v * 0.95, 2) as Geo; c.scale(1, 1, 0.4); e.scale(1, 1.2, 0.5); return merge([at(c, Math.cos(a) * r, h - l / 2, Math.sin(a) * r, 0, -a + Math.PI / 2), at(metricUV(e), Math.cos(a) * r, h - l, Math.sin(a) * r, 0, -a + Math.PI / 2)]) })), s.mats.plain({ color, rough: 0.3 })))
  g.add(s.mesh(tube([[-r, h - 0.03, 0], [-r * 0.9, h * 0.5, r * 0.8], [0, h * 0.32, r * 1.15], [r * 0.9, h * 0.5, r * 0.8], [r, h - 0.03, 0]], 0.0016, { radial: 6, seg: 24 }), s.mats.plain({ color: '#8b8f92', rough: 0.4, metal: 1 }))); return g
}
/** Roller on a pole, resting in its tray of paint. Pole leans toward +z. */
export function rollerTray(s: Stage, color: string, pole = 1.1): THREE.Group {
  const g = new THREE.Group(), wet = s.mats.plain({ color, rough: 0.22 }), metal = s.mats.plain({ color: '#9da1a4', rough: 0.35, metal: 1 }), W = 0.3
  g.add(s.mesh(merge([at(box(W, 0.002, 0.24, { bevel: 0 }), 0, 0.055, 0.06, -0.22), at(box(W, 0.002, 0.12, { bevel: 0 }), 0, 0.028, -0.12), at(box(W, 0.06, 0.002, { bevel: 0 }), 0, 0.055, -0.18), ...[-1, 1].map((q) => at(box(0.002, 0.07, 0.36, { bevel: 0 }), (q * W) / 2, 0.055, 0)), at(box(0.01, 0.09, 0.002), -0.12, 0.045, 0.17), at(box(0.01, 0.09, 0.002), 0.12, 0.045, 0.17)]), s.mats.plain({ color: '#2b2d30', rough: 0.5 })), s.mesh(at(box(W - 0.006, 0.002, 0.11, { bevel: 0 }), 0, 0.044, -0.12), wet), s.mesh(at(cyl(0.024, 0.024, 0.23, 28, 'x', 0.003), 0, 0.075, -0.07), s.mats.surface('boucle', { color, normal: 0.5, scale: 0.3 })))
  g.add(s.mesh(merge([tube([[0.13, 0.075, -0.07], [0.145, 0.085, -0.05], [0.145, 0.11, 0.0], [0.02, 0.16, 0.05], [0, 0.18, 0.07]], 0.0032, { radial: 8, seg: 24 })]), metal), s.mesh(tube([[0, 0.18, 0.07], [0, 0.18 + pole * 0.42, 0.07 + pole * 0.9]], 0.0125, { radial: 12, seg: 2 }), s.mats.surface('pine', { color: '#e3c594' }))); return g
}
/** Canvas drop cloth with folds and old paint on it */
export function dropCloth(s: Stage, w: number, d: number, seed = 1): THREE.Mesh {
  const g = new THREE.PlaneGeometry(w, d, Math.min(140, Math.round(w / 0.02)), Math.min(140, Math.round(d / 0.02))).rotateX(-Math.PI / 2), p = g.attributes.position as THREE.BufferAttribute, r = rng(seed), f = Array.from({ length: 9 }, () => ({ a: r() * 3.14, o: (r() - 0.5) * Math.max(w, d), w: 0.015 + r() * 0.03, h: 0.004 + r() * 0.014 }))
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); let y = 0.002; for (const q of f) { const t = (x * Math.cos(q.a) + z * Math.sin(q.a) - q.o + 0.05 * Math.sin((x - z) * 3 + q.o * 9)) / q.w; y += q.h * Math.exp(-t * t) } p.setY(i, y); p.setX(i, x + 0.012 * Math.sin(z * 9 + seed)); p.setZ(i, z + 0.012 * Math.sin(x * 8 + seed * 2)) }
  g.computeVertexNormals(); return s.mesh(metricUV(g), s.mats.surface('linen', { color: '#d8cdb6', scale: 0.8 }))
}
/** Plain shipping carton. `open`: flaps up. Origin: centre of its floor side. */
export function carton(s: Stage, w: number, h: number, d: number, o: { open?: boolean } = {}): THREE.Group {
  const g = new THREE.Group(), m = s.mats.surface('drywall', { color: '#c4a67e', rough: 1 }), t = 0.005, wall = [at(box(w, h, t, { bevel: 0 }), 0, h / 2, d / 2), at(box(w, h, t, { bevel: 0 }), 0, h / 2, -d / 2), at(box(t, h, d, { bevel: 0 }), w / 2, h / 2, 0), at(box(t, h, d, { bevel: 0 }), -w / 2, h / 2, 0), at(box(w, t, d, { bevel: 0 }), 0, t, 0)]
  if (o.open) wall.push(at(box(w, t, d / 2, { bevel: 0 }), 0, h + d * 0.17, d * 0.67, -0.75), at(box(w, t, d / 2, { bevel: 0 }), 0, h + d * 0.12, -d * 0.7, 0.5), at(box(d / 2, t, d * 0.98, { bevel: 0 }), w / 2 + d * 0.21, h + d * 0.13, 0, 0, 0, 0.55)); else wall.push(at(box(w, t, d, { bevel: 0 }), 0, h - t / 2, 0))
  g.add(s.mesh(merge(wall), m)); if (!o.open) g.add(s.mesh(merge([at(box(w > d ? w + 0.002 : 0.05, 0.0006, w > d ? 0.05 : d + 0.002, { bevel: 0 }), 0, h + 0.0004, 0), ...[-1, 1].map((q) => (w > d ? at(box(0.0006, 0.09, 0.05, { bevel: 0 }), q * (w / 2 + 0.003), h - 0.045, 0) : at(box(0.05, 0.09, 0.0006, { bevel: 0 }), 0, h - 0.045, q * (d / 2 + 0.003))))]), s.mats.plain({ color: '#c9a876', rough: 0.25 }))); return g
}
/** Wet saw for tile: table, tray of water, blade guard, a cut tile on it */
export function wetSaw(s: Stage, tile?: LitMaterial): THREE.Group {
  const g = new THREE.Group(), y = 0.62; g.add(s.mesh(merge([...[-1, 1].flatMap((q) => [tube([[q * 0.3, y, -0.18], [q * 0.4, 0, -0.3]], 0.012, { radial: 8, seg: 2 }), tube([[q * 0.3, y, 0.18], [q * 0.4, 0, 0.3]], 0.012, { radial: 8, seg: 2 })]), at(softBox(0.78, 0.1, 0.5, 0.02), 0, y + 0.04, 0)]), s.mats.plain({ color: '#2a2c2f', rough: 0.55 })), s.mesh(merge([at(box(0.7, 0.012, 0.42), 0, y + 0.12, 0), at(box(0.7, 0.03, 0.02), 0, y + 0.14, -0.18), at(cyl(0.1, 0.1, 0.002, 44, 'z'), 0, y + 0.17, 0.03)]), s.mats.surface('brushed', { color: '#b9bdbf', rough: 1.3 })), s.mesh(merge([at(softBox(0.26, 0.09, 0.05, 0.02), 0, y + 0.25, 0.03), at(softBox(0.18, 0.12, 0.17, 0.03), 0.02, y + 0.26, -0.1), at(box(0.05, 0.3, 0.05), 0.1, y + 0.2, -0.2)]), s.mats.plain({ color: '#d8761e', rough: 0.45 })))
  if (tile) g.add(s.mesh(at(box(0.28, 0.01, 0.2), -0.17, y + 0.131, 0.08, 0, 0.05), tile)); return g
}
/** Caulking gun put down on its side, nozzle toward +x, handle toward +z: half-round cradle, notched rod with its thumb hook, a tube that has been in use */
export function caulkGun(s: Stage): THREE.Group {
  const g = new THREE.Group(), y = 0.0285, R = 0.0268, arc = (r: number, n = 18): V2[] => Array.from({ length: n + 1 }, (_, i) => { const a = -0.12 + ((Math.PI + 0.24) * i) / n; return [Math.cos(a) * r, Math.sin(a) * r] }), X = (q: Geo, x: number) => at(metricUV(q.rotateY(Math.PI / 2), 'x'), x, y, 0), flat = (p: V2[], t: number, x: number, z: number) => at(metricUV(extrude(p, t, { bevel: 0.0012 }).rotateX(Math.PI / 2)), x, y, z)
  // outline of the shell in the plane across the tube: x of the outline is up, y points to the handle, turned so that the open side looks to -z
  const shell = extrude([...arc(R), ...arc(R - 0.0016).reverse()].map(([a, b]) => [-b, a] as V2), 0.208, { bevel: 0 }), steel = s.mats.surface('brushed', { color: '#8e9091', rough: 1.3 }), paint = s.mats.plain({ color: '#7c2f27', rough: 0.52, metal: 0.25 })
  g.add(s.mesh(merge([X(shell, 0), at(cyl(R + 0.0012, R + 0.0012, 0.003, 30, 'x', 0.0008), -0.105, y, 0), at(cyl(R + 0.0012, R + 0.0012, 0.003, 30, 'x', 0.0008), 0.1055, y, 0), at(box(0.036, 0.03, 0.034, { bevel: 0.003 }), -0.125, y, 0.002),
    flat([[-0.016, 0.012], [0.006, 0.012], [0.001, 0.045], [-0.008, 0.085], [-0.02, 0.118], [-0.036, 0.122], [-0.036, 0.112], [-0.026, 0.08], [-0.02, 0.045]], 0.017, -0.125, 0), flat([[0.012, 0.01], [0.021, 0.012], [0.026, 0.04], [0.018, 0.074], [0.006, 0.1], [-0.002, 0.103], [-0.002, 0.095], [0.008, 0.07], [0.014, 0.04]], 0.013, -0.118, 0)]), paint))
  const rod = tube([[-0.02, y, 0], [-0.3, y, 0], [-0.318, y, 0.004], [-0.324, y, 0.018], [-0.322, y, 0.05]], 0.0034, { radial: 8 }); g.add(s.mesh(merge([rod, at(cyl(0.0225, 0.0225, 0.003, 24, 'x'), -0.1, y, 0), at(box(0.012, 0.014, 0.022, { bevel: 0.002 }), -0.149, y, -0.012, 0, 0.3)]), steel)); s.field(box(0.0018, 0.0075, 0.0022, { bevel: 0 }), s.mats.plain({ color: '#2b2a28', rough: 0.7 }), Array.from({ length: 19 }, (_, i) => ({ p: [-0.155 - i * 0.0072, y, -0.003] as V3 })), { castShadow: false }, g)
  const white = s.mats.plain({ color: '#d9d7cf', rough: 0.46 }), nozzle = X(lathe([[0, 0], [0.0225, 0], [0.0225, 0.004], [0.0125, 0.007], [0.0105, 0.012], [0.0095, 0.03], [0.0042, 0.084], [0.0028, 0.0845], [0, 0.082]], 24).rotateX(Math.PI / 2), 0.105); g.add(s.mesh(merge([at(cyl(0.0242, 0.0242, 0.204, 34, 'x', 0.0012), 0.001, y, 0), nozzle]), white))
  // printed band, the words round the tube, a smear of old sealant and a bead that has dried on the tip
  const wrap = (r: number, x0: number, a0: number) => (a: number, b: number): V3 => { const t = a0 - b / r; return [x0 + a, y + Math.cos(t) * r, -Math.sin(t) * r] }; g.add(s.mesh(at(cyl(0.02435, 0.02435, 0.128, 34, 'x', 0.0002), -0.022, y, 0), s.mats.plain({ color: '#3b5f7d', rough: 0.5 })), s.mesh(merge([letters('ACRYLIC LATEX', 0.00175, wrap(0.0246, -0.082, 0.75)), letters('CAULK - WHITE', 0.0014, wrap(0.0246, -0.082, 0.1))]), s.mats.plain({ color: '#e6e3da', rough: 0.6 })))
  g.add(s.mesh(merge([at(softBox(0.05, 0.0016, 0.013, 0.0007), 0.062, y + 0.0243, -0.002, 0, 0.35), at(softBox(0.013, 0.006, 0.007, 0.0028), 0.191, y - 0.001, 0.001), at(softBox(0.026, 0.0014, 0.009, 0.0006), -0.02, y + 0.0246, -0.004, 0, -0.5), at(softBox(0.014, 0.01, 0.012, 0.004), -0.121, y + 0.013, 0.03)]), s.mats.surface('plaster', { color: '#d8d5cb' }))); g.rotation.x = 0.165; const o = new THREE.Group(); o.add(g); return o // it rolls over until the end of the handle touches
}
/** Brad nailer lying on its side, magazine toward +x */
export function nailer(s: Stage): THREE.Group { const g = new THREE.Group(); g.add(s.mesh(merge([at(softBox(0.09, 0.075, 0.2, 0.022), 0, 0.04, 0), at(softBox(0.17, 0.045, 0.05, 0.015), 0.11, 0.035, -0.05)]), s.mats.plain({ color: '#3d4648', rough: 0.6 })), s.mesh(merge([at(box(0.02, 0.03, 0.09), 0, 0.03, 0.13), at(box(0.2, 0.025, 0.03), 0.1, 0.03, 0.12, 0, 0.35), at(softBox(0.06, 0.05, 0.06, 0.012), 0.2, 0.035, -0.06)]), s.mats.plain({ color: '#1f2123', rough: 0.5 }))); return g }
/** Coil of plastic water pipe */
export function pipeCoil(s: Stage, color: string, r = 0.3, n = 7): THREE.Mesh { const q = rng(9), p: V3[] = []; for (let i = 0; i <= n * 20; i++) { const a = (i / 20) * 6.283, l = Math.floor(i / 20); p.push([Math.cos(a) * (r + 0.02 * Math.sin(l * 2.4) + 0.006 * q()), 0.012 + 0.016 * (l % 4) + 0.004 * q(), Math.sin(a) * (r + 0.02 * Math.sin(l * 2.4))]) } p.push([r * 1.5, 0.012, r * 0.4]); return s.mesh(tube(p, 0.0085, { radial: 8, seg: n * 44 }), s.mats.plain({ color, rough: 0.4 })) }
/** Offcuts, sawdust and other small leftovers of clean work, scattered by hand. Much less than a tear-out. */
export function offcuts(s: Stage, w: number, d: number, o: { n?: number; seed?: number; wood?: LitMaterial; tile?: LitMaterial; dust?: string } = {}): THREE.Group {
  const g = new THREE.Group(), r = rng(o.seed ?? 3), scatter = (n: number, h: number): FieldItem[] => Array.from({ length: n }, () => ({ p: [(r() + r() - 1) * w * 0.5, h, (r() + r() - 1) * d * 0.5] as V3, r: [0, r() * 6.28, 0] as V3, s: [0.4 + r(), 1, 0.6 + 0.6 * r()] as V3 }))
  if (o.wood) s.field(box(0.12, 0.014, 0.05, { bevel: 0 }), o.wood, scatter(o.n ?? 9, 0.007), { uvJitter: [2, 0.6] }, g); if (o.tile) s.field(box(0.06, 0.009, 0.05, { bevel: 0.001 }), o.tile, scatter(o.n ?? 9, 0.005), { uvJitter: [1, 1] }, g)
  s.field(metricUV(new THREE.TetrahedronGeometry(1, 0)), s.mats.surface('plaster', { color: o.dust ?? '#dcc394' }), Array.from({ length: 500 }, () => { const q = 0.0012 + 0.0035 * r() ** 2; return { p: [(r() + r() + r() - 1.5) * w * 0.4, q * 0.4, (r() + r() + r() - 1.5) * d * 0.4] as V3, r: [r() * 6, r() * 6, 0] as V3, s: q } }), { castShadow: false }, g); return g
}
