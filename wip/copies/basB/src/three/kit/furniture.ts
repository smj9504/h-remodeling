import * as THREE from 'three'
import { at, box, cyl, extrude, lathe, mergeGeometries, metricUV, pipe, plane, rng, softBox, tube, type Axis, type V3 } from './geo'
import { clamp01, type FieldItem, type Stage } from '../engine/stage'
import type { LitMaterial, MaterialSet } from '../engine/materials'

type G = THREE.BufferGeometry
const TAU = Math.PI * 2

/**
 * Geometry collected by material, emitted as one merged mesh per material. Furniture builders return Parts,
 * so a row of stools or a whole shelf of objects can be put together and still cost only a few draw calls.
 */
/** Join pieces but let neighbouring faces go on sharing their corners: the exporter nudges every loose piece by a hair, and loose triangles would open cracks that show as white dots on cloth and pots */
function merge(list: G[], keep = ['position', 'normal', 'uv']): G {
  return mergeGeometries(list.map((g) => {
    if (!g.index) return weld(g, keep)
    const c = new THREE.BufferGeometry(); for (const k of keep) c.setAttribute(k, g.attributes[k]); return c.setIndex(g.index)
  }))!
}
/** Index a loose geometry: corners that agree in everything become one (open hash table, fast enough for a whole room) */
function weld(g: G, keep: string[]): G {
  const n = g.attributes.position.count, A = keep.map((k) => { const a = g.attributes[k] as THREE.BufferAttribute; return { k, a: a.array, s: a.itemSize, f: k === 'position' ? 1e5 : k === 'uv' ? 1e4 : 1e3 } }), W = A.reduce((q, a) => q + a.s, 0), key = new Int32Array(n * W)
  let o = 0; for (const a of A) { for (let i = 0; i < n; i++) for (let j = 0; j < a.s; j++) key[i * W + o + j] = Math.round(a.a[i * a.s + j] * a.f); o += a.s }
  let size = 64; while (size < n * 2) size *= 2; const slot = new Int32Array(size).fill(-1), idx = new Uint32Array(n), first: number[] = [], num = new Uint32Array(n)
  for (let i = 0; i < n; i++) {
    let h = 17; for (let j = 0; j < W; j++) h = Math.imul(h ^ key[i * W + j], 0x9e3779b1) ^ (h >>> 13); h = (h ^ (h >>> 15)) & (size - 1)
    for (;;) { const q = slot[h]; if (q < 0) { slot[h] = i; num[i] = first.length; idx[i] = first.length; first.push(i); break } let j = 0; while (j < W && key[q * W + j] === key[i * W + j]) j++; if (j === W) { idx[i] = num[q]; break } h = (h + 1) & (size - 1) }
  }
  const c = new THREE.BufferGeometry(); for (const a of A) { const v = new Float32Array(first.length * a.s); first.forEach((q, i) => { for (let j = 0; j < a.s; j++) v[i * a.s + j] = a.a[q * a.s + j] }); c.setAttribute(a.k, new THREE.BufferAttribute(v, a.s)) }
  return c.setIndex(new THREE.BufferAttribute(idx, 1))
}
export class Parts {
  readonly m = new Map<LitMaterial, G[]>()
  add(m: LitMaterial, ...g: G[]) { const l = this.m.get(m); if (l) l.push(...g); else this.m.set(m, [...g]); return this }
  /** Add another set of parts at a position and heading. */
  put(o: Parts, pos: V3 = [0, 0, 0], ry = 0, scale = 1) {
    const M = new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(scale, scale, scale))
    o.m.forEach((g, m) => this.add(m, ...g.map((q) => q.clone().applyMatrix4(M))))
    return this
  }
  /** Take the meshes of an existing object, transforms applied. */
  from(o: THREE.Object3D) { o.updateMatrixWorld(true); const inv = o.matrixWorld.clone().invert(); o.traverse((c) => { const q = c as THREE.Mesh; if (q.isMesh && !(q as THREE.InstancedMesh).isInstancedMesh) this.add(q.material as LitMaterial, q.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, q.matrixWorld))) }); return this }
  group(s: Stage, pos: V3 = [0, 0, 0], ry = 0): THREE.Group {
    const o = new THREE.Group(); o.position.set(...pos); o.rotation.y = ry
    const flat = new Map<LitMaterial, G[]>()
    this.m.forEach((g, m) => {
      const t = tinted(s.mats, m)
      if (t) { const l = flat.get(t) ?? []; l.push(tintGeo(merge(g), m.color)); flat.set(t, l); return }
      const k = s.mesh(merge(g, m.vertexColors ? ['position', 'normal', 'uv', 'color'] : undefined), m); if (m.emissive.getHex() !== 0) k.castShadow = false; o.add(k)
    })
    flat.forEach((g, m) => o.add(s.mesh(mergeGeometries(g)!, m)))
    return o
  }
}
/** Plain opaque colours of similar gloss share one vertex-coloured material, so small objects merge into one mesh. */
const TINTS = new WeakMap<MaterialSet, Map<string, LitMaterial>>()
function tinted(mats: MaterialSet, m: LitMaterial): LitMaterial | null {
  if (m.name !== 'plain' || m.map || m.transparent || m.side !== THREE.FrontSide || m.emissive.getHex() !== 0 || (m as THREE.MeshPhysicalMaterial).clearcoat) return null
  const rough = [0.15, 0.38, 0.6, 0.88].reduce((a, b) => (Math.abs(b - m.roughness) < Math.abs(a - m.roughness) ? b : a)), metal = m.metalness < 0.25 ? 0 : 0.5, key = `${rough.toFixed(2)}|${metal}`
  let c = TINTS.get(mats); if (!c) TINTS.set(mats, (c = new Map()))
  let t = c.get(key); if (!t) { t = mats.copy(mats.plain({ color: '#ffffff', rough, metal })); t.vertexColors = true; t.name = 'tinted'; c.set(key, t) }
  return t
}
function tintGeo(g: G, c: THREE.Color): G { const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g }

// ---- soft geometry ---------------------------------------------------------------------------------

/**
 * Rounded box with a subdivided middle and a free-form `shape` step, for cushions, shells and pads.
 * `shape` gets the point and its normalised position (-1..1) and moves the point.
 */
export function soft(w: number, h: number, d: number, o: { r?: number; seg?: number; mid?: number | V3; grain?: Axis; shape?: (p: THREE.Vector3, u: THREE.Vector3) => void } = {}): G {
  const r = Math.min(o.r ?? 0.03, w / 2.001, h / 2.001, d / 2.001), sg = o.seg ?? 3, m = typeof o.mid === 'object' ? o.mid : [o.mid ?? 1, o.mid ?? 1, o.mid ?? 1]
  const n = m.map((k) => k + 2 * sg), H = [w / 2 - r, h / 2 - r, d / 2 - r], g = new THREE.BoxGeometry(2, 2, 2, n[0], n[1], n[2])
  const pos = g.attributes.position as THREE.BufferAttribute, uv = g.attributes.uv as THREE.BufferAttribute, idx = g.index!
  const p = new THREE.Vector3(), u = new THREE.Vector3(), key: string[] = [], flat = new Float32Array(pos.count * 3)
  for (let i = 0; i < pos.count; i++) {
    const t = [pos.getX(i), pos.getY(i), pos.getZ(i)], q = [0, 0, 0], c = [0, 0, 0]
    for (let a = 0; a < 3; a++) {
      const k = Math.round(((t[a] + 1) / 2) * n[a])
      if (k <= sg) { q[a] = -(1 - k / sg); c[a] = -H[a] } else if (k >= sg + m[a]) { q[a] = 1 - (n[a] - k) / sg; c[a] = H[a] } else c[a] = -H[a] + (2 * H[a] * (k - sg)) / m[a]
    }
    const [x2, y2, z2] = q.map((v) => v * v)
    u.set(q[0] * Math.sqrt(1 - y2 / 2 - z2 / 2 + (y2 * z2) / 3), q[1] * Math.sqrt(1 - z2 / 2 - x2 / 2 + (z2 * x2) / 3), q[2] * Math.sqrt(1 - x2 / 2 - y2 / 2 + (x2 * y2) / 3)).normalize()
    p.set(c[0] + u.x * r, c[1] + u.y * r, c[2] + u.z * r)
    key.push(`${Math.round(p.x * 5e3)},${Math.round(p.y * 5e3)},${Math.round(p.z * 5e3)}`)
    flat.set([p.x, p.y, p.z], i * 3)
    if (o.shape) { u.set(p.x / (w / 2), p.y / (h / 2), p.z / (d / 2)); o.shape(p, u) }
    pos.setXYZ(i, p.x, p.y, p.z)
  }
  // Metric texture coordinates from the unshaped box, one plane per box face
  const gi = { x: 0, y: 1, z: 2 }[o.grain ?? 'x']
  g.groups.forEach((f, k) => { const ax = k >> 1; for (let j = f.start; j < f.start + f.count; j++) { const i = idx.getX(j), a = ax === gi ? (gi + 1) % 3 : gi, b = 3 - ax - a; uv.setXY(i, flat[i * 3 + a], flat[i * 3 + b]) } })
  smoothNormals(g, key); g.clearGroups()
  return g
}
/** Vertex normals averaged over vertices that share a key, so separate UV islands still shade as one surface. */
function smoothNormals(g: G, key: string[]) {
  const pos = g.attributes.position as THREE.BufferAttribute, idx = g.index!, sum = new Map<string, THREE.Vector3>(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3()
  for (let i = 0; i < idx.count; i += 3) {
    const q = [idx.getX(i), idx.getX(i + 1), idx.getX(i + 2)]
    a.fromBufferAttribute(pos, q[0]); b.fromBufferAttribute(pos, q[1]).sub(a); c.fromBufferAttribute(pos, q[2]).sub(a); b.cross(c)
    for (const v of q) { const s = sum.get(key[v]); if (s) s.add(b); else sum.set(key[v], b.clone()) }
  }
  sum.forEach((v) => v.normalize())
  const nor = new Float32Array(pos.count * 3)
  key.forEach((k, i) => { const v = sum.get(k); if (v) nor.set([v.x, v.y, v.z], i * 3) })
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
}

/** Sewn welts round the top and the bottom edge of a box cushion */
function welts(w: number, h: number, d: number, r: number, shape: (p: THREE.Vector3, u: THREE.Vector3) => void, e = 0.0032): G[] {
  const c = Math.min(r * 1.4, 0.055), k = r * 0.3, P = new THREE.Vector3(), U = new THREE.Vector3()
  return [1, -1].map((s) => {
    const q: V3[] = [], X = w / 2 - k * 0.55, Z = d / 2 - k * 0.55
    const corner = (sx: number, sz: number, a0: number) => { for (let i = 0; i <= 4; i++) { const a = a0 + (i / 4) * (Math.PI / 2); q.push([sx * (X - c) + Math.cos(a) * c, 0, sz * (Z - c) + Math.sin(a) * c]) } }
    const side = (ax: number, az: number, bx: number, bz: number) => { const n = Math.max(3, Math.round(Math.hypot(bx - ax, bz - az) / 0.07)); for (let i = 1; i < n; i++) q.push([ax + ((bx - ax) * i) / n, 0, az + ((bz - az) * i) / n]) }
    corner(1, 1, 0); side(X - c, Z, -X + c, Z); corner(-1, 1, Math.PI / 2); side(-X, Z - c, -X, -Z + c); corner(-1, -1, Math.PI); side(-X + c, -Z, X - c, -Z); corner(1, -1, Math.PI * 1.5); side(X, -Z + c, X, Z - c)
    return tube(q.map(([x, , z]) => { P.set(x, s * (h / 2 - k), z); U.set(P.x / (w / 2), P.y / (h / 2), P.z / (d / 2)); shape(P, U); return [P.x, P.y, P.z] as V3 }), e, { closed: true, seg: q.length * 2, radial: 6 })
  })
}

/** Form of a cushion: crowned faces, a hollow where people sit, creases running from it and small puckers along the seams */
export function cushionShape(w: number, d: number, seed = 1, puff = 0.03, press = 0.011) {
  const sx = 0.18 * Math.sin(seed * 5.3), sz = 0.16 * Math.sin(seed * 3.1 + 1)
  return (p: THREE.Vector3, u: THREE.Vector3) => {
    const c = (1 - u.x ** 4) * (1 - u.z ** 4), e = Math.max(Math.abs(u.x), Math.abs(u.z)), a = Math.atan2(u.z - sz, u.x - sx), q = Math.hypot(u.x - sx, u.z - sz), top = u.y > 0 ? 1 : 0.3
    const sit = press * Math.exp(-q * q * 3.2), crease = 0.0032 * Math.sin(a * 7 + seed * 2.7 + 1.6 * Math.sin(q * 5 + seed)) * clamp01(q * 1.6) * (1 - 0.4 * e), roll = 0.0028 * Math.sin(p.x * 19 + seed * 3 + p.z * 7) * Math.sin(p.z * 23 + seed) * (0.4 + e)
    const along = Math.abs(u.x) > Math.abs(u.z) ? p.z : p.x, pucker = press > 0.012 ? 0.0024 * Math.sin(along * 88 + seed * 9 + 1.7 * Math.sin(along * 13)) * clamp01((e - 0.72) * 5) : 0
    p.y += Math.sign(u.y) * Math.min(1, Math.abs(u.y) * 1.4) * (puff * c + (crease - sit) * top + roll + pucker)
    // Fabric between the welts bellies out, and never runs dead straight
    const belly = 1 - Math.min(1, u.y * u.y); p.x *= 1 + (0.014 * (1 - u.z * u.z) + 0.004 * Math.sin(p.z * 31 + seed * 4)) * belly; p.z *= 1 + (0.014 * (1 - u.x * u.x) + 0.004 * Math.sin(p.x * 27 + seed * 6)) * belly
  }
}
/** Seat or back cushion, soft edges with sewn welts. Thickness is `h`; `press` is how deep it is sat in. */
export function cushion(w: number, h: number, d: number, seed = 1, puff = 0.03, press = 0.011): G {
  const r = Math.min(0.05, h * 0.42), shape = cushionShape(w, d, seed, puff, press), n = press > 0.012 ? 34 : 20
  return merge([soft(w, h, d, { r, seg: 3, mid: [n, 2, n], shape }), ...welts(w, h, d, r, shape)])
}
/** Stretch the weave of a cloth: k below 1 gives thicker threads */
export const weave = (p: Parts, k: number, only?: LitMaterial): Parts => { p.m.forEach((l, m) => { if (!only || only === m) l.forEach((g) => { const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * k, u.getY(i) * k) }) }); return p }

export interface PillowForm { /** Mesh fineness */ n?: number; /** Depth of the karate-chop dent, 1 = usual */ chop?: number; /** How far it has sunk into itself and leans over */ slump?: number; /** Corners turned against each other */ twist?: number; /** Cord round the seam */ cord?: number }
/** Throw pillow standing in the XY plane: pinched corners, full belly. Origin at the centre. */
export function pillow(w = 0.5, h = 0.5, t = 0.17, seed = 1, o: PillowForm = {}): G {
  const N = o.n ?? 26, P: number[] = [], U: number[] = [], I: number[] = [], K: string[] = [], chop = o.chop ?? 1, slump = o.slump ?? 0, twist = o.twist ?? 0, rim: V3[][] = [[], [], [], []]
  for (const s of [1, -1]) {
    const b = P.length / 3
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
      const u = Math.sin(((i / N) * 2 - 1) * 1.45) / Math.sin(1.45), v = Math.sin(((j / N) * 2 - 1) * 1.45) / Math.sin(1.45), e = Math.max(Math.abs(u), Math.abs(v)), along = Math.abs(u) > Math.abs(v) ? v * h : u * w
      const belly = Math.pow(Math.max(0, (1 - u * u) * (1 - v * v)), 0.42) * (1 - slump * 0.35 * v), ang = Math.atan2(v, u), rad = u * u + v * v, dent = v > 0 ? 0.03 * chop * Math.exp(-(((u - 0.12 * twist) / 0.42) ** 2) - ((v - 0.95) / 0.55) ** 2) : 0
      const pucker = o.n ? 0.0022 * Math.sin(along * 210 + seed * 5 + 2 * Math.sin(along * 17 + seed)) * clamp01((e - 0.62) * 4) * clamp01((1 - e) * 14) : 0
      const fold = (0.006 * Math.sin(ang * 9 + seed * 2 + 1.2 * Math.sin(rad * 4 + seed)) * Math.pow(rad, 1.5) + 0.004 * Math.sin(u * 9 + v * 5 + seed * 3) * Math.sin(v * 8 - u * 3 + seed)) * clamp01((1 - e) * 7) - dent * belly + pucker
      const X = (w / 2) * u * (1 - 0.075 * (1 - v * v) * u * u) * (1 - slump * 0.09 * v), Y = (h / 2) * v * (1 - 0.075 * (1 - u * u) * v * v) * (1 - slump * 0.1) - (v > 0 ? dent * 0.9 * v : 0) - slump * 0.02 * u * v, Z = s * ((t / 2) * belly + fold) + twist * 0.035 * u * v - slump * 0.055 * v * Math.abs(v)
      P.push(X, Y, Z); U.push((u * w) / 2, (v * h) / 2); K.push(`${s}${i},${j}`)
      if (s > 0 && o.cord) { if (j === 0) rim[0].push([X, Y, Z]); else if (i === N) rim[1].push([X, Y, Z]); if (j === N) rim[2].unshift([X, Y, Z]); else if (i === 0 && j) rim[3].unshift([X, Y, Z]) }
    }
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = b + j * (N + 1) + i, c = a + N + 1; I.push(...(s > 0 ? [a, a + 1, c + 1, a, c + 1, c] : [a, c + 1, a + 1, a, c, c + 1])) }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); smoothNormals(g, K)
  return o.cord ? merge([g, tube(rim.flat().filter((_, i) => i % 2 === 0), o.cord, { closed: true, seg: N * 4, radial: 6 })]) : g
}

