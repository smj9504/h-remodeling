import * as THREE from 'three'
import { at, box, cyl, extrude, lathe, merge, mergeVertices, metricUV, pipe, rng, softBox, tube, type V3 } from './geo'
import { smooth, type FieldItem, type Stage } from '../engine/stage'
import type { LitMaterial } from '../engine/materials'
import type { Opening } from './envelope'

/**
 * Rooms being torn down: sheets that break off in ragged pieces, heaps that settle under their own weight, and what was
 * hidden in the walls (old copper, PVC drains, cut cable, sagging insulation). Wall parts use the frame of the wall:
 * x along it, y up, z = 0 on the face of the drywall, studs from z = -0.013 to -0.102.
 * Nothing here floats: the story is a time-lapse of resting states, switched with `Stage.show` and `poses`.
 */
type V2 = [number, number]
type Geo = THREE.BufferGeometry
type Frame = { g: THREE.Object3D; w: number; h: number }
const vec = (p: V3) => new THREE.Vector3(...p)

/** Smooth random field, 0..1 */
const field2 = (seed: number) => { const hash = (a: number, b: number) => { const q = Math.sin(a * 127.1 + b * 311.7 + seed * 7.13) * 43758.5453; return q - Math.floor(q) }; return (x: number, y: number) => { const i = Math.floor(x), j = Math.floor(y), a = smooth(x - i), b = smooth(y - j); return (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b } }
/** Where board gives way between two points: nearly straight over its length, chipped and stepped close up */
const snap = (r: () => number, a: V2, b: V2, rough: readonly number[]): V2[] => { let L = [a, b]; for (const q of rough) { const o: V2[] = [L[0]]; for (let i = 0; i < L.length - 1; i++) { const [p, s] = [L[i], L[i + 1]], d = (r() - 0.5) * q, t = 0.35 + 0.3 * r(); o.push([p[0] + (s[0] - p[0]) * t - (s[1] - p[1]) * d, p[1] + (s[1] - p[1]) * t + (s[0] - p[0]) * d], s) } L = o } return L }

// ---- sheets that break ------------------------------------------------------------------------------

interface Edge { pts: V2[]; next: number; hard: boolean }
interface Piece { id: number; c: V2; edges: Edge[] }
/** Break a sheet into irregular pieces that fit together exactly. Borders and openings stay straight. */
function shatter(w: number, h: number, ops: Opening[], [cw, ch]: V2, seed: number, seam: number[] = []): Piece[] {
  const r = rng(seed), lines = (len: number, step: number, hard: number[]) => { const s = [...new Set([0, len, ...hard.filter((v) => v > 0.01 && v < len - 0.01)])].sort((a, b) => a - b), o: number[] = []; for (let i = 0; i < s.length - 1; i++) { const n = Math.max(1, Math.round((s[i + 1] - s[i]) / step)); for (let k = 0; k < n; k++) o.push(s[i] + ((s[i + 1] - s[i]) * k) / n) } return [...o, len] }
  const xs = lines(w, cw, ops.flatMap((q) => [q[0], q[2]])), ys = lines(h, ch, [...ops.flatMap((q) => [q[1], q[3]]), ...seam]), joint = (y: number) => seam.some((q) => Math.abs(q - y) < 1e-6), e = 1e-4, nx = xs.length - 1, ny = ys.length - 1
  const inside = (x: number, y: number, t = e) => ops.some((q) => x > q[0] - t && x < q[2] + t && y > q[1] - t && y < q[3] + t), rim = (x: number, y: number) => x < e || x > w - e || y < e || y > h - e || inside(x, y)
  const V = ys.map((y) => xs.map((x): V2 => (rim(x, y) ? [x, y] : [x + (r() - 0.5) * cw * 0.7, joint(y) ? y : y + (r() - 0.5) * ch * 0.7]))), hard = ys.map((y) => xs.map((x) => rim(x, y)))
  const crack = (a: V2, b: V2, straight: boolean, even = false): V2[] => (straight ? [a, b] : snap(r, a, b, even ? [0.004, 0.012, 0.05, 0.12, 0.3] : [0.16, 0.14, 0.24, 0.42, 0.5]))
  const H = ys.map((y, j) => xs.slice(0, -1).map((x, i) => { const s = hard[j][i] && hard[j][i + 1] && rim((x + xs[i + 1]) / 2, y); return { pts: crack(V[j][i], V[j][i + 1], s, joint(y)), hard: s } }))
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
  /** Heights at which two boards meet: they part there in a straight line */
  seams?: number[]
  /** Story moment at which the piece around x, y comes off (anything above 1: it stays). `r` is random, 0..1. */
  gone: (x: number, y: number, r: number) => number
  /** The states shown: the sheet looks the same from one of these moments to the next. The last one ends it. */
  moments: number[]
  front: LitMaterial
  /** Broken edge and hidden side */
  core?: LitMaterial; back?: LitMaterial
  /** Areas that look different: bare wall where a cabinet hung, glue, an old colour. x0, y0, x1, y1. */
  patches?: { at: Opening | Opening[]; m: LitMaterial; uv?: V2 }[]
  thick?: number; z?: number
  /** How far paper or glaze has torn back from the broken edge */
  rim?: number
}
/** A wall, ceiling or floor finish that comes off piece by piece and leaves ragged, crumbling edges. */
export function torn(s: Stage, f: Frame, o: TornOptions): THREE.Group {
  const G = new THREE.Group(), P = shatter(f.w, f.h, o.openings ?? [], o.cell ?? [0.36, 0.44], o.seed ?? 1, o.seams), r = rng((o.seed ?? 1) + 77), when = new Map(P.map((q) => [q.id, o.gone(q.c[0], q.c[1], r())])), t = o.thick ?? 0.0127, z = o.z ?? 0, rim = o.rim ?? 0.014
  const core = o.core ?? s.mats.surface('plaster', { color: '#d3cdc1' }), back = o.back ?? s.mats.surface('kraft', { color: '#a9a194' }), M = [o.front, core, back, ...(o.patches ?? []).map((q) => q.m)]
  f.g.add(G)
  for (let k = 0; k < o.moments.length - 1; k++) {
    const p = o.moments[k], tri: number[][] = M.map(() => []), rr = rng((o.seed ?? 1) * 31 + 5)
    // What is left hangs together: a few squares on their own would have come down with the rest
    const left = new Set(P.filter((q) => when.get(q.id)! > p).map((q) => q.id)), by = new Map(P.map((q) => [q.id, q])), seen = new Set<number>()
    if (P.length > 24) for (const id of [...left]) { if (seen.has(id)) continue; const g = [id]; seen.add(id); for (let i = 0; i < g.length; i++) for (const e of by.get(g[i])!.edges) if (left.has(e.next) && !seen.has(e.next)) { seen.add(e.next); g.push(e.next) } if (g.length < 6) g.forEach((q) => left.delete(q)) }
    for (const q of P) {
      if (!left.has(q.id)) continue
      const F: V2[] = [], E: V2[] = [], B: V2[] = [], open: boolean[] = []
      for (const e of q.edges) {
        const raw = !e.hard && !left.has(e.next), long = e.pts.length - 1, peel = rr() < 0.4 ? 1.2 + 2.4 * rr() : 0, mid = 0.25 + 0.5 * rr(), wide = 0.12 + 0.3 * rr()
        e.pts.slice(0, -1).forEach((a, i) => {
          if (!raw || !i) { F.push(a); E.push(a); B.push(a) } else { const b = e.pts[i + 1], c = e.pts[i - 1], dx = b[0] - c[0], dy = b[1] - c[1], l = Math.hypot(dx, dy) || 1, m = (v: number): V2 => [a[0] - (dy / l) * v, a[1] + (dx / l) * v]; const u = i / long, pull = peel * Math.max(0, 1 - ((u - mid) / wide) ** 2) * Math.min(1, u * 6, (1 - u) * 6); F.push(m(rim * (0.08 + 0.5 * rr() ** 2 + pull * (0.7 + 0.45 * rr())))); E.push(m(rim * 0.3 * rr())); B.push(m(rim * 0.6 * rr() ** 2)) }
          open.push(raw)
        })
      }
      let rest = [F]; (o.patches ?? []).forEach((c, i) => { for (const [x0, y0, x1, y1] of (Array.isArray(c.at[0]) ? c.at : [c.at]) as Opening[]) { const next: V2[][] = []; for (const g of rest) { next.push(clip(g, 0, x0, -1), clip(g, 0, x1, 1)); const mid = clip(clip(g, 0, x0, 1), 0, x1, -1); next.push(clip(mid, 1, y0, -1), clip(mid, 1, y1, 1)); fill(clip(clip(mid, 1, y0, 1), 1, y1, -1), z, true, tri[3 + i]) } rest = next.filter((g) => g.length > 2) } })
      rest.forEach((g) => fill(g, z, true, tri[0])); fill(B, z - t, false, tri[2])
      open.forEach((x, i) => { if (!x) return; const j = (i + 1) % F.length, band = (A: V2[], za: number, C: V2[], zc: number) => tri[1].push(A[i][0], A[i][1], za, C[i][0], C[i][1], zc, C[j][0], C[j][1], zc, A[i][0], A[i][1], za, C[j][0], C[j][1], zc, A[j][0], A[j][1], za); band(F, z, E, z - t * 0.35); band(E, z - t * 0.35, B, z - t) })
    }
    tri.forEach((a, i) => { if (!a.length) return; const m = s.mesh(flat(a, i === 1 ? undefined : (x, y) => { const q = o.patches?.[i - 3]?.uv; return q ? [x + q[0], y + q[1]] : [x, y] }), M[i]); G.add(m); s.show(m, p, o.moments[k + 1]) })
  }
  return G
}

// ---- heaps ------------------------------------------------------------------------------------------

/**
 * One broken piece of sheet, lying flat: painted face, core and back as vertex colours. Three to six breaks, straight over their
 * length and chipped close up; `rag` is how far the paper has pulled away from the edge (0: a clean break, as in tile).
 */
function shard(seed: number, w: number, d: number, t: number, face: string, core: string, under: string, rag = 0, small = false): Geo {
  const r = rng(seed * 17 + 3), n = 3 + Math.floor(0.45 + r() * 2.9), turn = r() * 6.283, corner = Array.from({ length: n }, (_, i): V2 => { const a = turn + ((i + (r() - 0.5) * 0.46) / n) * 6.283, q = 0.42 + 0.15 * r(); return [Math.cos(a) * w * q, Math.sin(a) * d * q] }), o: V2[] = []
  corner.forEach((c, i) => o.push(...snap(r, c, corner[(i + 1) % n], small ? [0.05, 0.5] : rag ? [0.03, 0.07, 0.46] : [0.03, 0.06, 0.12]).slice(0, -1)))
  const N = o.length, torn = rag ? Math.floor(r() * N) : 0, far = r() < 0.45 ? 0.1 + 0.28 * r() : 0, span = N * (0.12 + 0.16 * r()), pull = (p: V2, v: number): V2 => { const l = Math.hypot(...p) || 1, k = Math.max(0.25, 1 - v / l); return [p[0] * k, p[1] * k] }
  const near = (i: number) => { const q = Math.min(Math.abs(i - torn), N - Math.abs(i - torn)); return Math.max(0, 1 - (q / span) ** 2) }, chip = Math.max(rag * 0.004, 0.0006)
  const ring: V3[][] = [[], [], [], [], []]; o.forEach((p, i) => { const put = (k: number, v: number, z: number) => ring[k].push([...pull(p, v), z] as V3); put(0, rag * (0.0004 + 0.0035 * r() ** 3 + near(i) * far * Math.min(w, d) * (0.85 + 0.3 * r())) + chip * 0.4, t / 2); put(1, chip * r(), t * 0.44); put(2, chip * 1.7 * r(), t * 0.12); put(3, chip * 1.7 * r(), -t * 0.22); put(4, rag ? -0.004 * r() ** 2 : chip * r(), -t / 2) })
  const pos: number[] = [], col: number[] = [], C = new THREE.Color(), tri = (c: string, v: number, ...p: V3[]) => { C.set(c).multiplyScalar(v); for (const q of p) { pos.push(...q); col.push(C.r, C.g, C.b) } }
  const cap = (k: number, up: boolean, c: string) => { const f: number[] = []; fill(ring[k].map(([x, y]): V2 => [x, y]), ring[k][0][2], up, f); for (let i = 0; i < f.length; i += 9) tri(c, 1, [f[i], f[i + 1], f[i + 2]], [f[i + 3], f[i + 4], f[i + 5]], [f[i + 6], f[i + 7], f[i + 8]]) }
  cap(0, true, face); cap(4, false, under)
  for (let k = 0; k < 4; k++) for (let i = 0; i < N; i++) { const j = (i + 1) % N, c = k === 0 ? (rag ? '#b9b0a2' : face) : core, v = k === 0 ? 1 : rag ? 0.62 + 0.42 * r() : 0.85 + 0.2 * r(); tri(c, v, ring[k][i], ring[k + 1][i], ring[k + 1][j]); tri(c, v, ring[k][i], ring[k + 1][j], ring[k][j]) }
  const g = flat(pos); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(col), 3)); return g.rotateX(-Math.PI / 2)
}
export type Rubble = 'trim' | 'panel' | 'drywall' | 'tile' | 'stud' | 'oak' | 'vinyl' | 'lath' | 'concrete' | 'slab' | 'deck' | 'fluff' | 'mosaic'
export interface HeapOptions {
  /** Half-lengths of the heap */
  r: V2; h?: number; n?: number; seed?: number; mix: Partial<Record<Rubble, number>>
  /** Colour of the painted side of the drywall and of the glazed side of the tiles */
  paint?: string; glaze?: string; crumbs?: number; dust?: boolean
  /** Colour of the crumbs, if not that of plaster or concrete */
  crumb?: string
  /** Thrown in at all angles, not laid flat */
  tilt?: number
  /** Strewn over a floor instead of heaped up: x0, z0, x1, z1. Thickest along the walls, thin where people walk. */
  over?: Opening
  /** Where the floor is open: nothing can lie there. x0, z0, x1, z1 */
  open?: Opening[]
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
  const G = new THREE.Group(), r = rng(o.seed ?? 1), [rx, rz] = o.r, H = o.h ?? 0.35, cell = 0.035, nx = Math.ceil((rx * 5) / cell), nz = Math.ceil((rz * 5) / cell), top = new Float32Array(nx * nz), paint = o.paint ?? '#d5c8a4', glaze = o.glaze ?? '#e6e2d8'
  const ix = (x: number) => Math.min(nx - 1, Math.max(0, Math.round(x / cell + nx / 2))), iz = (z: number) => Math.min(nz - 1, Math.max(0, Math.round(z / cell + nz / 2))), look = (x: number, z: number) => top[iz(z) * nx + ix(x)], gauss = () => (r() + r() + r() - 1.5) * 1.15, thick = field2((o.seed ?? 1) + 3)
  /** Somewhere to land: in the heap, or anywhere on the floor it is strewn over */
  const spot = (wide: number): V2 => {
    if (!o.over) return [gauss() * rx * wide, gauss() * rz * wide]
    const [x0, z0, x1, z1] = o.over; for (let i = 0; ; i++) { const x = x0 + (x1 - x0) * r(), z = z0 + (z1 - z0) * r(), e = Math.min(x - x0, x1 - x, z - z0, z1 - z), k = 0.12 + 1.5 * Math.max(0, thick(x * 1.7, z * 1.7) - 0.32) + 0.9 * Math.max(0, 1 - e / 0.3); if ((r() < k || i > 8) && !(o.open ?? []).some((q) => x > q[0] - 0.05 && x < q[2] + 0.05 && z > q[1] - 0.05 && z < q[3] + 0.05)) return [x, z] }
  }
  const pl = s.mats.surface('plaster', { vertexColors: true }), KIND: Record<Rubble, { geo: (i: number) => Geo; m: LitMaterial; v: number; size: V2; long?: number; t: number; flip?: number }> = {
    drywall: { geo: (i) => shard(i * 7 + 3, 0.36, 0.17 + 0.05 * (i % 4), 0.0127, paint, '#efebe2', i % 3 ? '#8f8577' : '#a59a88', 1), m: pl, v: 16, size: [0.16, 1.45], t: 0.0127, flip: 0.5 },
    tile: { geo: (i) => shard(i * 5 + 11, 0.12, 0.1, 0.009, glaze, '#cdb8a0', '#aaa497'), m: s.mats.surface('plaster', { vertexColors: true, rough: 0.5 }), v: 9, size: [0.3, 1.25], t: 0.009, flip: 0.4 },
    // painted baseboard and casing, snapped off the wall; sides and shelves of old cabinets, chipboard under a printed skin
    trim: { geo: (i) => splinter(0.5 + 0.22 * i, 0.013, i % 2 ? 0.083 : 0.057, i + 20), m: s.mats.surface('plaster', { color: '#dcd8cc', rough: 0.6 }), v: 5, size: [0.5, 1.2], long: 0.7, t: 0.013 },
    panel: { geo: (i) => shard(i * 9 + 41, 0.5, 0.36, 0.012, '#c79a64', '#a88c66', i % 2 ? '#d8cdb8' : '#b08a5a'), m: pl, v: 5, size: [0.35, 1.1], long: 0.3, t: 0.012, flip: 0.5 },
    stud: { geo: (i) => splinter(0.5 + i * 0.12, 0.038, 0.089, i), m: s.mats.surface('pineOld'), v: 6, size: [0.6, 1.5], long: 0.6, t: 0.038 },
    oak: { geo: (i) => (i % 2 ? splinter(0.5, 0.019, 0.3, i) : box(0.6, 0.019, 0.056, { bevel: 0.002 })), m: s.mats.surface('oakBuilder', { rough: 0.95 }), v: 4, size: [0.6, 1.2], long: 0.5, t: 0.019 },
    vinyl: { geo: (i) => shard(i * 3 + 23, 0.5, 0.36, 0.003, '#b9ab86', '#8f8468', '#8c8373'), m: pl, v: 6, size: [0.3, 1.3], t: 0.003, flip: 0.4 },
    lath: { geo: (i) => splinter(0.45 + 0.2 * i, 0.008, 0.035, i + 4), m: s.mats.surface('pineOld', { color: '#cdbfa8' }), v: 2, size: [0.5, 1.4], long: 0.5, t: 0.008 },
    concrete: { geo: (i) => rock(i + 2, 0.13), m: s.mats.surface('concrete', { scale: 0.4 }), v: 4, size: [0.3, 1.6], t: 0.08 },
    slab: { geo: (i) => chunk(i * 9 + 5, 0.4, 0.33, 0.095), m: s.mats.surface('concrete', { vertexColors: true, scale: 0.35 }), v: 5, size: [0.35, 1.2], long: 0.34, t: 0.095 },
    deck: { geo: (i) => splinter(0.8 + 0.3 * i, 0.032, 0.14, i + 9), m: s.mats.surface('deckWeathered'), v: 3, size: [0.7, 1.3], long: 0.9, t: 0.032 },
    fluff: { geo: (i) => wad(i + 31, 0.2), m: pinkWool(s), v: 4, size: [0.3, 1.1], t: 0.05 },
    mosaic: { geo: (i) => clump(i, glaze), m: s.mats.surface('plaster', { vertexColors: true, rough: 0.5 }), v: 8, size: [0.97, 1], long: 0.12, t: 0.012 },
  }
  const lean = o.tilt ? 1.2 : 0.75, kinds = Object.entries(o.mix) as [Rubble, number][], sum = kinds.reduce((q, [, w]) => q + w, 0), bins = new Map<string, { k: Rubble; v: number; items: FieldItem[] }>(), n = o.n ?? 160, tint = ['#ffffff', '#ece7dd', '#d6cfc2', '#f4f0e8', '#c4bcae']
  for (let i = 0; i < n; i++) {
    let q = r() * sum, k = kinds[0][0]; for (const [a, w] of kinds) { k = a; if ((q -= w) <= 0) break }
    const K = KIND[k], v = Math.floor(r() * K.v), size = K.size[0] + (K.size[1] - K.size[0]) * r() ** (o.over ? 4.6 : 3.8), [x, z] = spot(i % 5 > 2 ? 1.35 : 0.85), yaw = r() * 6.283, half = (K.long ?? 0.15) * 0.5 * size + 0.04
    const c = Math.cos(yaw), d = Math.sin(yaw), a1 = look(x + c * half, z - d * half), a0 = look(x - c * half, z + d * half), w = Math.min(half, 0.1), b1 = look(x + d * w, z + c * w), b0 = look(x - d * w, z - c * w), mid = look(x, z), lim = (g: number) => Math.max(-lean, Math.min(lean, g))
    const rzz = lim(Math.atan2(a1 - a0, 2 * half) + (r() - 0.5) * (o.tilt ?? (o.over ? 0.12 : 0.35))), rxx = lim(-Math.atan2(b1 - b0, 2 * w) + (r() - 0.5) * (o.tilt ?? (o.over ? 0.16 : 0.5))), y = Math.max(mid, (a0 + a1) / 2 + Math.abs(Math.sin(rzz)) * half * 0.35) + (K.t * size) / 2 + 0.002
    const key = k + v; if (!bins.has(key)) bins.set(key, { k, v, items: [] })
    bins.get(key)!.items.push({ p: [x, y, z], r: new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(rxx + (r() < (K.flip ?? 0) ? Math.PI : 0), 0, rzz, 'XYZ')).premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw))).toArray().slice(0, 3) as V3, s: size, color: tint[Math.floor(r() * 5)] })
    const reach = Math.max(0.05, half * 0.8), cap = o.over ? H : H * Math.exp(-((x / rx) ** 2 + (z / rz) ** 2) * 1.6)
    for (let u = -reach; u <= reach; u += cell) for (let p = -0.08; p <= 0.08; p += cell) { const X = x + c * u + d * p, Z = z - d * u + c * p, j = iz(Z) * nx + ix(X); top[j] = Math.max(top[j], Math.min(cap, y + K.t * size * 0.8)) }
  }
  bins.forEach(({ k, v, items }) => s.field(KIND[k].geo(v), KIND[k].m, items, { uvJitter: [1.3, 0.5] }, G))
  // what it breaks down to: chips of every size down to gravel and grain, thickest near the heap
  const grey = o.mix.concrete && !o.mix.drywall, crumb = o.crumb ?? (grey ? '#b9b5ac' : '#d6d0c4'), many = o.crumbs ?? 420, low = s.mats.surface(grey ? 'concrete' : 'plaster', { color: crumb }), bit = ['#ffffff', '#e6e0d4', '#c9c1b2', '#f1ece2', '#a59c8d', '#8c8274']
  const grain = (n: number, wide: number, a: number, b: number, k: number, flatness: number) => Array.from({ length: n }, (): FieldItem => { const [x, z] = spot(wide), q = a + (b - a) * r() ** k; return { p: [x, look(x, z) + q * 0.4 * flatness, z] as V3, r: [r() * 6, r() * 6, r() * 6] as V3, s: [q, q * (0.45 + 0.5 * r()), q * (0.6 + 0.4 * r())] as V3, color: bit[Math.floor(r() * 6)] } })
  for (let v = 0; v < 3; v++) s.field(rock(v + 71, 2, 0.8, 0), low, grain(Math.round(many * 1.1), 1.9, 0.004, 0.021, 2.8, 1), {}, G)
  s.field(metricUV(new THREE.TetrahedronGeometry(1, 0)), low, grain(many * 7, 2.2, 0.0012, 0.0055, 2, 1), {}, G).castShadow = false
  if (o.mix.drywall) for (let v = 0; v < 4; v++) s.field(shard(v * 11 + 5, 0.36, 0.2 + 0.05 * v, 0.0127, paint, '#efebe2', v % 2 ? '#8f8577' : '#a59a88', 1, true), pl, Array.from({ length: Math.round(many * 0.75) }, (): FieldItem => { const [x, z] = spot(1.8), q = 0.045 + 0.2 * r() ** 2.4; return { p: [x, look(x, z) + 0.005, z], r: [(r() - 0.5) * 0.4 + (r() < 0.55 ? Math.PI : 0), r() * 6.283, (r() - 0.5) * 0.4], s: [q, 0.55 + 0.45 * r(), q], color: bit[Math.floor(r() * 5)] } }), {}, G)
  if (o.dust !== false) G.add(dust(s, rx * 3.6, rz * 3.6, { seed: (o.seed ?? 1) + 5, color: grey ? '#a39f96' : undefined }))
  return G
}
/** Broken length of wood: sawn or pried off square at one end, snapped at the other, where the grain lets go in long slivers of uneven length */
function splinter(l: number, t: number, w: number, seed: number): Geo {
  const r = rng(seed * 13 + 1), lay = Math.max(1, Math.round(t / 0.011)), tilt = (r() - 0.5) * 0.5, reach = Math.min(0.17, l * 0.28), deep = field2(seed + 9), g: Geo[] = []
  for (let k = 0; k < lay; k++) { const n = Math.max(6, Math.round(w / 0.006)), end: V2[] = [], cut = -l / 2 + (r() < 0.3 ? 0.012 * r() : 0); for (let i = 0; i <= n; i++) { const u = i / n, q = deep(u * 4 + 7, k * 0.8) * 0.55 + deep(u * 11, k * 1.9 + 3) * 0.3 + 0.35 * r() ** 4 + tilt * (u - 0.5); end.push([l / 2 - reach * (1 - Math.min(1, Math.max(0, q * 1.15))), -w / 2 + w * u]) } g.push(at(extrude([[cut, -w / 2], ...end, [cut, w / 2]], t / lay, { bevel: 0 }).rotateX(-Math.PI / 2), 0, (k - (lay - 1) / 2) * (t / lay), 0)) }
  return metricUV(merge(g), 'x')
}
/** Glass wool as sold: pale pink, matted */
const pinkWool = (s: Stage) => s.mats.surface('fiberglass', { cA: '#f4cfca', cB: '#e2a5a4', scale: 0.45 })
/** Loose wisps that stand out of torn glass wool */
const wisp = (seed: number): Geo => { const r = rng(seed), pos: number[] = []; for (let k = 0; k < 5; k++) { const a = r() * 6.283, l = 0.6 + 0.8 * r(), c = 0.4 + 0.5 * r(), w = 0.018, P = Array.from({ length: 5 }, (_, i): V3 => { const u = i / 4; return [Math.cos(a) * u * l * c + (r() - 0.5) * 0.08, u * l * (1 - 0.45 * u * c), Math.sin(a) * u * l * c + (r() - 0.5) * 0.08] }), n: V2 = [-Math.sin(a) * w, Math.cos(a) * w]; for (let i = 0; i < 4; i++) { const [p, q] = [P[i], P[i + 1]], h = 1 - i / 4, m = 1 - (i + 1) / 4; pos.push(p[0] - n[0] * h, p[1], p[2] - n[1] * h, p[0] + n[0] * h, p[1], p[2] + n[1] * h, q[0] + n[0] * m, q[1], q[2] + n[1] * m, p[0] - n[0] * h, p[1], p[2] - n[1] * h, q[0] + n[0] * m, q[1], q[2] + n[1] * m, q[0] - n[0] * m, q[1], q[2] - n[1] * m) } } return flat(pos) }
/** Handful of glass wool pulled off a batt */
function wad(seed: number, size: number): Geo {
  const g = mergeVertices(new THREE.IcosahedronGeometry(size / 2, 12).deleteAttribute('uv').deleteAttribute('normal')), p = g.attributes.position as THREE.BufferAttribute, a = field2(seed), b = field2(seed + 5); for (let i = 0; i < p.count; i++) { const x = p.getX(i) / size, y = p.getY(i) / size, z = p.getZ(i) / size, k = 0.55 + 0.75 * a(x * 5 + z * 3 + 9, y * 5 + 9) + 0.3 * b(x * 17 + y * 9 + 30, z * 17 + 30) + 0.12 * b(x * 47 + 60, z * 47 + y * 31 + 60); p.setXYZ(i, x * size * k, y * size * k * 0.55, z * size * k) } g.computeVertexNormals(); return metricUV(g)
}
/**
 * A batt pulled out of the wall and dropped: thick, sagging glass wool with ragged ends, its brown paper creased and half torn off.
 * Lies on the floor, `l` long. The wool shows on top.
 */
