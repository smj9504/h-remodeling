import * as THREE from 'three'
import { at, box, cyl, extrude, merge, mergeGeometries, mergeVertices, metricUV, rng, tube, type V3 } from './geo'
import { lerp, smooth, type FieldItem, type FieldOptions, type PartTiming, type Stage } from '../engine/stage'
import type { LitMaterial } from '../engine/materials'

/**
 * An old deck on its way out. Every length of wood is its own: worn face, bare back with the marks of the joists, dirty edges,
 * fresh tan where it broke, nails still in it. They are laid down one after another and each comes to rest on what is below it.
 */
type V2 = [number, number]
type Geo = THREE.BufferGeometry
type RGB = [number, number, number]
const TAU = 6.2832, clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v)), mix = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)], dim = (a: RGB, k: number): RGB => [a[0] * k, a[1] * k, a[2] * k]
/** Smooth noise, 0..1 */
const vn = (x: number, z: number, s = 0) => { const h = (a: number, b: number) => { const q = Math.sin(a * 127.1 + b * 311.7 + s * 7.13) * 43758.5453; return q - Math.floor(q) }, i = Math.floor(x), j = Math.floor(z), u = smooth(x - i), v = smooth(z - j); return lerp(lerp(h(i, j), h(i + 1, j), u), lerp(h(i, j + 1), h(i + 1, j + 1), u), v) }

/** Triangles, each corner with its colour (multiplies that of the wood) */
class Skin {
  private p = new Float32Array(9216); private c = new Float32Array(9216); private n = 0
  private pt(a: V3, c: RGB) { const { p, c: q, n } = this; p[n] = a[0]; p[n + 1] = a[1]; p[n + 2] = a[2]; q[n] = c[0]; q[n + 1] = c[1]; q[n + 2] = c[2]; this.n += 3 }
  tri(a: V3, b: V3, d: V3, ca: RGB, cb = ca, cd = ca) { if (this.n + 9 > this.p.length) { const p = this.p, c = this.c; (this.p = new Float32Array(p.length * 2)).set(p); (this.c = new Float32Array(c.length * 2)).set(c) } this.pt(a, ca); this.pt(b, cb); this.pt(d, cd) }
  quad(a: V3, b: V3, d: V3, e: V3, ca: RGB, cb = ca, cd = ca, ce = ca) { this.tri(a, b, d, ca, cb, cd); this.tri(a, d, e, ca, cd, ce) }
  geo(uv: V2, turn: V2 = [1, 1]): Geo | null { if (!this.n) return null; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.p.slice(0, this.n), 3)); g.setAttribute('color', new THREE.BufferAttribute(this.c.slice(0, this.n), 3)); g.computeVertexNormals(); metricUV(g, 'x', uv); const U = g.attributes.uv; for (let i = 0; i < U.count; i++) U.setXY(i, U.getX(i) * turn[0], U.getY(i) * turn[1]); return g }
}
/** Same colour all over, so that parts without colours of their own can be put together with the rest */
const plain = (g: Geo, c: RGB = [1, 1, 1]): Geo => { const o = g.index ? g.toNonIndexed() : g, n = o.attributes.position.count, k = new Float32Array(n * 3); for (let i = 0; i < n; i++) k.set(c, i * 3); o.setAttribute('color', new THREE.BufferAttribute(k, 3)); return o }

/** How an end came off: sawn long ago, cut now, snapped off in splinters, rotted through, split far down along the grain, torn out round its two nails */
export type End = 'old' | 'cut' | 'split' | 'rot' | 'long' | 'nail'
/** What a surface is finished with: paint worn off in flakes, bare weathered wood, wood that never saw the sun */
export type Finish = 'paint' | 'grey' | 'raw'
export interface Wood {
  l: number; w: number; t: number; seed: number; ends?: [End, End]
  /** Its good face; the rest is bare */
  face?: Finish
  /** Distance of the joists it was nailed to. The marks they left are on its back, with the nails. */
  nails?: number
  /** Lumber stained from above: distance of the boards that lay on it (its top edge is +z). Same look on both sides. */
  drip?: number
  /** Where along it one of the gaps between those boards was */
  gapAt?: number
}
type Built = { mat: Finish | 'iron'; g: Geo }[]

