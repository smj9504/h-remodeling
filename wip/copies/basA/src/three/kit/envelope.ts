import * as THREE from 'three'
import { at, box, cyl, extrude, merge, metricUV, molding, plane, rng, wall, type V3 } from './geo'
import { stagger, type FieldItem, type Stage } from '../engine/stage'
import type { LitMaterial } from '../engine/materials'
import { mud } from './install'

/**
 * Room envelope. Every wall, floor and ceiling skin is a ONE-SIDED panel facing into the room, so from
 * outside it is simply not there: the camera can pull out through any wall and look in, while the panel
 * still blocks sunlight. Real wall depth is provided by studs, jambs and casings.
 */
export type Side = 'n' | 's' | 'e' | 'w'
export type Room6 = [number, number, number, number, number, number]
/** Opening in wall coordinates: metres from the left end (seen from inside) and from the floor. */
export type Opening = [number, number, number, number]
type Win = [number, number]

export const T = { stud: 0.089, studW: 0.038, drywall: 0.0127 }

/**
 * A group whose local axes are: x along the wall from left to right as seen from inside, y up,
 * z out of the wall into the room. z=0 is the finished wall surface.
 */
export function wallFrame(stage: Stage, room: Room6, side: Side): { g: THREE.Group; w: number; h: number } {
  const [x0, y0, z0, x1, y1, z1] = room, g = new THREE.Group()
  if (side === 'n') g.position.set(x0, y0, z0)
  if (side === 's') { g.position.set(x1, y0, z1); g.rotation.y = Math.PI }
  if (side === 'w') { g.position.set(x0, y0, z1); g.rotation.y = Math.PI / 2 }
  if (side === 'e') { g.position.set(x1, y0, z0); g.rotation.y = -Math.PI / 2 }
  g.name = 'wall-' + side
  stage.group.add(g); g.updateMatrixWorld(true)
  return { g, w: side === 'n' || side === 's' ? x1 - x0 : z1 - z0, h: y1 - y0 }
}

/** One-sided panel in the XY plane facing +z, with openings. */
export function panel(w: number, h: number, openings: Opening[] = [], z = 0): THREE.BufferGeometry {
  const g = wall(w, h, 0.002, openings), src = g.index ? g.toNonIndexed() : g, n = src.attributes.normal, keep: number[] = []
  for (let i = 0; i < n.count; i += 3) if (n.getZ(i) > 0.9) keep.push(i, i + 1, i + 2)
  const out = new THREE.BufferGeometry()
  for (const k of ['position', 'normal', 'uv']) { const a = src.attributes[k] as THREE.BufferAttribute, s = a.itemSize, d = new Float32Array(keep.length * s); keep.forEach((q, i) => { for (let c = 0; c < s; c++) d[i * s + c] = a.array[q * s + c] }); out.setAttribute(k, new THREE.BufferAttribute(d, s)) }
  out.translate(0, 0, z - 0.001)
  return metricUV(out, 'x')
}

/** Mesh for an envelope skin: see-through from behind, still blocks light from both sides. */
export function skin(stage: Stage, g: THREE.BufferGeometry, m: LitMaterial, pos: V3 = [0, 0, 0], rot: V3 = [0, 0, 0]): THREE.Mesh {
  const mat = stage.mats.copy(m); mat.side = THREE.FrontSide; mat.shadowSide = THREE.DoubleSide
  return stage.mesh(g, mat, pos, rot)
}
/** Floor and ceiling run LAP metres past the walls so no sunlight slips in at the corners. */
const LAP = 0.2
export const floorSkin = (stage: Stage, r: Room6, m: LitMaterial, y = 0) => skin(stage, plane(r[3] - r[0] + 2 * LAP, r[5] - r[2] + 2 * LAP, 'y'), m, [(r[0] + r[3]) / 2, r[1] + y, (r[2] + r[5]) / 2])
export const ceilingSkin = (stage: Stage, r: Room6, m: LitMaterial, y = 0) => {
  const g = plane(r[3] - r[0] + 2 * LAP, r[5] - r[2] + 2 * LAP, 'y'); g.rotateX(Math.PI)
  const mesh = skin(stage, metricUV(g, 'x'), m, [(r[0] + r[3]) / 2, r[4] + y, (r[2] + r[5]) / 2])
  // Shadow-only lid just above: gives the shadow test some margin where wall meets ceiling
  const lid = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.FrontSide, shadowSide: THREE.DoubleSide })); lid.position.y = 0.06; lid.castShadow = true; lid.userData.shadowOnly = true
  mesh.add(lid)
  return mesh
}
/** Outermost layer of a wall (OSB sheathing, block, or the back of the next room's drywall), lapped past the corners. Always present. */
export function sheathing(stage: Stage, frame: { g: THREE.Group; w: number; h: number }, m: LitMaterial, openings: Opening[] = [], depth = 0.115): THREE.Mesh {
  const { w, h, g } = frame, geo = panel(w + 2 * LAP, h + 2 * LAP, openings.map((o) => [o[0] + LAP, o[1] < 0.02 ? 0 : o[1] + LAP, o[2] + LAP, o[3] + LAP] as Opening))
  const mesh = skin(stage, geo, m, [-LAP, -LAP, -depth]); g.add(mesh); return mesh
}

