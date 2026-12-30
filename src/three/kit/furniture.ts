import * as THREE from 'three'
import { at, box, cyl, extrude, lathe, merge, mergeGeometries, metricUV, pipe, plane, rng, softBox, tube, type Axis, type V3 } from './geo'
import { clamp01, type FieldItem, type Stage } from '../engine/stage'
import type { LitMaterial, MaterialSet } from '../engine/materials'

type G = THREE.BufferGeometry
const TAU = Math.PI * 2

/**
 * Geometry collected by material, emitted as one merged mesh per material. Furniture builders return Parts,
 * so a row of stools or a whole shelf of objects can be put together and still cost only a few draw calls.
 */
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
      const k = s.mesh(merge(g), m); if (m.emissive.getHex() !== 0) k.castShadow = false; o.add(k)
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

/** Seat or back cushion: crowned faces, soft edges with sewn welts, a hollow where people sit and creases running from it. Thickness is `h`. */
export function cushion(w: number, h: number, d: number, seed = 1, puff = 0.03): G {
  const r = Math.min(0.05, h * 0.42), sx = 0.18 * Math.sin(seed * 5.3), sz = 0.16 * Math.sin(seed * 3.1 + 1)
  const shape = (p: THREE.Vector3, u: THREE.Vector3) => {
    const c = (1 - u.x ** 4) * (1 - u.z ** 4), e = Math.max(Math.abs(u.x), Math.abs(u.z)), a = Math.atan2(u.z - sz, u.x - sx), q = Math.hypot(u.x - sx, u.z - sz), top = u.y > 0 ? 1 : 0.3
    const sit = 0.011 * Math.exp(-q * q * 3.2), crease = 0.0032 * Math.sin(a * 7 + seed * 2.7 + 1.6 * Math.sin(q * 5 + seed)) * clamp01(q * 1.6) * (1 - 0.4 * e), roll = 0.0028 * Math.sin(p.x * 19 + seed * 3 + p.z * 7) * Math.sin(p.z * 23 + seed) * (0.4 + e)
    p.y += Math.sign(u.y) * Math.min(1, Math.abs(u.y) * 1.4) * (puff * c + (crease - sit) * top + roll)
    // Fabric between the welts bellies out, and never runs dead straight
    const belly = 1 - Math.min(1, u.y * u.y); p.x *= 1 + (0.014 * (1 - u.z * u.z) + 0.004 * Math.sin(p.z * 31 + seed * 4)) * belly; p.z *= 1 + (0.014 * (1 - u.x * u.x) + 0.004 * Math.sin(p.x * 27 + seed * 6)) * belly
  }
  return merge([soft(w, h, d, { r, seg: 3, mid: [20, 2, 20], shape }), ...welts(w, h, d, r, shape)])
}

/** Throw pillow standing in the XY plane: pinched corners, full belly. Origin at the centre. */
export function pillow(w = 0.5, h = 0.5, t = 0.17, seed = 1): G {
  const N = 26, P: number[] = [], U: number[] = [], I: number[] = [], K: string[] = []
  for (const s of [1, -1]) {
    const b = P.length / 3
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
      const u = Math.sin(((i / N) * 2 - 1) * 1.45) / Math.sin(1.45), v = Math.sin(((j / N) * 2 - 1) * 1.45) / Math.sin(1.45)
      const belly = Math.pow(Math.max(0, (1 - u * u) * (1 - v * v)), 0.42), ang = Math.atan2(v, u), rad = u * u + v * v, dent = v > 0 ? 0.03 * Math.exp(-((u / 0.42) ** 2) - ((v - 0.95) / 0.55) ** 2) : 0, fold = (0.006 * Math.sin(ang * 9 + seed * 2 + 1.2 * Math.sin(rad * 4 + seed)) * Math.pow(rad, 1.5) + 0.004 * Math.sin(u * 9 + v * 5 + seed * 3) * Math.sin(v * 8 - u * 3 + seed)) * (belly > 0 ? 1 : 0) - dent * belly
      P.push((w / 2) * u * (1 - 0.075 * (1 - v * v) * u * u), (h / 2) * v * (1 - 0.075 * (1 - u * u) * v * v) - (v > 0 ? dent * 0.9 * v : 0), s * ((t / 2) * belly + fold)); U.push((u * w) / 2, (v * h) / 2); K.push(`${s}${i},${j}`)
    }
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = b + j * (N + 1) + i, c = a + N + 1; I.push(...(s > 0 ? [a, a + 1, c + 1, a, c + 1, c] : [a, c + 1, a + 1, a, c, c + 1])) }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); smoothNormals(g, K)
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

