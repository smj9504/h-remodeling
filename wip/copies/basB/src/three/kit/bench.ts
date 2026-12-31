import * as THREE from 'three'
import { at, box, cyl, extrude, lathe, merge, mergeGeometries, metricUV, rng, softBox, tube, type V3 } from './geo'
import { field2 } from './basement'
import { tone } from './cellar'
import { Parts, soft } from './furniture'
import { scan } from './scans'
import { smooth, type Stage } from '../engine/stage'
import type { LitMaterial } from '../engine/materials'

/**
 * What a tile setter has standing about while a wall is tiled and grouted, in the state it has on a real job: mortar on the rim of the pail,
 * grey hands on every handle, a sponge that has been wrung out a hundred times, paper that has been walked on and leaned on, a line laser that has met the floor.
 */
type V2 = [number, number]
type Geo = THREE.BufferGeometry
const TAU = Math.PI * 2, ss = (a: number, b: number, x: number) => smooth(Math.max(0, Math.min(1, (x - a) / (b - a)))), bell = (x: number, w: number) => Math.exp(-((x / w) ** 2))

// ---- dirt -------------------------------------------------------------------------------------------

/**
 * Something smeared over a surface: f gives the bare point, its outward normal and how thick the smear is there. Below zero it lies under the surface,
 * so the place where it runs out draws its own ragged edge.
 */
function crust(nu: number, nv: number, f: (u: number, v: number) => { p: V3; n: V3; h: number; t: V2 }): Geo {
  const P: number[] = [], U: number[] = [], H: number[] = [], I: number[] = [], w = nu + 1, a = f(0.5, 0.5), b = f(0.501, 0.5).p, c = f(0.5, 0.501).p, e = b.map((q, i) => q - a.p[i]), g = c.map((q, i) => q - a.p[i])
  const flip = (e[1] * g[2] - e[2] * g[1]) * a.n[0] + (e[2] * g[0] - e[0] * g[2]) * a.n[1] + (e[0] * g[1] - e[1] * g[0]) * a.n[2] < 0
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const q = f(i / nu, j / nv), h = Math.max(-0.0008, q.h); P.push(q.p[0] + q.n[0] * h, q.p[1] + q.n[1] * h, q.p[2] + q.n[2] * h); U.push(...q.t); H.push(q.h)
    if (i && j) { const d = j * w + i, c1 = d - 1, b1 = d - w, a1 = b1 - 1; if (Math.max(H[a1], H[b1], H[c1], H[d]) > 0) I.push(...(flip ? [a1, c1, b1, b1, c1, d] : [a1, b1, c1, b1, d, c1])) }
  }
  const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); o.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); o.setIndex(I); o.computeVertexNormals(); return o
}
/** Small splashes that dried where they fell: low domes with a wandering rim, lying on y = 0 at x, z with radius r */
function drops(list: [number, number, number][], seed = 1, top: (x: number, z: number) => number = () => 0): Geo {
  const r = rng(seed)
  return merge(list.map(([x, z, R]) => {
    const n = 11, P: number[] = [0, R * 0.22, 0], I: number[] = [], a0 = r() * TAU, long = 1 + r() * 0.7, k = Array.from({ length: n }, () => 0.72 + 0.5 * r())
    for (const [q, y] of [[0.62, 0.17], [0.93, 0.05], [1.02, -0.03]]) for (let i = 0; i < n; i++) { const a = (i / n) * TAU, l = R * q * k[i]; P.push(Math.cos(a) * l * long, R * y, Math.sin(a) * l) }
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; I.push(0, 1 + j, 1 + i); for (const s of [0, 1]) { const a = 1 + s * n + i, b = 1 + s * n + j; I.push(a, b, a + n, b, b + n, a + n) } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); return at(metricUV(g), x, top(x, z), z, 0, a0)
  }))
}
/** Collects pieces of one colour each, dirtied point by point, and makes one mesh per gloss of them */
class Soiled {
  l = new Map<string, Geo[]>(); s: Stage; dirt: THREE.Color; n: (x: number, y: number, k?: number) => number
  constructor(s: Stage, dirt: string, seed = 1) { this.s = s; this.dirt = new THREE.Color(dirt); this.n = field2(seed) }
  /** `much`: share of the piece that is grey, a number or by point; `size`: how many patches to the metre */
  add(g: Geo, color: string, o: { rough?: number; metal?: number; much?: number | ((x: number, y: number, z: number) => number); size?: number } = {}): this {
    const q = g.index ? g.toNonIndexed() : g, p = q.attributes.position, c = new Float32Array(p.count * 3), base = new THREE.Color(color), t = new THREE.Color(), k = o.size ?? 26, key = `${o.rough ?? 0.6}|${o.metal ?? 0}`
    for (const a of Object.keys(q.attributes)) if (!['position', 'normal', 'uv'].includes(a)) q.deleteAttribute(a)
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), m = typeof o.much === 'function' ? o.much(x, y, z) : (o.much ?? 0.25), at3 = (q: number, i1: number) => 0.5 + 1.55 * ((this.n(x * q + 3, y * q + 5, i1) + this.n(z * q + 9, y * q + 1, i1) + this.n(x * q + 7, z * q + 2, i1)) / 3 - 0.5), f = 0.55 * at3(k, 3) + 0.45 * at3(k * 4.3, 2)
      t.copy(base).multiplyScalar(0.9 + 0.2 * at3(9, 2)).lerp(this.dirt, 0.34 * m * (0.5 + f) + (0.3 + 0.4 * m) * ss(0.76 - 0.5 * m, 0.98 - 0.5 * m, f)); c.set([t.r, t.g, t.b], i * 3)
    }
    q.setAttribute('color', new THREE.BufferAttribute(c, 3)); this.l.set(key, [...(this.l.get(key) ?? []), q]); return this
  }
  into(g: THREE.Object3D) { this.l.forEach((l, k) => { const [rough, metal] = k.split('|').map(Number), m = this.s.mats.copy(this.s.mats.plain({ color: '#ffffff', rough, metal })); m.vertexColors = true; m.name = 'tinted'; g.add(this.s.mesh(mergeGeometries(l)!, m)) }); return g }
}
/** Box with rounded edges and enough points on its faces to carry dirt */
const dense = (w: number, h: number, d: number, r: number, st = 0.004) => soft(w, h, d, { r, seg: 2, mid: [w, h, d].map((q) => Math.max(1, Math.min(48, Math.round((q - 2 * r) / st)))) as V3 })
/** Turned handle along +y from 0 to l with these radii from end to end, both ends rounded over */
function grip(l: number, R: number[], seg = 30): Geo {
  const p: V2[] = [[0, 0]], n = 26, e = 0.006, r = (t: number) => { const k = t * (R.length - 1), i = Math.min(R.length - 2, Math.floor(k)); return R[i] + (R[i + 1] - R[i]) * smooth(k - i) }
  for (let i = 0; i <= n; i++) { const y = (i / n) * l, d = Math.min(y, l - y), c = d < e ? Math.sqrt(1 - (1 - d / e) ** 2) : 1; p.push([r(i / n) - e * 0.8 * (1 - c), y]) }
  p.push([0, l]); return lathe(p, seg, 1)
}
/** Turn something built along +y from the origin so that it runs from a towards b; `roll` turns it about itself first */
function along(g: Geo, a: V3, b: V3, roll = 0): Geo { const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A).normalize(); if (roll) g.rotateY(roll); return g.applyMatrix4(new THREE.Matrix4().compose(A, new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d), new THREE.Vector3(1, 1, 1))) }
const rrect = (w: number, h: number, r: number, st = 1): V2[] => {
  const o: V2[] = [], c: [number, number, number][] = [[w / 2 - r, h / 2 - r, 0], [-w / 2 + r, h / 2 - r, 1], [-w / 2 + r, -h / 2 + r, 2], [w / 2 - r, -h / 2 + r, 3]]
  for (const [x, y, q] of c) { for (let i = 0; i <= 5; i++) { const a = (q + i / 5) * (Math.PI / 2); o.push([x + Math.cos(a) * r, y + Math.sin(a) * r]) } }
  const out: V2[] = []; o.forEach((p, i) => { const q = o[(i + 1) % o.length], n = Math.max(1, Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / st)); for (let k = 0; k < n; k++) out.push([p[0] + ((q[0] - p[0]) * k) / n, p[1] + ((q[1] - p[1]) * k) / n]) }); return out
}

