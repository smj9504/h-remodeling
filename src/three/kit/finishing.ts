import * as THREE from 'three'
import type { Stage } from '../engine/stage'
import type { LitMaterial } from '../engine/materials'
import { skin, type Opening } from './envelope'
import { at, box, cyl, merge, metricUV, rng, tube, type V3 } from './geo'

/**
 * Tapers and painters. Tape, mud, primer and paint are not laid on as strips but painted into one picture per wall and stage,
 * a few millimetres to the dot, on a sheet that is cut exactly like the board under it: nothing can hang over an opening, and
 * edges feather out the way a knife or a roller leaves them. A picture is only made when its moment is shown.
 */
type Geo = THREE.BufferGeometry
type V2 = [number, number]
type RGB = [number, number, number]
const ss = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const rgb = (c: string): RGB => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255) as RGB

/** Quick value noise, 0..1: one hill per unit. The pictures need tens of millions of samples, so its table is filled once. */
const N = 256, TABLE = (() => { const r = rng(91); return Float32Array.from({ length: N * N }, () => r()) })()
export function vn(x: number, y: number) {
  const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v)
  const a = i & 255, b = (i + 1) & 255, c = (j & 255) * N, d = ((j + 1) & 255) * N; return (TABLE[c + a] * (1 - u) + TABLE[c + b] * u) * (1 - v) + (TABLE[d + a] * (1 - u) + TABLE[d + b] * u) * v
}
export const fbm = (x: number, y: number) => 0.55 * vn(x, y) + 0.28 * vn(x * 2.1 + 17, y * 2.1 + 5) + 0.17 * vn(x * 4.3 + 41, y * 4.3 + 77)

/** A picture of a surface of w × h metres, dot (0,0) at its lower left corner */
class Sheet {
  readonly nx: number; readonly ny: number; readonly px: Float32Array
  constructor(readonly w: number, readonly h: number, readonly c: number) { this.nx = Math.max(8, Math.round(w / c)); this.ny = Math.max(8, Math.round(h / c)); this.px = new Float32Array(this.nx * this.ny * 3) }
  cover() { return new Float32Array(this.nx * this.ny) }
  /** Every dot within `half` of the line a-b: f(distance along it, distance to its left, x, y) is how much lies there; what is more than before stays */
  line(A: Float32Array, a: V2, b: V2, half: number, f: (s: number, t: number, x: number, y: number) => number, cap = 0) {
    const { c, nx, ny } = this, L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6, ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L, r = half + cap
    const i0 = Math.max(0, Math.floor((Math.min(a[0], b[0]) - r) / c)), i1 = Math.min(nx - 1, Math.ceil((Math.max(a[0], b[0]) + r) / c)), j0 = Math.max(0, Math.floor((Math.min(a[1], b[1]) - r) / c)), j1 = Math.min(ny - 1, Math.ceil((Math.max(a[1], b[1]) + r) / c))
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const x = (i + 0.5) * c, y = (j + 0.5) * c, s = (x - a[0]) * ux + (y - a[1]) * uy, t = (y - a[1]) * ux - (x - a[0]) * uy; if (Math.abs(t) > half || s < -cap || s > L + cap) continue; const v = f(s, t, x, y), k = j * nx + i; if (v > A[k]) A[k] = v }
  }
  /** Lays a colour over everything as thick as `A` says */
  over(A: Float32Array, col: (x: number, y: number, k: number) => RGB) { const { nx, ny, c, px } = this; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i, a = Math.min(1, A[k]); if (a <= 0.002) continue; const q = col((i + 0.5) * c, (j + 0.5) * c, k), p = k * 3; px[p] += (q[0] - px[p]) * a; px[p + 1] += (q[1] - px[p + 1]) * a; px[p + 2] += (q[2] - px[p + 2]) * a } }
  fill(col: (x: number, y: number) => RGB) { const { nx, ny, c, px } = this; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const q = col((i + 0.5) * c, (j + 0.5) * c), p = (j * nx + i) * 3; px[p] = q[0]; px[p + 1] = q[1]; px[p + 2] = q[2] } }
  texture(alpha?: Float32Array): THREE.DataTexture {
    const { nx, ny, px } = this, d = new Uint8Array(nx * ny * 4), r = rng(7); for (let k = 0; k < nx * ny; k++) { const e = (r() - 0.5) * 1.1; for (let q = 0; q < 3; q++) d[k * 4 + q] = Math.max(0, Math.min(255, px[k * 3 + q] * 255 + e + 0.5)); d[k * 4 + 3] = alpha ? Math.max(0, Math.min(255, alpha[k] * 255)) : 255 }
    const t = new THREE.DataTexture(d, nx, ny); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t
  }
}

/** One boarded surface in metres of its own plane: seams between the long tapered edges, butt joints, inside corners, outside corners with a metal bead, screws */
export interface Board { g: THREE.Object3D; w: number; h: number; ops?: Opening[]; rows: [number, number, number][]; butts: [number, number, number][]; corners: [V2, V2][]; beads?: [V2, V2][]; screws: V2[]; /** Its own outline, where it is no rectangle */ shape?: Geo; /** Metres to the dot */ dot?: number; seed?: number; /** Colour of what is no new board: an old painted ceiling round its patch. Undefined = new paper */ base?: (x: number, y: number) => RGB | undefined }
/**
 * What has been done to it. `tape`: how much of the first coat is on (1 seams above shoulder height and corners, 2 all seams, 3 screws too), `coat`: 1 to 3, 4 is sanded.
 * `prime` and `paint`: how much of the surface is rolled, 0 is only cut in along the edges.
 */