export interface StudOptions { spacing?: number; openings?: Opening[]; in?: Win; out?: Win; depth?: number; /** how the studs travel in */ from?: V3; material?: LitMaterial; /** Hide once the finish layer covers it */ coveredAt?: number; /** Colours the pieces are picked from */ tones?: string[]; /** Eased corners, every fourth stud a hair out of plumb */ natural?: boolean; /** Pipes cross here: the lower of the two top plates is sawn out from a to b */ notch?: [number, number][]; /** Studs at these places are left out until a moment */ late?: [number[], number] }
/** 2x4 framing for one wall: plates, studs at 16" on centre, headers and sills around openings. Instanced. */
export function studs(stage: Stage, frame: { g: THREE.Group; w: number; h: number }, o: StudOptions = {}): THREE.InstancedMesh {
  const { w, h, g } = frame, d = o.depth ?? T.stud, z = -T.drywall - d / 2, sp = o.spacing ?? 0.4064, ops = o.openings ?? [], tw = T.studW
  const m = o.material ?? stage.mats.surface('pine'), L: { p: V3; s: V3; r?: V3; k: number }[] = []
  const vert = (x: number, y0: number, y1: number, k: number) => { if (y1 - y0 > 0.02) L.push({ p: [x, (y0 + y1) / 2, z], s: [y1 - y0, 1, 1], r: [0, 0, Math.PI / 2], k }) }
  const horiz = (x0: number, x1: number, y: number, k: number, hh = 1) => { if (x1 - x0 > 0.02) L.push({ p: [(x0 + x1) / 2, y, z], s: [x1 - x0, hh, 1], k }) }
  const doors = ops.filter((q) => q[1] < 0.02).sort((a, b) => a[0] - b[0])
  let x = 0
  for (const q of [...doors, [w, 0, w, 0] as Opening]) { horiz(x, q[0], tw / 2, 0); x = q[2] }
  const nt = o.notch ?? []; horiz(0, w, h - tw / 2, 0.55); horiz(0, nt[0]?.[0] ?? w, h - tw * 1.5, 0.58)
  const top = h - tw * 2, xs: number[] = []
  for (let q = tw / 2; q < w - tw / 2; q += sp) xs.push(q)
  xs.push(w - tw / 2)
  for (const q of xs) {
    const hit = ops.find((p) => q > p[0] - tw && q < p[2] + tw), k = 0.08 + 0.45 * (q / w)
    if (!hit) vert(q, tw, top, k); else { vert(q, tw, hit[1] - tw, k); vert(q, hit[3] + 0.14, top, k) }
  }
  for (const p of ops) {
    const k = 0.62 + 0.3 * (p[0] / w)
    for (const s of [p[0] - tw / 2, p[2] + tw / 2]) { vert(s, tw, top, k) }
    horiz(p[0] - tw, p[2] + tw, p[3] + 0.07, k + 0.05, 3.6)
    if (p[1] > 0.05) horiz(p[0], p[2], p[1] - tw / 2, k + 0.05)
  }
  nt.forEach((q, i) => horiz(q[1], nt[i + 1]?.[0] ?? w, h - tw * 1.5, 0.58))
  const span = (a?: Win, k = 0): Win | undefined => a && stagger(Math.round(k * 100), 101, a[0], a[1], 0.3)
  const tones = o.tones ?? ['#ffffff', '#f3e9d8', '#e9dcc4'], off = (q: (typeof L)[number]) => (o.natural && q.r && q.s[0] > 1.5 && Math.floor(Math.abs(q.p[0] * 53)) % 4 === 0 ? 0.0055 * Math.sin(q.p[0] * 91) : 0)
  const items: FieldItem[] = L.map((q) => ({ p: q.p, r: q.r && [q.r[0], q.r[1], q.r[2] + off(q)] as V3, s: q.s, in: o.late && q.r && o.late[0].some((x) => Math.abs(x - q.p[0]) < 0.02) ? [o.late[1], o.late[1]] : span(o.in, q.k), out: span(o.out, q.k), color: tones[Math.floor(Math.abs(q.p[0] * 37)) % tones.length] }))
  return cover(stage, stage.field(box(1, tw, d, { bevel: o.natural ? 0.0028 : 0, grain: 'x' }), m, items, { from: o.from ?? [0, 0, 0.9], to: [0, -0.4, 0.8], uvJitter: [2.4, 0.6] }, g), o.coveredAt)
}

