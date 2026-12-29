import * as THREE from 'three'
import { mergeGeometries, mergeVertices, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

export { mergeGeometries, mergeVertices, toCreasedNormals }
export type Axis = 'x' | 'y' | 'z'
export type V3 = [number, number, number]
export const ft = (n: number) => n * 0.3048
export const inch = (n: number) => n * 0.0254

const AX = { x: 0, y: 1, z: 2 } as const

/**
 * Writes texture coordinates in METRES from positions, choosing the plane by face normal.
 * `grain` is the axis that maps to +u (the direction wood grain runs).
 */
export function metricUV(g: THREE.BufferGeometry, grain: Axis = 'x', offset: [number, number] = [0, 0]): THREE.BufferGeometry {
  const pos = g.attributes.position as THREE.BufferAttribute
  if (!g.attributes.normal) g.computeVertexNormals()
  const nor = g.attributes.normal as THREE.BufferAttribute
  const uv = new Float32Array(pos.count * 2)
  const gi = AX[grain]
  const p = [0, 0, 0]
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(nor.getX(i)), ny = Math.abs(nor.getY(i)), nz = Math.abs(nor.getZ(i))
    const n = nx >= ny && nx >= nz ? 0 : ny >= nz ? 1 : 2
    p[0] = pos.getX(i); p[1] = pos.getY(i); p[2] = pos.getZ(i)
    let a: number, b: number
    if (n === gi) { a = (gi + 1) % 3; b = (gi + 2) % 3 } else { a = gi; b = 3 - gi - n }
    uv[i * 2] = p[a] + offset[0]; uv[i * 2 + 1] = p[b] + offset[1]
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  return g
}

/** Box with small chamfered edges, so edges catch light the way real edges do. Origin at the centre. */
export function box(w: number, h: number, d: number, o: { bevel?: number; grain?: Axis; uv?: [number, number] } = {}): THREE.BufferGeometry {
  const b = Math.min(o.bevel ?? 0.0015, w / 2.01, h / 2.01, d / 2.01)
  const grain = o.grain ?? (w >= h && w >= d ? 'x' : h >= d ? 'y' : 'z')
  if (b <= 0) return metricUV(new THREE.BoxGeometry(w, h, d), grain, o.uv)
  const x = w / 2, y = h / 2, z = d / 2
  const P: number[] = [], N: number[] = [], I: number[] = []
  const quad = (v: V3[], n: V3) => {
    const s = P.length / 3
    v.forEach((q) => { P.push(...q); N.push(...n) })
    const e1 = [v[1][0] - v[0][0], v[1][1] - v[0][1], v[1][2] - v[0][2]], e2 = [v[2][0] - v[0][0], v[2][1] - v[0][1], v[2][2] - v[0][2]]
    const c = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]
    const f = c[0] * n[0] + c[1] * n[1] + c[2] * n[2] > 0
    if (v.length === 3) I.push(...(f ? [s, s + 1, s + 2] : [s, s + 2, s + 1]))
    else I.push(...(f ? [s, s + 1, s + 2, s, s + 2, s + 3] : [s, s + 2, s + 1, s, s + 3, s + 2]))
  }
  const xi = x - b, yi = y - b, zi = z - b, r = Math.SQRT1_2, t = 1 / Math.sqrt(3)
  for (const s of [1, -1]) {
    quad([[s * x, -yi, -zi], [s * x, yi, -zi], [s * x, yi, zi], [s * x, -yi, zi]], [s, 0, 0])
    quad([[-xi, s * y, -zi], [xi, s * y, -zi], [xi, s * y, zi], [-xi, s * y, zi]], [0, s, 0])
    quad([[-xi, -yi, s * z], [xi, -yi, s * z], [xi, yi, s * z], [-xi, yi, s * z]], [0, 0, s])
    for (const u of [1, -1]) {
      quad([[s * x, u * yi, -zi], [s * x, u * yi, zi], [s * xi, u * y, zi], [s * xi, u * y, -zi]], [s * r, u * r, 0])
      quad([[s * x, -yi, u * zi], [s * x, yi, u * zi], [s * xi, yi, u * z], [s * xi, -yi, u * z]], [s * r, 0, u * r])
      quad([[-xi, s * y, u * zi], [xi, s * y, u * zi], [xi, s * yi, u * z], [-xi, s * yi, u * z]], [0, s * r, u * r])
      for (const q of [1, -1]) quad([[s * x, u * yi, q * zi], [s * xi, u * y, q * zi], [s * xi, u * yi, q * z]], [s * t, u * t, q * t])
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setIndex(I)
  return metricUV(g, grain, o.uv)
}

/** Rounded, smooth-shaded box for upholstery, porcelain and appliances. */
export function softBox(w: number, h: number, d: number, r = 0.03, seg = 4, grain: Axis = 'x'): THREE.BufferGeometry {
  r = Math.min(r, w / 2.001, h / 2.001, d / 2.001)
  const n = seg * 2 + 1
  const g = new THREE.BoxGeometry(2, 2, 2, n, n, n)
  const p = g.attributes.position as THREE.BufferAttribute, no = g.attributes.normal as THREE.BufferAttribute
  const v = new THREE.Vector3(), c = new THREE.Vector3(), H = new THREE.Vector3(w / 2 - r, h / 2 - r, d / 2 - r)
  for (let i = 0; i < p.count; i++) {
    const o = [p.getX(i), p.getY(i), p.getZ(i)]
    const s = o.map((t) => (Math.round((t + 1) / 2 * n) <= seg ? -1 : 1))
    const q = o.map((t) => { const k = Math.round((t + 1) / 2 * n); return k <= seg ? -(1 - k / seg) : 1 - (n - k) / seg })
    v.set(q[0], q[1], q[2])
    // cube to sphere, so the corners are evenly round
    const x2 = v.x * v.x, y2 = v.y * v.y, z2 = v.z * v.z
    c.set(v.x * Math.sqrt(1 - y2 / 2 - z2 / 2 + (y2 * z2) / 3), v.y * Math.sqrt(1 - z2 / 2 - x2 / 2 + (z2 * x2) / 3), v.z * Math.sqrt(1 - x2 / 2 - y2 / 2 + (x2 * y2) / 3)).normalize()
    no.setXYZ(i, c.x, c.y, c.z)
    p.setXYZ(i, s[0] * H.x + c.x * r, s[1] * H.y + c.y * r, s[2] * H.z + c.z * r)
  }
  return metricUV(g, grain)
}

export function cyl(rTop: number, rBot: number, h: number, seg = 32, axis: Axis = 'y', bevel = 0): THREE.BufferGeometry {
  let g: THREE.BufferGeometry
  if (bevel > 0) {
    const y = h / 2
    g = new THREE.LatheGeometry([[0, -y], [rBot - bevel, -y], [rBot, -y + bevel], [rTop, y - bevel], [rTop - bevel, y], [0, y]].map(([a, b]) => new THREE.Vector2(a, b)), seg)
    g = toCreasedNormals(g, 0.6)
  } else g = new THREE.CylinderGeometry(rTop, rBot, h, seg)
  if (axis === 'x') g.rotateZ(-Math.PI / 2)
  if (axis === 'z') g.rotateX(Math.PI / 2)
  // wrap metres around the circumference
  const pos = g.attributes.position as THREE.BufferAttribute, nor = g.attributes.normal as THREE.BufferAttribute
  const uv = new Float32Array(pos.count * 2), R = Math.max(rTop, rBot), i0 = AX[axis], i1 = (i0 + 1) % 3, i2 = (i0 + 2) % 3
  for (let i = 0; i < pos.count; i++) {
    const p = [pos.getX(i), pos.getY(i), pos.getZ(i)], n = [nor.getX(i), nor.getY(i), nor.getZ(i)]
    if (Math.abs(n[i0]) > 0.7) { uv[i * 2] = p[i1]; uv[i * 2 + 1] = p[i2] } else { uv[i * 2] = p[i0]; uv[i * 2 + 1] = (Math.atan2(p[i2], p[i1]) + Math.PI) * R }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  return g
}

/** Revolve a profile of [radius, y] points around Y. */
export function lathe(profile: [number, number][], seg = 48, crease = 0.5): THREE.BufferGeometry {
  return metricUV(toCreasedNormals(new THREE.LatheGeometry(profile.map(([a, b]) => new THREE.Vector2(a, b)), seg), crease), 'y')
}

/** Extrude a closed 2D outline (x right, y up) along +z by `depth`, centred on z. */
export function extrude(outline: [number, number][], depth: number, o: { bevel?: number; grain?: Axis; holes?: [number, number][][] } = {}): THREE.BufferGeometry {
  const s = new THREE.Shape(outline.map(([a, b]) => new THREE.Vector2(a, b)))
  o.holes?.forEach((h) => s.holes.push(new THREE.Path(h.map(([a, b]) => new THREE.Vector2(a, b)))))
  const b = o.bevel ?? 0
  const g = new THREE.ExtrudeGeometry(s, { depth: depth - 2 * b, bevelEnabled: b > 0, bevelSize: b, bevelThickness: b, bevelOffset: -b, bevelSegments: 1, curveSegments: 16 })
  g.translate(0, 0, -depth / 2 + b)
  return metricUV(g, o.grain ?? 'z')
}

/** Trim profile (x = out from wall, y = up) run along an axis for `length`, starting at the origin. */
export function molding(profile: [number, number][], length: number, axis: 'x' | 'z' = 'x'): THREE.BufferGeometry {
  const g = extrude(profile, length)
  g.translate(0, 0, length / 2)
  if (axis === 'x') { g.rotateY(Math.PI / 2); return metricUV(g, 'x') }
  return metricUV(g, 'z')
}

export function tube(points: V3[], radius: number, o: { seg?: number; radial?: number; closed?: boolean; tension?: number; straight?: boolean } = {}): THREE.BufferGeometry {
  const v = points.map((p) => new THREE.Vector3(...p))
  let curve: THREE.Curve<THREE.Vector3>
  if (o.straight) { const c = new THREE.CurvePath<THREE.Vector3>(); for (let i = 1; i < v.length; i++) c.add(new THREE.LineCurve3(v[i - 1], v[i])); curve = c } else curve = new THREE.CatmullRomCurve3(v, o.closed, 'centripetal', o.tension ?? 0.5)
  const L = curve.getLength(), g = new THREE.TubeGeometry(curve, o.seg ?? Math.max(8, points.length * 10), radius, o.radial ?? 10, o.closed)
  const uv = g.attributes.uv as THREE.BufferAttribute
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * L, uv.getY(i) * 2 * Math.PI * radius)
  return g
}

/** Pipe through points with rounded elbows of radius `bend`. */
export function pipe(points: V3[], radius: number, bend = radius * 2.2, radial = 14): THREE.BufferGeometry {
  const v = points.map((p) => new THREE.Vector3(...p)), out: THREE.Vector3[] = [v[0]]
  for (let i = 1; i < v.length - 1; i++) {
    const a = v[i - 1].clone().sub(v[i]), b = v[i + 1].clone().sub(v[i]), r = Math.min(bend, a.length() / 2.01, b.length() / 2.01)
    a.setLength(r); b.setLength(r)
    for (let k = 0; k <= 8; k++) { const t = k / 8; out.push(v[i].clone().add(a.clone().multiplyScalar((1 - t) * (1 - t))).add(b.clone().multiplyScalar(t * t))) }
  }
  out.push(v[v.length - 1])
  const c = new THREE.CurvePath<THREE.Vector3>()
  for (let i = 1; i < out.length; i++) if (out[i].distanceTo(out[i - 1]) > 1e-6) c.add(new THREE.LineCurve3(out[i - 1], out[i]))
  const frames = out.length * 2
  const g = new THREE.TubeGeometry(c as unknown as THREE.Curve<THREE.Vector3>, Math.min(240, Math.max(frames, 24)), radius, radial, false)
  return metricUV(g, 'x')
}

export function plane(w: number, h: number, facing: Axis = 'z', o: { seg?: [number, number]; grain?: Axis; flip?: boolean } = {}): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(w, h, o.seg?.[0] ?? 1, o.seg?.[1] ?? 1)
  if (o.flip) g.rotateY(Math.PI)
  if (facing === 'y') g.rotateX(-Math.PI / 2)
  if (facing === 'x') g.rotateY(Math.PI / 2)
  return metricUV(g, o.grain ?? (facing === 'x' ? 'z' : 'x'))
}

/**
 * Wall slab in the XY plane (thickness centred on z=0), from (0,0) to (w,h), with rectangular
 * openings [x0,y0,x1,y1]. Openings that touch the floor become notches (doors).
 * One continuous face, so no hairline cracks for light to leak through.
 */
export function wall(w: number, h: number, t: number, openings: [number, number, number, number][] = []): THREE.BufferGeometry {
  const doors = openings.filter((o) => o[1] <= 1e-4).sort((a, b) => a[0] - b[0]), windows = openings.filter((o) => o[1] > 1e-4)
  const o: [number, number][] = [[0, 0]]
  for (const d of doors) o.push([d[0], 0], [d[0], d[3]], [d[2], d[3]], [d[2], 0])
  o.push([w, 0], [w, h], [0, h])
  const clean = o.filter((q, i) => i === 0 || Math.hypot(q[0] - o[i - 1][0], q[1] - o[i - 1][1]) > 1e-5)
  return extrude(clean, t, { grain: 'x', holes: windows.map(([x0, y0, x1, y1]) => [[x0, y0], [x0, y1], [x1, y1], [x1, y0]]) })
}

export function merge(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const clean = list.map((g) => { const c = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(c.attributes)) if (!['position', 'normal', 'uv'].includes(k)) c.deleteAttribute(k); return c })
  return mergeGeometries(clean)!
}
export const at = (g: THREE.BufferGeometry, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)))

/** Small seeded random generator: scenes must build identically every time. */
export function rng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
