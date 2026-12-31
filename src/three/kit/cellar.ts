import * as THREE from 'three'
import type { FieldItem, Stage } from '../engine/stage'
import type { LitMaterial } from '../engine/materials'
import { at, box, cyl, merge, mergeVertices, metricUV, pipe, rng, type V3 } from './geo'
import type { Parts } from './furniture'
import { field2, inside } from './basement'
import { SETTLED } from './settled'
import { BAGS } from './bags'

/**
 * What an unfinished cellar and its first weeks of work look like close up: sheet-metal duct with its seams, drains with real
 * fittings, vinyl-faced blankets, a slab with forty years on it, the trench dug through that slab and the pieces that came out.
 */
type V2 = [number, number]
type Geo = THREE.BufferGeometry
type Rect = [number, number, number, number]
const ss = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const vec = (p: V3) => new THREE.Vector3(...p)
/** Loose triangles, each vertex with a colour if wanted */
class Soup {
  pos: number[] = []; col: number[] = []; uv: number[] = []
  tri(a: V3, b: V3, c: V3, k?: V3, l = k, m = k) { this.pos.push(...a, ...b, ...c); if (k) this.col.push(...k, ...l!, ...m!) }
  quad(a: V3, b: V3, c: V3, d: V3, k?: V3) { this.tri(a, b, c, k); this.tri(a, c, d, k) }
  geo(smooth = false): Geo { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); if (this.col.length) g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3)); if (smooth) g.setIndex(Array.from({ length: this.pos.length / 3 }, (_, i) => i)); g.computeVertexNormals(); return metricUV(g) }
}
/** Bent grid: f gives the point and its colour factor for u, v in 0..1; `keep` drops cells by the middle of the cell */
function grid(us: number[], vs: number[], f: (u: number, v: number) => { p: V3; t: V2; c?: V3 }, keep?: (u: number, v: number) => boolean, flip = false): Geo {
  const pos: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [], n = us.length
  vs.forEach((v, j) => us.forEach((u, i) => { const q = f(u, v); pos.push(...q.p); uv.push(...q.t); if (q.c) col.push(...q.c); if (i && j && (!keep || keep((u + us[i - 1]) / 2, (v + vs[j - 1]) / 2))) { const d = j * n + i, c = d - 1, b = d - n, a = b - 1; idx.push(...(flip ? [a, c, b, b, c, d] : [a, b, c, b, d, c])) } }))
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); if (col.length) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals(); return g
}
const steps = (a: number, b: number, st: number, also: number[] = []) => { const n = Math.max(1, Math.round((b - a) / st)), l = Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n).filter((x, i) => i === 0 || i === n || !also.some((q) => Math.abs(q - x) < st * 0.3)); return [...l, ...also.filter((q) => q > a + 1e-6 && q < b - 1e-6)].sort((p, q) => p - q) }

// ---- print ------------------------------------------------------------------------------------------

const FONT: Record<string, string> = { A: '699F999', B: 'E99E99E', C: '6988896', D: 'E99999E', E: 'F88E88F', F: 'F88E888', G: '698B996', H: '999F999', I: '7222227', J: '1111196', K: '9ACCA99', L: '888888F', M: '9FF9999', N: '9DDB999', O: '6999996', P: 'E99E888', Q: '69999B7', R: 'E99EA99', S: '788611E', T: '7222222', U: '9999996', V: '9999966', W: '9999FF9', X: '9966699', Y: '9997116', Z: 'F12448F', 0: '6999996', 1: '2622227', 2: '691248F', 3: 'E11611E', 4: '999F111', 5: 'F88E11E', 6: '688E996', 7: 'F112244', 8: '6996996', 9: '6997116', '-': '000F000', '.': '0000006', '/': '1122448', ' ': '0000000' }
/** Ink as small tiles in the XY plane, facing +z, starting at the origin. `u`: width of one dot; letters are 7 dots of 1.5 u high. `on` bends each corner onto a surface. */
export function letters(text: string, u = 0.004, on: (x: number, y: number) => V3 = (x, y) => [x, y, 0]): Geo {
  const s = new Soup(); [...text].forEach((c, i) => [...(FONT[c] ?? FONT[' '])].forEach((h, j) => { const b = parseInt(h, 16); let run = 0; for (let k = 0; k <= 4; k++) if (k < 4 && b & (8 >> k)) run++; else { if (run) { const x1 = (i * 5 + k) * u, x0 = x1 - run * u, y0 = (6 - j) * u * 1.5, y1 = y0 + u * 1.5; s.quad(on(x0, y0), on(x1, y0), on(x1, y1), on(x0, y1)) } run = 0 } }))
  return s.geo()
}

// ---- sheet metal ------------------------------------------------------------------------------------

/** Length of rectangular duct: every flat side is cross-broken, a shallow X that keeps the sheet from drumming */
export function creased(w: number, h: number, d: number, lift = 0.006): Geo {
  const s = new Soup(), X: V3 = [w / 2, 0, 0], Y: V3 = [0, h / 2, 0], Z: V3 = [0, 0, d / 2], face = (n: V3, a: V3, b: V3, q: 1 | -1) => { const l = Math.hypot(...n), k = Math.min(lift, 0.022 * Math.min(Math.hypot(...a), Math.hypot(...b))) / l + 1, c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => n.map((v, e) => q * v + i * a[e] + j * b[e]) as V3), m = n.map((v) => q * v * k) as V3; c.forEach((p, i) => (q > 0 ? s.tri(m, p, c[(i + 1) % 4]) : s.tri(m, c[(i + 1) % 4], p))) }
  for (const q of [1, -1] as const) { face(X, Y, Z, q); face(Y, Z, X, q); face(Z, X, Y, q) }
  return s.geo()
}
/** Joint between two lengths of duct lying along x: drive cleats on the upright sides with their ends hammered over, S-slips above and below. Centre at the origin. */
export function cleats(h: number, d: number): Geo {
  return merge([...[-1, 1].flatMap((q) => [at(box(0.027, h + 0.012, 0.0032, { bevel: 0.0012 }), 0, 0, q * (d / 2 + 0.0012)), at(box(0.027, 0.0028, 0.021, { bevel: 0.001 }), 0, -h / 2 - 0.0044, q * (d / 2 - 0.009)), at(box(0.024, 0.0026, d - 0.004, { bevel: 0.001 }), 0, q * (h / 2 + 0.001), 0), at(box(0.0016, 0.0052, d - 0.044, { bevel: 0 }), 0.0125, q * (h / 2 + 0.0024), 0)])])
}
/** Brushed-on duct sealer or a smear of putty: a strip along x, `l` long and about `w` wide, facing +z, with a hand-made edge */
export function smear(l: number, w: number, seed = 1, t = 0.0016): Geo {
  const n = field2(seed), v = [-1, -0.8, -0.3, 0.25, 0.8, 1]
  return grid(steps(-l / 2, l / 2, 0.012), v, (x, q) => { const e = Math.abs(q) > 0.9 ? 1 : Math.abs(q) > 0.7 ? 0.9 : 1, y = q * e * (w / 2) * (0.72 + 0.62 * n(x * 24 + 9, q > 0 ? 3 : 8, 2)); return { p: [x, y, Math.abs(q) > 0.9 ? -0.0004 : t * (0.55 + 0.9 * n(x * 40, q * 3 + 5, 2))], t: [x, y] } })
}

// ---- pipe -------------------------------------------------------------------------------------------

export interface Pvc { pvc: LitMaterial; primer: LitMaterial }
const ring = (c: THREE.Vector3, d: THREE.Vector3, r: number, l: number, bevel = 0.0016): Geo => { const g = cyl(r, r, l, 24, 'y', bevel); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize())); return g.translate(c.x, c.y, c.z) }
/** Socket of a fitting on a pipe leaving `c` along `d`: thick lip, purple primer run out in front of it */
const hub = (q: Parts, M: Pvc, c: THREE.Vector3, d: THREE.Vector3, r: number, far: number) => { const e = d.clone().normalize(), p = (k: number) => c.clone().addScaledVector(e, k); q.add(M.pvc, ring(p(far), e, r * 1.2, r * 0.85)).add(M.primer, ring(p(far + r * 0.62), e, r * 1.014, r * 0.55, 0)) }
/** Glued drain pipe: elbows with sockets wherever it turns, a coupling every ten feet */
export function dwv(q: Parts, M: Pvc, pts: V3[], r: number) {
  q.add(M.pvc, pipe(pts, r, r * 1.7, 20))
  for (let i = 1; i < pts.length - 1; i++) { const v = vec(pts[i]), a = vec(pts[i - 1]).sub(v), b = vec(pts[i + 1]).sub(v); if (a.angleTo(b) > 3.0) continue; const A = v.clone().add(a.clone().setLength(r * 2.3)), B = v.clone().add(b.clone().setLength(r * 2.3)); q.add(M.pvc, pipe([A.toArray() as V3, pts[i], B.toArray() as V3], r * 1.13, r * 1.7, 20)); hub(q, M, v, a, r, r * 2.4); hub(q, M, v, b, r, r * 2.4) }
  for (let i = 1; i < pts.length; i++) { const a = vec(pts[i - 1]), d = vec(pts[i]).sub(a), l = d.length(); for (let k = 3.05; k < l - 0.5; k += 3.05) { const c = a.clone().addScaledVector(d, k / l); q.add(M.pvc, ring(c, d, r * 1.17, r * 2.6)).add(M.primer, ring(c, d, r * 1.014, r * 3.9, 0)) } }
}
/** Wye or tee: the run goes through `c` along `run`, the branch leaves along `off` */
export function wye(q: Parts, M: Pvc, c: V3, run: V3, off: V3, r: number, rb = r) {
  const C = vec(c), d = vec(run).normalize(), e = vec(off).normalize(); q.add(M.pvc, ring(C, d, r * 1.13, r * 5)); hub(q, M, C, d, r, r * 2.6); hub(q, M, C, d.clone().negate(), r, r * 2.6)
  q.add(M.pvc, ring(C.clone().addScaledVector(e, r * 1.7), e, rb * 1.13, r * 2.6)); hub(q, M, C, e, rb, r * 3)
}
/** Perforated steel strap round a pipe and up to `top`: at both sides of it, or one side only when it is nailed to a joist beside it */
export function hanger(q: Parts, m: LitMaterial, [x, y, z]: V3, r: number, axis: 'x' | 'z', top: number, sides: (1 | -1)[] = [1, -1]) {
  q.add(m, at(cyl(r + 0.0012, r + 0.0012, 0.019, 24, axis), x, y, z)); for (const s of sides) q.add(m, axis === 'x' ? at(box(0.019, top - y, 0.0011, { bevel: 0 }), x, (top + y) / 2, z + s * (r + 0.0006)) : at(box(0.0011, top - y, 0.019, { bevel: 0 }), x + s * (r + 0.0006), (top + y) / 2, z))
}

// ---- insulation -------------------------------------------------------------------------------------

export interface BlanketOptions { seed?: number; /** Grid size */ step?: number; /** Rip in the facing: the middle of it and its half size, in the plane of the piece */ torn?: [number, number, number, number] }
/**
 * One piece of vinyl-faced blanket, centred, facing +z: nailed along its top edge and every eight inches down both sides, hanging
 * loose in between, so it sags into upright folds that are never the same twice.
 */
export function vinylPiece(w: number, h: number, o: BlanketOptions = {}) {
  const sd = o.seed ?? 1, r = rng(sd * 97 + 5), n = field2(sd * 3.1), st = o.step ?? 0.022, T = o.torn
  const folds = Array.from({ length: 13 }, (_, i) => ({ x: (-0.5 + (i + 0.2 + 0.6 * r()) / 13) * w * 0.94, k: (r() - 0.5) * 0.16, top: r() < 0.6 ? h / 2 + 0.05 : h * (0.45 - 0.7 * r()), l: h * (0.3 + 0.8 * r()), s: 0.011 + 0.021 * r(), a: (r() < 0.62 ? 1 : -0.8) * (0.006 + 0.015 * r()) }))
  const hole = (x: number, y: number) => (T ? Math.hypot((x - T[0]) / T[2], (y - T[1]) / T[3]) * (0.72 + 0.6 * n(x * 9 + 3, y * 9, 3)) : 9)
  const z = (x: number, y: number) => {
    const u = Math.abs((2 * x) / w), v = (2 * y) / h, e = Math.max(0, 1 - ((u - 0.03) / 0.93) ** 4), side = u > 0.955 ? 0 : e ** 0.65, ends = Math.sqrt(Math.max(0, 1 - Math.max(0, v) ** 5)) * Math.sqrt(Math.max(0, 1 - Math.max(0, -v) ** 16)), sag = 0.034 + 0.026 * (1 - v) / 2
    let f = 0; for (const q of folds) { const d = q.top - y; if (d < 0 || d > q.l) continue; const c = x - q.x - q.k * d - 0.02 * (n(y * 3 + q.x * 9, 4, 2) - 0.5); f += q.a * Math.exp(-((c / (q.s * (1 + 0.6 * d))) ** 2)) * ss(0, 0.05, d) * ss(q.l, q.l * 0.6, d) }
    const pucker = 0.0055 * Math.cos((y / 0.2032) * 6.2832) * ss(0.62, 0.93, u) * ss(0.99, 0.95, u), lip = T ? 0.02 * ss(1.35, 1, hole(x, y)) : 0
    return 0.007 + side * ends * (sag + 0.03 * (n(x * 2.3, y * 2.1, 3) - 0.5) + f) + pucker + side * 0.004 * (n(x * 21, y * 17, 2) - 0.5) + lip
  }
  const us = steps(-w / 2, w / 2, st, [-w * 0.4775, w * 0.4775]), vs = steps(-h / 2, h / 2, st * 1.15)
  const whole = grid(us, vs, (x, y) => ({ p: [x, y, z(x, y)], t: [x + sd * 0.37, y + sd * 0.61] }), T && ((x, y) => hole(x, y) > 1))
  // the edge of the tear curls out of the wall
  const reach = (a: number) => { const c = Math.cos(a), d = Math.sin(a); let q = 0.02; while (q < 0.5 && hole(T![0] + c * q, T![1] + d * q) < 1) q += 0.002; return q }
  const face = T ? merge([whole, grid(steps(0, 6.2832, 0.05), [0, 1, 2, 3], (a, j) => { const q = reach(a % 6.2831) + [-0.021, -0.012, 0.006, 0.026][j] + (j < 1 ? 0.012 * (n(a * 9, 7, 2) - 0.5) : 0), x = T[0] + Math.cos(a) * q, y = T[1] + Math.sin(a) * q; return { p: [x, y, z(x, y) + [0.013, 0.009, 0.005, -0.001][j]], t: [x + sd * 0.37, y + sd * 0.61] } }, undefined, true)]) : whole
  const wool = T && grid(steps(T[0] - T[2] * 1.7, T[0] + T[2] * 1.7, 0.014).filter((x) => Math.abs(x) < w / 2 - 0.01), steps(T[1] - T[3] * 1.7, T[1] + T[3] * 1.7, 0.014).filter((y) => Math.abs(y) < h / 2 - 0.01), (x, y) => ({ p: [x, y, z(x, y) - 0.016 - 0.02 * ss(1.35, 1, hole(x, y)) + 0.022 * (n(x * 34, y * 30, 3) - 0.5)], t: [x, y] }), (x, y) => hole(x, y) < 1.4)
  /** Lines of the maker's print, running up the length of the roll, already bent onto the facing */
  const print = (lines: string[], u = 0.0031) => { const g: Geo[] = []; lines.forEach((t, i) => { const X = (-0.5 + (i + 0.6) / lines.length) * w * 0.9; for (let y = -h / 2 + 0.06 + 0.13 * i; y + t.length * 5 * u < h / 2 - 0.04; y += t.length * 5 * u + 0.19) if (hole(X, y + 0.1) > 1.5 && hole(X, y + 0.35) > 1.5) g.push(letters(t, u, (a, b) => [X - b, y + a, z(X - b, y + a) + 0.0011])) }); return merge(g) }
  /** Washers along both sides and the top */
  const pins: V3[] = []; for (let y = -h / 2 + 0.05; y < h / 2; y += 0.2032) for (const s of [-1, 1]) pins.push([s * (w / 2 - 0.013), y + (r() - 0.5) * 0.02, 0.0085]); for (let x = -w / 2 + 0.2; x < w / 2 - 0.1; x += 0.2032) pins.push([x, h / 2 - 0.02, z(x, h / 2 - 0.02) + 0.001])
  return { face, wool, print, pins }
}

