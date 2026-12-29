import * as THREE from 'three'
import { at, box, cyl, extrude, lathe, merge, mergeVertices, metricUV, pipe, rng, softBox, tube, type V3 } from './geo'
import { smooth, type FieldItem, type Stage } from '../engine/stage'
import type { LitMaterial } from '../engine/materials'
import type { Opening } from './envelope'

/**
 * Rooms being torn down: sheets that break off in ragged pieces, heaps that settle under their own weight, and what was
 * hidden in the walls (old copper, cast iron, cut cable, sagging insulation). Wall parts use the frame of the wall:
 * x along it, y up, z = 0 on the face of the drywall, studs from z = -0.013 to -0.102.
 * Nothing here floats: the story is a time-lapse of resting states, switched with `Stage.show` and `poses`.
 */
type V2 = [number, number]
type Geo = THREE.BufferGeometry
type Frame = { g: THREE.Object3D; w: number; h: number }
const vec = (p: V3) => new THREE.Vector3(...p)

// ---- sheets that break ------------------------------------------------------------------------------

interface Edge { pts: V2[]; next: number; hard: boolean }
interface Piece { id: number; c: V2; edges: Edge[] }
/** Break a sheet into irregular pieces that fit together exactly. Borders and openings stay straight. */
function shatter(w: number, h: number, ops: Opening[], [cw, ch]: V2, seed: number): Piece[] {
  const r = rng(seed), lines = (len: number, step: number, hard: number[]) => { const s = [...new Set([0, len, ...hard.filter((v) => v > 0.01 && v < len - 0.01)])].sort((a, b) => a - b), o: number[] = []; for (let i = 0; i < s.length - 1; i++) { const n = Math.max(1, Math.round((s[i + 1] - s[i]) / step)); for (let k = 0; k < n; k++) o.push(s[i] + ((s[i + 1] - s[i]) * k) / n) } return [...o, len] }
  const xs = lines(w, cw, ops.flatMap((q) => [q[0], q[2]])), ys = lines(h, ch, ops.flatMap((q) => [q[1], q[3]])), e = 1e-4, nx = xs.length - 1, ny = ys.length - 1
  const inside = (x: number, y: number, t = e) => ops.some((q) => x > q[0] - t && x < q[2] + t && y > q[1] - t && y < q[3] + t), rim = (x: number, y: number) => x < e || x > w - e || y < e || y > h - e || inside(x, y)
  const V = ys.map((y) => xs.map((x): V2 => (rim(x, y) ? [x, y] : [x + (r() - 0.5) * cw * 0.8, y + (r() - 0.5) * ch * 0.8]))), hard = ys.map((y) => xs.map((x) => rim(x, y)))
  const crack = (a: V2, b: V2, straight: boolean): V2[] => { let L = [a, b]; if (straight) return L; for (let q = 0; q < 4; q++) { const o: V2[] = [L[0]]; for (let i = 0; i < L.length - 1; i++) { const [p, s] = [L[i], L[i + 1]], d = (r() - 0.5) * (q ? 0.34 : 0.26); o.push([(p[0] + s[0]) / 2 - (s[1] - p[1]) * d, (p[1] + s[1]) / 2 + (s[0] - p[0]) * d], s) } L = o } return L }
  const H = ys.map((y, j) => xs.slice(0, -1).map((x, i) => { const s = hard[j][i] && hard[j][i + 1] && rim((x + xs[i + 1]) / 2, y); return { pts: crack(V[j][i], V[j][i + 1], s), hard: s } }))
  const U = ys.slice(0, -1).map((y, j) => xs.map((x, i) => { const s = hard[j][i] && hard[j + 1][i] && rim(x, (y + ys[j + 1]) / 2); return { pts: crack(V[j][i], V[j + 1][i], s), hard: s } }))
  const id = (i: number, j: number) => (i < 0 || j < 0 || i >= nx || j >= ny || inside((xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2, -e) ? -1 : j * nx + i), back = (q: V2[]) => [...q].reverse(), out: Piece[] = []
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    if (id(i, j) < 0) continue
    out.push({ id: id(i, j), c: [(xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2], edges: [{ ...H[j][i], next: id(i, j - 1) }, { ...U[j][i + 1], next: id(i + 1, j) }, { pts: back(H[j + 1][i].pts), hard: H[j + 1][i].hard, next: id(i, j + 1) }, { pts: back(U[j][i].pts), hard: U[j][i].hard, next: id(i - 1, j) }] })
  }
  return out
}
const flat = (tri: number[], uv?: (x: number, y: number) => V2): Geo => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(tri), 3)); g.computeVertexNormals(); if (!uv) return metricUV(g); const n = tri.length / 3, u = new Float32Array(n * 2); for (let i = 0; i < n; i++) u.set(uv(tri[i * 3], tri[i * 3 + 1]), i * 2); g.setAttribute('uv', new THREE.BufferAttribute(u, 2)); return g }
const fill = (poly: V2[], z: number, up: boolean, out: number[]) => { if (poly.length < 3) return; for (const t of THREE.ShapeUtils.triangulateShape(poly.map((q) => new THREE.Vector2(...q)), [])) for (const i of up ? t : [t[0], t[2], t[1]]) out.push(poly[i][0], poly[i][1], z) }
const clip = (poly: V2[], ax: 0 | 1, v: number, s: 1 | -1): V2[] => { const o: V2[] = []; poly.forEach((a, i) => { const b = poly[(i + 1) % poly.length], da = (a[ax] - v) * s, db = (b[ax] - v) * s; if (da >= 0) o.push(a); if ((da > 0 && db < 0) || (da < 0 && db > 0)) { const t = da / (da - db); o.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]) } }); return o }

