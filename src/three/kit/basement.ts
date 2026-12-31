import * as THREE from 'three'
import { at, box, cyl, extrude, merge, mergeVertices, metricUV, pipe, rng, softBox, tube, type V3 } from './geo'
import { smooth, type FieldItem, type Stage } from '../engine/stage'
import type { LitMaterial } from '../engine/materials'
import { letters } from './cellar'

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
  const g = new THREE.Group(); g.add(s.mesh(merge([...[-0.17, 0.17].map((x) => pipe([[x, 0.012, 0], [x, 1.05, 0], [x, 1.25, -0.09], [x * 0.4, 1.3, -0.12]], 0.014, 0.09)), ...[0.25, 0.55, 0.85, 1.05].map((y) => at(box(0.34, 0.03, 0.012), 0, y, 0)), at(box(0.37, 0.007, 0.225), 0, 0.012, 0.095), at(box(0.34, 0.06, 0.008), 0, 0.04, 0.002), ...[-0.17, 0.17].map((x) => at(extrude([[0, 0], [0.09, 0], [0, 0.09]], 0.006), x, 0.014, 0.008, 0, -Math.PI / 2)), at(cyl(0.009, 0.009, 0.46, 12, 'x'), 0, 0.12, -0.12), ...[-0.15, 0.15].map((x) => tube([[x, 0.3, 0], [x, 0.12, -0.12]], 0.008, { straight: true, seg: 1 }))]), s.mats.plain({ color: '#8f2a22', rough: 0.5, metal: 0.3 })))
  g.add(s.mesh(merge([-0.24, 0.24].map((x) => at(cyl(0.12, 0.12, 0.05, 30, 'x', 0.016), x, 0.12, -0.12))), s.mats.plain({ color: '#1d1d1e', rough: 0.75 })), s.mesh(merge([-0.24, 0.24].map((x) => at(cyl(0.05, 0.05, 0.054, 24, 'x', 0.002), x, 0.12, -0.12))), s.mats.plain({ color: '#b9bdbf', rough: 0.45, metal: 0.6 }))); return g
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
