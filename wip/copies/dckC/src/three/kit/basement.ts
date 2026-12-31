import * as THREE from 'three'
import { at, box, cyl, extrude, lathe, merge, mergeVertices, metricUV, pipe, rng, softBox, tube, type V3 } from './geo'
import { smooth, type FieldItem, type Stage } from '../engine/stage'
import type { LitMaterial } from '../engine/materials'
import { letters, tone, type Pvc } from './cellar'
import { Parts } from './furniture'
import { scan } from './scans'
import { TessellateModifier } from 'three/examples/jsm/modifiers/TessellateModifier.js'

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

/** How strongly a `tint` of w by h colours the point x, y in its plane: 0 to 1, nothing left at its rim */
export function tintAmount(w: number, h: number, o: { seed?: number; cover?: number; fine?: number; soft?: number }): (x: number, y: number) => number {
  const n = field2(o.seed ?? 1), f = o.fine ?? 0.35
  return (x, y) => { const a = Math.abs((2 * x) / w), b = Math.abs((2 * y) / h), e = Math.max(Math.hypot(a, b), Math.max(a, b) ** 8), q = (1 - f) * n(x * 2.4, y * 2.4, 3) + f * n(x * 15 + 7, y * 15, 3); return a >= 1 || b >= 1 ? 0 : smooth(Math.max(0, Math.min(1, ((q + (o.cover ?? 0.3) - 0.5 - 0.75 * e ** 2) * 2) / (o.soft ?? 0.5)))) * smooth(Math.min(1, 7 * (1 - Math.max(a, b)))) }
}
/**
 * The surface underneath once more, its colour multiplied by `by` in irregular patches with soft edges: damp and salts on block,
 * dust and slurry on a slab. XY plane facing +z; the material needs `vertexColors`; `skip` leaves out what is not there any more.
 */