export interface Finish { tape?: 1 | 2 | 3; coat?: 1 | 2 | 3 | 4; prime?: number; paint?: number; /** How wet the mud still is */ damp?: number }
export interface Colours { paper?: string; prime?: string; paint: string }

/** Widths of the three coats either side of a joint, and of a butt joint, which is not tapered and has to be drawn out much further */
const HALF = [0, 0.062, 0.115, 0.155, 0.165], BUTT = [0, 0.07, 0.165, 0.25, 0.26], CORNER = [0, 0.07, 0.115, 0.13, 0.135]

function draw(b: Board, f: Finish, c: Colours): THREE.DataTexture {
  const S = new Sheet(b.w, b.h, b.dot ?? 0.004), sd = (b.seed ?? 1) * 13.7, paper = rgb(c.paper ?? '#c9c5bb'), coat = f.coat ?? (f.tape ? 1 : 0), all = coat > 1 || (f.tape ?? 0) >= 2
  // the board: grey-ivory paper, a hand's print and a scuff here and there
  S.fill((x, y) => { const was = b.base?.(x, y); if (was) return was; const q = 0.985 + 0.03 * vn(x * 1.4 + sd, y * 1.4) - 0.03 * ss(0.72, 0.9, fbm(x * 3 + 40 + sd, y * 3)) + 0.012 * (vn(x * 160, y * 160) - 0.5); return [paper[0] * q, paper[1] * q, paper[2] * (q - 0.003)] })
  // joints: a hairline with the paper drawn down to either side; screws sit in a dimple
  const ink = S.cover(); for (const [y, p, q] of b.rows) S.line(ink, [p, y], [q, y], 0.05, (s, t) => Math.max(0.62 * ss(0.0036, 0.001, Math.abs(t)), 0.07 * ss(0.05, 0.02, Math.abs(t)))); for (const [x, p, q] of b.butts) S.line(ink, [x, p], [x, q], 0.012, (s, t) => 0.55 * ss(0.0034, 0.0008, Math.abs(t)) * (0.7 + 0.5 * vn(s * 14, x)))
  for (const [x, y] of b.screws) S.line(ink, [x - 0.001, y], [x + 0.001, y], 0.012, (_s, _t, X, Y) => { const d = Math.hypot(X - x, Y - y); return Math.max(0.85 * ss(0.0062, 0.0034, d), 0.16 * ss(0.0115, 0.007, d)) }, 0.012); S.over(ink, () => [0.17, 0.165, 0.16])
  if (coat) {
    // Everything the knife did, coat by coat: earlier ones first, so their edges still show through the later
    const up = (y: number) => all || y > b.h * 0.75
    for (let k = 1; k <= Math.min(3, coat); k++) {
      const A = S.cover(), last = k === Math.min(3, coat), sanded = coat === 4, soft = sanded ? 0.05 : 0.006 + 0.004 * k, thin = k === 3 ? 0.9 : 1
      const pull = (a: V2, e: V2, half: number, seed: number, one = 0) => S.line(A, a, e, half + 0.05, (s, t) => {
        if (one && t * one < -0.001) return 0; const d = Math.abs(t), side = t > 0 ? 3 : 9, w = half + 0.02 * (vn(s * 0.9 + seed, side + sd) - 0.5) + 0.007 * (vn(s * 7 + seed, side) - 0.5), stop = Math.abs((s / 1.3 + seed) % 1 - 0.5) * 1.3
        // lap where one pull ended and the next began; streaks the knife dragged past its edge
        const e0 = w + 0.012 * ss(0.05, 0, stop) * (k > 1 ? 1 : 0.4), body = ss(e0 + soft * 0.4, e0 - soft, d) * thin * (sanded ? 1 : 0.94 + 0.12 * (vn(s * 1.1 + seed, t * 130) - 0.5)); return Math.max(body, sanded ? 0 : 0.3 * ss(e0 + 0.035, e0, d) * ss(0.55, 0.8, vn(s * 2.2 + seed, t * 190 + side)))
      })
      for (const [y, p, q] of b.rows) if (up(y)) pull([p, y], [q, y], HALF[coat === 4 && k === 3 ? 4 : k], y * 7 + p)
      for (const [x, p, q] of b.butts) { const y0 = all ? p : Math.max(p, b.h * 0.5); if (q - y0 > 0.05) pull([x, y0], [x, q], BUTT[coat === 4 && k === 3 ? 4 : k], x * 3 + 1) }
      for (const [p, q] of b.corners) pull(p, q, CORNER[k], p[0] + q[1]); for (const [p, q] of b.beads ?? []) pull(p, q, CORNER[k] + 0.02, p[0] * 5 + 2)
      // screws: one short pull down, often on through the next one or two; the later coats are broader and thinner
      if (coat > 1 || (f.tape ?? 0) >= 3) { const r = rng(Math.round(sd * 10) + 3); for (let i = 0; i < b.screws.length; i++) {
        const [x, y] = b.screws[i], run = r(), n = run < 0.22 ? 2 : run < 0.3 ? 3 : 1, dx = (r() - 0.5) * 0.02, tilt = (r() - 0.5) * 0.05, w = (0.024 + 0.0075 * k) * (0.75 + 0.5 * r()), e = 0.026 + 0.011 * k * (0.5 + 1.1 * r()), sk = r() * 40; let y1 = y
        for (let j = 1; j < n; j++) { const q = b.screws[i + 1]; if (q && Math.abs(q[0] - x) < 0.03 && q[1] > y1 && q[1] - y1 < 0.4) { y1 = q[1]; i++ } }
        S.line(A, [x + dx, y - e], [x + dx + tilt * (y1 - y + 0.1), y1 + e], w + 0.02, (s, t) => { const L = y1 - y + 2 * e, R = 0.8 * w, z = sanded ? 0.014 : 0.0045, d = Math.hypot(Math.max(0, Math.abs(t) - w + R), Math.max(0, Math.abs(s - L / 2) - L / 2 + R)) + 0.4 * R * (vn(s * 24 + sk, t * 24) - 0.5) + 0.3 * R * (vn(t * 95, sk + (s > L / 2 ? 3 : 8)) - 0.5) * ss(R, L / 2, Math.abs(s - L / 2)); return ss(R + z * 0.4, R - z, d) * thin * (sanded ? 0.95 : 0.93 + 0.1 * (vn(s * 3, t * 150 + sk) - 0.5)) }, 0.03)
      } }
      // wet mud is a shade darker and greyer than the paper round it; it turns nearly white from its thin edges inwards
      const wet = last && !sanded ? f.damp ?? (k === 1 ? 0.8 : k === 2 ? 0.55 : 0.3) : 0
      S.over(A, (x, y, i) => { const a = A[i], d = Math.max(0, Math.min(1, wet * (0.55 + 0.9 * vn(x * 1.7 + sd * 2, y * 1.7 + 9)) * ss(0.35, 1, a) + (wet - 0.5) * 0.3)) * (wet ? 1 : 0), g = (sanded ? 0.008 : 0.02) * (vn(x * 2.5 + 30, y * 2.5 + sd) - 0.5) + 0.008 * (vn(x * 70, y * 70) - 0.5); return [0.91 + g - 0.27 * d, 0.895 + g - 0.262 * d, 0.86 + g - 0.25 * d] })
      // the paper tape bedded in the first coat: it shows as a slightly warmer strip with a crease and a few blisters, until the second coat buries it
      if (k === 1 && coat === 1) { const P = S.cover(), strip = (a: V2, e: V2, seed: number) => S.line(P, a, e, 0.03, (s, t) => { const d = Math.abs(t + 0.004 * (vn(s * 0.8 + seed, 3) - 0.5)); return Math.max(0.42 * ss(0.0272, 0.0256, d) * (0.5 + 0.9 * vn(s * 3 + seed, t * 30)), 0.5 * ss(0.0022, 0.0004, Math.abs(d - 0.026))) })
        for (const [y, p, q] of b.rows) if (up(y)) strip([p, y], [q, y], y + p); for (const [x, p, q] of b.butts) { const y0 = all ? p : Math.max(p, b.h * 0.5); if (q - y0 > 0.05) strip([x, y0], [x, q], x) } for (const [p, q] of b.corners) strip(p, q, p[0] + 2); S.over(P, () => [0.79, 0.765, 0.7]) }
    }
    if (coat === 4) { // sanded: the paper beside the mud is scuffed and dusty, in the curves of the pole sander
      const D = S.cover(); for (let j = 0; j < S.ny; j++) for (let i = 0; i < S.nx; i++) { const x = (i + 0.5) * S.c, y = (j + 0.5) * S.c; D[j * S.nx + i] = 0.2 * fbm(x * 1.8 + sd, y * 1.8) + 0.12 * vn((x + 0.25 * Math.sin(y * 5)) * 55, y * 2.5) } S.over(D, () => [0.93, 0.92, 0.895])
    }
  }
  // Primer: thin and dead white, so that mud and paper can still just be told apart under it; then the colour, which closes it
  const rolled = (v: number, A: Float32Array, seed: number) => {
    if (v >= 1) { A.fill(1); return A }
    const cut = 0.066, edge = (a: V2, e: V2, half = cut) => S.line(A, a, e, half + 0.03, (s, t) => { const w = half + 0.013 * (vn(s * 1.6 + seed, 2) - 0.5) + 0.006 * (vn(s * 9 + seed, 4) - 0.5) + 0.004 * (vn(s * 60, t * 40) - 0.5), d = Math.abs(t); return ss(w + 0.004, w - 0.004, d) * (0.9 + 0.1 * vn(s * 1.4, t * 220)) })
    edge([0, 0], [b.w, 0], cut * 0.8); edge([0, b.h], [b.w, b.h]); edge([0, 0], [0, b.h]); edge([b.w, 0], [b.w, b.h]); for (const [x0, y0, x1, y1] of b.ops ?? []) { edge([x0, y0], [x0, y1]); edge([x1, y0], [x1, y1]); edge([x0, y0], [x1, y0]); edge([x0, y1], [x1, y1]) }
    if (v <= 0) return A
    // nine-inch roller, a stretch of four feet at a time: a W first, filled in with strokes from top to bottom that overlap by an inch or two and end where the arm ended
    const W = 0.229, r = rng(Math.round(seed * 31) + 5), step = 0.196, n = Math.ceil((b.w - 0.08) / step), done = v * n, lane = 6
    const roll = (a: V2, e: V2, load = 1, dry = 0) => { const sk = r() * 50, L = Math.hypot(e[0] - a[0], e[1] - a[1]); S.line(A, a, e, W / 2 + 0.004, (s, t, x, y) => { const d = Math.abs(t), nap = vn(x * 210, y * 210), run = load * ss(-0.03, 0.02, s + 0.02 * nap) * ss(-0.05, 0.08, L - s + 0.05 * (vn(t * 26 + sk, 3) - 0.5)), k = run * ss(W / 2 + 0.002, W / 2 - 0.003 - dry, d + dry * 0.5 * (vn(s * 5 + sk, t > 0 ? 1 : 4) - 0.5)) * (0.9 + 0.1 * vn(sk, t * 50)); return k >= 0.97 ? k : ss(nap - 0.28, nap + 0.2, k * 1.12) * Math.min(1, k + 0.25) }, 0.06) }
    const Y0 = 0.075, Y1 = b.h - 0.045
    for (let i = 0; i < n; i++) { const x = 0.05 + W / 2 + i * step, whole = Math.floor(done / lane) * lane; if (x > b.w) break; if (i < whole || done >= n) { roll([x, Y0 + 0.02 * r()], [x, Y1 - 0.02 * r()]); continue } if (i >= whole + lane) break
      const inside = done - whole; if (i === whole) { const X = (q: number) => x - 0.02 + q * step * (lane - 1); let p: V2 = [X(0), Y1 - 0.1]; for (const [q, y] of [[0.24, 0.42], [0.5, 1.72], [0.76, 0.55], [1, 1.86]] as V2[]) { const e: V2 = [X(q), Math.min(Y1 - 0.06, y * (b.h / 2.22))]; roll(p, e, 0.93 - 0.12 * q); p = e } }
      if (i < whole + inside) { const last = i > whole + inside - 2.6; roll([x, last ? 0.5 + 0.5 * r() : Y0 + 0.02 * r()], [x, last ? Y1 - 0.25 * r() : Y1 - 0.02 * r()], last ? 0.95 : 1, last ? 0.07 : 0) } }
    return A
  }
  const lap = (x: number, y: number) => 0.006 * (vn(x / 0.196 + sd, 1) - 0.5) + 0.005 * (vn(x * 1.1 + sd, y * 0.6) - 0.5) + 0.0045 * (vn(x * 190, y * 190) - 0.5)
  if (f.prime !== undefined) { const white = rgb(c.prime ?? '#efeeea'), A = rolled(f.prime, S.cover(), sd); for (let i = 0; i < A.length; i++) A[i] *= 0.9; S.over(A, (x, y) => { const q = lap(x, y) * 1.6; return [white[0] + q, white[1] + q, white[2] + q] }) }
  if (f.paint !== undefined) { const p = rgb(c.paint), A = rolled(f.paint, S.cover(), sd + 3); S.over(A, (x, y) => { const q = lap(x, y); return [p[0] + q, p[1] + q, p[2] + q] }) }
  return S.texture()
}

