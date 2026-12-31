import * as THREE from 'three'
import { at, box, cyl, extrude, lathe, merge, metricUV, pipe, rng, softBox, tube, type V3 } from './geo'
import { cushion, framedArt, Parts, soft, floorLamp, curtain } from './furniture'
import { Garden } from './foliage'
import { hasScan, scan } from './scans'
import { lerp, seg, smooth, type FieldItem, type PartTiming, type Stage } from '../engine/stage'
import type { LitMaterial } from '../engine/materials'
import * as yard from './deckyard'
import * as out from './outdoor'

/**
 * The yard a deck is built in: a lawn that is grass from close by and wears off where people work, what stands and hangs at the back wall of a
 * lived-in house, what lies about before anybody clears it, the fence and the neighbour, and the rooms one looks into through the glass.
 * World axes. The scene tells where the ground is worn; nothing here knows about the deck itself.
 */
type Geo = THREE.BufferGeometry
type Win = [number, number]
const TAU = Math.PI * 2, F = (n: number) => (n - 0.5) / 126
const from = (a: number, b?: number): PartTiming => ({ ...(a ? { in: [F(a), F(a)] as Win } : {}), ...(b ? { out: [F(b), F(b)] as Win } : {}) })
const set = <T extends THREE.Object3D>(s: Stage, o: T, p: V3, r: number | V3, t: PartTiming = {}, parent?: THREE.Object3D): T => { o.position.set(...p); if (typeof r === 'number') o.rotation.y = r; else o.rotation.set(...r); return s.add(o, t, parent) }
/** Smooth value noise, 0..1 */
const vn = (x: number, z: number, s = 0) => { const h = (a: number, b: number) => { const q = Math.sin(a * 127.1 + b * 311.7 + s * 7.13) * 43758.5453; return q - Math.floor(q) }, i = Math.floor(x), j = Math.floor(z), u = smooth(x - i), v = smooth(z - j); return lerp(lerp(h(i, j), h(i + 1, j), u), lerp(h(i, j + 1), h(i + 1, j + 1), u), v) }
const exteriorOf = (s: Stage) => s.group.parent?.children.find((o) => o.name === 'exterior')
/** Leaves of scanned plants are cut out of their picture, not faded */
const leafy = <T extends THREE.Object3D | null>(o: T): T => { o?.traverse((q) => { const l = (q as THREE.Mesh).material as LitMaterial | undefined; if (l?.map && l.transparent) { l.transparent = false; l.depthWrite = true; l.alphaTest = 0.4; l.side = THREE.DoubleSide; l.needsUpdate = true } }); return o }

// ---- lawn -------------------------------------------------------------------------------------------------

export interface Sward {
  /** Height of the lawn */ y: number
  /** How far inside bare ground a spot lies in picture n, in metres. Below 0 grass grows. */ worn: (x: number, z: number, n: number) => number
  /** How far inside a pile of scrap it lies */ under: (x: number, z: number, n: number) => number
  /** Built over or planted for good */ built: (x: number, z: number) => boolean
  /** Holes are dug here from picture a until b */ dug: { at: [number, number][]; a: number; b: number }[]
}
/** Where feet and wheels go: the way, how wide, how badly it has suffered, pictures */
const WAYS: [[number, number][], number, number, number, number][] = [
  [[[0.1, -7.2], [-0.7, -9], [-1.9, -11.2], [-3.5, -13.4], [-4.1, -16]], 0.2, 0.62, 0, 108],
  [[[8.8, -8.3], [6.9, -10.35], [3.3, -10.7], [0.2, -10.55], [-2.4, -10.5]], 0.34, 0.95, 44, 104], [[[9.4, -7.4], [7.9, -9.5], [6.4, -10.4]], 0.4, 1, 58, 104],
  [[[-2.4, -10.5], [-4.7, -9.6], [-5.6, -7.2], [-5.9, -5]], 0.32, 0.9, 77, 105], [[[1.2, -10.9], [3.1, -12.3], [4.4, -14.6]], 0.26, 0.75, 41, 100], [[[-0.6, -10.4], [-2.6, -12.4], [-5.8, -13.2]], 0.24, 0.7, 60, 104],
]
const way = (l: [number, number][], x: number, z: number) => { let d = 9; for (let i = 1; i < l.length; i++) { const [a, b] = l[i - 1], [c, e] = l[i], u = Math.max(0, Math.min(1, ((x - a) * (c - a) + (z - b) * (e - b)) / ((c - a) ** 2 + (e - b) ** 2))); d = Math.min(d, Math.hypot(x - lerp(a, c, u), z - lerp(b, e, u))) } return d }
const trodden = (x: number, z: number, n: number) => { let k = 0; for (const [l, w, s, a, b] of WAYS) if (n >= a && n < b) { const d = way(l, x + 0.35 * (vn(x * 1.1, z * 1.1, 5) - 0.5), z + 0.35 * (vn(x * 1.1, z * 1.1, 6) - 0.5)); if (d < w * 3) k = Math.max(k, s * Math.exp(-((d / w) ** 2))) } return k * (0.55 + 0.75 * vn(x * 2.6, z * 2.6, 7)) }
/** The pictures in which the ground changes */
const TURNS = [0, 38, 39, 41, 43, 44, 45, 46, 47, 48, 49, 54, 55, 57, 58, 60, 62, 77, 92, 96, 102, 104, 105, 108]

/**
 * The lawn within a dozen steps of the camera, over the thin one of the lot: many narrow blades in clumps of different height, clover and broad weeds
 * between them, dry patches, thin spots. Where earth is laid bare it runs out in single yellow tufts, and where people walk it lies flat.
 */