// ---- pails ------------------------------------------------------------------------------------------

/**
 * Two-gallon mixing pail, 235 mm high, standing on y = 0. Mortar hangs on its rim and has run down where the trowel was scraped off, dried film and grey hands below;
 * inside the wall is caked down to the level. `water`: a rinse pail, grey water with scum round its edge. `tool`: a margin trowel left standing in it.
 */
export function pail(s: Stage, o: { mud: string; dry?: string; level?: number; water?: boolean; tool?: boolean; seed?: number }): THREE.Group {
  const g = new THREE.Group(), n = field2(o.seed ?? 3), r = rng((o.seed ?? 3) * 5 + 1), L = o.level ?? 0.13, dry = o.dry ?? o.mud, T = 0.235, plaster = (color: string, rough: number) => { const m = s.mats.copy(s.mats.surface('plaster', { color })); m.roughness *= rough; return m }
  const out: V2[] = [[0, 0.006], [0.094, 0.006], [0.098, 0], [0.1015, 0.0015], [0.103, 0.007], [0.1125, 0.176], [0.1163, 0.1775], [0.1165, 0.181], [0.1132, 0.183], [0.114, 0.1995], [0.119, 0.201], [0.1194, 0.205], [0.1154, 0.2072], [0.1164, 0.2275], [0.1204, 0.229], [0.121, 0.2332], [0.1187, T], [0.1145, 0.2344], [0.1133, 0.229], [0.0982, 0.013], [0.09, 0.0105], [0, 0.0105]]
  const fine: V2[] = []; out.forEach((p, i) => { const q = out[i + 1]; fine.push(p); if (q) { const k = Math.floor(Math.hypot(q[0] - p[0], q[1] - p[1]) / 0.004); for (let j = 1; j < k; j++) fine.push([p[0] + ((q[0] - p[0]) * j) / k, p[1] + ((q[1] - p[1]) * j) / k]) } })
  // Milky plastic: never quite white again, scuffed grey where it is dragged about
  const film = (x: number, y: number, z: number) => { const a = Math.atan2(x, z) * 0.115 + 1; return (o.water ? 0.1 : 0.16) + 0.2 * ss(0.12, 0.23, y) + 0.16 * ss(0.035, 0, y) + 0.32 * ss(0.5, 0.72, n(a * 13, y * 13, 3)) }
  const body = new Soiled(s, o.water ? '#b3b0a8' : dry, (o.seed ?? 3) + 20); body.add(lathe(fine, 120, 0.6), '#dedbd1', { rough: 0.42, much: film, size: 34 })
  for (const q of [-1, 1]) body.add(at(cyl(0.0105, 0.0105, 0.008, 24, 'x', 0.0015), q * 0.1215, 0.205, 0), '#d6d3c9', { rough: 0.42 })
  body.add(at(grip(0.088, [0.0072, 0.0078, 0.0072], 18), -0.044, 0.1515, 0.1222, 0, 0, -Math.PI / 2), '#cfccc2', { rough: 0.5, much: 0.45 }).into(g)
  g.add(s.mesh(tube(Array.from({ length: 25 }, (_, i) => { const a = (i / 24) * Math.PI, k = Math.sin(a) * 0.131; return [-Math.cos(a) * 0.1265, 0.205 - k * 0.41, k * 0.933] as V3 }), 0.0017, { seg: 70, radial: 8 }), s.mats.surface('brushed', { color: '#a9acae' })))
  // Outside: what was scraped off on the rim. A few wide pulls, thin runs below them, splashes
  const R = (y: number) => { let i = out.findIndex(([, b], j) => j > 4 && b >= y); if (i < 0) i = 15; const [a, b] = [out[i - 1], out[i]]; return a[0] + ((b[0] - a[0]) * (y - a[1])) / Math.max(1e-6, b[1] - a[1]) }, C = TAU * 0.115, k = o.water ? 0.35 : 1
  const pulls = Array.from({ length: 5 }, () => [r() * C, 0.018 + 0.03 * r(), (0.025 + 0.07 * r()) * k]), runs = Array.from({ length: o.water ? 4 : 9 }, () => [r() * C, 0.0016 + 0.0022 * r(), 0.03 + 0.12 * r() ** 1.6, r() * 9]), ring = (d: number) => Math.abs(((d % C) + C * 1.5) % C - C / 2)
  g.add(s.mesh(crust(300, 104, (u, v) => {
    const a = (u - 0.5) * TAU, y = 0.02 + v * (T - 0.022), c = u * C, e = T - y, rough = 0.65 * n(c * 52, y * 52, 4) + 0.35 * n(c * 210, y * 210, 2) - 0.5; let cover = 0.52 * k * Math.exp(-e / 0.011) + 0.22 * n(c * 17, 3, 2) * Math.exp(-e / 0.03) - 0.34, h = 0
    for (const [m, w, l] of pulls) { const d = ring(c - m) / w; if (d < 1.4) cover += 0.62 * ss(1.25, 0.5, d) * ss(l * 1.25, l * 0.5, e) * (0.6 + 0.7 * n(c * 95 + m, y * 11, 2)) }
    h = Math.min(0.0024, (cover + rough * 0.62) * 0.0085) * (0.75 + 0.5 * n(c * 120, y * 60, 2))
    for (const [m, w, l, q] of runs) { const d = ring(c - m - 0.0022 * Math.sin(y * 55 + q) - 0.001 * Math.sin(y * 170 + q)), end = l - e, f = w * (1 + 0.9 * bell(end - 0.004, 0.006)) * (0.75 + 0.25 * Math.sin(y * 90 + q * 3)); if (end > -0.004 && d < f * 2) h = Math.max(h, (1 - (d / f) ** 2) * f * 0.5 * ss(-0.004, 0.002, end)) }
    const big = n(c * 8 + 4, y * 8, 2) - 0.62; h = Math.max(h, (n(c * 160 + 9, y * 150, 1) - 0.9 + 0.75 * big) * 0.008, (n(c * 62 + 5, y * 58, 1) - 0.96 + 0.5 * big) * 0.012)
    return { p: [Math.sin(a) * R(y), y, Math.cos(a) * R(y)], n: [Math.sin(a), 0, Math.cos(a)], h, t: [c, y] }
  }), plaster(dry, 1)))
  // Inside, down to the level
  const Ri = (y: number) => 0.0982 + ((0.1133 - 0.0982) * (y - 0.013)) / 0.216
  g.add(s.mesh(crust(220, 40, (u, v) => { const a = u * TAU, y = L - 0.006 + v * (T - L + 0.004), c = u * C, q = n(c * 24, y * 34, 4), w = o.water ? 0.0016 * (0.9 * bell(y - L - 0.004, 0.006) + q - 0.62) * 3 : 0.0042 * (q + 0.5 - 1.05 * v ** 1.5); return { p: [Math.sin(a) * Ri(y), y, Math.cos(a) * Ri(y)], n: [-Math.sin(a), 0, -Math.cos(a)], h: Math.min(0.006, w), t: [c, y] } }), plaster(o.water ? '#a9a69d' : o.mud, 0.9)))
  const disc = (y: (x: number, z: number, e: number) => number, m: THREE.Material, nr: number) => g.add(s.mesh(crust(96, nr, (u, v) => { const a = u * TAU, q = v * (Ri(L) + 0.0005), x = Math.sin(a) * q, z = Math.cos(a) * q; return { p: [x, L + y(x, z, v), z], n: [0, 1, 0], h: 1e-6, t: [x, z] } }), m as never))
  if (o.water) { disc((x, z) => 0.0005 * (n(x * 30, z * 30, 2) - 0.5), s.mats.plain({ color: o.mud, rough: 0.05 }), 24); g.add(s.mesh(drops(Array.from({ length: 26 }, () => { const a = r() * TAU, q = 0.103 - 0.03 * r() ** 2; return [Math.sin(a) * q, Math.cos(a) * q, 0.0015 + 0.003 * r()] as [number, number, number] }), 4, () => L + 0.0003), s.mats.plain({ color: '#b6b3aa', rough: 0.4 }))) }
  else disc((x, z, e) => 0.016 * (n(x * 26, z * 26, 3) - 0.5) + 0.0035 * Math.sin(Math.atan2(x, z) * 2 + e * 9) * e + 0.012 * ss(0.72, 1, e), plaster(o.mud, 0.62), 34)
  if (o.tool) {
    // Margin trowel, its shank resting on the rim
    const A: V3 = [-0.045, 0.062, 0.012], B: V3 = [0.082, 0.2445, -0.066], d = new THREE.Vector3(...B).sub(new THREE.Vector3(...A)), l = d.length(), put = (q: Geo) => along(q, A, B, 0.5)
    const steel = new Soiled(s, dry, 8); steel.add(put(at(dense(0.05, 0.15, 0.0016, 0.0007), 0, 0.075, 0)), '#8d9092', { rough: 0.4, metal: 0.8, much: 0.9 }).add(put(tube([[0, 0.12, 0.001], [0, 0.146, 0.004], [0, 0.158, 0.02], [0, 0.178, 0.022], [0, l, 0.012]], 0.0036, { radial: 10, seg: 40 })), '#85888a', { rough: 0.4, metal: 0.8, much: 0.55 })
    steel.add(put(at(grip(0.118, [0.0118, 0.0142, 0.0166, 0.0158, 0.0142, 0.0168], 26), 0, l - 0.004, 0.012)), '#33363a', { rough: 0.7, much: 0.42, size: 38 }).into(g)
  }
  return g
}