/** The board at one stage after the other. `stages`: from which moment on, and what has been done by then; the last one ends at `until`. */
export function finish(s: Stage, b: Board, colours: Colours, stages: [number, Finish][], until: number, geo: (z: number) => Geo) {
  stages.forEach(([a, f], i) => {
    const end = stages[i + 1]?.[0] ?? until, g = geo(0.0012), p = g.attributes.position, uv = g.attributes.uv as THREE.BufferAttribute; for (let k = 0; k < p.count; k++) uv.setXY(k, p.getX(k) / b.w, p.getY(k) / b.h)
    const mesh = skin(s, g, s.mats.plain({ color: '#ffffff', rough: 0.96 })), m = mesh.material as LitMaterial; m.name = 'drywall'; if ((f.coat ?? (f.tape ? 1 : 0)) && (f.coat ?? 1) < 4 && f.prime === undefined) m.roughness = 0.9; mesh.castShadow = false; mesh.visible = false; b.g.add(mesh)
    s.tween((p) => { const on = p >= a && p < end; mesh.visible = on; if (on && !m.map) { m.map = draw(b, f, colours); m.needsUpdate = true } else if (!on && m.map) { m.map.dispose(); m.map = null; m.needsUpdate = true } })
  })
}

const cut = (r: Opening, holes: Opening[]): Opening[] => holes.reduce((l, h) => l.flatMap(([a, b, c, d]) => {
  if (h[0] >= c || h[2] <= a || h[1] >= d || h[3] <= b) return [[a, b, c, d] as Opening]
  const y0 = Math.max(b, h[1]), y1 = Math.min(d, h[3]); return ([[a, b, c, h[1]], [a, h[3], c, d], [a, y0, h[0], y1], [h[2], y0, c, y1]] as Opening[]).filter((q) => q[2] - q[0] > 0.001 && q[3] - q[1] > 0.001)
}), [r])
/** Round hole sawn by hand with a drywall saw: never quite a circle */
const sawn = (r: number, seed: number, n = 40): V2[] => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2, q = r * (1 + 0.022 * Math.sin(a * 2 + seed) + 0.014 * Math.sin(a * 5 + seed * 2) + 0.02 * (vn(i * 0.9, seed * 3 + 1) - 0.5)); return [Math.cos(a) * q, Math.sin(a) * q] })
/** Side of the square round a light that is cut out of the big sheets and filled again with a piece that has the round hole */
export const CELL = 0.1
const ringOf = (r: number, seed: number) => { const s = new THREE.Shape([[-CELL, -CELL], [CELL, -CELL], [CELL, CELL], [-CELL, CELL]].map(([a, b]) => new THREE.Vector2(a, b))); s.holes.push(new THREE.Path(sawn(r, seed).map(([a, b]) => new THREE.Vector2(a, b)))); return new THREE.ShapeGeometry(s) }
/** Sheet facing +z without the openings and without the round holes, which are [x, y, radius] */
export function flat(w: number, h: number, ops: Opening[], z = 0, round: [number, number, number][] = []): Geo {
  const pos: number[] = []; for (const [p, q, r, s] of cut([0, 0, w, h], [...ops, ...round.map(([x, y]): Opening => [x - CELL, y - CELL, x + CELL, y + CELL])])) { const e = 0.0005, a = Math.max(0, p - e), b = Math.max(0, q - e), c = Math.min(w, r + e), d = Math.min(h, s + e); pos.push(a, b, z, c, b, z, c, d, z, a, b, z, c, d, z, a, d, z) } // a hair over each other, or the joints between the pieces let the dark through
  round.forEach(([x, y, r], i) => { const g = ringOf(r, i).toNonIndexed().attributes.position; for (let k = 0; k < g.count; k++) pos.push(g.getX(k) + x, g.getY(k) + y, z) })
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 2 ? 1 : 0)), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(pos.flatMap((_, i) => (i % 3 ? [] : [pos[i], pos[i + 1]])), 2)); return g
}