export function lawn(s: Stage, o: Sward, density: number) {
  thatch(s, o)
  const r = rng(219), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), S = new THREE.Vector3()
  interface Tuft { x: number; z: number; yaw: number; w: number; h: number; q: number; e: number; c: THREE.Color; at: number; on: 0 | 1 }
  const green = ['#6f8a3c', '#64813a', '#7d9145', '#8a8f4c', '#587539', '#978f52'].map((c) => new THREE.Color(c)), straw = new THREE.Color('#b7a266'), brown = new THREE.Color('#8f7746'), T: Tuft[] = [], n = Math.round(30000 * density), count = [0, 0]
  const X: Win = [-6.6, 9.7], Z: Win = [-17, -4.9]
  for (let i = 0; i < n * 1.35 && count[0] < n; i++) {
    const x = lerp(...X, r()), z = lerp(...Z, r()), yaw = r() * TAU, q = r(), e = r(), a = r(), b = r(), pick = r()
    if ((x > 6.85 && z > -5.05) || (x > 3.3 && x < 5.9 && z > -6.5) || (x < -0.3 && z > -6.1)) continue
    // tall and short, thick and thin go in patches; it was mown a week ago, and not with care
    const lush = vn(x * 0.7 + 3, z * 0.7, 11), clump = vn(x * 3.4, z * 3.4, 12), thin = vn(x * 1.5, z * 1.5, 13); if (thin < 0.27 && a > 0.3 + thin) continue
    const dry = smooth(seg(vn(x * 0.55, z * 0.55, 14) * 0.6 + vn(x * 2.2, z * 2.2, 15) * 0.4, 0.5, 0.78)), weed = vn(x * 0.9, z * 0.9, 16) > 0.62 && b < 0.055
    const c = green[Math.min(5, Math.floor(pick ** 1.3 * 4 + (1 - lush) * 2.4))].clone().lerp(straw, dry * 0.55 * a + (b > 0.93 ? 0.6 : 0)).multiplyScalar(weed ? 1.15 : (0.8 + 0.4 * r()) * lerp(0.9, 1.1, lush))
    T.push({ x, z, yaw, q, e, c, on: weed ? 1 : 0, at: count[weed ? 1 : 0]++, w: weed ? 0.13 + 0.1 * a : lerp(0.11, 0.18, a), h: weed ? 0.05 + 0.03 * b : (0.034 + 0.042 * a + 0.036 * clump ** 2) * lerp(0.8, 1.22, lush) * (b > 0.965 ? 1.7 : 1) })
  }
  const f: THREE.InstancedMesh[] = []
  for (const kind of [0, 1] as const) { const field = blades(s, kind ? 'small' : 'blade', T.filter((t) => t.on === kind).map((t) => ({ p: [t.x, o.y, t.z] as V3, r: [0, t.yaw, 0] as V3, s: [t.w, t.h, t.w] as V3, color: t.c })), kind ? 'near-weeds' : 'near-blades'); if (field) f[kind] = field }
  let was = -1; const C = new THREE.Color()
  s.tween((p) => {
    const m = TURNS.findLast((q) => !q || p >= F(q))!; if (m === was) return; was = m
    for (const t of T) {
      let k = 1, dead = 0, tilt = 0.05
      if (m >= 96 && o.built(t.x, t.z)) k = 0
      else if (m < 108) {
        let d = o.worn(t.x, t.z, m); if (d > -1.2 && d < 0.8) d += 0.3 * (vn(t.x * 4.3, t.z * 4.3, 21) - 0.5) + 0.24 * (vn(t.x * 13, t.z * 13, 22) - 0.5)
        // a few tufts hold out in the trodden earth; along its edge the grass is thin, short and yellow
        if (d > 0) { k = d < 0.55 && t.q > 0.52 + 0.85 * d ? 0.62 - 0.6 * d : 0; dead = 0.75; tilt = 0.4 } else if (d > -0.75) { const u = 1 + d / 0.75; k = t.q < 0.42 * u * u ? 0 : 1 - 0.55 * u * (0.5 + 0.5 * t.e); dead = 0.8 * u * u; tilt = 0.05 + 0.25 * u }
        if (k) { const w = trodden(t.x, t.z, m); if (w > 0.06) { k *= 1 - 0.78 * Math.min(1, w); if (t.q < 0.4 * w) k = 0; dead = Math.max(dead, Math.min(0.85, 0.75 * w)); tilt = Math.max(tilt, 0.35 * w) } }
        if (k > 0.2 && m >= 38 && m < 55) { const u = o.under(t.x, t.z, m); if (u > -0.12) { k = Math.max(0.14, k * lerp(0.7, 0.22, smooth(seg(u, -0.12, 0.2)))); tilt = 0.2 } }
      }
      const F0 = f[t.on]; if (!F0) continue
      if (!k) { M.makeScale(0, 0, 0); M.setPosition(t.x, o.y - 1, t.z) } else M.compose(P.set(t.x, o.y + (t.on ? 0.022 : -0.004), t.z), Q.setFromEuler(E.set(tilt * (t.e - 0.5), t.yaw, tilt * (t.q - 0.5))), S.set(t.w * (k < 0.6 && !t.on ? 0.8 : 1), t.h * k, t.w * (k < 0.6 && !t.on ? 0.8 : 1)))
      F0.setMatrixAt(t.at, M); F0.setColorAt(t.at, C.copy(t.c).lerp(t.e > 0.7 ? brown : straw, dead * (0.45 + 0.55 * t.e)))
    }
    for (const q of f) if (q) { q.instanceMatrix.needsUpdate = true; if (q.instanceColor) q.instanceColor.needsUpdate = true }
  })
  edges(s, o)
}
/** A field of the garden's own blades or small leaves that can be changed later. The path tracer grows real ones in their places. */
function blades(s: Stage, kind: 'blade' | 'small', items: FieldItem[], name: string): THREE.InstancedMesh | null {
  if (!items.length) return null; const g = new Garden(s, 1); g.raw(kind, items); const had = new Set(s.group.children); g.plant()
  const f = s.group.children.find((o) => !had.has(o) && o.name === 'foliage-' + kind) as THREE.InstancedMesh | undefined; if (f) f.name = name; return f ?? null
}

