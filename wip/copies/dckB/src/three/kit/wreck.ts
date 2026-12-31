import * as THREE from 'three'
import type { PartTiming, Stage } from '../engine/stage'
import type { LitMaterial } from '../engine/materials'
import * as cellar from './cellar'
import * as demo from './demolition'
import { at, box, cyl, lathe, merge, metricUV, pipe, rng, tube, type V3 } from './geo'
import { vn } from './finishing'
import { print } from './paintgear'
import { scan } from './scans'

/**
 * Tearing down and digging: ground that people walk, dig and wheel barrows over, spoil, the roll-off container for the old deck, and the litter that follows a crew.
 * Bare ground is one mesh from a height; prints of boots and wheels are pressed into that height and drawn once more in fine. Names on things are invented.
 */
type Geo = THREE.BufferGeometry
type V2 = [number, number]
type Ctx = CanvasRenderingContext2D
type Height = (x: number, z: number) => number
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v)), ss = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }
const hash = (i: number, k: number, j: number) => { let q = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 1274126177); q = Math.imul(q ^ (q >>> 13), 1103515245); return ((q ^ (q >>> 16)) >>> 0) / 4294967296 }

// ---- soil -------------------------------------------------------------------------------------------

/** Clods lying on and over each other, as a height: one in every `share` of the cells of size `s`, each with its own broken outline and a top that leans its own way */
export function lumps(x: number, z: number, s: number, share: number, sd: number): number {
  const I = Math.floor(x / s), J = Math.floor(z / s); let y = 0
  for (let j = J - 1; j <= J + 1; j++) for (let i = I - 1; i <= I + 1; i++) {
    if (hash(i, sd, j) > share) continue; const R = 0.2 + 0.55 * hash(i, sd + 1, j) ** 2.2, u = (x / s - i - 0.5 - 0.7 * (hash(i, sd + 2, j) - 0.5)) / R, v = (z / s - j - 0.5 - 0.7 * (hash(i, sd + 3, j) - 0.5)) / R; if (u * u + v * v > 1.2) continue
    const w = hash(i, sd + 4, j) * 6.283; let d = 0; for (let k = 0; k < 5; k++) { const a = w + 1.2566 * k + 0.7 * (hash(i, sd + 5 + k, j) - 0.5); d = Math.max(d, (u * Math.cos(a) + v * Math.sin(a)) / (0.62 + 0.38 * hash(i, sd + 10 + k, j))) }
    if (d < 1) y = Math.max(y, R * s * (Math.min(0.75, 2 * (1 - d)) + 0.5 * u * (hash(i, sd + 15, j) - 0.5) + 0.5 * v * (hash(i, sd + 16, j) - 0.5)) * (0.6 + 0.6 * hash(i, sd + 17, j)))
  }
  return y
}
/** Distance of a spot from a way, and how far along it that is */
export function off(way: V2[], x: number, z: number): V2 {
  let d = 99, s = 0, S = 0; for (let i = 1; i < way.length; i++) { const [a, b] = way[i - 1], [c, e] = way[i], L = Math.hypot(c - a, e - b), t = clamp(((x - a) * (c - a) + (z - b) * (e - b)) / (L * L)), q = Math.hypot(x - a - t * (c - a), z - b - t * (e - b)); if (q < d) { d = q; s = S + t * L } S += L } return [d, s]
}

/** One step of a work boot: heading, which foot, how deep it went in, 0 to 1 */
export interface Boot { x: number; z: number; a: number; side: 1 | -1; k: number }
/** The steps of somebody walking along each of the ways */
export const stride = (ways: V2[][], seed: number, k = 1): Boot[] => ways.flatMap((w, i) => cellar.walk(w, [1, 1, 1], seed + i * 3, k, k * 0.8).map((q): Boot => ({ x: q.x, z: q.z, a: q.a, side: q.kind === 'left' ? 1 : -1, k: Math.min(1, q.k ?? 1) })))
/** How far inside the outline of a sole a spot lies, u from heel to toe */
const sole = (u: number, v: number, side: number) => { const w = u > 0.05 ? 0.053 * Math.sqrt(Math.max(0, 1 - ((u - 0.05) / 0.104) ** 2)) : u > -0.01 ? 0.036 + 0.017 * ss(-0.01, 0.05, u) : u > -0.1 ? 0.036 + 0.004 * ss(-0.05, -0.08, u) : 0.04 * Math.sqrt(Math.max(0, 1 - ((u + 0.1) / 0.054) ** 2)); return Math.min(w - Math.abs(v * side - (u > 0.02 ? 0.006 : u > -0.055 ? 0.007 : 0)), 0.152 - Math.abs(u)) }
/** What those steps do to the height of soft ground: heel and ball deepest, the soil squeezed up round them */
export function tread(l: Boot[], deep = 0.021): Height {
  const C = 0.25, M = new Map<number, Boot[]>(), key = (i: number, j: number) => i * 8192 + j; for (const b of l) for (let j = Math.floor((b.z - 0.19) / C); j <= Math.floor((b.z + 0.19) / C); j++) for (let i = Math.floor((b.x - 0.19) / C); i <= Math.floor((b.x + 0.19) / C); i++) { const k = key(i, j); let q = M.get(k); if (!q) M.set(k, (q = [])); q.push(b) }
  return (x, z) => { const q = M.get(key(Math.floor(x / C), Math.floor(z / C))); if (!q) return 0; let h = 0; for (const b of q) { const c = Math.cos(b.a), s = Math.sin(b.a), dx = x - b.x, dz = z - b.z, u = dx * c + dz * s, v = dz * c - dx * s; if (Math.abs(u) > 0.19 || Math.abs(v) > 0.09) continue; const e = sole(u, v, b.side); h += b.k * (0.008 * Math.exp(-(((e + 0.013) / 0.011) ** 2)) - deep * (u < -0.045 ? 1.15 : u < 0.015 ? 0.7 : 1) * ss(-0.005, 0.014, e)) } return Math.max(-1.3 * deep, h) }
}
/** Those steps in fine, over the ground they were pressed into: lugs of the sole and the heel. `h`: height of the ground with the steps in it already */
export function soles(l: Boot[], h: Height, tint: (x: number, z: number, y: number) => V3): Geo {
  const P: number[] = [], U: number[] = [], K: number[] = [], I: number[] = [], D = 0.0085, nu = 40, nv = 20
  l.forEach((b, i) => {
    const c = Math.cos(b.a), d = Math.sin(b.a), v0 = P.length / 3, slid = hash(i, 5, 3) < 0.3 ? 0.03 * hash(i, 6, 3) : 0, worn = hash(i, 7, 3)
    for (let j = 0; j <= nv; j++) for (let k = 0; k <= nu; k++) {
      const u = (k - nu / 2) * D, v = (j - nv / 2) * D, x = b.x + u * c - v * d, z = b.z + u * d + v * c, e = Math.max(sole(u, v, b.side), slid ? sole(u + slid, v, b.side) - 0.004 : -1), rim = j === 0 || k === 0 || j === nv || k === nu, crumbs = vn(x * 60, z * 60)
      const bar = u > -0.05 && u < 0.004 ? 0.4 : Math.abs(((u / 0.031 + (v * b.side > 0 ? 0.5 : 0) + 40) % 1) - 0.5) > 0.24 ? 1 : 0, lug = bar * ss(0.002, 0.012, e) * b.k * (0.45 + 0.8 * vn(x * 13 + i, z * 13)) * (1 - 0.4 * worn)
      const y = h(x, z) + (rim ? -0.012 : 0.0035) - 0.0065 * lug + 0.004 * (crumbs - 0.5) * (e > 0 ? 0.6 : 1.2), t = tint(x, z, 0.05), q = 1 - 0.2 * ss(-0.002, 0.01, e) * b.k - 0.16 * lug + 0.1 * Math.exp(-(((e + 0.012) / 0.01) ** 2)); P.push(x, y, z); U.push(x, z); K.push(t[0] * q, t[1] * q, t[2] * q)
      if (j && k && Math.max(sole(u, v, b.side), sole(u - D, v - D, b.side)) > -0.034) { const o = v0 + j * (nu + 1) + k, a = o - nu - 2; I.push(a, o - 1, a + 1, a + 1, o - 1, o) }
    }
  })
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(K, 3)); g.setIndex(I); g.computeVertexNormals(); return g
}