/** Skip drawing hidden layers after the finish is on. */
function cover<T extends THREE.Object3D>(stage: Stage, o: T, at?: number): T { if (at !== undefined) stage.tween((p) => { if (p >= at) o.visible = false }); return o }

/** Insulation batts between studs. */
export function batts(stage: Stage, frame: { g: THREE.Group; w: number; h: number }, o: { openings?: Opening[]; in?: Win; out?: Win; material?: LitMaterial; coveredAt?: number } = {}) {
  const { w, h, g } = frame, items: FieldItem[] = [], sp = 0.4064, n = Math.floor(w / sp)
  for (let i = 0; i < n; i++) {
    const x = (i + 0.5) * sp + 0.019; if ((o.openings ?? []).some((q) => x > q[0] - 0.1 && x < q[2] + 0.1)) continue
    items.push({ p: [x, h / 2, -T.drywall - 0.045], in: o.in && stagger(i, n, o.in[0], o.in[1], 0.3), out: o.out && stagger(i, n, o.out[0], o.out[1], 0.3) })
  }
  return cover(stage, stage.field(box(sp - 0.042, h - 0.12, 0.07, { bevel: 0.018, grain: 'y' }), o.material ?? stage.mats.surface('fiberglass'), items, { from: [0, 0, 0.6], uvJitter: [0.8, 0.8] }, g), o.coveredAt)
}

/**
 * Drywall the way it is hung on walls: long boards lying down, upper row first, joints staggered, a screw every foot along
 * each stud. Bare gypsum board then gets three coats of mud over seams and screws (a custom `material` is left as it is).
 */