// ---- seating ---------------------------------------------------------------------------------------

export interface Cloth { fabric: LitMaterial; leg?: LitMaterial }
/**
 * Sofa along +x with its back at z=0, facing +z, and a chaise reaching `chaise` metres out at the right end
 * (x=len) or, with flip, the left end. A tall `ret` adds a back to that wing and makes it an L-shaped sectional.
 */
export function sectional(s: Stage, o: Cloth & { len: number; chaise: number; depth?: number; ret?: boolean; flip?: boolean; back?: LitMaterial }): Parts {
  const p = new Parts(), D = o.depth ?? 0.96, f = o.fabric, bk = o.back ?? f, leg = o.leg ?? s.mats.plain({ color: '#1b1a19', rough: 0.5 }), L = o.len, C = o.chaise, arm = 0.2, B = 0.17, y0 = 0.09, cx = L - D, X = (x: number) => (o.flip ? L - x : x), sg = o.flip ? -1 : 1
  p.add(leg, at(box(L - 0.16, 0.07, D - 0.16), L / 2, 0.035, D / 2), at(box(D - 0.16, 0.07, C - 0.16), X(L - D / 2), 0.035, C / 2))
  p.add(f, at(soft(L, 0.21, D, { r: 0.028, mid: [8, 1, 2] }), L / 2, y0 + 0.095, D / 2), at(soft(D - 0.004, 0.208, C - D + 0.06, { r: 0.028, mid: [2, 1, 6] }), X(L - D / 2), y0 + 0.095, (C + D) / 2 - 0.03))
  p.add(f, at(soft(L, 0.52, B, { r: 0.06, mid: [10, 2, 1] }), L / 2, y0 + 0.36, B / 2))
  const side = (x: number, d: number, w: number, h: number) => p.add(f, at(soft(w, h, d - 0.02, { r: Math.min(0.055, w / 2.2), mid: [1, 2, 4], shape: (q, u) => { q.x += 0.008 * Math.sign(u.x) * (1 - u.z * u.z) * (u.y > -0.5 ? 1 : 0) } }), X(x), y0 + 0.09 + h / 2, d / 2 + 0.01))
  side(arm / 2, D, arm, 0.44); if (o.ret) side(L - B / 2, C, B, 0.52); else side(L - arm / 2, D, arm, 0.44)
  const seat = (a: number, b: number, z0: number, z1: number, k: number) => p.add(f, at(cushion(b - a - 0.008, 0.17, z1 - z0 - 0.008, k), X((a + b) / 2), y0 + 0.295, (z0 + z1) / 2))
  const ys = y0 + 0.36 + 0.22, back = (w: number, k: number) => { const g = cushion(w - 0.012, 0.2, 0.46, k, 0.035); g.rotateX(Math.PI / 2 - 0.2); return g }, wing = o.ret ? L - B : L - arm
  const n = Math.max(1, Math.round((cx - arm) / 0.86)), w = (cx - arm) / n
  for (let i = 0; i < n; i++) { const a = arm + i * w; seat(a, a + w, B, D + 0.02, i + 2); p.add(bk, at(back(w, i + 3), X(a + w / 2), ys, B + 0.13)) }
  if (o.ret) { seat(cx, wing, B, D, 1); seat(cx - 0.015, wing, D, C, 5) } else { seat(cx, wing, B, D, 5); p.add(f, at(cushion(D - 0.008, 0.17, C - D - 0.004, 6), X(L - D / 2), y0 + 0.295, (C + D) / 2)) }
  p.add(bk, at(back(wing - cx, 9), X((cx + wing) / 2), ys, B + 0.13))
  if (o.ret) p.add(bk, at(back(C - D, 7), X(L - B - 0.13), ys, (D + C) / 2, 0, (-sg * Math.PI) / 2))
  return p
}
/** Barrel swivel chair, facing +z. */
export function barrelChair(s: Stage, fabric: LitMaterial): Parts {
  const p = new Parts(), seat = soft(0.62, 0.2, 0.6, { r: 0.07, mid: 6, shape: (q, u) => { const k = Math.max(1, Math.hypot(u.x, u.z * 0.96)); q.x /= k ** 0.8; q.z /= k ** 0.8; if (u.y > 0) q.y += 0.03 * (1 - u.x * u.x) * (1 - u.z * u.z) } })
  p.add(s.mats.plain({ color: '#1b1a19', rough: 0.45 }), at(cyl(0.24, 0.25, 0.03, 40, 'y', 0.004), 0, 0.015, 0), at(cyl(0.05, 0.05, 0.08, 20), 0, 0.06, 0))
  p.add(fabric, at(curved(0.345, 1.42, 0.6, 0.12, { r: 0.055, dip: 0.12, mid: 26 }), 0, 0.41, 0), at(seat, 0, 0.36, 0.02), at(cyl(0.33, 0.3, 0.16, 40, 'y', 0.02), 0, 0.18, 0))
  return p
}
/** Counter stool with a low wraparound back, facing +z. */
export function stool(o: { seat: LitMaterial; frame: LitMaterial; h?: number; back?: boolean }): Parts {
  const p = new Parts(), H = o.h ?? 0.66
  p.add(o.seat, at(soft(0.44, 0.075, 0.42, { r: 0.034, mid: 5, shape: (q, u) => { if (u.y > 0) q.y += 0.014 * (1 - u.x * u.x) - 0.01 * (1 - (u.x * u.x + u.z * u.z) * 0.5) } }), 0, H, 0))
  if (o.back !== false) p.add(o.seat, at(curved(0.225, 0.72, 0.2, 0.036, { r: 0.017, dip: 0.07, mid: 16 }), 0, H + 0.17, 0.02))
  const leg = (x: number, z: number) => tube([[x * 0.17, H - 0.04, z * 0.16], [x * 0.215, 0.004, z * 0.205]], 0.0105, { straight: true, seg: 1, radial: 12 }), y = 0.21, a = 0.205, b = 0.195
  p.add(o.frame, leg(1, 1), leg(1, -1), leg(-1, 1), leg(-1, -1), pipe([[0, y, b], [a, y, b], [a, y, -b], [-a, y, -b], [-a, y, b], [0, y, b]], 0.009, 0.03, 10), at(box(0.36, 0.014, 0.34, { bevel: 0.003 }), 0, H - 0.044, 0))
  if (o.back !== false) for (const x of [-0.15, 0, 0.15]) p.add(o.frame, tube([[x, H - 0.04, -0.17], [x * 1.12, H + 0.02, -0.205 + Math.abs(x) * 0.35], [x * 1.12, H + 0.13, -0.212 + Math.abs(x) * 0.35]], 0.0075, { radial: 8, seg: 6 }))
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
/** Ceramic table lamp with a linen drum shade. `shade` should be emissive and double-sided. */
export function tableLamp(o: { base: LitMaterial; metal: LitMaterial; shade: LitMaterial; h?: number }): Parts {
  const k = (o.h ?? 0.62) / 0.62, sh = new THREE.CylinderGeometry(0.15, 0.185, 0.24, 48, 1, true)
  const p = new Parts().add(o.base, lathe([[0, 0], [0.075, 0], [0.08, 0.008], [0.098, 0.07], [0.105, 0.13], [0.094, 0.2], [0.055, 0.265], [0.024, 0.295], [0.02, 0.31], [0, 0.31]], 48))
  p.add(o.metal, at(cyl(0.007, 0.007, 0.13, 12), 0, 0.37, 0), at(cyl(0.012, 0.012, 0.018, 16, 'y', 0.003), 0, 0.625, 0)).add(o.shade, at(metricUV(sh, 'x'), 0, 0.49, 0))
  return new Parts().put(p, [0, 0, 0], 0, k)
}
/** Slim floor lamp with a drum shade. */
export function floorLamp(o: { metal: LitMaterial; shade: LitMaterial; h?: number }): Parts {
  const h = o.h ?? 1.55, sh = new THREE.CylinderGeometry(0.19, 0.22, 0.27, 48, 1, true)
  return new Parts().add(o.metal, cylAt(0.13, 0.02, 0, 0.01, 0), cylAt(0.009, h - 0.1, 0, (h - 0.1) / 2, 0)).add(o.shade, at(metricUV(sh, 'x'), 0, h - 0.12, 0))
}
const cylAt = (r: number, h: number, x: number, y: number, z: number, axis: Axis = 'y') => at(cyl(r, r, h, 28, axis, Math.min(0.003, r / 4)), x, y, z)

export const VASE: Record<string, [number, number][]> = {
  round: [[0, 0], [0.05, 0], [0.085, 0.03], [0.105, 0.09], [0.098, 0.145], [0.06, 0.185], [0.035, 0.2], [0.032, 0.225], [0.042, 0.24], [0.036, 0.24], [0.026, 0.222], [0.028, 0.195]],
  tall: [[0, 0], [0.045, 0], [0.052, 0.01], [0.064, 0.1], [0.066, 0.22], [0.052, 0.31], [0.034, 0.36], [0.036, 0.4], [0.031, 0.4], [0.028, 0.36]],
  bowl: [[0, 0], [0.05, 0], [0.055, 0.008], [0.11, 0.045], [0.145, 0.085], [0.14, 0.087], [0.1, 0.05], [0.04, 0.016], [0, 0.014]],
  jar: [[0, 0], [0.055, 0], [0.066, 0.012], [0.07, 0.12], [0.062, 0.15], [0.05, 0.156], [0.05, 0.166], [0.012, 0.172], [0.014, 0.19], [0, 0.194]],
}
export const vase = (k: keyof typeof VASE, scale = 1): G => { const g = lathe(VASE[k], 44, 0.7); g.scale(scale, scale, scale); return g }

/** Row of upright books, spines toward +z, starting at x=0. Returns boxes grouped by cover colour. */
export function bookRow(s: Stage, len: number, seed = 1, o: { h?: number; colors?: string[]; lean?: boolean } = {}): Parts {
  const r = rng(seed), p = new Parts(), cols = o.colors ?? ['#d9d2c4', '#8a8577', '#40464a', '#b08d63', '#e6e1d8', '#5c6b62']; let x = 0
  while (x < len - 0.03) {
    const t = 0.016 + r() * 0.026, h = (o.h ?? 0.23) * (0.8 + r() * 0.25), d = 0.13 + r() * 0.035, c = s.mats.plain({ color: cols[Math.floor(r() * cols.length)], rough: 0.72 })
    p.add(c, at(box(t, h, d, { bevel: 0.0025 }), x + t / 2, h / 2, -d / 2)); x += t + 0.0008
  }
  return p
}
/** Flat stack of coffee-table books. */
export function bookStack(s: Stage, n = 3, seed = 1, colors = ['#e9e4da', '#5a5f5a', '#b98e63', '#2f3436']): Parts {
  const r = rng(seed), p = new Parts(); let y = 0
  for (let i = 0; i < n; i++) { const t = 0.022 + r() * 0.016, w = 0.3 - i * 0.025, d = 0.225 - i * 0.015, a = (r() - 0.5) * 0.3; p.add(s.mats.plain({ color: colors[(i + seed) % colors.length], rough: 0.6 }), at(box(w, t, d, { bevel: 0.002 }), 0, y + t / 2, 0, 0, a, 0)); p.add(s.mats.plain({ color: '#efe9dc', rough: 0.9 }), at(box(w - 0.004, t - 0.007, d - 0.002, { bevel: 0 }), 0.004, y + t / 2, 0.003, 0, a, 0)); y += t }
  p.m.forEach((g) => g.forEach((q) => (q.userData.top = y)))
  return p
}
const BOTTLES: [number, number][][] = [
  [[0, 0], [0.036, 0], [0.038, 0.004], [0.038, 0.19], [0.032, 0.215], [0.015, 0.24], [0.014, 0.3], [0.016, 0.302], [0.016, 0.315], [0, 0.315]],
  [[0, 0], [0.044, 0], [0.046, 0.005], [0.046, 0.15], [0.04, 0.175], [0.016, 0.195], [0.015, 0.235], [0.019, 0.237], [0.019, 0.262], [0, 0.262]],
  [[0, 0], [0.032, 0], [0.034, 0.004], [0.036, 0.22], [0.03, 0.245], [0.013, 0.26], [0.012, 0.305], [0.015, 0.307], [0.015, 0.335], [0, 0.335]],
]
/** Bottles along x: opaque tinted glass bodies with paper labels and dark caps. Instanced, three shapes. */
export function bottles(s: Stage, spots: V3[], parent: THREE.Object3D, seed = 3) {
  const r = rng(seed), tint = ['#1d2b1c', '#5a2c0c', '#8c5a1e', '#c8c9bd', '#23313a', '#3a140f', '#a87730'], kinds: FieldItem[][] = [[], [], []], labels: FieldItem[] = []
  spots.forEach((q) => { const k = Math.floor(r() * 3), a = r() * 0.8 - 0.4; kinds[k].push({ p: q, r: [0, a, 0], color: tint[Math.floor(r() * tint.length)] }); labels.push({ p: [q[0], q[1] + 0.085, q[2]], r: [0, a, 0], s: [[0.0386, 0.0466, 0.0358][k], 0.6 + r() * 0.35, [0.0386, 0.0466, 0.0358][k]], color: ['#e8e1cf', '#d7c7a1', '#f1eee6', '#26241f'][Math.floor(r() * 4)] }) })
  const m = s.mats.plain({ color: '#ffffff', rough: 0.07, clearcoat: 0.6 })
  kinds.forEach((it, k) => { if (it.length) s.field(lathe(BOTTLES[k], 22, 0.6), m, it, {}, parent) })
  const lab = new THREE.CylinderGeometry(1, 1, 0.09, 18, 1, true, -1.15, 2.3)
  s.field(metricUV(lab, 'x'), s.mats.plain({ color: '#ffffff', rough: 0.75 }), labels, { castShadow: false }, parent)
}
const GLASSES: Record<'wine' | 'rocks' | 'flute', [number, number][]> = {
  wine: [[0, 0.002], [0.034, 0.002], [0.034, 0.004], [0.005, 0.01], [0.004, 0.085], [0.012, 0.095], [0.036, 0.13], [0.037, 0.16], [0.03, 0.2]],
  rocks: [[0, 0.008], [0.036, 0.004], [0.039, 0.09]], flute: [[0, 0.002], [0.03, 0.002], [0.004, 0.01], [0.004, 0.09], [0.022, 0.13], [0.024, 0.18], [0.02, 0.23]],
}
export function glasses(s: Stage, kind: keyof typeof GLASSES, spots: V3[], parent: THREE.Object3D) { return s.field(lathe(GLASSES[kind], 20, 1.2), s.mats.glass({ tint: '#eef3f2', opacity: 0.3, rough: 0.03 }), spots.map((p) => ({ p })), { castShadow: false }, parent) }

/** Framed print with a mat, back at z=0. */
export function framedArt(s: Stage, w: number, h: number, art: LitMaterial, frame: LitMaterial, o: { mat?: number; depth?: number } = {}): Parts {
  const f = 0.018, d = o.depth ?? 0.028, q = o.mat ?? 0.07, p = new Parts()
  p.add(frame, at(box(w, f, d, { bevel: 0.002 }), 0, h / 2 - f / 2, d / 2), at(box(w, f, d, { bevel: 0.002 }), 0, -h / 2 + f / 2, d / 2), at(box(f, h - 2 * f, d, { bevel: 0.002 }), w / 2 - f / 2, 0, d / 2), at(box(f, h - 2 * f, d, { bevel: 0.002 }), -w / 2 + f / 2, 0, d / 2))
  if (q > 0) p.add(s.mats.plain({ color: '#f4f1ea', rough: 0.9 }), at(plane(w - 2 * f, h - 2 * f), 0, 0, d * 0.45))
  return p.add(art, at(plane(w - 2 * f - 2 * q, h - 2 * f - 2 * q), 0, 0, d * 0.45 + 0.002))
}
/** Flat television: slim dark case, near-black glass that only shows reflections. Back at z=0, centred. */
export function television(s: Stage, w = 1.67, o: { art?: LitMaterial } = {}): Parts {
  const h = w * 0.5645, p = new Parts()
  p.add(s.mats.plain({ color: '#0b0b0c', rough: 0.38, metal: 0.4 }), at(box(w, h, 0.032, { bevel: 0.003 }), 0, 0, 0.028), at(box(w * 0.5, h * 0.4, 0.02), 0, 0, 0.006))
  return p.add(o.art ?? s.mats.plain({ color: '#040506', rough: 0.1, clearcoat: 1 }), at(plane(w - 0.012, h - 0.012), 0, 0.001, 0.0447))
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
export type Unit = { w: number; kind: 'doors' | 'door' | 'drawers' | 'fridge' | 'panel' }
/** Run of base cabinets along +x from the origin, back at z=0, fronts facing +z. No countertop. */
export function baseCabinets(s: Stage, units: Unit[], o: { paint: LitMaterial; metal: LitMaterial; h?: number; d?: number; toe?: number; slab?: boolean; /** Lamp strip and lit back panel of the fridge */ on?: LitMaterial; inside?: LitMaterial }): Parts {
  const p = new Parts(), H = o.h ?? 0.88, D = (o.d ?? 0.6) - 0.02, toe = o.toe ?? 0.1, total = units.reduce((a, u) => a + u.w, 0), g = 0.003, dark = s.mats.plain({ color: '#141414', rough: 0.7 }), fh = H - toe
  const front = (w: number, h: number) => (o.slab ? at(box(w, h, 0.02, { bevel: 0.0015, grain: 'y' }), 0, 0, 0.01) : shaker(w, h))
  p.add(dark, at(box(total - 0.01, toe, D - 0.06, { bevel: 0 }), total / 2, toe / 2, (D - 0.06) / 2))
  let x = 0
  for (const u of units) {
    const c = x + u.w / 2, y = toe + fh / 2
    if (u.kind === 'fridge') {
      const st = s.mats.surface('brushed', { color: '#c6c8c9', rough: 1.1 }), W = u.w - 0.012, f = 0.045
      p.add(o.inside ?? dark, at(box(W, fh - 0.01, 0.02, { bevel: 0 }), c, y, 0.02)).add(o.paint, ...[x + 0.009, x + u.w - 0.009].map((q) => at(box(0.018, fh, D + 0.02, { bevel: 0.001, grain: 'y' }), q, y, D / 2 + 0.01))).add(dark, at(box(W, 0.02, D, { bevel: 0 }), c, H - 0.015, D / 2), at(box(W, 0.02, D, { bevel: 0 }), c, toe + 0.01, D / 2))
      for (const sx of [-1, 1]) p.add(st, at(box(f, fh - 0.012, 0.035, { bevel: 0.002 }), c + sx * (W / 2 - f / 2), y, D + 0.004))
      for (const sy of [-1, 1]) p.add(st, at(box(W - 2 * f, f, 0.035, { bevel: 0.002 }), c, y + sy * (fh / 2 - 0.006 - f / 2), D + 0.004))
      p.add(s.mats.glass({ tint: '#20282a', opacity: 0.32 }), at(plane(W - 2 * f, fh - 2 * f), c, y, D + 0.006)).add(st, at(pull(0.5, true, 0.009), x + u.w - 0.045, y, D + 0.02))
      for (let i = 1; i < 4; i++) p.add(s.mats.surface('brushed', { color: '#c6c8c9', rough: 1.1 }), at(box(W - 0.05, 0.006, D - 0.08, { bevel: 0.001 }), c, toe + (fh * i) / 4, D / 2))
      const can = ['#c9ccce', '#7c2f28', '#3d5a4a', '#c4a050', '#2f4a68']; for (let r = 0; r < 3; r++) for (let i = 0; i < 7; i++) p.add(s.mats.plain({ color: can[(i * 3 + r * 2) % 5], rough: 0.35, metal: 0.3 }), at(cyl(0.031, 0.031, 0.122, 18, 'y', 0.004), x + 0.085 + (i * (W - 0.15)) / 6, toe + (fh * r) / 4 + 0.085 - (r ? 0.018 : 0), D - 0.12))
      if (o.on) p.add(o.on, at(box(W - 0.09, 0.008, 0.012, { bevel: 0 }), c, H - 0.036, D - 0.05))
    } else {
      p.add(o.paint, at(box(u.w, fh, D, { bevel: 0.001, grain: 'y' }), c, y, D / 2))
      if (u.kind === 'drawers') { const hs = [0.36, 0.36, 0.28]; let yy = toe; hs.forEach((q) => { const h = fh * q; p.add(o.paint, at(front(u.w - 2 * g, h - 2 * g), c, yy + h / 2, D)); p.add(o.metal, at(pull(Math.min(0.2, u.w * 0.4)), c, yy + h / 2 + (h > 0.2 ? h / 2 - 0.045 : 0), D + 0.02)); yy += h }) }
      else if (u.kind !== 'panel') { const n = u.kind === 'doors' ? 2 : 1, w = u.w / n; for (let i = 0; i < n; i++) { p.add(o.paint, at(front(w - 2 * g, fh - 2 * g), x + w * (i + 0.5), y, D)); p.add(o.metal, at(pull(0.16, true), x + w * (i + 0.5) + (n === 2 ? (i ? -1 : 1) : 1) * (w / 2 - 0.032), H - 0.16, D + 0.02)) } }
    }
    x += u.w
  }
  return p
}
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
  for (let i = 0; i < n; i++) { const a = r() * TAU, l = h * (0.7 + r() * 0.4), s = 0.1 + r() * 0.22, b: V3 = [Math.cos(a) * s * l, l, Math.sin(a) * s * l], m: V3 = [b[0] * 0.35, l * 0.55, b[2] * 0.35]; g.push(tube([[0, 0, 0], m, b], 0.0022, { radial: 5, seg: 8 })); for (let j = 0; j < 4; j++) { const t = 0.45 + 0.13 * j, q: V3 = [b[0] * t, l * t + 0.02, b[2] * t], c = a + (r() - 0.5) * 3, e = 0.08 + r() * 0.08; g.push(tube([q, [q[0] + Math.cos(c) * e, q[1] + e * 1.1, q[2] + Math.sin(c) * e]], 0.0014, { straight: true, seg: 1, radial: 4 })) } }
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