// ---- the slab ---------------------------------------------------------------------------------------

/** Rectangle of floor [x0, z0, x1, z1] at y = 0, its colour multiplied by `paint`; `cuts` are openings with square corners */
export function slabGrid([x0, z0, x1, z1]: Rect, step: number, paint: (x: number, z: number) => V3, cuts: Rect[] = []): Geo {
  const C = cuts.map(([a, b, c, d]) => [a, b, c, d]); return grid(steps(x0, x1, step, C.flatMap((q) => [q[0], q[2]])), steps(z0, z1, step, C.flatMap((q) => [q[1], q[3]])), (x, z) => ({ p: [x, 0, z], t: [x, z], c: paint(x, z) }), (x, z) => !C.some((q) => x > q[0] && x < q[2] && z > q[1] && z < q[3]), true)
}
/** Way a crack takes through the points: it wanders a hand's width and jogs round every stone */
export function crackPath(pts: V2[], seed = 1): V2[] {
  const n = field2(seed), out: V2[] = []; let L = 0
  pts.forEach((p, i) => { if (!i) return; const a = pts[i - 1], l = Math.hypot(p[0] - a[0], p[1] - a[1]), k = Math.max(2, Math.round(l / 0.022)), nx = -(p[1] - a[1]) / l, nz = (p[0] - a[0]) / l; for (let j = i > 1 ? 1 : 0; j <= k; j++) { const t = j / k, s = L + l * t, w = Math.sin(Math.PI * t) ** 0.5 * (0.2 * (n(s * 1.7, 3, 2) - 0.5) + 0.05 * (n(s * 8, 9, 2) - 0.5)) + 0.013 * (n(s * 40, 5, 2) - 0.5); out.push([a[0] + (p[0] - a[0]) * t + nx * w, a[1] + (p[1] - a[1]) * t + nz * w]) } L += l }); return out
}
/** Flat band along a path on the floor. `half`: half its width at a distance along it, for either side */
export function ribbon(path: V2[], half: (s: number, side: 1 | -1) => number): Geo {
  const g = new Soup(); let s = 0, A: V3 | null = null, B: V3 | null = null
  path.forEach((p, i) => { const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l; if (i) s += Math.hypot(p[0] - a[0], p[1] - a[1]); const u = half(s, 1), v = half(s, -1), P: V3 = [p[0] + nx * u, 0, p[1] + nz * u], Q: V3 = [p[0] - nx * v, 0, p[1] - nz * v]; if (A && B) { g.tri(B, A, P); g.tri(B, P, Q) } A = P; B = Q }); return g.geo()
}
/** Open crack: a hair here, three millimetres there, its rim chipped away in places */
export const crack = (path: V2[], seed = 1): Geo => { const n = field2(seed + 40); return ribbon(path, (s, q) => 0.0005 + 0.0014 * n(s * 5, 2, 2) + 0.006 * Math.max(0, n(s * 16, q * 3 + 7, 2) - 0.68) * 3) }
export interface SlabWear { /** Inner faces of the block walls */ walls: Rect; cracks?: V2[][]; /** Steel feet standing on it: x, z, half size, 1 for a square one */ rust?: [number, number, number, number][]; /** Later patches round the columns: x, z, radius */ patches?: [number, number, number][]; oil?: [number, number, number][]; seed?: number }
/** What forty years do to a slab, as colour factors: damp drawn in from the walls and the cracks, dirt swept against the block, salts at the rim of the damp, rust under steel */
export function slabWear(o: SlabWear): (x: number, z: number) => V3 {
  const n = field2(o.seed ?? 5), m = field2((o.seed ?? 5) + 11), [x0, z0, x1, z1] = o.walls, segs = (o.cracks ?? []).flatMap((c) => c.filter((_, i) => i % 5 === 0).map((p, i, l) => [p, l[Math.min(l.length - 1, i + 1)]] as [V2, V2]))
  const near = (x: number, z: number) => { let d = 9; for (const [a, b] of segs) { const X = b[0] - a[0], Z = b[1] - a[1], q = X * X + Z * Z, t = q ? Math.max(0, Math.min(1, ((x - a[0]) * X + (z - a[1]) * Z) / q)) : 0; d = Math.min(d, Math.hypot(x - a[0] - X * t, z - a[1] - Z * t)) } return d }
  return (x, z) => {
    const c: V3 = [1, 1, 1], by = (k: V3, t: number) => k.forEach((v, i) => (c[i] *= 1 + (v - 1) * t)), wall = Math.min(x - x0, x1 - x, z - z0, z1 - z), cr = near(x, z)
    by([1.22, 1.21, 1.18], ss(0.3, 0.7, n(x * 0.9, z * 0.9, 3))); by([0.8, 0.79, 0.765], ss(0.36, 0.68, n(x * 2.2 + 30, z * 2.2, 4)))
    const p = 0.82 * x + 0.57 * z + 0.55 * (m(x * 1.9, z * 1.9 + 7, 3) - 0.5), q = 0.82 * z - 0.57 * x + 0.55 * (m(x * 1.9 + 31, z * 1.9, 3) - 0.5), wet = n(p * 1.15 + 9, q * 1.15 + 4, 5) + 0.36 * Math.exp(-Math.max(0, wall) / 0.38) + 0.1 * Math.exp(-cr / 0.09), damp = ss(0.48, 0.74, wet); by([0.66, 0.635, 0.595], damp)
    by([1.26, 1.26, 1.25], ss(0.46, 0.52, wet) * ss(0.6, 0.54, wet) * ss(0.5, 0.64, m(x * 1.6, z * 1.6, 2)) * (0.45 + 0.55 * m(x * 26, z * 26, 2)))
    by([0.86, 0.845, 0.82], 0.8 * ss(0.1, 0.012, cr)); by([0.6, 0.54, 0.46], 0.9 * ss(0.13, 0.015, wall + 0.09 * (m(x * 7, z * 7, 3) - 0.5))); by([0.86, 0.84, 0.8], ss(0.5, 0.1, wall + 0.3 * (m(x * 3, z * 3, 2) - 0.5)))
    for (const [a, b, k, sq] of o.rust ?? []) { const d = (sq ? Math.max(Math.abs(x - a), Math.abs(z - b)) : Math.hypot(x - a, z - b)) - k + 0.03 * (m(x * 14, z * 14, 2) - 0.5); by([0.74, 0.52, 0.36], ss(0.085, 0.012, d) * (0.5 + 0.5 * m(x * 9 + 5, z * 9, 2))) }
    for (const [a, b, k] of o.patches ?? []) by([1.1, 1.1, 1.095], ss(k + 0.012, k - 0.012, Math.hypot(x - a, z - b)))
    for (const [a, b, k] of o.oil ?? []) by([0.5, 0.47, 0.43], 0.85 * ss(1, 0.35, Math.hypot((x - a) / k, (z - b) / (k * 0.8)) + 0.9 * (m(x * 6, z * 6, 3) - 0.5)))
    return c
  }
}

// ---- breaking it open -------------------------------------------------------------------------------

/** Smooth random field in space, 0..1, about one bump per unit; `h` is the bare lottery behind it */
function field3(seed: number) {
  const h = (i: number, j: number, k: number) => { let q = Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 1440662683) + Math.imul(seed, 1274126177); q = Math.imul(q ^ (q >>> 13), 1274126177); q = Math.imul(q ^ (q >>> 15), 1911520717); return ((q ^ (q >>> 16)) >>> 0) / 4294967296 }
  const at3 = (x: number, y: number, z: number) => { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), s = (t: number) => t * t * (3 - 2 * t), a = s(x - i), b = s(y - j), c = s(z - k), e = (u: number, v: number) => h(i, u, v) * (1 - a) + h(i + 1, u, v) * a; return (e(j, k) * (1 - b) + e(j + 1, k) * b) * (1 - c) + (e(j, k + 1) * (1 - b) + e(j + 1, k + 1) * b) * c }
  return { h, at: (x: number, y: number, z: number, n = 1) => { let v = 0, a = 0.5, sum = 0; for (let i = 0; i < n; i++) { v += a * at3(x * 2 ** i + i * 5.3, y * 2 ** i, z * 2 ** i); sum += a; a *= 0.5 } return v / sum } }
}
/** Triangles of one finish, each with its own normals and texture place */
class Skin {
  pos: number[] = []; nrm: number[] = []; uv: number[] = []; col: number[] = []
  geo(): Geo { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3)); return g }
}
/** Shared points and faces of one side of a piece. Edges stay sharp, the little faces of one break run into each other: `own` of a face's own direction is kept. */
class Hide {
  P: V3[] = []; C: V3[] = []; F: number[] = []
  add(p: V3, c: V3) { this.P.push(p); this.C.push(c); return this.P.length - 1 }
  lay(out: Skin, M: THREE.Matrix4, own: number, shift: V2) {
    const { P, C, F } = this, sum = new Float32Array(P.length * 3), fn = new Float32Array(F.length), R = M.elements, turn = (x: number, y: number, z: number) => { out.nrm.push(R[0] * x + R[4] * y + R[8] * z, R[1] * x + R[5] * y + R[9] * z, R[2] * x + R[6] * y + R[10] * z) }
    for (let i = 0; i < F.length; i += 3) { const [a, b, c] = [P[F[i]], P[F[i + 1]], P[F[i + 2]]], u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; for (let k = 0; k < 3; k++) { fn[i + k] = n[k]; for (let e = 0; e < 3; e++) sum[F[i + e] * 3 + k] += n[k] } }
    for (let i = 0; i < F.length; i += 3) {
      const l = Math.hypot(fn[i], fn[i + 1], fn[i + 2]); if (l < 1e-10) continue; const n = [fn[i] / l, fn[i + 1] / l, fn[i + 2] / l], ax = Math.abs(n[0]), ay = Math.abs(n[1]), az = Math.abs(n[2]), flat = ay >= ax && ay >= az ? 1 : ax >= az ? 0 : 2
      for (let e = 0; e < 3; e++) {
        const q = F[i + e], [x, y, z] = P[q], s = Math.hypot(sum[q * 3], sum[q * 3 + 1], sum[q * 3 + 2]) || 1, w = [0, 1, 2].map((k) => n[k] * own + (sum[q * 3 + k] / s) * (1 - own)), d = Math.hypot(w[0], w[1], w[2]) || 1
        out.pos.push(R[0] * x + R[4] * y + R[8] * z + R[12], R[1] * x + R[5] * y + R[9] * z + R[13], R[2] * x + R[6] * y + R[10] * z + R[14]); turn(w[0] / d, w[1] / d, w[2] / d)
        out.uv.push((flat === 0 ? z : x) + shift[0], (flat === 1 ? z : y) + shift[1]); out.col.push(...C[q])
      }
    }
  }
}
/** Trowelled face, broken faces, the back that lay in the dirt */
type Skins = { top: Skin; side: Skin; back: Skin }
/** One piece: corners for coming to rest, where it was in the floor, and how to lay it down. Its own middle is at the origin. */
export interface Lump { hull: V3[]; home: V2; R: number; lay(s: Skins, M: THREE.Matrix4): void }
/** A piece as it is outlined in the floor, [x, z], and which of its sides the saw made */
interface Bit { o: V2[]; saw: boolean[] }
/** How deep the blade went */
const SAWN = 0.045

/** Cracks a strip of slab the way a hammer does: always across the longest piece, here into crumbs and there hardly at all. `size`: about how long a piece may stay at a place. */
export function shatter(r: () => number, w: number, l: number, size: (x: number, z: number) => number, saw = [true, true, true, true]): Bit[] {
  const todo: Bit[] = [{ o: [[-w / 2, -l / 2], [w / 2, -l / 2], [w / 2, l / 2], [-w / 2, l / 2]], saw }], done: Bit[] = [], g = () => (r() + r() + r() - 1.5) * 0.9
  while (todo.length) {
    const q = todo.pop()!, n = q.o.length; let far = 0, ax = 1, az = 0; for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) { const x = q.o[i][0] - q.o[j][0], z = q.o[i][1] - q.o[j][1], d = Math.hypot(x, z); if (d > far) { far = d; ax = x / d; az = z / d } }
    const mx = q.o.reduce((a, p) => a + p[0], 0) / n, mz = q.o.reduce((a, p) => a + p[1], 0) / n; if (far < size(mx, mz) * Math.exp(1.5 * g())) { done.push(q); continue }
    let best: [Bit, Bit] | null = null; for (let k = 0; k < 9 && !best; k++) {
      const a = Math.atan2(az, ax) + 1.15 * g(), c = Math.cos(a), s = Math.sin(a), at = (mx + ax * far * 0.34 * g()) * c + (mz + az * far * 0.34 * g()) * s, D = q.o.map((p) => p[0] * c + p[1] * s - at), A: Bit = { o: [], saw: [] }, B: Bit = { o: [], saw: [] }
      q.o.forEach((p, i) => { const m = (i + 1) % n, e = q.o[m], X = (): V2 => { const u = D[i] / (D[i] - D[m]); return [p[0] + (e[0] - p[0]) * u, p[1] + (e[1] - p[1]) * u] }, put = (T: Bit, v: V2, f: boolean) => { T.o.push(v); T.saw.push(f) }, H = D[i] <= 0 ? A : B, O = H === A ? B : A; put(H, p, q.saw[i]); if (D[i] <= 0 !== D[m] <= 0) { const v = X(); put(H, v, false); put(O, v, q.saw[i]) } })
      const ok = (T: Bit) => { if (T.o.length < 3) return false; let f = 0, thin = 9; T.o.forEach((p, i) => { const e = T.o[(i + 1) % T.o.length], L = Math.hypot(e[0] - p[0], e[1] - p[1]) || 1e-9; f = Math.max(f, L); thin = Math.min(thin, Math.max(...T.o.map((v) => Math.abs((v[0] - p[0]) * (e[1] - p[1]) - (v[1] - p[1]) * (e[0] - p[0])) / L))) }); return thin > Math.max(0.018, 0.3 * f) }; if (ok(A) && ok(B)) best = [A, B]
    }
    if (best) todo.push(...best); else done.push(q)
  }
  return done.map((q) => { const o: V2[] = [], saw: boolean[] = []; q.o.forEach((p, i) => { const e = q.o[(i + 1) % q.o.length]; if (Math.hypot(e[0] - p[0], e[1] - p[1]) > 0.004) { o.push(p); saw.push(q.saw[i]) } }); return { o, saw } }).filter((q) => q.o.length > 2)
}