export function drywallSheets(stage: Stage, frame: { g: THREE.Group; w: number; h: number }, o: { openings?: Opening[]; in: Win; out?: Win; material?: LitMaterial; coveredAt?: number; /** Mud and tape come from elsewhere (kit/finishing.ts) */ bare?: boolean }) {
  const { w, h, g } = frame, half = h / 2, L = w > 4.4 ? 3.6576 : 2.4384, ops = o.openings ?? [], m = o.material ?? stage.mats.surface('drywall', { color: '#cbc8bf' }), [a, b] = o.in, end = o.material ? b : a + (b - a) * 0.45
  const boards: [number, number, number, number][] = [], butts: [number, number, number][] = [], screws: [number, number][] = []
  for (const [row, y0, y1] of [[0, half, h - 0.004], [1, 0.012, half - 0.0025]] as const) { let x = 0, first = row ? L / 2 : L; while (x < w - 0.01) { let x1 = Math.min(w, x + first); if (w - x1 < 0.35) x1 = w; boards.push([x, y0, x1, y1]); if (x1 < w) butts.push([x1, y0, y1]); x = x1; first = L } }
  const from = boards.map((_, i) => a + (end - a) * (i / boards.length)), until = o.out ? o.out[0] : o.coveredAt ?? 9
  boards.forEach(([x0, y0, x1, y1], i) => {
    const bw = x1 - x0 - 0.0025, cut = ops.map((q) => [Math.max(0, q[0] - x0), Math.max(0, q[1] - y0), Math.min(bw, q[2] - x0), Math.min(y1 - y0, q[3] - y0)] as Opening).filter((q) => q[2] - q[0] > 0.01 && q[3] - q[1] > 0.01)
    const mesh = stage.mesh(wallWithEdges(bw, y1 - y0, T.drywall, cut), m, [x0 + 0.0012, y0, -T.drywall / 2 - 0.0008]); g.add(mesh); stage.show(mesh, from[i], until)
  })
  const when: Win[] = [], hand = rng(17)
  for (let x = T.studW / 2; x < w; x += 0.4064) for (let i = 0; i < 2 * Math.round(half / 0.3); i++) { const y = 0.05 + (i * (h - 0.1)) / (2 * Math.round(half / 0.3) - 1), k = boards.findIndex((q) => x >= q[0] && x <= q[2] && y >= q[1] && y <= q[3]); if (k < 0 || ops.some((q) => x > q[0] - 0.03 && x < q[2] + 0.03 && y > q[1] - 0.03 && y < q[3] + 0.03)) continue; screws.push([x + (hand() - 0.5) * 0.016, y + (hand() - 0.5) * 0.05]); when.push([from[k], from[k]]) }
  stage.field(cyl(0.0042, 0.0042, 0.0009, 10, 'z'), stage.mats.plain({ color: '#2d2c2b', rough: 0.6, metal: 0.4 }), screws.map(([x, y], i) => ({ p: [x, y, -0.0008] as V3, in: when[i], out: [until, until] as Win })), { castShadow: false }, g)
  if (!o.material && !o.bare) mud(stage, frame, { openings: ops, rows: [half], butts, screws, coats: [a + (b - a) * 0.6, a + (b - a) * 0.76, a + (b - a) * 0.92], until })
  return { boards, butts, screws, half }
}
/** wall() cannot notch an opening that reaches the sheet edge, so build the sheet from strips in that case. */
function wallWithEdges(w: number, h: number, t: number, ops: Opening[]) {
  const touching = ops.some((q) => q[0] < 0.005 || q[2] > w - 0.005)
  if (!touching) return wall(w, h, t, ops)
  const xs = [...new Set([0, w, ...ops.flatMap((q) => [q[0], q[2]])])].sort((a, b) => a - b), parts: THREE.BufferGeometry[] = []
  for (let i = 1; i < xs.length; i++) {
    const a = xs[i - 1], b = xs[i], cuts = ops.filter((q) => q[0] < (a + b) / 2 && q[2] > (a + b) / 2).sort((p, q) => p[1] - q[1]); let y = 0
    for (const c of [...cuts.map((q) => [q[1], q[3]]), [h, h]]) { if (c[0] - y > 1e-3 && b - a > 1e-3) parts.push(at(box(b - a, c[0] - y, t, { bevel: 0, grain: 'x' }), (a + b) / 2, (y + c[0]) / 2, 0)); y = c[1] }
  }
  return parts.length ? merge(parts) : box(0.001, 0.001, 0.001, { bevel: 0 })
}

// ---- trim ------------------------------------------------------------------------------------------

export const PROFILES = {
  /** 5 1/4" colonial base */
  base: [[0, 0], [0.015, 0], [0.015, 0.098], [0.013, 0.104], [0.013, 0.112], [0.009, 0.12], [0.006, 0.133], [0, 0.133]] as [number, number][],
  casing: [[0, 0], [0.018, 0], [0.018, 0.012], [0.014, 0.022], [0.012, 0.058], [0.009, 0.066], [0.009, 0.07], [0, 0.07]] as [number, number][],
  /** crown, origin at the wall/ceiling corner, y negative down */
  crown: [[0, 0], [0, -0.095], [0.012, -0.095], [0.016, -0.083], [0.03, -0.072], [0.052, -0.045], [0.068, -0.02], [0.08, -0.014], [0.08, 0]] as [number, number][],
}

/**
 * One unbroken run of crown around a plan outline [x, z], with every inside and outside corner mitred.
 * Walk the outline clockwise seen from above, room on the right (west wall: south to north; north wall: west to east).
 */