// ---- hand tools -------------------------------------------------------------------------------------

/** Notched trowel lying on its blade, 280 by 115 mm, notches along the front edge (-z). Mortar on the steel and in the notches, grey on the grip. */
export function notchedTrowel(s: Stage, mud: string, dry = mud, seed = 2): THREE.Group {
  const g = new THREE.Group(), n = field2(seed + 40), o: V2[] = [[-0.14, 0.057], [-0.14, -0.0515]]; for (let x = -0.134; x < 0.132; x += 0.0127) o.push([x, -0.0515], [x, -0.058], [x + 0.0063, -0.058], [x + 0.0063, -0.0515]); o.push([0.14, -0.0515], [0.14, 0.057])
  g.add(s.mesh(merge([at(extrude(o, 0.0014), 0, 0.0008, 0, -Math.PI / 2), at(softBox(0.2, 0.0075, 0.021, 0.003), -0.012, 0.0048, 0.004), ...[-0.09, -0.045, 0.02, 0.066].map((x) => at(cyl(0.0032, 0.0036, 0.0016, 14), x, 0.0093, 0.004))]), s.mats.surface('brushed', { color: '#989b9d', rough: 1.5 })))
  const q = new Soiled(s, dry, seed + 41); q.add(tube([[-0.078, 0.006, 0.004], [-0.084, 0.018, 0.004], [-0.083, 0.042, 0.004], [-0.068, 0.0525, 0.004], [-0.04, 0.0535, 0.004]], 0.0052, { radial: 12, seg: 36 }), '#8f9294', { rough: 0.4, metal: 0.8, much: 0.4 })
  q.add(at(grip(0.017, [0.0125, 0.0132], 26), -0.062, 0.0535, 0.004, 0, 0, -Math.PI / 2), '#77797a', { rough: 0.45, much: 0.3 }).add(at(grip(0.128, [0.0138, 0.0158, 0.0178, 0.0174, 0.0156, 0.0166, 0.0182], 30), -0.048, 0.0535, 0.004, 0, 0, -Math.PI / 2), '#35383b', { rough: 0.72, much: 0.36, size: 40 }).into(g)
  // Combed mortar: thick by the notches, thin pulls over the rest, a lump that has been scraped together
  const plaster = s.mats.surface('plaster', { color: mud })
  g.add(s.mesh(crust(150, 62, (u, v) => { const x = (u - 0.5) * 0.282, z = -0.0575 + v * 0.11, tooth = z < -0.0515 && ((x + 0.134) / 0.0127 % 1 + 1) % 1 > 0.5 ? -0.02 : 0, c = 0.62 * bell(z + 0.047, 0.03) + 0.34 * bell(z - 0.045, 0.016) + 0.5 * bell(Math.hypot(x - 0.085, z + 0.02), 0.035) - 0.42, k = 0.6 * n(x * 34, z * 34, 4) + 0.4 * n(x * 130, z * 40, 2) - 0.5; return { p: [x, 0.0015, z], n: [0, 1, 0], h: tooth + Math.min(0.0075, (c + 0.75 * k) * 0.016) * (0.6 + 0.8 * n(x * 90, z * 90, 2)), t: [x, z] } }), plaster))
  return g
}
/** Grout float on its rubber face: two layers of rubber under a plate, a closed handle. Edges worn round, grout dried on all of it. */
export function groutFloat(s: Stage, grout: string, seed = 5): THREE.Group {
  const g = new THREE.Group(), q = new Soiled(s, grout, seed), n = field2(seed + 9), w = 0.242, d = 0.101, layer = (a: number, b: number, h: number, y: number) => at(extrude(rrect(a, b, 0.009, 0.0035), h, { bevel: Math.min(0.0012, h / 3) }), 0, y + h / 2, 0, -Math.PI / 2)
  q.add(layer(w, d, 0.0068, 0), '#4d6048', { rough: 0.9, much: 0.62, size: 44 }).add(layer(w - 0.001, d - 0.001, 0.009, 0.0066), '#2f3332', { rough: 0.95, much: 0.45, size: 44 }).add(layer(w - 0.005, d - 0.005, 0.0042, 0.0154), '#26282a', { rough: 0.6, much: 0.3 })
  for (const x of [-0.052, 0.052]) q.add(at(dense(0.021, 0.036, 0.027, 0.006, 0.003), x, 0.037, 0, 0, 0, x * 2.4), '#2b2d30', { rough: 0.65, much: 0.35, size: 50 }).add(at(softBox(0.036, 0.007, 0.042, 0.003), x * 1.1, 0.0225, 0), '#26282a', { rough: 0.6, much: 0.5 })
  q.add(at(grip(0.158, [0.0136, 0.0168, 0.0176, 0.0172, 0.0168, 0.0138], 30), -0.079, 0.0645, 0, 0, 0, -Math.PI / 2), '#303338', { rough: 0.75, much: 0.4, size: 42 }).into(g)
  const m = s.mats.surface('plaster', { color: grout }), edge = rrect(w, d, 0.009, 0.0035), N = edge.length
  g.add(s.mesh(crust(110, 46, (u, v) => { const x = (u - 0.5) * (w - 0.008), z = (v - 0.5) * (d - 0.008), e = Math.min(w / 2 - Math.abs(x), d / 2 - Math.abs(z)), k = 0.65 * n(x * 38, z * 38, 4) + 0.35 * n(x * 160, z * 60, 2) - 0.5; return { p: [x, 0.0196, z], n: [0, 1, 0], h: Math.min(0.0035, (0.42 * bell(e, 0.014) + 0.3 * bell(Math.abs(x) - 0.052, 0.018) * bell(z, 0.03) - 0.24 + 0.8 * k) * 0.008), t: [x, z] } }), m))
  g.add(s.mesh(crust(N, 8, (u, v) => { const i = Math.round(u * N) % N, [x, z] = edge[i], a = edge[(i + 1) % N], b = edge[(i + N - 1) % N], l = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, y = 0.0015 + v * 0.0165, c = u * 0.68; return { p: [x, y, z], n: [(a[1] - b[1]) / l, 0, -(a[0] - b[0]) / l], h: Math.min(0.0022, (0.7 * n(c * 70, y * 150, 4) + 0.3 * n(c * 20 + 3, 1, 2) - 0.47) * 0.012), t: [c, y] } }), m))
  return g
}
/** Tile sponge, 185 by 125 mm, wet and grey from rinsing: open pores, corners rubbed off, sagging a little where it lies. */
export function sponge(s: Stage, grout: string, seed = 1): THREE.Mesh {
  const n = field2(seed + 60), W = 0.185, H = 0.05, D = 0.126, pit = (x: number, y: number, z: number) => ss(0.56, 0.78, 0.5 * n((x + 0.8 * y + 1) * 150, (z - 0.7 * y + 1) * 150, 1) + 0.5 * n((x - 0.6 * y + 2) * 260, (z + 0.8 * y + 2) * 260, 1))
  const g = soft(W, H, D, { r: 0.017, seg: 5, mid: [58, 9, 38], shape: (p, u) => {
    const k = pit(p.x, p.y, p.z), e = Math.max(Math.abs(u.x), Math.abs(u.z)), worn = 1 - 0.07 * (Math.abs(u.x) * Math.abs(u.z)) ** 3 * (1 + 0.8 * Math.sin(u.x * 2 + u.z * 5 + seed)), w = 1 + 0.03 * (n(p.x * 14 + 3, p.z * 14 + p.y * 9, 2) - 0.5)
    p.x *= worn * w - 0.02 * k * Math.abs(u.x) ** 6; p.z *= worn * w - 0.03 * k * Math.abs(u.z) ** 6; if (u.y > 0) p.y += -0.007 * bell(u.x - 0.1, 0.5) * bell(u.z, 0.6) + 0.005 * (n(p.x * 20, p.z * 20, 2) - 0.5) - 0.0024 * k * (1 - e ** 8); else p.y = Math.max(-H / 2, p.y)
  } }), q = g.index ? g.toNonIndexed() : g, p = q.attributes.position, c = new Float32Array(p.count * 3), dry = new THREE.Color('#c39d58'), wet = new THREE.Color('#8e6f39'), mud = new THREE.Color(grout), t = new THREE.Color()
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), f = (n(x * 24 + 3, y * 30 + 4, 3) + n(z * 24 + 6, y * 30 + 1, 3) + n(x * 20 + 1, z * 20 + 8, 3)) / 3; t.copy(dry).lerp(wet, ss(0.02, -0.02, y + 0.03 * (n(x * 25, z * 25, 2) - 0.5))).lerp(mud, 0.2 + 0.45 * ss(0.44, 0.6, f)).multiplyScalar(1 - 0.6 * pit(x, y, z)); c.set([t.r, t.g, t.b], i * 3) }
  q.setAttribute('color', new THREE.BufferAttribute(c, 3)); const m = s.mats.copy(s.mats.plain({ color: '#ffffff', rough: 0.86 })); m.vertexColors = true; m.name = 'tinted'; q.translate(0, H / 2, 0); return s.mesh(q, m)
}