/** What shows between the blades: dead stalks, moss and earth. It dips under the turf of the lot at its ragged rim. */
function thatch(s: Stage, o: Sward) {
  const x0 = -9.5, x1 = 10.6, z0 = -18.6, z1 = -4.85, st = 0.24, nx = Math.round((x1 - x0) / st), nz = Math.round((z1 - z0) / st), m = s.mats.surface('thatch', { vertexColors: true }), P: number[] = [], K: number[] = []
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const x = x0 + i * st, z = z0 + j * st, rim = Math.min(x - x0, x1 - x, z - z0) - 1.1 * vn(x * 1.3, z * 1.3, 31), v = 0.74 + 0.5 * vn(x * 0.8, z * 0.8, 32) * vn(x * 2.7, z * 2.7, 33) + 0.12 * vn(x * 7, z * 7, 34), g = smooth(seg(vn(x * 0.6, z * 0.6, 35), 0.35, 0.75))
    P.push(x, rim < 0.24 ? -0.02 : 0.0026 + 0.0016 * vn(x * 5, z * 5, 36), z); K.push(v * lerp(1.04, 0.92, g), v * lerp(0.96, 1.05, g), v * lerp(0.94, 0.88, g))
  }
  const cut = (dug: [number, number][]) => { const I: number[] = []; for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const x = x0 + (i + 0.5) * st, z = z0 + (j + 0.5) * st; if ((x > 6.95 && z > -5.1) || (x > 3.35 && x < 5.85 && z > -6.45) || dug.some(([a, b]) => Math.hypot(x - a, z - b) < 0.48)) continue; const a = j * (nx + 1) + i, b = a + nx + 1; I.push(a, b, a + 1, a + 1, b, b + 1) } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(K, 3)); g.setIndex(I); g.computeVertexNormals(); return metricUV(g) }
  const always = o.dug.filter((q) => !q.a).flatMap((q) => q.at), whole = cut(always), later = o.dug.filter((q) => q.a).map((q) => ({ ...q, g: cut([...always, ...q.at]) })), mesh = s.mesh(whole, m); mesh.position.y = o.y; mesh.castShadow = false; s.group.add(mesh)
  s.tween((p) => { const g = later.find((q) => p >= F(q.a) && p < F(q.b))?.g ?? whole; if (mesh.geometry !== g) mesh.geometry = g })
}

/** Where the turf is torn: loose sods with their earth, roots hanging out, dry stalks */
function edges(s: Stage, o: Sward) {
  const spans: [number, number][] = [[41, 44], [44, 48], [48, 54], [54, 57], [57, 58], [58, 77], [77, 96], [96, 102]], sod = yard.clod(31, 2), earth = s.mats.surface('soil', { cA: '#8d775b', cB: '#705a41', cC: '#87725a' })
  const tan = ['#a08a63', '#8a7350', '#6f583c', '#b59f76'], root = merge([tube([[-0.5, 0, 0], [-0.2, 0.03, 0.09], [0.12, 0.012, -0.06], [0.5, 0.004, 0.05]], 0.011, { seg: 7, radial: 3 }), tube([[-0.05, 0.015, 0], [0.12, 0.02, 0.14], [0.2, 0.004, 0.3]], 0.007, { seg: 4, radial: 3 }), tube([[-0.25, 0.02, 0.05], [-0.3, 0.012, -0.12], [-0.42, 0.004, -0.25]], 0.006, { seg: 4, radial: 3 })])
  for (const [a, b] of spans) {
    const r = rng(500 + (a < 57 ? 44 : 58)), lump: FieldItem[] = [], strand: FieldItem[] = [], onTop: V3[] = []
    for (let t = 0; t < 5200; t++) {
      const x = lerp(-5, 8.7, r()), z = lerp(-10.2, -4.95, r()), u = r(), v = r(), q = r(), d = o.worn(x, z, a) + 0.16 * (vn(x * 4.3, z * 4.3, 21) - 0.5); if (d < -0.25 || d > 0.3 || o.built(x, z) && a >= 96 || (x > 3.2 && x < 6 && z > -6.6)) continue
      if (u < 0.1 && d > -0.08) { const c = 0.022 + 0.05 * v ** 1.8; lump.push({ p: [x, o.y + 0.012 + c * 0.22, z], r: [(q - 0.5) * 0.7, q * TAU, (v - 0.5) * 0.7], s: [c * 1.3, c * 0.62, c], color: ['#ffffff', '#d9cbb8', '#b9a78e'][Math.floor(q * 3)] }); if (c > 0.034) onTop.push([x, o.y + 0.012 + c * 0.6, z]) }
      else if (u < 0.5) { const l = 0.05 + 0.13 * v ** 2; strand.push({ p: [x, o.y + 0.012 + 0.012 * Math.max(0, d), z], r: [0, q * TAU, 0], s: [l, l * 0.7, l], color: tan[Math.floor(v * 7) % 4] }) }
    }
    if (lump.length) s.field(sod, earth, lump, from(a, b)); if (strand.length) s.field(metricUV(root.clone()), s.mats.plain({ color: '#ffffff', rough: 0.95 }), strand, from(a, b)).castShadow = false
    if (onTop.length) yard.tufts(s, onTop.length * 9, 40 + a, (q) => { const p = onTop[Math.floor(q() * onTop.length)]; return [p[0] + (q() - 0.5) * 0.045, p[1] - 0.012, p[2] + (q() - 0.5) * 0.045] }, 0.05, from(a, b))
  }
}

// ---- plants -------------------------------------------------------------------------------------------------