/** Stones of the old mix as a break shows them: colour factor, and how far this one stands out or has left a hole */
const STONES: V3[] = [[0.62, 0.62, 0.63], [0.66, 0.71, 0.78], [1.08, 0.94, 0.75], [0.74, 0.62, 0.5], [0.9, 0.66, 0.56], [1.25, 1.22, 1.14], [0.42, 0.42, 0.43]]
function stone(f: ReturnType<typeof field3>, x: number, y: number, z: number): { c: V3; d: number } | null {
  for (const [s, q, k] of [[0.027, 0.4, 5], [0.0145, 0.42, 9]] as const) {
    const i = Math.floor(x / s), j = Math.floor(y / s), e = Math.floor(z / s); if (f.h(i, j + k * 91, e) > q) continue
    const h = (n: number) => f.h(i + n * 37, j + k * 57, e - n * 11), R = 0.26 + 0.22 * h(1), d = Math.hypot(x / s - i - 0.5 - 0.3 * (h(2) - 0.5), (y / s - j - 0.5 - 0.3 * (h(3) - 0.5)) * 1.25, z / s - e - 0.5 - 0.3 * (h(4) - 0.5)); if (d > R) continue
    const how = h(5), T = STONES[Math.floor(h(6) * 7)], lift = Math.sqrt(Math.max(0, 1 - (d / R) ** 2)) * R * s; return how < 0.16 ? { c: [0.62, 0.6, 0.57], d: -0.6 * lift } : { c: T, d: how < 0.5 ? 0.55 * lift : 0 }
  } return null
}
/** Fills an outline inwards, ring by ring, evenly fine all the way */
function lid(h: Hide, rim: V3[], step: number, at: (x: number, z: number, q: number) => { y: number; c: V3 }, up: boolean) {
  const m = rim.length, cx = rim.reduce((a, p) => a + p[0], 0) / m, cz = rim.reduce((a, p) => a + p[2], 0) / m, R = rim.reduce((a, p) => a + Math.hypot(p[0] - cx, p[2] - cz), 0) / m, J = Math.max(2, Math.round(R / step)); let A = rim.map((p) => h.add(p, at(p[0], p[2], 1).c))
  for (let j = 1; j <= J; j++) {
    const q = 1 - j / J, n = j === J ? 1 : Math.max(5, Math.round(m * q)), B = Array.from({ length: n }, (_, k) => { const t = (k / n) * m, i = Math.floor(t), a = rim[i], b = rim[(i + 1) % m], u = t - i, x = cx + (a[0] + (b[0] - a[0]) * u - cx) * q, z = cz + (a[2] + (b[2] - a[2]) * u - cz) * q, e = at(x, z, q); return h.add([x, e.y, z], e.c) }), N = A.length
    if (n === 1) { for (let i = 0; i < N; i++) h.F.push(...(up ? [A[i], A[(i + 1) % N], B[0]].reverse() : [A[i], A[(i + 1) % N], B[0]])); break }
    for (let i = 0, k = 0; i < N || k < n; ) { const t = i < N && (k >= n || (i + 1) / N <= (k + 1) / n) ? [A[i % N], A[(i + 1) % N], B[k % n]] : [A[i % N], B[(k + 1) % n], B[k % n]]; if (t[2] === B[k % n] && t[1] === A[(i + 1) % N] && i < N && (k >= n || (i + 1) / N <= (k + 1) / n)) i++; else k++; h.F.push(...(up ? t.reverse() : t)) }
    A = B
  }
}
/** Points of a break do not survive the hammer: every corner loses a bit, the sharper it was the more */
function blunt(q: Bit, r: () => number): Bit {
  const n = q.o.length, o: V2[] = [], saw: boolean[] = [], L = q.o.map((p, i) => Math.hypot(q.o[(i + 1) % n][0] - p[0], q.o[(i + 1) % n][1] - p[1]))
  q.o.forEach((p, i) => {
    const k = (i + n - 1) % n, a = q.o[k], b = q.o[(i + 1) % n], u = [(a[0] - p[0]) / L[k], (a[1] - p[1]) / L[k]], v = [(b[0] - p[0]) / L[i], (b[1] - p[1]) / L[i]], c = u[0] * v[0] + u[1] * v[1], w = (q.saw[k] && q.saw[i] ? 0.5 : 1) * (0.007 + 0.02 * r() ** 2 + 0.034 * Math.max(0, c) * (0.5 + r())), d = Math.min(w * (0.6 + 0.9 * r()), 0.3 * L[k]), e = Math.min(w * (0.6 + 0.9 * r()), 0.3 * L[i])
    if (c < -0.8) { o.push(p); saw.push(q.saw[i]) } else { o.push([p[0] + u[0] * d, p[1] + u[1] * d], [p[0] + v[0] * e, p[1] + v[1] * e]); saw.push(false, q.saw[i]) }
  }); return { o, saw }
}
interface PlateOptions { /** Thickness of the slab here */ t?: number; /** `flake`: came off the top; `chunk`: the lower half, its face gone */ kind?: 'full' | 'flake' | 'chunk'; /** How much thinner it is at one end */ wedge?: number; /** Size of the smallest faces */ fine?: number }
/**
 * Piece of the slab as the hammer leaves it: one flat trowelled face, one rough back that lay in the dirt, and breaks between them that lean each their own way and wander.
 * Both sides of a crack follow the same field, so neighbours would still fit. The rim is crisp, nicked here and bitten out there. A sawn side is flat as deep as the blade went and juts out raggedly below.
 */
export function plate(q0: Bit, r: () => number, seed: number, { t = 0.1, kind = 'full', wedge = 0, fine = 0.0085 }: PlateOptions = {}): Lump {
  const q = blunt(q0, r)
  const f = field3(seed), g = field3(seed + 77), hx = q.o.reduce((a, p) => a + p[0], 0) / q.o.length, hz = q.o.reduce((a, p) => a + p[1], 0) / q.o.length, m = q.o.length, O = q.o.map((p): V2 => [p[0] - hx, p[1] - hz]), len = O.map((p, i) => Math.hypot(O[(i + 1) % m][0] - p[0], O[(i + 1) % m][1] - p[1])), R = Math.max(...O.map((p) => Math.hypot(...p))), rough = Math.min(1, 0.2 + R / 0.16)
  const N = O.map((p, i): V2 => { const b = O[(i + 1) % m]; return [(b[1] - p[1]) / len[i], -(b[0] - p[0]) / len[i]] }), inr = Math.min(...O.map((p, i) => Math.abs(p[0] * N[i][0] + p[1] * N[i][1]))), sg = N.map(([x, z]) => (x * 0.54 + z * 0.84 > 0 ? 1 : -1))
  const lean = O.map((p, i) => { if (q.saw[i]) return 0; const b = O[(i + 1) % m], X = Math.round((p[0] + b[0] + 2 * hx) * 14), Z = Math.round((p[1] + b[1] + 2 * hz) * 14), u = f.h(X, 5, Z), a = u < 0.6 ? 3 + 20 * u : u < 0.9 ? 15 + 66 * (u - 0.6) : 36 + 120 * (u - 0.9), d = Math.tan((a * Math.PI) / 180) * (f.h(X, 9, Z) < 0.5 ? 1 : -1) * sg[i]; return Math.max(-0.62 * (inr / t), Math.min(0.75 * (R / t), d)) })
  // where the break stands off its straight line, for both its sides
  const off = (x: number, y: number, z: number) => rough * (0.024 * (f.at(x * 7, 3.5, z * 7) - 0.5) + 0.015 * (0.5 - Math.abs(f.at(x * 19, y * 13, z * 19) - 0.5) * 2.2) + 0.016 * (f.at(x * 42, y * 38, z * 42) - 0.5) + 0.007 * (f.at(x * 110, y * 110, z * 110) - 0.5))
  const wa = r() * 6.283, T = (x: number, z: number) => { const n = g.at(x * 9 + 40, 1, z * 9, 2), w = 1 - wedge * (0.5 + 0.5 * (((x - hx) * Math.cos(wa) + (z - hz) * Math.sin(wa)) / R)); return kind === 'flake' ? t * (0.35 + 0.95 * n) : t * w * (0.93 + 0.14 * n) }
  // the outline as deep as y: every side moved out or in by its lean, corners where they meet
  const corner = (y: number) => O.map((p, i): V2 => { const k = (i + m - 1) % m, a = lean[k] * y, b = lean[i] * y, det = N[k][0] * N[i][1] - N[k][1] * N[i][0]; if (Math.abs(det) < 0.34) { const c = (a + b) / 2; return [p[0] + ((N[k][0] + N[i][0]) / 2) * c, p[1] + ((N[k][1] + N[i][1]) / 2) * c] } return [p[0] + (a * N[i][1] - b * N[k][1]) / det, p[1] + (b * N[k][0] - a * N[i][0]) / det] })
  for (let k = 0; k < 12; k++) { const C = corner(t * 1.1); if (C.every((p, i) => { const e = C[(i + 1) % m]; return (e[0] - p[0]) * -N[i][1] + (e[1] - p[1]) * N[i][0] > 0.3 * len[i] && Math.hypot(p[0] - O[i][0], p[1] - O[i][1]) < 0.55 * R })) break; lean.forEach((_, i) => (lean[i] *= 0.72)) }
  const E: { i: number; u: number; s: number }[] = []; let s0 = 0; O.forEach((_, i) => { const k = Math.max(2, Math.round(len[i] / fine)); for (let j = 0; j < k; j++) E.push({ i, u: j / k, s: s0 + (len[i] * j) / k }); s0 += len[i] })
  const point = (e: { i: number; u: number }, y: number, C: V2[]): V3 => {
    const { i, u } = e, a = C[i], b = C[(i + 1) % m], x = a[0] + (b[0] - a[0]) * u, z = a[1] + (b[1] - a[1]) * u, l = len[i], near = Math.min(u, 1 - u) * l, w = 0.5 + 0.5 * ss(0, Math.min(0.02, l * 0.4), near), k = u < 0.5 ? (i + m - 1) % m : (i + 1) % m, dx = N[i][0] * w + N[k][0] * (1 - w), dz = N[i][1] * w + N[k][1] * (1 - w), saw = (n: number) => q.saw[n] && y < SAWN
    const o = off(x + hx, y, z + hz), amt = (n: number) => (saw(n) ? 0 : q.saw[n] ? 0.021 * (g.at((x + hx) * 16, 4, (z + hz) * 16) - 0.4) * ss(SAWN, SAWN + 0.006, y) + 0.6 * o * sg[n] : o * sg[n]), d = amt(i) * w + amt(k) * (1 - w), sd = stone(f, x + hx, y, z + hz), p = saw(i) || !sd ? 0 : sd.d; return [x + dx * d + N[i][0] * p, -y, z + dz * d + N[i][1] * p]
  }
  const tone = 0.8 + 0.32 * r(), warm = r() < 0.3 ? 0.93 : 1, grime = 0.4 + 0.6 * r(), top = new Hide(), side = new Hide(), back = new Hide(), n = E.length, rows = Math.max(3, Math.round(t / fine)), P0 = corner(0)
  // rim: mostly nicks, some bites, now and then a shell knocked out of it
  const shells = Array.from({ length: R > 0.07 && kind !== 'chunk' ? Math.round(R * (6 + 14 * r())) : 0 }, () => ({ s: r() * s0, w: 0.012 + 0.03 * r() ** 1.5, d: 0.005 + 0.018 * r() ** 1.6 })), chip = E.map((e) => { const c = 0.001 + 0.009 * g.at(e.s * 90, 7, 1) ** 2 + 0.055 * Math.max(0, g.at(e.s * 30, 9, 3, 2) - 0.54) * rough; let k = q.saw[e.i] ? 0.6 * c : c; for (const h of shells) { const d = Math.min(Math.abs(e.s - h.s), s0 - Math.abs(e.s - h.s)) / h.w; if (d < 1) k = Math.max(k, h.d * Math.sqrt(1 - d * d) * (0.7 + 0.6 * g.at(e.s * 70, 11, 5))) } return Math.min(k, inr * 0.32) })
  const C1 = Array.from({ length: rows + 1 }, (_, j) => corner((t * j) / rows)), at0 = (y: number): V2[] => { const v = Math.max(0, Math.min(rows, (y / t) * rows)), a = Math.min(rows - 1, Math.floor(v)), u = v - a; return C1[a].map((p, i) => [p[0] + (C1[a + 1][i][0] - p[0]) * u, p[1] + (C1[a + 1][i][1] - p[1]) * u]) }
  const deep = E.map((e) => { const a = P0[e.i], b = P0[(e.i + 1) % m]; return Math.max(0.006, T(a[0] + (b[0] - a[0]) * e.u + hx, a[1] + (b[1] - a[1]) * e.u + hz)) })
  const hue = (e: { i: number; s: number }, p: V3, y: number, h: number): V3 => {
    const saw = q.saw[e.i] && y < SAWN - 0.002, X = p[0] + hx, Z = p[2] + hz, st = stone(f, X, y, Z), big = g.at(X * 8, y * 8 + 3, Z * 8, 2), v = tone * (0.78 + 0.36 * big + 0.2 * (g.at(X * 70, y * 70, Z * 70) - 0.5)), k = grime * ss(0.55, 1, y / h) * (0.35 + 0.9 * g.at(e.s * 14, 90, 2, 2)), c: V3 = saw ? [v * 0.9, v * 0.915, v * 0.93] : [v, v * (0.97 + 0.03 * warm) * 0.99, v * warm * 0.96], q0 = st ? (saw ? 0.6 : 0.85) : 0
    return c.map((a, i) => a * (1 + ((st?.c[i] ?? 1) - 1) * q0) * (1 - k * [0.3, 0.43, 0.55][i])) as V3
  }
  const line = (y: (i: number) => number, inset: (i: number) => number) => E.map((e, i) => { const d = y(i), p = point(e, d, at0(d)), c = inset(i), l = Math.hypot(p[0], p[2]) || 1, k = 1 - Math.min(0.6, c / l); return side.add([p[0] * k, p[1], p[2] * k], hue(e, p, d, deep[i])) })
  const cd = (i: number) => Math.min(deep[i] * 0.45, chip[i] * (0.55 + 0.5 * g.at(E[i].s * 20, 13, 1))), L: number[][] = kind === 'chunk' ? [] : [line(() => 0, (i) => chip[i]), line((i) => cd(i) * 0.6, (i) => chip[i] * 0.34)]
  const ground = (x: number, z: number) => 0.014 * rough * (g.at((x + hx) * 24, 60, (z + hz) * 24, 2) - 0.5); for (let j = kind === 'chunk' ? 0 : 0; j <= rows; j++) L.push(line((i) => (kind === 'chunk' ? Math.max(0, 0.3 * t * (g.at(E[i].s * 16, 40, 2, 2) - 0.2)) : cd(i)) * (1 - j / rows) + deep[i] * (j / rows), () => 0))
  for (let j = 1; j < L.length; j++) for (let i = 0; i < n; i++) { const e = (i + 1) % n; side.F.push(L[j - 1][i], L[j - 1][e], L[j][e], L[j - 1][i], L[j][e], L[j][i]) }
  const rim = L[0].map((i) => side.P[i]), foot = L[L.length - 1].map((i) => side.P[i]), snapped = (x: number, z: number, lift: number) => { const X = x + hx, Z = z + hz, st = stone(f, X, 0.3 + lift, Z), v = tone * (0.8 + 0.34 * g.at(X * 9, 30, Z * 9, 2)); return { c: (st ? st.c.map((a) => v * (0.15 + 0.85 * a)) : [v, v * 0.985, v * warm * 0.965]) as V3, d: st?.d ?? 0 } }
  // the finished face: forty years of feet, a little of the dust of the job on it
  if (kind === 'chunk') lid(side, rim, fine * 1.25, (x, z, k) => { const e = snapped(x, z, 0); return { y: -t * 0.3 * (0.3 + g.at((x + hx) * 13, 50, (z + hz) * 13, 2)) * ss(1, 0.55, k) + rimY(rim, x, z, k) + e.d, c: e.c } }, true)
  else { const age = 0.62 + 0.36 * r(), dirt = r() < 0.4 ? 0.5 + 0.5 * r() : 0.15; lid(top, rim, Math.max(fine * 1.7, 0.012), (x, z, k) => { const X = x + hx, Z = z + hz, v = age * (0.72 + 0.56 * g.at(X * 7 + 20, 20, Z * 7, 3)), dust = 0.3 * ss(0.46, 0.72, 0.8 * g.at(X * 16, 25, Z * 16, 3) + 0.2 * k), mud = dirt * ss(0.55, 0.62, g.at(X * 19 + 50, 28, Z * 19, 4)) * (0.5 + g.at(X * 60, 29, Z * 60)); return { y: 0, c: [(v + dust) * (1 - 0.36 * mud), (v + dust) * 0.985 * (1 - 0.46 * mud), (v + dust) * 0.955 * (1 - 0.56 * mud)] } }, true) }
  const cake = 0.2 + 0.7 * r(), wet = 0.8 + 0.35 * r()
  if (kind === 'flake') lid(side, foot, fine * 1.25, (x, z, k) => { const e = snapped(x, z, 0.1); return { y: -T(x + hx, z + hz) * (1 + 0.35 * ss(1, 0.4, k)) - ground(x, z) * (k < 1 ? 1 : 0) - e.d, c: e.c } }, false)
  else lid(back, foot, fine * 1.25, (x, z, k) => {
    const X = x + hx, Z = z + hz, st = stone(g, X * 0.7, 0.2, Z * 0.7), mud = ss(0.66 - 0.5 * cake, 0.78 - 0.5 * cake, g.at(X * 10, 70, Z * 10, 3)), v = 0.72 + 0.5 * g.at(X * 60, 75, Z * 60, 2), a: V3 = st && mud < 0.4 ? st.c.map((q) => 0.3 + q * 0.42) as V3 : [0.92, 0.89, 0.82], b: V3 = [0.36 * wet, 0.265 * wet, 0.19 * wet]
    return { y: -T(X, Z) - (k < 1 ? 1 : 0) * (ground(x, z) + 0.005 * mud * g.at(X * 80, 71, Z * 80, 2) + (st ? Math.abs(st.d) * 0.7 * (1 - mud) : 0)), c: a.map((q, i) => v * (q * (1 - mud) + b[i] * mud)) as V3 }
  }, false)
  const hull = [...rim, ...foot, ...L[Math.floor(L.length / 2)].map((i) => side.P[i])].filter((_, i) => i % 2 === 0)
  return { hull, home: [hx, hz], R, lay(s, M) { const u: V2 = [hx * 3 + seed * 0.37, hz * 3]; top.lay(s.top, M, 0.5, u); side.lay(s.side, M, 0.5, u); back.lay(s.back, M, 0.45, u) } }
}
/** Height of the nearest rim point, fading inwards */
const rimY = (rim: V3[], x: number, z: number, k: number) => { let d = 9, y = 0; for (const p of rim) { const q = (p[0] * k - x) ** 2 + (p[2] * k - z) ** 2; if (q < d) { d = q; y = p[1] } } return y * ss(0.4, 1, k) }

