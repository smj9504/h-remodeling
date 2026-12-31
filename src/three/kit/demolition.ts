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
const ease = (t: number) => smooth(Math.min(1, Math.max(0, t)))
const field2 = (seed: number) => { const hash = (a: number, b: number) => { const q = Math.sin(a * 127.1 + b * 311.7 + seed * 7.13) * 43758.5453; return q - Math.floor(q) }; return (x: number, y: number) => { const i = Math.floor(x), j = Math.floor(y), a = smooth(x - i), b = smooth(y - j); return (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b } }
/** Where board gives way between two points: nearly straight over its length, chipped and stepped close up. `calm`: clean in places, crumbled in others. */
const snap = (r: () => number, a: V2, b: V2, rough: readonly number[], calm = false): V2[] => { let L = [a, b]; for (const q of rough) { const o: V2[] = [L[0]]; for (let i = 0; i < L.length - 1; i++) { const [p, s] = [L[i], L[i + 1]], d = (r() - 0.5) * q * (calm ? (r() < 0.45 ? 0.25 : 1.5) : 1), t = calm ? 0.25 + 0.5 * r() : 0.35 + 0.3 * r(); o.push([p[0] + (s[0] - p[0]) * t - (s[1] - p[1]) * d, p[1] + (s[1] - p[1]) * t + (s[0] - p[0]) * d], s) } L = o } return L }

// ---- sheets that break ------------------------------------------------------------------------------

interface Edge { pts: V2[]; next: number; hard: boolean }
interface Piece { id: number; c: V2; edges: Edge[] }
/** Break a sheet into irregular pieces that fit together exactly. Borders and openings stay straight. */
function shatter(w: number, h: number, ops: Opening[], [cw, ch]: V2, seed: number, seam: number[] = [], studs?: number[]): Piece[] {
  const r = rng(seed), lines = (len: number, step: number, hard: number[]) => { const s = [...new Set([0, len, ...hard.filter((v) => v > 0.01 && v < len - 0.01)])].sort((a, b) => a - b), o: number[] = []; for (let i = 0; i < s.length - 1; i++) { const n = Math.max(1, Math.round((s[i + 1] - s[i]) / step)); for (let k = 0; k < n; k++) o.push(s[i] + ((s[i + 1] - s[i]) * k) / n) } return [...o, len] }
  // on studs the board gives way along their edges and once in between
  const own = studs?.filter((x) => x > 0.06 && x < w - 0.06), on = new Set(own), posts = own && [...new Set([0, w, ...own, ...ops.flatMap((q) => [q[0], q[2]])])].filter((x) => x >= 0 && x <= w).sort((a, b) => a - b).filter((x, i, l) => !on.has(x) || ((l[i - 1] === undefined || x - l[i - 1] > 0.05 || on.has(l[i - 1])) && (l[i + 1] === undefined || l[i + 1] - x > 0.05 || on.has(l[i + 1]))))
  const xs = posts ? posts.flatMap((x, i) => (i && x - posts[i - 1] > 0.24 ? [posts[i - 1] + (x - posts[i - 1]) * (0.36 + 0.28 * r()), x] : [x])) : lines(w, cw, ops.flatMap((q) => [q[0], q[2]])), ys = lines(h, ch, [...ops.flatMap((q) => [q[1], q[3]]), ...seam]), joint = (y: number) => seam.some((q) => Math.abs(q - y) < 1e-6), e = 1e-4, nx = xs.length - 1, ny = ys.length - 1
  const inside = (x: number, y: number, t = e) => ops.some((q) => x > q[0] - t && x < q[2] + t && y > q[1] - t && y < q[3] + t), rim = (x: number, y: number) => x < e || x > w - e || y < e || y > h - e || inside(x, y)
  const V = ys.map((y, j) => { const down = 0.42 * (y - (ys[j - 1] ?? 0)), up = 0.42 * ((ys[j + 1] ?? h) - y); let run = (r() - 0.5) * ch * 0.7; return xs.map((x, i): V2 => { if (studs) run = r() < 0.5 ? run + (r() - 0.5) * ch * 0.12 : (r() - 0.5) * ch * 0.72; return rim(x, y) ? [x, y] : studs ? [x + (on.has(x) ? (r() < 0.6 ? 0.018 : -0.019) + (r() - 0.5) * 0.008 : (r() - 0.5) * 0.1), joint(y) ? y : y + Math.min(up, Math.max(-down, run))] : [x + (r() - 0.5) * Math.min(cw, x - (xs[i - 1] ?? 0), (xs[i + 1] ?? w) - x) * 0.7, joint(y) ? y : y + (r() - 0.5) * 0.7 * Math.min(ch, down * 2.4, up * 2.4)] }) }), hard = ys.map((y) => xs.map((x) => rim(x, y)))
  const crack = (a: V2, b: V2, straight: boolean, even = false): V2[] => (straight ? [a, b] : snap(r, a, b, even ? [0.004, 0.012, 0.05, 0.12, 0.3] : studs ? [0.03, 0.05, 0.1, 0.24, 0.42] : [0.16, 0.14, 0.24, 0.42, 0.5], !!studs))
  const H = ys.map((y, j) => xs.slice(0, -1).map((x, i) => { const s = hard[j][i] && hard[j][i + 1] && rim((x + xs[i + 1]) / 2, y); return { pts: crack(V[j][i], V[j][i + 1], s, joint(y)), hard: s } }))
  const U = ys.slice(0, -1).map((y, j) => xs.map((x, i) => { const s = hard[j][i] && hard[j + 1][i] && rim(x, (y + ys[j + 1]) / 2); return { pts: crack(V[j][i], V[j + 1][i], s), hard: s } }))
  // breaks that ran into each other would leave a hole in the sheet: they go straighter
  const cuts = (a: V2, b: V2, c: V2, d: V2) => { const s = (p: V2, q: V2, v: V2) => (q[0] - p[0]) * (v[1] - p[1]) - (q[1] - p[1]) * (v[0] - p[0]); return s(a, b, c) * s(a, b, d) < 0 && s(c, d, a) * s(c, d, b) < 0 }, meet = (p: V2[], q: V2[]) => { for (let i = 0; i < p.length - 1; i++) for (let k = 0; k < q.length - 1; k++) if (cuts(p[i], p[i + 1], q[k], q[k + 1])) return true; return false }
  for (let pass = 0, again = true; pass < 4 && again; pass++) { again = false; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const e = [H[j][i], U[j][i + 1], H[j + 1][i], U[j][i]]; for (let a = 0; a < 4; a++) for (let b = a; b < 4; b++) if (meet(e[a].pts, e[b].pts)) { again = true; for (const q of [e[a], e[b]]) if (!q.hard) q.pts = pass < 2 ? snap(r, q.pts[0], q.pts[q.pts.length - 1], [0.02, 0.04, 0.08, 0.12]) : [q.pts[0], q.pts[q.pts.length - 1]] } } }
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

/** Does an outline cross itself? Its fill would lie double there. */
const knot = (p: V2[]) => { const n = p.length, w = (a: V2, b: V2, c: V2) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); for (let i = 0; i < n - 2; i++) for (let j = i + 2; j < n - (i ? 0 : 1); j++) { const a = p[i], b = p[i + 1], c = p[j], d = p[(j + 1) % n]; if (w(a, b, c) * w(a, b, d) < 0 && w(c, d, a) * w(c, d, b) < 0) return true } return false }

