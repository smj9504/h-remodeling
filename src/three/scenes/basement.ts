import * as THREE from 'three'
import type { BuildContext, Lamp, SceneDef, SceneInstance } from '../engine/types'
import { lerp, seg, smooth, stagger, type FieldItem, type PartTiming } from '../engine/stage'
import type { LitMaterial } from '../engine/materials'
import { at, box, cyl, extrude, lathe, merge, metricUV, pipe, plane, rng, softBox, tube, wall, type V3 } from '../kit/geo'
import { batts, casing, circle, crownRun, doorSlab, jamb, panel, plate, PROFILES, sheathing, skin, studs, trimRun, wallFrame, windowUnit, yardRing, type Opening } from '../kit/envelope'
import { blueprint } from '../kit/blueprint'
import * as job from '../kit/jobsite'
import * as F from '../kit/furniture'
import { glowLayer, Parts, wash } from '../kit/furniture'
import { PlanarReflection } from '../kit/bath'
import { PLAN, REAR_SUN } from './house-plan'

const R = PLAN.basement.room, WIN = PLAN.basement.north.windows[0], DOOR = PLAN.basement.north.doors[0]
/** Finished floor, dropped ceiling, tray ceiling, underside of the old joists and of the subfloor above */
const FF = 0.012, LOW = 2.22, HIGH = 2.46, JOIST = 2.5, DECK = 2.735
/** Steel beam line, column spots, partition in front of the mechanical room */
const BEAM = 0.8, POSTS = [2.6, -1.15], MECH = 2.45
/** Stairs climb west along the south wall: first riser, top riser, inner face, width */
const ST = { x0: 3, x1: -0.6, z: 2.85, rise: 0.19, run: 3.6 / 14, n: 14 }
const WELL: Opening = [ST.x1 - R[0], ST.z - R[2], 2.6 - R[0], R[5] - R[2]]
const TRAY = { x0: -3.6, x1: 3.6, z0: -3.4, z1: 0.04 }

/** The build schedule. One place to read the order of trades. */
const T = {
  junk: [0.3, 0.37], blanket: [0.335, 0.385], grind: [0.365, 0.405], film: [0.4, 0.445],
  frame: [0.44, 0.53], rough: [0.5, 0.56], batts: [0.545, 0.585], board: [0.575, 0.64], mud: [0.635, 0.665], paint: [0.665, 0.71],
  floor: [0.7, 0.772], trim: [0.765, 0.805], built: [0.785, 0.85], light: [0.84, 0.9], furnish: [0.85, 0.915],
} satisfies Record<string, [number, number]>
/** Hidden layers go once they are covered: studs behind board, board behind mud, the rest behind paint */
const BOARDED = 0.645, MUDDED = 0.668, HIDE = 0.712
type Win = [number, number]
const part = (w: Win, i: number, n: number, len = 0.45) => stagger(i, n, w[0], w[1], len)
const lit = (p: number) => smooth(seg(p, ...(T.light as Win)))

export const basement: SceneDef = {
  id: 'basement',
  // Taller than the finished ceiling so bounced light also reaches the open joists
  room: [R[0], R[1], R[2], R[3], 2.76, R[5]],
  build(ctx) {
    const k = kit(ctx)
    shell(k); services(k); clutter(k); jobsite(k); outside(k)
    build(k)
    if (ctx.style === 'gym') gym(k); else { mediaWall(k); wetBar(k); if (ctx.style === 'bar') games(k); else { island(k); living(k) } }
    dressing(k)
    return story(k)
  },
}

type Kit = ReturnType<typeof kit>
/** Shared materials and shorthands for the whole scene. */
function kit({ mats: m, stage, style, density }: BuildContext) {
  const dark = style === 'bar'
  /** Emissive material that fades up with the finished lighting */
  const glow = (color: string, v: number, o: { side?: THREE.Side; base?: string } = {}) => {
    const g = m.copy(m.plain({ color: o.base ?? '#000000', emissive: color, emissiveIntensity: v, side: o.side, rough: 0.8 }))
    stage.tween((p) => { g.emissiveIntensity = v * lit(p) }); return g
  }
  const M = {
    paint: m.surface('drywall', { color: dark ? '#3a4744' : '#ebe8e2' }), ceiling: m.surface('drywall', { color: dark ? '#e6e1d7' : '#f4f3ef' }), trim: m.plain({ color: dark ? '#33403d' : '#f4f2ec', rough: 0.38 }),
    oak: dark ? m.surface('walnut') : m.surface('oakNatural', { rough: 1.1 }), cabinet: m.plain({ color: dark ? '#232a29' : '#474b43', rough: 0.45 }), quartz: m.surface('quartzWhite'), stone: m.surface('marbleGreige', { color: dark ? '#6e685f' : '#c9c1b4', rough: 1.6 }),
    brass: m.surface('brushed', { color: '#c79a56', rough: 0.9 }), black: m.plain({ color: '#141414', rough: 0.42, metal: 0.3 }), steel: m.surface('brushed', { color: '#cdd0d2' }), void: m.plain({ color: '#0a0a0a', rough: 0.9 }),
    joist: m.surface('pine', { color: '#b9a893' }), pine: m.surface('pine'), block: m.surface('cmu'), zinc: m.surface('galvanized'), pvc: m.plain({ color: '#e9e6dc', rough: 0.35 }), copper: m.surface('brushed', { color: '#b8693c', rough: 1.2 }), iron: m.plain({ color: '#2a2a2b', rough: 0.55, metal: 0.3 }),
  }
  const led = glow('#ffcf9a', 9), shade = glow('#ffd9ae', 1.35, { side: THREE.DoubleSide, base: '#cbbfae' })
  /** Put parts or an object on the timeline at a spot in the room (or in a wall group) */
  const place = (o: Parts | THREE.Object3D, t: PartTiming = {}, pos: V3 = [0, 0, 0], ry = 0, parent?: THREE.Object3D) => {
    const g = o instanceof Parts ? o.group(stage) : o; g.position.set(...pos); g.rotation.y = ry
    return stage.add(g, t, parent)
  }
  return { m, stage, style, density, M, glow, led, shade, place, frames: { n: wallFrame(stage, R, 'n'), s: wallFrame(stage, R, 's'), e: wallFrame(stage, R, 'e'), w: wallFrame(stage, R, 'w'), bar: wallFrame(stage, [R[0], 0, R[2], ST.x1, HIGH, MECH], 's'), nib: wallFrame(stage, [ST.x1, 0, MECH, 4, HIGH, ST.z], 'w'), stair: wallFrame(stage, [ST.x1, 0, R[2], ST.x0, HIGH, ST.z], 's') } }
}

/** One-sided ceiling panel facing down at height y, holes in metres from the north-west corner. */
function lid(x0: number, z0: number, x1: number, z1: number, holes: Opening[] = []): THREE.BufferGeometry {
  const g = panel(x1 - x0, z1 - z0, holes); g.rotateX(Math.PI / 2); g.translate(x0, 0, z0)
  return metricUV(g, 'x')
}
/** Rectangle minus holes, as rectangles. Used to lay out drywall sheets. */
const cut = (r: Opening, holes: Opening[]): Opening[] => holes.reduce((l, h) => l.flatMap(([a, b, c, d]) => {
  if (h[0] >= c || h[2] <= a || h[1] >= d || h[3] <= b) return [[a, b, c, d] as Opening]
  const y0 = Math.max(b, h[1]), y1 = Math.min(d, h[3])
  return ([[a, b, c, h[1]], [a, h[3], c, d], [a, y0, h[0], y1], [h[2], y0, c, y1]] as Opening[]).filter((q) => q[2] - q[0] > 0.01 && q[3] - q[1] > 0.01)
}), [r])
/** 4x8 sheets covering w x h around the openings */
const sheets = (w: number, h: number, holes: Opening[], sw = 1.2192, sh = 2.4384) => Array.from({ length: Math.ceil(w / sw - 0.02) }, (_, i) => Array.from({ length: Math.ceil(h / sh - 0.02) }, (_, j) => cut([i * sw, j * sh, Math.min(w, (i + 1) * sw) - 0.002, Math.min(h, (j + 1) * sh) - 0.002], holes).map((r) => ({ r, i, j })))).flat(2)
/** Flat polygon in the XY plane, facing +z */
const poly = (pts: [number, number][]) => metricUV(new THREE.ShapeGeometry(new THREE.Shape(pts.map(([a, b]) => new THREE.Vector2(a, b)))), 'x')

// ---- the house that is always there -----------------------------------------------------------------

function shell({ m, stage, M, frames }: Kit) {
  const { x1, z } = ST, W = R[3] - R[0], D = R[5] - R[2], L = 0.2
  const ops = { n: [WIN, DOOR], s: [], e: [], w: [] } as Record<string, Opening[]>
  for (const k of ['n', 's', 'e', 'w'] as const) sheathing(stage, { ...frames[k], h: 2.76 }, M.block, ops[k])
  // Slab: ground clean underneath, old surface on top until the grinder passes
  const slab = (mat: LitMaterial, y: number) => skin(stage, plane(W + 2 * L, D + 2 * L, 'y', { seg: [1, 1] }), mat, [0, y, 0])
  stage.add(slab(m.surface('concrete', { color: '#f1efec', k: [0.15, 0.25, 0, 0] }), 0))
  stage.wipe(slab(m.surface('slabOld'), 0.001), { dir: [-1, 0, 0.25], range: [-5, 5], out: T.grind as Win, rough: 0.12 })
  // Subfloor above with the stairwell cut out, and a light-tight cap over everything
  const hole: Opening = [WELL[0] + L, WELL[1] + L, WELL[2] + L, WELL[3] + L]
  const deck = skin(stage, lid(R[0] - L, R[2] - L, R[3] + L, R[5] + L, [hole]), m.surface('subfloor', { color: '#a58a66' }), [0, DECK, 0]); stage.add(deck)
  const cap = new THREE.Mesh(lid(R[0] - L, R[2] - L, R[3] + L, R[5] + L, [hole]), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, shadowSide: THREE.DoubleSide })); cap.position.y = DECK + 0.05; cap.castShadow = true; stage.group.add(cap)
  // Stairwell up to the main floor: inward-facing shaft with daylight from the hall at the top. It stands inside the dining room, so it is only drawn for a camera below that floor.
  const cx = (x1 + 2.6) / 2, cz = (z + R[5]) / 2, w = 2.6 - x1, d = R[5] - z, top = 4.9, hall = m.surface('drywall', { color: '#d8d0c2' })
  const side = (sw: number, p: V3, ry: number, y0: number) => at(panel(sw, top - y0).translate(-sw / 2, 0, 0), p[0], y0, p[2], 0, ry, 0)
  const shaft = [skin(stage, merge([side(w, [cx, 0, R[5] - 0.001], Math.PI, DECK), side(w, [cx, 0, z], 0, DECK), side(d, [2.6, 0, cz], -Math.PI / 2, DECK), side(d, [x1, 0, cz], Math.PI / 2, 2.85)]), hall), skin(stage, lid(x1, z, 2.6, R[5]), m.plain({ color: '#d8d0c2', emissive: '#ffe2bd', emissiveIntensity: 0.55 }), [0, top, 0])]
  for (const o of shaft) stage.add(o).onBeforeRender = (_r, _s, cam) => o.geometry.setDrawRange(0, cam.matrixWorld.elements[13] < stage.group.position.y - PLAN.basement.origin[1] ? Infinity : 0)

  // Joists front to back, lapped over the steel beam; headers frame the stairwell
  const J: FieldItem[] = [], len = 4.72, sp = 0.4064
  for (let i = 0; i <= 20; i++) {
    const x = R[0] + 0.06 + i * sp, inWell = x > x1 - 0.02 && x < 2.62
    J.push({ p: [x, (JOIST + DECK) / 2, -3.92 + len / 2], color: ['#ffffff', '#ecdcc8', '#dcc6a8'][i % 3] })
    const z0 = 0.72, z1 = inWell ? z - 0.08 : 3.92; J.push({ p: [x + 0.04, (JOIST + DECK) / 2, (z0 + z1) / 2], s: [1, 1, (z1 - z0) / len], color: ['#f4e6d2', '#ffffff', '#e2cdb0'][i % 3] })
  }
  stage.field(box(0.038, DECK - JOIST, len, { bevel: 0.0015, grain: 'z' }), M.joist, J, { uvJitter: [2.4, 0.6] })
  const hd = new Parts(), rim = DECK - JOIST, ry = (JOIST + DECK) / 2
  for (const q of [0.06, 0.02]) hd.add(M.joist, at(box(2.6 - x1 + 0.1, rim, 0.038, { grain: 'x' }), cx, ry, z - q))
  hd.add(M.joist, at(box(0.038, rim, d + 0.1, { grain: 'z' }), x1 - 0.02, ry, cz), at(box(0.038, rim, d + 0.1, { grain: 'z' }), 2.62, ry, cz))
  for (const s of [-1, 1]) hd.add(M.joist, at(box(W + 0.2, rim, 0.038, { grain: 'x' }), 0, ry, s * 3.9), at(box(0.038, rim, D + 0.2, { grain: 'z' }), s * 4.25, ry, 0), at(box(W + 0.2, 0.038, 0.14, { grain: 'x' }), 0, JOIST - 0.02, s * 3.9), at(box(0.14, 0.038, D + 0.2, { grain: 'z' }), s * 4.25, JOIST - 0.02, 0))
  const X: FieldItem[] = []
  for (let i = 0; i < 20; i++) for (const q of [-1.5, 1.85]) for (const s of [1, -1]) X.push({ p: [R[0] + 0.06 + (i + 0.5) * sp + (q > 0 ? 0.04 : 0), ry, q + s * 0.022], r: [0, 0, s * 0.5] })
  stage.field(box(0.42, 0.06, 0.018), M.joist, X, { uvJitter: [2, 0.5] })
  stage.add(hd.group(stage))
  // Steel: W8 beam and pipe columns in old grey paint
  const st = new Parts(), primer = m.plain({ color: '#5b5f60', rough: 0.55, metal: 0.25 }), I: [number, number][] = [[-0.065, 0], [0.065, 0], [0.065, 0.013], [0.005, 0.013], [0.005, 0.187], [0.065, 0.187], [0.065, 0.2], [-0.065, 0.2], [-0.065, 0.187], [-0.005, 0.187], [-0.005, 0.013], [-0.065, 0.013]]
  const web = extrude(I, W + 0.2); web.rotateY(Math.PI / 2); st.add(primer, at(metricUV(web, 'x'), 0, JOIST - 0.2, BEAM))
  for (const x of POSTS) st.add(primer, at(cyl(0.0445, 0.0445, JOIST - 0.212, 32), x, (JOIST - 0.2) / 2, BEAM), at(box(0.2, 0.012, 0.13), x, JOIST - 0.206, BEAM), at(box(0.2, 0.012, 0.2), x, 0.006, BEAM), at(cyl(0.011, 0.011, 0.03, 6), x - 0.075, 0.02, BEAM + 0.07), at(cyl(0.011, 0.011, 0.03, 6), x + 0.075, 0.02, BEAM - 0.07))
  stage.add(st.group(stage), { out: [0.85, 0.851] })
}