/** Bit that flew off under the hammer: a handful of breaks, no two alike, its corners crumbled */
export function shard(r: () => number, R: number, fine = 0.006): Lump {
  const f = field3(Math.floor(r() * 99999)), g = mergeVertices(new THREE.IcosahedronGeometry(1, Math.max(1, Math.min(9, Math.round((R * 1.05) / fine)))).deleteAttribute('uv').deleteAttribute('normal')), p = g.attributes.position, size: V3 = [1, 0.32 + 0.45 * r(), 0.5 + 0.42 * r()]
  const F = Array.from({ length: 6 + Math.floor(r() * 5) }, () => { const z = r() * 2 - 1, a = r() * 6.283, q = Math.sqrt(1 - z * z); return [Math.cos(a) * q, z, Math.sin(a) * q, 0.34 + 0.42 * r()] }), tone = 0.8 + 0.3 * r(), mud = r() < 0.3 ? r() : 0, h = new Hide(); let far = 0
  for (let i = 0; i < p.count; i++) { const v = [p.getX(i), p.getY(i), p.getZ(i)], l = Math.hypot(v[0], v[1], v[2]), d = v.map((e) => e / l); let q = 1.15; for (const [a, b, c, k] of F) { const e = a * d[0] + b * d[1] + c * d[2]; if (e > 0.05) q = Math.min(q, k / e) } const x = [0, 1, 2].map((k) => d[k] * q * size[k]); q *= 0.8 + 0.3 * f.at(x[0] * 2.6 + 9, x[1] * 2.6, x[2] * 2.6) + 0.2 * f.at(x[0] * 7, x[1] * 7 + 9, x[2] * 7) + 0.1 * f.at(x[0] * 17, x[1] * 17 + 9, x[2] * 17); const y = [0, 1, 2].map((k) => d[k] * q * size[k]) as V3; far = Math.max(far, Math.hypot(...y)); h.add(y, [1, 1, 1]) }
  h.P.forEach((q, i) => { const k = R / far; q[0] *= k; q[1] *= k; q[2] *= k; const st = stone(f, q[0] + 1, q[1] + 1, q[2] + 1), v = tone * (0.78 + 0.4 * f.at(q[0] * 60, q[1] * 60, q[2] * 60, 2)), b = mud * ss(0.35, 0.6, f.at(q[0] * 24, q[1] * 24 + 30, q[2] * 24)); h.C[i] = [0, 1, 2].map((e) => v * [1, 0.985, 0.95][e] * (st ? 0.25 + 0.75 * st.c[e] : 1) * (1 - b * [0.5, 0.62, 0.72][e])) as V3 })
  h.F = Array.from(g.index!.array); const sh: V2 = [r(), r()]; return { hull: h.P, home: [0, 0], R, lay(s, M) { h.lay(s.side, M, 0.55, sh) } }
}

/** The tray of `demo.wheelbarrow` and the inside of `job.bucket`, as rings of points from the bottom up */
const oval = (w: number, l: number, y: number, dz: number, n = 40, k = 4): V3[] => Array.from({ length: n }, (_, i) => { const a = (i / n) * 6.2832, c = Math.cos(a), d = Math.sin(a), q = (Math.abs(c) ** k + Math.abs(d) ** k) ** (-1 / k); return [c * q * w, y, d * q * l + dz] })
export const TRAY = [oval(0.163, 0.233, 0.33, 0.06, 120), oval(0.306, 0.426, 0.62, 0, 120)], PAIL = [oval(0.129, 0.129, 0.021, 0, 32, 2), oval(0.144, 0.144, 0.365, 0, 32, 2)]
/** Picks what a cracked-out cell came up as: whole depth, a wedge, a flake off the top or a lump from below; the smallest are mere bits */
function piece(r: () => number, q: Bit, seed: number, fine: number): Lump {
  let L = 0; for (const a of q.o) for (const b of q.o) L = Math.max(L, Math.hypot(a[0] - b[0], a[1] - b[1])); const k = r(), f = fine * (L > 0.3 ? 1.2 : L > 0.16 ? 1 : 0.85)
  if (L < 0.07) return k < 0.3 ? plate(q, r, seed, { kind: 'flake', t: 0.012 + 0.012 * r(), fine: f }) : shard(r, L * 0.55, f)
  if (L < 0.17 && k > 0.62) return plate(q, r, seed, k > 0.82 ? { kind: 'flake', t: 0.022 + 0.028 * r(), fine: f } : { kind: 'chunk', t: 0.045 + 0.035 * r(), fine: f })
  return plate(q, r, seed, { t: 0.096 + 0.009 * r(), wedge: r() < 0.14 ? 0.5 + 0.4 * r() : 0.1 * r(), fine: f })
}
/** What came out of the floor, by where it lies. `drop`: how it got there, for tools/settle, which works out how the pieces come to rest on each other */
/** How long a piece is, and which way it points */
export const lie = (q: Lump): V2 => { let l = 0, a = 0; for (const u of q.hull) for (const v of q.hull) { const d = Math.hypot(u[0] - v[0], u[2] - v[2]); if (d > l) [l, a] = [d, Math.atan2(u[2] - v[2], u[0] - v[0])] } return [l, a] }
/** A low heap has its small pieces under and between, the wide ones flat on top */
const low = (a: Lump[], r: () => number) => a.map((q) => ({ q, k: q.R * (0.7 + 0.6 * r()) })).sort((p, q) => p.k - q.k).map((v, i) => (a[i] = v.q))
export interface Heap { lumps: Lump[]; /** Pieces after which the heap is cut into a part of its own */ parts: number[]; drop: 'toss' | 'strew' | 'stay' | 'tray' | 'edge' | 'pour' }
export const HEAPS: Record<string, () => Heap> = {
  heap: () => { const r = rng(131), out: Lump[] = [], parts: number[] = []; for (const [l, n] of [[0.98, 30], [0.8, 26], [1.1, 34]]) { const a = shatter(r, 0.56, l, (_, z) => (Math.abs(z) < l * 0.2 ? 0.36 : 0.2)).map((q) => piece(r, q, 13 + parts.length, 0.0106)); if (!parts.length) low(a, r); for (let i = 0; i < n; i++) a.splice(Math.floor(r() * (a.length + 1)), 0, shard(r, 0.014 + 0.026 * r() ** 2, 0.0095)); out.push(...a); parts.push(out.length) } return { lumps: out, parts, drop: 'toss' } },
  left: () => { const r = rng(211), a = ([[0.62, 0.4], [0.3, 0.13]] as const).flatMap(([l, k], i) => shatter(r, 0.52, l, () => k).map((q) => piece(r, q, 41 + i, i ? 0.0098 : 0.0112))), b = Array.from({ length: 46 }, () => shard(r, 0.012 + 0.03 * r() ** 2, 0.0085)); return { lumps: [...b, ...low(a, r)], parts: [b.length, b.length + a.length], drop: 'strew' } },
  cut: () => { const r = rng(57), a = shatter(r, 0.56, 0.72, (x, z) => (x > 0.14 ? 0.11 : 0.25) * (Math.abs(z) < 0.1 ? 0.8 : 1), [true, false, true, false]).map((q) => piece(r, q, 21, 0.0085)); return { lumps: [...Array.from({ length: 46 }, () => shard(r, 0.01 + 0.018 * r() ** 1.6, 0.007)), ...a], parts: [46, 46 + a.length], drop: 'stay' } },
  cut2: () => { const r = rng(83), a = shatter(r, 0.56, 1.72, (x, z) => (x < -0.15 ? 0.11 : 0.26) * (0.75 + 0.5 * Math.abs(Math.sin(z * 4.2))), [true, true, true, false]).map((q) => piece(r, q, 22, 0.0092)); return { lumps: [...Array.from({ length: 80 }, () => shard(r, 0.01 + 0.018 * r() ** 1.6, 0.0075)), ...a], parts: [80, 80 + a.length], drop: 'stay' } },
  tray: () => { const r = rng(29), a = shatter(r, 0.56, 2.4, (_, z) => (z > 0.3 ? 0.13 : 0.3)), of = (lo: number, hi: number, n: number) => a.filter((q) => { const l = Math.max(...q.o.flatMap((u) => q.o.map((v) => Math.hypot(u[0] - v[0], u[1] - v[1])))) / 2; return l > lo && l < hi }).slice(0, n).map((q) => piece(r, q, 23, 0.0092)), big = of(0.095, 0.17, 9), mid = of(0.035, 0.075, 13), b = Array.from({ length: 34 }, () => shard(r, 0.012 + 0.032 * r() ** 1.7, 0.0085)), all = [...big.slice(0, 4), ...mid.slice(0, 5), ...big.slice(4, 7), ...mid.slice(5, 9), ...big.slice(7), ...mid.slice(9)]; return { lumps: [...b, ...all], parts: [b.length, b.length + all.length], drop: 'tray' } },
  edge: () => { const r = rng(37), e = () => 0.03 * (r() - 0.5), b = Array.from({ length: 9 }, () => shard(r, 0.012 + 0.02 * r(), 0.006)), a = [[0.06, 0.2], [0.05, 0.165]].map(([w, l], i) => plate({ o: [[-w + e(), -l + e()], [w * 0.7 + e(), -l + 2 * e()], [w + e(), l * 0.3 * (i - 1)], [w * 0.5 + e(), l + e()], [-w + e(), l * 0.8 + e()]], saw: [false, false, false, false, i === 0] }, r, 24, { t: 0.094, fine: 0.0086 })), c = shatter(r, 0.56, 1, () => 0.13).map((q) => piece(r, q, 24, 0.009)).filter((q) => q.R > 0.045 && q.R < 0.08).slice(0, 5); return { lumps: [...b, ...a, ...c], parts: [b.length, b.length + a.length + c.length], drop: 'edge' } },
  pour: () => { const r = rng(41), a = Array.from({ length: 78 }, () => { const k = r(); return k < 0.12 ? piece(r, shatter(r, 0.08, 0.09, () => 0.2)[0], 25, 0.0098) : shard(r, 0.013 + 0.034 * k ** 2, 0.0105) }); return { lumps: a, parts: [a.length], drop: 'pour' } },
}
export interface DebrisSkins { top: LitMaterial; side: LitMaterial; back: LitMaterial; tones: string[] }
/** Chance of its own for whatever lies at a spot: it looks the same whatever else comes and goes */
const its = (p: V3, seed: number) => rng(Math.imul(Math.round(p[0] * 1e4), 73856093) ^ Math.imul(Math.round(p[2] * 1e4), 19349663) ^ Math.imul(seed, 83492791))
/** Chips and grit, a few big, most of them tiny. Every spot is where one rests, with its half width. */
export function grit(s: Stage, spots: { p: V3; k: number }[], tones: string[], seed = 5, m = s.mats.surface('plaster', { scale: 0.2 })): THREE.InstancedMesh[] {
  const sets: FieldItem[][] = [[], [], [], [], [], [], []]
  for (const { p, k } of spots) { const r = its(p, seed); sets[k > 0.0148 ? 3 + Math.floor(r() * 4) : Math.floor(r() * 3)].push({ p: [p[0], p[1] + k * 0.42, p[2]], r: [r() * 6.3, r() * 6.3, r() * 6.3], s: [k * (0.95 + 0.5 * r()), k * (0.5 + 0.4 * r()), k * (0.7 + 0.45 * r())], color: tones[Math.floor(r() * tones.length)] }) }
  return sets.map((f, i) => { const a = rng(i * 31 + 7), g = mergeVertices(new THREE.IcosahedronGeometry(1, i > 2 ? 1 : 0).deleteAttribute('uv').deleteAttribute('normal')), p = g.attributes.position as THREE.BufferAttribute, F = Array.from({ length: 7 }, () => { const z = a() * 2 - 1, w = a() * 6.283, q = Math.sqrt(1 - z * z); return [Math.cos(w) * q, z, Math.sin(w) * q, 0.45 + 0.4 * a()] }); for (let j = 0; j < p.count; j++) { const d = [p.getX(j), p.getY(j), p.getZ(j)]; let q = 1.1; for (const [x, y, z, h] of F) { const e = x * d[0] + y * d[1] + z * d[2]; if (e > 0.05) q = Math.min(q, h / e) } q *= 0.88 + 0.24 * a(); p.setXYZ(j, d[0] * q, d[1] * q, d[2] * q) } const v = g.toNonIndexed(); v.computeVertexNormals(); return s.field(metricUV(v), m, f, { uvJitter: [1, 1] }) }).filter((q) => q.count > 0)
}
/** Half widths as breaking leaves them: for one as big as `b` there are hundreds near `a` */
export const spread = (r: () => number, a: number, b: number, k = 1.5) => a * (1 - r() * (1 - (a / b) ** k)) ** (-1 / k)
/** Heights of what lies there, in cells of a centimetre */
export class Relief {
  H = new Map<number, number>(); c = 0.011
  key(x: number, z: number) { return Math.round(x / this.c) * 8192 + Math.round(z / this.c) }
  add(p: number[]) { for (let i = 0; i < p.length; i += 3) { const k = this.key(p[i], p[i + 2]), h = this.H.get(k); if (h === undefined || p[i + 1] > h) this.H.set(k, p[i + 1]) } }
  at(x: number, z: number) { return this.H.get(this.key(x, z)) }
}
/** Pieces of the broken slab as they came to rest: one group for every part of the heap, and the lie of the land for what trickles on top */
export function debris(s: Stage, name: string, m: DebrisSkins): { parts: THREE.Group[]; relief: Relief[] } {
  const { lumps, parts } = HEAPS[name](), at = SETTLED[name] ?? [], M = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1), out: THREE.Group[] = [], relief: Relief[] = []; let i = 0
  for (const end of parts) {
    const S: Skins = { top: new Skin(), side: new Skin(), back: new Skin() }, G = new THREE.Group(), h = new Relief()
    for (; i < end; i++) { const q = at.slice(i * 7, i * 7 + 7).map((v) => v / 1000); if (q.length === 7) lumps[i].lay(S, M.compose(new THREE.Vector3(q[0], q[1], q[2]), new THREE.Quaternion(q[3], q[4], q[5], q[6]).normalize(), one)) }
    for (const k of ['top', 'side', 'back'] as const) if (S[k].pos.length) { G.add(s.mesh(S[k].geo(), m[k])); h.add(S[k].pos) } out.push(G); relief.push(h)
  }
  return { parts: out, relief }
}
/** Single pieces dropped on the way, flat on the floor: x, z and about how long, some of them on their face */
export function strays(s: Stage, spots: V3[], m: DebrisSkins, seed = 3): THREE.Group {
  const r = rng(seed * 41), pool = shatter(r, 0.56, 1.1, () => 0.12).map((q) => piece(r, q, 31, 0.0085)), S: Skins = { top: new Skin(), side: new Skin(), back: new Skin() }, G = new THREE.Group(), one = new THREE.Vector3(1, 1, 1)
  for (const [x, z, l] of spots) {
    const lump = l < 0.12 ? shard(r, l / 2, 0.007) : null, i = pool.reduce((a, q, k) => (Math.abs(q.R - l / 2) < Math.abs(pool[a].R - l / 2) ? k : a), 0), q = lump ?? pool.splice(i, 1)[0], tip = r(), yaw = r() * 6.283, turn = (a: number, b: number) => new THREE.Quaternion().setFromEuler(new THREE.Euler(a, yaw, b, 'YXZ')), ys = (w: THREE.Quaternion) => q.hull.map((h) => vec(h).applyQuaternion(w).y), tall = (w: THREE.Quaternion) => Math.max(...ys(w)) - Math.min(...ys(w))
    let w = turn(lump || tip >= 0.35 ? 0 : Math.PI, 0); if (lump) for (let k = 1; k < 48; k++) { const t = turn((k % 8) * 0.785 + tip, Math.floor(k / 8) * 0.52); if (tall(t) < tall(w)) w = t } // on its widest side
    const low = Math.min(...ys(w))
    q.lay(S, new THREE.Matrix4().compose(new THREE.Vector3(x, -low - (lump ? 0.004 : 0.001), z), w, one))
  }
  for (const k of ['top', 'side', 'back'] as const) if (S[k].pos.length) G.add(s.mesh(S[k].geo(), m[k])); return G
}

