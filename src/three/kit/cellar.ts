import * as THREE from 'three'
import type { FieldItem, Stage } from '../engine/stage'
import type { LitMaterial } from '../engine/materials'
import { at, box, cyl, merge, metricUV, pipe, rng, type V3 } from './geo'
import type { Parts } from './furniture'
import { crushed, field2, inside } from './basement'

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
  /** Broken stone: edges stay sharp, but the little faces of one break run into each other */
  crisp(own = 0.8): Geo {
    const g = this.geo(), N = g.attributes.normal as THREE.BufferAttribute, sum = new Map<string, V3>(), key = (i: number) => `${Math.round(this.pos[i * 3] * 2e4)},${Math.round(this.pos[i * 3 + 1] * 2e4)},${Math.round(this.pos[i * 3 + 2] * 2e4)}`
    for (let i = 0; i < N.count; i++) { const q = key(i), a = sum.get(q); if (a) { a[0] += N.getX(i); a[1] += N.getY(i); a[2] += N.getZ(i) } else sum.set(q, [N.getX(i), N.getY(i), N.getZ(i)]) }
    for (let i = 0; i < N.count; i++) { const a = sum.get(key(i))!, l = Math.hypot(...a) || 1, v = new THREE.Vector3(N.getX(i) * own + (a[0] / l) * (1 - own), N.getY(i) * own + (a[1] / l) * (1 - own), N.getZ(i) * own + (a[2] / l) * (1 - own)).normalize(); N.setXYZ(i, v.x, v.y, v.z) } return g
  }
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

/** Uneven ground made of flat little faces with creases between them, the way stone parts; about -0.5..0.5 */
const facets = (seed: number) => { const h = (i: number, j: number) => { const q = Math.sin(i * 127.1 + j * 311.7 + seed * 7.13) * 43758.5453; return q - Math.floor(q) - 0.5 }; return (u: number, v: number) => { const x = u * 0.94 + v * 0.34, y = v * 0.94 - u * 0.34, i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j; return a + b < 1 ? h(i, j) + (h(i + 1, j) - h(i, j)) * a + (h(i, j + 1) - h(i, j)) * b : h(i + 1, j + 1) + (h(i, j + 1) - h(i + 1, j + 1)) * (1 - a) + (h(i + 1, j) - h(i + 1, j + 1)) * (1 - b) } }
/** One broken piece: the outline it rests on, its height, and how to lay its triangles down */
interface Lump { E: V2[]; t: number; lay(top: Soup, side: Soup, M: THREE.Matrix4, flip: boolean): void }
/**
 * Piece of the slab as the hammer leaves it. The breaks around a point cut it out, so no two have the same outline: long, three-cornered, stubby.
 * Every break leans its own way and bulges or hollows; the rim is chipped; a `sawn` one kept the clean top third of a saw cut; `wedge`: thins out to one side.
 */