const FRESH: RGB = [1.32, 1.14, 0.93], BACK: RGB = [0.35, 0.39, 0.45], EDGE: RGB = [0.3, 0.32, 0.35], ROT: RGB = [0.22, 0.17, 0.13], AGED: RGB = [0.55, 0.57, 0.59]
/** One length of wood along x, face up, its middle at the origin */
export function wood(o: Wood): Built {
  const { l, w, t } = o, r = rng(o.seed * 97 + 13), J = () => (r() - 0.5) * 2, ends = o.ends ?? ['old', 'old'], thin = t < 0.032, top = new Skin(), bare = new Skin(), n = Math.max(6, Math.round(w / (o.drip ? 0.0175 : 0.0125))), lay = thin ? 3 : Math.max(3, Math.round(t / 0.013))
  // how far each strand of each layer falls short of the full length: a slanting break, with a few long slivers that held on
  const breaks = ends.map((e) => {
    const reach = e === 'split' ? Math.min(0.03 + 0.2 * r() ** 1.6, l * 0.3) : e === 'rot' ? Math.min(0.05 + 0.07 * r(), l * 0.2) : e === 'long' ? Math.min(0.24 + 0.3 * r(), l * 0.38) : e === 'nail' ? Math.min(0.06 + 0.07 * r(), l * 0.25) : 0.002, slant = J() * (r() < 0.5 ? 0.35 : 1.3), at_ = 0.25 + 0.5 * r(), way = r() < 0.5 ? 1 : -1, worn = r() < 0.3, sl = Array.from({ length: 1 + Math.floor(r() * 3) }, () => [r(), 0.05 + 0.1 * r(), 0.5 + 0.5 * r(), r() * lay]), q = J() * (e === 'old' ? 0.004 : 0.012), s = Math.floor(r() * 900)
    const fuzz = (v: number, k: number) => 0.55 * (vn(v * 17, k * 1.7, s + 1) - 0.5) + 0.3 * (vn(v * 6, k * 0.9, s + 2) - 0.5)
    return { e, reach, worn, cut: (v: number, k: number) => e === 'old' || e === 'cut' ? q * (v - 0.5) * 2 + 0.013
      : e === 'long' ? 0.013 + (reach - 0.013) * clamp(smooth(clamp((way * (v - at_ - 0.05 * (k / lay - 0.5))) / 0.1 + 0.5)) * (0.86 + 0.3 * fuzz(v, k)))
      : e === 'nail' ? 0.01 + (reach - 0.01) * clamp(Math.max(0, 1 - Math.abs(v - 0.2) / 0.17, 0.85 - Math.abs(v - 0.8) / 0.2) * (0.75 + fuzz(v, k)) + 0.14 * vn(v * 13, k, s))
      : reach * clamp(0.62 + slant * (v - 0.5) + 0.55 * (vn(v * 5, k * 0.7, s) - 0.5) + 0.35 * (vn(v * 17, k * 1.7, s + 1) - 0.5) + 0.1 * (k / lay - 0.5) - (e === 'split' ? sl.reduce((a, [c, b, h, z]) => a + h * Math.max(0, 1 - Math.abs(v - c) / b) * Math.max(0, 1 - Math.abs(k - z) / 1.6), 0) : 0), 0, 1) }
  })
  // cupped, a little crooked and twisted
  const cup = thin ? 0.0022 * (0.3 + r()) : 0, crook = J() * 0.0016 * l * l * 0.5, sag = -0.0012 * l * r(), twist = J() * 0.006, sh = (x: number, v: number, y: number): V3 => { const u = (2 * x) / l, z = (v - 0.5) * w; return [x, y + cup * (4 * (v - 0.5) ** 2 - 0.4) + sag * (1 - u * u) + twist * u * z, z + crook * (1 - u * u)] }
  const soft = Math.min(thin ? 0.0045 : 0.0025, t / 4), yOf = (k: number, v: number) => { const y = -t / 2 + (t * k) / lay, e = v === 0 || v === 1; return k === lay && e ? y - soft : k === 0 && e ? y + soft * 0.5 : y }, V = Array.from({ length: n + 1 }, (_, i) => (i === 0 ? 0 : i === n ? 1 : i === 1 ? soft / w : i === n - 1 ? 1 - soft / w : i / n))
  const R = breaks.map((b) => (b.e === 'old' || b.e === 'cut' ? 0.03 : b.reach + 0.02)), nailAt: number[] = [], print: V3[] = []; if (o.nails) for (let x = -l / 2 + 0.03 + r() * 0.2; x < l / 2 - 0.03; x += o.nails) { nailAt.push(x); print.push([0.12 + 0.55 * r(), r() ** 1.5, r() ** 1.5]) }
  // stations along it: more of them where something is to be seen
  const nx = Math.max(1, Math.round(l / 0.35)), X = Array.from({ length: nx + 1 }, (_, i) => lerp(-l / 2 + R[0], l / 2 - R[1], i / nx)); for (const x of nailAt) for (const d of [-0.03, -0.019, 0.019, 0.03]) if (x + d > X[0] && x + d < l / 2 - R[1]) X.push(x + d)
  if (o.drip) for (let x = X[0] + 0.012; x < l / 2 - R[1]; x += 0.0125) X.push(x); X.sort((a, b) => a - b)
  // colours: a joist keeps the wood pale and clean where a board lay on it, black lines grow where water ran down between them
  const shift = o.gapAt !== undefined ? (o.drip ?? 0) / 2 - o.gapAt : r() * 0.14, tone = o.drip ? 0.68 + 0.6 * r() : 0.84 + 0.34 * r(), warm = J() * 0.06, own = (c: RGB): RGB => [c[0] * tone * (1 + warm), c[1] * tone, c[2] * tone * (1 - warm)], fresh = (v: number, old = false): RGB => dim(old ? AGED : FRESH, 0.6 + 0.55 * v), back = own(o.face ? dim(BACK, 0.75 + 0.6 * r()) : [0.52, 0.49, 0.46]), edge = own(EDGE)
  const gap = (x: number, wide: number) => { const p = o.drip!, q = Math.abs(((((x + shift) % p) + p) % p) - p / 2); return Math.max(0, 1 - q / wide) }, streak = (x: number) => { const p = o.drip!, i = Math.floor((x + shift) / p); return 0.1 + 1.15 * vn(i * 3.7, 1.3, o.seed) }
  const under = (x: number, v: number): RGB => { let c = dim(back, 0.8 + 0.4 * vn(x * 4, v * 3, o.seed + 5)); nailAt.forEach((a, i) => { const d = Math.abs(x - a), k = 0.6 + 0.8 * vn(v * 7, i, o.seed + 6); if (d < 0.0195) c = mix(c, own([0.86, 0.77, 0.66]), Math.min(1, print[i][0] * k)); else if (d < 0.031) c = dim(c, 1 - 0.6 * print[i][x > a ? 1 : 2] * Math.min(1, k)) }); return c }
  const face = (x: number, v: number): RGB => dim(own([1, 1, 1]), (0.84 + 0.3 * vn(x * 2.2, v * 2, o.seed + 7)) * (Math.min(x + l / 2, l / 2 - x) < 0.05 ? 0.78 : 1))
  /** Side of a joist: `h` from its bottom (0) to its top (1) */
  const side = (x: number, h: number): RGB => { const p = o.drip!, base = own(mix([0.35, 0.385, 0.44], [0.28, 0.325, 0.4], vn(x * 1.1, h * 1.5, o.seed + 12))), a = streak(x), run = clamp((h - (1 - a * 0.95)) / 0.25), k = Math.max(gap(x, 0.014 + 0.02 * h) * run, 0.6 * clamp((h - 0.8) / 0.2) * vn(x * 6, 3, o.seed + 13)), i = Math.floor((x + shift + p / 2) / p), w = i * 2.3 + o.seed, rust = vn(w, 7.7, 5) > 0.56 ? Math.max(0, 1 - Math.abs(((((x + shift + p / 2) % p) + p) % p) - p / 2 - 0.045 * (vn(w, 2.2, 6) > 0.5 ? 1 : -1)) / 0.011) * clamp((h - 1 + 0.2 + 0.7 * vn(w, 4.4, 7)) / 0.3) : 0; return dim(mix(mix(base, [0.1, 0.085, 0.075], 0.92 * k), [0.46, 0.2, 0.1], 0.75 * rust), 0.78 + 0.4 * vn(x * 3, h * 2, o.seed + 9)) }
  const crown = (x: number): RGB => dim(mix(own(mix([0.38, 0.4, 0.43], [0.86, 0.84, 0.78], streak(x + 0.07) * 0.9)), [0.12, 0.1, 0.09], 0.95 * clamp(gap(x, 0.03) * 1.5)), 0.8 + 0.35 * vn(x * 21, 1, o.seed + 14)), sheet = (up: boolean): ((x: number, v: number) => RGB) => o.drip ? (x, v) => side(x, v) : up ? face : under
  const faceOn = o.face && o.face !== 'raw' ? top : bare, last = X.length - 1
  for (let k = 0; k < lay; k++) {
    const lo = (v: number) => yOf(k, v), hi = (v: number) => yOf(k + 1, v), E = [0, 1].map((s) => V.map((v) => (s ? 1 : -1) * (l / 2 - breaks[s].cut(v, k))))
    for (const up of [true, false]) {
      const whole = up ? k === lay - 1 : k === 0, y = up ? hi : lo, S = whole && up ? faceOn : bare, C = sheet(up), put = (a: V3, b: V3, c: V3, d: V3, ...q: RGB[]) => (up ? S.quad(a, d, c, b, q[0], q[3], q[2], q[1]) : S.quad(a, b, c, d, q[0], q[1], q[2], q[3]))
      for (let i = 0; i < n; i++) {
        const [a, b] = [V[i], V[i + 1]]; if (whole) for (let j = 0; j < last; j++) { const [p, q] = [X[j], X[j + 1]], m = (p + q) / 2, hard = nailAt.length && !up; put(sh(p, a, y(a)), sh(q, a, y(a)), sh(q, b, y(b)), sh(p, b, y(b)), C(hard ? m : p, a), C(hard ? m : q, a), C(hard ? m : q, b), C(hard ? m : p, b)) }
        for (const s of [0, 1]) { const x = s ? X[last] : X[0], c = (v: number): RGB => (whole ? C(x, v) : breaks[s].e === 'rot' ? ROT : fresh(vn(v * 9, k * 2.1, o.seed), breaks[s].worn)), f = (v: number): RGB => (whole ? (breaks[s].e === 'rot' ? mix(C(x, v), ROT, 0.7) : C(x, v)) : c(v)), A: [V3, V3, V3, V3] = [sh(x, a, y(a)), sh(E[s][i], a, y(a)), sh(E[s][i + 1], b, y(b)), sh(x, b, y(b))]; if (s) put(...A, c(a), f(a), f(b), c(b)); else put(A[0], A[3], A[2], A[1], c(a), c(b), f(b), f(a)) }
      }
    }
    // long edges, and the ends
    for (const v of [0, 1]) { const xs = [E[0][v * n], ...X, E[1][v * n]], u = v ? crown : (x: number) => (o.drip ? own([0.32, 0.345, 0.38]) : dim(edge, 0.8 + 0.4 * vn(x * 5, k, o.seed + 3))); for (let j = 0; j < xs.length - 1; j++) { const [p, q] = [xs[j], xs[j + 1]], cp = o.drip ? u(p) : dim(edge, 0.8 + 0.4 * vn(p * 5, k, o.seed + 3)), cq = o.drip ? u(q) : dim(edge, 0.8 + 0.4 * vn(q * 5, k, o.seed + 3)), a = sh(p, v, lo(v)), b = sh(q, v, lo(v)), c = sh(q, v, hi(v)), d = sh(p, v, hi(v)); if (v) bare.quad(a, b, c, d, cp, cq, cq, cp); else bare.quad(a, d, c, b, cp, cp, cq, cq) } }
    for (const s of [0, 1]) for (let i = 0; i < n; i++) { const [a, b] = [V[i], V[i + 1]], e = breaks[s].e, c: RGB = e === 'old' ? own(dim([0.34, 0.31, 0.29], 0.7 + 0.6 * vn(i * 0.7, k * 1.1, o.seed))) : e === 'cut' ? own([1.14, 1, 0.84]) : e === 'rot' ? dim(ROT, 0.6 + 0.8 * r()) : fresh(r(), breaks[s].worn), A = [sh(E[s][i], a, lo(a)), sh(E[s][i], a, hi(a)), sh(E[s][i + 1], b, hi(b)), sh(E[s][i + 1], b, lo(b))]; if (s) bare.quad(A[0], A[1], A[2], A[3], c); else bare.quad(A[0], A[3], A[2], A[1], c) }
  }
  // checks along the grain, open at the end and closing up further in
  if (thin || o.drip) for (const s of [0, 1]) for (let i = 0; i < 1 + r() * 2; i++) { const v = 0.12 + 0.76 * r(), x1 = (s ? 1 : -1) * (l / 2 - breaks[s].cut(v, lay - 1) - 0.004), len = Math.min(l * 0.4, 0.08 + 0.45 * r() ** 2), x0 = x1 - (s ? 1 : -1) * len, d = 0.0025 / w, y = yOf(lay, 0.5) + 0.0005, [a, b, c] = [sh(x1, v - d, y), sh(x1, v + d, y), sh(x0, v + J() * 0.05, y)], K: RGB = [0.1, 0.08, 0.07]; if (s) bare.tri(a, c, b, K); else bare.tri(a, b, c, K) }
  const uv: V2 = [r() * 2.4, r() * 0.6], turn: V2 = [r() < 0.5 ? -1 : 1, r() < 0.5 ? -1 : 1], res: Built = [], add = (mat: Built[0]['mat'], g: Geo | null) => { if (g) res.push({ mat, g }) }; add(o.face ?? 'raw', top.geo(uv, turn)); add('raw', bare.geo([r() * 2.4, r() * 0.6], turn))
  // nails: driven through, bent over when the bar came, some left standing out of the face, some pulled right through
  const iron: Geo[] = []; for (const x of nailAt) for (const v of [0.2, 0.8]) { if (r() < 0.24 || Math.abs(x) > l / 2 - 0.012 - breaks[x > 0 ? 1 : 0].cut(v, lay - 1)) continue; const z = (v - 0.5) * w + J() * 0.008, X_ = x + J() * 0.009, out = 0.018 + 0.038 * r(), a = r() * TAU, b = r() ** 1.6 * out * 1.1, y = -t / 2, up = r() < 0.2 ? 0.004 + 0.02 * r() : -0.001; iron.push(tube([[X_, 0, z], [X_, y - out * 0.35, z], [X_ + Math.cos(a) * b, y - out * (1 - 0.35 * (b / out) ** 2), z + Math.sin(a) * b]], 0.0018, { radial: 5, seg: 4 }), at(cyl(0.0048, 0.0048, 0.0016, 7), X_, t / 2 + up, z)); if (up > 0) iron.push(at(cyl(0.0018, 0.0018, up, 5), X_, t / 2 + up / 2, z)) }
  add('iron', iron.length ? plain(merge(iron)) : null); return res
}