export function tint(s: Stage, w: number, h: number, m: LitMaterial, by: V3, o: { seed?: number; uv?: V2; cover?: number; fine?: number; soft?: number; step?: number; /** Openings in the floor, in the plane of the patch: its edge follows theirs */ skip?: V2[][]; /** Factor of a patch lying below, which this one would hide */ under?: (x: number, y: number) => V3 } = {}): THREE.Mesh {
  const amount = tintAmount(w, h, o), st = Math.max(o.step ?? 0.02, w / 260, h / 260), nx = Math.round(w / st), ny = Math.round(h / st), [a, b] = o.uv ?? [0, 0], g = sheet(nx, ny, (u, v) => { const x = (u - 0.5) * w, y = (v - 0.5) * h; return [[x, y, 0], [x + a, y + b]] }), p = g.attributes.position, c = new Float32Array(p.count * 3)
  if (o.skip) {
    const near = 2.2 * Math.max(w / nx, h / ny), out = new Uint8Array(p.count), I = g.index!.array, k: number[] = []
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), q = o.skip.find((l) => inside(l, x, y)); if (!q) continue; out[i] = 1; let d = near, bx = x, by = y; q.forEach(([ax, ay], j) => { const [cx, cy] = q[(j + 1) % q.length], t = Math.max(0, Math.min(1, ((x - ax) * (cx - ax) + (y - ay) * (cy - ay)) / ((cx - ax) ** 2 + (cy - ay) ** 2))), u = ax + (cx - ax) * t, v = ay + (cy - ay) * t, l = Math.hypot(u - x, v - y); if (l < d) { d = l; bx = u; by = v } }); if (d < near) p.setXY(i, bx, by) }
    for (let i = 0; i < I.length; i += 3) if (!(out[I[i]] && out[I[i + 1]] && out[I[i + 2]])) k.push(I[i], I[i + 1], I[i + 2]); g.setIndex(k)
  }
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), t = amount(x, y), q = o.under?.(x, y); for (let k = 0; k < 3; k++) c[i * 3 + k] = (1 + (by[k] - 1) * t) * (q ? q[k] : 1) }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3))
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
    const th = T * (0.12 + 0.88 * e) * (0.5 + 0.7 * n(X * 3.1 + 11, t * L * 3.1, 2)), sway = K * 2 * (n(X * 2.3, t * L * 2.3 + 20, 2) - 0.5), wr = side * (side > 0 ? K * 0.55 * ridge(X * 5 + 3, t * L * 5) + 0.012 * ridge(X * 4 + 50, t * L * 17) ** 5 + 0.004 * ridge(X * 26, t * L * 26) - 0.02 * crease(n, X, t * L) : 0.35 * T * (n(X * 15, t * L * 15, 3) - 0.5) * e)
    const q = side * th * 0.5 + sway + wr; return [[X, Math.max(side > 0 ? 0.004 : 0.003, P.y + ny1 * q + K * 1.2 * (n(X * 1.7 + 60, t * L * 1.5, 2) - 0.5)), P.x + nx1 * q], [X, t * L]]
  }
  const front = sheet(nx, nt, (u, v) => pt(u, v, 1)); front.setAttribute('color', grimy(front, n, (x, y) => y))
  const edge = (u: number) => sheet(1, nt, (q, v) => { const [p, t] = pt(u, v, q > 0.5 ? 1 : -1); return [p, [t[0] + q * T, t[1]]] }, u > 0.5), g = new THREE.Group()
  const back = merge([sheet(nx, nt, (u, v) => pt(u, v, -1), true), edge(0), edge(1), sheet(nx, 1, (u, q) => { const [p, t] = pt(u, 1, q > 0.5 ? -1 : 1); return [p, [t[0], t[1] + q * T]] })])
  const two = (m: LitMaterial) => { const k = s.mats.copy(m); k.side = THREE.DoubleSide; return k }
  g.add(s.mesh(front, two(foil)), s.mesh(back, two(wool))); return g
}
/** How sharply the facing is folded at a place, 0 to 1: a few long creases, crossing */
const crease = (n: ReturnType<typeof field2>, x: number, y: number) => Math.max((1 - Math.abs(2 * n(x * 2.6 + y * 1.1 + 31, y * 1.9 - x * 0.7, 2) - 1)) ** 14, (1 - Math.abs(2 * n(x * 1.5 - y * 2.7 + 71, y * 1.2 + x * 2.2, 2) - 1)) ** 16 * 0.8)
/** Years of cellar on the facing: runs down it, brown where it lay or stood on the floor, grey along the creases. `down`: which way the runs go */
function grimy(g: Geo, n: ReturnType<typeof field2>, down: (x: number, y: number) => number): THREE.BufferAttribute {
  const P = g.attributes.position, U = g.attributes.uv, c = new Float32Array(P.count * 3), st = (a: number, b: number, v: number) => smooth(Math.max(0, Math.min(1, (v - a) / (b - a))))
  for (let i = 0; i < P.count; i++) { const x = U.getX(i), y = U.getY(i), d = down(x, y), run = st(0.6, 0.8, n(x * 13 + 5, d * 1.3, 3)) * st(0.35, 0.6, n(x * 2 + 40, d * 2, 2)), low = st(0.1, 0.01, P.getY(i) + 0.08 * (n(x * 6, y * 6 + 9, 3) - 0.5)), k = Math.min(0.9, 0.6 * run + 0.6 * low + 0.45 * st(0.5, 0.76, n(x * 4 + 90, y * 4, 4)) + 0.4 * crease(n, x, y)), v = 1.04 - 0.14 * n(x * 1.6, y * 1.6 + 50, 3); c.set([v * (1 - 0.6 * k), v * (1 - 0.7 * k), v * (1 - 0.82 * k)], i * 3) }
  return new THREE.BufferAttribute(c, 3)
}
export interface RollOptions { r?: number; turns?: number; seed?: number; /** How far it has sunk in on itself, 0 to 1 */ flat?: number; /** Weight lying on it: where along its length, how deep */ press?: V2 }
/** Blanket rolled up in a hurry, facing out, along x with y = 0 under it: loose turns that do not end level, the facing longer than the wool, creased, split and dirty */
export function roll(s: Stage, w: number, foil: LitMaterial, wool: LitMaterial, o: RollOptions = {}): THREE.Group {
  const R = o.r ?? 0.17, turns = o.turns ?? 3, sd = o.seed ?? 1, F = o.flat ?? 0.12, E = turns * 6.283, n = field2(sd * 1.7 + 2), g = new THREE.Group(), [px, pd] = o.press ?? [0, 0], H = 2 * R * (1 - F), two = (m: LitMaterial) => { const k = s.mats.copy(m); k.side = THREE.DoubleSide; return k }
  const at0 = (a: number, X: number, out: number): V3 => {
    const k = a / E, q = 0.034 + (R - 0.05) * k ** 0.92 + 0.02 * (n(a * 0.55 + 3, X * 0.8, 2) - 0.5) + 0.03 * k * k * (n(a * 0.9 + 20, X * 1.9, 3) - 0.5), t = 0.016 + 0.016 * n(a * 1.4, X * 3 + 9, 2), h = a * R, cr = k * k * (0.022 * crease(n, X, h) - 0.013 * (1 - Math.abs(2 * n(X * 15 + 50, h * 5, 2) - 1)) ** 5 + 0.005 * (1 - Math.abs(2 * n(X * 21, h * 21, 2) - 1))), u = q + (out * t) / 2 - (out > 0 ? cr : 0) + 0.004 * (out < 0 ? n(X * 24, h * 24, 2) - 0.5 : 0), f = a - E - 2.5
    let y = u * Math.cos(f) * (1 - F) + H / 2; const top = H + 0.02 - pd * Math.exp(-(((X - px) / 0.17) ** 2)), d = 0.05; if (y < d) y = d * Math.exp((y - d) / d) + 0.001; if (y > top - d) y = top - d * Math.exp((top - d - y) / d)
    return [X, y, u * Math.sin(f) * (1 + 0.5 * F)]
  }
  // the turns shifted against each other at both ends
  const end = (a: number, e: 1 | -1, beyond: number) => e * (w / 2 + 0.085 * (n(a * 0.33 + (e > 0 ? 50 : 0), 5, 2) - 0.5) - 0.03 * (1 - a / E) + beyond * (0.4 + 1.2 * n(a * 3 + 7 * e, 6, 3)) + 0.012 * (n(a * 9, 8 * e, 2) - 0.5))
  const part = (a0: number, a1: number, na: number, nx: number, x0: (a: number) => number, x1: (a: number) => number, out: number) => { const q = sheet(na, nx, (u, v) => { const a = a0 + (a1 - a0) * u, X = x0(a) + (x1(a) - x0(a)) * v, p = at0(a, X, out); return [p, [X, a * R]] }, out < 0); return q }
  // split where it caught on the pins: the wool shows
  const torn: Geo[] = [], split = (q: Geo): Geo => {
    const U = q.attributes.uv, I = q.index!.array, k: number[] = [], l: number[] = [], P: number[] = []; for (let i = 0; i < I.length; i += 3) { const x = (U.getX(I[i]) + U.getX(I[i + 1]) + U.getX(I[i + 2])) / 3, y = (U.getY(I[i]) + U.getY(I[i + 1]) + U.getY(I[i + 2])) / 3; (n(x * 3.4 + y * 2 + 11, y * 1.7 + 60, 2) + 0.16 * (n(x * 34, y * 34, 2) - 0.5) < 0.8 ? k : l).push(I[i], I[i + 1], I[i + 2]) } q.setIndex(k)
    if (l.length) { for (const i of l) { const x = U.getX(i), y = U.getY(i), v = at0(y / R, x, 0.3 + 0.8 * (n(x * 60, y * 60, 2) - 0.5)); P.push(...v) } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(l.flatMap((i) => [U.getX(i), U.getY(i)]), 2)); const e = mergeVertices(g, 1e-4); e.computeVertexNormals(); torn.push(e) } return q
  }
  const A = E - 7.9, near = (e: 1 | -1, b: number) => [(a: number) => end(a, e, b) - e * 0.17, (a: number) => end(a, e, b)] as const, skin = [part(A, E, 104, 84, (a) => end(a, -1, 0.024), (a) => end(a, 1, 0.024), 1), ...([-1, 1] as const).map((e) => { const [p, q] = near(e, 0.02), f = e > 0 ? [p, q] : [q, p]; return part(0, A, Math.round(A * 5), 9, f[0], f[1], 1) })].map(split)
  for (const q of skin) q.setAttribute('color', grimy(q, n, (x) => x * 0.2 + 3))
  const edge = (e: 1 | -1) => sheet(Math.round(E * 9), 3, (u, v) => { const a = E * u, X = end(a, e, 0), I = at0(a, X, -1), O = at0(a, X, 1), z = [0, 0.33, 0.67, 1][Math.round(v * 3)], b = e * (z > 0 && z < 1 ? 0.004 + 0.016 * n(a * 6, z * 9 + e, 2) : 0); return [[X + b, I[1] + (O[1] - I[1]) * z * 0.96, I[2] + (O[2] - I[2]) * z * 0.96], [a * R, z * 0.03]] }, e < 0)
  const fill = merge([part(A, E, 60, 42, (a) => end(a, -1, 0), (a) => end(a, 1, 0), -1), ...([-1, 1] as const).map((e) => { const [p, q] = near(e, 0), f = e > 0 ? [p, q] : [q, p]; return part(0, A, Math.round(A * 4), 6, f[0], f[1], -1) }), edge(1), edge(-1), sheet(40, 1, (u, v) => { const X = end(E, -1, 0) * (1 - u) + end(E, 1, 0) * u; return [at0(E, X, v > 0.5 ? 1 : -1), [X, v * 0.03]] })])
  g.add(...skin.map((q) => s.mesh(q, two(foil))), s.mesh(fill, two(wool)), ...torn.map((q) => s.mesh(q, two(wool)))); return g
}
/** Glass wool pulled apart: a loose core and a halo of single fibres one can see through. `spots`: x, z and how wide each is */
export function tufts(s: Stage, spots: V3[], m: LitMaterial, seed = 2): THREE.InstancedMesh[] {
  const r = rng(seed * 7), sets: FieldItem[][] = [[], [], [], []], two = s.mats.copy(m); two.side = THREE.DoubleSide
  for (const [x, z, k] of spots) sets[k > 0.02 ? Math.floor(r() * 3) : 3].push({ p: [x, 0.001, z], r: [0, r() * 6.28, 0], s: [k * (0.75 + 0.5 * r()), k * (0.5 + 0.35 * r()), k * (0.7 + 0.4 * r())], color: ['#ffffff', '#f6ecd0', '#e9d9ae', '#fff6dc', '#dccba4'][Math.floor(r() * 5)] })
  return sets.map((f, i) => {
    const a = rng(i * 13 + seed), n = field2(i + 4), pos: number[] = [], g = () => (a() + a() + a() - 1.5) * 0.8, big = i < 3
    if (big) { const c = mergeVertices(new THREE.IcosahedronGeometry(1, 3).deleteAttribute('uv').deleteAttribute('normal')), P = c.attributes.position, q = (j: number): V3 => { const [x, y, z] = [P.getX(j), P.getY(j), P.getZ(j)], k = 0.05 + 0.75 * n(x * 1.7 + 9, z * 1.7 + y, 3) ** 1.3 + 0.22 * (n(x * 7 + y * 5 + 9, z * 7 + 3, 2) - 0.5); return [x * k, Math.max(0, (y + 0.35) * k * 0.7), z * k * 0.8] }; for (const j of c.index!.array) pos.push(...q(j)) }
    for (let j = 0; j < (big ? 640 : 80); j++) { // each fibre bent once
      const w = a() * 6.283, d = big ? 0.95 * Math.sqrt(a()) : 0.4 * a(), k = 0.1 + 0.95 * n(Math.cos(w) * 1.7 + 9, Math.sin(w) * 1.7, 3) ** 1.3, x = Math.cos(w) * d * k * 1.3, z = Math.sin(w) * d * k, y = 0.48 * a() * (1 - d) * (big ? 1 : 0.7), l = 0.16 + 0.5 * a() ** 1.5, b = w + g() * 1.6, up = 0.5 * a() - 0.14, e = 0.006 + 0.007 * a()
      const p1: V3 = [x + Math.cos(b) * l * 0.5, Math.max(0.004, y + up * l * 0.7), z + Math.sin(b) * l * 0.5], t = b + g(), p2: V3 = [p1[0] + Math.cos(t) * l * 0.6, Math.max(0.002, p1[1] - 0.16 * l), p1[2] + Math.sin(t) * l * 0.6], u: V3 = [-Math.sin(b) * e, e * 0.7, Math.cos(b) * e]
      pos.push(x - u[0], y, z - u[2], x + u[0], y + u[1], z + u[2], p1[0] + u[0], p1[1] + u[1], p1[2] + u[2], x - u[0], y, z - u[2], p1[0] + u[0], p1[1] + u[1], p1[2] + u[2], p1[0] - u[0], p1[1], p1[2] - u[2], p1[0] - u[0], p1[1], p1[2] - u[2], p1[0] + u[0], p1[1] + u[1], p1[2] + u[2], ...p2)
    }
    const v = new THREE.BufferGeometry(); v.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); v.computeVertexNormals(); return s.field(metricUV(v), two, f, { uvJitter: [0.8, 0.8] })
  }).filter((q) => q.count > 0)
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
export function pit(s: Stage, o: V2[], q: { depth: number; bed: LitMaterial; /** Sides below the slab */ earth?: LitMaterial; /** Broken face of the slab */ broken?: LitMaterial; slab?: number; seed?: number; /** Bits lying about on the ground */ stones?: number; /** Bed of crushed stone instead, in these tones */ crushed?: string[]; /** What the breaking left on the ground: crumbs in these tones, and powder if `bed` takes colours */ crumbs?: string[]; rough?: number }): THREE.Group {
  const g = new THREE.Group(), t = q.slab ?? 0.1, n = field2(q.seed ?? 4), r = rng((q.seed ?? 4) * 11), T = trace(o, 0.028), D = q.depth
  const off = T.map((_, i) => { const k = i * 0.028; return [0, 0.001 * r(), (n(k * 6, 1, 3) - 0.45) * 0.045 + 0.004 * r(), (n(k * 5, 4, 3) - 0.35) * 0.055 + 0.005 * r(), -0.03 + 0.03 * n(k * 4, 7, 2), 0.02 * n(k * 3, 11, 3), 0.03 + 0.07 * n(k * 3, 14, 3), 0.05 + 0.09 * n(k * 2.4, 17, 3)] })
  const Y = [0.001, -t * 0.42, -t * 0.55, -t, -t - 0.004, -t - (D - t) * 0.35, -t - (D - t) * 0.7, -D - 0.03].map((y) => Math.max(y, -D - 0.03))
  const strip = (a: number, b: number, flat: boolean): Geo => {
    const pos: number[] = [], pt = (i: number, k: number): V3 => { const w = T[i % T.length], d = off[i % T.length][k]; return [w.p[0] + w.n[0] * d, Y[k] + (k > 1 && k < 4 ? 0.008 * (n(i * 0.3, k * 5, 2) - 0.5) : 0), w.p[1] + w.n[1] * d] }
    for (let k = a; k < b; k++) { if (Y[k] <= Y[k + 1] + 1e-5) continue; for (let i = 0; i < T.length; i++) { const A = pt(i, k), B = pt(i + 1, k), C = pt(i, k + 1), E = pt(i + 1, k + 1); pos.push(...A, ...C, ...B, ...B, ...C, ...E) } }
    let m: Geo = new THREE.BufferGeometry(); m.setAttribute('position', new THREE.Float32BufferAttribute(pos.length ? pos : [0, 0, 0, 0, 0, 0, 0, 0, 0], 3)); if (!flat) m = mergeVertices(m, 1e-4); m.computeVertexNormals(); return metricUV(m)
  }
  const two = (m: LitMaterial) => { const k = s.mats.copy(m); k.side = THREE.DoubleSide; return k }
  g.add(s.mesh(strip(0, 1, false), two(s.mats.surface('concrete', { color: '#ffffff', scale: 0.4 }))), s.mesh(strip(1, 3, true), two(q.broken ?? s.mats.surface('concrete', { color: '#cdc6b9', scale: 0.22, normal: 2.6, k: [0.2, 0, 0, 0] }))))
  // the stones of the old mix, some still in the broken face
  const agg: FieldItem[] = []; T.forEach((w, i) => { for (let c = 0; c < 2; c++) { const a = r(), k = 0.0035 + 0.0075 * r() ** 1.6, d = off[i][2] * (1 - a) + off[i][3] * a - k * 0.35; agg.push({ p: [w.p[0] + w.n[0] * d + (r() - 0.5) * 0.02 * Math.abs(w.n[1]), -t * (0.5 + 0.48 * a), w.p[1] + w.n[1] * d + (r() - 0.5) * 0.02 * Math.abs(w.n[0])], r: [r() * 6, r() * 6, r() * 6], s: [k * 1.2, k * 0.85, k], color: ['#f4efe4', '#c9bfae', '#a89c8b', '#8f8a84'][Math.floor(r() * 4)] }) } })
  s.field(pebble(), s.mats.surface('concrete', { color: '#ffffff', scale: 0.2, k: [0, 0, 0, 0] }), agg, { uvJitter: [1, 1] }, g)
  if (D > t + 0.02) g.add(s.mesh(strip(3, 7, false), two(q.earth ?? s.mats.surface('soil', { scale: 0.7 }))))
  const [x0, z0, x1, z1] = boundsOf(o), bw = x1 - x0 + 0.1, bd = z1 - z0 + 0.1, h = q.rough ?? 0.03, y = (x: number, z: number) => -D + h * ((n(x * 4 + 30, z * 4, 3) - 0.5) * 2 + 0.7 * (n(x * 17, z * 17 + 40, 3) - 0.5))
  g.add(s.mesh(sheet(Math.round(bw / 0.022), Math.round(bd / 0.022), (u, v) => { const x = x0 - 0.05 + u * bw, z = z0 - 0.05 + v * bd; return [[x, y(x, z), z], [x, z]] }, true), two(q.bed)))
  if (q.bed.vertexColors) { const G = (g.children[g.children.length - 1] as THREE.Mesh).geometry, P = G.attributes.position, c = new Float32Array(P.count * 3); for (let i = 0; i < P.count; i++) { const x = P.getX(i), z = P.getZ(i), k = smooth(Math.max(0, Math.min(1, (n(x * 7 + 80, z * 7, 4) - 0.4) * 4))) * 0.9; c.set([1 + 0.5 * k, 1 + 0.52 * k, 1 + 0.56 * k], i * 3) } G.setAttribute('color', new THREE.BufferAttribute(c, 3)) }
  if (q.crumbs) { const f: V3[] = []; for (let i = 0; i < 1900; i++) { const x = x0 + r() * (x1 - x0), z = z0 + r() * (z1 - z0); if (inside(o, x, z) && n(x * 6 + 20, z * 6, 3) > 0.25 + 0.4 * r()) f.push([x, y(x, z) - 0.001, z]) } g.add(...crushed(s, f, q.crumbs, [0.0018, 0.0125], (q.seed ?? 4) + 2, s.mats.surface('plaster', { scale: 0.2 }))) }
  if (q.stones) { const coarse: V3[] = [], fine: V3[] = [], chalky = s.mats.surface('plaster', { scale: 0.2 }); for (let i = 0; i < q.stones; i++) { const x = x0 + r() * (x1 - x0), z = z0 + r() * (z1 - z0); if (!inside(o, x, z)) continue; if (i % 8) { fine.push([x, y(x, z), z]); continue } coarse.push([x, y(x, z) - 0.002, z]) } g.add(...crushed(s, coarse, ['#b5b0a6', '#98938a', '#7d7871', '#c2b7a3', '#6f675c'], [0.007, 0.0165], (q.seed ?? 4) + 1, chalky), ...crushed(s, fine, ['#c9c5bc', '#a9a49a', '#8f8a82', '#d3c8b4', '#7a6a58'], [0.0025, 0.0085], q.seed, chalky)) }
  if (q.crushed) { const f: V3[] = [], e = 0.0175; for (let x = x0; x < x1; x += e) for (let z = z0; z < z1; z += e) { const u = x + r() * e * 1.3, v = z + r() * e * 1.3; if (inside(o, u, v)) f.push([u, y(u, v) + 0.004 * r(), v]) } g.add(...crushed(s, f, q.crushed, [0.0075, 0.0165], q.seed)) }
  // ends of the wire mesh in the old slab
  const wires: FieldItem[] = T.filter((_, i) => i % 6 === 2).map((w, i) => ({ p: [w.p[0] + w.n[0] * 0.012, -t * 0.6, w.p[1] + w.n[1] * 0.012], r: [0, -Math.atan2(w.n[1], w.n[0]) + (r() - 0.5) * 0.7, (r() - 0.5) * 0.8], s: [0.5 + r(), 1, 1], color: i % 2 ? '#ffffff' : '#c9b8a8' }))
  s.field(cyl(0.0018, 0.0018, 0.07, 6, 'x'), s.mats.plain({ color: '#6d4630', rough: 0.85, metal: 0.3 }), wires, {}, g); return g
}
const pebble = (): Geo => { const g = mergeVertices(new THREE.IcosahedronGeometry(1, 2).deleteAttribute('uv').deleteAttribute('normal')), p = g.attributes.position as THREE.BufferAttribute, n = field2(8); for (let i = 0; i < p.count; i++) { const k = 0.75 + 0.5 * n(p.getX(i) * 1.6 + 5, p.getY(i) * 1.6 + p.getZ(i) + 5, 2); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k) } g.computeVertexNormals(); return metricUV(g) }
/** Crushed stone from the quarry: flat faces and sharp edges, `tones` mixed. Every spot is where a stone rests; `size` is its half width. */
export function crushed(s: Stage, spots: V3[], tones: string[], size: V2, seed = 5, m = s.mats.surface('concrete', { scale: 0.25, k: [0, 0, 0, 0] })): THREE.InstancedMesh[] {
  const r = rng(seed * 13), sets: FieldItem[][] = [[], [], [], []]
  for (const q of spots) { const k = size[0] + (size[1] - size[0]) * r() ** 1.7; sets[Math.floor(r() * 4)].push({ p: [q[0], q[1] + k * 0.45, q[2]], r: [r() * 6.3, r() * 6.3, r() * 6.3], s: [k * (0.95 + 0.4 * r()), k * (0.65 + 0.3 * r()), k * (0.8 + 0.35 * r())], color: tones[Math.floor(r() * tones.length)] }) }
  return sets.map((f, i) => { const v = mergeVertices(new THREE.IcosahedronGeometry(1, 0).deleteAttribute('uv').deleteAttribute('normal')), p = v.attributes.position as THREE.BufferAttribute, a = rng(i * 31 + 7); for (let j = 0; j < p.count; j++) { const k = 0.68 + 0.5 * a(); p.setXYZ(j, p.getX(j) * k, p.getY(j) * k, p.getZ(j) * k) } const g = v.toNonIndexed(); g.computeVertexNormals(); return s.field(metricUV(g), m, f, { uvJitter: [1, 1] }) })
}
/** Loose stones on the flat, for spilled gravel and bits of soil */
export function pebbles(s: Stage, spots: V3[], m: LitMaterial, size = 0.012, seed = 5, geo = pebble()): THREE.InstancedMesh { const r = rng(seed); return s.field(geo, m, spots.map((q) => { const k = size * (0.35 + 1.1 * r() ** 2); return { p: [q[0], q[1] + k * 0.5, q[2]] as V3, r: [r() * 6, r() * 6, r() * 6] as V3, s: [k * 1.2, k * 0.8, k] as V3 } }), { uvJitter: [1, 1] }) }
/** Heap of dug soil or gravel, lying at its natural slope, with clods rolled down to the foot */
export function mound(s: Stage, rx: number, rz: number, h: number, m: LitMaterial, o: { seed?: number; clods?: number; size?: number; clod?: LitMaterial; lump?: Geo } = {}): THREE.Group {
  const n = field2(o.seed ?? 3), r = rng((o.seed ?? 3) * 5), g = new THREE.Group(), H = (x: number, z: number) => { const a = Math.atan2(z / rz, x / rx), e = Math.hypot(x / rx, z / rz) / (0.82 + 0.36 * n(Math.cos(a) * 1.4 + 5, Math.sin(a) * 1.4 + 5, 2)); return h * (1.02 - Math.sqrt(e * e + 0.03)) + 0.1 * h * (n(x * 7, z * 7, 3) - 0.5) * (1.3 - Math.min(1, e)) + 0.022 * (n(x * 28, z * 28, 2) - 0.5) }
  const W = rx * 2.6, D = rz * 2.6; g.add(s.mesh(sheet(Math.min(110, Math.round(W / 0.02)), Math.min(110, Math.round(D / 0.02)), (u, v) => { const x = (u - 0.5) * W, z = (v - 0.5) * D; return [[x, Math.max(-0.03, H(x, z)), z], [x, z]] }, true), m))
  const f: V3[] = []; for (let i = 0; i < (o.clods ?? 160); i++) { const a = r() * 6.283, q = 0.35 + 0.95 * Math.sqrt(r()), x = Math.cos(a) * rx * q, z = Math.sin(a) * rz * q; f.push([x, Math.max(0, H(x, z)) - 0.004, z]) } const b = pebbles(s, f, o.clod ?? m, o.size ?? 0.026, o.seed, o.lump); g.add(b); return g
}
/** Concrete just placed or already set, filling the outline flush, with a skim feathered over the old edges */
export function pour(s: Stage, o: V2[], m: LitMaterial, seed = 1): THREE.Group {
  const g = new THREE.Group(), r = rng(seed * 3), a = s.mesh(floorShape(o), m, [0, 0.0016, 0]); a.castShadow = false; g.add(a)
  o.forEach((q, i) => { const b = o[(i + 1) % o.length], l = Math.hypot(b[0] - q[0], b[1] - q[1]), yaw = -Math.atan2(b[1] - q[1], b[0] - q[0]); for (let k = 0.3 + 0.3 * r(); k < l - 0.3; k += 0.35 + 0.75 * r()) { const t = k / l, x = q[0] + (b[0] - q[0]) * t, z = q[1] + (b[1] - q[1]) * t, w = stain(s, 0.28 + 0.35 * r(), 0.03 + 0.05 * r(), m, { seed: seed + i * 7 + k * 3, uv: [x, z], lift: 0.0012, cover: 0.42 }); w.rotation.set(-Math.PI / 2, 0, yaw); w.position.set(x, 0.0012, z); g.add(w) } })
  return g
}

