import * as THREE from 'three'
import type { FieldItem, Stage } from '../engine/stage'
import type { LitMaterial } from '../engine/materials'
import { at, box, cyl, extrude, lathe, merge, metricUV, rng, softBox, tube, type V3 } from './geo'
import type { Opening } from './envelope'
import type { V2 } from './cabinetry'
import { field2 } from './basement'
import { Parts } from './bath'
import { decal, print } from './paintgear'
import { mudPail, paddle } from './fitout'
import { pail } from './bench'
import { scan } from './scans'

/**
 * The tile weeks of the bathroom: which printed face each tile shows, levelling clips with their wedges, cartons of large porcelain, the pails, bags and
 * splashes round the work, metal edges, and what covers the new tub and vanity until the last day. Metres; loose things stand on y = 0. Invented names only.
 */
type Geo = THREE.BufferGeometry
type Ctx = CanvasRenderingContext2D
const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }, P2 = Math.PI / 2
const flat = <T extends THREE.Object3D>(o: T): T => { o.castShadow = false; return o }
const two = (s: Stage, m: LitMaterial) => { const q = s.mats.copy(m); q.side = THREE.DoubleSide; return q }
/** Bent sheet over a grid of u and v */
function sheet(us: number[], vs: number[], f: (u: number, v: number) => [V3, V2]): Geo {
  const P: number[] = [], U: number[] = [], I: number[] = [], n = us.length; for (const v of vs) for (const u of us) { const [p, t] = f(u, v); P.push(...p); U.push(...t) }
  for (let j = 0; j < vs.length - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i; I.push(a, a + n, a + 1, a + 1, a + n, a + n + 1) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); return g
}
const span = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n)

// ---- the tile itself ----------------------------------------------------------------------------------

/** The slab picture holds twenty different faces of 1.2 by 0.6 m, four across and five up (tools/stone/greigefaces.py). Middle of face `i`, as texture place in metres; `turn` 0..3 mirrors it. */
export const faceAt = (i: number, turn = 0): V2 => { const c = i % 4, r = Math.floor(i / 4) % 5; return [((turn & 1 ? 7 - c : c) + 0.5) * 1.2, ((turn & 2 ? 9 - r : r) + 0.5) * 0.6] }
/** Chooses the face of every tile in the room: always one that was not laid near by. A piece set into a niche right behind a tile goes on with the face of that tile, so the vein runs through. */
export function facePicker(): (p: V3) => V2 {
  const r = rng(77), laid: { p: V3; f: number; uv: V2 }[] = []
  return (p) => {
    const d = (q: V3) => Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]), same = laid.find((q) => d(q.p) < 0.12); if (same) return same.uv
    let best = 0, far = -1; for (let f = 0; f < 20; f++) { const k = Math.min(3.5, laid.reduce((m, q) => (q.f === f ? Math.min(m, d(q.p)) : m), 9)) + 0.7 * r(); if (k > far) { far = k; best = f } }
    const uv = faceAt(best, Math.floor(r() * 4)); laid.push({ p, f: best, uv }); return uv
  }
}
/** Mortar behind each tile, a little wider than the tile: what one sees down in the joints before they are grouted */
export function jointBed(s: Stage, tiles: FieldItem[]): THREE.InstancedMesh {
  const q = new THREE.Quaternion(), v = new THREE.Vector3()
  return s.field(box(1, 1, 0.002, { bevel: 0 }), s.mats.surface('plaster', { color: '#a8a297' }), tiles.map((i) => { v.set(0, 0, -0.0032).applyQuaternion(q.setFromEuler(new THREE.Euler(...(i.r as V3)))); const z = i.s as V3; return { p: [i.p[0] + v.x, i.p[1] + v.y, i.p[2] + v.z] as V3, r: i.r, s: [z[0] + 0.0035, z[1] + 0.0035, 1] as V3, in: i.in, out: i.out } }), { castShadow: false })
}

// ---- levelling clips ----------------------------------------------------------------------------------

/** Strap of a levelling clip: a thin plate standing in the joint, its foot under the tiles, a window in the part that sticks out. x along the joint, z out of the wall, tile face at z = 0 */
const strapGeo = (z0 = -0.0085): Geo => at(extrude([[-0.0135, z0], [0.0135, z0], [0.0135, 0.0185], [0.0098, 0.0235], [-0.0098, 0.0235], [-0.0135, 0.0185]], 0.0013, { bevel: 0, holes: [[[-0.0098, 0.0005], [-0.0098, 0.0113], [0.0098, 0.0113], [0.0098, 0.0005]]] }), 0, 0, 0, P2)
/** Wedge lying flat on the tile, driven through the window from -y to +y: ribbed ramp, thick blunt head */
const wedgeGeo = (): Geo => {
  const a = 0.062, b = -0.027, h = (t: number) => 0.0018 + (0.0125 * (a - t)) / (a - b), top: V2[] = Array.from({ length: 17 }, (_, i) => b + 0.009 + i * 0.0044).flatMap((t): V2[] => [[t, h(t) + 0.0003], [t + 0.0036, h(t + 0.0036) - 0.0006]])
  const o: V2[] = [[a, 0], [b, 0], [b, 0.0158], [b + 0.006, 0.0161], [b + 0.0075, 0.0142], ...top, [a, 0.0019]]
  return metricUV(extrude(o.reverse(), 0.0168, { bevel: 0.0005 }).applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0))), 'y')
}
const wedgeRed = (s: Stage) => s.mats.plain({ color: '#bf2a1f', rough: 0.5 }), strapWhite = (s: Stage) => s.mats.plain({ color: '#dedbd1', rough: 0.55 }), REDS = ['#ffffff', '#f1e4e0', '#d8c9c4', '#ffffff', '#b9a8a2', '#f6ece9']
/** Clips in the joints. `p`: tile centre plane on the joint, `r`: x along the joint, z out. Most wedges come from the handy side, no two are driven equally far, a few clips still wait for theirs; mortar has come up round some. */
export function levelling(s: Stage, clips: { p: V3; r: V3; in?: [number, number]; out?: [number, number] }[], seed = 5) {
  const r = rng(seed), q = new THREE.Quaternion(), v = new THREE.Vector3(), W: FieldItem[] = [], T: FieldItem[] = [], B: FieldItem[] = []
  for (const c of clips) {
    q.setFromEuler(new THREE.Euler(...c.r)); const put = (x: number, y: number, z: number): V3 => { v.set(x, y, z).applyQuaternion(q); return [c.p[0] + v.x, c.p[1] + v.y, c.p[2] + v.z] }, sl = (r() - 0.5) * 0.05, w = { in: c.in, out: c.out }
    T.push({ p: put(sl, 0, 0.0045), r: [c.r[0], c.r[1], c.r[2] + (r() - 0.5) * 0.01], s: [1, 1, 0.94 + 0.12 * r()], ...w })
    const back = r() < 0.14, d = (r() - 0.35) * 0.02; if (r() > 0.07) W.push({ p: put(sl + (r() - 0.5) * 0.0016, (back ? 1 : -1) * d, 0.0047), r: [c.r[0], c.r[1], c.r[2] + (back ? Math.PI : 0) + (r() - 0.5) * 0.15], color: REDS[Math.floor(r() * 6)], ...w })
    if (r() < 0.3) B.push({ p: put(sl + (r() < 0.5 ? -1 : 1) * (0.016 + 0.01 * r()), (r() - 0.5) * 0.004, 0.0046), r: [c.r[0], c.r[1], c.r[2] + (r() - 0.5)], s: [0.004 + 0.009 * r(), 0.002 + 0.003 * r(), 0.0014 + 0.0014 * r()], ...w })
  }
  s.field(wedgeGeo(), wedgeRed(s), W); s.field(strapGeo(), strapWhite(s), T); s.field(metricUV(new THREE.IcosahedronGeometry(1, 1)), s.mats.surface('plaster', { color: '#b3ada1' }), B, { castShadow: false })
}
const eul = (...l: [THREE.Vector3, number][]): V3 => { const q = new THREE.Quaternion(); for (const [a, t] of l) q.multiply(new THREE.Quaternion().setFromAxisAngle(a, t)); const e = new THREE.Euler().setFromQuaternion(q); return [e.x, e.y, e.z] }, EX = new THREE.Vector3(1, 0, 0), EY = new THREE.Vector3(0, 1, 0), EZ = new THREE.Vector3(0, 0, 1)
/** Knocked-off wedges and the snapped heads of clips, lying where they fell round the given places (x, z, reach) */
export function clipLitter(s: Stage, spots: V3[], wedges: number, tabs: number, seed = 3): THREE.Group {
  const g = new THREE.Group(), r = rng(seed), place = (): V2 => { const [a, b, l] = spots[Math.floor(r() * spots.length)]; return [a + (r() + r() - 1) * l, b + (r() + r() - 1) * l] }
  s.field(wedgeGeo(), wedgeRed(s), Array.from({ length: wedges }, (): FieldItem => { const [x, z] = place(), t = r() * 6.28, side = r() < 0.45; return { p: [x, side ? 0.0085 : 0.0003, z], r: side ? eul([EY, t], [EX, -P2], [EY, r() < 0.5 ? P2 : -P2]) : eul([EY, t], [EX, -P2]), color: REDS[Math.floor(r() * 6)] } }), {}, g)
  s.field(at(strapGeo(0.0002), 0, 0, 0, -P2), strapWhite(s), Array.from({ length: tabs }, (): FieldItem => { const [x, z] = place(); return { p: [x, 0.0009, z], r: eul([EY, r() * 6.28], [EX, (r() - 0.5) * 0.1]) } }), {}, g)
  return g
}
/** Pail the wedges are kept in */
export function wedgePail(s: Stage, n = 60, seed = 4): THREE.Group {
  const g = pail(s, { mud: '#a8a297', level: 0.02, seed }), r = rng(seed); s.field(wedgeGeo(), wedgeRed(s), Array.from({ length: n }, (_, i): FieldItem => { const a = r() * 6.28, d = 0.052 * Math.sqrt(r()), t = r() * 6.28, m = 0.017; /* the wedge reaches further to one side of its middle: moved back so that it stays inside the pail */ return { p: [Math.cos(a) * d + Math.sin(t) * m, 0.05 + 0.13 * (i / n) + 0.02 * (1 - d / 0.052), Math.sin(a) * d + Math.cos(t) * m], r: eul([EY, t], [EX, -P2 + (r() - 0.5) * 0.7], [EY, r() * 6.28]), color: REDS[Math.floor(r() * 6)] } }), {}, g); return g
}

