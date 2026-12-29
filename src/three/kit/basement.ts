import * as THREE from 'three'
import { at, box, cyl, extrude, merge, mergeVertices, metricUV, pipe, rng, softBox, tube, type V3 } from './geo'
import { smooth, type FieldItem, type Stage } from '../engine/stage'
import type { LitMaterial } from '../engine/materials'

/**
 * Below grade: glass-wool blankets coming off the block, stains and salts on the wall, and a concrete floor that is sawn,
 * broken out, dug, piped, bedded and poured again. Floor parts take outlines as [x, z] in metres, y = 0 is the top of the slab.
 */
type V2 = [number, number]
type Geo = THREE.BufferGeometry

/** Smooth random field, 0..1, about one bump per unit */
export function field2(seed: number) {
  const hash = (a: number, b: number) => { const q = Math.sin(a * 127.1 + b * 311.7 + seed * 7.13) * 43758.5453; return q - Math.floor(q) }
  const one = (x: number, y: number) => { const i = Math.floor(x), j = Math.floor(y), a = smooth(x - i), b = smooth(y - j); return (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b }
  return (x: number, y: number, n = 3) => { let v = 0, k = 0.5, sum = 0; for (let i = 0; i < n; i++) { v += k * one(x * 2 ** i + i * 5.3, y * 2 ** i); sum += k; k *= 0.5 } return v / sum }
}
/** Bent grid surface: f gives the point for u, v in 0..1 and its texture place in metres */
function sheet(nu: number, nv: number, f: (u: number, v: number) => [V3, V2], flip = false): Geo {
  const pos: number[] = [], uv: number[] = [], idx: number[] = []
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const [p, t] = f(i / nu, j / nv); pos.push(...p); uv.push(...t); if (i < nu && j < nv) { const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; idx.push(...(flip ? [a, c, b, b, c, d] : [a, b, c, b, d, c])) } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g
}

// ---- walls ------------------------------------------------------------------------------------------

/** Irregular patch on a surface facing +z: damp, salts, a smear. A low mound whose rim runs out below the surface. `uv` lines its texture up with the wall. */
export function stain(s: Stage, w: number, h: number, m: LitMaterial, o: { seed?: number; uv?: V2; lift?: number; cover?: number; fine?: number } = {}): THREE.Mesh {
  const n = field2(o.seed ?? 1), nx = Math.min(170, Math.round(w / 0.013)), ny = Math.min(170, Math.round(h / 0.013)), k = o.lift ?? 0.0016, f = o.fine ?? 0.3, [a, b] = o.uv ?? [0, 0]
  const g = sheet(nx, ny, (u, v) => { const x = (u - 0.5) * w, y = (v - 0.5) * h, e = Math.hypot(2 * u - 1, 2 * v - 1); const q = (1 - f) * n(x * 2.6, y * 2.6, 3) + f * n(x * 19 + 7, y * 19, 3); return [[x, y, k * Math.max(-1.5, Math.min(1, (q + (o.cover ?? 0.3) - 0.5 - 0.7 * e ** 2) * 3))], [x + a, y + b]] })
  const q = s.mesh(g, m); q.castShadow = false; return q
}

/**
 * The surface underneath once more, its colour multiplied by `by` in irregular patches with soft edges: damp and salts on block,
 * dust and slurry on a slab. XY plane facing +z; the material needs `vertexColors`; `skip` leaves out what is not there any more.
 */
export function tint(s: Stage, w: number, h: number, m: LitMaterial, by: V3, o: { seed?: number; uv?: V2; cover?: number; fine?: number; soft?: number; step?: number; skip?: (x: number, y: number) => boolean } = {}): THREE.Mesh {
  const n = field2(o.seed ?? 1), st = Math.max(o.step ?? 0.02, w / 260, h / 260), nx = Math.round(w / st), ny = Math.round(h / st), f = o.fine ?? 0.35, [a, b] = o.uv ?? [0, 0], g = sheet(nx, ny, (u, v) => { const x = (u - 0.5) * w, y = (v - 0.5) * h; return [[x, y, 0], [x + a, y + b]] }), p = g.attributes.position, c = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), e = Math.max(Math.hypot((2 * x) / w, (2 * y) / h), Math.max(Math.abs((2 * x) / w), Math.abs((2 * y) / h)) ** 8), q = (1 - f) * n(x * 2.4, y * 2.4, 3) + f * n(x * 15 + 7, y * 15, 3), t = smooth(Math.max(0, Math.min(1, ((q + (o.cover ?? 0.3) - 0.5 - 0.75 * e ** 2) * 2) / (o.soft ?? 0.5)))); for (let k = 0; k < 3; k++) c[i * 3 + k] = 1 + (by[k] - 1) * t }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3))
  if (o.skip) { const I = g.index!.array, k: number[] = []; for (let i = 0; i < I.length; i += 3) { const x = (p.getX(I[i]) + p.getX(I[i + 1]) + p.getX(I[i + 2])) / 3, y = (p.getY(I[i]) + p.getY(I[i + 1]) + p.getY(I[i + 2])) / 3; if (!o.skip(x, y)) k.push(I[i], I[i + 1], I[i + 2]) } g.setIndex(k) }
  const q = s.mesh(g, m); q.castShadow = false; return q
}