function plate(r: () => number, R: number, t: number, sawn: boolean, wedge: number): Lump {
  const n = field2(Math.floor(r() * 9999)), f = facets(Math.floor(r() * 9999)), k = 5 + Math.floor(r() * 4), off = r() * 6.283, asp = 0.42 + 0.58 * r(); let C: V2[] = [[-9, -9], [9, -9], [9, 9], [-9, 9]], tag = [-1, -1, -1, -1]
  for (let c = 0; c < k; c++) {
    const a = off + ((c + (r() - 0.5) * 0.85) / k) * 6.283, x = Math.cos(a), z = Math.sin(a), d = Math.hypot(x, z * asp) * (0.58 + 0.42 * r()), D = C.map((q) => q[0] * x + q[1] * z - d), o: V2[] = [], q: number[] = []
    C.forEach((A, i) => { const m = (i + 1) % C.length, B = C[m], u = D[i] / (D[i] - D[m]), X: V2 = [A[0] + (B[0] - A[0]) * u, A[1] + (B[1] - A[1]) * u]; if (D[i] <= 0) { o.push(A); q.push(tag[i]); if (D[m] > 0) { o.push(X); q.push(c) } } else if (D[m] <= 0) { o.push(X); q.push(tag[i]) } }); C = o; tag = q
  }
  const cx = C.reduce((a, q) => a + q[0], 0) / C.length, cz = C.reduce((a, q) => a + q[1], 0) / C.length, big = R / Math.max(...C.map((q) => Math.hypot(q[0] - cx, q[1] - cz))); C = C.map((q) => [(q[0] - cx) * big, (q[1] - cz) * big])
  const len = C.map((q, i) => { const e = C[(i + 1) % C.length]; return Math.hypot(e[0] - q[0], e[1] - q[1]) }), saw = sawn ? len.indexOf(Math.max(...len)) : -1, lean = C.map((_, i) => (i === saw ? 0 : -0.32 + 0.9 * r())), bow = C.map((_, i) => (i === saw ? 0 : (r() - 0.42) * 0.26 * t)), st = Math.max(0.0085, Math.min(0.0145, R * 0.075))
  // walk round the outline: a break wanders and steps, a saw cut does not
  const E: V2[] = [], at0: { s: number; lean: number; bow: number; saw: boolean }[] = []; let s0 = 0
  C.forEach((A, i) => {
    const B = C[(i + 1) % C.length], l = len[i], m = Math.max(2, Math.round(l / st)), N: V2 = [(B[1] - A[1]) / l, -(B[0] - A[0]) / l], p = (i + C.length - 1) % C.length, q = (i + 1) % C.length, mix = (v: number[], u: number) => v[i] + (u < 0.25 ? (v[p] - v[i]) * 0.5 * ss(0.25, 0, u) : (v[q] - v[i]) * 0.5 * ss(0.75, 1, u))
    for (let j = 0; j < m; j++) { const u = j / m, w = Math.sin(u * Math.PI), d = i === saw ? 0 : w * l * 0.34 * (n(u * 2.2 + i * 9, 1.5, 1) - 0.5) + Math.min(1, w * 3) * (0.022 * f((s0 + u * l) * 21, 8.5) + 0.009 * f((s0 + u * l) * 62, 4.5)) * Math.min(1, R / 0.1); E.push([A[0] + (B[0] - A[0]) * u + N[0] * d, A[1] + (B[1] - A[1]) * u + N[1] * d]); at0.push({ s: s0 + u * l, lean: mix(lean, u), bow: mix(bow, u), saw: i === saw }) } s0 += l
  })
  const m = E.length, wa = r() * 6.283, thick = E.map(([x, z]) => t * (1 - wedge * (0.5 + (0.5 * (x * Math.cos(wa) + z * Math.sin(wa))) / R))), rows = Math.max(4, Math.round(t / 0.0105)), rough = Math.min(1, t / 0.05), tone = 0.9 + 0.2 * r(), soil = 0.35 + 0.65 * r()
  const out = E.map((_, i): V2 => { const a = E[(i + m - 2) % m], b = E[(i + 2) % m], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l] })
  const chip = at0.map((e, i) => (e.saw ? 0.35 : 1) * Math.max(0, f(e.s * 17, 31.5 + 0 * i) - 0.12) * 0.07 + 0.0005), P: V3[][] = [E.map(([x, z], i) => [x - out[i][0] * chip[i], 0, z - out[i][1] * chip[i]])], K: V3[][] = [E.map(() => [tone, tone, tone * 0.985])]
  for (let j = 1; j <= rows; j++) {
    const line: V3[] = [], hue: V3[] = []
    E.forEach(([x, z], i) => {
      const e = at0[i], h = thick[i], first = Math.min(h * 0.4, 0.002 + chip[i] * 0.62), y = first + ((h - first) * (j - 1)) / (rows - 1), cut = e.saw && y < 0.035, u = y / t
      const d = cut ? 0 : e.lean * (e.saw ? y - 0.035 : y) + e.bow * Math.sin(Math.min(1, u) * Math.PI) + (rough * (0.026 * f(e.s * 20 + 3, y * 24 + 11) + 0.011 * f(e.s * 52, y * 56 + 40) + 0.004 * (n(e.s * 140, y * 140 + 40, 2) - 0.5)) + (e.saw ? 0.006 : 0)) * Math.min(1, y / 0.012)
      const v = tone * (0.8 + 0.4 * n(e.s * 19 + 70, y * 22, 3)) * (cut ? 1.1 : 1), b = soil * ss(0.62, 1, y / h) * (0.5 + 0.8 * n(e.s * 12, 90.5, 2)); line.push([x + out[i][0] * d, -y + (j > 1 && j < rows && !cut ? 0.006 * (n(e.s * 60, y * 70 + 7, 2) - 0.5) : 0), z + out[i][1] * d]); hue.push([v * (1 - 0.16 * b), v * (1 - 0.28 * b), v * (1 - 0.42 * b)])
    }); P.push(line); K.push(hue)
  }
  const inner = (q: number): V3[] => E.map(([x, z], i) => [x * q, -thick[i] + 0.016 * (f(x * q * 24 + 50, z * q * 24 + 50) - 0.1) * rough, z * q]), low = [0.84, 0.67, 0.5, 0.34, 0.17].map(inner), core: V3 = [0, -t * (1 - wedge * 0.5) - 0.002, 0], caked = 0.25 + 0.75 * r(), earth = (x: number, z: number): V3 => { const q = ss(0.62 - 0.42 * caked, 0.8 - 0.42 * caked, n(x * 13 + 5, z * 13 + 5, 3)), v = tone * (0.7 + 0.34 * n(x * 45, z * 45 + 9, 2)); return [v * (1 - 0.26 * q), v * (1 - 0.43 * q), v * (1 - 0.58 * q)] }, at1 = (j: number, i: number) => { const q = [1, 0.84, 0.67, 0.5, 0.34, 0.17][j]; return earth(E[i][0] * q, E[i][1] * q) }
  const worn = (x: number, z: number): V3 => { const v = 0.74 + 0.36 * n(x * 11 + 20, z * 11 + 20, 3); return [v, v * 0.99, v * 0.96] }, ring = E.map(([x, z]): V3 => [x * 0.6, 0.0007 * (n(x * 16, z * 16, 1) - 0.5), z * 0.6])
  return { E, t, lay(top, side, M, flip) {
    const w = new THREE.Vector3(), put = (p: V3): V3 => { w.set(p[0], flip ? -p[1] : p[1] + t, flip ? -p[2] : p[2]).applyMatrix4(M); return [w.x, w.y, w.z] }, G = P.map((q) => q.map(put)), A = ring.map(put), U = [G[rows], ...low.map((q) => q.map(put))], mid = put([0, 0, 0]), c0 = put(core)
    for (let i = 0; i < m; i++) {
      const e = (i + 1) % m, a = worn(P[0][i][0], P[0][i][2]), b = worn(P[0][e][0], P[0][e][2]), c = worn(ring[i][0], ring[i][2]), d = worn(ring[e][0], ring[e][2])
      top.tri(mid, A[e], A[i], worn(0, 0), d, c); top.tri(A[i], A[e], G[0][e], c, d, b); top.tri(A[i], G[0][e], G[0][i], c, b, a)
      for (let j = 0; j < rows; j++) { side.tri(G[j][i], G[j][e], G[j + 1][e], K[j][i], K[j][e], K[j + 1][e]); side.tri(G[j][i], G[j + 1][e], G[j + 1][i], K[j][i], K[j + 1][e], K[j + 1][i]) }
      for (let j = 1; j < U.length; j++) { side.tri(U[j][i], U[j - 1][i], U[j - 1][e], at1(j, i), at1(j - 1, i), at1(j - 1, e)); side.tri(U[j][i], U[j - 1][e], U[j][e], at1(j, i), at1(j - 1, e), at1(j, e)) } side.tri(c0, U[5][i], U[5][e], earth(0, 0), at1(5, i), at1(5, e))
    }
  } }
}
/** Bit that flew off under the hammer: a splinter of mortar and stone bounded by a handful of breaks, no two alike */
function shard(r: () => number, R: number): Lump {
  const n = field2(Math.floor(r() * 9999)), g = new THREE.IcosahedronGeometry(1, R > 0.05 ? 5 : R > 0.028 ? 3 : R > 0.016 ? 2 : 1), p = g.attributes.position, F = Array.from({ length: 11 + Math.floor(r() * 7) }, () => { const z = r() * 2 - 1, a = r() * 6.283, q = Math.sqrt(1 - z * z); return [Math.cos(a) * q, z, Math.sin(a) * q, 0.36 + 0.5 * r()] })
  const size: V3 = [R, R * (0.26 + 0.42 * r()), R * (0.5 + 0.45 * r())], tone = 0.8 + 0.34 * r(), warm = r() < 0.3 ? 0.9 : 0.985, Q: V3[] = []
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), l = Math.hypot(x, y, z), d = [x / l, y / l, z / l]; let q = 1; for (const [a, b, c, h] of F) { const e = a * d[0] + b * d[1] + c * d[2]; if (e > 0.05) q = Math.min(q, h / e) } q *= 0.96 + 0.08 * n(d[0] * 4 + d[1] * 3 + 9, d[2] * 4 - d[1] + 9, 3); Q.push([d[0] * q * size[0], d[1] * q * size[1], d[2] * q * size[2]]) }
  const lo = Math.min(...Q.map((q) => q[1])), hi = Math.max(...Q.map((q) => q[1])), E = Array.from({ length: 10 }, (_, i): V2 => { const a = (i / 10) * 6.283; let e = 0; for (const q of Q) e = Math.max(e, q[0] * Math.cos(a) + q[2] * Math.sin(a)); return [Math.cos(a) * e * 0.8, Math.sin(a) * e * 0.8] })
  return { E, t: hi - lo, lay(_, side, M, flip) { const w = new THREE.Vector3(), put = (q: V3): V3 => { w.set(q[0], flip ? hi - q[1] : q[1] - lo, flip ? -q[2] : q[2]).applyMatrix4(M); return [w.x, w.y, w.z] }; for (let i = 0; i < Q.length; i += 3) { const v = [0, 1, 2].map((e): V3 => { const c = tone * (0.84 + 0.34 * n(Q[i + e][0] * 40 + 30, (Q[i + e][1] + Q[i + e][2]) * 40 + 30, 2)); return [c, c * (0.5 + 0.5 * warm), c * warm] }); side.tri(put(Q[i]), put(Q[i + 1]), put(Q[i + 2]), v[0], v[1], v[2]) } } }
}
export interface RubbleOptions { r: V2; n: number; seed?: number; /** Pieces after which the pile is cut into a part of its own */ parts?: number[]; /** Reach of the pieces from their middle, smallest and biggest; there are many small ones and few big ones */ size?: V2; t?: number; /** Splinters that fall into the gaps between them, for every piece */ fill?: number; fines?: number; /** Nothing beyond these: x0, z0, x1, z1 */ keep?: Rect; /** Pieces that would stand higher than this are left out */ lid?: number; top: LitMaterial; side: LitMaterial; tones: string[] }
/** Broken slab thrown on a pile: a few plates, more fist-sized lumps, many splinters. Each piece slides to a low spot and comes to rest on what is already there, touching it and leaning the way that brings it down furthest. One group per part, small stuff in the last. */
export function rubble(s: Stage, o: RubbleOptions): THREE.Group[] {
  const r = rng((o.seed ?? 1) * 31), [rx, rz] = o.r, T = o.t ?? 0.095, [sa, sb] = o.size ?? [0.05, 0.22], cell = Math.max(0.014, Math.min(0.02, sa * 0.3)), W = Math.ceil((rx * 5 + 1) / cell), D = Math.ceil((rz * 5 + 1) / cell), H = new Float32Array(W * D), ix = (x: number) => Math.max(0, Math.min(W - 1, Math.round(x / cell + W / 2))), iz = (z: number) => Math.max(0, Math.min(D - 1, Math.round(z / cell + D / 2))), gauss = () => (r() + r() + r() - 1.5) * 1.15, K = o.keep ?? [-9, -9, 9, 9]
  const fill = o.fill ?? 0, N = Math.round(o.n * (1 + fill)), after = (q: number) => Math.round(q * (1 + fill)), cuts = [...(o.parts ?? []).map(after), N], out: THREE.Group[] = [], slopes: V2[] = [[0, 0]]; for (const g of [0.08, 0.18, 0.3, 0.42, 0.55, 0.7, 0.9, 1.15]) for (let a = 0; a < 16; a++) slopes.push([g * Math.cos((a / 16) * 6.2832), g * Math.sin((a / 16) * 6.2832)]); let top = new Soup(), side = new Soup()
  let first = 0
  for (let i = 0; i < N; i++) {
    // big and small as they come, then the splinters of that part
    const part = cuts.find((c) => i < c)!, bits = i - first >= (part - first) / (1 + fill), R = bits ? 0.012 + 0.034 * r() ** 1.8 : sa * (1 - r() * (1 - (sa / sb) ** 0.9)) ** (-1 / 0.9), whole = R > 0.095, L = !bits && (whole || (R > 0.05 && r() < 0.6)) ? plate(r, R, whole ? T * (0.92 + 0.16 * r()) : Math.min(T, R * (0.55 + 0.6 * r())), whole ? r() < 0.4 : r() < 0.15, whole ? (r() < 0.35 ? 0.45 * r() : 0.12 * r()) : 0.3 + 0.4 * r()) : shard(r, R), { E, t } = L, inner: V2[] = []; if (i + 1 === part) first = part
    for (let a = -R * 1.1; a <= R * 1.1; a += cell) for (let b = -R * 1.1; b <= R * 1.1; b += cell) if (inside(E, a, b)) inner.push([a, b])
    let best = { y: 9, x: 0, z: 0, g: slopes[0], h: 9 }; for (let k = 0; k < (bits ? 7 : 9); k++) {
      const x = Math.max(K[0] + R, Math.min(K[2] - R, gauss() * rx)), z = Math.max(K[1] + R, Math.min(K[3] - R, gauss() * rz)), h = (inner.length ? inner : ([[0, 0]] as V2[])).map(([a, b]) => H[iz(z + b) * W + ix(x + a)]), flat = h.every((v) => v < 0.004)
      for (const g of flat ? slopes.slice(0, 1) : slopes) { let y = 0; if (!inner.length) y = h[0]; for (let q = 0; q < inner.length; q++) y = Math.max(y, h[q] - g[0] * inner[q][0] - g[1] * inner[q][1]); for (const [a, b] of E) y = Math.max(y, -g[0] * a - g[1] * b); const cost = y + 0.03 * Math.hypot(...g) + 0.05 * Math.hypot(x / rx, z / rz) ** 2; if (cost < best.h) best = { y, x, z, g, h: cost } }
    }
    if (best.y + t < (o.lid ?? 9)) { const { x, z, g: [gx, gz] } = best, y = best.y - (best.y > 0.01 ? 0.004 : 0), N = new THREE.Vector3(-gx, 1, -gz).normalize(), Q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), N)
    L.lay(top, side, new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), Q, new THREE.Vector3(1, 1, 1)), r() < (whole ? 0.38 : 0.5))
    const up = t / N.y; for (const [a, b] of inner) { const X = x + a - gx * t * N.y, Z = z + b - gz * t * N.y, j = iz(Z) * W + ix(X); H[j] = Math.max(H[j], y + gx * (a - gx * t * N.y) + gz * (b - gz * t * N.y) + up) } }
    if (cuts.includes(i + 1)) { const G = new THREE.Group(); if (top.pos.length) G.add(s.mesh(top.geo(), o.top)); G.add(s.mesh(side.crisp(), o.side)); out.push(G); top = new Soup(); side = new Soup() }
  }
  // crumbs and grit on the floor round the pile, a few lying on the pieces
  const f: V3[] = []; for (let i = 0; i < (o.fines ?? 500); i++) { const a = r() * 6.283, q = 0.3 + 2.1 * r() ** 1.4, x = Math.cos(a) * rx * q, z = Math.sin(a) * rz * q; if (x < K[0] || x > K[2] || z < K[1] || z > K[3]) continue; const h = H[iz(z) * W + ix(x)]; if (h < 0.004) f.push([x, -0.001, z]); else if (r() < 0.12 && [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([u, v]) => Math.abs(H[iz(z + v * cell * 1.5) * W + ix(x + u * cell * 1.5)] - h) < 0.02)) f.push([x, h - 0.006, z]) }
  if (f.length) out[out.length - 1].add(...crushed(s, f, o.tones, [0.0025, 0.017], (o.seed ?? 1) + 2)); return out
}

