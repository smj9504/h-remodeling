import * as THREE from 'three'
import type { Stage } from '../engine/stage'
import type { LitMaterial } from '../engine/materials'
import { cyl, metricUV, rng, type V3 } from './geo'
import { field2 } from './basement'
import { letters } from './cellar'
import { SLUMPED } from './slumped'

/**
 * Old vinyl-faced basement blanket after it was pulled off the block. How it fell was worked out beforehand (tools/slump.mjs); here it
 * gets its skin: a thin sheet of plastic, a little too long for the wool under it, which buckles into sharp creases wherever the
 * blanket is bent toward it and is pulled taut where it is bent away. Straight factory edges, torn top end, yellow glass wool behind.
 */
type V2 = [number, number]
type Geo = THREE.BufferGeometry
const ss = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const net = (pos: ArrayLike<number>, uv: number[], idx: number[], col?: Float32Array): Geo => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(Float32Array.from(pos), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); if (col) g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals(); return g }

export interface BlanketShape { seed?: number; /** Thickness */ t?: number; /** How far the skin may stand off the wool, metres */ loose?: number; /** Print runs across instead of along */ cross?: boolean; lines?: string[]; /** Both ends cut clean, none torn */ whole?: boolean; /** Rolled: the wool stands open to the sides, the facing ends with it */ open?: boolean }