// ---- mortar, drips, haze ------------------------------------------------------------------------------

/** Ragged flat splash of radius 1 and height 1, thick in the middle */
function splash(seed: number): Geo { const r = rng(seed * 31 + 7), n = 22, k = Array.from({ length: n }, () => 0.66 + 0.55 * r()), P: number[] = [0, 1, 0], I: number[] = []; for (const [f, y] of [[0.55, 0.9], [0.86, 0.6], [1, 0]]) for (let i = 0; i < n; i++) { const a = (i / n) * 6.2832, e = 0.5 * k[i] + 0.25 * (k[(i + 1) % n] + k[(i + n - 1) % n]); P.push(Math.cos(a) * f * e, y, Math.sin(a) * f * e) } for (let i = 0; i < n; i++) { const a = 1 + i, b = 1 + ((i + 1) % n); I.push(0, b, a); for (const o of [0, n]) I.push(a + o, b + o, a + o + n, b + o, b + o + n, a + o + n) } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); return metricUV(g) }
/** Splashes and drops round the given places (x, z, reach): hundreds of specks, some drops, a few smears a trowel or a shoe has pulled out. Lies on y = 0. */
export function spatter(s: Stage, color: string, spots: V3[], n: number, seed = 1, o: { smears?: number; size?: number; rough?: number } = {}): THREE.Group {
  const g = new THREE.Group(), r = rng(seed * 17 + 3), m = s.mats.surface('plaster', { color, rough: o.rough ?? 1 }), q = o.size ?? 1, l: FieldItem[][] = [[], [], [], []]
  for (let i = 0; i < n; i++) { const [a, b, e] = spots[Math.floor(r() * spots.length)], k = q * (0.0014 + 0.012 * r() ** 4); l[i % 4].push({ p: [a + (r() + r() + r() - 1.5) * e, 0.0002, b + (r() + r() + r() - 1.5) * e], r: [0, r() * 6.28, 0], s: [k * (1 + 0.8 * r() ** 3), 0.0006 + 0.18 * k, k] }) }
  // a smear: dabs run into one another along a bent line, thinning out where the shoe or the sponge left the floor
  for (let i = 0; i < (o.smears ?? 0); i++) { const [a, b, e] = spots[i % spots.length], w = q * (0.007 + 0.013 * r()), k = 5 + Math.floor(6 * r()), bend = (r() - 0.5) * 0.5; let t = r() * 6.28, x = a + (r() - 0.5) * e, z = b + (r() - 0.5) * e; for (let j = 0; j < k; j++) { const f = w * (1.15 - (0.85 * j) / k) * (0.6 + 0.7 * r()); l[(i + j) % 4].push({ p: [x + (r() - 0.5) * w, 0.0002 + 0.00005 * j, z + (r() - 0.5) * w], r: [0, r() * 6.28, 0], s: [f * (1 + 0.6 * r()), 0.0008 + 0.0012 * r(), f] }); x += Math.cos(t) * w * (0.8 + r()); z += Math.sin(t) * w * (0.8 + r()); t += bend + (r() - 0.5) * 0.5 } }
  l.forEach((k, i) => k.length && s.field(splash(i + seed), m, k, { castShadow: false }, g)); return g
}
/** Film the sponge leaves on tile until the second wash: arcs of wiping, wet streaks, almost clean in between. Plane z = 0 from (0,0) to (w,h), facing +z; `k` 0..1 how much of it */
export function skim(s: Stage, w: number, h: number, holes: Opening[], color: string, k: number, seed: number, dot = 0.007): THREE.Mesh {
  const nx = Math.round(w / dot), ny = Math.round(h / dot), d = new Uint8Array(nx * ny * 4), n = field2(seed), r = rng(seed), c = new THREE.Color(color), b = [c.r, c.g, c.b].map((v) => 255 * v ** (1 / 2.2)), A = new Float32Array(nx * ny).fill(1)
  for (let q = 0; q < w * h * 7; q++) { const R = 0.25 + 0.4 * r(), X0 = r() * w, Y0 = r() * h - R * 0.6, a0 = 0.5 + 1.3 * r(), l = 0.6 + 0.7 * r(), e = 0.5 + 0.45 * r(), ph = r() * 40; for (let i = 0; i < 230; i++) for (let j = 0; j < 18; j++) { const t = (j / 17 - 0.5) * 0.125, a = a0 + (i / 230) * l, x = Math.floor((X0 + Math.cos(a) * (R + t)) / dot), y = Math.floor((Y0 + Math.sin(a) * (R + t)) / dot); if (x < 0 || y < 0 || x >= nx || y >= ny) continue; A[y * nx + x] = 1 - e * ss(0.063, 0.045, Math.abs(t)) * (0.45 + 0.6 * n(t * 150 + ph, i * 0.02, 2)) } }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const x = (i + 0.5) * dot, y = (j + 0.5) * dot, o = (j * nx + i) * 4, hole = holes.some((q) => x > q[0] - 0.005 && x < q[2] + 0.005 && y > q[1] - 0.005 && y < q[3] + 0.005), a = hole ? 0 : k * (0.25 + 0.75 * n(x * 1.7, y * 1.7, 4)) * A[j * nx + i] * (0.8 + 0.4 * n(x * 34, y * 34, 2)); for (const e of [0, 1, 2]) d[o + e] = b[e]; d[o + 3] = Math.min(235, 255 * a) }
  const t = new THREE.DataTexture(d, nx, ny); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true
  const m = s.mats.copy(s.mats.plain({ color: '#ffffff', rough: 0.85 })); m.map = t; m.name = 'haze'; m.transparent = true; m.depthWrite = false; m.alphaTest = 0.004; return flat(s.mesh(at(new THREE.PlaneGeometry(w, h), w / 2, h / 2), m))
}

// ---- cartons ------------------------------------------------------------------------------------------