// ---- laying it down ---------------------------------------------------------------------------------

/** A piece on a pile: size on the ground, thickness, where its middle comes down and which way it points; `make` builds it lying along x */
export interface Piece { l: number; w: number; t: number; x: number; z: number; yaw: number; flip?: boolean;
  /** Other places it could have slid to: [x, z, yaw]. It ends in the lowest. */
  or?: V3[];
  /** Nothing comes to lie on it: gone again before the next load */
  loose?: boolean; make: () => Built; from: number; to: number }
/** Height of whatever the pile lies on */
export type Ground = (x: number, z: number) => number

/** Lay the pieces down in turn. Each finds the lowest place it can rest in: on two or three points around its middle, never in the air and never through another. */
export function settle(list: Piece[], ground: Ground, size = 5.4): THREE.Matrix4[] {
  const C = 0.025, N = Math.round(size / C), H = new Float32Array(N * N), ix = (v: number) => Math.min(N - 1, Math.max(0, Math.round(v / C + N / 2))); const hs = new Map<number, number>(), g4 = (i: number, j: number) => { const k = j * 4096 + i; let v = hs.get(k); if (v === undefined) hs.set(k, (v = ground((i * 3 - N / 2) * C, (j * 3 - N / 2) * C))); return v }; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) H[j * N + i] = g4(Math.round(i / 3), Math.round(j / 3))
  /** Height of the middle, slope, roll and length on plan at a place */
  const fit = (q: Piece, [px, pz, yaw]: V3, quick = false): [number, number, number, number] => {
    const c = Math.cos(yaw), s = Math.sin(yaw), nv = Math.max(2, Math.ceil(q.w / 0.035)), V = Array.from({ length: nv + 1 }, (_, i) => (i / nv - 0.5) * q.w * 0.96); let h = 0, m = 0, b = 0, L = q.l
    for (let turn = 0; turn < 2; turn++) {
      const k = Math.max(4, Math.ceil(L / 0.09)), U = Array.from({ length: 2 * k + 1 }, (_, i) => ((i - k) / k) * (L / 2)), T = U.map((u) => V.map((v) => H[ix(pz - s * u + c * v) * N + ix(px + c * u + s * v)]))
      /** Lowest height of the middle at a given roll, and the slope that goes with it */
      const rest = (roll: number): [number, number] => {
        const e = T.map((a) => a.reduce((y, t, i) => Math.max(y, t - roll * V[i]), -9)); let y = e[k], g = 0, held = true
        for (let i = 0; i < k; i++) for (let j = k + 1; j <= 2 * k; j++) { const v = (e[i] * U[j] - e[j] * U[i]) / (U[j] - U[i]); if (v > y) { y = v; g = (e[j] - e[i]) / (U[j] - U[i]); held = false } }
        // balanced on its middle: it tips over to the nearer side
        if (held) { let lo = -9, hi = 9; for (let i = 0; i < k; i++) hi = Math.min(hi, (y - e[i]) / -U[i]); for (let j = k + 1; j <= 2 * k; j++) lo = Math.max(lo, (e[j] - y) / U[j]); g = Math.abs(lo) < Math.abs(hi) ? lo : hi }
        return [y, g]
      }
      if (quick) return [...rest(0), 0, L]
      let lo = -0.55, hi = 0.55; for (let i = 0; i < 16; i++) { const a = lo + (hi - lo) / 3, d = hi - (hi - lo) / 3; if (rest(a)[0] < rest(d)[0]) hi = d; else lo = a }
      b = Math.abs(rest(0)[0] - rest((lo + hi) / 2)[0]) < 0.0015 ? 0 : (lo + hi) / 2; [h, m] = rest(b)
      // free to roll about the line it lies on: over to the nearer side
      let r0 = -0.5, r1 = 0.5; U.forEach((u, i) => V.forEach((v, j) => { const f = h + m * u - T[i][j]; if (v > 0.004) r0 = Math.max(r0, -f / v); else if (v < -0.004) r1 = Math.min(r1, f / -v) })); if (r0 <= r1 && (b < r0 || b > r1 || b === 0)) b = r0 > 0 ? r0 : r1 < 0 ? r1 : Math.min(-r0, r1) < 0.45 ? (-r0 < r1 ? r0 : r1) : 0
      L = q.l * Math.cos(Math.atan(m))
    }
    return [h, m, b, L]
  }
  return list.map((q) => {
    const at0: V3 = [q.x, q.z, q.yaw], [px, pz, yaw] = (q.or ?? []).reduce(([h, a], w): [number, V3] => { const [y, m] = fit(q, w, true), v = y + Math.abs(m) * 0.25; return v < h ? [v, w] : [h, a] }, [q.or ? (([y, m]) => y + Math.abs(m) * 0.25)(fit(q, at0, true)) : 0, at0] as [number, V3])[1], [h, m, b, L] = fit(q, [px, pz, yaw]), c = Math.cos(yaw), s = Math.sin(yaw)
    const X = new THREE.Vector3(c, m, -s).normalize(), Y = new THREE.Vector3(s, b, c).cross(X).normalize(), Z = new THREE.Vector3().crossVectors(X, Y), nu = Math.ceil(L / 0.02), nw = Math.ceil(q.w / 0.02)
    if (!q.loose) for (let i = 0; i <= nu; i++) for (let j = 0; j <= nw; j++) { const u = (i / nu - 0.5) * L, v = (j / nw - 0.5) * q.w, d = ix(pz - s * u + c * v) * N + ix(px + c * u + s * v); H[d] = Math.max(H[d], h + m * u + b * v + q.t / Y.y) }
    const mid = new THREE.Vector3(px, h, pz).addScaledVector(Y, q.t / 2 + 0.0006); if (q.flip) { Y.negate(); Z.negate() } return new THREE.Matrix4().makeBasis(X, Y, Z).setPosition(mid)
  })
}