/**
 * Woven throw laid across a seat and hanging over its side. `top` gives the height of the seat at (x, z); the side is the plane x = `edge`.
 * It starts at x = `from`, hangs down to about y = `hem`, and lies `turn` radians askew. Folds rise from the cloth, which rests on the seat between them.
 */
export function throwBlanket(o: { top: (x: number, z: number) => number; edge: number; from: number; z: number; width: number; hem: number; turn?: number; seed?: number; color: string; band: string }): G {
  const r = rng(o.seed ?? 3), nu = 84, nv = 72, R = 0.05, xc = o.edge - R, L0 = xc - o.from, arc = (Math.PI / 2) * R, drop = o.top(xc, o.z) - R - o.hem, L = L0 + arc + drop, tn = Math.tan(o.turn ?? 0.2)
  const ridges = [-0.36, -0.13, 0.05, 0.31].map((c) => ({ c: c + (r() - 0.5) * 0.07, s: 0.03 + r() * 0.035, a: 0.45 + r() * 0.75, f: 2 + r() * 2.5, ph: r() * 6, on: 0.15 + r() * 0.5 }))
  const end = (v: number) => 0.022 * Math.sin(v * 7 + 1) + 0.013 * Math.sin(v * 17 + 2.2), C = [new THREE.Color(o.color), new THREE.Color(o.band)], c = new THREE.Color(), P: number[] = [], U: number[] = [], Q: number[] = [], I: number[] = [], K: string[] = [], n = new THREE.Vector3(), q = new THREE.Vector3()
  /** Point of the cloth: t along it 0..1, v across it -0.5..0.5, lift above the lying face */
  const spot = (t: number, v: number, lift: number) => {
    const s = t * (L + end(v)) - (1 - t) * end(v * 1.3 + 0.4), over = clamp01((s - L0 + 0.12) / 0.4), gather = 1 - 0.13 * Math.exp(-(((s - L0) / 0.3) ** 2)) + 0.05 * over, z = o.z + v * o.width * gather + (s - L0) * tn
    let h = 0
    for (const k of ridges) { const d = (v - k.c - 0.035 * Math.sin(s * k.f + k.ph) - 0.05 * over * (k.c > 0 ? 1 : -1)) * o.width, w = k.s * (0.8 + 0.5 * over), rise = clamp01((s / L - k.on * 0.5) * 3.2); h += k.a * (0.014 + 0.03 * over) * rise * Math.exp(-((d / w) ** 2)) * (1 + 0.35 * Math.tanh((d / w) * 2)) }
    h += 0.0022 * (1 + Math.sin(s * 37 + v * 9)) * (1 + Math.sin(v * 23 + s * 6)) * 0.5 + over * 0.006 * (1 + Math.sin(v * 19 + 2 + s * 5)) + 0.004 * Math.exp(-(((s - L0 - 0.03) / 0.035) ** 2)) * (1 + Math.sin(v * 41)) + lift
    if (s <= L0) { const x = o.from + s, y = o.top(x, z), dx = (o.top(x + 0.004, z) - y) / 0.004, dz = (o.top(x, z + 0.004) - y) / 0.004; n.set(-dx, 1, -dz).normalize(); q.set(x, y, z) }
    else { const a = Math.min(Math.PI / 2, (s - L0) / R), y0 = o.top(xc, z) - R; n.set(Math.sin(a), Math.cos(a), 0); q.set(xc + R * Math.sin(a), y0 + R * Math.cos(a) - Math.max(0, s - L0 - arc), z) }
    return q.addScaledVector(n, h)
  }
  const tone = (t: number, v: number) => { const s = (1 - t) * L; return c.copy(C[(s > 0.05 && s < 0.085) || (s > 0.1 && s < 0.112) || (s > 0.125 && s < 0.16) ? 1 : 0]).multiplyScalar(0.93 + 0.07 * Math.sin(v * 60 + t * 9) * Math.sin(t * 40)) }
  for (const [k, lift] of [[1, 0.0065], [-1, 0.0015]]) {
    const b = P.length / 3
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const t = i / nu, v = j / nv - 0.5, rim = i === 0 || i === nu || j === 0 || j === nv; spot(t, v, rim ? 0.004 : lift); P.push(q.x, q.y, q.z); U.push(t * L, v * o.width); tone(t, v); Q.push(c.r, c.g, c.b); K.push(`${rim ? 0 : k}${i},${j}`) }
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = b + i * (nv + 1) + j, e = a + nv + 1; I.push(...(k > 0 ? [a, a + 1, e + 1, a, e + 1, e] : [a, e + 1, a + 1, a, e, e + 1])) }
  }
  // Knotted fringe along the lower hem: every tassel hangs plumb, none like its neighbour
  const N = Math.round(o.width / 0.0105)
  for (let i = 0; i <= N; i++) {
    const v = i / N - 0.5, l = 0.05 + r() * 0.016, w = 0.0024 + r() * 0.0012, dx = 0.004 + r() * 0.01, dz = (r() - 0.5) * 0.02, b = P.length / 3; spot(1, v, 0.003); const [X, Y, Z] = q.toArray(); tone(0.99, v)
    for (let j = 0; j <= 3; j++) for (let k = 0; k < 4; k++) { const f = j / 3, a = k * (Math.PI / 2), g = w * (j === 0 ? 1.35 : j === 3 ? 0.5 : 0.9); P.push(X + dx * f * f + Math.cos(a) * g, Y + 0.004 - l * f, Z + dz * f * f + Math.sin(a) * g); U.push(f * l, k * 0.004); Q.push(c.r, c.g, c.b); K.push(`f${i},${j},${k}`); if (j < 3) { const A = b + j * 4 + k, B = b + j * 4 + ((k + 1) % 4); I.push(A, B + 4, B, A, A + 4, B + 4) } }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(Q, 3)); g.setIndex(I); smoothNormals(g, K)
  return g
}

/** Cloth laid along a path, `width` wide along `across`. Hangs in soft ripples. Use a double-sided material. */
export function drape(path: V3[], width: number, across: V3, o: { ripple?: number; waves?: number; seed?: number; seg?: [number, number] } = {}): G {
  const c = new THREE.CatmullRomCurve3(path.map((q) => new THREE.Vector3(...q)), false, 'centripetal'), [n, m] = o.seg ?? [44, 26], A = new THREE.Vector3(...across).normalize(), L = c.getLength()
  const P: number[] = [], U: number[] = [], I: number[] = [], K: string[] = [], rp = o.ripple ?? 0.012, wv = o.waves ?? 5, sd = o.seed ?? 1, T = new THREE.Vector3(), N = new THREE.Vector3(), Q = new THREE.Vector3()
  for (let i = 0; i <= n; i++) {
    const t = i / n; c.getPointAt(t, Q); c.getTangentAt(t, T); N.crossVectors(A, T).normalize()
    for (let j = 0; j <= m; j++) {
      const v = j / m - 0.5, a = v * wv * TAU, off = rp * (Math.sin(a + sd + t * 2.2) + 0.45 * Math.sin(a * 2.1 + sd * 2 + t * 5)) + rp * 1.3, w = v * width * (1 - 0.05 * Math.sin(t * 5 + sd)) + 0.012 * Math.sin(t * 9 + sd)
      P.push(Q.x + A.x * w + N.x * off, Q.y + A.y * w + N.y * off, Q.z + A.z * w + N.z * off); U.push(t * L, v * width); K.push(`${i},${j}`)
      if (i < n && j < m) { const a0 = i * (m + 1) + j, b0 = a0 + m + 1; I.push(a0, a0 + 1, b0 + 1, a0, b0 + 1, b0) }
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); smoothNormals(g, K)
  return g
}

/** Bend a slab of length `len` round a vertical axis: curved chair backs, barrel shells. Opens toward +z. */
export const curved = (radius: number, len: number, h: number, t: number, o: { r?: number; dip?: number; mid?: number } = {}): G => soft(len, h, t, {
  r: o.r ?? 0.03, seg: 3, mid: [o.mid ?? 22, 2, 1], shape: (p, u) => { const a = p.x / radius, q = radius + p.z; if (o.dip) p.y -= o.dip * Math.pow(Math.abs(u.x), 2.2) * (u.y + 1) * 0.5; p.set(-Math.sin(a) * q, p.y, -Math.cos(a) * q) },
})

/** Vertical flutes around a drum or along a board edge. */
export function flutedDrum(r: number, h: number, n = 44, depth = 0.011): G {
  const o: [number, number][] = []
  for (let i = 0; i < n * 6; i++) { const a = (i / (n * 6)) * TAU, q = r - depth + depth * Math.pow(Math.abs(Math.sin((a * n) / 2)), 0.6); o.push([Math.cos(a) * q, Math.sin(a) * q]) }
  const g = extrude(o, h); g.rotateX(-Math.PI / 2)
  return metricUV(g, 'y')
}

// ---- light helpers ---------------------------------------------------------------------------------

/**
 * Soft gradient of light from a hidden LED strip, laid over a surface. `color` already includes the surface's
 * own colour. XY plane facing +z; the source runs along the bottom edge y=0. Show with `glowLayer`.
 */
export function wash(w: number, h: number, color: THREE.ColorRepresentation, o: { strength?: number; reach?: number; /** Fade-out length at both ends, and how much is left at the very end */ ends?: number; edge?: number; /** Only on n strips covering this share of the width (slatted walls) */ slats?: [number, number] } = {}): G {
  const strip = (sw: number, x: number, nx: number) => { const g = new THREE.PlaneGeometry(sw, h, nx, 16); g.translate(x, h / 2, 0); return g }
  const g = o.slats ? mergeGeometries(Array.from({ length: o.slats[0] }, (_, i) => strip((w / o.slats![0]) * o.slats![1], -w / 2 + ((i + 0.5) * w) / o.slats![0], 1)))! : strip(w, 0, 24)
  const pos = g.attributes.position, c = new Float32Array(pos.count * 3), k = o.reach ?? h * 0.3, e = o.ends ?? 0.12, col = new THREE.Color(color).multiplyScalar(o.strength ?? 1)
  for (let i = 0; i < pos.count; i++) {
    // Bunch the rows toward the source, where the gradient is steep
    const t = pos.getY(i) / h, y = h * t * t; pos.setY(i, y)
    const f = (1 / (1 + (y / k) ** 2)) * (1 - t ** 4) * clamp01((w / 2 - Math.abs(pos.getX(i))) / e + (o.edge ?? 0.25))
    c.set([col.r * f, col.g * f, col.b * f], i * 3)
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3))
  return g
}
/** One additive mesh for any number of placed washes. `on` gives their brightness at progress p. */
export function glowLayer(s: Stage, washes: G[], on: (p: number) => number): THREE.Mesh {
  const m = new THREE.MeshBasicMaterial({ vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false }), o = new THREE.Mesh(mergeGeometries(washes)!, m)
  o.renderOrder = 2; o.userData.overlay = o.userData.wash = true; m.name = 'wash'
  s.tween((p) => { const v = on(p); o.visible = v > 0.002; m.color.setScalar(v) })
  return o
}

/** Light of a bulb inside a cloth drum shade: hottest at bulb height, falling off to both rims. Lies on the outside of a shade `r0` wide at the top and `r1` at the foot, centred on y=0. */
export function shadeGlow(r0: number, r1: number, h: number, color = '#ffdcae', strength = 1.7): G {
  const g = new THREE.CylinderGeometry(r0 + 0.0008, r1 + 0.0008, h, 40, 18, true), y = g.attributes.position, c = new Float32Array(y.count * 3), k = new THREE.Color(color)
  for (let i = 0; i < y.count; i++) { const t = y.getY(i) / h, f = strength * Math.exp(-(((t + 0.04) / 0.27) ** 2)) * (0.96 + 0.04 * Math.sin(y.getX(i) * 300)); c.set([k.r * f, k.g * f, k.b * f], i * 3) }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g
}
/** What fire looks like at the root, half way up and at the tips. Linear light, already far above white at the root. */
const FIRE = [[4.6, 2.05, 0.22], [2.1, 0.55, 0.018], [0.5, 0.05, 0.001]]
/** One sheet of fire standing in the XY plane, base at y=0: `n` separate tongues between `lo` and `hi` high that lean, wave and thin out. Light is in the vertex colours, black where one sees through. */
export function flameSheet(w: number, n: number, lo: number, hi: number, seed = 1, gain = 1): G {
  const r = rng(seed), H = hi * 1.06, nx = Math.round(w / 0.0055), ny = 30, g = new THREE.PlaneGeometry(w, H, nx, ny), pos = g.attributes.position as THREE.BufferAttribute, c = new Float32Array(pos.count * 3)
  const T = Array.from({ length: n }, (_, i) => ({ x: ((i + 0.5 + (r() - 0.5) * 1.1) / n - 0.5) * (w - 0.08), h: lo + (hi - lo) * r() ** 1.7, b: 0.011 + 0.017 * r(), lean: (r() - 0.5) * 0.07, f: 26 + r() * 26, ph: r() * TAU, k: 0.55 + 0.6 * r() }))
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = (Math.max(0, (pos.getY(i) + H / 2) / H) ** 1.15) * H, L = [0, 0, 0], ends = clamp01((w / 2 - Math.abs(x)) / 0.05)
    for (const t of T) {
      if (Math.abs(x - t.x) > 0.12 || y >= t.h) continue
      const u = y / t.h, mid = t.x + t.lean * u * u + 0.011 * u * Math.sin(y * t.f + t.ph), wd = t.b * 1.7 * (1 - u) ** 0.75 * (0.5 + 0.5 * Math.min(1, u * 4.5)) + 0.0012, d = (x - mid) / wd, core = Math.exp(-d * d * 1.25), a = core * (1 - u) ** 0.55 * (0.75 + 0.25 * Math.sin(y * 90 + t.ph + x * 60)) * t.k * gain
      if (a < 0.002) continue
      const q = clamp01(u * 0.95 + 0.42 * (1 - core)), [A, B, k] = q < 0.45 ? [FIRE[0], FIRE[1], q / 0.45] : [FIRE[1], FIRE[2], (q - 0.45) / 0.55]
      for (let j = 0; j < 3; j++) L[j] += (A[j] + (B[j] - A[j]) * k) * a
    }
    // Low fire running along the bed between the tongues
    const run = gain * 0.55 * Math.exp(-((y / 0.013) ** 2)) * (0.45 + 0.55 * Math.sin(x * 47 + seed) * Math.sin(x * 19 + seed * 2)) ** 2; for (let j = 0; j < 3; j++) L[j] = (L[j] + FIRE[1][j] * run) * ends
    pos.setXYZ(i, x, y, 0.012 * Math.sin(x * 21 + seed) + 0.01 * Math.sin(x * 8 + y * 14 + seed * 3) * (y / H)); c.set(L, i * 3)
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.computeVertexNormals(); return g
}
/** Fire that adds its light to what is behind it, live and in the path-traced pictures alike. `on` gives its brightness at progress p. */
export function flameLayer(s: Stage, sheets: G[], on: (p: number) => number): THREE.Mesh {
  const m = new THREE.MeshBasicMaterial({ vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide }), o = new THREE.Mesh(mergeGeometries(sheets)!, m)
  o.renderOrder = 3; o.userData.flame = true; m.name = 'flame'
  s.tween((p) => { const v = on(p); o.visible = v > 0.002; m.color.setScalar(v) })
  return o
}
/** Shelf on a wall: back at z=0, centred on x and y. The lamp tape sits in a rabbet along the back of the underside, so only its light is seen, never the tape. */
export function litShelf(wood: LitMaterial, led: LitMaterial, w: number, d = 0.25, t = 0.036, uv: [number, number] = [0, 0]): Parts {
  const b = 0.002, g = extrude([[0, t / 2], [0, -t / 2 + 0.014], [0.018, -t / 2 + 0.014], [0.018, -t / 2], [d - b, -t / 2], [d, -t / 2 + b], [d, t / 2 - b], [d - b, t / 2]], w); g.rotateY(-Math.PI / 2)
  return new Parts().add(wood, metricUV(g, 'x', uv)).add(led, at(box(w - 0.05, 0.002, 0.008, { bevel: 0 }), 0, -t / 2 + 0.0128, 0.009))
}
/** Smooth black glass or a clean mirror-dark face: named apart, so nothing roughens it */
export function gloss(s: Stage, color: string, rough = 0.05, coat?: number): LitMaterial { const m = s.mats.copy(s.mats.plain({ color, rough, clearcoat: coat })); m.name = 'gloss'; return m }