export interface TornOptions {
  openings?: Opening[]; cell?: V2; seed?: number
  /** Story moment at which the piece around x, y comes off (anything above 1: it stays). `r` is random, 0..1. */
  gone: (x: number, y: number, r: number) => number
  /** The states shown: the sheet looks the same from one of these moments to the next. The last one ends it. */
  moments: number[]
  front: LitMaterial
  /** Broken edge and hidden side */
  core?: LitMaterial; back?: LitMaterial
  /** Areas that look different: bare wall where a cabinet hung, glue, an old colour. x0, y0, x1, y1. */
  patches?: { at: Opening; m: LitMaterial; uv?: V2 }[]
  thick?: number; z?: number
  /** How far paper or glaze has torn back from the broken edge */
  rim?: number
}
/** A wall, ceiling or floor finish that comes off piece by piece and leaves ragged, crumbling edges. */
export function torn(s: Stage, f: Frame, o: TornOptions): THREE.Group {
  const G = new THREE.Group(), P = shatter(f.w, f.h, o.openings ?? [], o.cell ?? [0.36, 0.44], o.seed ?? 1), r = rng((o.seed ?? 1) + 77), when = new Map(P.map((q) => [q.id, o.gone(q.c[0], q.c[1], r())])), t = o.thick ?? 0.0127, z = o.z ?? 0, rim = o.rim ?? 0.014
  const core = o.core ?? s.mats.surface('plaster', { color: '#e9e6df' }), back = o.back ?? s.mats.surface('kraft', { color: '#a9a194' }), M = [o.front, core, back, ...(o.patches ?? []).map((q) => q.m)]
  f.g.add(G)
  for (let k = 0; k < o.moments.length - 1; k++) {
    const p = o.moments[k], tri: number[][] = M.map(() => []), rr = rng((o.seed ?? 1) * 31 + 5)
    for (const q of P) {
      if (when.get(q.id)! <= p) continue
      const F: V2[] = [], E: V2[] = [], B: V2[] = [], open: boolean[] = []
      for (const e of q.edges) {
        const raw = !e.hard && !(e.next >= 0 && when.get(e.next)! > p)
        e.pts.slice(0, -1).forEach((a, i) => {
          if (!raw || !i) { F.push(a); E.push(a); B.push(a) } else { const b = e.pts[i + 1], c = e.pts[i - 1], dx = b[0] - c[0], dy = b[1] - c[1], l = Math.hypot(dx, dy) || 1, m = (v: number): V2 => [a[0] - (dy / l) * v, a[1] + (dx / l) * v]; F.push(m(rim * (0.15 + rr()))); E.push(m(rim * 0.12 * rr())); B.push(m(rim * 0.5 * rr())) }
          open.push(raw)
        })
      }
      let rest = [F]; (o.patches ?? []).forEach((c, i) => { const [x0, y0, x1, y1] = c.at, next: V2[][] = []; for (const g of rest) { next.push(clip(g, 0, x0, -1), clip(g, 0, x1, 1)); const mid = clip(clip(g, 0, x0, 1), 0, x1, -1); next.push(clip(mid, 1, y0, -1), clip(mid, 1, y1, 1)); fill(clip(clip(mid, 1, y0, 1), 1, y1, -1), z, true, tri[3 + i]) } rest = next.filter((g) => g.length > 2) })
      rest.forEach((g) => fill(g, z, true, tri[0])); fill(B, z - t, false, tri[2])
      open.forEach((x, i) => { if (!x) return; const j = (i + 1) % F.length, band = (A: V2[], za: number, C: V2[], zc: number) => tri[1].push(A[i][0], A[i][1], za, C[i][0], C[i][1], zc, C[j][0], C[j][1], zc, A[i][0], A[i][1], za, C[j][0], C[j][1], zc, A[j][0], A[j][1], za); band(F, z, E, z - t * 0.35); band(E, z - t * 0.35, B, z - t) })
    }
    tri.forEach((a, i) => { if (!a.length) return; const m = s.mesh(flat(a, i === 1 ? undefined : (x, y) => { const q = o.patches?.[i - 3]?.uv; return q ? [x + q[0], y + q[1]] : [x, y] }), M[i]); G.add(m); s.show(m, p, o.moments[k + 1]) })
  }
  return G
}

// ---- heaps ------------------------------------------------------------------------------------------