const fill = (x: Ctx, c: string, a: number, b: number, w: number, h: number) => { x.fillStyle = c; x.fillRect(a, b, w, h) }, INK = '#30271f'
const word = (x: Ctx, t: string, a: number, b: number, px: number, o: { c?: string; bold?: boolean; align?: CanvasTextAlign; max?: number; serif?: boolean } = {}) => { x.fillStyle = o.c ?? INK; x.font = `${o.bold === false ? '' : 'bold '}${px}px ${o.serif ? 'Georgia, serif' : 'Arial, Helvetica, sans-serif'}`; x.textAlign = o.align ?? 'left'; x.textBaseline = 'middle'; x.fillText(t, a, b, o.max) }
const bars = (x: Ctx, a: number, b: number, w: number, h: number, seed: number) => { const r = rng(seed); for (let q = a; q < a + w; ) { const k = 1 + Math.floor(r() * 3); if (r() < 0.55) fill(x, '#1b1b1b', q, b, k, h); q += k } }
const arrows = (x: Ctx, a: number, b: number, s: number) => { x.fillStyle = INK; for (const q of [-0.27, 0.27]) { x.beginPath(); x.moveTo(a + q * s, b - s * 0.5); x.lineTo(a + (q + 0.2) * s, b - s * 0.16); x.lineTo(a + (q + 0.07) * s, b - s * 0.16); x.lineTo(a + (q + 0.07) * s, b + s * 0.34); x.lineTo(a + (q - 0.07) * s, b + s * 0.34); x.lineTo(a + (q - 0.07) * s, b - s * 0.16); x.lineTo(a + (q - 0.2) * s, b - s * 0.16); x.fill() } x.fillRect(a - 0.52 * s, b + 0.42 * s, 1.04 * s, 0.07 * s) }
/** Corrugated board that has been on a truck: flutes showing through, patches of handling, scratches, rubbed edges. K pixels to the metre */
function board(x: Ctx, a: number, b: number, w: number, h: number, K: number, seed: number) {
  const r = rng(seed); x.save(); x.beginPath(); x.rect(a, b, w, h); x.clip(); fill(x, ['#b58c5e', '#ba9163', '#ae8659', '#be9869'][seed % 4], a, b, w, h)
  for (let i = 0; i < 60; i++) { x.globalAlpha = 0.03 + 0.05 * r(); x.fillStyle = r() < 0.55 ? '#7b5733' : '#e2c092'; x.beginPath(); x.ellipse(a + r() * w, b + r() * h, w * (0.04 + 0.2 * r()), h * (0.03 + 0.16 * r()), r() * 3, 0, 7); x.fill() }
  const f = 0.0075 * K; x.globalAlpha = 0.07; x.fillStyle = '#5c3f22'; for (let q = a; q < a + w; q += f) x.fillRect(q, b, f * 0.42, h)
  for (let i = 0; i < 1500; i++) { x.globalAlpha = 0.1 + 0.2 * r(); x.fillStyle = r() < 0.6 ? '#6b4a2a' : '#ecd2a9'; x.fillRect(a + r() * w, b + r() * h, 1 + 3 * r(), 1) }
  for (let i = 0; i < 14; i++) { x.globalAlpha = 0.2 + 0.25 * r(); x.strokeStyle = r() < 0.6 ? '#dcbd92' : '#76542f'; x.lineWidth = 0.8 + 1.4 * r(); const p = a + r() * w, q = b + r() * h; x.beginPath(); x.moveTo(p, q); x.quadraticCurveTo(p + (r() - 0.5) * 60, q + (r() - 0.5) * 60, p + (r() - 0.5) * 0.3 * w, q + (r() - 0.5) * 0.3 * h); x.stroke() }
  for (const [p, q, u, v] of [[a, b, w, 0.012 * K], [a, b + h - 0.012 * K, w, 0.012 * K], [a, b, 0.01 * K, h], [a + w - 0.01 * K, b, 0.01 * K, h]]) for (let i = 0; i < 26; i++) { x.globalAlpha = 0.1 + 0.2 * r(); x.fillStyle = r() < 0.5 ? '#dfc198' : '#7c5a36'; x.fillRect(p + r() * u, q + r() * v, u > v ? 0.07 * K * r() : u, u > v ? v : 0.07 * K * r()) }
  x.restore(); x.globalAlpha = 1
}
/** The ink lies thin and misses the hollows */
const thin = (x: Ctx, a: number, b: number, w: number, h: number, seed: number) => { const r = rng(seed); for (let i = 0; i < (w * h) / 300; i++) { x.globalAlpha = 0.25 + 0.4 * r(); x.fillStyle = '#b48b5e'; x.fillRect(a + r() * w, b + r() * h, 1 + 2 * r(), 1 + r()) } x.globalAlpha = 1 }

export const TILE = { w: 0.6, h: 1.2, t: 0.009 }
const CW = 0.628, CH = 1.236, CT = 0.047, SK = 900
/** Flattened carton of large porcelain: broad side, long edge right of it, short end below */
const slabPrint = (s: Stage) => print(s, 'slab-carton', Math.round((CW + CT) * SK) + 4, Math.round((CH + CT) * SK) + 4, 0.86, (x) => {
  const w = CW * SK, h = CH * SK, t = CT * SK; board(x, 0, 0, w, h, SK, 2); board(x, w, 0, t, h, SK, 3); board(x, 0, h, w + t, t + 4, SK, 5)
  // printed along the long side: a carton stood on its end shows it lying
  const along = (cx: number, cy: number, f: () => void) => { x.save(); x.translate(cx, cy); x.rotate(-P2); f(); x.restore() }; x.globalAlpha = 0.88
  along(w * 0.2, h * 0.94, () => { word(x, 'CALDERSTONE', 0, 0, 92, { serif: true }); fill(x, INK, 0, 62, 720, 6); word(x, 'RECTIFIED PORCELAIN FLOOR & WALL TILE', 0, 96, 34); word(x, '24 x 48 in.   3/8 in. thick   POLISHED', 0, 146, 34, { bold: false }) })
  along(w * 0.66, h * 0.94, () => { word(x, 'FRAGILE', 0, 0, 120); word(x, 'STORE ON EDGE   TEAM LIFT 75 LB', 4, 92, 34); word(x, 'USE A LEVELING SYSTEM   33% OFFSET MAX', 4, 140, 25, { bold: false }) }); along(w * 0.66, h * 0.24, () => { arrows(x, 0, 0, 150); arrows(x, 190, 0, 150) })
  along(w + t * 0.52, h * 0.92, () => { word(x, 'CALDERSTONE   24 x 48', 0, 0, 27, { serif: true }); word(x, '2 PCS   15.5 SQ FT', 560, 0, 22) }); x.globalAlpha = 1; thin(x, 0, 0, w + t, h, 9)
  along(w * 0.23, h * 0.4, () => { x.rotate(0.02); fill(x, '#efeee8', 0, -70, 330, 200); word(x, 'GREIGE VEIN', 16, -38, 38, { c: '#161616' }); word(x, 'SHADE V3   LOT 2281-B', 16, 2, 22, { c: '#161616', bold: false }); word(x, '2 PCS  15.5 SF  75 LB', 16, 32, 22, { c: '#161616', bold: false }); bars(x, 16, 56, 250, 52, 7) })
  // short end
  x.globalAlpha = 0.88; word(x, 'CALDERSTONE  24 x 48', 24, h + t / 2, 25, { serif: true }); x.globalAlpha = 1; fill(x, '#efeee8', w * 0.62, h + 5, 180, t - 8); word(x, 'GREIGE VEIN  2281-B', w * 0.62 + 6, h + t / 2, 15, { c: '#161616' })
})
const SU = (CW + CT) * SK + 4, SV = (CH + CT) * SK + 4, FRONT = (y0 = 0, y1 = 1): Opening => [0, 1 - (CH * SK * (1 - y0)) / SV, (CW * SK) / SU, 1 - (CH * SK * (1 - y1)) / SV], EDGE = (y0 = 0, y1 = 1): Opening => [(CW * SK) / SU, 1 - (CH * SK * (1 - y0)) / SV, 1, 1 - (CH * SK * (1 - y1)) / SV], END: Opening = [0, 0, (CW * SK) / SU, 1 - (CH * SK) / SV]
/** One closed carton standing on its short end, its back at z = 0, foot at y = 0 */
const slabBox = (): Geo[] => [at(decal(CW, CH, FRONT()), 0, CH / 2, CT), at(decal(CW, CH, FRONT()), 0, CH / 2, 0, 0, Math.PI), at(decal(CT, CH, EDGE()), CW / 2, CH / 2, CT / 2, 0, P2), at(decal(CT, CH, EDGE()), -CW / 2, CH / 2, CT / 2, 0, -P2), at(decal(CW, CT, END), 0, CH, CT / 2, -P2), at(decal(CW, CT, END), 0, 0, CT / 2, P2)]
/** Large tiles on end against a wall: `closed` cartons behind, then an opened one cut down to a tray with `left` tiles standing in it, foam between them. Foot of the wall at the origin, facing +z. */
export function tilesOnEnd(s: Stage, stone: LitMaterial, o: { closed: number; left: number; seed?: number }): THREE.Group {
  const g = new THREE.Group(), q = new THREE.Group(), r = rng((o.seed ?? 1) * 13), a = 0.17, p = new Parts(s), pr = slabPrint(s), kraft = s.mats.plain({ color: '#a98154', rough: 0.88 }), foam = s.mats.plain({ color: '#dfe1dc', rough: 0.85 }); let z = 0
  // every piece leans on the one behind it and stands on the skids with its own lower edge
  const drop = () => -z * Math.tan(a); for (let i = 0; i < o.closed; i++) { const x = (r() - 0.5) * 0.05; for (const f of slabBox()) p.put(pr, f, x, drop(), z, 0, 0, 0); p.put(s.mats.plain({ color: '#c6a87b', rough: 0.25 }), box(CW + 0.001, 0.0006, 0.05, { bevel: 0 }), x, CH + 0.0006 + drop(), z + CT / 2); z += CT + 0.001 }
  const H = 0.36, x0 = (r() - 0.5) * 0.03, y0 = drop(), T = 0.004, D = 0.047, cut = (w: number, sd: number, uv: Opening): Geo => sheet(span(0, 1, 26), [0, 1], (u, v) => { const n = field2(sd), top = H + 0.02 * (n(u * 5, 1, 3) - 0.5) + 0.05 * ss(0.75, 1, n(u * 2.2 + 3, 4, 1)); return [[(u - 0.5) * w, v * top, 0], [uv[0] + (uv[2] - uv[0]) * u, uv[1] + (uv[3] - uv[1]) * v * (top / CH)]] })
  const back = two(s, kraft)
  if (o.left) { p.put(pr, cut(CW, 5, FRONT()), x0, y0, z + D).put(back, cut(CW - 0.004, 5, FRONT()), x0, y0, z + D - T).put(pr, cut(D, 8, EDGE()), x0 + CW / 2, y0, z + D / 2, 0, P2).put(pr, cut(D, 9, EDGE()), x0 - CW / 2, y0, z + D / 2, 0, -P2).put(kraft, box(CW, T, D, { bevel: 0 }), x0, y0 + T / 2, z + D / 2) }
  for (let i = 0; i < o.left; i++) { const zz = z + 0.006 + i * 0.0125; p.put(stone, box(TILE.w, TILE.h, TILE.t, { bevel: 0.0007, grain: 'y', uv: faceAt((i * 7 + 3 * (o.seed ?? 1)) % 20) }), x0 + (r() - 0.5) * 0.012, y0 + T + TILE.h / 2 + 0.0015 * (i % 2), zz + TILE.t / 2); if (i) p.put(foam, box(0.05, 0.05, 0.002, { bevel: 0 }), x0 - 0.2 + 0.4 * r(), y0 + TILE.h - 0.03, zz - 0.0015) }
  q.add(p.group()); q.position.set(0, 0.039, CH * Math.sin(a) + 0.004); q.rotation.x = -a; g.add(q)
  const deep = z + D + 0.05; g.add(s.mesh(merge([-0.2, 0.19].map((x, i) => at(box(0.089, 0.038, deep, { bevel: 0.0025, grain: 'z', uv: [i, 0.3] }), x, 0.019, CH * Math.sin(a) + deep / 2 - 0.02, 0, (i - 0.5) * 0.08))), s.mats.surface('pine'))); return g
}
/** Cartons of the same tile lying flat, long side along x, the top one cut open when `open`: board folded back, the first tile in its foam */
export function slabStack(s: Stage, stone: LitMaterial, n: number, open = false, seed = 1): THREE.Group {
  const p = new Parts(s), r = rng(seed * 7), pr = slabPrint(s), y = (i: number) => 0.04 + i * (CT + 0.0012), lie = (g: Geo) => at(at(g, 0, -CH / 2, 0), 0, 0, 0, -P2, 0, 0).applyMatrix4(new THREE.Matrix4().makeRotationY(P2)), m = open ? n - 1 : n
  for (let i = 0; i < m; i++) for (const f of slabBox().map(lie)) p.put(pr, f, (r() - 0.5) * 0.002 + 0.014 * Math.sin(i * 2.4 + seed), y(i), 0.012 * Math.sin(i * 1.7), 0, 0.008 * Math.sin(i * 3.1))
  if (open) { const k = s.mats.plain({ color: '#a98154', rough: 0.88 }), Y = y(m); p.put(k, box(CH, 0.004, CW, { bevel: 0 }), 0, Y + 0.002, 0); for (const q of [-1, 1]) p.put(k, box(CH, 0.03, 0.004, { bevel: 0 }), 0, Y + 0.015, (q * CW) / 2).put(k, box(0.004, 0.03, CW, { bevel: 0 }), (q * CH) / 2, Y + 0.015, 0); p.put(stone, box(TILE.h, TILE.t, TILE.w, { bevel: 0.0007, grain: 'x', uv: faceAt(seed % 20) }), 0.004, Y + 0.012, 0.003) }
  return new THREE.Group().add(p.group(), s.mesh(merge([-0.45, 0, 0.45].map((x, i) => at(box(0.089, 0.038, 0.66, { bevel: 0.0025, grain: 'z', uv: [i, 0.2] }), x, 0.019, 0))), s.mats.surface('pine')))
}
/** Cut-off side of a carton put down to stand a pail or a bag on, print up, corners lifting */
export function cardScrap(s: Stage, w: number, d: number, seed = 1): THREE.Mesh {
  const n = field2(seed + 11), o = 0.1 + 0.07 * (seed % 3), g = sheet(span(-w / 2, w / 2, 30), span(-d / 2, d / 2, 22), (x, z) => { const e = Math.max(0, Math.abs(x) / w + Math.abs(z) / d - 0.72), t = 0.012 * (n(x * 4, z * 4, 3) - 0.5); return [[x + t * Math.sign(x), 0.0035 + 0.12 * e * e + 0.001 * n(x * 9, z * 9, 2), z + t * Math.sign(z)], [o + 0.75 * (z / CW + 0.5) * (d / CW > 1 ? CW / d : 1) * 0.9, 0.1 + 0.8 * (x / w + 0.5)]] })
  return s.mesh(g, slabPrint(s))
}