/** Points along a closed outline with the way inwards at each: moved by that, they stay parallel round the corners */
function loop(o: V2[], step: number): { p: V2; m: V2; s: number }[] {
  const area = o.reduce((a, q, i) => { const b = o[(i + 1) % o.length]; return a + q[0] * b[1] - b[0] * q[1] }, 0), sg = area > 0 ? 1 : -1, N = o.map((q, i): V2 => { const b = o[(i + 1) % o.length], l = Math.hypot(b[0] - q[0], b[1] - q[1]); return [(-sg * (b[1] - q[1])) / l, (sg * (b[0] - q[0])) / l] }), mit = o.map((_, i): V2 => { const a = N[(i + o.length - 1) % o.length], b = N[i], k = 1 + a[0] * b[0] + a[1] * b[1]; return [(a[0] + b[0]) / k, (a[1] + b[1]) / k] }), out: { p: V2; m: V2; s: number }[] = []; let s = 0
  o.forEach((q, i) => { const e = (i + 1) % o.length, b = o[e], l = Math.hypot(b[0] - q[0], b[1] - q[1]), k = Math.max(1, Math.round(l / step)); for (let j = 0; j < k; j++) { const t = j / k; out.push({ p: [q[0] + (b[0] - q[0]) * t, q[1] + (b[1] - q[1]) * t], m: [mit[i][0] * (1 - t) + mit[e][0] * t, mit[i][1] * (1 - t) + mit[e][1] * t], s: s + l * t }) } s += l }); return out
}
/** Distance of a point from an outline */
const rimOf = (o: V2[]) => (x: number, z: number) => { let d = 9; o.forEach(([a, b], i) => { const [c, e] = o[(i + 1) % o.length], X = c - a, Z = e - b, t = Math.max(0, Math.min(1, ((x - a) * X + (z - b) * Z) / (X * X + Z * Z))); d = Math.min(d, Math.hypot(x - a - X * t, z - b - Z * t)) }); return d }
/** Loose ground close up: every little face keeps `own` of its own direction, and the texture is laid on from the side it faces most, so it never stretches */
function crumbly(g: Geo, own = 0.6, scale = 1): Geo {
  const { position: P, normal: N, color: C } = g.attributes, I = g.index!, n = I.count, pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), uv = new Float32Array(n * 2), col = C && new Float32Array(n * 3)
  for (let i = 0; i < n; i += 3) {
    const [a, b, c] = [I.getX(i), I.getX(i + 1), I.getX(i + 2)], q = [a, b, c].map((k) => [P.getX(k), P.getY(k), P.getZ(k)]), u = [0, 1, 2].map((k) => q[1][k] - q[0][k]), v = [0, 1, 2].map((k) => q[2][k] - q[0][k]), f = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...f) || 1, ax = Math.abs(f[0]), ay = Math.abs(f[1]) * 1.15, az = Math.abs(f[2]), s = ay >= ax && ay >= az ? 1 : ax >= az ? 0 : 2
    ;[a, b, c].forEach((k, e) => { const w = [N.getX(k), N.getY(k), N.getZ(k)].map((m, j) => m * (1 - own) + (f[j] / l) * own), d = Math.hypot(...w) || 1, o = (i + e) * 3; for (let j = 0; j < 3; j++) { pos[o + j] = q[e][j]; nrm[o + j] = w[j] / d; if (col) col[o + j] = C.getComponent(k, j) } uv[(i + e) * 2] = (s ? q[e][0] : q[e][2]) * scale; uv[(i + e) * 2 + 1] = (s === 1 ? q[e][2] : q[e][1]) * scale })
  }
  const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.BufferAttribute(pos, 3)); G.setAttribute('normal', new THREE.BufferAttribute(nrm, 3)); G.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); if (col) G.setAttribute('color', new THREE.BufferAttribute(col, 3)); return G
}
/** Clods thrown on and over each other, as heights: about one in every cell of size `s`, each with its own broken outline and a top that leans its own way */
const cloddy = (f: ReturnType<typeof field3>, s: number, share: number) => (x: number, z: number) => {
  const I = Math.floor(x / s), J = Math.floor(z / s); let y = 0
  for (let j = J - 1; j <= J + 1; j++) for (let i = I - 1; i <= I + 1; i++) { if (f.h(i, 71, j) > share) continue; const R = 0.3 + 0.45 * f.h(i, 72, j) ** 1.6, u = (x / s - i - 0.5 - 0.7 * (f.h(i, 73, j) - 0.5)) / R, v = (z / s - j - 0.5 - 0.7 * (f.h(i, 74, j) - 0.5)) / R; if (u * u + v * v > 1.2) continue; const w = f.h(i, 75, j) * 6.283; let d = 0; for (let k = 0; k < 5; k++) { const a = w + 1.2566 * k + 0.7 * (f.h(i, 76 + k, j) - 0.5); d = Math.max(d, (u * Math.cos(a) + v * Math.sin(a)) / (0.62 + 0.38 * f.h(i, 81 + k, j))) } if (d < 1) y = Math.max(y, R * s * (Math.min(0.75, 2 * (1 - d)) + 0.5 * u * (f.h(i, 86, j) - 0.5) + 0.5 * v * (f.h(i, 87, j) - 0.5)) * (0.7 + 0.6 * f.h(i, 88, j))) }
  return y
}
export interface TrenchOptions { depth?: number; slab?: number; seed?: number; clay: LitMaterial; stone: LitMaterial; saw: LitMaterial; broken: LitMaterial; /** Loose stone and loose earth */ tones: string[]; earth: string[]; /** Bed of stone raked in for the pipe: how high it lies */ bed?: (x: number, z: number) => number; /** Where one looks from: sides facing away need less */ from?: V2 }
/**
 * Hand-dug drain trench seen in its layers: sawn edge with a broken lip, the gravel under it, run out in places and lying on the bottom, then earth cut
 * back spade by spade, crumbled here and there, darker and wetter as it goes down.
 */
export function trench(s: Stage, o: V2[], q: TrenchOptions): THREE.Group {
  const g = new THREE.Group(), corner = o.map((_, i) => o.slice(0, i).reduce((a, q, j) => a + Math.hypot(o[j + 1][0] - q[0], o[j + 1][1] - q[1]), 0)), sd = q.seed ?? 3, f = field3(sd), r = rng(sd * 17), D = q.depth ?? 0.37, t = q.slab ?? 0.1, L = loop(o, 0.0135), n = L.length, two = (m: LitMaterial) => { const c = s.mats.copy(m); c.side = THREE.DoubleSide; return c }, seen = L.map((e) => !q.from || e.m[0] * (q.from[0] - e.p[0]) + e.m[1] * (q.from[1] - e.p[1]) > 0)
  const wall = (rows: number, at0: (e: number, v: number) => { d: number; y: number; c: V3 }, m: LitMaterial) => { const us = Array.from({ length: n + 1 }, (_, i) => i), G = grid(us, Array.from({ length: rows + 1 }, (_, j) => j / rows), (i, v) => { const e = L[i % n], w = at0(e.s, v); return { p: [e.p[0] + e.m[0] * w.d, w.y, e.p[1] + e.m[1] * w.d], t: [i < n ? e.s : L[n - 1].s + 0.0135, w.y - 0.8 * w.d], c: w.c } }); g.add(s.mesh(m === q.clay || m === q.stone ? crumbly(G, 0.55) : G, two(m))) }
  const gray = (v: number): V3 => [v, v * 0.985, v * 0.96], broke = (e: number, y: number) => 0.004 + 0.05 * (f.at(e * 11, y * 9, 1, 2) - 0.44) + 0.014 * (f.at(e * 46, y * 46, 5, 2) - 0.5)
  wall(5, (e, v) => { const st = stone(f, e, v * SAWN, 0.2), c = gray(1 + 0.26 * f.at(e * 9, v * 3, 7) - 0.1 * v); return { d: 0.0008 * f.at(e * 30, 1, 2), y: 0.001 - v * (SAWN + 0.001), c: st ? (c.map((a, i) => a * (0.35 + 0.65 * st.c[i])) as V3) : c } }, q.saw)
  wall(9, (e, v) => { const y = SAWN + (t - SAWN) * Math.min(1, v * 1.13), st = stone(f, e, y, 0.2), c = gray((0.82 + 0.3 * f.at(e * 14, y * 20, 9, 2)) * (v > 0.95 ? 0.5 : 1)); return { d: v < 0.01 ? 0.0004 : v > 0.95 ? -0.07 : broke(e, y) * ss(0, 0.12, v) + (st?.d ?? 0), y: -y - (v > 0.95 ? 0.003 : 0), c: st ? (c.map((a, i) => a * (0.2 + 0.8 * st.c[i])) as V3) : c } }, q.broken)
  // where two layers meet, the edge of each runs in behind the other. Gravel lies at its own slope; where it ran out it leaves a hollow under the slab and a fan at the foot
  const kept = (f: (e: number) => number) => { const K = new Map<number, number>(); return (e: number) => { let v = K.get(e); if (v === undefined) K.set(e, (v = f(e))); return v } }
  const ran = kept((e) => ss(0.5, 0.68, f.at(e * 1.5, 20, 3, 2))), shy = kept((e) => { let k = 1; o.forEach((a, i) => { const b = o[(i + 1) % o.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]), m = L.find((q) => q.s > corner[i] + 0.4 * l)!.m; if (q.from && m[0] * (q.from[0] - a[0]) + m[1] * (q.from[1] - a[1]) < 0) k = Math.min(k, 1 - 0.8 * ss(-0.12, 0.1, e - corner[i]) * ss(-0.12, 0.1, corner[i] + l - e)) }); return k }), toe = kept((e) => (0.03 + 0.04 * f.at(e * 5, 23, 3, 2) + 0.05 * ran(e)) * shy(e)), low = kept((e) => t + 0.085 + 0.035 * f.at(e * 3.4, 24, 3, 2) + 0.03 * ran(e)), back = (e: number) => (0.055 + 0.07 * ran(e)) * shy(e), bed = (e: number, v: number) => ({ d: -back(e) + (toe(e) + back(e)) * v, y: -(t + 0.002 + 0.03 * ran(e) + (low(e) - t - 0.002 - 0.03 * ran(e)) * v ** 0.85) })
  wall(9, (e, v) => { const b = bed(e, v), k = (0.72 + 0.4 * f.at(e * 30, v * 4, 11, 2)) * (0.45 + 0.55 * ss(0, 0.35, v)), w = ss(0.5, 1, v + 0.5 * (f.at(e * 7, v * 2, 13) - 0.5)); return { d: b.d + 0.012 * (f.at(e * 36, v * 5, 14, 2) - 0.5) - (v > 0.99 ? 0.035 : 0), y: b.y, c: [k, k * (0.97 - 0.12 * w), k * (0.93 - 0.24 * w)] } }, q.stone)
  // spade by spade: every bite has its own angle, the second row stands a little further out
  const calm = kept((e) => 0.2 + 0.8 * ss(0.02, 0.16, Math.min(L[n - 1].s - e, ...corner.map((q) => Math.abs(e - q)))))
  const cut = (e: number, y: number) => { const w = e / 0.17 + 0.7 * f.at(e * 1.1, 30, 1), i = Math.floor(w), u = w - i, k = y > 0.275 + 0.03 * (f.at(e * 2, 31, 1) - 0.5) ? 1 : 0; return 0.022 * k + 0.036 * (f.h(i, 32 + k, 1) - 0.5) + 0.06 * (u - 0.5) * (f.h(i, 34 + k, 1) - 0.5) + 0.05 * (u - 0.5) ** 2 }
  const fell = kept((e) => ss(0.58, 0.72, f.at(e * 1.9, 36, 7, 2))), side = (e: number, v: number) => { const top = low(e) - 0.014, y = top + (D + 0.03 - top) * v, soft = fell(e); return { y, d: toe(e) - 0.012 + 0.035 * v * shy(e) + calm(e) * shy(e) * (cut(e, y) * 0.8 * (1 - 0.7 * soft) * ss(0, 0.35, v) + soft * (0.05 * v + 0.035 * f.at(e * 14, y * 14, 37, 3)) + 0.018 * (f.at(e * 9, y * 9, 38, 3) - 0.5)) + 0.009 * (f.at(e * 50, y * 34, 39, 2) - 0.5) + 0.05 * v ** 5 * shy(e) } }
  const earthy = (a: number, b: number, c: number, damp: number): V3 => { const k = (0.72 + 0.5 * f.at(a * 6, b * 6, c * 6 + 41, 3)) * (1.12 - 0.5 * damp) * (0.86 + 0.28 * f.at(a * 55, b * 55, c * 55)), h = f.at(a * 2.3, b * 5, c * 2.3 + 45, 2); return [k * (0.96 + 0.1 * h), k, k * (1.08 - 0.18 * h)] }
  wall(16, (e, v) => { const w = side(e, Math.max(0, v * 1.066 - 0.066)); return { d: v ? w.d : w.d - 0.045, y: v ? -w.y : 0.012 - w.y, c: earthy(e, w.y, 0, ss(0.1, 0.9, v)) } }, q.clay)
  // the bottom, shovelled and trodden, rises towards the foot of the sides
  const xs = o.map((p) => p[0]), zs = o.map((p) => p[1]), B: Rect = [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)], rim = rimOf(o), l1 = cloddy(f, 0.052, 0.34), l2 = cloddy(field3(sd + 5), 0.027, 0.5), h = (x: number, z: number) => { const e = rim(x, z), k = 0.35 + 0.65 * ss(0.2, 0.07, e); return Math.max(q.bed ? q.bed(x, z) : -9, -D + 0.05 * (f.at(x * 3.4, 50, z * 3.4, 2) - 0.5) + 0.02 * (f.at(x * 13, 51, z * 13, 2) - 0.5) + 0.07 * ss(0.17, 0.05, e) + k * (0.8 * l1(x, z) + 0.8 * l2(x, z))) }
  g.add(s.mesh(crumbly(grid(steps(B[0], B[2], 0.018), steps(B[1], B[3], 0.018), (x, z) => ({ p: [x, h(x, z), z], t: [x, z], c: earthy(x, 0.3, z, 0.75 + 0.5 * (f.at(x * 3, 52, z * 3) - 0.5)) }), (x, z) => inside(o, x, z), true)), two(q.clay)))
  // stones: standing in the gravel, on the bottom where they slid to, a few big ones in the earth
  const S: { p: V3; k: number }[] = [], C: { p: V3; k: number }[] = [], pick = () => { for (let k = 0; ; k++) { const i = Math.floor(r() * n); if (seen[i] || r() < 0.1 || k > 20) return L[i] } }, on = (e: { p: V2; m: V2 }, d: number, y: number, k: number) => ({ p: [e.p[0] + e.m[0] * d + (r() - 0.5) * 0.012, y, e.p[1] + e.m[1] * d + (r() - 0.5) * 0.012] as V3, k })
  for (let i = 0; i < 2100; i++) { const e = pick(), v = 0.12 + 0.93 * r() ** 0.8, b = bed(e.s, v), k = spread(r, 0.0032, 0.0145, 1.1); S.push(on(e, b.d + 0.002, b.y - k * 0.35, k)) }
  for (let i = 0; i < 1200; i++) { const e = pick(), w = ran(e.s); if (r() > 0.12 + 0.88 * w) continue; const d = toe(e.s) + 0.03 + 0.17 * r() ** 1.7, x = e.p[0] + e.m[0] * d, z = e.p[1] + e.m[1] * d; if (inside(o, x, z)) { const k = spread(r, 0.003, 0.014, 1.2); S.push({ p: [x, h(x, z) - k * 0.2, z], k }) } }
  for (let i = 0; i < 1500; i++) { const e = pick(), v = -Math.log(1 - 0.98 * r()) * (0.2 + 0.4 * ran(e.s)), k = spread(r, 0.003, 0.0135, 1.15); if (v < 1) { const w = side(e.s, v); S.push(on(e, w.d - 0.15 * k, -w.y - 0.45 * k, k)) } }
  for (let i = 0; i < 90; i++) { const e = pick(), w = side(e.s, 0.1 + 0.8 * r()); S.push(on(e, w.d - 0.004, -w.y, spread(r, 0.006, 0.034, 1.5))) }
  for (let i = 0; i < 700; i++) { const e = pick(), w = side(e.s, 0.03 + 0.95 * r()); if (r() < 0.3 + fell(e.s)) C.push(on(e, w.d - 0.002, -w.y - 0.003, spread(r, 0.003, 0.0125, 1.2))) }
  for (let i = 0; i < 1900; i++) { const e = pick(), d = 0.05 + 0.24 * r() ** 1.5, x = e.p[0] + e.m[0] * d, z = e.p[1] + e.m[1] * d; if (inside(o, x, z)) { const k = spread(r, 0.0035, 0.034, 1.5) * (fell(e.s) > 0.5 ? 1.2 : 1); C.push({ p: [x, h(x, z) - k * 0.15, z], k }) } }
  g.add(...grit(s, S, q.tones, sd + 1), ...clods(s, C, q.earth, sd + 2)); return g
}
/** Material as it came out of the ground, which the dust of the job does not settle on in the renders (their list goes by the name) */
export function dug(s: Stage, recipe: 'earth' | 'crushedStone' = 'earth', o: Parameters<Stage['mats']['surface']>[1] = {}): LitMaterial { const m = s.mats.copy(s.mats.surface(recipe, o)); m.name = 'soil'; return m }
/** Loose earth: crumbs, and clods that broke off each other, two or three stuck together, `sunk` into what they lie on */
export function clods(s: Stage, spots: { p: V3; k: number }[], tones: string[], seed = 6, sunk = 0.1, m = dug(s)): THREE.InstancedMesh[] {
  const sets: FieldItem[][] = [[], [], [], [], [], [], [], [], [], []], size = [0.006, 0.006, 0.017, 0.017, 0.017, 0.036, 0.036, 0.036, 0.036, 0.036]
  for (const { p, k } of spots) { const r = its(p, seed); sets[k > 0.027 ? 5 + Math.floor(r() * 5) : k > 0.0135 ? 2 + Math.floor(r() * 3) : Math.floor(r() * 2)].push({ p: [p[0], p[1] + k * (0.45 - sunk), p[2]], r: [r() * 6.3, r() * 6.3, r() * 6.3], s: [k * (0.95 + 0.5 * r()), k * (0.62 + 0.4 * r()), k * (0.7 + 0.45 * r())], color: tones[Math.floor(r() * tones.length)] }) }
  return sets.map((f, i) => {
    const a = rng(i * 17 + 3), n = field3(i + 5), big = i > 4, g = mergeVertices(new THREE.IcosahedronGeometry(1, big ? 2 : i > 1 ? 1 : 0).deleteAttribute('uv').deleteAttribute('normal')), p = g.attributes.position as THREE.BufferAttribute, dir = () => { const z = a() * 2 - 1, w = a() * 6.283, q = Math.sqrt(1 - z * z); return [Math.cos(w) * q, z, Math.sin(w) * q] }, F = Array.from({ length: big ? 7 : 6 }, () => [...dir(), (big ? 0.42 : 0.4) + 0.42 * a()]), B = Array.from({ length: big ? 3 : 1 }, () => [...dir().map((v) => v * (0.25 + 0.3 * a())), 0.42 + 0.22 * a()])
    for (let j = 0; j < p.count; j++) {
      const d = [p.getX(j), p.getY(j), p.getZ(j)]; let q = 0.62; for (const [x, y, z, R] of B) { const e = x * d[0] + y * d[1] + z * d[2], h = R * R - (x * x + y * y + z * z - e * e); if (h > 0) q = Math.max(q, e + Math.sqrt(h)) } for (const [x, y, z, h] of F) { const e = x * d[0] + y * d[1] + z * d[2]; if (e > 0.05) q = Math.min(q, h / e) }
      q *= big ? 0.74 + 0.2 * n.at(d[0] * 2 + 9, d[1] * 2, d[2] * 2) + 0.26 * n.at(d[0] * 5 + 9, d[1] * 5, d[2] * 5) + 0.2 * n.at(d[0] * 11 + 9, d[1] * 11, d[2] * 11) : 0.8 + 0.4 * a(); p.setXYZ(j, d[0] * q, d[1] * q, d[2] * q)
    }
    g.computeVertexNormals(); return s.field(crumbly(g, big ? 0.45 : 0.8, size[i]), m, f, { uvJitter: [1, 1] })
  }).filter((q) => q.count > 0)
}
export interface SpoilOptions { m: LitMaterial; clod?: LitMaterial; /** Loose earth and what is mixed into it */ earth: string[]; tones: string[]; seed?: number; crumbs?: number; /** Nothing beyond these: x0, z0, x1, z1 */ keep: Rect; /** Laid out finely up to here from the far end, z */ near?: number }
/** Height of the heap at a place, without its clods: shovelfuls thrown at [x, z, height], each lying at its own slope. Below nought: how far outside */
const pile = (tips: V3[], f: ReturnType<typeof field3>) => (x: number, z: number) => { const w = 0.12 * (f.at(x * 4, 1, z * 4, 2) - 0.5), v = 0.12 * (f.at(x * 4, 5, z * 4 + 30, 2) - 0.5); let h = -9; for (const [a, b, k] of tips) h = Math.max(h, k * 1.03 - 0.68 * Math.sqrt((x + w - a) ** 2 + (z + v - b) ** 2 + 0.002)); return h + 0.06 * (f.at(x * 7, 2, z * 7, 2) - 0.5) }
/** The foot runs out flat */
const foot = (h: number) => (h > 0.06 ? h : 0.06 * Math.exp((h - 0.06) / 0.06)) - 0.0125
/** Dug earth, barrowful on shovelful: clods and crumbs of every size all through, bits of the slab and its gravel among them, damp where it came last out of the ground, its edge running out into crumbs. `at`: how high it stands at a place */
export function spoil(s: Stage, tips: V3[], o: SpoilOptions): { g: THREE.Group; at: (x: number, z: number) => number } {
  const sd = o.seed ?? 4, f = field3(sd), r = rng(sd * 19), [x0, z0, x1, z1] = o.keep, near = o.near ?? z0, A = cloddy(f, 0.088, 0.3), B = cloddy(field3(sd + 1), 0.047, 0.5), D = cloddy(field3(sd + 2), 0.024, 0.62), G = new THREE.Group(), raw = pile(tips, f), H = (x: number, z: number) => foot(raw(x, z))
  const up = (x: number, z: number) => { const h = H(x, z), k = ss(-0.012, 0.03, h); return h + k * (0.85 * A(x, z) + 0.9 * B(x, z) + D(x, z) + 0.016 * (f.at(x * 26, 3, z * 26) - 0.5) + 0.008 * (f.at(x * 70, 4, z * 70) - 0.5)) }
  const damp = (x: number, z: number, y: number) => ss(0.2, 0.46, y + 0.34 * (f.at(x * 4.5, 12, z * 4.5, 3) - 0.5)), zs = [...(near > z0 ? steps(z0, near, 0.022).slice(0, -1) : []), ...steps(near, z1, 0.0094)]
  G.add(s.mesh(crumbly(grid(steps(x0, x1, 0.0094), zs, (x, z) => { const y = up(x, z), w = damp(x, z, y), k = (0.78 + 0.42 * f.at(x * 5, 8, z * 5, 3)) * (0.86 + 0.28 * f.at(x * 60, 9, z * 60)) * (1.12 - 0.5 * w) * (1 + 0.16 * ss(0.05, 0, y)), d = f.at(x * 3, 11, z * 3 + 9, 2) - 0.5; return { p: [x, y, z], t: [x, z], c: [k * (1 + 0.07 * d), k, k * (1 - 0.1 * d)] } }, (x, z) => H(x, z) > -0.0112, true)), o.m))
  const C: { p: V3; k: number }[] = [], S: { p: V3; k: number }[] = [], N = o.crumbs ?? 3600, any = (k: number, far: number): V3 | null => { const x = x0 + k + r() ** 0.85 * (x1 - x0 - 2 * k), z = near - 0.1 + r() * (z1 - near + 0.45), h = raw(x, z); return h > 0 || r() < 0.8 * Math.exp(h * far) ? [x, Math.max(0.001, x > x0 && x < x1 && z > z0 && z < z1 ? up(x, z) : 0), z] : null }
  for (let i = 0; i < 1.5 * N; i++) { const k = spread(r, 0.0024, 0.017, 1.35), p = any(k, 13); if (p && (i < 0.6 * N || raw(p[0], p[2]) < 0.03)) C.push({ p, k }) } for (let i = 0; i < N / 9; i++) { const k = spread(r, 0.0125, 0.05, 2), p = any(k, 45); if (p && (p[1] < 0.2 || r() < 0.55)) C.push({ p, k }) } for (let i = 0; i < N / 6; i++) { const k = spread(r, 0.0034, 0.027, 1.25), p = any(k, 20); if (p) S.push({ p: [p[0], p[1] - 0.25 * k, p[2]], k }) }
  G.add(...clods(s, C, o.earth, sd, 0.32, o.clod), ...grit(s, S, o.tones, sd + 3)); return { g: G, at: up }
}

