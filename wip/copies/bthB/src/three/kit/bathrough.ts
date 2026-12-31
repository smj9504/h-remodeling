import * as THREE from 'three'
import type { FieldItem, Stage } from '../engine/stage'
import type { LitMaterial } from '../engine/materials'
import type { Opening } from './envelope'
import { at, box, cyl, extrude, lathe, merge, metricUV, pipe, rng, softBox, tube, type V3 } from './geo'
import { film, fbm, flat, flex, vn } from './finishing'
import { decal, print } from './paintgear'
import { dots, grain, heads, knotty, sticks, type Log, type Stick } from './teardown'
import { letters } from './cellar'
import * as demo from './demolition'

/**
 * Bathroom, from the opened floor to the closed wall: what was rotten cut out and patched, joists sistered, new plywood with its holes,
 * pipes and boxes in the framing, insulation, cement board with its tape and thinset.
 * Wall coordinates as everywhere: x along the wall, y up, z into the room, 0 = face of the board, framing behind -0.0127.
 */
type Geo = THREE.BufferGeometry
type V2 = [number, number]
type Ctx = CanvasRenderingContext2D
type RGB = [number, number, number]
const ss = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const lerp = (a: number, b: number, t: number) => a + (b - a) * t, P2 = Math.PI / 2, MID = -0.0572
const still = <T extends THREE.Object3D>(o: T) => { o.traverse((q) => (q.castShadow = false)); return o }
/** A material whose picture is drawn only when something with it comes into view: whole walls are large */
function later(s: Stage, w: number, h: number, per: number, from: number, until: number, draw: (x: Ctx, W: number, H: number) => void): LitMaterial {
  const m = s.mats.copy(s.mats.plain({ color: '#ffffff', rough: 0.97 })); m.name = 'drywall'; s.tween((p) => {
    if (m.map || p < from || p >= until) return; const W = Math.round(w * per), H = Math.round(h * per), c = typeof document === 'undefined' ? new OffscreenCanvas(W, H) : Object.assign(document.createElement('canvas'), { width: W, height: H }); draw(c.getContext('2d') as Ctx, W, H)
    const t = new THREE.CanvasTexture(c as HTMLCanvasElement); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; m.map = t; m.needsUpdate = true
  }); return m
}

// ---- lumber -------------------------------------------------------------------------------------------

/** New spruce, pine and fir: no two boards of a delivery have the same colour */
const NEW = ['#ffffff', '#f4e7d3', '#fff2dd', '#e9dac2', '#f8ebd6', '#dfcfb4', '#fdf0e0']
/** The pieces of a framed wall as real boards: own knots, stamp, turn and colour each, nailed. A header is two boards on edge. Takes what `field` in the scene takes: middle, length, height in 2x4 thicknesses. */
export function boards(s: Stage, items: FieldItem[], seed = 1): THREE.Group {
  const g = new THREE.Group(), r = rng(seed * 57 + 11), S: Stick[] = [], nails: { p: V3; d: V3; r?: number }[] = [], any = () => ({ k: Math.floor(r() * 8), tone: NEW[Math.floor(r() * 7)] })
  for (const { p, r: q, s: k } of items) {
    const [l, hh] = k as V3, up = !!q; if (hh > 1.5) { for (const e of [0.0252, -0.0252]) S.push({ l: l - 0.001, w: 0.038 * hh, p: [p[0], p[1], p[2] + e], r: [P2, 0, 0], ...any() }); for (const x of [-0.42, -0.2, 0.05, 0.3, 0.44]) nails.push({ p: [p[0] + x * l, p[1] + (r() - 0.5) * 0.05, p[2] + 0.0445], d: [0, 0, 1] }); continue }
    S.push({ l: l - 0.001, p: [p[0], p[1], p[2] + (r() - 0.5) * 0.0016], r: up ? [r() < 0.5 ? 0 : Math.PI, 0, P2 + (l > 1.5 ? (r() - 0.5) * 0.002 : 0)] : [r() < 0.5 ? 0 : Math.PI, 0, 0], bow: l > 1.5 ? (r() - 0.5) * 0.005 : 0, ...any() })
    if (up) for (const [y, e] of [[p[1] - l / 2 + 0.03, 1], [p[1] + l / 2 - 0.03, -1]]) for (const a of [-0.011, 0.01]) nails.push({ p: [p[0] + a, y + a * 0.6, p[2] + 0.0446], d: [0, 0.4 * e, 1], r: 0.9 })
  }
  g.add(sticks(s, S)); if (nails.length) g.add(heads(s, nails)); return g
}
/** One loose piece by its middle and size, the way partition, bench and curb are listed: along x, y or z */
export function piece(s: Stage, p: V3, [a, b, c]: V3, ax: 'x' | 'y' | 'z', seed: number): THREE.Group {
  const r = rng(seed * 31 + 7), any = { k: Math.floor(r() * 8), tone: NEW[Math.floor(r() * 7)] }, wide = ax === 'y' && a > c, g = new THREE.Group()
  g.add(sticks(s, [ax === 'x' ? { l: a, t: b, w: c, p, ...any } : ax === 'z' ? { l: c, t: b, w: a, p, r: [0, P2, 0], ...any } : { l: b, t: Math.min(a, c), w: Math.max(a, c), p, r: wide ? [0, P2, P2] : [0, 0, P2], ...any }]))
  const n: { p: V3; d: V3; r?: number }[] = []; if (ax === 'y') { const [d, u]: [V3, number] = wide ? [[1, 0, 0], a / 2] : [[0, 0, 1], c / 2]; for (const q of [-1, 1]) for (const e of [-0.009, 0.01]) n.push({ p: [p[0] + (wide ? u : e), p[1] + q * (b / 2 - 0.026) + e * 0.4, p[2] + (wide ? e : u)], d: [d[0], -0.3 * q, d[2]], r: 0.9 }) }
  else { const L = ax === 'x' ? a : c; for (let q = -L / 2 + 0.05; q < L / 2; q += 0.38 + 0.05 * r()) for (const e of [-0.016, 0.018]) n.push({ p: [p[0] + (ax === 'x' ? q : e * Math.min(1, a / 0.089)), p[1] + b / 2, p[2] + (ax === 'x' ? e * Math.min(1, c / 0.089) : q)], d: [0, 1, 0], r: 0.9 }) }
  g.add(heads(s, n)); return g
}
/** What is left of a load of 2x4 on the floor: along x, underside at y = 0, pulled apart where somebody took one */
export function pile(s: Stage, rows: number, cols: number, len: number, seed = 1): THREE.Group {
  const g = new THREE.Group(), r = rng(seed * 91 + 3), S: Stick[] = []; for (let j = 0; j < rows; j++) for (let i = 0; i < cols - (j && j === rows - 1 ? 1 : 0); i++) S.push({ l: len * (r() < 0.25 ? 0.8 : 1), p: [(r() - 0.5) * 0.07, 0.0192 + j * 0.0383, (i - (cols - 1) / 2) * 0.092 + (r() - 0.5) * 0.004 + (i === cols - 1 ? 0.03 * r() : 0)], r: [r() < 0.5 ? 0 : Math.PI, (r() - 0.5) * 0.012, 0], k: Math.floor(r() * 8), tone: NEW[Math.floor(r() * 7)] })
  g.add(sticks(s, S)); return g
}
/** Cut ends of framing lumber where they fell. Each: x, z, length, turn, standing on its edge */
export function ends(s: Stage, l: [number, number, number, number, boolean?][], seed = 1): THREE.Group {
  const g = new THREE.Group(), r = rng(seed * 17 + 5); g.add(sticks(s, l.map(([x, z, a, ry, up]) => ({ l: a, p: [x, up ? 0.0448 : 0.0193, z], r: up ? [P2, 0, ry] as V3 : [0, ry, 0] as V3, k: Math.floor(r() * 8), tone: NEW[Math.floor(r() * 7)] })))); return g
}

// ---- floor -----------------------------------------------------------------------------------------------