// ---- tools --------------------------------------------------------------------------------------------

/** Electric demolition hammer lying on its side, chisel toward +x. The cord leaves at [-0.3, 0.06, 0.02]: lay it with `cord`, so it finds solid floor. */
export function breaker(s: Stage): THREE.Group {
  const g = new THREE.Group(), y = 0.075; g.add(s.mesh(merge([at(cyl(0.062, 0.068, 0.3, 28, 'x', 0.012), -0.02, y, 0), at(softBox(0.16, 0.13, 0.19, 0.03), -0.2, y, 0.01)]), s.mats.plain({ color: '#1f5f6e', rough: 0.5 })))
  g.add(s.mesh(merge([at(cyl(0.045, 0.05, 0.11, 24, 'x', 0.006), 0.18, y, 0), at(cyl(0.034, 0.034, 0.06, 20, 'x', 0.004), 0.26, y, 0), pipe([[-0.27, y, -0.06], [-0.38, y, -0.07], [-0.4, y, 0.08], [-0.27, y, 0.08]], 0.017, 0.05), pipe([[0.1, y, 0], [0.1, y, 0.12], [0.1, y + 0.0, 0.2]], 0.015, 0.02)]), s.mats.plain({ color: '#1d1f21', rough: 0.6 })))
  g.add(s.mesh(merge([at(cyl(0.0145, 0.0145, 0.36, 6, 'x'), 0.45, y - 0.012, 0, 0, 0, -0.05), at(box(0.09, 0.012, 0.045, { bevel: 0.004 }), 0.66, y - 0.028, 0, 0, 0, -0.05)]), s.mats.plain({ color: '#6f6d69', rough: 0.45, metal: 0.9 })))
  return g
}
/** Walk-behind saw for concrete: blade guard on the right, motor on top, handles toward +z. Origin under the blade. */
export function slabSaw(s: Stage): THREE.Group {
  const g = new THREE.Group(), arc: V2[] = Array.from({ length: 19 }, (_, i) => { const a = (i / 18) * Math.PI; return [Math.cos(a) * 0.2, 0.05 + Math.sin(a) * 0.2] })
  g.add(s.mesh(merge([at(extrude([...arc, [-0.2, 0.02], [0.2, 0.02]], 0.05, { bevel: 0.006 }), 0, 0, 0, 0, Math.PI / 2), at(box(0.34, 0.03, 0.56), -0.23, 0.2, 0.1), at(box(0.03, 0.16, 0.5), -0.08, 0.14, 0.1), at(box(0.03, 0.16, 0.5), -0.38, 0.14, 0.1)]), s.mats.plain({ color: '#c2571d', rough: 0.5 })))
  g.add(s.mesh(at(cyl(0.175, 0.175, 0.003, 48, 'x'), 0, 0.115, 0), s.mats.surface('brushed', { color: '#a9a8a2', rough: 1.6 })))
  g.add(s.mesh(merge([at(cyl(0.1, 0.1, 0.24, 30, 'x', 0.01), -0.23, 0.33, 0.02), at(softBox(0.15, 0.07, 0.13, 0.015), -0.23, 0.45, 0.02), ...[[-0.41, -0.1], [-0.05, 0.32], [-0.41, 0.32]].map(([x, z]) => at(cyl(0.065, 0.065, 0.035, 26, 'x', 0.006), x, 0.065, z))]), s.mats.plain({ color: '#26282a', rough: 0.55 })))
  g.add(s.mesh(merge([...[-0.36, -0.1].map((x) => pipe([[x, 0.21, 0.3], [x, 0.55, 0.52], [x, 0.93, 0.72], [x, 0.95, 0.86]], 0.013, 0.08)), at(cyl(0.012, 0.012, 0.27, 12, 'x'), -0.23, 0.6, 0.55)]), s.mats.plain({ color: '#6f7274', rough: 0.4, metal: 0.8 })))
  g.add(s.mesh(tube([[0.02, 0.24, 0.03], [0.03, 0.34, 0.2], [-0.04, 0.27, 0.45], [0.06, 0.07, 0.66], [0.2, 0.014, 0.82], [0.5, 0.0125, 1.0], [0.9, 0.0125, 1.08], [1.4, 0.0125, 1.0], [2.8, 0.0125, 1.15]], 0.008, { radial: 8 }), s.mats.plain({ color: '#3f6e46', rough: 0.55 }))); return g
}
/** Two-wheeled hand truck standing upright, plate toward +z */
export function handTruck(s: Stage): THREE.Group {
  const g = new THREE.Group(); g.add(s.mesh(merge([...[-0.17, 0.17].map((x) => pipe([[x, 0.012, 0], [x, 1.05, 0], [x, 1.25, -0.09], [x * 0.4, 1.3, -0.12]], 0.014, 0.09)), ...[0.25, 0.55, 0.85, 1.05].map((y) => at(box(0.34, 0.03, 0.012), 0, y, 0)), at(box(0.37, 0.007, 0.225), 0, 0.012, 0.095), at(box(0.34, 0.06, 0.008), 0, 0.04, 0.002), ...[-0.17, 0.17].map((x) => at(extrude([[0, 0], [0.09, 0], [0, 0.09]], 0.006), x, 0.014, 0.008, 0, -Math.PI / 2)), at(cyl(0.009, 0.009, 0.46, 12, 'x'), 0, 0.125, -0.12), ...[-0.15, 0.15].map((x) => tube([[x, 0.3, 0], [x, 0.125, -0.12]], 0.008, { straight: true, seg: 1 }))]), s.mats.plain({ color: '#83302a', rough: 0.56, metal: 0.3 })))
  // air-filled tyres on pressed steel rims, five nuts, the axle end with its washer and pin; the tread is grey with cement dust
  const T: V2[] = [[0.064, -0.028], [0.078, -0.036], [0.098, -0.039], [0.111, -0.035], [0.119, -0.027], [0.1215, -0.0205], [0.1175, -0.0195], [0.1175, -0.0165], [0.1235, -0.0155], [0.125, -0.0045], [0.1195, -0.0035], [0.1195, 0.0035], [0.125, 0.0045], [0.1235, 0.0155], [0.1175, 0.0165], [0.1175, 0.0195], [0.1215, 0.0205], [0.119, 0.027], [0.111, 0.035], [0.098, 0.039], [0.078, 0.036], [0.064, 0.028]], tyre: Geo[] = [], lug: FieldItem[] = [], rim: Geo[] = [], nut: Geo[] = []
  for (const k of [-1, 1]) { const x = k * 0.247; tyre.push(at(lathe(T, 56).rotateZ(Math.PI / 2), x, 0.125, -0.12)); rim.push(at(lathe([[0.0655, 0.0315], [0.0685, 0.031], [0.068, 0.0265], [0.0645, 0.024], [0.06, 0.013], [0.052, 0.002], [0.036, 0.004], [0.03, 0.012], [0, 0.012]], 44, 0.8).rotateZ(-k * Math.PI / 2), x, 0.125, -0.12), at(cyl(0.019, 0.019, 0.066, 24, 'x', 0.002), x, 0.125, -0.12)); nut.push(at(cyl(0.016, 0.016, 0.0025, 22, 'x'), x + k * 0.0345, 0.125, -0.12), at(cyl(0.0085, 0.0085, 0.022, 16, 'x', 0.0015), x + k * 0.042, 0.125, -0.12), at(cyl(0.0014, 0.0014, 0.026, 8, 'y'), x + k * 0.047, 0.125, -0.12, 0.5), at(cyl(0.0032, 0.0026, 0.024, 10, 'x'), x + k * 0.026, 0.17, -0.105, 0, k * 0.4)); for (let i = 0; i < 5; i++) { const a = (i / 5) * 6.2832 + 0.4; nut.push(at(cyl(0.0062, 0.0062, 0.007, 6, 'x', 0.0008), x + k * 0.0155, 0.125 + Math.cos(a) * 0.0265, -0.12 + Math.sin(a) * 0.0265)) } for (let i = 0; i < 40; i++) for (const q of [-1, 1]) { const a = ((i + (q > 0 ? 0.5 : 0)) / 40) * 6.2832; lug.push({ p: [x + q * 0.0235, 0.125 + Math.cos(a) * 0.119, -0.12 + Math.sin(a) * 0.119], r: [a, 0, 0] }) } }
  g.add(s.mesh(merge(tyre), s.mats.plain({ color: '#2a2927', rough: 0.86 })), s.mesh(merge(rim), s.mats.plain({ color: '#a7a69f', rough: 0.55, metal: 0.35 })), s.mesh(merge(nut), s.mats.surface('brushed', { color: '#77746e', rough: 1.5 }))); s.field(box(0.013, 0.007, 0.0105, { bevel: 0.0012 }), s.mats.plain({ color: '#55514a', rough: 0.95 }), lug, {}, g)
  // paint gone where loads slide on and off, and where it has been leaned against things
  const q = rng(23), bare = s.mats.surface('brushed', { color: '#77736d', rough: 1.6 }), chip = (n: number, l: number, w: number, f: (i: number) => FieldItem) => s.field(metricUV(new THREE.CircleGeometry(1, 9)), bare, Array.from({ length: n }, (_, i) => { const it = f(i); return { ...it, s: [l * (0.4 + q()), w * (0.5 + q()), 1] as V3 } }), { castShadow: false }, g)
  chip(26, 0.035, 0.006, () => ({ p: [(q() - 0.5) * 0.31, 0.0158, 0.2 - 0.17 * q() ** 2], r: [-Math.PI / 2, 0, (q() - 0.5) * 0.5 + 1.57] })); chip(9, 0.02, 0.004, () => ({ p: [(q() - 0.5) * 0.34, 0.0159, 0.2 + 0.004 * q()], r: [-Math.PI / 2, 0, 0] })); chip(22, 0.0042, 0.02, (i) => ({ p: [i % 2 ? 0.17 : -0.17, 0.1 + 1.0 * q(), 0.0142], r: [0, 0, (q() - 0.5) * 0.1] })); chip(16, 0.02, 0.004, (i) => ({ p: [(q() - 0.5) * 0.3, [0.25, 0.55, 0.85, 1.05][i % 4] + (q() - 0.5) * 0.022, 0.0063] })); return g
}
/** Paper sacks of concrete mix, stacked crosswise: flat stitched ends, wrinkles, a printed band. `open`: the top one slit, grey powder at the cut. */
export function sacks(s: Stage, n = 6, seed = 2, o: { open?: boolean } = {}): THREE.Group {
  const G = new THREE.Group(), r = rng(seed), k = field2(seed), W = 0.43, D = 0.275, H = 0.078, ridge = (x: number, z: number) => 1 - Math.abs(2 * k(x, z, 2) - 1), body: Geo[] = [], band: Geo[] = [], ends: Geo[] = [], thread: Geo[] = [], print: Geo[] = [], named = (q: LitMaterial) => { const c = s.mats.copy(q); c.name = 'sack'; return c }
  for (let i = 0; i < n; i++) {
    const l = Math.floor(i / 2), turn = l % 2, sag = 0.7 + 0.5 * r(), put = (g: Geo) => at(g, turn ? 0 : 0, 0.004 + l * 0.071, 0).applyMatrix4(new THREE.Matrix4().makeRotationY((turn ? Math.PI / 2 : 0) + (r0[i % 2] - 0.5) * 0.14)).translate(turn ? (i % 2 ? 0.143 : -0.143) : 0, 0, turn ? 0 : i % 2 ? 0.143 : -0.143), r0 = [r(), r()]
    const skin = (side: 1 | 0, lift = 0) => (u: number, v: number): [V3, V2] => { const a = 2 * u - 1, b = 2 * v - 1, e = Math.max(0, 1 - Math.abs(a) ** 5) ** 0.55 * Math.max(0, 1 - b ** 6) ** 0.5, x = a * W * 0.5, z = b * D * 0.5 * (0.94 + 0.06 * e), wr = side * (0.0055 * ridge(x * 13 + i * 4, z * 9) * (0.35 + Math.abs(a)) + 0.0025 * ridge(x * 34 + i, z * 30)), bump = 0.02 * sag * (k(x * 6 + i * 3, z * 7 + i, 2) - 0.5); return [[x, side ? 0.03 + (H - 0.03) * e + bump * e + wr + lift : 0.03 - 0.03 * e, z], [x, z]] }
    body.push(put(sheet(64, 40, skin(1), true)), put(sheet(30, 20, skin(0)))); band.push(put(sheet(30, 40, (u, v) => skin(1, 0.0003)(0.3 + 0.34 * u, v), true))); for (const [t, u] of [['CONCRETE', 0.36], ['80 LB', 0.68]] as const) print.push(put(letters(t, 0.0052, (a, b) => skin(1, 0.0016)(u + b / W, 0.12 + a / D)[0])))
    for (const q of [-1, 1]) { ends.push(put(at(box(0.036, 0.004, D * 0.9, { bevel: 0.0005 }), q * (W / 2 + 0.008), 0.0295, 0, 0, 0, -q * (0.25 + 0.3 * r0[0])))); thread.push(put(at(box(0.003, 0.0052, D * 0.88, { bevel: 0 }), q * (W / 2 + 0.006), 0.0302, 0, 0, 0, -q * (0.25 + 0.3 * r0[0])))) }
  }
  const paper = named(s.mats.surface('kraft', { color: '#cfc8bc', side: THREE.DoubleSide })); G.add(s.mesh(merge([...body, ...ends]), paper), s.mesh(merge(band), named(s.mats.surface('kraft', { color: '#6f8f7d' }))), s.mesh(merge(print), named(s.mats.plain({ color: '#2c3a33', rough: 0.8 }))), s.mesh(merge(thread), s.mats.plain({ color: '#efeade', rough: 0.9 })))
  if (o.open) { const y = 0.004 + Math.floor((n - 1) / 2) * 0.071 + H, m = s.mats.surface('plaster', { color: '#8f9190' }), q = mound(s, 0.055, 0.022, 0.012, m, { seed: 4, clods: 30, size: 0.006 }); q.position.set(0.06, y - 0.003, 0.143); G.add(q); const d = mound(s, 0.12, 0.09, 0.02, m, { seed: 8, clods: 60, size: 0.005 }); d.position.set(0.3, 0, 0.2); G.add(d) } return G
}
/** Shallow mixing tub; `mix`: what is in it */
export function mixTub(s: Stage, mix?: LitMaterial): THREE.Group {
  const g = new THREE.Group(), ringAt = (w: number, l: number, y: number, n = 120): V3[] => Array.from({ length: n }, (_, i) => { const a = (i / n) * 6.2832, c = Math.cos(a), d = Math.sin(a), q = (Math.abs(c) ** 6 + Math.abs(d) ** 6) ** (-1 / 6); return [c * q * w, y, d * q * l] }), R = [ringAt(0.4, 0.25, 0), ringAt(0.46, 0.31, 0.2), ringAt(0.49, 0.34, 0.2), ringAt(0.455, 0.305, 0.195), ringAt(0.395, 0.245, 0.006)], pos: number[] = []
  for (let j = 0; j < 4; j++) for (let i = 0; i < 120; i++) { const a = R[j][i], b = R[j][(i + 1) % 120], c = R[j + 1][(i + 1) % 120], d = R[j + 1][i]; pos.push(...a, ...d, ...c, ...a, ...c, ...b) } for (let i = 1; i < 119; i++) pos.push(...R[4][0], ...R[4][i + 1], ...R[4][i])
  const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); q.computeVertexNormals(); g.add(s.mesh(metricUV(q), s.mats.plain({ color: '#232527', rough: 0.55 })))
  if (mix) {
    // turned over with a hoe: folds and lumps, the stones of the mix standing in it, a wet film up the sides
    const n = field2(3), r = rng(31), top = (x: number, z: number) => 0.09 + 0.07 * n(x * 3.4, z * 3.4, 2) + 0.05 * x + 0.02 * (1 - Math.abs(2 * n(x * 8 + 3, z * 14, 2) - 1)) + 0.011 * n(x * 34, z * 34, 2) + 0.004 * n(x * 110, z * 110, 2)
    g.add(s.mesh(sheet(150, 100, (u, v) => { const x = (u - 0.5) * 0.88, z = (v - 0.5) * 0.57; return [[x, top(x, z), z], [x, z]] }, true), mix), ...crushed(s, Array.from({ length: 420 }, () => { const x = (r() - 0.5) * 0.8, z = (r() - 0.5) * 0.5; return [x, top(x, z) - 0.006 * (0.4 + 1.1 * r()), z] as V3 }), ['#8d9091', '#7e8182', '#9a9b98', '#85837c'], [0.004, 0.012], 14))
  } return g
}
/** Steel finishing trowel and wooden float, side by side */
export function trowels(s: Stage): THREE.Group {
  const g = new THREE.Group(), w = s.mats.surface('pineOld'); g.add(s.mesh(merge([at(box(0.35, 0.0015, 0.1, { bevel: 0 }), 0, 0.004, 0), at(box(0.2, 0.008, 0.02), 0, 0.01, 0), at(cyl(0.004, 0.004, 0.05, 8), -0.05, 0.035, 0)]), s.mats.surface('brushed', { color: '#a7a9aa', rough: 1.5 })), s.mesh(merge([at(cyl(0.014, 0.017, 0.14, 16, 'x', 0.004), 0.0, 0.066, 0), at(box(0.38, 0.018, 0.1), 0.16, 0.009, 0.24, 0, 0.5), ...[-0.045, 0.045].map((d) => at(box(0.022, 0.03, 0.022), 0.16 + d * Math.cos(0.5), 0.03, 0.24 - d * Math.sin(0.5), 0, 0.5)), at(softBox(0.14, 0.035, 0.03, 0.012), 0.16, 0.055, 0.24, 0, 0.5)]), w)); return g
}
/** What a bucket is filled with, to just under the rim: crushed stone, or grit under a heap of broken concrete */
export function pailFull(s: Stage, tones: string[], size: V2, n = 260, seed = 3): THREE.Group {
  const g = new THREE.Group(), r = rng(seed), f = field2(seed), y = (q: number, a: number) => 0.315 - 0.026 * (q / 0.14) ** 2 + 0.014 * (f(Math.cos(a) * q * 22 + 5, Math.sin(a) * q * 22 + 5, 2) - 0.5)
  g.add(s.mesh(sheet(24, 6, (u, v) => { const a = u * 6.2832, q = 0.1425 * v; return [[Math.cos(a) * q, y(q, a) - 0.004, Math.sin(a) * q], [Math.cos(a) * q, Math.sin(a) * q]] }, true), s.mats.surface('concrete', { color: tones[tones.length - 1], scale: 0.2, k: [0, 0, 0, 0], side: THREE.DoubleSide })))
  g.add(...crushed(s, Array.from({ length: n }, () => { const a = r() * 6.2832, q = 0.134 * Math.sqrt(r()); return [Math.cos(a) * q, y(q, a) - 0.004, Math.sin(a) * q] as V3 }), tones, size, seed)); return g
}
/** Drywall lift on casters, cranked up until its cradle holds a sheet against the framing: `top` is the underside of that sheet. Sheet lies along x. */
export function boardLift(s: Stage, top: number): THREE.Group {
  const g = new THREE.Group(), y = top - 0.012, steel = s.mats.plain({ color: '#7d8083', rough: 0.42, metal: 0.7 }), blue = s.mats.plain({ color: '#22527f', rough: 0.5, metal: 0.2 }), rail = (a: V3, b: V3, r: number) => tube([a, b], r, { straight: true, seg: 1, radial: 12 })
  g.add(s.mesh(merge([0, 1, 2].map((i) => { const a = i * 2.094 + 0.5; return rail([0, 0.16, 0], [Math.cos(a) * 0.62, 0.105, Math.sin(a) * 0.62], 0.019) }).concat([0, 1, 2].map((i) => { const a = i * 2.094 + 0.5; return at(box(0.044, 0.062, 0.03, { bevel: 0.003 }), Math.cos(a) * 0.62, 0.096, Math.sin(a) * 0.62) }), [at(box(0.075, 0.95, 0.075), 0, 0.62, 0), at(cyl(0.075, 0.075, 0.05, 24, 'z'), 0.07, 0.95, 0)])), blue), s.mesh(merge([at(box(0.055, y - 0.7, 0.055), 0, (y + 0.7) / 2 - 0.05, 0), at(box(0.038, 0.5, 0.038), 0, y - 0.29, 0), rail([-1.0, y, -0.3], [1.0, y, -0.3], 0.012), rail([-1.0, y, 0.3], [1.0, y, 0.3], 0.012), ...[-0.6, 0.6].map((x) => rail([x, y - 0.014, -0.5], [x, y - 0.014, 0.5], 0.012)), rail([-0.6, y - 0.03, 0], [0.6, y - 0.03, 0], 0.014), tube([[0.07, 0.95, 0.03], [0.07, 0.95, 0.08], [0.2, 1.05, 0.08], [0.2, 1.05, 0.15]], 0.008, { straight: true, seg: 9 })]), steel))
  g.add(s.mesh(merge([0, 1, 2].flatMap((i) => { const a = i * 2.094 + 0.5; return [at(cyl(0.045, 0.045, 0.03, 22, 'x', 0.006), Math.cos(a) * 0.62, 0.045, Math.sin(a) * 0.62)] })), s.mats.plain({ color: '#1c1d1e', rough: 0.7 }))); return g
}
/** Steel mud pan with compound in it and two taping knives */
export function mudPan(s: Stage): THREE.Group {
  const g = new THREE.Group(), w = 0.33, m = s.mats.copy(s.mats.surface('brushed', { color: '#bfc2c4', rough: 1.2 })); m.side = THREE.DoubleSide
  g.add(s.mesh(merge([at(box(w, 0.0015, 0.05, { bevel: 0 }), 0, 0.001, 0), ...[-1, 1].map((q) => at(box(w, 0.09, 0.0015, { bevel: 0 }), 0, 0.045, q * 0.037, q * 0.28)), ...[-1, 1].map((q) => at(box(0.0015, 0.088, 0.075, { bevel: 0 }), (q * w) / 2, 0.045, 0))]), m), s.mesh(at(softBox(w - 0.02, 0.03, 0.075, 0.012), 0, 0.062, 0), s.mats.surface('plaster', { color: '#ece8df' })))
  for (const [x, z, a, l] of [[0.05, 0.17, 0.3, 0.25], [-0.14, 0.2, -0.5, 0.15]]) { const k = new THREE.Group(); k.add(s.mesh(at(box(l, 0.001, 0.085, { bevel: 0 }), 0, 0.012, 0.02, 0.12), m), s.mesh(merge([at(softBox(0.035, 0.028, 0.13, 0.012), 0, 0.02, 0.12), at(box(l, 0.004, 0.014), 0, 0.012, -0.018)]), s.mats.plain({ color: '#24508a', rough: 0.5 }))); k.position.set(x, 0, z); k.rotation.y = a; g.add(k) } return g
}
/** Tile setter's hand tools, side by side: a trowel notched along one side and a float with a rubber face for the grout */
export function tileTools(s: Stage, kind: 'notched' | 'grout'): THREE.Group {
  const g = new THREE.Group(), dark = s.mats.plain({ color: '#26282b', rough: 0.55 })
  if (kind === 'notched') {
    const o: V2[] = [[-0.14, 0.055], [-0.14, -0.045]]; for (let x = -0.134; x < 0.132; x += 0.0127) o.push([x, -0.045], [x, -0.055], [x + 0.0063, -0.055], [x + 0.0063, -0.045]); o.push([0.14, -0.045], [0.14, 0.055])
    const steel = s.mats.surface('brushed', { color: '#b4b7b9', rough: 1.3 }); g.add(s.mesh(merge([at(extrude(o, 0.0014), 0, 0.0008, 0, -Math.PI / 2), at(box(0.2, 0.006, 0.02), 0, 0.0045, 0), pipe([[-0.05, 0.005, 0], [-0.05, 0.05, 0], [-0.02, 0.05, 0]], 0.0045, 0.015)]), steel), s.mesh(at(cyl(0.0145, 0.017, 0.125, 18, 'x', 0.005), 0.03, 0.05, 0), dark))
    g.add(s.mesh(merge([at(softBox(0.12, 0.006, 0.05, 0.003), 0.05, 0.0045, -0.03), at(softBox(0.05, 0.007, 0.03, 0.003), -0.07, 0.0045, -0.035)]), s.mats.surface('plaster', { color: '#d9d7d1' }))) // mortar left on the blade
  } else g.add(s.mesh(at(box(0.24, 0.016, 0.1, { bevel: 0.003 }), 0, 0.008, 0), s.mats.plain({ color: '#5f8a4e', rough: 0.85 })), s.mesh(at(box(0.236, 0.005, 0.097), 0, 0.0185, 0), dark), s.mesh(merge([...[-0.05, 0.05].map((x) => at(box(0.018, 0.035, 0.022), x, 0.036, 0)), at(softBox(0.15, 0.03, 0.032, 0.012), 0, 0.062, 0)]), dark))
  return g
}
/** Long-handled floor scraper lying flat, blade toward +x */
export function scraper(s: Stage): THREE.Group {
  const g = new THREE.Group(); g.add(s.mesh(at(cyl(0.015, 0.015, 1.25, 16, 'x'), -0.72, 0.024, 0), s.mats.surface('pine', { color: '#d6b98c' })), s.mesh(merge([at(cyl(0.018, 0.018, 0.12, 16, 'x'), -0.1, 0.024, 0), at(box(0.05, 0.02, 0.2, { bevel: 0.003 }), -0.02, 0.016, 0)]), s.mats.plain({ color: '#a33226', rough: 0.5, metal: 0.3 })), s.mesh(at(box(0.09, 0.0014, 0.205, { bevel: 0 }), 0.035, 0.005, 0, 0, 0, -0.045), s.mats.surface('brushed', { color: '#a9acae', rough: 1.4 }))); return g
}
/** Moisture test: a square of clear plastic taped tight to the slab */
export function moistureTest(s: Stage, w = 0.46): THREE.Group {
  const g = new THREE.Group(), n = field2(4), q = s.mesh(sheet(24, 24, (u, v) => { const e = Math.min(u, 1 - u, v, 1 - v); return [[(u - 0.5) * w, 0.0015 + Math.min(1, e * 8) * 0.007 * n(u * 5, v * 5, 2), (v - 0.5) * w], [u * w, v * w]] }, true), s.mats.plain({ color: '#e6ecec', rough: 0.2, opacity: 0.3, side: THREE.DoubleSide })); q.castShadow = false
  const tape = s.mesh(merge([-1, 1].flatMap((k) => [at(box(w + 0.09, 0.0006, 0.048, { bevel: 0 }), 0, 0.0024, (k * w) / 2, 0, 0.012 * k), at(box(0.048, 0.0006, w + 0.07, { bevel: 0 }), (k * w) / 2, 0.003, 0, 0, 0.01 * k)])), s.mats.plain({ color: '#a7abae', rough: 0.4, metal: 0.25 })); tape.castShadow = false; g.add(q, tape); return g
}