export interface Soil { /** x0, z0, x1, z1 */ area: [number, number, number, number]; step: number; h: Height; tint: (x: number, z: number, y: number) => V3; /** 0 pressed flat, 1 freshly thrown: broken ground shows the faces of its clods */ loose: Height; /** Left out: under the lawn, or cut away. `top`: its highest corner */ hide: (x: number, z: number, top: number) => boolean }
/** Bare ground from a height above y0 */
export function soil(o: Soil, y0: number): Geo {
  const [x0, z0, x1, z1] = o.area, S = o.step, nx = Math.round((x1 - x0) / S), nz = Math.ceil((z1 - z0) / S), W = nx + 1, H = new Float32Array(W * (nz + 1)), Z = (j: number) => Math.min(z1, z0 + j * S), pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], C = new Map<number, { c: V3; n: V3; l: number }>()
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) H[j * W + i] = o.h(x0 + i * S, Z(j))
  const at0 = (i: number, j: number) => { const k = j * W + i; let q = C.get(k); if (!q) { const x = x0 + i * S, z = Z(j), a = H[j * W + Math.max(0, i - 1)], b = H[j * W + Math.min(nx, i + 1)], c = H[Math.max(0, j - 1) * W + i], d = H[Math.min(nz, j + 1) * W + i], u = (a - b) / (2 * S), v = (c - d) / (2 * S), l = Math.hypot(u, 1, v); C.set(k, (q = { c: o.tint(x, z, H[k]), n: [u / l, 1 / l, v / l], l: clamp(o.loose(x, z)) })) } return q }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const a = j * W + i; if (o.hide(x0 + (i + 0.5) * S, z0 + (j + 0.5) * S, Math.max(H[a], H[a + 1], H[a + W], H[a + W + 1]))) continue
    // the diagonal follows the ridge, so clods keep their shape
    const turn = Math.abs(H[a] - H[a + W + 1]) > Math.abs(H[a + 1] - H[a + W]), V: V2[] = [[i, j], [i, j + 1], [i + 1, j + 1], [i + 1, j]]
    for (const t of turn ? [[0, 1, 3], [1, 2, 3]] : [[0, 1, 2], [0, 2, 3]]) {
      const p = t.map((k) => [x0 + V[k][0] * S, H[V[k][1] * W + V[k][0]], Z(V[k][1])]), e = [0, 1, 2].map((k) => p[1][k] - p[0][k]), f = [0, 1, 2].map((k) => p[2][k] - p[0][k]), n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = Math.hypot(...n) || 1
      t.forEach((k, r) => { const q = at0(...V[k]), own = 0.1 + 0.6 * q.l, w = q.n.map((v, d) => v * (1 - own) + (n[d] / l) * own), d = Math.hypot(...w); pos.push(p[r][0], y0 + p[r][1], p[r][2]); nor.push(w[0] / d, w[1] / d, w[2] / d); uv.push(p[r][0], p[r][2]); col.push(...q.c) })
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return g
}

/** Something that is only made once it is seen, from picture to picture */
export function later(s: Stage, make: () => THREE.Object3D, a: number, b: number): THREE.Group { const g = new THREE.Group(), F = (n: number) => (n - 0.5) / 126; let done = false; g.visible = false; s.group.add(g); s.tween((p) => { g.visible = (!a || p >= F(a)) && p < F(b); if (g.visible && !done) { done = true; g.add(make()) } }); return g }
/** Colours of loose earth, dry to damp, and of the stones in it */
export const EARTH = ['#fff4e2', '#ead9c0', '#d6bf9f', '#c9ab86', '#b89a78', '#f2dcc0'], STONE = ['#a39d91', '#8f897e', '#b5ae9f', '#7d776c', '#99907f', '#c0baad', '#a98f74']
/** Earth as it comes off the spade */
export const spade = (s: Stage, vertexColors = false) => cellar.dug(s, 'earth', { cA: '#93795a', cB: '#57432f', cC: '#9c8f7c', vertexColors })
/** Clods, crumbs and stones strewn about, a few big and very many tiny. `spot` gives a place and how big things may be there, or nothing. */
export function strew(s: Stage, n: number, seed: number, spot: (r: () => number) => [number, number, number] | null, h: Height, t: PartTiming = {}, o: { size?: V2; pow?: number; stones?: number; tones?: string[] } = {}): THREE.Group {
  const r = rng(seed * 53 + 1), [a, b] = o.size ?? [0.0032, 0.042], C: { p: V3; k: number }[] = [], S: typeof C = []
  for (let i = 0; i < n; i++) { const q = spot(r); if (!q) continue; const k = Math.min(cellar.spread(r, a, b, o.pow ?? 1.35), a + b * q[2]), l = r() < (o.stones ?? 0.14) ? S : C; l.push({ p: [q[0], h(q[0], q[1]) - 0.12 * k, q[1]], k: l === S ? Math.min(0.022, k * 0.8) : k }) }
  const g = new THREE.Group(); g.add(...cellar.clods(s, C, o.tones ?? EARTH, seed, 0.2, spade(s)), ...cellar.grit(s, S, STONE, seed + 3)); return s.add(g, t)
}
/** Heap of what came out of a hole, shovelful on shovelful at [x, z, height] round `p` */
export function heap(s: Stage, tips: V3[], p: V3, seed: number, t: PartTiming = {}, crumbs = 1500): THREE.Group {
  const xs = tips.map((q) => q[0]), zs = tips.map((q) => q[1]), R = Math.max(...tips.map((q) => q[2])) * 1.5 + 0.22, g = cellar.spoil(s, tips, { m: spade(s, true), clod: spade(s), earth: EARTH, tones: STONE, seed, crumbs, near: Math.min(...zs) - R, keep: [Math.min(...xs) - R, Math.min(...zs) - R, Math.max(...xs) + R, Math.max(...zs) + R] }).g; g.position.set(...p); return s.add(g, t)
}
/** Water standing in a hollow: a flat sheet the ground cuts its shore out of */
export const puddle = (s: Stage, r: number) => { const g = new THREE.CircleGeometry(r, 48).rotateX(-Math.PI / 2), o = s.mesh(metricUV(g), s.mats.plain({ color: '#4a3b2a', rough: 0.04 })); o.castShadow = false; return o }