const JL = 3.6, JW = 2048, JH = 176
/** Two new 2x10s with everything a yard leaves on them: grain, knots, the grader's stamp, a pencil line every sixteen inches where the screws go */
const planks = (s: Stage) => print(s, 'sisters', JW, JH * 2 + 40, 0.86, (x) => {
  const r = rng(19), q = [0]; for (let k = 0; k < 2; k++) {
    const log: Log = { y0: 0.02 + 0.05 * k, z0: 0.03 + 0.045 * k, tilt: k ? 0.02 : -0.013, ring: 0.0042 + 0.0011 * k, sd: 31 + k * 9.3, knots: Array.from({ length: 7 + k }, (_, i): [number, number, number, number] => [0.2 + i * 0.46 + 0.3 * r(), 0.015 + 0.2 * r(), 0.004 + 0.014 * r() ** 1.6, 1 + 0.8 * r()]) }, [a, b, c] = [[229, 203, 158], [216, 188, 147]][k]
    dots(x, 0, k * JH, JW, JH, (i, j, d) => { const u = ((i + 0.5) / JW) * JL, v = ((j + 0.5) / JH) * 0.235, g = grain(log, u, v, q); d[0] = a; d[1] = b; d[2] = c; const m = g * 0.6; d[0] += (a * 0.74 - a) * m; d[1] += (b * 0.62 - b) * m; d[2] += (c * 0.46 - c) * m; const n = 0.94 + 0.09 * fbm(u * 2 + k * 7, v * 22) + 0.05 * (vn(u * 13, v * 500) - 0.5); d[0] *= n; d[1] *= n; d[2] *= n; const st = 0.3 * ss(0.58, 0.8, fbm(u * 1.3 + k * 11, v * 9 + 4)); d[0] += (150 - d[0]) * st; d[1] += (134 - d[1]) * st; d[2] += (112 - d[2]) * st; knotty(d, q[0], u, v, (k + Math.round(u)) % 2 === 0) })
    const ink = (t: string, u: number, v: number, px: number, c = '#46385a') => { x.fillStyle = c; x.font = `bold ${px}px Arial`; x.textBaseline = 'middle'; x.fillText(t, u, v) }, y = k * JH
    for (const u of [0.24, 0.66]) { x.save(); x.globalAlpha = 0.5 + 0.14 * k; x.translate(JW * (u + 0.05 * k), y + JH * (0.42 + 0.14 * k)); x.rotate(k ? Math.PI + 0.02 : -0.015); x.lineWidth = 2; x.strokeStyle = '#46385a'; x.beginPath(); x.ellipse(-24, 0, 19, 13, 0, 0, 6.3); x.stroke(); ink('CVG', -36, 0, 11); ink('S-P-F  No.2', 4, -9, 19); ink('KD-HT  2x10', 4, 11, 15); x.restore() }
    x.strokeStyle = 'rgba(58,56,60,0.55)'; x.lineWidth = 1.4; for (let u = 0.12; u < JL; u += 0.4064) { const X = (u / JL) * JW; x.beginPath(); x.moveTo(X, y + 6); x.lineTo(X + 1.5, y + 34 + 26 * r()); x.stroke() }
  }
  dots(x, 0, JH * 2, JW, 40, (i, j, d) => { const u = i * 0.00176, n = 0.88 + 0.16 * vn(u * 7, j * 0.4) + 0.08 * (vn(u * 60, j) - 0.5); d[0] = 222 * n; d[1] = 194 * n; d[2] = 150 * n })
})
/** New joists screwed and glued to the soft ones, full length, bearing where the old ones bear. `xs`: middles of the old joists; the new one stands against its +x side. `top`: top of the joists; pipes cross in holes, each y, z, radius. */
export function sisters(s: Stage, xs: number[], top: number, z0: number, z1: number, holes: V3[]): THREE.Group {
  const g = new THREE.Group(), L = z1 - z0, wood: Geo[] = [], hex: Geo[] = [], wash: Geo[] = [], glue: Geo[] = [], dark: Geo[] = [], r = rng(23)
  xs.forEach((x, k) => {
    const X = x + 0.0385, b = box(0.038, 0.235, L, { bevel: 0.0022 }), p = b.attributes.position as THREE.BufferAttribute, n = b.attributes.normal as THREE.BufferAttribute, u = b.attributes.uv as THREE.BufferAttribute
    for (let i = 0; i < p.count; i++) { const side = Math.abs(n.getX(i)) > 0.5; u.setXY(i, (L / 2 - p.getZ(i)) / JL, side ? 1 - (k * JH + 2 + (JH - 4) * (0.5 - p.getY(i) / 0.235)) / (JH * 2 + 40) : 1 - (JH * 2 + 20 + p.getX(i) * 700) / (JH * 2 + 40)) } wood.push(at(b, X, top - 0.1175, (z0 + z1) / 2))
    // two rows out of line, sixteen inches apart in each row, a washer head pulled tight into the wood
    for (let i = 0, z = z0 + 0.12; z < z1 - 0.06; z += 0.2032, i++) { const y = top - (i % 2 ? 0.176 : 0.058) + 0.005 * (r() - 0.5), zz = z + 0.008 * (r() - 0.5); if (holes.some((h) => Math.hypot(h[0] - y, h[1] - zz) < h[2] + 0.03)) continue; const f = X + 0.019; wash.push(at(cyl(0.0092, 0.0098, 0.0016, 22, 'x', 0.0004), f + 0.0004, y, zz)); hex.push(at(cyl(0.0052, 0.0054, 0.0052, 6, 'x'), f + 0.0034, y, zz, r() * 3)); dark.push(at(cyl(0.0112, 0.0112, 0.0003, 20, 'x'), f + 0.0001, y, zz)) }
    // the glue that came out between them
    for (let z = z0 + 0.03; z < z1 - 0.1;) { const l = 0.05 + 0.32 * r(), e = Math.min(z1 - 0.02, z + l), m = Math.max(3, Math.ceil((e - z) / 0.02)); glue.push(tube(Array.from({ length: m + 1 }, (_, i): V3 => [x + 0.0195 + (r() - 0.5) * 0.003, top + 0.0005 + 0.0016 * r(), z + ((e - z) * i) / m]), 0.0022 + 0.0016 * r(), { radial: 6 })); z = e + 0.01 + 0.07 * r() }
    for (const [y, z, R] of holes) dark.push(at(cyl(R, R, 0.0006, 26, 'x'), X + 0.0193, y, z))
  })
  g.add(s.mesh(merge(wood), planks(s)), s.mesh(merge(wash), s.mats.plain({ color: '#9b8a5e', rough: 0.42, metal: 0.75 })), s.mesh(merge(hex), s.mats.plain({ color: '#8b7a50', rough: 0.4, metal: 0.8 })), s.mesh(merge(glue), s.mats.plain({ color: '#cdb98f', rough: 0.7 })), still(s.mesh(merge(dark), s.mats.plain({ color: '#2a1d12', rough: 1 })))); return g
}
/** One sheet of new subfloor in room x and z, its top at y = 0: holes sawn where pipes come up (x, z, radius), glue in its joints, the mill's stamp */
export function floorSheet(s: Stage, ply: LitMaterial, [x0, z0, x1, z1]: Opening, holes: V3[], stamp?: [number, number, number]): THREE.Group {
  const g = new THREE.Group(), e = 0.0016, ring = ([x, z, R]: V3): V2[] => { const r = rng(Math.round(x * 900 + z * 70) + 9); return Array.from({ length: 30 }, (_, i) => { const a = -(i / 30) * 6.2832, q = R * (1 + 0.05 * (r() - 0.5)); return [x + Math.cos(a) * q, z + Math.sin(a) * q] }) }
  const o = extrude([[x0 + e, z0 + e], [x1 - e, z0 + e], [x1 - e, z1 - e], [x0 + e, z1 - e]], 0.018, { holes: holes.map(ring) }); o.rotateX(P2); g.add(s.mesh(metricUV(o, 'x', [x0 * 0.7 + 3, z0 * 1.3 + 3]), ply, [0, -0.009, 0]))
  if (stamp) { const ink = merge([letters('PLYWOOD 23/32 IN', 0.0034), at(letters('EXPOSURE 1  T AND G', 0.0023), 0, -0.036), at(letters('CD  24 OC  MILL 418', 0.0023), 0, -0.07)]); g.add(still(s.mesh(at(ink.rotateX(-P2), stamp[0], 0.0004, stamp[1], 0, stamp[2]), s.mats.plain({ color: '#77654b', rough: 0.95 })))) }
  return g
}
/** End of a drain line standing in the room: white pipe, purple where the primer ran past the hub, a knock-out cap glued in. Origin: floor, `h` high. */
export function capped(s: Stage, r: number, h: number, seed = 1): THREE.Group {
  const g = new THREE.Group(), w = s.mats.plain({ color: '#ece9e1', rough: 0.38 }), q = rng(seed * 5 + 1), rib = Array.from({ length: 3 }, (_, i) => at(box(r * 1.5, 0.002, 0.003, { bevel: 0.0006 }), 0, h + 0.0016, 0, 0, (i * Math.PI) / 3))
  g.add(s.mesh(merge([at(cyl(r, r, h + 0.05, 34), 0, h / 2 - 0.025, 0), at(lathe([[r * 0.8, -0.004], [r + 0.003, -0.004], [r + 0.0036, 0.001], [r + 0.002, 0.0045], [r * 0.78, 0.0045], [r * 0.72, 0.001], [0, 0.0008]], 38), 0, h - 0.001, 0), ...rib]), w), s.mesh(metricUV(new THREE.CylinderGeometry(r + 0.0004, r + 0.0004, 0.011, 34, 1, true, q() * 6, 5.2) as Geo).translate(0, h - 0.012, 0), s.mats.plain({ color: '#7a5a9c', rough: 0.45 }))); return g
}
/** Rough-in for a faucet that stands on the floor beside the tub: a steel plate screwed over the hole, a plastic box in it, both lines brought up and capped, hot on the side of `hot` (-1: toward -x). Origin: top of the subfloor. */
export function floorBox(s: Stage, hot = -1): THREE.Group {
  const g = new THREE.Group(), zinc = s.mats.surface('galvanized'), black = s.mats.plain({ color: '#202123', rough: 0.6 }), brass = s.mats.plain({ color: '#b08a45', rough: 0.38, metal: 0.9 }), W = 0.15, D = 0.1
  g.add(s.mesh(extrude([[-0.105, -0.08], [0.105, -0.08], [0.105, 0.08], [-0.105, 0.08]], 0.0022, { holes: [[[-W / 2, -D / 2], [-W / 2, D / 2], [W / 2, D / 2], [W / 2, -D / 2]]] }).rotateX(P2).translate(0, 0.0013, 0), zinc), s.mesh(merge([-1, 1].flatMap((q) => [-1, 1].map((e) => at(cyl(0.005, 0.0052, 0.003, 6), q * 0.092, 0.0036, e * 0.066)))), s.mats.plain({ color: '#a89458', rough: 0.4, metal: 0.8 })))
  g.add(s.mesh(merge([...[-1, 1].map((q) => at(box(W + 0.006, 0.075, 0.003, { bevel: 0.0008 }), 0, -0.02, (q * (D + 0.003)) / 2)), ...[-1, 1].map((q) => at(box(0.003, 0.075, D, { bevel: 0.0008 }), (q * (W + 0.003)) / 2, -0.02, 0)), at(box(W, 0.003, D, { bevel: 0 }), 0, -0.056, 0)]), black))
  for (const q of [-1, 1]) { const c = q === hot ? '#b9372c' : '#2a63b5', x = q * 0.038; g.add(s.mesh(merge([at(cyl(0.0082, 0.0082, 0.11, 18), x, 0.0, 0), at(cyl(0.0118, 0.0118, 0.024, 18, 'y', 0.001), x, -0.034, 0)]), brass), s.mesh(merge([at(cyl(0.0125, 0.0125, 0.02, 10, 'y', 0.002), x, 0.055, 0), at(box(0.024, 0.008, 0.004, { bevel: 0.001 }), x, 0.0665, 0, 0, q * 0.5)]), s.mats.plain({ color: c, rough: 0.5 }))) } return g
}
/** Long shower drain set in its mortar: a stainless channel with one outlet in the middle, a strainer in it; `taped`: closed with tape until the grate goes in, so that no thinset gets down. Along z, rim at y = 0. */
export function channel(s: Stage, l: number, taped: boolean): THREE.Group {
  const g = new THREE.Group(), steel = s.mats.surface('brushed', { color: '#a9adae' }), dark = s.mats.plain({ color: '#17181a', rough: 0.8 }), r = rng(8), hole: V2[] = Array.from({ length: 24 }, (_, i) => [Math.cos((-i / 24) * 6.2832) * 0.0255, Math.sin((-i / 24) * 6.2832) * 0.0255])
  g.add(s.mesh(merge([...[-1, 1].flatMap((q) => [at(box(0.022, 0.0012, l + 0.05, { bevel: 0, grain: 'z' }), q * 0.045, -0.0002, 0), at(box(0.0014, 0.016, l, { bevel: 0, grain: 'z' }), q * 0.0342, -0.008, 0)]), ...[-1, 1].map((q) => at(box(0.07, 0.0012, 0.026, { bevel: 0 }), 0, -0.0002, q * (l / 2 + 0.012))), extrude([[-0.034, -l / 2], [0.034, -l / 2], [0.034, l / 2], [-0.034, l / 2]], 0.0014, { holes: [hole] }).rotateX(P2).translate(0, -0.0028, 0)]), steel))
  g.add(still(s.mesh(cyl(0.026, 0.026, 0.0006, 24), dark, [0, -0.0032, 0])), s.mesh(merge([...Array.from({ length: 7 }, (_, i) => at(box(0.048 * Math.sqrt(1 - ((i - 3) / 3.9) ** 2), 0.0012, 0.0034, { bevel: 0 }), 0, -0.0016, (i - 3) * 0.0066)), at(new THREE.TorusGeometry(0.0245, 0.0014, 6, 30).rotateX(P2) as Geo, 0, -0.0014, 0)]), steel))
  if (taped) { const n = 40, P: Geo[] = []; for (const [a, b] of [[-l / 2 - 0.03, 0.07], [0.05, l / 2 + 0.03]]) { const q = new THREE.PlaneGeometry(0.096, b - a, 4, n), p = q.attributes.position as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) p.setZ(i, 0.0012 + 0.0014 * vn(p.getX(i) * 60 + a, p.getY(i) * 14) + (a > 0 ? 0.0008 : 0)); q.rotateX(-P2); q.translate(0.003 * (r() - 0.5), 0, (a + b) / 2); q.computeVertexNormals(); P.push(metricUV(q)) } g.add(s.mesh(merge(P), s.mats.plain({ color: '#4f7fae', rough: 0.72 }))) } return g
}