// ---- the slab job seen close: saw, slurry, bags, wet concrete ----------------------------------------------------

const st = (a: number, b: number, x: number) => smooth(Math.max(0, Math.min(1, (x - a) / (b - a))))
const blend = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
/** Distance to a straight line on the floor from x0, z0 to x1, z1 */
const toLine = (x: number, z: number, [a, b, c, d]: number[]) => { const X = c - a, Z = d - b, t = Math.max(0, Math.min(1, ((x - a) * X + (z - b) * Z) / (X * X + Z * Z || 1))); return Math.hypot(a + X * t - x, b + Z * t - z) }
/** A part cut fine enough to carry dirt corner by corner. `by`: how much its colour is multiplied at a point whose face looks along n */
function soiled(s: Stage, g: Geo, m: LitMaterial, by: (p: V3, n: V3) => V3, edge = 0.012): THREE.Mesh {
  const q = new TessellateModifier(edge, 7).modify(g), P = q.attributes.position, N = q.attributes.normal, c = new Float32Array(P.count * 3)
  for (let i = 0; i < P.count; i++) c.set(by([P.getX(i), P.getY(i), P.getZ(i)], [N.getX(i), N.getY(i), N.getZ(i)]), i * 3)
  q.setAttribute('color', new THREE.BufferAttribute(c, 3)); const w = s.mats.copy(m); w.vertexColors = true; return s.mesh(q, w)
}

/**
 * Walk-behind saw for concrete, electric, some years in a rental yard: folded and welded frame, hinged blade guard with the diamond blade
 * showing under its raised nose, belt guard, finned motor, depth crank, water valve. The blade runs in the plane x = 0, the operator stands
 * at +z. `up`: blade cranked out of the cut, as it is rolled about. `hose`: the way of the water hose from the valve on.
 */