export function crownRun(path: [number, number][], ceiling: number, profile: [number, number][] = PROFILES.crown.slice(1)): THREE.BufferGeometry {
  const seg = path.slice(1).map(([x, z], i) => { const dx = x - path[i][0], dz = z - path[i][1], l = Math.hypot(dx, dz); return { n: [-dz / l, dx / l], l } })
  // How far each corner moves per metre of projection
  const mitre = path.map((_, i) => { const a = seg[i - 1]?.n ?? seg[i].n, b = seg[i]?.n ?? a, k = 1 + a[0] * b[0] + a[1] * b[1]; return [(a[0] + b[0]) / k, (a[1] + b[1]) / k] })
  const pos: number[] = [], nor: number[] = [], uv: number[] = []; let run = 0
  seg.forEach(({ n, l }, i) => {
    let up = 0
    for (let j = 1; j < profile.length; j++) {
      const [o0, y0] = profile[j - 1], [o1, y1] = profile[j], w = Math.hypot(o1 - o0, y1 - y0), N = [(n[0] * (y1 - y0)) / w, -(o1 - o0) / w, (n[1] * (y1 - y0)) / w]
      const c = (e: number, o: number, y: number, v: number) => { const P = path[i + e], M = mitre[i + e], x = P[0] + M[0] * o, z = P[1] + M[1] * o; pos.push(x, ceiling + y, z); nor.push(...N); uv.push(run + (e ? l : 0) + (P[0] + M[0] * o - P[0]) * n[1] - (z - P[1]) * n[0], v) }
      c(0, o0, y0, up); c(1, o1, y1, up + w); c(0, o1, y1, up + w); c(0, o0, y0, up); c(1, o0, y0, up); c(1, o1, y1, up + w); up += w
    }
    run += l
  })
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); return g
}

/** Baseboard (or any profile) along the wall, skipping door openings. Returns one merged geometry in wall coordinates. */
export function trimRun(w: number, profile: [number, number][], y: number, openings: Opening[] = [], pad = 0.07): THREE.BufferGeometry {
  const doors = openings.filter((q) => q[1] < 0.02).sort((a, b) => a[0] - b[0]), parts: THREE.BufferGeometry[] = []
  let x = 0
  for (const q of [...doors.map((d) => [d[0] - pad, d[2] + pad]), [w, w]]) { if (q[0] - x > 0.02) { const g = molding(profile.map(([a, b]) => [-a, b] as [number, number]).reverse(), q[0] - x, 'x'); parts.push(at(g, x, y, 0)) } x = q[1] }
  return merge(parts)
}

/** Picture-frame casing around an opening, in wall coordinates. Doors get no bottom piece; windows get a stool and apron. */
export function casing(op: Opening, width = 0.075, t = 0.018): THREE.BufferGeometry {
  const [x0, y0, x1, y1] = op, door = y0 < 0.02, b = 0.003, p: THREE.BufferGeometry[] = []
  const v = (x: number, a: number, c: number) => p.push(at(box(width, c - a, t, { bevel: b, grain: 'y' }), x, (a + c) / 2, t / 2))
  v(x0 - width / 2, y0, y1); v(x1 + width / 2, y0, y1)
  p.push(at(box(x1 - x0 + width * 2 + 0.024, width + 0.012, t + 0.004, { bevel: b, grain: 'x' }), (x0 + x1) / 2, y1 + width / 2 + 0.006, (t + 0.004) / 2))
  p.push(at(box(x1 - x0 + width * 2 + 0.05, 0.018, t + 0.02, { bevel: b, grain: 'x' }), (x0 + x1) / 2, y1 + width + 0.02, (t + 0.02) / 2))
  if (!door) { p.push(at(box(x1 - x0 + width * 2 + 0.05, 0.024, 0.055, { bevel: 0.006, grain: 'x' }), (x0 + x1) / 2, y0 - 0.012, 0.02)); p.push(at(box(x1 - x0 + width * 2, 0.07, t, { bevel: b, grain: 'x' }), (x0 + x1) / 2, y0 - 0.06, t / 2)) }
  return merge(p)
}

/** Lining of an opening through the wall depth, so windows and doors sit in a real reveal. */
export function jamb(op: Opening, depth = 0.14, t = 0.016): THREE.BufferGeometry {
  const [x0, y0, x1, y1] = op, z = -depth / 2, p: THREE.BufferGeometry[] = []
  p.push(at(box(t, y1 - y0, depth, { bevel: 0.001 }), x0 + t / 2, (y0 + y1) / 2, z), at(box(t, y1 - y0, depth, { bevel: 0.001 }), x1 - t / 2, (y0 + y1) / 2, z), at(box(x1 - x0, t, depth, { bevel: 0.001 }), (x0 + x1) / 2, y1 - t / 2, z))
  if (y0 > 0.02) p.push(at(box(x1 - x0, t, depth, { bevel: 0.001 }), (x0 + x1) / 2, y0 + t / 2, z))
  return merge(p)
}