/** One broken piece of sheet, lying flat: painted face, white core, paper back, as vertex colours */
function shard(seed: number, w: number, d: number, t: number, face: string, core: string, under: string): Geo {
  const r = rng(seed), n = 5 + Math.floor(r() * 3), o: V2[] = []
  for (let i = 0; i < n; i++) { const a = ((i + 0.3 + r() * 0.5) / n) * 6.283, b = ((i + 1.3) / n) * 6.283, q = 0.62 + r() * 0.45, m = 0.6 + r() * 0.35; o.push([Math.cos(a) * w * 0.5 * q, Math.sin(a) * d * 0.5 * q], [Math.cos((a + b) / 2) * w * 0.5 * m, Math.sin((a + b) / 2) * d * 0.5 * m]) }
  const f: number[] = [], b: number[] = [], e: number[] = [], inner = o.map(([x, y]): V2 => { const k = 1 - (0.02 + r() * 0.05); return [x * k, y * k] }); fill(inner, t / 2, true, f); fill(o, -t / 2, false, b)
  o.forEach((a, i) => { const j = (i + 1) % o.length, c = o[j], p = inner[i], q = inner[j]; e.push(p[0], p[1], t / 2, a[0], a[1], -t / 2, c[0], c[1], -t / 2, p[0], p[1], t / 2, c[0], c[1], -t / 2, q[0], q[1], t / 2) })
  const parts = [[f, face], [e, core], [b, under]] as [number[], string][], pos = parts.flatMap(([a]) => a), g = flat(pos), col = new Float32Array(pos.length); let i = 0
  for (const [a, c] of parts) { const k = new THREE.Color(c); for (let v = 0; v < a.length / 3; v++) { k.toArray(col, i); i += 3 } }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); return g.rotateX(-Math.PI / 2)
}
export type Rubble = 'drywall' | 'tile' | 'stud' | 'oak' | 'vinyl' | 'lath' | 'concrete' | 'slab' | 'deck' | 'fluff' | 'mosaic'
export interface HeapOptions {
  /** Half-lengths of the heap */
  r: V2; h?: number; n?: number; seed?: number; mix: Partial<Record<Rubble, number>>
  /** Colour of the painted side of the drywall and of the glazed side of the tiles */
  paint?: string; glaze?: string; crumbs?: number; dust?: boolean
  /** Colour of the crumbs, if not that of plaster or concrete */
  crumb?: string
}
/** Piece of broken floor slab, lying flat: old trowelled face on top, rough sides, soil stuck to the underside */
function chunk(seed: number, w: number, d: number, t: number): Geo {
  // four to six straight breaks, with small notches where the hammer bit in; the sides stand almost upright and show the stones in the concrete
  const r = rng(seed), k = 4 + Math.floor(r() * 3), off = r() * 6.283, step = 6.283 / k, corner = Array.from({ length: k }, (_, i): V2 => { const a = off + (i + (r() - 0.5) * 0.55) * step, q = 0.42 + 0.14 * r(); return [Math.cos(a) * q * w, Math.sin(a) * q * d] }), cuts = 7, edge: V2[] = []
  corner.forEach((c, i) => { const e = corner[(i + 1) % k], l = Math.hypot(e[0] - c[0], e[1] - c[1]); for (let j = 0; j < cuts; j++) { const u = (j + (j ? (r() - 0.5) * 0.7 : 0)) / cuts, b = j ? (r() - 0.55) * 0.022 : 0; edge.push([c[0] + (e[0] - c[0]) * u + ((e[1] - c[1]) / l) * b, c[1] + (e[1] - c[1]) * u - ((e[0] - c[0]) / l) * b]) } })
  const n = edge.length, rows = [0.5, 0.42, 0.22, 0.02, -0.18, -0.36, -0.5], last = rows.length - 1
  const ring = rows.map((y, j) => edge.map(([x, z]): V3 => { const l = Math.hypot(x, z) || 1, b = j < 1 ? -0.003 : (r() - 0.62) * 0.016 - (j === last ? 0.012 : 0); return [x + (x / l) * b, y * t + (j && j < last ? (r() - 0.5) * 0.013 : 0), z + (z / l) * b] })), pos: number[] = [], col: number[] = [], tri = (c: string, ...p: V3[]) => { const q = new THREE.Color(c); for (const v of p) { pos.push(...v); col.push(q.r, q.g, q.b) } }
  const stone = ['#c9c4ba', '#bdb7ab', '#d6d1c6', '#a7a096', '#c4b8a4', '#8f8b85']
  for (let i = 0; i < n; i++) { const m = (i + 1) % n; tri('#e9e6df', [0, t / 2, 0], ring[0][m], ring[0][i]); tri('#a58e72', [0, -t / 2, 0], ring[last][i], ring[last][m]); for (let j = 0; j < last; j++) for (const q of [[ring[j][i], ring[j][m], ring[j + 1][m]], [ring[j][i], ring[j + 1][m], ring[j + 1][i]]] as V3[][]) tri(j > last - 2 && r() < 0.6 ? '#b29c80' : stone[Math.floor(r() * 6)], ...q) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals(); return metricUV(g)
}
/** A heap of demolition waste: every piece comes to rest on the ones below it, small bits and dust spread around. */
export function heap(s: Stage, o: HeapOptions): THREE.Group {
  const G = new THREE.Group(), r = rng(o.seed ?? 1), [rx, rz] = o.r, H = o.h ?? 0.35, cell = 0.035, nx = Math.ceil((rx * 3.4) / cell), nz = Math.ceil((rz * 3.4) / cell), top = new Float32Array(nx * nz), paint = o.paint ?? '#d5c8a4', glaze = o.glaze ?? '#e6e2d8'
  const ix = (x: number) => Math.min(nx - 1, Math.max(0, Math.round(x / cell + nx / 2))), iz = (z: number) => Math.min(nz - 1, Math.max(0, Math.round(z / cell + nz / 2))), look = (x: number, z: number) => top[iz(z) * nx + ix(x)], gauss = () => (r() + r() + r() - 1.5) * 1.15
  const pl = s.mats.surface('plaster', { vertexColors: true }), KIND: Record<Rubble, { geo: (i: number) => Geo; m: LitMaterial; v: number; size: V2; long?: number; t: number }> = {
    drywall: { geo: (i) => shard(i * 7 + 3, 0.34, 0.24, 0.0127, paint, '#f1efe9', '#a79c89'), m: pl, v: 7, size: [0.25, 1.5], t: 0.0127 },
    tile: { geo: (i) => shard(i * 5 + 11, 0.12, 0.1, 0.009, glaze, '#d8c4ae', '#b9b3a6'), m: s.mats.surface('plaster', { vertexColors: true, rough: 0.5 }), v: 5, size: [0.3, 1.25], t: 0.009 },
    stud: { geo: (i) => splinter(0.55 + i * 0.13, 0.038, 0.089, i), m: s.mats.surface('pineOld'), v: 3, size: [0.6, 1.5], long: 0.6, t: 0.038 },
    oak: { geo: (i) => (i % 2 ? splinter(0.5, 0.019, 0.3, i) : box(0.6, 0.019, 0.056, { bevel: 0.002 })), m: s.mats.surface('oakBuilder', { rough: 0.95 }), v: 4, size: [0.6, 1.2], long: 0.5, t: 0.019 },
    vinyl: { geo: (i) => shard(i * 3 + 23, 0.5, 0.36, 0.003, '#b9ab86', '#8f8468', '#8c8373'), m: pl, v: 3, size: [0.4, 1.3], t: 0.003 },
    lath: { geo: (i) => splinter(0.45 + 0.2 * i, 0.008, 0.035, i + 4), m: s.mats.surface('pineOld', { color: '#cdbfa8' }), v: 2, size: [0.5, 1.4], long: 0.5, t: 0.008 },
    concrete: { geo: (i) => rock(i + 2, 0.13), m: s.mats.surface('concrete', { scale: 0.4 }), v: 4, size: [0.3, 1.6], t: 0.08 },
    slab: { geo: (i) => chunk(i * 9 + 5, 0.4, 0.33, 0.095), m: s.mats.surface('concrete', { vertexColors: true, scale: 0.35 }), v: 5, size: [0.35, 1.2], long: 0.34, t: 0.095 },
    deck: { geo: (i) => splinter(0.8 + 0.3 * i, 0.032, 0.14, i + 9), m: s.mats.surface('deckWeathered'), v: 3, size: [0.7, 1.3], long: 0.9, t: 0.032 },
    fluff: { geo: (i) => rock(i + 31, 0.2, 0.5), m: s.mats.surface('fiberglass', { color: '#e3a7a5' }), v: 3, size: [0.35, 1.1], t: 0.06 },
    mosaic: { geo: (i) => clump(i, glaze), m: s.mats.surface('plaster', { vertexColors: true, rough: 0.5 }), v: 8, size: [0.97, 1], long: 0.12, t: 0.012 },
  }
  const kinds = Object.entries(o.mix) as [Rubble, number][], sum = kinds.reduce((q, [, w]) => q + w, 0), bins = new Map<string, { k: Rubble; v: number; items: FieldItem[] }>(), n = o.n ?? 160, tint = ['#ffffff', '#f2eee6', '#e4ded2', '#fbf8f2', '#d9d2c4']
  for (let i = 0; i < n; i++) {
    let q = r() * sum, k = kinds[0][0]; for (const [a, w] of kinds) { k = a; if ((q -= w) <= 0) break }
    const K = KIND[k], v = Math.floor(r() * K.v), size = K.size[0] + (K.size[1] - K.size[0]) * r() ** 2.2, spread = i > n * 0.75 ? 1.25 : 0.8, x = gauss() * rx * spread, z = gauss() * rz * spread, yaw = r() * 6.283, half = (K.long ?? 0.15) * 0.5 * size + 0.04
    const c = Math.cos(yaw), d = Math.sin(yaw), a1 = look(x + c * half, z - d * half), a0 = look(x - c * half, z + d * half), w = Math.min(half, 0.1), b1 = look(x + d * w, z + c * w), b0 = look(x - d * w, z - c * w), mid = look(x, z), lim = (g: number) => Math.max(-0.75, Math.min(0.75, g))
    const rzz = lim(Math.atan2(a1 - a0, 2 * half) + (r() - 0.5) * 0.35), rxx = lim(-Math.atan2(b1 - b0, 2 * w) + (r() - 0.5) * 0.5), y = Math.max(mid, (a0 + a1) / 2 + Math.abs(Math.sin(rzz)) * half * 0.35) + (K.t * size) / 2 + 0.002
    const key = k + v; if (!bins.has(key)) bins.set(key, { k, v, items: [] })
    bins.get(key)!.items.push({ p: [x, y, z], r: new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(rxx, 0, rzz, 'XYZ')).premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw))).toArray().slice(0, 3) as V3, s: size, color: tint[Math.floor(r() * 5)] })
    const reach = Math.max(0.05, half * 0.8), cap = H * Math.exp(-((x / rx) ** 2 + (z / rz) ** 2) * 1.6)
    for (let u = -reach; u <= reach; u += cell) for (let p = -0.08; p <= 0.08; p += cell) { const X = x + c * u + d * p, Z = z - d * u + c * p, j = iz(Z) * nx + ix(X); top[j] = Math.max(top[j], Math.min(cap, y + K.t * size * 0.8)) }
  }
  bins.forEach(({ k, v, items }) => s.field(KIND[k].geo(v), KIND[k].m, items, { uvJitter: [1.3, 0.5] }, G))
  // crumbs, thickest near the heap, and the dust they came out of
  const bits: FieldItem[] = Array.from({ length: o.crumbs ?? 420 }, () => { const x = gauss() * rx * 1.7, z = gauss() * rz * 1.7, q = 0.004 + 0.016 * r() ** 3; return { p: [x, look(x, z) + q * 0.4, z] as V3, r: [r() * 6, r() * 6, r() * 6] as V3, s: [q, q * 0.6, q * 0.9] as V3, color: tint[Math.floor(r() * 5)] } })
  s.field(metricUV(new THREE.DodecahedronGeometry(1, 0)), s.mats.surface(o.mix.concrete && !o.mix.drywall ? 'concrete' : 'plaster', { color: o.crumb ?? (o.mix.concrete && !o.mix.drywall ? '#b9b5ac' : '#e8e4db') }), bits, {}, G)
  if (o.dust !== false) G.add(dust(s, rx * 3.6, rz * 3.6, { seed: (o.seed ?? 1) + 5, color: o.mix.concrete && !o.mix.drywall ? '#a39f96' : undefined }))
  return G
}
/** Broken length of wood: snapped across the grain, one end jagged */
function splinter(l: number, t: number, w: number, seed: number): Geo {
  const r = rng(seed * 13 + 1), n = 7, o: V2[] = [[-l / 2, -w / 2]]; for (let i = 0; i <= n; i++) o.push([l / 2 - r() * Math.min(0.14, l * 0.25) * (i % 2 ? 1 : 0.35), -w / 2 + (w * i) / n]); o.push([-l / 2, w / 2])
  return metricUV(extrude(o, t, { bevel: 0 }).rotateX(-Math.PI / 2), 'x')
}
function rock(seed: number, size: number, squash = 0.7): Geo {
  const g = mergeVertices(new THREE.IcosahedronGeometry(size / 2, 3).deleteAttribute('uv').deleteAttribute('normal')), p = g.attributes.position as THREE.BufferAttribute, r = rng(seed), k = Array.from({ length: 9 }, () => new THREE.Vector4(r() - 0.5, r() - 0.5, r() - 0.5, 0.5 + r() * 0.5)), v = new THREE.Vector3(), d = new THREE.Vector3()
  // cut flat faces off a ball: broken stone
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); for (const q of k) { d.set(q.x, q.y, q.z).normalize(); const a = v.dot(d) - size * 0.36 * q.w - size * 0.08; if (a > 0) v.addScaledVector(d, -a) } p.setXYZ(i, v.x, v.y * squash, v.z) }
  const f = g.toNonIndexed(); f.computeVertexNormals(); return metricUV(f)
}
/** Plaster dust: a very low mound whose edge runs out under the floor, so its outline is irregular */
export function dust(s: Stage, w: number, d: number, o: { seed?: number; color?: string; h?: number; cover?: number } = {}): THREE.Mesh {
  const nx = Math.min(150, Math.round(w / 0.018)), nz = Math.min(150, Math.round(d / 0.018)), g = new THREE.PlaneGeometry(w, d, nx, nz).rotateX(-Math.PI / 2), p = g.attributes.position as THREE.BufferAttribute, sd = (o.seed ?? 1) * 7.13, h = o.h ?? 0.006
  const hash = (a: number, b: number) => { const q = Math.sin(a * 127.1 + b * 311.7 + sd) * 43758.5453; return q - Math.floor(q) }, vn = (x: number, y: number) => { const i = Math.floor(x), j = Math.floor(y), a = smooth(x - i), b = smooth(y - j); return (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b }
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), e = Math.hypot(x / (w / 2), z / (d / 2)), n = 0.5 * vn(x * 3, z * 3) + 0.25 * vn(x * 8, z * 8) + 0.15 * vn(x * 21, z * 21) + 0.1 * vn(x * 47, z * 47); p.setY(i, h * (n + (o.cover ?? 0.28) - 0.5 - 0.75 * e ** 1.6) * 1.6) }
  g.computeVertexNormals(); const m = s.mesh(metricUV(g), s.mats.surface('plaster', { color: o.color ?? '#d8d3c8', scale: 0.5 })); m.castShadow = false; return m
}