export interface TornOptions {
  openings?: Opening[]; cell?: V2; seed?: number
  /** Heights at which two boards meet: they part there in a straight line */
  seams?: number[]
  /** Centres of the studs behind the sheet: it breaks along their edges, in straight runs with sharp corners, and the paper tears past the break */
  studs?: number[]
  /** Where a hammer went through: x, y, half its width, and from which moment on. No two look alike. */
  holes?: [number, number, number, number][]
  /** Story moment at which the piece around x, y comes off (anything above 1: it stays). `r` is random, 0..1; on studs neighbours share some of it, so that whole sheets go. */
  gone: (x: number, y: number, r: number) => number
  /** The states shown: the sheet looks the same from one of these moments to the next. The last one ends it. */
  moments: number[]
  front: LitMaterial
  /** Broken edge and hidden side */
  core?: LitMaterial; back?: LitMaterial
  /** Areas that look different: bare wall where a cabinet hung, glue, an old colour. x0, y0, x1, y1. */
  patches?: { at: Opening | Opening[]; m: LitMaterial; uv?: V2 }[]
  thick?: number; z?: number
  /** Holes sawn for boxes: x0, y0, x1, y1 and from which moment on. One can look through them, so what sits behind has to be there. */
  cuts?: [number, number, number, number, number][]
  /** How far paper or glaze has torn back from the broken edge */
  rim?: number
}
/** A wall, ceiling or floor finish that comes off piece by piece and leaves ragged, crumbling edges. */
export function torn(s: Stage, f: Frame, o: TornOptions): THREE.Group {
  const G = new THREE.Group(), sd = o.seed ?? 1, P = shatter(f.w, f.h, o.openings ?? [], o.cell ?? [0.36, 0.44], sd, o.seams, o.studs), r = rng(sd + 77), luck = new Map(P.map((q) => [q.id, r()])), when = new Map(P.map((q) => { let l = luck.get(q.id)!; if (o.studs) { const n = q.edges.flatMap((e) => luck.get(e.next) ?? []); l = Math.min(1, Math.max(0, 0.5 + 1.5 * ((l + n.reduce((a, b) => a + b, 0) * 0.8) / (1 + n.length * 0.8) - 0.5))) } return [q.id, o.gone(q.c[0], q.c[1], l)] })), t = o.thick ?? 0.0127, z = o.z ?? 0, rim = o.rim ?? 0.014, paper = !!o.studs
  const core = o.core ?? s.mats.surface('plaster', { color: paper ? '#efebe2' : '#d3cdc1' }), back = o.back ?? s.mats.surface('kraft', { color: '#a9a194' }), M = [o.front, core, back, ...(o.patches ?? []).map((q) => q.m)]
  const outline = P.map((q) => ({ id: q.id, p: q.edges.flatMap((e) => e.pts.slice(0, -1)) })), over = (x: number, y: number) => outline.find(({ p }) => { let on = false; for (let k = 0, m = p.length - 1; k < p.length; m = k++) if (p[k][1] > y !== p[m][1] > y && x < ((p[m][0] - p[k][0]) * (y - p[k][1])) / (p[m][1] - p[k][1]) + p[k][0]) on = !on; return on })?.id ?? -1
  // a hammer hole stays within one piece, so that it goes when the piece goes
  const holes = (o.holes ?? []).flatMap(([x, y, a, from], i) => { const q = P.find((c) => c.id === over(x, y)); if (!q) return []; const h = rng(sd * 7 + i * 13 + 3), n = 5 + Math.floor(h() * 4), turn = h() * 6.283, wide = 0.65 + 0.7 * h(), tip: V2[] = Array.from({ length: n }, (_, k) => { const b = turn - ((k + (h() - 0.5) * 0.7) / n) * 6.283, l = a * (0.62 + 0.6 * h()); return [x + Math.cos(b) * l * wide, y + (Math.sin(b) * l) / wide] }); return [{ id: q.id, from, x, y, a, ring: tip.flatMap((c, k) => snap(h, c, tip[(k + 1) % n], [0.1, 0.2, 0.4]).slice(0, -1)) }] })
  f.g.add(G)
  for (let k = 0; k < o.moments.length - 1; k++) {
    const p = o.moments[k], tri: number[][] = M.map(() => []), split: number[] = []
    // What is left hangs together: a few squares on their own would have come down with the rest
    const left = new Set(P.filter((q) => when.get(q.id)! > p).map((q) => q.id)), by = new Map(P.map((q) => [q.id, q])), seen = new Set<number>()
    if (P.length > 24) for (const id of [...left]) { if (seen.has(id)) continue; const g = [id]; seen.add(id); for (let i = 0; i < g.length; i++) for (const e of by.get(g[i])!.edges) if (left.has(e.next) && !seen.has(e.next)) { seen.add(e.next); g.push(e.next) } if (g.length < 6) g.forEach((q) => left.delete(q)) }
    /** Hairline crack that runs into what still hangs */
    const crack = (r: () => number, a: V2, b: V2) => { if (!left.has(over(b[0], b[1])) || !left.has(over((a[0] + b[0]) / 2, (a[1] + b[1]) / 2))) return; const L = snap(r, a, b, [0.12, 0.16, 0.28, 0.4]), w = 0.0006 + 0.0009 * r(); for (let i = 0; i < L.length - 1; i++) { const [c, d] = [L[i], L[i + 1]], l = Math.hypot(d[0] - c[0], d[1] - c[1]) || 1, nx = (-(d[1] - c[1]) / l) * w, ny = ((d[0] - c[0]) / l) * w, u = 1 - i / (L.length - 1), v = 1 - (i + 1) / (L.length - 1), Z = z + 0.0004; split.push(c[0] - nx * u, c[1] - ny * u, Z, d[0] - nx * v, d[1] - ny * v, Z, d[0] + nx * v, d[1] + ny * v, Z, c[0] - nx * u, c[1] - ny * u, Z, d[0] + nx * v, d[1] + ny * v, Z, c[0] + nx * u, c[1] + ny * u, Z) } }
    for (const q of P) {
      if (!left.has(q.id)) continue
      const F: V2[] = [], E: V2[] = [], I: V2[] = [], B: V2[] = [], open: boolean[] = [], whole = q.edges.flatMap((e) => e.pts.slice(0, -1))
      q.edges.forEach((e, side) => {
        const rr = rng(sd * 31 + q.id * 4 + side + 5), raw = !e.hard && !left.has(e.next), long = e.pts.length - 1, peel = rr() < 0.4 ? 1.2 + 2.4 * rr() : 0, mid = 0.25 + 0.5 * rr(), wide = 0.12 + 0.3 * rr(), lead = (mid * 977) % 1, way = (i: number, v: number): V2 => { const a = e.pts[i], b = e.pts[Math.min(long, i + 1)], c = e.pts[Math.max(0, i - 1)], dx = b[0] - c[0], dy = b[1] - c[1], l = Math.hypot(dx, dy) || 1; return [a[0] - (dy / l) * v, a[1] + (dx / l) * v] }
        e.pts.slice(0, -1).forEach((a, i) => {
          if (!raw || !i) { F.push(a); E.push(a); I.push(a); B.push(a) } else { const m = (v: number) => way(i, v), u = i / long, pull = peel * Math.min(1, 1.6 * Math.max(0, 1 - Math.abs(u - mid) / wide / (u < mid ? 0.25 + 1.4 * lead : 1.65 - 1.4 * lead))) * Math.min(1, u * 6, (1 - u) * 6); F.push(m(rim * (0.08 + 0.5 * rr() ** 2 + pull * (0.7 + 0.45 * rr())))); E.push(m(rim * 0.3 * rr())); I.push(m(rim * 0.45 * rr())); B.push(m(rim * 0.6 * rr() ** 2)) }
          open.push(raw)
        })
        if (!raw || !paper) return
        // paper that tore further than the plaster: it curls out of the wall, or hangs down behind it
        for (let c = 0; c < 2; c++) if (rr() < (c ? 0.2 : 0.55)) {
          const n = Math.min(long, 4 + Math.floor(rr() * long * 0.8)), at0 = Math.floor(rr() * (long - n)), L = 0.008 + 0.05 * rr() ** 2, curl = c ? -0.15 * rr() : 0.3 + 1.1 * rr(), z0 = c ? z - t : z, row = Array.from({ length: n + 1 }, (_, i) => { const u = i / n, l = L * Math.min(1, u * 4, (1 - u) * 4) * (0.45 + 0.8 * rr()); return [0, 0.35, 0.7, 1].map((v): V3 => { const [x, y] = way(at0 + i, 0.004 - (l + 0.004) * v * (c ? 1 : 1 - 0.22 * v * curl)); return [x, y - (c ? 0 : 0.12 * l * v * v), z0 + (c ? 0 : 0.0005) + curl * l * v * v] }) })
          for (let i = 0; i < n; i++) for (let v = 0; v < 3; v++) { const A = row[i][v], D = row[i][v + 1], X = row[i + 1][v + 1], Y = row[i + 1][v], w = ([a, b, d]: V3): V3 => [a, b, d - 0.0005]; tri[c ? 2 : 0].push(...A, ...D, ...X, ...A, ...X, ...Y); tri[c ? 2 : 1].push(...w(A), ...w(X), ...w(D), ...w(A), ...w(Y), ...w(X)) }
        }
        if (rr() < 0.3) { const a = e.pts[0], d = rr() * 6.283, l = 0.06 + 0.24 * rr() ** 2; crack(rr, a, [a[0] + Math.cos(d) * l, a[1] + Math.sin(d) * l]) }
      })
      if (open.includes(true)) { const f = F.slice(); for (const u of [0.5, 0.2, 0]) { if (!knot(F)) break; f.forEach((v, i) => { F[i] = [whole[i][0] + (v[0] - whole[i][0]) * u, whole[i][1] + (v[1] - whole[i][1]) * u] }) } }
      for (const h of holes) if (h.id === q.id && p >= h.from) { // cut in from the nearest corner, round the hole and back
        const rr = rng(sd * 5 + h.x * 91), at0 = F.reduce((b, v, i) => (Math.hypot(v[0] - h.x, v[1] - h.y) < Math.hypot(F[b][0] - h.x, F[b][1] - h.y) ? i : b), 0), R = h.ring, st = R.reduce((b, v, i) => (Math.hypot(v[0] - F[at0][0], v[1] - F[at0][1]) < Math.hypot(R[b][0] - F[at0][0], R[b][1] - F[at0][1]) ? i : b), 0), loop = [...R.slice(st), ...R.slice(0, st), R[st]], grow = (a: number, b: number) => loop.map((v, i): V2 => { const g = i === 0 || i === loop.length - 1 ? 1 : 1 + a + b * rr(); return [h.x + (v[0] - h.x) * g, h.y + (v[1] - h.y) * g] })
        for (const [S, a, b] of [[F, 0.03, 0.22], [E, 0, 0.05], [I, 0, 0.09], [B, 0.05, 0.3]] as [V2[], number, number][]) S.splice(at0 + 1, 0, ...grow(a, b), S[at0]); open.splice(at0, 1, false, ...loop.slice(0, -1).map(() => true), false, open[at0])
        for (let c = 0; c < 2 + rr() * 3; c++) { const v = R[Math.floor(rr() * R.length)], l = 0.5 + 2.2 * rr() ** 2; crack(rr, v, [v[0] + (v[0] - h.x) * l, v[1] + (v[1] - h.y) * l]) }
      }
      let rest = [F], hollow = [B]; for (const [x0, y0, x1, y1, from] of o.cuts ?? []) { if (p < from) continue; const apart = (g: V2[]) => { const c = clip(clip(g, 0, x0, 1), 0, x1, -1); return { round: [clip(g, 0, x0, -1), clip(g, 0, x1, 1), clip(c, 1, y0, -1), clip(c, 1, y1, 1)].filter((v) => v.length > 2), mid: clip(clip(c, 1, y0, 1), 1, y1, -1) } }
        rest = rest.flatMap((g) => { const { round, mid } = apart(g); if (mid.length < 3) return [g]; mid.forEach((a, i) => { const b = mid[(i + 1) % mid.length], on = (e: 0 | 1, v: number) => Math.abs(a[e] - v) < 1e-6 && Math.abs(b[e] - v) < 1e-6; if (on(0, x0) || on(0, x1) || on(1, y0) || on(1, y1)) tri[1].push(a[0], a[1], z, b[0], b[1], z - t, a[0], a[1], z - t, a[0], a[1], z, b[0], b[1], z, b[0], b[1], z - t) }); return round }); hollow = hollow.flatMap((g) => { const { round, mid } = apart(g); return mid.length < 3 ? [g] : round }) }
      const xl = F.map((v) => v[0]), yl = F.map((v) => v[1]), box4 = [Math.min(...xl), Math.min(...yl), Math.max(...xl), Math.max(...yl)]; (o.patches ?? []).forEach((c, i) => { for (const [x0, y0, x1, y1] of (Array.isArray(c.at[0]) ? c.at : [c.at]) as Opening[]) { if (x0 >= box4[2] || x1 <= box4[0] || y0 >= box4[3] || y1 <= box4[1]) continue; const next: V2[][] = []; for (const g of rest) { next.push(clip(g, 0, x0, -1), clip(g, 0, x1, 1)); const mid = clip(clip(g, 0, x0, 1), 0, x1, -1); next.push(clip(mid, 1, y0, -1), clip(mid, 1, y1, 1)); fill(clip(clip(mid, 1, y0, 1), 1, y1, -1), z, true, tri[3 + i]) } rest = next.filter((g) => g.length > 2) } })
      rest.forEach((g) => fill(g, z, true, tri[0])); hollow.forEach((g) => fill(g, z - t, false, tri[2]))
      open.forEach((x, i) => { if (!x) return; const j = (i + 1) % F.length, band = (A: V2[], za: number, C: V2[], zc: number) => tri[1].push(A[i][0], A[i][1], za, C[i][0], C[i][1], zc, C[j][0], C[j][1], zc, A[i][0], A[i][1], za, C[j][0], C[j][1], zc, A[j][0], A[j][1], za); band(F, z, E, z - t * 0.3); band(E, z - t * 0.3, I, z - t * 0.65); band(I, z - t * 0.65, B, z - t) })
    }
    tri.forEach((a, i) => { if (!a.length) return; const m = s.mesh(flat(a, i === 1 ? undefined : (x, y) => { const q = o.patches?.[i - 3]?.uv; return q ? [x + q[0], y + q[1]] : [x, y] }), M[i]); G.add(m); s.show(m, p, o.moments[k + 1]) })
    if (paper && split.length) { const m = s.mesh(flat(split), s.mats.plain({ color: '#756d61', rough: 0.95 })); m.castShadow = false; G.add(m); s.show(m, p, o.moments[k + 1]) }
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
/** Batt that has come away from its staples and flopped over out of its bay: y = 0 is the fold, z = 0 the front of the studs. Hangs `l` down on the room side, thick and ragged at the end. */
export function flop(s: Stage, seed = 1, l = 0.5, w = 0.36): THREE.Group {
  const G = new THREE.Group(), r = rng(seed * 37 + 3), a = field2(seed + 2), b = field2(seed + 13), n = 72, m = Math.round((l + 0.3) / 0.01), swing = (r() - 0.5) * 0.16, skew = (r() - 0.5) * 1.6, pos: number[] = [], idx: number[] = [], wool = s.mats.copy(pinkWool(s)); (wool as LitMaterial).side = THREE.DoubleSide
  const mid = new THREE.CatmullRomCurve3([[0, -0.16, -0.055], [0.004, -0.05, -0.05], [0, 0.012, -0.012], [0.01 + swing * 0.1, 0, 0.052], [swing * 0.3, -0.09, 0.085], [swing * 0.7, -l * 0.55, 0.066], [swing, -l, 0.052]].map((q) => new THREE.Vector3(...(q as V3))))
  for (let j = 0; j <= m; j++) { const v = j / m, c = mid.getPoint(v), t = mid.getTangent(v), N = new THREE.Vector3(0, -t.z, t.y).normalize(), end = Math.max(0, (v - 0.86) / 0.14), wide = (w / 2) * (1 - 0.1 * Math.min(1, Math.max(0, (v - 0.35) / 0.35)) - 0.25 * end ** 2) * (0.86 + 0.22 * a(v * 5 + 5, 2)), thick = 0.036 * (1 + 0.5 * Math.min(1, Math.max(0, (v - 0.5) / 0.4))) * (1 - 0.8 * end ** 3)
    for (let i = 0; i < n; i++) { const A = (i / n) * 6.283, C = Math.cos(A), D = Math.sin(A), x = Math.sign(C) * Math.abs(C) ** 0.45 * wide, h = Math.sign(D) * Math.abs(D) ** 0.6 * thick, side = D > 0 ? 5 : 0, o = 0.05 * (a(x * 11 + 20, v * 8 + 20 + side) - 0.55) - 0.045 * Math.max(0, a(x * 19 + 50, v * 15 + 50 + side) - 0.6) + 0.026 * (b(x * 30 + 30, v * 23 + 30 + side) - 0.5) + 0.014 * (b(x * 75 + 90, v * 60 + 90 + side) - 0.5); pos.push(c.x + x + C * o * 0.6, c.y + N.y * (h + D * o) - end * l * (0.42 * (a(x * 10 + 60, 3) - 0.4) + 0.12 * b(x * 38 + 60, 5) + skew * x), Math.max(v > 0.5 ? 0.004 : -0.088, c.z + N.z * (h + D * o))); if (j < m) { const k = (i + 1) % n, y = j * n; idx.push(y + i, y + n + i, y + n + k, y + i, y + n + k, y + k) } } }
  const e = pos.length / 3; pos.push(...[0, 1, 2].map((k) => { let q = 0; for (let i = 0; i < n; i++) q += pos[(m * n + i) * 3 + k]; return q / n })); for (let i = 0; i < n; i++) idx.push(m * n + i, e, m * n + ((i + 1) % n))
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); const P = g.attributes.position as THREE.BufferAttribute, V = g.attributes.normal as THREE.BufferAttribute, up = new THREE.Vector3(0, 1, 0), d = new THREE.Vector3(), Q = new THREE.Quaternion(), E = new THREE.Euler(); G.add(s.mesh(metricUV(g), wool))
  for (let v = 0; v < 2; v++) s.field(wisp(seed * 3 + v), wool, Array.from({ length: Math.round(l * 900) }, (): FieldItem => { const low = r() < 0.4, i = Math.floor((low ? 0.88 + 0.12 * r() : r()) * m) * n + Math.floor(r() * n); d.set(V.getX(i) + (r() - 0.5) * 1.4, V.getY(i) + (r() - 0.5) * 1.4 - (low ? 0.8 : 0), V.getZ(i) + (r() - 0.5)).normalize(); E.setFromQuaternion(Q.setFromUnitVectors(up, d)); return { p: [P.getX(i), P.getY(i), P.getZ(i)], r: [E.x, E.y, E.z], s: 0.007 + 0.017 * r() ** 2 } }), {}, G).castShadow = false
  return G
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

// ---- what came down, and how it lies -------------------------------------------------------------------

/** Corner of a broken piece seen from above: x, z, and what the side that starts here is: 0 edge of the sheet, 1 broken, 2 folded on its paper */
type Bit = [number, number, number]
/** What a polygon keeps where a·x + b·z < c. The new side gets the mark `m`. */
const half = (P: Bit[], a: number, b: number, c: number, m = 1): Bit[] => { const o: Bit[] = []; P.forEach((p, i) => { const q = P[(i + 1) % P.length], d = a * p[0] + b * p[1] - c, e = a * q[0] + b * q[1] - c; if (d <= 0) o.push(p); if (d * e < 0) { const t = d / (d - e); o.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, d < 0 ? m : p[2]]) } }); return o }
const area = (P: Bit[]) => Math.abs(P.reduce((s, p, i) => { const q = P[(i + 1) % P.length]; return s + p[0] * q[1] - q[0] * p[1] }, 0) / 2)
const middle = (P: Bit[]): V2 => { let x = 0, z = 0, A = 0; P.forEach((p, i) => { const q = P[(i + 1) % P.length], c = p[0] * q[1] - q[0] * p[1]; A += c; x += (p[0] + q[0]) * c; z += (p[1] + q[1]) * c }); return Math.abs(A) < 1e-9 ? [P[0][0], P[0][1]] : [x / (3 * A), z / (3 * A)] }
const shift = (P: Bit[], x: number, z: number): Bit[] => P.map((p) => [p[0] + x, p[1] + z, p[2]])
/** Outline of a piece of sheet, about w by d: it lost corners and strips along nearly straight breaks, now and then there is a bite out of a side. Two sides may still be the edge of the sheet. */
function scrap(r: () => number, w: number, d: number, whole = 0.25, least = 1): Bit[] {
  let P: Bit[] = [[-w / 2, -d / 2, 1], [w / 2, -d / 2, 1], [w / 2, d / 2, 1], [-w / 2, d / 2, 1]].map((p) => [p[0], p[1], r() < whole ? 0 : 1])
  for (let i = 0, n = least + Math.floor(r() * 3.6); i < n; i++) { const a = r() * 6.283, c = Math.cos(a), s = Math.sin(a), v = P.map((p) => c * p[0] + s * p[1]), hi = Math.max(...v), lo = Math.min(...v), Q = half(P, c, s, hi - (hi - lo) * (0.05 + 0.42 * r() ** 1.5)); if (area(Q) > 0.34 * w * d) P = Q }
  if (r() < 0.4) { const side = P.map((p, i) => ({ i, l: Math.hypot(P[(i + 1) % P.length][0] - p[0], P[(i + 1) % P.length][1] - p[1]) })).filter((q) => P[q.i][2] === 1).sort((a, b) => b.l - a.l)[0]; if (side) { const p = P[side.i], q = P[(side.i + 1) % P.length], u = 0.2 + 0.35 * r(), v = u + 0.12 + 0.3 * r(), deep = Math.min(w, d) * (0.08 + 0.2 * r()), at0 = (t: number, k: number): Bit => [p[0] + (q[0] - p[0]) * t - ((q[1] - p[1]) / side.l) * k, p[1] + (q[1] - p[1]) * t + ((q[0] - p[0]) / side.l) * k, 1]; P.splice(side.i + 1, 0, at0(u, 0), at0(u + (v - u) * (0.2 + 0.6 * r()), deep), at0(v, 0)) } }
  // a corner it landed on is crushed
  if (Math.min(w, d) > 0.2 && r() < 0.6) { const i = Math.floor(r() * P.length), n = P.length, p = P[i], a = P[(i + n - 1) % n], b = P[(i + 1) % n], to = (q: Bit, l: number): Bit => { const k = Math.min(0.4, l / (Math.hypot(q[0] - p[0], q[1] - p[1]) || 1)); return [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, 1] }, A = to(a, 0.03 + 0.05 * r()), B = to(b, 0.03 + 0.05 * r()), m = 0.35 + 0.3 * r(); P.splice(i, 1, A, [(A[0] + B[0]) / 2 * (1 - m * 0.3) + p[0] * m * 0.3, (A[1] + B[1]) / 2 * (1 - m * 0.3) + p[1] * m * 0.3, 1], [B[0], B[1], p[2]]) }
  const [x, z] = middle(P); return shift(P, -x, -z)
}
/** The same outline close up: paper and plaster let go in steps of a few millimetres. `fold` seeds the breaks two plates share. */
function ragged(r: () => number, P: Bit[], grain: number, fold = 1): Bit[] {
  return P.flatMap((p, i): Bit[] => {
    const q = P[(i + 1) % P.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (p[2] === 0 || l < grain) return [p]
    const n = Math.min(6, Math.ceil(Math.log2(l / grain))), rough = Array.from({ length: n }, (_, k) => Math.min(0.55, 0.012 + (0.0045 / (l / 2 ** k)) * (1 + 0.35 * k))), a: V2 = [p[0], p[1]], b: V2 = [q[0], q[1]], turn = p[2] === 2 && (a[0] - b[0] || a[1] - b[1]) > 0, L = p[2] === 2 ? snap(rng(fold), turn ? b : a, turn ? a : b, rough, true) : snap(r, a, b, rough, true); if (turn) L.reverse()
    return L.slice(0, -1).map((v) => [v[0], v[1], p[2]])
  })
}
/** Fired clay breaks in one clean run, hardly bent */
const clean = (r: () => number, P: Bit[]): Bit[] => P.flatMap((p, i): Bit[] => { const q = P[(i + 1) % P.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (p[2] === 0 || l < 0.012) return [p]; const t = 0.3 + 0.4 * r(), d = (r() - 0.5) * 0.1; return [p, [p[0] + (q[0] - p[0]) * t - (q[1] - p[1]) * d, p[1] + (q[1] - p[1]) * t + (q[0] - p[0]) * d, p[2]]] })
/** Coloured triangles gathered into one mesh */
const tint = new Map<string, THREE.Color>()
class Soup {
  pos: number[] = []; col: number[] = []; private c = new THREE.Color(); private v = new THREE.Vector3()
  /** M: where the piece lies; k: shade */
  tri(M: THREE.Matrix4 | null, c: string, k: number, ...p: V3[]) { let t = tint.get(c); if (!t) tint.set(c, (t = new THREE.Color(c))); this.c.copy(t).multiplyScalar(k); for (const q of p) { this.v.set(q[0], q[1], q[2]); if (M) this.v.applyMatrix4(M); this.pos.push(this.v.x, this.v.y, this.v.z); this.col.push(this.c.r, this.c.g, this.c.b) } }
  /** Flat polygon at height y, facing up or down, with a shade for each corner */
  cap(M: THREE.Matrix4 | null, c: string, P: Bit[], y: number, up: boolean, k: (i: number) => number = () => 1) { if (P.length < 3) return; const C = new THREE.Color(c); for (const t of THREE.ShapeUtils.triangulateShape(P.map((q) => new THREE.Vector2(q[0], q[1])), [])) for (const i of up ? [t[0], t[2], t[1]] : t) { this.v.set(P[i][0], y, P[i][1]); if (M) this.v.applyMatrix4(M); this.pos.push(this.v.x, this.v.y, this.v.z); const s = k(i); this.col.push(C.r * s, C.g * s, C.b * s) } }
  get tris() { return this.pos.length / 9 }
  geo() { const g = flat(this.pos); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.col), 3)); return g }
}
/** Colours of a sheet: what lies on top, the broken edge, what lies below */
interface Skin { top: string; core: string; under: string }
/**
 * One broken piece of sheet in its own frame, y up, `t` thick: the paper on top is torn back from the break or sticks out past it and curls,
 * the core crumbles. `rag` 0: a clean break, as in tile. Returns what is left of the paper.
 */
function piece(S: Soup, M: THREE.Matrix4, r: () => number, P: Bit[], t: number, C: Skin, rag = 1): Bit[] {
  let face = P
  const N = P.length, out = P.map((p, i): V2 => { const a = P[(i + N - 1) % N], b = P[(i + 1) % N], x = b[1] - a[1], z = a[0] - b[0], l = Math.hypot(x, z) || 1; return [x / l, z / l] }), sgn = P.reduce((s, p, i) => { const q = P[(i + 1) % N]; return s + p[0] * q[1] - q[0] * p[1] }, 0) > 0 ? 1 : -1, wide = Math.sqrt(area(P)), snug = Math.min(1, wide / 0.08)
  const move = (i: number, v: number): Bit => [P[i][0] + out[i][0] * v * sgn, P[i][1] + out[i][1] * v * sgn, P[i][2]]
  const ring = (y: number, f: (i: number) => number) => ({ y, p: P.map((q, i) => move(i, q[2] === 0 ? 0 : f(i))) }), j = 0.0016 * Math.min(1, t / 0.01) * (rag ? 1 : 0.35)
  const R = rag ? [ring(t / 2 - 0.0005, () => -j * r()), ring(t * 0.4, () => -j * 1.4 * r()), ring(t * 0.08, () => -j * 2.2 * r()), ring(-t * 0.24, () => -j * 2.4 * r()), ring(-t / 2, () => j * (r() - 0.7))] : [ring(t / 2, () => 0), ring(0, () => j * (r() - 0.5)), ring(-t / 2, () => -j * r())]
  if (rag) { // the paper is gone from a strip along the break here and there
    let F = ring(0, () => -(0.0006 + 0.0028 * r() ** 2) * snug).p; for (let k = 0, n = r() * 2.6 - 0.4; k < n; k++) { const a = r() * 6.283, c = Math.cos(a), q = Math.sin(a), v = P.map((p) => c * p[0] + q * p[1]), hi = Math.max(...v), Q = half(F, c, q, hi - Math.min(0.07, wide * 0.3) * (0.25 + r()), 3); if (Q.length > 2 && area(Q) > 0.5 * area(F)) F = Q }
    F = F.flatMap((p, i): Bit[] => { const q = F[(i + 1) % F.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]); return p[2] === 3 && l > 0.006 ? snap(r, [p[0], p[1]], [q[0], q[1]], [0.14, 0.2, 0.3, 0.4, 0.5].slice(0, Math.max(1, Math.ceil(Math.log2(l / 0.012)))), true).slice(0, -1).map((v): Bit => [v[0], v[1], 3]) : [p] }); S.cap(M, C.top, F, t / 2, true); face = F; S.cap(M, C.core, R[0].p, R[0].y, true, () => 0.86 + 0.12 * r())
  } else S.cap(M, C.top, R[0].p, t / 2, true)
  S.cap(M, C.under, R[R.length - 1].p, -t / 2, false)
  for (let k = 0; k < R.length - 1; k++) for (let i = 0; i < N; i++) { const m = (i + 1) % N, a = R[k], b = R[k + 1], c = P[i][2] === 0 ? C.top : C.core, v = (k ? 0.7 : 0.88) + 0.3 * r() * (rag ? 1 : 0.6), q = (g: Bit, y: number): V3 => [g[0], y, g[1]], A = q(a.p[i], a.y), B = q(a.p[m], a.y), D = q(b.p[i], b.y), E = q(b.p[m], b.y); if (sgn > 0) { S.tri(M, c, v, A, B, E); S.tri(M, c, v, A, E, D) } else { S.tri(M, c, v, A, E, B); S.tri(M, c, v, A, D, E) } }
  // paper that let go of the plaster next to the break and stands up
  if (rag && wide > 0.2) for (let f = 0; f < 1 + r() * 1.6; f++) {
    const s = Math.floor(r() * N), n = 7 + Math.floor(r() * Math.min(20, N * 0.18)), L = 0.01 + 0.04 * r() ** 2, curl = 0.15 + 0.5 * r(), slant = r(); if (Array.from({ length: n + 1 }, (_, i) => P[(s + i) % N][2]).some((k) => k !== 1)) continue
    const row = Array.from({ length: n + 1 }, (_, i) => { const u = i / n, l = L * Math.min(1, u * 4, (1 - u) * 4) ** 0.7 * (0.5 + 0.6 * Math.abs(u - slant) + 0.16 * r()), k = (s + i) % N; return [0, 0.5, 1].map((v): V3 => { const q = move(k, v * l - 0.004); return [q[0], t / 2 + 0.0004 + curl * l * v * v, q[1]] }) })
    for (let i = 0; i < n; i++) for (let v = 0; v < 2; v++) { const A = row[i][v], B = row[i + 1][v], D = row[i][v + 1], E = row[i + 1][v + 1], q = 0.9 + 0.1 * r(); for (const [c, w, e] of [[C.top, sgn > 0, 0], ['#c9bfae', sgn < 0, 0.0005]] as [string, boolean, number][]) { const [a, b, d, f] = [A, B, D, E].map((p): V3 => [p[0], p[1] - e, p[2]]); if (w) { S.tri(M, c, q, a, f, d); S.tri(M, c, q, a, b, f) } else { S.tri(M, c, q, a, d, f); S.tri(M, c, q, a, f, b) } } }
  }
  return face
}