/** Fines that gather under and between the pieces: rubble, sand and powder in a low bed over `area`, as thick as `h` tells (0: none) */
export function fines(s: Stage, [x0, z0, x1, z1]: Rect, h: (x: number, z: number) => number, tones: string[], o: { n?: number; seed?: number; step?: number } = {}): THREE.Group {
  const sd = o.seed ?? 2, f = field3(sd + 40), r = rng(sd * 37), A = cloddy(f, 0.034, 0.45), B = cloddy(field3(sd + 41), 0.016, 0.6), g = new THREE.Group(), top = (x: number, z: number) => { const k = h(x, z); return k > 0 ? k * (0.5 + 0.9 * f.at(x * 9, 1, z * 9, 3)) + Math.min(1, k * 40) * (0.8 * A(x, z) + 0.8 * B(x, z)) - 0.002 : -0.01 }, st = o.step ?? 0.012
  g.add(s.mesh(crumbly(grid(steps(x0, x1, st), steps(z0, z1, st), (x, z) => { const k = 0.3 + 0.32 * f.at(x * 20, 3, z * 20, 4); return { p: [x, top(x, z), z], t: [x, z], c: [k, k * 0.95, k * 0.87] } }, (x, z) => h(x, z) > 0.006 * Math.max(0, f.at(x * 34, 7, z * 34, 3) - 0.36), true), 0.5), s.mats.surface('plaster', { scale: 0.2, vertexColors: true })))
  const S: { p: V3; k: number }[] = []; for (let i = 0; i < (o.n ?? 900); i++) { const x = x0 + r() * (x1 - x0), z = z0 + r() * (z1 - z0), k = spread(r, 0.0022, 0.02, 1.3); if (h(x, z) > 0) S.push({ p: [x, top(x, z) - 0.3 * k, z], k }) }
  g.add(...grit(s, S, tones, sd)); return g
}
/** Dust of the job settled on a tool: on what faces up most, patchy, over its own paint */
export function settled<O extends THREE.Object3D>(s: Stage, o: O, k = 0.75, seed = 1, dust = '#b3ada1'): O {
  const n = field2(seed + 90), at0 = new THREE.Vector3(), up = new THREE.Vector3(); o.updateMatrixWorld(true)
  o.traverse((q) => {
    const m = q as THREE.Mesh, a = m.material as LitMaterial; if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh || a.name !== 'plain' || a.vertexColors || a.opacity < 1) return
    const g = m.geometry.clone(), P = g.attributes.position, N = g.attributes.normal, t = tone(`#${a.color.getHexString()}`, dust), c = new Float32Array(P.count * 3); for (let i = 0; i < P.count; i++) { at0.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld); up.fromBufferAttribute(N, i).transformDirection(m.matrixWorld); c.set(t(k * Math.min(1, 0.12 + 0.9 * Math.max(0, up.y)) * ss(0.2, 0.62, n(at0.x * 9 + at0.y * 5, at0.z * 9 - at0.y * 4, 3) + 0.12)), i * 3) }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3)); m.geometry = g; const w = s.mats.copy(a); w.vertexColors = true; w.roughness = Math.min(1, a.roughness + 0.2); w.name = 'fresh'; m.material = w
  }); return o
}

// ---- tools and pipe that lie about ---