/** Ducts, pipes, wiring, water heater and furnace. They stay; the new walls and soffits swallow them. */
function services({ m, stage, M }: Kit) {
  const p = new Parts(), y = 2.28, h = 0.2, tz = 0.38, bay = (x: number) => R[0] + 0.06 + (Math.round((x - R[0]) / 0.4064 - 0.65) + 0.5) * 0.4064, fx = bay(-3.45), fz = 3.2
  // Trunk duct beside the beam in 4 ft sections, fed from the furnace plenum through a joist bay; branches run north
  for (let i = 0; i < 6; i++) p.add(M.zinc, at(box(1.19, h, 0.5, { bevel: 0.004, uv: [i * 0.3, i * 0.17] }), -3 + i * 1.2, y + h / 2, tz), at(box(0.035, h + 0.02, 0.52, { bevel: 0.003 }), -2.4 + i * 1.2, y + h / 2, tz))
  p.add(M.zinc, at(box(0.33, 0.2, 3.1, { bevel: 0.004, grain: 'z' }), fx, 2.62, 1.7), at(box(0.52, 0.98, 0.56, { bevel: 0.006 }), fx, 1.98, fz), at(box(0.55, 0.03, 0.6, { bevel: 0.003 }), fx, 1.5, fz), at(box(0.24, 1.9, 0.56, { bevel: 0.006 }), fx + 0.42, 1.35, fz), at(box(0.5, 0.42, 0.5, { bevel: 0.006 }), fx + 0.4, 0.24, fz))
  for (const x of [-1.24, 0.38, 2.42, 3.64].map(bay)) { p.add(M.zinc, pipe([[x, 2.46, tz], [x, 2.6, tz], [x, 2.6, -3.5], [x, 2.735, -3.5]], 0.074, 0.12, 20), at(cyl(0.09, 0.09, 0.03, 24), x, 2.485, tz)); for (let z = -0.6; z > -3.2; z -= 1.05) p.add(M.zinc, at(cyl(0.0765, 0.0765, 0.03, 24, 'z'), x, 2.6, z)) }
  // White PVC drains hung under the joists, with couplings at the joints
  const pv = (q: Parts, pts: V3[], r: number) => {
    q.add(M.pvc, pipe(pts, r, r * 1.7, 18))
    pts.slice(1, -1).forEach((c, i) => { for (const e of [pts[i], pts[i + 2]]) { const d = new THREE.Vector3(e[0] - c[0], e[1] - c[1], e[2] - c[2]); if (d.length() < 0.12) continue; d.normalize(); q.add(M.pvc, at(cyl(r * 1.16, r * 1.16, 0.045, 20, Math.abs(d.x) > 0.7 ? 'x' : Math.abs(d.y) > 0.7 ? 'y' : 'z'), c[0] + d.x * r * 2.2, c[1] + d.y * r * 2.2, c[2] + d.z * r * 2.2)) } })
  }
  pv(p, [[0.18, 2.73, -3.55], [0.18, 2.36, -3.55], [-4.205, 2.3, -3.55], [-4.205, 0, -3.55]], 0.045)
  const low = new Parts(), high = new Parts()
  pv(low, [[-0.95, 2.73, -0.5], [-0.95, 2.41, -0.5], [-0.95, 2.36, -3.3], [-1.2, 2.33, -3.55]], 0.041); pv(low, [[-2.05, 2.73, -1.05], [-2.05, 2.36, -1.05], [-1.78, 2.36, -1.05], [-1.78, 2.44, -1.05], [-1.42, 2.44, -1.3], [-1.42, 2.4, -2.1], [-0.95, 2.385, -2.4]], 0.027); pv(low, [[1.35, 2.73, -2.3], [1.35, 2.42, -2.3], [-0.95, 2.38, -2.3]], 0.027)
  // The low branches would hang through the new tray, so the plumber moves them up into the joist bays
  for (const [x, z, r] of [[-0.95, -0.5, 0.041], [-2.05, -1.05, 0.03], [0.05, -2.3, 0.03]]) pv(high, [[bay(x), 2.73, z], [bay(x), 2.63, z], [bay(x), 2.59, -3.55], [bay(x), 2.36, -3.55]], r)
  stage.add(low.group(stage), { out: [0.505, 0.525], to: [0.2, -0.7, -0.5] }); stage.add(high.group(stage), { in: [0.52, 0.545], from: [0, -0.6, 0], out: [HIDE, HIDE + 0.001] })
  p.add(M.pvc, at(cyl(0.06, 0.06, 0.08, 20), -4.205, 0.42, -3.55), at(cyl(0.048, 0.048, 0.07, 20, 'z'), -4.205, 0.5, -3.49))

  // Water heater, furnace and panel in the south-west corner
  const wx = -2.02, wz = 3.12, jacket = m.plain({ color: '#cbc6ba', rough: 0.32 }), grey = m.plain({ color: '#8f959a', rough: 0.4, metal: 0.2 })
  p.add(jacket, at(lathe([[0, 0.05], [0.25, 0.05], [0.265, 0.062], [0.265, 1.46], [0.25, 1.49], [0.1, 1.515], [0, 1.515]], 48), wx, 0, wz)).add(M.iron, at(cyl(0.24, 0.25, 0.05, 32), wx, 0.025, wz), at(softBox(0.13, 0.14, 0.09, 0.015), wx, 0.32, wz - 0.3))
  p.add(m.plain({ color: '#b9302a', rough: 0.5 }), at(cyl(0.022, 0.022, 0.012, 20, 'z'), wx, 0.36, wz - 0.355)).add(m.plain({ color: '#f2efe6', rough: 0.6 }), at(sticker(0.13, 0.2), wx, 1.05, wz, 0, 0.5), at(sticker(0.1, 0.1), wx, 0.82, wz, 0, 0.5)).add(m.plain({ color: '#e0b63a', rough: 0.6 }), at(sticker(0.13, 0.12), wx, 1.27, wz, 0, 0.5))
  p.add(M.zinc, at(lathe([[0.1, 0], [0.1, 0.03], [0.055, 0.09], [0.052, 0.1]], 28), wx, 1.55, wz), pipe([[wx, 1.62, wz], [wx, 2.12, wz], [-2.75, 2.18, 3.55], [-2.75, 2.2, 3.9]], 0.052, 0.11, 20)).add(M.copper, pipe([[wx + 0.24, 1.38, wz], [wx + 0.3, 1.38, wz], [wx + 0.3, 0.16, wz]], 0.0111, 0.03, 10))
  p.add(grey, at(box(0.53, 1.45, 0.72, { bevel: 0.008 }), fx, 0.76, fz), at(box(0.5, 0.62, 0.012, { bevel: 0.005 }), fx, 1.12, fz - 0.365), at(box(0.5, 0.66, 0.012, { bevel: 0.005 }), fx, 0.44, fz - 0.365), at(box(0.34, 0.76, 0.1, { bevel: 0.006 }), -4.21, 1.45, 2.8, 0, Math.PI / 2), at(box(0.3, 0.7, 0.012, { bevel: 0.004 }), -4.158, 1.45, 2.8, 0, Math.PI / 2))
  for (let i = 0; i < 9; i++) p.add(M.void, at(box(0.36, 0.008, 0.004, { bevel: 0 }), fx, 1.2 + i * 0.022, fz - 0.371), at(box(0.36, 0.008, 0.004, { bevel: 0 }), fx, 0.26 + i * 0.022, fz - 0.371))
  p.add(M.pvc, pipe([[fx + 0.3, 0.3, 2.86], [fx + 0.72, 0.3, 2.86], [fx + 0.72, 0.02, 2.86], [fx + 0.72, 0.02, 3.7]], 0.011, 0.03, 10))

  // Copper supply pair along the beam, black iron gas line
  for (const q of [0, 1]) p.add(M.copper, pipe([[wx + 0.09 - q * 0.18, 1.5, wz], [wx + 0.09 - q * 0.18, 2.44, wz], [wx + 0.09 - q * 0.18, 2.44, 1.02 + q * 0.06], [3.95, 2.44, 1.02 + q * 0.06]], 0.0111, 0.03, 10))
  p.add(M.copper, pipe([[0.9, 2.44, 1.02], [0.9, 2.48, 1.02], [0.9, 2.48, 1.5]], 0.0111, 0.03, 10)).add(M.iron, pipe([[wx - 0.1, 0.32, wz - 0.3], [wx - 0.45, 0.32, wz - 0.3], [wx - 0.45, 2.45, wz - 0.3], [4.1, 2.45, wz - 0.3]], 0.017, 0.035, 12))
  // Cable runs stapled across the joists and dropping into the panel
  const r = rng(4), nm = m.plain({ color: '#e7dfc6', rough: 0.6 }), ye = m.plain({ color: '#d8b43c', rough: 0.6 })
  ;[-0.55, -0.62, 2.0, 2.07, -2.7, 2.14].forEach((z, k) => { const pts: V3[] = []; for (let x = -4.1; x <= 3.9; x += 0.4064) pts.push([x, JOIST - 0.008 - r() * 0.022, z + (r() - 0.5) * 0.05]); p.add(k % 3 === 1 ? ye : nm, tube(pts, 0.0048, { radial: 5, seg: 90 })) })
  for (let i = 0; i < 7; i++) p.add(i % 3 === 1 ? ye : nm, tube([[-4.21, 1.8, 2.73 + i * 0.02], [-4.21, 2.25, 2.72 + i * 0.03], [-4.15, 2.48, 2.7 + i * 0.045], [-3.9, 2.49, 2.2 - i * 0.03]], 0.005, { radial: 5, seg: 16 }))
  stage.add(p.group(stage), { out: [HIDE, HIDE + 0.001] })
  // Two bare bulbs on porcelain sockets
  const s = new Parts(), bulb = m.copy(m.plain({ color: '#fff2dc', emissive: '#ffcf94', emissiveIntensity: 30 }))
  for (const [x, z] of BULBS) s.add(m.plain({ color: '#e8e4d8', rough: 0.3 }), at(lathe([[0, 0], [0.055, 0], [0.055, -0.014], [0.03, -0.024], [0.026, -0.05], [0, -0.05]], 32), x, JOIST, z)).add(bulb, at(lathe([[0, -0.118], [0.018, -0.115], [0.0295, -0.095], [0.026, -0.072], [0.014, -0.05], [0, -0.05]], 24, 1.4), x, JOIST, z))
  stage.tween((p) => { bulb.emissiveIntensity = p < 0.5 ? 30 : 0.4 })
  stage.add(s.group(stage), { out: [0.54, 0.56], to: [0, -0.3, 0] })
}
const BULBS: [number, number][] = [[1.4, -0.95], [-2.26, -1.4]]
/** Sticker wrapped on the front of the water heater jacket */
const sticker = (w: number, h: number) => { const g = new THREE.CylinderGeometry(0.2662, 0.2662, h, 10, 1, true, Math.PI - w / 0.532, w / 0.266); return metricUV(g, 'x') }

// ---- before -----------------------------------------------------------------------------------------