/** What years on a wall leave on a board: screws the paper tore round, a taped joint, part of an older colour. `P`: the paper it still has. */
function marks(S: Soup, M: THREE.Matrix4, r: () => number, P: Bit[], t: number, C: Skin, painted: boolean) {
  const xs = P.map((p) => p[0]), zs = P.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs), on = (x: number, z: number) => [0, 1, 2, 3, 4].every((k) => { const u = x + (k ? 0.014 * Math.cos(k * 1.57) : 0), v = z + (k ? 0.014 * Math.sin(k * 1.57) : 0); let q = false; for (let i = 0, m = P.length - 1; i < P.length; m = i++) if (P[i][1] > v !== P[m][1] > v && u < ((P[m][0] - P[i][0]) * (v - P[i][1])) / (P[m][1] - P[i][1]) + P[i][0]) q = !q; return q }), mix = (a: string, b: string, k: number) => new THREE.Color(a).lerp(new THREE.Color(b), k).getStyle()
  const band = (tone: string, a: number, k0: number, k1: number, y: number) => { const c = Math.cos(a), q = Math.sin(a), Q = half(half(P, c, q, k1), -c, -q, -k0); if (Q.length > 2 && area(Q) > 0.002) S.cap(M, tone, Q.map((p): Bit => { const d = c * p[0] + q * p[1], in0 = d - k0 < 1e-5 ? 0.003 * r() : d - k1 > -1e-5 ? -0.003 * r() : 0; return [p[0] + c * in0, p[1] + q * in0, p[2]] }), t / 2 + y, true) }
  if (painted) { const a = r() < 0.5 ? 0 : 1.5708, lo = a ? z0 : x0, hi = a ? z1 : x1; if (r() < 0.55) band(mix(C.top, '#8f8069', 0.18 + 0.25 * r()), a + 0.02 * (r() - 0.5), lo - 1, lo + (hi - lo) * (0.2 + 0.4 * r()), 0.0002); if (r() < 0.45) { const k = lo + (hi - lo) * (0.25 + 0.6 * r()); band(mix(C.top, '#e4dfd4', 0.55), a, k, k + 0.05 + 0.06 * r(), 0.0004) } } else if (r() < 0.6) { const a = r() * 3.14, k = (r() - 0.5) * 0.3; band(mix(C.top, '#5f5342', 0.12 + 0.2 * r()), a, k, k + 0.05 + 0.25 * r(), 0.0002) }
  const along = r() < 0.5, line = (along ? z0 : x0) + (0.15 + 0.7 * r()) * (along ? z1 - z0 : x1 - x0); for (let u = (along ? x0 : z0) + 0.04 + 0.12 * r(); u < (along ? x1 : z1); u += 0.17 + 0.16 * r()) {
    const x = along ? u : line + (r() - 0.5) * 0.012, z = along ? line + (r() - 0.5) * 0.012 : u; if (!on(x, z)) continue; const n = 9, R = painted ? 0.0045 + 0.007 * r() ** 2 : 0.006 + 0.012 * r(), rim = Array.from({ length: n }, (_, i): V3 => { const a = (i / n) * 6.283, q = R * (0.7 + 0.6 * r()); return [x + Math.cos(a) * q, t / 2 + 0.0006, z + Math.sin(a) * q] }), pit = rim.map((p): V3 => [x + (p[0] - x) * 0.42, t / 2 + 0.0009, z + (p[2] - z) * 0.42])
    for (let i = 0; i < n; i++) { const m = (i + 1) % n; S.tri(M, C.core, 0.92, [x, t / 2 + 0.0006, z], rim[m], rim[i]); S.tri(M, '#3f382e', 1, [x, t / 2 + 0.0009, z], pit[m], pit[i]) }
  }
}
/** Combed mortar on the back of a tile: low ridges, chipped here and there. y: where the back is, `up`: which way it faces. */
function ridges(S: Soup, M: THREE.Matrix4, r: () => number, P: Bit[], y: number, up: 1 | -1, tone: string) {
  const a = r() * 3.14, c = Math.cos(a), s = Math.sin(a), v = P.map((p) => c * p[0] + s * p[1]), hi = Math.max(...v), w = 0.0026
  for (let k = Math.min(...v) + 0.004 + 0.004 * r(); k < hi - 0.003; k += 0.0092) { const T: number[] = []; P.forEach((p, i) => { const q = P[(i + 1) % P.length], d = v[i] - k, e = v[(i + 1) % P.length] - k; if (d * e < 0) { const u = d / (d - e); T.push(-s * (p[0] + (q[0] - p[0]) * u) + c * (p[1] + (q[1] - p[1]) * u)) } }); if (T.length < 2 || r() < 0.12) continue
    let [t0, t1] = [Math.min(...T) + 0.003 * r(), Math.max(...T) - 0.003 * r()]; if (r() < 0.3) { const m = t0 + (t1 - t0) * (0.3 + 0.5 * r()); if (r() < 0.5) t0 = m; else t1 = m } if (t1 - t0 < 0.007) continue; const h = up * (0.0016 + 0.0014 * r()), at0 = (d: number, t: number, e: number): V3 => [c * (k + d) - s * t, y + e, s * (k + d) + c * t], A = at0(-w, t0, 0), B = at0(-w, t1, 0), C = at0(w, t0, 0), D = at0(w, t1, 0), E = at0(0, t0 + 0.003, h), F = at0(0, t1 - 0.003, h), q = 0.86 + 0.2 * r()
    for (const t of [[A, B, F], [A, F, E], [E, F, D], [E, D, C], [A, E, C], [B, D, F]] as V3[][]) S.tri(M, tone, q, ...(up > 0 ? t : [t[0], t[2], t[1]])) }
}

/**
 * How high everything lies in a room so far, as a grid. A new piece is let down on it until it rests on three points around its
 * middle, as a real one does: nothing hangs, nothing cuts through, and what lands on a slope slides down it.
 */