export interface LimpOptions { /** Thickness */ t?: number; /** 0: loose, about 0.05: badly crumpled */ crush?: number; /** 0: clean edges, 1: torn to shreds */ ragged?: number; seed?: number; seg?: number; /** Foil on the left instead */ turn?: boolean }
/**
 * Length of foil-faced glass wool, hanging, folded over or lying in a heap. `path` is its cross-section as [out, up]; it is swept
 * across x. The foil is on the right-hand side of the path, the wool on the left. Nothing sinks below y = 0.
 */
export function limp(s: Stage, path: V2[], w: number, foil: LitMaterial, wool: LitMaterial, o: LimpOptions = {}): THREE.Group {
  const c = new THREE.CatmullRomCurve3(path.map(([a, b]) => new THREE.Vector3(a, b, 0)), false, 'centripetal'), L = c.getLength(), sg = o.seg ?? 0.026, nt = Math.max(8, Math.round(L / sg)), nx = Math.max(5, Math.round(w / sg)), T = o.t ?? 0.07, K = o.crush ?? 0.02, R = o.ragged ?? 0, n = field2((o.seed ?? 1) * 1.37 + 3), P = new THREE.Vector3(), D = new THREE.Vector3()
  const ridge = (x: number, y: number) => 1 - Math.abs(2 * n(x, y, 2) - 1)
  const pt = (u: number, v: number, side: 1 | -1): [V3, V2] => {
    const a = 2 * u - 1, X = a * w * 0.5 * (1 - R * 0.75 * n(v * L * 7 + (a > 0 ? 40 : 0), 3.3, 3) * Math.abs(a)), cut = 1 - R * 0.55 * n(u * w * 9, 9.1, 3), t = Math.min(1, v * cut)
    c.getPointAt(t, P); c.getTangentAt(t, D); const m = o.turn ? -1 : 1, nx1 = D.y * m, ny1 = -D.x * m, e = Math.sqrt(Math.max(0, 1 - Math.abs(a) ** 7)) * Math.sqrt(Math.max(0, 1 - Math.abs(2 * v - 1) ** 14))
    const th = T * (0.12 + 0.88 * e) * (0.5 + 0.7 * n(X * 3.1 + 11, t * L * 3.1, 2)), sway = K * 2 * (n(X * 2.3, t * L * 2.3 + 20, 2) - 0.5), wr = side * (side > 0 ? K * 0.55 * ridge(X * 5 + 3, t * L * 5) + 0.0025 * ridge(X * 26, t * L * 26) : 0.35 * T * (n(X * 15, t * L * 15, 3) - 0.5) * e)
    const q = side * th * 0.5 + sway + wr; return [[X, Math.max(side > 0 ? 0.004 : 0.003, P.y + ny1 * q + K * 1.2 * (n(X * 1.7 + 60, t * L * 1.5, 2) - 0.5)), P.x + nx1 * q], [X, t * L]]
  }
  const edge = (u: number) => sheet(1, nt, (q, v) => { const [p, t] = pt(u, v, q > 0.5 ? 1 : -1); return [p, [t[0] + q * T, t[1]]] }, u > 0.5), g = new THREE.Group()
  const back = merge([sheet(nx, nt, (u, v) => pt(u, v, -1), true), edge(0), edge(1), sheet(nx, 1, (u, q) => { const [p, t] = pt(u, 1, q > 0.5 ? -1 : 1); return [p, [t[0], t[1] + q * T]] })])
  const two = (m: LitMaterial) => { const k = s.mats.copy(m); k.side = THREE.DoubleSide; return k }
  g.add(s.mesh(sheet(nx, nt, (u, v) => pt(u, v, 1)), two(foil)), s.mesh(back, two(wool))); return g
}
/** Cross-section of a blanket rolled up on the floor, foil out: for `limp` */
export function rolled(r = 0.17, turns = 2.6, tail = 0.25): V2[] { const p: V2[] = [], n = Math.round(turns * 10); for (let i = 0; i <= n; i++) { const a = (i / 10) * 6.283, q = 0.045 + (r - 0.045) * (i / n); p.push([Math.sin(a - turns * 6.283) * q, r + 0.03 + -Math.cos(a - turns * 6.283) * q]) } if (tail) p.push([-tail * 0.6, 0.032], [-tail, 0.03]); return p }
/** Wisps of glass wool lying about */
export function tufts(s: Stage, spots: V3[], m: LitMaterial, size = 0.05, seed = 2): THREE.InstancedMesh {
  const r = rng(seed), n = field2(seed), g = mergeVertices(new THREE.IcosahedronGeometry(1, 5).deleteAttribute('uv').deleteAttribute('normal')), p = g.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3()
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = 0.45 + 1.1 * n(v.x * 2 + v.z * 1.3 + 9, v.y * 2 + v.z + 4, 3); p.setXYZ(i, v.x * k, v.y * k * 0.55, v.z * k) } g.computeVertexNormals()
  return s.field(metricUV(g), m, spots.map((q) => { const k = size * (0.35 + 1.5 * r() ** 2); return { p: [q[0], q[1] + k * 0.3, q[2]] as V3, r: [r() - 0.5, r() * 6.28, r() - 0.5] as V3, s: [k * (0.7 + r()), k * (0.5 + 0.5 * r()), k * (0.7 + r())] as V3 } }), { uvJitter: [0.8, 0.8] })
}