// ---- the container ----------------------------------------------------------------------------------

const scrawl = (x: Ctx, t: string, a: number, b: number, px: number, c: string, o: { face?: string; align?: CanvasTextAlign; w?: number } = {}) => { x.fillStyle = c; x.font = `${o.face ?? 'bold'} ${px}px Arial, Helvetica, sans-serif`; x.textAlign = o.align ?? 'left'; x.textBaseline = 'middle'; x.fillText(t, a, b, o.w) }
/** Years of being dragged on and off trucks: scratches down to the steel, rust round them, dirt that ran */
function abuse(x: Ctx, w: number, h: number, seed: number, much = 1) {
  const r = rng(seed * 91 + 7); for (let i = 0; i < 26 * much; i++) { const g = x.createLinearGradient(0, 0, 0, h), a = r() * w, k = 0.05 + 0.14 * r(); g.addColorStop(0, `rgba(70,48,30,${k})`); g.addColorStop(0.3 + 0.7 * r(), 'rgba(70,48,30,0)'); x.fillStyle = g; x.fillRect(a, 0, 2 + 14 * r(), h) }
  for (let i = 0; i < 90 * much; i++) { const a = r() * w, b = r() * h, l = 6 + (w / 3) * r() ** 3, q = (r() - 0.5) * 0.5; x.strokeStyle = r() < 0.6 ? `rgba(120,112,102,${0.35 + 0.5 * r()})` : `rgba(96,52,28,${0.4 + 0.5 * r()})`; x.lineWidth = 0.7 + 2.6 * r() ** 2; x.beginPath(); x.moveTo(a, b); x.lineTo(a + l * 0.5, b + Math.sin(q) * l * 0.5 + 2 * r()); x.lineTo(a + l, b + Math.sin(q) * l); x.stroke() }
  for (let i = 0; i < 34 * much; i++) { const a = r() * w, b = r() < 0.5 ? h * (0.86 + 0.16 * r()) : r() * h, q = 1.5 + 11 * r() ** 3; x.fillStyle = r() < 0.5 ? 'rgba(88,46,25,.92)' : 'rgba(122,114,104,.9)'; x.beginPath(); for (let k = 0; k < 9; k++) { const t = k * 0.698, v = q * (0.5 + 0.8 * r()); x.lineTo(a + Math.cos(t) * v * 1.4, b + Math.sin(t) * v) } x.fill() }
  x.fillStyle = 'rgba(150,132,104,.16)'; for (let i = 0; i < 60 * much; i++) { const a = r() * w, b = h * (1 - 0.5 * r() ** 2); x.beginPath(); x.ellipse(a, b, 10 + 50 * r(), 4 + 16 * r(), 0, 0, 7); x.fill() }
}
/** Steel plate or tube cut up finely, so that it can be knocked about: the same knock moves every face of it */
const plate = (w: number, h: number, d: number, x: number, y: number, z: number, f = 0.06): Geo => new THREE.BoxGeometry(w, h, d, Math.max(1, Math.round(w / f)), Math.max(1, Math.round(h / f)), Math.max(1, Math.round(d / f))).translate(x, y, z)
function knock(g: Geo, f: (p: V3) => V3): Geo { const P = g.attributes.position as THREE.BufferAttribute; for (let i = 0; i < P.count; i++) P.setXYZ(i, ...f([P.getX(i), P.getY(i), P.getZ(i)])); g.computeVertexNormals(); return metricUV(g) }

export const BIN = { L: 3.7, W: 2.2, H: 1.28 }
/**
 * Roll-off container, 10 yards: ribbed sides on two long rails with cross channels, hook at the front (+x), a gate the height of the box at the back (-x) with
 * three hinges and a binder latch. Middle of its footprint at the origin; `gate` turns from 0, shut, to about -2.6, swung round and chained back.
 */