// ---- what was in the walls --------------------------------------------------------------------------

const COPPER = { color: '#b87a55', rough: 0.4, metal: 1 }
/** Copper water line with soldered fittings at every corner and joint. Half inch by default. */
export function copper(s: Stage, runs: V3[][], o: { r?: number; joints?: V3[]; caps?: V3[]; fresh?: boolean } = {}): THREE.Group {
  const g = new THREE.Group(), r = o.r ?? 0.008, m = s.mats.plain(o.fresh ? { color: '#c67f55', rough: 0.25, metal: 1 } : COPPER), line: Geo[] = [], fit: Geo[] = [], tin: Geo[] = []
  for (const q of runs) {
    line.push(pipe(q, r, r * 1.6, 14))
    for (let i = 1; i < q.length - 1; i++) { const v = vec(q[i]), a = vec(q[i - 1]).sub(v).setLength(r * 3), b = vec(q[i + 1]).sub(v).setLength(r * 3), A = v.clone().add(a), B = v.clone().add(b); fit.push(pipe([A.toArray() as V3, q[i], B.toArray() as V3], r * 1.18, r * 1.7, 14)); for (const [e, d] of [[A, a], [B, b]] as const) tin.push(ring(e, d, r * 1.3, r * 0.5)) }
  }
  for (const c of o.joints ?? []) fit.push(at(cyl(r * 1.2, r * 1.2, r * 5, 16), ...c)), tin.push(at(cyl(r * 1.3, r * 1.3, r * 0.5, 16), c[0], c[1] + r * 2.5, c[2]), at(cyl(r * 1.3, r * 1.3, r * 0.5, 16), c[0], c[1] - r * 2.5, c[2]))
  for (const c of o.caps ?? []) fit.push(at(cyl(r * 1.22, r * 1.22, r * 2.4, 16, 'y', r * 0.3), ...c))
  g.add(s.mesh(merge([...line, ...fit]), m)); if (tin.length) g.add(s.mesh(merge(tin), s.mats.plain({ color: '#b4b2ab', rough: 0.38, metal: 0.9 })))
  return g
}
const ring = (c: THREE.Vector3, d: THREE.Vector3, r: number, l: number): Geo => { const g = cyl(r, r, l, 16); g.applyMatrix4(new THREE.Matrix4().compose(c, new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()), new THREE.Vector3(1, 1, 1))); return g }
/** Waste line. `look`: white PVC with purple primer at the hubs, black ABS, or old galvanised steel. */
export function drain(s: Stage, runs: V3[][], o: { r?: number; look?: 'pvc' | 'abs' | 'steel'; joints?: V3[]; dirty?: boolean } = {}): THREE.Group {
  const g = new THREE.Group(), r = o.r ?? 0.024, m = s.mats.plain(o.look === 'abs' ? { color: '#1d1c1c', rough: 0.4 } : o.look === 'steel' ? { color: '#77756f', rough: 0.62, metal: 0.55 } : { color: o.dirty ? '#d2cab6' : '#ebe8df', rough: 0.36 }), p: Geo[] = [], prime: Geo[] = []
  for (const q of runs) {
    p.push(pipe(q, r, r * 1.6, 20))
    for (let i = 1; i < q.length - 1; i++) { const v = vec(q[i]), a = vec(q[i - 1]).sub(v).setLength(r * 2.5), b = vec(q[i + 1]).sub(v).setLength(r * 2.5), A = v.clone().add(a), B = v.clone().add(b); p.push(pipe([A.toArray() as V3, q[i], B.toArray() as V3], r * 1.14, r * 1.7, 20), ring(A, a, r * 1.2, r * 0.7), ring(B, b, r * 1.2, r * 0.7)); prime.push(ring(A.add(a.setLength(r * 0.6)), a, r * 1.012, r * 0.7), ring(B.add(b.setLength(r * 0.6)), b, r * 1.012, r * 0.7)) }
  }
  for (const c of o.joints ?? []) { p.push(at(cyl(r * 1.16, r * 1.16, r * 3.4, 24, 'y', r * 0.08), ...c)); prime.push(at(cyl(r * 1.012, r * 1.012, r * 4.8, 24), ...c)) }
  g.add(s.mesh(merge(p), m)); if (prime.length && (o.look ?? 'pvc') === 'pvc') g.add(s.mesh(merge(prime), s.mats.plain({ color: '#7d5f9c', rough: 0.45 }))); return g
}
/** Cast-iron waste stack with bell hubs. `cut`: sawn off at the top; `sleeve`: joined to the new pipe above with a banded rubber coupling. */
export function stack(s: Stage, x: number, z: number, y0: number, y1: number, o: { r?: number; hubs?: number[]; sleeve?: boolean } = {}): THREE.Group {
  const g = new THREE.Group(), r = o.r ?? 0.052, p = [at(lathe([[0, 0], [r, 0], [r, y1 - y0], [r - 0.006, y1 - y0], [r - 0.006, y1 - y0 - 0.12], [0, y1 - y0 - 0.12]], 32), x, y0, z)]
  for (const y of o.hubs ?? []) p.push(at(lathe([[r, -0.07], [r + 0.008, -0.06], [r + 0.009, 0], [r + 0.013, 0.004], [r + 0.013, 0.022], [r + 0.004, 0.026], [r, 0.03]], 32), x, y, z))
  g.add(s.mesh(merge(p), s.mats.surface('soil', { color: '#4a4541', scale: 0.35, normal: 0.35, rough: 0.8 })))
  if (o.sleeve) { g.add(s.mesh(at(cyl(r + 0.006, r + 0.006, 0.12, 32, 'y', 0.004), x, y1, z), s.mats.plain({ color: '#1b1b1c', rough: 0.65 }))); g.add(s.mesh(merge([-0.04, 0.04].flatMap((d) => [at(cyl(r + 0.0075, r + 0.0075, 0.014, 32), x, y1 + d, z), at(box(0.02, 0.016, 0.014), x + 0.01, y1 + d, z + r + 0.012)])), s.mats.surface('brushed', { color: '#c4c7c9' }))) }
  return g
}
/** Shut-off valve on a stub coming out of the wall, closed, with the cut supply hose still on it. Origin: where the pipe leaves the wall. */
export function stopValve(s: Stage, o: { hose?: number; seed?: number } = {}): THREE.Group {
  const g = new THREE.Group(), chrome = s.mats.plain({ color: '#c9cbcc', rough: 0.22, metal: 1 }), r = rng(o.seed ?? 1)
  g.add(s.mesh(at(cyl(0.008, 0.008, 0.09, 14, 'z'), 0, 0, 0.02), s.mats.plain(COPPER)))
  g.add(s.mesh(merge([at(lathe([[0.008, 0], [0.032, 0], [0.03, 0.004], [0.012, 0.009], [0.008, 0.009]], 28), 0, 0, 0.001, Math.PI / 2), at(cyl(0.012, 0.012, 0.03, 18, 'z', 0.002), 0, 0, 0.066), at(cyl(0.009, 0.009, 0.03, 14), 0, 0.02, 0.07), at(cyl(0.0125, 0.0125, 0.012, 6), 0, 0.036, 0.07), at(cyl(0.006, 0.006, 0.022, 12, 'z'), 0, 0, 0.09)]), chrome))
  const oval = lathe([[0, 0], [0.018, 0], [0.02, 0.004], [0.018, 0.009], [0, 0.011]], 24); oval.scale(1, 1, 0.62); g.add(s.mesh(at(oval, 0, 0, 0.1, Math.PI / 2), s.mats.plain({ color: '#b9bcbd', rough: 0.3, metal: 1 })))
  if (o.hose) { const l = o.hose, a = (r() - 0.5) * 0.12, b = 0.05 + r() * 0.05; g.add(s.mesh(tube([[0, 0.04, 0.07], [0, 0.09, 0.075], [a * 0.5, 0.12, 0.1 + b], [a, 0.05, 0.13 + b], [a * 1.4, 0.12 - l, 0.12 + b]], 0.0055, { radial: 10, seg: 40 }), s.mats.surface('brushed', { color: '#aeb2b4', rough: 1.6, scale: 0.05 }))) }
  return g
}
/** Rag stuffed into an open drain so sewer gas stays out */
export function rag(s: Stage, size = 0.05, color = '#8d9aa6'): THREE.Mesh {
  const g = mergeVertices(new THREE.IcosahedronGeometry(1, 10).deleteAttribute('uv').deleteAttribute('normal')), p = g.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3()
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const a = Math.atan2(v.z, v.x), k = 1 + 0.16 * Math.sin(a * 5 + v.y * 4) + 0.1 * Math.sin(a * 9 - v.y * 7) + 0.07 * Math.sin(v.x * 17 + v.z * 13); v.multiplyScalar(size * k * (v.y > 0 ? 1 : 0.8)); p.setXYZ(i, v.x, v.y * 0.8, v.z) }
  g.computeVertexNormals(); return s.mesh(metricUV(g), s.mats.surface('linen', { color, normal: 1.4 }))
}
/** Closet flange left behind when the toilet comes off: iron ring, smeared wax, bolts, a rag in the pipe. Lies on the floor. */
export function flange(s: Stage): THREE.Group {
  const g = new THREE.Group(), wax = lathe([[0.05, 0], [0.085, 0], [0.09, 0.008], [0.078, 0.017], [0.06, 0.013], [0.05, 0.004]], 40), p = wax.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)); p.setY(i, p.getY(i) * (0.75 + 0.5 * Math.sin(a * 3 + 1) * Math.sin(a * 7))); p.setX(i, p.getX(i) * (1 + 0.05 * Math.sin(a * 5))) } wax.computeVertexNormals()
  g.add(s.mesh(lathe([[0.047, -0.12], [0.05, 0.002], [0.092, 0.002], [0.092, 0.009], [0.052, 0.009], [0.05, 0.006], [0.044, 0.004], [0.044, -0.12]], 40), s.mats.plain({ color: '#6d5446', rough: 0.7, metal: 0.5 })), s.mesh(wax, s.mats.plain({ color: '#a8813f', rough: 0.4 }), [0, 0.008, 0]))
  g.add(s.mesh(merge([-1, 1].flatMap((q) => [at(cyl(0.003, 0.003, 0.055, 10), q * 0.076, 0.034, 0), at(cyl(0.009, 0.009, 0.004, 6), q * 0.076, 0.012, 0)])), s.mats.plain({ color: '#b08a45', rough: 0.4, metal: 1 }))); const q = rag(s, 0.052, '#a4553f'); q.position.y = 0.02; g.add(q); return g
}
/** Old cable stapled along the framing. `ends` hang loose: cut, stripped, each wire under a wire nut. */
export function cable(s: Stage, runs: V3[][], o: { color?: string; r?: number; ends?: V3[]; staples?: V3[] } = {}): THREE.Group {
  const g = new THREE.Group(), r = o.r ?? 0.0048; g.add(s.mesh(merge(runs.map((q) => tube(q, r, { radial: 8, seg: Math.max(12, q.length * 9), tension: 0.3 }))), s.mats.plain({ color: o.color ?? '#d9d4c6', rough: 0.6 })))
  if (o.staples?.length) g.add(s.mesh(merge(o.staples.map((q) => at(box(0.016, 0.003, 0.009, { bevel: 0 }), ...q))), s.mats.plain({ color: '#8d8f90', rough: 0.4, metal: 1 })))
  ;(o.ends ?? []).forEach((e, i) => { const w = whip(s, i + 1); w.position.set(...e); g.add(w) }); return g
}
/** Three loose wires with wire nuts, hanging from the origin */
export function whip(s: Stage, seed = 1): THREE.Group {
  const g = new THREE.Group(), r = rng(seed * 19), col = ['#17181a', '#e6e4dd', '#a8653c'], nut = ['#d9a51e', '#c8402b', '#d9a51e']
  col.forEach((c, i) => { const a = i * 2.1 + r() * 1.2, l = 0.09 + r() * 0.07, e: V3 = [Math.cos(a) * 0.045, -l, Math.sin(a) * 0.035]; g.add(s.mesh(tube([[0, 0.01, 0], [e[0] * 0.2, -l * 0.4, e[2] * 0.2], [e[0] * 1.2, -l * 0.75, e[2] * 1.2], e], 0.0016, { radial: 6, seg: 16 }), s.mats.plain({ color: c, rough: 0.45, metal: i === 2 ? 1 : 0 })), s.mesh(at(cyl(0.0065, 0.0035, 0.018, 10), e[0], e[1] - 0.006, e[2], Math.PI), s.mats.plain({ color: nut[i], rough: 0.45 }))) }); return g
}
/** Old steel device box nailed to a stud, wires hanging out. Origin: centre of its open face. */
export function steelBox(s: Stage, seed = 1): THREE.Group {
  const g = new THREE.Group(), w = whip(s, seed); g.add(s.mesh(merge([at(box(0.052, 0.078, 0.002, { bevel: 0 }), 0, 0, -0.055), ...[-1, 1].flatMap((q) => [at(box(0.002, 0.078, 0.056, { bevel: 0 }), q * 0.026, 0, -0.027), at(box(0.052, 0.002, 0.056, { bevel: 0 }), 0, q * 0.039, -0.027)]), ...[-1, 1].map((q) => at(box(0.014, 0.012, 0.002, { bevel: 0 }), 0, q * 0.046, 0))]), s.mats.surface('galvanized', { rough: 1.2 }))); w.position.set(0, 0.01, -0.02); w.rotation.x = -0.7; g.add(w); return g
}
/** Insulation left in the stud bays: slumped, torn, some of it gone. Bays by their centre x and the height the batt still reaches. */
export function oldBatts(s: Stage, bays: { x: number; y0?: number; y1: number; w?: number }[], o: { color?: string; seed?: number } = {}): THREE.Group {
  const G = new THREE.Group(), m = s.mats.surface('fiberglass', { color: o.color ?? '#e6b3ac', scale: 0.7 })
  bays.forEach(({ x, y0 = 0.05, y1, w = 0.37 }, k) => {
    const h = y1 - y0, nx = 28, ny = Math.max(6, Math.round(h / 0.045)), g = new THREE.PlaneGeometry(w, h, nx, ny), p = g.attributes.position as THREE.BufferAttribute, r = rng((o.seed ?? 1) * 101 + k), ph = r() * 6, tear = r() * 0.16
    for (let i = 0; i < p.count; i++) { const u = p.getX(i) / w + 0.5, v = p.getY(i) / h + 0.5, y = v * h, e = Math.min(u, 1 - u), up = Math.max(0, v - 0.8) / 0.2; p.setXYZ(i, p.getX(i), y0 + y - up * (0.04 + tear) * (0.5 + 0.3 * Math.sin(u * 7 + ph) + 0.25 * Math.sin(u * 23 + ph * 2) + 0.2 * Math.sin(u * 51)) - 0.02 * up, Math.min(-0.018, -0.052 + 0.028 * Math.min(1, e * 9) + 0.02 * Math.sin(y * 7 + ph) * Math.sin(u * 5 + ph) + 0.012 * Math.sin(y * 23 + u * 11) + up * up * 0.07 * (0.6 + Math.sin(u * 6 + ph)) + 0.03 * (1 - v))) }
    g.computeVertexNormals(); const q = s.mesh(metricUV(g, 'y', [k * 0.37, 0]), s.mats.copy(m), [x, 0, 0]); (q.material as LitMaterial).side = THREE.DoubleSide; G.add(q)
  }); return G
}
/** Screws and nails still sticking out of the framing, some with a scrap of drywall paper caught under them. `xs`: the studs. */
export function scars(s: Stage, xs: number[], h: number, o: { openings?: Opening[]; seed?: number; paint?: string; scraps?: number; z?: number } = {}): THREE.Group {
  const g = new THREE.Group(), r = rng(o.seed ?? 5), pins: FieldItem[] = [], bits: FieldItem[][] = [[], [], []], z = o.z ?? -0.0127
  for (const x of xs) for (let y = 0.12 + r() * 0.1; y < h - 0.08; y += 0.2 + r() * 0.16) {
    if ((o.openings ?? []).some((q) => x > q[0] - 0.05 && x < q[2] + 0.05 && y > q[1] - 0.05 && y < q[3] + 0.05)) continue
    const X = x + (r() - 0.5) * 0.018; pins.push({ p: [X, y, z + 0.008], r: [(r() - 0.5) * 0.7, (r() - 0.5) * 0.5, 0] }); if (r() < (o.scraps ?? 0.16)) { const q = 0.06 + 0.2 * r() ** 2; bits[Math.floor(r() * 3)].push({ p: [X, y + (r() - 0.5) * 0.02, z + 0.003], r: [Math.PI / 2 + (r() - 0.5) * 0.25, 0, 0].map((v, i) => (i === 1 ? r() * 6.28 : v)) as V3, s: [q, 0.35, q * (0.6 + 1.6 * r())] }) }
  }
  s.field(merge([at(cyl(0.0017, 0.0017, 0.026, 6, 'z'), 0, 0, 0), at(cyl(0.004, 0.0026, 0.0025, 10, 'z'), 0, 0, 0.013)]), s.mats.plain({ color: '#4a4643', rough: 0.55, metal: 0.7 }), pins, {}, g)
  bits.forEach((b, i) => { if (b.length) s.field(shard(60 + i, 0.34, 0.24, 0.0127, o.paint ?? '#d5c8a4', '#f1efe9', '#a79c89'), s.mats.surface('plaster', { vertexColors: true }), b, {}, g) }); return g
}