// ---- opening the slab ---------------------------------------------------------------------------------

/** Outline turned into closely spaced points, each with the direction to the inside */
function trace(o: V2[], step: number): { p: V2; n: V2 }[] {
  const area = o.reduce((a, q, i) => { const b = o[(i + 1) % o.length]; return a + q[0] * b[1] - b[0] * q[1] }, 0), sg = area > 0 ? 1 : -1, out: { p: V2; n: V2 }[] = []
  const nor = o.map((q, i): V2 => { const b = o[(i + 1) % o.length], l = Math.hypot(b[0] - q[0], b[1] - q[1]); return [(-sg * (b[1] - q[1])) / l, (sg * (b[0] - q[0])) / l] })
  o.forEach((q, i) => { const b = o[(i + 1) % o.length], l = Math.hypot(b[0] - q[0], b[1] - q[1]), k = Math.max(1, Math.round(l / step)), m = nor[(i + o.length - 1) % o.length]; for (let j = 0; j < k; j++) out.push({ p: [q[0] + ((b[0] - q[0]) * j) / k, q[1] + ((b[1] - q[1]) * j) / k], n: j ? nor[i] : [nor[i][0] + m[0], nor[i][1] + m[1]] }) })
  return out
}
export const inside = (o: V2[], x: number, z: number) => { let c = false; for (let i = 0, j = o.length - 1; i < o.length; j = i++) if (o[i][1] > z !== o[j][1] > z && x < ((o[j][0] - o[i][0]) * (z - o[i][1])) / (o[j][1] - o[i][1]) + o[i][0]) c = !c; return c }
const boundsOf = (o: V2[]) => [Math.min(...o.map((q) => q[0])), Math.min(...o.map((q) => q[1])), Math.max(...o.map((q) => q[0])), Math.max(...o.map((q) => q[1]))]
/** Flat floor polygon with holes, seen from above. Textures lie as on `plane(.., 'y')`. */
export function floorShape(o: V2[], holes: V2[][] = []): Geo {
  const v = (q: V2[]) => q.map(([x, z]) => new THREE.Vector2(x, -z)), sh = new THREE.Shape(v(o)); for (const h of holes) sh.holes.push(new THREE.Path(v(h)))
  return metricUV(new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2), 'x')
}
/** The saw cut: a dark kerf along the outline, run a little past every corner */
export function kerf(s: Stage, o: V2[], over = 0.08): THREE.Mesh {
  const g = o.map((q, i) => { const b = o[(i + 1) % o.length], l = Math.hypot(b[0] - q[0], b[1] - q[1]) + 2 * over; return at(box(l, 0.001, 0.0045, { bevel: 0 }), (q[0] + b[0]) / 2, 0.0014, (q[1] + b[1]) / 2, 0, -Math.atan2(b[1] - q[1], b[0] - q[0])) })
  const m = s.mesh(merge(g), s.mats.plain({ color: '#1d1b19', rough: 0.95 })); m.castShadow = false; return m
}
/**
 * Sides and bottom of the opening: a clean sawn edge at the top, broken concrete with bits of wire mesh under it, then soil.
 * `depth` is how far down the crew has got; `bed` what they stand on.
 */