export function floorSaw(s: Stage, o: { up?: boolean; hose?: V3[]; cable?: V3[] } = {}): THREE.Group {
  const g = new THREE.Group(), pivot = new THREE.Group(), c = new THREE.Group(), n = field2(12), P = (color: string, rough = 0.55, metal = 0) => s.mats.plain({ color, rough, metal }), H = Math.PI / 2
  const paint = P('#a9471c', 0.5), dark = P('#303234', 0.6), steel = P('#7c7d7e', 0.42, 0.75), rubber = P('#232323', 0.85), brass = P('#a98442', 0.4, 0.8), grey = P('#6a6e70', 0.55, 0.2)
  // slurry thrown up from the blade: a crust low down, runs and specks higher; paint rubbed off to the primer in places
  const mud = (from: string, up = 0.2, chips = 0) => { const wet = tone(from, '#6f7170'), dry = tone(from, '#a7a59d'), bare = tone(from, '#54483f'); return (p: V3): V3 => { const a = p[2] * 9 + p[0] * 5, q = n(a + 3, p[1] * 11, 4), speck = st(0.71, 0.78, n(p[2] * 46 + p[0] * 31, p[1] * 46 + 9, 2)) * st(up + 0.34, 0.06, p[1]), run = st(0.62, 0.74, n(a * 3.1 + 40, p[1] * 1.5, 3)) * st(up + 0.2, up - 0.04, p[1]) * 0.7, f = n(p[2] * 40 + 9, p[1] * 40 + p[0] * 40, 3), k = Math.min(0.94, Math.max(st(up + 0.012, up - 0.03, p[1] + 0.2 * (q - 0.5) + 0.075 * (f - 0.5)) * (0.55 + 0.45 * st(0.3, 0.55, f + 0.6 * (up - p[1]))), run, 0.85 * speck)), y = st(0.3, 0.66, n(a + 60, p[1] * 7, 3)); const base: V3 = chips && n(p[2] * 38 + 5, p[1] * 38 + p[0] * 30, 3) > 1 - chips ? bare(0.9) : blend([1, 1, 1], [0.78, 0.75, 0.72], st(0.4, 0.7, n(a * 1.3 + 20, p[1] * 6, 4))); return blend(base, blend(wet(1), dry(1), y), k) } }
  const add = (m: LitMaterial, by: ((p: V3, n: V3) => V3) | null, ...l: Geo[]) => c.add(by ? soiled(s, merge(l), m, by, 0.015) : s.mesh(merge(l), m))
  /** Plate standing along the saw, its outline as [z, y] */
  const stand = (l: V2[], t: number, x: number, bevel = 0) => at(extrude(l.map(([z, y]): V2 => [-z, y]), t, { bevel }), x, 0, 0, 0, H)
  const hex = (x: number, y: number, z: number, a: 'x' | 'y' | 'z' = 'x', r = 0.0085) => merge([at(cyl(r, r, 0.007, 6, a), x, y, z), at(cyl(r * 1.45, r * 1.45, 0.002, 18, a), x - (a === 'x' ? 0.004 : 0), y - (a === 'y' ? 0.004 : 0), z + (a === 'z' ? 0.004 : 0))])
  // frame: two folded side plates, the deck between them with its edges turned down, beads of weld where they meet
  const side: V2[] = [[-0.215, 0.12], [-0.165, 0.068], [0.38, 0.068], [0.46, 0.115], [0.46, 0.205], [0.42, 0.232], [-0.19, 0.232], [-0.215, 0.21]]
  add(paint, mud('#a9471c', 0.17, 0.24), stand(side, 0.006, -0.078, 0.0015), stand(side, 0.006, -0.452, 0.0015), at(box(0.396, 0.006, 0.64, { bevel: 0.002 }), -0.265, 0.236, 0.115), at(box(0.396, 0.05, 0.005, { bevel: 0.0018 }), -0.265, 0.214, -0.206), at(box(0.396, 0.05, 0.005, { bevel: 0.0018 }), -0.265, 0.214, 0.434), at(box(0.37, 0.09, 0.005), -0.265, 0.155, -0.2, 0.12), ...[-0.092, -0.438].map((x) => at(box(0.026, 0.005, 0.52), x, 0.071, 0.11)), ...[-0.115, -0.415].map((x) => at(box(0.05, 0.13, 0.05, { bevel: 0.003 }), x, 0.29, 0.4246, 0.35)), at(box(0.3, 0.012, 0.2, { bevel: 0.002 }), -0.265, 0.246, 0.12))
  add(paint, null, ...[-0.082, -0.448].map((x) => tube(Array.from({ length: 34 }, (_, i): V3 => [x, 0.2335 + 0.001 * Math.sin(i * 2.4), -0.18 + i * 0.0182]), 0.0036, { radial: 6, seg: 70 })))
  // motor: cooling fins all round, end bells, fan cover with its slots, terminal box and the capacitor under its own cap
  const mx = -0.262, my = 0.352, mz = 0.12, fins = Array.from({ length: 30 }, (_, i) => { const a = (i / 30) * 6.2832; return at(box(0.188, 0.017, 0.0032, { bevel: 0.0008 }), mx, my + Math.cos(a) * 0.087, mz + Math.sin(a) * 0.087, a) })
  add(grey, (p) => { const q = st(0.45, 0.7, n(p[0] * 9, p[2] * 9 + p[1] * 4, 4)); return blend([1, 1, 1], [0.72, 0.69, 0.64], q) }, at(cyl(0.083, 0.083, 0.19, 40, 'x'), mx, my, mz), ...fins, at(cyl(0.095, 0.095, 0.03, 40, 'x', 0.006), mx + 0.108, my, mz), at(cyl(0.095, 0.095, 0.026, 40, 'x', 0.006), mx - 0.106, my, mz), ...[-0.07, 0.07].map((x) => at(box(0.05, 0.02, 0.19, { bevel: 0.003 }), mx + x, 0.262, mz)), ...[-0.07, 0.07].map((x) => at(box(0.018, 0.05, 0.1, { bevel: 0.004 }), mx + x, 0.285, mz)), at(softBox(0.105, 0.058, 0.095, 0.007), mx + 0.02, my + 0.116, mz), at(box(0.112, 0.006, 0.102, { bevel: 0.002 }), mx + 0.02, my + 0.147, mz))
  add(dark, null, at(cyl(0.097, 0.092, 0.062, 40, 'x', 0.012), mx - 0.148, my, mz), at(cyl(0.021, 0.021, 0.125, 24, 'x', 0.006), mx, my + 0.052, mz - 0.092), at(cyl(0.012, 0.014, 0.024, 6, 'z'), mx + 0.02, my + 0.112, mz + 0.056), ...Array.from({ length: 7 }, (_, i) => at(box(0.002, 0.007, 0.13 - Math.abs(i - 3) * 0.024, { bevel: 0 }), mx - 0.18, my + (i - 3) * 0.02, mz)))
  add(P('#c9c7bd', 0.4, 0.3), null, at(box(0.062, 0.036, 0.0012, { bevel: 0 }), mx - 0.035, my - 0.022, mz - 0.0955, 0.1)); add(P('#3a3a38', 0.7), null, ...[0, 1, 2, 3, 4].map((i) => at(box(0.05 - (i % 2) * 0.014, 0.002, 0.0004, { bevel: 0 }), mx - 0.035 - (i % 2) * 0.007, my - 0.01 - i * 0.0064, mz - 0.0963, 0.1)))
  // belts run down to the blade shaft behind a pressed cover
  const shaft = 0.082, obround = (r: number): V2[] => { const A = Math.atan2(mz, my - shaft), out: V2[] = []; for (let i = 0; i <= 14; i++) { const a = -H + (i / 14) * Math.PI + A; out.push([mz + Math.sin(a) * r, my + Math.cos(a) * r]) } for (let i = 0; i <= 14; i++) { const a = H + (i / 14) * Math.PI + A; out.push([Math.sin(a) * r * 0.92, shaft + Math.cos(a) * r * 0.92]) } return out }
  add(dark, mud('#303234', 0.18), stand(obround(0.088), 0.034, -0.054, 0.007), stand(obround(0.066), 0.008, -0.034, 0.003)); add(steel, null, hex(-0.034, my + 0.074, mz + 0.02), hex(-0.034, 0.22, 0.128), hex(-0.034, 0.25, -0.012), at(cyl(0.012, 0.012, 0.03, 20, 'x'), -0.03, my, mz))
  // guard: fixed housing over the rear, a nose hinged at the top that is lifted for starting a cut
  const R = 0.216, cy = 0.085, arc = (a0: number, a1: number, r = R, k = 16): V2[] => Array.from({ length: k + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / k; return [-Math.cos(a) * r, cy + Math.sin(a) * r] }), a0 = 0.72, hz = -Math.cos(a0) * R, hy = cy + Math.sin(a0) * R
  const lip = (l: V2[], x: number) => tube(l.map(([z, y]): V3 => [x, y, z]), 0.0042, { radial: 8, seg: 60 }), skirt: V2[] = [...arc(a0, Math.PI, R, 26), [R, 0.034], [-0.088, 0.034], [-0.118, 0.12]]
  add(paint, mud('#a9471c', 0.24, 0.2), stand(skirt, 0.066, 0, 0.005), lip(arc(a0, Math.PI, R - 0.002, 26), 0.033), lip(arc(a0, Math.PI, R - 0.002, 26), -0.033), at(cyl(0.046, 0.046, 0.007, 32, 'x', 0.002), 0.036, shaft, 0), at(box(0.006, 0.02, 0.24, { bevel: 0.002 }), 0.0345, 0.045, 0.07))
  add(dark, null, stand([[-0.122, 0.125], [-0.092, 0.036], [-0.086, 0.036], [-0.112, 0.13], [-0.16, 0.208], [-0.166, 0.204]], 0.054, 0))
  const nose = soiled(s, merge([stand([...arc(a0, -0.12, R, 12), [-0.176, 0.05], [-0.128, 0.13]].map(([z, y]): V2 => [z - hz, y - hy]), 0.07, 0, 0.005), ...[0.0355, -0.0355].map((x) => lip(arc(a0, -0.12, R - 0.002, 12).map(([z, y]): V2 => [z - hz, y - hy]), x)), at(box(0.05, 0.004, 0.03), 0, -0.13, -0.058, -0.5)]), paint, ((f) => (p: V3) => f([p[0], p[1] + hy, p[2] + hz]))(mud('#a9471c', 0.26, 0.22)), 0.013); nose.position.set(0, hy, hz); nose.rotation.x = 0.5; c.add(nose)
  add(steel, null, at(cyl(0.007, 0.007, 0.088, 14, 'x', 0.001), 0, hy + 0.004, hz), hex(0.037, 0.245, 0.02), hex(0.037, 0.2, 0.13), hex(0.037, 0.1, 0.17), hex(0.037, 0.13, -0.07), hex(0.042, shaft, 0, 'x', 0.014), ...[0, 1, 2, 3].map((i) => hex(0.041, shaft + 0.034 * Math.cos(i * H + 0.5), 0.034 * Math.sin(i * H + 0.5), 'x', 0.005)))
  // the blade: steel core, segments round the rim with slots between them, ground bright
  const br = 0.178, by = 0.076; c.add(s.mesh(merge([at(cyl(br - 0.01, br - 0.01, 0.0026, 72, 'x'), 0, by, 0), ...Array.from({ length: 24 }, (_, i) => { const a = (i / 24) * 6.2832; return at(box(0.0038, 0.0125, 0.0385, { bevel: 0.0006 }), 0, by + Math.cos(a) * (br - 0.005), Math.sin(a) * (br - 0.005), a) })]), P('#8d8c88', 0.38, 0.8)))
  // depth: a screw through the deck, its crank, and the scale beside it
  add(steel, null, at(cyl(0.0085, 0.0085, 0.4, 16), -0.265, 0.43, 0.325), ...Array.from({ length: 13 }, (_, i) => at(cyl(0.0098, 0.0098, 0.0022, 16), -0.265, 0.522 + i * 0.0068, 0.325)), at(box(0.13, 0.009, 0.02, { bevel: 0.002 }), -0.215, 0.632, 0.325), at(cyl(0.014, 0.014, 0.016, 6), -0.265, 0.638, 0.325), ...[-0.115, -0.415].flatMap((x) => [hex(x + 0.028, 0.3, 0.428)]), ...[-0.07, 0.07].flatMap((x) => [-0.078, 0.078].map((z) => hex(mx + x, 0.276, mz + z, 'y', 0.008))))
  add(paint, null, at(cyl(0.019, 0.019, 0.26, 24, 'y', 0.002), -0.265, 0.375, 0.325)); add(dark, null, at(cyl(0.0125, 0.015, 0.072, 18, 'y', 0.004), -0.158, 0.674, 0.325)); add(P('#d8d2b8', 0.5), null, at(box(0.026, 0.15, 0.0015), -0.32, 0.42, 0.318)); add(P('#26282a', 0.6), null, ...Array.from({ length: 11 }, (_, i) => at(box(i % 5 ? 0.008 : 0.015, 0.0016, 0.0006, { bevel: 0 }), -0.316, 0.355 + i * 0.013, 0.3169)))
  // handles, height set by a bolt through the sockets, ribbed grips worn smooth on top; stop switch on the cross-tube
  const hx = [-0.115, -0.415]; add(steel, (p) => blend([1, 1, 1], [0.6, 0.55, 0.5], st(0.52, 0.72, n(p[1] * 9 + p[0] * 30, p[2] * 9, 4))), ...hx.map((x) => pipe([[x, 0.25, 0.41], [x, 0.62, 0.545], [x, 0.905, 0.745], [x, 0.925, 0.93]], 0.0145, 0.09, 18)), at(cyl(0.0125, 0.0125, 0.3, 18, 'x'), -0.265, 0.7, 0.602))
  add(rubber, null, ...hx.flatMap((x) => [at(cyl(0.0195, 0.0205, 0.128, 24, 'z', 0.004), x, 0.9195, 0.872, 0.1), ...Array.from({ length: 9 }, (_, i) => at(cyl(0.0222, 0.0222, 0.005, 24, 'z', 0.0015), x, 0.9135 + i * 0.0013, 0.818 + i * 0.0125, 0.1))])); add(dark, null, at(softBox(0.094, 0.125, 0.058, 0.007), -0.275, 0.715, 0.642, -0.45), ...hx.map((x) => at(cyl(0.0185, 0.0185, 0.022, 7, 'x', 0.004), x + 0.034, 0.325, 0.437)))
  add(P('#b32a20', 0.4), null, at(cyl(0.021, 0.019, 0.016, 24, 'z', 0.004), -0.275, 0.7625, 0.6605, -0.45)); add(P('#2f7a3f', 0.4), null, at(cyl(0.011, 0.011, 0.008, 20, 'z', 0.002), -0.275, 0.7015, 0.683, -0.45))
  // water: hose coupling, ball valve with its lever, and a small tube to each side of the blade
  add(brass, null, at(cyl(0.0095, 0.0095, 0.05, 18), 0, 0.318, 0.05), at(cyl(0.0145, 0.0145, 0.03, 6, 'z', 0.001), 0, 0.342, 0.056), at(cyl(0.011, 0.011, 0.03, 18, 'z'), 0, 0.342, 0.082), at(cyl(0.0165, 0.0165, 0.026, 12, 'z', 0.002), 0, 0.342, 0.104), at(cyl(0.006, 0.006, 0.02, 12), 0, 0.362, 0.056)); add(P('#a5281f', 0.5), null, at(box(0.013, 0.004, 0.062, { bevel: 0.0015 }), 0, 0.374, 0.078, -0.08))
  add(P('#b9bdb6', 0.3), null, ...[-1, 1].map((q) => tube([[0.006 * q, 0.306, 0.05], [0.03 * q, 0.318, 0.03], [0.043 * q, 0.28, 0.0], [0.04 * q, 0.2, -0.01], [0.036 * q, 0.15, 0.004]], 0.0042, { radial: 8, seg: 40 })))
  // what the yard has stuck on it: arrow for the direction of the blade, a warning, its own number
  add(P('#d9d4c4', 0.5), null, at(box(0.0006, 0.022, 0.07, { bevel: 0 }), 0.0334, 0.262, 0.028, 0.1), at(box(0.0006, 0.048, 0.034, { bevel: 0 }), 0.0334, 0.17, 0.045)); add(P('#c7a233', 0.5), null, at(box(0.0006, 0.034, 0.062, { bevel: 0 }), -0.0296, 0.3, 0.088, 0.41)); add(P('#1e1f20', 0.6), null, at(box(0.0007, 0.011, 0.06, { bevel: 0 }), -0.0293, 0.3095, 0.084, 0.41), ...[0, 1, 2, 3].map((i) => at(box(0.0007, 0.003, 0.026 - (i % 3) * 0.005, { bevel: 0 }), 0.0337, 0.184 - i * 0.0085, 0.045)), stand([[0.008, 0.262], [0.02, 0.272], [0.02, 0.266], [0.052, 0.266], [0.052, 0.258], [0.02, 0.258], [0.02, 0.252]].map(([z, y]): V2 => [z, y]), 0.0007, 0.0336))
  // pointer that follows the chalk line in front of the blade
  const guide = s.mesh(merge([pipe([[-0.12, 0, 0.04], [-0.12, 0, -0.005], [0, 0, -0.025], [0, -0.085, -0.36]], 0.0062, 0.02, 10), at(cyl(0.028, 0.028, 0.005, 28, 'x', 0.0015), 0, -0.138, -0.385), at(box(0.004, 0.075, 0.012), 0.005, -0.11, -0.375, 0.15)]), steel); guide.position.set(0, 0.17, -0.24); guide.rotation.x = o.up ? 1.72 : 0; c.add(guide) // swung up when the saw is rolled about
  pivot.add(c)
  // wheels: solid tyres on pressed hubs; the front pair hangs on an arm that lets the blade down
  const wheel = (x: number, z: number, r: number, w: number) => { g.add(soiled(s, merge([at(cyl(r, r, w, 44, 'x', 0.007), x, r, z), ...[-0.25, 0.25].map((q) => at(cyl(r + 0.0012, r + 0.0012, w * 0.2, 44, 'x', 0.001), x + q * w, r, z))]), rubber, (p) => { const d = Math.hypot(p[1] - r, p[2] - z) / r, k = Math.max(st(0.78, 0.98, d) * st(0.32, 0.6, n(p[2] * 21 + x * 50, p[1] * 21 + p[0] * 30, 3)), 0.5 * st(0.06, 0.0, p[1])); return blend([1, 1, 1], tone('#232323', '#8a8b88')(1), k * 0.8) }, 0.012), s.mesh(merge([...[-1, 1].flatMap((q) => [at(cyl(r * 0.6, r * 0.6, 0.003, 32, 'x', 0.001), x + q * (w / 2 + 0.001), r, z), at(cyl(r * 0.24, r * 0.28, 0.014, 24, 'x', 0.003), x + q * (w / 2 + 0.007), r, z), ...[0, 1, 2, 3, 4].map((i) => at(cyl(0.0045, 0.0045, 0.005, 6, 'x'), x + q * (w / 2 + 0.004), r + Math.cos(i * 1.2566) * r * 0.42, z + Math.sin(i * 1.2566) * r * 0.42))])]), P('#a6a7a4', 0.45, 0.5))) }
  wheel(-0.142, -0.12, 0.062, 0.036); wheel(-0.39, -0.12, 0.062, 0.036); wheel(-0.036, 0.4, 0.1, 0.042); wheel(-0.494, 0.4, 0.1, 0.042)
  g.add(s.mesh(merge([at(cyl(0.01, 0.01, 0.3, 14, 'x'), -0.266, 0.062, -0.12), at(cyl(0.012, 0.012, 0.46, 14, 'x'), -0.265, 0.1, 0.4), ...[-0.18, -0.352].map((x) => tube([[x, 0.062, -0.12], [x, o.up ? 0.2 : 0.12, 0.05]], 0.009, { straight: true, seg: 1 }))]), steel), pivot)
  add(rubber, null, tube([[mx + 0.02, my + 0.112, mz + 0.066], [mx + 0.02, my + 0.13, mz + 0.14], [mx, 0.55, 0.42], [-0.27, 0.62, 0.56], [-0.275, 0.66, 0.64]], 0.0052, { radial: 8, seg: 50 }))
  pivot.position.set(0, 0.1, 0.4); c.position.set(0, -0.1, -0.4); pivot.rotation.x = o.up ? 0.3 : 0; pivot.updateMatrixWorld(true)
  const from = (p: V3, d: V3): V3[] => { const a = new THREE.Vector3(...p).applyMatrix4(c.matrixWorld), b = new THREE.Vector3(...d).transformDirection(c.matrixWorld).multiplyScalar(0.07).add(a); return [a.toArray() as V3, b.toArray() as V3] }
  if (o.hose) g.add(s.mesh(tube([...from([0, 0.342, 0.114], [0, 0.1, 1]), ...o.hose], 0.0098, { radial: 12, seg: 140 }), P('#3c6243', 0.6)))
  if (o.cable) g.add(s.mesh(tube([...from([-0.29, 0.662, 0.668], [0, -1, 0.5]), ...o.cable], 0.0052, { radial: 8, seg: 120 }), rubber))
  return g
}
/**
 * What wet sawing does to the floor, as a colour factor: slurry spread along the `cuts` ([x0, z0, x1, z1]), damp concrete beyond it, wheels of the
 * saw rolled through (`wheels`, the same way). `wet` 1: just sawn, 0: dried to a pale skin with a tide mark. Takes the colour painted there and gives the new one.
 */