/** Colonial double-hung window with divided lites. Origin at the opening's lower-left, z=0 at the wall face. */
export function windowUnit(stage: Stage, op: Opening, o: { cols?: number; rows?: number; depth?: number; frame?: LitMaterial; single?: boolean } = {}): THREE.Group {
  const [x0, y0, x1, y1] = op, w = x1 - x0, h = y1 - y0, g = new THREE.Group(), fr = o.frame ?? stage.mats.plain({ color: '#f4f3ef', rough: 0.35 }), z = -(o.depth ?? 0.1)
  const cols = o.cols ?? 3, rows = o.rows ?? 2, p: THREE.BufferGeometry[] = [], s = 0.045, glass: THREE.BufferGeometry[] = []
  const sash = (ya: number, yb: number, zz: number) => {
    const H = yb - ya
    for (const x of [s / 2, w - s / 2]) p.push(at(box(s, H, 0.035, { bevel: 0.003 }), x, (ya + yb) / 2, zz))
    for (const y of [ya + s / 2, yb - s / 2]) p.push(at(box(w, s, 0.035, { bevel: 0.003 }), w / 2, y, zz))
    for (let i = 1; i < cols; i++) p.push(at(box(0.018, H - s, 0.022, { bevel: 0.004 }), s + ((w - 2 * s) * i) / cols, (ya + yb) / 2, zz))
    for (let i = 1; i < rows; i++) p.push(at(box(w - s, 0.018, 0.022, { bevel: 0.004 }), w / 2, ya + s + ((H - 2 * s) * i) / rows, zz))
    glass.push(at(plane(w - 2 * s, H - 2 * s, 'z'), w / 2, (ya + yb) / 2, zz))
  }
  if (o.single) sash(0, h, 0); else { sash(0, h / 2 + s / 2, 0.018); sash(h / 2 - s / 2, h, -0.018) }
  g.add(stage.mesh(merge(p), fr), stage.mesh(merge(glass), stage.mats.glass()))
  g.position.set(x0, y0, z)
  return g
}

/** Six-panel interior door slab, hinge edge at x=0, facing +z. */
export function doorSlab(w: number, h: number, t = 0.035): THREE.BufferGeometry {
  const st = 0.11, mid = 0.09, rails = [0, 0.22, h * 0.38, h * 0.38 + 0.12, h * 0.78, h * 0.78 + 0.1, h - 0.12, h], cw = (w - 2 * st - mid) / 2, p: THREE.BufferGeometry[] = [at(box(w, h, t * 0.55, { bevel: 0.001, grain: 'y' }), w / 2, h / 2, 0)]
  for (const z of [1, -1]) {
    const zz = z * t * 0.375
    for (const x of [st / 2, w / 2, w - st / 2]) p.push(at(box(x === w / 2 ? mid : st, h, t * 0.25, { bevel: 0.003, grain: 'y' }), x, h / 2, zz))
    for (let i = 0; i < 4; i++) { const a = rails[i * 2], b = rails[i * 2 + 1]; p.push(at(box(w - 0.02, b - a, t * 0.25, { bevel: 0.003 }), w / 2, (a + b) / 2, zz)) }
    for (let i = 0; i < 3; i++) { const a = rails[i * 2 + 1], b = rails[i * 2 + 2]; for (const cx of [st + cw / 2, w - st - cw / 2]) p.push(at(box(cw - 0.03, b - a - 0.03, t * 0.18, { bevel: 0.006 }), cx, (a + b) / 2, z * t * 0.33)) }
  }
  return merge(p)
}

/** Recessed can light: trim ring plus glowing lens, facing down. Place at ceiling height. */
export function canLight(stage: Stage, r = 0.075, o: { emissive?: string; intensity?: number } = {}): THREE.Group {
  const g = new THREE.Group(), ring = extrude(circle(r + 0.018, 40), 0.006, { holes: [circle(r, 40)] }); ring.rotateX(Math.PI / 2)
  const lens = new THREE.CircleGeometry(r, 32); lens.rotateX(Math.PI / 2)
  g.add(stage.mesh(ring, stage.mats.plain({ color: '#f6f5f1', rough: 0.4 }), [0, -0.003, 0]))
  const l = stage.mesh(lens, stage.mats.copy(stage.mats.plain({ color: '#fff', emissive: o.emissive ?? '#ffe6c8', emissiveIntensity: o.intensity ?? 12 })), [0, 0.002 - 0.004, 0]); l.castShadow = false
  g.add(l); g.userData.lens = l
  return g
}
export const circle = (r: number, n = 32): [number, number][] => Array.from({ length: n }, (_, i) => [Math.cos((i / n) * 6.2831853) * r, Math.sin((i / n) * 6.2831853) * r])