export interface GoodsOptions { key: string; w: number; h: number; d: number; title: string; sub: string; code: string; notes: string[]; seed: number; /** Bands pulled tight over it, white foam on the corners */ straps?: boolean; open?: boolean }
/** Printed freight carton of one thing for the bathroom. Middle of its floor side at the origin, front toward +z. */
export function goodsCarton(s: Stage, o: GoodsOptions): THREE.Group {
  const { w, h, d, seed } = o, g = new THREE.Group(), K = Math.min(900, 2040 / Math.max(w + d, h + d)), W = Math.round((w + d) * K), Hh = Math.round((h + d) * K), n = field2(seed + 60), r = rng(seed)
  const art = print(s, 'goods-' + o.key, W, Hh, 0.86, (x) => {
    const fw = w * K, fd = d * K, fh = h * K; board(x, 0, 0, fw, fh, K, seed); board(x, fw, 0, fd, fh, K, seed + 1); board(x, 0, fh, fw, fd, K, seed + 2); x.globalAlpha = 0.87
    const t = Math.min(0.17 * fh, (fw * 0.6) / o.title.length / 0.62); word(x, o.title, fw * 0.05, fh * 0.2, t, { max: fw * 0.6 }); word(x, o.sub, fw * 0.05, fh * 0.2 + t * 0.85, t * 0.42, { max: fw * 0.6, bold: false }); fill(x, INK, fw * 0.05, fh * 0.2 + t * 1.2, fw * 0.56, 0.004 * K)
    o.notes.forEach((q, i) => word(x, q, fw * 0.05, fh * 0.58 + i * t * 0.55, t * 0.36, { max: fw * 0.5 })); arrows(x, fw * 0.86, fh * 0.7, Math.min(fh * 0.34, fw * 0.16)); arrows(x, fw + fd * 0.5, fh * 0.28, Math.min(fh, fd) * 0.32); word(x, 'THIS SIDE UP', fw + fd / 2, fh * 0.52, fd * 0.1, { align: 'center' }); word(x, o.code, fw + fd / 2, fh * 0.75, Math.min(fh * 0.14, (fd * 0.8) / o.code.length / 0.62), { align: 'center' })
    word(x, o.title, fw * 0.5, fh + fd * 0.27, Math.min(fd * 0.16, (fw * 0.6) / o.title.length / 0.62), { align: 'center' }); word(x, 'CUT TAPE ONLY   DO NOT USE A LONG BLADE', fw * 0.5, fh + fd * 0.75, Math.min(fd * 0.06, fw * 0.03), { align: 'center' }); x.globalAlpha = 1; thin(x, 0, 0, fw + fd, fh, seed + 9)
    const lw = Math.min(0.17 * K, fw * 0.3), lh = lw * 0.62; x.save(); x.translate(fw * 0.66, fh * 0.12); x.rotate(0.03); x.shadowColor = 'rgba(40,25,10,.5)'; x.shadowBlur = 5; fill(x, '#efeee9', 0, 0, lw, lh); x.shadowBlur = 0; word(x, o.code, lw * 0.06, lh * 0.2, lh * 0.24, { c: '#161616' }); word(x, 'BATH REMODEL', lw * 0.06, lh * 0.42, lh * 0.12, { c: '#161616', bold: false }); bars(x, lw * 0.06, lh * 0.55, lw * 0.7, lh * 0.3, seed); x.restore(); fill(x, '#2b1d10', 0, fh + fd / 2 - 1.5, fw, 3)
  }), U = W, V = Hh, front: Opening = [0, 1 - (h * K) / V, (w * K) / U, 1], side: Opening = [(w * K) / U, 1 - (h * K) / V, 1, 1], lid: Opening = [0, 0, (w * K) / U, 1 - (h * K) / V]
  const face = (a: number, b: number, uv: Opening, k: number, q: number): Geo => sheet(span(-1, 1, 18), span(-1, 1, 12), (u, v) => [[(u * a) / 2, (v * b) / 2, k * (1 - u ** 4) * (1 - v * v) * (0.4 + n(u * 2 + q, v * 2, 2)) - 0.005 * Math.max(0, Math.abs(u) + Math.abs(v) - 1.75)], [uv[0] + (uv[2] - uv[0]) * (u / 2 + 0.5), uv[1] + (uv[3] - uv[1]) * (v / 2 + 0.5)]])
  // the grid runs clockwise: turned over so that it faces out
  const out = (q: Geo) => { const i = q.index!; for (let k = 0; k < i.count; k += 3) { const a = i.getX(k); i.setX(k, i.getX(k + 1)); i.setX(k + 1, a) } q.computeVertexNormals(); return q }
  const F = [at(out(face(w, h, front, 0.007, 1)), 0, h / 2, d / 2), at(out(face(w, h, front, 0.007, 4)), 0, h / 2, -d / 2, 0, Math.PI), at(out(face(d, h, side, 0.005, 7)), w / 2, h / 2, 0, 0, P2), at(out(face(d, h, side, 0.005, 9)), -w / 2, h / 2, 0, 0, -P2)]
  const p = new Parts(s), tape = s.mats.plain({ color: '#c6a87b', rough: 0.22 }), kr = two(s, s.mats.plain({ color: '#a47c50', rough: 0.9 }))
  if (!o.open) { F.push(at(out(face(w, d, lid, 0.004, 12)), 0, h, 0, -P2)); p.put(tape, box(w + 0.004, 0.0006, 0.05, { bevel: 0 }), 0, h + 0.0046, 0).put(tape, box(0.0006, 0.1, 0.05, { bevel: 0 }), w / 2 + 0.0008, h - 0.05, 0).put(tape, box(0.0006, 0.1, 0.05, { bevel: 0 }), -w / 2 - 0.0008, h - 0.05, 0) }
  else {
    for (const q of [-1, 1]) p.put(kr, box(w - 0.004, h, 0.004, { bevel: 0 }), 0, h / 2, q * (d / 2 - 0.004)).put(kr, box(0.004, h, d - 0.004, { bevel: 0 }), q * (w / 2 - 0.004), h / 2, 0); p.put(kr, box(w, 0.004, d, { bevel: 0 }), 0, 0.004, 0)
    // flaps bent open, each as far as the hand pushed it, curling along the flutes; one looks at their bare inner side
    const inner = print(s, 'goods-inner', 700, 700, 0.9, (x, a, b) => board(x, 0, 0, a, b, 700, 8))
    const flap = (L: number, D: number, t: number): Geo => sheet(span(-L / 2, L / 2, 10), span(0, 1, 8), (u, v) => { const e = t + 0.35 * v + 0.1 * (n(u * 3 + t * 9, v, 2) - 0.5); return [[u * (1 - 0.02 * v), Math.cos(e) * D * v, Math.sin(e) * D * v], [lid[0] + (lid[2] - lid[0]) * (u / L + 0.5), lid[1] + (lid[3] - lid[1]) * v * 0.5]] })
    for (const [L, x, z, ry, t] of [[w, 0, d / 2, 0, 1.25], [w, 0, -d / 2, Math.PI, 0.8], [d, w / 2, 0, P2, 1.7], [d, -w / 2, 0, -P2, 0.6]]) { const D = Math.min(w, d) / 2 - 0.004; p.put(two(s, inner), flap(L - 0.008, D, t), x, h, z, 0, ry) }
    for (let i = 0; i < 3; i++) p.put(s.mats.plain({ color: '#e8e9e4', rough: 0.85 }), softBox(0.09 + 0.05 * r(), 0.06, 0.12 + 0.06 * r(), 0.006, 2), (r() - 0.5) * (w - 0.2), 0.04 + 0.05 * i, (r() - 0.5) * (d - 0.2), r(), r() * 3)
  }
  g.add(s.mesh(merge(F), art))
  if (o.straps) {
    const white = s.mats.plain({ color: '#e3e4de', rough: 0.8 }), band = s.mats.plain({ color: '#23262a', rough: 0.45 }), e = 0.024, c = 0.12
    for (const a of [-1, 1]) for (const b of [-1, 1]) p.put(white, softBox(c, e, c, 0.006, 2), a * (w / 2 - c / 2 + e), h + e / 2 + 0.004, b * (d / 2 - c / 2 + e)).put(white, softBox(e, c, c, 0.006, 2), a * (w / 2 + e / 2 + 0.004), h - c / 2 + e, b * (d / 2 - c / 2 + e)).put(white, softBox(c, c, e, 0.006, 2), a * (w / 2 - c / 2 + e), h - c / 2 + e, b * (d / 2 + e / 2 + 0.004))
    for (const x of [-0.3 * w, 0.31 * w]) { p.put(band, box(0.013, 0.0007, d + 0.012, { bevel: 0 }), x, h + 0.0068, 0); for (const b of [-1, 1]) p.put(band, box(0.013, h, 0.0007, { bevel: 0 }), x, h / 2, b * (d / 2 + 0.0085)).put(s.mats.surface('kraft', { color: '#e6d9bd' }), box(0.05, 0.06, 0.003, { bevel: 0 }), x, h - 0.03, b * (d / 2 + 0.0068)); p.put(s.mats.plain({ color: '#8d9093', rough: 0.4, metal: 0.9 }), box(0.017, 0.003, 0.028, { bevel: 0.0006 }), x, h + 0.008, 0.1) }
  }
  g.add(p.group()); return g
}