export function slurry(o: { cuts: number[][]; wheels?: number[][]; wet: number; wide?: number; seed?: number }): (c: V3, x: number, z: number) => V3 {
  const n = field2(o.seed ?? 51), W = o.wide ?? 1
  return (c, x, z) => {
    const d = Math.min(...o.cuts.map((l) => toLine(x, z, l))); if (d > 0.62 * W && !o.wheels) return c
    const a = n(x * 2.7 + 5, z * 2.7, 3), b = n(x * 9, z * 9 + 3, 4), f = n(x * 34, z * 34, 2), w = W * (0.075 + 0.2 * a), e = d + 0.09 * (b - 0.5) + 0.02 * (f - 0.5), S = st(w, w * 0.62, e), D = st(w + 0.2 * W, w * 0.9, e + 0.05 * (a - 0.5)), rim = S * st(w * 0.62, w * 0.9, e)
    let t = 0; for (const l of o.wheels ?? []) t = Math.max(t, st(0.024, 0.015, toLine(x, z, l)) * st(0.3, 0.5, n(x * 7 + 80, z * 7, 3)))
    const near = st(1.5, 0.45, d), body = Math.min(1, S * (0.62 + 0.5 * st(0.3, 0.6, b)))
    // wheels push it aside where it lies thick and lay it down where the floor was clean
    let wetC = blend(c, blend([0.5, 0.5, 0.495], [0.33, 0.337, 0.34], st(0.35, 0.65, n(x * 5 + 30, z * 5, 3))), body * 0.94); wetC = blend(wetC, wetC.map((v) => v * 0.64) as V3, D * (1 - S)); wetC = blend(wetC, S > 0.5 ? [0.72, 0.7, 0.67] : [0.44, 0.445, 0.445], t * near * (S > 0.5 ? 0.8 : 0.75))
    let dryC = blend(c, blend([1.22, 1.22, 1.2], [1.42, 1.42, 1.4], st(0.35, 0.65, b)), body * 0.8); dryC = blend(dryC, [0.86, 0.855, 0.84], Math.max(0.55 * rim, 0.25 * D * (1 - S))); dryC = blend(dryC, S > 0.5 ? [0.98, 0.97, 0.95] : [1.24, 1.24, 1.22], t * near * 0.6)
    return blend(dryC, wetC, o.wet)
  }
}
/** The thick of the slurry: what the blade throws out and leaves standing in ridges along both sides of the kerf. Wet it shines, dry it is powder. */
export function sludge(s: Stage, cuts: number[][], wet: boolean, o: { seed?: number; skip?: V2[][] } = {}): THREE.Mesh {
  const n = field2(o.seed ?? 52), st0 = 0.0085, parts = cuts.flatMap(([a, b, c, d], q) => ([-1, 1] as const).map((e) => { const L = Math.hypot(c - a, d - b), ux = (c - a) / L, uz = (d - b) / L; return sheet(Math.round(L / st0), 9, (u, v) => {
    const l = u * L, k = 0.6 * n(l * 2.3 + q * 7, e * 3, 3) + 0.4 * n(l * 13 + q * 3, e * 5 + 9, 3), w = 0.006 + 0.13 * st(0.36, 0.72, k), y = v, off = 0.004 + w * y, X = a + ux * l - uz * off * e, Z = b + uz * l + ux * off * e, h = (0.0036 * Math.sin(Math.PI * Math.min(1, y * 1.15 + 0.06)) * (0.35 + 1.3 * n(X * 22, Z * 22, 3)) - 0.0012 * st(0.5, 0.3, k) - 0.0026 * st(0.42, 0.62, n(X * 14 + 40, Z * 14, 3))); return [[X, 0.0008 + h, Z], [X, Z]]
  }, e > 0) }))
  const g = merge(parts); if (o.skip?.length) { const P = g.attributes.position, keep: number[] = []; for (let i = 0; i < P.count; i += 3) { const x = (P.getX(i) + P.getX(i + 1) + P.getX(i + 2)) / 3, z = (P.getZ(i) + P.getZ(i + 1) + P.getZ(i + 2)) / 3; if (!o.skip.some((l) => inside(l, x, z))) keep.push(i, i + 1, i + 2) } g.setIndex(keep) }
  const m = s.mats.copy(wet ? s.mats.plain({ color: '#6b6963', rough: 0.22 }) : s.mats.surface('plaster', { color: '#bcb9b1', scale: 0.4 })); if (wet) m.name = 'fresh'; const q = s.mesh(g, m); q.castShadow = false; return q
}

/** Strokes of the wooden float over a patch, in arcs from where somebody knelt: how high the surface stands there (metres) and how light it is */
function floated(rects: number[][], seed: number): (x: number, z: number) => [number, number] {
  const r = rng(seed * 17), n = field2(seed + 70), S = rects.flatMap(([a, b, c, d]) => { const long = d - b > c - a, L = long ? d - b : c - a, W = long ? c - a : d - b, side = r() < 0.5 ? -1 : 1; return Array.from({ length: Math.round(L / 0.075) }, () => { const t = r() * L, k = (0.5 + 0.24 * r()) * (r() < 0.25 ? -side : side), u = W / 2 + k; return { x: long ? a + u : a + t, z: long ? b + t : b + u, R: Math.abs(k) + (r() - 0.5) * W * 0.9, w: 0.09 + 0.05 * r(), t: r() - 0.5, s: r() * 9 } }) })
  return (x, z) => { let h = 0, c = 0; for (let i = S.length - 1; i >= 0; i--) { const q = S[i], e = (Math.hypot(x - q.x, z - q.z) - q.R) / (q.w / 2), a = Math.atan2(z - q.z, x - q.x); if (Math.abs(e) > 1 + 0.12 * (n(a * 9, q.s, 2) - 0.5)) continue; h = 0.00125 * Math.exp(-(((1 - Math.abs(e)) / 0.1) ** 2)) + 0.00055 * (n(e * 7 + q.s * 5, a * 1.6, 2) - 0.5); c = q.t * 0.08 + 0.09 * (n(e * 8 + q.s * 5, a * 1.4 + 4, 2) - 0.5) - 0.08 * Math.exp(-(((1 - Math.abs(e)) / 0.12) ** 2)); break } return [h + 0.0012 * (n(x * 3, z * 3, 2) - 0.5) + 0.0005 * (n(x * 60, z * 60, 2) - 0.5), c] }
}
/**
 * Concrete struck off and floated in the opening, exactly up to the saw cut: `rects` as [x0, z0, x1, z1] fill the outline without overlap.
 * `dry`: 0 just placed, dark and damp; it turns light from the edges and in patches as it goes to 1.
 */
export function placed(s: Stage, rects: number[][], m: LitMaterial, dry: number, seed = 1): THREE.Group {
  const g = new THREE.Group(), f = floated(rects, seed), n = field2(seed + 33), k = s.mats.copy(m); k.vertexColors = true; k.name = dry < 1 ? 'fresh' : m.name
  for (const [a, b, c, d] of rects) {
    const nx = Math.round((c - a) / 0.0105), nz = Math.round((d - b) / 0.0105), q = sheet(nx, nz, (u, v) => { const x = a + (c - a) * u, z = b + (d - b) * v; return [[x, 0.0014 + f(x, z)[0], z], [x, z]] }, true), P = q.attributes.position, C = new Float32Array(P.count * 3)
    for (let i = 0; i < P.count; i++) { const x = P.getX(i), z = P.getZ(i), e = Math.min(...[[a, b, a, d], [c, b, c, d], [a, b, c, b], [a, d, c, d]].filter((l) => !rects.some((w) => w[0] !== a || w[1] !== b ? inside([[w[0], w[1]], [w[2], w[1]], [w[2], w[3]], [w[0], w[3]]], (l[0] + l[2]) / 2 + (l[0] === l[2] ? (l[0] === a ? -0.01 : 0.01) : 0), (l[1] + l[3]) / 2 + (l[1] === l[3] ? (l[1] === b ? -0.01 : 0.01) : 0)) : false)).map((l) => toLine(x, z, l))), w = f(x, z)[1], p = n(x * 2.2, z * 2.2, 4), y = dry * st(0.75, 0.35, p - 0.3 * st(0.09, 0, e)) + 0.35 * dry * st(0.05, 0, e), v = (1 + w * (1 - 0.6 * dry)) * (0.94 + 0.12 * p) * (1 + 0.55 * Math.min(1, y)) * (1 - 0.16 * (1 - dry) * st(0.012, 0, e)); C.set([v, v, v * (1 - 0.012 * dry)], i * 3) }
    q.setAttribute('color', new THREE.BufferAttribute(C, 3)); const o = s.mesh(q, k); o.castShadow = false; g.add(o)
  } return g
}
/**
 * Cement wiped over the edge of the old slab round a patch: a thin grey film in places, a hand wide at most, streaked the way the float went, and
 * drops where it was carried. It is the floor once more, coloured: `base` tells what is painted there. `drops`: x, z and how wide.
 */