/** Take plants of the lot away for good: every leaf, limb and core within `r` of a spot. The scene that shows the garden from the back puts others there. */
export function clearAway(s: Stage, spots: { x: number; z: number; r: number; y?: Win }[]) {
  let done = false; const hit = (x: number, y: number, z: number) => spots.some((q) => Math.hypot(x - q.x, z - q.z) < q.r && (!q.y || (y > q.y[0] && y < q.y[1])))
  s.tween(() => {
    if (done) return; const lot = exteriorOf(s); if (!lot) return; done = true
    lot.traverse((o) => {
      const f = o as THREE.InstancedMesh, m = o as THREE.Mesh; if (!m.isMesh) return
      if (f.isInstancedMesh) { if (!/^foliage-(broad|small|floret)$/.test(f.name)) return; const A = f.instanceMatrix.array; for (let i = 0; i < f.count; i++) if (hit(A[i * 16 + 12], A[i * 16 + 13], A[i * 16 + 14])) for (let e = 0; e < 12; e++) A[i * 16 + e] = 0; f.instanceMatrix.needsUpdate = true; return }
      const name = (m.material as THREE.Material).name; if (name !== 'bark' && name !== 'plain') return
      const g = (m.userData.whole as Geo | undefined) ?? m.geometry, V = g.attributes.position, I = g.index, n = I ? I.count : V.count, keep: number[] = [], id = (i: number) => (I ? I.getX(i) : i)
      for (let i = 0; i < n; i += 3) { const t = [id(i), id(i + 1), id(i + 2)]; if (!t.every((v) => hit(V.getX(v), V.getY(v), V.getZ(v)))) keep.push(...t) }
      if (keep.length === n) return; const cut = new THREE.BufferGeometry(); for (const k in g.attributes) cut.setAttribute(k, g.attributes[k]); cut.setIndex(keep); cut.boundingSphere = g.boundingSphere; cut.boundingBox = g.boundingBox; m.userData.whole = m.geometry = cut
    })
  })
}

/** Shrubs along the foundation that nobody has clipped alike, and a neighbour's tree with an open crown. Only where the scans are at hand: else the lot keeps its own. */
export function shrubs(s: Stage, ground: (x: number, z: number) => number) {
  if (hasScan('tree-elm-light')) { clearAway(s, [{ x: 27, z: 10, r: 6.6 }]); const o = leafy(scan(s, 'tree-elm-light', { size: [1.02, 1.16, 1.02] }))!; set(s, o, [24.9, ground(24.9, 11.8) - 0.12, 11.8], 2.2) }
  if (hasScan('shrub-loose') && hasScan('shrub-round')) {
    clearAway(s, [-4.6, -3.3, -2, -0.9].map((x) => ({ x, z: -5.45, r: 0.66, y: [-2.95, -1.4] as Win })))
    for (const [name, x, z, k, ry] of [['shrub-loose', -3.2, -5.52, [0.86, 0.8, 0.8], 0.7], ['shrub-round', -4.35, -5.5, [0.74, 0.86, 0.72], 2.1], ['shrub-loose', -5.5, -5.5, [0.95, 1.02, 0.8], 3.9]] as [string, number, number, V3, number][]) set(s, leafy(scan(s, name, { size: k }))!, [x, -2.79, z], ry)
  }
  // last autumn's leaves have never been raked out of the bed, and some lie about on the grass
  yard.leaves(s, 150, 61, (r) => { const x = lerp(-6.6, -0.5, r()), z = -4.86 - 1.1 * r() ** 1.6; return [x, -2.765, z] })
  yard.leaves(s, 420, 62, (r) => { const x = lerp(-6, 10, r()), z = lerp(-16.5, -5.2, r()); return vn(x * 0.8, z * 0.8, 41) < 0.42 || (x > 0.4 && x < 7.4 && z > -9.6) || (x < 0.5 && z > -6.1) || (x < 0.6 && x > -3 && z > -10) ? null : [x, -2.8 + 0.022 + 0.03 * r(), z] }, from(0, 104))
}

// ---- along the border --------------------------------------------------------------------------------------------

/** Side fence between the two lots, one bought panel after the other following the slope; it has stood there for years. x, first and last z */
export function borderFence(s: Stage, x: number, z0: number, z1: number, ground: (x: number, z: number) => number) {
  const n = Math.round((z1 - z0) / 2.5), wood = s.mats.surface('cedar', { cA: '#8f8a80', cB: '#6e6960', color: '#c9c4ba' }), posts: Geo[] = [], r = rng(33), plain: Geo[] = []
  for (let i = 0; i <= n; i++) { const z = z0 + i * 2.5, y = ground(x, z), a = (r() - 0.5) * 0.05, b = (r() - 0.5) * 0.06; posts.push(at(box(0.09, 2.1, 0.09, { bevel: 0.004, grain: 'y' }), 0, 0.85, 0).applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(a, r() * 0.1, b)).setPosition(x, y, z))) }
  for (let i = 0; i < n; i++) {
    const z = z0 + (i + 0.5) * 2.5, y = Math.max(ground(x, z - 1.2), ground(x, z + 1.2)) - 0.04, o = scan(s, i === 3 ? 'fence-panel-stained' : 'fence-panel-grey', { tint: ['#ffffff', '#e2ddd3', '#f3efe6', '#cfc9bf'][i % 4] })
    // the frost has lifted one of them, another leans out toward the neighbour
    const tip: V3 = [0, i % 2 ? -Math.PI / 2 : Math.PI / 2, 0], lean = [0.012, -0.02, 0.075, 0.01, -0.035, 0.02][i % 6], skew = [0.006, -0.01, 0.022, -0.028, 0.012, 0.004][i % 6]
    if (o) { const g = new THREE.Group(); g.add(o); o.rotation.set(...tip); set(s, g, [x, y, z], [skew, 0, lean]) } else for (let k = 0; k < 17; k++) plain.push(at(box(0.018, 1.76 + 0.03 * r(), 0.136, { bevel: 0.002, grain: 'y', uv: [r() * 2, r()] }), x + (k % 2 ? 0.03 : -0.03), y + 0.93, z - 1.16 + k * 0.145, 0, 0, lean + (r() - 0.5) * 0.02))
  }
  s.add(s.mesh(merge([...posts, ...plain]), wood))
}