function clutter({ m, stage, M, frames, place }: Kit) {
  const r = rng(12), out = (i: number, n = 9): PartTiming => ({ out: part(T.junk as Win, i, n, 0.3), to: [1.2, 0.35, -3.2] })
  // Foil insulation blankets over the top half of the block
  const bl = blanket(), hang = (g: THREE.Group, xs: [number, number][], y = 1.86) => stage.field(bl, m.surface('foilBlanket', { side: THREE.DoubleSide }), xs.map(([a, b], i) => ({ p: [(a + b) / 2, y + (r() - 0.5) * 0.02, -0.112] as V3, s: [(b - a) / 1.22, 1, 1] as V3, out: part(T.blanket as Win, i, xs.length, 0.5) })), { to: [0, -1.5, 0.55], uvJitter: [0, 1.3] }, g)
  const bays = (a: number, b: number) => { const n = Math.max(1, Math.round((b - a) / 1.22)); return Array.from({ length: n }, (_, i) => [a + ((b - a) * i) / n, a + ((b - a) * (i + 1)) / n] as [number, number]) }
  hang(frames.w.g, bays(-0.1, 7.7).filter((_, i) => i > 0)); hang(frames.s.g, bays(-0.1, 8.4)); hang(frames.n.g, [...bays(-0.1, WIN[0] - 0.12), ...bays(WIN[2] + 0.12, DOOR[0] - 0.12), ...bays(DOOR[2] + 0.12, 8.4)])
  // Old steel-framed window and a tired aluminium slider
  const old = m.plain({ color: '#8b867a', rough: 0.5, metal: 0.35 }), wo = windowUnit(stage, WIN, { cols: 2, rows: 1, depth: 0.19, frame: old })
  const gone = new Parts().put(new Parts().from(wo), [WIN[0], WIN[1], -0.19]).put(new Parts().from(slider(stage, old, m.glass({ tint: '#c9cdb8', opacity: 0.3, rough: 0.12 }), 0.19)), [DOOR[0], 0, -0.19])
  for (const o of [WIN, DOOR]) gone.add(m.plain({ color: '#6d6a63', rough: 0.8 }), jamb(o, 0.12, 0.03).translate(0, 0, -0.11))
  stage.add(gone.group(stage), { out: [0.43, 0.447], to: [0, 0, 0.3] }, frames.n.g)

  // Open-tread stairs on two notched 2x12s, 2x4 rail
  const tr: FieldItem[] = [], s = new Parts(), a = Math.atan2(2.85, 3.6), L = Math.hypot(3.6, 2.85)
  for (let i = 0; i < ST.n; i++) tr.push({ p: [ST.x0 - (i + 0.5) * ST.run, (i + 1) * ST.rise - 0.019, ST.z + 0.475], out: part([0.6, 0.66], i, ST.n, 0.3), color: ['#d9c3a2', '#cdb48f', '#e0ccb0'][i % 3] })
  stage.field(box(0.27, 0.038, 0.93, { bevel: 0.004, grain: 'z' }), M.pine, tr, { to: [0.2, 0.3, -0.7], uvJitter: [2, 0.5] })
  for (const z of [ST.z + 0.03, R[5] - 0.03]) s.add(M.joist, at(box(L + 0.1, 0.286, 0.038, { grain: 'x' }), (ST.x0 + ST.x1) / 2 + 0.02, 1.425 - 0.13, z, 0, 0, -a))
  stage.add(s.group(stage))
  const rail = new Parts()
  for (const x of [2.95, 1.9]) rail.add(M.pine, at(box(0.038, 1.05, 0.089, { grain: 'y' }), x, (ST.x0 - x) * 0.7917 + 0.5, ST.z - 0.02))
  rail.add(M.pine, at(box(2.1, 0.089, 0.038, { grain: 'x' }), 2.15, 0.673 + 0.98, ST.z - 0.055, 0, 0, -a))
  stage.add(rail.group(stage), { out: [0.44, 0.47], to: [0.3, 0.2, -0.6] })

  // Workbench under a pegboard on the west wall
  const wb = new Parts(), top = 0.88
  wb.add(M.pine, at(box(1.9, 0.045, 0.6, { grain: 'x' }), 0, top, 0), at(box(1.8, 0.02, 0.5, { grain: 'x' }), 0, 0.28, 0), at(box(1.8, 0.09, 0.038, { grain: 'x' }), 0, top - 0.07, 0.25))
  for (const x of [-0.88, 0.88]) for (const z of [-0.24, 0.24]) wb.add(M.pine, at(box(0.089, top - 0.02, 0.089, { grain: 'y' }), x, (top - 0.02) / 2, z))
  wb.add(m.plain({ color: '#2f5a4a', rough: 0.45, metal: 0.3 }), at(softBox(0.2, 0.09, 0.12, 0.02), 0.62, top + 0.075, 0.18), at(box(0.05, 0.1, 0.14, { bevel: 0.008 }), 0.74, top + 0.1, 0.18), at(box(0.05, 0.1, 0.14, { bevel: 0.008 }), 0.67, top + 0.1, 0.18)).add(M.steel, at(cyl(0.009, 0.009, 0.24, 10), 0.86, top + 0.08, 0.18))
  wb.add(m.plain({ color: '#a03626', rough: 0.4 }), at(softBox(0.46, 0.22, 0.24, 0.02), -0.55, top + 0.135, -0.05)).add(M.black, at(box(0.18, 0.02, 0.03, { bevel: 0.006 }), -0.55, top + 0.27, -0.05))
  for (let i = 0; i < 5; i++) wb.add(m.plain({ color: ['#c9c4b6', '#7e8890', '#b7a27a', '#dad5c8', '#5f6d58'][i], rough: 0.4, metal: 0.3 }), at(cyl(0.05 + r() * 0.03, 0.05 + r() * 0.03, 0.13 + r() * 0.07, 22, 'y', 0.004), -0.75 + i * 0.33, 0.29 + 0.09, (r() - 0.5) * 0.2))
  place(wb, out(6), [-3.72, 0, -0.9], Math.PI / 2)

  // Wire shelving with bins and paint cans between window and slider
  const sh = new Parts(), chrome = m.plain({ color: '#9a9da0', rough: 0.4, metal: 0.7 })
  for (const x of [-0.6, 0.6]) for (const z of [-0.2, 0.2]) sh.add(chrome, at(box(0.035, 1.8, 0.035, { bevel: 0.002 }), x, 0.9, z))
  for (const y of [0.12, 0.66, 1.2, 1.76]) sh.add(m.plain({ color: '#7f8488', rough: 0.5, metal: 0.5 }), at(box(1.22, 0.035, 0.44, { bevel: 0.004 }), 0, y, 0))
  const bins = ['#4a5866', '#6d7a78', '#7d5348', '#b5b0a2']
  for (let i = 0; i < 6; i++) { const y = [0.14, 0.14, 0.68, 0.68, 1.22, 1.22][i], x = i % 2 ? 0.29 : -0.29; sh.add(m.plain({ color: bins[i % 4], rough: 0.45 }), at(softBox(0.48, 0.28 + (i % 3) * 0.04, 0.36, 0.03), x, y + 0.155 + (i % 3) * 0.02, 0), at(box(0.51, 0.02, 0.39, { bevel: 0.006 }), x, y + 0.31 + (i % 3) * 0.04, 0)) }
  for (let i = 0; i < 6; i++) sh.add(m.plain({ color: ['#d9d6cc', '#b9bcbd', '#c8b27c'][i % 3], rough: 0.35, metal: 0.5 }), at(cyl(0.084, 0.084, 0.19, 24, 'y', 0.005), -0.48 + i * 0.19, 1.78 + 0.095, (r() - 0.5) * 0.12, 0, r()))
  place(sh, out(4), [0.02, 0, -3.62], 0)

  // Cardboard boxes in drifts
  const boxes: [number, number, number, number, number][] = [[-3.35, 0, -2.75, 1.1, 0.15], [-3.3, 0.41, -2.78, 0.9, -0.2], [-2.62, 0, -2.95, 1, 0.5], [-3.6, 0, 1.05, 1.15, 0.05], [-3.58, 0.43, 1.08, 1, 0.25], [-2.95, 0, 0.98, 1, -0.3], [-3.52, 0, 0.42, 0.95, -0.1], [0.75, 0, 2.38, 1.1, 0.12], [0.18, 0, 2.42, 1, -0.2], [0.5, 0.41, 2.4, 0.95, 0.4], [3.45, 0, -3.2, 1.1, 0.3], [3.42, 0.42, -3.24, 0.9, -0.1], [-1.75, 0, -3.3, 0.9, 0.1]]
  const card: FieldItem[] = boxes.map(([x, y, z, q, a], i) => ({ p: [x, y + 0.19 * q, z], r: [0, a, 0], s: [q, q, q * (0.9 + 0.2 * r())], color: ['#ffffff', '#e8dccb', '#f4ead9', '#d6c4ab'][i % 4], out: part(T.junk as Win, i, boxes.length, 0.25) }))
  stage.field(box(0.52, 0.375, 0.4, { bevel: 0.003 }), m.surface('kraft', { color: '#e6dccd' }), card, { to: [1.4, 0.4, -3], uvJitter: [1, 1] })
  stage.field(merge([at(box(0.522, 0.001, 0.055, { bevel: 0 }), 0, 0.188, 0), at(box(0.001, 0.09, 0.055, { bevel: 0 }), 0.2608, 0.143, 0), at(box(0.001, 0.09, 0.055, { bevel: 0 }), -0.2608, 0.143, 0), at(box(0.516, 0.0012, 0.002, { bevel: 0 }), 0, 0.1885, 0)]), m.plain({ color: '#c9a878', rough: 0.25 }), card.map((c) => ({ ...c, color: undefined })), { to: [1.4, 0.4, -3], castShadow: false })

  place(bicycle(stage, M), out(2), [-0.98, 0, 0.5], 0.06)
  place(oldChair(stage), out(3), [-1.95, 0, 0.35], 2.4)
  const rug = new Parts().add(m.surface('carpetOld', { color: '#b9a58f' }), at(cyl(0.13, 0.13, 2.1, 28, 'x'), 0, 0.13, 0)); place(rug, out(5), [2.6, 0, 2.62], 0.03)
  // Dehumidifier and a hose to the floor drain
  const dh = new Parts().add(m.plain({ color: '#dcd9d0', rough: 0.4 }), at(softBox(0.36, 0.58, 0.26, 0.03), 0, 0.32, 0)).add(M.void, at(box(0.28, 0.3, 0.004, { bevel: 0 }), 0, 0.36, 0.131)); for (let i = 0; i < 11; i++) dh.add(m.plain({ color: '#dcd9d0', rough: 0.4 }), at(box(0.29, 0.007, 0.012, { bevel: 0.001 }), 0, 0.23 + i * 0.026, 0.134))
  place(dh, out(1), [0.62, 0, 1.75], Math.PI / 2 - 0.3)
  stage.add(job.cord(stage, [[0.5, 0.01, 1.78], [0.1, 0.006, 1.5], [-0.5, 0.006, 1.62], [-1.4, 0.006, 1.3]], '#4b4d4a'), { out: out(1).out })
}
/** Quilted blanket panel: held flat at the edges and three pin rows, billowing between them. */
function blanket(): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(1.22, 1.3, 26, 30), p = g.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < p.count; i++) { const u = p.getX(i) / 0.61, v = p.getY(i) / 0.65, e = Math.pow(Math.max(0, 1 - u ** 6), 0.6), row = Math.abs(Math.sin((v * 1.5 + 0.5) * Math.PI)); p.setZ(i, 0.012 + e * (0.045 + 0.04 * row) + 0.008 * Math.sin(u * 9 + v * 4) * e) }
  g.computeVertexNormals(); return metricUV(g, 'x').translate(0, 0, 0)
}
function bicycle(stage: Kit['stage'], M: Kit['M']): Parts {
  const p = new Parts(), red = stage.mats.plain({ color: '#7c2320', rough: 0.35, clearcoat: 0.5 }), tire = stage.mats.plain({ color: '#1c1b1a', rough: 0.85 }), t = (a: V3, b: V3, r = 0.015, m = red) => p.add(m, tube([a, b], r, { straight: true, seg: 1, radial: 10 }))
  for (const x of [-0.52, 0.52]) { p.add(tire, at(new THREE.TorusGeometry(0.325, 0.017, 10, 48), x, 0.342, 0)).add(M.steel, at(new THREE.TorusGeometry(0.303, 0.008, 6, 48), x, 0.342, 0), at(cyl(0.018, 0.018, 0.09, 12, 'z'), x, 0.342, 0)); for (let i = 0; i < 16; i++) { const a = (i / 16) * 6.283; p.add(M.steel, tube([[x, 0.342, 0], [x + Math.cos(a) * 0.3, 0.342 + Math.sin(a) * 0.3, 0]], 0.0012, { straight: true, seg: 1, radial: 4 })) } }
  t([-0.12, 0.29, 0], [0.36, 0.8, 0]); t([-0.12, 0.29, 0], [-0.24, 0.8, 0]); t([-0.22, 0.74, 0], [0.38, 0.78, 0]); for (const z of [-0.05, 0.05]) { t([-0.52, 0.342, z], [-0.12, 0.29, z * 0.4], 0.009); t([-0.52, 0.342, z], [-0.22, 0.74, z * 0.3], 0.008); t([0.52, 0.342, z], [0.39, 0.72, z * 0.7], 0.011) }
  t([0.4, 0.72, 0], [0.34, 0.94, 0], 0.014); t([-0.24, 0.8, 0], [-0.27, 0.9, 0], 0.012, M.steel); p.add(M.black, at(softBox(0.26, 0.05, 0.14, 0.024), -0.27, 0.92, 0), pipe([[0.28, 0.96, -0.28], [0.36, 0.97, -0.1], [0.36, 0.97, 0.1], [0.28, 0.96, 0.28]], 0.012, 0.06, 10), at(cyl(0.085, 0.085, 0.006, 28, 'z'), -0.12, 0.29, 0.05), tube([[-0.12, 0.29, 0.06], [-0.05, 0.14, 0.07]], 0.009, { straight: true, seg: 1 }), at(box(0.09, 0.015, 0.06), -0.05, 0.14, 0.11), tube([[-0.12, 0.29, -0.06], [-0.19, 0.44, -0.07]], 0.009, { straight: true, seg: 1 }))
  const lean = new Parts(); p.m.forEach((g, m) => lean.add(m, ...g.map((q) => q.applyMatrix4(new THREE.Matrix4().makeRotationX(0.16))))); return lean
}
function oldChair(stage: Kit['stage']): Parts {
  const p = new Parts(), w = stage.mats.surface('oakHoney', { color: '#8f7a66' }), leg = (x: number, z: number, h: number, lean = 0) => p.add(w, at(lathe([[0, 0], [0.014, 0], [0.02, 0.1], [0.014, 0.18], [0.022, 0.3], [0.018, h], [0, h]], 14), x, 0, z, lean, 0, 0))
  leg(-0.19, 0.18, 0.43); leg(0.19, 0.18, 0.43); leg(-0.17, -0.18, 0.43); leg(0.17, -0.18, 0.43); p.add(w, at(softBox(0.45, 0.035, 0.43, 0.016), 0, 0.445, 0))
  for (let i = -3; i <= 3; i++) p.add(w, at(cyl(i % 3 ? 0.008 : 0.013, i % 3 ? 0.008 : 0.016, 0.5, 10), i * 0.055, 0.7, -0.2, -0.14))
  return p.add(w, at(F.curved(0.9, 0.46, 0.09, 0.022, { r: 0.01 }), 0, 0.95, 0.66), at(box(0.36, 0.02, 0.02, { bevel: 0.006 }), 0, 0.2, 0.18), at(box(0.34, 0.02, 0.02, { bevel: 0.006 }), 0, 0.22, -0.18))
}
/** Two-panel sliding glass door in wall coordinates. */
function slider(stage: Kit['stage'], frame: LitMaterial, glass: LitMaterial, depth: number, s = 0.062): THREE.Group {
  const [x0, , x1, y1] = DOOR, w = x1 - x0, h = y1, g = new THREE.Group(), f: THREE.BufferGeometry[] = [], gl: THREE.BufferGeometry[] = [], b = (a: number, c: number, d: number, x: number, y: number, z: number) => f.push(at(box(a, c, d, { bevel: 0.003 }), x, y, z))
  b(w, 0.03, 0.12, w / 2, 0.015, 0); b(w, 0.04, 0.12, w / 2, h - 0.02, 0); b(0.035, h, 0.12, 0.0175, h / 2, 0); b(0.035, h, 0.12, w - 0.0175, h / 2, 0)
  for (const k of [0, 1]) { const pw = w / 2 + 0.02, a = k ? w - pw - 0.02 : 0.02, z = k ? 0.022 : -0.022; for (const x of [a + s / 2, a + pw - s / 2]) b(s, h - 0.08, 0.036, x, h / 2, z); b(pw - 2 * s, s, 0.036, a + pw / 2, 0.04 + s / 2, z); b(pw - 2 * s, s, 0.036, a + pw / 2, h - 0.04 - s / 2, z); gl.push(at(plane(pw - 2 * s, h - 0.08 - 2 * s), a + pw / 2, h / 2, z)) }
  g.add(stage.mesh(merge(f), frame), stage.mesh(merge(gl), glass), stage.mesh(at(box(0.022, 0.24, 0.045, { bevel: 0.005 }), w / 2 + 0.03, 1.0, 0.062), stage.mats.plain({ color: '#1b1b1b', rough: 0.4 })))
  g.position.set(x0, 0, -depth); return g
}

// ---- the work ----------------------------------------------------------------------------------------