/** Points along a closed outline with the way inwards at each: moved by that, they stay parallel round the corners */
function loop(o: V2[], step: number): { p: V2; m: V2; s: number }[] {
  const area = o.reduce((a, q, i) => { const b = o[(i + 1) % o.length]; return a + q[0] * b[1] - b[0] * q[1] }, 0), sg = area > 0 ? 1 : -1, N = o.map((q, i): V2 => { const b = o[(i + 1) % o.length], l = Math.hypot(b[0] - q[0], b[1] - q[1]); return [(-sg * (b[1] - q[1])) / l, (sg * (b[0] - q[0])) / l] }), mit = o.map((_, i): V2 => { const a = N[(i + o.length - 1) % o.length], b = N[i], k = 1 + a[0] * b[0] + a[1] * b[1]; return [(a[0] + b[0]) / k, (a[1] + b[1]) / k] }), out: { p: V2; m: V2; s: number }[] = []; let s = 0
  o.forEach((q, i) => { const e = (i + 1) % o.length, b = o[e], l = Math.hypot(b[0] - q[0], b[1] - q[1]), k = Math.max(1, Math.round(l / step)); for (let j = 0; j < k; j++) { const t = j / k; out.push({ p: [q[0] + (b[0] - q[0]) * t, q[1] + (b[1] - q[1]) * t], m: [mit[i][0] * (1 - t) + mit[e][0] * t, mit[i][1] * (1 - t) + mit[e][1] * t], s: s + l * t }) } s += l }); return out
}
export interface TrenchOptions { depth?: number; slab?: number; seed?: number; clay: LitMaterial; stone: LitMaterial; saw: LitMaterial; broken: LitMaterial; film: LitMaterial; tones: string[] }
/** Hand-dug drain trench seen in its layers: sawn edge, broken concrete, the gravel under it with the torn sheet, then clay falling back at a slope */
export function trench(s: Stage, o: V2[], q: TrenchOptions): THREE.Group {
  const g = new THREE.Group(), sd = q.seed ?? 3, n = field2(sd), r = rng(sd * 17), D = q.depth ?? 0.37, t = q.slab ?? 0.1, L = loop(o, 0.022), two = (m: LitMaterial) => { const c = s.mats.copy(m); c.side = THREE.DoubleSide; return c }
  const wall = (rows: { y: number; d: (s: number, i: number) => number }[], c: (row: number) => number) => { const S = new Soup(), P = rows.map((w, j) => L.map((e, i): V3 => { const d = w.d(e.s, i); return [e.p[0] + e.m[0] * d, w.y + (j && j < rows.length - 1 ? 0.012 * (n(e.s * 19, j * 3 + 2, 2) - 0.5) : 0), e.p[1] + e.m[1] * d] })); for (let j = 1; j < rows.length; j++) for (let i = 0; i < L.length; i++) { const m = (i + 1) % L.length, k = c(j) * (0.88 + 0.26 * r()), K: V3 = [k, k, k]; S.quad(P[j - 1][i], P[j - 1][m], P[j][m], P[j][i], K) } return S.geo() }
  const rough = (a: number, f: number, y: number) => (e: number) => a * (n(e * f, y, 3) - 0.5), b1 = rough(0.034, 13, 1), b2 = rough(0.05, 9, 5), b3 = rough(0.05, 8, 9), c1 = rough(0.05, 4, 13), c2 = rough(0.09, 3, 17), c3 = rough(0.1, 2.6, 21)
  g.add(s.mesh(wall([{ y: 0.001, d: () => 0 }, { y: -0.034, d: () => 0.0006 }], () => 1), two(q.saw)))
  g.add(s.mesh(wall([{ y: -0.034, d: () => 0.0006 }, { y: -0.041, d: (e) => 0.004 + 0.3 * b1(e) }, { y: -0.056, d: (e) => 0.004 + b1(e) }, { y: -0.077, d: (e) => 0.002 + b2(e) }, { y: -t, d: (e) => -0.004 + b3(e) }, { y: -t - 0.003, d: () => -0.05 }], (j) => (j > 4 ? 0.5 : 1)), two(q.broken)))
  g.add(s.mesh(wall([{ y: -t + 0.004, d: () => -0.045 }, { y: -t - 0.03, d: (e) => -0.016 + 0.4 * c1(e) }, { y: -t - 0.062, d: (e) => 0.004 + 0.6 * c1(e) }, { y: -t - 0.1, d: (e) => 0.024 + 0.7 * c1(e) }], () => 1), two(q.stone)))
  const cl = [0.02, 0.034, 0.052, 0.07, 0.1], ys = [-t - 0.088, -t - 0.12, -t - (D - t) * 0.62, -t - (D - t) * 0.82, -D - 0.03]; g.add(s.mesh(wall(ys.map((y, j) => ({ y, d: (e: number) => cl[j] + (j < 1 ? 0.6 * c1(e) : j < 3 ? c2(e) : c3(e)) })), () => 1), two(q.clay)))
  // stones standing out of the gravel layer, and a rag of the plastic that lay under the slab
  const st: V3[] = []; for (const e of L) for (let k = 0; k < 3; k++) { const y = -t - 0.012 - 0.085 * r(), d = -0.012 + 0.34 * (-t - y) + 0.6 * c1(e.s) + 0.004 * r(); st.push([e.p[0] + e.m[0] * d + (r() - 0.5) * 0.02, y - 0.006, e.p[1] + e.m[1] * d + (r() - 0.5) * 0.02]) } g.add(...crushed(s, st, q.tones, [0.007, 0.0165], sd + 1))
  const F = new Soup(), rag = L.map((e) => { const l = 0.12 * Math.max(0, n(e.s * 2.1, 31, 3) - 0.46) + 0.012 * n(e.s * 30, 37, 2); return [-0.03, 0.01 + l * 0.5, 0.014 + l].map((d, j): V3 => [e.p[0] + e.m[0] * d, -t - 0.004 - (j ? 0.35 * d * j : 0) - 0.006 * n(e.s * 22, 40 + j, 2), e.p[1] + e.m[1] * d]) }); for (let j = 1; j < 3; j++) for (let i = 0; i < L.length; i++) { const m = (i + 1) % L.length; if (n(L[i].s * 1.3, 50, 2) < 0.4) continue; F.quad(rag[i][j - 1], rag[m][j - 1], rag[m][j], rag[i][j]) } const f = s.mesh(F.geo(true), q.film); f.castShadow = false; g.add(f)
  // the bottom, trodden and shovelled, runs in under the sloping sides; clods lie along their foot
  const xs = o.map((p) => p[0]), zs = o.map((p) => p[1]), B: Rect = [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)], h = (x: number, z: number) => -D + 0.05 * (n(x * 3.4 + 60, z * 3.4, 3) - 0.5) + 0.022 * (n(x * 15, z * 15 + 60, 2) - 0.5); g.add(s.mesh(grid(steps(B[0], B[2], 0.026), steps(B[1], B[3], 0.026), (x, z) => { const k = 0.8 + 0.4 * n(x * 5 + 7, z * 5, 3); return { p: [x, h(x, z), z], t: [x, z], c: [k, k, k] } }, (x, z) => inside(o, x, z), true), two(q.clay)))
  const cd: FieldItem[] = []; for (let i = 0; i < 520; i++) { const e = L[Math.floor(r() * L.length)], d = 0.07 + 0.13 * r() ** 1.6, x = e.p[0] + e.m[0] * d, z = e.p[1] + e.m[1] * d, k = 0.006 + 0.026 * r() ** 2.6; if (inside(o, x, z)) cd.push({ p: [x, h(x, z) + k * 0.4, z], r: [r() * 6, r() * 6, r() * 6], s: [k * 1.2, k * 0.8, k] }) } s.field(clod(), two(q.clay), cd, { uvJitter: [1, 1] }, g)
  return g
}
/** Lump of earth with broken faces */
export const clod = (): Geo => { const g = new THREE.IcosahedronGeometry(1, 1).toNonIndexed(), p = g.attributes.position as THREE.BufferAttribute, n = field2(12); for (let i = 0; i < p.count; i++) { const k = 0.7 + 0.6 * n(p.getX(i) * 1.7 + 5, p.getY(i) * 1.7 + p.getZ(i) * 1.3 + 5, 2); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k) } g.computeVertexNormals(); const c = metricUV(g); c.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(p.count * 3).fill(1), 3)); return c }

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
/** Bag of glass-wool batts, pressed flat at the factory: a tight printed film with gathered ends, lying along x with its underside at y = 0 */
export function battBag(s: Stage, seed = 1): THREE.Group {
  const g = new THREE.Group(), n = field2(seed + 60), W = 1.19, H = 0.4, D = 0.43, film = s.mats.plain({ color: '#e9e8e4', rough: 0.17, clearcoat: 0.5 }), band = s.mats.plain({ color: '#1f5673', rough: 0.17, clearcoat: 0.5 }), ink = s.mats.plain({ color: '#f1efe9', rough: 0.25 }), dark = s.mats.plain({ color: '#27465a', rough: 0.25 })
  // round the bag by the angle, corners rounded; six folded batts press through the film
  const skin = (x: number, a: number, k = 0): V3 => { const c = Math.cos(a), q = Math.sin(a), e = (Math.abs(c) ** 6 + Math.abs(q) ** 6) ** (-1 / 6), u = (2 * x) / W, end = Math.sqrt(Math.max(0, 1 - Math.abs(u) ** 9)), z = c * e * D * 0.5, y = q * e * H * 0.5, rib = 0.006 * Math.sin((y / H) * 6 * 6.283) * Math.abs(c * e) ** 3, w = 1 + 0.05 * (n(x * 3 + 4, a * 1.7, 2) - 0.5) + (rib + 0.004 * (n(x * 17, a * 9, 2) - 0.5)) / 0.2, f = (0.35 + 0.65 * end) * w; return [x, Math.max(0.002, H / 2 + y * f + (y > 0 ? k : 0)), z * f + Math.sign(z) * k] }
  const wrap = (a: number, b: number, m: LitMaterial, k = 0) => g.add(s.mesh(grid(steps(a, b, 0.022), steps(0, 6.2832, 0.11), (x, v) => ({ p: skin(x, v, k), t: [x, v * 0.2] })), m))
  wrap(-W / 2, W / 2, film); wrap(-0.19, 0.27, band, 0.0014)
  // gathered film sealed at both ends
  for (const q of [-1, 1]) g.add(s.mesh(grid(steps(0, 1, 0.12), steps(0, 6.2832, 0.075), (u, a) => { const p = skin((q * W) / 2, a), f = 1 - 0.86 * u; return { p: [p[0] + q * (0.012 * Math.sin(a * 21 + seed) * u * (1 - u) * 4 + 0.03 * u * u), H / 2 + (p[1] - H / 2) * f, p[2] * f], t: [u * 0.2, a * 0.2] } }, undefined, q < 0), film), s.mesh(at(box(0.05, 0.012, 0.08, { bevel: 0.003 }), q * (W / 2 + 0.05), H / 2, 0, 0.3 * q), film))
  // the print stands on the front and on the top of the bag
  const front = (x0: number, y0: number, k: number) => (x: number, y: number): V3 => { const p = skin(x0 + x, Math.atan2(((y0 + y - H / 2) / H) * 1, 0.5), k); return [p[0], y0 + y, p[2]] }, over = (x0: number, z0: number, k: number) => (x: number, y: number): V3 => { const Z = z0 - y, p = skin(x0 + x, Math.atan2(0.5, Z / D), k); return [p[0], p[1], Z] }
  g.add(s.mesh(merge([letters('R-13', 0.0165, front(-0.15, 0.17, 0.0034)), letters('KRAFT FACED BATTS', 0.0042, front(-0.15, 0.1, 0.0034)), letters('R-13', 0.0165, over(-0.15, 0.03, 0.0034)), letters('KRAFT FACED BATTS', 0.0042, over(-0.15, 0.1, 0.0034))]), ink), s.mesh(merge([letters('3.5 IN X 15 IN X 93 IN', 0.0034, front(-0.56, 0.24, 0.002)), letters('FOR 2X4 WALLS', 0.0034, front(-0.56, 0.18, 0.002)), letters('125 SQ FT', 0.006, front(0.31, 0.2, 0.002)), letters('3.5 IN X 15 IN X 93 IN', 0.0034, over(-0.56, -0.02, 0.002)), letters('125 SQ FT', 0.006, over(0.31, -0.02, 0.002))]), dark)); return g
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