export function rollOff(s: Stage): { box: THREE.Group; gate: THREE.Group } {
  const { L, W, H } = BIN, m = s.mats, skin = { cA: '#3a6480', cB: '#6a3a22', cC: '#96908a' }, paint = m.surface('binPaint', { ...skin, side: THREE.DoubleSide }), bare = m.surface('binPaint', { ...skin, cA: '#4c5a62', k: [0.07, 0, 0, 0], side: THREE.DoubleSide }), steel = m.surface('binPaint', { cA: '#4b4642', cB: '#5d341f', cC: '#7b746c', k: [0.04, 0, 0, 0] }), G = new THREE.Group(), gate = new THREE.Group(), y0 = 0.225, top = H
  // hit by loaders and boards for years: blows of every size, and the sheet bellied out between its ribs
  const r = rng(61), blows = Array.from({ length: 26 }, () => ({ x: (r() - 0.5) * L, y: 0.35 + 0.9 * r(), R: 0.05 + 0.2 * r() ** 2, d: (0.008 + 0.03 * r() ** 2) * (r() < 0.25 ? 1 : -1), s: r() < 0.5 ? 1 : -1 })), RIBS = [-1.83, -1.22, -0.61, 0, 0.61, 1.22, 1.83]
  const sag = (x: number, y: number, side: number) => { let v = 0.012 * Math.sin(Math.PI * clamp((((x + 1.83) / 0.61) % 1 + 1) % 1)) ** 2 * ss(y0, 0.5, y) * ss(top, 1.0, y) + 0.008 * (vn(x * 2.2 + 9, y * 2.2 + side * 5) - 0.5); for (const b of blows) if (b.s === side) v += b.d * Math.exp(-(((x - b.x) / b.R) ** 2) - ((y - b.y) / b.R) ** 2); return v }
  const wave = (x: number, k: number) => 0.012 * (vn(x * 1.7 + k * 9, k) - 0.5) + 0.006 * (vn(x * 7 + k * 3, k + 5) - 0.5)
  const sheet = (out: boolean) => merge([-1, 1].map((q) => { const g = new THREE.PlaneGeometry(L - 0.02, top - y0, 120, 34).translate(0, (top + y0) / 2, 0); if (q < 0) g.rotateY(Math.PI).scale(1, 1, 1); return knock(g, ([x, y]) => [x, y, q * (W / 2 + sag(x, y, q) + (out ? 0.002 : -0.003))]) }))
  const ribs = [-1, 1].flatMap((q) => RIBS.map((x, i) => knock(plate(0.075, top - 0.27, 0.07, x, (top + 0.17) / 2, q * (W / 2 + 0.036), 0.045), ([a, b, c]) => { const t = ss(0.5, 0.22, b); return [a + 0.006 * (vn(b * 5 + i, q + 3) - 0.5), b, c - q * 0.028 * t * (c * q > W / 2 + 0.03 ? 1 : 0) - q * 0.02 * hash(i, q + 4, 1) ** 2 * Math.exp(-(((b - 0.5 - 0.5 * hash(i, 8, q + 2)) / 0.1) ** 2)) * (c * q > W / 2 + 0.03 ? 1 : 0)] })))
  const rails = [-1, 1].flatMap((q) => [knock(plate(L + 0.08, 0.1, 0.1, 0, H, q * (W / 2 + 0.025), 0.05), ([x, y, z]) => [x, y + wave(x, q + 2) - 0.022 * Math.exp(-(((x + 0.7 * q) / 0.16) ** 2)) * (y > H ? 1 : 0.3), z + 1.6 * wave(x, q + 7)]), knock(plate(L + 0.04, 0.1, 0.065, 0, 0.215, q * (W / 2 + 0.03), 0.09), ([x, y, z]) => [x, y + 0.4 * wave(x, q + 4), z + 0.8 * wave(x, q + 11)])])
  const front = [knock(new THREE.PlaneGeometry(W, top - y0, 40, 24).rotateY(Math.PI / 2).translate(L / 2, (top + y0) / 2, 0), ([x, y, z]) => [x + sag(z, y, 1) * 0.6, y, z]), ...[-0.75, -0.3, 0.3, 0.75].map((z) => metricUV(plate(0.07, top - 0.25, 0.07, L / 2 + 0.036, (top + 0.17) / 2, z))), knock(plate(0.1, 0.1, W + 0.14, L / 2 + 0.01, H, 0), ([x, y, z]) => [x + wave(z, 31), y + wave(z, 33), z])]
  // hook bar the truck pulls on, on its frame, and the sheave for a cable
  const hook = merge([...[-0.3, 0.3].flatMap((z) => [at(box(0.02, 0.55, 0.11, { bevel: 0.003 }), L / 2 + 0.12, 0.62, z), at(box(0.09, 0.02, 0.11, { bevel: 0.003 }), L / 2 + 0.07, 0.36, z)]), at(cyl(0.024, 0.024, 0.7, 18, 'z'), L / 2 + 0.13, 0.8, 0)])
  const legs = [-1, 1].flatMap((q) => [at(box(1, 1, 1, { bevel: 0 }).scale(0.1, H - 0.18, 0.1), -L / 2 + 0.03, (H + 0.18) / 2, q * (W / 2 + 0.02)), at(box(L + 0.14, 0.13, 0.075, { bevel: 0.004 }), 0, 0.115, q * 0.46)]), cross = Array.from({ length: 9 }, (_, i) => merge([at(box(0.006, 0.075, W + 0.02, { bevel: 0 }), -L / 2 + 0.08 + i * 0.442, 0.185, 0), at(box(0.05, 0.006, W + 0.02, { bevel: 0 }), -L / 2 + 0.103 + i * 0.442, 0.15, 0)]))
  const floor = knock(new THREE.PlaneGeometry(L - 0.02, W, 60, 36).rotateX(-Math.PI / 2).translate(0, 0.232, 0), ([x, , z]) => [x, 0.24 + 0.012 * (vn(x * 2.4 + 5, z * 2.4 + 5) - 0.5), z])
  G.add(s.mesh(sheet(true), paint), s.mesh(merge([...ribs, ...rails, ...front, ...legs.map((g) => metricUV(g))]), paint), s.mesh(merge([sheet(false), floor]), bare), s.mesh(merge([hook, ...cross]), steel))
  // steel wheels in their brackets, bright where they roll
  const wheel = (x: number, z: number) => { const g = new THREE.Group(); g.add(s.mesh(lathe([[0.022, -0.075], [0.085, -0.075], [0.1, -0.062], [0.1, 0.062], [0.085, 0.075], [0.022, 0.075]], 36).rotateX(Math.PI / 2), m.surface('binPaint', { cA: '#8d8780', cB: '#5d341f', cC: '#a59f97', rough: 0.8 })), s.mesh(merge([at(cyl(0.02, 0.02, 0.24, 14, 'z'), 0, 0, 0), ...[-0.1, 0.1].map((q) => at(box(0.11, 0.15, 0.012, { bevel: 0.002 }), 0, 0.065, q))]), steel)); g.position.set(x, 0.1, z); return g }; for (const x of [-1.5, 1.45]) for (const z of [-0.82, 0.82]) G.add(wheel(x, z))
  // hooks for the tarpaulin, weld beads, a grab ladder on the side that can be seen
  const hooks = [-1, 1].flatMap((q) => Array.from({ length: 6 }, (_, i) => at(pipe([[0, 0, 0], [0, -0.03, 0.03], [0, -0.075, 0.034], [0, -0.09, 0.012]], 0.0055, 0.012, 8), -1.5 + i * 0.6 + 0.06 * (hash(i, 3, q + 2) - 0.5), H - 0.035, q * (W / 2 + 0.075), 0, q > 0 ? 0 : Math.PI, 0.2 * (hash(i, 4, q + 2) - 0.5))))
  const rungs = [0.45, 0.72, 0.99].map((y) => at(pipe([[-0.15, 0, 0], [-0.15, 0, 0.075], [0.15, 0, 0.075], [0.15, 0, 0]], 0.0085, 0.02, 9), 1.525, y, W / 2 + 0.0)); G.add(s.mesh(merge([...hooks, ...rungs]), steel))

  // ---- what is written on it: a plate bolted over the ribs, stickers, the stencilled number, tape that shines at night
  const face = (w: number, h: number, mat: LitMaterial, x: number, y: number, dz = 0.004, q: 1 | -1 = 1, tilt = 0) => { const g = new THREE.PlaneGeometry(w, h, Math.ceil(w / 0.03), Math.ceil(h / 0.03)); g.rotateZ(tilt).translate(x, y, 0); if (q < 0) g.rotateY(Math.PI); const P = g.attributes.position as THREE.BufferAttribute; for (let i = 0; i < P.count; i++) P.setZ(i, q * (W / 2 + sag(P.getX(i), P.getY(i), q) + dz)); g.computeVertexNormals(); const o = s.mesh(g, mat); o.castShadow = false; G.add(o) }
  const sign = print(s, 'bin-sign', 1400, 600, 0.55, (x, w, h) => {
    x.fillStyle = '#d9d6cb'; x.fillRect(0, 0, w, h); x.fillStyle = '#28415c'; x.fillRect(0, 0, w, 26); x.fillRect(0, h - 132, w, 132); scrawl(x, 'HOLLIN RUN', w / 2, 152, 190, '#28415c', { align: 'center', w: w - 120 }); scrawl(x, 'ROLL-OFF CONTAINERS & CLEANOUT', w / 2, 300, 66, '#a2392b', { align: 'center', w: w - 140 }); scrawl(x, 'NORTHERN VIRGINIA  ·  SUBURBAN MARYLAND', w / 2, 392, 40, '#4b545c', { align: 'center', face: '600' }); scrawl(x, '(703) 555-0142', w / 2, h - 64, 112, '#e9e5d8', { align: 'center' })
    const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, 'rgba(216,206,184,.30)'); g.addColorStop(1, 'rgba(180,170,150,.12)'); x.fillStyle = g; x.fillRect(0, 0, w, h); abuse(x, w, h, 3, 1.5)
    for (const [a, b] of [[26, 26], [w - 26, 26], [26, h - 26], [w - 26, h - 26], [w / 2, 22], [w / 2, h - 20]]) { x.fillStyle = 'rgba(98,56,32,.5)'; x.beginPath(); x.ellipse(a, b + 16, 13, 34, 0, 0, 7); x.fill() }
  })
  { const w = 1.36, h = 0.583, z = W / 2 + 0.079, bend = (x: number, y: number) => 0.016 * ss(0.5, 0.68, x) * ss(0.02, -0.29, y) + 0.008 * (vn(x * 3 + 4, y * 3 + 4) - 0.5) - 0.016 * Math.exp(-(((x + 0.32) / 0.12) ** 2) - ((y - 0.06) / 0.1) ** 2), g = new THREE.PlaneGeometry(w, h, 50, 22), P = g.attributes.position as THREE.BufferAttribute; for (let i = 0; i < P.count; i++) P.setZ(i, bend(P.getX(i), P.getY(i))); g.computeVertexNormals(); g.translate(0.305, 0.8, z + 0.003); G.add(s.mesh(g, sign)); const back = plate(w + 0.004, h + 0.004, 0.004, 0, 0, 0); G.add(s.mesh(knock(back, ([a, b, c]) => [a + 0.305, b + 0.8, c + z + bend(a, b)]), steel))
    G.add(s.mesh(merge([[-0.31, 0.05], [0.31, 0.05], [0.0, 0.05], [-0.31, -0.24], [0.31, -0.24], [0, -0.24], [-0.31, 0.26], [0.31, 0.26]].map(([a, b]) => at(cyl(0.0095, 0.0095, 0.008, 6, 'z'), a + 0.305, b + 0.8, z + 0.008 + bend(a, b)))), steel)) }
  const size = print(s, 'bin-size', 420, 420, 0.5, (x, w, h) => { x.fillStyle = '#e0b52c'; x.fillRect(0, 0, w, h); x.lineWidth = 12; x.strokeStyle = '#1d1c1a'; x.strokeRect(14, 14, w - 28, h - 28); scrawl(x, '10', w / 2, 160, 230, '#1d1c1a', { align: 'center' }); scrawl(x, 'YARD', w / 2, 330, 96, '#1d1c1a', { align: 'center' }); x.fillStyle = 'rgba(235,225,195,.22)'; x.fillRect(0, 0, w, h); abuse(x, w, h, 5, 0.6) }); face(0.27, 0.27, size, -0.93, 0.94, 0.004, 1, 0.03)
  const rule = print(s, 'bin-rule', 420, 520, 0.5, (x, w, h) => { x.fillStyle = '#dcd9d0'; x.fillRect(0, 0, w, h); x.fillStyle = '#a2392b'; x.fillRect(0, 0, w, 92); scrawl(x, 'NOTICE', w / 2, 48, 66, '#ece8dc', { align: 'center' }); ['NO TIRES', 'NO PAINT OR OIL', 'NO BATTERIES', 'NO APPLIANCES', 'KEEP LOAD', 'INSIDE THE BOX'].forEach((t, i) => scrawl(x, t, 34, 146 + i * 62, 42, '#33383c', { w: w - 60 })); abuse(x, w, h, 6, 0.6) }); face(0.21, 0.26, rule, -1.5, 0.9, 0.004, 1, -0.02)
  const num = print(s, 'bin-number', 520, 220, 0.6, (x, w, h) => { x.clearRect(0, 0, w, h); const r2 = rng(17); scrawl(x, 'HR 1047', w / 2, h / 2, 128, 'rgba(226,222,210,.86)', { align: 'center' }); x.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 240; i++) { x.globalAlpha = 0.4 + 0.6 * r2(); x.beginPath(); x.ellipse(r2() * w, r2() * h, 1 + 10 * r2() ** 3, 1 + 4 * r2() ** 2, r2(), 0, 7); x.fill() } x.globalAlpha = 1; for (const a of [70, 158, 232, 318, 402, 470]) x.fillRect(a, 0, 5, h) }); num.name = 'haze'; num.transparent = true; num.depthWrite = false; num.alphaTest = 0.004; face(0.46, 0.195, num, 1.5, 0.42, 0.004); face(0.46, 0.195, num, -0.93, 0.5, 0.004)
  const tape = print(s, 'bin-tape', 600, 60, 0.35, (x, w, h) => { for (let i = 0; i < 4; i++) { x.fillStyle = i % 2 ? '#c9cac6' : '#a3261f'; x.fillRect((i * w) / 4, 0, w / 4, h) } x.strokeStyle = 'rgba(255,255,255,.16)'; x.lineWidth = 1; for (let i = -h; i < w; i += 9) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i + h, h); x.stroke(); x.beginPath(); x.moveTo(i + h, 0); x.lineTo(i, h); x.stroke() } abuse(x, w, h, 9, 0.45) })
  const strip = (l: number) => { const g = new THREE.PlaneGeometry(l, 0.05); return g }, stuck = (o: THREE.Mesh) => { o.castShadow = false; return o }; for (const q of [1, -1] as const) for (const x of [-1.52, -0.3, 0.92, 1.52]) G.add(stuck(s.mesh(strip(0.46).rotateY(q > 0 ? 0 : Math.PI).translate(x, 0.216, q * (W / 2 + 0.0645 + 0.002)), tape)))

  // ---- the gate
  const Q = -0.055, bars = (w: number, h: number, y: number, z: number) => metricUV(plate(0.06, h, w, Q, y, z)), dz = (y: number, z: number) => 0.02 * Math.exp(-(((z - 0.7) / 0.22) ** 2) - ((y - 0.62) / 0.18) ** 2) - 0.016 * Math.exp(-(((z - 1.5) / 0.3) ** 2) - ((y - 0.9) / 0.2) ** 2) + 0.01 * (vn(z * 3 + 7, y * 3 + 7) - 0.5)
  const leaf = knock(new THREE.PlaneGeometry(W, H - 0.2, 44, 24).rotateY(-Math.PI / 2).translate(0, (H + 0.2) / 2, W / 2), ([, y, z]) => [Q + 0.03 + dz(y, z), y, z]); gate.add(s.mesh(leaf, paint), s.mesh(merge([bars(W + 0.08, 0.09, H - 0.0, W / 2), bars(W + 0.08, 0.08, 0.24, W / 2), bars(W, 0.06, 0.6, W / 2), bars(W, 0.06, 0.94, W / 2), bars(0.08, H - 0.2, (H + 0.2) / 2, 0.02), bars(0.08, H - 0.2, (H + 0.2) / 2, W - 0.02), bars(0.06, H - 0.24, (H + 0.2) / 2, W / 2)]), paint))
  const tg = (z: number, y: number) => stuck(s.mesh(strip(0.4).rotateY(-Math.PI / 2).translate(Q - 0.0325, y, z), tape)); gate.add(tg(0.35, 0.24), tg(W - 0.35, 0.24), tg(0.5, H), tg(W - 0.5, H)); { const g = new THREE.PlaneGeometry(0.5, 0.21, 16, 8).rotateY(-Math.PI / 2).translate(0, 0.77, 1.65), P = g.attributes.position as THREE.BufferAttribute; for (let i = 0; i < P.count; i++) P.setX(i, Q + 0.026 + dz(P.getY(i), P.getZ(i))); g.computeVertexNormals(); gate.add(stuck(s.mesh(g, num))) }
  // three hinges: knuckles on a pin, their straps on the bars; on the free side a long handle, its binder and the chain that keeps it shut
  const hinge = [0.32, 0.77, 1.2].flatMap((y) => [at(cyl(0.021, 0.021, 0.07, 16), -0.03, y + 0.036, -0.045), at(cyl(0.021, 0.021, 0.07, 16), -0.03, y - 0.038, -0.045), at(cyl(0.012, 0.012, 0.19, 12), -0.03, y, -0.045), at(box(0.012, 0.06, 0.3, { bevel: 0.002 }), Q - 0.036, y, 0.1), at(box(0.05, 0.06, 0.012, { bevel: 0.002 }), -0.045, y, -0.03)])
  const latch = [at(cyl(0.0165, 0.0165, H - 0.2, 14), Q - 0.055, (H + 0.2) / 2, W - 0.06), ...[0.3, 0.75, 1.2].map((y) => at(box(0.05, 0.05, 0.075, { bevel: 0.004 }), Q - 0.045, y, W - 0.06)), at(pipe([[0, 0, 0], [-0.03, 0.01, -0.12], [-0.03, 0.02, -0.52]], 0.0125, 0.04, 10), Q - 0.055, 0.86, W - 0.06), at(box(0.03, 0.09, 0.05, { bevel: 0.004 }), Q - 0.05, 0.89, W - 0.56), ...[0.28, 1.22].map((y) => at(box(0.075, 0.03, 0.035, { bevel: 0.004 }), Q - 0.02, y, W + 0.005))], links = Array.from({ length: 13 }, (_, i) => { const t = i / 12; return at(new THREE.TorusGeometry(0.014, 0.0035, 6, 12).scale(1, 1.45, 1), Q - 0.068, 0.7 - 0.13 * Math.sin(t * Math.PI) - 0.03 * t, W - 0.08 - 0.27 * t, 0, (i % 2) * 1.57, 1.57 - 0.9 * Math.cos(t * Math.PI)) })
  gate.add(s.mesh(merge([...hinge, ...latch, ...links.map((g) => metricUV(g))]), steel)); gate.position.set(-L / 2 - 0.02, 0, -W / 2); G.add(gate); return { box: G, gate }
}
/** Planks a driver lays under the wheels, so that the grass does not give: pressed in, split, black from the steel. Their thickness is 0.038. */
export function runners(s: Stage): THREE.Group { const g = new THREE.Group(), m = s.mats.surface('pineOld', { color: '#8a7f72' }); [[-1.5, 0.82, 0.04], [-1.42, -0.84, -0.05], [1.4, 0.8, -0.03], [1.5, -0.8, 0.06]].forEach(([x, z, q], i) => { const o = s.mesh(box(1.05 + 0.2 * hash(i, 2, 2), 0.038, 0.235, { bevel: 0.003, uv: [i * 0.7, i * 0.13] }), m); o.position.set(x, 0.019, z); o.rotation.y = q; g.add(o) }); return g }