export function wiped(s: Stage, o: V2[], base: (x: number, z: number) => V3, m: LitMaterial, by: V3, q: { drops?: V3[]; seed?: number; much?: number } = {}): THREE.Mesh {
  const n = field2(q.seed ?? 61), much = q.much ?? 1, S = 0.0062, L = o.map((a, i) => [...a, ...o[(i + 1) % o.length]]), [x0, z0, x1, z1] = boundsOf([...o, ...(q.drops ?? []).flatMap(([x, z, k]): V2[] => [[x - k, z - k], [x + k, z + k]])]), nx = Math.round((x1 - x0 + 0.32) / S), nz = Math.round((z1 - z0 + 0.32) / S), pos: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [], at0 = new Map<number, number>()
  const amount = (x: number, z: number) => {
    let k = 0; const d = Math.min(...L.map((l) => toLine(x, z, l)))
    if (d < 0.15 && !inside(o, x, z)) { const p = n(x * 3.1 + 3, z * 3.1, 3), w = 0.016 + 0.13 * much * st(0.4, 0.68, p), streak = 0.5 + 0.5 * st(0.34, 0.56, n(x * 21, z * 21, 3)); k = st(w, w * 0.4, d + (0.012 + 0.25 * w) * (n(x * 15, z * 15 + 9, 3) - 0.5) * 2) * streak * (0.55 + 0.45 * st(0.4, 0.55, p)) }
    for (const [a, b, c] of q.drops ?? []) { const e = Math.hypot(x - a, z - b); if (e < c * 1.5) k = Math.max(k, st(c, c * 0.7, e + c * 0.9 * (n(x * 0.9 / c + a * 9, z * 0.9 / c + b * 5, 2) - 0.5)) * (0.75 + 0.25 * n(x * 40, z * 40, 2))) } return k }
  const V = (i: number, j: number) => { const id = j * (nx + 1) + i; let v = at0.get(id); if (v === undefined) { const x = x0 - 0.16 + i * S, z = z0 - 0.16 + j * S, k = amount(x, z), c = base(x, z); v = pos.length / 3; pos.push(x, 0.0021, z); uv.push(x, z); col.push(...blend(c, by.map((v, q) => 0.6 * v + 0.4 * v * c[q]) as V3, k * 0.95)); at0.set(id, v) } return v }
  const close = (x: number, z: number) => Math.min(...L.map((l) => toLine(x, z, l))) < 0.145 || (q.drops ?? []).some(([a, b, c]) => Math.hypot(x - a, z - b) < c * 1.5)
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const x = x0 - 0.16 + (i + 0.5) * S, z = z0 - 0.16 + (j + 0.5) * S; if (!close(x, z) || inside(o, x, z)) continue; if (amount(x, z) < 0.012) continue; const a = V(i, j), b = V(i + 1, j), c = V(i, j + 1), d = V(i + 1, j + 1); idx.push(a, c, b, b, c, d) }
  // its inner edge lies exactly on the cut
  for (let i = 0; i < pos.length; i += 3) if (inside(o, pos[i], pos[i + 2])) { let e = 9, X = 0, Z = 0; for (const [a, b, c, d] of L) { const t = Math.max(0, Math.min(1, ((pos[i] - a) * (c - a) + (pos[i + 2] - b) * (d - b)) / ((c - a) ** 2 + (d - b) ** 2))), u = a + (c - a) * t, v = b + (d - b) * t, w = Math.hypot(u - pos[i], v - pos[i + 2]); if (w < e) { e = w; X = u; Z = v } } if (e < S * 1.6) { pos[i] = X; pos[i + 2] = Z } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals(); const w = s.mesh(g, m); w.castShadow = false; return w
}

/**
 * Mortar tub of black poly, 38 by 27 inches: ribbed sides leaning out, a rim rolled over all round, dried cement of other jobs on it and the grey
 * of this mix wiped over the edge where the hoe came out. `mix`: what is in it.
 */
export function mortarTub(s: Stage, mix: LitMaterial): THREE.Group {
  const g = new THREE.Group(), n = field2(44), r = rng(47), N = 240, BLACK = '#2b2d30', wet = tone(BLACK, '#676865'), dry = tone(BLACK, '#8f8c84')
  // wall and rim in one go, from the floor up the outside, over the rim, down the inside: half width, half length, height
  const wall: V3[] = [[0.385, 0.235, 0], [0.4, 0.25, 0.004], [0.41, 0.26, 0.04], [0.42, 0.27, 0.08], [0.43, 0.28, 0.12], [0.44, 0.29, 0.155], [0.447, 0.297, 0.181], [0.455, 0.305, 0.184], [0.476, 0.326, 0.184], [0.482, 0.332, 0.176], [0.487, 0.337, 0.177], [0.4905, 0.3405, 0.186], [0.488, 0.338, 0.1945], [0.481, 0.331, 0.2], [0.47, 0.32, 0.2015], [0.459, 0.309, 0.2], [0.451, 0.301, 0.194], [0.446, 0.296, 0.184], [0.438, 0.288, 0.157], [0.428, 0.278, 0.122], [0.418, 0.268, 0.082], [0.408, 0.258, 0.042], [0.399, 0.249, 0.012], [0.38, 0.23, 0.006], [0.001, 0.001, 0.006]]
  const runs = Array.from({ length: 22 }, () => ({ a: r() * 6.2832, l: 0.03 + 0.12 * r() ** 1.5, w: 0.004 + 0.007 * r(), wet: r() < 0.55 }))
  const smear = (a: number, h: number, i: number, x: number, z: number): [number, number] => { // how much is on it, and how wet it still is
    const c = Math.cos(a) * 3, d = Math.sin(a) * 3, p = n(c + 5, d + 5, 3), q = n(c * 7, d * 7 + h * 30, 3), rim = i >= 9 && i <= 17, wetHere = st(0.46, 0.62, n(c * 0.9 + 30, d * 0.9, 3))
    if (i > 17) return [Math.max(st(0.125, 0.105, h - 0.09 * (n(c * 3 + 9, d * 3, 3) - 0.4) - 0.02 * (q - 0.5)), 0.8 * st(0.55, 0.68, q)), 0.85]
    let k = rim ? Math.max(0.14 + 0.36 * st(0.32, 0.72, n(x * 8 + 20, z * 8 + i * 0.1, 4)) + 0.12 * (n(x * 60, z * 60, 2) - 0.5), 0.85 * st(0.57, 0.66, 0.4 * p + 0.6 * n(x * 11 + 3, z * 11 + i * 0.12, 4) + (i > 12 ? 0.02 : 0)) * (0.55 + 0.45 * st(0.3, 0.5, n(x * 46, z * 46, 3)))) : 0.85 * st(0.7, 0.78, n(x * 34, z * 34 + h * 40, 2)) + 0.5 * st(0.62, 0.8, n(c * 2 + 60, d * 2 + h * 6, 3)), w = wetHere
    if (i >= 5 && i < 13) for (const v of runs) { const e = Math.abs(Math.atan2(Math.sin(a - v.a), Math.cos(a - v.a))) * 0.42, t = (0.186 - h) / v.l; if (t < 1) { const f = st(v.w, v.w * 0.6, e * (1 + 0.5 * Math.max(0, t))) * (t < 0.9 ? 1 : 0.7); if (f > k) { k = f; w = v.wet ? 0.9 : 0 } } } return [k, w] }
  const at1 = (a: number, i: number): V3 => { const c = Math.cos(a), d = Math.sin(a), q = (Math.abs(c) ** 5 + Math.abs(d) ** 5) ** (-1 / 5), [w, l, y] = wall[i], rib = i > 0 && i < 6 ? 0.004 * st(0.55, 0.95, Math.cos(a * 22)) : 0, sagged = i > 5 && i < 18 ? 0.004 * Math.sin(a * 2 + 0.6) : 0; return [c * q * (w + rib), y + (y > 0.1 ? sagged : 0), d * q * (l + rib)] }
  const mid: { p: V3; i: number; a: number }[][] = []; for (let i = 0; i < wall.length - 1; i++) { const k = Math.max(1, Math.round(Math.hypot(wall[i + 1][0] - wall[i][0], wall[i + 1][2] - wall[i][2]) / 0.011)); for (let j = 0; j < (i === wall.length - 2 ? 1 : k); j++) mid.push(Array.from({ length: N + 1 }, (_, e) => { const a = (e / N) * 6.2832, A = at1(a, i), B = at1(a, i + 1), t = j / k; return { p: blend(A, B, t), i: i + (t > 0.5 ? 1 : 0), a } })) } mid.push(Array.from({ length: N + 1 }, (_, e) => ({ p: at1((e / N) * 6.2832, wall.length - 1), i: wall.length - 1, a: (e / N) * 6.2832 })))
  const col: number[] = [], shell = sheet(N, mid.length - 1, (u, v) => { const q = mid[Math.round(v * (mid.length - 1))][Math.round(u * N)], [x, y, z] = q.p, [k, w] = smear(q.a, y, q.i, x, z), c = blend([1, 1, 1], blend(dry(1), wet(1), w), Math.min(0.96, k)), t = k * (0.0008 + 0.0012 * n(x * 60, z * 60 + y * 60, 2)), l = Math.hypot(x, z) || 1, up = q.i > 11 && q.i < 17 ? 1 : 0, out = q.i > 17 ? -1 : 1; col.push(...c); return [[x + (up ? 0 : (out * t * x) / l), y + up * t, z + (up ? 0 : (out * t * z) / l)], [q.a * 0.4, y + q.i * 0.01]] }, true)
  shell.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); const poly = s.mats.copy(s.mats.plain({ color: BLACK, rough: 0.5 })); poly.vertexColors = true; poly.side = THREE.DoubleSide; poly.name = 'fresh'; // what lies on it is painted here, the dust of the site on top would hide the black
   g.add(s.mesh(shell, poly))
  // turned over with a hoe and half used up: folds and lumps, a furrow where the last shovelful came out, the stones under a coat of paste
  const F = field2(3), top = (x: number, z: number) => 0.075 + 0.06 * F(x * 3.4, z * 3.4, 2) + 0.05 * x + 0.02 * (1 - (2 * F(x * 7 + 3, z * 11, 2) - 1) ** 2) + 0.018 * F(x * 24, z * 24, 4) + 0.007 * F(x * 95, z * 95, 3) - 0.035 * Math.exp(-(((x + 0.16) / 0.12) ** 2) - ((z - 0.05) / 0.17) ** 2)
  const inner = (x: number, z: number, e = 0) => { const h = Math.max(0.006, Math.min(0.15, top(x, z))), w = 0.4 + 0.27 * h - e, l = 0.25 + 0.27 * h - e; return Math.abs(x / w) ** 5 + Math.abs(z / l) ** 5 < 1 }
  g.add(s.mesh(sheet(230, 150, (u, v) => { let x = (u - 0.5) * 0.9, z = (v - 0.5) * 0.6; const h = top(x, z), w = 0.401 + 0.25 * h, l = 0.251 + 0.25 * h, k = (Math.abs(x / w) ** 5 + Math.abs(z / l) ** 5) ** 0.2; if (k > 1) { x /= k; z /= k } return [[x, k > 1 ? top(x, z) + 0.004 : h, z], [x, z]] }, true), mix))
  const f: V3[] = []; for (let i = 0; i < 1050; i++) { const x = (r() - 0.5) * 0.84, z = (r() - 0.5) * 0.54; if (inner(x, z, 0.02)) f.push([x, top(x, z) - 0.005 - 0.008 * r(), z]) } g.add(...stones(s, f, mix, [0.004, 0.0115], 14)); return g
}
/** Stones of the mix, rounded and under a coat of paste, so they have its colour */
function stones(s: Stage, spots: V3[], m: LitMaterial, size: V2, seed: number): THREE.InstancedMesh[] {
  const r = rng(seed * 13), sets: FieldItem[][] = [[], [], []]; for (const q of spots) { const k = size[0] + (size[1] - size[0]) * r() ** 1.8, v = 0.86 + 0.26 * r(), c = new THREE.Color(v, v * 0.995, v * 0.985); sets[Math.floor(r() * 3)].push({ p: [q[0], q[1] + k * 0.45, q[2]], r: [r() * 6.3, r() * 6.3, r() * 6.3], s: [k * (0.95 + 0.4 * r()), k * (0.65 + 0.3 * r()), k * (0.8 + 0.35 * r())], color: `#${c.getHexString()}` }) }
  return sets.map((f, i) => { const v = mergeVertices(new THREE.IcosahedronGeometry(1, 2).deleteAttribute('uv').deleteAttribute('normal')), p = v.attributes.position as THREE.BufferAttribute, n = field2(i * 7 + 3); for (let j = 0; j < p.count; j++) { const k = 0.66 + 0.62 * n(p.getX(j) * 1.3 + 5, p.getY(j) * 1.3 + p.getZ(j) * 0.9 + 5, 2); p.setXYZ(j, p.getX(j) * k, p.getY(j) * k, p.getZ(j) * k) } v.computeVertexNormals(); return s.field(metricUV(v), m, f, { uvJitter: [1, 1] }) })
}
/** Finishing trowel and wooden float as they are laid down between two passes: paste drying on blade and board, more where the handle meets them */
export function usedTrowels(s: Stage): THREE.Group {
  const g = new THREE.Group(), n = field2(29), steel = s.mats.plain({ color: '#8f9192', rough: 0.4, metal: 0.6 }), wood = s.mats.surface('pineOld', { color: '#c9b79c' }), wet = tone('#8f9192', '#6e706f'), dry = tone('#8f9192', '#a5a39b'), rim = (x: number, z: number, w: number, d: number) => Math.min(w / 2 - Math.abs(x), d / 2 - Math.abs(z))
  const blade = soiled(s, at(box(0.355, 0.0016, 0.102, { bevel: 0.0004 }), 0, 0.0045, 0), steel, ([x, , z]) => { const e = rim(x, z, 0.355, 0.102), k = Math.max(st(0.6, 0.46, n(x * 8, z * 13, 3) + 0.4 * st(0, 0.03, e) - 0.16), st(0.5, 0.62, n(x * 30 + 9, z * 12, 3)) * 0.8); return blend([1, 1, 1], blend(wet(1), dry(1), st(0.4, 0.6, n(x * 5 + 40, z * 5, 3))), k * 0.95) }, 0.006)
  const grip = soiled(s, merge([at(cyl(0.0135, 0.0165, 0.135, 20, 'x', 0.005), 0.012, 0.066, 0), at(cyl(0.0185, 0.0185, 0.006, 20, 'x', 0.002), -0.058, 0.066, 0)]), wood, ([x, y, z]) => blend([1, 0.98, 0.95], [0.56, 1.05, 2.1], st(0.5, 0.62, n(x * 22 + y * 9, z * 22, 3))), 0.008)
  g.add(blade, grip, s.mesh(merge([at(box(0.21, 0.007, 0.019, { bevel: 0.002 }), 0, 0.0085, 0), pipe([[-0.055, 0.01, 0], [-0.064, 0.062, 0], [-0.05, 0.066, 0], [0.05, 0.066, 0]], 0.0045, 0.014), ...[-0.08, -0.03, 0.03, 0.08].map((x) => at(cyl(0.0032, 0.0032, 0.002, 10), x, 0.0128, 0))]), s.mats.plain({ color: '#6f7172', rough: 0.45, metal: 0.6 })))
  const f = new THREE.Group(), board = (x: number, y: number, z: number): V3 => { const e = rim(x, z, 0.385, 0.102), k = y < 0.012 ? 0.9 : Math.max(st(0.66, 0.5, n(x * 9 + 20, z * 14, 3) + 0.34 * st(0, 0.03, e) - 0.08), 0.75 * st(0.58, 0.68, n(x * 26, z * 14 + 7, 3))); return blend([0.92, 0.9, 0.86], [0.52, 1.0, 2.1], k * 0.94) }
  f.add(soiled(s, box(0.385, 0.019, 0.102, { bevel: 0.0025, grain: 'x' }), wood, ([x, y, z]) => board(x, y + 0.0095, z), 0.0075), soiled(s, merge([...[-0.05, 0.05].map((x) => at(box(0.024, 0.03, 0.024, { bevel: 0.003 }), x, 0.024, 0)), at(softBox(0.165, 0.032, 0.033, 0.0135), 0, 0.052, 0)]), wood, ([x, y, z]) => blend([0.95, 0.92, 0.87], [0.52, 1.0, 2.1], 0.9 * st(0.55, 0.42, n(x * 18 + 3, z * 20 + y * 14, 3) + 0.5 * st(0.02, 0.045, y) - 0.1)), 0.008)); f.position.set(0.16, 0.0095, 0.24); f.rotation.y = 0.5; g.add(f)
  return g
}