// ---- what stands about while tile goes up ------------------------------------------------------------

/** Aluminium step platform with folding legs, deck along x, crusted with whatever was mixed on it. */
export function stepPlatform(s: Stage, w = 0.92, d = 0.3, h = 0.5): THREE.Group {
  const p = new Parts(s), al = s.mats.surface('brushed', { color: '#b3b6b7', rough: 1.4 }), dk = s.mats.plain({ color: '#26282a', rough: 0.85 }), mud = s.mats.surface('plaster', { color: '#aaa499' }), r = rng(8)
  p.put(al, merge([box(w, 0.003, d, { bevel: 0 }), ...[-1, 1].flatMap((q) => [at(box(w, 0.045, 0.003, { bevel: 0 }), 0, -0.021, (q * d) / 2), at(box(0.003, 0.045, d, { bevel: 0 }), (q * w) / 2, -0.021, 0)]), ...Array.from({ length: 17 }, (_, i) => at(box(w - 0.01, 0.0028, 0.006, { bevel: 0.0008 }), 0, 0.0025, (i - 8) * (d / 18)))]), 0, h - 0.004, 0)
  for (const q of [-1, 1]) { for (const b of [-1, 1]) p.put(al, box(0.032, h - 0.03, 0.02, { bevel: 0.002, grain: 'y' }), q * (w / 2 - 0.05), (h - 0.03) / 2 + 0.012, b * (d / 2 - 0.018), 0, 0, q * 0.12).put(dk, box(0.042, 0.03, 0.03, { bevel: 0.004 }), q * (w / 2 - 0.02), 0.015, b * (d / 2 - 0.018)); for (const y of [0.17, 0.33]) p.put(al, box(0.03, 0.018, d - 0.04, { bevel: 0.002 }), q * (w / 2 - 0.02 - (y / h) * 0.055), y, 0) }
  for (let i = 0; i < 26; i++) { const k = 0.004 + 0.016 * r() ** 2; p.put(mud, splash(i % 5).scale(k * (1 + r()), 0.002, k), (r() - 0.5) * w * 0.9, h + 0.0004, (r() - 0.5) * d * 0.85, 0, r() * 6) } return p.group()
}
/** Pail of liquid membrane that is being rolled out of: printed wrap, colour dragged over the lip and run down the side */
export function membranePail(s: Stage, colour: string, seed = 2): THREE.Group {
  const g = new THREE.Group(), r = rng(seed * 9), n = field2(seed), H = 0.31, R = (y: number) => 0.122 + (0.018 * y) / H, tub = two(s, s.mats.plain({ color: '#dfddd3', rough: 0.45 })), wet = s.mats.plain({ color: colour, rough: 0.28 }), skin = s.mats.surface('plaster', { color: colour, rough: 0.6, normal: 0.4 })
  g.add(s.mesh(lathe([[0, 0.005], [0.114, 0.005], [0.118, 0], [R(0.02), 0.012], [R(0.23), 0.23], ...[0.245, 0.27].flatMap((y): V2[] => [[R(y), y - 0.004], [R(y) + 0.008, y - 0.001], [R(y) + 0.008, y + 0.002], [R(y), y + 0.005]]), [R(H) + 0.004, H - 0.012], [R(H) + 0.005, H], [R(H) - 0.002, H], [R(0.25) - 0.003, 0.25], [R(0) - 0.004, 0.01], [0, 0.01]], 60), tub))
  const lab = print(s, 'pail-membrane', 1500, 340, 0.5, (x, w, h) => { fill(x, '#f0efe9', 0, 0, w, h); for (const a of [0, w / 2]) { fill(x, '#1f5f66', a, 24, w / 2, 124); word(x, 'DRYSHELL', a + w / 4, 88, 98, { c: '#ffffff', align: 'center' }); word(x, 'WATERPROOFING & CRACK MEMBRANE', a + w / 4, 182, 34, { c: '#1f5f66', align: 'center' }); word(x, 'READY TO USE   ROLLER OR BRUSH   3.5 GAL (13.2 L)', a + w / 4, 222, 21, { c: '#33363a', align: 'center', bold: false }); for (let i = 0; i < 4; i++) word(x, ['Two coats, second at right angle to the first.', 'Let each coat dry until the color turns dark.', 'Flood test after 24 hours. Protect from traffic.', 'Keep from freezing. Clean tools with water.'][i], a + 60, 256 + i * 18, 15, { c: '#4a4d50', bold: false }); bars(x, a + 560, 246, 100, 60, 4) } fill(x, '#1f5f66', 0, h - 12, w, 12); const q = rng(5); for (let i = 0; i < 90; i++) { x.globalAlpha = 0.05 + 0.1 * q(); x.fillStyle = q() < 0.6 ? '#8a7d68' : '#ffffff'; x.beginPath(); x.ellipse(q() * w, q() * h, 4 + 60 * q(), 2 + 14 * q(), q() * 3, 0, 7); x.fill() } x.globalAlpha = 1 })
  g.add(s.mesh(at(new THREE.CylinderGeometry(R(0.222) + 0.0007, R(0.03) + 0.0007, 0.192, 64, 1, true), 0, 0.126, 0, 0, 0.7), lab))
  const lv = 0.2; g.add(s.mesh(sheet(span(0, 1, 60), span(0, 1, 10), (u, v) => { const a = -u * 6.2832, q = v * (R(lv) - 0.003), x = Math.cos(a) * q, z = Math.sin(a) * q; return [[x, lv + 0.004 * (n(x * 14, z * 14, 2) - 0.5) + 0.006 * ss(0.93, 1, v), z], [x, z]] }), two(s, wet)))
  // where the roller is wrung out the colour is over the lip and down the wrap
  const run = (l: number, q: number): Geo => { const b = lathe([[0, 0], [q * 1.1, -0.001], [q * 0.8, -l * 0.3], [q * 0.65, -l * 0.7], [q, -l * 0.92], [0, -l]].reverse() as V2[], 10); return b.scale(1, 1, 0.45) }, G: Geo[] = [], RR = R(H) + 0.004
  for (const [a0, len] of [[0.2, 1.3], [2.3, 0.6], [4.1, 0.9]]) G.push(tube(Array.from({ length: 16 }, (_, i): V3 => { const a = a0 + (len * i) / 15; return [Math.sin(a) * (RR - 0.002), H - 0.001 + 0.0016 * n(i * 0.9, a0, 2), Math.cos(a) * (RR - 0.002)] }), 0.0046, { seg: 40, radial: 8 }))
  for (let k = 0; k < 13; k++) { const a = [0.2, 2.3, 4.1][k % 3] + [1.3, 0.6, 0.9][k % 3] * r(), l = 0.04 + 0.2 * r() ** 1.4; G.push(at(run(l, 0.0026 + 0.003 * r()), Math.sin(a) * (RR + 0.0012), H - 0.004, Math.cos(a) * (RR + 0.0012), 0, a)) } g.add(s.mesh(merge(G), skin))
  g.add(s.mesh(tube(Array.from({ length: 13 }, (_, i): V3 => { const a = (i / 12) * Math.PI, e = 0.152; return [-Math.cos(a) * e, 0.282 - Math.sin(a) * 0.1, Math.sin(a) * e] }), 0.002, { seg: 48, radial: 8 }), s.mats.plain({ color: '#a9acae', rough: 0.35, metal: 0.9 })), s.mesh(merge([-1, 1].map((q) => at(cyl(0.012, 0.012, 0.014, 18, 'x', 0.002), q * 0.146, 0.282, 0))), tub)); return g
}
/** Mortar just mixed: used pail on a scrap of carton, the paddle left standing in it */
export function mixing(s: Stage, mud: string, seed = 1, level = 0.22): THREE.Group {
  const g = new THREE.Group(), c = cardScrap(s, 0.62, 0.5, seed), b = mudPail(s, { color: mud, level, seed: seed + 3 }), pd = scan(s, 'mixing-paddle', { tint: '#a9a49a', rough: 1.4 }) ?? paddle(s, mud); c.rotation.y = 0.3 * seed; b.position.set(0.03, 0.0048, -0.02); pd.position.set(-0.035, 0.05, 0.045); pd.rotation.set(-0.2, 0.7, -0.17); g.add(c, b, pd); return g
}
/** Fifty pounds of thinset, lying, cut open at one end, its powder round it */
export function mortarBag(s: Stage, seed = 1): THREE.Group {
  const g = new THREE.Group(), real = scan(s, 'bag-thinset', { rough: 1.15 })
  if (real) g.add(real); else { const m = print(s, 'bag-thinset', 1100, 760, 0.8, (x, w, h) => { fill(x, '#dedbd0', 0, 0, w, h); fill(x, '#27508c', 0, 0, w, 210); word(x, 'THINSET MORTAR', w / 2, 110, 104, { c: '#ffffff', align: 'center' }); word(x, 'LARGE FORMAT TILE   MODIFIED', w / 2, 290, 46, { align: 'center' }); word(x, '50 LB (22.7 KG)   GRAY', w / 2, 370, 46, { align: 'center' }) }); g.add(s.mesh(softBox(0.42, 0.13, 0.59, 0.05, 5), s.mats.plain({ color: '#d6d2c6', rough: 0.85 }), [0, 0.065, 0]), s.mesh(at(decal(0.36, 0.5), 0, 0.1312, 0, -P2), m)) }
  g.add(spatter(s, '#b9b4a9', [[0.05, 0.34, 0.16], [-0.1, 0.3, 0.1]], 90, seed + 4, { smears: 3 })); return g
}
/** Brass valve body of the tub filler, bolted to the floor weeks before its column: plate, two capped inlets, a plastic guard with a strip of tape. Tile is cut round it. */
export function fillerRough(s: Stage): THREE.Group {
  const p = new Parts(s), brass = s.mats.surface('brushed', { color: '#b8924f', rough: 1.2 }), steel = s.mats.surface('brushed', { color: '#a4a7a8', rough: 1.4 }), guard = s.mats.plain({ color: '#d9dad4', rough: 0.4 }), tape = s.mats.plain({ color: '#3d6fb2', rough: 0.8 })
  p.put(steel, box(0.15, 0.004, 0.11, { bevel: 0.0008 }), 0, 0.014, 0); for (const a of [-1, 1]) for (const b of [-1, 1]) p.put(steel, cyl(0.0052, 0.0058, 0.005, 6), a * 0.06, 0.018, b * 0.042)
  p.put(brass, softBox(0.086, 0.034, 0.05, 0.006, 3), 0, 0.033, 0).put(brass, merge([-1, 1].map((q) => at(cyl(0.0145, 0.0145, 0.03, 22, 'y', 0.002), q * 0.026, 0.062, 0)))).put(brass, merge([-1, 1].map((q) => at(cyl(0.017, 0.017, 0.012, 6, 'y', 0.001), q * 0.026, 0.066, 0))))
  // the guard: a cap of milky plastic over the inlets, held with painter's tape
  p.put(guard, lathe([[0.049, 0], [0.052, 0.0005], [0.0505, 0.052], [0.046, 0.06], [0, 0.061]], 48), 0, 0.05, 0).put(guard, merge(Array.from({ length: 10 }, (_, i) => at(box(0.0025, 0.042, 0.004, { bevel: 0.0006 }), Math.cos(i * 0.628) * 0.0515, 0.076, Math.sin(i * 0.628) * 0.0515, 0, -i * 0.628))))
  p.put(tape, box(0.13, 0.0006, 0.036, { bevel: 0 }), 0, 0.1115, 0.004, 0, 0.35); for (const q of [-1, 1]) p.put(tape, box(0.0006, 0.042, 0.036, { bevel: 0 }), q * 0.0535 * Math.cos(0.35), 0.0905, 0.004 - q * 0.0535 * Math.sin(0.35), 0, 0.35, q * 0.05); return p.group()
}
/** Weeks of work on a step ladder (kit/jobsite.ts, same height): compound and paint on rails and treads, dust in the grooves with the middle trodden clear, mud on the feet */
export function ladderGrime(s: Stage, h = 1.8, seed = 4): THREE.Group {
  const g = new THREE.Group(), r = rng(seed), F = (y: number) => 0.4 - (0.355 * y) / h, K = (y: number) => -0.42 + (0.365 * y) / h, W = (y: number) => 0.285 - (0.117 * y) / h, n = Math.round(h / 0.3), L: Geo[][] = [[], [], []], k = field2(seed)
  const spot = (m: number, q: number, long: number, p: V3, rot: V3) => L[m].push(at(at(splash(Math.floor(r() * 9)).scale(q * long, 0.0007 + 0.1 * q, q), 0, 0, 0, 0, r() * 3, 0), ...p, ...rot))
  for (let i = 0; i < 150; i++) { const m = r() < 0.55 ? 0 : r() < 0.7 ? 1 : 2, q = 0.0018 + 0.011 * r() ** 3.2, y = 0.08 + (h - 0.16) * r() ** 0.8, sd = r() < 0.5 ? -1 : 1, front = r() < 0.7, Z = front ? F : K; if (r() < 0.55) spot(m, q, 1 + 1.5 * r(), [sd * (W(y) + 0.0032), y, Z(y) + (r() - 0.5) * 0.062], [0, 0, -sd * P2]); else spot(m, Math.min(q, 0.009), 1 + r(), [sd * (W(y) - 0.006 - 0.012 * r()), y, F(y) + 0.0394], [P2 - 0.19, 0, 0]) }
  for (let i = 1; i < n; i++) {
    const y = i * (h / n), w = 2 * W(y) - 0.02; for (let j = 0; j < 9; j++) { const q = 0.002 + 0.012 * r() ** 2.4; if (r() < 0.5) spot(r() < 0.7 ? 0 : 1, Math.min(q, 0.011), 1.6 + 1.6 * r(), [(r() - 0.5) * w * 0.94, y - 0.012, F(y) + 0.0424], [P2, 0, 0]); else spot(r() < 0.6 ? 0 : 2, q, 1 + r(), [(r() - 0.5) * w * 0.94, y + 0.0039, F(y) + (r() - 0.5) * 0.06], [0, 0, 0]) }
    // dust: pale film, worn away where shoes stand
    const nx = 96, nz = 16, d = new Uint8Array(nx * nz * 4); for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) { const u = a / nx - 0.5, v = b / nz - 0.5, shoe = Math.max(Math.exp(-(((u - 0.17) / 0.13) ** 2)), Math.exp(-(((u + 0.2) / 0.12) ** 2))), o = (b * nx + a) * 4; d[o] = 214; d[o + 1] = 207; d[o + 2] = 193; d[o + 3] = 255 * Math.min(0.82, (0.3 + 0.75 * k(u * 9 + i * 7, v * 3, 3)) * (1 - 0.65 * shoe * (0.5 + k(u * 40, v * 9, 2)))) }
    const t = new THREE.DataTexture(d, nx, nz); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true
    const m = s.mats.copy(s.mats.plain({ color: '#ffffff', rough: 0.95 })); m.map = t; m.name = 'haze'; m.transparent = true; m.depthWrite = false; m.alphaTest = 0.004; g.add(flat(s.mesh(new THREE.PlaneGeometry(w, 0.08), m, [0, y + 0.0043, F(y)]))); (g.children[g.children.length - 1] as THREE.Mesh).rotation.x = -P2
  }
  ;['#dfdacd', '#f0eee8', '#8f8a7e'].forEach((c, i) => L[i].length && g.add(flat(s.mesh(merge(L[i]), s.mats.surface('plaster', { color: c })))))
  // rubber feet worn grey at the edges
  g.add(flat(s.mesh(merge([1, -1].flatMap((q) => [F(0.025), K(0.025)].map((z) => at(box(0.0375, 0.012, 0.0895, { bevel: 0.004 }), q * (W(0.025) - 0.012), 0.0062, z)))), s.mats.surface('plaster', { color: '#77736a' })))); return g
}

