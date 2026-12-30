import * as THREE from 'three'
import { at, box, cyl, extrude, merge, mergeGeometries, mergeVertices, metricUV, toCreasedNormals, type Axis, type V3 } from './geo'

/**
 * Cabinets, counters and hood. Wall coordinates throughout: x along the wall, y up, z out into the room,
 * back of the cabinet at z=0. A cabinet is one geometry with two material groups: [finish, dark reveal].
 */
type Geo = THREE.BufferGeometry
export type V2 = [number, number]

/** One mesh, several materials: part i of the list uses material i. */
export function groups(parts: Geo[]): Geo { return mergeGeometries(parts.map((g) => merge([g])), true)! }

/** Skin a stack of rings (same point count each) into a smooth surface. */
export function loft(rings: V3[][], o: { closed?: boolean; crease?: number; grain?: Axis; caps?: boolean } = {}): Geo {
  const n = rings[0].length, P: number[] = [], I: number[] = [], wrap = o.closed ? n : n - 1
  for (const r of rings) for (const p of r) P.push(...p)
  for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < wrap; i++) { const a = j * n + i, b = j * n + ((i + 1) % n), c = a + n, d = b + n; I.push(a, b, d, a, d, c) }
  if (o.caps) for (const [j, s] of [[0, -1], [rings.length - 1, 1]]) for (let i = 1; i < n - 1; i++) { const a = j * n; I.push(...(s > 0 ? [a, a + i, a + i + 1] : [a, a + i + 1, a + i])) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I)
  return metricUV(toCreasedNormals(g, o.crease ?? 0.6), o.grain ?? 'y')
}
/** Rounded rectangle in plan, counter-clockwise seen from above when lofted upward (x, z). */
export function roundRect(w: number, d: number, r: number, k = 5): V2[] {
  const p: V2[] = [], q = Math.min(r, w / 2, d / 2)
  for (const [cx, cz, a0] of [[w / 2 - q, -d / 2 + q, -90], [w / 2 - q, d / 2 - q, 0], [-w / 2 + q, d / 2 - q, 90], [-w / 2 + q, -d / 2 + q, 180]]) for (let i = 0; i <= k; i++) { const a = ((a0 + (90 * i) / k) * Math.PI) / 180; p.push([cx + Math.cos(a) * q, cz + Math.sin(a) * q]) }
  return p.reverse()
}

// ---- doors ------------------------------------------------------------------------------------------

export interface DoorStyle {
  t: number
  /** How far fronts stay inside the cabinet's edges, and the gap between two fronts */
  edge: number; gap: number
  door(w: number, h: number, uv: V2): Geo
  drawer(w: number, h: number, uv: V2): Geo
  upper?(w: number, h: number, uv: V2): Geo
}
/** Five-piece shaker front, centred on x/y, back at z=0. `s` = stile width. */
export function shaker(w: number, h: number, uv: V2 = [0, 0], s = 0.062, t = 0.02): Geo {
  const v = (x: number) => at(box(s, h, t, { bevel: 0.0014, grain: 'y', uv: [uv[0], uv[1] + x] }), x, 0, t / 2), r = (y: number) => at(box(w - 2 * s, s, t, { bevel: 0.0014, grain: 'x', uv: [uv[1], uv[0] + y] }), 0, y, t / 2)
  return merge([v(-(w - s) / 2), v((w - s) / 2), r(-(h - s) / 2), r((h - s) / 2), at(box(w - 2 * s + 0.004, h - 2 * s + 0.004, 0.006, { bevel: 0, grain: 'y', uv }), 0, 0, 0.007)])
}
/** The 1990s door: frame, bevelled raised panel, and on the uppers a cathedral arch. */
export function raisedPanel(w: number, h: number, uv: V2 = [0, 0], arch = 0, s = 0.056, t = 0.02): Geo {
  const iw = w - 2 * s, top = h / 2 - s, n = arch ? 22 : 1
  const curve = (x: number) => { const k = Math.min(1, Math.abs(x) / (iw * 0.36)); return top - arch + arch * Math.cos((k * Math.PI) / 2) ** 1.4 }
  const xs = Array.from({ length: n + 1 }, (_, i) => -iw / 2 + (iw * i) / n)
  const stile = (x: number) => at(box(s, h, t, { bevel: 0.0035, grain: 'y', uv: [uv[0], uv[1] + x] }), x, 0, t / 2)
  const head = at(extrude([...xs.map((x) => [x, curve(x)] as V2), [iw / 2, h / 2], [-iw / 2, h / 2]], t, { bevel: 0.003, grain: 'x' }), 0, 0, t / 2)
  const c = 0.003, field = new THREE.Shape([[-iw / 2 + c, -top + c], [iw / 2 - c, -top + c], ...xs.slice().reverse().map((x) => [x * (1 - (2 * c) / iw), curve(x) - c] as V2)].map(([a, b]) => new THREE.Vector2(a, b)))
  const slope = Math.min(0.03, iw / 5, h / 6), raised = new THREE.ExtrudeGeometry(field, { depth: 0.001, bevelEnabled: true, bevelSize: slope, bevelOffset: -slope, bevelThickness: 0.009, bevelSegments: 1, curveSegments: 4 }); raised.translate(0, 0, 0.0075)
  return merge([stile(-(w - s) / 2), stile((w - s) / 2), at(box(iw, s, t, { bevel: 0.0035, grain: 'x', uv: [uv[1], uv[0]] }), 0, -(h - s) / 2, t / 2), metricUV(head, 'x', [uv[1], uv[0] + 0.3]), metricUV(raised, 'y', [uv[0], uv[1] + 0.21])])
}
export const SHAKER: DoorStyle = { t: 0.02, edge: 0.0015, gap: 0.003, door: (w, h, uv) => shaker(w, h, uv), drawer: (w, h, uv) => shaker(w, h, uv, h < 0.2 ? 0.042 : 0.062) }
/** Slab fronts with a hairline reveal, grain running vertically: the oak island */
export const SLAB: DoorStyle = { t: 0.02, edge: 0.0015, gap: 0.003, door: (w, h, uv) => at(box(w, h, 0.02, { grain: 'y', uv }), 0, 0, 0.01), drawer: (w, h, uv) => at(box(w, h, 0.02, { grain: 'y', uv }), 0, 0, 0.01) }
export const RAISED: DoorStyle = {
  t: 0.02, edge: 0.018, gap: 0.03, door: (w, h, uv) => raisedPanel(w, h, uv), upper: (w, h, uv) => raisedPanel(w, h, uv, Math.min(0.045, w * 0.16)),
  drawer: (w, h, uv) => at(box(w, h, 0.02, { bevel: 0.006, grain: 'x', uv }), 0, 0, 0.01),
}