// ---- what was rotten -------------------------------------------------------------------------------------

/** The skin of the wall behind the studs from x0 to x1 and up to `top`, after the rot was cut out. `open`: the hole, house wrap behind it; `shut`: patched, screwed, and what stayed above it rolled with white stain blocker up to `seal`. z: face of the old skin. */
export function repair(s: Stage, o: { x0: number; x1: number; top: number; seal: number; reach: [number, number]; z: number; osb: boolean; seed: number; studs: number[] }): { open: THREE.Group; shut: THREE.Group } {
  const { x0, x1, top, z } = o, open = new THREE.Group(), shut = new THREE.Group(), w = x1 - x0, cx = (x0 + x1) / 2, m = s.mats, dark = m.plain({ color: '#1c1712', rough: 1 }), r = rng(o.seed * 7 + 1)
  const wrap = new THREE.PlaneGeometry(w, top - 0.04, 90, 40), p = wrap.attributes.position as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) p.setZ(i, 0.0006 + 0.004 * ss(0.05, 0, Math.abs(fbm(p.getX(i) * 3 + o.seed, p.getY(i) * 3) - 0.5)) + 0.0015 * vn(p.getX(i) * 14, p.getY(i) * 11)); wrap.computeVertexNormals()
  open.add(s.mesh(metricUV(wrap), o.osb ? m.plain({ color: '#b9bdbd', rough: 0.7 }) : m.plain({ color: '#5a554c', rough: 0.95 }), [cx, top / 2 + 0.02, z]), s.mesh(merge([at(box(w, 0.012, 0.0062, { bevel: 0 }), cx, top + 0.006, z + 0.002), ...(o.x0 > 0.1 ? [at(box(0.012, top, 0.0062, { bevel: 0 }), x0 - 0.006, top / 2, z + 0.002)] : [at(box(0.012, top, 0.0062, { bevel: 0 }), x1 + 0.006, top / 2, z + 0.002)])]), m.surface('osb', { cA: '#8d7450', cB: '#6e5839', cC: '#a58a62' })))
  shut.add(s.mesh(at(box(w - 0.006, top - 0.044, 0.0008, { bevel: 0, grain: o.osb ? 'y' : 'x', uv: [0.61, 0.23] }), cx, top / 2 + 0.02, z + 0.0008), o.osb ? m.surface('osb', { cA: '#dcc190', cB: '#c4a470', cC: '#ead6ad' }) : m.surface('drywall', { color: '#b3a68f' })), still(s.mesh(box(w + 0.004, top - 0.03, 0.0004, { bevel: 0 }), dark, [cx, top / 2 + 0.019, z + 0.0003])))
  // new wood behind the joint, so that both edges have something to be screwed to
  const xs = o.studs.filter((x) => x > x0 - 0.03 && x < x1 + 0.03), S: Stick[] = [], H: { p: V3; d: V3; r?: number }[] = []; for (let i = 1; i < xs.length; i++) { const a = xs[i - 1] + 0.0195, b = xs[i] - 0.0195; if (b - a < 0.05) continue; S.push(o.osb ? { l: b - a, p: [(a + b) / 2, top + 0.012 * (r() - 0.5), z + 0.0205], r: [P2, 0, 0], k: Math.floor(r() * 8), tone: NEW[i % 7] } : { l: b - a, t: 0.019, p: [(a + b) / 2, top + 0.012 * (r() - 0.5), z + 0.011], r: [P2, 0, 0], k: Math.floor(r() * 8), tone: NEW[i % 7] }); for (const [e, q] of [[-0.3, -0.022], [0.28, -0.026], [-0.22, 0.024], [0.33, 0.021]]) H.push({ p: [(a + b) / 2 + e * (b - a), top + q, z + (o.osb ? 0.0396 : 0.0206)], d: [0, 0, 1] }) }
  if (S.length) shut.add(sticks(s, S), heads(s, H))
  if (o.osb) shut.add(still(s.mesh(merge([at(letters('OSB 7/16  24/16  EXPOSURE 1', 0.0021), x0 + 0.5, 0.2, z + 0.0014), at(letters('MILL 052  PS2', 0.0021), x0 + 0.5, 0.165, z + 0.0014), at(letters('THIS SIDE DOWN', 0.0026), x0 + 0.9, 0.43, z + 0.0014)]), m.plain({ color: '#6b4a34', rough: 0.95 }))))
  // stain blocker: rolled on by hand, thin and streaky at its edge
  const [a, b] = o.reach, W = b - a, Hh = o.seal + 0.24, g = new THREE.PlaneGeometry(W, Hh, Math.round(W / 0.009), Math.round(Hh / 0.009)).toNonIndexed(), q = g.attributes.position as THREE.BufferAttribute, P: number[] = [], C: number[] = [], base: RGB = o.osb ? [0.8, 0.66, 0.45] : [0.66, 0.6, 0.51]
  const bay = (x: number) => x < x0 - 0.02 || x > x1 + 0.02, thick = (x: number, y: number) => { const e = Math.min(x - a, b - x) - 0.03 * fbm(y * 7, 3 + o.seed), u = o.seal - 0.1 - y + 0.13 * (fbm(x * 2.2 + o.seed, 1) - 0.5) + 0.05 * (fbm(x * 17, o.seed) - 0.5) + 0.028 * (vn(x * 75, y * 3) - 0.5); return (0.35 * ss(-0.05, 0.03, Math.min(e, u)) + 0.65 * ss(-0.005, 0.11, Math.min(e, u))) * (0.72 + 0.34 * vn(x * 46, y * 2.2)) * (0.86 + 0.2 * vn(x * 5, y * 5)) }
  for (let i = 0; i < q.count; i += 3) { const t = [0, 1, 2].map((k) => { const x = q.getX(i + k) + (a + b) / 2, y = q.getY(i + k) + 0.036 + Hh / 2; return [x, y, thick(x, y)] }); if (t.every((v) => v[2] < 0.03 || (v[1] < top + 0.004 && !bay(v[0])))) continue; for (const [x, y, k] of t) { P.push(x, y, z + 0.0005); C.push(...base.map((v) => lerp(v, 0.98, Math.min(1, k)))) } }
  const o2 = new THREE.BufferGeometry(); o2.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); o2.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); o2.computeVertexNormals(); shut.add(still(s.mesh(metricUV(o2, 'x', [0.2, 0.2]), o.osb ? m.surface('osb', { cA: '#e4e0d5', cB: '#d2cdc0', cC: '#f0ece2', vertexColors: true }) : m.surface('drywall', { color: '#e6e3da', vertexColors: true })))); return { open, shut }
}
/** Back of the neighbour's drywall: the long joint with compound squeezed through, screws that missed their stud */
export function joint(s: Stage, w: number, y: number, z: number, clear: (x: number, y: number) => boolean, studs: number[], seed = 1): THREE.Group {
  const g = new THREE.Group(), r = rng(seed * 13 + 2), lump: Geo[] = [], miss: FieldItem[] = [], seam: Geo[] = []; for (let x = 0.02; x < w; x += 0.012 + 0.05 * r() ** 2) if (clear(x, y)) { if (r() < 0.75) lump.push(at(new THREE.IcosahedronGeometry(1, 1).scale(0.006 + 0.02 * r() ** 2, 0.004 + 0.007 * r() ** 2, 0.003 + 0.005 * r()) as Geo, x, y + (r() - 0.5) * 0.006, z, 0, 0, r() * 0.5)); seam.push(at(box(0.06, 0.0028, 0.0005, { bevel: 0 }), x, y, z + 0.0002)) }
  for (const x of studs) for (let v = 0.24; v < 2.5; v += 0.3 + 0.1 * r()) if (r() < 0.2 && clear(x, v)) miss.push({ p: [x + (r() < 0.5 ? -1 : 1) * (0.026 + 0.008 * r()), v, z + 0.007], r: [(r() - 0.5) * 0.4, (r() - 0.5) * 0.4, 0] })
  if (lump.length) g.add(s.mesh(merge(lump.map((q) => metricUV(q))), s.mats.surface('plaster', { color: '#cfc9bb' })), still(s.mesh(merge(seam), s.mats.plain({ color: '#4d4234', rough: 0.95 })))); s.field(at(cyl(0.0017, 0.0004, 0.014, 6, 'z'), 0, 0, 0), s.mats.plain({ color: '#5b5753', rough: 0.5, metal: 0.7 }), miss, {}, g); return g
}