// ---- protection ---------------------------------------------------------------------------------------

/** Two flattened cartons and an offcut laid over the new tub, folded down over the rim, lapped, taped by hand. `y(x)`: height of the rim along the tub; half lengths A and B. Middle of the tub at the origin. */
export function tubCartons(s: Stage, A: number, B: number, y: (x: number) => number): THREE.Group {
  const g = new THREE.Group(), K = 720, LX = 1.02, LZ = 1.16, art = print(s, 'tub-board', Math.round(LX * K), Math.round(LZ * K), 0.86, (x, w, h) => {
    board(x, 0, 0, w, h, K, 6); x.globalAlpha = 0.85; for (const q of [0.335, 0.69]) { x.globalAlpha = 0.5; fill(x, '#7a5733', w * q - 2, 0, 4, h); x.globalAlpha = 0.35; fill(x, '#e6c99c', w * q + 2, 0, 3, h) } x.globalAlpha = 0.85
    word(x, 'VANITY 72', w * 0.36, h * 0.3, 88); word(x, 'OAK   DOUBLE BOWL', w * 0.36, h * 0.3 + 76, 34); arrows(x, w * 0.16, h * 0.34, 130); word(x, 'FRAGILE', w * 0.06, h * 0.68, 60); word(x, 'KEEP DRY', w * 0.72, h * 0.62, 44); fill(x, '#efeee9', w * 0.42, h * 0.56, 190, 116); bars(x, w * 0.42 + 14, h * 0.56 + 56, 150, 44, 3); word(x, 'VN-72  1 OF 2', w * 0.42 + 14, h * 0.56 + 28, 22, { c: '#161616' }); x.globalAlpha = 1; thin(x, 0, 0, w, h, 4)
    const q = rng(3); for (let i = 0; i < 40; i++) { x.globalAlpha = 0.05 + 0.1 * q(); x.fillStyle = q() < 0.5 ? '#d9d2c4' : '#6d5a40'; x.beginPath(); x.ellipse(q() * w, q() * h, 8 + 60 * q(), 5 + 30 * q(), q() * 3, 0, 7); x.fill() } x.globalAlpha = 1
  }), mat = two(s, art), edge = s.mats.plain({ color: '#c9a678', rough: 0.9 }), tape = two(s, s.mats.plain({ color: '#3f7fc0', rough: 0.7 }))
  const top = (x: number) => y(Math.max(-A, Math.min(A, x)))
  // one piece: flat across the opening, folded where it passes the widest part of the rim, hanging out loose at the round ends
  const piece = (x0: number, x1: number, z0: number, z1: number, lift: number, turn: number, seed: number, uv: V2, back = false) => {
    const n = field2(seed), fold = B + 0.004 + 0.006 * (seed % 2), c = Math.cos(turn), d = Math.sin(turn), xm = (x0 + x1) / 2
    const at0 = (u: number, v: number, off: number): V3 => { const X = xm + (u - xm) * c - v * d, Z0 = (u - xm) * d + v * c, sg = Math.sign(Z0) || 1, over = Math.abs(Z0) - fold, end = Math.max(0, Math.abs(X) - A - 0.004), wave = 0.004 * (n(X * 6, Z0 * 6, 3) - 0.5) + 0.0025 - 0.009 * ss(0.05, 0.4, A - Math.abs(X)) * (1 - (Math.min(Math.abs(Z0), fold) / fold) ** 2) * (0.6 + n(X * 3, 2, 1)), Y = top(X) + lift + wave - 0.5 * end * end - 0.25 * end; if (over <= 0) return [X, Y + off, Z0]; const t = Math.min(1.32, over / 0.012) * (0.86 + 0.22 * n(X * 2.5, seed, 2)), ee = Math.min(over, 0.012); return [X, Y - Math.sin(t) * (over - ee * 0.35) + off * Math.cos(t), sg * (fold + Math.cos(t) * over + ee * 0.3 + off * Math.sin(t))] }
    const us = span(x0, x1, 40), vs = [...span(z0, -fold - 0.02, 5), ...span(-fold - 0.012, -fold + 0.004, 4), ...span(-fold + 0.02, fold - 0.02, 24), ...span(fold - 0.004, fold + 0.012, 4), ...span(fold + 0.02, z1, 5)], T: (u: number, v: number) => V2 = (u, v) => { const p = uv[0] + (u - x0) / LX, q = 1 - uv[1] - (v + LZ / 2) / LZ; return back ? [1 - p, 1 - q] : [p, q] }
    g.add(s.mesh(merge([sheet(us, vs, (u, v) => [at0(u, v, 0.004), T(u, v)]), sheet(us, vs, (u, v) => [at0(u, v, 0), T(u, v)])]), mat))
    const E: Geo[] = []; for (const u of [x0, x1]) E.push(sheet(vs, [0, 0.004], (v, o) => [at0(u, v, o), [v, o]])); for (const v of [z0, z1]) E.push(sheet(us, [0, 0.004], (u, o) => [at0(u, v, o), [u, o]])); g.add(s.mesh(merge(E), two(s, edge))); return at0
  }
  const a = piece(-A - 0.05, -0.02, -0.53, 0.52, 0.0105, 0.012, 21, [0.02, 0]); piece(0.05, A + 0.06, -0.52, 0.545, 0.0115, -0.015, 34, [0.06, 0.01], true); const c = piece(-0.2, 0.27, -0.5, 0.5, 0.0175, 0.03, 45, [0.5, 0.02])
  // tape torn off by hand along the laps and down over the folds
  const strip = (on: (u: number, v: number, off: number) => V3, u: number, v0: number, v1: number, w: number, sk: number) => sheet(span(-w / 2, w / 2, 2), span(v0, v1, 40), (q, v) => { const p = on(u + q + sk * (v - v0), v, 0.0052); return [p, [q, v]] })
  g.add(s.mesh(merge([strip(c, -0.19, -0.49, 0.1, 0.048, 0.02), strip(c, -0.183, 0.06, 0.47, 0.048, -0.03), strip(c, 0.255, -0.46, 0.485, 0.048, 0.012), strip(a, -0.62, 0.3, 0.515, 0.048, 0.06)]), tape)); return g
}