/** A thing as one piece of soft stuff: cut into triangles no longer than `edge`, every point moved by `f`, its facets shaded over. `drop` leaves triangles out by their middle, `both` draws the inside too */
export function moulded(s: Stage, o: THREE.Object3D, edge: number, f: (p: V3) => V3, q: { drop?: (p: V3) => boolean; both?: boolean } = {}): THREE.Group {
  const out = new THREE.Group(), v = new THREE.Vector3(); o.updateMatrixWorld(true)
  o.traverse((e) => {
    const k = e as THREE.Mesh; if (!k.isMesh) return; const a = k.geometry.index ? k.geometry.toNonIndexed() : k.geometry, A = a.attributes.position, T = a.attributes.uv, c = A.count, P = new Float32Array(c * 3), U = new Float32Array(c * 2); for (let i = 0; i < c; i++) { v.fromBufferAttribute(A as THREE.BufferAttribute, i).applyMatrix4(k.matrixWorld); P.set([v.x, v.y, v.z], i * 3); U.set([T.getX(i), T.getY(i)], i * 2) }
    let g: Geo = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2)); g = new TessellateModifier(edge, 8).modify(g)
    const p = g.attributes.position as THREE.BufferAttribute, w = g.attributes.uv, pos: number[] = [], uv: number[] = [], key: string[] = []
    for (let i = 0; i < p.count; i += 3) { const l = [0, 1, 2].map((j): V3 => [p.getX(i + j), p.getY(i + j), p.getZ(i + j)]), m = [0, 1, 2].map((j) => (l[0][j] + l[1][j] + l[2][j]) / 3) as V3; if (q.drop?.(m)) continue; l.forEach((t, j) => { pos.push(...f(t)); uv.push(w.getX(i + j), w.getY(i + j)); key.push(t.map((x) => Math.round(x * 2e4)).join()) }) }
    const n = new Map<string, THREE.Vector3>(), x = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3(); for (let i = 0; i < key.length; i += 3) { x.fromArray(pos, i * 3); y.fromArray(pos, i * 3 + 3).sub(x); z.fromArray(pos, i * 3 + 6).sub(x); y.cross(z); for (let j = 0; j < 3; j++) { const t = n.get(key[i + j]); if (t) t.add(y); else n.set(key[i + j], y.clone()) } }
    const N: number[] = []; n.forEach((t) => t.normalize()); for (const t of key) N.push(...(n.get(t)!.toArray() as V3)); g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    let m = k.material as LitMaterial; if (q.both) { const b = m.name; m = s.mats.copy(m); m.name = b; m.side = THREE.DoubleSide } out.add(s.mesh(g, m))
  }); return out
}

/**
 * Electric demolition hammer laid down on its side: it rests on the rib of its body and on the tip of the flat chisel, the grip stands clear of the
 * floor. x, z: under its body, `ry`: where the chisel points (0: +x). `cable`: the way of the cord over the floor from the sleeve on. Null without the scan.
 */
export function chipper(s: Stage, x: number, z: number, ry: number, cable: V3[], size = 1.12): THREE.Group | null {
  const tool = scan(s, 'hammer-demolition', { tint: '#d8d2c6' }); if (!tool) return null
  const up = new THREE.Vector3(-0.0063, 0.0896, 0.996).normalize(), ahead = new THREE.Vector3(0, -1, 0), X = ahead.addScaledVector(up, -ahead.dot(up)).normalize(), Z = X.clone().cross(up), M = new THREE.Matrix4().makeBasis(X, up, Z).transpose(), lie = new THREE.Group(), g = new THREE.Group(), n = field2(19)
  const edge = at(box(0.05, 0.11, 0.021, { bevel: 0.001 }), 0, 0, 0), e = edge.attributes.position as THREE.BufferAttribute; for (let i = 0; i < e.count; i++) { const t = (e.getY(i) + 0.055) / 0.11; e.setXYZ(i, e.getX(i) * (1 - 0.56 * t * t), e.getY(i), e.getZ(i) * (0.12 + 0.88 * t)) } edge.computeVertexNormals(); edge.translate(0, -0.285, 0)
  const steel = s.mats.plain({ color: '#6d6a66', rough: 0.42, metal: 0.8 }), rust = tone('#6d6a66', '#7a5a45'), grey = tone('#6d6a66', '#b4b0a6'), bit = soiled(s, merge([at(cyl(0.0105, 0.0105, 0.3, 6), 0, -0.09, 0), edge]), steel, (p) => blend([1, 1, 1], blend(rust(1), grey(1), st(0.35, 0.6, n(p[1] * 14 + 9, p[0] * 30, 3) + 0.6 * st(-0.2, -0.33, p[1]) - 0.1)), 0.75 * st(0.4, 0.62, n(p[1] * 22, p[0] * 40 + p[2] * 30, 3) + 0.25 * st(-0.22, -0.3, p[1]))), 0.01); bit.position.set(-0.109, 0, 0.001)
  lie.add(tool, bit); lie.quaternion.setFromRotationMatrix(M); lie.scale.setScalar(size); g.add(lie); lie.updateMatrixWorld(true)
  let y = 9; const v = new THREE.Vector3(); g.traverse((q) => { const k = q as THREE.Mesh; if (!k.isMesh) return; const p = k.geometry.attributes.position as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) y = Math.min(y, v.fromBufferAttribute(p, i).applyMatrix4(k.matrixWorld).y) }); const mid = new THREE.Vector3(-0.03, 0.2, 0).applyMatrix4(lie.matrixWorld); lie.position.set(-mid.x, 0.0006 - y, -mid.z)
  g.position.set(x, 0, z); g.rotation.y = ry; g.updateMatrixWorld(true); const q = lie.matrixWorld, a = new THREE.Vector3(0.112, 0.458, 0.001).applyMatrix4(q), b = new THREE.Vector3(0.155, 0.47, 0.001).applyMatrix4(q), out = new THREE.Group(); out.add(g, s.mesh(tube([a.toArray() as V3, b.toArray() as V3, ...cable], 0.0055, { radial: 8, seg: 220 }), s.mats.plain({ color: '#20211f', rough: 0.7 }))); return out
}

/** Eighty-pound bags of concrete mix from the yard, two to a layer and every layer across the last: heavy, slumped into each other, no two alike. Null without the scan */
export function bagStack(s: Stage, n: number, seed = 1): THREE.Group | null {
  const g = new THREE.Group(), r = rng(seed * 31), k = field2(seed + 5), TINT = ['#efe9df', '#d9cfc0', '#e6ded0', '#cfc6b8', '#f2ede4', '#ddd6ca', '#e9dfcf', '#d2cabd'], H = 0.133
  for (let i = 0; i < n; i++) {
    const l = Math.floor(i / 2), e = i % 2 ? 1 : -1, across = l % 2 === 1, size: V3 = [1.0 + 0.05 * r(), 0.94 + 0.08 * r(), 1.0 + 0.04 * r()], bag = scan(s, 'bag-concrete', { size, tint: TINT[(i * 3 + seed) % TINT.length] }); if (!bag) return null
    const top = l === Math.floor((n - 1) / 2), a = i * 3.7, sag = 0.006 + 0.012 * r(), lean = 0.02 * (r() - 0.5), q = moulded(s, bag, 0.024, ([x, y, z]) => {
      const t = Math.min(1, y / 0.14), u = Math.abs(z) / 0.3, w = Math.abs(x) / 0.2, soft = 0.022 * (k(x * 5 + a, z * 5, 2) - 0.5), fold = 0.0045 * (1 - Math.abs(2 * k(x * 16 + a, z * 9 + a, 2) - 1)) ** 3 + 0.003 * (1 - Math.abs(2 * k(x * 34, z * 30 + a, 2) - 1)) ** 4, droop = l ? sag * (u ** 3 + 0.4 * w ** 3) - 0.007 * st(0.2, 0, Math.abs(z)) : 0
      return [x * (1 + 0.05 * (1 - t) * t * 4 * k(z * 6 + a, 3, 2)) + lean * t * u, Math.max(0.0008, y + t * (soft + fold) - (top ? 0 : 0.008 * t * (1 - w ** 2) * (1 - u ** 2)) - droop - (l ? 0.0065 : 0)), z * (1 + 0.03 * (4 * t * (1 - t)) * (k(x * 7 + a, 9, 2) - 0.3)) + 0.012 * t * (k(x * 6 + 4, a, 2) - 0.5)] })
    q.position.set(across ? 0.02 * (r() - 0.5) : e * 0.207 + 0.012 * (r() - 0.5), l * H, across ? e * 0.207 + 0.012 * (r() - 0.5) : 0.03 * (r() - 0.5)); q.rotation.y = (across ? Math.PI / 2 : 0) + (r() < 0.5 ? Math.PI : 0) + (r() - 0.5) * 0.09; g.add(q)
  } return g
}
/** The same bag slit across one end, shaken out and dropped: flat, creased, grey inside, what was left in it run out at the mouth. Its mouth lies toward +z. Null without the scan */
export function spentBag(s: Stage, seed = 1, o: { powder?: boolean } = {}): THREE.Group | null {
  const bag = scan(s, 'bag-concrete', { tint: '#d8cfc1' }), k = field2(seed + 15); if (!bag) return null
  const g = new THREE.Group(), crease = (x: number, z: number, p: number) => (1 - Math.abs(2 * k(x, z, 2) - 1)) ** p, floor = (x: number, z: number) => 0.0012 + 0.05 * st(0.45, 0.8, k(x * 4.2 + 3, z * 3.6, 2)) + 0.022 * crease(x * 5.5, z * 4.5 + 7, 5) + 0.009 * crease(x * 14 + 5, z * 12, 4)
  g.add(moulded(s, bag, 0.014, ([x, y, z]) => { const X = x * (1.34 + 0.05 * k(z * 6, 2, 2)), t = Math.max(0, Math.min(1, y / 0.15)), open = st(0.02, 0.27, z), Z = z * 0.97 + 0.02 * (k(x * 7, 5, 2) - 0.5), body = Math.max(0, 1 - (Math.abs(x) / 0.2) ** 4), h = floor(X, Z), full = body * (0.008 + 0.022 * st(0.5, 0.75, k(x * 5 + 40, z * 4, 2)) + 0.05 * open * (0.35 + 0.65 * k(x * 5 + 9, 3, 2))) + 0.016 * crease(x * 9 + z * 3, z * 6 + 30, 4) + 0.006 * crease(x * 26, z * 24, 3); return [X, h + t * full, Z] }, { both: true, drop: ([x, , z]) => z > 0.236 + 0.022 * (k(x * 22, 7, 3) - 0.5) + 0.018 * Math.sin(x * 9) }))
  if (o.powder ?? true) { const m = s.mats.surface('concreteNew', { color: '#d2d2cd' }), a = mound(s, 0.07, 0.055, 0.024, m, { seed: seed + 4, clods: 120, size: 0.004 }), b = stain(s, 0.36, 0.3, m, { seed: seed + 9, lift: 0.0014, cover: 0.24, fine: 0.62 }); a.position.set(0.03, 0.0005, 0.255); b.rotation.x = -Math.PI / 2; b.position.set(0.03, 0.0008, 0.33); g.add(a, b) } return g
}

/**
 * Floor drain set ahead of the pour: white body with its ring screwed down, throat closed with a knock-out test plug so no concrete gets in, below it
 * the P-trap, a U of two sweeps between hubs. `arm`: height of the outlet (axis), which leaves toward -z; `turn`: how far the U is swivelled out of that line.
 */
export function trapped(s: Stage, M: Pvc, arm: number, r = 0.0302, turn = -1.2): { g: THREE.Group; out: V3 } {
  const q = new Parts(), k = r * 1.2, w = 0.058, b = arm - 0.052, ux = Math.sin(turn), uz = -Math.cos(turn), ex = 2 * w * ux, ez = 2 * w * uz, seam = (y: number, x: number, z: number) => q.add(M.pvc, at(cyl(k, k, 0.027, 28, 'y', 0.002), x, y, z)).add(M.primer, at(cyl(r * 1.02, r * 1.02, 0.018, 28), x, y + 0.021, z))
  const U = Array.from({ length: 17 }, (_, i): V3 => { const a = (i / 16) * Math.PI; const e = w - Math.cos(a) * w; return [e * ux, b - Math.sin(a) * w, e * uz] })
  q.add(M.pvc, tube([[0, -0.06, 0], [0, b, 0]], r, { straight: true, seg: 1, radial: 28 }), tube([[0, b + 0.012, 0], ...U, [ex, b + 0.012, ez]], r * 1.13, { straight: true, seg: 40, radial: 28 }), pipe([[ex, b, ez], [ex, arm, ez], [ex, arm, ez - 0.085]], r * 1.13, r * 1.6, 24)); seam(b + 0.006, 0, 0); seam(b + 0.004, ex, ez)
  q.add(M.pvc, at(cyl(k, k, 0.027, 28, 'z', 0.002), ex, arm, ez - 0.078)).add(M.primer, at(cyl(r * 1.02, r * 1.02, 0.018, 28, 'z'), ex, arm, ez - 0.1)); q.add(M.pvc, at(lathe([[0.036, -0.096], [0.043, -0.096], [0.043, -0.056], [0.056, -0.04], [0.072, -0.03], [0.072, -0.012], [0.0775, -0.009], [0.0775, 0.001], [0.0755, 0.003], [0.0655, 0.003], [0.064, 0.001], [0.064, -0.008], [0.047, -0.014], [0.047, -0.03]], 48, 0.35), 0, 0, 0)).add(M.primer, at(cyl(r * 1.02, r * 1.02, 0.014, 28), 0, -0.103, 0))
  const g = q.group(s); g.add(s.mesh(merge([at(cyl(0.0632, 0.0632, 0.006, 48, 'y', 0.0014), 0, 0.0006, 0), at(cyl(0.05, 0.05, 0.002, 48), 0, 0.0042, 0), ...[0, 1, 2].map((i) => at(box(0.1, 0.0045, 0.004, { bevel: 0.0009 }), 0, 0.0062, 0, 0, (i * Math.PI) / 3)), at(cyl(0.011, 0.011, 0.008, 6), 0, 0.0078, 0)]), s.mats.plain({ color: '#c2571f', rough: 0.45 })), s.mesh(merge([0, 1, 2].map((i) => at(cyl(0.0048, 0.0048, 0.0024, 14), 0.0705 * Math.cos(i * 2.1 + 0.4), 0.0038, 0.0705 * Math.sin(i * 2.1 + 0.4)))), s.mats.surface('brushed', { color: '#bfc2c4' })))
  return { g, out: [ex, arm, ez - 0.085] }
}
/** Two-by-four the concrete was struck off with: grey and wet along the edge that ran over it, splashed above */
export function screed(s: Stage, l = 1.1): THREE.Mesh {
  const n = field2(37); return soiled(s, box(l, 0.089, 0.038, { bevel: 0.002 }), s.mats.surface('pineOld'), ([x, y, z]) => { const h = y + 0.0445, k = Math.max(st(0.034, 0.02, h - 0.03 * (n(x * 7, z * 9, 3) - 0.4)) * st(0.52, 0.4, Math.abs(x) - 0.03 * n(z * 20, h * 20, 2)), 0.85 * st(0.64, 0.7, n(x * 26, h * 26 + z * 30, 2)), 0.5 * st(0.55, 0.7, n(x * 5 + 40, h * 9, 3))); return blend([0.95, 0.93, 0.9], [0.44, 0.84, 1.75], 0.92 * k) }, 0.012)
}