export function pit(s: Stage, o: V2[], q: { depth: number; bed: LitMaterial; slab?: number; seed?: number; stones?: number; rough?: number }): THREE.Group {
  const g = new THREE.Group(), t = q.slab ?? 0.1, n = field2(q.seed ?? 4), r = rng((q.seed ?? 4) * 11), T = trace(o, 0.028), D = q.depth
  const off = T.map((_, i) => { const k = i * 0.028; return [0, 0.002 * r(), (n(k * 9, 1, 3) - 0.45) * 0.05 + 0.012 * r(), (n(k * 7, 4, 3) - 0.35) * 0.06 + 0.014 * r(), -0.03 + 0.03 * n(k * 4, 7, 2), 0.02 * n(k * 3, 11, 3), 0.03 + 0.07 * n(k * 3, 14, 3), 0.05 + 0.09 * n(k * 2.4, 17, 3)] })
  const Y = [0, -t * 0.42, -t * 0.55, -t, -t - 0.004, -t - (D - t) * 0.35, -t - (D - t) * 0.7, -D - 0.03].map((y) => Math.max(y, -D - 0.03))
  const strip = (a: number, b: number, flat: boolean): Geo => {
    const pos: number[] = [], pt = (i: number, k: number): V3 => { const w = T[i % T.length], d = off[i % T.length][k]; return [w.p[0] + w.n[0] * d, Y[k] + (k > 1 && k < 4 ? 0.008 * (n(i * 0.3, k * 5, 2) - 0.5) : 0), w.p[1] + w.n[1] * d] }
    for (let k = a; k < b; k++) { if (Y[k] <= Y[k + 1] + 1e-5) continue; for (let i = 0; i < T.length; i++) { const A = pt(i, k), B = pt(i + 1, k), C = pt(i, k + 1), E = pt(i + 1, k + 1); pos.push(...A, ...C, ...B, ...B, ...C, ...E) } }
    let m: Geo = new THREE.BufferGeometry(); m.setAttribute('position', new THREE.Float32BufferAttribute(pos.length ? pos : [0, 0, 0, 0, 0, 0, 0, 0, 0], 3)); if (!flat) m = mergeVertices(m, 1e-4); m.computeVertexNormals(); return metricUV(m)
  }
  const two = (m: LitMaterial) => { const k = s.mats.copy(m); k.side = THREE.DoubleSide; return k }
  g.add(s.mesh(strip(0, 1, false), two(s.mats.surface('concrete', { color: '#d9d4ca', scale: 0.4 }))), s.mesh(strip(1, 3, true), two(s.mats.surface('gravel', { color: '#c9c2b4', scale: 0.35, normal: 0.6 }))))
  if (D > t + 0.02) g.add(s.mesh(strip(3, 7, false), two(s.mats.surface('soil', { color: '#d9b592', scale: 0.7 }))))
  const [x0, z0, x1, z1] = boundsOf(o), bw = x1 - x0 + 0.1, bd = z1 - z0 + 0.1, h = q.rough ?? 0.03, y = (x: number, z: number) => -D + h * (n(x * 3 + 30, z * 3, 3) - 0.5) * 2
  g.add(s.mesh(sheet(Math.round(bw / 0.045), Math.round(bd / 0.045), (u, v) => { const x = x0 - 0.05 + u * bw, z = z0 - 0.05 + v * bd; return [[x, y(x, z), z], [x, z]] }, true), two(q.bed)))
  if (q.stones) { const f: FieldItem[] = []; for (let i = 0; i < q.stones; i++) { const x = x0 + r() * (x1 - x0), z = z0 + r() * (z1 - z0); if (!inside(o, x, z)) continue; const k = 0.006 + 0.011 * r(); f.push({ p: [x, y(x, z) + k * 0.35, z], r: [r() * 6, r() * 6, r() * 6], s: [k * 1.25, k * 0.8, k], color: ['#ffffff', '#d8d2c6', '#b9b4ab', '#e9e2d4', '#a49c90'][Math.floor(r() * 5)] }) } s.field(pebble(), s.mats.surface('concrete', { color: '#d6d0c6', scale: 0.2 }), f, { uvJitter: [1, 1] }, g) }
  // ends of the wire mesh in the old slab
  const wires: FieldItem[] = T.filter((_, i) => i % 6 === 2).map((w, i) => ({ p: [w.p[0] + w.n[0] * 0.012, -t * 0.6, w.p[1] + w.n[1] * 0.012], r: [0, -Math.atan2(w.n[1], w.n[0]) + (r() - 0.5) * 0.7, (r() - 0.5) * 0.8], s: [0.5 + r(), 1, 1], color: i % 2 ? '#ffffff' : '#c9b8a8' }))
  s.field(cyl(0.0018, 0.0018, 0.07, 6, 'x'), s.mats.plain({ color: '#6d4630', rough: 0.85, metal: 0.3 }), wires, {}, g); return g
}
const pebble = (): Geo => { const g = mergeVertices(new THREE.IcosahedronGeometry(1, 2).deleteAttribute('uv').deleteAttribute('normal')), p = g.attributes.position as THREE.BufferAttribute, n = field2(8); for (let i = 0; i < p.count; i++) { const k = 0.75 + 0.5 * n(p.getX(i) * 1.6 + 5, p.getY(i) * 1.6 + p.getZ(i) + 5, 2); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k) } g.computeVertexNormals(); return metricUV(g) }
/** Loose stones on the flat, for spilled gravel and bits of soil */
export function pebbles(s: Stage, spots: V3[], m: LitMaterial, size = 0.012, seed = 5): THREE.InstancedMesh { const r = rng(seed); return s.field(pebble(), m, spots.map((q) => { const k = size * (0.35 + 1.1 * r() ** 2); return { p: [q[0], q[1] + k * 0.5, q[2]] as V3, r: [r() * 6, r() * 6, r() * 6] as V3, s: [k * 1.2, k * 0.8, k] as V3 } }), { uvJitter: [1, 1] }) }
/** Heap of dug soil or gravel, lying at its natural slope, with clods rolled down to the foot */
export function mound(s: Stage, rx: number, rz: number, h: number, m: LitMaterial, o: { seed?: number; clods?: number; size?: number; clod?: LitMaterial } = {}): THREE.Group {
  const n = field2(o.seed ?? 3), r = rng((o.seed ?? 3) * 5), g = new THREE.Group(), H = (x: number, z: number) => { const a = Math.atan2(z / rz, x / rx), e = Math.hypot(x / rx, z / rz) / (0.82 + 0.36 * n(Math.cos(a) * 1.4 + 5, Math.sin(a) * 1.4 + 5, 2)); return h * (1.02 - Math.sqrt(e * e + 0.03)) + 0.1 * h * (n(x * 7, z * 7, 3) - 0.5) * (1.3 - Math.min(1, e)) + 0.022 * (n(x * 28, z * 28, 2) - 0.5) }
  const W = rx * 2.6, D = rz * 2.6; g.add(s.mesh(sheet(Math.min(110, Math.round(W / 0.02)), Math.min(110, Math.round(D / 0.02)), (u, v) => { const x = (u - 0.5) * W, z = (v - 0.5) * D; return [[x, Math.max(-0.03, H(x, z)), z], [x, z]] }, true), m))
  const f: V3[] = []; for (let i = 0; i < (o.clods ?? 160); i++) { const a = r() * 6.283, q = 0.35 + 0.95 * Math.sqrt(r()), x = Math.cos(a) * rx * q, z = Math.sin(a) * rz * q; f.push([x, Math.max(0, H(x, z)) - 0.004, z]) } const b = pebbles(s, f, o.clod ?? m, o.size ?? 0.026, o.seed); g.add(b); return g
}
/** Concrete just placed or already set, filling the outline flush, with a skim feathered over the old edges */
export function pour(s: Stage, o: V2[], m: LitMaterial, seed = 1): THREE.Group {
  const g = new THREE.Group(), r = rng(seed * 3), a = s.mesh(floorShape(o), m, [0, 0.0016, 0]); a.castShadow = false; g.add(a)
  o.forEach((q, i) => { const b = o[(i + 1) % o.length], l = Math.hypot(b[0] - q[0], b[1] - q[1]), yaw = -Math.atan2(b[1] - q[1], b[0] - q[0]); for (let k = 0.2; k < l; k += 0.5) { const t = k / l, x = q[0] + (b[0] - q[0]) * t, z = q[1] + (b[1] - q[1]) * t, w = stain(s, 0.75 + 0.4 * r(), 0.09 + 0.07 * r(), m, { seed: seed + i * 7 + k * 3, uv: [x, z], lift: 0.0012, cover: 0.42 }); w.rotation.set(-Math.PI / 2, 0, yaw); w.position.set(x, 0.0012, z); g.add(w) } })
  return g
}