// ---- metal edges, light ---------------------------------------------------------------------------------

/** Frame of flat bar cut at 45 degrees in the corners; outside size, width of the bar, depth. Centre at the origin, facing +z */
export function mitred(w: number, h: number, t: number, d: number): Geo {
  const bar = (L: number): Geo => extrude([[-L / 2 + 0.0002, 0], [L / 2 - 0.0002, 0], [L / 2 - t, -t], [-L / 2 + t, -t]], d, { bevel: 0.0005, grain: 'x' }); return merge([at(bar(w), 0, h / 2, 0), at(bar(w), 0, -h / 2, 0, 0, 0, Math.PI), at(bar(h), w / 2, 0, 0, 0, 0, -P2), at(bar(h), -w / 2, 0, 0, 0, 0, P2)])
}
/** Square edge profile along the bench: front lip, lip over the end, upright corner, and the little cube where the three meet. x0..x1 along the front, z1 the front, z0 the wall, y0 the foot of the upright, y1 the seat (faces of the boards under the tile) */
export function benchEdge(p: Parts, metal: LitMaterial, x0: number, x1: number, z0: number, z1: number, y0: number, y1: number) {
  const q = 0.0125, e = 0.0055, k = q / 2, g = { bevel: 0.0009 }; p.put(metal, box(x1 + e - k - x0, q, q, { ...g, grain: 'x' }), (x0 + x1 + e - k) / 2, y1 + e, z1 + e).put(metal, box(q, q, z1 + e - k - z0, { ...g, grain: 'z' }), x1 + e, y1 + e, (z0 + z1 + e - k) / 2).put(metal, box(q, y1 + e - k - y0, q, { ...g, grain: 'y' }), x1 + e, (y0 + y1 + e - k) / 2, z1 + e).put(metal, box(q, q, q, g), x1 + e, y1 + e, z1 + e)
}
/** Light channel let into the ceiling of a niche right behind its front edge, from side wall to side wall: aluminium trough open at the bottom, milky cover up inside it, so one sees the glow and not the tape. x0..x1 along the wall, y the ceiling, z the middle of the slot, w its width */
export function lightSlot(p: Parts, alu: LitMaterial, cover: LitMaterial, x0: number, x1: number, y: number, z: number, w = 0.016) {
  const L = x1 - x0, c = (x0 + x1) / 2; p.put(alu, box(L, 0.0125, 0.0014, { bevel: 0 }), c, y + 0.00625, z - w / 2).put(alu, box(L, 0.0125, 0.0014, { bevel: 0 }), c, y + 0.00625, z + w / 2).put(alu, box(L, 0.0014, w, { bevel: 0 }), c, y + 0.0132, z).put(cover, box(L - 0.001, 0.0016, w - 0.002, { bevel: 0 }), c, y + 0.0085, z)
}