export class Lie {
  readonly nx: number; readonly nz: number; readonly h: Float32Array
  /** How much plaster and dust came down here, 0 to 1 and more */
  readonly fines: Float32Array
  /** The bare floor; tile, subfloor and mortar are not all at one height */
  readonly base: Float32Array
  /** The way people walk: corners of a line on the floor, and half its width */
  path: V2[] = []; tread = 0.2
  /** Nothing comes to rest below or above this height */
  least = -0.03; most = 9
  private way?: Float32Array; private noise = new Map<number, Float32Array[]>()
  constructor(readonly box: Opening, readonly c = 0.014) { this.nx = Math.ceil((box[2] - box[0]) / c) + 1; this.nz = Math.ceil((box[3] - box[1]) / c) + 1; this.h = new Float32Array(this.nx * this.nz); this.fines = new Float32Array(this.nx * this.nz); this.base = new Float32Array(this.nx * this.nz) }
  cell(x: number, z: number) { const i = Math.round((x - this.box[0]) / this.c), j = Math.round((z - this.box[1]) / this.c); return i < 0 || j < 0 || i >= this.nx || j >= this.nz ? -1 : j * this.nx + i }
  at(x: number, z: number) { const i = this.cell(x, z); return i < 0 ? 9 : this.h[i] }
  private each(P: V2[], f: (i: number, x: number, z: number) => void) {
    const { box: [X, Z], c, nx, nz } = this, xs = P.map((p) => p[0]), zs = P.map((p) => p[1]), i0 = Math.floor((Math.min(...xs) - X) / c), i1 = Math.ceil((Math.max(...xs) - X) / c), j0 = Math.floor((Math.min(...zs) - Z) / c), j1 = Math.ceil((Math.max(...zs) - Z) / c)
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const x = X + i * c, z = Z + j * c; let on = false; for (let k = 0, m = P.length - 1; k < P.length; m = k++) { const a = P[k], b = P[m]; if (a[1] > z !== b[1] > z && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) on = !on } if (on) f(i < 0 || j < 0 || i >= nx || j >= nz ? -1 : j * nx + i, x, z) }
  }
  /** Something stands here up to height y. Without y nothing can lie here at all: a cabinet, a hole in the floor. */
  keep([x0, z0, x1, z1]: Opening, y = 9, turn = 0) { const x = (x0 + x1) / 2, z = (z0 + z1) / 2, c = Math.cos(turn), s = Math.sin(turn), w = (x1 - x0) / 2, d = (z1 - z0) / 2; this.each(([[-w, -d], [w, -d], [w, d], [-w, d]] as V2[]).map(([a, b]): V2 => [x + a * c + b * s, z - a * s + b * c]), (i) => { if (i >= 0) this.h[i] = Math.max(this.h[i], y) }); return this }
  /** What stood here is gone: things can lie here again */
  free() { this.h.forEach((v, i) => { if (v > 8.5) this.h[i] = this.base[i] }); return this }
  ground(f: (x: number, z: number) => number) { for (let i = 0; i < this.h.length; i++) this.h[i] = this.base[i] = f(this.box[0] + (i % this.nx) * this.c, this.box[1] + Math.floor(i / this.nx) * this.c); return this }
  /** How far a spot is from the way people walk; far away if there is none */
  off(x: number, z: number) { const i = this.cell(x, z); if (i < 0 || !this.path.length) return 9; if (!this.way) { this.way = new Float32Array(this.nx * this.nz); for (let k = 0; k < this.way.length; k++) this.way[k] = this.gap(this.box[0] + (k % this.nx) * this.c, this.box[1] + Math.floor(k / this.nx) * this.c) } return this.way[i] }
  /** Drift of the powder, the same in every state of the floor */
  drift(seed: number) { let q = this.noise.get(seed); if (!q) { const f = [field2(seed), field2(seed + 7), field2(seed + 19)], k = [2.3, 8, 27]; q = f.map((g, j) => Float32Array.from({ length: this.nx * this.nz }, (_, i) => g((this.box[0] + (i % this.nx) * this.c + 20) * k[j], (this.box[1] + Math.floor(i / this.nx) * this.c + 20) * k[j]))); this.noise.set(seed, q) } return q }
  private gap(x: number, z: number) { let d = 9; for (let i = 0; i < this.path.length - 1; i++) { const [a, b] = [this.path[i], this.path[i + 1]], u = b[0] - a[0], v = b[1] - a[1], t = Math.min(1, Math.max(0, ((x - a[0]) * u + (z - a[1]) * v) / (u * u + v * v || 1))); d = Math.min(d, Math.hypot(x - a[0] - u * t, z - a[1] - v * t)) } return d }
  /** Outline on the floor of a flat piece that lies in the plane y = a·x + b·z, turned by `yaw`; and the frame of the piece */
  private frame(P: Bit[], x: number, z: number, yaw: number, a: number, b: number) { const n = new THREE.Vector3(-a, 1, -b).normalize(), d = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw)); d.y = a * d.x + b * d.z; d.normalize(); const w = new THREE.Vector3().crossVectors(d, n); return { n, d, w, P: P.map((p): V2 => [x + d.x * p[0] + w.x * p[1], z + d.z * p[0] + w.z * p[1]]) } }
  /** Lets a flat piece down at x, z. Returns the place of its middle, or nothing if it cannot stay there. */
  rest(P: Bit[], x: number, z: number, yaw: number, t: number, steep = 0.8, mark = true): THREE.Matrix4 | null {
    for (let slide = 0; slide < 5; slide++) {
      let a = 0, b = 0, c = 0, bad = false, F = this.frame(P, x, z, yaw, 0, 0)
      for (let pass = 0; pass < 2 && !bad; pass++) {
        if (pass && Math.hypot(a, b) < 0.12) break
        if (pass) F = this.frame(P, x, z, yaw, a, b)
        const X: number[] = [], Z: number[] = [], Y: number[] = []; this.each(F.P, (i, u, v) => { const y = i < 0 ? 9 : this.h[i]; if (y > 5) bad = true; X.push(u - x); Z.push(v - z); Y.push(y) }); if (bad) break; if (!X.length) { X.push(0); Z.push(0); Y.push(this.at(x, z)) }
        // the lowest plane over all of it, measured at its middle: its three points of support stand around the middle
        let T: V3[] = [[-30, -20, -40], [30, -20, -40], [0, 40, -40]]
        for (let k = 0; k < 60; k++) {
          const [p, q, s] = T, u1 = q[0] - p[0], v1 = q[1] - p[1], w1 = q[2] - p[2], u2 = s[0] - p[0], v2 = s[1] - p[1], w2 = s[2] - p[2], D = u1 * v2 - u2 * v1; a = (w1 * v2 - w2 * v1) / D; b = (u1 * w2 - u2 * w1) / D; c = p[2] - a * p[0] - b * p[1]
          let m = -1, top = 0.0004; for (let i = 0; i < X.length; i++) { const e = Y[i] - c - a * X[i] - b * Z[i]; if (e > top) { top = e; m = i } } if (m < 0) break
          const n: V3 = [X[m], Z[m], Y[m]]; let best: V3[] | null = null, high = -1e9; for (let i = 0; i < 3; i++) { const U = T.map((v, l) => (l === i ? n : v)), [e, f, g] = U, A = (f[0] - e[0]) * (g[1] - e[1]) - (g[0] - e[0]) * (f[1] - e[1]); if (Math.abs(A) < 1e-9) continue; const l1 = (f[0] * g[1] - g[0] * f[1]) / A, l2 = (g[0] * e[1] - e[0] * g[1]) / A, l3 = 1 - l1 - l2; if (l1 < -1e-7 || l2 < -1e-7 || l3 < -1e-7) continue; const y = l1 * e[2] + l2 * f[2] + l3 * g[2]; if (y > high) { high = y; best = U } } if (!best) break; T = best
        }
      }
      if (bad || c < this.least || c > this.most) return null
      const g = Math.hypot(a, b); if (g > steep) { const l = 0.06 + 0.3 * Math.sqrt(area(P)); x -= (a / g) * l; z -= (b / g) * l; continue }
      F = this.frame(P, x, z, yaw, a, b); if (mark) this.each(F.P, (i, u, v) => { if (i >= 0) this.h[i] = Math.max(this.h[i], c + a * (u - x) + b * (v - z) + t / F.n.y) })
      return new THREE.Matrix4().makeBasis(F.d, F.n, F.w).setPosition(x + F.n.x * t * 0.5, c + F.n.y * t * 0.5, z + F.n.z * t * 0.5)
    }
    return null
  }
  /** The other half of a slab, still hanging on by its paper: it swings down about the fold until something stops it. `P`: its outline in the frame M of the first half, `a` to `b`: the fold. */
  swing(P: Bit[], M: THREE.Matrix4, a: V2, b: V2, t: number): THREE.Matrix4 | null {
    const o = new THREE.Vector3(a[0], 0, a[1]), ax = new THREE.Vector3(b[0] - a[0], 0, b[1] - a[1]).normalize(), [mx, mz] = middle(P), out = new THREE.Vector3(mx, 0, mz).sub(o), sgn = new THREE.Vector3().crossVectors(ax, out).y > 0 ? 1 : -1, pts: THREE.Vector3[] = [], v = new THREE.Vector3(), xs = P.map((p) => p[0]), zs = P.map((p) => p[1])
    for (let x = Math.min(...xs); x <= Math.max(...xs); x += 0.02) for (let z = Math.min(...zs); z <= Math.max(...zs); z += 0.02) { let on = false; for (let k = 0, m = P.length - 1; k < P.length; m = k++) if (P[k][1] > z !== P[m][1] > z && x < ((P[m][0] - P[k][0]) * (z - P[k][1])) / (P[m][1] - P[k][1]) + P[k][0]) on = !on; if (on) pts.push(new THREE.Vector3(x, -t / 2, z)) } P.forEach((p) => pts.push(new THREE.Vector3(p[0] * 0.99 + mx * 0.01, -t / 2, p[1] * 0.99 + mz * 0.01)))
    const pose = (q: number) => new THREE.Matrix4().makeTranslation(o.x, o.y, o.z).multiply(new THREE.Matrix4().makeRotationAxis(ax, q * sgn)).multiply(new THREE.Matrix4().makeTranslation(-o.x, -o.y, -o.z)).premultiply(M), from = (p: THREE.Vector3) => Math.abs((p.x - o.x) * ax.z - (p.z - o.z) * ax.x), arm = Math.max(...pts.map(from)), far = pts.filter((p) => from(p) > Math.min(0.03, arm * 0.3)), hits = (q: number, stays = false) => { const W = pose(q); let m = -1; for (const p of far) { v.copy(p).applyMatrix4(W); const y = this.at(v.x, v.z); if (v.y <= y - 0.006 && !(stays && y > 5 && this.cell(v.x, v.z) >= 0)) m = Math.max(m, from(p)) } return m }, free = (q: number) => hits(q) < 0
    let q = 0.9; while (q > -0.3 && !free(q)) q -= 0.1; if (!free(q)) return null; while (q > -1.25 && free(q - 0.04)) q -= 0.04; if (hits(q - 0.04, true) < arm * 0.45) return null // paper holds nothing up: it must lie on something that is not carried off
    const W = pose(q), Q = P.map((p) => { v.set(p[0], t / 2, p[1]).applyMatrix4(W); return [v.x, v.z] as V2 }), n = new THREE.Vector3(0, 1, 0).transformDirection(W), c = new THREE.Vector3(mx, t / 2, mz).applyMatrix4(W); if (n.y < 0.2) return W; this.each(Q, (i, x, z) => { if (i >= 0) this.h[i] = Math.max(this.h[i], Math.min(c.y + 0.4, c.y - ((x - c.x) * n.x + (z - c.z) * n.z) / n.y)) }); return W
  }
  /** Fines around a spot */
  soil(x: number, z: number, rx: number, k: number, rz = rx, turn = 0) { const c = Math.cos(turn), s = Math.sin(turn), R = Math.max(rx, rz) * 2.2; const { box: [X, Z], c: e, nx, nz } = this; for (let j = Math.max(0, Math.ceil((z - R - Z) / e)); j < nz && Z + j * e <= z + R; j++) for (let i = Math.max(0, Math.ceil((x - R - X) / e)); i < nx && X + i * e <= x + R; i++) { const u = X + i * e - x, v = Z + j * e - z, a = (u * c - v * s) / rx, b = (u * s + v * c) / rz, w = j * nx + i; this.fines[w] = Math.min(1.6, this.fines[w] + k * Math.exp(-(a * a + b * b) * 1.2)) } }
}
/** Crumb of plaster or mortar: worn, lumpy, no flat faces */
function crumb(seed: number, fine = 1): Geo {
  const g = mergeVertices(new THREE.IcosahedronGeometry(1, fine).deleteAttribute('uv').deleteAttribute('normal')), p = g.attributes.position as THREE.BufferAttribute, r = rng(seed * 7 + 2), a = r() * 6, b = r() * 6, v = new THREE.Vector3(), cut = Array.from({ length: fine ? 6 : 2 }, () => ({ n: new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize(), d: 0.3 + 0.45 * r() }))
  // broken faces, not a pebble
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).multiplyScalar(0.74 + 0.3 * r() + 0.2 * Math.sin(v.x * 2.3 + a) * Math.cos(v.z * 2.1 + b)); for (const c of cut) { const o = v.dot(c.n) - c.d; if (o > 0) v.addScaledVector(c.n, -o * (0.86 + 0.14 * r())) } p.setXYZ(i, v.x, v.y, v.z) }
  const f = g.toNonIndexed(); f.computeVertexNormals(); return metricUV(f)
}
export interface FallOptions {
  seed: number
  /** Foot of the wall it comes off, from and to (x, z), and the way into the room. Or a spot, its half-lengths and its turn. */
  wall?: [V2, V2]; out?: V2; at?: V2; r?: V2; turn?: number
  /** Half of it lies within this distance of the wall */
  reach?: number
  /** Longest slab, if there is no room for 4 ft */
  most?: number
  /** How many slabs of 1 to 4 ft lie there and lean on the wall, pieces of 4 to 12 in, chips, crumbs */
  slabs?: number; lean?: number; pieces?: number; chips?: number; crumbs?: number
  /** Size of the crumbs, 1: up to an inch */
  fine?: number
  /** Painted faces, back paper, plaster */
  faces?: string[]; back?: string; core?: string; t?: number
  /** Tile: clumps on their backing, loose shards. `bed`: mortar on its back; `board`: the backing is wallboard. */
  tile?: { clumps: number; shards: number; glaze: string; bed?: string; board?: boolean; size?: number; /** lumps of mortar */ lumps?: number }
  /** What the slabs lean on, from the face of the wall */
  stop?: number
  /** Colour of the crumbs */
  dust?: string
  /** Nothing leans in front of these: valves, a window seat (x0, z0, x1, z1) */
  clear?: Opening[]
}
/** Broken plaster out of the sun and dusty; lumps of old mortar */
const GYPSUM = '#d9d4ca', MORTAR = '#8f887c', GRITS = ['#ffffff', '#f6f2ea', '#ebe5da', '#ffffff', '#ddd5c7']
/** What one round of the hammer brings down, on top of what lies there already: a few slabs folded on their paper, some of them on top of smaller pieces and tilted by them, chips and crumbs in the gaps. It stays where it fell. */
export function fall(s: Stage, lie: Lie, o: FallOptions): THREE.Group {
  const G = new THREE.Group(), r = rng(o.seed * 131 + 7), S = new Soup(), Z = new Soup(), T = o.t ?? 0.0127, faces = o.faces ?? ['#d5c8a4'], back = o.back ?? '#94897a', core = o.core ?? GYPSUM, reach = o.reach ?? 0.45, gauss = () => (r() + r() + r() - 1.5) * 1.15, [A, B] = o.wall ?? [[0, 0], [0, 0]], [ox, oz] = o.out ?? [0, 0], along = Math.atan2(-(B[1] - A[1]), B[0] - A[0]), len = Math.hypot(B[0] - A[0], B[1] - A[1]), knots = Array.from({ length: Math.max(2, Math.round(len / 0.9)) }, () => r()), seen: V3[] = [], c0 = Math.cos(o.turn ?? 0), s0 = Math.sin(o.turn ?? 0)
  const spot = (far: number, loose = 0.35): V2 => { if (o.at) { const [rx, rz] = o.r ?? [0.4, 0.4], a = gauss() * rx * far, b = gauss() * rz * far; return [o.at[0] + a * c0 + b * s0, o.at[1] - a * s0 + b * c0] } const u = r() < loose ? r() : Math.min(0.99, Math.max(0.01, knots[Math.floor(r() * knots.length)] + (gauss() * 0.3) / Math.max(0.6, len))), d = 0.015 + reach * far * Math.abs(gauss()) * 1.7; return [A[0] + (B[0] - A[0]) * u + ox * d, A[1] + (B[1] - A[1]) * u + oz * d] }
  const skin = (): Skin => { const f = faces[Math.floor(r() * faces.length)], b = r() < 0.5 ? back : new THREE.Color(back).lerp(new THREE.Color('#b5aa98'), r()).getStyle(); return r() < 0.52 ? { top: f, core, under: b } : { top: b, core, under: f } }
  /** The side that is paper and never had paint */
  const b0 = (C: Skin) => (faces.includes(C.top) ? C.under : C.top)
  /** One slab or piece; a long one is broken across and folds there */
  const board = (w: number, d: number, far: number, grain: number, fold: number) => {
    for (let i = 0; i < 9; i++) {
      const [x, z] = spot(far), big = Math.max(w, d); if (lie.off(x, z) < lie.tread + big * 0.34) continue
      const P = scrap(r, w, d, big > 0.3 ? 0.24 : 0.12), yaw = big > 0.3 && !o.at ? along + (r() < 0.75 ? 0 : Math.PI / 2) + gauss() * 0.7 : r() * 6.283, C = skin(), id = Math.floor(r() * 1e6)
      if (r() < fold) {
        const a = gauss() * 0.5, c = Math.cos(a), q = Math.sin(a), k = (r() - 0.5) * 0.35 * w, F = half(P, c, q, k, 2), H = half(P, -c, -q, -k, 2); if (F.length < 3 || H.length < 3 || area(F) < 0.004 || area(H) < 0.004) continue
        const [mx, mz] = middle(F), f = shift(F, -mx, -mz), h = shift(H, -mx, -mz), e = f.findIndex((p) => p[2] === 2), M = lie.rest(f, x, z, yaw, T); if (!M || e < 0) continue
        const F1 = piece(S, M, r, ragged(r, f, grain, id), T, C), p = f[e], n = f[(e + 1) % f.length], W = lie.swing(h, M, [p[0], p[1]], [n[0], n[1]], T); if (big > 0.3) marks(S, M, r, F1, T, C, C.top !== b0(C)); if (W) { const F2 = piece(S, W, r, ragged(r, h, grain, id), T, C); if (big > 0.3) marks(S, W, r, F2, T, C, C.top !== b0(C)) }
      } else { const M = lie.rest(P, x, z, yaw, T); if (!M) continue; const F = piece(S, M, r, ragged(r, P, grain), T, C); if (big > 0.3) marks(S, M, r, F, T, C, C.top !== b0(C)) }
      seen.push([x, z, big]); lie.soil(x, z, 0.1 + big * 0.42, 0.22 + 0.3 * big); return
    }
  }
  // against the wall it came off: a broken edge on the floor, two corners on the studs, some of them bent where the board cracked across
  if (o.wall) for (let i = 0; i < (o.lean ?? 0); i++) for (let k = 0; k < 14; k++) {
    const L = 0.45 + 0.75 * r() ** 1.3, w = 0.34 + 0.42 * r(), u = (0.06 + 0.88 * r()) * len, foot = L * (0.2 + 0.24 * r()), a = Math.acos(Math.min(0.99, foot / L)), X = A[0] + ((B[0] - A[0]) * u) / len, Y = A[1] + ((B[1] - A[1]) * u) / len, st = o.stop ?? -0.012; let P = scrap(r, w, L, 0.2, 2)
    for (let c = 0.02; c < 0.4; c += 0.03) { const hi = Math.max(...P.map((p) => p[1])), Q = half(P, 0, 1, hi - c * L * 0.4), y = Math.max(...Q.map((p) => p[1])) - 1e-6, e = Q.filter((p) => p[1] > y).map((p) => p[0]); P = Q; if (Math.max(...e) - Math.min(...e) > 0.45 * w) break }
    const lx = Math.cos(along), lz = -Math.sin(along), px = X + ox * (foot * 0.5 + st), pz = Y + oz * (foot * 0.5 + st), ex = (Math.abs(lx) * w) / 2 + Math.abs(ox) * foot * 0.5, ez = (Math.abs(lz) * w) / 2 + Math.abs(oz) * foot * 0.5, free = [-0.45, 0, 0.45].every((v) => lie.at(X + ox * (foot + st) + lx * v * w, Y + oz * (foot + st) + lz * v * w) < 0.05 && lie.at(px + lx * v * w, pz + lz * v * w) < 0.12); if (!free || lie.off(px, pz) < lie.tread || o.clear?.some(([x0, z0, x1, z1]) => px + ex > x0 && px - ex < x1 && pz + ez > z0 && pz - ez < z1)) continue
    // local x runs along the wall, local z down the slab and out into the room, y is its face
    const X3 = new THREE.Vector3(lx, 0, lz).normalize(), D = new THREE.Vector3(ox * Math.cos(a), -Math.sin(a), oz * Math.cos(a)), up = new THREE.Vector3().crossVectors(D, X3).normalize(); if (up.y < 0) { up.negate(); X3.negate() } const lo = Math.max(...P.map((p) => p[1])), hi = -Math.min(...P.map((p) => p[1])), y0 = 0.002 + Math.max(0, lie.at(X + ox * foot, Y + oz * foot))
    const M = new THREE.Matrix4().makeBasis(X3, up, D.clone()).setPosition(X + ox * (st + 0.008 + hi * Math.cos(a)), y0 + lo * Math.sin(a) + 0.007, Y + oz * (st + 0.008 + hi * Math.cos(a))), C = skin(), id = Math.floor(r() * 1e6), f = -hi + (hi + lo) * (0.35 + 0.3 * r()), sag = r() < 0.6 ? L * (0.02 + 0.045 * r()) : 0, F = half(P, 0, 1, f, 2), H = half(P, 0, -1, -f, 2)
    const plate = (Q: Bit[], turn: number) => { const m = sag ? M.clone().multiply(new THREE.Matrix4().makeTranslation(0, -sag, f)).multiply(new THREE.Matrix4().makeRotationX(turn)).multiply(new THREE.Matrix4().makeTranslation(0, 0, -f)) : M; marks(S, m, r, piece(S, m, r, ragged(r, Q, 0.016, id), T, C), T, C, C.top !== b0(C)) }
    if (sag && F.length > 2 && H.length > 2) { plate(F, sag / (hi + f)); plate(H, -sag / (lo - f)) } else plate(P, 0)
    lie.keep([px - w / 2, pz - foot / 2 - 0.02, px + w / 2, pz + foot / 2 + 0.01], 8, along); for (const v of [-0.4, 0, 0.4]) seen.push([X + ox * (foot + 0.02) + lx * v * w, Y + oz * (foot + 0.02) + lz * v * w, w * 0.45]); lie.soil(X + ox * foot, Y + oz * foot, 0.12, 0.5, w * 0.6, along + Math.PI / 2); break
  }
  // some of the small stuff came down first and props up what fell on it
  const bits = (n: number) => { for (let i = 0; i < n; i++) { const w = 0.08 + 0.22 * r() ** 1.4; board(w, w * (0.4 + 0.65 * r()), 0.8, 0.013, w > 0.24 ? 0.3 : 0) } }, first = Math.round((o.pieces ?? 0) * 0.55), most = o.most ?? 1.17
  bits(first); for (let i = 0; i < (o.slabs ?? 0); i++) { const w = Math.min(most, 0.36 + (most - 0.36) * r() ** 1.35); board(w, Math.min(w, 0.22 + 0.5 * r()), 0.9, 0.017, 0.5) } bits((o.pieces ?? 0) - first)
  if (o.wall) for (let i = 0; i < 6; i++) lie.soil(A[0] + ((B[0] - A[0]) * (i + r())) / 6 + ox * reach * 0.2, A[1] + ((B[1] - A[1]) * (i + r())) / 6 + oz * reach * 0.2, len * 0.14, 0.12 + 0.3 * Math.min(1, ((o.slabs ?? 0) + (o.tile?.clumps ?? 0) * 0.5) / 10), reach * 0.5, along); else if (o.at) lie.soil(o.at[0], o.at[1], (o.r?.[0] ?? 0.4) * 0.9, 0.7, (o.r?.[1] ?? 0.4) * 0.9, o.turn ?? 0)

  const spill = (far: number): V2 => { if (!seen.length || r() < 0.45) return spot(far); const [x, z, w] = seen[Math.floor(r() * seen.length)], a = r() * 6.283, d = w * (0.25 + 0.55 * r()) + 0.05 * r(); return [x + Math.cos(a) * d, z + Math.sin(a) * d] }, trod = (x: number, z: number) => lie.off(x, z) < lie.tread * (0.8 + 0.5 * r())
  if (o.tile) { // tile: plates still held by their mortar with cracks through them, half of them back up, then loose shards and lumps of the bed
    const { glaze, bed = '#8d8577', board: wall = false, size: u = 0.0508 } = o.tile, tB = wall ? T : 0.0055, tT = 0.0068, t = tB + tT, clay = ['#bda588', '#b0957a', '#c9b9a2'], over = new THREE.Matrix4().makeRotationX(Math.PI), tone = () => 0.86 + 0.16 * r(), e = u / 2 - 0.0011, dim = (c: string, k = 1) => new THREE.Color(c).multiplyScalar(k).lerp(new THREE.Color('#aaa192'), 0.08 + 0.55 * r() ** 1.6).getStyle() // some dustier than others
    /** What is left of one square */
    const bit = (n: number): Bit[] => { let P: Bit[] = [[-e, -e, 0], [e, -e, 0], [e, e, 0], [-e, e, 0]]; for (let k = 0; k < n; k++) { const a = r() * 6.283, Q = half(P, Math.cos(a), Math.sin(a), gauss() * e * 0.8); if (Q.length > 2 && area(Q) > 4e-5) P = Q } const [mx, mz] = middle(P); return shift(P, -mx, -mz) }
    const loose = (n: number) => { for (let i = 0; i < n; i++) {
      const [x, z] = spill(0.8), k = r(), P = bit(k < 0.22 ? 0 : k < 0.52 ? 1 : k < 0.8 ? 2 : 4); if (trod(x, z) && r() < 0.8) continue
      const M = lie.rest(P, x, z, r() * 6.283, tT, 1.1), up = r() < 0.5, g = dim(glaze, tone()), mud = r() < 0.7, back = dim(mud ? bed : clay[2]); if (!M) continue; piece(Z, M, r, clean(r, P), tT, up ? { top: g, core: clay[i % 3], under: bed } : { top: back, core: clay[i % 3], under: g }, 0); if (!up && mud) ridges(S, M, r, P, tT / 2, 1, back)
    } }
    loose(Math.round(o.tile.shards * 0.3))
    const plates = (m: number, big = false) => { for (let i = 0; i < m; i++) for (let k = 0; k < 6; k++) {
      const w = Math.min(o.most ?? 1, big ? 0.2 + 0.2 * r() : 0.075 + 0.23 * r() ** 1.9), P = scrap(r, w, w * (0.45 + 0.6 * r()), 0.05), [x, z] = spot(0.75), up = r() < 0.5; if (lie.off(x, z) < lie.tread + w * 0.3) continue
      const M = lie.rest(up ? P : P.map((p): Bit => [p[0], -p[1], p[2]]), x, z, r() * 6.283, t); if (!M) continue; if (!up) M.multiply(over)
      const B = M.clone().multiply(new THREE.Matrix4().makeTranslation(0, (tB - t) / 2, 0)), rear = dim(bed); piece(S, B, r, ragged(r, P, 0.012), tB, { top: bed, core: wall ? core : bed, under: wall ? back : rear }, wall ? 1 : 0.4); if (!wall && !up) ridges(S, B, r, P, -tB / 2, -1, rear)
      const cracks = Array.from({ length: 1 + Math.floor(r() * 3) }, () => { const a = r() * 6.283; return [Math.cos(a), Math.sin(a), gauss() * w * 0.3] }), gx = r() * u, gz = r() * u
      for (let a = Math.floor(-w / u) - 1; a <= w / u + 1; a++) for (let b = Math.floor(-w / u) - 1; b <= w / u + 1; b++) {
        const cx = a * u + gx, cz = b * u + gz; let Q: Bit[][] = [half(half(half(half(P, 1, 0, cx + e, 0), -1, 0, e - cx, 0), 0, 1, cz + e, 0), 0, -1, e - cz, 0)]; const all = Q[0].length > 2 ? area(Q[0]) / (4 * e * e) : 0; if (all < 0.1 || r() < (all < 0.98 ? 0.3 : 0.1)) continue
        for (const [p, q, c] of cracks) Q = Q.flatMap((g) => [half(g, p, q, c - 0.0004), half(g, -p, -q, -c - 0.0004)]); const body = clay[Math.floor(r() * 3)], f = tone()
        for (const g of Q) if (g.length > 2 && area(g) > 1.2e-5 && r() > 0.05) { const y = t / 2 - tT / 2 - (r() < 0.3 ? 0.0012 * r() : 0); piece(Z, M.clone().multiply(new THREE.Matrix4().makeTranslation(0, y, 0)), r, clean(r, g), tT, { top: dim(glaze, f), core: body, under: bed }, 0) }
      }
      seen.push([x, z, w]); lie.soil(x, z, 0.12, 0.2); break
    } }
    const last = Math.round(o.tile.clumps * 0.18); plates(o.tile.clumps - last); loose(Math.round(o.tile.shards * 0.6)); plates(last, true); loose(Math.round(o.tile.shards * 0.1))
    const lumps: FieldItem[][] = [[], []]; for (let i = 0; i < (o.tile.lumps ?? o.tile.shards * 0.6); i++) { const [x, z] = spill(0.8), y = lie.at(x, z), q = 0.005 + 0.021 * r() ** 2.6; if (y > 5 || y < lie.least || trod(x, z)) continue; lumps[i % 2].push({ p: [x, y + q * 0.3, z], r: [(r() - 0.5) * 0.9, r() * 6.28, (r() - 0.5) * 0.9], s: [q * (0.8 + 0.6 * r()), q * (0.4 + 0.3 * r()), q * (0.7 + 0.5 * r())], color: ['#ffffff', '#ece6dc', '#d3ccc0'][i % 3] }) } lumps.forEach((l, i) => { if (l.length) s.field(crumb(o.seed * 5 + i), s.mats.surface('plaster', { color: bed }), l, {}, G) })
  }
  for (let i = 0; i < (o.chips ?? 0); i++) { // chips, most of them small
    const w = 0.018 + 0.08 * r() ** 2.8, [x, z] = spill(0.9); if (trod(x, z) && r() < 0.6) continue; const P = scrap(r, w, w * (0.5 + 0.5 * r()), 0), M = lie.rest(P, x, z, r() * 6.283, T * (0.55 + 0.45 * r()), 1.1), C = skin(); if (r() < 0.45) C.top = core; if (M) piece(S, M, r, ragged(r, P, 0.02), T * 0.8, C, 0.8)
  }
  // glazed face, mortar and clay must stay apart: a hair short of solid keeps the tracer's even film of dust off them, they have their own
  const bare = (rough: number) => { const m = s.mats.surface('plaster', { vertexColors: true, rough }); if (!o.tile || o.tile.board) return m; const q = s.mats.copy(m); q.transparent = true; q.opacity = 0.996; return q }
  if (S.tris) G.add(s.mesh(S.geo(), bare(1))); if (Z.tris) G.add(s.mesh(Z.geo(), bare(o.tile && !o.tile.board ? 0.34 : 0.5)))
  // crumbs: for every one of half an inch there are dozens of a quarter inch; what is smaller is in the powder
  const many = o.crumbs ?? 0, m = s.mats.surface('plaster', { color: o.dust ?? (o.tile && !o.tile.board ? MORTAR : '#cdc8bd') }), grit = (n: number, a: number, b: number, far: number) => { const L: FieldItem[] = []; for (let i = 0; i < n; i++) { const [x, z] = spill(far), y = lie.at(x, z); if (y > 5 || y < lie.least || Math.abs(lie.at(x + 0.02, z) - lie.at(x - 0.02, z)) + Math.abs(lie.at(x, z + 0.02) - lie.at(x, z - 0.02)) > 0.06) continue; let q = a + (b - a) * r() ** 3.6; if (trod(x, z)) { if (r() < 0.45) continue; q = Math.min(q, 0.004) } L.push({ p: [x, y + q * 0.4, z], r: [r() * 6.28, r() * 6.28, r() * 6.28], s: [q, q * (0.5 + 0.4 * r()), q * (0.6 + 0.4 * r())], color: GRITS[Math.floor(r() * 5)] }) } return L }
  if (many) { for (let v = 0; v < 3; v++) { const L = grit(Math.round(many * 0.16), 0.003, 0.0125 * (o.fine ?? 1), 1.1); if (L.length) s.field(crumb(o.seed * 3 + v), m, L, {}, G) } const L = grit(many * 2.5, 0.001, 0.004, 1.35); if (L.length) s.field(crumb(5, 0), m, L, {}, G).castShadow = false }
  return G
}
/** Grain of the powder, 512 x 512 without a seam: [clouds and lumps, single grains] */
let GRAIN: [Float32Array, Float32Array] | null = null
const grain = () => {
  if (GRAIN) return GRAIN; const n = 512, r = rng(5), layer = (k: number) => { const m = n / k, h = Float32Array.from({ length: m * m }, () => r()), o = new Float32Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = Math.floor(i / k), b = Math.floor(j / k), u = smooth((i % k) / k), v = smooth((j % k) / k), c = (a + 1) % m, d = (b + 1) % m; o[j * n + i] = (h[b * m + a] * (1 - u) + h[b * m + c] * u) * (1 - v) + (h[d * m + a] * (1 - u) + h[d * m + c] * u) * v } return o }
  const [a, b, c, d] = [32, 8, 4, 2].map(layer), e = Float32Array.from({ length: n * n }, () => r()); return (GRAIN = [a.map((v, i) => 0.5 * v + 0.3 * b[i] + 0.2 * c[i]), e.map((v, i) => 0.62 * v + 0.38 * d[i])])
}
export interface PowderOptions {
  seed?: number
  /** Where it is thick; what a thin film of it looks like, mixed with old dirt */
  color?: string; dirt?: string
  /** Height of the drifts, and how much of it is everywhere */
  deep?: number; haze?: number
  /** How far it fills up what is between the pieces: 1 to their edges, 0 leaves it flat */
  fill?: number
  /** How thick it lies round the pieces, 1 as after a whole wall of plaster */
  load?: number
  /** Joints of the tile it settles in: size of a tile and a corner of the grid */
  joint?: [number, number, number]
  /** Strokes of the shovel, from and to */
  drag?: Opening[]
}
/**
 * Powder that settled on the floor and filled up what is between the pieces. It is a sheet with holes, not a cloud: where there is little of it the grains
 * stand apart and the floor shows between them. Trodden thin where people walk, with prints of their boots, scraped off where the shovel went.
 */