// ---- tools --------------------------------------------------------------------------------------------

/** Electric demolition hammer lying on its side, chisel toward +x */
export function breaker(s: Stage): THREE.Group {
  const g = new THREE.Group(), y = 0.075; g.add(s.mesh(merge([at(cyl(0.062, 0.068, 0.3, 28, 'x', 0.012), -0.02, y, 0), at(softBox(0.16, 0.13, 0.19, 0.03), -0.2, y, 0.01)]), s.mats.plain({ color: '#1f5f6e', rough: 0.5 })))
  g.add(s.mesh(merge([at(cyl(0.045, 0.05, 0.11, 24, 'x', 0.006), 0.18, y, 0), at(cyl(0.034, 0.034, 0.06, 20, 'x', 0.004), 0.26, y, 0), pipe([[-0.27, y, -0.06], [-0.38, y, -0.07], [-0.4, y, 0.08], [-0.27, y, 0.08]], 0.017, 0.05), pipe([[0.1, y, 0], [0.1, y, 0.12], [0.1, y + 0.0, 0.2]], 0.015, 0.02)]), s.mats.plain({ color: '#1d1f21', rough: 0.6 })))
  g.add(s.mesh(merge([at(cyl(0.0145, 0.0145, 0.36, 6, 'x'), 0.45, y - 0.012, 0, 0, 0, -0.05), at(box(0.09, 0.012, 0.045, { bevel: 0.004 }), 0.66, y - 0.028, 0, 0, 0, -0.05)]), s.mats.plain({ color: '#6f6d69', rough: 0.45, metal: 0.9 })))
  g.add(s.mesh(tube([[-0.3, 0.06, 0.02], [-0.45, 0.02, 0.1], [-0.6, 0.008, 0.35], [-0.35, 0.007, 0.6], [0.2, 0.007, 0.75], [0.9, 0.007, 0.7]], 0.0055, { radial: 8 }), s.mats.plain({ color: '#191a1b', rough: 0.6 }))); return g
}
/** Walk-behind saw for concrete: blade guard on the right, motor on top, handles toward +z. Origin under the blade. */
export function slabSaw(s: Stage): THREE.Group {
  const g = new THREE.Group(), arc: V2[] = Array.from({ length: 19 }, (_, i) => { const a = (i / 18) * Math.PI; return [Math.cos(a) * 0.2, 0.05 + Math.sin(a) * 0.2] })
  g.add(s.mesh(merge([at(extrude([...arc, [-0.2, 0.02], [0.2, 0.02]], 0.05, { bevel: 0.006 }), 0, 0, 0, 0, Math.PI / 2), at(box(0.34, 0.03, 0.56), -0.23, 0.2, 0.1), at(box(0.03, 0.16, 0.5), -0.08, 0.14, 0.1), at(box(0.03, 0.16, 0.5), -0.38, 0.14, 0.1)]), s.mats.plain({ color: '#c2571d', rough: 0.5 })))
  g.add(s.mesh(at(cyl(0.175, 0.175, 0.003, 48, 'x'), 0, 0.115, 0), s.mats.surface('brushed', { color: '#a9a8a2', rough: 1.6 })))
  g.add(s.mesh(merge([at(cyl(0.1, 0.1, 0.24, 30, 'x', 0.01), -0.23, 0.33, 0.02), at(softBox(0.15, 0.07, 0.13, 0.015), -0.23, 0.45, 0.02), ...[[-0.41, -0.1], [-0.05, 0.32], [-0.41, 0.32]].map(([x, z]) => at(cyl(0.065, 0.065, 0.035, 26, 'x', 0.006), x, 0.065, z))]), s.mats.plain({ color: '#26282a', rough: 0.55 })))
  g.add(s.mesh(merge([...[-0.36, -0.1].map((x) => pipe([[x, 0.21, 0.3], [x, 0.55, 0.52], [x, 0.93, 0.72], [x, 0.95, 0.86]], 0.013, 0.08)), at(cyl(0.012, 0.012, 0.27, 12, 'x'), -0.23, 0.6, 0.55)]), s.mats.plain({ color: '#6f7274', rough: 0.4, metal: 0.8 })))
  g.add(s.mesh(tube([[0.02, 0.24, 0.03], [0.03, 0.34, 0.2], [-0.05, 0.3, 0.45], [0.08, 0.02, 0.7], [0.5, 0.012, 1.0], [1.3, 0.012, 1.1]], 0.008, { radial: 8 }), s.mats.plain({ color: '#3f6e46', rough: 0.55 }))); return g
}
/** Two-wheeled hand truck standing upright, plate toward +z */
export function handTruck(s: Stage): THREE.Group {
  const g = new THREE.Group(); g.add(s.mesh(merge([...[-0.17, 0.17].map((x) => pipe([[x, 0.05, 0], [x, 1.05, 0], [x, 1.25, -0.09], [x * 0.4, 1.3, -0.12]], 0.014, 0.09)), ...[0.25, 0.55, 0.85, 1.05].map((y) => at(box(0.34, 0.03, 0.012), 0, y, 0)), at(box(0.36, 0.006, 0.2), 0, 0.012, 0.1), at(cyl(0.009, 0.009, 0.46, 12, 'x'), 0, 0.12, -0.12), ...[-0.15, 0.15].map((x) => tube([[x, 0.3, 0], [x, 0.12, -0.12]], 0.008, { straight: true, seg: 1 }))]), s.mats.plain({ color: '#8f2a22', rough: 0.5, metal: 0.3 })))
  g.add(s.mesh(merge([-0.24, 0.24].map((x) => at(cyl(0.12, 0.12, 0.05, 30, 'x', 0.016), x, 0.12, -0.12))), s.mats.plain({ color: '#1d1d1e', rough: 0.75 }))); return g
}
/** Sacks of concrete mix, stacked crosswise */
export function sacks(s: Stage, n = 6, seed = 2): THREE.Mesh { const r = rng(seed), k = field2(seed), one = (i: number) => { const g = softBox(0.4, 0.1, 0.27, 0.045, 6), p = g.attributes.position as THREE.BufferAttribute; for (let j = 0; j < p.count; j++) { const x = p.getX(j), z = p.getZ(j); p.setY(j, p.getY(j) * (0.86 + 0.35 * k(x * 6 + i * 3, z * 6, 2)) - 0.015 * (1 - (x / 0.2) ** 2)) } g.computeVertexNormals(); return g }; return s.mesh(merge(Array.from({ length: n }, (_, i) => { const l = Math.floor(i / 2), a = l % 2; return at(one(i), a ? 0 : (i % 2 ? 0.0 : 0.0), 0.05 + l * 0.088, a ? (i % 2 ? 0.17 : -0.17) * 0.8 : (i % 2 ? 0.15 : -0.15), 0, (a ? Math.PI : 0) + (r() - 0.5) * 0.16) })), s.mats.surface('drywall', { color: '#b7a88f', rough: 1 })) }
/** Shallow mixing tub; `mix`: what is in it */
export function mixTub(s: Stage, mix?: LitMaterial): THREE.Group {
  const g = new THREE.Group(), ringAt = (w: number, l: number, y: number, n = 36): V3[] => Array.from({ length: n }, (_, i) => { const a = (i / n) * 6.2832, c = Math.cos(a), d = Math.sin(a), q = (Math.abs(c) ** 6 + Math.abs(d) ** 6) ** (-1 / 6); return [c * q * w, y, d * q * l] }), R = [ringAt(0.4, 0.25, 0), ringAt(0.46, 0.31, 0.2), ringAt(0.49, 0.34, 0.2), ringAt(0.455, 0.305, 0.195), ringAt(0.395, 0.245, 0.006)], pos: number[] = []
  for (let j = 0; j < 4; j++) for (let i = 0; i < 36; i++) { const a = R[j][i], b = R[j][(i + 1) % 36], c = R[j + 1][(i + 1) % 36], d = R[j + 1][i]; pos.push(...a, ...d, ...c, ...a, ...c, ...b) } for (let i = 1; i < 35; i++) pos.push(...R[4][0], ...R[4][i + 1], ...R[4][i])
  const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); q.computeVertexNormals(); g.add(s.mesh(metricUV(q), s.mats.plain({ color: '#232527', rough: 0.55 })))
  if (mix) { const n = field2(3); g.add(s.mesh(sheet(40, 28, (u, v) => { const x = (u - 0.5) * 0.86, z = (v - 0.5) * 0.56; return [[x, 0.1 + 0.05 * n(x * 5, z * 5, 3) + 0.05 * x, z], [x, z]] }, true), mix)) } return g
}
/** Steel finishing trowel and wooden float, side by side */
export function trowels(s: Stage): THREE.Group {
  const g = new THREE.Group(), w = s.mats.surface('pineOld'); g.add(s.mesh(merge([at(box(0.35, 0.0015, 0.1, { bevel: 0 }), 0, 0.004, 0), at(box(0.2, 0.008, 0.02), 0, 0.01, 0), at(cyl(0.004, 0.004, 0.05, 8), -0.05, 0.035, 0)]), s.mats.surface('brushed', { color: '#a7a9aa', rough: 1.5 })), s.mesh(merge([at(cyl(0.014, 0.017, 0.14, 16, 'x', 0.004), 0.0, 0.066, 0), at(box(0.38, 0.018, 0.1), 0.16, 0.009, 0.24, 0, 0.5), at(softBox(0.14, 0.035, 0.03, 0.012), 0.16, 0.055, 0.24, 0, 0.5)]), w)); return g
}
/** Bucket heaped with broken concrete */
export const spoil = (s: Stage, m: LitMaterial, seed = 3): THREE.InstancedMesh => { const r = rng(seed); return pebbles(s, Array.from({ length: 16 }, () => { const a = r() * 6.283, q = 0.1 * Math.sqrt(r()); return [Math.cos(a) * q, 0.29 + 0.05 * r() + 0.05 * (1 - q * 10), Math.sin(a) * q] as V3 }), m, 0.075, seed) }