/** What the old wood is made of */
export function finishes(s: Stage): Record<Built[0]['mat'], LitMaterial> {
  const m = s.mats; return { paint: m.surface('deckPainted', { vertexColors: true }), grey: m.surface('deckGrey', { vertexColors: true }), raw: m.surface('pineOld', { vertexColors: true }), iron: m.copy(m.plain({ color: '#5b3f2e', rough: 0.85, metal: 0.25 })) }
}
/** Put built pieces together: one mesh for each material and each stretch of time. `during` turns picture numbers into a time window. */
export class Yard {
  private bins = new Map<string, { mat: Built[0]['mat']; from: number; to: number; list: Geo[] }>()
  constructor(private s: Stage, private during: (a: number, b: number) => PartTiming) {}
  put(b: Built, M: THREE.Matrix4, from: number, to: number) { for (const { mat, g } of b) { const k = `${mat}|${from}|${to}`; let q = this.bins.get(k); if (!q) this.bins.set(k, (q = { mat, from, to, list: [] })); q.list.push(g.clone().applyMatrix4(M)) } return this }
  /** Lay a pile down around `p` */
  pile(list: Piece[], p: V3, ground: Ground = () => 0, on = new THREE.Matrix4(), size?: number) { const A = new THREE.Matrix4().makeTranslation(...p).premultiply(on); settle(list, ground, size).forEach((M, i) => this.put(list[i].make(), M.premultiply(A), list[i].from, list[i].to)); return this }
  build(parent?: THREE.Object3D) { const F = finishes(this.s); this.bins.forEach((q) => { const o = this.s.mesh(mergeGeometries(q.list)!, F[q.mat]); this.s.add(o, this.during(q.from, q.to), parent) }) }
}

// ---- parts one still knows ----------------------------------------------------------------------------

/** Square stick (post, baluster, cleat): long faces in one colour, ends in another */
function bar(l: number, w: number, t: number, seed: number, long: RGB, end: [RGB, RGB]): Geo {
  const r = rng(seed * 31 + 7), g = plain(box(l, t, w, { bevel: Math.min(0.0025, t * 0.06), uv: [r() * 2.4, r() * 0.6] })), N = g.attributes.normal, K = g.attributes.color, P = g.attributes.position; for (let i = 0; i < N.count; i++) { const c = Math.abs(N.getX(i)) > 0.8 ? end[P.getX(i) > 0 ? 1 : 0] : dim(long, Math.abs(N.getY(i)) > 0.8 ? 1 : 0.8); K.setXYZ(i, ...c) } return g
}
const ENDS: Record<End, RGB> = { old: [0.34, 0.31, 0.29], cut: [1.14, 1, 0.84], split: FRESH, rot: ROT, long: FRESH, nail: FRESH }
/** Post, 4x4 or thinner, painted once, sawn off or rotten at the foot */
export function post(l: number, w: number, seed: number, ends: [End, End] = ['cut', 'old'], face: Finish = 'paint', pins = false): Built { const r = rng(seed), k = 0.8 + 0.35 * r(), out: Built = [{ mat: face, g: bar(l, w, w, seed, [k, k, k], [dim(ENDS[ends[0]], 0.8), dim(ENDS[ends[1]], 0.8)]) }], iron: Geo[] = []; if (pins) for (const s of [-1, -1, 1, 1]) if (r() < 0.75) iron.push(pin(s * (l / 2 - 0.02 - 0.05 * r()), w / 2, (r() - 0.5) * w * 0.5, r)); if (iron.length) out.push({ mat: 'iron', g: plain(merge(iron)) }); return out }
/** Nail left standing out of a face, more or less bent */
const pin = (x: number, y: number, z: number, r: () => number): Geo => { const h = 0.018 + 0.03 * r(), a = r() * TAU, b = h * r() ** 2; return merge([tube([[x, y - 0.006, z], [x, y + h * 0.5, z], [x + Math.cos(a) * b, y + h * (1 - 0.4 * (b / h) ** 2), z + Math.sin(a) * b]], 0.0017, { radial: 5, seg: 4 }), at(cyl(0.0046, 0.0046, 0.0015, 7), x + Math.cos(a) * b, y + h * (1 - 0.4 * (b / h) ** 2), z + Math.sin(a) * b, b * 9, 0, b * 9)]) }
/** Piece of the foot rail with a few balusters still nailed to it, each hanging at its own angle, some broken short. Lies flat, balusters on the ground. */
export function remnant(l: number, seed: number): Built {
  const r = rng(seed * 37 + 3), out: Built = [], add = (b: Built, x: number, y: number, z: number, ry: number) => b.forEach(({ mat, g }) => out.push({ mat, g: at(g, x, y, z, 0, ry, 0) })), iron: Geo[] = []; add(wood({ l, w: 0.108, t: 0.036, seed: seed * 7, ends: ['long', 'split'], face: 'paint' }), 0, 0.018, 0, 0)
  for (let x = -l / 2 + 0.12; x < l / 2 - 0.06; x += 0.15) { if (r() < 0.2) continue; const L = r() < 0.4 ? 0.2 + 0.4 * r() : 0.9, a = Math.PI / 2 + (r() - 0.5) * (r() < 0.4 ? 1.1 : 0.2), c = L / 2 - 0.07; add(wood({ l: L, w: 0.036, t: 0.036, seed: seed * 90 + Math.round(x * 50), ends: ['old', L < 0.85 ? 'split' : 'nail'], face: r() < 0.7 ? 'paint' : 'grey' }), x + Math.cos(a) * c, -0.018, -Math.sin(a) * c, a); for (const z of [-0.025, 0.03]) if (r() < 0.8) iron.push(pin(x + (r() - 0.5) * 0.02, 0.036, z, r)) }
  if (iron.length) out.push({ mat: 'iron', g: plain(merge(iron)) }); return out
}
/** Joist hanger that came away with the end of a joist (at x), its ears bent */
export function hanger(x: number, seed: number): Built { const r = rng(seed * 3 + 1), b = () => 0.3 + 1.1 * r(); return [{ mat: 'iron', g: plain(merge([at(box(0.05, 0.002, 0.15, { bevel: 0 }), x, 0.0235, 0.018), at(box(0.05, 0.002, 0.15, { bevel: 0 }), x, -0.0235, 0.018), at(box(0.05, 0.05, 0.002, { bevel: 0 }), x, 0, -0.0975), at(at(box(0.034, 0.002, 0.14, { bevel: 0 }), 0.017, 0, 0), x + 0.025, 0.0235, 0.018, 0, 0, b()), at(at(box(0.034, 0.002, 0.14, { bevel: 0 }), 0.017, 0, 0), x + 0.025, -0.0235, 0.018, 0, 0, -b())])) }] }
/** Section of the old rail as it was sawn out, lying on its balusters: x along it, z from the cap (-) to the foot (+) */
export function railing(l: number, seed: number, lost = 0.2, h = 0.92): Built {
  const r = rng(seed * 53 + 1), out: Built = [], add = (b: Built, x: number, y: number, z: number, ry = 0, rx = 0) => b.forEach(({ mat, g }) => out.push({ mat, g: at(g, x, y, z, rx, ry, 0) }))
  for (const [z, w] of [[-h / 2 + 0.018, 0.12], [-h / 2 + 0.11, 0.108], [h / 2 - 0.09, 0.108]]) add(wood({ l: l * (1 - 0.03 * r()), w, t: 0.036, seed: seed * 7 + Math.round(z * 90) + 90, ends: [r() < 0.7 ? 'cut' : 'split', r() < 0.7 ? 'cut' : 'split'], face: 'paint' }), (r() - 0.5) * 0.03, 0.03, z, (r() - 0.5) * 0.012, z < 0 ? Math.PI / 2 : -Math.PI / 2)
  for (let x = -l / 2 + 0.09 + 0.05 * r(); x < l / 2 - 0.03; x += 0.15) { if (r() < lost) continue; const loose = r() < 0.16, b = r() < 0.12, L = b ? 0.3 + 0.35 * r() : h - 0.06, k = 0.75 + 0.45 * r(); add([{ mat: r() < 0.75 ? 'paint' : 'grey', g: bar(L, 0.036, 0.036, seed * 90 + Math.round(x * 50), [k, k, k], [ENDS.old, b ? ENDS.split : ENDS.old]) }], x + (loose ? (r() - 0.5) * 0.07 : 0), -0.049, b ? -h / 2 + 0.05 + L / 2 : (r() - 0.5) * 0.03, Math.PI / 2 + (loose ? (r() - 0.5) * 0.3 : (r() - 0.5) * 0.03)) }
  return out
}
/** Half of a stair stringer: a wide plank with the cleats that carried the treads, or their pale outlines where they fell off */
export function stringer(l: number, seed: number, slope: number, ends: [End, End] = ['cut', 'rot']): Built {
  const r = rng(seed * 71 + 5), out = wood({ l, w: 0.24, t: 0.04, seed: seed * 11 + 3, ends, face: 'grey' }), run = 0.313; for (let x = -l / 2 + 0.17; x < l / 2 - 0.14; x += run) { const on = r() < 0.72; out.push({ mat: 'raw', g: at(on ? bar(0.2 + 0.03 * r(), 0.036, 0.034, Math.round(x * 90) + seed * 100, [0.8, 0.75, 0.7], [ENDS.old, ENDS.old]) : plain(box(0.22, 0.0016, 0.036, { bevel: 0 }), [1.4, 1.3, 1.18]), x, on ? 0.037 : 0.0204, 0.02, 0, slope + (on ? (r() - 0.5) * 0.12 : 0), 0) }) }
  return out
}