// ---- paper over finished stone ----------------------------------------------------------------------

/**
 * Brown paper over a new counter, w by d, centred on the origin of the stone's top: creased and never quite flat, taped down along the edges in `tape`,
 * pressed flat where something stands (`flat`: x, z, radius), dark where water has soaked in (`wet`), with the rings of pails (`rings`), grey pulls and splashes near `work`.
 * `sag`: x, z, width and depth of a sink below it.
 */
export function benchPaper(s: Stage, w: number, d: number, o: { mud: string; seed?: number; tape?: string; flat?: [number, number, number][]; wet?: [number, number, number][]; rings?: [number, number, number][]; work?: [number, number, number][]; spots?: number; sag?: [number, number, number, number]; joint?: number }): THREE.Group {
  const g = new THREE.Group(), r = rng((o.seed ?? 1) * 11), n = field2(o.seed ?? 1), kraft = s.mats.copy(s.mats.surface('kraft')), grey = tone('#a98456', o.mud), soak = tone('#a98456', '#6f5334'), sides = o.tape ?? 'nsew'; kraft.vertexColors = true; kraft.side = THREE.DoubleSide
  const folds = Array.from({ length: Math.round(w * d * 26) }, () => { const a = r() * Math.PI; return { x: (r() - 0.5) * w, z: (r() - 0.5) * d, c: Math.cos(a), s: Math.sin(a), l: 0.05 + 0.24 * r(), h: 0.0016 + 0.0038 * r() ** 1.5, w: 0.0045 + 0.006 * r(), q: r() * 9 } })
  const fold = (x: number, z: number) => { let h = 0, e = 0; for (const f of folds) { const X = x - f.x, Z = z - f.z, a = (X * f.c + Z * f.s) / f.l; if (Math.abs(a) > 1) continue; const b = Z * f.c - X * f.s + 0.012 * Math.sin(a * 3 + f.q) + 0.003 * Math.sin(a * 11 + f.q); if (Math.abs(b) > 0.05) continue; const k = ss(1, 0.55, Math.abs(a)); h += k * f.h * Math.exp(-Math.abs(b) / f.w); e += k * bell(b, 0.0035) * f.h * 330 } return [h, Math.min(1, e)] }
  const H = (x: number, z: number) => {
    let h = 0.0009 + 0.0035 * Math.max(0, n(x * 3.1, z * 3.1, 2) - 0.42) + fold(x, z)[0]; for (const [a, b, q] of o.flat ?? []) h += (Math.min(h, 0.0016) - h) * ss(q * 1.5, q, Math.hypot(x - a, z - b))
    const e = Math.min(sides.includes('e') ? w / 2 - x : 9, sides.includes('w') ? w / 2 + x : 9, sides.includes('s') ? d / 2 - z : 9, sides.includes('n') ? d / 2 + z : 9), free = Math.min(sides.includes('e') ? 9 : w / 2 - x, sides.includes('w') ? 9 : w / 2 + x, sides.includes('s') ? 9 : d / 2 - z, sides.includes('n') ? 9 : d / 2 + z)
    h = 0.0006 + (h - 0.0006) * ss(0.005, 0.05, e) + 0.005 * ss(0.045, 0, free) * n(x * 5 + 2, z * 5, 2); if (o.sag) { const [a, b, W, D] = o.sag; h -= 0.012 * ss(0, 0.12, W / 2 - Math.abs(x - a)) * ss(0, 0.12, D / 2 - Math.abs(z - b)) } return h
  }
  const st = 0.0042, nu = Math.round(w / st), nv = Math.round(d / st), P: number[] = [], U: number[] = [], C: number[] = [], I: number[] = [], jo = o.joint
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const x = (i / nu - 0.5) * w, z = (j / nv - 0.5) * d, X = x + (i === 0 || i === nu ? 0.004 * (n(z * 8, i + 1, 2) - 0.5) : 0), Z = z + (j === 0 || j === nv ? 0.004 * (n(x * 5, j + 1, 2) - 0.5) : 0), e = fold(x, z)[1]; P.push(X, H(x, z), Z); U.push(jo !== undefined && x > jo ? z : x, jo !== undefined && x > jo ? x : z)
    let c: V3 = [1, 1, 1].map((q) => q * (0.93 + 0.12 * n(x * 2.3 + 4, z * 2.3, 3)) * (1 + 0.1 * e)) as V3; const mix = (t: V3, k: number) => { c = c.map((q, i1) => q * (1 + (t[i1] - 1) * Math.max(0, Math.min(1, k)))) as V3 }
    for (const [a, b, q] of o.wet ?? []) { const l = Math.hypot(x - a, z - b) / q + 0.7 * (n(x * 17 + a, z * 17, 3) - 0.5); mix([0.66, 0.63, 0.6], ss(1.0, 0.95, l) + 0.35 * bell(l - 0.97, 0.03)) }
    for (const [a, b, q] of o.rings ?? []) mix(grey(1), 0.75 * bell(Math.hypot(x - a, z - b) - q, 0.0045) * ss(0.35, 0.6, n(Math.atan2(x - a, z - b) * 2.2 + a * 9, 2, 3)))
    let near = 0.14; for (const [a, b, q] of o.work ?? []) near = Math.max(near, ss(1.6, 0.3, Math.hypot(x - a, z - b) / q)); const f = 0.55 * n(x * 9 + 1, z * 24, 3) + 0.45 * n(x * 60, z * 95, 2); mix(grey(1), 0.62 * near * ss(0.6 - 0.14 * near, 0.76, f)); mix(soak(1), 0.22 * ss(0.7, 0.76, n(x * 11 + 20, z * 11, 3)))
    C.push(...c); if (i && j) { const q = j * (nu + 1) + i, k = q - 1, b = q - nu - 1, a = b - 1; I.push(a, k, b, b, k, q) }
  }
  const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); G.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); G.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); G.setIndex(I); G.computeVertexNormals(); g.add(s.mesh(G, kraft))
  // Painter's tape in torn lengths, half on the paper and half on the stone, following every wrinkle
  const strip = (a: V2, b: V2): Geo => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l, k = Math.max(2, Math.round(l / 0.007)), q = r() * 9, p: number[] = [], t: number[] = [], id: number[] = []
    for (let j = 0; j <= 5; j++) for (let i = 0; i <= k; i++) { const v = (j / 5 - 0.5) * 0.036, e = i === 0 ? -0.005 * n(j * 1.7 + q, 1, 1) : i === k ? 0.005 * n(j * 1.7 + q, 2, 1) : 0, m = (i / k) * l + e, x = a[0] + ux * m - uz * v, z = a[1] + uz * m + ux * v, on = Math.abs(x) < w / 2 && Math.abs(z) < d / 2; p.push(x, (on ? Math.max(H(x, z), 0) : 0) + 0.0004 + 0.0011 * Math.max(0, n(m * 60 + q, v * 90, 2) - 0.6), z); t.push(m, v); if (i && j) { const D = j * (k + 1) + i, c1 = D - 1, b1 = D - k - 1, a1 = b1 - 1; id.push(a1, c1, b1, b1, c1, D) } }
    const o1 = new THREE.BufferGeometry(); o1.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); o1.setAttribute('uv', new THREE.Float32BufferAttribute(t, 2)); o1.setIndex(id); o1.computeVertexNormals(); return o1
  }, tapes: Geo[] = [], edge = (a: V2, b: V2) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); let m = -0.012; while (m < l - 0.03) { const e = Math.min(l + 0.014, m + 0.3 + 0.5 * r()), j = () => (r() - 0.5) * 0.007, u = (t: number): V2 => [a[0] + ((b[0] - a[0]) * t) / l + (Math.abs(b[1] - a[1]) > 0.01 ? j() : 0), a[1] + ((b[1] - a[1]) * t) / l + (Math.abs(b[0] - a[0]) > 0.01 ? j() : 0)]; tapes.push(strip(u(m), u(e))); m = e - 0.02 } }
  if (sides.includes('n')) edge([-w / 2, -d / 2], [w / 2, -d / 2]); if (sides.includes('s')) edge([-w / 2, d / 2], [w / 2, d / 2]); if (sides.includes('w')) edge([-w / 2, -d / 2], [-w / 2, d / 2]); if (sides.includes('e')) edge([w / 2, -d / 2], [w / 2, d / 2]); if (jo !== undefined) edge([jo, -d / 2], [jo, d / 2])
  if (tapes.length) { const m = s.mats.copy(s.mats.plain({ color: '#4273ae', rough: 0.72 })); m.side = THREE.DoubleSide; m.name = 'tape'; const q = s.mesh(merge(tapes), m); q.castShadow = false; g.add(q) }
  // Splashes, most of them round the place of work
  const W = o.work ?? [[0, 0, 0.3]], list = Array.from({ length: o.spots ?? 40 }, (_, i): [number, number, number] => { const [a, b, q] = W[i % W.length], c = r() * TAU, l = q * (0.25 + 1.2 * r()), x = i % 6 ? a + Math.cos(c) * l : (r() - 0.5) * w * 0.94, z = i % 6 ? b + Math.sin(c) * l * 0.8 : (r() - 0.5) * d * 0.9; return [Math.max(-w / 2 + 0.01, Math.min(w / 2 - 0.01, x)), Math.max(-d / 2 + 0.01, Math.min(d / 2 - 0.01, z)), 0.0012 + 0.0062 * r() ** 3.2] })
  const plaster = s.mats.surface('plaster', { color: o.mud }), q = s.mesh(drops(list, o.seed ?? 1, (x, z) => H(x, z)), plaster); q.castShadow = false; g.add(q)
  return g
}