/** What tells the neighbour's house from a model of one: a louvre in the gable, a window unit, the meter, bins. `base` places the house, `w` is half its width */
export function neighbourLife(s: Stage, base: THREE.Matrix4, w: number, ground: (x: number, z: number) => number) {
  const g = new THREE.Group(), m = s.mats, white = m.plain({ color: '#e4e2da', rough: 0.6 }), grey = m.plain({ color: '#8d918f', rough: 0.55, metal: 0.4 }), beige = m.plain({ color: '#c9c2ae', rough: 0.6 }), dark = m.plain({ color: '#23262a', rough: 0.8 }); g.applyMatrix4(base); s.group.add(g)
  const wall = new THREE.Group(); wall.position.x = -w; wall.rotation.y = -Math.PI / 2; g.add(wall) // its z looks out, x runs along the gable
  wall.add(s.mesh(at(box(0.5, 0.72, 0.03, { bevel: 0 }), 0, 6.75, 0.02), dark), s.mesh(merge([...[-0.3, 0.3].map((x) => at(box(0.09, 0.9, 0.06, { bevel: 0.003 }), x, 6.75, 0.035)), ...[6.3, 7.2].map((y) => at(box(0.69, 0.09, 0.06, { bevel: 0.003 }), 0, y, 0.035)), ...Array.from({ length: 9 }, (_, i) => at(box(0.52, 0.075, 0.008, { bevel: 0 }), 0, 6.4 + i * 0.087, 0.035, 0.7))]), white))
  // window unit in one bedroom, propped on a stick, rust running down below it
  wall.add(s.mesh(merge([at(box(0.56, 0.38, 0.46, { bevel: 0.012 }), 1.9, 3.83, 0.16), ...Array.from({ length: 7 }, (_, i) => at(box(0.5, 0.012, 0.02, { bevel: 0 }), 1.9, 3.7 + i * 0.04, 0.395))]), beige), s.mesh(merge([-1, 1].map((q) => at(box(0.17, 0.36, 0.02, { bevel: 0 }), 1.9 + q * 0.36, 3.83, 0.03))), white))
  wall.add(s.mesh(merge([at(box(0.3, 0.46, 0.13, { bevel: 0.006 }), -3.2, 0.95, 0.07), at(cyl(0.085, 0.085, 0.09, 20, 'z'), -3.2, 1.02, 0.17), at(cyl(0.032, 0.032, 2.6, 12), -3.2, 2.45, 0.06), at(cyl(0.032, 0.032, 1.4, 12), -3.2, 0.05, 0.06)]), grey))
  for (const [name, z, q] of [['trash-cart', -2.7, 1.5], ['recycle-cart', -1.9, 1.75]] as const) { const v = new THREE.Vector3(-w - 0.55, 0, z).applyMatrix4(base), o = scan(s, name); if (o) set(s, o, [v.x, ground(v.x, v.z), v.z], -q) }
}

// ---- at the back wall ----------------------------------------------------------------------------------------------