// ---- seating ---------------------------------------------------------------------------------------

export interface Cloth { fabric: LitMaterial; leg?: LitMaterial }
const CHAISE = (D: number, C: number): [number, number, number, number, number] => [D - 0.008, 0.17, C - D - 0.004, 6, 0.03]
/** Height of the chaise cushion of a `sectional` above the floor at a point of the sofa's own plan, for things that lie on it */
export function chaiseTop(o: { len: number; chaise: number; depth?: number; press?: number }): (x: number, z: number) => number {
  const D = o.depth ?? 0.96, [w, h, d, seed, puff] = CHAISE(D, o.chaise), shape = cushionShape(w, d, seed, puff, o.press), cx = o.len - D / 2, cz = (o.chaise + D) / 2, p = new THREE.Vector3(), u = new THREE.Vector3(), R = 0.05
  return (x, z) => { const X = Math.min(w / 2, Math.max(-w / 2, x - cx)), Z = Math.min(d / 2, Math.max(-d / 2, z - cz)), e = Math.min(w / 2 - Math.abs(X), d / 2 - Math.abs(Z)); p.set(X, h / 2 - (e < R ? R - Math.sqrt(R * R - (R - e) ** 2) : 0), Z); u.set(X / (w / 2), 1, Z / (d / 2)); shape(p, u); return p.y + 0.385 }
}
/**
 * Sofa along +x with its back at z=0, facing +z, and a chaise reaching `chaise` metres out at the right end
 * (x=len) or, with flip, the left end. A tall `ret` adds a back to that wing and makes it an L-shaped sectional.
 */
export function sectional(s: Stage, o: Cloth & { len: number; chaise: number; depth?: number; ret?: boolean; flip?: boolean; back?: LitMaterial; /** How deep the seats are sat in */ press?: number }): Parts {
  const p = new Parts(), D = o.depth ?? 0.96, f = o.fabric, bk = o.back ?? f, leg = o.leg ?? s.mats.plain({ color: '#1b1a19', rough: 0.5 }), L = o.len, C = o.chaise, arm = 0.2, B = 0.17, y0 = 0.09, cx = L - D, X = (x: number) => (o.flip ? L - x : x), sg = o.flip ? -1 : 1
  p.add(leg, at(box(L - 0.16, 0.07, D - 0.16), L / 2, 0.035, D / 2), at(box(D - 0.16, 0.07, C - 0.16), X(L - D / 2), 0.035, C / 2))
  p.add(f, at(soft(L, 0.21, D, { r: 0.028, mid: [8, 1, 2] }), L / 2, y0 + 0.095, D / 2), at(soft(D - 0.004, 0.208, C - D + 0.06, { r: 0.028, mid: [2, 1, 6] }), X(L - D / 2), y0 + 0.095, (C + D) / 2 - 0.03))
  p.add(f, at(soft(L, 0.52, B, { r: 0.06, mid: [10, 2, 1] }), L / 2, y0 + 0.36, B / 2))
  const side = (x: number, d: number, w: number, h: number) => p.add(f, at(soft(w, h, d - 0.02, { r: Math.min(0.055, w / 2.2), mid: [1, 2, 4], shape: (q, u) => { q.x += 0.008 * Math.sign(u.x) * (1 - u.z * u.z) * (u.y > -0.5 ? 1 : 0) } }), X(x), y0 + 0.09 + h / 2, d / 2 + 0.01))
  side(arm / 2, D, arm, 0.44); if (o.ret) side(L - B / 2, C, B, 0.52); else side(L - arm / 2, D, arm, 0.44)
  const seat = (a: number, b: number, z0: number, z1: number, k: number) => p.add(f, at(cushion(b - a - 0.008, 0.17, z1 - z0 - 0.008, k, 0.03, o.press), X((a + b) / 2), y0 + 0.295, (z0 + z1) / 2))
  const ys = y0 + 0.36 + 0.22, back = (w: number, k: number) => { const g = cushion(w - 0.012, 0.2, 0.46, k, 0.035, o.press && o.press * 0.8); g.rotateX(Math.PI / 2 - 0.2); return g }, wing = o.ret ? L - B : L - arm
  const n = Math.max(1, Math.round((cx - arm) / 0.86)), w = (cx - arm) / n
  for (let i = 0; i < n; i++) { const a = arm + i * w; seat(a, a + w, B, D + 0.02, i + 2); p.add(bk, at(back(w, i + 3), X(a + w / 2), ys, B + 0.13)) }
  if (o.ret) { seat(cx, wing, B, D, 1); seat(cx - 0.015, wing, D, C, 5) } else { seat(cx, wing, B, D, 5); p.add(f, at(cushion(...CHAISE(D, C), o.press), X(L - D / 2), y0 + 0.295, (C + D) / 2)) }
  p.add(bk, at(back(wing - cx, 9), X((cx + wing) / 2), ys, B + 0.13))
  if (o.ret) p.add(bk, at(back(C - D, 7), X(L - B - 0.13), ys, (D + C) / 2, 0, (-sg * Math.PI) / 2))
  return p
}
/** Barrel swivel chair, facing +z: upholstered shell, a front rail, and a loose seat cushion with a finger's gap round it. */
export function barrelChair(s: Stage, fabric: LitMaterial, seed = 1): Parts {
  const p = new Parts(), R = 0.279, y0 = 0.305, sx = 0.05 * Math.sin(seed * 3), top = 0.165
  /** Outline of the seat cushion: round inside the shell, bellied out over the front rail */
  const reach = (a: number) => { const f = clamp01((Math.sin(a) - 0.1) * 1.6); return R + 0.052 * f * f * (3 - 2 * f) }
  // Loose cushion: rings from the middle out, over the rolled edge and down to the deck
  const N = 72, rows: [number, number][] = [[0, 1], [0.2, 1], [0.4, 1], [0.6, 1], [0.76, 0.995], [0.87, 0.975], [0.94, 0.93], [0.985, 0.85], [1, 0.74], [1.006, 0.5], [1, 0.24], [0.985, 0.12], [0.95, 0.03], [0.85, 0]], P: number[] = [], U: number[] = [], I: number[] = [], K: string[] = [], seam: V3[] = []
  rows.forEach(([q, v], j) => { for (let i = 0; i <= N; i++) {
    const a = (i / N) * TAU, w = reach(a) * q, x = Math.cos(a) * w, z = Math.sin(a) * w, e = clamp01((q - 0.7) * 5) * (j < 10 ? 1 : 0.3)
    const y = v * top + (j < 9 ? 0.028 * (1 - q ** 4) - 0.017 * Math.exp(-(((x - sx) / 0.13) ** 2) - ((z - 0.02) / 0.12) ** 2) + 0.0022 * Math.sin(a * 5 + seed) * q + 0.0016 * Math.sin(a * 46 + seed * 3 + 2 * Math.sin(a * 7)) * e : 0)
    P.push(x, y0 + y, z); U.push(x + (j > 8 ? 0.4 : 0), j > 8 ? a * R : z); K.push(q ? `${j},${i % N}` : 'c'); if (j === 7 && i < N) seam.push([x * 1.004, y0 + y + 0.002, z * 1.004])
    if (j < rows.length - 1 && i < N) { const A = j * (N + 1) + i, B = A + N + 1; if (j) I.push(A, A + 1, B); I.push(A + 1, B + 1, B) }
  } })
  const seat = new THREE.BufferGeometry(); seat.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); seat.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); seat.setIndex(I); smoothNormals(seat, K)
  // Shell, with a seam down each side where the outside back is sewn on
  const len = 1.42, rad = 0.345, dip = 0.12, bar = (a: number) => { const d = dip * Math.abs((a * rad) / (len / 2)) ** 2.2, q: V3[] = []; for (let i = 0; i <= 10; i++) { const y = 0.125 + ((0.685 - d - 0.125) * i) / 10; q.push([-Math.sin(a) * (rad + 0.0605), y, -Math.cos(a) * (rad + 0.0605)]) } return tube(q, 0.0022, { radial: 5, seg: 20 }) }
  p.add(s.mats.plain({ color: '#1b1a19', rough: 0.45 }), at(cyl(0.24, 0.25, 0.03, 40, 'y', 0.004), 0, 0.015, 0), at(cyl(0.05, 0.05, 0.08, 20), 0, 0.06, 0))
  p.add(fabric, at(curved(rad, len, 0.6, 0.12, { r: 0.055, dip, mid: 34 }), 0, 0.41, 0), seat, tube(seam, 0.0028, { closed: true, seg: 144, radial: 6 }), bar(1.05), bar(-1.05))
  // Deck and front rail under the cushion
  const rail = lathe([[0, 0.1], [0.27, 0.1], [0.31, 0.112], [0.318, 0.13], [0.318, 0.275], [0.31, 0.292], [0.295, 0.298], [0, 0.298]], 56, 0.9), z = rail.attributes.position; for (let i = 0; i < z.count; i++) if (z.getZ(i) < 0) z.setXYZ(i, z.getX(i) * 0.9, z.getY(i), z.getZ(i) * 0.9)
  return p.add(fabric, rail)
}
/** Counter stool with a low wraparound back, facing +z. */
export function stool(o: { seat: LitMaterial; frame: LitMaterial; h?: number; back?: boolean }): Parts {
  const p = new Parts(), H = o.h ?? 0.66
  p.add(o.seat, at(soft(0.44, 0.075, 0.42, { r: 0.034, mid: 5, shape: (q, u) => { if (u.y > 0) q.y += 0.014 * (1 - u.x * u.x) - 0.01 * (1 - (u.x * u.x + u.z * u.z) * 0.5) } }), 0, H, 0))
  if (o.back !== false) p.add(o.seat, at(stoolBack(), 0, H + 0.17, 0.02))
  const leg = (x: number, z: number) => tube([[x * 0.17, H - 0.04, z * 0.16], [x * 0.215, 0.004, z * 0.205]], 0.0105, { straight: true, seg: 1, radial: 12 }), y = 0.21, a = 0.205, b = 0.195
  p.add(o.frame, leg(1, 1), leg(1, -1), leg(-1, 1), leg(-1, -1), pipe([[0, y, b], [a, y, b], [a, y, -b], [-a, y, -b], [-a, y, b], [0, y, b]], 0.009, 0.03, 10), at(box(0.36, 0.014, 0.34, { bevel: 0.003 }), 0, H - 0.044, 0))
  if (o.back !== false) p.add(o.frame, ...stoolStraps(H))
  return p
}

// ---- tables, lamps, objects ------------------------------------------------------------------------

export function drumTable(o: { r?: number; h?: number; body: LitMaterial; top: LitMaterial }): Parts {
  const r = o.r ?? 0.5, h = o.h ?? 0.36
  return new Parts().add(o.body, at(flutedDrum(r - 0.05, h - 0.06, Math.round(r * 96)), 0, (h - 0.06) / 2 + 0.03, 0)).add(o.top, at(lathe([[0, 0], [r - 0.012, 0], [r, 0.008], [r, 0.024], [r - 0.008, 0.032], [0, 0.032]], 72), 0, h - 0.032, 0))
}
/** Slim console: two slab legs or metal frame with a shelf. Length along x. */
export function consoleTable(o: { w?: number; d?: number; h?: number; wood: LitMaterial; metal: LitMaterial }): Parts {
  const w = o.w ?? 1.7, d = o.d ?? 0.32, h = o.h ?? 0.76, p = new Parts()
  p.add(o.wood, at(box(w, 0.036, d, { bevel: 0.004 }), 0, h - 0.018, 0), at(box(w - 0.06, 0.024, d - 0.04, { bevel: 0.003 }), 0, 0.17, 0))
  for (const x of [-1, 1]) for (const z of [-1, 1]) p.add(o.metal, at(box(0.024, h - 0.036, 0.024, { bevel: 0.002 }), x * (w / 2 - 0.02), (h - 0.036) / 2, z * (d / 2 - 0.018)))
  for (const x of [-1, 1]) p.add(o.metal, at(box(0.024, 0.024, d - 0.04, { bevel: 0.002 }), x * (w / 2 - 0.02), h - 0.05, 0), at(box(0.024, 0.024, d - 0.04, { bevel: 0.002 }), x * (w / 2 - 0.02), 0.145, 0))
  return p
}
/** Shades: radius at the top, at the foot, height */
export const TABLE_SHADE: [number, number, number] = [0.15, 0.185, 0.24], FLOOR_SHADE: [number, number, number] = [0.19, 0.22, 0.27]
/** Ceramic table lamp with a linen drum shade. `shade` should be emissive and double-sided. */
export function tableLamp(o: { base: LitMaterial; metal: LitMaterial; shade: LitMaterial; h?: number }): Parts {
  const k = (o.h ?? 0.62) / 0.62, sh = new THREE.CylinderGeometry(...TABLE_SHADE, 48, 1, true)
  const p = new Parts().add(o.base, lathe([[0, 0], [0.075, 0], [0.08, 0.008], [0.098, 0.07], [0.105, 0.13], [0.094, 0.2], [0.055, 0.265], [0.024, 0.295], [0.02, 0.31], [0, 0.31]], 48))
  p.add(o.metal, at(cyl(0.007, 0.007, 0.13, 12), 0, 0.37, 0), at(cyl(0.012, 0.012, 0.018, 16, 'y', 0.003), 0, 0.625, 0)).add(o.shade, at(metricUV(sh, 'x'), 0, 0.49, 0))
  return new Parts().put(p, [0, 0, 0], 0, k)
}
/** Slim floor lamp with a drum shade, its centre at h - 0.12. */
export function floorLamp(o: { metal: LitMaterial; shade: LitMaterial; h?: number; /** Cloth of the hems */ hem?: LitMaterial }): Parts {
  const h = o.h ?? 1.55, [r0, r1, H] = FLOOR_SHADE, y = h - 0.12, sh = new THREE.CylinderGeometry(r0, r1, H, 56, 1, true), p = new Parts()
  p.add(o.metal, at(lathe([[0, 0], [0.13, 0], [0.134, 0.004], [0.134, 0.014], [0.128, 0.02], [0.03, 0.024], [0.014, 0.034], [0.0085, 0.05], [0.0085, h - 0.17], [0.017, h - 0.165], [0.017, h - 0.12], [0, h - 0.118]], 32, 0.6), 0, 0, 0), at(cylAt(0.004, 0.13, 0, 0, 0), 0, y + 0.08, 0), at(cylAt(0.011, 0.016, 0, 0, 0), 0, y + H / 2 + 0.01, 0)).add(o.shade, at(metricUV(sh, 'x'), 0, y, 0))
  for (let i = 0; i < 3; i++) { const a = i * 2.094; p.add(o.metal, tube([[0, y + H / 2 - 0.012, 0], [Math.cos(a) * (r0 - 0.002), y + H / 2 - 0.004, Math.sin(a) * (r0 - 0.002)]], 0.0016, { straight: true, seg: 1, radial: 5 })) }
  if (o.hem) for (const [r, q, k] of [[r0, H / 2 - 0.006, 1], [r1, -H / 2 + 0.006, -1]]) p.add(o.hem, at(new THREE.CylinderGeometry(r + 0.0012 + (k < 0 ? -0.001 : 0), r + 0.0012 + (k < 0 ? 0 : 0.001), 0.012, 56, 1, true), 0, y + q, 0))
  return p
}
const cylAt = (r: number, h: number, x: number, y: number, z: number, axis: Axis = 'y') => at(cyl(r, r, h, 28, axis, Math.min(0.003, r / 4)), x, y, z)