// ---- line laser -------------------------------------------------------------------------------------

/**
 * Self-levelling cross-line laser in its yoke, window toward +z. The origin is the slit the beam comes out of; the yoke stands 67 mm lower.
 * Hard shell in one colour, rubber on all corners in another, screws, a parting seam, buttons and a printed plate at the back.
 */
function lineLaser(s: Stage): THREE.Group {
  const g = new THREE.Group(), q = new Soiled(s, '#a7a49c', 17), shell = '#7c3322', rubber = '#1f2123', y0 = -0.004, hex = (x: number, y: number, z: number, ax: 'x' | 'z') => { const k = Math.sign(ax === 'x' ? x : z); q.add(at(cyl(0.0027, 0.0027, 0.0016, 16, ax), x, y, z), '#6f7274', { rough: 0.35, metal: 0.8, much: 0.15 }).add(at(cyl(0.0013, 0.0013, 0.0004, 6, ax), x + (ax === 'x' ? k * 0.0009 : 0), y, z + (ax === 'z' ? k * 0.0009 : 0)), '#0b0b0c') }
  q.add(at(dense(0.054, 0.096, 0.084, 0.01), 0, y0, 0), shell, { rough: 0.5, much: 0.16, size: 40 })
  // Rubber wrapped over the four long edges, proud of the shell; the sides stay open between them
  for (const a of [-1, 1]) for (const b of [-1, 1]) q.add(at(dense(0.0605, 0.031, 0.029, 0.0085, 0.003), 0, y0 + a * 0.036, b * 0.0325), rubber, { rough: 0.85, much: 0.34, size: 46 })
  for (const a of [-1, 1]) { q.add(at(dense(0.0025, 0.036, 0.05, 0.001, 0.003), a * 0.0275, y0, 0), rubber, { rough: 0.85, much: 0.3 }); for (const b of [-1, 1]) hex(a * 0.0275, y0 + b * 0.031, 0.0145 * (b * a), 'x') }
  q.add(at(box(0.0009, 0.097, 0.0852, { bevel: 0 }), 0.0, y0, 0), '#120f0e', { rough: 0.9 })
  // Window: a dark pane set back in a black frame, the slit glowing behind it
  const frame = extrude(rrect(0.036, 0.05, 0.006), 0.007, { bevel: 0.001, holes: [rrect(0.027, 0.041, 0.004)] }); q.add(at(frame, 0, 0.002, 0.0455), '#0e0f10', { rough: 0.45, much: 0.2 })
  g.add(s.mesh(at(new THREE.SphereGeometry(0.05, 20, 14, Math.PI / 2 - 0.29, 0.58, Math.PI / 2 - 0.43, 0.86), 0, 0.002, -0.004), s.mats.plain({ color: '#16090a', rough: 0.06 })))
  const glint = s.mesh(merge([at(new THREE.SphereGeometry(0.0011, 10, 8), 0, 0, 0.0462), at(box(0.0004, 0.007, 0.0004, { bevel: 0 }), 0, 0, 0.0461)]), s.mats.plain({ color: '#000000', emissive: '#ff3a24', emissiveIntensity: 14 })); glint.castShadow = false; g.add(glint)
  // Back: buttons under a skin, two lamps, a plate with print, the lid of the batteries
  q.add(at(softBox(0.036, 0.017, 0.002, 0.001), 0, 0.0175, -0.0425), '#17181a', { rough: 0.55, much: 0.12 }); for (const x of [-0.0105, 0.0035]) q.add(at(cyl(0.0043, 0.0045, 0.0014, 22, 'z', 0.0005), x, 0.0165, -0.044), '#75797c', { rough: 0.6, much: 0.3 })
  const led = s.mesh(at(new THREE.SphereGeometry(0.0009, 10, 8), 0.0125, 0.0205, -0.0436), s.mats.plain({ color: '#000000', emissive: '#4bdc62', emissiveIntensity: 5 })); led.castShadow = false; g.add(led)
  q.add(at(box(0.034, 0.019, 0.0005, { bevel: 0 }), 0, -0.0045, -0.04225), '#d6d3c8', { rough: 0.5, much: 0.1 }).add(at(box(0.0125, 0.0105, 0.0002, { bevel: 0 }), 0.0088, -0.0055, -0.0426), '#d9a81e', { rough: 0.5, much: 0.1 }).add(at(new THREE.CylinderGeometry(0.0034, 0.0034, 0.0002, 3), 0.0088, -0.0062, -0.0428, Math.PI / 2, Math.PI), '#191919')
  for (let i = 0; i < 5; i++) q.add(at(box(i % 2 ? 0.012 : 0.0155, i ? 0.0009 : 0.002, 0.0002, { bevel: 0 }), -0.0072 - (i % 2) * 0.0015, 0.0022 - i * 0.0031, -0.0426), '#33353a')
  q.add(at(box(0.0365, 0.0005, 0.0006, { bevel: 0 }), 0, -0.0152, -0.0421), '#120f0e').add(at(softBox(0.013, 0.004, 0.002, 0.0009), 0, -0.0185, -0.0428), '#17181a', { much: 0.2 })
  // Yoke: plate, two arms, clamping wheels at the pivots
  q.add(at(softBox(0.078, 0.0045, 0.062, 0.002), 0, -0.0615, 0), '#1c1d1f', { rough: 0.5, metal: 0.3, much: 0.4 }).add(at(cyl(0.021, 0.024, 0.0045, 30, 'y', 0.001), 0, -0.0648, 0), '#2a2c2e', { much: 0.4 })
  for (const a of [-1, 1]) { q.add(at(extrude([...Array.from({ length: 9 }, (_, i): V2 => [Math.cos((i / 8) * Math.PI) * 0.009, Math.sin((i / 8) * Math.PI) * 0.009]), [-0.012, -0.062], [0.012, -0.062]], 0.0032, { bevel: 0.0005 }), a * 0.0365, -0.002, 0, 0, Math.PI / 2), '#1c1d1f', { rough: 0.5, metal: 0.3, much: 0.35 }); const o: V2[] = Array.from({ length: 64 }, (_, i) => { const t = (i / 64) * TAU, l = 0.0098 + 0.0008 * Math.sign(Math.sin(t * 16)); return [Math.cos(t) * l, Math.sin(t) * l] }); q.add(at(extrude(o, 0.009, { bevel: 0.0008 }), a * 0.0425, -0.002, 0, 0, Math.PI / 2), '#2a2c2e', { rough: 0.7, much: 0.35 }) }
  q.into(g); return g
}
/** The laser on a braced aluminium stand: centre column with rack and crank, three legs in two sections with clamps, struts, rubber feet. `h`: top of the column, `face`: where the laser looks, 0 toward +z. */
export function laserStand(s: Stage, h: number, face = 0): THREE.Group {
  const g = new THREE.Group(), q = new Soiled(s, '#b2afa6', 29), r = rng(31), alu = '#9ea1a3', dark = '#1f2123', hub = h - 0.27, foot = 0.34, splash: V3[] = [], fall = (_x: number, y: number) => 0.12 + 0.34 * ss(0.5, 0, y)
  q.add(at(cyl(0.0285, 0.0285, 0.007, 36, 'y', 0.001), 0, h - 0.0035, 0), dark, { rough: 0.8, much: 0.35 }).add(at(cyl(0.02, 0.013, 0.022, 30), 0, h - 0.018, 0), dark, { rough: 0.55, much: 0.2 })
  q.add(at(cyl(0.0112, 0.0112, 0.56, 24), 0, h - 0.306, 0), alu, { rough: 0.35, metal: 0.8, much: 0.14 }).add(merge(Array.from({ length: 34 }, (_, i) => at(box(0.005, 0.002, 0.003, { bevel: 0 }), 0, h - 0.05 - i * 0.0042, -0.0118))), '#4d5052', { rough: 0.5, metal: 0.8 })
  // Hub with the three hinges, crank on one side, clamping screw on the other
  q.add(at(cyl(0.0245, 0.0245, 0.062, 30, 'y', 0.002), 0, hub, 0), dark, { rough: 0.5, much: 0.22 }).add(at(cyl(0.0205, 0.0205, 0.024, 30, 'y', 0.002), 0, hub + 0.041, 0), '#34373a', { rough: 0.5, much: 0.2 }).add(at(cyl(0.007, 0.007, 0.03, 16, 'x'), 0.034, hub + 0.008, 0), '#7d8082', { rough: 0.4, metal: 0.8 })
  q.add(at(softBox(0.006, 0.062, 0.013, 0.0025), 0.05, hub + 0.031, 0), dark, { rough: 0.5, much: 0.2 }).add(at(grip(0.03, [0.0062, 0.0078, 0.0072], 16), 0.053, hub + 0.056, 0, 0, 0, -Math.PI / 2), dark, { rough: 0.6, much: 0.3 }).add(at(cyl(0.0095, 0.0095, 0.012, 12, 'z', 0.001), 0, hub + 0.041, -0.027), dark, { rough: 0.6, much: 0.2 })
  const low = h - 0.6; q.add(at(cyl(0.0175, 0.0175, 0.024, 26, 'y', 0.002), 0, low, 0), dark, { rough: 0.5, much: 0.3 })
  for (let i = 0; i < 3; i++) {
    const a = i * 2.094 + 0.4, c = Math.cos(a), d = Math.sin(a), A: V3 = [c * 0.031, hub - 0.022, d * 0.031], B: V3 = [c * foot, 0.024, d * foot], P = (t: number, o = 0): V3 => [A[0] + (B[0] - A[0]) * t + c * o, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t + d * o], l = Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]), run = (o: Geo, t: number) => along(o, P(t), B, -a)
    q.add(at(softBox(0.02, 0.034, 0.018, 0.003), A[0] * 0.92, A[1] + 0.006, A[2] * 0.92, 0, -a), dark, { rough: 0.5, much: 0.2 })
    q.add(run(at(box(0.0135, l * 0.56, 0.0215, { bevel: 0.0022 }), 0, l * 0.28, 0), 0), alu, { rough: 0.35, metal: 0.8, much: fall }).add(run(at(box(0.0142, l * 0.52, 0.006, { bevel: 0 }), 0, l * 0.28, 0), 0), '#54585a', { rough: 0.6, metal: 0.5, much: 0.3 })
    q.add(run(at(cyl(0.0068, 0.0068, l * 0.47, 18), 0, l * 0.235, 0), 0.53), alu, { rough: 0.35, metal: 0.8, much: fall })
    q.add(run(at(softBox(0.023, 0.036, 0.029, 0.004), 0, 0, 0), 0.56), dark, { rough: 0.55, much: 0.35 }).add(run(at(softBox(0.006, 0.03, 0.017, 0.002), 0.0145, 0.002, 0, 0, 0, 0.16), 0.56), '#2f3235', { rough: 0.55, much: 0.35 })
    q.add(at(lathe([[0, 0], [0.013, 0], [0.0145, 0.003], [0.0135, 0.012], [0.0098, 0.03], [0.0092, 0.042], [0, 0.043]], 24), B[0], 0, B[2], d * 0.12, 0, -c * 0.12), '#1a1b1c', { rough: 0.9, much: 0.5 })
    const S: V3 = [c * 0.017, low, d * 0.017], E = P(0.5, -0.008); q.add(along(at(box(0.0024, Math.hypot(E[0] - S[0], E[1] - S[1], E[2] - S[2]), 0.0095, { bevel: 0.0004 }), 0, Math.hypot(E[0] - S[0], E[1] - S[1], E[2] - S[2]) / 2, 0), S, E, -a), '#8a8d8f', { rough: 0.4, metal: 0.8, much: 0.25 }).add(at(cyl(0.0038, 0.0038, 0.026, 12, 'x'), ...P(0.5), 0, -a + Math.PI / 2), '#6d7072', { rough: 0.4, metal: 0.8 })
    for (let k = 0; k < 6; k++) { const p = P(0.1 + 0.8 * r(), 0.0105); splash.push(p) }
  }
  q.into(g); g.add(s.mesh(merge(splash.map((p) => { const o = new THREE.SphereGeometry(0.0022 + 0.0022 * r(), 8, 6); o.scale(1.2, 1 + r(), 0.8); return at(metricUV(o), ...p) })), s.mats.surface('plaster', { color: '#c9c6bd' })))
  const top = lineLaser(s); top.position.y = h + 0.067; top.rotation.y = face; g.add(top); return g
}