/** Duplex outlet or toggle/rocker switch plate, wall coordinates, z=0 at the wall. */
export function plate(kind: 'outlet' | 'switch' = 'outlet'): THREE.BufferGeometry {
  // Real openings, so the slots and the hairline round the insert draw their own shadow
  const q = (w: number, h: number, x = 0, y = 0): [number, number][] => [[x - w / 2, y - h / 2], [x + w / 2, y - h / 2], [x + w / 2, y + h / 2], [x - w / 2, y + h / 2]]
  const p = [at(extrude(q(0.0705, 0.1155), 0.0055, { bevel: 0.0014, holes: [q(0.0352, 0.0688)] }), 0, 0, 0.00275), ...[-1, 1].map((k) => at(cyl(0.0033, 0.0033, 0.0014, 16, 'z', 0.0005), 0, k * 0.0484, 0.0058))]
  if (kind === 'outlet') p.push(at(extrude(q(0.0332, 0.0668), 0.0068, { bevel: 0.0007, holes: [1, -1].flatMap((k) => [q(0.0024, 0.0092, -0.0063, k * 0.0182 + 0.003), q(0.0024, 0.0076, 0.0063, k * 0.0182 + 0.003), q(0.0046, 0.0042, 0, k * 0.0182 - 0.0072)]) }), 0, 0, 0.0036)); else p.push(at(box(0.0328, 0.0664, 0.004, { bevel: 0.0015 }), 0, 0, 0.0055, 0.06))
  return merge(p)
}

// ---- view out of the windows -------------------------------------------------------------------------

/** Ring of wooded back yard for a room shown on its own, seen only from in and close around it. `base` is the foot of the picture, 2.2 m below the lawn. */
export function yardRing(stage: Stage, box: Room6, base = -3) {
  const t = stage.mats.baker.get('yardView', {}, stage.mats), [w, h] = t.size, r = 22, o = stage.group.position
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, transparent: true, depthWrite: false, uniforms: { map: { value: t.map }, orm: { value: t.orm }, lo: { value: new THREE.Vector3(box[0], box[1], box[2]).add(o).subScalar(1) }, hi: { value: new THREE.Vector3(box[3], box[4], box[5]).add(o).addScalar(1) } },
    // probe and reflection captures (square 90 degree views) get the yard without its green, as a photographer would white-balance it
    vertexShader: 'varying vec2 q; varying float cap; uniform vec3 lo,hi; void main(){ q=uv; vec2 f=abs(vec2(projectionMatrix[0][0],projectionMatrix[1][1])); cap=step(max(abs(f.x-1.),abs(f.y-1.)),.002); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); vec3 i=step(lo,cameraPosition)*step(cameraPosition,hi); if(i.x*i.y*i.z<.5) gl_Position=vec4(2.,2.,2.,1.); }',
    fragmentShader: 'varying vec2 q; varying float cap; uniform sampler2D map,orm; void main(){ vec3 c=texture2D(map,q).rgb*1.9; c=mix(c,dot(c,vec3(.3,.55,.15))*vec3(1.02,1.,.95),cap*.9); gl_FragColor=vec4(c,texture2D(orm,q).b); }',
  })
  const g = new THREE.CylinderGeometry(r, r, h, 72, 1, true), uv = g.attributes.uv as THREE.BufferAttribute, n = Math.round((2 * Math.PI * r) / w)
  for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * n)
  // the lawn runs from the house to the foot of the trees, using the grass band of the same picture
  const lawn = new THREE.RingGeometry(2.3, r, 40, 3, 0.031).rotateX(Math.PI / 2), lp = lawn.attributes.position, lu = lawn.attributes.uv as THREE.BufferAttribute
  for (let i = 0; i < lu.count; i++) lu.setXY(i, lp.getX(i) / w, 0.12 + 0.045 * (lp.getZ(i) / r)); lawn.translate(0, 3 - h / 2 - 0.8, 0)
  const mesh = new THREE.Mesh(merge([g, lawn]), mat); mat.name = 'yardView'; mesh.position.y = h / 2 + base; mesh.renderOrder = -5; stage.yard.add(mesh)
}