/** Everything a house wears on its back: `z` the face of the siding, `g` the lawn below it. The same before and after. */
export function wallGear(s: Stage, z: number, g: number) {
  const m = s.mats, white = m.plain({ color: '#e3e0d5', rough: 0.6 }), dull = m.plain({ color: '#c9c6bb', rough: 0.7 }), dark = m.plain({ color: '#1d1f20', rough: 0.8 }), grey = m.plain({ color: '#8b8f8e', rough: 0.5, metal: 0.45 }), foam = m.plain({ color: '#1c1c1d', rough: 0.95 }), copper = m.plain({ color: '#7d4b32', rough: 0.55, metal: 0.8 }), pvc = m.plain({ color: '#8f9392', rough: 0.6 })
  /** On the wall at x and y above the main floor, looking into the yard */
  const hang = (x: number, y: number, p: Parts, t: PartTiming = {}) => set(s, p.group(s), [x, y, z], Math.PI, t)
  // condenser on a pad that has sunk to one side; the cut-off box and the pipes go to the wall behind it
  const pad = s.mesh(at(box(0.98, 0.09, 0.98, { bevel: 0.012 }), 0, 0.035, 0), m.surface('concrete', { k: [0.15, 0.08, 0, 0], color: '#c9c4b8' })), X = -1.36; set(s, pad, [X, g, z - 0.72], [0.012, 0.02, -0.014])
  const old = scan(s, 'ac-condenser-old'); set(s, old ?? condenser(s), [X, g + 0.078, z - (old ? 0.606 : 0.7)], [0.012, Math.PI + (old ? 0 : 0.02), -0.014])
  // the scanned one brings its own box and pipes, the other one gets them here
  if (!old) hang(X + 0.24, g + 1.34, new Parts().add(grey, at(box(0.17, 0.27, 0.085, { bevel: 0.006 }), 0, 0, 0.05), at(box(0.186, 0.012, 0.1, { bevel: 0.002 }), 0, 0.141, 0.055), at(box(0.15, 0.2, 0.006, { bevel: 0.002 }), 0, -0.01, 0.095)).add(dark, at(cyl(0.007, 0.007, 0.02, 10, 'z'), 0, -0.095, 0.1)).add(pvc, at(cyl(0.017, 0.017, 0.03, 12), 0.04, -0.145, 0.05)))
  if (!old) s.add(s.mesh(tube([[X + 0.2, g + 1.19, z - 0.05], [X + 0.19, g + 0.86, z - 0.07], [X + 0.12, g + 0.6, z - 0.2], [X + 0.1, g + 0.55, z - 0.32]], 0.0125, { seg: 18, radial: 9 }), pvc))
  if (!old) s.add(s.mesh(merge([tube([[X - 0.16, g + 0.52, z - 0.32], [X - 0.17, g + 0.42, z - 0.2], [X - 0.19, g + 0.4, z - 0.09], [X - 0.19, g + 0.44, z + 0.01]], 0.021, { seg: 16, radial: 10 })]), foam)); if (!old) s.add(s.mesh(tube([[X - 0.12, g + 0.5, z - 0.32], [X - 0.125, g + 0.37, z - 0.19], [X - 0.14, g + 0.36, z - 0.08], [X - 0.15, g + 0.4, z + 0.01]], 0.0055, { seg: 16, radial: 7 }), copper))
  if (!old) hang(X - 0.175, g + 0.43, new Parts().add(dull, at(cyl(0.052, 0.058, 0.014, 20, 'z', 0.003), 0, 0, 0.012)))
  // hose bib a foot above the ground with the garden hose still on it
  const hose = scan(s, 'hose-faucet'); if (hose) { set(s, hose, [-0.42, g + 0.012, z - 0.268], Math.PI); s.add(s.mesh(at(cyl(0.011, 0.011, 0.05, 12, 'z'), -0.145, g + 0.262, z - 0.02), m.plain({ color: '#9a7a43', rough: 0.45, metal: 0.8 }))) }
  else { s.add(s.mesh(merge(Array.from({ length: 5 }, (_, i) => at(new THREE.TorusGeometry(0.24 - (i % 2) * 0.012, 0.009, 8, 44), -0.42 + 0.01 * Math.sin(i * 2), g + 0.02 + i * 0.016, z - 0.33, Math.PI / 2 + 0.03 * Math.sin(i))).concat(tube([[-0.3, g + 0.09, z - 0.12], [-0.42, g + 0.2, z - 0.1], [-0.42, g + 0.33, z - 0.11]], 0.009, { seg: 12, radial: 8 }))), m.plain({ color: '#4f7046', rough: 0.6 }))); hang(-0.42, g + 0.36, new Parts().add(m.plain({ color: '#9a7a43', rough: 0.45, metal: 0.8 }), at(cyl(0.011, 0.011, 0.09, 12, 'z'), 0, 0, 0.045), at(cyl(0.024, 0.024, 0.008, 14, 'z'), 0, 0, 0.012), at(cyl(0.013, 0.013, 0.05, 12), 0, -0.012, 0.09), at(cyl(0.022, 0.022, 0.008, 9), 0, 0.034, 0.075))) }
  // gas meter beside the low window
  const gas = scan(s, 'gas-meter', { tint: '#c9ccca' }); if (gas) { set(s, gas, [-2.18, g + 0.01, z - 0.2], Math.PI); s.add(s.mesh(pipe([[-2.36, g + 0.93, z - 0.2], [-2.4, g + 0.93, z - 0.12], [-2.4, g + 0.93, z + 0.01]], 0.017, 0.03), grey)) }
  // dryer vent low on the wall, lint caught under its flaps; the range hood blows out further up, the bath fan under the eaves
  const vent = (w: number, dirt: boolean) => { const p = new Parts().add(white, at(box(w + 0.06, w + 0.06, 0.022, { bevel: 0.004 }), 0, 0, 0.012), ...[-1, 1].map((q) => at(box(0.012, w, 0.05, { bevel: 0.002 }), q * (w / 2 - 0.006), 0, 0.045)), at(box(w, 0.014, 0.062, { bevel: 0.003 }), 0, w / 2 - 0.007, 0.05)).add(dark, at(box(w - 0.03, w - 0.03, 0.004, { bevel: 0 }), 0, 0, 0.026)); for (let i = 0; i < 3; i++) p.add(dull, at(box(w - 0.03, w / 3 + 0.004, 0.0035, { bevel: 0.001 }), 0, (1 - i) * (w / 3 - 0.004) - 0.006, 0.048, -0.2 - 0.1 * (i === 1 ? 1.6 : 0.2 * i))); if (dirt) p.add(m.plain({ color: '#8f8d88', rough: 1 }), at(softBox(w * 0.7, 0.012, 0.02, 0.004), 0.01, -w / 2 + 0.012, 0.062), at(softBox(w * 0.3, 0.014, 0.012, 0.004), -0.03, 0.016, 0.066)); return p }
  hang(1.72, -1.42, vent(0.15, true)); hang(2.3, 4.55, vent(0.13, false))
  const hood = extrude([[0, 0], [0.13, 0], [0.13, 0.035], [0.03, 0.24], [0, 0.24]], 0.3, { bevel: 0.002 }).rotateY(-Math.PI / 2); hang(0.05, 2.18, new Parts().add(m.plain({ color: '#b9b7ae', rough: 0.55, metal: 0.35 }), at(hood, 0, -0.02, 0.012), at(box(0.36, 0.33, 0.012, { bevel: 0.002 }), 0, 0.1, 0.008)).add(dark, at(box(0.26, 0.006, 0.1, { bevel: 0 }), 0, -0.022, 0.07)))
  // flood light with two lamps and an eye, wired by somebody long ago
  { const p = new Parts().add(dull, at(cyl(0.058, 0.062, 0.03, 24, 'z', 0.004), 0, 0, 0.018), at(softBox(0.066, 0.075, 0.06, 0.012), 0, -0.075, 0.06)).add(dark, at(new THREE.SphereGeometry(0.024, 16, 12), 0, -0.088, 0.085)); for (const q of [-1, 1]) { const lamp = lathe([[0, 0], [0.018, 0], [0.024, 0.02], [0.03, 0.05], [0.058, 0.1], [0.06, 0.112], [0.054, 0.113]], 24), glass = lathe([[0, 0.119], [0.03, 0.116], [0.056, 0.108]].reverse() as [number, number][], 24), P = (o: Geo) => o.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(2.15, 0, 0)).premultiply(new THREE.Matrix4().makeRotationY(q * 0.55)).setPosition(q * 0.075, 0.03, 0.055)); p.add(dull, P(lamp), tube([[0, 0, 0.03], [q * 0.05, 0.02, 0.05], [q * 0.075, 0.03, 0.055]], 0.011, { seg: 6, radial: 8 })).add(m.plain({ color: '#e9ecec', rough: 0.12 }), P(glass)) } hang(1.2, 2.62, p) }
}
function condenser(s: Stage): THREE.Object3D { const m = s.mats, p = new Parts().add(m.plain({ color: '#8f918a', rough: 0.6 }), at(softBox(0.72, 0.06, 0.72, 0.02), 0, 0.82, 0), at(softBox(0.72, 0.05, 0.72, 0.02), 0, 0.03, 0), ...[-1, 1].flatMap((a) => [-1, 1].map((b) => at(box(0.05, 0.78, 0.05, { bevel: 0.01 }), a * 0.33, 0.42, b * 0.33)))).add(m.plain({ color: '#2a2c2b', rough: 0.9 }), at(box(0.64, 0.74, 0.64), 0, 0.42, 0)); for (let i = 0; i < 24; i++) p.add(m.plain({ color: '#83857e', rough: 0.6 }), at(box(0.7, 0.008, 0.7, { bevel: 0 }), 0, 0.08 + i * 0.03, 0)); return p.group(s) }
/** Weatherproof outlet with an in-use cover on a block, back at z = 0 */
export function deckOutlet(s: Stage): THREE.Group {
  const m = s.mats, p = new Parts().add(m.plain({ color: '#efeee9', rough: 0.45 }), at(box(0.135, 0.195, 0.024, { bevel: 0.004 }), 0, 0, 0.012), at(box(0.108, 0.168, 0.012, { bevel: 0.003 }), 0, 0, 0.028)).add(m.plain({ color: '#d5d7d5', rough: 0.35 }), at(softBox(0.082, 0.142, 0.022, 0.006), 0, 0, 0.044), at(softBox(0.078, 0.136, 0.062, 0.012), 0, 0, 0.078)).add(m.plain({ color: '#a9adab', rough: 0.4 }), at(box(0.05, 0.004, 0.03, { bevel: 0.001 }), 0, -0.07, 0.085), at(cyl(0.0035, 0.0035, 0.09, 8), -0.041, 0, 0.052), at(box(0.018, 0.024, 0.006, { bevel: 0.002 }), 0.036, 0, 0.108))
  return p.group(s)
}
/** Lever sets on both leaves of the patio door, outside: long plates, a key in one of them. x of the two stiles, z their face */
export function doorSet(s: Stage, xs: [number, number], y: number, z: number) {
  const nickel = s.mats.plain({ color: '#77736b', rough: 0.35, metal: 0.85 }), p = new Parts()
  xs.forEach((x, i) => { const q = i ? 1 : -1, u = -x; p.add(nickel, at(softBox(0.046, 0.25, 0.009, 0.004), u, y, 0.0045), at(cyl(0.013, 0.015, 0.04, 16, 'z'), u, y + 0.03, 0.022), at(softBox(0.12, 0.018, 0.014, 0.006), u - q * 0.052, y + 0.03, 0.046)); if (!i) p.add(nickel, at(cyl(0.015, 0.016, 0.012, 20, 'z', 0.002), u, y + 0.095, 0.013)).add(s.mats.plain({ color: '#1c1b19', rough: 0.8 }), at(box(0.003, 0.012, 0.002, { bevel: 0 }), u, y + 0.095, 0.0195)) })
  set(s, p.group(s), [0, 0, z], Math.PI)
}