// ---- cover plates -----------------------------------------------------------------------------------

/** Outlet with its decorator plate, z = 0 on the wall: slots one can look into, a hairline of shadow round the insert, two screws. `gfci`: test and reset buttons with a small lamp between the halves. `bare`: the plate is not on yet, only the outlet on its steel strap. */
export function outletCover(s: Stage, o: { gfci?: boolean; bare?: boolean } = {}): Parts {
  const p = new Parts(), white = s.mats.plain({ color: '#fdfcf8', rough: 0.4 }), dark = s.mats.plain({ color: '#17161a', rough: 0.9 }), y = o.gfci ? 0.0212 : 0.0182, slot = (x: number, c: number, w: number, h: number): V2[] => [[x - w / 2, c - h / 2], [x + w / 2, c - h / 2], [x + w / 2, c + h / 2], [x - w / 2, c + h / 2]]
  if (o.bare) p.add(s.mats.surface('galvanized'), at(box(0.021, 0.106, 0.0013, { bevel: 0.0003 }), 0, 0, 0.0008), ...[-1, 1].map((k) => at(box(0.037, 0.011, 0.0013, { bevel: 0.0003 }), 0, k * 0.0475, 0.0008))).add(s.mats.plain({ color: '#8f9193', rough: 0.35, metal: 0.8 }), ...[-1, 1].map((k) => at(cyl(0.0034, 0.0034, 0.0014, 16, 'z', 0.0004), 0, k * 0.0415, 0.0021))).add(white, at(box(0.0335, 0.067, 0.03, { bevel: 0.001 }), 0, 0, -0.0145))
  else p.add(dark, at(box(0.06, 0.096, 0.0012, { bevel: 0 }), 0, 0, 0.0008)).add(white, at(extrude(rrect(0.0705, 0.1155, 0.004), 0.0052, { bevel: 0.0014, holes: [rrect(0.0352, 0.0688, 0.002)] }), 0, 0, 0.0035))
  const holes = [1, -1].flatMap((k) => [slot(-0.0063, k * y + 0.003, 0.0031, 0.0094), slot(0.0063, k * y + 0.003, 0.0029, 0.0078), [...Array.from({ length: 9 }, (_, i): V2 => [Math.cos(Math.PI + (i / 8) * Math.PI) * 0.003, k * y - 0.0072 + Math.sin(Math.PI + (i / 8) * Math.PI) * 0.003]), [0.003, k * y - 0.005] as V2, [-0.003, k * y - 0.005] as V2]])
  p.add(white, at(extrude(rrect(0.0332, 0.0668, 0.0016), 0.0058, { bevel: 0.0007, holes }), 0, 0, 0.0048))
  if (o.gfci) p.add(dark, at(box(0.0205, 0.0092, 0.0004, { bevel: 0 }), 0, 0, 0.00775)).add(s.mats.plain({ color: '#dedbd2', rough: 0.4 }), at(softBox(0.0092, 0.0078, 0.003, 0.0008), -0.0049, 0, 0.0086)).add(s.mats.plain({ color: '#8f8d88', rough: 0.4 }), at(softBox(0.0092, 0.0078, 0.0036, 0.0008), 0.0049, 0, 0.0088)).add(s.mats.plain({ color: '#3c8f55', rough: 0.3 }), at(cyl(0.0011, 0.0011, 0.0006, 10, 'z'), 0.0128, 0.001, 0.008))
  if (!o.bare) for (const k of [-1, 1]) p.add(white, at(cyl(0.0033, 0.0033, 0.0012, 18, 'z', 0.0005), 0, k * 0.0484, 0.0064)).add(dark, at(box(0.0056, 0.0007, 0.0002, { bevel: 0 }), 0, k * 0.0484, 0.00705, 0, 0, k * 0.5 + 0.2))
  return p
}
/** Grey boot prints on paper or boards at y = 0: x, z, heading, left (-1) or right (1), how much mud was left on the sole. Only what the lugs put down, broken up and patchy. */
export function mudPrints(s: Stage, list: [number, number, number, number, number][], mud: string): THREE.Mesh {
  const n = field2(77), o = s.mesh(merge(list.map(([x, z, a, side, k], i) => {
    const c = Math.cos(a), d = Math.sin(a), lean = 0.35 * Math.sin(i * 2.3), size = 0.96 + 0.05 * Math.sin(i * 1.7)
    return crust(84, 34, (U, V) => {
      const u = (U - 0.5) * 0.32, v = (V - 0.5) * 0.12, w = u > 0.05 ? 0.05 * Math.sqrt(Math.max(0, 1 - ((u - 0.05) / 0.1) ** 2)) : u > -0.01 ? 0.034 + 0.016 * ss(-0.01, 0.05, u) : u > -0.1 ? 0.034 + 0.004 * ss(-0.05, -0.08, u) : 0.038 * Math.sqrt(Math.max(0, 1 - ((u + 0.1) / 0.052) ** 2)), e = v * side + (u > 0.02 ? -0.006 : 0.004)
      const inside = w - Math.abs(e), lug = u > -0.052 && u < -0.004 ? -0.5 : Math.abs((((u + 0.5) / 0.025 + 0.35 * Math.sign(e)) % 1) - 0.5) > 0.2 ? 0.16 : -0.45, X = x + (u * c - v * d) * size, Z = z + (u * d + v * c) * size, f = 0.55 * n(X * 24, Z * 24, 3) + 0.45 * n(X * 170, Z * 170, 2)
      return { p: [X, 0, Z], n: [0, 1, 0], h: inside < 0.001 ? -0.0008 : Math.min(0.0007, 0.002 * (1.9 * (f - 0.5) + lug + 0.42 * k - 0.44 + lean * (u * 1.4 + e * 3))), t: [X, Z] }
    })
  })), s.mats.surface('plaster', { color: mud })); o.castShadow = false; return o
}
/**
 * Cut leafy branches (scans) in a vase whose axis is the origin and whose bottom is y = 0: each one [scan, size, x, z, turn, lean]. They are drawn together so that every stem
 * passes the neck (`rim` high, `r` wide inside) and stands on the bottom, opening out above it. Null where the scans are not loaded.
 */