/** Framing, rough-in, board, paint, floor and trim: everything the finished styles share. */
function build(k: Kit) {
  const { m, stage, M, frames, glow, place } = k, hide = HIDE, W = T as unknown as Record<keyof typeof T, Win>, gym = k.style === 'gym'
  const mdoor: Opening = [0.18, 0, 0.96, 2.03]
  const walls = [
    { f: frames.n, ops: [WIN, DOOR] as Opening[], dir: [1, 0.15, 0] as V3, k: 0 }, { f: frames.w, ops: [] as Opening[], dir: [0, 0.15, -1] as V3, k: 1 }, { f: frames.bar, ops: [mdoor], dir: [-1, 0.15, 0] as V3, k: 2 },
    { f: frames.nib, ops: [], dir: [0, 1, 0] as V3, k: 3 }, { f: frames.s, ops: [], dir: [-1, 0.15, 0] as V3, k: 1 }, { f: frames.e, ops: [], dir: [0, 0.15, 1] as V3, k: 2 },
  ]
  const raw = m.surface('drywall', { color: '#c3c0b8' }), mud = m.surface('drywallRaw'), sub = (w: Win, i: number, l = 0.75): Win => [lerp(w[0], w[1], (i / 3) * (1 - l)), lerp(w[0], w[1], (i / 3) * (1 - l) + l)]
  for (const { f, ops, dir, k: i } of walls) {
    const range: [number, number] = dir[1] === 1 ? [0, 2.5] : [-4.3, 4.6]
    stage.wipe(skin(stage, panel(f.w, f.h, ops, 0.0024), M.paint), { dir, range, in: sub(W.paint, i), rough: 0.05, scale: 3.4 }, f.g)
    const wip = { coveredAt: f === frames.bar ? hide : BOARDED }
    if (f === frames.e) continue // behind every camera: only its block and its paint light the room
    if (f !== frames.nib) studs(stage, f, { openings: ops, in: sub(W.frame, i), ...wip })
    if (f !== frames.bar && f !== frames.nib) batts(stage, f, { openings: ops, in: sub(W.batts, i), ...wip })
    const sh = sheets(f.w, f.h, ops), cols = f.w / 1.22, bw = sub(W.board, i, 0.6)
    stage.field(box(1, 1, 0.0127, { bevel: 0 }), raw, sh.map(({ r: [a, b, c, d], i: q }) => ({ p: [(a + c) / 2, (b + d) / 2, -0.0072] as V3, s: [c - a, d - b, 1] as V3, in: part(bw, q, Math.ceil(cols), 0.45) })), { from: [0, 0.15, 1.1], out: [MUDDED, MUDDED + 0.001], uvJitter: [1, 1] }, f.g)
    const md = stage.wipe(skin(stage, panel(f.w, f.h, ops, 0.0012), mud), { dir, range, in: sub(W.mud, i), rough: 0.25 }, f.g); stage.tween((p) => { if (p > hide) md.visible = false })
  }
  ceilings(k, raw, mud); stairs(k)

  // Electrical rough-in: blue boxes on the studs, yellow cable up to the plates
  const ye = m.plain({ color: '#dcb83c', rough: 0.6 })
  const drops: [THREE.Group, [number, number][]][] = [[frames.w.g, [[2.2, 0.38], [4.1, 0.38], [5.47, 1.45], [7.1, 0.38]]], [frames.n.g, [[0.75, 0.38], [3.6, 0.38], [4.86, 1.15]]], [frames.bar.g, [[1.6, 1.12], [2.95, 1.12]]]]
  drops.forEach(([g, at2], i) => {
    const c = new Parts(); for (const [x, y] of at2) c.add(m.plain({ color: '#2b62b8', rough: 0.5 }), at(box(0.055, 0.095, 0.07, { bevel: 0.003 }), x, y, -0.05)).add(ye, tube([[x, y + 0.045, -0.05], [x + 0.02, y + 0.3, -0.03], [x - 0.012, (y + 2.4) / 2, -0.026], [x + 0.01, 2.42, -0.04]], 0.0052, { radial: 6, seg: 20 }))
    stage.add(c.group(stage), { in: part(W.rough, i, 3, 0.5), from: [0, 0, 0.4], out: [hide, hide + 0.001] }, g)
  })
  // Wet bar rough plumbing: capped copper stubs and a white drain arm
  if (!gym) stage.add(new Parts().add(M.copper, tube([[2.05, 0.02, -0.05], [2.05, 0.5, -0.05], [2.05, 0.5, 0.06]], 0.0095, { straight: true, seg: 6 }), tube([[2.25, 0.02, -0.05], [2.25, 0.5, -0.05], [2.25, 0.5, 0.06]], 0.0095, { straight: true, seg: 6 })).add(M.pvc, pipe([[2.15, 0.02, -0.05], [2.15, 0.42, -0.05], [2.15, 0.42, 0.08]], 0.024, 0.05)).group(stage), { in: [0.51, 0.545], from: [0, -0.2, 0.4], out: [0.79, 0.8] }, frames.bar.g)

  // Moisture barrier rolled out strip by strip, then the plank floor from the west wall back to the slider
  const film = m.surface('underlay'), strips = 4, sw = (R[5] - R[2]) / strips
  for (let i = 0; i < strips; i++) {
    const z = R[2] + (i + 0.5) * sw, w = part(W.film, i, strips, 0.4), f = skin(stage, plane(R[3] - R[0], sw, 'y'), film, [0, 0.0025 + i * 0.0002, z])
    stage.wipe(f, { dir: [-1, 0, 0], range: [-4.15, 4.15], in: w, rough: 0.003 }); stage.tween((p) => { if (p > 0.79) f.visible = false })
    const roll = stage.mesh(cyl(0.085, 0.085, sw - 0.02, 28, 'z'), film); stage.group.add(roll)
    stage.tween((p) => { const t = seg(p, ...w); roll.visible = t > 0 && t < 1; const q = lerp(0.1, 0.045, t); roll.scale.set(q / 0.085, q / 0.085, 1); roll.position.set(4.15 - t * 8.3, q, z); roll.rotation.z = t * 40 })
  }
  const planks: FieldItem[] = [], pw = 0.181, rows = Math.ceil((R[5] - R[2]) / pw), PL = 1.52, r = rng(31), tone = k.style === 'bar' ? ['#ffffff', '#e4d8cb', '#cfc0b0', '#f2e9df'] : ['#ffffff', '#f1e7da', '#e4d6c4', '#f8f1e8', '#ead9c2']
  for (let j = 0; j < rows; j++) { let x = R[0] - r() * PL * 0.8 - 0.1; const z = R[2] + (j + 0.5) * pw; while (x < R[3]) { const a = Math.max(x, R[0]), b = Math.min(x + PL, R[3]), c = (a + b) / 2, d = seg(c, R[0], R[3]) * 0.72 + (j / rows) * 0.28; if (b - a > 0.03) planks.push({ p: [c, FF - 0.004, z], s: [(b - a - 0.0012) / PL, 1, 1], in: stagger(Math.round(d * 400), 401, W.floor[0], W.floor[1], 0.1), color: tone[Math.floor(r() * tone.length)], uv: [r() * 2.4, r() * 0.6] }); x += PL } }
  const wood = k.style === 'bar' ? m.surface('walnut', { rough: 0.85, color: '#d9cbbd' }) : m.surface('oakNatural', { rough: 0.92, color: '#eae3da' })
  stage.field(box(PL, 0.008, pw - 0.0012, { bevel: 0.0014 }), wood, planks, { from: [0.42, 0.14, 0], castShadow: false })

  // New window and slider, then trim
  const nw = new Parts().put(new Parts().from(windowUnit(stage, WIN, { cols: 3, rows: 2 })), [WIN[0], WIN[1], -0.13]).put(new Parts().from(slider(stage, m.plain({ color: '#f4f3ef', rough: 0.35 }), m.glass(), 0.13, 0.07)), [DOOR[0], 0, -0.13])
  stage.add(nw.group(stage), { in: [0.445, 0.48], from: [0, 0, 0.5] }, frames.n.g)
  const tr = (g: THREE.BufferGeometry, f: THREE.Group, i: number) => stage.add(stage.mesh(g, M.trim), { in: part(W.trim, i, 8, 0.4), from: [0, 0.12, 0.35] }, f)
  const nj = new Parts().add(M.trim, jamb(WIN, 0.2), jamb(DOOR, 0.2)); stage.add(nj.group(stage), { in: [0.63, 0.65], from: [0, 0, 0.3] }, frames.n.g)
  tr(merge([casing(WIN), casing(DOOR), trimRun(8.3, PROFILES.base, FF, [DOOR])]), frames.n.g, 0)
  tr(merge([casing(mdoor), jamb(mdoor, 0.115), trimRun(3.55, PROFILES.base, FF, gym ? [mdoor] : [mdoor, [1.18, 0, 3.55, 1]])]), frames.bar.g, 1)
  tr(trimRun(7.6, PROFILES.base, FF, gym ? [] : [[-0.1, 0, 1.92, 1], [3.45, 0, 7.6, 1]]), frames.w.g, 4)
  // east wall to the foot of the stairs, then the stair wall and round its end
  const run = (path: [number, number][]) => crownRun(path, FF, PROFILES.base.slice(1))
  stage.add(stage.mesh(merge([run([[R[3], R[2]], [R[3], R[5]], [ST.x0, R[5]]]), run([[ST.x0 - 0.06, ST.z], [ST.x1, ST.z], [ST.x1, MECH], [ST.x1 - 0.002, MECH]])]), M.trim), { in: part(W.trim, 5, 8, 0.4), from: [0, 0.12, -0.35] })
  const dr = new Parts().add(M.trim, at(doorSlab(0.77, 2.0), 0, FF + 0.005, 0)).add(M.brass, at(lathe([[0, 0], [0.026, 0], [0.026, 0.006], [0.011, 0.012], [0.011, 0.03], [0.026, 0.042], [0.028, 0.052], [0.018, 0.064], [0, 0.066]], 24), 0.71, 0.96, 0.018, Math.PI / 2))
  place(dr, { in: part(W.trim, 6, 8, 0.4), from: [0, 0, 0.6] }, [mdoor[0] + 0.006, 0, -0.045], 0, frames.bar.g)
  const pl = new Parts(), sw1 = m.plain({ color: '#f7f5f0', rough: 0.35 }); for (const [x, y] of [[3.62, 0.38], [0.6, 0.38]]) pl.add(sw1, at(plate(), x, y, 0.003)); pl.add(sw1, at(plate('switch'), 4.98, 1.15, 0.003), at(plate('switch'), 4.905, 1.15, 0.003))
  stage.add(pl.group(stage), { in: [0.8, 0.81], from: [0, 0, 0.1] }, frames.n.g)

  // Cans: housings go up with the wiring, trims and lenses with the paint
  const spots: V3[] = [...[-2.55, 0.05, 2.65].flatMap((x) => [-2.6, -0.75].map((z) => [x, HIGH, z] as V3)), ...[-3.3, -2.2, -1.1, 0].map((z) => [-3.88, LOW, z - 0.05] as V3), [-3.3, LOW, 1.55], [-2.2, LOW, 1.55], [-0.2, LOW, 1.75], [1.0, LOW, 1.75], [2.2, LOW, 1.75], [3.5, LOW, 1.75]]
  stage.field(cyl(0.088, 0.088, 0.13, 24, 'y', 0.004), M.zinc, spots.map((p, i) => ({ p: [p[0], p[1] + 0.072, p[2]] as V3, in: part(W.rough, i, spots.length, 0.3) })), { from: [0, -0.5, 0], out: [hide, hide + 0.001] })
  const ring = extrude(circle(0.092, 40), 0.006, { holes: [circle(0.072, 40)] }); ring.rotateX(Math.PI / 2)
  const lens = new THREE.CircleGeometry(0.073, 32); lens.rotateX(Math.PI / 2)
  stage.field(ring, m.plain({ color: '#f6f5f1', rough: 0.4 }), spots.map((p) => ({ p: [p[0], p[1] - 0.003, p[2]] as V3 })), { in: [0.77, 0.79], from: [0, -0.3, 0], castShadow: false })
  const lm = stage.field(metricUV(lens), glow('#ffeedb', 14, { base: '#d8d5cd' }), spots.map((p) => ({ p: [p[0], p[1] - 0.004, p[2]] as V3 })), { in: [0.77, 0.79], from: [0, -0.3, 0], castShadow: false }).material as LitMaterial
  stage.tween((p) => { lm.emissiveIntensity = 14 * lit(p) })

  // Oak wraps on the steel: beam box and columns with a plain base and cap
  const wrap = new Parts(), bm = M.oak
  wrap.add(bm, at(box(8.3, 0.022, 0.26, { bevel: 0.002, grain: 'x' }), 0, LOW - 0.11, BEAM), at(box(8.3, 0.12, 0.02, { bevel: 0.002, grain: 'x' }), 0, LOW - 0.06, BEAM - 0.12), at(box(8.3, 0.12, 0.02, { bevel: 0.002, grain: 'x' }), 0, LOW - 0.06, BEAM + 0.12))
  stage.add(wrap.group(stage), { in: [0.785, 0.81], from: [0, -0.8, 0] })
  const c = new Parts(), h = LOW - 0.12 - FF
  POSTS.forEach((x, i) => { for (const s of [-1, 1]) c.add(bm, at(box(0.2, h, 0.018, { bevel: 0.002, grain: 'y', uv: [i, s] }), x, FF + h / 2, BEAM + s * 0.091), at(box(0.018, h, 0.164, { bevel: 0.001, grain: 'y', uv: [s, i] }), x + s * 0.091, FF + h / 2, BEAM)); c.add(bm, at(box(0.224, 0.12, 0.224, { bevel: 0.003 }), x, FF + 0.06, BEAM)) })
  stage.add(c.group(stage), { in: [0.795, 0.825], from: [0, 0, -0.9] })
}

/** Soffits, tray with a light cove, and the ceiling board and paint. */
function ceilings({ stage, M, led, style }: Kit, raw: LitMaterial, mud: LitMaterial) {
  const W = T as unknown as Record<keyof typeof T, Win>, { x0, x1, z0, z1 } = TRAY, hide = HIDE
  const hole: Opening = [x0 - R[0], z0 - R[2], x1 - R[0], z1 - R[2]], well: Opening = [WELL[0], WELL[1], WELL[2], WELL[3] - 0.012]
  // Ladder framing for the dropped ring and the duct soffit
  const fr: FieldItem[] = [], w = 0.038, add = (a: V3, l: number, ax: 'x' | 'y' | 'z', i: number) => fr.push({ p: a, s: [l, 1, 1], r: ax === 'x' ? [0, 0, 0] : ax === 'z' ? [0, Math.PI / 2, 0] : [0, 0, Math.PI / 2], in: part([W.frame[0] + 0.02, W.frame[1]], i, 60, 0.3), color: i % 2 ? '#f3e9d8' : '#ffffff' })
  let i = 0; const lo = LOW + T0, hi = JOIST - w / 2
  for (const [z, l, c] of [[z0 - w, 8.2, 0], [z1 + w, 8.2, 0], [1.4, 8.2, 0], [2.8, 4.6, 1.8], [-3.74, 8.2, 0]]) { add([c, lo + w / 2, z], l, 'x', i++); if (z !== 2.8) add([c, hi - 0.002, z], l, 'x', i++) }
  for (const x of [x0 - w, x1 + w]) { add([x, lo + w / 2, (z0 + z1) / 2], z1 - z0, 'z', i++); add([x, hi - 0.002, (z0 + z1) / 2], z1 - z0, 'z', i++) }
  for (let x = -4.0; x < 4.1; x += 0.61) { for (const z of [z0 - w, z1 + w]) add([x, (lo + hi) / 2, z], hi - lo - w, 'y', i++); add([x, lo + w / 2, -3.57], 0.3, 'z', i++); add([x, lo + w / 2, 0.73], 1.28, 'z', i++) }
  for (let z = -3.1; z < 0; z += 0.61) for (const s of [-1, 1]) { add([s * 3.64, (lo + hi) / 2, z], hi - lo - w, 'y', i++); add([s * 3.88, lo + w / 2, z], 0.46, 'z', i++); fr[fr.length - 1].r = [0, 0, 0] }
  stage.field(box(1, w, 0.064, { bevel: 0, grain: 'x' }), M.pine, fr, { from: [0, -0.9, 0], uvJitter: [2.4, 0.6], out: [hide, hide + 0.001] })

  // Board, mud and paint on the two ceiling levels and the tray's inner faces
  const ring = (o: number) => { const h = HIGH - LOW, q = (l: number) => panel(l, h).translate(-l / 2, 0, 0); return merge([at(q(z1 - z0), x0 + o, LOW, (z0 + z1) / 2, 0, Math.PI / 2, 0), at(q(z1 - z0), x1 - o, LOW, (z0 + z1) / 2, 0, -Math.PI / 2, 0), at(q(x1 - x0), 0, LOW, z0 + o, 0, 0, 0), at(q(x1 - x0), 0, LOW, z1 - o, 0, Math.PI, 0)]) }
  // the lower level reaches 4 mm over the edge of the tray, or cove light would sparkle through the seam
  const edge = hole.map((v, i) => v + (i < 2 ? 0.004 : -0.004)) as Opening
  const all = (o: number) => merge([lid(R[0], R[2], R[3], R[5], [edge, well]).translate(0, LOW - o, 0), lid(x0, z0, x1, z1).translate(0, HIGH - o, 0), ring(o)])
  const up: FieldItem[] = [], lay = (rs: ReturnType<typeof sheets>, x: number, y: number, z: number) => rs.forEach(({ r: [a, b, c, d], i: q, j }) => up.push({ p: [x + (a + c) / 2, y + 0.0065, z + (b + d) / 2], s: [c - a, 1, d - b], in: part([W.board[0], W.board[1] - 0.015], q + j * 0.5, 9, 0.3) }))
  lay(sheets(R[3] - R[0], R[5] - R[2], [hole, well]), R[0], LOW, R[2]); lay(sheets(x1 - x0, z1 - z0, []), x0, HIGH, z0)
  stage.field(box(1, 0.0127, 1, { bevel: 0 }), raw, up, { from: [0.2, -1.2, 0], out: [MUDDED, MUDDED + 0.001], uvJitter: [1, 1] })
  const rise = stage.wipe(skin(stage, ring(0), raw), { dir: [1, 0, 0.35], range: [-5, 5], in: W.board, rough: 0.004 }); stage.tween((p) => { if (p > hide) rise.visible = false })
  const tape = stage.wipe(skin(stage, all(0.0012), mud), { dir: [1, 0, 0.35], range: [-5, 5], in: W.mud, rough: 0.25 }); stage.tween((p) => { if (p > hide) tape.visible = false })
  stage.wipe(skin(stage, all(0.0024), M.ceiling), { dir: [1, 0, 0.35], range: [-5, 5], in: [W.paint[0], W.paint[1] - 0.01], rough: 0.05, scale: 3.4 })

  // Cove: a lip hides the LED strip, the glow lands on the tray above it
  const lip = new Parts(), d = 0.1
  for (const s of [0, 1]) { const x = s ? x1 : x0, q = s ? -1 : 1, z = s ? z1 : z0; lip.add(M.ceiling, at(box(d, 0.02, z1 - z0 - 2 * d, { bevel: 0 }), x + (q * d) / 2, LOW + 0.0076, (z0 + z1) / 2), at(box(0.014, 0.06, z1 - z0, { bevel: 0.003 }), x + q * d, LOW + 0.03, (z0 + z1) / 2), at(box(x1 - x0, 0.02, d, { bevel: 0 }), 0, LOW + 0.0076, z + (q * d) / 2), at(box(x1 - x0, 0.06, 0.014, { bevel: 0.003 }), 0, LOW + 0.03, z + q * d)) ; lip.add(led, at(box(0.01, 0.006, z1 - z0 - 0.2, { bevel: 0 }), x + q * 0.05, LOW + 0.022, (z0 + z1) / 2), at(box(x1 - x0 - 0.2, 0.006, 0.01, { bevel: 0 }), 0, LOW + 0.022, z + q * 0.05)) }
  stage.add(lip.group(stage), { in: [0.77, 0.79], from: [0, -0.25, 0] })
  const c = style === 'bar' ? '#e89a4a' : '#ffc793', cz = (z0 + z1) / 2, H = HIGH - 0.005, g: THREE.BufferGeometry[] = [], W2 = x1 - x0, D2 = z1 - z0, up1 = { strength: 1.1, reach: 0.2 }, up2 = { strength: 1.8, reach: 0.1 }
  g.push(at(wash(D2, 0.95, c, up1), x0 + 0.02, H, cz, Math.PI / 2, 0, -Math.PI / 2), at(wash(D2, 0.95, c, up1), x1 - 0.02, H, cz, Math.PI / 2, 0, Math.PI / 2), at(wash(W2, 0.95, c, up1), 0, H, z0 + 0.02, Math.PI / 2), at(wash(W2, 0.95, c, up1), 0, H, z1 - 0.02, Math.PI / 2, 0, Math.PI))
  g.push(at(wash(D2, 0.2, c, up2), x0 + 0.004, LOW + 0.03, cz, 0, Math.PI / 2), at(wash(W2, 0.2, c, up2), 0, LOW + 0.03, z0 + 0.004), at(wash(W2, 0.2, c, up2), 0, LOW + 0.03, z1 - 0.004, 0, Math.PI))
  stage.group.add(glowLayer(stage, g, lit))
}
const T0 = 0.013