// ---- cabinets ---------------------------------------------------------------------------------------

export interface Pull { p: V3; vertical: boolean }
/** Rows of fronts from the top down. h omitted = share what is left. */
export interface Row { h?: number; n?: number; kind?: 'door' | 'drawer' | 'open'; /** single doors: side of the pull */ pull?: 'l' | 'r' | 'none' }
export interface CabinetOptions { w: number; y0: number; y1: number; d: number; rows: Row[]; toe?: number; style?: DoorStyle; /** pulls near the bottom edge, as on wall cabinets */ upper?: boolean; seed?: number; sides?: Axis }

/** Returns the geometry (groups: finish, reveal) and where the pulls go. Origin: left edge, floor, wall. */
export function cabinet(o: CabinetOptions): { geo: Geo; pulls: Pull[] } {
  const st = o.style ?? SHAKER, toe = o.toe ?? 0, y0 = o.y0 + toe, h = o.y1 - y0, seed = o.seed ?? 1, pulls: Pull[] = [], gap = st.gap
  const body: Geo[] = [at(box(o.w, h, o.d, { bevel: 0.0008, grain: 'y', uv: [seed * 0.37, seed * 0.61] }), o.w / 2, y0 + h / 2, o.d / 2)]
  if (toe) body.push(at(box(o.w, toe, o.d - 0.075, { bevel: 0, grain: 'x' }), o.w / 2, o.y0 + toe / 2, (o.d - 0.075) / 2))
  const free = o.rows.filter((r) => r.h === undefined).length, used = o.rows.reduce((a, r) => a + (r.h ?? 0), 0), H = h - 2 * st.edge - gap * (o.rows.length - 1)
  let y = o.y1 - st.edge
  o.rows.forEach((r, j) => {
    const rh = r.h ?? (H - used) / free, n = r.n ?? 1, fw = (o.w - 2 * st.edge - gap * (n - 1)) / n, kind = r.kind ?? 'door', cy = y - rh / 2
    if (kind !== 'open') for (let i = 0; i < n; i++) {
      const cx = st.edge + fw / 2 + i * (fw + gap), uv: V2 = [((seed * 7 + i * 3 + j * 5) * 0.313) % 2.4, ((seed * 5 + i * 2 + j) % 5) * 0.2 + 0.1 * ((seed + i) % 2)]
      body.push(at((kind === 'drawer' ? st.drawer : o.upper && st.upper ? st.upper : st.door)(fw, rh, uv), cx, cy, o.d))
      if (r.pull === 'none') continue
      const z = o.d + st.t
      if (kind === 'drawer') pulls.push({ p: [cx, cy, z], vertical: false })
      else { const right = n > 1 ? i % 2 === 0 : r.pull !== 'l', px = cx + (right ? 1 : -1) * (fw / 2 - 0.034); pulls.push({ p: [px, o.upper ? cy - rh / 2 + 0.115 : cy + rh / 2 - 0.115, z], vertical: true }) }
    }
    y -= rh + gap
  })
  // Dark backing seen through the hairline gaps of overlay fronts; a face-frame cabinet shows its frame instead
  const face = gap < 0.01 ? o.w - 0.003 : 0.001, reveal = at(box(face, h - 0.003, 0.001, { bevel: 0 }), o.w / 2, y0 + h / 2, o.d + 0.0006)
  return { geo: groups([merge(body), reveal]), pulls }
}