export function looseBatt(s: Stage, seed = 1, l = 1.1, w = 0.38): THREE.Group {
  const G = new THREE.Group(), r = rng(seed * 29 + 5), a = field2(seed), b = field2(seed + 11), nx = Math.round(l / 0.011), nz = Math.round(w / 0.011), H = 0.085, bend = 0.25 + 0.5 * r(), hump = 0.05 + 0.09 * r(), mid = (r() - 0.5) * 0.5 * l
  const lift = (x: number, z: number) => hump * Math.exp(-(((x - mid) / 0.16) ** 2)) * (0.6 + 0.6 * a(z * 5 + 3, x * 2)) + 0.012 * b(x * 6, z * 6), side = (x: number) => bend * x * x * 0.5
  const skin2 = (top: boolean) => { const g = new THREE.PlaneGeometry(l, w, nx, nz).rotateX(-Math.PI / 2), p = g.attributes.position as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) { let x = p.getX(i), z = p.getZ(i); const ex = 1 - Math.abs(x) / (l / 2), ez = 1 - Math.abs(z) / (w / 2); x += Math.sign(x) * (1 - Math.min(1, ex * 5)) * 0.16 * (a(z * 9 + 40, Math.sign(x) * 3 + 9) - 0.6 + 0.5 * b(z * 34 + 40, 4)); z += Math.sign(z) * (1 - Math.min(1, ez * 4)) * 0.03 * (b(x * 14 + 50, 7) - 0.4)
    const edge = Math.min(1, ex * l * 9, ez * w * 14) ** 0.5, y = lift(x, z) + (top ? H * edge * (0.62 + 0.5 * a(x * 7 + 20, z * 7 + 20) + 0.22 * b(x * 23 + 20, z * 23 + 20)) + 0.012 * b(x * 60 + 90, z * 60 + 90) * edge : -0.001); p.setXYZ(i, x, Math.max(0.002, y), z + side(x)) } g.computeVertexNormals(); return metricUV(g) }
  const wool = s.mats.copy(pinkWool(s)); (wool as LitMaterial).side = THREE.DoubleSide; const top = skin2(true); G.add(s.mesh(top, wool), s.mesh(skin2(false), wool))
  const P = top.attributes.position as THREE.BufferAttribute, N = top.attributes.normal as THREE.BufferAttribute, up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), n = new THREE.Vector3(), E = new THREE.Euler(); for (let v = 0; v < 3; v++) s.field(wisp(seed * 3 + v), wool, Array.from({ length: Math.round(l * w * 2600) }, (): FieldItem => { const i = Math.floor(r() * P.count), k = 0.008 + 0.02 * r() ** 2; n.set(N.getX(i) + (r() - 0.5) * 1.4, N.getY(i), N.getZ(i) + (r() - 0.5) * 1.4).normalize(); q.setFromUnitVectors(up, n); E.setFromQuaternion(q); return { p: [P.getX(i), P.getY(i) - 0.002, P.getZ(i)], r: [E.x, E.y, E.z], s: k } }), {}, G).castShadow = false
  const paper = facing(s, l * (0.55 + 0.35 * r()), w * 1.12, seed + 3, 0.33, undefined, false); paper.rotation.set(-Math.PI / 2, 0, 0); paper.position.set((r() - 0.5) * 0.3 * l, 0.012 + hump * 0.3, w * (0.2 + 0.25 * r())); G.add(paper); return G
}
/** Where the paper of a batt is torn: above 0 it is still there. x, y in metres. */
const tear = (seed: number, cut: number) => { const a = field2(seed), b = field2(seed + 21), c = field2(seed + 43); return (x: number, y: number) => 0.7 * a((x + 9) * 2.3, (y + 9) * 0.95) + 0.22 * b((x + 9) * 8, (y + 9) * 5) + 0.05 * c((x + 9) * 38, (y + 9) * 30) - cut }
/** Brown paper facing of a batt: creased from being pushed into the wall, curled where it is torn, with the maker's print. Centred, facing +z; `cut` 0..1: how much of it is gone. */
function facing(s: Stage, w: number, h: number, seed: number, cut = 0.35, shape: (u: number, v: number) => number = () => 0, print = true): THREE.Group {
  const nx = Math.round(w / 0.0085), ny = Math.round(h / 0.0105), a = field2(seed + 5), b = field2(seed + 26), c = field2(seed + 48), ridge = (v: number) => 1 - Math.abs(2 * v - 1), gone = tear(seed, cut)
  const left = (x: number, y: number) => Math.min(gone(x, y), (0.5 - y / h) * h * 1.6 - 0.05 * b((x + 9) * 14, 3) - 0.02 * c((x + 9) * 55, 5))
  const z = (x: number, y: number) => { const X = x + 5, Y = y + 5, f = left(x, y); return shape(x / w + 0.5, y / h + 0.5) + 0.006 * ridge(a(X * 5 + Y * 1.5, Y * 4)) ** 3 + 0.0045 * ridge(b(X * 12 - Y * 4, Y * 9 + X * 3)) ** 4 + 0.002 * ridge(c(X * 31 + Y * 9, Y * 27)) ** 2 + 0.024 * Math.exp(-Math.max(0, f) / 0.022) * (0.3 + a(X * 9, Y * 9)) }
  const pos: number[] = [], P = (i: number, j: number): [number, number, number] => { const x = -w / 2 + (w * i) / nx, y = -h / 2 + (h * j) / ny; return [x, y, left(x, y)] }, grid = Array.from({ length: ny + 1 }, (_, j) => Array.from({ length: nx + 1 }, (_, i) => P(i, j)))
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) for (const t of [[grid[j][i], grid[j][i + 1], grid[j + 1][i + 1]], [grid[j][i], grid[j + 1][i + 1], grid[j + 1][i]]]) {
    if (t.every((q) => q[2] <= 0)) continue
    let q = t; if (t.some((v) => v[2] < 0)) { q = []; t.forEach((v, k) => { const n = t[(k + 1) % 3]; if (v[2] >= 0) q.push(v); if (v[2] >= 0 !== n[2] >= 0) { const m = v[2] / (v[2] - n[2]); q.push([v[0] + (n[0] - v[0]) * m, v[1] + (n[1] - v[1]) * m, 0]) } }) }
    for (let k = 1; k < q.length - 1; k++) for (const v of [q[0], q[k], q[k + 1]]) pos.push(v[0], v[1], z(v[0], v[1]))
  }
  const raw = new THREE.BufferGeometry(); raw.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); const g = mergeVertices(raw, 1e-5); g.computeVertexNormals()
  const G = new THREE.Group(), m = s.mats.copy(s.mats.surface('kraft', { cA: '#b8956a', cB: '#9a774c' })); m.side = THREE.DoubleSide; G.add(s.mesh(metricUV(g), m))
  if (print) { const ink: number[] = [], r = rng(seed + 1); for (let y = -h / 2 + 0.25 + 0.4 * r(); y < h / 2 - 0.2; y += 0.62) for (const [k, line] of ['KRAFT FACED', 'R-13', 'INSULATION'].entries()) { const q = printed(line, k === 1 ? 0.0047 : 0.0026), wide = line.length * 5 * (k === 1 ? 0.0047 : 0.0026); for (const [px, py, l] of q) { const x = px - wide / 2, Y = y - k * 0.05 + py, t = k === 1 ? 0.0038 : 0.0021; if (left(x, Y) < 0.02) continue; const e = 0.0009, A: V3 = [x - l / 2, Y - t, z(x - l / 2, Y - t) + e], B: V3 = [x + l / 2, Y - t, z(x + l / 2, Y - t) + e], C: V3 = [x + l / 2, Y + t, z(x + l / 2, Y + t) + e], E: V3 = [x - l / 2, Y + t, z(x - l / 2, Y + t) + e]; ink.push(...A, ...B, ...C, ...A, ...C, ...E) } } if (ink.length) { const q = s.mesh(flat(ink), s.mats.plain({ color: '#6d553a', rough: 0.9 })); q.castShadow = false; G.add(q) } }
  return G
}
function rock(seed: number, size: number, squash = 0.7, fine = 3): Geo {
  const g = mergeVertices(new THREE.IcosahedronGeometry(size / 2, fine).deleteAttribute('uv').deleteAttribute('normal')), p = g.attributes.position as THREE.BufferAttribute, r = rng(seed), k = Array.from({ length: 9 }, () => new THREE.Vector4(r() - 0.5, r() - 0.5, r() - 0.5, 0.5 + r() * 0.5)), v = new THREE.Vector3(), d = new THREE.Vector3()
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
  const g = new THREE.Group(), r = o.r ?? 0.024, m = s.mats.plain(o.look === 'abs' ? { color: '#1d1c1c', rough: 0.4 } : o.look === 'steel' ? { color: '#77756f', rough: 0.62, metal: 0.55 } : { color: o.dirty ? '#cfc8b8' : '#ebe8df', rough: 0.36 }), p: Geo[] = [], prime: Geo[] = []
  for (const q of runs) {
    p.push(pipe(q, r, r * 1.6, 20))
    for (let i = 1; i < q.length - 1; i++) { const v = vec(q[i]), a = vec(q[i - 1]).sub(v).setLength(r * 2.5), b = vec(q[i + 1]).sub(v).setLength(r * 2.5), A = v.clone().add(a), B = v.clone().add(b); p.push(pipe([A.toArray() as V3, q[i], B.toArray() as V3], r * 1.14, r * 1.7, 20), ring(A, a, r * 1.2, r * 0.7), ring(B, b, r * 1.2, r * 0.7)); prime.push(ring(A.add(a.setLength(r * 0.6)), a, r * 1.012, r * 0.7), ring(B.add(b.setLength(r * 0.6)), b, r * 1.012, r * 0.7)) }
  }
  for (const c of o.joints ?? []) { p.push(at(cyl(r * 1.16, r * 1.16, r * 3.4, 24, 'y', r * 0.08), ...c)); prime.push(at(cyl(r * 1.012, r * 1.012, r * 4.8, 24), ...c)) }
  g.add(s.mesh(merge(p), m)); if (prime.length && (o.look ?? 'pvc') === 'pvc') g.add(s.mesh(merge(prime), s.mats.plain({ color: o.dirty ? '#7f7093' : '#7d5f9c', rough: 0.45 }))); return g
}
/** Old white PVC waste stack with its fittings, purple primer run out under each hub. `cut`: sawn off at the top; `sleeve`: joined to the new pipe above with a banded rubber coupling. */
export function stack(s: Stage, x: number, z: number, y0: number, y1: number, o: { r?: number; hubs?: number[]; sleeve?: boolean } = {}): THREE.Group {
  const g = new THREE.Group(), r = o.r ?? 0.052, p = [at(lathe([[0, 0], [r, 0], [r, y1 - y0], [r - 0.006, y1 - y0], [r - 0.006, y1 - y0 - 0.12], [0, y1 - y0 - 0.12]], 32), x, y0, z)]
  for (const y of o.hubs ?? []) p.push(at(lathe([[r, -0.07], [r + 0.008, -0.06], [r + 0.009, 0], [r + 0.013, 0.004], [r + 0.013, 0.022], [r + 0.004, 0.026], [r, 0.03]], 32), x, y, z))
  g.add(s.mesh(merge(p), s.mats.plain({ color: '#d3ccbd', rough: 0.42 })))
  if (o.hubs?.length) g.add(s.mesh(merge(o.hubs.flatMap((y) => [at(cyl(r + 0.0006, r + 0.0006, 0.022, 32), x, y + 0.038, z), at(cyl(r + 0.0006, r + 0.0006, 0.013, 32), x, y - 0.076, z)])), s.mats.plain({ color: '#7f7093', rough: 0.5 })))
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
/** Insulation left in the stud bays: brown paper facing the room, stapled to the studs, creased and torn; the wool shows only where it is. Bays by their centre x and the height the batt still reaches. One child per bay. */
const GLYPH: Record<string, string> = { K: '9ACCA99', R: 'E99EA99', A: '699F999', F: 'F88E888', T: 'F222222', C: '6988896', E: 'F88E88F', D: 'E99999E', '-': '000F000', '1': '2622227', '3': 'E11611E', I: '7222227', N: '9DDB999', S: '788611E', U: '9999996', L: '888888F', O: '6999996', ' ': '0000000' }
/** Black print of the maker on the paper, as small tiles: x and y of each in metres */
const printed = (text: string, u = 0.0042): [number, number, number][] => { const o: [number, number, number][] = []; [...text].forEach((c, i) => [...(GLYPH[c] ?? GLYPH[' '])].forEach((h, j) => { const b = parseInt(h, 16); let run = 0; for (let k = 0; k <= 4; k++) if (k < 4 && b & (8 >> k)) run++; else { if (run) o.push([(i * 5 + k - run / 2) * u, (6 - j) * u * 1.5, run * u]); run = 0 } })); return o }
export function oldBatts(s: Stage, bays: { x: number; y0?: number; y1: number; w?: number }[], o: { color?: string; seed?: number } = {}): THREE.Group {
  const G = new THREE.Group(), wool = s.mats.copy(pinkWool(s)); wool.side = THREE.DoubleSide
  bays.forEach(({ x, y0 = 0.05, y1, w = 0.366 }, k) => {
    const g = new THREE.Group(), h = y1 - y0, sd = (o.seed ?? 1) * 101 + k, r = rng(sd), a = field2(sd), b = field2(sd + 7), nx = 40, ny = Math.max(8, Math.round(h / 0.011)), q = new THREE.PlaneGeometry(w, h, nx, ny), p = q.attributes.position as THREE.BufferAttribute, H1 = h - 0.03, cut = k % 3 === 1 ? 0.36 + 0.07 * r() : 0.2, gone = tear(sd + 3, cut); g.position.x = x
    // a cushion between the studs: stapled back at its sides, bulging in the middle, never as far as the drywall
    const belly = (u: number, v: number) => { const e = Math.min(u, 1 - u); return -0.034 - 0.02 * Math.max(0, 1 - e * 4.5) ** 2 + 0.008 * (a(u * 2, v * h * 2.6) - 0.5) - 0.02 * Math.max(0, (v - 0.9) / 0.1) }
    for (let i = 0; i < p.count; i++) { const X = p.getX(i), Y = p.getY(i), u = X / w + 0.5, v = Y / h + 0.5, up = Math.max(0, v - 0.9) / 0.1, out = Math.min(1, Math.max(0, 0.015 - gone(X, Y + 0.015)) / 0.035); p.setXYZ(i, X, Y - up * 0.1 * (a(u * 5 + 3, 8) + 0.5 * b(u * 21, 9) - 0.4), belly(u, v) - 0.014 + 0.008 * b(u * w * 34, v * h * 34) + out * (0.016 + 0.014 * b(u * w * 15 + 4, v * h * 15)) + up * up * 0.012) } q.computeVertexNormals()
    const f = facing(s, w, H1, sd + 3, cut, belly); f.position.y = -0.015; g.add(s.mesh(metricUV(q, 'y', [k * 0.37, 0]), wool), f)
    const tuft: FieldItem[] = [], N = q.attributes.normal as THREE.BufferAttribute, up = new THREE.Vector3(0, 1, 0), n = new THREE.Vector3(), Q = new THREE.Quaternion(), E = new THREE.Euler(); for (let i = 0; i < p.count; i++) { const X = p.getX(i), Y = p.getY(i), v = Y / h + 0.5; if (gone(X, Y + 0.015) > 0.004 && v < 0.985) continue; if (r() < 0.55) continue; n.set(N.getX(i) + (r() - 0.5) * 1.6, N.getY(i) + (r() - 0.5) * 1.6 + (v > 0.98 ? 0.8 : 0), N.getZ(i)).normalize(); E.setFromQuaternion(Q.setFromUnitVectors(up, n)); tuft.push({ p: [X, Y, p.getZ(i) - 0.002], r: [E.x, E.y, E.z], s: 0.006 + 0.014 * r() ** 2 }) }
    if (tuft.length) s.field(wisp(sd), wool, tuft, {}, g).castShadow = false
    // the edge of the paper, folded over the stud and stapled
    g.children.forEach((c) => (c.position.y += y0 + h / 2)); G.add(g)
  }); return G
}
/** Screws and nails still sticking out of the framing, some with a scrap of drywall paper caught under them. `xs`: the studs. */
export function scars(s: Stage, xs: number[], h: number, o: { openings?: Opening[]; seed?: number; paint?: string; scraps?: number; z?: number; joint?: boolean } = {}): THREE.Group {
  const g = new THREE.Group(), r = rng(o.seed ?? 5), pins: FieldItem[] = [], bits: FieldItem[][] = [[], [], []], z = o.z ?? -0.0127
  for (const x of xs) for (let y = 0.12 + r() * 0.1; y < h - 0.08; y += 0.2 + r() * 0.16) {
    if ((o.openings ?? []).some((q) => x > q[0] - 0.05 && x < q[2] + 0.05 && y > q[1] - 0.05 && y < q[3] + 0.05)) continue
    const X = x + (r() - 0.5) * 0.018; pins.push({ p: [X, y, z + 0.008], r: [(r() - 0.5) * 0.7, (r() - 0.5) * 0.5, 0] }); if (r() < (o.scraps ?? 0.16)) { const q = 0.06 + 0.2 * r() ** 2; bits[Math.floor(r() * 3)].push({ p: [X, y + (r() - 0.5) * 0.02, z + 0.003], r: [Math.PI / 2 + (r() - 0.5) * 0.25, 0, 0].map((v, i) => (i === 1 ? r() * 6.28 : v)) as V3, s: [q, 0.35, q * (0.6 + 1.6 * r())] }) }
  }
  s.field(merge([at(cyl(0.0017, 0.0017, 0.026, 6, 'z'), 0, 0, 0), at(cyl(0.004, 0.0026, 0.0025, 10, 'z'), 0, 0, 0.013)]), s.mats.plain({ color: '#4a4643', rough: 0.55, metal: 0.7 }), pins, {}, g)
  if (o.joint) { // the back of the boards of the room behind: their joint, compound squeezed through it, screws that missed the stud
    const lump: FieldItem[] = [], miss: FieldItem[] = [], end = Math.max(...xs), clear = (x: number, y: number) => !(o.openings ?? []).some((q) => x > q[0] - 0.02 && x < q[2] + 0.02 && y > q[1] - 0.02 && y < q[3] + 0.02)
    for (let x = 0.02; x < end; x += 0.012 + 0.03 * r() ** 2) if (r() < 0.8 && clear(x, 1.22)) lump.push({ p: [x, 1.22 + (r() - 0.5) * 0.006, -0.1135], r: [0, 0, r() * 6], s: [0.006 + 0.013 * r() ** 2, 0.004 + 0.009 * r() ** 2, 0.004 + 0.007 * r()] })
    for (const x of xs) for (let y = 0.2; y < h - 0.1; y += 0.3 + 0.1 * r()) if (r() < 0.3 && clear(x, y)) miss.push({ p: [x + (r() < 0.5 ? -1 : 1) * (0.026 + 0.008 * r()), y, -0.107], r: [(r() - 0.5) * 0.4, (r() - 0.5) * 0.4, 0] })
    s.field(rock(11, 2, 0.9, 2), s.mats.surface('plaster', { color: '#cfc9bb' }), lump, {}, g); s.field(at(cyl(0.0017, 0.0004, 0.014, 6, 'z'), 0, 0, 0), s.mats.plain({ color: '#5b5753', rough: 0.5, metal: 0.7 }), miss, {}, g)
    const seam = s.mesh(at(box(end, 0.003, 0.0006, { bevel: 0 }), end / 2, 1.22, -0.1143), s.mats.plain({ color: '#4d4234', rough: 0.95 })); seam.castShadow = false; if (clear(end / 2, 1.22)) g.add(seam)
  }
  bits.forEach((b, i) => { if (b.length) s.field(shard(60 + i, 0.34, 0.24, 0.0127, o.paint ?? '#d5c8a4', '#f1efe9', '#a79c89'), s.mats.surface('plaster', { vertexColors: true }), b, {}, g) }); return g
}

// ---- tools and hauling ------------------------------------------------------------------------------

export function wheelbarrow(s: Stage, load?: THREE.Object3D): THREE.Group {
  const g = new THREE.Group(), steel = s.mats.plain({ color: '#3f5f52', rough: 0.6, metal: 0.2 }), wood = s.mats.surface('pineOld'), k = s.mats.plain({ color: '#1b1b1c', rough: 0.7 }), ringAt = (w: number, l: number, y: number, dz: number, n = 40): V3[] => Array.from({ length: n }, (_, i) => { const a = (i / n) * 6.2832, c = Math.cos(a), d = Math.sin(a), q = (Math.abs(c) ** 4 + Math.abs(d) ** 4) ** -0.25; return [c * q * w, y, d * q * l + dz] })
  const rows = [ringAt(0.17, 0.24, 0.32, 0.06), ringAt(0.31, 0.43, 0.612, 0), ringAt(0.328, 0.448, 0.612, 0), ringAt(0.328, 0.448, 0.624, 0), ringAt(0.305, 0.425, 0.624, 0), ringAt(0.165, 0.235, 0.328, 0.06)], tri: number[] = [], n = 40
  for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < n; i++) { const a = rows[j][i], b = rows[j][(i + 1) % n], c = rows[j + 1][(i + 1) % n], d = rows[j + 1][i]; tri.push(...a, ...d, ...c, ...a, ...c, ...b) }
  for (let i = 1; i < n - 1; i++) tri.push(...rows[0][0], ...rows[0][i], ...rows[0][i + 1], ...rows[5][0], ...rows[5][i + 1], ...rows[5][i])
  g.add(s.mesh(flat(tri), s.mats.copy(steel)), s.mesh(merge([-1, 1].map((q) => pipe([[q * 0.1, 0.2, -0.62], [q * 0.2, 0.32, -0.1], [q * 0.29, 0.48, 0.85]], 0.017, 0.2))), wood), s.mesh(merge([...[-1, 1].map((q) => pipe([[q * 0.2, 0.36, 0.1], [q * 0.22, 0, 0.26], [q * 0.22, 0, 0.42], [q * 0.24, 0.42, 0.46]], 0.011, 0.05)), at(cyl(0.011, 0.011, 0.44, 10, 'x'), 0, 0.1, 0.44)]), k), s.mesh(at(new THREE.TorusGeometry(0.155, 0.045, 14, 40), 0, 0.2, -0.6, 0, Math.PI / 2), k), s.mesh(merge([at(lathe([[0, -0.012], [0.08, -0.008], [0.112, -0.03], [0.124, -0.03], [0.124, 0.03], [0.112, 0.03], [0.08, 0.008], [0, 0.012]], 36), 0, 0.2, -0.6, 0, 0, Math.PI / 2), at(cyl(0.021, 0.021, 0.09, 16, 'x'), 0, 0.2, -0.6), at(cyl(0.008, 0.008, 0.25, 10, 'x'), 0, 0.2, -0.6)]), s.mats.plain({ color: '#8d8f8c', rough: 0.55, metal: 0.4 })))
  if (load) { load.position.y = 0.52; load.scale.setScalar(0.62); g.add(load) } return g
}
/** Round 44-gallon can: ribs under the rim, two moulded grips. `full` heaps rubble over the rim. */
export function wasteCan(s: Stage, color = '#6d7274', full = true, seed = 4): THREE.Group {
  const g = new THREE.Group(), m = s.mats.plain({ color, rough: 0.52 }), rib = Array.from({ length: 28 }, (_, i) => { const a = (i / 28) * 6.283; return at(at(box(0.007, 0.13, 0.012, { bevel: 0.002 }), 0, 0, 0.297), 0, 0.66, 0, 0, a, 0) })
  g.add(s.mesh(lathe([[0, 0.02], [0.24, 0.02], [0.245, 0], [0.25, 0.05], [0.285, 0.55], [0.29, 0.56], [0.29, 0.585], [0.296, 0.735], [0.313, 0.742], [0.316, 0.76], [0.313, 0.776], [0.3, 0.78], [0.292, 0.77], [0.245, 0.03], [0, 0.03]], 64), m), s.mesh(merge(rib), m))
  for (const q of [-1, 1]) g.add(s.mesh(pipe([[q * 0.292, 0.7, -0.075], [q * 0.345, 0.69, -0.066], [q * 0.352, 0.685, 0], [q * 0.345, 0.69, 0.066], [q * 0.292, 0.7, 0.075]], 0.011, 0.02), m))
  if (full) { const h = heap(s, { r: [0.13, 0.13], h: 0.22, n: 34, seed, mix: { drywall: 3, lath: 1, stud: 0.6 }, crumbs: 0, dust: false }); h.position.y = 0.66; g.add(h) } return g
}
export function shovel(s: Stage): THREE.Group { const g = new THREE.Group(), b = new THREE.PlaneGeometry(0.24, 0.3, 14, 14), p = b.attributes.position as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setXYZ(i, x * (y < -0.08 ? 1 - (y + 0.08) ** 2 * 6 : 1), y, 0.9 * x * x + 0.4 * Math.max(0, -y) ** 2) } b.computeVertexNormals(); const m = s.mats.copy(s.mats.surface('brushed', { color: '#7f8284', rough: 1.7 })); m.side = THREE.DoubleSide; g.add(s.mesh(at(metricUV(b), 0, 0.15, 0), m), s.mesh(at(cyl(0.017, 0.019, 1.15, 14), 0, 0.86, 0.012), s.mats.surface('pineOld')), s.mesh(at(cyl(0.021, 0.021, 0.14, 14), 0, 0.33, 0.01), s.mats.plain({ color: '#2a2b2d', rough: 0.6 }))); return g }
/** Sledgehammer standing on its head, handle up */
export function sledge(s: Stage): THREE.Group { const g = new THREE.Group(), steel = s.mats.plain({ color: '#5d5a56', rough: 0.45, metal: 0.8 }); g.add(s.mesh(at(cyl(0.0155, 0.019, 0.8, 16), 0, 0.47, 0), s.mats.plain({ color: '#c79a25', rough: 0.5 })), s.mesh(at(cyl(0.02, 0.0205, 0.2, 16), 0, 0.8, 0), s.mats.plain({ color: '#232323', rough: 0.8 })), s.mesh(merge([box(0.11, 0.06, 0.06, { bevel: 0.008 }), ...[-1, 1].map((q) => at(cyl(0.0285, 0.031, 0.042, 8, 'x', 0.003), q * 0.074, 0, 0))]), steel, [0, 0.033, 0])); return g }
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
  const G = new THREE.Group(), r = rng((o.seed ?? 4) * 41), layer = (n: number, y: number, seed: number, mix: HeapOptions['mix'], w: number, h: number, tilt?: number) => { const q = heap(s, { r: [w, w], h, n, seed, tilt, paint: o.paint, mix, crumbs: 0, dust: false }); q.position.y = y; G.add(q) }
  G.add(s.mesh(cyl(0.285, 0.285, 0.01, 36), s.mats.surface('plaster', { color: '#6f6a61' }), [0, 0.66, 0])); layer(70, 0.665, (o.seed ?? 4) + 9, { mosaic: 1 }, 0.08, 0.05); layer(46, 0.782, o.seed ?? 4, { drywall: 5, trim: 0.4 }, 0.13, 0.16, 1.9)
  // snapped where the grain gave way: fine teeth and one long splinter
  const snapped = (l: number, w: number): Geo => { const n = 17, long = 3 + Math.floor(r() * 11), tilt = (r() - 0.5) * 0.09, e: V2[] = Array.from({ length: n + 1 }, (_, i) => [l / 2 - 0.05 + tilt * (i / n - 0.5) + 0.022 * r() ** 2 + 0.07 * Math.exp(-((i - long) ** 2) / 1.6) + 0.03 * Math.exp(-((i - long - 5) ** 2) / 3), -w / 2 + (w * i) / n]); return metricUV(extrude([[-l / 2, -w / 2], ...e, [-l / 2, w / 2]], 0.038, { bevel: 0 }).rotateX(-Math.PI / 2), 'x', [r(), r() * 0.4]) }
  ;(o.studs ?? [0.3, -0.8, 1.1]).forEach((a) => { const l = 0.7 + 0.3 * r(), q = 0.46 + 0.14 * r(), g = new THREE.Group(), m = s.mesh(snapped(l, 0.089), s.mats.surface('pineOld')); g.rotation.y = -a; m.rotation.z = Math.PI / 2 - q; m.position.set(0.264 + (l / 2 - 0.5) * Math.sin(q), 0.79 + (l / 2 - 0.5) * Math.cos(q), 0); g.add(m); G.add(g) }); return G
}