// ---- left lying about -----------------------------------------------------------------------------------------------

/** The yard as the family left it, until the crew clears it in picture 38. `g` = lawn, `deck` = the old deck's boards and what they hang on. */
export function leftOut(s: Stage, g: number, deck: { on: THREE.Object3D; y: number }) {
  const m = s.mats, gone = from(0, 38), dirty = '#cbc6b4'
  const there = (name: string, p: V3, r: number | V3, o: Parameters<typeof scan>[2] = {}, t = gone, on?: THREE.Object3D, hand?: () => THREE.Object3D) => { const q = scan(s, name, o) ?? hand?.(); if (q) set(s, q, p, r, t, on) }
  const chair = () => out.resinChair(m.plain({ color: '#cfccbf', rough: 0.55 })).group(s), grill = () => out.kettleGrill({ enamel: m.surface('rustEnamel'), steel: m.surface('galvanized', { color: '#8a7c70' }), dark: m.plain({ color: '#26221e', rough: 0.8 }) }).group(s)
  there('chair-plastic', [4.4, deck.y, -6.7], 2.6, { tint: dirty }, gone, deck.on, chair); there('grill-kettle', [6.2, deck.y, -6.9], 0.9, {}, gone, deck.on, grill)
  there('pot-clay', [3.82, deck.y, -7.28], 0.4, { size: 1.05 }, gone, deck.on); there('pot-clay', [4.06, deck.y + 0.075, -7.36], [1.62, 0.9, 0], { size: 0.62, tint: '#cdbfae' }, gone, deck.on)
  // the grill and the chair are carried round to the side of the stairs and stay there while the old deck comes down
  there('grill-kettle', [-2.6, g + 0.01, -7.2], 2.2, {}, from(38, 60), undefined, grill); there('chair-plastic', [-3.3, g + 0.005, -7.45], 0.9, { tint: dirty }, from(38, 60), undefined, chair)
  // under the deck and against the wall
  there('mower-push', [6.22, g + 0.014, -6.45], 2.75); there('trash-cart', [1.62, g + 0.01, -5.28], Math.PI + 0.12, { tint: '#d6d8d2' })
  // out on the grass
  there('soccer-ball', [2.1, g + 0.012, -10.9], [0.4, 1.1, 0.3], { tint: '#d9d4c6' }); there('tricycle', [1.05, g + 0.012, -9.35], 2.3, { tint: '#d8c9c2' }); there('chair-adirondack', [6.5, g + 0.004, -9.75], [0.02, 3.6, 0.03])
}

// ---- rooms behind the glass ---------------------------------------------------------------------------------------------