// ---- tools and litter -------------------------------------------------------------------------------

/** Reciprocating saw out of its case for years, lying on its side */
export const recip = (s: Stage): THREE.Object3D => { const o = scan(s, 'recip-saw', { rough: 1.15, tint: '#e6ddd0' }); if (o) { const g = new THREE.Group(); o.rotation.z = Math.PI / 2; o.position.y = 0.05; g.add(o); return g } const q = demo.recipSaw(s), g = new THREE.Group(); q.position.y = 0.03; g.add(q); return g }
/** Slide-on battery with its four lights */
export function battery(s: Stage): THREE.Group { const g = new THREE.Group(), m = s.mats; g.add(s.mesh(at(box(0.078, 0.052, 0.118, { bevel: 0.006 }), 0, 0.026, 0), m.plain({ color: '#26272a', rough: 0.62 })), s.mesh(merge([at(box(0.05, 0.014, 0.09, { bevel: 0.002 }), 0, 0.059, -0.005), at(box(0.06, 0.003, 0.03, { bevel: 0 }), 0, 0.0525, 0.045)]), m.plain({ color: '#17181a', rough: 0.5 })), s.mesh(at(box(0.079, 0.012, 0.08, { bevel: 0.002 }), 0, 0.012, 0), m.plain({ color: '#8f2f25', rough: 0.6 })), s.mesh(merge([0, 1, 2, 3].map((i) => at(box(0.005, 0.003, 0.001, { bevel: 0 }), -0.012 + i * 0.008, 0.032, 0.0595))), m.plain({ color: '#d8dcd6', rough: 0.4 }))); return g }
/** Glove, a pair of them, thrown down */
export const gloves = (s: Stage): THREE.Object3D => scan(s, 'work-gloves', { tint: '#d8cbb8' }) ?? new THREE.Group()
/** Paper cup from the coffee run, lid on or crushed flat */
export const cup = (s: Stage): THREE.Object3D => { const o = scan(s, 'coffee-cup'); if (o) return o; const g = new THREE.Group(); g.add(s.mesh(lathe([[0, 0], [0.029, 0], [0.041, 0.112], [0.0415, 0.114]], 32), s.mats.plain({ color: '#d9cdb8', rough: 0.8 })), s.mesh(at(cyl(0.039, 0.0435, 0.012, 32), 0, 0.118, 0), s.mats.plain({ color: '#ece9e2', rough: 0.5 }))); return g }
/** Half-litre water bottle, drunk half empty; lying down unless it stands. `flat` squeezed by a hand or a boot */
export function bottle(s: Stage, o: { up?: boolean; level?: number; flat?: number } = {}): THREE.Group {
  const g = new THREE.Group(), i = new THREE.Group(), m = s.mats, ring = (y: number) => 0.0315 - 0.0016 * (Math.sin(y * 260) > 0.3 && (y < 0.075 || y > 0.13) ? 1 : 0), prof: V2[] = [[0, 0.006], [0.02, 0.001], [0.029, 0.004], ...Array.from({ length: 30 }, (_, k): V2 => { const y = 0.01 + k * 0.005; return [ring(y), y] }), [0.026, 0.172], [0.0165, 0.19], [0.0125, 0.196], [0.0125, 0.206]], crush = (q: Geo) => { if (!o.flat) return q; const P = q.attributes.position as THREE.BufferAttribute; for (let k = 0; k < P.count; k++) { const y = P.getY(k), c = o.flat * Math.sin(Math.PI * clamp(y / 0.19)); P.setXYZ(k, P.getX(k) * (1 + 0.25 * c), y, P.getZ(k) * (1 - c) + 0.012 * c * Math.sin(y * 90)) } q.computeVertexNormals(); return q }
  i.add(s.mesh(crush(lathe(prof, 32)), m.glass({ tint: '#eef4f4', opacity: 0.24 })), s.mesh(crush(at(cyl(0.0322, 0.0322, 0.045, 32), 0, 0.104, 0)), print(s, 'spring-label', 640, 150, 0.45, (x, w, h) => { x.fillStyle = '#dfe9ec'; x.fillRect(0, 0, w, h); x.fillStyle = '#3f7f9c'; x.fillRect(0, h - 40, w, 40); for (const a of [120, 440]) { scrawl(x, 'STONE BRANCH', a, 48, 40, '#2c617c', { align: 'center' }); scrawl(x, 'spring water 16.9 fl oz', a, 88, 20, '#51707c', { align: 'center', face: '500' }) } })), s.mesh(at(cyl(0.0145, 0.0145, 0.015, 24), 0, 0.203, 0), m.plain({ color: '#e9ecec', rough: 0.5 }))); if (o.level) i.add(s.mesh(at(cyl(0.0296, 0.0296, 0.15 * o.level, 28), 0, 0.007 + 0.075 * o.level, 0), m.glass({ tint: '#dfe9e8', opacity: 0.3 })))
  if (!o.up) { i.rotation.x = Math.PI / 2; i.position.set(0, 0.032 * (1 - 0.6 * (o.flat ?? 0)), -0.1) } g.add(i); return g
}
/** Upside-down can for marking paint, its cap off or on, overspray on the shoulder */
export function sprayCan(s: Stage, tone = '#ff6a2a'): THREE.Group { const g = new THREE.Group(), m = s.mats; g.add(s.mesh(at(cyl(0.0325, 0.0325, 0.17, 32, 'z'), 0, 0.0325, 0), print(s, `mark-${tone}`, 500, 420, 0.42, (x, w, h) => { x.fillStyle = '#e6e2d8'; x.fillRect(0, 0, w, h); x.fillStyle = tone; x.fillRect(0, h * 0.62, w, h * 0.38); for (const a of [125, 375]) { x.save(); x.translate(a, h * 0.4); scrawl(x, 'SITE LINE', 0, -28, 46, '#23262a', { align: 'center' }); scrawl(x, 'MARKING PAINT', 0, 16, 26, '#23262a', { align: 'center' }); x.restore() } abuse(x, w, h, 12, 0.3) })), s.mesh(merge([at(cyl(0.026, 0.0325, 0.014, 32, 'z'), 0, 0.0325, 0.092), at(cyl(0.0335, 0.0335, 0.004, 32, 'z'), 0, 0.0325, -0.086), at(cyl(0.007, 0.007, 0.02, 14, 'z'), 0, 0.0325, 0.106)]), m.plain({ color: '#b9bab8', rough: 0.4, metal: 0.7 })), s.mesh(at(cyl(0.0085, 0.0085, 0.014, 14, 'z'), 0, 0.0325, 0.12), m.plain({ color: tone, rough: 0.7 }))); return g }
/** Common nails dropped in a loose handful, bright from the box. Each lies on its head and its point. */
export function nails(s: Stage, n: number, R: number, seed: number, l = 0.082, m = s.mats.surface('galvanized')): THREE.Group { const r = rng(seed * 19), g = new THREE.Group(), nail = merge([at(cyl(0.0019, 0.0019, l - 0.008, 7, 'x'), -0.004, 0, 0), at(cyl(0.0043, 0.0043, 0.0014, 10, 'x'), -l / 2, 0, 0), at(cyl(0.0003, 0.0019, 0.009, 6), l / 2 - 0.0045, 0, 0, 0, 0, -Math.PI / 2)]); s.field(nail, m, Array.from({ length: n }, () => { const q = R * r() ** 0.8, w = r() * 6.283; return { p: [Math.cos(w) * q, 0.0035, Math.sin(w) * q] as V3, r: [0, r() * 6.283, 0.03] as V3 } }), {}, g); return g }
/** Steel joist hanger as it comes out of the carton: seat, two sides, nail flanges with their holes */
export function hanger(s: Stage, m: LitMaterial): THREE.Group {
  const g = new THREE.Group(), w = 0.0405, h = 0.19, d = 0.05, holes = [-1, 1].flatMap((q) => Array.from({ length: 5 }, (_, i) => at(cyl(0.0024, 0.0024, 0.0019, 8, 'z'), q * (w / 2 + 0.012 + (i % 2) * 0.008), 0.03 + i * 0.034, -d / 2)))
  g.add(s.mesh(merge([...[-1, 1].flatMap((q) => [at(box(0.0013, h, d, { bevel: 0 }), (q * w) / 2, h / 2, 0), at(box(0.03, h - 0.01, 0.0013, { bevel: 0 }), q * (w / 2 + 0.015), h / 2 + 0.005, -d / 2)]), at(box(w, 0.0013, d, { bevel: 0 }), 0, 0.0007, 0)]), m), s.mesh(merge(holes), s.mats.plain({ color: '#1f1d1a', rough: 1 }))); return g
}
/** Offcut of framing lumber lying on its face: end grain at both ends, one cut out of square, the grade stamp on some */
export function ending(s: Stage, m: LitMaterial, l: number, w: number, t: number, seed: number): THREE.Mesh { const r = rng(seed * 23), skew = (r() - 0.5) * 0.5 * (r() < 0.4 ? 1 : 0.08), g = box(l, t, w, { bevel: 0.0018, uv: [r() * 2.2, r() * 0.4] }), P = g.attributes.position as THREE.BufferAttribute; for (let i = 0; i < P.count; i++) if (P.getX(i) > 0) P.setX(i, P.getX(i) + P.getZ(i) * skew); return s.mesh(at(g, 0, t / 2, 0), m) }
/** Polyester strap cut off a bundle of lumber, springing back into loops */
export function strapping(s: Stage, l: number, seed: number, tone = '#3e8a56'): THREE.Mesh {
  const r = rng(seed * 41), n = Math.round(l / 0.018), P: number[] = [], I: number[] = [], w = 0.0065; let a = r() * 6, x = 0, z = 0, bend = 2.4 + 3 * r(); const way: V3[] = []; for (let i = 0; i <= n; i++) { bend += (r() - 0.5) * 1.6; bend = clamp(bend, -4.5, 6.5); a += bend * 0.018; x += Math.cos(a) * 0.018; z += Math.sin(a) * 0.018; way.push([x, 0.0008 + 0.032 * Math.max(0, Math.sin(i * 0.17 + seed)) ** 2 * ss(0, 6, i) * ss(n, n - 6, i), z]) }
  const cx = way.reduce((q, p) => q + p[0], 0) / way.length, cz = way.reduce((q, p) => q + p[2], 0) / way.length; way.forEach((p, i) => { const q = way[Math.min(n, i + 1)], o = way[Math.max(0, i - 1)], L = Math.hypot(q[0] - o[0], q[2] - o[2]) || 1, nx = -(q[2] - o[2]) / L, nz = (q[0] - o[0]) / L, tip = 0.4 + 0.5 * Math.sin(i * 0.21 + seed * 2); P.push(p[0] - cx - nx * w * (1 - tip * 0.4), p[1], p[2] - cz - nz * w * (1 - tip * 0.4), p[0] - cx + nx * w * (1 - tip * 0.4), p[1] + w * 1.3 * Math.abs(tip), p[2] - cz + nz * w * (1 - tip * 0.4)); if (i) { const k = i * 2; I.push(k - 2, k - 1, k, k, k - 1, k + 1) } }); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); return s.mesh(metricUV(g), s.mats.plain({ color: tone, rough: 0.45, side: THREE.DoubleSide }))
}
/** Bits of mason's line cut off and dropped */
export function twine(s: Stage, l: number, seed: number, tone = '#ff5a24'): THREE.Mesh { const r = rng(seed * 37), n = 14; let a = r() * 6, x = 0, z = 0; const way = Array.from({ length: n }, (_, i): V3 => { a += (r() - 0.5) * 2.3; x += (Math.cos(a) * l) / n; z += (Math.sin(a) * l) / n; return [x, 0.002 + 0.006 * r() * (i % 3 ? 0 : 1), z] }); return s.mesh(tube(way, 0.0013, { radial: 5, seg: 70 }), s.mats.plain({ color: tone, rough: 0.75 })) }
/** Turf cut off with a spade and stacked, earth and roots below, most of it upside down, the last ones slid off */
export function turves(s: Stage, n: number, seed: number): THREE.Group {
  const r = rng(seed * 43), g = new THREE.Group(), dirt = spade(s), green = s.mats.surface('turf', { color: '#b5b08a' }), sway = (x: number, k: number) => -0.05 * x * x * (k % 2 ? 1 : -0.4)
  const slab = (k: number) => { const q = new THREE.BoxGeometry(0.46, 0.045, 0.3, 30, 3, 20), P = q.attributes.position as THREE.BufferAttribute; for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i), e = 1 + 0.12 * (vn(x * 9 + k * 5 + 9, z * 9 + 7) - 0.5); P.setXYZ(i, x * e + 0.02 * (vn(z * 13 + k + 9, y * 40 + 3) - 0.5), y * (0.75 + 0.6 * vn(x * 8 + k + 9, z * 8 + 9)) + (y < -0.01 ? -0.8 * lumps(x + 5, z + 5 + k, 0.055, 0.6, 40 + k) : 0) + sway(x, k), z * e + 0.02 * (vn(x * 13 + k + 9, y * 40 + 5) - 0.5)) } q.computeVertexNormals(); return metricUV(q) }
  const grass = (k: number) => { const q = new THREE.PlaneGeometry(0.44, 0.28, 24, 16).rotateX(-Math.PI / 2), P = q.attributes.position as THREE.BufferAttribute; for (let i = 0; i < P.count; i++) { const x = P.getX(i), z = P.getZ(i); P.setY(i, 0.0225 * (0.75 + 0.6 * vn(x * 8 + k + 9, z * 8 + 9)) + sway(x, k) + 0.003) } q.computeVertexNormals(); return metricUV(q) }
  let y = 0.03; for (let i = 0; i < n; i++) { const q = new THREE.Group(), over = r() < 0.6, slid = n > 4 && i > n - 3; q.add(s.mesh(slab(i), dirt), s.mesh(grass(i), green)); q.position.set((r() - 0.5) * 0.1 + (slid ? 0.4 : 0), slid ? 0.035 : y, (r() - 0.5) * 0.1 + (slid ? (i % 2 ? 0.2 : -0.24) : 0)); q.rotation.set(over ? Math.PI : 0, (r() - 0.5) * 0.7, slid ? 0.12 : 0); if (!slid) y += 0.056; g.add(q) } return g
}
/** Barrow with old mortar and rust on it; `load` lies in its tray */
export function barrow(s: Stage, load?: THREE.Object3D, y = 0.42): THREE.Group { const o = scan(s, 'wheelbarrow-crusted', { rough: 1.05 }); if (!o) return demo.wheelbarrow(s, load) as THREE.Group; const g = new THREE.Group(); g.add(o); if (load) { load.position.y = y; g.add(load) } return g }
/** Shovel standing on its blade; the scan, or the made one */
export const shovel = (s: Stage): THREE.Object3D => scan(s, 'shovel') ?? demo.shovel(s)
export const cone = (s: Stage): THREE.Object3D => { const o = scan(s, 'cone-worn'); if (o) return o; const g = new THREE.Group(); g.add(s.mesh(merge([at(box(0.36, 0.03, 0.36, { bevel: 0.008 }), 0, 0.015, 0), lathe([[0.135, 0.03], [0.03, 0.7], [0.022, 0.71], [0, 0.71]], 32)]), s.mats.plain({ color: '#c8532a', rough: 0.7 }))); return g }