/** Round-point digging shovel, tip of the blade at 0, handle up along y, hollow side towards +z: worn bright and scoured at the point, earth dried on above */
export function digger(s: Stage, seed = 1): THREE.Group {
  const n = field2(seed + 60), g = new THREE.Group(), LEN = 0.292, W = (v: number) => 0.108 * Math.sin((Math.min(1, v / 0.62) * Math.PI) / 2) ** 0.72 * (1 - 0.06 * ss(0.62, 1, v)), pt = (u: number, v: number): V3 => { const w = W(v) * u, frog = 0.007 * Math.exp(-((u / 0.15) ** 2)) * ss(0.35, 0.95, v); return [w, v * LEN + 0.004 * (n(u * 3, 9, 2) - 0.5) * ss(0.4, 0, v), 0.026 * (w / 0.108) ** 2 * (1.1 - 0.35 * v) + 0.05 * (0.45 - v) ** 2 - 0.004 - frog] }
  const steel = (u: number, v: number): V3 => { const w = ss(0.75, 0.15, v + 0.3 * (n(u * 3, v * 3, 3) - 0.5)), rust = 0.72 + 0.3 * n(u * 9, v * 9, 3), mud = ss(0.5, 0.62, n(u * 4 + 30, v * 5, 4) + 0.16 * (v - 0.4)), a: V3 = [1.05 * w + 0.62 * rust * (1 - w), 1.05 * w + 0.52 * rust * (1 - w), 1.04 * w + 0.45 * rust * (1 - w)], b: V3 = [0.62, 0.5, 0.39]; return a.map((q, i) => q * (1 - mud) + b[i] * mud) as V3 }
  const two = (m: LitMaterial) => { const k = s.mats.copy(m); k.side = THREE.DoubleSide; k.vertexColors = true; return k }, skin = two(s.mats.plain({ color: '#8f8d88', rough: 0.55, metal: 0.45 })), us = steps(-1, 1, 0.055), vs = steps(0.004, 1, 0.034)
  g.add(s.mesh(grid(us, vs, (u, v) => ({ p: pt(u, v), t: [u * 0.1, v * LEN], c: steel(u, v) })), skin))
  // steps for the boot rolled over at the shoulders, and the socket that runs down into the blade
  const roll = ([-1, 1] as const).map((e) => { const L = Array.from({ length: 9 }, (_, i) => e * (0.24 + 0.76 * (i / 8))); return grid(L, Array.from({ length: 9 }, (_, j) => j / 8), (u, t) => { const [x, y, z] = pt(u, 1), a = t * 4.4; return { p: [x, y + 0.0075 * Math.sin(a), z + 0.0075 * (1 - Math.cos(a))], t: [x, t * 0.03], c: [0.62, 0.55, 0.48] } }) })
  const bore = (y: number) => 0.0125 + 0.0075 * ss(0.16, 0.36, y), socket = grid(Array.from({ length: 19 }, (_, i) => (i / 18) * 6.2832), steps(0.17, 0.42, 0.018), (a, y) => { const q = bore(y), k = ss(0.29, 0.19, y); return { p: [Math.cos(a) * q * (1 + 0.6 * k), y, 0.012 + Math.sin(a) * q * (1 - 0.75 * k) - 0.012 * k], t: [a * 0.02, y], c: [0.6, 0.53, 0.46] } }, undefined, true)
  const ash = s.mats.copy(s.mats.surface('pineOld')); ash.vertexColors = true
  g.add(...roll.map((q) => s.mesh(q, skin)), s.mesh(socket, skin), s.mesh(grid(Array.from({ length: 17 }, (_, i) => (i / 16) * 6.2832), steps(0.4, 1.47, 0.045), (a, y) => { const q = 0.0188 - 0.0025 * ss(0.75, 1.1, y) + 0.0025 * ss(1.36, 1.44, y), cap = y > 1.46 ? 0.55 : 1, k = 0.92 - 0.3 * ss(0.45, 0.75, n(a * 0.6, y * 5, 3)) - 0.3 * ss(0.75, 0.42, y) - 0.16 * ss(0.95, 1.3, y); return { p: [Math.cos(a) * q * cap, y, 0.012 + Math.sin(a) * q * cap + 0.006 * Math.sin((y - 0.4) * 2.9)], t: [y, a * 0.018], c: [k, k * 0.95, k * 0.88] } }, undefined, true), ash)); return g
}
/** Length of plastic drain pipe along x, lying on y = 0, cut with a hand saw: open ends with a wall one can see, burrs, the maker's line along it */
export function pvc(s: Stage, r: number, len: number, o: { seed?: number; wall?: number; /** The printed line, turned out of the top */ turn?: number } = {}): THREE.Group {
  const sd = o.seed ?? 1, n = field2(sd + 80), k = rng(sd * 29), t = o.wall ?? (r > 0.035 ? 0.0056 : 0.0044), g = new THREE.Group(), A = Array.from({ length: 41 }, (_, i) => (i / 40) * 6.2832), end = (e: number, a: number) => e * (len / 2 + Math.cos(a + e + sd) * r * 0.035 + 0.0012 * (n(Math.cos(a) * 9 + 20, Math.sin(a) * 9 + e * 5, 2) - 0.5)), at1 = (a: number, x: number, q: number): V3 => [x, r + Math.cos(a) * q, Math.sin(a) * q]
  const dirt = (a: number, x: number): V3 => { const d = 0.5 * ss(0.55, 0.75, n(x * 5 + sd, a * 1.4, 4)) + 0.4 * ss(0.5, 1, -Math.cos(a)) * n(x * 9, a, 3); return [1 - 0.3 * d, 1 - 0.38 * d, 1 - 0.5 * d] }, m = s.mats.copy(s.mats.plain({ color: '#e6e3da', rough: 0.4 })), xs = steps(0, 1, 0.045)
  m.vertexColors = true; m.side = THREE.DoubleSide
  const shell = grid(A, xs, (a, v) => { const x = end(-1, a) * (1 - v) + end(1, a) * v; return { p: at1(a, x, r), t: [x, a * r], c: dirt(a, x) } }), bore = grid(A, [0, 0.06, 0.2, 0.5, 0.8, 0.94, 1], (a, v) => { const x = end(-1, a) * (1 - v) + end(1, a) * v; return { p: at1(a, x, r - t), t: [x, a * r], c: [0.8, 0.79, 0.76] } }, undefined, true)
  const rim = [-1, 1].map((e) => grid(A, [0, 0.5, 1], (a, v) => ({ p: at1(a, end(e, a) + (v === 0.5 ? 0.0004 * e * n(a * 9, e * 3, 1) : 0), r - t * v), t: [a * r, v * t], c: [0.9 + 0.1 * n(a * 8, e, 2), 0.9, 0.86] }), undefined, e < 0))
  const burr = new Soup(); for (let i = 0; i < 26; i++) { const e = i % 2 ? 1 : -1, a = k() * 6.283, q = k() < 0.5 ? r : r - t, l = 0.0015 + 0.005 * k() ** 2, x = end(e, a), p = at1(a, x - 0.0004 * e, q), b = at1(a + 0.05 + 0.09 * k(), x - 0.0004 * e, q); burr.tri(p, b, [x + e * l, p[1] + (k() - 0.5) * 0.004, p[2] + (k() - 0.5) * 0.004]) }
  // what is printed on it, too small to read
  const ink = new Soup(), w = o.turn ?? 0.5, put = (x0: number, x1: number, a0: number, a1: number) => ink.quad(at1(a1, x0, r + 0.0003), at1(a1, x1, r + 0.0003), at1(a0, x1, r + 0.0003), at1(a0, x0, r + 0.0003)); for (let x = -len / 2 + 0.03 + 0.1 * k(); x < len / 2 - 0.06; x += k() < 0.16 ? 0.02 + 0.05 * k() : 0.0034) if (k() < 0.86) { const h = 0.0042 / r, q = k(); put(x, x + 0.0009, w, w + h); if (q < 0.7) put(x, x + 0.0026, w + h * 0.78, w + h); if (q > 0.35) put(x, x + 0.0026, w, w + h * 0.22); if (q > 0.5) put(x + 0.0018, x + 0.0026, w, w + h) }
  g.add(...[shell, bore, ...rim].map((q) => s.mesh(q, m)), s.mesh(burr.geo(), s.mats.plain({ color: '#efece4', rough: 0.6 })), s.mesh(ink.geo(), s.mats.plain({ color: '#3c4a63', rough: 0.7 }))); return g
}

// ---- dirt -------------------------------------------------------------------------------------------

/** Crumbs and grit round what lies there, thick against its foot and thinning out over `reach` metres; a share `top` of it stays lying on the pieces */
export function litter(s: Stage, h: Relief, o: { n: number; reach: number; tones: string[]; keep: Rect; size?: V2; top?: number; seed?: number }): THREE.InstancedMesh[] {
  const r = rng((o.seed ?? 3) * 23), C = [...h.H.keys()], S: { p: V3; k: number }[] = [], [a0, b0] = o.size ?? [0.0014, 0.02], [x0, z0, x1, z1] = o.keep
  for (let i = 0; i < o.n; i++) {
    const c = C[Math.floor(r() * C.length)], Z = ((((c % 8192) + 12288) % 8192) - 4096), x = ((c - Z) / 8192) * h.c, z = Z * h.c, a = r() * 6.283, d = -Math.log(1 - r() * 0.98) * o.reach, k = spread(r, a0, b0, 1.35), y = h.at(x, z)!
    if (r() < (o.top ?? 0.2)) { const e = Math.max(...[-1, 1].flatMap((q) => [h.at(x + q * h.c, z), h.at(x, z + q * h.c)]).map((v) => Math.abs((v ?? 9) - y))); if (e < 0.006 && x > x0 && x < x1 && z > z0 && z < z1) S.push({ p: [x, y - 0.0005, z], k: Math.min(k, 0.006) }); continue }
    const u = x + Math.cos(a) * d, v = z + Math.sin(a) * d, w = h.at(u, v); if (u > x0 && u < x1 && v > z0 && v < z1 && (w === undefined || w < 0.012)) S.push({ p: [u, 0, v], k })
  }
  return grit(s, S, o.tones, o.seed)
}
/** Skin a hair off a vessel, from ring to ring, with the dirt of the job on it. `by`: how much its colour is multiplied at a point, `v` 0 at the first ring and 1 at the last */
export function coat(s: Stage, rings: V3[][], m: LitMaterial, by: (p: V3, v: number) => V3, o: { lift?: number; step?: number; close?: boolean } = {}): THREE.Mesh {
  const n = rings[0].length, k = o.lift ?? 0.0012, st = o.step ?? 0.0135, [A, B] = [rings[0], rings[rings.length - 1]], round = A.reduce((a, p, i) => a + Math.hypot(p[0] - A[(i + 1) % n][0], p[2] - A[(i + 1) % n][2]), 0), nu = Math.round((round * 1.3) / st / n) * n, nv = Math.max(4, Math.round(Math.hypot(B[0][0] - A[0][0], B[0][1] - A[0][1]) / st))
  const P = (u: number, v: number): V3 => { const j = Math.min(rings.length - 2, Math.floor(v * (rings.length - 1))), f = v * (rings.length - 1) - j, i = Math.floor(u * n), e = u * n - i, q = [0, 1, 2].map((c) => { const a = rings[j][i % n][c] * (1 - e) + rings[j][(i + 1) % n][c] * e, b = rings[j + 1][i % n][c] * (1 - e) + rings[j + 1][(i + 1) % n][c] * e; return a * (1 - f) + b * f }), l = Math.hypot(q[0], q[2]) || 1; return [q[0] - (q[0] / l) * k, q[1] + Math.abs(k) * 0.4, q[2] - (q[2] / l) * k] }
  const g = grid(Array.from({ length: nu + 1 }, (_, i) => i / nu), Array.from({ length: nv + 1 }, (_, j) => j / nv), (u, v) => { const p = P(u, v); return { p, t: [u * round, p[1]], c: by(p, v) } }, undefined, k < 0), c = s.mats.copy(m); c.vertexColors = true; c.side = THREE.DoubleSide; return s.mesh(g, c)
}
/** Colour factor that takes `from` towards `to` */
export const tone = (from: string, to: string) => { const a = new THREE.Color(from), b = new THREE.Color(to), k: V3 = [b.r / a.r, b.g / a.g, b.b / a.b]; return (t: number): V3 => k.map((v) => 1 + (v - 1) * t) as V3 }
/** What boots and shovels leave on the slab: x, z, heading, and what kind; `by` is the colour factor where it is strongest */
export interface Mark { x: number; z: number; a: number; kind: 'left' | 'right'; by: V3; k?: number }
/** Steps along a way over the floor, left and right in turn, fainter as the dirt wears off the sole */
export function walk(pts: V2[], by: V3, seed = 1, from = 1, to = 0.2): Mark[] {
  const r = rng(seed * 7), out: Mark[] = [], S: number[] = [0]; pts.forEach((p, i) => { if (i) S.push(S[i - 1] + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1])) }); const L = S[S.length - 1]; let side = 1
  for (let d = 0.1; d < L; d += 0.44 + 0.22 * r()) { const i = Math.max(1, S.findIndex((q) => q >= d)), t = (d - S[i - 1]) / (S[i] - S[i - 1]), a = Math.atan2(pts[i][1] - pts[i - 1][1], pts[i][0] - pts[i - 1][0]), x = pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, z = pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t, w = 0.09 + 0.05 * (r() - 0.5); side = -side; out.push({ x: x - Math.sin(a) * w * side, z: z + Math.cos(a) * w * side, a: a + side * (0.12 + 0.25 * (r() - 0.3)), kind: side > 0 ? 'right' : 'left', by, k: (from + (to - from) * (d / L)) * (0.55 + 0.6 * r()) }) } return out
}
/** The floor once more under every mark, printed over: lugs and heel of the sole, streaks of the shovel. `base`: the colours painted there already */
export function prints(s: Stage, l: Mark[], base: (x: number, z: number) => V3, m: LitMaterial, skip: V2[] = []): THREE.Mesh {
  // no two alike: the weight on heel, ball or outer edge, a sole that turned or slid, larger and smaller feet
  const n = field2(31), gs = l.map((q, i) => { const c = Math.cos(q.a), d = Math.sin(q.a), sg = q.kind === 'left' ? 1 : -1, R = rng(i * 13 + 5), size = 0.94 + 0.14 * R(), lean = (R() - 0.5) * 1.1, tip = (R() - 0.5) * 0.9, slid = R() < 0.4 ? 0.02 + 0.05 * R() : 0, turn = R() < 0.35 ? (R() - 0.5) * 2.6 : 0, worn = R()
    const sole = (u0: number, v0: number, x: number, z: number) => { const u = u0 / size, v = v0 / size, w = u > 0.05 ? 0.051 * Math.sqrt(Math.max(0, 1 - ((u - 0.05) / 0.104) ** 2)) : u > -0.01 ? 0.034 + 0.017 * ss(-0.01, 0.05, u) : u > -0.1 ? 0.034 + 0.004 * ss(-0.05, -0.08, u) : 0.038 * Math.sqrt(Math.max(0, 1 - ((u + 0.1) / 0.054) ** 2)), e = v * sg - (u > 0.02 ? 0.006 : u > -0.055 ? 0.007 : 0), out = Math.min(w - Math.abs(e), 0.152 - Math.abs(u)), lug = u > -0.05 && u < 0.0 ? 0.5 : Math.abs(((u / 0.026 + 0.35 * Math.sign(e) + 40) % 1) - 0.5) > 0.17 || Math.abs(e) > w - 0.012 ? 1 : 0.35 + 0.5 * worn; return ss(-0.004, 0.013, out - 0.012 * (n(x * 40, z * 40 + i, 2) - 0.5)) * lug * Math.max(0, Math.min(1, 0.85 + lean * (u / 0.15) + tip * (e / 0.04))) }
    return grid(steps(-0.2, 0.2, 0.0102), steps(-0.1, 0.1, 0.0102), (u, v) => {
      const x = q.x + u * c - v * d, z = q.z + u * d + v * c, patch = ss(0.36, 0.64, n(x * 11, z * 11 + i, 4)), v1 = v - turn * u * Math.abs(u); let k = sole(u, v1, x, z); if (slid) k = Math.max(k * 0.8, 0.55 * sole(u + slid * 0.5, v1, x, z), 0.35 * sole(u + slid, v1, x, z)); k = Math.min(1, k * (0.42 + 0.9 * patch))
      k *= q.k ?? 1; const b = base(x, z); return { p: [x, 0.0017 + i * 2e-5, z], t: [x, z], c: b.map((v, j) => v * (1 + (q.by[j] - 1) * k)) as V3 }
    }, (u, v) => !(skip.length && inside(skip, q.x + u * c - v * d, q.z + u * d + v * c)), true) })
  // one mesh of them all; `merge` would drop their colours
  const g = new THREE.BufferGeometry(), I: number[] = []; let c = 0; for (const q of gs) { for (const i of q.index!.array) I.push(i + c); c += q.attributes.position.count }
  for (const [k, w] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3]] as const) g.setAttribute(k, new THREE.Float32BufferAttribute(gs.flatMap((q) => Array.from(q.attributes[k].array)), w)); g.setIndex(I); const q = s.mesh(g, m); q.castShadow = false; return q
}

/** Track of the barrow's one wheel along `way`: tread pressed out in what stuck to it, thinner the further it rolled, broken where the floor dips */
export function tyre(s: Stage, way: V2[], by: V3, base: (x: number, z: number) => V3, m: LitMaterial, o: { seed?: number; from?: number; to?: number; w?: number } = {}): THREE.Mesh {
  const c = new THREE.CatmullRomCurve3(way.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal'), L = c.getLength(), n = field2((o.seed ?? 1) + 70), w = o.w ?? 0.092, nu = Math.round(L / 0.0085), P = Array.from({ length: nu + 1 }, (_, i) => ({ p: c.getPointAt(i / nu), t: c.getTangentAt(i / nu) })), [a, b] = [o.from ?? 1, o.to ?? 0.2]
  const g = grid(Array.from({ length: nu + 1 }, (_, i) => i), steps(-w * 0.62, w * 0.62, 0.0068), (i, v) => {
    const { p, t } = P[i], l = (i / nu) * L, x = p.x - t.z * v, z = p.z + t.x * v, e = Math.abs(v) / (w / 2), rib = e < 0.16 ? 1 : ((l + 0.35 * Math.abs(v)) / 0.034 + (v > 0 ? 0.5 : 0)) % 1 < 0.6 ? 1 : 0.22, wheel = 0.55 + 0.45 * n((l % 1.24) * 5, v * 9 + 4, 2), hold = ss(0.34, 0.6, n(x * 7, z * 7 + 30, 4)), k = ss(1.06, 0.94, e + 0.12 * (n(l * 40, v > 0 ? 5 : 1, 2) - 0.5)) * rib * wheel * (0.15 + 0.85 * hold) * (a + (b - a) * (l / L)) * ss(0, 0.05, l) * ss(L, L - 0.08, l), q = base(x, z)
    return { p: [x, 0.0016, z], t: [x, z], c: q.map((s0, j) => s0 * (1 + (by[j] - 1) * k)) as V3 }
  }, undefined, true), q = s.mesh(g, m); q.castShadow = false; return q
}

// ---- bags -------------------------------------------------------------------------------------------

/** Contractor bag stuffed with old insulation and tied, one of five: far too wide a film for its load, so it hangs in folds, and what is above the knot flops over */
export function trashBag(s: Stage, i = 0): THREE.Mesh {
  const U = 60, V = 46, f = 2, b = atob(BAGS[i % BAGS.length]), P = new Int16Array(Uint8Array.from(b, (c) => c.charCodeAt(0)).buffer), n = field3(i + 5), pos: number[] = [], uv: number[] = [], idx: number[] = [], NU = U * f, NV = V * f
  const cr = (t: number, [a, b, c, d]: number[]) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t), at0 = (i: number, j: number, e: number) => P[(Math.max(0, Math.min(V, j)) * U + ((i % U) + U) % U) * 3 + e] / 1e4
  for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) {
    const J = Math.min(V - 1, Math.floor(j / f)), I = Math.floor(i / f), v = j / f - J, u = i / f - I, p = [0, 1, 2].map((e) => cr(v, [-1, 0, 1, 2].map((b) => cr(u, [-1, 0, 1, 2].map((a) => at0(I + a, J + b, e)))))), l = Math.hypot(p[0], p[2]) || 1, c = 0.0055 * (Math.abs(n.at(p[0] * 21, p[1] * 21, p[2] * 21, 2) - 0.5) - 0.12)
    pos.push(p[0] + (p[0] / l) * c, Math.max(0.002, p[1]), p[2] + (p[2] / l) * c); uv.push((i / NU) * 1.62, (j / NV) * 1.16); if (i && j) { const d = j * (NU + 1) + i, a = d - NU - 2; idx.push(a, d - 1, a + 1, a + 1, d - 1, d) }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals()
  const N = g.attributes.normal as THREE.BufferAttribute; for (let j = 0; j <= NV; j++) { const a = j * (NU + 1), b = a + NU, v = new THREE.Vector3(N.getX(a) + N.getX(b), N.getY(a) + N.getY(b), N.getZ(a) + N.getZ(b)).normalize(); N.setXYZ(a, v.x, v.y, v.z); N.setXYZ(b, v.x, v.y, v.z) }
  const film = s.mats.copy(s.mats.plain({ color: '#0f1011', rough: 0.4, side: THREE.DoubleSide })); film.name = 'binBag'; return s.mesh(g, film)
}