/** What one sees of the breakfast corner through the patio door (gone when the house is cut open and all rooms are shown), x0..x1 its opening, `z` the inner face of the wall, `e` the inner face of the east wall */
export function breakfast(s: Stage, x0: number, x1: number, z: number, e: number) {
  const m = s.mats, on = s.standIn('bathroom'), put = (o: THREE.Object3D, p: V3 = [0, 0, 0], r: number | V3 = 0) => set(s, o, p, r, {}, on), linen = m.surface('linen', { color: '#d9d0bd', side: THREE.DoubleSide, scale: 0.6 }), brass = m.plain({ color: '#a98a55', rough: 0.35, metal: 0.8 }), oak = m.surface('oakNatural', { color: '#d8b48a' })
  // curtains drawn back unevenly
  for (const [x, w, k] of [[x0 + 0.2, 0.62, 6], [x1 - 0.1, 0.42, 5]]) put(s.mesh(curtain(w, 2.24, k, 0.036), linen), [x, 0.02, z + 0.12]); put(s.mesh(merge([at(cyl(0.011, 0.011, x1 - x0 + 0.42, 12, 'x'), (x0 + x1) / 2, 2.275, z + 0.12), ...[x0 - 0.2, x1 + 0.2].map((x) => at(new THREE.SphereGeometry(0.022, 14, 10), x, 2.275, z + 0.12))]), brass))
  const T: V3 = [x0 + 1.1, 0, z + 1.75], top = new Parts().add(oak, at(cyl(0.5, 0.49, 0.03, 56, 'y', 0.008), 0, 0.735, 0), at(cyl(0.05, 0.06, 0.66, 24), 0, 0.38, 0), at(cyl(0.24, 0.27, 0.04, 40, 'y', 0.008), 0, 0.02, 0)).add(m.plain({ color: '#dfe3df', rough: 0.25 }), at(lathe([[0, 0], [0.05, 0], [0.1, 0.045], [0.115, 0.075], [0.11, 0.075], [0.09, 0.045], [0, 0.012]], 32), 0.08, 0.752, -0.06)).add(m.plain({ color: '#c0762c', rough: 0.6 }), ...[[0.05, -0.08], [0.11, -0.03], [0.1, -0.1]].map(([x, q]) => at(new THREE.SphereGeometry(0.034, 14, 10), x, 0.8, q)))
  put(top.group(s), T, 0.3)
  const chair = () => { const o = new Parts().add(oak, ...[-1, 1].flatMap((a) => [at(box(0.035, 0.45, 0.035), a * 0.2, 0.225, 0.19), at(box(0.035, 0.86, 0.035), a * 0.2, 0.43, -0.2)]), at(softBox(0.45, 0.035, 0.44, 0.012), 0, 0.455, 0), ...[0.62, 0.74, 0.84].map((y) => at(box(0.38, 0.05, 0.016), 0, y, -0.2))); return o.group(s) }
  for (const [x, q, ry] of [[-0.62, -0.28, 1.25], [0.5, -0.5, -0.65], [0.36, 0.62, -2.5]]) put(scan(s, 'chair-oak') ?? chair(), [T[0] + x, 0, T[2] + q], ry)
  // pictures on the east wall
  const frame = m.surface('oakNatural', { color: '#b98d5e' }); put(framedArt(s, 0.62, 0.8, 1, frame).group(s), [e - 0.004, 1.52, z + 1.05], -Math.PI / 2); put(framedArt(s, 0.42, 0.52, 4, frame).group(s), [e - 0.004, 1.42, z + 1.72], -Math.PI / 2)
}
/** The basement behind its glass door, as it is lived in: a curtain half across, a sofa along the east wall, a lamp that is lit in the evening */
export function den(s: Stage, x0: number, x1: number, z: number, e: number, y: number) {
  const m = s.mats, on = s.standIn('basement'), put = (o: THREE.Object3D, p: V3 = [0, 0, 0], r: number | V3 = 0) => set(s, o, p, r, {}, on), drape = m.surface('linen', { color: '#a99c86', side: THREE.DoubleSide, scale: 0.6 }), cloth = m.surface('linen', { color: '#77807f', scale: 0.7 }), rust = m.surface('linen', { color: '#a8623f', scale: 0.7 }), dark = m.plain({ color: '#2a2826', rough: 0.5, metal: 0.4 })
  for (const [x, w, k] of [[x1 - 0.24, 0.72, 8], [x0 + 0.1, 0.34, 4]]) put(s.mesh(curtain(w, 2.2, k, 0.034), drape), [x, y + 0.015, z + 0.14]); put(s.mesh(at(cyl(0.012, 0.012, x1 - x0 + 0.4, 12, 'x'), (x0 + x1) / 2, y + 2.235, z + 0.14), dark))
  const sofa = new Parts().add(cloth, at(soft(2.0, 0.24, 0.86, { r: 0.04 }), 0, 0.22, 0.43), at(soft(2.0, 0.5, 0.2, { r: 0.07 }), 0, 0.56, 0.11), ...[-1, 1].map((q) => at(soft(0.18, 0.4, 0.84, { r: 0.06 }), q * 0.98, 0.42, 0.43)), ...[-1, 1].map((q) => at(cushion(0.88, 0.17, 0.66, 3 + q), q * 0.445, 0.41, 0.52))).add(dark, ...[-1, 1].flatMap((a) => [0.1, 0.76].map((b) => at(cyl(0.02, 0.014, 0.1, 10), a * 0.9, 0.05, b)))).add(rust, at(cushion(0.42, 0.15, 0.42, 8), -0.62, 0.68, 0.34, 1.15, 0.25))
  put(sofa.group(s), [e - 0.05, y, z + 1.75], -Math.PI / 2)
  const shade = m.copy(m.plain({ color: '#efe0c4', rough: 0.8, emissive: '#ffb468', emissiveIntensity: 0, side: THREE.DoubleSide })); shade.userData.glow = [5.5, 0.89, 0.95]; put(floorLamp({ metal: dark, shade, h: 1.5 }).group(s), [e - 0.35, y, z + 0.42], 0.4)
  put(framedArt(s, 0.95, 0.62, 2, dark).group(s), [e - 0.004, y + 1.5, z + 1.8], -Math.PI / 2)
  put(new Parts().add(m.surface('oakNatural', { color: '#8d6a4b' }), at(box(0.95, 0.04, 0.5, { bevel: 0.006 }), 0, 0.4, 0), ...[-1, 1].flatMap((a) => [-1, 1].map((b) => at(box(0.05, 0.38, 0.05), a * 0.42, 0.19, b * 0.2)))).group(s), [e - 1.45, y, z + 1.8], Math.PI / 2 + 0.1)
  put(s.mesh(box(2.1, 0.012, 1.5, { bevel: 0.003 }), m.surface('flatweave')), [e - 1.5, y + 0.007, z + 1.85], 0.04)
  // floor and the wall to the side, painted long ago
  put(s.mesh(at(box(8.3, 0.06, 7.7, { bevel: 0 }), e - 4.15, y - 0.03, z + 3.87), m.plain({ color: '#a4967e', rough: 0.95 }))); put(s.mesh(at(box(0.02, 2.55, 7.7, { bevel: 0 }), e + 0.012, y + 1.27, z + 3.87), m.plain({ color: '#cfc6b4', rough: 0.9 })))
}