/** Finished stairs: oak treads, painted risers and stringer, square metal balusters, oak rail. */
function stairs({ m, stage, M, frames }: Kit) {
  const W = T as unknown as Record<keyof typeof T, Win>, sl = ST.rise / ST.run, a = Math.atan(sl), f = frames.stair.g, hide = HIDE, xt = 1.62
  // Wall under and beside the stairs, following the rake
  const shape: [number, number][] = [[0.12, 0], [3.6, 0], [3.6, LOW + 0.02], [xt, LOW + 0.02], [xt, xt * sl - 0.06], [0.12, 0.035]]
  const st: FieldItem[] = []; for (let x = 0.3; x < 3.6; x += 0.4064) { const h = x > xt ? LOW : x * sl - 0.1; if (h > 0.1) st.push({ p: [x, h / 2, -0.055], s: [1, h, 1], in: part(W.frame, st.length, 10, 0.4) }) }
  stage.field(box(0.038, 1, 0.089, { bevel: 0, grain: 'y' }), M.pine, st, { from: [0, 0, 0.8], out: [hide, hide + 0.001], uvJitter: [2, 0.6] }, f)
  const skinOn = (mat: LitMaterial, z: number, w: Win) => stage.wipe(skin(stage, poly(shape).translate(0, 0, z), mat), { dir: [-1, 0, 0], range: [-3.1, 0.7], in: w, rough: 0.05 }, f)
  const b = skinOn(m.surface('drywall', { color: '#c3c0b8' }), 0, [0.6, 0.638]), t = skinOn(m.surface('drywallRaw'), 0.0012, W.mud); stage.tween((p) => { if (p > hide) b.visible = t.visible = false }); skinOn(M.paint, 0.0024, W.paint)
  // South wall above the flight and the ceiling edge round the well
  const tread: FieldItem[] = [], riser: FieldItem[] = []
  for (let i = 0; i <= ST.n; i++) { const x = ST.x0 - i * ST.run, y = i * ST.rise, w = part([0.735, 0.775], i, 15, 0.3); if (i < ST.n) tread.push({ p: [x - ST.run / 2 + 0.014, y + ST.rise - 0.0135, ST.z + 0.475], in: w }); riser.push({ p: [x, y + ST.rise / 2 - 0.013, ST.z + 0.475], in: w }) }
  stage.field(box(ST.run + 0.03, 0.027, 0.945, { bevel: 0.008, grain: 'z' }), M.oak, tread, { from: [0, 0.4, -0.5], uvJitter: [2, 0.6] }); stage.field(box(0.016, ST.rise - 0.026, 0.944, { bevel: 0.001 }), M.trim, riser, { from: [0.3, 0.2, 0] })
  const run = Math.hypot(1, sl), p = new Parts(), L = (xt - 0.07) * run
  // Closed stringer with a cap, balusters on top
  const along = (g: THREE.BufferGeometry, x: number, dy: number, z: number) => at(g, x, x * sl + dy, z, 0, 0, a)
  p.add(M.trim, along(box(L, 0.3, 0.03, { bevel: 0.003 }), xt / 2 - 0.005, 0.09, 0.0), along(box(L, 0.024, 0.075, { bevel: 0.005 }), xt / 2 - 0.005, 0.29, 0.0), at(box(0.05, LOW - xt * sl - 0.3, 0.09, { bevel: 0.002 }), xt + 0.012, (LOW + xt * sl + 0.3) / 2, -0.03))
  p.add(M.trim, at(box(0.1, 1.12, 0.1, { bevel: 0.004 }), 0.0, 0.56, 0.0), at(box(0.13, 0.13, 0.13, { bevel: 0.004 }), 0, 0.065, 0), at(box(0.125, 0.018, 0.125, { bevel: 0.004 }), 0, 1.07, 0)).add(M.oak, at(box(0.135, 0.035, 0.135, { bevel: 0.01 }), 0, 1.137, 0), along(softBox(L, 0.045, 0.062, 0.018), xt / 2 - 0.005, 1.17, 0))
  for (let x = 0.14; x < xt - 0.03; x += 0.098) p.add(M.black, at(box(0.013, 0.87, 0.013, { bevel: 0.001 }), x, x * sl + 0.3 + 0.43, 0))
  stage.add(p.group(stage), { in: [0.785, 0.815], from: [0, 0.1, 0.7] }, f)
}

// ---- crews and materials passing through ------------------------------------------------------------

function jobsite({ stage, place, m }: Kit) {
  const on = (a: number, b: number): PartTiming => ({ in: [a, a + 0.02], out: [b, b + 0.02], from: [1.1, 0.3, -1.4], to: [1.1, 0.3, -1.4] })
  const crew = (o: THREE.Object3D) => new Parts().from(o)
  place(crew(job.ladder(stage, 1.8)), on(0.445, 0.68), [-1.9, 0, -0.35], 0.5)
  place(crew(job.sawhorses(stage, 1.7, 'plywood')), on(0.44, 0.66), [0.4, 0, -2.35], 0.12)
  place(crew(job.drill(stage)), on(0.455, 0.66), [0.6, 0.8, -2.3], 0.6)
  place(crew(job.toolBag(stage)), on(0.45, 0.68), [1.1, 0, -1.55], 0.7)
  place(new Parts().put(crew(job.workLight(stage)), [2.9, 0, -2.9], -2.3 + Math.PI).put(crew(job.workLight(stage, 1.7)), [-0.5, 0, 1.75], 2.6), on(0.42, 0.69))
  place(job.lumberStack(stage, 5, 6), on(0.43, 0.505), [1.2, 0, 1.75], 0.05)
  place(job.drywallStack(stage, 10), on(0.52, 0.6), [1.3, 0, 1.75], 0.03)
  place(crew(job.bucket(stage, '#e8e6df', { mud: '#e9e6de' })), on(0.625, 0.7), [-0.55, 0, -0.95]); place(crew(job.bucket(stage, '#e8e6df', { lid: true })), on(0.625, 0.7), [-0.2, 0, -1.2])
  place(crew(job.shopVac(stage)), on(0.36, 0.44), [2.4, 0, -1.9], 2.2)
  // Unopened cartons of plank waiting by the slider while the floor goes down
  const ct = new Parts(); for (let i = 0; i < 6; i++) ct.add(m.surface('kraft', { color: '#efe6da' }), at(box(1.54, 0.05, 0.2, { bevel: 0.003 }), (i % 2) * 0.03, 0.03 + Math.floor(i / 2) * 0.052, (i % 2) * 0.21))
  place(ct, on(0.685, 0.755), [2.4, 0, -2.6], 0.2)
}

/** Patio, lawn and woods seen through the slider. */
function outside({ m, stage }: Kit) {
  const day = (mat: LitMaterial, k: number) => { const c = m.copy(mat); c.emissiveMap = c.map; c.emissive.set('#cfe0ff'); c.emissiveIntensity = k; return c }
  const y = 0.03, r = rng(9)
  stage.yard.add(stage.mesh(at(plane(16, 9.4, 'y'), 2, y, -8.75), day(m.surface('grass'), 0.35)))
  const pav: FieldItem[] = []; for (let i = 0; i < 8; i++) for (let j = 0; j < 6; j++) pav.push({ p: [-1 + i * 0.75 + (j % 2) * 0.2, y + 0.012, -4.35 - j * 0.5], color: ['#ffffff', '#dfe3e6', '#cfd3d4', '#ece8e0'][Math.floor(r() * 4)] })
  stage.field(box(0.74, 0.04, 0.49, { bevel: 0.004 }), day(m.surface('concrete', { color: '#b9bec2', k: [0.15, 0.25, 0, 0] }), 0.3), pav, { uvJitter: [3, 3], castShadow: false }, stage.yard)
  yardRing(stage, R, -2.2)
}

// ---- finished rooms ----------------------------------------------------------------------------------