export function powder(s: Stage, lie: Lie, o: PowderOptions = {}): THREE.Group {
  const G = new THREE.Group(), { nx, nz, c, h, base: bare, fines, box: [X, Z] } = lie, n = nx * nz, sd = o.seed ?? 1, r = rng(sd * 17 + 3), blur = (a: Float32Array, k: number) => { const b = new Float32Array(n), d = new Float32Array(n), w = 2 * k + 1; for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { let v = 0; for (let q = -k; q <= k; q++) v += a[j * nx + Math.min(nx - 1, Math.max(0, i + q))]; b[j * nx + i] = v / w } for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { let v = 0; for (let q = -k; q <= k; q++) v += b[Math.min(nz - 1, Math.max(0, j + q)) * nx + i]; d[j * nx + i] = v / w } return d }
  const low = blur(h.map((v, i) => (v > 7 ? 0 : v - bare[i])), 4), near = blur(h.map((v, i) => (v > 7 || v - bare[i] > 0.008 ? 1 : 0)), 2), [f1, f2] = lie.drift(sd), haze = o.haze ?? 0.25, deep = o.deep ?? 0.009, much = o.load ?? 1, T = new Float32Array(n), y = new Float32Array(n)
  // how much there is: next to what fell, along the walls and round everything that stands there; little where people walk
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i, d = lie.path.length ? lie.off(X + i * c, Z + j * c) / lie.tread : 9, walk = Math.min(1, Math.max(0.22, d * 0.8 - 0.25)), wall = Math.exp(-(Math.min(i, j, nx - 1 - i, nz - 1 - j) * c) / 0.05), a = walk * (much * fines[k] * (0.25 + 1.15 * f1[k]) + 0.4 * near[k] * Math.min(1, 0.35 + fines[k]) + 0.3 * wall) + haze * (0.35 + 1.1 * f1[k]) - 0.16 * f2[k]; T[k] = a; y[k] = Math.max(0, Math.min(1, a * 1.7 - 0.35)) * Math.min(0.045, low[k] * 0.62) * (o.fill ?? 1) + Math.max(0, Math.min(1, a) - 0.4) * deep * (0.35 + 1.3 * r()) }
  // close up, one texel is an eighth of an inch
  const K = 4, W = (nx - 1) * K, H = (nz - 1) * K, e = c / K, [cloud, sand] = grain(), A = new Float32Array(W * H), px = new Uint8Array(W * H * 4)
  for (let j = 0; j < H; j++) { const q = (j + 0.5) / K, b = Math.floor(q), v = q - b, z = Z + q * c; for (let i = 0; i < W; i++) { const p = (i + 0.5) / K, a = Math.floor(p), u = p - a, k = b * nx + a, g = ((j & 511) << 9) + (i & 511); let t = (T[k] * (1 - u) + T[k + 1] * u) * (1 - v) + (T[k + nx] * (1 - u) + T[k + nx + 1] * u) * v; if (o.joint && bare[k] > 0) { const [l, x0, z0] = o.joint, m = (((X + p * c - x0) % l) + l) % l, w = (((z - z0) % l) + l) % l; if (Math.min(m, l - m, w, l - w) < e * 0.75) t += 0.12 + 0.35 * Math.max(0, t) } A[j * W + i] = t * 1.15 + (cloud[g] - 0.5) * 0.7 + (sand[g] - 0.5) * 0.62 } }
  /** Changes it in a strip that starts at x, z and runs along `a`: f gets the distance along and across */
  const strip = (x: number, z: number, a: number, l: number, w: number, f: (u: number, v: number, was: number) => number) => { const C = Math.cos(a), S = Math.sin(a), R = Math.hypot(l, w), i0 = Math.max(0, Math.floor((x - R - X) / e)), i1 = Math.min(W - 1, Math.ceil((x + R - X) / e)), j0 = Math.max(0, Math.floor((z - R - Z) / e)), j1 = Math.min(H - 1, Math.ceil((z + R - Z) / e)); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const u0 = X + (i + 0.5) * e - x, v0 = Z + (j + 0.5) * e - z, u = u0 * C + v0 * S, v = v0 * C - u0 * S; if (u > -0.05 && u < l + 0.06 && Math.abs(v) < w * 0.75) A[j * W + i] = f(u, v, A[j * W + i]) } }
  // a scrape: bare in lines, what it pushed lies along its sides and at its end
  const scrape = (x: number, z: number, a: number, l: number, w: number, hard: number) => { const id = Math.floor(r() * 400), bow = (r() - 0.5) * 0.5; strip(x, z, a, l, w, (u, v0, was) => { const v = v0 - bow * u * u, k = Math.abs(v) / (w / 2), g = sand[((id + Math.floor(v / e + 256)) & 511) * 512 + (id & 511)], end = Math.exp(-(((u - l) / 0.018) ** 2)); if (k > 1) return was + (k < 1.16 && u > 0 && u < l ? 0.16 * hard : 0); return was + (u < l ? -hard * Math.min(1, Math.max(0, u * 14)) * Math.min(1, (1 - k) * 9) * (0.4 + 0.9 * g) : 0) + 0.4 * hard * end }) }
  for (const [x0, z0, x1, z1] of o.drag ?? []) scrape(x0, z0, Math.atan2(z1 - z0, x1 - x0), Math.hypot(x1 - x0, z1 - z0), 0.22, 0.75)
  // boots: some prints still sharp, most of them trodden over, now and then a skid
  let step = 0; for (let i = 0; i < lie.path.length - 1; i++) { const [a, b] = [lie.path[i], lie.path[i + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), dir = Math.atan2(b[1] - a[1], b[0] - a[0]); for (let d = 0.12 * r(); d < l; d += 0.17 + 0.14 * r(), step++) {
    const side = step % 2 ? 1 : -1, off = side * (0.06 + 0.07 * r()) + (r() - 0.5) * 0.1, x = a[0] + Math.cos(dir) * d - Math.sin(dir) * off, z = a[1] + Math.sin(dir) * d + Math.cos(dir) * off, way = dir + (r() < 0.35 ? Math.PI : 0) + side * (0.1 + 0.25 * r()), deepest = 0.25 + 0.6 * r()
    if (r() < 0.16) { scrape(x, z, way + (r() - 0.5), 0.1 + 0.14 * r(), 0.08, 0.5); continue }
    strip(x - 0.145 * Math.cos(way), z - 0.145 * Math.sin(way), way, 0.29, 0.13, (u0, v, was) => { const u = u0 - 0.145, heel = u < -0.07, w = heel ? 0.034 * Math.sqrt(Math.max(0, 1 - ((u + 0.1) / 0.05) ** 4)) : u < -0.045 ? 0 : 0.047 * Math.sqrt(Math.max(0, 1 - Math.max(0, (u - 0.05) / 0.1) ** 2.4)) * (0.72 + 0.28 * Math.min(1, (u + 0.05) / 0.07)); if (Math.abs(v) > w) return was; const lug = ((u + 0.3 + Math.abs(v) * 0.35) / 0.0165) % 1 < 0.6 && Math.abs(Math.abs(v) - w * 0.42) > 0.0035; return lug ? was - deepest * 0.62 : was + 0.14 * deepest })
  } }
  const white = new THREE.Color(o.color ?? '#cbc6bb').convertLinearToSRGB().toArray(), dirt = new THREE.Color(o.dirt ?? '#a29a8b').convertLinearToSRGB().toArray(); for (let k = 0; k < W * H; k++) { const a = A[k], g = (((Math.floor(k / W) + 97) & 511) << 9) + ((k + 31) & 511), t = Math.min(1, Math.max(0, (a - 0.42) * 1.15)), m = 0.84 + 0.2 * sand[g]; for (let q = 0; q < 3; q++) px[k * 4 + q] = Math.min(255, 255 * m * (dirt[q] + (white[q] - dirt[q]) * t)); px[k * 4 + 3] = a > 0.42 ? 255 : 0 }
  // the sheet: fine where it climbs, coarse where it lies flat
  const pos: number[] = [], uv: number[] = [], idx: number[] = [], no = new Int32Array(n).fill(-1), put = (i: number, j: number) => { const k = j * nx + i; if (no[k] < 0) { no[k] = pos.length / 3; pos.push(X + i * c, bare[k] + 0.0008 + y[k], Z + j * c); uv.push(i / (nx - 1), j / (nz - 1)) } idx.push(no[k]) }
  const face = (i: number, j: number, m: number) => { put(i, j); put(i, j + m); put(i + m, j + m); put(i, j); put(i + m, j + m); put(i + m, j) }, M = 4
  for (let j = 0; j < nz - 1; j += M) for (let i = 0; i < nx - 1; i += M) { let flat0 = i + M < nx && j + M < nz, some = false; for (let b = j; b <= Math.min(nz - 1, j + M); b++) for (let a = i; a <= Math.min(nx - 1, i + M); a++) { const k = b * nx + a; if (h[k] > 8.5 || y[k] > 0.0002 || bare[k] !== bare[j * nx + i]) flat0 = false; if (T[k] > -0.08) some = true } if (!some) continue; if (flat0) face(i, j, M); else for (let b = j; b < Math.min(nz - 1, j + M); b++) for (let a = i; a < Math.min(nx - 1, i + M); a++) { const k = b * nx + a; if (![k, k + 1, k + nx, k + nx + 1].some((q) => h[q] > 8.5)) face(a, b, 1) } }
  if (!idx.length) return G
  const g = new THREE.BufferGeometry(), map = new THREE.DataTexture(px, W, H); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); map.colorSpace = THREE.SRGBColorSpace; map.magFilter = THREE.LinearFilter; map.minFilter = THREE.LinearMipmapLinearFilter; map.generateMipmaps = true; map.anisotropy = 4; map.needsUpdate = true
  const m = s.mats.adopt(new THREE.MeshStandardMaterial({ map, alphaTest: 0.5, roughness: 1, metalness: 0 })); m.name = 'powder'; const mesh = s.mesh(g, m); mesh.castShadow = false; G.add(mesh)
  // crumbs that lie on the drifts
  const L: FieldItem[] = []; for (let i = 0; i < n * 0.05; i++) { const k = Math.floor(r() * n), a = T[k]; if (a < 0.35 || h[k] > 7 || r() > a - 0.3 || h[k] - bare[k] > y[k] + 0.004) continue; const q = 0.0018 + 0.0085 * r() ** 4; L.push({ p: [X + ((k % nx) + r() - 0.5) * c, bare[k] + y[k] + q * 0.3, Z + (Math.floor(k / nx) + r() - 0.5) * c], r: [r() * 6, r() * 6, r() * 6], s: [q, q * (0.5 + 0.4 * r()), q * (0.6 + 0.4 * r())], color: GRITS[Math.floor(r() * 5)] }) }
  if (L.length) s.field(crumb(sd * 11 + 7, 0), s.mats.surface('plaster', { color: o.color ?? '#cbc6bb' }), L, {}, G)
  return G
}
/**
 * What stays on top of old joists when the floor has been torn off them: a band the plywood kept clean, strips of old glue with splinters in it, nails snapped or bent over,
 * nicks where the saw went too deep. `xs`: middle of each joist, `y`: its top.
 */