export const VASE: Record<string, [number, number][]> = {
  round: [[0, 0], [0.05, 0], [0.085, 0.03], [0.105, 0.09], [0.098, 0.145], [0.06, 0.185], [0.035, 0.2], [0.032, 0.225], [0.042, 0.24], [0.036, 0.24], [0.026, 0.222], [0.028, 0.195]],
  tall: [[0, 0], [0.045, 0], [0.052, 0.01], [0.064, 0.1], [0.066, 0.22], [0.052, 0.31], [0.034, 0.36], [0.036, 0.4], [0.031, 0.4], [0.028, 0.36]],
  bowl: [[0, 0], [0.05, 0], [0.055, 0.008], [0.11, 0.045], [0.145, 0.085], [0.14, 0.087], [0.1, 0.05], [0.04, 0.016], [0, 0.014]],
  jar: [[0, 0], [0.055, 0], [0.066, 0.012], [0.07, 0.12], [0.062, 0.15], [0.05, 0.156], [0.05, 0.166], [0.012, 0.172], [0.014, 0.19], [0, 0.194]],
  flask: [[0, 0], [0.048, 0], [0.06, 0.008], [0.083, 0.045], [0.08, 0.085], [0.05, 0.118], [0.024, 0.138], [0.019, 0.17], [0.019, 0.24], [0.026, 0.262], [0.021, 0.262], [0.015, 0.24], [0.015, 0.17]],
  urn: [[0, 0], [0.042, 0], [0.046, 0.006], [0.04, 0.02], [0.06, 0.05], [0.092, 0.11], [0.098, 0.15], [0.088, 0.185], [0.066, 0.205], [0.064, 0.216], [0.072, 0.226], [0.066, 0.226], [0.058, 0.214], [0.06, 0.2]],
  crock: [[0, 0], [0.058, 0], [0.064, 0.006], [0.066, 0.02], [0.069, 0.13], [0.066, 0.15], [0.058, 0.16], [0.06, 0.168], [0.054, 0.168], [0.052, 0.158], [0.058, 0.14], [0.06, 0.02]],
  gourd: [[0, 0], [0.04, 0], [0.056, 0.008], [0.074, 0.05], [0.066, 0.095], [0.04, 0.125], [0.036, 0.14], [0.046, 0.168], [0.042, 0.2], [0.026, 0.222], [0.03, 0.238], [0.025, 0.238], [0.02, 0.222]],
  dish: [[0, 0], [0.06, 0], [0.066, 0.006], [0.12, 0.022], [0.165, 0.032], [0.168, 0.036], [0.16, 0.036], [0.115, 0.027], [0.06, 0.012], [0, 0.011]],
}
/** Shared fired-clay finish; its colours come with each piece from `pot` */
export const glaze = (s: Stage): LitMaterial => s.mats.surface('plaster', { color: '#ffffff', rough: 0.62, vertexColors: true })
/** Thrown pot with its own glaze: raw clay up to `line` (share of the height, uneven), glaze above that pools dark in the hollows and breaks pale on the edges. Use with `glaze`. */
export function pot(k: keyof typeof VASE, scale: number, top: string, clay: string, o: { line?: number; seed?: number; speck?: number } = {}): G {
  const q = VASE[k], pts: [number, number][] = [q[0]], sd = o.seed ?? 1, H = Math.max(...q.map((v) => v[1])), line = o.line ?? 0.16
  // a thrown pot has no corners in its side: a smooth curve through the points, sharp only at the foot, the lip and real edges
  const len = q.slice(1).map((v, i) => Math.hypot(v[0] - q[i][0], v[1] - q[i][1])), dir = q.slice(1).map((v, i): [number, number] => [(v[0] - q[i][0]) / len[i], (v[1] - q[i][1]) / len[i]])
  const tan = (i: number, s: number): [number, number] => { const a = dir[i - 1], b = dir[i]; if (i < 2 || i > q.length - 2 || Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1]))) > 1) return dir[s]; const wa = len[i], wb = len[i - 1]; return [(a[0] * wa + b[0] * wb) / (wa + wb), (a[1] * wa + b[1] * wb) / (wa + wb)] }
  for (let i = 1; i < q.length; i++) { const l = len[i - 1], n = Math.max(1, Math.ceil(l / 0.009)), A = tan(i - 1, i - 1), B = tan(i, i - 1); for (let j = 1; j <= n; j++) { const t = j / n, t2 = t * t, t3 = t2 * t, f = (e: 0 | 1) => (2 * t3 - 3 * t2 + 1) * q[i - 1][e] + (t3 - 2 * t2 + t) * l * A[e] + (3 * t2 - 2 * t3) * q[i][e] + (t3 - t2) * l * B[e]; pts.push([Math.max(0, f(0)), f(1)]) } }
  const g = lathe(pts, 44, 0.7), p = g.attributes.position, c = new Float32Array(p.count * 3), A = new THREE.Color(top), B = new THREE.Color(clay), C = new THREE.Color(), r = rng(sd * 7 + 1), R = Math.max(...q.map((v) => v[0]))
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i) / H, z = p.getZ(i), a = Math.atan2(z, x), w = 0.03 * Math.sin(a * 2 + sd) + 0.018 * Math.sin(a * 5 + sd * 2), k0 = clamp01((y - line - w) * 40), rad = Math.hypot(x, z) / R
    C.copy(B).lerp(A, k0).multiplyScalar(0.9 + 0.16 * rad * rad + 0.05 * Math.sin(a * 3 + y * 9 + sd) + 0.03 * Math.sin(y * 55 + a) - (k0 > 0 && k0 < 1 ? 0.12 : 0) - (o.speck && r() < o.speck ? 0.35 : 0)); c.set([C.r, C.g, C.b], i * 3)
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.scale(scale, scale, scale); return g
}
export const vase = (k: keyof typeof VASE, scale = 1): G => { const g = lathe(VASE[k], 44, 0.7); g.scale(scale, scale, scale); return g }

const CLOTHS = ['#7a2e24', '#24384f', '#d9c7a0', '#1e1e1e', '#4d5a45', '#b9853f', '#7f8a88', '#d5c8ab', '#5a2c30', '#6b5a48', '#2f5a5a', '#c4b59b']
/** One hardback standing on its foot, spine toward +z, left edge at x=0: boards, rounded spine, page block set in, and stamped marks (bands, a title, sometimes a label) */
function tome(s: Stage, t: number, h: number, d: number, cover: string, seed: number): Parts {
  const r = rng(seed * 13 + 5), p = new Parts(), c = s.mats.plain({ color: cover, rough: 0.85 }), dark = new THREE.Color(cover).getHSL({ h: 0, s: 0, l: 0 }).l < 0.45, ink = s.mats.plain(dark ? { color: ['#b0904f', '#bfae8b', '#a9a294'][Math.floor(r() * 3)], rough: 0.5 } : { color: ['#2b2622', '#7a2e24', '#24384f'][Math.floor(r() * 3)], rough: 0.7 }), b = 0.0028
  p.add(c, at(box(b, h, d - 0.004, { bevel: 0.0008 }), b / 2, h / 2, -d / 2 - 0.002), at(box(b, h, d - 0.004, { bevel: 0.0008 }), t - b / 2, h / 2, -d / 2 - 0.002), at(box(t, h, 0.0055, { bevel: Math.min(0.0024, t * 0.2) }), t / 2, h / 2, -0.00275))
  p.add(s.mats.plain({ color: '#e6dcc6', rough: 0.95 }), at(box(t - 2 * b, h - 0.008, d - 0.012, { bevel: 0 }), t / 2, h / 2, -d / 2 + 0.001))
  const mark = (y: number, w: number, k: number, m = ink) => p.add(m, at(box(w, k, 0.0006, { bevel: 0 }), t / 2, y, 0.0001)), w = t - 0.0056
  if (r() < 0.65) { mark(h * 0.93, w, 0.0018); mark(h * 0.905, w, 0.0009) } if (r() < 0.65) { mark(h * 0.1, w, 0.0018); mark(h * 0.125, w, 0.0009) }
  const y0 = h * (0.62 + r() * 0.1), L = h * (0.18 + r() * 0.12)
  if (t > 0.024 && r() < 0.4) { mark(y0, w, L * 0.7, s.mats.plain({ color: dark ? '#cdbf9f' : '#4a3a30', rough: 0.8 })); for (const k of [-0.18, 0, 0.18]) mark(y0 + k * L * 1.1, w * 0.62, 0.0035, s.mats.plain({ color: dark ? '#4a3a30' : '#c9bb9a', rough: 0.8 })) }
  else { let y = y0 + L / 2; const n = 2 + Math.floor(r() * 3); for (let i = 0; i < n; i++) { const l = (L / n) * (0.6 + r() * 0.3); mark(y - l / 2, Math.min(0.011, t * 0.34), l); y -= L / n } }
  mark(h * 0.24, Math.min(0.007, t * 0.24), h * 0.09); return p
}
/** Row of upright books, spines toward +z, starting at x=0: every height, depth and thickness its own, some pushed further back. `lean` lets the last ones rest against the row. */
export function bookRow(s: Stage, len: number, seed = 1, o: { h?: number; colors?: string[]; lean?: number } = {}): Parts {
  const r = rng(seed), p = new Parts(), cols = o.colors ?? CLOTHS, size = () => ({ t: 0.017 + r() ** 1.5 * 0.034, h: (o.h ?? 0.255) * (0.72 + r() * 0.48), d: 0.135 + r() * 0.055, z: -r() * 0.022 }), stop = len - (o.lean ?? 0) * 0.07; let x = 0, last = -1
  const pick = () => { let i = Math.floor(r() * cols.length); if (i === last) i = (i + 1) % cols.length; last = i; return cols[i] }
  while (x < stop - 0.03) { const { t, h, d, z } = size(); p.put(tome(s, t, h, d, pick(), Math.floor(r() * 1e4)), [x, 0, z], (r() - 0.5) * 0.03); x += t + 0.0012 }
  // The upright neighbour of the leaning ones is a tall one, so they have something to rest on
  if (o.lean) { p.put(tome(s, 0.034, (o.h ?? 0.255) * 1.12, 0.17, pick(), seed * 31), [x, 0, -0.004]); x += 0.0355 }
  const a = 0.1 + r() * 0.07; for (let i = 0; i < (o.lean ?? 0); i++) { const { t, d, z } = size(), h = (o.h ?? 0.255) * (0.95 - i * 0.1), q = tome(s, t, h, d, pick(), Math.floor(r() * 1e4)); if (!i) x += h * Math.sin(a); q.m.forEach((l) => l.forEach((g) => g.rotateZ(a))); p.put(q, [x, 0, z]); x += t / Math.cos(a) + 0.0006 }
  return p
}
/** Flat stack of large books, spines toward +z, each turned a little its own way. */
export function bookStack(s: Stage, n = 3, seed = 1, colors = ['#e4ddcf', '#4d5a45', '#b9853f', '#1e1e1e', '#24384f', '#8a4a35']): Parts {
  const r = rng(seed * 3 + 1), p = new Parts(); let y = 0
  for (let i = 0; i < n; i++) { const t = 0.017 + r() * 0.022, w = 0.31 - i * 0.028 - r() * 0.02, d = 0.235 - i * 0.02 - r() * 0.02, q = tome(s, t, w, d, colors[(i * 2 + seed) % colors.length], seed * 10 + i); q.m.forEach((l) => l.forEach((g) => { g.translate(0, -w / 2, d / 2); g.rotateZ(Math.PI / 2) })); p.put(q, [(r() - 0.5) * 0.02, y, (r() - 0.5) * 0.015], (r() - 0.5) * 0.24); y += t }
  tops.set(p, y); return p
}
const tops = new WeakMap<Parts, number>()
/** Height of a pile made by `bookStack`, for what stands on it */
export const stackTop = (p: Parts): number => tops.get(p) ?? 0

// ---- printed things ----------------------------------------------------------------------------------