// ---- water ------------------------------------------------------------------------------------------------

const PEX = 0.0085, RED = { color: '#bb3a2d', rough: 0.42 }, BLUE = { color: '#2c61ad', rough: 0.42 }, BRASS = { color: '#b08a45', rough: 0.36, metal: 0.9 }, CRIMP = { color: '#2b2d30', rough: 0.45, metal: 0.6 }
/** Lines of plastic water pipe with the maker's print, a hair out of straight between its clips */
export function pex(s: Stage, runs: V3[][], cold: boolean, bend = 0.05): THREE.Group {
  const g = new THREE.Group(), ink: Geo[] = []; g.add(s.mesh(merge(runs.map((q) => pipe(q, PEX, bend, 14))), s.mats.plain(cold ? BLUE : RED)))
  for (const q of runs) for (let i = 1; i < q.length; i++) { const [a, b] = [q[i - 1], q[i]]; if (Math.abs(b[1] - a[1]) < 0.3) continue; for (let y = Math.min(a[1], b[1]) + 0.12; y < Math.max(a[1], b[1]) - 0.2; y += 0.42) { const t = (y - a[1]) / (b[1] - a[1]); ink.push(at(letters('PEX 1/2 100PSI 180F', 0.0011).rotateZ(P2), lerp(a[0], b[0], t) + 0.004, y, lerp(a[2], b[2], t) + PEX + 0.0002)) } }
  if (ink.length) g.add(still(s.mesh(merge(ink), s.mats.plain({ color: '#e8e6e0', rough: 0.6 })))); return g
}
/** Ends of plastic pipe closed with a brass plug and a crimped ring, for the pressure test */
export const plugs = (s: Stage, l: V3[]): THREE.Group => { const g = new THREE.Group(); g.add(s.mesh(merge(l.flatMap(([x, y, z]) => [at(cyl(0.0062, 0.0062, 0.014, 14), x, y + 0.006, z), at(cyl(0.0105, 0.0105, 0.009, 6, 'y', 0.0008), x, y + 0.0165, z)])), s.mats.plain(BRASS)), s.mesh(merge(l.map(([x, y, z]) => at(cyl(0.0106, 0.0106, 0.0095, 20, 'y', 0.0006), x, y - 0.011, z))), s.mats.plain(CRIMP))); return g }
/** Steel plates with teeth, hammered over the edge of the wood wherever a screw could reach a pipe or a cable: x, y each */
export function nailPlates(s: Stage, l: V2[], z = -0.0122): THREE.Group {
  const g = new THREE.Group(), r = rng(l.length * 3 + 1), plate: Geo[] = [], dent: Geo[] = []; for (const [x, y] of l) { const t = (r() - 0.5) * 0.06, q = extrude([[-0.0185, -0.062], [0.0185, -0.062], [0.0185, 0.062], [-0.0185, 0.062]], 0.0014, { bevel: 0.0002 }); plate.push(at(q, x, y, z, 0, 0, t)); for (const e of [-1, 1]) for (const f of [-1, 1]) dent.push(at(box(0.006, 0.0014, 0.0005, { bevel: 0 }), x + e * 0.0105 - t * f * 0.05, y + f * 0.05, z + 0.0009, 0, 0, t)) }
  g.add(s.mesh(merge(plate), s.mats.surface('galvanized', { rough: 1.1 })), still(s.mesh(merge(dent), s.mats.plain({ color: '#4d5052', rough: 0.7, metal: 0.5 })))); return g
}
/**
 * One shower valve roughed in the way it is done here: body screwed to a 2x6 across the bay, hot on the left port, cold on the right, up to the rain head, down and over to the hand shower.
 * u: its middle; bays: faces of the studs left and right of it, and of the bay to the right; side: where the line to the head climbs past the niche; head: height of the arm.
 */
export function showerValve(s: Stage, u: number, o: { bay: V2; next: V2; side: number; head: number; seed: number }): { wood: THREE.Group; body: THREE.Group; copper: THREE.Group; lines: THREE.Group } {
  const y = 0.95, z = -0.041, wood = new THREE.Group(), body = new THREE.Group(), copper = new THREE.Group(), lines = new THREE.Group(), brass = s.mats.plain(BRASS), steel = s.mats.plain({ color: '#b6b9ba', rough: 0.35, metal: 0.9 }), r = rng(o.seed * 9 + 2)
  // blocks flush with the back of the studs, right behind what is screwed to them
  const zb = -0.0829, block = (a: number, b: number, h: number, w: number): Stick => ({ l: b - a - 0.002, w, p: [(a + b) / 2, h, zb], r: [P2, 0, 0], k: Math.floor(r() * 8), tone: NEW[Math.floor(r() * 7)] }); wood.add(sticks(s, [block(...o.bay, y, 0.14), block(...o.bay, o.head, 0.14), block(...o.bay, 0.42, 0.089), block(...o.next, 0.98, 0.14)]))
  body.add(s.mesh(merge([softBox(0.064, 0.07, 0.046, 0.011, 3), at(cyl(0.029, 0.031, 0.026, 28, 'z', 0.003), 0, 0, 0.03), ...[-1, 1].flatMap((q) => [at(cyl(0.0125, 0.0125, 0.03, 16, 'x'), q * 0.045, 0, 0), at(cyl(0.0148, 0.0148, 0.012, 6, 'x'), q * 0.055, 0, 0), at(cyl(0.0125, 0.0125, 0.03, 16), 0, q * 0.048, 0), at(cyl(0.0148, 0.0148, 0.012, 6), 0, q * 0.058, 0), at(cyl(0.007, 0.007, 0.012, 14, 'z'), q * 0.036, 0.018, 0.02), at(box(0.018, 0.012, 0.004, { bevel: 0.001 }), q * 0.03, -0.038, -0.02)])]), brass, [u, y, z]), s.mesh(merge([at(cyl(0.0085, 0.0085, 0.05, 16, 'z'), 0, 0, 0.065), at(cyl(0.021, 0.021, 0.012, 26, 'z', 0.002), 0, 0, 0.047), ...[-1, 1].map((q) => at(cyl(0.004, 0.004, 0.003, 8, 'z'), q * 0.031, -0.038, -0.0165))]), steel, [u, y, z]))
  const X = o.side, hx = u + 0.16, sx = u + 0.32, Y = y - 0.11; copper.add(demo.copper(s, [[[u, y + 0.06, z], [u, 1.118, z], [X, 1.118, z], [X, o.head, z], [hx, o.head, z], [hx, o.head, -0.008]], [[u, y - 0.06, z], [u, Y, z], [sx, Y, z], [sx, 0.98, z], [sx, 0.98, -0.008]]], { fresh: true, joints: [[X, 1.72, z]] }))
  copper.add(s.mesh(merge([[hx, o.head], [sx, 0.98]].flatMap(([a, b]) => [at(cyl(0.0125, 0.0125, 0.03, 18, 'z', 0.001), a, b, z + 0.014), at(box(0.06, 0.016, 0.0045, { bevel: 0.0015 }), a, b, -0.0612), at(box(0.024, 0.024, 0.02, { bevel: 0.003 }), a, b, -0.052)])), brass), s.mesh(merge([[hx, o.head], [sx, 0.98]].flatMap(([a, b]) => [-1, 1].map((q) => at(cyl(0.0038, 0.0038, 0.0025, 9, 'z'), a + q * 0.024, b, -0.058)))), steel))
  const run = (d: number, cold: boolean) => { const x = u + d, q = Math.sign(d), l: V3[] = [[x + 0.004 * q, -0.1, MID], [x, 0.42, -0.0545], [x + 0.003, 0.68, -0.062], [x, y - 0.028, z - 0.0125]]; lines.add(pex(s, [l], cold, 0.2)); return [at(cyl(0.0095, 0.0095, 0.022, 16), x, y - 0.012, z - 0.003), at(box(0.021, 0.021, 0.021, { bevel: 0.004 }), x, y + 0.002, z), at(cyl(0.0095, 0.0095, 0.036, 16, 'x'), x - q * 0.026, y, z)] }
  lines.add(s.mesh(merge([...run(-0.1, false), ...run(0.1, true)]), brass), s.mesh(merge([-0.1, 0.1].map((d) => at(cyl(0.0107, 0.0107, 0.0095, 20, 'y', 0.0006), u + d, y - 0.032, z - 0.0125))), s.mats.plain(CRIMP)))
  // plastic clips nailed to the block
  lines.add(s.mesh(merge([-0.1, 0.1].flatMap((d) => [at(new THREE.TorusGeometry(0.0106, 0.0021, 7, 16, Math.PI).rotateX(P2) as Geo, u + d, 0.42, -0.0545), at(box(0.014, 0.0075, 0.009, { bevel: 0.0012 }), u + d + 0.0165, 0.42, -0.0595), at(box(0.014, 0.0075, 0.009, { bevel: 0.0012 }), u + d - 0.0165, 0.42, -0.0595)]).map((q) => metricUV(q))), s.mats.plain({ color: '#e9e7e0', rough: 0.5 })), s.mesh(merge([-0.1, 0.1].flatMap((d) => [-1, 1].map((q) => at(cyl(0.003, 0.003, 0.002, 8, 'z'), u + d + q * 0.0165, 0.42, -0.0545)))), steel)); return { wood, body, copper, lines }
}

// ---- electric ----------------------------------------------------------------------------------------------