// ---- rough-in ---------------------------------------------------------------------------------------

/** Recessed can on its frame, open side down at y = 0: housing, junction box with a knock-out plug, and two bar hangers `span` long along x */
export function canFrame(span: number, shift = 0): Geo {
  const p: Geo[] = [at(cyl(0.079, 0.079, 0.186, 28, 'y', 0.004), 0, 0.097, 0), at(cyl(0.083, 0.083, 0.012, 28), 0, 0.012, 0), at(box(0.295, 0.0012, 0.022, { bevel: 0 }), 0.0225, 0.0165, 0.094), at(box(0.295, 0.0012, 0.022, { bevel: 0 }), 0.0225, 0.0165, -0.094), at(box(0.09, 0.0012, 0.2, { bevel: 0 }), 0.125, 0.0165, 0), at(box(0.03, 0.0012, 0.2, { bevel: 0 }), -0.105, 0.0165, 0), at(box(0.07, 0.06, 0.1, { bevel: 0.002 }), 0.13, 0.047, 0), at(cyl(0.009, 0.009, 0.004, 14, 'x'), 0.166, 0.052, 0.02), at(cyl(0.006, 0.006, 0.05, 10, 'x'), 0.095, 0.12, 0)]
  for (const z of [-0.106, 0.106]) p.push(at(box(span, 0.026, 0.0016, { bevel: 0 }), shift, 0.03, z), at(box(span, 0.0016, 0.008, { bevel: 0 }), shift, 0.043, z), ...[-1, 1].map((q) => at(box(0.0016, 0.045, 0.03, { bevel: 0 }), shift + q * (span / 2 - 0.001), 0.026, z)))
  return merge(p)
}
/** Steel mounting plate for a flat fixture, nailed up under two joists, seen from below at y = 0 */
export function flatPlate(w: number, d: number, hole: [number, number, number]): Geo {
  const sh = new THREE.Shape([[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([a, b]) => new THREE.Vector2(a, b))), c = new THREE.Path(); c.absarc(hole[0], hole[1], hole[2], 0, 6.2832, true); sh.holes.push(c)
  const g = metricUV(new THREE.ExtrudeGeometry(sh, { depth: 0.0012, bevelEnabled: false, curveSegments: 28 }).rotateX(Math.PI / 2), 'x'), rim = metricUV(new THREE.TorusGeometry(hole[2], 0.002, 6, 32).rotateX(Math.PI / 2).translate(hole[0], -0.0008, hole[1])); return merge([g, rim, ...[-1, 1].flatMap((q) => [-1, 1].map((e) => at(cyl(0.004, 0.004, 0.002, 8), q * (w / 2 - 0.02), -0.002, e * d * 0.3)))])
}
/** Bag of glass-wool batts, pressed flat at the factory: a tight printed film with gathered ends, lying along x with its underside at y = 0. `open`: slit along the top with a knife, the batts swelling out through it. */
export function battBag(s: Stage, seed = 1, open?: LitMaterial): THREE.Group {
  const g = new THREE.Group(), n = field2(seed + 60), W = 1.19, H = 0.4, D = 0.43, film = s.mats.plain({ color: '#e9e8e4', rough: 0.17, clearcoat: 0.5 }), band = s.mats.plain({ color: '#1f5673', rough: 0.17, clearcoat: 0.5 }), ink = s.mats.plain({ color: '#f1efe9', rough: 0.25 }), dark = s.mats.plain({ color: '#27465a', rough: 0.25 })
  // round the bag by the angle, corners rounded; six folded batts press through the film
  const skin = (x: number, a: number, k = 0): V3 => { const c = Math.cos(a), q = Math.sin(a), e = (Math.abs(c) ** 6 + Math.abs(q) ** 6) ** (-1 / 6), u = (2 * x) / W, end = Math.sqrt(Math.max(0, 1 - Math.abs(u) ** 9)), z = c * e * D * 0.5, y = q * e * H * 0.5, rib = 0.006 * Math.sin((y / H) * 6 * 6.283) * Math.abs(c * e) ** 3, w = 1 + 0.05 * (n(x * 3 + 4, a * 1.7, 2) - 0.5) + (rib + 0.004 * (n(x * 17, a * 9, 2) - 0.5)) / 0.2, f = (0.35 + 0.65 * end) * w; return [x, Math.max(0.002, H / 2 + y * f + (y > 0 ? k : 0)), z * f + Math.sign(z) * k] }
  // the slit: how far round from the top it gapes at x; the film curls up along it
  const gape = (x: number) => 0.95 * Math.max(0, 1 - Math.abs((x - 0.06) / 0.5) ** 2.6) * (0.8 + 0.4 * n(x * 9 + 20, 3, 2)), off = (x: number, v: number) => Math.abs(v - 1.5708) - gape(x), curl = (x: number, v: number) => (open ? 0.03 * Math.exp(-(Math.max(0, off(x, v)) / 0.16)) * (0.5 + n(x * 14, v < 1.57 ? 2 : 6, 2)) : 0)
  const wrap = (a: number, b: number, m: LitMaterial, k = 0) => g.add(s.mesh(grid(steps(a, b, 0.022), steps(0, 6.2832, open ? 0.05 : 0.11), (x, v) => ({ p: skin(x, v, k + curl(x, v)), t: [x, v * 0.2] }), open && ((x, v) => off(x, v) > 0)), m))
  if (open) g.add(s.mesh(grid(steps(-0.5, 0.6, 0.02), steps(0.35, 2.79, 0.06), (x, v) => { const q = Math.max(0, -off(x, v)) ** 0.7, p = skin(x, v, -0.004); return { p: [p[0], p[1] + q * (0.05 + 0.05 * n(x * 5 + 7, v * 3, 3)) + 0.008 * n(x * 34, v * 12, 2), p[2] * (1 + 0.06 * q)], t: [x, p[2]] } }), open))
  wrap(-W / 2, W / 2, film); wrap(-0.19, 0.27, band, 0.0014)
  // gathered film sealed at both ends
  for (const q of [-1, 1]) g.add(s.mesh(grid(steps(0, 1, 0.12), steps(0, 6.2832, 0.075), (u, a) => { const p = skin((q * W) / 2, a), f = 1 - 0.86 * u; return { p: [p[0] + q * (0.012 * Math.sin(a * 21 + seed) * u * (1 - u) * 4 + 0.03 * u * u), H / 2 + (p[1] - H / 2) * f, p[2] * f], t: [u * 0.2, a * 0.2] } }, undefined, q < 0), film), s.mesh(at(box(0.05, 0.012, 0.08, { bevel: 0.003 }), q * (W / 2 + 0.05), H / 2, 0, 0.3 * q), film))
  // the print stands on the front and on the top of the bag
  const front = (x0: number, y0: number, k: number) => (x: number, y: number): V3 => { const p = skin(x0 + x, Math.atan2(((y0 + y - H / 2) / H) * 1, 0.5), k); return [p[0], y0 + y, p[2]] }, over = (x0: number, z0: number, k: number) => (x: number, y: number): V3 => { const Z = z0 - y, p = skin(x0 + x, Math.atan2(0.5, Z / D), k); return [p[0], p[1], Z] }
  g.add(s.mesh(merge([letters('R-13', 0.0165, front(-0.15, 0.17, 0.0034)), letters('UNFACED BATTS', 0.0048, front(-0.15, 0.1, 0.0034)), ...(open ? [] : [letters('R-13', 0.0165, over(-0.15, 0.03, 0.0034)), letters('UNFACED BATTS', 0.0048, over(-0.15, 0.1, 0.0034))])]), ink), s.mesh(merge([letters('3.5 IN X 15 IN X 93 IN', 0.0034, front(-0.56, 0.24, 0.002)), letters('FOR 2X4 WALLS', 0.0034, front(-0.56, 0.18, 0.002)), letters('125 SQ FT', 0.006, front(0.31, 0.2, 0.002)), ...(open ? [] : [letters('3.5 IN X 15 IN X 93 IN', 0.0034, over(-0.56, -0.02, 0.002)), letters('125 SQ FT', 0.006, over(0.31, -0.02, 0.002))])]), dark)); return g
}
/** Two or three batts out of their bag, brown paper up, one end sprung open. Along x, underside at y = 0. */
export function looseBatts(s: Stage, wool: LitMaterial, paper: LitMaterial, k = 3, seed = 2): THREE.Group {
  const g = new THREE.Group(), n = field2(seed + 80), r = rng(seed), l = 1.18, w = 0.38, ws = [-1, -0.97, -0.6, 0, 0.6, 0.97, 1]
  for (let i = 0; i < k; i++) { const sub = new THREE.Group(), h = (x: number) => 0.078 + 0.012 * n(x * 3, i * 5, 2) + 0.012 * ss(0.3, 0.6, x), wob = (x: number, z: number) => 0.01 * (n(x * 9 + i * 7, z * 9, 2) - 0.5); sub.position.set((r() - 0.5) * 0.12, i * 0.082, (r() - 0.5) * 0.07); sub.rotation.y = (r() - 0.5) * 0.08
    const ring = [[-0.5, 0.02], [-0.51, 0.5], [-0.49, 0.94], [0.49, 0.94], [0.51, 0.5], [0.5, 0.02]] as V2[]; sub.add(s.mesh(grid(steps(-l / 2, l / 2, 0.03), [0, 1, 2, 3, 4, 5], (x, j) => { const [a, b] = ring[j]; return { p: [x, 0.004 + b * h(x) + wob(x, a), a * w + 0.6 * wob(x + 4, j)], t: [x, a * w + b * 0.1] } }, undefined, true), wool), s.mesh(merge([-1, 1].map((q) => at(box(0.012, 0.07, w * 0.98, { bevel: 0.004 }), q * l / 2, 0.042, 0))), wool)); sub.add(s.mesh(grid(steps(-l / 2 - 0.006, l / 2 + 0.006, 0.03), ws, (x, u) => ({ p: [x, 0.0062 + 0.94 * h(x) + wob(x, u * 0.5) + (Math.abs(u) > 0.95 ? -0.006 : 0.0015) + 0.002 * n(x * 30, u * 8, 2), u * (w / 2 + 0.012)], t: [x, u * 0.2] }), undefined, true), paper)); g.add(sub) }
  return g
}
/** Cable lying on a surface with a loop of spare length before it goes into a box */
export const spare = (a: V3, b: V3, drop = 0.09): V3[] => { const m = [(a[0] + b[0]) / 2, Math.min(a[1], b[1]), (a[2] + b[2]) / 2]; return [a, [a[0] * 0.8 + m[0] * 0.2, a[1] - drop * 0.6, a[2] * 0.8 + m[2] * 0.2], [m[0], m[1] - drop, m[2]], [b[0] * 0.8 + m[0] * 0.2, b[1] - drop * 0.5, b[2] * 0.8 + m[2] * 0.2], b] }
/** Sawdust: loose flakes, thick where the saw stood and thinning out softly. Each spot: x, z, spread in x and z, number of flakes */
export function sawdust(s: Stage, spots: [number, number, number, number, number][], seed = 3): THREE.Mesh {
  const S = new Soup(), r = rng(seed * 7), n = field2(seed), T: V3[] = [[1, 0.94, 0.82], [0.9, 0.8, 0.62], [1.08, 1.02, 0.92], [0.8, 0.68, 0.5]]
  for (const [x, z, a, b, k] of spots) for (let i = 0; i < k; i++) {
    const q = 1.05 * Math.sqrt(-Math.log(1 - 0.985 * r())), w = r() * 6.283, X = Math.cos(w) * q * a * 0.5, Z = Math.sin(w) * q * b * 0.5; if (n((x + X) * 5, (z + Z) * 5, 3) < 0.36 + 0.16 * r()) continue
    const l = 0.0011 + 0.0026 * r() ** 2, h = 0.0007 + 0.0016 * r() * Math.exp(-q * q), e = r() * 6.283, c = Math.cos(e) * l, d = Math.sin(e) * l, f = 0.4 + 0.5 * r(), u = (r() - 0.5) * 0.0011, C = T[Math.floor(r() * 4)], P = (p: number, g: number): V3 => [x + X + p * c - g * f * d, h + 0.0006 + p * u, z + Z + p * d + g * f * c]; S.quad(P(-1, -1), P(-1, 1), P(1, 1), P(1, -1), C)
  }
  const m = s.mesh(S.geo(), s.mats.surface('plaster', { color: '#d9bd8c', vertexColors: true })); m.castShadow = false; return m
}
/** Batts without paper out of their bag, still folded over double as they were packed, one on the other: soft all round, thick where they have begun to swell, the fold toward +x. Along x, underside at y = 0. */
export function foldedBatts(s: Stage, wool: LitMaterial, k = 2, seed = 2): THREE.Group {
  const g = new THREE.Group(), n = field2(seed + 80), f = field2(seed + 17), r = rng(seed), l = 1.12, w = 0.381, th = 0.074, R = th * 0.52, L = 2 * l + Math.PI * R, near = [0, 0.0001, 0.006, 0.02]
  const S = [...near, ...steps(0.035, L - 0.035, 0.02), ...near.map((q) => L - q).reverse()], V = Array.from({ length: 41 }, (_, i) => (i / 40) * 6.2832)
  for (let i = 0; i < k; i++) {
    const o = i * 9.7, line = (q: number): [number, number, number] => (q < l ? [q - l / 2, 0, 0] : q > L - l ? [L - q - l / 2, 2 * R, Math.PI] : [l / 2 + R * Math.sin((q - l) / R), R - R * Math.cos((q - l) / R), (q - l) / R])
    const m = s.mesh(grid(V, S, (a, q) => {
      const [x, y, t] = line(q), e = Math.min(q, L - q), end = e < 0.00005 ? 0 : 0.9 + 0.1 * ss(0, 0.03, e), c = Math.cos(a), d = Math.sin(a), sx = Math.sign(c) * Math.abs(c) ** 0.3, sy = Math.sign(d) * Math.abs(d) ** 0.4
      const out = 0.016 * (n(q * 4 + o, sx * 2 + sy * 3 + 5, 3) - 0.5) + 0.007 * (f(q * 26 + o, a * 5, 2) - 0.5) + 0.006 * (f(q * 70, a * 13 + o, 2) - 0.5), loft = 1 + 0.16 * (n(q * 1.6 + o + 30, 2, 2) - 0.4), N = end * sy * (th / 2) * loft + (end ? d * out : 0), Z = end * sx * (w / 2) * (1 - 0.03 * n(q * 7, c > 0 ? 3 : 8, 2)) + (end ? c * out : 0), ragged = end && e < 0.04 ? 0.02 * (n(Z * 22 + o, N * 20 + (q < l ? 0 : 40), 2) - 0.5) * (1 - e / 0.04) : 0
      return { p: [x - Math.sin(t) * N + ragged, Math.max(-th / 2 + 0.001, y + Math.cos(t) * N), Z], t: [q, a * 0.13] }
    }, undefined, true), wool); m.position.set((r() - 0.5) * 0.1, th / 2 + i * (4 * R - 0.004), (r() - 0.5) * 0.05); m.rotation.y = (r() - 0.5) * 0.09; g.add(m)
  }
  return g
}