// ---- tools and hauling ------------------------------------------------------------------------------

export function wheelbarrow(s: Stage, load?: THREE.Object3D): THREE.Group {
  const g = new THREE.Group(), steel = s.mats.plain({ color: '#3f5f52', rough: 0.6, metal: 0.2 }), wood = s.mats.surface('pineOld'), k = s.mats.plain({ color: '#1b1b1c', rough: 0.7 }), ringAt = (w: number, l: number, y: number, dz: number, n = 40): V3[] => Array.from({ length: n }, (_, i) => { const a = (i / n) * 6.2832, c = Math.cos(a), d = Math.sin(a), q = (Math.abs(c) ** 4 + Math.abs(d) ** 4) ** -0.25; return [c * q * w, y, d * q * l + dz] })
  const rows = [ringAt(0.17, 0.24, 0.32, 0.06), ringAt(0.31, 0.43, 0.612, 0), ringAt(0.328, 0.448, 0.612, 0), ringAt(0.328, 0.448, 0.624, 0), ringAt(0.305, 0.425, 0.624, 0), ringAt(0.165, 0.235, 0.328, 0.06)], tri: number[] = [], n = 40
  for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < n; i++) { const a = rows[j][i], b = rows[j][(i + 1) % n], c = rows[j + 1][(i + 1) % n], d = rows[j + 1][i]; tri.push(...a, ...d, ...c, ...a, ...c, ...b) }
  for (let i = 1; i < n - 1; i++) tri.push(...rows[0][0], ...rows[0][i], ...rows[0][i + 1], ...rows[5][0], ...rows[5][i + 1], ...rows[5][i])
  g.add(s.mesh(flat(tri), s.mats.copy(steel)), s.mesh(merge([-1, 1].map((q) => pipe([[q * 0.1, 0.2, -0.62], [q * 0.2, 0.32, -0.1], [q * 0.29, 0.48, 0.85]], 0.017, 0.2))), wood), s.mesh(merge([...[-1, 1].map((q) => pipe([[q * 0.2, 0.36, 0.1], [q * 0.22, 0, 0.26], [q * 0.22, 0, 0.42], [q * 0.24, 0.42, 0.46]], 0.011, 0.05)), at(cyl(0.011, 0.011, 0.44, 10, 'x'), 0, 0.1, 0.44)]), k), s.mesh(at(new THREE.TorusGeometry(0.155, 0.045, 14, 40), 0, 0.2, -0.6, 0, Math.PI / 2), k))
  if (load) { load.position.y = 0.52; load.scale.setScalar(0.62); g.add(load) } return g
}
/** Round 44-gallon can. `full` heaps rubble over the rim. */
export function wasteCan(s: Stage, color = '#6d7274', full = true, seed = 4): THREE.Group {
  const g = new THREE.Group(); g.add(s.mesh(lathe([[0, 0.02], [0.24, 0.02], [0.245, 0], [0.285, 0.55], [0.29, 0.56], [0.29, 0.58], [0.3, 0.74], [0.315, 0.745], [0.315, 0.775], [0.3, 0.78], [0.292, 0.77], [0.245, 0.03], [0, 0.03]], 44), s.mats.plain({ color, rough: 0.6 })), s.mesh(merge([-1, 1].map((q) => at(softBox(0.05, 0.05, 0.13, 0.015), q * 0.315, 0.66, 0))), s.mats.plain({ color, rough: 0.6 })))
  if (full) { const h = heap(s, { r: [0.13, 0.13], h: 0.22, n: 34, seed, mix: { drywall: 3, lath: 1, stud: 0.6 }, crumbs: 0, dust: false }); h.position.y = 0.66; g.add(h) } return g
}
export function shovel(s: Stage): THREE.Group { const g = new THREE.Group(), b = new THREE.PlaneGeometry(0.24, 0.3, 14, 14), p = b.attributes.position as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setXYZ(i, x * (y < -0.08 ? 1 - (y + 0.08) ** 2 * 6 : 1), y, 0.9 * x * x + 0.4 * Math.max(0, -y) ** 2) } b.computeVertexNormals(); const m = s.mats.copy(s.mats.surface('brushed', { color: '#7f8284', rough: 1.7 })); m.side = THREE.DoubleSide; g.add(s.mesh(at(metricUV(b), 0, 0.15, 0), m), s.mesh(at(cyl(0.017, 0.019, 1.15, 14), 0, 0.86, 0.012), s.mats.surface('pineOld')), s.mesh(at(cyl(0.021, 0.021, 0.14, 14), 0, 0.33, 0.01), s.mats.plain({ color: '#2a2b2d', rough: 0.6 }))); return g }
export function sledge(s: Stage): THREE.Group { const g = new THREE.Group(); g.add(s.mesh(at(cyl(0.015, 0.019, 0.86, 14), 0, 0.46, 0), s.mats.surface('pine', { color: '#d9b98a' })), s.mesh(box(0.17, 0.065, 0.065, { bevel: 0.012 }), s.mats.plain({ color: '#3a3a3b', rough: 0.55, metal: 0.8 }), [0, 0.88, 0])); return g }
export function pryBar(s: Stage): THREE.Mesh { return s.mesh(merge([tube([[0, 0.02, 0.07], [0, 0.0, 0.03], [0, 0.03, 0], [0, 0.2, 0], [0, 0.7, 0], [0, 0.76, 0.02]], 0.0085, { radial: 6, seg: 60 }), at(box(0.026, 0.05, 0.006), 0, 0.775, 0.028, 0.5), at(box(0.026, 0.04, 0.006), 0, 0.03, 0.082, 1.2)]), s.mats.plain({ color: '#8b2f22', rough: 0.5, metal: 0.4 })) }
export function recipSaw(s: Stage): THREE.Group { const g = new THREE.Group(); g.add(s.mesh(merge([at(softBox(0.24, 0.085, 0.075, 0.022), 0, 0.09, 0), at(softBox(0.12, 0.13, 0.05, 0.02), -0.16, 0.08, 0)]), s.mats.plain({ color: '#b3261e', rough: 0.45 })), s.mesh(merge([at(softBox(0.12, 0.07, 0.07, 0.015), 0.16, 0.09, 0), at(softBox(0.1, 0.05, 0.08, 0.012), -0.18, 0.01, 0), at(box(0.012, 0.07, 0.06), 0.235, 0.085, 0)]), s.mats.plain({ color: '#1d1e20', rough: 0.55 })), s.mesh(at(box(0.16, 0.018, 0.0012, { bevel: 0 }), 0.31, 0.085, 0), s.mats.plain({ color: '#a9abad', rough: 0.35, metal: 1 }))); return g }
/** Contractor bag, full and tied, slumped on the floor. Black film with sharp creases. */
export function bag(s: Stage, seed = 1, size = 1): THREE.Mesh {
  const g = mergeVertices(new THREE.IcosahedronGeometry(1, 28).deleteAttribute('uv').deleteAttribute('normal')), p = g.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3(), r = rng(seed), k = Array.from({ length: 26 }, () => ({ d: new THREE.Vector3(r() - 0.5, (r() - 0.5) * 0.9, r() - 0.5).normalize(), a: 0.015 + r() * 0.045, f: 5 + r() * 16, q: r() * 6 })), lump = Array.from({ length: 6 }, () => ({ d: new THREE.Vector3(r() - 0.5, r() * 0.4 - 0.3, r() - 0.5).normalize(), a: 0.08 + r() * 0.13 }))
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize(); const y = v.y, a = Math.atan2(v.z, v.x); let q = 1; for (const l of lump) q += l.a * Math.max(0, v.dot(l.d)) ** 6 * 2
    for (const c of k) q += c.a * (1 - Math.abs(Math.sin(c.f * v.dot(c.d) + c.q))) ** 3 * 0.55
    const neck = Math.max(0, y - 0.45) / 0.55; q *= 1 - 0.86 * smooth(Math.min(1, neck * 1.05)) ** 0.8; q += neck * 0.05 * Math.sin(a * 11 + seed)
    p.setXYZ(i, (v.x * q + 0.32 * neck ** 2) * 0.34 * size, Math.max(0, (y * (y < 0 ? 0.62 : 1.02) + 0.55) * 0.34 * size + neck ** 6 * 0.03 * size), v.z * q * 0.32 * size)
  }
  g.computeVertexNormals(); return s.mesh(metricUV(g), s.mats.plain({ color: '#0f1011', rough: 0.24 }))
}
/** Clear poly sheeting taped up to keep the dust in: hangs in soft folds, blue tape along the top. */
export function polyWall(s: Stage, w: number, h: number, seed = 1): THREE.Group {
  const g = new THREE.Group(), q = new THREE.PlaneGeometry(w, h, Math.round(w / 0.03), 30), p = q.attributes.position as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) { const x = p.getX(i), v = 0.5 - p.getY(i) / h; p.setZ(i, (0.004 + 0.03 * v) * Math.sin(x * 17 + seed + Math.sin(x * 5) * 2) + 0.02 * v * Math.sin(x * 41 + v * 3) + 0.03 * v * Math.sin(v * 9 + x * 3)) } q.computeVertexNormals()
  const m = s.mesh(metricUV(at(q, w / 2, h / 2, 0)), s.mats.plain({ color: '#eef2f3', rough: 0.22, opacity: 0.34, side: THREE.DoubleSide })); m.castShadow = false; g.add(m, s.mesh(at(box(w, 0.05, 0.001, { bevel: 0 }), w / 2, h - 0.02, 0.006), s.mats.plain({ color: '#2f6fc4', rough: 0.75 }))); return g
}