/** One sheet holds everything printed: eight bottle labels on its left half, six pictures for frames on its right. All names are made up. */
const SHEET = new WeakMap<MaterialSet, LitMaterial>(), SW = 2048, SH = 1024
const LABEL = [
  { bg: '#ece2ca', band: '#7a2e24', ink: '#2a211c', name: 'HOLLOW ELM', sub: 'STRAIGHT RYE' }, { bg: '#1c1b1a', band: '#b99a5b', ink: '#e8dcc0', name: 'FERRY No 9', sub: 'SMALL BATCH' }, { bg: '#f1eee6', band: '#3f6a5b', ink: '#23302b', name: 'JUNIPER ROW', sub: 'DRY GIN' }, { bg: '#e9dcc0', band: '#3a4a63', ink: '#2b2a2c', name: 'VAL DORANO', sub: 'RISERVA' },
  { bg: '#f3efe4', band: '#8f7a3e', ink: '#3b2f22', name: 'MIREL', sub: 'BLANC DE BLANCS' }, { bg: '#c9673a', band: '#f0dcb8', ink: '#fff3dc', name: 'LANTERN', sub: 'APERITIVO' }, { bg: '#dfe5e2', band: '#1f3a4f', ink: '#1f3a4f', name: 'SALT ROAD', sub: 'CANE RUM' }, { bg: '#efe6d4', band: '#59324a', ink: '#33202b', name: 'COPPER LANE', sub: 'OLD VINES' },
]
const cellOf = (kind: 'label' | 'picture', i: number): [number, number, number, number] => (kind === 'label' ? [(i % 2) * 512, (i >> 1) * 256, 512, 256] : [1024 + (i % 3) * 341, Math.floor(i / 3) * 512, 341, 512])
export function printed(s: Stage): LitMaterial {
  const hit = SHEET.get(s.mats); if (hit) return hit
  const c = typeof document === 'undefined' ? new OffscreenCanvas(SW, SH) : Object.assign(document.createElement('canvas'), { width: SW, height: SH }), x = c.getContext('2d') as CanvasRenderingContext2D, r = rng(77)
  const cell = (k: 'label' | 'picture', i: number, draw: (w: number, h: number) => void) => { const [a, b, w, h] = cellOf(k, i); x.save(); x.beginPath(); x.rect(a, b, w, h); x.clip(); x.translate(a, b); draw(w, h); x.restore() }, fill = (col: string, a: number, b: number, w: number, h: number) => { x.fillStyle = col; x.fillRect(a, b, w, h) }
  const text = (t: string, px: number, a: number, b: number, col: string, face = 'Georgia, serif', gap = 0) => { x.fillStyle = col; x.font = `${px}px ${face}`; x.textAlign = 'center'; x.textBaseline = 'middle'; if (!gap) { x.fillText(t, a, b); return } const w = [...t].reduce((q, k) => q + x.measureText(k).width + gap, -gap); let u = a - w / 2; for (const k of t) { const e = x.measureText(k).width; x.fillText(k, u + e / 2, b); u += e + gap } }
  LABEL.forEach((l, i) => cell('label', i, (w, h) => {
    fill(l.bg, 0, 0, w, h); if (i % 3 === 1) { fill(l.band, 0, 0, w, 14); fill(l.band, 0, h - 14, w, 14) } else fill(l.band, 0, i % 3 ? h * 0.7 : h * 0.62, w, i % 3 ? h * 0.12 : h * 0.24)
    x.strokeStyle = l.ink; x.globalAlpha = 0.5; x.lineWidth = 2; x.strokeRect(w * 0.27, 10, w * 0.46, h - 20); x.globalAlpha = 1
    text(l.name, 42, w / 2, h * 0.34, l.ink, 'Georgia, serif', 3); text(l.sub, 19, w / 2, h * (i % 3 ? 0.55 : 0.52), l.ink, 'Helvetica, Arial, sans-serif', 4); text('750 ML', 13, w / 2, h * 0.9, i % 3 === 1 ? l.ink : l.ink, 'Helvetica, Arial, sans-serif', 3); x.strokeStyle = l.ink; x.beginPath(); x.arc(w / 2, h * 0.15, 11, 0, 7); x.stroke()
    for (const q of [0.12, 0.88]) for (let j = 0; j < 9; j++) fill(l.ink + '99', w * q - 38 + (j % 3) * 6, h * 0.24 + j * 15, 50 + ((j * 37) % 28), 4)
  }))
  const paper = (col: string, w: number, h: number) => { fill(col, 0, 0, w, h) }, blob = (col: string, pts: [number, number][]) => { x.fillStyle = col; x.beginPath(); pts.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.fill() }
  // Arches and a low sun
  cell('picture', 0, (w, h) => { paper('#ece3d2', w, h); ['#b5583a', '#d99a6c', '#e8c9a0', '#6f7a63'].forEach((col, i) => { x.fillStyle = col; const a = 122 - i * 30; x.beginPath(); x.arc(w / 2, h * 0.52, a, Math.PI, 0); x.lineTo(w / 2 + a, h * 0.88); x.lineTo(w / 2 - a, h * 0.88); x.fill() }); x.fillStyle = '#c98a3a'; x.beginPath(); x.arc(w * 0.74, h * 0.16, 30, 0, 7); x.fill() })
  // Pressed fern with a pencilled caption
  cell('picture', 1, (w, h) => { paper('#f1ece0', w, h); x.strokeStyle = '#3f5238'; x.lineWidth = 4; x.beginPath(); x.moveTo(w * 0.46, h * 0.86); x.quadraticCurveTo(w * 0.44, h * 0.45, w * 0.58, h * 0.12); x.stroke(); for (let i = 0; i < 13; i++) for (const k of [-1, 1]) { const t = i / 13, a = w * (0.455 + 0.02 * t + 0.1 * t * t), b = h * (0.8 - 0.66 * t), l = 92 * (1 - t * 0.78) * (0.6 + 0.4 * Math.min(1, t * 5)); x.fillStyle = i % 3 ? '#4a6040' : '#5d7450'; x.beginPath(); x.ellipse(a + (k * l) / 2, b - l * 0.18, l / 2, 7 * (1 - t * 0.5) + 2, -k * 0.38, 0, 7); x.fill() } text('No 14', 17, w * 0.78, h * 0.93, '#6b6255', 'Georgia, serif', 2) })
  // Hills behind hills in morning haze
  cell('picture', 2, (w, h) => { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#c9cfcd'); g.addColorStop(0.45, '#e6d9c4'); g.addColorStop(1, '#a9a99c'); x.fillStyle = g; x.fillRect(0, 0, w, h); ['#a5b0b0', '#7f908f', '#56696a', '#33474a', '#1d2b2e'].forEach((col, i) => blob(col, [[0, h], ...Array.from({ length: 41 }, (_, j) => [(j / 40) * w, h * (0.46 + i * 0.105) - 34 * Math.sin(j * 0.13 * (1 + i * 0.3) + i * 2.1) - 11 * Math.sin(j * 0.47 + i) - 3 * r()] as [number, number]), [w, h]])) })
  // Poster of a show that never was
  cell('picture', 3, (w, h) => { paper('#d8b25a', w, h); x.fillStyle = '#20313a'; x.beginPath(); x.arc(w * 0.5, h * 0.42, 104, 0, 7); x.fill(); x.fillStyle = '#efe6d2'; x.beginPath(); x.arc(w * 0.5, h * 0.42, 104, Math.PI * 0.5, Math.PI * 1.5); x.fill(); x.fillStyle = '#b5472f'; x.beginPath(); x.arc(w * 0.5, h * 0.42, 40, 0, 7); x.fill(); text('CLAY & LINE', 40, w / 2, h * 0.76, '#20313a', 'Georgia, serif', 2); text('SPRING SHOW', 18, w / 2, h * 0.84, '#20313a', 'Helvetica, Arial, sans-serif', 5); fill('#20313a', w * 0.2, h * 0.89, w * 0.6, 3) })
  // Three strokes of a wide brush
  cell('picture', 4, (w, h) => { paper('#efeadf', w, h); [[0.3, '#26282a', 58], [0.52, '#26282a', 34], [0.7, '#9a6a45', 46]].forEach(([y, col, t]) => { for (let i = 0; i < 46; i++) { x.strokeStyle = col as string; x.globalAlpha = 0.25 + r() * 0.6; x.lineWidth = 1 + r() * 2.4; const o = (i / 46 - 0.5) * (t as number), a = w * (0.12 + r() * 0.05), b = w * (0.8 + r() * 0.12); x.beginPath(); x.moveTo(a, h * (y as number) + o); x.bezierCurveTo(w * 0.35, h * (y as number) - 46 + o, w * 0.6, h * (y as number) + 40 + o * 1.2, b, h * (y as number) - 12 + o); x.stroke() } }); x.globalAlpha = 1 })
  // Birch trunks in snow, black and white
  cell('picture', 5, (w, h) => { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#8f9192'); g.addColorStop(0.7, '#c6c7c6'); g.addColorStop(1, '#eceae6'); x.fillStyle = g; x.fillRect(0, 0, w, h); for (let i = 0; i < 17; i++) { const k = i / 17, a = r() * w, t = 5 + k * 22, v = Math.round(150 - k * 30 + (k > 0.6 ? 80 : 0)), foot = h * (0.72 + k * 0.24); fill(`rgb(${v},${v},${v - 2})`, a, 0, t, foot); fill('rgba(30,30,32,.55)', a + t * 0.72, 0, t * 0.28, foot); for (let j = 0; j < 9 + k * 14; j++) fill('rgba(24,24,26,.8)', a + (r() < 0.5 ? 0 : t * 0.4), r() * foot, t * (0.2 + r() * 0.4), 2 + r() * 4 * k) } })
  // Paper is never one flat tone
  for (let i = 0; i < 9000; i++) fill(r() < 0.5 ? 'rgba(255,255,255,.05)' : 'rgba(60,40,20,.05)', r() * SW, r() * SH, 2 + r() * 5, 1 + r() * 3)
  const t = new THREE.CanvasTexture(c as HTMLCanvasElement), m = s.mats.copy(s.mats.plain({ color: '#ffffff', rough: 0.72 })); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; m.map = t; m.name = 'printed'; SHEET.set(s.mats, m); return m
}
/** Lay the texture coordinates of a piece that uses 0..1 onto one print of the sheet */
export function onPrint(g: G, kind: 'label' | 'picture', i: number): G { const [a, b, w, h] = cellOf(kind, i), u = g.attributes.uv; for (let j = 0; j < u.count; j++) u.setXY(j, (a + 2 + u.getX(j) * (w - 4)) / SW, 1 - (b + 2 + (1 - u.getY(j)) * (h - 4)) / SH); return g }

interface Bottle { body: [number, number][]; glass: string; clear?: number; drink?: [string, number]; label: [number, number, number]; foil: string; cap: [number, number, number]; square?: boolean }
const NECK = (r: number, a: number, b: number): [number, number][] => [[r, a], [r, b - 0.014], [r + 0.0022, b - 0.012], [r + 0.0022, b - 0.003], [r, b]]
/** Six shapes of bottle. glass = colour seen through one wall of it; drink = [colour seen through the whole bottle, level]; label = [radius, middle, height]; cap = [radius, from, to] */
const BOTTLES = {
  bordeaux: { body: [[0, 0.004], [0.034, 0], [0.0375, 0.004], [0.0378, 0.188], [0.034, 0.208], [0.02, 0.228], [0.0145, 0.245], ...NECK(0.0138, 0.255, 0.312)], glass: '#64743a', clear: 0.85, drink: ['#2a1510', 0.2], label: [0.0382, 0.098, 0.085], foil: '#5a1f24', cap: [0.0166, 0.262, 0.314] },
  burgundy: { body: [[0, 0.004], [0.038, 0], [0.0415, 0.005], [0.0418, 0.13], [0.037, 0.165], [0.025, 0.205], [0.0165, 0.24], ...NECK(0.0143, 0.255, 0.308)], glass: '#a3a158', clear: 0.75, drink: ['#a88f3a', 0.225], label: [0.0422, 0.082, 0.07], foil: '#c5a565', cap: [0.0172, 0.244, 0.31] },
  whiskey: { body: [[0, 0.007], [0.041, 0], [0.045, 0.005], [0.0455, 0.135], [0.043, 0.158], [0.03, 0.176], [0.0165, 0.184], ...NECK(0.015, 0.195, 0.232)], glass: '#eef2ea', drink: ['#b4691c', 0.118], label: [0.0459, 0.074, 0.075], foil: '#2a211c', cap: [0.0185, 0.218, 0.262] },
  gin: { body: [[0, 0.008], [0.036, 0], [0.0395, 0.004], [0.041, 0.165], [0.041, 0.19], [0.034, 0.205], [0.018, 0.212], ...NECK(0.0155, 0.222, 0.262)], glass: '#cde1d9', clear: 0.3, drink: ['#cfe4dc', 0.17], label: [0.0408, 0.09, 0.08], foil: '#c9b48a', cap: [0.018, 0.25, 0.287] },
  amaro: { body: [[0, 0.004], [0.032, 0], [0.0355, 0.004], [0.036, 0.15], [0.033, 0.18], [0.022, 0.225], [0.014, 0.26], ...NECK(0.013, 0.27, 0.318)], glass: '#8a4f1c', clear: 0.9, drink: ['#33170a', 0.2], label: [0.0364, 0.085, 0.09], foil: '#1e1e1e', cap: [0.0158, 0.282, 0.32] },
  decanter: { body: [[0, 0.012], [0.05, 0], [0.056, 0.006], [0.06, 0.04], [0.054, 0.085], [0.034, 0.12], [0.018, 0.142], [0.016, 0.175], [0.025, 0.196]], glass: '#f0f4f0', drink: ['#b56a24', 0.066], label: [0, 0, 0], foil: '', cap: [0, 0, 0] },
} satisfies Record<string, Bottle>
/** Bottles one by one: glass with a wall and a thick foot, the drink filling it up to `fill` (share of its usual level), a paper label wrapped round, a crimped foil or a cap with ribs. `turn` shows the label more or less from the side; `open`: foil cut below the lip and the cork put back by hand. */
export function bottles(s: Stage, spots: { at: V3; kind: keyof typeof BOTTLES; label?: number; turn?: number; fill?: number; open?: boolean }[]): Parts {
  const p = new Parts()
  for (const q of spots) {
    const b: Bottle = BOTTLES[q.kind], one = new Parts(), [col, usual] = b.drink!, top = usual * (q.fill ?? 1), v = vessel(b.body, 0.0027, 0.011, top)
    one.add(solidGlass(s, b.glass, b.clear ?? 0.2), v.glass, v.foot).add(solidGlass(s, col, 0.86), v.drink)
    if (b.label[0]) { const [r, y, h] = b.label; one.add(printed(s), onPrint(at(new THREE.CylinderGeometry(r, r, h, 22, 1, true, -1.65, 3.3), 0, y, 0) as G, 'label', q.label ?? 0)) }
    if (b.cap[0]) {
      const [r, y0, y1] = b.cap, neck = b.body[b.body.length - 3][0] + 0.0004, lip = b.body[b.body.length - 1][1], shut = s.mats.plain({ color: b.foil, rough: 0.34, metal: 0.55 }), cork = s.mats.plain({ color: '#b98f62', rough: 0.9 })
      if (q.kind === 'whiskey' || q.kind === 'gin') one.add(cork, at(cyl(neck - 0.0032, neck - 0.0036, 0.026, 18), 0, lip - 0.012, 0)).add(shut, lathe([[neck - 0.002, lip + 0.0002], [r - 0.0008, lip + 0.0002], [r, lip + 0.0012], [r, y1 - 0.0018], [r - 0.0018, y1], [0, y1]], 30, 0.5)) // stopper: cork in the neck, its head on the lip
      else if (q.open) one.add(shut, lathe([[neck + 0.0002, y0], [neck + 0.0006, y0 + 0.001], [neck + 0.0005, lip - 0.019], [neck + 0.0001, lip - 0.0175]], 26, 0.5)).add(cork, lathe([[0, lip - 0.02], [neck - 0.0034, lip - 0.02], [neck - 0.0034, lip], [neck - 0.0024, lip + 0.004], [neck - 0.0022, lip + 0.0165], [neck - 0.0034, lip + 0.018], [0, lip + 0.0182]], 20, 0.5))
      else one.add(shut, lathe([[neck + 0.0002, y0], [neck + 0.0007, y0 + 0.0012], [neck + 0.0006, lip - 0.0145], [neck + 0.0026, lip - 0.012], [neck + 0.0026, lip - 0.0025], [neck + 0.0012, lip + 0.0006], [0, lip + 0.001]], 26, 0.5))
    }
    if (q.kind === 'decanter') one.add(solidGlass(s, '#f0f4f0', 0.24), lathe([[0, 0.172], [0.0125, 0.174], [0.0146, 0.1955], [0.012, 0.203], [0.026, 0.222], [0.026, 0.236], [0, 0.25]], 8, 0.2))
    p.put(one, q.at, q.turn ?? 0)
  }
  return p
}
const GLASSES: Record<'wine' | 'rocks' | 'flute', { body: [number, number][]; wall: number; floor: number }> = {
  wine: { body: [[0, 0.0035], [0.028, 0.0015], [0.034, 0], [0.0345, 0.0014], [0.022, 0.0045], [0.007, 0.0095], [0.0038, 0.018], [0.0034, 0.05], [0.0038, 0.078], [0.007, 0.0865], [0.018, 0.094], [0.031, 0.112], [0.0385, 0.135], [0.0395, 0.152], [0.037, 0.176], [0.0325, 0.204]], wall: 0.0013, floor: 0.0885 },
  rocks: { body: [[0, 0.0012], [0.034, 0.0005], [0.0372, 0.003], [0.0395, 0.05], [0.0402, 0.088]], wall: 0.0024, floor: 0.0135 }, flute: { body: [[0, 0.002], [0.03, 0.002], [0.004, 0.01], [0.004, 0.09], [0.022, 0.13], [0.024, 0.18], [0.02, 0.23]], wall: 0.0013, floor: 0.093 },
}
export function glasses(s: Stage, kind: keyof typeof GLASSES, spots: V3[], parent: THREE.Object3D) { const q = GLASSES[kind], v = vessel(q.body, q.wall, q.floor); /* stem and base are solid: they bend the light, so they show */ s.field(v.foot, solidGlass(s, '#d3ddd8', 0.55), spots.map((p) => ({ p })), { castShadow: false }, parent); return s.field(v.glass, solidGlass(s, '#f4f8f6', 0.22), spots.map((p) => ({ p })), { castShadow: false }, parent) }
/** Lemons, limes and the like, heaped so that each one touches what carries it. `bowl` is the inside of the bowl as [radius, height] points; returned in the bowl's own coordinates. */
export function heapFruit(s: Stage, bowl: [number, number][], n: number, colors: string[], seed = 1): Parts {
  const r = rng(seed), p = new Parts(), done: [number, number, number, number][] = [], wall = Array.from({ length: 60 }, (_, i) => { const x = (i / 59) * Math.max(...bowl.map((q) => q[0])), j = Math.max(1, bowl.findIndex((q) => q[0] >= x)), [a, b] = [bowl[j - 1], bowl[j]]; return [x, a[1] + ((b[1] - a[1]) * (x - a[0])) / Math.max(1e-6, b[0] - a[0])] })
  for (let i = 0; i < n; i++) {
    const R = 0.027 + r() * 0.004; let best: [number, number, number] = [0, 9, 0]
    // Try a few places and take the lowest: that is where it would roll
    for (let k = 0; k < 40; k++) { const a = r() * TAU, d = Math.sqrt(r()) * 0.09, x = Math.cos(a) * d, z = Math.sin(a) * d; let y = 0; for (const [q, h] of wall) { const e = Math.abs(q - d); if (e < R) y = Math.max(y, h + Math.sqrt(R * R - e * e)) } for (const [X, Y, Z, Q] of done) { const e = Math.hypot(x - X, z - Z); if (e < R + Q) y = Math.max(y, Y + Math.sqrt((R + Q) ** 2 - e * e)) } if (y < best[1]) best = [x, y, z] }
    done.push([...best, R]); const lemon = i % 2 === 0, g = lathe([[0, -1.22], [0.09, -1.2], [0.16, -1.08], [0.45, -0.88], [0.82, -0.5], [0.97, 0], [0.82, 0.5], [0.45, 0.88], [0.14, 1.06], [0.08, 1.14], [0, 1.15]].map(([a, b]) => [a * R, b * R * (lemon ? 1 : 0.86)] as [number, number]), 18, 1.4)
    g.rotateZ(Math.PI / 2 - 0.35 + r() * 0.7); g.rotateY(r() * TAU); p.add(s.mats.plain({ color: colors[i % colors.length], rough: 0.42 }), g.translate(...best))
  }
  return p
}

/** Framed print with a mat, back at z=0. `art` is a surface, or the number of a picture on the printed sheet. */
export function framedArt(s: Stage, w: number, h: number, art: LitMaterial | number, frame: LitMaterial, o: { mat?: number; depth?: number } = {}): Parts {
  const f = 0.018, d = o.depth ?? 0.028, q = o.mat ?? 0.07, p = new Parts(), pic = plane(w - 2 * f - 2 * q, h - 2 * f - 2 * q)
  p.add(frame, at(box(w, f, d, { bevel: 0.002 }), 0, h / 2 - f / 2, d / 2), at(box(w, f, d, { bevel: 0.002 }), 0, -h / 2 + f / 2, d / 2), at(box(f, h - 2 * f, d, { bevel: 0.002 }), w / 2 - f / 2, 0, d / 2), at(box(f, h - 2 * f, d, { bevel: 0.002 }), -w / 2 + f / 2, 0, d / 2))
  if (q > 0) p.add(s.mats.plain({ color: '#f4f1ea', rough: 0.9 }), at(plane(w - 2 * f, h - 2 * f), 0, 0, d * 0.45))
  if (typeof art !== 'number') return p.add(art, at(pic, 0, 0, d * 0.45 + 0.002))
  return p.add(printed(s), at(onPrint(new THREE.PlaneGeometry(w - 2 * f - 2 * q, h - 2 * f - 2 * q), 'picture', art), 0, 0, d * 0.45 + 0.0015))
}
/** Flat television: slim dark case, a screen that is a dark mirror while it is off. Back at z=0, centred. */
export function television(s: Stage, w = 1.67, o: { art?: LitMaterial } = {}): Parts {
  const h = w * 0.5645, p = new Parts()
  p.add(s.mats.plain({ color: '#0b0b0c', rough: 0.38, metal: 0.4 }), at(box(w, h, 0.032, { bevel: 0.003 }), 0, 0, 0.028), at(box(w * 0.5, h * 0.4, 0.02), 0, 0, 0.006))
  return p.add(o.art ?? gloss(s, '#050505', 0.022), at(plane(w - 0.012, h - 0.012), 0, 0.001, 0.0447))
}

// ---- cabinets --------------------------------------------------------------------------------------

/** Shaker front, centred, back at z=0. */
export function shaker(w: number, h: number, t = 0.02, rail = 0.06): G {
  const b = 0.0015, k = Math.min(rail, w * 0.26, h * 0.3)
  if (h < 0.17) return at(box(w, h, t, { bevel: 0.002, grain: 'x' }), 0, 0, t / 2)
  return merge([at(box(k, h, t, { bevel: b, grain: 'y' }), -w / 2 + k / 2, 0, t / 2), at(box(k, h, t, { bevel: b, grain: 'y' }), w / 2 - k / 2, 0, t / 2), at(box(w - 2 * k, k, t, { bevel: b, grain: 'x' }), 0, h / 2 - k / 2, t / 2), at(box(w - 2 * k, k, t, { bevel: b, grain: 'x' }), 0, -h / 2 + k / 2, t / 2), at(box(w - 2 * k + 0.004, h - 2 * k + 0.004, t * 0.5, { bevel: 0, grain: 'y' }), 0, 0, t * 0.25)])
}
/** Bar pull, length along x (or y when upright), standing off the surface at z=0. */
export function pull(len = 0.16, upright = false, r = 0.0055): G {
  const g = merge([at(cyl(r, r, len, 14, 'x', r * 0.3), 0, 0, 0.03), at(cyl(r * 0.85, r * 0.85, 0.03, 10, 'z'), -len * 0.36, 0, 0.015), at(cyl(r * 0.85, r * 0.85, 0.03, 10, 'z'), len * 0.36, 0, 0.015)])
  if (upright) g.rotateZ(Math.PI / 2)
  return g
}
export type Unit = { w: number; kind: 'doors' | 'door' | 'drawers' | 'fridge' | 'panel'; /** No lid under the counter, for a sink */ sink?: boolean; /** Cooler just delivered: racks without bottles */ empty?: boolean }
/** Run of base cabinets along +x from the origin, back at z=0, fronts facing +z. No countertop. */
export function baseCabinets(s: Stage, units: Unit[], o: { paint: LitMaterial; metal: LitMaterial; h?: number; d?: number; toe?: number; slab?: boolean; /** Whether the left and the right end are closed to the floor */ ends?: [boolean, boolean]; /** Lamp strip and lit back panel of the fridge */ on?: LitMaterial; inside?: LitMaterial; /** Fronts hung, pulls still to come */ bare?: boolean }): Parts {
  const p = new Parts(), H = o.h ?? 0.88, D = (o.d ?? 0.6) - 0.02, toe = o.toe ?? 0.1, total = units.reduce((a, u) => a + u.w, 0), g = 0.003, dark = s.mats.plain({ color: '#141414', rough: 0.7 }), fh = H - toe
  const front = (w: number, h: number) => (o.slab ? at(box(w, h, 0.02, { bevel: 0.0015, grain: 'y' }), 0, 0, 0.01) : shaker(w, h))
  // The toe kick is set back at the front only: both ends are closed to the floor in the colour of the fronts
  p.add(dark, at(box(total - 0.036, toe, D - 0.06, { bevel: 0 }), total / 2, toe / 2, (D - 0.06) / 2)).add(o.paint, ...[0.009, total - 0.009].map((q, i) => { const e = (o.ends ?? [true, true])[i] ? D + 0.019 : D - 0.06; return at(box(0.018, toe + 0.001, e, { bevel: 0.001, grain: 'y' }), q, toe / 2, e / 2) }))
  let x = 0
  for (const u of units) {
    const c = x + u.w / 2, y = toe + fh / 2
    if (u.kind === 'fridge') {
      wineCooler(s, p, x, u.w, { paint: o.paint, H, D, toe, on: o.on, inside: o.inside, empty: u.empty })
    } else {
      if (u.sink) p.add(o.paint, ...[0.009, u.w - 0.009].map((q) => at(box(0.018, fh, D, { bevel: 0.001, grain: 'y' }), x + q, y, D / 2)), at(box(u.w - 0.036, fh, 0.018, { bevel: 0, grain: 'y' }), c, y, D - 0.009), at(box(u.w - 0.036, 0.018, D - 0.02, { bevel: 0 }), c, toe + 0.009, D / 2))
      else p.add(o.paint, at(box(u.w, fh, D, { bevel: 0.001, grain: 'y' }), c, y, D / 2))
      if (u.kind === 'drawers') { const hs = [0.36, 0.36, 0.28]; let yy = toe; hs.forEach((q) => { const h = fh * q; p.add(o.paint, at(front(u.w - 2 * g, h - 2 * g), c, yy + h / 2, D)); if (!o.bare) p.add(o.metal, at(pull(Math.min(0.2, u.w * 0.4)), c, yy + h / 2 + (h > 0.2 ? h / 2 - 0.045 : 0), D + 0.02)); yy += h }) }
      else if (u.kind !== 'panel') { const n = u.kind === 'doors' ? 2 : 1, w = u.w / n; for (let i = 0; i < n; i++) { p.add(o.paint, at(front(w - 2 * g, fh - 2 * g), x + w * (i + 0.5), y, D)); if (!o.bare) p.add(o.metal, at(pull(0.16, true), x + w * (i + 0.5) + (n === 2 ? (i ? -1 : 1) : 1) * (w / 2 - 0.032), H - 0.16, D + 0.02)) } }
    }
    x += u.w
  }
  return p
}
/** Built-in wine cooler, left edge at x: a lit black box with beech-fronted racks and bottles lying neck to the door, a slim steel door with smoked glass, and a louvred grille where the toe kick would be. */
function wineCooler(s: Stage, p: Parts, x: number, w: number, o: { paint: LitMaterial; H: number; D: number; toe: number; on?: LitMaterial; inside?: LitMaterial; empty?: boolean }) {
  const { H, D, toe } = o, fh = H - toe, c = x + w / 2, y = toe + fh / 2, W = w - 0.04, f = 0.036, st = s.mats.surface('brushed', { color: '#a8a6a2', rough: 1.1 }), black = s.mats.plain({ color: '#121314', rough: 0.55 }), beech = s.mats.plain({ color: '#b98d5c', rough: 0.6 }), wire = s.mats.plain({ color: '#8d9092', rough: 0.35, metal: 0.6 })
  p.add(o.paint, ...[x + 0.009, x + w - 0.009].map((q) => at(box(0.018, fh, D + 0.019, { bevel: 0.001, grain: 'y' }), q, y, (D + 0.019) / 2)))
  // Liner, back wall that carries the light, lamp behind the door head
  p.add(s.mats.plain({ color: '#8b9092', rough: 0.4 }), ...[-1, 1].map((k) => at(box(0.008, fh, D - 0.03, { bevel: 0 }), c + k * (W / 2 - 0.004), y, (D - 0.03) / 2))).add(black, at(box(W, 0.03, D - 0.01, { bevel: 0 }), c, H - 0.016, D / 2), at(box(W, 0.02, D - 0.01, { bevel: 0 }), c, toe + 0.01, D / 2)).add(o.inside ?? black, at(box(W - 0.016, fh - 0.05, 0.01, { bevel: 0 }), c, y, 0.03))
  if (o.on) p.add(o.on, at(box(W - 0.09, 0.004, 0.01, { bevel: 0 }), c, H - 0.0335, D - 0.05)); p.add(s.mats.plain({ color: '#93a6ad', rough: 0.5 }), at(box(0.026, 0.009, 0.0006, { bevel: 0 }), c + 0.012, H - 0.0195, D + 0.0193), at(box(0.004, 0.004, 0.0006, { bevel: 0 }), c - 0.03, H - 0.0195, D + 0.0193))
  const glass = [s.mats.plain({ color: '#1d2a18', rough: 0.1 }), s.mats.plain({ color: '#2b1c10', rough: 0.1 }), s.mats.plain({ color: '#6b6a3a', rough: 0.12 })], foil = ['#6b1f24', '#1e1e20', '#b99a5b', '#7d7f80', '#2d3a55', '#d8d2c2'], r = rng(17), n = 5, gap = (fh - 0.075) / 5, pitch = (W - 0.05) / n
  const lying = lathe([[0, 0.012], [0.034, 0], [0.0365, 0.004], [0.0365, 0.188], [0.032, 0.21], [0.0195, 0.23], [0.0145, 0.25], [0.0142, 0.292], [0, 0.293]], 18, 0.7), cap = lathe([[0.0149, 0.236], [0.0156, 0.238], [0.0156, 0.311], [0.0142, 0.313], [0, 0.313]], 14, 0.5), punt = lathe([[0.0368, 0.05], [0.0368, 0.14]], 18)
  for (const g of [lying, cap, punt]) g.rotateX(Math.PI / 2)
  for (let i = 0; i < 5; i++) {
    const yy = toe + 0.034 + i * gap; p.add(beech, at(box(W - 0.02, 0.022, 0.013, { bevel: 0.002, grain: 'x' }), c, yy, D - 0.062)); for (const z of [0.09, 0.27, 0.42]) p.add(wire, at(cyl(0.0025, 0.0025, W - 0.018, 6, 'x'), c, yy - 0.002, z)); for (let k = 0; k <= n * 2; k++) p.add(wire, at(cyl(0.0014, 0.0014, D - 0.12, 5, 'z'), x + 0.045 + (k * pitch) / 2, yy, (D - 0.12) / 2 + 0.045))
    for (let k = 0; k < n; k++) { if (o.empty || (i === 1 && k === 3) || (i === 4 && k === 0) || (i === 3 && k === 4)) continue; const X = x + 0.045 + (k + 0.5) * pitch, Y = yy + 0.039, back = (i * 3 + k) % 7 === 5, z = back ? 0.49 : 0.165 + r() * 0.02; p.add(glass[(i + k * 2) % 7 === 3 ? 2 : (i + k) % 3 ? 0 : 1], at(lying.clone(), X, Y, z, 0, back ? Math.PI : 0)).add(s.mats.plain({ color: foil[(i * 2 + k * 3) % 6], rough: 0.36, metal: 0.4 }), at(cap.clone(), X, Y, z, 0, back ? Math.PI : 0)).add(s.mats.plain({ color: '#e6dcc4', rough: 0.8 }), at(punt.clone(), X, Y, z, 0, back ? Math.PI : 0)) }
  }
  // Door: steel frame, smoked glass, bar handle on two posts
  const y0 = toe + 0.004, y1 = H - 0.003, F = W - 0.004; for (const k of [-1, 1]) p.add(st, at(box(f, y1 - y0, 0.034, { bevel: 0.002, grain: 'y' }), c + k * (F / 2 - f / 2), (y0 + y1) / 2, D + 0.002)); for (const q of [y0 + f / 2, y1 - f / 2]) p.add(st, at(box(F - 2 * f, f, 0.034, { bevel: 0.002, grain: 'x' }), c, q, D + 0.002))
  p.add(black, ...[-1, 1].map((k) => at(box(0.004, y1 - y0 - 2 * f, 0.02, { bevel: 0 }), c + k * (F / 2 - f - 0.002), (y0 + y1) / 2, D)), ...[y0 + f + 0.002, y1 - f - 0.002].map((q) => at(box(F - 2 * f, 0.004, 0.02, { bevel: 0 }), c, q, D)))
  p.add(s.mats.glass({ tint: '#a3a9a6', opacity: 0.4, rough: 0.012 }), at(plane(F - 2 * f, y1 - y0 - 2 * f), c, (y0 + y1) / 2, D + 0.006)).add(st, at(cyl(0.0075, 0.0075, 0.52, 18, 'y', 0.002), x + w - 0.04, y + 0.02, D + 0.055), ...[-1, 1].map((k) => at(cyl(0.0055, 0.0055, 0.036, 12, 'z'), x + w - 0.04, y + 0.02 + k * 0.21, D + 0.037)))
  // Grille
  p.add(black, at(box(W, toe - 0.006, 0.006, { bevel: 0 }), c, toe / 2, D - 0.03)); for (let i = 0; i < 6; i++) p.add(st, at(box(W - 0.02, 0.0025, 0.016, { bevel: 0, grain: 'x' }), c, 0.014 + i * ((toe - 0.024) / 5), D - 0.014, 0.55)); for (const k of [-1, 1]) p.add(st, at(box(0.01, toe - 0.008, 0.018, { bevel: 0.001 }), c + k * (W / 2 - 0.005), toe / 2, D - 0.014))
}
/** Undermount sink seen from above: rounded steel bowl w by d, h deep, rim at y=0, with a drain basket. */
export function basin(s: Stage, w: number, d: number, h: number, steel: LitMaterial): Parts {
  const rings: [number, number][] = [[-0.012, 0], [0, -0.0005], [0.0015, -0.004], [0.006, -h + 0.03], [0.011, -h + 0.012], [0.024, -h + 0.003], [0.045, -h], [0.12, -h - 0.004]], P: number[] = [], I: number[] = [], K: string[] = [], n = 40
  rings.forEach(([q, y], j) => { const X = w / 2 - q, Z = d / 2 - q, R = Math.max(0.008, 0.024 - q * 0.05); for (let i = 0; i <= n; i++) { const k = i % n, m = Math.floor(k / 10), a = (m + (k % 10) / 9) * (Math.PI / 2), sx = m === 0 || m === 3 ? 1 : -1, sz = m < 2 ? 1 : -1; P.push(sx * (X - R) + Math.cos(a) * R, y, sz * (Z - R) + Math.sin(a) * R); K.push(`${j},${k}`); if (j && i < n) { const A = (j - 1) * (n + 1) + i, B = A + n + 1; I.push(A, B + 1, A + 1, A, B, B + 1) } } })
  const c = P.length / 3; P.push(0, -h - 0.006, 0); K.push('c'); const b = (rings.length - 1) * (n + 1); for (let i = 0; i < n; i++) I.push(b + i, c, b + i + 1)
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); smoothNormals(g, K)
  return new Parts().add(steel, metricUV(g, 'x'), at(lathe([[0.024, 0], [0.041, 0.0015], [0.045, 0.0005], [0.046, -0.003]], 28), 0, -h - 0.004, -d * 0.1)).add(s.mats.plain({ color: '#1a1a1a', rough: 0.5 }), at(cyl(0.027, 0.027, 0.002, 20), 0, -h - 0.0042, -d * 0.1)).add(steel, at(lathe([[0, 0.012], [0.006, 0.011], [0.007, 0.002], [0.016, 0.001], [0.018, -0.002]], 18), 0, -h - 0.003, -d * 0.1))
}
/**
 * Moulded six-panel door, hinge edge at x=0, foot at y=0, face at z=0 looking toward +z, `t` thick. Every panel has a run of sticking round it,
 * a flat groove, and a raised field with bevelled edges.
 */
export function panelDoor(w: number, h: number, t = 0.035): G {
  const st = 0.112, mid = 0.098, cw = (w - 2 * st - mid) / 2, rows: [number, number][] = [[0.235, h * 0.41], [h * 0.41 + 0.15, h * 0.785], [h * 0.785 + 0.1, h - 0.115]], cols: [number, number][] = [[st, st + cw], [w - st - cw, w - st]], P: number[] = [], b = 0.002
  const quad = (A: V3, B: V3, C: V3, D: V3) => P.push(...A, ...B, ...C, ...A, ...C, ...D), face = (x0: number, y0: number, x1: number, y1: number, z = 0) => quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z])
  /** Ring of four mitred slopes between two inset rectangles */
  const ring = (r: [number, number, number, number], a: number, za: number, c: number, zc: number) => { const q = (i: number, z: number): V3[] => [[r[0] + i, r[1] + i, z], [r[2] - i, r[1] + i, z], [r[2] - i, r[3] - i, z], [r[0] + i, r[3] - i, z]], A = q(a, za), C = q(c, zc); for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; quad(A[i], A[j], C[j], C[i]) } }
  face(b, b, st, h - b); face(w - st, b, w - b, h - b); let y = b; for (const [a, c] of rows) { face(st, y, w - st, a); face(st + cw, a, st + cw + mid, c); y = c } face(st, y, w - st, h - b)
  const cutIn = rows.flatMap(([a, c]) => cols.map(([p, q]) => [p, a, q, c] as [number, number, number, number]))
  for (const r of cutIn) { const F: [number, number][] = [[0, 0], [0.0015, -0.0022], [0.005, -0.0034], [0.0095, -0.0062], [0.0125, -0.0092], [0.0205, -0.0094], [0.0225, -0.0082], [0.05, -0.0028], [0.0512, -0.0016]]; for (let i = 1; i < F.length; i++) ring(r, F[i - 1][0], F[i - 1][1], F[i][0], F[i][1]); const e = F[F.length - 1]; face(r[0] + e[0], r[1] + e[0], r[2] - e[0], r[3] - e[0], e[1]) }
  ring([0, 0, w, h], 0, -b, b, 0)
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); metricUV(g, 'y'); const idx = Array.from({ length: P.length / 3 }, (_, i) => i); g.setIndex(idx)
  return merge([g, at(box(w, h, t - b - 0.0125, { bevel: 0, grain: 'y' }), w / 2, h / 2, -(t + b + 0.0125) / 2), ...[-1, 1].map((k) => at(box(0.012, h, 0.0125, { bevel: 0, grain: 'y' }), k < 0 ? 0.0061 : w - 0.0061, h / 2, -b - 0.0063)), ...[-1, 1].map((k) => at(box(w - 0.024, 0.02, 0.0125, { bevel: 0 }), w / 2, k < 0 ? 0.0101 : h - 0.0101, -b - 0.0063))])
}
/** Round knob on a 2 1/2 inch rosette with its keyhole-free privacy pin, on the face z=0 looking toward +z */
export const knob = (): G => { const g = merge([lathe([[0, 0], [0.0318, 0], [0.0318, 0.003], [0.029, 0.0058], [0.02, 0.0076], [0.0125, 0.0092], [0.011, 0.016], [0.011, 0.028], [0.0165, 0.034], [0.0245, 0.041], [0.0268, 0.049], [0.0245, 0.0565], [0.016, 0.0612], [0, 0.0625]], 36, 0.5)]); g.rotateX(Math.PI / 2); return g }
/** Bar or kitchen faucet with a high arc, spout toward +z. */
export function faucet(h = 0.34): G { return merge([at(cyl(0.024, 0.026, 0.02, 24, 'y', 0.003), 0, 0.01, 0), pipe([[0, 0, 0], [0, h, 0], [0, h, 0.17], [0, h - 0.13, 0.17]], 0.0105, 0.085, 14), at(cyl(0.013, 0.013, 0.05, 18, 'y', 0.002), 0, h - 0.13, 0.17), at(cyl(0.005, 0.005, 0.075, 10, 'x'), 0.045, 0.07, 0)]) }