function mediaWall({ m, stage, M, frames, led, place }: Kit) {
  const W = T.built as Win, g = frames.w.g, xa = 3.4, xb = 7.5, b0 = 4.45, b1 = 6.45, mid = (b0 + b1) / 2, dp = 0.3
  // Chimney breast in large stone panels with 3 mm reveals, linear fire set in
  const s = new Parts(), fy0 = 0.36, fy1 = 0.7, fw = 0.78, pc = (x0: number, y0: number, x1: number, y1: number, i: number) => s.add(M.stone, at(box(x1 - x0 - 0.003, y1 - y0 - 0.003, 0.02, { bevel: 0.0015, grain: 'x', uv: [i * 0.71, i * 0.37] }), (x0 + x1) / 2, (y0 + y1) / 2, dp - 0.01))
  pc(b0, FF, mid, fy0, 1); pc(mid, FF, b1, fy0, 2); pc(b0, fy0, mid - fw, fy1, 3); pc(mid + fw, fy0, b1, fy1, 4); pc(b0, fy1, mid, 1.46, 5); pc(mid, fy1, b1, 1.46, 6); pc(b0, 1.46, mid, LOW, 7); pc(mid, 1.46, b1, LOW, 8)
  for (const x of [b0 + 0.01, b1 - 0.01]) s.add(M.stone, at(box(0.02, LOW - FF, dp - 0.02, { bevel: 0.0015, grain: 'y', uv: [x, 0.4] }), x, (LOW + FF) / 2, (dp - 0.02) / 2))
  s.add(M.void, at(box(b1 - b0 - 0.05, LOW - 0.72, 0.004, { bevel: 0 }), mid, (LOW + 0.72) / 2, dp - 0.022), at(box(2 * fw, fy1 - fy0, 0.01, { bevel: 0 }), mid, (fy0 + fy1) / 2, 0.06), at(box(2 * fw, 0.01, 0.24, { bevel: 0 }), mid, fy1 - 0.005, 0.17), at(box(2 * fw, 0.05, 0.24, { bevel: 0 }), mid, fy0 + 0.025, 0.17))
  for (const x of [mid - fw, mid + fw]) s.add(M.void, at(box(0.01, fy1 - fy0, 0.24, { bevel: 0 }), x, (fy0 + fy1) / 2, 0.17), at(box(0.014, fy1 - fy0 + 0.02, 0.028, { bevel: 0.002 }), x, (fy0 + fy1) / 2, dp))
  for (const y of [fy0, fy1]) s.add(M.black, at(box(2 * fw + 0.028, 0.014, 0.028, { bevel: 0.002 }), mid, y, dp))
  place(s, { in: part(W, 0, 8, 0.4), from: [0, 0, 0.8] }, [0, 0, 0], 0, g)
  fire({ m, stage, place }, g, mid, fy0 + 0.05, fw)
  place(F.television(stage, 1.72).add(M.black, at(softBox(1.05, 0.06, 0.075, 0.02), 0, -0.58, 0.045)), { in: [0.862, 0.885], from: [0, 0.1, 0.8] }, [mid, 1.44, dp], 0, g)

  // Side bays: low cabinets, slatted oak back, lit shelves
  const slats: FieldItem[] = [], back = new Parts(), glows: THREE.BufferGeometry[] = []
  const low = new Parts(), sh = new Parts()
  ;[[xa, b0], [b1, xb]].forEach(([a, b], i) => {
    const w = b - a, c = (a + b) / 2, base = 0.66
    low.put(F.baseCabinets(stage, [{ w: w - 0.004, kind: 'doors' }], { paint: M.cabinet, metal: M.brass, h: base - 0.036, d: 0.42, toe: 0.08 }), [a + 0.002, FF, 0])
    const n = Math.floor((w - 0.02) / 0.042); for (let q = 0; q < n; q++) slats.push({ p: [a + 0.016 + (q + 0.5) * ((w - 0.03) / n), (LOW + base) / 2, 0.026], in: part(W, 2 + i + q / n, 8, 0.4) })
    back.add(M.void, at(box(w - 0.004, LOW - base, 0.014, { bevel: 0 }), c, (LOW + base) / 2, 0.008))
    sh.add(M.oak, at(box(w - 0.004, 0.036, 0.44, { bevel: 0.002, grain: 'x', uv: [i, 0.2] }), c, base - 0.006, 0.22))
    for (const y of [1.06, 1.46, 1.86]) { sh.add(M.oak, at(box(w - 0.006, 0.036, 0.25, { bevel: 0.002, grain: 'x', uv: [y, y * 0.3] }), c, y, 0.158)); sh.add(led, at(box(w - 0.06, 0.005, 0.01, { bevel: 0 }), c, y - 0.02, 0.05)) }
    for (const y of [1.06, 1.46, 1.86]) glows.push(at(wash(w - 0.02, 0.4, '#e0a062', { strength: 0.62, reach: 0.13, slats: [n, 0.67] }), c, y - 0.02, 0.0365, 0, 0, Math.PI))
  })
  place(low, { in: part(W, 1, 8, 0.4), from: [0, 0, 0.9] }, [0, 0, 0], 0, g); place(sh, { in: part(W, 5, 8, 0.4), from: [0, 0, 0.7] }, [0, 0, 0], 0, g)
  stage.field(box(0.028, LOW - 0.66, 0.018, { bevel: 0.002, grain: 'y' }), M.oak, slats, { from: [0, 0, 0.5], uvJitter: [2.4, 0.6] }, g)
  place(back, { in: part(W, 1, 8, 0.3), from: [0, 0, 0.4] }, [0, 0, 0], 0, g); g.add(glowLayer(stage, glows, lit))

  // Things on the shelves: few, grouped, varied in height
  const o = new Parts(), cer = m.surface('plaster', { color: '#e9e3d6' }), clay = m.surface('plaster', { color: '#a9775a' }), ink = m.plain({ color: '#25292a', rough: 0.4 }), y1 = 0.672, y2 = 1.078, y3 = 1.478, y4 = 1.878, z = 0.17
  o.put(F.bookRow(stage, 0.34, 3), [xa + 0.1, y2, z + 0.07]).put(F.bookRow(stage, 0.26, 7), [xb - 0.42, y3, z + 0.07]).put(F.bookStack(stage, 3, 2), [xa + 0.72, y1, z + 0.05]).put(F.bookStack(stage, 2, 5), [b1 + 0.3, y1, z + 0.05])
  o.add(cer, at(F.vase('round', 1.05), xa + 0.78, y2, z), at(F.vase('tall', 0.72), b1 + 0.2, y2, z), at(F.vase('jar', 1.05), xb - 0.2, y1, z + 0.04)).add(clay, at(F.vase('jar', 0.95), xa + 0.25, y3, z), at(F.vase('bowl', 0.95), b1 + 0.55, y2, z), at(F.vase('tall', 0.6), xb - 0.25, y4, z)).add(ink, at(F.vase('round', 0.85), xa + 0.4, y3, z), at(F.vase('bowl', 0.8), xa + 0.7, y4, z), at(F.vase('round', 0.7), b1 + 0.2, y4, z), at(F.vase('tall', 0.62), xa + 0.3, y1, z))
  o.put(F.framedArt(stage, 0.24, 0.3, m.surface('artField', { scale: 0.18 }), M.black, { mat: 0.035 }), [xa + 0.77, y3 + 0.152, 0.075]).put(F.framedArt(stage, 0.22, 0.28, m.surface('artField', { scale: 0.18 }), M.oak, { mat: 0.03 }), [xb - 0.28, y2 + 0.142, 0.075])
  place(o, { in: [0.88, 0.905], from: [0, 0.08, 0.3] }, [0, 0, 0], 0, g)
  place(F.plant(stage, { kind: 'trail', h: 0.34, seed: 4, pot: cer }), { in: [0.885, 0.91], from: [0, 0.1, 0.3] }, [b1 + 0.25, y3, z], 0, g)
  place(F.plant(stage, { kind: 'trail', h: 0.26, seed: 8, pot: ink }), { in: [0.885, 0.91], from: [0, 0.1, 0.3] }, [xa + 0.22, y4, z], 0, g)
}
/** Linear electric fire: layered flame sheets over an ember bed. */
function fire({ m, stage, place }: Pick<Kit, 'm' | 'stage' | 'place'>, g: THREE.Group, x: number, y: number, fw: number) {
  const mk = () => { const f = m.copy(m.surface('flame')); f.emissiveMap = f.map; f.color.set('#000'); f.emissive.set('#fff'); f.transparent = true; f.blending = THREE.AdditiveBlending; f.depthWrite = false; f.envMapIntensity = 0; stage.tween((p) => { f.emissiveIntensity = 2.1 * lit(p) }); return f }
  ;[[0.11, 0.24, 0], [0.17, 0.27, 0.63], [0.22, 0.2, 1.17]].forEach(([z, h, shift]) => { const q = plane(2 * fw - 0.06, 0.34), uv = q.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) + shift, uv.getY(i) + 0.17); q.scale(1, h / 0.34, 1); const f = stage.mesh(q, mk(), [x, y + h / 2, z]); f.castShadow = f.receiveShadow = false; f.renderOrder = 3; f.userData.overlay = true; stage.add(f, { in: [0.84, 0.85] }, g) })
  const r = rng(6), bed: FieldItem[] = []; for (let i = 0; i < 260; i++) bed.push({ p: [x - fw + 0.04 + r() * (2 * fw - 0.08), y + r() * 0.012, 0.09 + r() * 0.17], r: [r() * 6, r() * 6, r() * 6], s: 0.6 + r() * 0.9, color: ['#ffffff', '#ffb070', '#ff8038', '#401a08'][Math.floor(r() * 4)] })
  const em = stage.field(new THREE.IcosahedronGeometry(0.012, 0), m.plain({ color: '#2a2422', rough: 0.25, emissive: '#ff6a1e', emissiveIntensity: 1 }), bed, { in: [0.8, 0.81], castShadow: false }, g).material as LitMaterial
  stage.tween((p) => { em.emissiveIntensity = 0.8 * lit(p) })
  place(new Parts().add(m.glass({ opacity: 0.06 }), plane(2 * fw, 0.32)), { in: [0.82, 0.83] }, [x, y + 0.13, 0.285], 0, g)
}

function wetBar({ m, stage, M, frames, led, place, glow, style }: Kit) {
  const W = T.built as Win, g = frames.bar.g, x0 = 1.13, L = 3.55 - x0, H = 0.87
  place(F.baseCabinets(stage, [{ w: 0.61, kind: 'fridge' }, { w: 0.76, kind: 'doors' }, { w: 0.46, kind: 'drawers' }, { w: L - 1.83, kind: 'door' }], { paint: M.cabinet, metal: M.brass, h: H, d: 0.6, on: glow('#fff0d8', 5), inside: glow('#cfe0ea', 0.35, { base: '#8b9296' }) }), { in: part(W, 1, 8, 0.4), from: [0, 0, 0.9] }, [x0, FF, 0], 0, g)
  // Quartz top with a real sink cut-out, tile to the soffit
  const top = wall(L + 0.02, 0.63, 0.03, [[0.78, 0.13, 1.2, 0.5]]); top.rotateX(-Math.PI / 2); const sx = x0 + 0.99
  const c = new Parts().add(M.quartz, at(metricUV(top, 'x'), x0 - 0.02, H + FF + 0.015, 0.63))
  c.add(M.steel, at(box(0.44, 0.004, 0.39, { bevel: 0 }), sx - 0.02, H - 0.16, 0.315), ...[-1, 1].map((q) => at(box(0.004, 0.18, 0.39, { bevel: 0 }), sx - 0.02 + q * 0.218, H - 0.07, 0.315)), ...[-1, 1].map((q) => at(box(0.44, 0.18, 0.004, { bevel: 0 }), sx - 0.02, H - 0.07, 0.315 + q * 0.193)))
  c.add(M.brass, at(F.faucet(0.33), sx - 0.02, H + FF + 0.03, 0.075))
  place(c, { in: part(W, 3, 8, 0.4), from: [0, 0.5, 0.5] }, [0, 0, 0], 0, g)
  const zel = m.surface('barTile', style === 'bar' ? { cA: '#33524a', cB: '#24403a', cC: '#6f6a5e' } : {}), tile = skin(stage, panel(L, LOW - H - FF - 0.03), zel, [x0, H + FF + 0.03, 0.009]); stage.wipe(tile, { dir: [0, 1, 0], range: [0.8, 2.3], in: part(W, 4, 8, 0.4), rough: 0.01 }, g)
  place(new Parts().add(zel, at(box(0.01, LOW - H - FF - 0.03, 0.01, { bevel: 0 }), x0, (LOW + H + FF + 0.03) / 2, 0.005)), { in: [0.82, 0.83] }, [0, 0, 0], 0, g)
  const sh = new Parts(), a = x0 + 0.24, b = 3.545, y1 = 1.4, y2 = 1.78, w = b - a, mid = (a + b) / 2
  for (const y of [y1, y2]) { sh.add(M.oak, at(box(w, 0.042, 0.25, { bevel: 0.002, grain: 'x', uv: [y, y] }), mid, y, 0.135)); sh.add(led, at(box(w - 0.08, 0.005, 0.01, { bevel: 0 }), mid, y - 0.0235, 0.035)) }
  place(sh, { in: part(W, 6, 8, 0.4), from: [0, 0, 0.7] }, [0, 0, 0], 0, g)
  const warm = style === 'bar' ? '#7f8f68' : '#ffc793' // lamp colour times tile colour
  g.add(glowLayer(stage, [...[[y1, 0.48], [y2, 0.34]].map(([y, h]) => at(wash(w, h, warm, { strength: 0.95, reach: 0.13, ends: 0.3, edge: 0 }), mid, y - 0.024, 0.0135, 0, 0, Math.PI)), at(wash(w, 0.4, warm, { strength: 0.8, reach: 0.12, ends: 0.3, edge: 0 }), mid, y2 + 0.022, 0.0135)], lit))
  // Bottles, glasses and bar tools
  const items = new THREE.Group(), r = rng(5), row = (x: number, n: number, y: number, s: number, z = 0.13): V3[] => Array.from({ length: n }, (_, i) => [x + i * s, y, z + (r() - 0.5) * 0.05])
  F.bottles(stage, [...row(a + 0.1, 5, y1 + 0.021, 0.1), ...row(b - 0.42, 3, y1 + 0.021, 0.105), ...row(x0 + 1.72, 3, H + FF + 0.03, 0.1, 0.16)], items, 5)
  F.glasses(stage, 'wine', [...row(a + 0.12, 6, y2 + 0.021, 0.095), ...row(a + 0.16, 5, y2 + 0.021, 0.095, 0.2)], items); F.glasses(stage, 'rocks', [...row(b - 0.62, 5, y2 + 0.021, 0.1), ...row(x0 + 0.16, 2, H + FF + 0.03, 0.11, 0.3)], items)
  const o = new Parts().add(M.oak, at(box(0.26, 0.38, 0.018, { bevel: 0.006, grain: 'y' }), x0 + 0.2, H + FF + 0.03 + 0.19, 0.055, -0.1)).add(M.brass, at(cyl(0.036, 0.03, 0.15, 24, 'y', 0.004), x0 + 0.42, H + FF + 0.105, 0.2), at(cyl(0.022, 0.034, 0.05, 24, 'y', 0.003), x0 + 0.42, H + FF + 0.205, 0.2)).add(m.surface('plaster', { color: '#e9e3d6' }), at(F.vase('bowl', 1), a + 1.12, y1 + 0.021, 0.14), at(F.vase('jar', 0.9), a + 0.88, y1 + 0.021, 0.14), at(F.vase('bowl', 1.15), 3.28, H + FF + 0.03, 0.3))
  for (let i = 0; i < 6; i++) o.add(m.plain({ color: i % 2 ? '#7f9a35' : '#d9a62a', rough: 0.45 }), at(softBox(0.062, 0.054, 0.054, 0.027), 3.28 + (r() - 0.5) * 0.12, H + FF + 0.03 + 0.05 + (i > 3 ? 0.04 : 0), 0.3 + (r() - 0.5) * 0.12, r(), r() * 3, r()))
  items.add(o.group(stage)); place(items, { in: [0.88, 0.905], from: [0, 0.08, 0.25] }, [0, 0, 0], 0, g)
}

function island({ m, stage, M, place, glow }: Kit) {
  const x0 = -3.42, x1 = -1.262, z0 = 0.42, z1 = 1.02, h = 0.93, cx = (x0 + x1) / 2, L = x1 - x0, W = T.built as Win, p = new Parts(), t = 0.04
  p.add(M.quartz, at(box(L, t, z1 - z0, { bevel: 0.002 }), cx, h - t / 2, (z0 + z1) / 2), at(box(t, h - t - FF, z1 - z0, { bevel: 0.002, grain: 'y' }), x0 + t / 2, (h - t + FF) / 2, (z0 + z1) / 2), at(box(t, h - t - FF, z1 - z0, { bevel: 0.002, grain: 'y' }), x1 - t / 2, (h - t + FF) / 2, (z0 + z1) / 2))
  p.add(M.cabinet, at(box(L - 2 * t, h - t - FF, z1 - 0.7, { bevel: 0 }), cx, (h - t + FF) / 2, (z1 + 0.68) / 2)).add(M.void, at(box(L - 2 * t, 0.09, 0.02, { bevel: 0 }), cx, 0.055, 0.672))
  place(p, { in: part(W, 2, 8, 0.4), from: [0.4, 0, -0.9] })
  const n = Math.floor((L - 2 * t) / 0.042), sl: FieldItem[] = Array.from({ length: n }, (_, i) => ({ p: [x0 + t + (i + 0.5) * ((L - 2 * t) / n), (h - t + 0.1) / 2, 0.67], in: part(W, 4 + (i / n) * 2, 8, 0.35) }))
  stage.field(box(0.03, h - t - 0.1, 0.022, { bevel: 0.003, grain: 'y' }), M.oak, sl, { from: [0, 0, -0.5], uvJitter: [2.4, 0.6] })
  const seat = m.surface('leather', { cA: '#96633c', cB: '#754926', sheen: 0.2 })
  const st = new Parts(), one = F.stool({ seat, frame: M.black }); [-2.98, -2.34, -1.7].forEach((x, i) => st.put(one, [x, FF, 0.37], (i - 1) * 0.1)); place(st, { in: part(T.furnish as Win, 5, 10, 0.4), from: [0.3, 0.25, -0.6] })
  // Pendants under the oak beam
  const pd = new Parts(), gl = glow('#ffd9ac', 9)
  for (const x of [-2.86, -1.82]) pd.add(M.brass, at(cyl(0.035, 0.035, 0.014, 28, 'y', 0.003), x, LOW - 0.128, BEAM), at(cyl(0.003, 0.003, 0.34, 8), x, LOW - 0.3, BEAM), at(cyl(0.016, 0.022, 0.05, 24, 'y', 0.003), x, LOW - 0.48, BEAM)).add(gl, at(new THREE.SphereGeometry(0.036, 24, 16), x, LOW - 0.55, BEAM)).add(m.glass({ tint: '#f3ead9', opacity: 0.22 }), at(lathe([[0.02, 0], [0.06, -0.02], [0.095, -0.07], [0.1, -0.12], [0.085, -0.165]], 40, 1.4), x, LOW - 0.48, BEAM))
  place(pd, { in: [0.83, 0.855], from: [0, -0.3, 0] })
  const tr = new Parts().add(M.oak, at(lathe([[0, 0], [0.17, 0], [0.18, 0.008], [0.18, 0.028], [0.172, 0.028], [0.168, 0.012], [0, 0.012]], 48), -2.3, h, 0.76)).add(m.surface('plaster', { color: '#e9e3d6' }), at(F.vase('round', 0.9), -2.36, h + 0.012, 0.79)).add(m.plain({ color: '#7d8a5c', rough: 0.8 }), at(F.branches(9, 0.42, 5), -2.36, h + 0.2, 0.79))
  place(tr, { in: [0.885, 0.91], from: [0, 0.15, 0] })
}