/** Flat cable, strap or hose along a way: `a` × `b` is its cross-section, `turn` twists it from start to end */
export function flex(pts: V3[], a: number, b: number, o: { turn?: number; seg?: number; radial?: number; from?: number } = {}): Geo {
  const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, 'centripetal', 0.5), n = o.seg ?? pts.length * 9, k = o.radial ?? 10, F = c.computeFrenetFrames(n, false), pos: number[] = [], uv: number[] = [], idx: number[] = [], L = c.getLength(), v = new THREE.Vector3()
  for (let i = 0; i <= n; i++) { const p = c.getPointAt(i / n), w = (o.from ?? 0) + ((o.turn ?? 0) * i) / n; for (let j = 0; j <= k; j++) { const q = (j / k) * Math.PI * 2, x = (a / 2) * Math.cos(q), y = (b / 2) * Math.sin(q), X = x * Math.cos(w) - y * Math.sin(w), Y = x * Math.sin(w) + y * Math.cos(w); v.copy(p).addScaledVector(F.normals[i], X).addScaledVector(F.binormals[i], Y); pos.push(v.x, v.y, v.z); uv.push((i / n) * L, (j / k) * 2 * (a + b)); if (i < n && j < k) { const e = i * (k + 1) + j, f = e + k + 1; idx.push(e, e + 1, f, e + 1, f + 1, f) } } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g
}
/** Round hole sawn in a ceiling board, in the coordinates of the board (z into the room): the broken white edge of the gypsum, torn paper round it, a dark space with a joist above, and the tail of cable that waits for the light */
export function lightHole(s: Stage, g: THREE.Object3D, [x, y]: V2, r: number, o: { seed: number; t: number; until: number; joist?: boolean; bare: LitMaterial }) {
  const G = new THREE.Group(), R = rng(o.seed * 17 + 3), k = sawn(r, o.seed % 23), show = (q: THREE.Object3D, a = o.t, b = o.until) => { G.add(q); s.show(q, a, b); return q }; G.position.set(x, y, 0); g.add(G)
  show(s.mesh(metricUV(ringOf(r, o.seed % 23), 'x').translate(0, 0, -0.0003), o.bare))
  // the cut edge, chewed here and there
  const wallOf = (P: V2[], z0: number, z1: number, out = 0) => { const pos: number[] = [], idx: number[] = []; P.forEach(([a, b], i) => { const c = 1 + out * (0.5 + 0.8 * vn(i * 0.8, o.seed)); pos.push(a, b, z0, a * c, b * c, z1); const e = i * 2, f = ((i + 1) % P.length) * 2; idx.push(e, e + 1, f, f, e + 1, f + 1) }); const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); q.setAttribute('uv', new THREE.Float32BufferAttribute(pos.flatMap((_, i) => (i % 3 ? [] : [pos[i], pos[i + 2]])), 2)); q.setIndex(idx); q.computeVertexNormals(); return q }
  const two = (c: string, rough = 1) => { const m = s.mats.copy(s.mats.plain({ color: c, rough })); m.side = THREE.DoubleSide; return m }
  const core = show(s.mesh(wallOf(k, 0.0004, -0.0135, 0.05), two('#e3e0d8'))) as THREE.Mesh; core.castShadow = false
  const lip = new THREE.BufferGeometry(), P: number[] = [], I: number[] = []; k.forEach(([a, b], i) => { const w = 0.0008 + 0.0065 * Math.max(0, vn(i * 1.7 + 3, o.seed * 2) - 0.45) * 1.8, d = Math.hypot(a, b); P.push(a, b, 0.0012, a * (1 + w / d), b * (1 + w / d), 0.0009); const e = i * 2, f = ((i + 1) % k.length) * 2; I.push(e, e + 1, f, f, e + 1, f + 1) }); lip.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); lip.setAttribute('uv', new THREE.Float32BufferAttribute(P.flatMap((_, i) => (i % 3 ? [] : [P[i], P[i + 1]])), 2)); lip.setIndex(I); lip.computeVertexNormals(); const torn = show(s.mesh(lip, two('#dcd7ca'))) as THREE.Mesh; torn.castShadow = false
  // above it: the bay between two joists, or the inside of the housing
  const H = 0.17, dark = o.joist ? '#4a3b2a' : '#35373a', bay = show(s.mesh(merge([at(new THREE.CylinderGeometry(0.098, 0.098, H, 28, 1, true), 0, 0, -0.0135 - H / 2, Math.PI / 2), at(new THREE.CircleGeometry(0.098, 28), 0, 0, -0.0135 - H)]), two(dark))) as THREE.Mesh; bay.castShadow = false
  if (o.joist) show(s.mesh(at(box(0.038, 0.18, 0.15, { bevel: 0.001, grain: 'y' }), (o.seed % 2 ? 1 : -1) * 0.052, 0, -0.095), s.mats.surface('pineOld')))
  // building cable: flat jacket, yellow for 20 amps and white for 15; some tails were pushed back up, others hang; the last inches are stripped and folded over
  const a = R() * 6.283, c = Math.cos(a), d = Math.sin(a), len = [0.1, 0.24, 0.17, 0.3, 0.07][o.seed % 5] * (0.85 + 0.3 * R()), b = 0.03 + 0.05 * R(), col = o.joist ? '#e9e6dc' : '#dcb63a', e: V3 = [c * b + d * 0.02, d * b - c * 0.02, len]
  const way: V3[] = [[-c * 0.085, -d * 0.085, -0.12], [-c * 0.05, -d * 0.05, -0.06], [-c * 0.045, -d * 0.045, 0.0], [-c * 0.03 + d * 0.015, -d * 0.03 - c * 0.015, len * 0.42], [c * 0.012 + d * 0.03, d * 0.012 - c * 0.03, len * 0.8], e]; show(s.mesh(flex(way, 0.0105, 0.0048, { turn: 1.2 + R(), from: R() * 3 }), two(col, 0.5)))
  ;(['#1b1b1c', '#ebe8e0', '#b8713f'] as const).forEach((w, i) => { const q = (i - 1) * 0.004, l = 0.045 + 0.02 * R(), f: V3 = [e[0] + c * 0.012 + q, e[1] + d * 0.012 + q, len + l * 0.55], h: V3 = [e[0] + c * (0.03 + 0.012 * i) + q * 2, e[1] + d * 0.03 - q * 3, len + l * (0.4 - 0.35 * i * R())]; show(s.mesh(tube([[e[0] - q * 0.3, e[1] + q * 0.4, len - 0.006], [e[0] + q, e[1] + q, len + 0.012], f, h], i === 2 ? 0.0009 : 0.0014, { radial: 6, seg: 18 }), s.mats.plain({ color: w, rough: i === 2 ? 0.35 : 0.5, metal: i === 2 ? 0.9 : 0 }))) })
}