// ---- plants ----------------------------------------------------------------------------------------

/** One leaf along +y from the origin, folded along its midrib and curling over. */
export function leaf(len: number, wid: number, curl = 0.5, seg = 5): G {
  const P: number[] = [], U: number[] = [], I: number[] = []
  for (let i = 0; i <= seg; i++) { const t = i / seg, a = curl * t * t, w = wid * 0.5 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.04 + t * 0.96)), 0.75) * (1 - 0.25 * t), y = len * t * Math.cos(a * 0.6), z = -len * t * Math.sin(a * 0.6); for (const s of [-1, 0, 1]) { P.push(s * w, y, z + Math.abs(s) * w * 0.35); U.push(t * len, s * w) } }
  for (let i = 0; i < seg; i++) for (const s of [0, 1]) { const a = i * 3 + s, b = a + 3; I.push(a, a + 1, b + 1, a, b + 1, b) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals()
  return g
}
export interface PlantOptions { kind: 'olive' | 'fig' | 'trail' | 'snake'; h?: number; seed?: number; density?: number; pot?: LitMaterial | null }
/** Potted plant with instanced leaves. Origin at the floor. */
export function plant(s: Stage, o: PlantOptions): THREE.Group {
  const r = rng(o.seed ?? 1), k = o.density ?? 1, h = o.h ?? 1.6, items: FieldItem[] = [], p = new Parts(), wood = s.mats.surface('bark', { color: '#b7a48c', scale: 0.4 }), H = o.kind === 'snake' ? 0.26 : o.kind === 'trail' ? 0.13 : h * 0.2, R = o.kind === 'trail' ? 0.075 : H * 0.62
  if (o.pot !== null) p.add(o.pot ?? s.mats.surface('plaster', { color: '#d9d2c6' }), lathe([[0, 0], [R * 0.72, 0], [R * 0.78, 0.01], [R, H * 0.96], [R, H], [R * 0.9, H], [R * 0.86, H * 0.88]], 44, 0.6))
  p.add(o.kind === 'trail' ? s.mats.plain({ color: '#2a211a', rough: 0.95 }) : s.mats.surface('soil'), at(cyl(R * 0.88, R * 0.88, 0.01, 28), 0, H * 0.88, 0))
  const greens = o.kind === 'olive' ? ['#75845f', '#8b9876', '#5f7050', '#a3ad8f'] : ['#3f6233', '#4e7440', '#345429', '#5d8348'], put = (q: V3, rot: V3, sc: number) => items.push({ p: q, r: rot, s: sc, color: greens[Math.floor(r() * 4)] })
  if (o.kind === 'snake') for (let i = 0; i < 16; i++) { const a = r() * TAU, d = Math.sqrt(r()) * R * 0.6; put([Math.cos(a) * d, H * 0.86, Math.sin(a) * d], [(r() - 0.5) * 0.35, r() * TAU, (r() - 0.5) * 0.35], (h - H) * (0.55 + r() * 0.5)) }
  else if (o.kind === 'trail') for (let i = 0; i < 11 * k + 4; i++) {
    const a = r() * TAU, len = 0.12 + r() * h, n = Math.ceil(len / 0.028), dx = Math.cos(a), dz = Math.sin(a)
    for (let j = 0; j < n; j++) { const t = (j / n) * len, out = Math.min(t, 0.1), y = H + 0.03 * Math.sin(Math.min(1, t / 0.1) * Math.PI) - Math.max(0, t - 0.09); put([dx * (R * 0.7 + out) + (r() - 0.5) * 0.03, y, dz * (R * 0.7 + out) + (r() - 0.5) * 0.03], [1.9 + (r() - 0.5) * 1.1, a + (r() - 0.5) * 2, (r() - 0.5) * 1.2], 0.03 + r() * 0.022) }
  } else {
    const stems = o.kind === 'fig' ? 3 : 2, tips: THREE.Vector3[][] = []
    for (let i = 0; i < stems; i++) {
      const a = (i / stems) * TAU + r(), top = h * (0.72 + r() * 0.2), b: V3[] = [[Math.cos(a) * 0.02, H * 0.85, Math.sin(a) * 0.02], [Math.cos(a) * 0.05, H + (top - H) * 0.4, Math.sin(a) * 0.05], [Math.cos(a) * 0.1, top, Math.sin(a) * 0.1]]
      p.add(wood, tube(b, h * 0.009, { radial: 8 })); tips.push(b.map((q) => new THREE.Vector3(...q)))
    }
    const nb = Math.round((o.kind === 'fig' ? 9 : 26) * (0.5 + 0.5 * k))
    for (let i = 0; i < nb; i++) {
      const st = tips[i % stems], t = 0.32 + 0.68 * (i / nb), base = st[1].clone().lerp(st[2], Math.max(0, (t - 0.32) / 0.68)), a = i * 2.4 + r(), up = 0.5 + r() * 0.7, len = h * (o.kind === 'fig' ? 0.16 : 0.24) * (1.15 - 0.45 * t) * (0.8 + r() * 0.4)
      const tip = base.clone().add(new THREE.Vector3(Math.cos(a) * len, up * len, Math.sin(a) * len)), mid = base.clone().lerp(tip, 0.5).add(new THREE.Vector3(0, len * 0.1, 0))
      p.add(wood, tube([base.toArray() as V3, mid.toArray() as V3, tip.toArray() as V3], h * 0.0028, { radial: 5, seg: 6 }))
      const nl = Math.round((o.kind === 'fig' ? 7 : 19) * (0.45 + 0.55 * k))
      for (let j = 0; j < nl; j++) { const u = 0.15 + (0.85 * (j + r() * 0.5)) / nl, q = base.clone().lerp(mid, Math.min(1, u * 2)).lerp(tip, Math.max(0, u * 2 - 1)), la = o.kind === 'olive' ? a + (j % 2 ? 1.1 : -1.1) + (r() - 0.5) * 0.8 : r() * TAU; put([q.x, q.y, q.z], [0.9 + (r() - 0.5) * 0.9, -la + Math.PI / 2, (r() - 0.5) * 0.7], h * (o.kind === 'fig' ? 0.13 : 0.036) * (0.75 + r() * 0.5)) }
    }
  }
  const g = p.group(s), shape = { olive: leaf(1, 0.24, 0.5, 3), fig: leaf(1, 0.62, 0.9, 6), trail: leaf(1, 0.85, 0.7, 4), snake: leaf(1, 0.1, 0.25, 7) }[o.kind]
  s.field(shape, s.mats.plain({ color: '#ffffff', rough: 0.5, side: THREE.DoubleSide }), items, {}, g)
  return g
}
/** Dry branches or pampas for a tall vase, merged tubes from the origin upward. */
export function branches(n = 7, h = 0.7, seed = 2): G {
  const r = rng(seed), g: G[] = []
  for (let i = 0; i < n; i++) { const a = r() * TAU, l = h * (0.7 + r() * 0.4), s = 0.1 + r() * 0.22, b: V3 = [Math.cos(a) * s * l, l, Math.sin(a) * s * l], m: V3 = [b[0] * 0.35, l * 0.55, b[2] * 0.35]; g.push(tube([[0, 0, 0], m, b], 0.0022, { radial: 5, seg: 12 })); const stem = new THREE.CatmullRomCurve3([[0, 0, 0], m, b].map((v) => new THREE.Vector3(...(v as V3))), false, 'centripetal'); for (let j = 0; j < 4; j++) { const t = 0.45 + 0.13 * j, q = stem.getPoint(t).toArray() as V3, c = a + (r() - 0.5) * 3, e = 0.08 + r() * 0.08; g.push(tube([q, [q[0] + Math.cos(c) * e, q[1] + e * 1.1, q[2] + Math.sin(c) * e]], 0.0014, { straight: true, seg: 1, radial: 4 })) } }
  return merge(g)
}