/** Flat yellow cable along the framing, stapled with insulated staples: where (on the cable) and which way the wood lies from there (`d`: -1 to the left, 1 to the right, 0 behind it) */
export function romex(s: Stage, runs: V3[][], staples: [number, number, number, -1 | 0 | 1][], z = MID): THREE.Group {
  const g = new THREE.Group(); g.add(s.mesh(merge(runs.map((q) => flex(q, 0.0104, 0.0052, { seg: q.length * 16 }))), s.mats.plain({ color: '#d8b130', rough: 0.52 })))
  g.add(s.mesh(merge(staples.map(([x, y, zz, d]) => (d ? at(box(0.0075, 0.0075, 0.02, { bevel: 0.0012 }), x + d * 0.0005, y, zz || z) : at(box(0.02, 0.0075, 0.0075, { bevel: 0.0012 }), x, y, zz || z)))), s.mats.plain({ color: '#e7e5de', rough: 0.55 })), s.mesh(merge(staples.flatMap(([x, y, zz, d]) => [-1, 1].map((q) => (d ? at(cyl(0.0022, 0.0022, 0.0014, 8, 'x'), x - d * 0.0038, y, (zz || z) + q * 0.0072) : at(cyl(0.0022, 0.0022, 0.0014, 8, 'z'), x + q * 0.0072, y, (zz || z) + 0.0042))))), s.mats.plain({ color: '#9b9fa1', rough: 0.4, metal: 0.9 }))); return g
}
/** Telescoping bar between two studs that carries a box standing away from them */
export const barHanger = (s: Stage, x0: number, x1: number, y: number, z = -0.0735): THREE.Mesh => s.mesh(merge([at(box((x1 - x0) * 0.62, 0.028, 0.0014, { bevel: 0 }), x0 + (x1 - x0) * 0.31, y, z), at(box((x1 - x0) * 0.6, 0.022, 0.0014, { bevel: 0 }), x1 - (x1 - x0) * 0.3, y, z + 0.0015), ...[[x0, 1], [x1, -1]].map(([x, q]) => at(box(0.0014, 0.03, 0.04, { bevel: 0 }), x + q * 0.0008, y, z + 0.018))]), s.mats.surface('galvanized'))

// ---- insulation ----------------------------------------------------------------------------------------------

const WOOL = (s: Stage, k: number) => s.mats.surface('fiberglass', [{ cA: '#efc2c5', cB: '#dca0a8', scale: 0.6 }, { cA: '#f3cfcd', cB: '#e0aeb0', scale: 0.72 }, { cA: '#e8b4b9', cB: '#d0929b', scale: 0.52 }][k % 3])
/** Batts without paper in the bays [x0, x1, y0, y1] of an outer wall: swelling between the studs, pressed in where a cable runs, torn a little where the knife went, never two alike. `press`: x, y, half width, half height, how deep. */
export function wool(s: Stage, bays: Opening[], press: [number, number, number, number, number][] = [], seed = 1): THREE.Group {
  const g = new THREE.Group(), r = rng(seed * 83 + 9), by: Geo[][] = [[], [], []]
  bays.forEach(([x0, x1, y0, y1], n) => {
    // now and then a bay is filled from two pieces, a finger of shadow between them
    const cuts = y1 - y0 > 1.7 && n % 3 !== 1 ? [y0, y0 + (y1 - y0) * (0.34 + 0.3 * r()), y1] : [y0, y1]
    for (let c = 1; c < cuts.length; c++) {
      const a = cuts[c - 1] + (c > 1 ? 0.004 : 0), b = cuts[c] - (c < cuts.length - 1 ? 0.004 : 0.002 + 0.01 * r()), w = x1 - x0, h = b - a, o = n * 7.7 + c * 3.1 + seed, out = -0.02 - 0.012 * r(), lean = (r() - 0.5) * 0.012, side = 0.001 + 0.006 * r() * r(), nx = 26, ny = Math.max(6, Math.round(h / 0.02)), P: number[] = [], U: number[] = [], I: number[] = []
      for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
        const u = 0.5 - 0.5 * Math.cos((i / nx) * Math.PI), v = j / ny, X = x0 + side + u * (w - side * 1.4), Y = a + v * h, e = Math.min(u, 1 - u) * w, q = Math.min(v, 1 - v) * h, loft = 0.021 * (fbm(X * 6 + o, Y * 2.1) - 0.5) + 0.012 * (fbm(X * 21 + o, Y * 15) - 0.5) + 0.004 * (vn(X * 110, Y * 110 + o) - 0.5)
        let z = out + lean * v + loft - 0.034 * ss(0.045, 0, e) * (0.5 + 0.8 * vn(Y * 3 + o, i < nx / 2 ? 2 : 8)) - 0.045 * ss(0.03, 0, q); for (const [px, py, hw, hh, d] of press) z -= d * ss(1.6, 0.7, Math.abs(X - px) / hw) * ss(1.5, 0.8, Math.abs(Y - py) / hh)
        P.push(X, Y + (q < 0.001 ? 0.006 * (vn(X * 40, o) - 0.5) : 0), Math.min(-0.0128, Math.max(-0.108, i % nx ? z : -0.1))); U.push(X, Y); if (i < nx && j < ny) { const k = j * (nx + 1) + i; I.push(k, k + 1, k + nx + 2, k, k + nx + 2, k + nx + 1) }
      }
      const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); q.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); q.setIndex(I); q.computeVertexNormals(); by[(n * 2 + c) % 3].push(q)
    }
  })
  by.forEach((l, k) => { if (l.length) g.add(s.mesh(merge(l), WOOL(s, k))) }); return g
}
/** Foam board behind a recess in an outer wall: foil-faced, cut to the opening, canned foam all round. In wall coordinates, front at z. */
export function foamBack(s: Stage, [x0, y0, x1, y1]: Opening, z: number, seed = 1): THREE.Group {
  const g = new THREE.Group(), r = rng(seed * 11 + 4), w = x1 - x0, h = y1 - y0, bead: Geo[] = [], round: V2[] = []; for (let x = 0; x < w; x += 0.016) round.push([x0 + x, y0 + 0.006], [x0 + x, y1 - 0.006]); for (let y = 0; y < h; y += 0.016) round.push([x0 + 0.006, y0 + y], [x1 - 0.006, y0 + y])
  for (const [x, y] of round) if (r() < 0.93) { const k = 0.007 + 0.009 * r() * r(); bead.push(metricUV(new THREE.IcosahedronGeometry(1, 2).scale(k * (0.9 + 0.5 * r()), k * (0.8 + 0.4 * r()), k * 0.75) as Geo).translate(x + (r() - 0.5) * 0.008, y + (r() - 0.5) * 0.008, z)) }
  g.add(s.mesh(box(w - 0.006, h - 0.006, 0.0254, { bevel: 0.0008 }), s.mats.surface('foilBlanket', { color: '#d5d8d8', scale: 1.2 }), [(x0 + x1) / 2, (y0 + y1) / 2, z - 0.0127]), still(s.mesh(merge([0, 1, 2, 3].map((i) => at(letters(i % 2 ? '1 IN  POLYISO  R-6.5' : 'RIGID FOAM  R-6.5', 0.0018), x0 + 0.05 + 0.3 * (i >> 1) - 0.05 * (i % 2), y0 + (i % 2 ? 0.055 : 0.14), z + 0.0005))), s.mats.plain({ color: '#3b5f86', rough: 0.7 }))), s.mesh(merge(bead), s.mats.plain({ color: '#e6d9a8', rough: 0.85 }))); return g
}
/** Ready-made niche of coated foam, set in the opening with its lip on the board, screwed and smeared with sealant */
export function foamNiche(s: Stage, [x0, y0, x1, y1]: Opening, deep: number, seed = 1): THREE.Group {
  const g = new THREE.Group(), w = x1 - x0, h = y1 - y0, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, t = 0.0038, lip = 0.038, r = rng(seed * 3 + 8), grey = s.mats.surface('plaster', { color: '#8f938f', scale: 0.5 })
  g.add(s.mesh(merge([at(box(w, h, 0.004, { bevel: 0 }), cx, cy, -deep - 0.0032), ...[-1, 1].flatMap((q) => [at(box(w, t, deep, { bevel: 0 }), cx, cy + (q * (h - 0.008)) / 2, -deep / 2 - 0.001), at(box(t, h, deep, { bevel: 0 }), cx + (q * (w - 0.008)) / 2, cy, -deep / 2 - 0.001), at(box(w + 2 * lip, lip + 0.006, 0.0018, { bevel: 0.0004 }), cx, cy + q * (h / 2 + lip / 2 - 0.002), 0.0002), at(box(lip + 0.006, h - 0.01, 0.0018, { bevel: 0.0004 }), cx + q * (w / 2 + lip / 2 - 0.002), cy, 0.0002)])]), grey))
  const n: V2[] = []; for (let x = x0 - 0.02; x <= x1 + 0.03; x += 0.17) n.push([x, y0 - 0.021], [x + 0.03, y1 + 0.021]); g.add(s.mesh(merge(n.flatMap(([x, y]) => [at(cyl(0.0115, 0.0115, 0.0012, 18, 'z'), x, y, 0.0014), at(cyl(0.0042, 0.0042, 0.0014, 10, 'z'), x, y, 0.0022)])), s.mats.plain({ color: '#a9adad', rough: 0.45, metal: 0.8 })))
  // sealant pulled over the edge of the lip with a wide knife
  const P: number[] = [], U: number[] = [], smear = (ax: number, ay: number, bx: number, by: number, k: number) => { const L = Math.hypot(bx - ax, by - ay), n = Math.ceil(L / 0.006), nx = -(by - ay) / L, ny = (bx - ax) / L, row = (i: number, q: number): V2 => { const t = i / n, d = q * (0.011 + 0.02 * fbm(i * 0.05 + k * 9, q + 3) + 0.004 * vn(i * 0.9, k + q)); return [lerp(ax, bx, t) + nx * d, lerp(ay, by, t) + ny * d] }; for (let i = 0; i < n; i++) { const A = row(i, -1), B = row(i + 1, -1), C = row(i + 1, 1), D = row(i, 1); for (const [x, y] of [A, B, C, A, C, D]) { P.push(x, y, 0.0017 + 0.0003 * vn(x * 50, y * 50)); U.push(x, y) } } }, l = lip + 0.002
  smear(x0 - l, y0 - l, x1 + l, y0 - l, 1); smear(x1 + l, y0 - l, x1 + l, y1 + l, 2); smear(x1 + l, y1 + l, x0 - l, y1 + l, 3); smear(x0 - l, y1 + l, x0 - l, y0 - l, 4)
  const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); q.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); q.computeVertexNormals(); g.add(still(s.mesh(q, s.mats.surface('plaster', { color: '#7b7e7d', scale: 0.4 })))); return g
}

// ---- cement board ----------------------------------------------------------------------------------------------