// ---- what falls on the floor --------------------------------------------------------------------------

/** Thin powder or skim on the slab: a picture whose alpha is how much of it lies there, down to nothing, so it never ends in a line. The path tracer takes that alpha as it is for the material 'haze'. `amount` paints how much lies where, `colour` what it is. Only made while it is shown. */
export function film(s: Stage, [x0, z0, x1, z1]: Opening, y: number, dot: number, from: number, until: number, amount: (S: Sheet) => Float32Array, colour: (x: number, z: number, a: number) => RGB) {
  const w = x1 - x0, d = z1 - z0, g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([x0, y, z0, x0, y, z1, x1, y, z1, x1, y, z0], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 0, 1, 1, 1, 1, 0], 2)); g.setIndex([0, 1, 2, 0, 2, 3])
  const m = s.mats.copy(s.mats.plain({ color: '#ffffff', rough: 1 })); m.name = 'haze'; m.transparent = true; m.depthWrite = false; m.alphaTest = 0.004; const mesh = s.mesh(g, m); mesh.castShadow = false; mesh.visible = false; mesh.frustumCulled = false; s.group.add(mesh)
  s.tween((p) => { const on = p >= from && p < until; mesh.visible = on; if (on && !m.map) { const S = new Sheet(w, d, dot), A = amount(S); S.fill((x, z) => colour(x + x0, z + z0, A[Math.min(S.ny - 1, Math.floor(z / dot)) * S.nx + Math.min(S.nx - 1, Math.floor(x / dot))])); m.map = S.texture(A); m.needsUpdate = true } else if (!on && m.map) { m.map.dispose(); m.map = null; m.needsUpdate = true } })
}
export interface Dust { /** How much of it there is, 0 to 1 */ k: number; /** Faces it gathers against, as lines on the floor */ walls: [V2, V2][]; /** Steps: x, z, heading, 1 left or -1 right */ steps?: [number, number, number, number][]; /** Ways the vacuum's floor tool or a broom has gone */ swept?: V2[][]; /** Mud dropped off the knives: x, z, spread, how many */ drops?: [number, number, number, number][]; /** Heaps under the cutting table: x, z, spread, how thick */ piles?: [number, number, number, number][]; seed?: number }
/** Sanding dust: a thin uneven veil, thicker along the walls, trodden and swept, with dried drops of mud in it */
export function sanding(s: Stage, area: Opening, y: number, from: number, until: number, o: Dust) {
  const [X, Z] = area, sd = o.seed ?? 3
  film(s, area, y, 0.004, from, until, (S) => {
    const A = S.cover(), W = S.cover(); for (const [a, b] of o.walls) S.line(W, [a[0] - X, a[1] - Z], [b[0] - X, b[1] - Z], 0.5, (l, t) => ss(0.42, 0.0, Math.abs(t) + 0.22 * (fbm(l * 2.6 + sd, t * 4) - 0.5)) * (0.55 + 0.7 * vn(l * 3.3, sd + 8)))
    for (let j = 0; j < S.ny; j++) for (let i = 0; i < S.nx; i++) { const x = (i + 0.5) * S.c, z = (j + 0.5) * S.c, k = j * S.nx + i; let q = 0; if (o.k > 0) { q = o.k * (0.1 + 0.52 * ss(0.36, 0.72, fbm(x * 0.9 + sd, z * 0.9)) * (0.5 + 0.8 * fbm(x * 5, z * 5 + 9)) + 0.75 * W[k]) } for (const [px, pz, r, a] of o.piles ?? []) { const d = Math.hypot(x + X - px, z + Z - pz) / r; if (d < 1.3) q += a * ss(1.25, 0.1, d + 0.7 * (fbm(x * 3.5, z * 3.5) - 0.5)) } A[k] = Math.min(0.94, q * (0.8 + 0.4 * vn(x * 95, z * 95))) }
    // broom and vacuum: a lane a foot wide, not quite clean, grit pushed to its edges
    for (const way of o.swept ?? []) for (let n = 1; n < way.length; n++) { const M = S.cover(), a: V2 = [way[n - 1][0] - X, way[n - 1][1] - Z], b: V2 = [way[n][0] - X, way[n][1] - Z]; const L = Math.hypot(b[0] - a[0], b[1] - a[1]), open = (d: number, t: number) => ss(-0.02, 0.3, d + 0.22 * (vn(t * 26, n + 4) - 0.5)); S.line(M, a, b, 0.2, (l, t) => ss(0.162, 0.128, Math.abs(t) + 0.03 * (vn(l * 7, n) - 0.5)) * (0.7 + 0.3 * (vn(t * 90, n) - 0.3)) * (0.72 + 0.4 * vn(l * 2.6, n + 9)) * (n === 1 ? open(l, t) : 1) * (n === way.length - 1 ? open(L - l, t) : 1), 0.02); for (let k = 0; k < A.length; k++) if (M[k] > 0) A[k] *= 1 - Math.min(0.97, M[k]) }
    // soles: they pick the powder up and leave the slab showing in the tread
    for (const [x, z, a, side] of o.steps ?? []) { const c = Math.cos(a), d = Math.sin(a), R = 0.17, cx = x - X, cz = z - Z, i0 = Math.max(0, Math.floor((cx - R) / S.c)), i1 = Math.min(S.nx - 1, Math.ceil((cx + R) / S.c)), j0 = Math.max(0, Math.floor((cz - R) / S.c)), j1 = Math.min(S.ny - 1, Math.ceil((cz + R) / S.c)); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const p = (i + 0.5) * S.c - cx, q = (j + 0.5) * S.c - cz, u = p * c + q * d, v = (-p * d + q * c) * side, w = u > -0.02 ? 0.05 * Math.sqrt(Math.max(0, 1 - ((u - 0.05) / 0.103) ** 2)) : 0.037 * Math.sqrt(Math.max(0, 1 - ((u + 0.098) / 0.052) ** 2)), e = w - Math.abs(v - (u > 0 ? 0.006 : 0)); if (e > 0) { const lug = Math.abs(((u / 0.024 + 40) % 1) - 0.5) > 0.16 || e < 0.01 ? 0.6 : 0.28; A[j * S.nx + i] *= 1 - lug * ss(0, 0.006, e) * (0.6 + 0.5 * vn(u * 30, v * 30 + x)) } } }
    const r = rng(sd * 5); for (const [px, pz, w, n] of o.drops ?? []) for (let q = 0; q < n; q++) { const x = px + (r() + r() - 1) * w - X, z = pz + (r() + r() - 1) * w - Z, R = 0.003 + 0.02 * r() ** 4, sk = r() * 40; S.line(A, [x, z], [x + 0.001, z], R * 1.6, (l, t) => 1.05 * ss(1.02, 0.86, Math.hypot(l, t) / (R * (0.75 + 0.5 * vn(Math.atan2(t, l) * 1.6 + 6, sk)))), R * 1.6) }
    return A
  }, (x, z, a) => { const q = 0.02 * (vn(x * 60, z * 60) - 0.5), t = a > 0.97 ? 0.02 : 0; return [0.93 + q + t, 0.915 + q + t, 0.875 + q + t] })
}
/** Patching compound pulled over the joints of the slab before the floor goes down: `bands` are wide pulls either side of a saw cut, `lines` only fill a crack. Both run out to nothing. */
export function skimmed(s: Stage, area: Opening, y: number, from: number, until: number, o: { bands: [V2, V2][]; lines: { at: V2[]; w: number }[]; damp?: number }) {
  const [X, Z] = area; film(s, area, y, 0.004, from, until, (S) => {
    const A = S.cover(); o.bands.forEach(([a, b], i) => S.line(A, [a[0] - X, a[1] - Z], [b[0] - X, b[1] - Z], 0.3, (l, t) => { const side = t > 0 ? 3 : 11, w = 0.085 + 0.11 * vn(l * 1.5 + i * 7, side) + 0.03 * (vn(l * 8, side + i) - 0.5), d = Math.abs(t), drag = vn(l * 3 + i, t * 85) - 0.5; return ss(w + 0.05, w - 0.06, d + 0.05 * drag) * (0.84 + 0.3 * drag) }, 0.06))
    o.lines.forEach(({ at: P, w }, i) => { let L = 0; for (let n = 1; n < P.length; n++) { const a = P[n - 1], b = P[n], l0 = L, e = Math.hypot(b[0] - a[0], b[1] - a[1]); L += e; S.line(A, [a[0] - X, a[1] - Z], [b[0] - X, b[1] - Z], 0.1, (l, t) => { const u = l0 + l, d = Math.abs(t), sd = t > 0 ? 2 : 6, k = w * (0.55 + 0.8 * vn(u * 5 + i * 9, sd)), h = 0.028 + 0.06 * vn(u * 1.9 + i * 5, sd + 20); return Math.max((0.55 + 0.3 * vn(u * 3, i + 60)) * ss(k * 1.7, k * 0.5, d + w * 0.5 * (vn(u * 30, t * 60) - 0.5)), 0.5 * ss(h, h * 0.35, d) * ss(0.25, 0.7, 0.5 * vn(u * 2.7 + i, sd + 40) + 0.6 * vn(u * 4, t * 120))) }, 0.01) } })
    return A
  }, (x, z, a) => { const q = 0.05 * (fbm(x * 3, z * 3) - 0.5) + 0.02 * (vn(x * 50, z * 50) - 0.5), w = (o.damp ?? 0) * (0.5 + 0.8 * vn(x * 2, z * 2 + 5)) * ss(0.6, 1, a); return [0.672 + q - 0.22 * w, 0.655 + q - 0.22 * w, 0.618 + q - 0.21 * w] })
}
/** Cement board behind stone: grey and speckled, with the maker's marks every eight inches, its joints and screws; from `taped` on glass mesh bedded in thinset over the joints only. In wall coordinates of `b`. */
export function cement(s: Stage, b: Board, from: number, taped: number, until: number) {
  const g = flat(b.w, b.h, b.ops ?? [], 0.0002), p = g.attributes.position, uv = g.attributes.uv as THREE.BufferAttribute; for (let k = 0; k < p.count; k++) uv.setXY(k, p.getX(k) / b.w, p.getY(k) / b.h)
  for (const [a, e, mud] of [[from, taped, false], [taped, until, true]] as const) {
    const mesh = skin(s, g, s.mats.plain({ color: '#ffffff', rough: 0.97 })), m = mesh.material as LitMaterial; m.name = 'drywall'; mesh.castShadow = false; mesh.visible = false; b.g.add(mesh)
    s.tween((t) => { const on = t >= a && t < e; mesh.visible = on; if (!on || m.map) return; const S = new Sheet(b.w, b.h, 0.002), A = S.cover()
      S.fill((x, y) => { const q = 0.045 * (fbm(x * 3, y * 3) - 0.5) + 0.05 * (vn(x * 330, y * 330) - 0.5) + 0.05 * ss(0.78, 0.95, vn(x * 95, y * 95)) - 0.03 * ss(0.8, 0.95, vn(x * 70 + 9, y * 70)); return [0.665 + q, 0.67 + q, 0.655 + q] })
      for (let x = 0.1; x < b.w; x += 0.2032) for (let y = 0.1; y < b.h; y += 0.2032) { S.line(A, [x - 0.008, y], [x + 0.008, y], 0.0014, () => 0.35); S.line(A, [x, y - 0.008], [x, y + 0.008], 0.0014, () => 0.35) }
      for (const [y, q, r] of b.rows) S.line(A, [q, y], [r, y], 0.006, (l, d) => 0.9 * ss(0.0042, 0.002, Math.abs(d) + 0.0016 * (vn(l * 60, y) - 0.5))); for (const [x, q, r] of b.butts) S.line(A, [x, q], [x, r], 0.006, (l, d) => 0.9 * ss(0.0042, 0.002, Math.abs(d) + 0.0016 * (vn(l * 60, x) - 0.5)))
      S.over(A, () => [0.2, 0.2, 0.195]); const H = S.cover(), D = S.cover(); for (const [x, y] of b.screws) { S.line(D, [x, y], [x + 0.001, y], 0.012, (_l, _d, X, Y) => 0.45 * ss(0.011, 0.005, Math.hypot(X - x, Y - y)), 0.012); S.line(H, [x, y], [x + 0.001, y], 0.007, (_l, _d, X, Y) => ss(0.0058, 0.0042, Math.hypot(X - x, Y - y)), 0.007) } S.over(D, () => [0.44, 0.44, 0.43]); S.over(H, () => [0.6, 0.605, 0.6])
      if (mud) { const T = S.cover(), M = S.cover(), band = (a: V2, e: V2, sd: number) => { S.line(T, a, e, 0.12, (l, d) => { const w = 0.062 + 0.03 * vn(l * 2 + sd, d > 0 ? 1 : 5) + 0.008 * (vn(l * 14, sd) - 0.5); return ss(w + 0.006, w - 0.006, Math.abs(d)) * (0.9 + 0.2 * (vn(l * 2.5, d * 150) - 0.5)) }); S.line(M, a, e, 0.026, (l, d) => (Math.min(Math.abs(((l / 0.0085 + 40) % 1) - 0.5), Math.abs(((d / 0.0085 + 40) % 1) - 0.5)) < 0.14 ? 0.3 * vn(l * 5 + sd, d * 40) : 0)) }
        for (const [y, q, r] of b.rows) band([q, y], [r, y], y); for (const [x, q, r] of b.butts) band([x, q], [x, r], x); for (const [q, r] of b.corners) band(q, r, 4); S.over(T, (x, y) => { const q = 0.05 * (fbm(x * 4, y * 4 + 3) - 0.5) + 0.02 * (vn(x * 80, y * 80) - 0.5); return [0.56 + q, 0.56 + q, 0.55 + q] }); S.over(M, () => [0.74, 0.75, 0.74]) }
      m.map = S.texture(); m.needsUpdate = true })
  }
}