/** Curtain panel hanging in ripple folds, top at y=h, centred on x. Double-sided material. */
export function curtain(w: number, h: number, folds = 7, depth = 0.045): G {
  const g = new THREE.PlaneGeometry(w, h, folds * 10, 10), pos = g.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), y = pos.getY(i) + h / 2, a = (x / w) * folds * TAU; pos.setXYZ(i, x + 0.012 * Math.sin(a * 2), y, depth * Math.sin(a) * (0.75 + 0.25 * (1 - y / h)) + 0.006 * Math.sin(a * 0.5 + y * 3)) }
  g.computeVertexNormals(); return g
}

// ---- game room -------------------------------------------------------------------------------------

/** Eight-foot pool table, long side along x, with a rack of balls and two cues. */
export function poolTable(s: Stage, o: { wood: LitMaterial; cloth: LitMaterial; metal: LitMaterial }): Parts {
  const p = new Parts(), L = 2.24, W = 1.12, rail = 0.13, top = 0.79, dark = s.mats.plain({ color: '#0f0e0d', rough: 0.75 }), OL = L + 2 * rail + 0.1, OW = W + 2 * rail + 0.1
  p.add(o.cloth, at(box(L + 0.08, 0.02, W + 0.08, { bevel: 0 }), 0, top - 0.045, 0))
  for (const z of [-1, 1]) {
    p.add(o.wood, at(box(OL - 0.001, 0.045, rail, { bevel: 0.01, grain: 'x' }), 0, top, z * (W / 2 + 0.05 + rail / 2)), at(box(OL - 0.1, 0.2, 0.035, { bevel: 0.004, grain: 'x' }), 0, top - 0.125, z * (OW / 2 - 0.045)))
    for (const x of [-1, 1]) p.add(o.cloth, at(cushionRail(L / 2 - 0.13), x * (L / 4 + 0.005), top, z * (W / 2 + 0.05), 0, z > 0 ? 0 : Math.PI))
  }
  for (const x of [-1, 1]) p.add(o.wood, at(box(rail, 0.0455, W + 0.1, { bevel: 0.01, grain: 'z' }), x * (L / 2 + 0.05 + rail / 2), top, 0), at(box(0.035, 0.2, OW - 0.1, { bevel: 0.004, grain: 'z' }), x * (OL / 2 - 0.045), top - 0.125, 0)).add(o.cloth, at(cushionRail(W - 0.17), x * (L / 2 + 0.05), top, 0, 0, x > 0 ? Math.PI / 2 : -Math.PI / 2))
  const pocket = lathe([[0, -0.11], [0.05, -0.1], [0.064, -0.02], [0.066, 0.0245], [0.052, 0.0245], [0.05, -0.015], [0, -0.05]], 24)
  for (const [x, z] of [[-1, -1], [0, -1], [1, -1], [-1, 1], [0, 1], [1, 1]]) p.add(dark, at(pocket.clone(), x * (L / 2 + 0.045), top, z * (W / 2 + (x ? 0.045 : 0.07))))
  for (const x of [-1, 1]) for (const z of [-1, 1]) p.add(o.wood, at(lathe([[0, 0], [0.05, 0], [0.056, 0.012], [0.042, 0.05], [0.058, 0.2], [0.075, 0.42], [0.085, 0.52], [0.09, 0.57], [0, 0.57]], 6, 0.2), x * (OL / 2 - 0.2), 0, z * (OW / 2 - 0.18)))
  p.add(dark, at(box(OL - 0.16, 0.05, OW - 0.16, { bevel: 0 }), 0, top - 0.2, 0))
  for (let i = -3; i <= 3; i++) if (i) for (const z of [-1, 1]) p.add(s.mats.plain({ color: '#e9e2d0', rough: 0.4 }), at(cyl(0.006, 0.006, 0.002, 12), (i * L) / 8, top + 0.0232, z * (W / 2 + 0.05 + rail * 0.55)))
  const cols = ['#e0b21f', '#1f3f9a', '#b8231d', '#4b2a78', '#d9601f', '#1b6b3b', '#6e1a1f', '#101010'], ball = (x: number, z: number, c: string) => p.add(s.mats.plain({ color: c, rough: 0.12, clearcoat: 1 }), at(new THREE.SphereGeometry(0.0286, 20, 14), x, top - 0.035 + 0.0286, z)); let n = 0
  for (let r = 0; r < 5; r++) for (let i = 0; i <= r; i++) ball(0.5 + r * 0.0498, (i - r / 2) * 0.0575, cols[(n += 3) % 8])
  ball(-0.62, 0.05, '#f3efe4')
  const cue = () => merge([at(cyl(0.0062, 0.0105, 0.78, 14, 'x', 0.001), -0.36, 0, 0), at(cyl(0.0105, 0.0145, 0.68, 14, 'x', 0.001), 0.37, 0, 0)])
  return p.add(s.mats.surface('oakNatural'), at(cue(), -0.1, top + 0.034, 0.52, 0, 0.09, 0.0))
}
/** Cloth-covered cushion nose, length along x, nose toward -z. */
const cushionRail = (len: number) => { const g = extrude([[0, -0.035], [0, 0.021], [-0.05, 0.012], [-0.05, 0.002], [-0.02, -0.035]], len, { grain: 'z' }); g.rotateY(-Math.PI / 2); return metricUV(g, 'x') }