function living(k: Kit) {
  const { m, stage, M, place, shade } = k, W = T.furnish as Win, win = (i: number): Win => part(W, i, 10, 0.4)
  const linen = m.surface('linen', { color: '#d9d2c4', scale: 1.4, sheen: 0.3 }), boucle = m.surface('boucle', { color: '#ece6da', sheen: 0.4, scale: 0.7, normal: 0.75 }), cer = m.surface('plaster', { color: '#e9e3d6' })
  place(new Parts().add(m.surface('rugTrellis'), box(3.3, 0.014, 2.6, { bevel: 0.004, grain: 'z' })), { in: win(0), from: [0.6, 0.5, 0] }, [-1.5, FF + 0.007, -1.72])
  // Sofa under the window with the chaise at the near end, two swivel chairs opposite
  place(F.sectional(stage, { len: 2.95, chaise: 1.78, fabric: linen, leg: M.black }), { in: win(1), from: [1.6, 0.25, 0.6] }, [-2.35, FF, -3.45])
  const chair = F.barrelChair(stage, boucle); place(new Parts().put(chair, [-2.4, 0, -0.66], Math.PI - 0.38).put(chair, [-1.12, 0, -0.7], Math.PI + 0.42), { in: win(4), from: [0.6, 0.3, 0.2] }, [0, FF + 0.012, 0])
  const soft = new Parts(), rust = m.surface('linen', { color: '#a5683f', sheen: 0.3 }), olive = m.surface('linen', { color: '#6a6f56', sheen: 0.3 })
  const pil = (mat: LitMaterial, s: number, x: number, z: number, ry: number, y = 0.71, tilt = -0.3) => { const g = F.pillow(s, s, 0.17, x * 7 + z); g.rotateX(tilt); g.rotateY(ry); soft.add(mat, g.translate(x, y, z)) }
  pil(rust, 0.5, -1.86, -2.93, 0.3); pil(boucle, 0.48, -1.5, -2.88, 0.1, 0.7); pil(olive, 0.4, -1.72, -2.74, 0.32, 0.655, -0.4); pil(boucle, 0.5, -0.12, -2.93, -0.1); pil(olive, 0.48, 0.2, -2.9, -0.3, 0.7); pil(rust, 0.36, -0.02, -2.74, -0.16, 0.64, -0.4)
  soft.add(m.surface('boucle', { color: '#c9b08f', scale: 0.7, side: THREE.DoubleSide, sheen: 0.4 }), F.drape([[-0.4, 0.4, -1.98], [-0.37, 0.47, -1.98], [-0.2, 0.505, -1.98], [0.1, 0.512, -1.96], [0.45, 0.505, -1.93], [0.585, 0.48, -1.92], [0.618, 0.4, -1.92], [0.622, 0.18, -1.9]], 0.5, [0, 0, 1], { ripple: 0.007, waves: 4, seed: 4 }))
  place(soft, { in: part(W, 7, 10, 0.3), from: [0, 0.35, 0] }, [0, FF, 0])

  // Drum table with a stone top, small black one between the chairs
  const tb = new Parts().put(F.drumTable({ r: 0.5, h: 0.37, body: M.oak, top: m.surface('marbleGreige') }), [-1.42, 0, -1.78]).put(F.drumTable({ r: 0.2, h: 0.48, body: M.black, top: M.black }), [-1.76, 0, -0.62])
  tb.put(F.bookStack(stage, 3, 1), [-1.55, 0.37, -1.66], 0.5).add(cer, at(F.vase('tall', 0.72), -1.24, 0.37, -1.96), at(F.vase('bowl', 0.9), -1.2, 0.37, -1.6)).add(m.plain({ color: '#8a7a58', rough: 0.9 }), at(F.branches(8, 0.5, 9), -1.24, 0.64, -1.96)).add(M.brass, at(cyl(0.026, 0.026, 0.09, 28, 'y', 0.003), -1.72, 0.525, -0.58))
  place(tb, { in: win(3), from: [0.5, 0.4, 0] }, [0, FF + 0.014, 0])
  place(F.floorLamp({ metal: M.brass, shade, h: 1.6 }), { in: win(5), from: [0.3, 0.2, 0.4] }, [-2.66, FF, -3.42])
}

/** Shared by every style: console, lamp and art on the stair wall, plants, drapes. */
function dressing(k: Kit) {
  const { m, stage, M, place, shade, density } = k, W = T.furnish as Win, win = (i: number): Win => part(W, i, 10, 0.4), cer = m.surface('plaster', { color: '#e9e3d6' })
  const cs = new Parts().put(F.consoleTable({ w: 1.35, wood: M.oak, metal: M.black })).put(F.tableLamp({ base: cer, metal: M.brass, shade, h: 0.6 }), [-0.44, 0.76, 0]).put(F.bookStack(stage, 3, 3), [0.3, 0.76, 0], 0.2).put(F.bookStack(stage, 3, 6), [-0.36, 0.182, 0], 0.1).add(M.black, at(F.vase('bowl', 0.7), 0.3, 0.862, 0)).add(cer, at(F.vase('round', 1), 0.32, 0.182, 0))
  place(cs, { in: win(5), from: [0.3, 0.2, -0.7] }, [0.45, FF, 2.66], Math.PI)
  place(F.framedArt(stage, 0.86, 1.02, m.surface('artField', { scale: 0.7 }), M.oak), { in: win(9), from: [0, 0, 0.5] }, [2.52, 1.42, 0], 0, k.frames.stair.g)
  place(F.plant(stage, { kind: 'olive', h: 1.75, seed: 3, density }), { in: win(8), from: [0.4, 0.3, 0.3] }, [3.58, FF, -3.25])
  place(F.plant(stage, { kind: 'fig', h: 1.4, seed: 5, density, pot: M.black }), { in: win(8), from: [0.4, 0.3, -0.3] }, [-0.36, FF, 2.52])
  const dp = m.surface('linen', { color: k.style === 'bar' ? '#8f8676' : '#e6dfd2', scale: 1.2, side: THREE.DoubleSide }), dr = new Parts()
  for (const [x, w] of [[0.84, 0.36], [3.1, 0.4]]) dr.add(dp, F.curtain(w, 2.16, 5).translate(x, FF + 0.006, -3.68))
  dr.add(M.brass, at(cyl(0.011, 0.011, 2.78, 14, 'x'), 1.99, 2.185, -3.68), at(new THREE.SphereGeometry(0.02, 16, 12), 0.6, 2.185, -3.68), at(new THREE.SphereGeometry(0.02, 16, 12), 3.38, 2.185, -3.68))
  place(dr, { in: win(6), from: [0, -0.2, 0.3] })
}

/** Style "bar": stone-front bar, pool table under a brass light, leather chairs. */
function games({ m, stage, M, frames, place, glow, shade }: Kit) {
  const W = T.furnish as Win, x0 = -3.5, x1 = -1.29, z0 = 0.62, z1 = 1.02, h = 1.06, cx = (x0 + x1) / 2, L = x1 - x0, stone = m.surface('ledgestone'), top = m.surface('marbleGreige', { color: '#7d766c', rough: 0.8 }), brass = M.brass
  const b = new Parts().add(stone, at(box(L, h - FF, 0.05, { bevel: 0, grain: 'x' }), cx, (h + FF) / 2, z0 + 0.025), ...[x0, x1].map((x) => at(box(0.05, h - FF, z1 - z0, { bevel: 0, uv: [x, 0.3] }), x, (h + FF) / 2, (z0 + z1) / 2)))
  b.add(M.cabinet, at(box(L - 0.06, h - FF - 0.1, z1 - z0 - 0.08, { bevel: 0 }), cx, (h + FF) / 2 + 0.04, (z0 + z1) / 2 + 0.03)).add(top, at(box(L + 0.12, 0.05, 0.72, { bevel: 0.004, grain: 'x' }), cx, h + 0.025, 0.72))
  b.add(brass, at(cyl(0.019, 0.019, L, 20, 'x', 0.003), cx, 0.19, z0 - 0.13)); for (const x of [-3.3, cx, -1.5]) b.add(brass, tube([[x, 0.19, z0 - 0.13], [x, 0.13, z0 - 0.1], [x, 0.1, z0]], 0.011, { radial: 12 }))
  b.put(F.bookStack(stage, 2, 9, ['#2c2622', '#6a4a33']), [-1.6, h + 0.05, 0.72], 0.3).add(m.plain({ color: '#e9e2d0', rough: 0.4 }), at(F.vase('bowl', 0.8), -2.7, h + 0.05, 0.75))
  place(b, { in: part(T.built as Win, 2, 8, 0.4), from: [0.4, 0, -0.9] })
  stage.group.add(glowLayer(stage, [at(wash(L - 0.02, 0.75, '#a87a4e', { strength: 0.32, reach: 0.18 }), cx, h - 0.012, z0 - 0.003, 0, Math.PI, Math.PI)], lit))
  const seat = m.surface('leather', { cA: '#7a4a2a', cB: '#57331d', sheen: 0.2 }); const st = new Parts(), one = F.stool({ seat, frame: brass, h: 0.76 }); [-3.12, -2.42, -1.72].forEach((x, i) => st.put(one, [x, FF, 0.24], (i - 1) * 0.12)); place(st, { in: part(W, 5, 10, 0.4), from: [0.3, 0.25, -0.6] })
  F.glasses(stage, 'rocks', [[-2.3, h + 0.05, 0.62], [-2.18, h + 0.05, 0.68]], stage.group)

  // Pool table with a long brass light over it
  place(F.poolTable(stage, { wood: m.surface('walnut', { color: '#c4a68c' }), cloth: m.surface('linen', { color: '#2d6152', scale: 0.5 }), metal: brass }), { in: part(W, 1, 10, 0.4), from: [1.2, 0.3, 0] }, [-1.35, FF, -1.7])
  const pl = new Parts(), bulb = glow('#ffd6a2', 7)
  pl.add(brass, at(cyl(0.014, 0.014, 1.7, 18, 'x', 0.003), 0, 1.86, 0), at(box(0.5, 0.012, 0.06, { bevel: 0.003 }), 0, HIGH - 0.008, 0)); for (const x of [-0.6, 0.6]) pl.add(brass, at(cyl(0.0035, 0.0035, HIGH - 1.86, 8), x * 0.35, (HIGH + 1.86) / 2, 0))
  for (const x of [-0.62, 0, 0.62]) pl.add(brass, at(cyl(0.012, 0.03, 0.05, 20, 'y', 0.003), x, 1.83, 0), at(lathe([[0.035, 0], [0.075, -0.02], [0.125, -0.075], [0.135, -0.11], [0.131, -0.11], [0.12, -0.075], [0.07, -0.025], [0.035, -0.006]], 40, 0.8), x, 1.81, 0)).add(bulb, at(new THREE.SphereGeometry(0.045, 24, 16), x, 1.745, 0))
  place(pl, { in: [0.84, 0.86], from: [0, 0.3, 0] }, [-1.35, 0, -1.7])
  // Cue rack beside the window and a reading corner
  const c = new Parts().add(M.oak, ...[0.62, 1.52].map((y) => at(box(0.62, 0.05, 0.05, { bevel: 0.004, grain: 'x' }), 0, y, 0.03)), at(box(0.62, 0.02, 0.09, { bevel: 0.003, grain: 'x' }), 0, 0.6, 0.05)); for (let i = 0; i < 5; i++) c.add(m.surface('oakNatural'), at(cyl(0.0062, 0.0145, 1.44, 12, 'y', 0.001), -0.22 + i * 0.11, 1.33, 0.05))
  place(c, { in: part(W, 6, 10, 0.4), from: [0, 0, 0.6] }, [1.62, 0, 0], 0, frames.n.g)
  place(F.barrelChair(stage, seat), { in: part(W, 3, 10, 0.4), from: [0.4, 0.3, 0.3] }, [-3.45, FF, -3.1], 0.75); place(F.floorLamp({ metal: brass, shade, h: 1.6 }), { in: part(W, 5, 10, 0.4), from: [0.3, 0.2, 0.4] }, [-2.72, FF, -3.45])
}

/** Style "gym": rubber floor, mirror wall, free weights and a glass-front cedar sauna. */
function gym({ m, stage, M, frames, place, glow, density }: Kit) {
  const W = T.furnish as Win, B = T.built as Win, win = (i: number): Win => part(W, i, 10, 0.4), y = FF + 0.012, frame = m.plain({ color: '#1a1b1d', rough: 0.45, metal: 0.4 }), rubber = m.plain({ color: '#17181a', rough: 0.75 }), steel = M.steel
  const mat = new Parts().add(m.surface('rubberFleck'), at(box(5.0, 0.012, 4.3, { bevel: 0 }), -1.64, FF + 0.002 + 0.006, -1.64)).add(steel, at(box(0.03, 0.013, 4.3, { bevel: 0.003 }), 0.875, FF + 0.007, -1.64), at(box(5.03, 0.013, 0.03, { bevel: 0.003 }), -1.625, FF + 0.007, 0.525)); place(mat, { in: part(B, 0, 8, 0.4), from: [0.6, 0.3, 0] })
  // Mirror wall in three panels between oak slats, light washing down from a slim valance
  const g = frames.w.g, a = 3.42, b = 7.02, mh = 2.0, my = 0.13 + mh / 2, mc = (a + b) / 2, mw = b - a
  const mir = new Parts().add(m.plain({ color: '#dfe3e1', rough: 0.02, metal: 1 }), at(box(mw, mh, 0.012, { bevel: 0 }), mc, my, 0.008)).add(frame, ...[1, 2].map((i) => at(box(0.004, mh, 0.002, { bevel: 0 }), a + (mw * i) / 3, my, 0.0165)), at(box(mw + 0.03, 0.02, 0.03, { bevel: 0.003 }), mc, 0.12, 0.015)); place(mir, { in: part(B, 1, 8, 0.4), from: [0, 0, 0.8] }, [0, 0, 0], 0, g)
  if (density >= 0.7) { const r = new PlanarReflection(new THREE.PlaneGeometry(mw - 0.004, mh - 0.004), stage, { res: 1024, tint: '#e6ebe8' }); r.position.set(mc, my, 0.0155); stage.add(r, { in: part(B, 1, 8, 0.4), from: [0, 0, 0.8] }, g) }
  const sl: FieldItem[] = [], sx = [[2.92, a - 0.02], [b + 0.02, 7.56]]; sx.forEach(([p, q]) => { const n = Math.floor((q - p) / 0.042); for (let i = 0; i < n; i++) sl.push({ p: [p + (i + 0.5) * ((q - p) / n), LOW / 2, 0.026], in: part(B, 2 + i / n, 8, 0.4) }) })
  stage.field(box(0.028, LOW - 0.03, 0.018, { bevel: 0.002, grain: 'y' }), M.oak, sl, { from: [0, 0, 0.5], uvJitter: [2.4, 0.6] }, g); place(new Parts().add(M.void, ...sx.map(([p, q]) => at(box(q - p, LOW, 0.014, { bevel: 0 }), (p + q) / 2, LOW / 2, 0.008))), { in: part(B, 1, 8, 0.3) }, [0, 0, 0], 0, g)

  const pad = m.surface('leather', { cA: '#2c2d2f', cB: '#1d1e20' })
  place(F.powerRack(stage, { frame, steel, rubber }), { in: win(1), from: [0.8, 0.3, 0.4] }, [-2.75, y, -3.05]); place(F.gymBench({ frame, pad }), { in: win(3), from: [0.5, 0.3, 0.4] }, [-2.75, y, -2.35])
  place(F.dumbbellRack({ frame, steel, rubber, w: 1.9 }), { in: win(2), from: [0.8, 0.3, 0] }, [-3.72, y, -0.78], Math.PI / 2)
  place(F.treadmill(stage, { frame, steel, glow: glow('#7fc3e8', 1.6) }), { in: win(4), from: [0.6, 0.3, 0.3] }, [0.35, y, -3.15], -Math.PI / 2)
  const sm = new Parts(), sage = m.plain({ color: '#7f8f7e', rough: 0.85 }), clay = m.plain({ color: '#b97a55', rough: 0.85 })
  sm.add(sage, at(box(0.62, 0.006, 1.75, { bevel: 0.002 }), -0.75, 0.003, -0.55, 0, 1.15)).add(clay, at(cyl(0.075, 0.075, 0.45, 28, 'x', 0.006), -1.35, 0.075, 0.22, 0, 0.35)).add(m.plain({ color: '#c9cdca', rough: 0.35 }), at(new THREE.SphereGeometry(0.31, 40, 28), -3.22, 0.305, 0.36))
  ;[[-2.35, 0.27, 0.105], [-2.05, 0.3, 0.095], [-1.78, 0.27, 0.085]].forEach(([x, z, r]) => sm.add(rubber, at(F.kettlebell(r), x, 0, z, 0, 0.4)))
  place(sm, { in: win(7), from: [0.4, 0.4, 0] }, [0, y, 0])
  sauna({ m, stage, M, place, glow })
}