/** Where a part rests from each moment on: `[moment, place, turn]`. It keeps its own place before the first one and is gone after `until`. Time-lapse: nothing is ever caught in the air. */
export function poses(s: Stage, o: THREE.Object3D, steps: [number, V3, V3?][], until = 2) {
  const P = o.position.toArray() as V3, R: V3 = [o.rotation.x, o.rotation.y, o.rotation.z]
  s.tween((p) => { o.visible = p < until; const k = steps.findLast((q) => p >= q[0]); o.position.set(...(k?.[1] ?? P)); o.rotation.set(...(k?.[2] ?? R)) }); return o
}
/** Empty cabinet box with a shelf, doors off, one side split. Origin: centre of its floor side. */
export function carcass(s: Stage, w: number, h: number, d: number, m: LitMaterial): THREE.Mesh {
  const t = 0.014; return s.mesh(merge([at(box(t, h, d, { bevel: 0, grain: 'y' }), -w / 2, h / 2, 0), at(box(t, h, d, { bevel: 0, grain: 'y' }), w / 2, h / 2, 0), at(box(w, t, d, { bevel: 0 }), 0, t, 0), at(box(w, t, d, { bevel: 0 }), 0, h - t, 0), at(box(w, t, d * 0.9, { bevel: 0 }), 0.01, h * 0.52, -0.01, 0, 0, 0.07), at(box(w, h, 0.005, { bevel: 0, grain: 'y' }), 0, h / 2, -d / 2), ...[-1, 1].map((q) => at(box(0.04, h, 0.018, { grain: 'y' }), q * (w / 2 - 0.02), h / 2, d / 2))]), m)
}
/** Length of old counter snapped off at both ends, its chipboard core showing. Lies flat, centred. */
export function brokenTop(s: Stage, l: number, d: number, face: LitMaterial, seed = 1): THREE.Group {
  const r = rng(seed * 7), o: V2[] = [], n = 7; for (let i = 0; i <= n; i++) o.push([l / 2 + (r() - 0.5) * 0.09, -d / 2 + (d * i) / n]); for (let i = n; i >= 0; i--) o.push([-l / 2 + (r() - 0.5) * 0.09, -d / 2 + (d * i) / n])
  const g = new THREE.Group(); g.add(s.mesh(metricUV(extrude(o, 0.034, { bevel: 0 }).rotateX(-Math.PI / 2)), s.mats.surface('osb', { color: '#c9b28a', scale: 0.25 })), s.mesh(metricUV(at(extrude(o.map(([x, z]): V2 => [x * 0.985, z]), 0.0016, { bevel: 0 }).rotateX(-Math.PI / 2), 0, 0.018, 0)), face)); return g
}
/** 2 in. mosaic as it comes off a floor: single squares (0 to 2), or a few still held together by the mortar behind them, some snapped */
function clump(seed: number, glaze: string): Geo {
  const r = rng(seed * 23 + 5), [nx, ny] = [[1, 1], [1, 1], [2, 1], [2, 2], [3, 2], [3, 3], [4, 2], [4, 3]][seed % 8], u = 0.0508, g: Geo[] = [], tone: [number, string, string][] = []
  const put = (q: Geo, top: string, side: string) => { const f = q.index ? q.toNonIndexed() : q; g.push(f); tone.push([f.attributes.position.count, top, side]) }, clay = ['#e4dacb', '#d9cdbb', '#ece4d8']
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const edge = (i === 0 || i === nx - 1) && (j === 0 || j === ny - 1), x = (i - (nx - 1) / 2) * u, z = (j - (ny - 1) / 2) * u; if (edge && nx * ny > 3 && r() < 0.45) continue
    const a = u * (0.49 + 0.05 * r()), b = u * (0.49 + 0.05 * r()), bed: V2[] = [[-a, -b * 0.8], [-a * 0.7, -b], [a * 0.8, -b], [a, -b * 0.6], [a, b * 0.75], [a * 0.6, b], [-a * 0.75, b], [-a, b * 0.7]]; put(at(extrude(bed, 0.0045, { bevel: 0 }).rotateX(-Math.PI / 2), x, -0.0045, z), '#aba597', '#b9b3a6')
    const h = 0.0242, cut = (edge || nx * ny < 3) && r() < 0.35 ? -h + 2 * h * (0.3 + 0.5 * r()) : h, piece: V2[] = [[-h, -h], [h, -h], [h, cut], [cut < h ? -h + (cut + h) * r() : -h, h], [-h, h]]
    put(at(extrude(piece, 0.007, { bevel: 0 }).rotateX(-Math.PI / 2), x, 0.0012, z), glaze, clay[Math.floor(r() * 3)])
  }
  const m = merge(g), nor = m.attributes.normal, col = new Float32Array(m.attributes.position.count * 3); let v = 0; for (const [n, top, side] of tone) { const a = new THREE.Color(top), b = new THREE.Color(side); for (let i = 0; i < n; i++, v++) (nor.getY(v) > 0.7 ? a : b).toArray(col, v * 3) }
  m.setAttribute('color', new THREE.BufferAttribute(col, 3)); return m
}
/** What shows at the top of a full waste can: broken board resting on the rim and snapped studs that stand inside it. For a `wasteCan` made with `full` off. `studs`: the directions they lean in. */
export function canLoad(s: Stage, o: { seed?: number; paint?: string; studs?: number[] } = {}): THREE.Group {
  const G = new THREE.Group(), r = rng((o.seed ?? 4) * 41), layer = (n: number, y: number, seed: number, mix: HeapOptions['mix'], w: number, h: number) => { const q = heap(s, { r: [w, w], h, n, seed, paint: o.paint, mix, crumbs: 0, dust: false }); q.position.y = y; G.add(q) }
  G.add(s.mesh(cyl(0.285, 0.285, 0.01, 36), s.mats.surface('plaster', { color: '#6f6a61' }), [0, 0.66, 0])); layer(70, 0.665, (o.seed ?? 4) + 9, { mosaic: 1 }, 0.08, 0.05); layer(46, 0.782, o.seed ?? 4, { drywall: 1 }, 0.12, 0.13)
  // snapped where the grain gave way: fine teeth and one long splinter
  const snapped = (l: number, w: number): Geo => { const n = 17, long = 3 + Math.floor(r() * 11), tilt = (r() - 0.5) * 0.09, e: V2[] = Array.from({ length: n + 1 }, (_, i) => [l / 2 - 0.05 + tilt * (i / n - 0.5) + 0.022 * r() ** 2 + 0.07 * Math.exp(-((i - long) ** 2) / 1.6) + 0.03 * Math.exp(-((i - long - 5) ** 2) / 3), -w / 2 + (w * i) / n]); return metricUV(extrude([[-l / 2, -w / 2], ...e, [-l / 2, w / 2]], 0.038, { bevel: 0 }).rotateX(-Math.PI / 2), 'x', [r(), r() * 0.4]) }
  ;(o.studs ?? [0.3, -0.8, 1.1]).forEach((a) => { const l = 0.7 + 0.3 * r(), q = 0.46 + 0.14 * r(), g = new THREE.Group(), m = s.mesh(snapped(l, 0.089), s.mats.surface('pineOld')); g.rotation.y = -a; m.rotation.z = Math.PI / 2 - q; m.position.set(0.264 + (l / 2 - 0.5) * Math.sin(q), 0.79 + (l / 2 - 0.5) * Math.cos(q), 0); g.add(m); G.add(g) }); return G
}