export function joistTops(s: Stage, xs: number[], z0: number, z1: number, y: number, o: { seed?: number; w?: number; nicks?: number[]; free?: (x: number, z: number) => boolean } = {}): THREE.Group {
  const G = new THREE.Group(), r = rng((o.seed ?? 1) * 71 + 13), w = o.w ?? 0.038, S = new Soup(), nails: Geo[] = [], stubs: Geo[] = [], glue: Geo[] = [], ok = o.free ?? (() => true), tones = ['#c3a47c', '#a98a62', '#8d7050', '#d0b48c']
  for (const x of xs) {
    // a darker strip, its edges uneven: grime that came through the joint, water, glue that soaked in
    for (let z = z0 + 0.02; z < z1 - 0.05;) { const l = 0.09 + 0.5 * r() ** 2, e = Math.min(z1, z + l), n = 5 + Math.ceil((e - z) / 0.03), a = (0.35 + 0.6 * r()) * w * 0.5, L: Bit[] = [], R: Bit[] = []; for (let i = 0; i <= n; i++) { const u = z + ((e - z) * i) / n, k = Math.min(1, Math.min(i, n - i) / 1.5) * a; L.push([x - k * (0.7 + 0.5 * r()), u, 1]); R.push([x + k * (0.7 + 0.5 * r()), u, 1]) } if (r() < 0.55 && ok(x, z)) S.cap(null, ['#5b4631', '#6d563c', '#4c3a29'][Math.floor(r() * 3)], [...L, ...R.reverse()], y + 0.0004, true); z = e + 0.02 + 0.2 * r() }
    for (let z = z0 + 0.04 + 0.1 * r(); z < z1 - 0.08;) { // beads of subfloor glue, here and there with the bottom ply still on it
      const l = 0.05 + 0.24 * r() ** 1.4, e = Math.min(z1 - 0.02, z + l), n = Math.max(3, Math.ceil((e - z) / 0.022)), off = (r() - 0.5) * 0.014
      if (ok(x, z) && ok(x, e)) { glue.push(tube(Array.from({ length: n + 1 }, (_, i): V3 => [x + off + (r() - 0.5) * 0.006, y + 0.0004 + 0.0018 * r(), z + ((e - z) * i) / n]), 0.0025 + 0.0022 * r(), { radial: 6 })); if (r() < 0.6) { const c = z + (e - z) * r(), b = 0.03 + 0.12 * r(), P = scrap(r, 0.012 + 0.02 * r(), b, 0.05), M = new THREE.Matrix4().makeRotationZ((r() - 0.5) * 0.16).setPosition(x + off, y + 0.0045, Math.min(z1 - b / 2, Math.max(z0 + b / 2, c))); piece(S, M, r, ragged(r, P, 0.007), 0.0024, { top: tones[Math.floor(r() * 4)], core: tones[0], under: tones[2] }, 0.2) } } z = e + 0.03 + 0.16 * r()
    }
    for (let z = z0 + 0.03 + 0.08 * r(); z < z1 - 0.02; z += 0.11 + 0.11 * r()) { // a nail every six inches or so
      const u = x + (r() - 0.5) * 0.02, k = r(); if (!ok(u, z)) continue; const a = r() * 6.283, c = Math.cos(a), q = Math.sin(a)
      if (k < 0.34) stubs.push(at(cyl(0.0017, 0.0017, 0.003 + 0.005 * r(), 8), u, y + 0.002, z, (r() - 0.5) * 0.5, 0, (r() - 0.5) * 0.5))
      else if (k < 0.75) { const l = 0.014 + 0.018 * r(), lean = 0.004 + 0.02 * r(); nails.push(tube([[u, y - 0.002, z], [u + c * lean * 0.2, y + l * 0.45, z + q * lean * 0.2], [u + c * lean, y + l * 0.95, z + q * lean], [u + c * lean * 1.6, y + l * (r() < 0.4 ? 0.7 : 1.2), z + q * lean * 1.6]], 0.0016, { radial: 7 }), at(cyl(0.0036, 0.0036, 0.0012, 9), u + c * lean * 1.65, y + l * 0.95, z + q * lean * 1.65, q * 1.1, 0, -c * 1.1)) }
      else S.cap(null, '#241a11', Array.from({ length: 8 }, (_, i): Bit => [u + Math.cos(i * 0.785) * (0.0024 + 0.002 * r()), z + Math.sin(i * 0.785) * (0.0024 + 0.003 * r()), 1]), y + 0.0008, true)
    }
    for (const z of o.nicks ?? []) if (z > z0 && z < z1 && ok(x, z)) for (let i = 0; i < 1 + r() * 2; i++) { const q = z + (r() - 0.5) * 0.012, a = 0.0012 + 0.0006 * r(), e = w / 2 * (0.5 + 0.5 * r()); S.cap(null, '#1d150e', [[x - w / 2, q - a, 1], [x + e, q - a + 0.001, 1], [x + e, q + a + 0.001, 1], [x - w / 2, q + a, 1]], y + 0.0009, true) }
  }
  if (S.tris) G.add(s.mesh(S.geo(), s.mats.surface('plaster', { vertexColors: true, rough: 0.9 }))); if (glue.length) G.add(s.mesh(merge(glue), s.mats.plain({ color: '#8d7850', rough: 0.6 })))
  if (nails.length) G.add(s.mesh(merge([...nails, ...stubs]), s.mats.plain({ color: '#6b5a4c', rough: 0.6, metal: 0.55 }))); return G
}
/** Sawdust thrown out along the cuts of a saw: x0, z0, x1, z1 each. Nothing of it lies where the floor is open. */
export function sawdust(s: Stage, cuts: Opening[], open: Opening[], o: { seed?: number; y?: number; color?: string } = {}): THREE.Group {
  const G = new THREE.Group(), r = rng((o.seed ?? 1) * 23), pad = 0.45, lie = new Lie([Math.min(...cuts.flatMap((c) => [c[0], c[2]])) - pad, Math.min(...cuts.flatMap((c) => [c[1], c[3]])) - pad, Math.max(...cuts.flatMap((c) => [c[0], c[2]])) + pad, Math.max(...cuts.flatMap((c) => [c[1], c[3]])) + pad], 0.012).ground(() => o.y ?? 0), bits: FieldItem[] = []; open.forEach((q) => lie.keep(q))
  for (const [x0, z0, x1, z1] of cuts) { const l = Math.hypot(x1 - x0, z1 - z0), t = -Math.atan2(z1 - z0, x1 - x0); for (let d = 0; d < l; d += 0.07 + 0.06 * r()) { const w = 0.028 + 0.075 * r() ** 2, v = (r() - 0.5) * 0.05; lie.soil(x0 + ((x1 - x0) * d) / l - ((z1 - z0) / l) * v, z0 + ((z1 - z0) * d) / l + ((x1 - x0) / l) * v, 0.06 + 0.05 * r(), 0.8 + 0.8 * r(), w, t) } for (let i = 0; i < l * 260; i++) { const d = r() * l, v = (r() + r() + r() - 1.5) * 0.2, x = x0 + ((x1 - x0) * d) / l - ((z1 - z0) / l) * v, z = z0 + ((z1 - z0) * d) / l + ((x1 - x0) / l) * v; if (lie.at(x, z) > 5) continue; const q = 0.0006 + 0.0016 * r() ** 2; bits.push({ p: [x, (o.y ?? 0) + q * 0.4, z], r: [r() * 6, r() * 6, 0], s: [q * (1 + 2 * r()), q * 0.5, q], color: r() < 0.3 ? '#d8c39a' : '#ffffff' }) } }
  G.add(powder(s, lie, { seed: (o.seed ?? 1) + 40, color: o.color ?? '#d2b684', dirt: '#b7935c', deep: 0.007, haze: 0 })); s.field(crumb(3, 0), s.mats.surface('plaster', { color: o.color ?? '#d2b684' }), bits, {}, G).castShadow = false; return G
}
export interface WreckOptions {
  seed: number; at: V2; r: V2; turn?: number
  /** Doors and drawer fronts, lying flat with the face up: width, depth, shape */
  doors?: [number, number, Geo][]
  /** Broken cabinet sides and shelves, loose face frames (width, height), open drawer boxes */
  panels?: number; frames?: V2[]; drawers?: V2[]; strips?: number
  /** Whole wall cabinets on their back, doors off: width, height, depth */
  boxes?: V3[]
  wood: LitMaterial; skin?: string
}
/** What is left of old cabinets once they are off the wall: chipboard sides with pale crumbling edges, frames racked out of square, doors, drawers */
export function wreck(s: Stage, lie: Lie, o: WreckOptions): THREE.Group {
  const G = new THREE.Group(), r = rng(o.seed * 97 + 5), S = new Soup(), gauss = () => (r() + r() + r() - 1.5) * 1.15, c = Math.cos(o.turn ?? 0), q = Math.sin(o.turn ?? 0), spot = (): V2 => { const a = gauss() * o.r[0], b = gauss() * o.r[1]; return [o.at[0] + a * c + b * q, o.at[1] - a * q + b * c] }, board = (w: number, d: number): Bit[] => [[-w / 2, -d / 2, 0], [w / 2, -d / 2, 0], [w / 2, d / 2, 0], [-w / 2, d / 2, 0]]
  const lay = (P: Bit[], t: number, f: (M: THREE.Matrix4) => void, yaw = () => (o.turn ?? 0) + gauss() * 1.5) => { for (let i = 0; i < 14; i++) { const [x, z] = spot(), M = lie.rest(P, x, z, yaw(), t, 0.7); if (M) { f(M); return } } }, put = (g: Geo, m: LitMaterial) => (M: THREE.Matrix4) => { const e = s.mesh(g, m); e.applyMatrix4(M); G.add(e) }
  const skin = o.skin ?? '#b9824a', chip = '#d9c49b', pale = '#ddd3c0'
  for (const [w, h, d] of o.boxes ?? []) lay(board(w, h), d, (M) => { // the shelf has dropped at one end, the face frame is still on
    const t = 0.0135, wall = s.mats.surface('plaster', { color: '#cdbd9f', rough: 0.8 }), g = new THREE.Group(), y = -d / 2, b = (a: number, e: number, k: number, x: number, u: number, z: number, rz = 0) => at(box(a, e, k, { bevel: 0.0008, grain: a > k ? 'x' : 'z' }), x, u, z, 0, 0, rz)
    g.add(s.mesh(merge([b(t, d - 0.019, h, -(w - t) / 2, -0.0095, 0), b(t, d - 0.019, h, (w - t) / 2, -0.0095, 0), b(w - 2 * t, d - 0.019, t, 0, -0.0095, -(h - t) / 2), b(w - 2 * t, d - 0.019, t, 0, -0.0095, (h - t) / 2), b(w - 2 * t, 0.004, h - 2 * t, 0, y + 0.004, 0), at(box(w - 2.6 * t, d * 0.82, t, { bevel: 0.0008, grain: 'x' }), 0, -0.02, h * 0.06, 0, 0.09)]), wall), s.mesh(merge([b(0.045, 0.019, h, -(w - 0.045) / 2, d / 2 - 0.0095, 0), b(0.045, 0.019, h, (w - 0.045) / 2, d / 2 - 0.0095, 0), b(w - 0.09, 0.019, 0.045, 0, d / 2 - 0.0095, -(h - 0.045) / 2), b(w - 0.09, 0.019, 0.045, 0, d / 2 - 0.0095, (h - 0.045) / 2)]), o.wood)); g.applyMatrix4(M); G.add(g) }, () => (o.turn ?? 0) + gauss() * 0.6)
  for (const [w, h] of o.frames ?? []) { const st = 0.04, t = 0.019, k = 0.02 + 0.05 * r(), rail = (x: number, z: number, l: number, along: boolean) => at(box(along ? l : st, t, along ? st : l, { bevel: 0.0015, grain: along ? 'x' : 'z', uv: [r(), r()] }), x + z * k, 0, z); lay(board(w, h), t, put(merge([rail(-(w - st) / 2, 0, h, false), rail((w - st) / 2, 0, h, false), rail(0, -(h - st) / 2, w - 2 * st, true), rail(0, (h - st) / 2, w - 2 * st, true), ...(h > 0.7 ? [rail(0, -h / 2 + 0.2, w - 2 * st, true)] : [])]), o.wood)) }
  for (let i = 0; i < (o.panels ?? 0); i++) { // sides, shelves and backs; most of them split
    const back = i % 4 === 3, t = back ? 0.004 : 0.0135, w = back ? 0.35 + 0.35 * r() : 0.3 + 0.45 * r(), d = back ? 0.3 + 0.3 * r() : 0.24 + 0.1 * r(); let P = board(w, d); for (let k = 0; k < (r() < 0.75 ? 1 : 2); k++) { const a = gauss() * 0.9 + (r() < 0.8 ? 0 : 1.57) + (r() < 0.5 ? Math.PI : 0), Q = half(P, Math.cos(a), Math.sin(a), w * (0.08 + 0.3 * r())); if (area(Q) > 0.02) P = Q } const [x, z] = middle(P); P = shift(P, -x, -z)
    const up = r() < 0.5, C: Skin = up ? { top: skin, core: back ? '#9c8465' : chip, under: pale } : { top: pale, core: back ? '#9c8465' : chip, under: skin }; lay(P, t, (M) => piece(S, M, r, ragged(r, P, 0.012), t, C, back ? 0 : 0.7))
  }
  for (const [w, d] of o.drawers ?? []) { const h = 0.1, t = 0.012, u = (x: number, z: number, a: number, b: number) => at(box(a, h, b, { bevel: 0.001, grain: a > b ? 'x' : 'z' }), x, 0, z); lay(board(w, d), h, (M) => { const g = new THREE.Group(); g.add(s.mesh(merge([u(-w / 2 + t / 2, 0, t, d), u(w / 2 - t / 2, 0, t, d), u(0, -d / 2 + t / 2, w - 2 * t, t)]), s.mats.surface('plaster', { color: '#d9c7a3', rough: 0.8 })), s.mesh(at(box(w - t, 0.004, d - t, { bevel: 0 }), 0, -h / 2 + 0.012, 0), s.mats.surface('plaster', { color: '#cbb48b', rough: 0.8 })), s.mesh(at(box(w + 0.03, 0.14, 0.019, { bevel: 0.004, grain: 'x' }), 0, 0.02, d / 2 + 0.004), o.wood)); g.applyMatrix4(M); G.add(g) }) }
  for (const [w, d, g] of o.doors ?? []) lay(board(w, d), 0.02, (M) => put(r() < 0.35 ? g.clone().rotateZ(Math.PI) : g, o.wood)(M))
  for (let i = 0; i < (o.strips ?? 0); i++) { const l = 0.35 + 0.6 * r(), t = i % 2 ? 0.019 : 0.008, w = i % 2 ? 0.04 : 0.028; lay(board(l, w), t, put(splinter(l, t, w, o.seed + i * 3), o.wood)) }
  if (S.tris) G.add(s.mesh(S.geo(), s.mats.surface('plaster', { vertexColors: true, rough: 0.8 }))); return G
}
export interface LoadOptions { seed: number; /** half-lengths of the opening of the can or barrow, and how far below its rim the rubble starts */ r: V2; deep?: number; slabs?: number; pieces?: number; chips?: number; crumbs?: number; most?: number; peak?: number; faces?: string[]; tile?: FallOptions['tile']; round?: boolean; upright?: number }
/** Rubble in a can or barrow, y = 0 at the rim: bits fill it up, bigger pieces stand in it, lean on the rim or lie across the top. */
export function load(s: Stage, o: LoadOptions): THREE.Group {
  const G = new THREE.Group(), r = rng(o.seed * 61 + 9), [rx, rz] = o.r, lie = new Lie([-rx - 0.5, -rz - 0.5, rx + 0.5, rz + 0.5], 0.0125), deep = o.deep ?? 0.1, k = o.round === false ? 5 : 2, S = new Soup(), T = 0.0127, faces = o.faces ?? ['#d5c8a4', '#cbc5b7'], lump = field2(o.seed + 4)
  lie.least = -0.4; lie.most = o.peak ?? 0.1; for (let j = 0; j < lie.nz; j++) for (let i = 0; i < lie.nx; i++) { const x = lie.box[0] + i * lie.c, z = lie.box[1] + j * lie.c, d = Math.abs(x / rx) ** k + Math.abs(z / rz) ** k; lie.h[j * lie.nx + i] = d > 1.14 ? -1 : d > 0.93 ? 0 : -deep * (0.55 + 0.6 * lump(x * 9 + 9, z * 9 + 9)) }
  /** What fills it up from the bottom and between the pieces: fines, up to just under what lies on top */
  const fines = () => {
    const bed = new THREE.PlaneGeometry(rx * 2, rz * 2, 44, 44).rotateX(-Math.PI / 2), p = bed.attributes.position as THREE.BufferAttribute, col = new Float32Array(p.count * 3), C = new THREE.Color(), own = new THREE.Color(o.tile && !o.tile.board ? MORTAR : '#b9b2a5'), L: FieldItem[] = [], ground = (x: number, z: number) => -deep * (0.55 + 0.6 * lump(x * 9 + 9, z * 9 + 9))
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i) / rx, z = p.getZ(i) / rz; const m = Math.max(Math.abs(x), Math.abs(z)), l = (Math.abs(x) ** k + Math.abs(z) ** k) ** (1 / k) || 1; x *= (m / l) * 0.985 * rx; z *= (m / l) * 0.985 * rz; let v = 0, q = 0; for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) { const h = lie.at(x + a * lie.c, z + b * lie.c); if (h > -0.9 && h < 3) { v += h; q++ } }
      const y = Math.max(ground(x, z), q ? Math.min(0.05, v / q) - 0.016 : -1) - 0.003 - 0.006 * r(); p.setXYZ(i, x, m > 0.98 ? Math.min(y, -0.012) : y, z); C.copy(own).multiplyScalar(0.78 + 0.3 * r()).toArray(col, i * 3); if (r() < 0.35 && m < 0.95) { const e = 0.002 + 0.009 * r() ** 3; L.push({ p: [x, y + e * 0.3, z], r: [r() * 6, r() * 6, r() * 6], s: [e, e * 0.7, e * 0.8], color: GRITS[Math.floor(r() * 5)] }) }
    }
    bed.computeVertexNormals(); bed.setAttribute('color', new THREE.BufferAttribute(col, 3)); G.add(s.mesh(metricUV(bed), s.mats.surface('plaster', { vertexColors: true }))); if (L.length) s.field(crumb(o.seed + 2), s.mats.surface('plaster', { color: own.getStyle() }), L, {}, G)
  }
  for (let i = 0, n = o.upright ?? 0, a0 = r() * 6.28; i < n; i++) { // long pieces standing in it, their backs against the rim
    const a = a0 + (i / n) * 3.6 + r() * 0.5, l = 0.42 + 0.34 * r(), w = 0.15 + 0.16 * r(), P = scrap(r, w, l, 0.35), lean = 0.18 + 0.3 * r(), up = l * (0.42 + 0.2 * r()), D = new THREE.Vector3(-Math.cos(a) * Math.sin(lean), -Math.cos(lean), -Math.sin(a) * Math.sin(lean)), X = new THREE.Vector3(-Math.sin(a), (r() - 0.5) * 0.5, Math.cos(a)).normalize(), N = new THREE.Vector3().crossVectors(D, X).normalize(); X.crossVectors(N, D)
    const M = new THREE.Matrix4().makeBasis(X, N, D).setPosition(new THREE.Vector3(Math.cos(a) * (rx - 0.022), 0, Math.sin(a) * (rz - 0.022)).addScaledVector(D, l / 2 - up)), f = faces[Math.floor(r() * faces.length)], b = '#94897a'; piece(S, M, r, ragged(r, P, 0.014), T, r() < 0.5 ? { top: f, core: GYPSUM, under: b } : { top: b, core: GYPSUM, under: f }); lie.keep([Math.cos(a) * rx * 0.86 - 0.05, Math.sin(a) * rz * 0.86 - 0.05, Math.cos(a) * rx * 0.86 + 0.05, Math.sin(a) * rz * 0.86 + 0.05])
  }
  if (S.tris) G.add(s.mesh(S.geo(), s.mats.surface('plaster', { vertexColors: true })))
  G.add(fall(s, lie, { seed: o.seed + 11, at: [0, 0], r: [rx * 0.62, rz * 0.62], turn: r() * 0.4, faces, slabs: o.slabs ?? 2, most: o.most ?? 0.5, pieces: o.pieces ?? 14, chips: o.chips ?? 60, crumbs: o.crumbs ?? 220, fine: 0.45, tile: o.tile })); fines(); return G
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
  if (o.hose) { const l = o.hose, a = (r() < 0.5 ? -1 : 1) * (0.05 + 0.09 * r()), b = 0.02 + r() * 0.05, c = (r() - 0.5) * 0.14; g.add(s.mesh(tube([[0, 0.04, 0.07], [0, 0.07, 0.073], [a * 0.35, 0.1 + 0.03 * r(), 0.09 + b * 0.6], [a * 0.95, 0.07, 0.1 + b], [a * 1.15, 0.07 - l * 0.45, 0.09 + b], [a + c, 0.11 - l, 0.05 + b], [a + c * 1.7, 0.125 - l, 0.03 + b * 1.4]], 0.0055, { radial: 10, seg: 40 }), s.mats.surface('brushed', { color: '#aeb2b4', rough: 1.6, scale: 0.05 }))) }
  return g
}
/** Rag stuffed into an open drain so sewer gas stays out */
export function rag(s: Stage, size = 0.05, color = '#8d9aa6'): THREE.Mesh {
  const g = mergeVertices(new THREE.IcosahedronGeometry(1, 10).deleteAttribute('uv').deleteAttribute('normal')), p = g.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3()
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const a = Math.atan2(v.z, v.x), k = 1 + 0.16 * Math.sin(a * 5 + v.y * 4) + 0.1 * Math.sin(a * 9 - v.y * 7) + 0.07 * Math.sin(v.x * 17 + v.z * 13); v.multiplyScalar(size * k * (v.y > 0 ? 1 : 0.8)); p.setXYZ(i, v.x, v.y * 0.8, v.z) }
  g.computeVertexNormals(); return s.mesh(metricUV(g), s.mats.surface('linen', { color, normal: 1.4 }))
}
/** Closet flange left behind when the toilet comes off: white plastic ring with its bolt slots, what is left of the wax, an old towel pushed into the pipe. Lies on the floor. */
export function flange(s: Stage): THREE.Group {
  const g = new THREE.Group(), n0 = field2(8), n1 = field2(19), arc = (a0: number, a1: number, r0: number, r1: number, y: number): Geo => { const P: number[] = [], k = 14; for (let i = 0; i < k; i++) { const p = [a0 + ((a1 - a0) * i) / k, a0 + ((a1 - a0) * (i + 1)) / k], v = (a: number, q: number): V3 => [Math.cos(a) * q, y, Math.sin(a) * q]; P.push(...v(p[0], r0), ...v(p[1], r1), ...v(p[0], r1), ...v(p[0], r0), ...v(p[1], r0), ...v(p[1], r1)) } return flat(P) }
  g.add(s.mesh(lathe([[0.047, -0.12], [0.05, 0.001], [0.09, 0.001], [0.092, 0.004], [0.091, 0.009], [0.054, 0.0095], [0.052, 0.006], [0.044, 0.004], [0.044, -0.12]], 56), s.mats.plain({ color: '#cfc9ba', rough: 0.45 })))
  const dark = s.mesh(merge([...[0.35, 3.49].flatMap((a) => [arc(a - 0.42, a + 0.42, 0.074, 0.0815, 0.0099), arc(a + 0.42, a + 0.6, 0.072, 0.0838, 0.0099)]), ...[1.7, 2.35, 4.85, 5.5].map((a) => at(cyl(0.003, 0.003, 0.0006, 10), Math.cos(a) * 0.078, 0.0097, Math.sin(a) * 0.078))]), s.mats.plain({ color: '#2b2621', rough: 0.95 })); dark.castShadow = false; g.add(dark)
  // wax, scraped off with a putty knife and not very well
  const tri: number[] = [], N = 72, K = 7, w = (i: number, k: number): V3 => { const a = (i / N) * 6.2832, c = Math.cos(a), d = Math.sin(a), left = Math.max(0, n0(c * 1.7 + 9, d * 1.7 + 9) - 0.36) * 1.9, u = k / K, r0 = 0.051 + 0.004 * n1(c * 4 + 7, d * 4), r1 = r0 + 0.012 + 0.052 * left * (0.6 + 0.8 * n1(c * 5 + 30, d * 5)), q = r0 + (r1 - r0) * u; return [c * q, (q < 0.092 ? 0.0095 : 0.0018) + 0.011 * left * Math.max(0, Math.sin(Math.min(1, u * 1.15) * 3.1416)) ** 0.7 * (0.35 + 1.1 * n1(c * q * 160 + 50, d * q * 160 + 50)) - (u > 0.99 ? 0.002 : 0), d * q] }
  for (let i = 0; i < N; i++) for (let k = 0; k < K; k++) { const A = w(i, k), B = w(i, k + 1), C = w(i + 1, k + 1), D = w(i + 1, k); tri.push(...A, ...C, ...B, ...A, ...D, ...C) } const wax = mergeVertices(flat(tri).deleteAttribute('normal').deleteAttribute('uv'), 1e-5); wax.computeVertexNormals(); g.add(s.mesh(metricUV(wax), s.mats.plain({ color: '#8d7038', rough: 0.55 })))
  g.add(s.mesh(merge([[0.35, 0.1], [3.49, -0.35]].flatMap(([a, q]) => [at(cyl(0.003, 0.003, 0.05, 10), Math.cos(a) * 0.078, 0.031, Math.sin(a) * 0.078, q, 0, q * 0.6), at(cyl(0.009, 0.009, 0.003, 6), Math.cos(a) * 0.078, 0.0115, Math.sin(a) * 0.078)])), s.mats.plain({ color: '#7d6a3f', rough: 0.55, metal: 0.8 })))
  // the towel: bunched in the pipe, its ends turned out over the ring
  const cloth: number[] = [], idx: number[] = [], A = 96, R = 34; for (let j = 0; j <= R; j++) for (let i = 0; i < A; i++) { const t = j / R, a = (i / A) * 6.2832, c = Math.cos(a), d = Math.sin(a), long = 0.012 + 0.05 * Math.max(0, n0(c * 1.3 + 40, d * 1.3 + 40) - 0.25), in0 = Math.min(1, t / 0.6), o0 = Math.max(0, (t - 0.6) / 0.4), q = 0.043 * Math.sin(in0 * 1.571) + long * o0, fold = Math.abs(Math.sin(a * 4.5 + 5 * n1(c * 2 + 3, d * 2 + t * 2) + t * 3)), y = 0.012 + 0.012 * Math.sin(in0 * 3.1416) + in0 * 0.009 * fold + 0.012 * (n1(c * q * 60 + 20, d * q * 60 + 20) - 0.5) * in0 - o0 * 0.012 * (1 - 0.5 * fold) + 0.006; cloth.push(c * q, Math.max(0.011, y), d * q); if (j < R) { const m = (i + 1) % A, x = j * A; idx.push(x + i, x + A + m, x + A + i, x + i, x + m, x + A + m) } }
  const rug = new THREE.BufferGeometry(); rug.setAttribute('position', new THREE.Float32BufferAttribute(cloth, 3)); rug.setIndex(idx); rug.computeVertexNormals(); const linen = s.mats.copy(s.mats.surface('linen', { color: '#8f979b', normal: 1.4 })); linen.side = THREE.DoubleSide; g.add(s.mesh(metricUV(rug), linen)); return g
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
    for (let i = 0; i < p.count; i++) { const X = p.getX(i), Y = p.getY(i), u = X / w + 0.5, v = Y / h + 0.5, up = Math.max(0, v - 0.9) / 0.1, out = Math.min(1, Math.max(0, 0.015 - gone(X, Y + 0.015)) / 0.035); p.setXYZ(i, X, Y - up * 0.1 * (a(u * 5 + 3, 8) + 0.5 * b(u * 21, 9) - 0.4), Math.min(-0.0165, belly(u, v) - 0.016 + 0.006 * b(u * w * 34, v * h * 34) + out * (0.006 + 0.034 * a(u * w * 13 + 4, v * h * 6 + 4) * (0.4 + b(u * w * 8 + 9, v * h * 5)) - 0.03 * Math.max(0, a(u * w * 9 + 30, v * h * 4.2 + 30) - 0.55) + 0.006 * b(u * w * 60, v * h * 47)) + up * up * 0.012)) } q.computeVertexNormals()
    const f = facing(s, w, H1, sd + 3, cut, belly); f.position.y = -0.015; g.add(s.mesh(metricUV(q, 'y', [k * 0.37, 0]), wool), f)
    const tuft: FieldItem[] = [], N = q.attributes.normal as THREE.BufferAttribute, up = new THREE.Vector3(0, 1, 0), n = new THREE.Vector3(), Q = new THREE.Quaternion(), E = new THREE.Euler(); for (let i = 0; i < p.count; i++) { const X = p.getX(i), Y = p.getY(i), v = Y / h + 0.5; if (gone(X, Y + 0.015) > 0.004 && v < 0.985) continue; if (r() < 0.55) continue; n.set(N.getX(i) + (r() - 0.5) * 1.6, N.getY(i) + (r() - 0.5) * 1.6 + (v > 0.98 ? 0.8 : 0), N.getZ(i)).normalize(); E.setFromQuaternion(Q.setFromUnitVectors(up, n)); tuft.push({ p: [X, Y, p.getZ(i) - 0.002], r: [E.x, E.y, E.z], s: 0.006 + 0.014 * r() ** 2 }) }
    if (tuft.length) s.field(wisp(sd), wool, tuft, {}, g).castShadow = false
    // the edge of the paper, folded over the stud and stapled
    g.children.forEach((c) => (c.position.y += y0 + h / 2)); G.add(g)
  }); return G
}
/** Screws and nails still sticking out of the framing, some with a torn bit of board or only its paper caught under them, no two alike. `xs`: the studs. */
export function scars(s: Stage, xs: number[], h: number, o: { openings?: Opening[]; seed?: number; paint?: string; scraps?: number; z?: number; joint?: boolean } = {}): THREE.Group {
  const g = new THREE.Group(), r = rng(o.seed ?? 5), pins: FieldItem[] = [], S = new Soup(), wall = new THREE.Matrix4().makeRotationX(Math.PI / 2), z = o.z ?? -0.0127
  for (const x of xs) for (let y = 0.12 + r() * 0.1; y < h - 0.08; y += 0.2 + r() * 0.16) {
    if ((o.openings ?? []).some((q) => x > q[0] - 0.05 && x < q[2] + 0.05 && y > q[1] - 0.05 && y < q[3] + 0.05)) continue
    const X = x + (r() - 0.5) * 0.018; pins.push({ p: [X, y, z + 0.008], r: [(r() - 0.5) * 0.7, (r() - 0.5) * 0.5, 0] }); if (r() < (o.scraps ?? 0.16)) { const thin = r() < 0.55, w = 0.014 + 0.05 * r() ** 2, l = w * (0.8 + 2.4 * r()), t = thin ? 0.0012 : 0.0127, P = shift(scrap(r, w, l, 0), (r() - 0.5) * w * 0.5, (r() - 0.35) * l * 0.5); piece(S, new THREE.Matrix4().makeTranslation(X, y, z + t / 2 + 0.0006).multiply(new THREE.Matrix4().makeRotationZ((r() - 0.5) * 0.8)).multiply(wall), r, ragged(r, P, 0.006), t, thin ? { top: r() < 0.5 ? '#cbbfa9' : '#e9e4d9', core: '#e9e4d9', under: '#a79c89' } : { top: o.paint ?? '#d5c8a4', core: '#f1efe9', under: '#a79c89' }, 1) }
  }
  s.field(merge([at(cyl(0.0017, 0.0017, 0.026, 6, 'z'), 0, 0, 0), at(cyl(0.004, 0.0026, 0.0025, 10, 'z'), 0, 0, 0.013)]), s.mats.plain({ color: '#4a4643', rough: 0.55, metal: 0.7 }), pins, {}, g)
  if (o.joint) { // the back of the boards of the room behind: their joint, compound squeezed through it, screws that missed the stud
    const lump: FieldItem[] = [], miss: FieldItem[] = [], end = Math.max(...xs), clear = (x: number, y: number) => !(o.openings ?? []).some((q) => x > q[0] - 0.02 && x < q[2] + 0.02 && y > q[1] - 0.02 && y < q[3] + 0.02)
    for (let x = 0.02; x < end; x += 0.012 + 0.03 * r() ** 2) if (r() < 0.8 && clear(x, 1.22)) lump.push({ p: [x, 1.22 + (r() - 0.5) * 0.006, -0.1135], r: [0, 0, r() * 6], s: [0.006 + 0.013 * r() ** 2, 0.004 + 0.009 * r() ** 2, 0.004 + 0.007 * r()] })
    for (const x of xs) for (let y = 0.2; y < h - 0.1; y += 0.3 + 0.1 * r()) if (r() < 0.3 && clear(x, y)) miss.push({ p: [x + (r() < 0.5 ? -1 : 1) * (0.026 + 0.008 * r()), y, -0.107], r: [(r() - 0.5) * 0.4, (r() - 0.5) * 0.4, 0] })
    s.field(rock(11, 2, 0.9, 2), s.mats.surface('plaster', { color: '#cfc9bb' }), lump, {}, g); s.field(at(cyl(0.0017, 0.0004, 0.014, 6, 'z'), 0, 0, 0), s.mats.plain({ color: '#5b5753', rough: 0.5, metal: 0.7 }), miss, {}, g)
    const seam = s.mesh(at(box(end, 0.003, 0.0006, { bevel: 0 }), end / 2, 1.22, -0.1143), s.mats.plain({ color: '#4d4234', rough: 0.95 })); seam.castShadow = false; if (clear(end / 2, 1.22)) g.add(seam)
  }
  if (S.tris) g.add(s.mesh(S.geo(), s.mats.surface('plaster', { vertexColors: true }))); return g
}