// ---- gym -------------------------------------------------------------------------------------------

const plateDisc = (r: number, t = 0.035) => { const g = lathe([[0.026, -t * 0.35], [r * 0.4, -t * 0.35], [r * 0.45, -t * 0.2], [r * 0.82, -t * 0.2], [r * 0.86, -t / 2], [r - 0.004, -t / 2], [r, -t * 0.35], [r, t * 0.35], [r - 0.004, t / 2], [r * 0.86, t / 2], [r * 0.82, t * 0.2], [r * 0.45, t * 0.2], [r * 0.4, t * 0.35], [0.026, t * 0.35]], 40); g.rotateZ(Math.PI / 2); return g }
/** Power rack with a loaded bar, bar along x, lifter faces +z. */
export function powerRack(s: Stage, o: { frame: LitMaterial; steel: LitMaterial; rubber: LitMaterial }): Parts {
  const p = new Parts(), W = 1.12, D = 1.05, H = 2.12, u = 0.07, bar = (l: number, a: Axis, x: number, y: number, z: number) => p.add(o.frame, at(box(a === 'x' ? l : u, a === 'y' ? l : u, a === 'z' ? l : u, { bevel: 0.006 }), x, y, z))
  for (const x of [-W / 2, W / 2]) { for (const z of [-D / 2, D / 2]) { bar(H, 'y', x, H / 2, z); for (let i = 0; i < 14; i++) p.add(s.mats.plain({ color: '#050505', rough: 0.9 }), at(cyl(0.011, 0.011, u + 0.002, 10, 'z'), x, 0.5 + i * 0.1, z)) } bar(D - u, 'z', x, 0.05, 0); bar(D - u, 'z', x, H - 0.05, 0); p.add(o.steel, at(cyl(0.022, 0.022, D - u, 16, 'z'), x, 0.72, 0)) }
  bar(W - u, 'x', 0, 0.05, -D / 2); bar(W - u, 'x', 0, H - 0.05, -D / 2); p.add(o.steel, at(cyl(0.017, 0.017, W, 16, 'x'), 0, H - 0.05, D / 2))
  const y = 1.32, z = D / 2 + 0.075
  for (const x of [-W / 2, W / 2]) p.add(o.steel, at(box(0.05, 0.09, 0.07, { bevel: 0.004 }), x, y - 0.045, z - 0.005), at(box(0.05, 0.06, 0.012, { bevel: 0.003 }), x, y + 0.01, z + 0.03))
  p.add(o.steel, at(cyl(0.0145, 0.0145, 1.31, 18, 'x'), 0, y + 0.016, z), at(cyl(0.025, 0.025, 0.42, 20, 'x', 0.002), -0.88, y + 0.016, z), at(cyl(0.025, 0.025, 0.42, 20, 'x', 0.002), 0.88, y + 0.016, z))
  for (const k of [-1, 1]) { p.add(o.rubber, at(plateDisc(0.225), k * 0.72, y + 0.016, z), at(plateDisc(0.225), k * 0.76, y + 0.016, z), at(plateDisc(0.16, 0.028), k * 0.797, y + 0.016, z)); p.add(o.steel, at(cyl(0.024, 0.024, 0.3, 16, 'x', 0.002), k * (W / 2 + 0.17), 0.52, -D / 2)); p.add(o.rubber, at(plateDisc(0.225), k * (W / 2 + 0.09), 0.52, -D / 2), at(plateDisc(0.225), k * (W / 2 + 0.13), 0.52, -D / 2)) }
  return p
}
export function gymBench(o: { frame: LitMaterial; pad: LitMaterial }): Parts {
  const p = new Parts(); p.add(o.pad, at(soft(0.28, 0.075, 0.86, { r: 0.025, mid: 3 }), 0, 0.42, -0.2), at(soft(0.28, 0.075, 0.33, { r: 0.025, mid: 3 }), 0, 0.42, 0.42))
  return p.add(o.frame, at(box(0.06, 0.06, 1.15, { bevel: 0.005 }), 0, 0.35, 0), at(box(0.48, 0.05, 0.06, { bevel: 0.005 }), 0, 0.025, -0.52), at(box(0.38, 0.05, 0.06, { bevel: 0.005 }), 0, 0.025, 0.52), at(box(0.06, 0.32, 0.06, { bevel: 0.005 }), 0, 0.19, -0.52), at(box(0.06, 0.32, 0.06, { bevel: 0.005 }), 0, 0.19, 0.52))
}
/** Three-tier rack of round dumbbells, length along x, facing +z. */
export function dumbbellRack(o: { frame: LitMaterial; steel: LitMaterial; rubber: LitMaterial; w?: number }): Parts {
  const p = new Parts(), W = o.w ?? 1.9
  for (const x of [-1, 1]) p.add(o.frame, at(box(0.05, 0.92, 0.07, { bevel: 0.005 }), x * (W / 2), 0.47, -0.16, 0.12), at(box(0.05, 0.05, 0.56, { bevel: 0.005 }), x * (W / 2), 0.025, 0))
  for (let t = 0; t < 3; t++) {
    const y = 0.2 + t * 0.31, z = 0.13 - t * 0.1, n = 6 + t, r = 0.072 - t * 0.011
    p.add(o.frame, at(box(W, 0.012, 0.035, { bevel: 0.002 }), 0, y, z + 0.09, 0.35), at(box(W, 0.012, 0.035, { bevel: 0.002 }), 0, y + 0.035, z - 0.09, 0.35), at(box(0.04, 0.03, 0.3), -W / 2, y, z - 0.03, 0.2), at(box(0.04, 0.03, 0.3), W / 2, y, z - 0.03, 0.2))
    for (let i = 0; i < n; i++) { const x = -W / 2 + ((i + 0.5) * W) / n; for (const e of [-1, 1]) p.add(o.rubber, at(cyl(r, r, 0.085 - t * 0.012, 26, 'z', 0.008), x, y + 0.035 + r * 0.85 - e * 0.019, z + e * 0.1, 0.19)); p.add(o.steel, at(cyl(0.015, 0.015, 0.16, 14, 'z'), x, y + 0.035 + r * 0.85, z, 0.19)) }
  }
  return p
}
export function kettlebell(r = 0.1): G { return merge([at(new THREE.SphereGeometry(r, 28, 20), 0, r * 0.94, 0), at(cyl(r * 0.62, r * 0.66, 0.02, 24), 0, 0.01, 0), tube([[-r * 0.62, r * 1.6, 0], [-r * 0.72, r * 2.25, 0], [-r * 0.36, r * 2.62, 0], [r * 0.36, r * 2.62, 0], [r * 0.72, r * 2.25, 0], [r * 0.62, r * 1.6, 0]], r * 0.17, { radial: 12, seg: 30 })].map((g) => metricUV(g))) }
/** Folding treadmill, runner faces +z. */
export function treadmill(s: Stage, o: { frame: LitMaterial; steel: LitMaterial; glow: LitMaterial }): Parts {
  const p = new Parts(), k = s.mats.plain({ color: '#17181a', rough: 0.6 })
  p.add(k, at(box(0.5, 0.02, 1.45, { bevel: 0.002 }), 0, 0.17, -0.1)).add(o.frame, at(softBox(0.88, 0.16, 0.42, 0.05), 0, 0.13, 0.72), at(box(0.78, 0.09, 1.5, { bevel: 0.01 }), 0, 0.115, -0.1))
  for (const x of [-1, 1]) p.add(o.steel, at(box(0.1, 0.02, 1.5, { bevel: 0.004 }), x * 0.32, 0.172, -0.1)).add(o.frame, tube([[x * 0.4, 0.12, 0.72], [x * 0.41, 0.7, 0.72], [x * 0.4, 1.12, 0.62]], 0.032, { radial: 12 }), pipe([[x * 0.4, 1.08, 0.62], [x * 0.4, 0.98, 0.18], [x * 0.4, 0.88, 0.1]], 0.022, 0.06, 12))
  return p.add(o.frame, at(softBox(0.86, 0.3, 0.06, 0.025), 0, 1.26, 0.64, -0.35)).add(o.glow, at(plane(0.5, 0.2, 'z', { flip: true }), 0, 1.26, 0.606, -0.35))
}

// ---- blown glass, bent steel ------------------------------------------------------------------------

/** Glass with two real surfaces, for things one sees through from both sides. The path tracer bends light in it (tools/pathtrace.py), so edges draw dark lines and a foot looks thick. `through`: colour one wall, or a whole filled bottle, lets pass. */
function solidGlass(s: Stage, through: string, opacity: number): LitMaterial {
  let own = SOLID.get(s.mats); if (!own) SOLID.set(s.mats, (own = new Map())); const key = through + opacity; let m = own.get(key)
  if (!m) { m = s.mats.copy(s.mats.glass({ tint: through, opacity, rough: 0.012 })); m.name = 'solidGlass'; m.userData = { glass: true }; own.set(key, m) } return m
}
const SOLID = new WeakMap<MaterialSet, Map<string, LitMaterial>>()
/**
 * A vessel from its outer profile, foot to rim: `foot`: the solid glass below `floor`, `glass`: outside and inside of the wall above `level`,
 * `drink`: the part filled up to `level`, taken as one body with the wall round it. Together they close one skin.
 */
function vessel(body: [number, number][], wall: number, floor: number, level = 0): { foot: G; glass: G; drink: G } {
  const cut = (l: [number, number][], y: number): [[number, number][], [number, number][]] => { const i = l.findIndex((q, k) => k > 1 && l[k - 1][1] <= y && q[1] > y); if (i < 0) return [l, []]; const [a, b] = [l[i - 1], l[i]], m: [number, number] = [a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]), y]; return [[...l.slice(0, i), m], [m, ...l.slice(i)]] }
  const base = Math.max(floor, level), [low, up] = cut(body, base), [foot, full] = level > floor ? cut(low, floor) : [low, []], rim = up[up.length - 1], inner = up.slice(0, -1).reverse().map(([r, y]): [number, number] => [Math.max(0.0015, Math.min(r, y > rim[1] - 0.018 ? rim[0] : 9) - wall), y]), end = inner[inner.length - 1], w = wall * 0.5
  // lip rounded over; the corner at the bottom inside is a curve, or a straight line of liquid
  const skin: [number, number][] = [...up.slice(0, -1), [rim[0], rim[1] - w * 0.8], [rim[0] - w * 0.4, rim[1]], [rim[0] - wall + w * 0.4, rim[1]], [rim[0] - wall, rim[1] - w * 0.8], ...inner.slice(0, -1), ...(level > floor ? [end] : ([[end[0], end[1] + 0.004], [end[0] * 0.93, end[1] + 0.0012], [end[0] * 0.8, end[1]], [0, end[1]]] as [number, number][]))]
  return { foot: lathe(foot, 56, 0.9), glass: lathe(skin, 56, 0.9), drink: full.length ? merge([lathe(full, 56, 0.9), lathe([[end[0], level], [0, level]], 40)]) : new THREE.BufferGeometry() }
}
/** Bent flat bar: side view of its middle line as [out, up] points, thickness, width; stands in the plane x = 0 with `out` along -z */
function strap(line: [number, number][], t: number, w: number): G {
  const P: [number, number][] = [], n = line.length; line.forEach((q, i) => { if (!i || i === n - 1) { P.push(q); return } const a = line[i - 1], b = line[i + 1], la = Math.hypot(a[0] - q[0], a[1] - q[1]), lb = Math.hypot(b[0] - q[0], b[1] - q[1]), k = Math.min(0.012, la * 0.45, lb * 0.45), A = [q[0] + ((a[0] - q[0]) * k) / la, q[1] + ((a[1] - q[1]) * k) / la], B = [q[0] + ((b[0] - q[0]) * k) / lb, q[1] + ((b[1] - q[1]) * k) / lb]; for (let j = 0; j <= 5; j++) { const u = j / 5; P.push([(1 - u) ** 2 * A[0] + 2 * u * (1 - u) * q[0] + u * u * B[0], (1 - u) ** 2 * A[1] + 2 * u * (1 - u) * q[1] + u * u * B[1]]) } })
  const N = P.map((_, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l] }), side = (k: number) => P.map((q, i): [number, number] => [q[0] + (N[i][0] * k * t) / 2, q[1] + (N[i][1] * k * t) / 2])
  const g = extrude([...side(1), ...side(-1).reverse()], w, { bevel: 0.0009 }); g.rotateY(Math.PI / 2); return g
}
/** Where the two back brackets of a stool stand: angle from straight behind, and how far from the axis of the back its outer face is */
const STRAP = 0.36, SHELL = 0.225 + 0.018
/** Low back of a stool, leather over foam: pressed in a little where the brackets are screwed on, drawn tight round them */
const stoolBack = (): G => soft(0.72, 0.2, 0.036, { r: 0.017, seg: 3, mid: [44, 12, 1], shape: (p, u) => {
  const a = p.x / 0.225, k = [-1, 1].reduce((m, q) => { const d = Math.abs(p.x - q * STRAP * 0.225), y = Math.max(0, p.y - 0.045); return Math.max(m, Math.exp(-((Math.max(0, d - 0.011) / 0.011) ** 2) - (y / 0.012) ** 2)) }, 0), pull = 0.0011 * Math.sin(p.x * 95 + p.y * 40) * Math.sin(p.y * 60 + 1)
  const q = 0.225 + p.z + (u.z > 0.2 ? pull - 0.0042 * k : 0); p.y -= 0.07 * Math.abs(u.x) ** 2.2 * (u.y + 1) * 0.5; p.set(-Math.sin(a) * q, p.y, -Math.cos(a) * q)
} })
/** Two steel brackets, 28 by 5 mm: bolted flat under the seat plate, out past the cushion, up its back and on to the shell with two screws each. Same frame as the stool, seat at height H. */
function stoolStraps(H: number): G[] {
  return [-1, 1].flatMap((k) => { const a = k * STRAP, put = (g: G) => at(at(g, 0, 0, 0, 0, a), 0, 0, 0.02), screw = (out: number, y: number) => put(at(lathe([[0.0062, 0], [0.0062, 0.0012], [0.0046, 0.0032], [0.0026, 0.0037], [0.0026, 0.0016], [0, 0.0016]], 18, 0.5), 0, y, -out, -Math.PI / 2))
    return [put(strap([[0.13, H - 0.0535], [0.262, H - 0.0535], [0.262, H + 0.045], [SHELL + 0.0002, H + 0.088], [SHELL + 0.0002, H + 0.217]], 0.005, 0.028)), screw(SHELL + 0.0027, H + 0.13), screw(SHELL + 0.0027, H + 0.193), put(at(cyl(0.0068, 0.0068, 0.005, 6), 0, H - 0.0585, -0.15)), put(at(cyl(0.0068, 0.0068, 0.005, 6), 0, H - 0.0585, -0.2))] })
}