/** Cedar box with a frameless glass front, two benches and light under them. */
function sauna({ m, stage, M, place, glow }: Pick<Kit, 'm' | 'stage' | 'M' | 'place' | 'glow'>) {
  const x0 = -4.13, x1 = -1.86, z0 = 1.02, z1 = 2.43, h = 2.14, cedar = m.surface('pine', { color: '#d6b294', rough: 1.1 }), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, L = x1 - x0, D = z1 - z0, W = T.built as Win, s = new Parts()
  const boards = (n: number, len: number, f: (i: number, g: THREE.BufferGeometry) => THREE.BufferGeometry) => { for (let i = 0; i < n; i++) s.add(cedar, f(i, box(len, 0.092, 0.014, { bevel: 0.003, grain: 'x', uv: [i * 0.7, i * 0.31] }))) }
  const n = Math.floor(h / 0.095); boards(n, L, (i, g) => at(g, cx, 0.06 + i * 0.095, z1 - 0.01, 0, Math.PI)); boards(n, D, (i, g) => at(g, x0 + 0.01, 0.06 + i * 0.095, cz, 0, Math.PI / 2)); boards(n, D, (i, g) => at(g, x1 - 0.05, 0.06 + i * 0.095, cz, 0, -Math.PI / 2)); boards(Math.floor(D / 0.095), L, (i, g) => at(g, cx, h - 0.03, z0 + 0.05 + i * 0.095, Math.PI / 2))
  // Outside: slatted oak on the open side, black trim round the glass
  for (let i = 0; i < Math.floor(D / 0.042); i++) s.add(M.oak, at(box(0.018, LOW - 0.02, 0.028, { bevel: 0.002, grain: 'y', uv: [i * 0.3, 0] }), x1 + 0.012, LOW / 2 + 0.005, z0 + 0.02 + (i + 0.5) * ((D - 0.02) / Math.floor(D / 0.042))))
  s.add(M.void, at(box(0.04, LOW - 0.01, D, { bevel: 0 }), x1 - 0.02, LOW / 2 + 0.004, cz)).add(M.oak, at(box(L, LOW - h, 0.05, { bevel: 0.002, grain: 'x' }), cx, (LOW + h) / 2, z0 + 0.02)).add(M.black, at(box(L, 0.025, 0.045, { bevel: 0.002 }), cx, h - 0.012, z0 + 0.02), at(box(L, 0.02, 0.045, { bevel: 0.002 }), cx, FF + 0.012, z0 + 0.02), at(box(0.025, h, 0.045, { bevel: 0.002 }), x1 - 0.045, h / 2, z0 + 0.02))
  // Benches along the back, slatted, with a backrest rail
  for (const [y, zz, d] of [[0.46, z1 - 0.72, 0.4], [0.9, z1 - 0.32, 0.56]]) { const k = Math.round(d / 0.098); for (let i = 0; i < k; i++) s.add(cedar, at(box(L - 0.1, 0.028, 0.086, { bevel: 0.005, grain: 'x', uv: [i, y] }), cx - 0.02, y, zz - d / 2 + (i + 0.5) * (d / k))); s.add(cedar, at(box(L - 0.1, 0.09, 0.024, { bevel: 0.003, grain: 'x' }), cx - 0.02, y - 0.06, zz - d / 2 + 0.03)) }
  for (const y of [1.2, 1.34]) s.add(cedar, at(box(L - 0.14, 0.07, 0.022, { bevel: 0.006, grain: 'x' }), cx, y, z1 - 0.06))
  // Heater with stones, bucket, towels
  const hx = x0 + 0.34, hz = z0 + 0.36, r = rng(8); s.add(M.black, at(softBox(0.4, 0.6, 0.34, 0.03), hx, 0.42, hz), at(box(0.44, 0.03, 0.38, { bevel: 0.004 }), hx, 0.72, hz)); for (let i = 0; i < 26; i++) s.add(m.plain({ color: '#54524e', rough: 0.9 }), at(new THREE.IcosahedronGeometry(0.045 + r() * 0.02, 1), hx + (r() - 0.5) * 0.32, 0.755 + r() * 0.05, hz + (r() - 0.5) * 0.26, r() * 6, r() * 6))
  const tw = m.surface('linen', { color: '#efeae0' }); for (let i = 0; i < 3; i++) s.add(tw, at(cyl(0.055, 0.055, 0.34, 24, 'z', 0.012), x1 - 0.4 - i * 0.115, 0.972, z1 - 0.32))
  s.add(cedar, at(lathe([[0, 0], [0.11, 0], [0.13, 0.2], [0.122, 0.2], [0.105, 0.015], [0, 0.015]], 28), x1 - 1.1, 0.474, z1 - 0.74)).add(glow('#ffc48a', 9), ...[[0.4, z1 - 0.88], [0.83, z1 - 0.56]].map(([y, z]) => at(box(L - 0.24, 0.008, 0.012, { bevel: 0 }), cx, y, z)), at(box(L - 0.3, 0.008, 0.012, { bevel: 0 }), cx, 1.27, z1 - 0.03))
  place(s, { in: part(W, 2, 8, 0.5), from: [0.6, 0, -0.8] })
  const gl = new Parts().add(m.glass({ tint: '#e6d8c6', opacity: 0.1 }), at(plane(L - 0.08, h - 0.05), cx, h / 2, z0 + 0.02)).add(M.black, ...[-0.36, 0.36].map((q) => at(box(0.006, h - 0.05, 0.014, { bevel: 0 }), cx + 0.1 + q, h / 2, z0 + 0.02)), at(cyl(0.012, 0.012, 0.6, 16), cx - 0.18, 1.05, z0 - 0.025), ...[0.78, 1.32].map((q) => at(cyl(0.007, 0.007, 0.045, 10, 'z'), cx - 0.18, q, z0)))
  place(gl, { in: part(W, 5, 8, 0.4), from: [0, 0, -0.6] })
  const w1 = { strength: 1, reach: 0.22 }; stage.group.add(glowLayer(stage, [at(wash(L - 0.12, 0.5, '#b98254', w1), cx, 1.27, z1 - 0.019, 0, Math.PI, 0), at(wash(L - 0.12, 0.36, '#b98254', w1), cx, 0.84, z1 - 0.55, 0, Math.PI, Math.PI), at(wash(L - 0.12, 0.38, '#b98254', w1), cx, 0.4, z1 - 0.89, 0, Math.PI, Math.PI)], lit))
}


// ---- light, cameras, notes ---------------------------------------------------------------------------

function story({ stage, style }: Kit): SceneInstance {
  blueprint(stage, {
    window: [0.13, 0.335], thickness: 0.008,
    volumes: [[-4.13, 0.004, -3.7, -3.85, LOW, 0.4], [-4.13, 0.004, 1.82, -1.72, 0.9, MECH], [-3.42, 0.004, 0.42, -1.26, 0.93, 1.02], [-4.13, 0.004, MECH, ST.x1, LOW, 3.78], [-2.35, 0.004, -3.45, 0.6, 0.75, -2.49], [TRAY.x0, LOW, TRAY.z0, TRAY.x1, LOW + 0.01, TRAY.z1]],
    dims: [{ a: [-3.0, 0.006, -3.7], b: [-3.0, 0.006, 0.4], text: "13'-6\"" }, { a: [1.3, 0.006, -3.75], b: [1.3, 0.006, 3.75], text: "24'-11\"" }, { a: [-3.42, 0.006, 0.12], b: [-1.26, 0.006, 0.12], text: "7'-1\"" }],
  })
  const lamps = (p: number): Lamp[] => {
    const l: Lamp[] = [], on = lit(p), bulbs = p < 0.545 ? 1 : 0, work = Math.min(seg(p, 0.425, 0.45), 1 - seg(p, 0.69, 0.71)), mid = seg(p, 0.69, 0.71) * (1 - on)
    if (on > 0) {
      const c = '#ffecd8', a = (pos: V3, target: V3, intensity: number, shadow = false, angle = 0.95, color = c) => l.push({ pos, target, intensity: intensity * on, shadow, angle, color, penumbra: 0.9 })
      if (style === 'bar') a([-1.35, 1.7, -1.7], [-1.35, 0, -1.7], 6.5, true, 1.25, '#ffe0b8'); else a([-1.6, 2.44, -1.45], [-1.6, 0, -1.55], 17, true, 1.15); a([-2.7, 2.18, 1.3], [-2.8, 1.0, 2.3], 11, true, 1.15); a([1.9, 2.44, -0.6], [1.7, 0, -0.7], 13, true, 1.2)
      a([-3.35, 2.2, -2.75], [-4.05, 0.8, -2.85], 7); a([-3.35, 2.2, -0.45], [-4.05, 0.8, -0.35], 7); a([0.4, 2.2, 1.75], [0.4, 0.6, 2.85], 8); a([-0.2, 2.2, -2.7], [-0.4, 0, -3.3], 7)
      if (style === 'gym') a([-3, 2.08, 1.5], [-3, 0.4, 2.1], 11, false, 1.2, '#ffd9b0'); else a([3.1, 2.2, 1.6], [2.4, 0, 2.9], 7)
    } else {
      if (bulbs) BULBS.forEach(([x, z]) => l.push({ pos: [x, 2.38, z], target: [x, 0, z], intensity: 11, shadow: true, angle: 1.5, penumbra: 0.4, color: '#ffe0bc', distance: 9 }))
      if (work > 0) { l.push({ pos: [2.8, 1.5, -2.75], target: [-2.4, 1.0, 0.2], intensity: 34 * work, shadow: true, angle: 1.0, color: '#fff0da', distance: 14 }); l.push({ pos: [-0.45, 1.7, 1.6], target: [-2.8, 1.3, -1.6], intensity: 17 * work, shadow: !bulbs, angle: 0.78, color: '#fff0da', distance: 11 }) }
      if (mid > 0) l.push({ pos: [0.5, 2.4, -0.5], target: [0.2, 0, -0.6], intensity: 26 * mid, shadow: true, angle: 1.35, color: '#ffeedd', distance: 9 }, { pos: [-2.6, 2.2, 1.2], target: [-2.6, 0, 1.2], intensity: 15 * mid, angle: 1.3, color: '#ffeedd' })
    }
    return l
  }
  return {
    camera: [
      { p: 0, pos: [3.95, 1.55, -0.5], look: [-3, 1.24, 0], fov: 52, exposure: 3.4, blur: 0.05 },
      { p: 0.1, pos: [3.7, 1.55, -0.85], look: [-3, 1.2, 0.1], fov: 52, exposure: 3.4, blur: 0.05 },
      { p: 0.2, pos: [3.6, 1.95, -1.7], look: [-1.5, 0.15, 0.05], fov: 54, exposure: 3.4, blur: 0 },
      { p: 0.28, pos: [3.65, 1.9, -1.8], look: [-1.6, 0.35, 0.1], fov: 54, exposure: 3.4, blur: 0 },
      { p: 0.36, pos: [3.75, 1.6, -1.5], look: [-2.4, 0.95, 0.1], fov: 54, exposure: 3.2, blur: 0.04 },
      { p: 0.5, pos: [3.5, 1.55, -1.75], look: [-3.2, 1.15, 0.5], fov: 54, exposure: 2.6, blur: 0.05 },
      { p: 0.6, pos: [3.2, 1.55, -1.1], look: [-3.4, 1.2, -0.2], fov: 54, exposure: 2.4 },
      { p: 0.68, pos: [3.3, 1.45, -0.5], look: [-3.4, 1.15, -0.5], fov: 52, exposure: 2.2 },
      { p: 0.74, pos: [3.35, 0.62, -0.9], look: [-2.6, 0.3, -1.25], fov: 46, exposure: 2.5, blur: 0.3 },
      { p: 0.81, pos: [1.2, 1.25, -1.1], look: [-4.1, 1.08, -1.45], fov: 48, exposure: 2.6, blur: 0.1 },
      { p: 0.875, pos: [-1.3, 1.38, -0.55], look: [-3, 1.08, 2.4], fov: 50, exposure: 1.8, blur: 0.12 },
      { p: 0.905, pos: [-1.15, 1.38, -0.5], look: [-3, 1.08, 2.3], fov: 50, exposure: 1.8, blur: 0.12 },
      { p: 0.955, pos: [1.4, 1.42, -0.2], look: [-3.8, 1.02, -1.1], fov: 48, exposure: 1.8, blur: 0.1 },
      { p: 1, pos: [3.6, 1.38, -0.35], look: [-3.2, 1, -0.85], fov: 48, exposure: 1.8, blur: 0.05 },
    ],
    notes: [
      { p: [0.03, 0.13], at: [-1.15, 1.75, BEAM], text: 'Steel stays put' }, { p: [0.03, 0.13], at: [0.2, 2.28, 0.13], text: 'Low main duct' },
      { p: [0.18, 0.3], at: [-4, 1.3, -1.6], text: 'Media wall' }, { p: [0.18, 0.3], at: [-2.4, 1, 1.9], text: 'Wet bar' },
      { p: [0.5, 0.57], at: [0.2, LOW, 0.05], text: 'Soffit hides duct' }, { p: [0.95, 1], at: [TRAY.x0, 2.45, -2.6], text: 'Lit tray ceiling' },
    ],
    lamps, sun: () => ({ dir: REAR_SUN, day: 0.85, cloud: 0.4 }),
    gi: [{ id: 'before', p: 0.1 }, { id: 'frame', p: 0.5 }, { id: 'board', p: 0.66 }, { id: 'trim', p: 0.82 }, { id: 'after', p: 1 }], envSwitch: 0.72,
    stills: { card: { p: 1, ...(style === 'gym' ? { pos: [2.2, 1.45, -1.3], look: [-3.3, 0.98, -0.85], fov: 47 } : style === 'bar' ? { pos: [1.7, 1.5, -3.05], look: [-3.0, 0.9, 0.0], fov: 47 } : { pos: [2.4, 1.4, 0.35], look: [-3.4, 0.95, -1.35], fov: 46 }) as { pos: V3; look: V3; fov: number }, exposure: style === 'bar' ? 2.6 : style === 'gym' ? 2.1 : 1.8 }, hero: { p: 1, pos: [3.6, 1.38, -0.35], look: [-3.2, 1, -0.85], fov: 48, exposure: 1.8 } },
  }
}