// ---- tools and hauling ------------------------------------------------------------------------------

export function wheelbarrow(s: Stage, load?: THREE.Object3D): THREE.Group {
  const g = new THREE.Group(), steel = s.mats.plain({ color: '#3f5f52', rough: 0.6, metal: 0.2 }), wood = s.mats.surface('pineOld'), k = s.mats.plain({ color: '#1b1b1c', rough: 0.7 }), ringAt = (w: number, l: number, y: number, dz: number, n = 120): V3[] => Array.from({ length: n }, (_, i) => { const a = (i / n) * 6.2832, c = Math.cos(a), d = Math.sin(a), q = (Math.abs(c) ** 4 + Math.abs(d) ** 4) ** -0.25; return [c * q * w, y, d * q * l + dz] })
  const rows = [ringAt(0.17, 0.24, 0.32, 0.06), ringAt(0.312, 0.432, 0.618, 0), ringAt(0.309, 0.429, 0.618, 0), ringAt(0.165, 0.235, 0.328, 0.06)], tri: number[] = [], n = 120
  for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < n; i++) { const a = rows[j][i], b = rows[j][(i + 1) % n], c = rows[j + 1][(i + 1) % n], d = rows[j + 1][i]; tri.push(...a, ...d, ...c, ...a, ...c, ...b) }
  for (let i = 1; i < n - 1; i++) tri.push(...rows[0][0], ...rows[0][i], ...rows[0][i + 1], ...rows[3][0], ...rows[3][i + 1], ...rows[3][i])
  // the sheet is rolled round a rod at the rim
  g.add(s.mesh(flat(tri), s.mats.copy(steel)), s.mesh(tube(ringAt(0.3135, 0.4335, 0.62, 0), 0.0085, { closed: true, radial: 12, seg: 240 }), steel), s.mesh(merge([-1, 1].map((q) => pipe([[q * 0.1, 0.2, -0.62], [q * 0.2, 0.32, -0.1], [q * 0.29, 0.48, 0.85]], 0.017, 0.2))), wood), s.mesh(merge([...[-1, 1].map((q) => pipe([[q * 0.2, 0.36, 0.1], [q * 0.22, 0, 0.26], [q * 0.22, 0, 0.42], [q * 0.24, 0.42, 0.46]], 0.011, 0.05)), at(cyl(0.011, 0.011, 0.44, 10, 'x'), 0, 0.1, 0.44)]), k), s.mesh(at(new THREE.TorusGeometry(0.155, 0.045, 14, 40), 0, 0.2, -0.6, 0, Math.PI / 2), k), s.mesh(merge([at(lathe([[0, -0.012], [0.08, -0.008], [0.112, -0.03], [0.124, -0.03], [0.124, 0.03], [0.112, 0.03], [0.08, 0.008], [0, 0.012]], 36), 0, 0.2, -0.6, 0, 0, Math.PI / 2), at(cyl(0.021, 0.021, 0.09, 16, 'x'), 0, 0.2, -0.6), at(cyl(0.008, 0.008, 0.25, 10, 'x'), 0, 0.2, -0.6)]), s.mats.plain({ color: '#8d8f8c', rough: 0.55, metal: 0.4 })))
  if (load) { load.position.y = 0.52; load.scale.setScalar(0.62); g.add(load) } return g
}
/** Round 44-gallon can: ribs under the rim, two moulded grips. `full` heaps rubble over the rim. */
export function wasteCan(s: Stage, color = '#6d7274', full = true, seed = 4): THREE.Group {
  const g = new THREE.Group(), m = s.mats.plain({ color, rough: 0.52 }), rib = Array.from({ length: 28 }, (_, i) => { const a = (i / 28) * 6.283; return at(at(box(0.007, 0.13, 0.012, { bevel: 0.002 }), 0, 0, 0.297), 0, 0.66, 0, 0, a, 0) })
  g.add(s.mesh(lathe([[0, 0.02], [0.24, 0.02], [0.245, 0], [0.25, 0.05], [0.285, 0.55], [0.29, 0.56], [0.29, 0.585], [0.296, 0.735], [0.313, 0.742], [0.316, 0.76], [0.313, 0.776], [0.3, 0.78], [0.292, 0.77], [0.245, 0.03], [0, 0.03]], 64), m), s.mesh(merge(rib), m))
  for (const q of [-1, 1]) g.add(s.mesh(pipe([[q * 0.292, 0.7, -0.075], [q * 0.345, 0.69, -0.066], [q * 0.352, 0.685, 0], [q * 0.345, 0.69, 0.066], [q * 0.292, 0.7, 0.075]], 0.011, 0.02), m))
  if (full) { const h = heap(s, { r: [0.13, 0.13], h: 0.22, n: 34, seed, mix: { drywall: 3, lath: 1, stud: 0.6 }, crumbs: 0, dust: false }); h.position.y = 0.66; g.add(h) } return g
}
/** Round-point shovel, blade down: dished, a turned step for the boot, its edge worn bright, plaster dust stuck in the hollow */
export function shovel(s: Stage): THREE.Group {
  const g = new THREE.Group(), nx = 30, ny = 34, pos: number[] = [], col: number[] = [], idx: number[] = [], n0 = field2(3), n1 = field2(14), steel = new THREE.Color('#5d5f61'), worn = new THREE.Color('#a9abac'), grime = new THREE.Color('#a59e91'), rust = new THREE.Color('#5e4636'), C = new THREE.Color()
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const v = j / ny, u = (i / nx) * 2 - 1, tip = Math.min(1, v / 0.46), hw = 0.118 * Math.sqrt(Math.max(0.0006, 1 - (1 - tip) ** 2.1)) * (1 - 0.06 * Math.max(0, v - 0.6)), x = u * hw, rib = Math.exp(-((x / 0.017) ** 2)) * ease((v - 0.42) / 0.4), step = Math.max(0, v - 0.955) / 0.045 * ease((Math.abs(x) - 0.025) / 0.02)
    pos.push(x, 0.3 * v - 0.004 * step * step, 0.034 * u * u * (hw / 0.118) ** 2 + 0.024 * (1 - v) ** 2 + 0.013 * rib - 0.016 * step + 0.0012 * (n0(x * 40 + 9, v * 9) - 0.5))
    const e = Math.max(1 - v / 0.13, (Math.abs(u) - 0.86) / 0.14 * (1 - v * 0.6)), scratch = n1(x * 330 + 90, v * 5 + x * 40) > 0.72 ? 0.35 : 0; C.copy(steel).multiplyScalar(0.8 + 0.4 * n0(x * 30 + 40, v * 11)).lerp(rust, 0.55 * ease((n1(x * 22 + 7, v * 8 + 3) - 0.52) * 5)).lerp(worn, Math.min(1, Math.max(0, e) * (0.5 + 0.9 * n1(x * 70, v * 20)) + scratch * (1 - v))).lerp(grime, 0.85 * ease((n0(x * 19 + 60, v * 6 + 20) - 0.38 - 0.3 * Math.abs(u) + 0.12 * (1 - v)) * 4) * (0.55 + 0.6 * n1(x * 160 + 5, v * 50))); col.push(C.r, C.g, C.b)
    if (i < nx && j < ny) { const a = j * (nx + 1) + i; idx.push(a, a + 1, a + nx + 2, a, a + nx + 2, a + nx + 1) }
  }
  const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); b.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); b.setIndex(idx); b.computeVertexNormals(); const m = s.mats.copy(s.mats.plain({ color: '#ffffff', rough: 0.52, metal: 0.4 })); m.side = THREE.DoubleSide; m.vertexColors = true
  g.add(s.mesh(metricUV(b), m), s.mesh(at(cyl(0.017, 0.019, 1.1, 18), 0, 0.885, 0.012), s.mats.surface('pineOld')), s.mesh(merge([at(cyl(0.0205, 0.0215, 0.16, 18), 0, 0.37, 0.012), at(cyl(0.021, 0.013, 0.07, 18), 0, 0.262, 0.012), at(cyl(0.0035, 0.0035, 0.047, 8, 'z'), 0, 0.42, 0.012)]), s.mats.plain({ color: '#4d4f50', rough: 0.55, metal: 0.5 }))); return g
}
/** Push broom, bristles down, handle up: a wooden block and two thousand stiff fibres, spread and white at the tips from the work */
export function pushBroom(s: Stage): THREE.Group {
  const g = new THREE.Group(), r = rng(44), S = new Soup(), tones = ['#3b2f25', '#5a4732', '#2a2420', '#6b563c']
  for (let i = 0; i < 46; i++) for (let j = 0; j < 7; j++) for (let k = 0; k < 6; k++) {
    const x = -0.222 + (0.444 * (i + 0.5)) / 46 + (r() - 0.5) * 0.007, z = -0.026 + (0.052 * j) / 6 + (r() - 0.5) * 0.006, l = 0.072 - 0.012 * r() ** 2, lx = x * 0.06 + (Math.abs(x) > 0.2 ? Math.sign(x) * 0.012 : 0) + (r() - 0.5) * 0.016, lz = z * 0.55 + (r() - 0.5) * 0.02 + 0.006, a = r() * 3.14, wx = Math.cos(a) * 0.0007, wz = Math.sin(a) * 0.0007, at0 = (t: number, w: number): V3 => [x + lx * t * t + wx * w, 0.076 - l * t, z + lz * t * t + wz * w], c = tones[Math.floor(r() * 4)]
    for (const [t0, t1, tone] of [[0, 0.55, c], [0.55, 1, r() < 0.6 ? '#9a9184' : c]] as [number, number, string][]) for (const f of [1, -1]) { const A = at0(t0, -f), B = at0(t0, f), D = at0(t1, -f), E = at0(t1, f); S.tri(null, tone, 0.85 + 0.3 * r(), A, D, E); S.tri(null, tone, 0.85 + 0.3 * r(), A, E, B) }
  }
  g.add(s.mesh(S.geo(), s.mats.surface('plaster', { vertexColors: true })), s.mesh(at(softBox(0.46, 0.042, 0.066, 0.012, 3), 0, 0.095, 0), s.mats.surface('pineOld')), s.mesh(merge([at(cyl(0.017, 0.022, 0.05, 16), 0, 0.132, -0.004, -0.1), at(cyl(0.0125, 0.0125, 1.32, 14), 0, 0.79, -0.004)]), s.mats.surface('pineOld', { color: '#e8d8bd' }))); return g
}
/** Sledgehammer standing on its head, handle up */
export function sledge(s: Stage): THREE.Group { const g = new THREE.Group(), steel = s.mats.plain({ color: '#5d5a56', rough: 0.45, metal: 0.8 }); g.add(s.mesh(at(cyl(0.0155, 0.019, 0.8, 16), 0, 0.47, 0), s.mats.plain({ color: '#c79a25', rough: 0.5 })), s.mesh(at(cyl(0.02, 0.0205, 0.2, 16), 0, 0.8, 0), s.mats.plain({ color: '#232323', rough: 0.8 })), s.mesh(merge([box(0.11, 0.06, 0.06, { bevel: 0.008 }), ...[-1, 1].map((q) => at(cyl(0.0285, 0.031, 0.042, 8, 'x', 0.003), q * 0.074, 0, 0))]), steel, [0, 0.033, 0])); return g }
export function pryBar(s: Stage): THREE.Mesh { return s.mesh(merge([tube([[0, 0.02, 0.07], [0, 0.0, 0.03], [0, 0.03, 0], [0, 0.2, 0], [0, 0.7, 0], [0, 0.76, 0.02]], 0.0085, { radial: 6, seg: 60 }), at(box(0.026, 0.05, 0.006), 0, 0.775, 0.028, 0.5), at(box(0.026, 0.04, 0.006), 0, 0.03, 0.082, 1.2)]), s.mats.plain({ color: '#8b2f22', rough: 0.5, metal: 0.4 })) }
export function recipSaw(s: Stage): THREE.Group { const g = new THREE.Group(); g.add(s.mesh(merge([at(softBox(0.24, 0.085, 0.075, 0.022), 0, 0.09, 0), at(softBox(0.12, 0.13, 0.05, 0.02), -0.16, 0.08, 0)]), s.mats.plain({ color: '#b3261e', rough: 0.45 })), s.mesh(merge([at(softBox(0.12, 0.07, 0.07, 0.015), 0.16, 0.09, 0), at(softBox(0.1, 0.05, 0.08, 0.012), -0.18, 0.01, 0), at(box(0.012, 0.07, 0.06), 0.235, 0.085, 0)]), s.mats.plain({ color: '#1d1e20', rough: 0.55 })), s.mesh(at(box(0.16, 0.018, 0.0012, { bevel: 0 }), 0.31, 0.085, 0), s.mats.plain({ color: '#a9abad', rough: 0.35, metal: 1 }))); return g }
/** Contractor bag, tied, slumped on the floor: corners of board push out the film, sharp creases run up into the knot, a little dust on top. Every one is filled differently. */
export function bag(s: Stage, seed = 1, size = 1): THREE.Mesh {
  const r = rng(seed * 19 + 1), n = 200, rows = 124, tall = 0.47 + 0.2 * r(), wide = 0.3 + 0.07 * r(), full = 0.5 + 0.16 * r(), way = r() * 6.283, tip = 0.04 + 0.13 * r(), side = r() * 6.283, sag = 0.1 + 0.16 * r(), folds = 9 + Math.floor(r() * 5), A = field2(seed), B = field2(seed + 5), pos: number[] = [], idx: number[] = []
  const poke = Array.from({ length: 11 }, () => ({ a: r() * 6.283, v: 0.08 + 0.45 * r(), d: 0.014 + 0.05 * r(), w: 0.1 + 0.17 * r() })), zig = (v: number) => Math.abs(v - Math.floor(v) - 0.5) * 2
  // the film is flat between its creases: a few folds laid over each other in every direction, small ones shallower
  const crease = Array.from({ length: 9 }, (_, i) => { const d = new THREE.Vector3(r() - 0.5, (r() - 0.5) * 0.7, r() - 0.5).normalize(), k = 4.2 * 1.42 ** i; return { d, k, a: 0.021 / (k / 4.2) ** 0.82, o: r() * 9 } })
  const prof = (v: number) => { const neck = 0.83, k = v < full ? 0.9 + 0.1 * Math.sin((v / full) * 1.571) : Math.max(0.1, Math.cos(((v - full) / (neck - full)) * 1.45) ** 0.85); return v < 0.05 ? 0.86 * (v / 0.05) ** 0.5 : v < neck ? k * (1 - 0.14 * Math.max(0, 1 - v / 0.12) ** 2) : 0.1 + 1.6 * (v - neck) }
  for (let j = 0; j <= rows; j++) for (let i = 0; i < n; i++) {
    const v = j / rows, a = (i / n) * 6.283, c = Math.cos(a), d = Math.sin(a), up = Math.max(0, (v - 0.38) / 0.45), at0 = Math.min(1, up), low = Math.min(1, v / 0.1); let q = prof(v) * wide * (1 + sag * Math.cos(a - side) * (1 - v)) * (1 + 0.36 * (A(c * 1.5 + 9, d * 1.5 + v * 2.1 + 9) - 0.5) * low)
    for (const p of poke) { const e = Math.hypot(Math.atan2(Math.sin(a - p.a), Math.cos(a - p.a)) * 0.8, (v - p.v) * 1.5) / p.w; if (e < 1) q += p.d * (1 - e) ** 1.25 * low }
    const turn = a + 0.5 * at0 * Math.sin(v * 5 + seed), g = zig((turn * folds) / 6.283 + 1.1 * B(c * 1.5 + 20, d * 1.5 + 20)); q *= 1 - at0 * (v < 0.83 ? 0.06 + 0.42 * A(c * 2.1 + 80, d * 2.1 + v + 80) : 0.5) * (1 - g ** 0.8) * Math.min(1, prof(v) * 1.8 + 0.4)
    const X = c * wide, Y = v * tall, Z = d * wide, W = 0.35 * B(c * 1.3 + 40, d * 1.3 + v * 1.6 + 40); let f = 0; for (const e of crease) f += e.a * (zig((X * e.d.x + Y * e.d.y + Z * e.d.z) * e.k + e.o + W) - 0.5); q = Math.max(0.004, q + f * low * Math.min(1, prof(v) * 1.6))
    const h = v < 0.83 ? v : 0.83 + (v - 0.83) * (0.7 + 0.5 * A(c * 2 + 60, d * 2 + 60)), y = tall * h * (1 - 0.07 * Math.max(0, Math.cos(a - way)) * at0) + low * f * 0.3, t = tip * h * h; pos.push((c * q + Math.cos(way) * t) * size, Math.max(0, y) * size, (d * q + Math.sin(way) * t) * size)
    if (j < rows) { const m = (i + 1) % n, x = j * n; idx.push(x + i, x + n + i, x + n + m, x + i, x + n + m, x + m) }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals()
  const nor = g.attributes.normal, col = new Float32Array(pos.length), film = new THREE.Color('#0e0f10'), dirt = new THREE.Color('#8f897e'), C = new THREE.Color(); for (let k = 0; k < pos.length / 3; k++) { const x = pos[k * 3], y = pos[k * 3 + 1], z = pos[k * 3 + 2], m = A(x * 7 + 90, z * 7 + y * 5 + 90), e = Math.max(0, nor.getY(k) - 0.25) * ease((m - 0.4) * 3) * 0.38 + 0.12 * Math.max(0, 1 - y / 0.07) * m; C.copy(film).lerp(dirt, Math.min(0.5, e * (0.6 + 0.8 * r()))).toArray(col, k * 3) } g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  // a hair short of solid: the tracer keeps its even film of dust for solid things only
  const m = s.mats.copy(s.mats.plain({ color: '#ffffff', rough: 0.27, opacity: 0.996 })); m.side = THREE.DoubleSide; m.vertexColors = true; return s.mesh(metricUV(g), m)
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
/** The fronts of a cabinet without its box, for one that is opened up: `d` is its depth */
export function fronts(g: Geo, d: number): Geo {
  const q = g.index ? g.toNonIndexed() : g, end = g.groups[0] ? g.groups[0].count : q.attributes.position.count, P = q.attributes.position, N = q.attributes.normal, U = q.attributes.uv, pos: number[] = [], nor: number[] = [], uv: number[] = []
  for (let i = 0; i < end; i += 3) { const z = [0, 1, 2].map((k) => P.getZ(i + k)); if (Math.min(...z) < d - 1e-4 || Math.max(...z) < d + 5e-4) continue; for (let k = i; k < i + 3; k++) { pos.push(P.getX(k), P.getY(k), P.getZ(k)); nor.push(N.getX(k), N.getY(k), N.getZ(k)); uv.push(U.getX(k), U.getY(k)) } }
  const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); o.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); o.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); return o
}
export interface OpenBaseOptions { w: number; d: number; y1: number; toe: number; rows: { h?: number; n?: number; pull?: string }[]; seed: number; /** a sink stood in it: no drawers, no back, a stain on its floor */ sink?: boolean }
/**
 * Old base cabinet once the counter is off: a solid frame in front, thin chipboard sides, a brace screwed into every corner, a half shelf, drawer boxes on their
 * runners; the rest is a dark hole. Origin as `cabinet`: left edge, floor, wall. Its doors are separate, see `fronts`.
 */