// ---- concrete -------------------------------------------------------------------------------------------

/** Smooth noise in space, 0..1 */
const n3 = (x: number, y: number, z: number, s = 0) => { const k = Math.floor(z), f = smooth(z - k); return lerp(vn(x + k * 17.3, y + k * 9.1, s), vn(x + (k + 1) * 17.3, y + (k + 1) * 9.1, s), f) }
/** Old footing: poured into a rough hole, so smooth on top only. Its middle is the origin, its top at y = h / 2. */
export interface Cast {
  seed: number; r: number; h: number
  /** How much wider it is at the foot; four sides instead of round */
  bell?: number; square?: boolean
  /** Where it snapped: direction of the lost part, distance of the break from the middle */
  snap?: [V3, number][]
  /** What stood out of the ground: weathered, no earth on it. Below that, share of the sides still caked with earth. */
  show?: number; mud?: number
  /** Fineness: triangles are 20 (fine + 1)^2 */
  fine?: number; stones?: number
}
/** Shape of it, with the crushed stone that shows where it broke and clods that hang on where it was in the ground */
function cast(o: Cast): { g: Geo; stones: FieldItem[]; clods: FieldItem[] } {
  const { seed, r: R, h, bell = 0.2, show = 0, mud = 0.62, fine = 26 } = o, r = rng(seed * 61 + 9), J = () => (r() - 0.5) * 2, faces: { n: V3; d: number; kind: 0 | 1 | 2 }[] = [], add = (n: V3, p: V3, kind: 0 | 1 | 2) => { const l = Math.hypot(...n), m: V3 = [n[0] / l, n[1] / l, n[2] / l]; faces.push({ n: m, d: m[0] * p[0] + m[1] * p[1] + m[2] * p[2], kind }) }
  add([J() * 0.02, 1, J() * 0.02], [0, h / 2, 0], 0)
  const sides = o.square ? [0, 1, 2, 3, 0.5, 1.5, 2.5, 3.5] : Array.from({ length: 11 }, (_, i) => (i * 4) / 11), a0 = r() * TAU
  for (const i of sides) { const a = a0 + (i / 4) * TAU + J() * (o.square ? 0.04 : 0.12), q = R * (i % 1 && o.square ? 1.27 : 1 + 0.09 * J()), b = (R * bell * (0.6 + 0.9 * r())) / h; add([Math.cos(a), b, Math.sin(a)], [Math.cos(a) * q, h / 2, Math.sin(a) * q], 1) }
  for (let i = 0; i < 3; i++) add([J() * 0.5, -1, J() * 0.5], [0, -h * (0.47 + 0.05 * r()), 0], 1)
  // rim knocked off here and there
  for (let i = 0; i < 4; i++) { const a = r() * TAU, w = R * (0.97 - 0.2 * r() ** 2); add([Math.cos(a) * (0.5 + 0.5 * r()), 0.55, Math.sin(a) * (0.5 + 0.5 * r())], [Math.cos(a) * w, h / 2, Math.sin(a) * w], 2) }
  const C: V3 = [0, 0, 0]; for (const [n, d] of o.snap ?? []) { const l = Math.hypot(...n), m: V3 = [n[0] / l, n[1] / l, n[2] / l], back = Math.abs(m[1]) * h * 0.5 + Math.hypot(m[0], m[2]) * R; add(m, [m[0] * d, m[1] * d, m[2] * d], 2); for (let k = 0; k < 3; k++) C[k] += (m[k] * (d - back)) / 2 }
  const F = faces.map((f) => ({ ...f, d: f.d - f.n[0] * C[0] - f.n[1] * C[1] - f.n[2] * C[2] }))
  /** Distance from the middle in one direction, and what is met there */
  const hit = (x: number, y: number, z: number): [number, number, number] => {
    // each face with its own roughness first, then whichever comes first: that way they meet in an edge and never in a step
    let t = 9, kind = 0, soft = 0; const at_ = (q: number): V3 => [C[0] + x * q, C[1] + y * q, C[2] + z * q]
    for (const f of F) {
      const c = f.n[0] * x + f.n[1] * y + f.n[2] * z; if (c < 0.02) continue; let q = f.d / c; if (f.kind === 1) { soft += q ** -12; continue } if (q > t + 0.06) continue; const [X, Y, Z] = at_(q)
      q -= f.kind ? 0.1 * Math.max(0, n3(X * 7 + 9, Y * 7 + 9, Z * 7 + 9, seed) - 0.35) + 0.055 * Math.abs(n3(X * 15 + 9, Y * 15 + 9, Z * 15 + 9, seed + 1) - 0.5) + 0.022 * n3(X * 42 + 9, Y * 42 + 9, Z * 42 + 9, seed + 2) - 0.012 : 0.002 * n3(X * 30 + 9, 5, Z * 30 + 9, seed + 3); if (q < t) { t = q; kind = f.kind }
    }
    const e = soft ** (-1 / 12), [X, Y, Z] = at_(e), up = h / 2 - Y
    // earth: thick low down and in the hollows, none where the footing stood in the open, cracked away in patches
    const low = clamp((up - show) / (h * 0.8)), m = up < show ? 0 : clamp((n3(X * 7 + 9, Y * 7 + 9, Z * 7 + 9, seed + 4) * 0.7 + 0.3 * n3(X * 26 + 9, Y * 26 + 9, Z * 26 + 9, seed + 5) + 0.25 * low - 0.92 + mud * 0.85) / 0.05) * clamp((up - show) / 0.015)
    const s = e + 0.045 * (n3(X * 5 + 9, Y * 5 + 9, Z * 5 + 9, seed + 6) - 0.5) + 0.02 * (n3(X * 16 + 9, Y * 16 + 9, Z * 16 + 9, seed + 7) - 0.5) + m * (0.006 + (0.012 + 0.02 * low) * n3(X * 11 + 9, Y * 11 + 9, Z * 11 + 9, seed + 8) + 0.009 * n3(X * 48 + 9, Y * 48 + 9, Z * 48 + 9, seed + 9))
    return s < t ? [s, 1, m] : [t, kind, 0]
  }
  const g = mergeVertices(new THREE.IcosahedronGeometry(1, fine).deleteAttribute('uv').deleteAttribute('normal')), P = g.attributes.position as THREE.BufferAttribute, K = new Float32Array(P.count * 3), stones: FieldItem[] = [], clods: FieldItem[] = []
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), [t, kind, m] = hit(x, y, z), X = C[0] + x * t, Y = C[1] + y * t, Z = C[2] + z * t, up = h / 2 - Y, a = n3(X * 9 + 9, Y * 9 + 9, Z * 9 + 9, seed + 10), b = n3(X * 55 + 9, Y * 55 + 9, Z * 55 + 9, seed + 11), c = r(); P.setXYZ(i, X, Y, Z)
    // weathered top, splashed with earth near the ground; clean grey where it broke, sand and stones in it; the sides brown even where the earth has come off
    const splash = show ? clamp((up - show * (0.15 + 0.75 * a)) / 0.05) : 0, stain = clamp((a - 0.5) / 0.2) * 0.6, old = mix(mix([0.74, 0.72, 0.67], [0.46, 0.47, 0.37], stain), [0.42, 0.31, 0.21], 0.85 * splash), side = mix([0.66, 0.6, 0.51], [0.47, 0.37, 0.27], clamp(1.6 * a - 0.2)), earth: RGB = dim(b > 0.62 ? [0.52, 0.4, 0.28] : [0.37, 0.265, 0.175], 0.72 + 0.5 * a + 0.25 * b)
    const q: RGB = kind === 2 ? dim(mix([0.92, 0.9, 0.86], c < 0.12 ? [0.5, 0.47, 0.44] : c < 0.22 ? [0.8, 0.62, 0.46] : [0.72, 0.7, 0.66], c < 0.22 ? 0.75 : b), 0.74 + 0.42 * a) : kind === 0 ? dim(old, 0.85 + 0.3 * b) : mix(up < show ? dim(old, 0.8) : dim(side, 0.8 + 0.35 * b), earth, m); K.set(q, i * 3)
  }
  const dir = () => { const y = J(), a = r() * TAU, s = Math.sqrt(1 - y * y); return [Math.cos(a) * s, y, Math.sin(a) * s] as V3 }, tone = ['#c4beb4', '#a5a19a', '#cdbb9c', '#b7977a', '#86837d', '#e2dbcd', '#a07c66', '#b3ada4']
  for (let i = 0; i < (o.stones ?? 700); i++) {
    const [x, y, z] = dir(), [t, kind, m] = hit(x, y, z), at_ = (k: number): V3 => [C[0] + x * k, C[1] + y * k, C[2] + z * k]
    if (kind === 2) { const s = 0.003 + 0.0125 * r() ** 1.7, hole = r() < 0.16; stones.push({ p: at_(t - (hole ? s * 0.55 : s * (0.4 * r() - 0.05))), r: [r() * 6, r() * 6, 0], s: [s, s * (0.55 + 0.4 * r()), s * (0.7 + 0.3 * r())], color: hole ? '#8b857b' : tone[Math.floor(r() * tone.length)] }) }
    else if (kind === 1 && m > 0.5 && r() < 0.55) { const s = 0.003 + 0.022 * r() ** 4; clods.push({ p: at_(t - s * 0.2), r: [r() * 6, r() * 6, 0], s: [s, s * (0.5 + 0.4 * r()), s * (0.7 + 0.5 * r())], color: ['#c9b8a2', '#a08c76', '#83705c', '#b7b0a4'][Math.floor(r() * 4)] }) }
  }
  g.setAttribute('color', new THREE.BufferAttribute(K, 3)); g.computeVertexNormals(); return { g: metricUV(g, 'y'), stones, clods }
}
/** Bit of crushed stone, or a crumb of concrete: flat faces, no two alike */
function grit(seed: number): Geo { const r = rng(seed * 5 + 1), g = new THREE.IcosahedronGeometry(1, 0), P = g.attributes.position as THREE.BufferAttribute, k = new Map<string, number>(); for (let i = 0; i < P.count; i++) { const q = [P.getX(i), P.getY(i), P.getZ(i)].map((v) => v.toFixed(3)).join(); let s = k.get(q); if (!s) k.set(q, (s = 0.62 + 0.55 * r())); P.setXYZ(i, P.getX(i) * s, P.getY(i) * s, P.getZ(i) * s) } g.computeVertexNormals(); return metricUV(g) }
/** Base that held the post, wrenched off with it: bolt holes in both ears, one ear bent out, the other folded in, a stub of the bolt */
function anchor(seed: number): Geo {
  const r = rng(seed * 43 + 3), hole = (y: number): V2[] => ring8(0.0065).map(([a, b]): V2 => [a, b + y]), ear = (x: number, tall: number, a: number) => at(at(extrude([[-0.032, 0], [0.032, 0], [0.032, tall - 0.012], [0.022, tall], [-0.024, tall - 0.004], [-0.032, tall - 0.02]], 0.004, { holes: [hole(0.045), hole(0.085)] }), 0, 0, 0, 0, Math.PI / 2, 0), x, 0.004, 0, 0, 0, a), bend = 0.35 + 0.6 * r()
  return merge([at(box(0.108, 0.005, 0.07, { bevel: 0.001 }), 0, 0.004, 0), ear(0.052, 0.125, -bend), ear(-0.052, 0.12, -0.25 - 0.3 * r()), at(cyl(0.0065, 0.0065, 0.055, 9), 0.006, 0.026, 0.004, 0.12, 0, 0.2), at(cyl(0.013, 0.013, 0.009, 6), 0.004, 0.012, 0.004)])
}
const ring8 = (q: number): V2[] => Array.from({ length: 8 }, (_, i) => [Math.cos((i / 8) * TAU) * q, Math.sin((i / 8) * TAU) * q])
/** A footing, or a part of one. `turn` tips it over; it then lies with its lowest point at y = 0. Left out, it stands as it was poured, its top at y = 0, the plate of the post still on it. */
export function footing(s: Stage, o: Cast, turn?: V3): THREE.Group {
  const G = new THREE.Group(), body = new THREE.Group(), { g, stones, clods } = cast(o), r = rng(o.seed); G.add(body); body.add(s.mesh(g, s.mats.surface('concrete', { vertexColors: true, scale: 0.5 })))
  const m = s.mats.surface('concrete', { scale: 0.5 }); [0, 1, 2].forEach((k) => { const l = stones.filter((_, i) => i % 3 === k); if (l.length) s.field(grit(o.seed + k), m, l, {}, body) }); if (clods.length) s.field(clod(o.seed, 1), s.mats.surface('soil', { cA: '#8d775b', cB: '#705a41', cC: '#87725a' }), clods, {}, body)
  const whole = !(o.snap ?? []).some(([n]) => n[1] > 0.5), iron = s.mats.plain({ color: '#5f3a26', rough: 0.95, metal: 0.2 })
  // rust has run out from under the plate
  if (whole) { const c = o.snap?.[0], x = c ? -c[0][0] * 0.05 : 0, z = c ? -c[0][2] * 0.05 : 0; body.add(s.mesh(turn ? at(anchor(o.seed), x, o.h / 2 - 0.002, z, 0, r() * 3, 0) : at(box(0.11, 0.012, 0.1, { bevel: 0.001 }), 0, o.h / 2 + 0.004, 0), iron)) }
  // roots that had grown round it
  if ((o.mud ?? 0.62) > 0.3 && turn) body.add(s.mesh(merge(Array.from({ length: 5 }, () => { const a = r() * TAU, y = -o.h * (0.25 * r() - 0.05), R = o.r * 1.13; return tube([0, 1, 2, 3].map((k): V3 => [Math.cos(a + k * 0.22) * (R + (k === 3 ? 0.03 : 0.008)), y - k * 0.014 * (r() + 0.3), Math.sin(a + k * 0.22) * (R + (k === 3 ? 0.03 : 0.008))]), 0.0011 + 0.0018 * r(), { radial: 4, seg: 8 }) })), s.mats.plain({ color: '#5d4632', rough: 0.95 })))
  if (!turn) { body.position.y = -o.h / 2; return G }
  body.rotation.set(...turn); const v = new THREE.Vector3(), P = g.attributes.position; let low = 9; for (let i = 0; i < P.count; i += 3) low = Math.min(low, v.fromBufferAttribute(P, i).applyEuler(body.rotation).y); body.position.y = -low; return G
}
/** What broke off: chunks from the size of a fist down to grains, a few of them still smooth on one side */
export function rubble(s: Stage, n: number, seed: number, spot: (r: () => number) => V3 | null, o: FieldOptions = {}, parent?: THREE.Object3D) {
  const r = rng(seed), big: FieldItem[][] = [[], [], [], []], small: FieldItem[][] = [[], []], m = s.mats.surface('concrete', { vertexColors: true, scale: 0.5 })
  for (let i = 0; i < n; i++) { const p = spot(r); if (!p) continue; const q = i < 4 ? 0.055 + 0.03 * r() : 0.004 + 0.045 * r() ** 3.4, f = 0.55 + 0.4 * r(), dirty = r() < 0.4, k = 0.75 + 0.3 * r(); (q > 0.014 ? big[i % 4] : small[i % 2]).push({ p: [p[0], p[1] + q * f * (q > 0.014 ? 0.3 : 0.25), p[2]], r: [(r() - 0.5) * 0.7, r() * TAU, (r() - 0.5) * 0.7 + (r() < 0.4 ? Math.PI : 0)], s: [q, q * f, q * (0.6 + 0.4 * r())], color: dirty ? new THREE.Color(0.52 * k, 0.4 * k, 0.29 * k) : new THREE.Color(k, k * 0.98, k * 0.94) }) }
  big.forEach((l, k) => { if (l.length) { const g = cast({ seed: seed + k * 3, r: 0.105, h: 0.2, bell: 0.1 * k, mud: 0.4, fine: 7, stones: 0, snap: [[[1, 0.2, 0.3], -0.01], [[-0.3, 0.5, 1], 0.03]] }).g; g.computeBoundingBox(); const c = g.boundingBox!.getCenter(new THREE.Vector3()), e = g.boundingBox!.getSize(new THREE.Vector3()); g.translate(-c.x, -c.y, -c.z).scale(2 / Math.max(e.x, e.y, e.z), 2 / Math.max(e.x, e.y, e.z), 2 / Math.max(e.x, e.y, e.z)); s.field(g, m, l, o, parent) } })
  small.forEach((l, k) => { if (l.length) s.field(plain(grit(seed + k)), m, l, o, parent) })
}
/** Lump of earth or rot, no two sides alike */
export function clod(seed: number, fine = 2): Geo { const g = mergeVertices(new THREE.IcosahedronGeometry(1, fine).deleteAttribute('uv').deleteAttribute('normal')), p = g.attributes.position as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 0.62 + 0.5 * vn(x * 1.4 + 5, y * 1.4 + z * 2 + 5, seed) + 0.34 * vn(x * 4 + 9, z * 4 + y * 3 + 9, seed + 1); p.setXYZ(i, x * k, y * k * 0.72, z * k) } g.computeVertexNormals(); return metricUV(g) }