/** Slim square-ended bar pull on two posts, centred, standing off along +z. Long axis x. */
export function barPull(len = 0.16, r = 0.0055): Geo {
  const z = 0.032, post = (x: number) => at(cyl(r * 0.8, r * 0.8, z, 12, 'z'), x, 0, z / 2)
  return merge([at(cyl(r, r, len, 16, 'x', 0.001), 0, 0, z), post(-len * 0.36), post(len * 0.36), at(cyl(r * 1.5, r * 1.5, 0.003, 16, 'z'), -len * 0.36, 0, 0.0015), at(cyl(r * 1.5, r * 1.5, 0.003, 16, 'z'), len * 0.36, 0, 0.0015)])
}

// ---- stone ------------------------------------------------------------------------------------------

/** Horizontal slab from an outline in plan (x, z), top surface at y=0. */
export function slab(outline: V2[], t: number, holes: V2[][] = [], uv: V2 = [0, 0]): Geo {
  const g = extrude(outline, t, { bevel: 0.0035, holes }); g.rotateX(Math.PI / 2); g.translate(0, -t / 2, 0)
  return metricUV(g, 'x', uv)
}
export const rect = (x0: number, z0: number, x1: number, z1: number): V2[] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]

/** Island stone: top plus waterfall legs with the pattern folded over the mitre. Centred in x/z, floor at y=0. */
export function waterfall(L: number, D: number, H: number, t: number, uv: V2 = [0, 0]): Geo {
  // one piece in section, so the faces meet in a true mitre; the outer corners are eased like all other edges
  const e = 0.003, h = L / 2, i0 = h - t, g = extrude([[-h, 0], [-i0, 0], [-i0, H - t], [i0, H - t], [i0, 0], [h, 0], [h, H - e], [h - e, H], [-h + e, H], [-h, H - e]], D, { bevel: 0.003 })
  const p = g.attributes.position, n = g.attributes.normal, q = g.attributes.uv as THREE.BufferAttribute
  for (let i = 0; i < p.count; i += 3) {
    // the whole triangle goes to one face of the slab: top, legs, or the narrow front and back
    const mx = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3, my = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3, nz = Math.abs(n.getZ(i)) > 0.7, leg = nz ? my < H - Math.min(t, h - Math.abs(mx) + 0.002) : Math.abs(n.getX(i)) > 0.71, side = Math.sign(mx), sz = Math.sign(n.getZ(i))
    for (let j = i; j < i + 3; j++) {
      const drop = H - p.getY(j), x = p.getX(j)
      q.setXY(j, (leg ? side * (h + drop) : x) + uv[0], (nz ? sz * (D / 2 + (leg ? h - Math.abs(x) : drop)) : p.getZ(j)) + uv[1])
    }
  }
  return g
}

// ---- hood -------------------------------------------------------------------------------------------

/** Swept plaster hood, centred in x against z=0, from y0 up to y1. Pair with hoodBand. */
export function sweptHood(w: number, d: number, y0: number, y1: number, topW: number, topD: number): Geo {
  const ring = (hw: number, dd: number, y: number): V3[] => { const r = 0.035, p: V3[] = [[-hw, y, 0], [-hw, y, dd - r]]; for (let i = 1; i <= 5; i++) { const a = (i / 5) * Math.PI * 0.5; p.push([-hw + r - Math.cos(a) * r, y, dd - r + Math.sin(a) * r]) } for (let i = 0; i <= 4; i++) { const a = (1 - i / 5) * Math.PI * 0.5; p.push([hw - r + Math.cos(a) * r, y, dd - r + Math.sin(a) * r]) } p.push([hw, y, dd - r], [hw, y, 0]); return p }
  const n = 18, rings = Array.from({ length: n + 1 }, (_, i) => { const k = i / n, e = 1 - (1 - k) ** 2.6; return ring((w + (topW - w) * e) / 2, d + (topD - d) * e, y0 + (y1 - y0) * k) })
  return loft(rings, { crease: 0.9, grain: 'x' })
}
/** Wood band around the foot of the hood, mitred, with a slim bead under it. */
export function hoodBand(w: number, d: number, y: number, h: number, t = 0.022): Geo {
  const bar = (hh: number, tt: number, yy: number) => [at(box(w + 2 * tt, hh, tt, { bevel: 0.002, grain: 'x' }), 0, yy, d + tt / 2), at(box(tt, hh, d, { bevel: 0.002, grain: 'z' }), -w / 2 - tt / 2, yy, d / 2), at(box(tt, hh, d, { bevel: 0.002, grain: 'z' }), w / 2 + tt / 2, yy, d / 2)]
  return merge([...bar(h, t, y + h / 2), ...bar(0.018, t + 0.012, y + h + 0.004), ...bar(0.014, t + 0.008, y + 0.007)])
}
export { mergeVertices }