export function openBase(s: Stage, o: OpenBaseOptions, wood: LitMaterial): THREE.Group {
  const { w, d, y1, toe } = o, g = new THREE.Group(), r = rng(o.seed * 41 + 3), F = 0.019, T = 0.0127, skin0 = 0.0016, h = y1 - toe, D = d - F, b = (x0: number, x1: number, a0: number, a1: number, z0: number, z1: number, grain: 'x' | 'y' | 'z' = 'y', bevel = 0) => at(box(x1 - x0, a1 - a0, z1 - z0, { bevel, grain, uv: [r() * 2, r() * 2] }), (x0 + x1) / 2, (a0 + a1) / 2, (z0 + z1) / 2)
  const frame: Geo[] = [], pale: Geo[] = [], dark: Geo[] = [], st = 0.038, k = 0.0012
  // face frame: stiles, rails between the rows, a post between pairs of doors
  frame.push(b(0, st, toe, y1, D, d, 'y', k), b(w - st, w, toe, y1, D, d, 'y', k), b(st, w - st, y1 - 0.034, y1 - 0.0004, D + 0.0002, d - 0.0002, 'x', k), b(st, w - st, toe + 0.0004, toe + 0.036, D + 0.0002, d - 0.0002, 'x', k))
  const free = o.rows.filter((q) => q.h === undefined).length, used = o.rows.reduce((a, q) => a + (q.h ?? 0), 0), H = h - 0.036 - 0.03 * (o.rows.length - 1); let y = y1 - 0.018
  o.rows.forEach((q, j) => { const rh = q.h ?? (H - used) / free, n = q.n ?? 1; if (j) frame.push(b(st, w - st, y + 0.015 - 0.02, y + 0.015 + 0.02, D + 0.0002, d - 0.0002, 'x', k)); for (let i = 1; i < n; i++) frame.push(b((w * i) / n - 0.02, (w * i) / n + 0.02, y - rh - 0.014, y + 0.014, D + 0.0004, d - 0.0004, 'y', k)); y -= rh + 0.03 })
  // sides: printed skin outside, chipboard seen on the edge
  for (const q of [0, 1]) { const x = (a: number) => (q ? w - a : a), S = (a0: number, a1: number, y0: number, z1: number, l: Geo[]) => l.push(b(Math.min(x(a0), x(a1)), Math.max(x(a0), x(a1)), y0, y1 - (l === pale ? 0 : 0.0006), 0, z1, 'y')); S(0, skin0, toe, D, frame); S(skin0, T, toe, D, pale); pale.push(b(Math.min(x(0.001), x(T)), Math.max(x(0.001), x(T)), 0, toe, 0, d - 0.075, 'y')) }
  frame.push(b(T, w - T, 0, toe, d - 0.087, d - 0.075, 'x')); pale.push(b(T, w - T, toe + 0.012, toe + 0.012 + T, 0, D, 'x'), b(T, w - T, y1 - 0.092, y1 - 0.003, 0.003, 0.003 + T, 'x'))
  if (!o.sink) { dark.push(b(T, w - T, toe, y1 - 0.004, 0, 0.003)); const slack = r() < 0.5 ? 0.05 : 0; pale.push(at(b(T + 0.002, w - T - 0.002, -T / 2, T / 2, 0.006, d * 0.52, 'x'), 0, toe + 0.31 - slack * w * 0.5, 0, slack ? 0.01 : 0, 0, slack)) } else pale.push(b(T, w - T, toe + 0.3, toe + 0.39, 0.003, 0.003 + T, 'x'))
  // corner braces: blocks of chipboard, one screw in each
  const tri = (sx: number, sz: number, x: number, z: number) => { const l = 0.1, q = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(l * sx, 0), new THREE.Vector2(l * sx, 0.012 * sz), new THREE.Vector2(0.012 * sx, l * sz), new THREE.Vector2(0, l * sz)]); return at(metricUV(new THREE.ExtrudeGeometry(q, { depth: 0.0125, bevelEnabled: false }).rotateX(Math.PI / 2)), x, y1 - 0.002, z) }, spots: V3[] = []
  for (const [sx, sz, x, z] of [[1, 1, T, 0.003 + T], [-1, 1, w - T, 0.003 + T], [1, -1, T, D], [-1, -1, w - T, D]]) { if (r() < 0.12) continue; pale.push(tri(sx, sz, x, z)); spots.push([x + sx * 0.034, y1 - 0.0016, z + sz * 0.034]) }
  // drawers, still on their runners
  y = y1 - 0.018; for (const q of o.rows) { const n = q.n ?? 1, fw = (w - 0.036 - 0.03 * (n - 1)) / n; if (q.h && !o.sink && q.pull !== 'none') for (let i = 0; i < n; i++) { const x0 = 0.018 + i * (fw + 0.03) + 0.032, x1 = x0 + fw - 0.064, a0 = y - q.h + 0.022, a1 = y - 0.026, z0 = D - 0.42 - 0.04 * r(), t = 0.0125; pale.push(b(x0, x0 + t, a0, a1, z0, D - 0.002, 'z', 0.001), b(x1 - t, x1, a0, a1, z0, D - 0.002, 'z', 0.001), b(x0 + t, x1 - t, a0, a1, z0, z0 + t, 'x', 0.001), b(x0 + t, x1 - t, a0, a1, D - 0.016, D - 0.002, 'x', 0.001)); dark.push(b(x0 + t, x1 - t, a0 + 0.008, a0 + 0.0115, z0 + t, D - 0.016)) } y -= (q.h ?? (H - used) / free) + 0.03 }
  g.add(s.mesh(merge(frame), wood), s.mesh(merge(pale), s.mats.surface('plaster', { color: '#bba888', rough: 0.85 })))
  if (dark.length) g.add(s.mesh(merge(dark), s.mats.surface('plaster', { color: '#8d7655', rough: 0.9 })))
  // what held the counter down: beads of glue on the frame, torn off with some of the counter's chipboard; empty screw holes
  const bead: Geo[] = [], line = (a: V2, c: V2) => { const l = Math.hypot(c[0] - a[0], c[1] - a[1]); for (let u = 0.03 + 0.05 * r(); u < l - 0.03;) { const e = Math.min(l - 0.015, u + 0.03 + 0.13 * r() ** 1.5), n = Math.max(2, Math.ceil((e - u) / 0.018)), P = Array.from({ length: n + 1 }, (_, i): V3 => { const t = (u + ((e - u) * i) / n) / l; return [a[0] + (c[0] - a[0]) * t + (r() - 0.5) * 0.004, y1 - 0.0004 + 0.0022 * r(), a[1] + (c[1] - a[1]) * t + (r() - 0.5) * 0.004] }); bead.push(tube(P, 0.0022 + 0.0026 * r(), { radial: 6 })); u = e + 0.015 + 0.09 * r() } }
  line([0.01, d - 0.01], [w - 0.01, d - 0.01]); line([T / 2, 0.02], [T / 2, D]); line([w - T / 2, 0.02], [w - T / 2, D]); g.add(s.mesh(merge(bead), s.mats.plain({ color: '#a8987a', rough: 0.7 })))
  const pits = s.mesh(merge(spots.map(([x, a, z]) => at(cyl(0.0042, 0.0042, 0.0008, 10), x, a, z))), s.mats.plain({ color: '#1f1912', rough: 1 })); pits.castShadow = false; g.add(pits)
  if (o.sink) { const N = 40, n0 = field2(o.seed + 3), P: Bit[] = Array.from({ length: N }, (_, i) => { const a = (i / N) * 6.2832, c = Math.cos(a), q = Math.sin(a), k = 0.6 + 0.8 * n0(c * 1.6 + 9, q * 1.6 + 9); return [w * 0.5 + c * w * 0.3 * k, D * 0.45 + q * D * 0.3 * k, 1] }), S = new Soup(); S.cap(null, '#6f5b41', P, toe + 0.0252, true); S.cap(null, '#8a7353', P.map((p): Bit => [w * 0.5 + (p[0] - w * 0.5) * 0.86, D * 0.45 + (p[1] - D * 0.45) * 0.86, 1]), toe + 0.0256, true); const m = s.mesh(S.geo(), s.mats.surface('plaster', { vertexColors: true })); m.castShadow = false; g.add(m) }
  return g
}
/** Length of old counter snapped off at both ends, its chipboard core showing. Lies flat, centred. */
export function brokenTop(s: Stage, l: number, d: number, face: LitMaterial, seed = 1): THREE.Group {
  const r = rng(seed * 7), o: V2[] = [], n = 7; for (let i = 0; i <= n; i++) o.push([l / 2 + (r() - 0.5) * 0.09, -d / 2 + (d * i) / n]); for (let i = n; i >= 0; i--) o.push([-l / 2 + (r() - 0.5) * 0.09, -d / 2 + (d * i) / n])
  const g = new THREE.Group(); g.add(s.mesh(metricUV(extrude(o, 0.034, { bevel: 0 }).rotateX(-Math.PI / 2)), s.mats.surface('osb', { color: '#c9b28a', scale: 0.25 })), s.mesh(metricUV(at(extrude(o.map(([x, z]): V2 => [x * 0.985, z]), 0.0016, { bevel: 0 }).rotateX(-Math.PI / 2), 0, 0.018, 0)), face)); return g
}
/** What stays in the mortar where a tile was knocked off: half of it, a corner, a sliver along one edge. `spots`: middles of the tiles; `t`: how thick, `y`: its top. */
export function snapped(s: Stage, spots: V2[], o: { size: number; t: number; y: number; glaze: string; seed?: number }): THREE.Mesh {
  const r = rng((o.seed ?? 1) * 83 + 5), S = new Soup(), e = o.size / 2 - 0.0008, clay = ['#bda588', '#b0957a', '#c9b9a2']
  for (const [x, z] of spots) { let P: Bit[] = [[-e, -e, 0], [e, -e, 0], [e, e, 0], [-e, e, 0]]; const k = r(), n = k < 0.5 ? 1 : 2; for (let i = 0; i < n; i++) { const a = r() * 6.283, Q = half(P, Math.cos(a), Math.sin(a), e * (k > 0.8 && !i ? -0.62 : (r() - 0.5) * 0.7)); if (Q.length > 2 && area(Q) > 3e-5) P = Q } const [mx, mz] = middle(P), M = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler((r() - 0.5) * 0.05, 0, (r() - 0.5) * 0.05)).setPosition(x + mx, o.y - o.t / 2, z + mz); piece(S, M, r, clean(r, shift(P, -mx, -mz)), o.t, { top: new THREE.Color(o.glaze).multiplyScalar(0.8 + 0.2 * r()).getStyle(), core: clay[Math.floor(r() * 3)], under: MORTAR }, 0) }
  return s.mesh(S.geo(), s.mats.surface('plaster', { vertexColors: true, rough: 0.5 }))
}
/** Perforated strap that holds a pipe to a joist: a sling under it, both ends nailed to the wood. `p`: middle of the pipe, which runs along z; `to`: the face of the joist from there, `up`: how far up it is nailed. */
export function straps(s: Stage, list: { p: V3; r: number; to: number; up: number }[]): THREE.Mesh {
  const g: Geo[] = []; for (const { p, r, to, up } of list) { const q = Math.sign(to), R = r + 0.0012, L: V2[] = [[to - q * 0.0008, up + 0.03], [to - q * 0.0008, up]]; for (let a = 115; a <= 372; a += 14) L.push([Math.cos((a * Math.PI) / 180) * R * q, Math.sin((a * Math.PI) / 180) * R]); L.push([to - q * 0.0022, up - 0.035], [to - q * 0.0022, up + 0.004])
    for (let i = 0; i < L.length - 1; i++) { const [a, b] = [L[i], L[i + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]); g.push(at(box(l + 0.0008, 0.0011, 0.019, { bevel: 0 }), p[0] + (a[0] + b[0]) / 2, p[1] + (a[1] + b[1]) / 2, p[2], 0, 0, Math.atan2(b[1] - a[1], b[0] - a[0]))) } g.push(at(cyl(0.004, 0.004, 0.002, 8, 'x'), p[0] + to - q * 0.004, p[1] + up + 0.018, p[2])) }
  return s.mesh(merge(g), s.mats.plain({ color: '#85837c', rough: 0.55, metal: 0.8 }))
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
/** What shows at the top of a full waste can: broken board standing in it and lying across the rim, snapped studs with their nails. For a `wasteCan` made with `full` off. `studs`: the directions they lean in. */
export function canLoad(s: Stage, o: { seed?: number; paint?: string; studs?: number[]; faces?: string[]; tile?: FallOptions['tile'] } = {}): THREE.Group {
  const G = new THREE.Group(), sd = o.seed ?? 4, r = rng(sd * 41), top = load(s, { seed: sd, r: [0.29, 0.29], deep: 0.09, upright: 2 + (sd % 3), slabs: 2, pieces: 16, chips: 70, crumbs: 260, most: 0.46, faces: o.faces ?? (o.paint ? [o.paint, '#cbc5b7'] : undefined), tile: o.tile }); top.position.y = 0.778; G.add(top)
  const nails: FieldItem[] = []; (o.studs ?? [0.3, -0.8]).forEach((a, i) => { const l = 0.62 + 0.34 * r(), q = 0.34 + 0.2 * r(), g = new THREE.Group(), m = s.mesh(splinter(l, 0.038, 0.089, sd * 7 + i), s.mats.surface('pineOld')); g.rotation.y = -a; m.rotation.set((r() - 0.5) * 0.6, 0, Math.PI / 2 - q); const up = l * (0.2 + 0.16 * r()); m.position.set(0.255 + (up - 0.02) * Math.sin(q), 0.785 + (up - 0.02) * Math.cos(q), 0); g.add(m); G.add(g); g.updateMatrixWorld(true); for (let k = 0; k < 3; k++) { const v = new THREE.Vector3(l * (0.1 + 0.3 * r()), 0.025, (r() - 0.5) * 0.06).applyMatrix4(m.matrixWorld); nails.push({ p: v.toArray() as V3, r: [r() * 0.8 - 0.4, 0, -q + r() * 0.6] }) } })
  s.field(cyl(0.0017, 0.0017, 0.05, 6), s.mats.plain({ color: '#4a4643', rough: 0.5, metal: 0.7 }), nails, {}, G); return G
}