export function cutBranches(s: Stage, list: [string, number, number, number, number, V3][], rim: number, r: number, tint?: string): THREE.Group | null {
  const all = new THREE.Group(), v = new THREE.Vector3(), inv = new THREE.Matrix4()
  for (const [name, size, x, z, ry, lean] of list) {
    const o = scan(s, name, { size, rough: 1.1, tint }); if (!o) continue; const g = new THREE.Group(); o.rotation.y = ry; g.add(o); g.position.set(x, 0, z); g.rotation.set(...lean); all.add(g)
    // leaves are cut out of their picture, not faded
    o.traverse((q) => { const l = (q as THREE.Mesh).material as LitMaterial | undefined; if (l?.map && l.transparent) { l.transparent = false; l.depthWrite = true; l.alphaTest = 0.5; l.needsUpdate = true } })
  }
  if (!all.children.length) return null
  all.updateMatrixWorld(true)
  all.traverse((q) => {
    const m = q as THREE.Mesh; if (!m.isMesh) return; const g = (m.geometry = m.geometry.clone()), p = g.attributes.position; inv.copy(m.matrixWorld).invert()
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); const l = Math.hypot(v.x, v.z), y = v.y, most = y < rim ? r * (0.35 + 0.65 * ss(0.02, rim, y)) : r + 1.5 * (y - rim) + 6 * (y - rim) ** 2, k = l > 1e-5 ? (most * Math.tanh(l / most)) / l : 1; v.x *= k; v.z *= k; v.y = Math.max(0.004, y); v.applyMatrix4(inv); p.setXYZ(i, v.x, v.y, v.z) }
    p.needsUpdate = true; g.computeBoundingSphere()
  }); return all
}
/** What one sees of an undermount sink from inside the cabinet: grey undercoat, sound pads, the strainer body and its tailpiece, not connected yet. Same origin and size as F.basin. */
export function sinkUnderside(s: Stage, w: number, d: number, h: number): Parts {
  const coat = s.mats.plain({ color: '#8d8f8e', rough: 0.92 }), pad = s.mats.plain({ color: '#3a3c3d', rough: 0.95 }), steel = s.mats.surface('brushed', { color: '#b4b7b9' }), y = -h - 0.0085, z = -d * 0.1
  return new Parts().add(coat, at(extrude(rrect(w + 0.012, d + 0.012, 0.032), h + 0.004, { holes: [rrect(w + 0.005, d + 0.005, 0.029)] }), 0, y + (h + 0.004) / 2, 0, -Math.PI / 2), at(extrude(rrect(w + 0.012, d + 0.012, 0.032), 0.0016), 0, y, 0, -Math.PI / 2))
    .add(pad, at(softBox(w * 0.62, h * 0.55, 0.005, 0.002), 0, -h * 0.5, d / 2 + 0.0075), at(softBox(0.005, h * 0.55, d * 0.6, 0.002), w / 2 + 0.0075, -h * 0.5, 0), at(softBox(0.005, h * 0.55, d * 0.6, 0.002), -w / 2 - 0.0075, -h * 0.5, 0))
    .add(steel, at(lathe([[0, 0], [0.052, 0], [0.052, -0.004], [0.04, -0.007], [0.03, -0.03], [0.03, -0.034]].reverse() as V2[], 32, 0.5), 0, y - 0.001, z), at(cyl(0.019, 0.019, 0.1, 24), 0, y - 0.083, z)).add(s.mats.plain({ color: '#d8d6cf', rough: 0.5 }), at(cyl(0.0305, 0.0305, 0.016, 10, 'y', 0.002), 0, y - 0.039, z))
}