/** How a wall is boarded: height of the rows, where the sheets of each row end (always on a stud), what is cut out, round holes (x, y, radius), corners that get tape, lines of studs */
export interface Hang { w: number; h: number; rows: number[]; butts: number[][]; ops: Opening[]; holes?: V3[]; corners?: number[]; studs: number[]; seed: number; /** height the tape on the corners goes up to */ base?: boolean }
interface Cut { r: Opening; row: number; n: number }
const sheetsOf = (H: Hang): Cut[] => H.rows.slice(1).flatMap((y1, i) => { const c = [0, ...H.butts[i], H.w]; return c.slice(1).map((x1, k): Cut => ({ r: [c[k], H.rows[i], x1, y1], row: i, n: i * 7 + k })) })
/** Screws of a sheet, eight inches apart along its studs and both of its ends. `seam`: goes under the tape later */
const fixed = (H: Hang): { x: number; y: number; n: number; seam: boolean }[] => { const r = rng(H.seed * 29 + 1), out: { x: number; y: number; n: number; seam: boolean }[] = [], no = (x: number, y: number) => H.ops.some((q) => x > q[0] - 0.014 && x < q[2] + 0.014 && y > q[1] - 0.014 && y < q[3] + 0.014) || (H.holes ?? []).some((q) => Math.hypot(x - q[0], y - q[1]) < q[2] + 0.02); for (const { r: [x0, y0, x1, y1], n } of sheetsOf(H)) for (const x of [...(x0 > 0.01 ? [x0 + 0.0125] : []), ...H.studs.filter((q) => q > x0 + 0.03 && q < x1 - 0.03), ...(x1 < H.w - 0.01 ? [x1 - 0.0125] : [])]) for (let y = y0 + 0.022; y < y1; y += 0.196) { const a = x + 0.006 * (r() - 0.5), b = Math.min(y1 - 0.018, y + 0.012 * (r() - 0.5)); if (!no(a, b)) out.push({ x: a, y: b, n, seam: b - y0 < 0.06 || y1 - b < 0.06 || x - x0 < 0.03 || x1 - x < 0.03 }) } return out }
/** Grey cement skin with its sand, clouds and crumbs, w × h dots */
function grit(x: Ctx, W: number, H: number, [a, b, c]: number[], seed: number, sand = 1) {
  const im = x.createImageData(W, H), d = im.data, r = rng(seed * 101 + 3), G = 14, nx = Math.ceil(W / G) + 2, ny = Math.ceil(H / G) + 2, C = new Float32Array(nx * ny); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) C[j * nx + i] = 0.94 + 0.12 * fbm(i * 0.09 + seed, j * 0.09)
  for (let j = 0, k = 0; j < H; j++) { const v = j / G, q = Math.floor(v), f = v - q; for (let i = 0; i < W; i++, k += 4) { const u = i / G, p = Math.floor(u), e = u - p, o = q * nx + p, t = r(), n = lerp(lerp(C[o], C[o + 1], e), lerp(C[o + nx], C[o + nx + 1], e), f) + sand * (0.11 * (r() - 0.5) + (t > 0.985 ? 0.16 : t < 0.02 ? -0.2 : 0)); d[k] = a * n; d[k + 1] = b * n; d[k + 2] = c * n; d[k + 3] = 255 } } x.putImageData(im, 0, 0)
}
/** One sheet as it leaves the factory: smooth band along both long edges, a mark for a screw every eight inches, the invented name of the board again and again; then the edge the knife left */
function face(x: Ctx, P: number, X: number, Y: number, w: number, h: number, seed: number, cutEnds: [boolean, boolean]) {
  const r = rng(seed * 61 + 17), W = w * P, H = h * P; x.save(); x.beginPath(); x.rect(X, Y, W, H); x.clip(); x.fillStyle = `rgba(${r() < 0.5 ? '255,252,240' : '40,46,52'},${0.03 + 0.06 * r()})`; x.fillRect(X, Y, W, H)
  const ou = r() * 0.2032, ov = r() * 0.05; for (const v of [Y, Y + H - 0.03 * P]) { x.fillStyle = 'rgba(196,198,194,0.24)'; x.fillRect(X, v, W, 0.03 * P) }
  x.strokeStyle = 'rgba(62,78,112,0.5)'; x.lineWidth = Math.max(1, P * 0.0018); for (let u = ou; u < w; u += 0.2032) for (let v = 0.05 + ov; v < h; v += 0.2032) { const a = X + u * P, b = Y + v * P, e = 0.007 * P; x.beginPath(); x.moveTo(a - e, b); x.lineTo(a + e, b); x.moveTo(a, b - e); x.lineTo(a, b + e); x.stroke() }
  x.fillStyle = 'rgba(56,72,108,0.62)'; x.textBaseline = 'middle'; const flip = r() < 0.4; for (let v = 0.145 + ov, k = 0; v < h; v += 0.4064, k++) for (let u = ou - 0.5 + 0.33 * (k % 2); u < w; u += 0.82) { x.save(); x.translate(X + u * P, Y + v * P); if (flip) x.rotate(Math.PI); x.font = `bold ${Math.round(0.03 * P)}px Arial, Helvetica, sans-serif`; x.fillText('TILE BACKER', 0, 0); x.font = `${Math.round(0.0145 * P)}px Arial, Helvetica, sans-serif`; x.fillText('CEMENT BOARD 1/2 IN', 0.225 * P, -0.008 * P); x.fillText('THIS SIDE OUT  FASTEN 8 IN OC', 0.225 * P, 0.0085 * P); x.restore() }
  // crumbled edge: worst at the corners and along what was scored and snapped
  const nib = (a: number, b: number, R: number, light: boolean) => { x.fillStyle = light ? 'rgba(206,207,202,0.8)' : 'rgba(58,58,56,0.85)'; x.beginPath(); for (let i = 0; i < 9; i++) { const t = (i / 9) * 6.283, q = R * (0.5 + 0.8 * r()); x.lineTo(a + Math.cos(t) * q * 1.4, b + Math.sin(t) * q) } x.fill() }
  for (const [a, b] of [[X, Y], [X + W, Y], [X, Y + H], [X + W, Y + H]]) if (r() < 0.7) { nib(a, b, (0.006 + 0.012 * r()) * P, true); nib(a, b, (0.003 + 0.008 * r()) * P, false) }
  cutEnds.forEach((c, i) => { const a = i ? X + W : X, n = Math.round(h * (c ? 46 : 12)); for (let k = 0; k < n; k++) { const b = Y + r() * H, R = (0.0012 + 0.0042 * r() ** 2) * P; if (r() < 0.6) nib(a, b, R * 1.5, true); nib(a, b, R, false) } }); for (const b of [Y, Y + H]) for (let k = 0; k < w * 14; k++) nib(X + r() * W, b, (0.001 + 0.003 * r() ** 3) * P, r() < 0.4); x.restore()
}
/** Thinset over a joint from a to b (dots): glass mesh under it, edges ragged, the trowel's lines along it */
function band(x: Ctx, P: number, [ax, ay]: V2, [bx, by]: V2, wide: number, seed: number) {
  const r = rng(seed * 37 + 5), L = Math.hypot(bx - ax, by - ay), n = Math.max(4, Math.round(L / (0.012 * P))); x.save(); x.translate(ax, ay); x.rotate(Math.atan2(by - ay, bx - ax)); const edge = (q: number, sd: number) => (wide / 2) * P * (0.72 + 0.6 * fbm(q * 0.05 + sd, sd) + 0.1 * (vn(q * 0.9, sd) - 0.5))
  x.beginPath(); for (let i = 0; i <= n; i++) x.lineTo((i / n) * L, -edge(i, seed + 2)); for (let i = n; i >= 0; i--) x.lineTo((i / n) * L, edge(i, seed + 9)); x.closePath(); x.fillStyle = 'rgba(138,139,134,0.93)'; x.fill(); x.clip()
  for (let k = 0; k < L / P * 90; k++) { const u = r() * L, v = (r() - 0.5) * wide * P * 1.3, l = (0.05 + 0.3 * r()) * P; x.strokeStyle = r() < 0.5 ? `rgba(168,169,163,${0.1 + 0.3 * r()})` : `rgba(104,105,101,${0.08 + 0.25 * r()})`; x.lineWidth = (0.001 + 0.004 * r() ** 2) * P; x.beginPath(); x.moveTo(u, v); x.lineTo(u + l, v + (r() - 0.5) * 0.006 * P); x.stroke() }
  // where it was scraped thin, the mesh stands out
  for (let u = 0; u < L; ) { const l = (0.1 + 0.3 * r()) * P; if (r() < 0.5) { x.strokeStyle = `rgba(214,216,212,${0.22 + 0.3 * r()})`; x.lineWidth = Math.max(0.8, 0.0011 * P); const h = 0.025 * P, st = 0.0058 * P; x.beginPath(); for (let q = u; q < Math.min(L, u + l); q += st) { x.moveTo(q, -h); x.lineTo(q, h) } for (let q = -h; q <= h; q += st) { x.moveTo(u, q); x.lineTo(Math.min(L, u + l), q) } x.stroke() } u += l + 0.12 * r() * P } x.restore()
}
/** The whole wall drawn once: sheets, pencil, holes; with `taped` also mesh and thinset on every joint and corner, and what the trowel wiped off beside them */
function wall(x: Ctx, W: number, Hh: number, H: Hang, taped: boolean) {
  const P = W / H.w, r = rng(H.seed * 43 + 6), Y = (y: number) => Hh - y * P; grit(x, W, Hh, [171, 173, 168], H.seed)
  for (const { r: [x0, y0, x1, y1], n } of sheetsOf(H)) { face(x, P, x0 * P, Y(y1), x1 - x0, y1 - y0, H.seed * 9 + n, [x0 > 0.01, x1 < H.w - 0.01]); x.fillStyle = 'rgba(30,30,29,0.9)'; if (x1 < H.w - 0.01) x.fillRect(x1 * P - 0.0014 * P, Y(y1), 0.0028 * P, (y1 - y0) * P); x.fillRect(x0 * P, Y(y1) - 0.0013 * P, (x1 - x0) * P, 0.0026 * P) }
  // pencil: where a stud is, where to cut
  x.lineWidth = Math.max(1, 0.0012 * P); for (const q of H.studs) if (r() < 0.5) { const y = H.rows[1 + Math.floor(r() * (H.rows.length - 2))] ?? 0.9; x.strokeStyle = 'rgba(70,72,78,0.5)'; x.beginPath(); x.moveTo(q * P, Y(y + 0.05)); x.lineTo((q + 0.002) * P, Y(y - 0.04)); x.stroke() }
  for (const [a, b, c, d] of H.ops) { x.strokeStyle = 'rgba(70,72,78,0.55)'; const e = 0.03 + 0.05 * r(); for (const [p, q, u, v] of [[a - e, b, c + e, b + 0.002], [a - e, d, c + e, d - 0.002], [a, b - e, a + 0.001, d + e], [c, b - e, c, d + e]]) { x.beginPath(); x.moveTo(p * P, Y(q)); x.lineTo(u * P, Y(v)); x.stroke() } for (let k = 0; k < ((c - a) + (d - b)) * 60; k++) { const t = r(), on = r() < (c - a) / (c - a + d - b), px = on ? lerp(a, c, t) : r() < 0.5 ? a : c, py = on ? (r() < 0.5 ? b : d) : lerp(b, d, t); x.fillStyle = r() < 0.5 ? 'rgba(206,207,202,0.8)' : 'rgba(66,66,63,0.8)'; x.beginPath(); x.ellipse(px * P, Y(py), (0.001 + 0.004 * r() * r()) * P, (0.001 + 0.003 * r()) * P, r() * 3, 0, 7); x.fill() } }
  for (const [a, b, R] of H.holes ?? []) { x.fillStyle = 'rgba(200,201,196,0.85)'; x.beginPath(); for (let i = 0; i < 26; i++) { const t = (i / 26) * 6.283, q = R * (1.06 + 0.16 * r()); x.lineTo((a + Math.cos(t) * q) * P, Y(b + Math.sin(t) * q)) } x.fill(); x.fillStyle = '#141414'; x.beginPath(); for (let i = 0; i < 26; i++) { const t = (i / 26) * 6.283, q = R * (0.95 + 0.09 * r()); x.lineTo((a + Math.cos(t) * q) * P, Y(b + Math.sin(t) * q)) } x.fill() }
  // dents of the screw heads
  for (const q of fixed(H)) if (!taped || !q.seam) { x.fillStyle = 'rgba(84,84,81,0.5)'; x.beginPath(); x.arc(q.x * P, Y(q.y), 0.0085 * P, 0, 7); x.fill() }
  // hands, dust running down, a scuff from the next sheet
  for (let k = 0; k < H.w * 5; k++) { const a = r() * W, b = Hh * (0.2 + 0.8 * r()), l = (0.03 + 0.2 * r()) * P; x.strokeStyle = r() < 0.6 ? `rgba(215,215,208,${0.08 + 0.16 * r()})` : `rgba(80,80,76,${0.06 + 0.12 * r()})`; x.lineWidth = (0.001 + 0.006 * r() ** 2) * P; x.beginPath(); x.moveTo(a, b); x.quadraticCurveTo(a + l * (r() - 0.5), b + l * 0.4, a + l * (r() - 0.3), b + l * (r() - 0.2)); x.stroke() }
  if (!taped) return; const free = (a: V2, b: V2, k: number) => { let last: V2 | null = null; const n = 60, hit = (p: V2) => H.ops.some((q) => p[0] > q[0] - 0.002 && p[0] < q[2] + 0.002 && p[1] > q[1] - 0.002 && p[1] < q[3] + 0.002); for (let i = 0; i <= n; i++) { const p: V2 = [lerp(a[0], b[0], i / n), lerp(a[1], b[1], i / n)]; if (!hit(p)) last ??= p; if (last && (hit(p) || i === n)) { band(x, P, [last[0] * P, Y(last[1])], [p[0] * P, Y(p[1])], 0.115, H.seed * 7 + k * 3 + i); last = null } } }
  H.rows.slice(1, -1).forEach((y, i) => free([0, y], [H.w, y], i)); H.butts.forEach((l, i) => l.forEach((q, k) => free([q, H.rows[i]], [q, H.rows[i + 1]], 10 + i * 5 + k))); (H.corners ?? []).forEach((q, i) => free([q, 0], [q, H.h], 40 + i)); if (H.base) free([0, 0], [H.w, 0], 50)
  for (let k = 0; k < H.w * 3; k++) { const a = r() * W, b = Y(H.rows[1 + Math.floor(r() * (H.rows.length - 2))] ?? 1) + (r() - 0.5) * 0.3 * P, l = (0.04 + 0.14 * r()) * P; x.save(); x.translate(a, b); x.rotate((r() - 0.5) * 2.2); x.fillStyle = `rgba(134,135,130,${0.3 + 0.4 * r()})`; x.beginPath(); for (let i = 0; i <= 8; i++) x.lineTo((i / 8) * l, -0.012 * P * r()); for (let i = 8; i >= 0; i--) x.lineTo((i / 8) * l, 0.016 * P * r()); x.fill(); x.restore() }
}
/** Rectangle without what is cut out of it, in rectangles */
const without = (q: Opening, ops: Opening[]): Opening[] => { const o = ops.find((c) => c[0] < q[2] - 1e-4 && c[2] > q[0] + 1e-4 && c[1] < q[3] - 1e-4 && c[3] > q[1] + 1e-4); if (!o) return q[2] - q[0] > 1e-3 && q[3] - q[1] > 1e-3 ? [q] : []; const rest = ops.filter((c) => c !== o), [a, b, c, d] = q, x0 = Math.max(a, o[0]), x1 = Math.min(c, o[2]); return [[a, b, x0, d], [x1, b, c, d], [x0, b, x1, o[1]], [x0, o[3], x1, d]].flatMap((p) => (p[2] - p[0] > 1e-3 && p[3] - p[1] > 1e-3 ? without(p as Opening, rest) : [])) }
/** Cement board on a wall: sheet after sheet between `on[0]` and `on[last]` (moments, one per lift), joints taped at `taped`, gone behind the finish at `until`. `solid`: false where the board itself is there already and only its face is wanted. */
export function backer(s: Stage, f: { g: THREE.Object3D }, H: Hang, on: number[], taped: number, until: number, solid = true) {
  const cut = sheetsOf(H), raw = later(s, H.w, H.h, 500, on[0], taped, (x, W, Hh) => wall(x, W, Hh, H, false)), mud = later(s, H.w, H.h, 500, taped, until, (x, W, Hh) => wall(x, W, Hh, H, true)), lots: Geo[][] = on.map(() => []), lot = (i: number) => Math.min(on.length - 1, Math.floor((i * on.length) / cut.length)), num = new Map(cut.map((c, i) => [c.n, i])), r = rng(H.seed + 70)
  const uv = (g: Geo) => { const p = g.attributes.position, u = g.attributes.uv as THREE.BufferAttribute; for (let i = 0; i < u.count; i++) u.setXY(i, p.getX(i) / H.w, p.getY(i) / H.h); return g }, show = (o: THREE.Object3D, a: number, b: number) => { f.g.add(o); s.show(o, a, b) }
  cut.forEach((c, i) => { const [a, b, d, e] = c.r, lift = -0.0009 * r(), g = 0.0014; for (const [x0, y0, x1, y1] of without([a + (a ? g : 0), b + (b ? g : 0.006), d - g, e - g], H.ops)) lots[lot(i)].push(uv(at(solid ? box(x1 - x0, y1 - y0, 0.0125, { bevel: 0.0004 }) : new THREE.PlaneGeometry(x1 - x0, y1 - y0) as Geo, (x0 + x1) / 2, (y0 + y1) / 2, solid ? -0.0064 + lift : 0.0003))) })
  lots.forEach((l, i) => { if (l.length) show(s.mesh(merge(l), raw), on[i], solid ? until : taped) })
  const top = s.mesh(uv(flat(H.w, H.h, H.ops, 0)), mud, [0, 0, 0.0008]); top.castShadow = false; show(top, taped, until)
  const head = merge([cyl(0.0045, 0.0045, 0.0009, 12, 'z'), at(box(0.0052, 0.0011, 0.0003, { bevel: 0 }), 0, 0, 0.0005), at(box(0.0011, 0.0052, 0.0003, { bevel: 0 }), 0, 0, 0.0005)]), steel = s.mats.plain({ color: '#9aa39b', rough: 0.45, metal: 0.65 }); for (const seam of [true, false]) { const g = new THREE.Group(); s.field(head, steel, fixed(H).filter((q) => q.seam === seam).map((q) => { const t = on[lot(num.get(q.n)!)]; return { p: [q.x, q.y, seam || !solid ? 0.0003 : 0.0006] as V3, r: [0, 0, r() * 3] as V3, in: [t, t] as V2 } }), { castShadow: false }, g); show(g, on[0], seam ? taped : until) }
}
/** Face of the board as a picture that repeats every sheet: for stacks, benches and offcuts, uv in metres */
export const boardFace = (s: Stage): LitMaterial => { const m = print(s, 'backer-face', 1016, 610, 0.96, (x, W, H) => { grit(x, W, H, [171, 173, 168], 5); face(x, W / 1.524, 0, 0, 1.524, 0.9144, 12, [false, false]) }); if (m.map!.wrapS !== THREE.RepeatWrapping) { m.map!.wrapS = m.map!.wrapT = THREE.RepeatWrapping; m.map!.repeat.set(1 / 1.524, 1 / 0.9144); m.map!.needsUpdate = true } return m }
/** Sheets of cement board flat on two skids, n high: each a little out of line, corners knocked off. Along x, underside at y = 0. */
export function boardStack(s: Stage, n: number, seed = 1): THREE.Group {
  const g = new THREE.Group(), r = rng(seed * 7 + n), l: Geo[] = [], edge: Geo[] = []; for (let i = 0; i < 16; i++) { const a = [r(), r(), r(), r(), r(), r()]; if (i >= n) continue; const c = (k: number) => (a[k] < 0.45 ? 0.012 + 0.03 * a[k] : 0.001), W = 0.762, D = 0.4572, o = extrude([[-W + c(0), -D], [W - c(1), -D], [W, -D + c(1)], [W, D - c(2)], [W - c(2) * 1.4, D], [-W + c(3), D], [-W, D - c(3)], [-W, -D + c(0)]], 0.0125, { bevel: 0.0005 }); o.rotateX(P2); (i === n - 1 ? l : edge).push(at(metricUV(o, 'x', [0.762 + i * 0.31, 0.457]), 0.02 * (a[4] - 0.5) + (i === n - 1 ? 0.012 : 0), 0.0445 + i * 0.0128, 0.018 * (a[5] - 0.5), 0, 0.012 * (a[4] - 0.5))) }
  g.add(s.mesh(merge(l), boardFace(s)), sticks(s, [-0.52, 0.54].map((x, i) => ({ l: 0.96, p: [x, 0.0191, 0.01], r: [0, P2 + 0.02 * i, 0] as V3, k: 2 + i * 3, tone: NEW[3] })))); if (edge.length) g.add(s.mesh(merge(edge), s.mats.surface('cementBoard', { k: [0, 0, 0, 0], color: '#e9e9e4' }))); return g
}
/** Strips of cement board that were scored and snapped off, crumbs round them. Each: x, z, length, width, turn, y */
export function strips(s: Stage, l: [number, number, number, number, number, number?][], seed = 1): THREE.Group {
  const g = new THREE.Group(), r = rng(seed * 41 + 2), P: Geo[] = [], bits: FieldItem[] = []; l.forEach(([x, z, a, b, t, y = 0], k) => { const out: V2[] = [], n = Math.max(3, Math.round(a / 0.025)); for (let i = 0; i <= n; i++) out.push([-a / 2 + (a * i) / n, -b / 2 + (i && i < n ? 0.004 * (r() - 0.5) : 0)]); for (let i = n; i >= 0; i--) out.push([-a / 2 + (a * i) / n + (i === 0 || i === n ? 0.006 * (r() - 0.5) : 0), b / 2 + (k % 2 ? 0.003 * (r() - 0.5) : 0)]); const o = extrude(out, 0.0125, { bevel: 0.0004 }); o.rotateX(P2); P.push(at(metricUV(o, 'x', [r() * 1.5, r()]), x, 0.0066 + y, z, 0, t)); for (let i = 0; i < a * 60; i++) { const q = 0.001 + 0.005 * r() ** 3; bits.push({ p: [x + (r() - 0.5) * a * 1.2 * Math.cos(t) + (r() - 0.5) * 0.12, q * 0.4, z - (r() - 0.5) * a * 1.2 * Math.sin(t) + (r() - 0.5) * 0.12], r: [r() * 6, r() * 6, 0], s: [q * (0.7 + r()), q * 0.6, q] }) } })
  g.add(s.mesh(merge(P), boardFace(s))); s.field(metricUV(new THREE.IcosahedronGeometry(1, 0) as Geo), s.mats.surface('plaster', { color: '#a3a49e' }), bits, {}, g).castShadow = false; return g
}
/** Scoring knife with a carbide tip, laid down. Along x. */
export function scorer(s: Stage): THREE.Group { const g = new THREE.Group(); g.add(s.mesh(at(softBox(0.13, 0.016, 0.026, 0.006, 3), 0, 0.009, 0), s.mats.plain({ color: '#3c4a44', rough: 0.6 })), s.mesh(merge([at(box(0.05, 0.0016, 0.018, { bevel: 0.0003 }), 0.086, 0.0095, 0, 0, 0.06), at(box(0.008, 0.0024, 0.01, { bevel: 0.0004 }), 0.112, 0.0095, -0.008)]), s.mats.plain({ color: '#a6a9a8', rough: 0.4, metal: 0.9 })), s.mesh(at(box(0.05, 0.0164, 0.0264, { bevel: 0.004 }), -0.03, 0.0092, 0), s.mats.plain({ color: '#b9812c', rough: 0.55 }))); return g }