// ---- finished room --------------------------------------------------------------------------------------

/** Bar of soap that has been used a few times */
export const soapBar = (): Geo => { const g = softBox(0.078, 0.022, 0.05, 0.0105, 5), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i) / 0.039, z = p.getZ(i) / 0.025; p.setY(i, p.getY(i) - (p.getY(i) > 0 ? 0.0026 * (1 - x * x) * (1 - z * z) : 0)) } g.computeVertexNormals(); return g }
/** Pump bottle with a printed label: scan, or a turned one in its place. `body`: amber or white */
export function soapBottle(s: Stage, body: 'amber' | 'white', k = 1): THREE.Object3D {
  const real = scan(s, `soap-bottle-${body}`, { size: k }); if (real) return real
  const g = new THREE.Group(), h = 0.135 * k, r = 0.034 * k, m = body === 'amber' ? s.mats.plain({ color: '#5f3214', rough: 0.1, clearcoat: 1 }) : s.mats.plain({ color: '#ece9e1', rough: 0.35 }), dk = s.mats.plain({ color: '#1a1918', rough: 0.45 })
  g.add(s.mesh(lathe([[0, 0], [r - 0.004, 0], [r, 0.004], [r, h * 0.76], [r * 0.88, h * 0.88], [r * 0.45, h * 0.96], [r * 0.42, h], [0, h]], 40), m), s.mesh(merge([at(cyl(r * 0.5, r * 0.5, 0.017, 28, 'y', 0.002), 0, h + 0.0085, 0), at(cyl(0.004, 0.004, 0.026, 12), 0, h + 0.028, 0), at(softBox(0.017, 0.011, 0.052, 0.0045, 3), 0, h + 0.044, 0.012)]), dk))
  const lab = print(s, 'soap-' + body, 300, 400, 0.6, (x, w, q) => { fill(x, '#efe9db', 0, 0, w, q); x.strokeStyle = '#3a342b'; x.lineWidth = 3; x.strokeRect(12, 12, w - 24, q - 24); word(x, body === 'amber' ? 'hand wash' : 'body lotion', w / 2, 120, 40, { align: 'center', serif: true, bold: false }); fill(x, '#3a342b', 90, 160, 120, 2); word(x, 'cedar + sea salt', w / 2, 200, 24, { align: 'center', serif: true, bold: false }); word(x, '16 fl oz  473 ml', w / 2, 350, 20, { align: 'center', bold: false }) })
  g.add(s.mesh(at(new THREE.CylinderGeometry(r + 0.0004, r + 0.0004, h * 0.52, 24, 1, true, -0.75, 1.5), 0, h * 0.4, 0), lab)); return g
}
/** Strips and corners cut from tiles, lying as they were put aside: x, z, length, width, turn. Every piece lies flat on y = 0; a sixth number lifts it onto the piece below. */
export function tileCuts(s: Stage, stone: LitMaterial, l: [number, number, number, number, number, number?][]): THREE.Mesh {
  return s.mesh(merge(l.map(([x, z, a, b, t, k], i) => at(box(a, TILE.t, b, { bevel: 0.0007, grain: 'x', uv: faceAt((i * 7 + 2) % 20) }), x, TILE.t / 2 + (k ?? 0) * (TILE.t + 0.0004), z, 0, t))), stone)
}
/** Rail cutter for large tile, long side along x: scan, or a plain one in its place */
export function railCutter(s: Stage): THREE.Object3D {
  const real = scan(s, 'tile-cutter', { rough: 1.25, tint: '#d3d0c8' }); if (real) return real
  const p = new Parts(s), al = s.mats.surface('brushed', { color: '#aeb2b4', rough: 1.3 }), blue = s.mats.plain({ color: '#2b4f86', rough: 0.55 }), dk = s.mats.plain({ color: '#1f2123', rough: 0.6 })
  p.put(blue, box(0.68, 0.018, 0.17, { bevel: 0.003 }), 0, 0.016, 0).put(dk, merge([-1, 1].flatMap((q) => [at(box(0.3, 0.009, 0.078, { bevel: 0.001 }), q * 0.155, 0.0295, 0.043), at(box(0.3, 0.009, 0.078, { bevel: 0.001 }), q * 0.155, 0.0295, -0.043)]))).put(al, box(0.6, 0.003, 0.006, { bevel: 0.001 }), 0, 0.034, 0)
  p.put(al, merge([-1, 1].flatMap((q) => [at(cyl(0.0085, 0.0085, 0.64, 18, 'x'), 0, 0.105, q * 0.021), at(box(0.03, 0.105, 0.085, { bevel: 0.004 }), q * 0.322, 0.07, 0)]))).put(blue, box(0.09, 0.04, 0.08, { bevel: 0.006 }), 0.1, 0.108, 0).put(al, cyl(0.007, 0.007, 0.25, 14), 0.155, 0.21, 0, 0, 0, -0.55).put(dk, cyl(0.014, 0.016, 0.11, 18, 'y', 0.004), 0.232, 0.305, 0, 0, 0, -0.55).put(al, merge([at(cyl(0.011, 0.011, 0.004, 20, 'z'), 0.09, 0.05, 0), at(box(0.014, 0.05, 0.012, { bevel: 0.002 }), 0.09, 0.076, 0)]))
  p.put(al, box(0.3, 0.012, 0.012, { bevel: 0.002 }), 0.1, 0.03, 0.17).put(al, merge([-1, 1].map((q) => at(box(0.012, 0.012, 0.1, { bevel: 0.002 }), 0.1 + q * 0.14, 0.03, 0.125)))); return p.group()
}
/** Knee pads thrown down side by side: scan, or hard shells on foam */
export function kneePads(s: Stage): THREE.Object3D {
  const real = scan(s, 'knee-pads', { rough: 1.3, tint: '#b9b0a6' }); if (real) return real
  const p = new Parts(s), dk = s.mats.plain({ color: '#26272a', rough: 0.9 }), shell = s.mats.plain({ color: '#6b231d', rough: 0.55 }); for (const q of [-1, 1]) { p.put(dk, softBox(0.17, 0.09, 0.2, 0.04, 5), q * 0.11, 0.05, q * 0.012, 0, q * 0.2).put(shell, softBox(0.12, 0.05, 0.14, 0.024, 5), q * 0.11, 0.09, q * 0.012 + 0.012, 0.15, q * 0.2); for (const z of [-0.06, 0.05]) p.put(dk, tube([[q * 0.03, 0.03, z], [q * 0.0, 0.015, z + 0.03], [q * 0.035, 0.004, z + 0.09], [q * 0.12, 0.004, z + 0.13]], 0.006, { seg: 20, radial: 6 })) } return p.group()
}
/** Roll of the fabric that goes into the corners before the membrane, its end pulled out */
export function seamFabric(s: Stage): THREE.Mesh { const g = lathe([[0.02, 0], [0.058, 0], [0.0585, 0.002], [0.0585, 0.125], [0.058, 0.127], [0.02, 0.127], [0.02, 0]], 48); return s.mesh(merge([g, at(sheet(span(0, 0.16, 12), [0, 0.127], (u, v) => [[u, v, 0.058 - 0.05 * (u / 0.16) ** 2 * 0.4], [u, v]]), 0, 0, 0)]), two(s, s.mats.surface('linen', { color: '#dfe5e2', scale: 0.5 }))) }
/** Water left on a sill: beads of different size, flat. x0..x1, z0..z1 on y = 0 */
export function beads(s: Stage, x0: number, x1: number, z0: number, z1: number, n: number, seed = 1): THREE.InstancedMesh {
  const r = rng(seed * 5 + 1); return s.field(new THREE.SphereGeometry(1, 14, 7, 0, Math.PI * 2, 0, P2), s.mats.glass({ tint: '#cfc8bd', opacity: 0.16, rough: 0.01 }), Array.from({ length: n }, (): FieldItem => { const k = 0.0014 + 0.0034 * r() ** 2; return { p: [x0 + (x1 - x0) * r(), 0.0001, z0 + (z1 - z0) * r()], r: [0, r() * 6.28, 0], s: [k * (1 + 0.7 * r()), k * 0.42, k] } }), { castShadow: false })
}