/** The parts of blanket `name` in room metres: facing, wool, print, the washers left in its edges and the loose fibres at the tear */
export function blanketParts(name: string, o: BlanketShape = {}) {
  const S = SLUMPED[name], [nu, nv] = S.n, [w, l] = S.size, P = new Int16Array(Uint8Array.from(atob(S.at), (c) => c.charCodeAt(0)).buffer), sd = o.seed ?? 1, n = field2(sd * 1.9 + 4), r = rng(sd * 71 + 3), T = o.t ?? 0.044
  const cr = (t: number, a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t)
  /** Point of the coarse grid, carried on straight past its rim */
  const g0 = (i: number, j: number, e: number): number => (i < 0 ? 2 * g0(0, j, e) - g0(-i, j, e) : i > nu ? 2 * g0(nu, j, e) - g0(2 * nu - i, j, e) : j < 0 ? 2 * g0(i, 0, e) - g0(i, -j, e) : j > nv ? 2 * g0(i, nv, e) - g0(i, 2 * nv - j, e) : P[(j * (nu + 1) + i) * 3 + e] / 5e3)
  const mid = (x: number, y: number): V3 => { const a = (x / w) * nu, b = (y / l) * nv, i = Math.floor(a), j = Math.floor(b), u = a - i, v = b - j; return [0, 1, 2].map((e) => { const q = [-1, 0, 1, 2].map((k) => cr(u, g0(i - 1, j + k, e), g0(i, j + k, e), g0(i + 1, j + k, e), g0(i + 2, j + k, e))); return cr(v, q[0], q[1], q[2], q[3]) }) as V3 }
  const nor = (x: number, y: number): V3 => { const h = 0.02, a = mid(x - h, y), b = mid(x + h, y), c = mid(x, y - h), d = mid(x, y + h), p = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], q = [d[0] - c[0], d[1] - c[1], d[2] - c[2]], m: V3 = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]], k = Math.hypot(...m) || 1; return [m[0] / k, m[1] / k, m[2] / k] }
  // where the facing gave way at the lath: a few straight rips and a tongue or two; the wool behind came apart farther up or down
  const knots: V2[] = [[-0.1, 0]]; for (let x = 0; x < w;) { x += 0.03 + 0.17 * r() ** 1.6; knots.push([x, r() < 0.22 ? 0.06 + 0.05 * r() : 0.04 * r()]) }
  const rip = (x: number) => { if (o.whole) return 0; let i = 1; while (i < knots.length - 1 && knots[i][0] < x) i++; const [a, p] = knots[i - 1], [b, q] = knots[i]; return p + (q - p) * Math.max(0, Math.min(1, (x - a) / (b - a))) }, top = (x: number) => l - rip(x), fray = (x: number) => (o.whole ? l : l + 0.012 - 0.075 * n(x * 5 + 3, 4.4, 2) + 0.05 * n(x * 38, 9.1, 3) - 0.02)
  /** Rows bunch up before a ragged end */
  const row = (y: number, end: number) => (y < l - 0.22 ? y : l - 0.22 + ((y - l + 0.22) / 0.22) * (end - l + 0.22))
  const side = (x: number, d: number) => (o.open ? 1 : ss(0, d, Math.min(x, w - x))), front = (x: number, y: number) => T * (0.16 + 0.34 * side(x, 0.06)) * (0.8 + 0.4 * n(x * 4 + 9, y * 4, 2))

  // ---- the facing: a net of points tied to the wool, solved until its threads have their own length again
  const F = o.open ? -0.004 : 0.024, st = 0.0125, NX = Math.round((w + 2 * F) / st), NY = Math.round(l / st), nn = (NX + 1) * (NY + 1), B = new Float64Array(nn * 3), N = new Float64Array(nn * 3), V = new Float64Array(nn * 3), fx = new Float64Array(nn), fy = new Float64Array(nn), loose = o.loose ?? 0.02
  for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) {
    const q = j * (NX + 1) + i, x = -F + ((w + 2 * F) * i) / NX, y = row((l * j) / NY, top(x)), m = mid(x, y), k = nor(Math.max(0.01, Math.min(w - 0.01, x)), Math.max(0.01, Math.min(l - 0.01, y))), f = front(x, y), a = f + 0.02 * (0.5 - Math.abs(n(x * 7 + y * 3 + 5, y * 6 - x * 2, 2) - 0.5) * 2.4) * (0.3 + n(x * 2 + 33, y * 2, 2)) + 0.004 * n(x * 22, y * 22, 2)
    fx[q] = x; fy[q] = y; for (let e = 0; e < 3; e++) { N[q * 3 + e] = k[e]; B[q * 3 + e] = m[e] + k[e] * f; V[q * 3 + e] = m[e] + k[e] * a }
  }
  const E: number[] = [], D: number[] = [], K: number[] = [], tie = (a: number, b: number, k: number) => {
    E.push(a * 3, b * 3); const e = Math.hypot(fx[a] - fx[b], fy[a] - fy[b]); // some of it lies smooth, some is crumpled; where it goes round the outside of a bend the wool gives, not the plastic
    const c = ss(0.45, 0.72, n(fx[a] * 5.2 + 80, fy[a] * 4.4, 2)); D.push(Math.max(e * (1.006 + 0.03 * c), Math.min(e * 1.3, Math.hypot(B[a * 3] - B[b * 3], B[a * 3 + 1] - B[b * 3 + 1], B[a * 3 + 2] - B[b * 3 + 2]) * (1.003 + 0.022 * c)))); K.push(k) }
  for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) { const q = j * (NX + 1) + i; if (i < NX) tie(q, q + 1, 0.48); if (j < NY) tie(q, q + NX + 1, 0.48); if (i < NX && j < NY) { tie(q, q + NX + 2, 0.3); tie(q + 1, q + NX + 1, 0.3) } if (i < NX - 1) tie(q, q + 2, 0.16); if (j < NY - 1) tie(q, q + 2 * (NX + 1), 0.16) }
  for (let t = 0; t < 46; t++) {
    for (let c = 0; c < D.length; c++) { const a = E[c * 2], b = E[c * 2 + 1], X = V[b] - V[a], Y = V[b + 1] - V[a + 1], Z = V[b + 2] - V[a + 2], L = Math.sqrt(X * X + Y * Y + Z * Z) || 1e-6, f = ((L - D[c]) / L) * K[c]; V[a] += X * f; V[a + 1] += Y * f; V[a + 2] += Z * f; V[b] -= X * f; V[b + 1] -= Y * f; V[b + 2] -= Z * f }
    for (let q = 0; q < nn * 3; q += 3) {
      const X = V[q] - B[q], Y = V[q + 1] - B[q + 1], Z = V[q + 2] - B[q + 2], h = X * N[q] + Y * N[q + 1] + Z * N[q + 2], rim = !o.open && Math.min(fx[q / 3], w - fx[q / 3]) < 0.004 ? 0.35 : 1, up = Math.max(-0.003, Math.min(loose * rim, h)), sx = X - h * N[q], sy = Y - h * N[q + 1], sz = Z - h * N[q + 2], s = Math.hypot(sx, sy, sz), k = s > 0.014 ? 0.014 / s : 1
      V[q] = B[q] + sx * k + up * N[q]; V[q + 1] = Math.max(0.003, B[q + 1] + sy * k + up * N[q + 1]); V[q + 2] = B[q + 2] + sz * k + up * N[q + 2]
    }
  }
  const idx: number[] = [], uv: number[] = [], col = new Float32Array(nn * 3)
  for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) { const q = j * (NX + 1) + i; uv.push(fx[q] + sd * 0.37, fy[q] + sd * 0.61); if (i && j) { const a = q - NX - 2; idx.push(a, a + 1, q - 1, a + 1, q, q - 1) } }
  // forty years of cellar: a grey film, darker where dirt caught in the creases and along the edges, a run or two where the wall was wet
  for (let q = 0; q < nn; q++) {
    const x = fx[q], y = fy[q], h = (V[q * 3] - B[q * 3]) * N[q * 3] + (V[q * 3 + 1] - B[q * 3 + 1]) * N[q * 3 + 1] + (V[q * 3 + 2] - B[q * 3 + 2]) * N[q * 3 + 2], film = 1 - 0.1 * ss(0.35, 0.75, n(x * 2.2 + 7, y * 1.6, 4)) - 0.05 * ss(0.012, 0, h), run = 0.5 * ss(0.66, 0.84, n(x * 9 + 31, y * 0.9 + 5, 3)) * ss(0.4, 0.7, n(x * 1.4 + 70, y * 1.5, 2)), rub = 0.35 * ss(0.68, 0.86, n(x * 6 + 90, y * 6, 4)), k = run + rub
    col[q * 3] = film * (1 - 0.3 * k); col[q * 3 + 1] = film * (1 - 0.37 * k); col[q * 3 + 2] = film * (1 - 0.5 * k)
  }
  const skin = net(V, uv, idx, col)
  /** A point of the finished facing, `h` above it */
  const NV = skin.attributes.normal, on = (x: number, y: number, h = 0.0012): V3 => { const a = Math.max(0, Math.min(NX - 1e-6, ((x + F) / (w + 2 * F)) * NX)), i = Math.floor(a), u = a - i; let j = 0, hi = NY; while (hi - j > 1) { const c = (j + hi) >> 1; if (fy[c * (NX + 1) + i] <= y) j = c; else hi = c } const q = j * (NX + 1) + i, v = Math.max(0, Math.min(1, (y - fy[q]) / (fy[q + NX + 1] - fy[q]))), c = [q, q + 1, q + NX + 1, q + NX + 2], k = [(1 - u) * (1 - v), u * (1 - v), (1 - u) * v, u * v]; return [0, 1, 2].map((e) => c.reduce((s, p, m) => s + k[m] * (V[p * 3 + e] + h * NV.getComponent(p, e)), 0)) as V3 }

  // ---- the wool: a lumpy back, sides that bulge out under the edge of the facing, layers that let go at the torn end
  const su = 0.0135, MX = Math.round(w / su), MY = Math.round(l / su), wp: number[] = [], wt: number[] = [], wi: number[] = [], wc: number[] = []
  const band = (a: number, b: number, f: (u: number, v: number) => [V3, V2, number?], flip = false) => { const at = wp.length / 3; for (let j = 0; j <= b; j++) for (let i = 0; i <= a; i++) { const [p, t, c = 1] = f(i / a, j / b); wp.push(p[0], Math.max(0.002, p[1]), p[2]); wt.push(...t); wc.push(c, c * (0.94 + 0.06 * c), c * (0.86 + 0.14 * c)); if (i && j) { const d = at + j * (a + 1) + i, e = d - a - 2; wi.push(...(flip ? [e, d - 1, e + 1, e + 1, d - 1, d] : [e, e + 1, d - 1, e + 1, d, d - 1])) } } }
  const off = (x: number, y: number, h: number): V3 => { const m = mid(x, y), k = nor(Math.max(0.005, Math.min(w - 0.005, x)), Math.max(0.005, Math.min(l - 0.005, y))); return [m[0] + k[0] * h, m[1] + k[1] * h, m[2] + k[2] * h] }
  const back = (x: number, y: number) => -T * (0.18 + 0.36 * side(x, 0.05) * ss(0, 0.03, y)) - 0.022 * (n(x * 13 + 2, y * 13, 3) - 0.5) - 0.014 * (n(x * 42, y * 42, 2) - 0.5), age = (x: number, y: number) => 1 - 0.38 * ss(0.5, 0.78, n(x * 3 + 60, y * 3, 4)) - 0.12 * n(x * 20, y * 20, 2)
  band(MX, MY, (u, v) => { const x = u * w, y = row(v * l, fray(x)); return [off(x, y, back(x, y)), [x, y], age(x, y)] }, true)
  // seen where the facing is torn shorter than the wool
  band(MX, 9, (u, v) => { const x = u * w, y = row(l - 0.2 + 0.2 * v, fray(x)); return [off(x, y, front(x, y) - 0.006 - 0.008 * n(x * 40, y * 40, 2)), [x + 0.4, y]] })
  for (const e of [0, 1]) band(MY, 4, (u, v) => { const x = e * w, y = row(u * l, fray(x)), h = back(x, y) + (front(x, y) - 0.004 - back(x, y)) * v, b = (v > 0 && v < 1 ? 0.004 + 0.02 * n(y * 24 + e * 9, v * 5, 3) : 0) - 0.004; return [off(x + (e ? b : -b), y, h), [y, h + e]] }, e > 0)
  for (const e of [0, 1]) band(MX * 2, 4, (u, v) => { const x = u * w, y = e ? fray(x) : 0, h = back(x, y) + (front(x, y) - 0.005 - back(x, y)) * v, b = v > 0 && v < 1 ? (e ? 0.03 : 0.012) * n(x * 30 + e * 9, v * 6, 3) : 0; return [off(x, y + (e ? b : -b), h), [x, h + 0.3 * e]] }, e < 1)
  const wool = net(wp, wt, wi, Float32Array.from(wc))

  // ---- print, washers, fibres
  const u = 0.0031, ink: number[] = [], lines = o.lines ?? ['VAPOR RETARDER THIS SIDE IN', 'R-11  BASEMENT WALL']
  lines.forEach((t, i) => { const X = ((i + 0.6) / lines.length) * w * 0.9 + w * 0.05, len = t.length * 5 * u; for (let y = 0.05 + 0.13 * i + 0.1 * r(); y < l - 0.05; y += len + 0.19) { const g = letters(t, u, (a, b) => on(X - b, y + a)), p = g.attributes.position; for (let k = 0; k < p.count; k += 3) { const a = [0, 1, 2].map((e) => [p.getX(k + e), p.getY(k + e), p.getZ(k + e)]); if (y + ((k / 6) / (p.count / 6)) * len < top(X) - 0.03) ink.push(...a.flat()) } } })
  const print = new THREE.BufferGeometry(); print.setAttribute('position', new THREE.Float32BufferAttribute(ink, 3)); print.computeVertexNormals(); metricUV(print)
  const pins: { p: V3; q: THREE.Quaternion }[] = [], turn = (x: number, y: number) => { const a = new THREE.Vector3(...on(x - 0.008, y)), b = new THREE.Vector3(...on(x + 0.008, y)), c = new THREE.Vector3(...on(x, y - 0.012)), d = new THREE.Vector3(...on(x, y + 0.012)); return new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), b.sub(a).cross(d.sub(c)).normalize()) }
  for (let y = 0.05 + 0.05 * r(); y < l - 0.1; y += 0.2032) for (const x of [-0.008, w + 0.008]) if (r() < 0.72) pins.push({ p: on(x, y, 0.001), q: turn(x, y) })
  // fibres stand out of every open edge, most of them at the tear
  const hair: number[] = [], g3 = () => (r() + r() + r() - 1.5) * 1.1, strand = (x: number, y: number, dx: number, dy: number, len: number) => {
    const h = back(x, y) + (front(x, y) - back(x, y)) * r(), a = off(x, y, h), c = off(x + dx * len * 0.55 + g3() * len * 0.3, y + dy * len * 0.55 + g3() * len * 0.3, h + g3() * len * 0.5), d = off(x + dx * len + g3() * len * 0.6, y + dy * len + g3() * len * 0.6, h + g3() * len * 0.9), e = 0.0004 + 0.0006 * r(), s = r() < 0.5 ? [e, 0.4 * e, 0] : [0, 0.4 * e, e], q = (p: V3, k: number): V3 => [p[0] + s[0] * k, Math.max(0.002, p[1] + s[1] * k), p[2] + s[2] * k]
    hair.push(...q(a, -1), ...q(a, 1), ...q(c, 1), ...q(a, -1), ...q(c, 1), ...q(c, -1), ...q(c, -1), ...q(c, 1), ...q(d, 0))
  }
  if (!o.whole) for (let i = 0; i < 900 * w; i++) { const x = r() * w; strand(x, fray(x) - 0.012 * r(), 0, 1, 0.012 + 0.034 * r() ** 2) }
  for (let i = 0; i < 260 * w; i++) strand(r() * w, 0.004, 0, -1, 0.006 + 0.018 * r() ** 2); for (const e of [0, 1]) for (let i = 0; i < 260 * l; i++) strand(e * w, r() * l, e ? 1 : -1, 0, 0.006 + 0.02 * r() ** 2)
  const fluff = new THREE.BufferGeometry(); fluff.setAttribute('position', new THREE.Float32BufferAttribute(hair, 3)); fluff.computeVertexNormals(); metricUV(fluff)
  return { skin, wool, print, pins, fluff }
}