// ---- what lies on the floor -------------------------------------------------------------------------------------

export interface Grime { /** thin veil over everything, 0 to 1 */ k: number; /** heaps: x, z, spread, how thick */ piles?: [number, number, number, number][]; /** lines along which it gathers or the saw ran */ lines?: [V2, V2, number][]; /** boots: x, z, heading, left -1 or right 1 */ steps?: [number, number, number, number][]; /** chalk lines: from, to */ chalk?: [V2, V2][]; tone?: RGB; seed?: number }
/** Dust on the new floor: sawdust along the cuts, a veil trodden by boots, blue chalk where walls and joists are */
export function grime(s: Stage, area: Opening, y: number, from: number, until: number, o: Grime) {
  const [X, Z] = area, sd = o.seed ?? 4, tone = o.tone ?? [0.86, 0.74, 0.55], B = new Set<number>(); film(s, area, y, 0.004, from, until, (S) => {
    const A = S.cover(), M = S.cover(); for (const [a, b, k] of o.lines ?? []) S.line(M, [a[0] - X, a[1] - Z], [b[0] - X, b[1] - Z], 0.24, (l, t) => k * ss(0.2, 0.0, Math.abs(t) + 0.12 * (fbm(l * 5 + sd, t * 8) - 0.4)) * (0.4 + 0.9 * vn(l * 6, sd)), 0.1)
    for (let j = 0; j < S.ny; j++) for (let i = 0; i < S.nx; i++) { const x = (i + 0.5) * S.c, z = (j + 0.5) * S.c, k = j * S.nx + i; let q = o.k * (0.12 + 0.9 * ss(0.38, 0.74, fbm(x * 1.4 + sd, z * 1.4)) * fbm(x * 6, z * 6 + 9)) + M[k]; for (const [px, pz, R, a] of o.piles ?? []) { const d = Math.hypot(x + X - px, z + Z - pz) / R; if (d < 1.3) q += a * ss(1.25, 0.1, d + 0.8 * (fbm(x * 4, z * 4) - 0.5)) } A[k] = Math.min(0.92, q * (0.7 + 0.6 * vn(x * 120, z * 120))) }
    for (const [px, pz, h, side] of o.steps ?? []) { const c = Math.cos(h), d = Math.sin(h), cx = px - X, cz = pz - Z; S.line(M, [cx - 0.12 * c, cz - 0.12 * d], [cx + 0.12 * c, cz + 0.12 * d], 0.001, () => 0); for (let u = -0.16; u < 0.16; u += S.c * 0.7) for (let v = -0.055; v < 0.055; v += S.c * 0.7) { const w = u > -0.02 ? 0.05 * Math.sqrt(Math.max(0, 1 - ((u - 0.05) / 0.103) ** 2)) : 0.037 * Math.sqrt(Math.max(0, 1 - ((u + 0.098) / 0.052) ** 2)), e = w - Math.abs(v * side - (u > 0 ? 0.006 : 0)); if (e < 0) continue; const i = Math.floor((cx + u * c - v * d) / S.c), j = Math.floor((cz + u * d + v * c) / S.c); if (i < 0 || j < 0 || i >= S.nx || j >= S.ny) continue; const at0 = j * S.nx + i, lug = e < 0.006 ? 0.7 : Math.abs(((((u + Math.abs(v) * 0.7) / 0.017 + 40) % 1) - 0.5) * 2) > 0.45 && Math.abs(v) > 0.004 ? 1 : 0, firm = ss(0.36, 0.6, fbm(u * 13 + px * 9, v * 15 + pz * 7)) * (0.7 + 0.5 * vn(i * 0.5, j * 0.5)); A[at0] = lug ? A[at0] * (1 - 0.6 * lug * firm) : Math.min(0.9, A[at0] + 0.09 * firm) } }
    for (const [a, b] of o.chalk ?? []) S.line(A, [a[0] - X, a[1] - Z], [b[0] - X, b[1] - Z], 0.012, (l, t) => { const v = ss(0.005, 0.0015, Math.abs(t)) * (0.35 + 0.6 * vn(l * 9, 2)) + 0.2 * ss(0.012, 0.004, Math.abs(t)) * vn(l * 30, t * 300); return v }); (o.chalk ?? []).forEach(([a, b]) => { const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.002); for (let i = 0; i <= n; i++) for (const e of [-1, 0, 1, 2, -2]) { const h = Math.atan2(b[1] - a[1], b[0] - a[0]) + P2, x = lerp(a[0], b[0], i / n) + Math.cos(h) * e * 0.004, z = lerp(a[1], b[1], i / n) + Math.sin(h) * e * 0.004; B.add(Math.floor((z - Z) / 0.004) * 4096 + Math.floor((x - X) / 0.004)) } }); return A
  }, (x, z) => { const q = 0.05 * (vn(x * 70, z * 70) - 0.5) + 0.05 * (fbm(x * 3, z * 3) - 0.5); return B.has(Math.floor((z - Z) / 0.004) * 4096 + Math.floor((x - X) / 0.004)) ? [0.24, 0.4, 0.66] : [tone[0] + q, tone[1] + q, tone[2] + q * 0.8] })
}
/** Lengths of white drain pipe with the maker's print along them, left over: x, z, length, radius, turn. Underside at y = 0. */
export function pvc(s: Stage, l: [number, number, number, number, number][]): THREE.Group {
  const g = new THREE.Group(), P: Geo[] = [], ink: Geo[] = [], end: Geo[] = []; for (const [x, z, a, r, t] of l) { const M = (q: Geo) => at(q, x, r + 0.0002, z, 0, t); P.push(M(metricUV(new THREE.CylinderGeometry(r, r, a, 30, 1, true).rotateZ(P2) as Geo)), ...[-1, 1].map((e) => M(at(lathe([[r - 0.0045, 0.001], [r, 0.0004], [r, -0.0004], [r - 0.0045, -0.001], [r - 0.0045, 0.001]], 30), (e * a) / 2, 0, 0, 0, 0, P2)))); end.push(...[-1, 1].map((e) => M(at(cyl(r - 0.004, r - 0.004, 0.0006, 26, 'x'), e * (a / 2 - 0.004), 0, 0)))); for (let u = -a / 2 + 0.05; u < a / 2 - 0.45; u += 0.62) ink.push(M(letters('PVC 1120 SCH 40 DWV  NSF', r * 0.05, (p, q) => { const b = 0.9 + (q - 0.005) / r; return [u + p, Math.sin(b) * (r + 0.0003), Math.cos(b) * (r + 0.0003)] }))) }
  g.add(s.mesh(merge(P), s.mats.plain({ color: '#e9e6de', rough: 0.4 })), still(s.mesh(merge(end), s.mats.plain({ color: '#6c6a64', rough: 0.9 })))); if (ink.length) g.add(still(s.mesh(merge(ink), s.mats.plain({ color: '#31343c', rough: 0.7 })))); return g
}
/** A label or card lying or stuck somewhere, from a printed sheet */
export const card = (s: Stage, key: string, w: number, h: number, lines: [string, number][], paper = '#e9e4d4'): THREE.Mesh => s.mesh(decal(w, h), print(s, 'card-' + key, 256, Math.round((256 * h) / w), 0.8, (x, W, H) => { x.fillStyle = paper; x.fillRect(0, 0, W, H); x.textAlign = 'center'; x.textBaseline = 'middle'; lines.forEach(([t, px], i) => { x.fillStyle = '#26282c'; x.font = `bold ${px}px Arial`; x.fillText(t, W / 2, (H * (i + 0.6)) / (lines.length + 0.2)) }) }))