// ---- what gathers under it ------------------------------------------------------------------------------

/** Dead leaves: curled, folded, torn. `spot` gives a place, or nothing where none would lie. */
export function leaves(s: Stage, n: number, seed: number, spot: (r: () => number) => V3 | null, o: FieldOptions = {}, parent?: THREE.Object3D) {
  const r = rng(seed), kinds = 4, list: FieldItem[][] = Array.from({ length: kinds }, () => []), tone = ['#8a6238', '#6f4a2b', '#a57c4c', '#59422f', '#7d6a4c', '#94754f', '#4a392b', '#b08f5e'], m = s.mats.plain({ color: '#ffffff', rough: 0.85, side: THREE.DoubleSide })
  for (let i = 0; i < n; i++) { const p = spot(r); if (!p) continue; const q = 0.026 + 0.05 * r() ** 1.7; list[i % kinds].push({ p: [p[0], p[1] + q * 0.06, p[2]], r: [(r() - 0.5) * 0.7, r() * TAU, (r() - 0.5) * 0.7 + (r() < 0.3 ? Math.PI : 0)], s: [q, q * (0.6 + 0.7 * r()), q * (0.7 + 0.5 * r())], color: tone[Math.floor(r() * tone.length)] }) }
  list.forEach((l, k) => { if (l.length) s.field(leaf(seed + k), m, l, o, parent) })
}
/** One dead leaf, unit length, lobed, curled up along its rib */
function leaf(seed: number): Geo {
  const r = rng(seed * 7 + 1), n = 7, P: number[] = [], I: number[] = [], curl = 0.35 + 0.9 * r(), bend = (r() - 0.4) * 0.9, lobe = r() * 0.5; for (let i = 0; i <= n; i++) { const u = i / n, w = 0.36 * Math.sin(Math.PI * Math.min(1, u * 0.94 + 0.06)) ** 0.8 * (1 - lobe * (i % 2)); for (const v of [-1, 0, 1]) P.push(u - 0.5, curl * w * v * v * (0.8 + 0.4 * r()) + bend * (u - 0.5) ** 2 + 0.02 * r(), v * w * (0.85 + 0.3 * r())) }
  for (let i = 0; i < n; i++) for (const v of [0, 1]) { const a = i * 3 + v, b = a + 3; I.push(a, a + 1, b + 1, a, b + 1, b) } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); return metricUV(g)
}
/** What wood breaks down to: slivers from a hand's length to a needle, thin flat flakes, crumbs of rot. Many small, few long. */
export function chips(s: Stage, n: number, seed: number, spot: (r: () => number) => V3 | null, o: FieldOptions & { long?: number; rot?: number; grain?: number } = {}, parent?: THREE.Object3D) {
  const r = rng(seed), F = finishes(s), { long = 0.16, rot = 0.35, grain = 1, ...t } = o, sliver: FieldItem[][] = [[], [], []], paint: FieldItem[] = [], crumb: FieldItem[][] = [[], []], tan = ['#ffffff', '#e9dcc4', '#c9b492', '#a08a6c', '#7d6b56', '#6a5a4a']
  for (let i = 0; i < n; i++) {
    const p = spot(r); if (!p) continue; const u = r(), yaw = r() * TAU, c = tan[Math.floor(r() * tan.length)]
    if (u < rot) { const q = (0.0025 + 0.011 * r() ** 3) * grain; crumb[q > 0.0065 ? 0 : 1].push({ p: [p[0], p[1] + q * 0.4, p[2]], r: [r() * 6, yaw, 0], s: q, color: ['#5a4029', '#3c2b1d', '#7a5b3c', '#8d7150'][Math.floor(r() * 4)] }) } else if (u < rot + 0.16) { const q = 0.008 + 0.022 * r() ** 2; paint.push({ p: [p[0], p[1] + 0.0015, p[2]], r: [(r() - 0.5) * 0.3, yaw, (r() - 0.5) * 0.3], s: [q, 1, q * (0.4 + 0.5 * r())], color: r() < 0.6 ? '#7a4a3c' : '#a39c90' }) } else { const L = 0.012 + long * r() ** 3.2, w = Math.min(0.02, 0.0022 + L * (0.03 + 0.1 * r() ** 1.5)); sliver[i % 3].push({ p: [p[0], p[1] + w * 0.22, p[2]], r: [(r() - 0.5) * 0.5, yaw, (r() - 0.5) * 0.16], s: [L, w * 0.5, w], color: c }) }
  }
  sliver.forEach((l, k) => { if (l.length) s.field(splint(seed + k), F.raw, l, { uvJitter: [2, 0.5], ...t }, parent) }); if (paint.length) s.field(plain(box(1, 0.0012, 1, { bevel: 0 })), F.raw, paint, t, parent); crumb.forEach((l, k) => { if (l.length) s.field(clod(seed + 5, 1 - k), s.mats.plain({ color: '#ffffff', rough: 1 }), l, t, parent) })
}
/** Unit sliver along x: torn to a point at one end, broken off blunt at the other */
function splint(seed: number): Geo { const r = rng(seed * 3 + 2), N = 5, X = [-0.5, -0.28 + 0.1 * r(), 0.1 * r(), 0.3 - 0.1 * r(), 0.5], W = [0.22 + 0.2 * r(), 0.42, 0.5, 0.36, 0.03 + 0.2 * r()], off = X.map(() => (r() - 0.5) * 0.3), k = new Skin(), ring = (i: number): V3[] => [[X[i], -0.5 * Math.min(1, W[i] * 3), off[i] - W[i]], [X[i], -0.5 * Math.min(1, W[i] * 3), off[i] + W[i]], [X[i], 0.5 * Math.min(1, W[i] * 2), off[i] + W[i] * 0.6], [X[i], 0.5 * Math.min(1, W[i] * 2), off[i] - W[i] * 0.7]]; for (let i = 0; i < N - 1; i++) { const a = ring(i), b = ring(i + 1); for (let j = 0; j < 4; j++) { const q = (j + 1) % 4; k.quad(a[j], b[j], b[q], a[q], j === 2 ? [1.5, 1.4, 1.25] : [1.2, 1.1, 1]) } } return k.geo([r(), r() * 0.5])! }
/** Blades of grass trodden flat: long and thin, bent once, from green to straw */
export function straw(s: Stage, n: number, seed: number, spot: (r: () => number) => V3 | null, o: FieldOptions = {}, parent?: THREE.Object3D) {
  const r = rng(seed), list: FieldItem[] = [], tone = ['#a99a62', '#8f8a4e', '#7b8145', '#bcab78', '#6d7a3a', '#94804f']; for (let i = 0; i < n; i++) { const p = spot(r); if (!p) continue; const a = r() * TAU; for (let k = 0; k < 5; k++) { const l = 0.05 + 0.09 * r(); list.push({ p: [p[0] + (r() - 0.5) * 0.09, p[1] + 0.004 * r(), p[2] + (r() - 0.5) * 0.09], r: [(r() - 0.5) * 0.3, a + (r() - 0.5) * 1.6, 0.04 + 0.16 * r()], s: [l, l * (0.5 + r()), 0.0035 + 0.004 * r()], color: tone[Math.floor(r() * tone.length)] }) } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.5, 0, 0, 0.5, 0.45, 0.05, -0.45, 0.45, 0.05, 0.45, 0.8, 0.03, -0.3, 0.8, 0.03, 0.3, 1, -0.03, 0], 3)); g.setIndex([0, 1, 3, 0, 3, 2, 2, 3, 5, 2, 5, 4, 4, 5, 6]); g.computeVertexNormals(); if (list.length) s.field(metricUV(g), s.mats.plain({ color: '#ffffff', rough: 0.9, side: THREE.DoubleSide }), list, o, parent).castShadow = false
}
/** One blade, unit length, standing at the origin and bending over towards +x; `bend` = how far */
function reed(bend: number, wide = 0.5): Geo {
  const N = 3, P: number[] = [], I: number[] = []; for (let i = 0; i <= N; i++) { const u = i / N, a = bend * u, x = bend ? (1 - Math.cos(a)) / bend : 0, y = bend ? Math.sin(a) / bend : u, w = wide * (i === N ? 0.06 : 1 - 0.55 * u * u); P.push(x, y, -w, x + 0.0004, y, 0, x, y, w) }
  for (let i = 0; i < N; i++) for (const k of [0, 1]) { const a = i * 3 + k; I.push(a, a + 1, a + 4, a, a + 4, a + 3) } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); return metricUV(g, 'y')
}
/** Broad leaf on a short stalk, unit length along +x, rising a little and drooping at its tip */
function dock(seed: number): Geo { const r = rng(seed), N = 6, P: number[] = [], I: number[] = [], up = 0.5 + 0.3 * r(); for (let i = 0; i <= N; i++) { const u = i / N, w = u < 0.2 ? 0.015 : (0.17 + 0.06 * r()) * Math.sin(Math.PI * Math.min(1, (u - 0.2) / 0.8) ** 0.75) + 0.004, y = up * u - 0.75 * up * u ** 3; for (const v of [-1, 0, 1]) P.push(u, y + Math.abs(v) * w * 0.35, v * w) } for (let i = 0; i < N; i++) for (const k of [0, 1]) { const a = i * 3 + k; I.push(a, a + 1, a + 4, a, a + 4, a + 3) } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); return metricUV(g) }
/** Plant at a spot: how tall it grew, how far it spreads, and what has become of it: standing, trodden down towards an angle, broken off, or pulled up and left lying */
export interface Weed { p: V3; h: number; w: number; seed: number; as: 'up' | 'down' | 'stub' | 'out'; to?: number }
/** What came up round the posts: thin grass of every height, a few broad leaves, dry stalks with seed heads. Thin at its edges. */
export function weeds(s: Stage, list: Weed[], o: FieldOptions = {}, parent?: THREE.Object3D) {
  const blade: FieldItem[][] = [[], [], []], broad: FieldItem[][] = [[], []], ear: FieldItem[] = [], root: FieldItem[] = [], green = ['#75843a', '#8b9545', '#5f7134', '#a0a254', '#6c7a3f'], dry = ['#b9a76c', '#a08c56', '#c9bb8a', '#8d7a4c'], leafy = ['#5f7a37', '#4f6a33', '#77884a', '#8a7f45']
  for (const q of list) {
    const r = rng(q.seed * 13 + 5), J = () => (r() - 0.5) * 2, pick = (l: string[]) => l[Math.floor(r() * l.length)], out_ = q.as === 'out', n = Math.round((q.as === 'stub' ? 26 : out_ ? 34 : 62) * (0.55 + 0.9 * r())), kind = r()
    for (let i = 0; i < n; i++) {
      // most near the middle, single ones further out; the long ones in the middle too
      const a = r() * TAU, d = q.w * (r() * r() * 1.25 + 0.06), dead = r() < (q.as === 'up' ? 0.22 : q.as === 'down' ? 0.35 : 0.75), k = 0.2 + 0.95 * r() ** 1.7 * (1 - 0.35 * (d / q.w)), stand = q.as === 'up' || (q.as === 'down' && r() < 0.14), broke = q.as === 'stub' && r() < 0.7
      const L = broke ? 0.012 + 0.05 * r() : q.h * k * (q.as === 'stub' ? 0.7 : 1), lean = stand ? 0.05 + 0.75 * r() ** 1.5 + 0.35 * (d / q.w) : broke ? 0.7 * r() : 1.25 + 0.27 * r(), yaw = out_ ? (q.to ?? 0) + J() * 0.5 : stand || broke ? -a + J() * 0.9 : (q.to ?? 0) + J() * (q.as === 'stub' ? 2.6 : 0.7), w = 0.003 + 0.0045 * r(), form = broke ? 0 : stand ? (L > 0.2 && r() < 0.5 ? 0 : 1 + Math.floor(r() * 2)) : Math.floor(r() * 2)
      blade[form].push({ p: out_ ? [q.p[0] + J() * 0.015, q.p[1] + 0.012 + 0.012 * r(), q.p[2] + J() * 0.015] : [q.p[0] + Math.cos(a) * d, q.p[1] - 0.004, q.p[2] + Math.sin(a) * d], r: [0, yaw, -(out_ ? 1.42 + 0.1 * r() : lean)], s: [L, L, w], color: pick(dead ? dry : green) })
      if (stand && dead && form === 0 && L > 0.2) { const x = (0.075 * Math.cos(lean) + 0.99 * Math.sin(lean)) * L * 0.96, y = (0.99 * Math.cos(lean) - 0.075 * Math.sin(lean)) * L * 0.96; ear.push({ p: [q.p[0] + Math.cos(a) * d + Math.cos(yaw) * x, q.p[1] + y, q.p[2] + Math.sin(a) * d - Math.sin(yaw) * x], r: [J() * 0.3, yaw, -lean * 0.8], s: [0.0035 + 0.003 * r(), 0.016 + 0.022 * r(), 0.0035 + 0.003 * r()], color: pick(dry) }) }
    }
    if (kind < 0.42 && q.as !== 'stub') for (let i = 0, m = 4 + Math.floor(r() * 6); i < m; i++) { const a = (i / m) * TAU + J() * 0.5, L = (0.05 + 0.11 * r()) * (0.6 + q.h), flat = q.as !== 'up'; broad[i % 2].push({ p: [q.p[0] + 0.4 * q.w * (kind - 0.2), q.p[1] + (out_ ? 0.02 : 0), q.p[2] + 0.4 * q.w * (0.2 - kind)], r: [J() * 0.4, a, flat ? -0.35 - 0.2 * r() : 0.1 + 0.6 * r()], s: [L, L * (flat ? 0.4 : 1), L * (0.8 + 0.5 * r())], color: pick(leafy) }) }
    if (out_) for (let i = 0; i < 7; i++) { const c = 0.006 + 0.02 * r(); root.push({ p: [q.p[0] - Math.cos(q.to ?? 0) * 0.03 + J() * 0.022, q.p[1] + c * 0.6 + 0.01 * r(), q.p[2] + Math.sin(q.to ?? 0) * 0.03 + J() * 0.022], r: [r() * 6, r() * 6, 0], s: [c, c * 0.8, c], color: pick(['#5a4029', '#6d5238', '#4a3523']) }) }
  }
  const m = s.mats.plain({ color: '#ffffff', rough: 0.8, side: THREE.DoubleSide }); blade.forEach((l, k) => { if (l.length) s.field(reed([0.15, 0.7, 1.5][k]), m, l, o, parent) }); broad.forEach((l, k) => { if (l.length) s.field(dock(k + 3), m, l, o, parent) }); if (ear.length) s.field(clod(4, 0), m, ear, o, parent); if (root.length) s.field(clod(9, 1), m, root, o, parent)
}
/** Lawn that comes up over the lowest pieces of a pile, or stands where the mower never got to */
export function tufts(s: Stage, n: number, seed: number, spot: (r: () => number) => V3 | null, tall = 0.08, o: FieldOptions = {}, parent?: THREE.Object3D) {
  const r = rng(seed), l: FieldItem[][] = [[], []], tone = ['#6d8a3c', '#5f7d35', '#7f9847', '#8f9650', '#a39a5a']; for (let i = 0; i < n; i++) { const p = spot(r); if (!p) continue; const L = tall * (0.5 + 0.8 * r()); l[i % 2].push({ p, r: [0, r() * TAU, -0.6 * r()], s: [L, L, 0.0016 + 0.0018 * r()], color: tone[Math.floor(r() ** 1.3 * tone.length)] }) }
  const m = s.mats.plain({ color: '#ffffff', rough: 0.8, side: THREE.DoubleSide }); l.forEach((q, k) => { if (q.length) s.field(reed(k ? 1.1 : 0.4), m, q, o, parent) })
}