export interface BlanketSkins { vinyl: LitMaterial; wool: LitMaterial; blue: LitMaterial; washer: LitMaterial; fluff: LitMaterial }
/** The blanket as it lies in the room; the materials for facing and wool need `vertexColors` */
export function blanket(s: Stage, name: string, m: BlanketSkins, o: BlanketShape = {}): THREE.Group {
  const q = blanketParts(name, o), g = new THREE.Group(), two = (a: LitMaterial) => { const k = s.mats.copy(a); k.side = THREE.DoubleSide; return k }, soft = (a: THREE.Mesh) => { a.castShadow = false; return a }
  g.add(s.mesh(q.skin, two(m.vinyl)), s.mesh(q.wool, two(m.wool)), soft(s.mesh(q.print, m.blue)), soft(s.mesh(q.fluff, two(m.fluff)))); const disc = cyl(0.0125, 0.0125, 0.0018, 12, 'z')
  s.field(disc, m.washer, q.pins.map(({ p, q: t }) => { const e = new THREE.Euler().setFromQuaternion(t); return { p, r: [e.x, e.y, e.z] as V3 } }), { castShadow: false }, g); return g
}

/** What stays under the lath when the blanket is torn off below it: a strip of facing with a ripped edge, flat on the wall, and thin tufts of wool behind it. Centred, facing +z, hanging down from y = 0 */
export function tornStrip(s: Stage, w: number, m: BlanketSkins, seed = 1): THREE.Group {
  const r = rng(seed * 37 + 5), n = field2(seed * 2.3), g = new THREE.Group(), two = (a: LitMaterial) => { const k = s.mats.copy(a); k.side = THREE.DoubleSide; return k }, knots: V2[] = [[-0.1, 0.02]]
  // torn in straight rips from nail to nail: long bare stretches, here and there a tongue
  for (let x = 0; x < w;) { x += 0.025 + 0.12 * r(); knots.push([x, r() < 0.4 ? 0 : r() < 0.72 ? 0.012 + 0.03 * r() : 0.05 + 0.075 * r() ** 1.5]) }
  const drop = (x: number) => { let i = 1; while (i < knots.length - 1 && knots[i][0] < x) i++; const [a, p] = knots[i - 1], [b, q] = knots[i]; return p + (q - p) * Math.max(0, Math.min(1, (x - a) / (b - a))) }
  const hang = (d: (x: number) => number, z: (x: number, y: number, v: number) => number, rows: number, st: number, col: (x: number, y: number) => number) => {
    const N = Math.round(w / st), pos: number[] = [], uv: number[] = [], idx: number[] = [], c: number[] = []
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= N; i++) { const x = (w * i) / N, l = d(x), v = j / rows, y = l * v, k = col(x, y); pos.push(x - w / 2, 0.016 - y, z(x, y, v)); uv.push(x + seed, y); c.push(k, k * (0.96 + 0.04 * k), k * (0.9 + 0.1 * k)); if (i && j && Math.max(l, d((w * (i - 1)) / N)) > 0.02) { const q = j * (N + 1) + i, a = q - N - 2; idx.push(a, q - 1, a + 1, a + 1, q - 1, q) } }
    return net(pos, uv, idx, Float32Array.from(c))
  }
  const fall = (x: number) => 0.016 + drop(x), tuft = (x: number) => 0.016 + Math.max(0, 0.085 * n(x * 9 + 3, 2, 3) + 0.06 * n(x * 41, 5, 2) - 0.055)
  g.add(s.mesh(hang(fall, (x, y, v) => 0.0165 + 0.004 * n(x * 8, y * 9, 2) - 0.007 * v + 0.012 * v * v * (n(x * 6 + 40, 1, 2) - 0.25), 7, 0.009, (x, y) => 1 - 0.16 * n(x * 7, y * 7, 3)), two(m.vinyl)))
  g.add(s.mesh(hang(tuft, (x, y, v) => 0.002 + (0.012 * n(x * 24, y * 24, 3) + 0.004) * Math.sqrt(1 - v * v * 0.98), 6, 0.009, (x, y) => 1 - 0.3 * n(x * 5 + 8, y * 5, 3)), two(m.wool))); return g
}
