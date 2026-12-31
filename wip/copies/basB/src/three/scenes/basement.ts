import * as THREE from 'three'
import type { Stage } from '../engine/stage'
import type { BuildContext, Lamp, SceneDef, SceneInstance } from '../engine/types'
import { lerp, seg, smooth, stagger, type FieldItem, type PartTiming } from '../engine/stage'
import type { LitMaterial } from '../engine/materials'
import { at, box, cyl, extrude, lathe, merge, metricUV, pipe, plane, rng, softBox, tube, wall, type V3 } from '../kit/geo'
import { casing, circle, crownRun, drywallSheets, jamb, panel, plate, PROFILES, sheathing, skin, studs, trimRun, wallFrame, windowUnit, yardRing, type Opening } from '../kit/envelope'
import { blueprint } from '../kit/blueprint'
import * as job from '../kit/jobsite'
import * as F from '../kit/furniture'
import { glowLayer, Parts, wash } from '../kit/furniture'
import { PlanarReflection } from '../kit/bath'
import * as demo from '../kit/demolition'
import * as fit from '../kit/install'
import * as fin from '../kit/fitout'
import { waterfall } from '../kit/cabinetry'
import * as low from '../kit/basement'
import { field2 } from '../kit/basement'
import * as below from '../kit/cellar'
import * as mudwork from '../kit/finishing'
import * as gear from '../kit/paintgear'
import * as old from '../kit/neglect'
import { hasScan, scan, scanHeight } from '../kit/scans'
import * as ware from '../kit/cellarware'
import * as bench from '../kit/bench'
import * as close from '../kit/closein'
import * as live from '../kit/livein'
import { CameraPath, type CamKey } from '../engine/camera-path'
import { PLAN, REAR_SUN } from './house-plan'

const R = PLAN.basement.room, WIN = PLAN.basement.north.windows[0], DOOR = PLAN.basement.north.doors[0]
/** Finished floor, dropped ceiling, tray ceiling, underside of the old joists and of the subfloor above */
const FF = 0.012, LOW = 2.22, HIGH = 2.46, JOIST = 2.5, DECK = 2.735
/** Steel beam line, column spots, partition in front of the mechanical room */
const BEAM = 0.8, POSTS = [2.6, -1.15], MECH = 2.45
/** Where film and planks are cut round the base plates of the columns */
const POST_CUTS = POSTS.map((x): Opening => [x - 0.111, BEAM - 0.111, x + 0.111, BEAM + 0.111])
/** Stairs climb west along the south wall: first riser, top riser, inner face, width */
const ST = { x0: 3, x1: -0.6, z: 2.85, rise: 0.19, run: 3.6 / 14, n: 14 }
const WELL: Opening = [ST.x1 - R[0], ST.z - R[2], 2.6 - R[0], R[5] - R[2]]
const TRAY = { x0: -3.3, x1: 3.6, z0: -3.4, z1: 0.04 }

/** The build schedule. One place to read the order of trades. */
const T = {
  frame: [0.468, 0.516], rough: [0.512, 0.56], batts: [0.548, 0.584], board: [0.578, 0.64], paint: [0.672, 0.706],
  floor: [0.7, 0.772], trim: [0.765, 0.805], built: [0.785, 0.85], light: [0.84, 0.9], furnish: [0.85, 0.915],
} satisfies Record<string, [number, number]>
/** Hidden layers go once they are covered: studs behind board, the rest behind paint */
const BOARDED = 0.645, HIDE = 0.712
type Win = [number, number]
type V2 = [number, number]
/** Story moment at which the state of film picture i begins (pictures are 1/126 apart) */
const pic = (i: number) => (i - 0.5) / 126
/** On site from picture a until picture b */
const on = (a: number, b = 260): PartTiming => ({ ...(a > 0 ? { in: [pic(a), pic(a)] as Win } : {}), ...(b < 200 ? { out: [pic(b), pic(b)] as Win } : {}) })
const ss = (a: number, b: number, x: number) => smooth(Math.max(0, Math.min(1, (x - a) / (b - a))))
const part = (w: Win, i: number, n: number, len = 0.45) => stagger(i, n, w[0], w[1], len)
const lit = (p: number) => smooth(seg(p, ...(T.light as Win)))

export const basement: SceneDef = {
  id: 'basement',
  // Taller than the finished ceiling so bounced light also reaches the open joists
  room: [R[0], R[1], R[2], R[3], 2.76, R[5]],
  build(ctx) {
    const k = kit(ctx)
    shell(k); services(k); clutter(k); lumber(k); neglected(k, [...POSTS.map((x): V3 => [x, BEAM, 0.1]), [-2.02, 3.12, 0.25], [-3.45, 3.2, 0.42], [-3.8, -0.4, 0.42], [-3.8, -1.6, 0.42], [-3.85, 1.36, 0.45], [-3.3, 1, 0.28], [-3.4, -3.35, 0.5], [-2.24, -3.5, 0.42], [-1.5, -3.5, 0.3], [-0.45, -3.6, 0.6], [0.5, -3.3, 0.3], [-0.93, 0.1, 0.08], [-0.93, 1.35, 0.08], [-2.05, 0.18, 0.25], [-0.3, 2.42, 0.36], [0.95, 2.38, 0.3], [1.5, 2.4, 0.3], [-1.02, 2.3, 0.22]]); tearOff(k); openSlab(k); jobsite(k); outside(k)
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
    paint: m.surface('drywall', { color: dark ? '#3a4744' : '#ddd7cc' }), ceiling: m.surface('drywall', { color: dark ? '#e6e1d7' : '#f4f3ef' }), trim: m.plain({ color: dark ? '#33403d' : '#f4f2ec', rough: 0.38 }),
    oak: dark ? m.surface('walnut') : m.surface('oakNatural', { rough: 1.1, cA: '#cdb08a', cB: '#b6956c', cC: '#86684a' }), cabinet: m.plain({ color: dark ? '#232a29' : '#474b43', rough: 0.45 }), quartz: m.surface('quartzWhite'), stone: m.surface('marbleGreige', { color: dark ? '#6e685f' : '#c9c1b4', rough: 1.6 }),
    brass: m.surface('brushed', { color: '#d9c39c', rough: 1.15 }), black: m.plain({ color: '#141414', rough: 0.42, metal: 0.3 }), steel: m.surface('brushed', { color: '#cdd0d2' }), void: m.plain({ color: '#0a0a0a', rough: 0.9 }),
    joist: m.surface('pine', { color: '#a79c8e' }), pine: m.surface('pine'), block: m.surface('cmu'), zinc: m.surface('galvanized'), pvc: m.plain({ color: '#e9e6dc', rough: 0.35 }), primer: m.plain({ color: '#5f4080', rough: 0.45 }), copper: m.surface('brushed', { color: '#b8693c', rough: 1.2 }), iron: m.plain({ color: '#2a2a2b', rough: 0.55, metal: 0.3 }),
  }
  const led = glow('#ffcf9a', 9), shade = glow('#ffd9ae', 1.35, { side: THREE.DoubleSide, base: '#cbbfae' })
  /** Put parts or an object on the timeline at a spot in the room (or in a wall group) */
  const place = (o: Parts | THREE.Object3D, t: PartTiming = {}, pos: V3 = [0, 0, 0], ry = 0, parent?: THREE.Object3D) => {
    const g = o instanceof Parts ? o.group(stage) : o; g.position.set(...pos); g.rotation.y = ry
    return stage.add(g, t, parent)
  }
  return { m, stage, style, density, M, glow, led, shade, place, frames: { n: wallFrame(stage, R, 'n'), s: wallFrame(stage, R, 's'), e: wallFrame(stage, R, 'e'), w: wallFrame(stage, R, 'w'), bar: wallFrame(stage, [R[0], 0, R[2], ST.x1, HIGH, MECH], 's'), nib: wallFrame(stage, [ST.x1, 0, MECH, 4, HIGH, ST.z], 'w'), stair: wallFrame(stage, [ST.x1, 0, R[2], ST.x0, HIGH, ST.z], 's') } }
}

/** A lamp tape or bulb hidden from view that the path-traced pictures get as a real light: from a to b in the coordinates of `g`, shining toward `face` (all round without it) */
function tape(stage: Kit['stage'], g: THREE.Object3D, a: V3, b: V3, color: string, power: number, on: (p: number) => number, face?: V3) {
  g.updateMatrix(); const q = (v: V3, w = 1) => { const u = new THREE.Vector3(...v); return (w ? u.applyMatrix4(g.matrix) : u.transformDirection(g.matrix)).toArray() as V3 }, l = (stage.group.userData.strips ??= []) as object[]
  l.push({ a: q(a), b: q(b), color, power, on, ...(face ? { face: q(face, 0) } : {}) })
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
/** Flat polygon in the XY plane, facing +z */
const poly = (pts: [number, number][]) => metricUV(new THREE.ShapeGeometry(new THREE.Shape(pts.map(([a, b]) => new THREE.Vector2(a, b)))), 'x')

// ---- the house that is always there -----------------------------------------------------------------

function shell({ m, stage, M, frames }: Kit) {
  const { x1, z } = ST, W = R[3] - R[0], D = R[5] - R[2], L = 0.2
  const ops = { n: [WIN, DOOR], s: [], e: [], w: [] } as Record<string, Opening[]>
  for (const k of ['n', 's', 'e', 'w'] as const) sheathing(stage, { ...frames[k], h: 2.76 }, M.block, ops[k])
  // Slab: the old surface, sawn open for the drains (see openSlab); a clean one takes over under the planks
  const clean = skin(stage, plane(W + 2 * L, D + 2 * L, 'y', { seg: [1, 1] }), m.surface('concrete', { color: '#f1efec', k: [0.15, 0.25, 0, 0] })); stage.show(stage.add(clean), T.floor[1])
  // forty years of wear are painted into it corner by corner, the same at every stage; round the trench it is laid again with what the saw and the digging leave behind
  const old = m.surface('slabOld', { vertexColors: true }), dry = m.surface('slabOld', { vertexColors: true, k: [0.5, 0, 0, 0] }), AREA: Opening = [-4.35, -1.9, -0.7, 4], n = low.field2(23), paths = CRACKS.map((c, i) => below.crackPath(c.at, i + 3))
  const wear = below.slabWear({ walls: [-4.265, -3.915, 4.265, 3.915], cracks: paths, rust: [...POSTS.map((x) => [x, BEAM, 0.1, 1] as [number, number, number, number]), [-2.02, 3.12, 0.25, 0]], patches: POSTS.map((x) => [x, BEAM, 0.215] as V3), oil: [[1.15, -2.45, 0.16], [0.35, 1.2, 0.1]] })
  const laid = (r: Opening, step: number, by: (x: number, z: number) => V3, holes: Opening[], a: number, b: number, mat = old) => stage.show(stage.add(skin(stage, below.slabGrid(r, step, by, holes), mat, [0, 0.001, 0])), a, b)
  laid([-4.35, -4, 4.35, 4], 0.06, wear, [AREA], -1, pic(PREP));
  /** `wet`: slurry thrown up by the blade, `pale`: the same dried to powder, `mud`: clay trodden about where it is piled, `site`: dust over all of it, scuffed by boots, `film`: grey-brown over old stains and all once earth is dug, `spot`: powder left where the pieces lay */
  // slurry of the wet saw: a band along every cut, the wheels of the saw through it, dried to a skin a day later. In 47 only two cuts are made
  const CUTS = TRENCH.map(([x, z], i) => [x, z, ...TRENCH[(i + 1) % TRENCH.length]]), TRACKS = [[-2.536, 2.9, -2.536, -1.15], [-2.994, 2.9, -2.994, -1.1], [-3.096, 2.8, -3.096, -1.1], [-3.554, 2.75, -3.554, -1.0], [-2.6, 1.514, -0.6, 1.514], [-2.45, 1.056, -0.5, 1.1], [-1.114, 1.5, -1.114, 3.3], [-0.656, 1.5, -0.656, 3.3], [-3.1, -1.164, -1.9, -1.2], [-3.1, -0.71, -1.9, -0.74]], cutWet = low.slurry({ cuts: CUTS, wheels: TRACKS, wet: 1 }), cutDry = low.slurry({ cuts: CUTS, wheels: TRACKS, wet: 0 }), sawnWet = low.slurry({ cuts: [[-3.14, -1.2, -2.42, -1.2], [-2.5, 0.35, -2.5, 2.76]], wheels: [[-2.536, 2.9, -2.536, 0.75], [-2.994, 2.9, -2.994, 0.75]], wet: 1, wide: 0.85 })
  const seen = new Map<number, V3>(), worn = (x: number, z: number): V3 => { const k = Math.round(x * 1e4) * 1e6 + Math.round(z * 1e4); let c = seen.get(k); if (!c) seen.set(k, (c = wear(x, z))); return [...c] }
  const mess = (wet: number, pale: number, mud: number, site = pale, film = 0, spot = 0) => (x: number, z: number): V3 => {
    const c = worn(x, z), by = (k: V3, w: number, f: () => number) => { const t = w > 0 ? w * f() : 0; if (t > 0) k.forEach((v, i) => (c[i] = c[i] * (1 - t * 0.55) + (c[i] * 0.45 + 0.55) * v * t * 0.55 + c[i] * (v - 1) * t * 0.45)) }
    const d = Math.min(...OPEN.map(([a, b, e, f]) => Math.hypot(Math.max(a - x, 0, x - e), Math.max(b - z, 0, z - f)))), e = d + 0.24 * (n(x * 3.1, z * 3.1, 4) - 0.5), g = ss(0, 0.7, Math.min(-0.7 - x, z + 1.9))
    by([0.8, 0.82, 0.84], wet > 0.9 ? 0 : wet * ss(0.2, 0.05, e), () => 1)
    by([1.27, 1.265, 1.24], d < 1.6 ? pale : 0, () => Math.max(ss(0.36, 0.1, e) * (0.5 + 0.7 * n(x * 11, z * 11 + 5, 3)), 0.75 * ss(1.45, 0.1, e) * ss(0.22, 0.6, n(x * 5 + 8, z * 5, 4))))
    by([1.42, 1.42, 1.4], d < 0.15 ? Math.min(1, pale * 1.6) : 0, () => ss(0.075, 0.03, d + 0.13 * (n(x * 13 + 2, z * 13, 3) - 0.42)) * (0.55 + 0.45 * n(x * 45, z * 45, 2)))
    by([0.8, 0.8, 0.79], pale * 0.5 * ss(0.22, 0.27, e) * ss(0.36, 0.29, e), () => 1)
    by([0.93, 0.885, 0.815], g * film, () => 0.7 + 0.5 * n(x * 2.3 + 11, z * 2.3, 4))
    if (g * site > 0) { const foot = n(x * 7.5 + 3, z * 7.5, 3); by([1.17, 1.165, 1.14], g * site, () => ss(0.34, 0.66, n(x * 1.5 + 60, z * 1.5, 4))); by([0.8, 0.79, 0.77], g * site * ss(0.56, 0.68, foot) * ss(2.2, 0.4, d), () => 1); by([1.15, 1.15, 1.13], g * site * ss(0.4, 0.3, foot) * ss(1.6, 0.2, d), () => 1) }
    by([0.66, 0.55, 0.46], mud, () => Math.max(ss(1.3, 0.6, Math.hypot(x + 3.85, (z + 1.4) * 0.62) + 0.7 * (n(x * 4 + 20, z * 4, 4) - 0.5)), e < 0.42 ? ss(0.42, 0.03, e) * ss(0.3, 0.52, n(x * 8 + 40, z * 8, 4)) * (x < -3 ? 1 : 0.85) : 0, ss(0.16, 0.01, d) * 0.7))
    if (wet > 0) return (wet > 0.9 ? sawnWet : wet > 0.4 ? cutWet : cutDry)(c, x, z)
    if (spot && x < -2.6 && z > -1.2 && z < 2) by([1.5, 1.49, 1.44], spot, () => ss(1.12, 0.55, Math.hypot((x + 3.62) / 0.62, (z - 0.42) / 0.95) + 0.9 * (n(x * 5 + 70, z * 5, 4) - 0.5)))
    return c
  }
  const dig = mess(0, 0.85, 0.95, 0.75, 0.95, 1), sawn = mess(1, 0.2, 0, 0.35)
  for (const [a, b, holes, by] of [[0, 47, [], wear], [47, 48, [], sawn], [48, 49, [[-3.06, -1.2, -2.5, 0.45]], mess(0.45, 0.85, 0)], [49, 50, [OPEN[0]], mess(0.3, 1, 0)], [50, 57, OPEN, dig], [57, PREP, OPEN, mess(0, 0.3, 0.1, 0.4)]] as [number, number, Opening[], (x: number, z: number) => V3][]) laid(AREA, a > 46 && b < 51 ? 0.013 : a > 47 && b < PREP ? 0.026 : 0.036, by, holes, a ? pic(a) : -1, pic(b))
  // vacuumed, then mopped: the same slab with all its marks, a little paler at every step
  const CLEAN: [number, number][] = [[PREP, 0.86], [86, 0.76], [88, 0.66], [89, 0.54]], last = mess(0, 0.3, 0.1, 0.4), less = (by: (x: number, z: number) => V3, k: number) => (x: number, z: number) => by(x, z).map((v) => 1 + (v - 1) * k) as V3
  CLEAN.forEach(([a, k], i) => { const b = CLEAN[i + 1] ? pic(CLEAN[i + 1][0]) : T.floor[1], mat = a < 89 ? old : dry; laid([-4.35, -4, 4.35, 4], 0.06, less(wear, k), [AREA], pic(a), b, mat); laid(AREA, 0.036, less(last, k), OPEN, pic(a), b, mat) })
  // printed over it: soles that stood in the slurry, later in the clay, and one track of the barrow
  const level = (by: (x: number, z: number) => V3, st = 0.026) => { const [a, b, c, d] = AREA, sx = (c - a) / Math.round((c - a) / st), sz = (d - b) / Math.round((d - b) / st), K = new Map<number, V3>(), q = (i: number, j: number) => { const k = i * 1000 + j; let v = K.get(k); if (!v) K.set(k, (v = by(a + i * sx, b + j * sz))); return v }; return (x: number, z: number): V3 => { const u = (x - a) / sx, v = (z - b) / sz, i = Math.floor(u), j = Math.floor(v), A = q(i, j), B = q(i + 1, j), C = q(i, j + 1), E = q(i + 1, j + 1); return A.map((w, k) => lerp(lerp(w, B[k], u - i), lerp(C[k], E[k], u - i), v - j)) as V3 } } // as the painted grid shows it, or the prints would have a border
  const PALE: V3 = [1.3, 1.3, 1.27], DARK: V3 = [0.74, 0.73, 0.71], track = (l: below.Mark[], by: (x: number, z: number) => V3, a: number, b: number) => stage.show(stage.add(below.prints(stage, l, level(by, b < 51 ? 0.013 : 0.026), old, a > 49 ? TRENCH : TRUNK)), pic(a), pic(b))
  const early = [...below.walk([[-2.15, -1.5], [-2.2, -0.2], [-2.05, 0.9], [-1.5, 1.3]], DARK, 1, 0.9, 0.5), ...below.walk([[-3.2, 1.9], [-3.24, 1.1], [-3.12, 0.95]], DARK, 2, 0.8, 0.6), ...below.walk([[-2.3, 0.5], [-1.7, 0.1], [-1.1, 0.4], [-0.9, 1.3]], PALE, 3, 1, 0.3)]
  track(early, mess(0.45, 0.85, 0), 48, 49); track(early, mess(0.3, 1, 0), 49, 50)
  const CAKED: V3 = [0.5, 0.39, 0.3], way: V2[] = [[-2.95, -1.72], [-2.45, -1.5], [-2.05, -1.05], [-1.82, -0.5], [-1.62, 0.02], [-1.3, 0.24]]
  track([...below.walk([[-2.2, 1.3], [-2.25, 0.2], [-2.2, -0.9], [-2.7, -1.5], [-3.1, -1.75]], CAKED, 4, 0.8, 1.1), ...below.walk([[-2.35, -0.3], [-1.8, 0.35], [-1.2, 0.5], [-0.85, 1.3]], CAKED, 5, 1, 0.3), ...below.walk([[-1.9, 1.35], [-2.3, 0.9], [-2.28, 0.1]], PALE, 6, 0.9, 0.5), ...below.walk([[-3.2, 2.5], [-3.2, 1.6], [-3.16, 1.15]], CAKED, 7, 0.9, 0.9), ...below.walk([[-2.1, 2.3], [-1.75, 2.6], [-1.8, 3.1]], CAKED, 8, 0.9, 0.4)], dig, 50, 57)
  stage.show(stage.add(below.tyre(stage, way, CAKED, level(dig), old, { from: 1.05, to: 0.35 })), pic(50), pic(57))
  // cement wiped over the edge of the old slab when the trench is closed, and what fell off the shovel between tub and trench: wet, drying, pale
  const SPILT: V3[] = [[-2.31, 0.62, 0.05], [-2.2, 0.5, 0.022], [-2.24, 0.74, 0.016], [-1.98, 0.86, 0.03], [-1.2, 0.72, 0.028], [-1.34, 0.98, 0.014], [-2.4, 0.2, 0.018], [-2.12, 0.02, 0.012], [-1.62, -0.06, 0.02], [-2.38, 0.95, 0.03], [-1.05, 0.55, 0.012]]
  for (const [a, b, by, floor, much] of [[55, 56, [0.33, 0.355, 0.395], dig, 1], [56, 57, [0.44, 0.49, 0.57], dig, 1], [57, 78, [0.66, 0.72, 0.82], mess(0, 0.3, 0.1, 0.4), 0.9]] as [number, number, V3, (x: number, z: number) => V3, number][]) stage.show(stage.add(low.wiped(stage, TRENCH, level(floor), old, by, { drops: SPILT, seed: 61, much })), pic(a), pic(b))
  // while the first length is out, its ragged end stands beyond the square cut of the grid
  const tongue = low.floorShape([...SNAP.map(([x]): V2 => [x, 0.45]), ...[...SNAP].reverse()]), tp = tongue.attributes.position, dusty = mess(0.45, 0.85, 0); tongue.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: tp.count }, (_, i) => dusty(tp.getX(i), tp.getZ(i))).flat(), 3)); stage.show(stage.add(skin(stage, tongue, old, [0, 0.001, 0])), pic(48), pic(49))
  // Cracks, the sawn joint under the beam and the rings round the column footings: open until the floor is prepared, then pressed full of mortar
  const flat = (g: THREE.BufferGeometry, mat: LitMaterial, y: number, a: number, b: number) => { const q = stage.mesh(g, mat, [0, y, 0]); q.castShadow = false; stage.show(stage.add(q), a ? pic(a) : -1, pic(b)) }, gap = m.plain({ color: '#2b2722', rough: 0.95 }), FILLED = 89
  const joint = (x0: number, x1: number) => { const p = below.crackPath([[x0, BEAM], [x1, BEAM]], 9).map(([x]) => [x, BEAM] as V2); return below.ribbon(p, (q, e) => 0.0021 + 0.004 * Math.max(0, n(q * 18, e * 3, 2) - 0.72) * 3) }, collar = (x: number) => below.ribbon(Array.from({ length: 49 }, (_, i) => [x + 0.215 * Math.cos((i / 48) * 6.2832), BEAM + 0.215 * Math.sin((i / 48) * 6.2832)] as V2), (q, e) => 0.0014 + 0.002 * n(q * 20, e, 2))
  paths.forEach((c, i) => { flat(below.crack(c, i), gap, 0.0014, 0, CRACKS[i].until ?? FILLED) })
  flat(merge([joint(-4.26, -3.06), joint(-2.5, POSTS[1] - 0.215), joint(POSTS[1] + 0.215, POSTS[0] - 0.215), joint(POSTS[0] + 0.215, 4.26), ...POSTS.map(collar)]), gap, 0.0014, 0, FILLED); flat(joint(-3.06, -2.5), gap, 0.0014, 0, 47)
  // floor prep: patching compound pulled over the saw cuts of the old trench, a day later pressed into cracks, joint and rings; it dries paler than the slab but never hides it
  const seams = TRENCH.map((q, i): [V2, V2] => [q, TRENCH[(i + 1) % TRENCH.length]]).filter(([a, b]) => Math.max(a[1], b[1]) <= 2.7), beam = (x0: number, x1: number) => ({ at: [[x0, BEAM], [x1, BEAM]] as V2[], w: 0.011 })
  mudwork.skimmed(stage, [-3.4, -1.55, -0.75, 2.45], 0.0022, pic(88), pic(89), { bands: seams, lines: [], damp: 0.9 })
  mudwork.skimmed(stage, [-4.15, -3.8, 4.15, 3.78], 0.0022, pic(89), T.floor[1], { bands: seams, lines: [...paths.filter((_, i) => !CRACKS[i].until).map((at) => ({ at, w: 0.0075 })), beam(-4.15, -3.06), beam(-2.5, POSTS[1] - 0.215), beam(POSTS[1] + 0.215, POSTS[0] - 0.215), beam(POSTS[0] + 0.215, 4.15), ...POSTS.map((x) => ({ at: Array.from({ length: 33 }, (_, i) => [x + 0.215 * Math.cos((i / 32) * 6.2832), BEAM + 0.215 * Math.sin((i / 32) * 6.2832)] as V2), w: 0.009 }))], damp: 0.25 })
  // Paint dripped in front of the workbench over the years, and a few drops where somebody carried a can past
  const dr = rng(77), DROP = ['#d9d5c9', '#e6e3da', '#c9c4b4', '#7f8f9a', '#8c3a2c', '#d9d5c9'], drops = Array.from({ length: 92 }, (_, i) => { const k = i < 78, x = k ? -3.38 + 0.62 * dr() ** 1.5 : -2.2 + 5 * dr(), z = k ? -0.75 + (dr() + dr() + dr() - 1.5) * 0.75 : -2.9 + 2.2 * dr(), q = 0.0007 + 0.0052 * dr() ** 3; return { p: [x, 0.0017, z] as V3, r: [0, dr() * 6, 0] as V3, s: [q * (1 + 0.6 * dr()), 1, q] as V3, color: DROP[Math.floor(dr() * 6)] } }).filter((q) => q.p[0] < -3.08 || q.p[0] > -2.48 || q.p[2] < -1.22), disc = metricUV(new THREE.CircleGeometry(1, 11).rotateX(-Math.PI / 2))
  stage.field(disc, m.surface('plaster', { rough: 0.6 }), drops.map((q) => ({ ...q, out: on(0, FILLED).out })), { castShadow: false })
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
  for (let i = 0; i < 20; i++) for (const q of [-1.5, 1.85]) for (const s of [1, -1]) X.push({ p: [R[0] + 0.06 + (i + 0.5) * sp + (q > 0 ? 0.04 : 0), ry, q + s * 0.022], r: [0, 0, s * 0.5], ...(q < 0 && [5, 7, 13].includes(i) ? on(0, 59) : {}) }) // knocked out of the bays the new drains need
  stage.field(box(0.42, 0.06, 0.018), M.joist, X, { uvJitter: [2, 0.5] })
  stage.add(hd.group(stage))
  // Steel: W8 beam and pipe columns in old grey paint
  const st = new Parts(), primer = m.plain({ color: '#5b5f60', rough: 0.55, metal: 0.25 }), I: [number, number][] = [[-0.065, 0], [0.065, 0], [0.065, 0.013], [0.005, 0.013], [0.005, 0.187], [0.065, 0.187], [0.065, 0.2], [-0.065, 0.2], [-0.065, 0.187], [-0.005, 0.187], [-0.005, 0.013], [-0.065, 0.013]]
  const web = extrude(I, W + 0.2); web.rotateY(Math.PI / 2); st.add(primer, at(metricUV(web, 'x'), 0, JOIST - 0.2, BEAM))
  for (const x of POSTS) st.add(primer, at(cyl(0.0445, 0.0445, JOIST - 0.212, 32), x, (JOIST - 0.2) / 2, BEAM), at(box(0.2, 0.012, 0.13), x, JOIST - 0.206, BEAM), at(box(0.2, 0.012, 0.2), x, 0.006, BEAM), at(fin.anchorNuts(), x, 0.012, BEAM))
  stage.add(st.group(stage), { out: [0.85, 0.851] })
}

/** Ducts, pipes, wiring, water heater and furnace. They stay; the new walls and soffits swallow them. */
function services({ m, stage, M }: Kit) {
  const p = new Parts(), y = 2.28, h = 0.2, tz = 0.38, bay = (x: number) => R[0] + 0.06 + (Math.round((x - R[0]) / 0.4064 - 0.65) + 0.5) * 0.4064, fx = bay(-3.45), fz = 3.2
  // Trunk duct beside the beam in 4 ft sections: cross-broken sides, slips and drive cleats at every joint, sealer brushed over them, straps from every sixth joist
  const seal = m.plain({ color: '#b3b1aa', rough: 0.85 }), foilTape = m.plain({ color: '#c9cbcc', rough: 0.3, metal: 0.75 }), strap = m.surface('galvanized', { color: '#d9dadb' }), y0 = y + h / 2, joist = (i: number) => R[0] + 0.06 + i * 0.4064
  for (let i = 0; i < 6; i++) p.add(M.zinc, at(below.creased(1.2, h, 0.5, 0.0075), -3 + i * 1.2, y0, tz))
  for (let i = 0; i < 5; i++) {
    const x = -2.4 + i * 1.2; p.add(M.zinc, at(below.cleats(h, 0.5), x, y0, tz))
    if (i === 1 || i === 4) p.add(foilTape, at(box(0.063, 0.0008, 0.497, { bevel: 0 }), x, y - 0.0066, tz), ...[-1, 1].map((q) => at(box(0.063, h - 0.006, 0.0008, { bevel: 0 }), x, y0, tz + q * 0.2536)))
    else for (const q of [-1, 1]) p.add(seal, at(below.smear(0.49, 0.03, i * 5 + q + 2), x + q * 0.021, y - 0.0012, tz, Math.PI / 2, 0, Math.PI / 2), at(below.smear(h - 0.01, 0.028, i * 7 + q + 3), x + q * 0.02, y0, tz - 0.2512, 0, Math.PI, Math.PI / 2))
  }
  for (const i of [2, 8, 14]) for (const q of [-1, 1]) { const x = joist(i), z = tz + q * 0.2516; p.add(strap, at(box(0.0254, 0.001, 0.08, { bevel: 0 }), x, JOIST - 0.0008, z + q * 0.04), at(box(0.0254, JOIST - y + 0.001, 0.001, { bevel: 0 }), x, (JOIST + y) / 2, z), at(box(0.0254, 0.001, 0.055, { bevel: 0 }), x, y - 0.0012, z - q * 0.027)).add(M.iron, ...[0.03, 0.062].map((d) => at(cyl(0.0045, 0.0045, 0.003, 8), x, JOIST - 0.0026, z + q * d)), at(cyl(0.004, 0.004, 0.004, 8, 'z'), x, y + 0.05, z + q * 0.002), at(cyl(0.004, 0.004, 0.004, 8), x, y - 0.003, z - q * 0.035)) }
  // fed from the furnace plenum through a joist bay
  p.add(M.zinc, ...[0.925, 2.475].map((z) => at(below.creased(0.33, 0.2, 1.55), fx, 2.62, z)), at(box(0.336, 0.206, 0.03, { bevel: 0.002 }), fx, 2.62, 1.7), at(below.creased(0.52, 0.98, 0.56, 0.009), fx, 1.98, fz + 0.065), at(box(0.55, 0.03, 0.58, { bevel: 0.003 }), fx, 1.506, fz + 0.065), ...[0.86, 1.82].map((q, i) => at(below.creased(0.24, i ? 0.98 : 0.94, 0.56, 0.007), fx + 0.42, i ? 1.81 : 0.85, fz)), at(box(0.247, 0.027, 0.567, { bevel: 0.001 }), fx + 0.42, 1.32, fz), at(below.creased(0.34, 0.42, 0.5, 0.008), fx + 0.49, 0.24, fz)).add(foilTape, at(box(0.526, 0.05, 0.566, { bevel: 0.001 }), fx, 1.546, fz + 0.065))
  // Round branches north through the bays. At first they leave the side of the trunk and climb under the joists; when the soffit is framed they are moved to its top
  const side = new Parts(), over = new Parts(), gore = (pts: V3[]) => pts.map((q, i) => at(cyl(0.0762, 0.0762, 0.007, 24, 'z'), ...q, i === 1 ? Math.PI / 4 : 0))
  for (const x of [-1.24, 0.38, 2.42, 3.64].map(bay)) {
    p.add(M.zinc, pipe([[x, 2.6, -0.42], [x, 2.6, -3.5], [x, 2.735, -3.5]], 0.074, 0.12, 24)); for (let z = -1.6; z > -3.2; z -= 1.05) p.add(M.zinc, at(cyl(0.0762, 0.0762, 0.03, 24, 'z'), x, 2.6, z)); p.add(foilTape, at(cyl(0.0758, 0.0758, 0.063, 24, 'z'), x, 2.6, -0.45))
    side.add(M.zinc, pipe([[x, 2.383, 0.14], [x, 2.383, -0.02], [x, 2.6, -0.24], [x, 2.6, -0.43]], 0.074, 0.11, 24), at(cyl(0.089, 0.089, 0.004, 28, 'z'), x, 2.383, 0.127), at(cyl(0.077, 0.077, 0.045, 28, 'z'), x, 2.383, 0.1), ...gore([[x, 2.383, 0.045], [x, 2.49, -0.128], [x, 2.6, -0.31]])).add(M.iron, at(cyl(0.004, 0.004, 0.024, 8, 'x'), x + 0.084, 2.383, 0.085), at(box(0.003, 0.05, 0.012), x + 0.095, 2.39, 0.085))
    over.add(M.zinc, pipe([[x, 2.47, tz], [x, 2.6, tz], [x, 2.6, -0.43]], 0.074, 0.12, 24), at(cyl(0.09, 0.09, 0.012, 24), x, 2.485, tz))
  }
  stage.add(side.group(stage), on(0, 62)); stage.add(over.group(stage), { ...on(62), out: [HIDE, HIDE + 0.001] })
  // White PVC drains hung under the joists: a quarter inch of fall to the foot, sockets, wyes and straps, into one stack that runs whole to the floor
  const V = { pvc: M.pvc, primer: M.primer }, fall = 0.0208, my = (x: number) => 2.405 - fall * (0.18 - x), low = new Parts(), high = new Parts(), ax = -0.91, ay = (z: number) => 2.44 - fall * (-0.5 - z), zs = -3.67
  below.dwv(p, V, [[0.18, 2.73, zs], [0.18, my(0.18), zs], [-4.205, my(-4.205), zs], [-4.205, 0, zs]], 0.045); for (const i of [1, 4, 7, 10]) below.hanger(p, strap, [joist(i), my(joist(i)), zs], 0.045, 'x', JOIST)
  // clean-out at the foot of the stack, a coupling at eye height and the clamp that holds it to the block
  const cx = -4.205; p.add(M.pvc, at(cyl(0.0525, 0.0525, 0.17, 24, 'y', 0.002), cx, 0.45, zs), at(cyl(0.034, 0.034, 0.014, 24, 'x', 0.002), cx + 0.047, 0.45, zs), at(cyl(0.0527, 0.0527, 0.11, 24, 'y', 0.002), cx, 1.52, zs)).add(M.iron, at(box(0.004, 0.02, 0.02), cx + 0.0535, 0.45, zs)).add(M.primer, at(cyl(0.0457, 0.0457, 0.21, 24), cx, 0.45, zs), at(cyl(0.0457, 0.0457, 0.15, 24), cx, 1.52, zs)).add(strap, at(cyl(0.0465, 0.0465, 0.024, 24), cx, 1.95, zs), at(box(0.003, 0.024, 0.15, { bevel: 0 }), -4.253, 1.95, zs), ...[-1, 1].map((q) => at(box(0.012, 0.024, 0.01), -4.253, 1.95, zs + q * 0.055)))
  { const n = field2(31), ring = stage.mesh(metricUV(new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2)), m.surface('concrete', { color: '#c9c6bf', k: [0.1, 0, 0, 0] })), P = ring.geometry.attributes.position; for (let i = 1; i < P.count; i++) { const a = Math.atan2(P.getZ(i), P.getX(i)), r = 0.098 + 0.03 * (n(Math.cos(a) * 2 + 5, Math.sin(a) * 2 + 5, 3) - 0.5); P.setXYZ(i, Math.cos(a) * r, 0, Math.sin(a) * r) } ring.position.set(cx, 0.0024, zs); ring.castShadow = false; stage.show(stage.add(ring), pic(57)) } // mortar packed round the stack where it goes into the slab
  below.dwv(low, V, [[ax, 2.73, -0.5], [ax, 2.44, -0.5], [ax, ay(-3.42), -3.42], [ax - 0.25, my(ax - 0.25), zs]], 0.041); below.wye(low, V, [ax - 0.25, my(ax - 0.25), zs], [-1, 0, 0], [1, 0, 1], 0.045, 0.041); for (const z of [-0.95, -2.0, -3.02]) below.hanger(low, strap, [ax, ay(z), z], 0.041, 'z', 2.57, [1])
  below.dwv(low, V, [[-2.05, 2.73, -1.05], [-2.05, 2.32, -1.05], [-1.84, 2.32, -1.05], [-1.84, 2.446, -1.05], [-1.295, 2.436, -1.3], [-1.295, 2.412, -2.4], [ax, ay(-2.78), -2.78]], 0.027); below.wye(low, V, [ax, ay(-2.78), -2.78], [0, 0, 1], [-1, 0, 1], 0.041, 0.027); below.hanger(low, strap, [-1.295, 2.424, -1.85], 0.027, 'z', 2.57, [1])
  below.dwv(low, V, [[1.35, 2.73, -2.05], [1.35, 2.452, -2.05], [ax + 0.24, 2.409, -2.05], [ax, ay(-2.29), -2.29]], 0.027); below.wye(low, V, [ax, ay(-2.29), -2.29], [0, 0, 1], [1, 0, 1], 0.041, 0.027); for (const i of [9, 12]) below.hanger(low, strap, [joist(i), 2.452 - fall * (1.35 - joist(i)), -2.05], 0.027, 'x', JOIST)
  // The low branches would hang through the new tray, so before anything is framed the plumber takes them down and runs each fixture through its own joist bay to the wall, where the soffit will hide the main. New pipe hangs on straps from the subfloor
  const pitch = (z: number) => 2.645 - fall * (-0.5 - z), reach = 1.35
  for (const [X, z, r, trap] of [[-0.913, -0.5, 0.041, 0], [-1.715, -1.05, 0.03, 1], [reach, -2.05, 0.03, 0]]) { below.dwv(high, V, [[X, 2.73, z], ...(trap ? [[X, 2.57, z], [X, 2.57, z - 0.16], [X, pitch(z - 0.16), z - 0.16]] as V3[] : [[X, pitch(z), z]] as V3[]), [X, pitch(zs), zs], [X, my(X), zs]], r); below.wye(high, V, [X, my(X), zs], [1, 0, 0], [0, 1, 0], 0.045, r); for (let q = z - 0.45; q > zs + 0.25; q -= 1.1) below.hanger(high, strap, [X, pitch(q), q], r, 'z', DECK - 0.002) }
  below.dwv(high, V, [[reach + 0.16, my(reach + 0.16), zs], [0.1, my(0.1), zs]], 0.045); below.wye(high, V, [0.18, my(0.18), zs], [1, 0, 0], [0, 1, 0], 0.045); below.hanger(high, strap, [joist(12), my(joist(12)), zs], 0.045, 'x', JOIST)
  stage.add(low.group(stage), on(0, 59)); stage.add(high.group(stage), { ...on(59), out: [HIDE, HIDE + 0.001] })

  // Water heater, furnace and panel in the south-west corner
  const wx = -2.02, wz = 3.12, old = { ...M, zinc: m.surface('galvanized', { color: '#b4b0a6' }), copper: m.surface('brushed', { color: '#86583f', rough: 1.5 }) }
  p.put(ware.waterHeater(stage, old), [wx, 0, wz]).put(ware.furnace(stage, old), [fx, 0, fz], Math.PI).put(ware.filterRack(stage, old), [fx + 0.302, 0.28, fz], Math.PI).put(ware.coilCover(stage, old), [fx, 1.84, fz - 0.219], Math.PI).put(ware.breakerPanel(stage, old, [0.06, 0.02, -0.02, -0.055]), [-4.2, 1.45, 2.8], Math.PI / 2)
  // vents of both into the flue: the furnace's goes round the return duct, the heater's joins it from the side
  p.put(ware.flue(old, [[fx + 0.12, 1.51, fz - 0.285], [fx + 0.12, 2.07, fz - 0.285], [-3.24, 2.1, 2.77], [-2.86, 2.12, 2.77], [-2.75, 2.135, 2.92], [-2.75, 2.2, 3.9]], 0.0508)).put(ware.flue(old, [[wx, 1.61, wz], [wx, 2.1, wz], [-2.7, 2.168, 3.47]], 0.0508, { skip: 0.12 })).add(old.zinc, at(cyl(0.088, 0.088, 0.006, 28, 'z'), -2.75, 2.2, 3.795), at(cyl(0.0545, 0.0545, 0.2, 28, 'z'), -2.75, 2.171, 3.45, 0.065)).add(seal, at(cyl(0.1, 0.112, 0.012, 26, 'z'), -2.75, 2.196, 3.798))
  // cooling lines to the unit outside: the sleeved one and the bare one; the drain with its trap, down beside the furnace
  p.add(M.black, pipe([[fx - 0.152, 1.915, 2.99], [fx - 0.152, 1.915, 2.9], [fx - 0.152, 2.435, 2.9], [fx - 0.305, 2.44, 2.9], [fx - 0.305, 2.44, 3.8]], 0.021, 0.055, 16)).add(old.copper, pipe([[fx - 0.152, 1.83, 2.99], [fx - 0.152, 1.83, 2.93], [fx - 0.19, 1.86, 2.915], [fx - 0.19, 2.4, 2.915], [fx - 0.345, 2.41, 2.93], [fx - 0.345, 2.41, 3.8]], 0.0048, 0.03, 8)).add(seal, at(softBox(0.13, 0.08, 0.02, 0.009), fx - 0.32, 2.428, 3.795))
  // gas: drip leg under the tee, cock with a yellow lever on the drop
  p.add(M.iron, at(cyl(0.0175, 0.0175, 0.14, 14), wx - 0.45, 0.25, wz - 0.3), at(cyl(0.0225, 0.0225, 0.03, 14), wx - 0.45, 0.18, wz - 0.3), at(cyl(0.0225, 0.0225, 0.06, 14), wx - 0.45, 0.32, wz - 0.3), at(cyl(0.0225, 0.0225, 0.035, 8, 'x'), wx - 0.25, 0.32, wz - 0.3)).add(M.brass, at(cyl(0.021, 0.021, 0.075, 8), wx - 0.45, 1.25, wz - 0.3)).add(m.plain({ color: '#e0b01f', rough: 0.4 }), at(box(0.014, 0.075, 0.005, { bevel: 0.002 }), wx - 0.45, 1.275, wz - 0.33))
  // it hangs on a sheet of plywood screwed to the block, until the foam goes up behind it
  stage.add(new Parts().add(m.surface('birch', { color: '#cfc3ac' }), at(box(0.9, 1.22, 0.0115, { bevel: 0.001, grain: 'y' }), -4.2588, 1.52, 2.8, 0, Math.PI / 2)).group(stage), on(0, 57.5))
  p.add(M.pvc, pipe([[fx - 0.15, 1.725, 2.98], [fx - 0.15, 1.72, 2.9], [fx - 0.205, 1.716, 2.9], [fx - 0.205, 1.64, 2.9], [fx - 0.275, 1.64, 2.9], [fx - 0.275, 1.7, 2.9], [fx - 0.337, 1.695, 2.9], [fx - 0.337, 0.02, 2.9], [fx - 0.337, 0.02, 3.7]], 0.0133, 0.022, 12))
  // gas for the furnace: a drop beside the panel with its own cock and drip leg
  p.add(M.iron, pipe([[wx - 0.45, 2.45, wz - 0.3], [fx - 0.4, 2.45, wz - 0.3], [fx - 0.4, 2.45, fz - 0.2], [fx - 0.4, 0.86, fz - 0.2]], 0.0135, 0.03, 12), pipe([[fx - 0.4, 1.02, fz - 0.2], [fx - 0.26, 1.02, fz - 0.2]], 0.0135, 0.03, 12), at(cyl(0.0185, 0.0185, 0.05, 14), fx - 0.4, 1.02, fz - 0.2), at(cyl(0.0185, 0.0185, 0.028, 14), fx - 0.4, 0.86, fz - 0.2), at(cyl(0.0225, 0.0225, 0.05, 14, 'x'), wx - 0.45, 2.45, wz - 0.3)).add(M.brass, at(cyl(0.0185, 0.0185, 0.07, 8), fx - 0.4, 1.3, fz - 0.2)).add(m.plain({ color: '#c9a02a', rough: 0.5 }), at(box(0.013, 0.07, 0.005, { bevel: 0.002 }), fx - 0.4, 1.32, fz - 0.228))

  // Copper supply pair along the beam, black iron gas line
  for (const q of [0, 1]) p.add(old.copper, pipe([[wx + 0.09 - q * 0.18, 1.5, wz], [wx + 0.09 - q * 0.18, 2.44, wz], [wx + 0.09 - q * 0.18, 2.44, 1.02 + q * 0.06], [3.95, 2.44, 1.02 + q * 0.06]], 0.0111, 0.03, 10))
  p.add(old.copper, pipe([[0.9, 2.44, 1.02], [0.9, 2.48, 1.02], [0.9, 2.48, 1.5]], 0.0111, 0.03, 10)).add(M.iron, pipe([[wx + 0.045, 0.322, wz - 0.309], [wx - 0.45, 0.32, wz - 0.3]], 0.017, 0.035, 12), pipe([[wx - 0.45, 0.2, wz - 0.3], [wx - 0.45, 2.45, wz - 0.3], [4.1, 2.45, wz - 0.3]], 0.017, 0.035, 12))
  // Cable runs stapled across the joists and dropping into the panel
  const r = rng(4), nm = m.plain({ color: '#e7dfc6', rough: 0.6 }), ye = m.plain({ color: '#d8b43c', rough: 0.6 })
  // where they cross under the joists they lie on boards nailed up for them, stapled every couple of feet; those in the way of the tray go when it is framed
  const early = new Parts()
  for (const [zs, x1, q] of [[[-0.55, -0.62], 3.9, early], [[-2.7], 3.9, early], [[2.0, 2.07, 2.14], 3.9, p]] as [number[], number, Parts][]) {
    const c = zs.reduce((a, b) => a + b) / zs.length, wb = zs.length > 2 ? 0.235 : 0.089; for (const [a, b] of [[-3.95, -0.92], [-0.915, x1]]) q.add(m.surface('pine', { color: '#b7a68f' }), at(box(b - a, 0.019, wb, { grain: 'x', uv: [c * 3 + a, c] }), (a + b) / 2, JOIST - 0.0097, c))
    zs.forEach((z, k) => { const pts: V3[] = [[-4.1, JOIST - 0.012, z]], st: THREE.BufferGeometry[] = []; for (let x = -3.9; x <= x1; x += 0.61) { pts.push([x, JOIST - 0.0248, z + (r() - 0.5) * 0.008], [x + 0.3, JOIST - 0.0255 - 0.004 * r(), z + (r() - 0.5) * 0.022]); st.push(at(box(0.004, 0.0022, 0.015, { bevel: 0 }), x, JOIST - 0.03, pts[pts.length - 2][2])) } q.add(k === 1 ? ye : nm, tube(pts, 0.0048, { radial: 6, seg: 110 })).add(M.steel, ...st) })
  }
  for (const [x, z] of BULBS) early.add(nm, tube([[x + 0.03, JOIST - 0.0248, -0.585], [x + 0.03, JOIST - 0.018, -0.66], [x + 0.028, JOIST - 0.006, -0.74], [x + 0.012, JOIST - 0.007, (z - 0.7) / 2], [x, JOIST - 0.01, z + 0.05]], 0.0048, { radial: 6, seg: 26 }))
  stage.add(early.group(stage), on(0, 62))
  for (let i = 0; i < 7; i++) p.add(i % 3 === 1 ? ye : nm, tube([[-4.21, 1.8, 2.7345 + Math.floor(i / 2) * 0.04 + (i % 2) * 0.011], [-4.21, 2.25, 2.72 + i * 0.03], [-4.15, 2.48, 2.7 + i * 0.045], [-3.9, 2.49, 2.2 - i * 0.03]], 0.005, { radial: 5, seg: 16 }))
  stage.add(p.group(stage), on(0, 99)) // seen through the open doorway until the door is hung
  // Two bare bulbs on porcelain sockets
  const s = new Parts(), bulb = m.copy(m.plain({ color: '#fff2dc', emissive: '#ffcf94', emissiveIntensity: 30 }))
  const socket = () => BULBS.map(([x, z]) => at(lathe([[0, -0.05], [0.026, -0.05], [0.03, -0.024], [0.055, -0.014], [0.055, 0], [0, 0]], 32), x, JOIST, z)), brown = new Parts().add(m.plain({ color: '#7d6047', rough: 0.4 }), ...socket()), china = new Parts().add(m.plain({ color: '#e8e4d8', rough: 0.3 }), ...socket())
  stage.add(brown.group(stage), on(0, 47)); stage.add(china.group(stage), on(47, DARK)) // the old brown sockets go with the old wiring
  for (const [x, z] of BULBS) s.add(bulb, at(lathe([...Array.from({ length: 12 }, (_, i): V2 => [0.0295 * Math.sin(i * 0.205), -0.0885 - 0.0295 * Math.cos(i * 0.205)]), [0.0168, -0.061], [0.014, -0.05], [0, -0.05]], 32, 1.4), x, JOIST, z))
  stage.tween((p) => { bulb.emissiveIntensity = p < pic(42) ? 30 : 12 })
  // each is screwed to a piece of two-by-four between the joists. When the old cable goes it hangs on a new one, stapled along the joist and over the beam, and stays up until the ceiling is closed
  stage.add(s.group(stage), on(0, DARK)); const hung = new Parts(), feed = new Parts()
  for (const [x, z] of BULBS) { const j = Math.floor((x - joist(0)) / 0.4064), xa = joist(j) + 0.0245, h = JOIST + 0.036, c = (joist(j) + joist(j + 1)) / 2; hung.add(M.pine, at(box(0.366, 0.038, 0.0889, { bevel: 0.002, grain: 'x', uv: [x, z] }), c, JOIST + 0.0192, z)); feed.add(nm, tube([[x - 0.03, JOIST - 0.004, z + 0.012], [x - 0.052, JOIST - 0.007, z + 0.035], [x - 0.07, JOIST - 0.002, z + 0.075], [xa + 0.03, JOIST + 0.018, z + 0.16], [xa, h, z + 0.27], ...[0.7, 1.2, 1.7, 2.2, 2.7, 3.1].map((q, i): V3 => [xa, h + (i % 2 ? -0.006 : 0.004), z + q])], 0.0048, { radial: 8, seg: 120 })).add(M.steel, ...[0.3, 0.7, 1.2, 1.7].map((q) => at(box(0.0025, 0.015, 0.004, { bevel: 0 }), xa + 0.0045, h, z + q))) }
  stage.add(hung.group(stage), on(57, DARK)); stage.add(feed.group(stage), on(62, DARK))
}
const BULBS: [number, number][] = [[1.4, -0.95], [-2.26, -1.4]]
/** The picture from which the bare bulbs are gone: the first ceiling board goes up */
const DARK = 73

// ---- before -----------------------------------------------------------------------------------------

function clutter({ m, stage, M, frames, place }: Kit) {
  const r = rng(12)
  // Vinyl-faced insulation blankets over the top half of the block, four feet wide, nailed under a lath at the top and down both sides
  const vinyl = m.surface('foilBlanket'), blue = m.plain({ color: '#93a7bf', rough: 0.5 }), washer = m.plain({ color: '#a9a69d', rough: 0.4, metal: 0.6 }), wool = m.surface('fiberglass', { cA: '#cdaa62', cB: '#96743a', scale: 0.8 }), disc = cyl(0.0125, 0.0125, 0.0018, 12, 'z')
  const hang = (f: THREE.Group, xs: [number, number][], when: number[], seed: number, step: number, torn = -1) => xs.forEach(([a, b], i) => {
    const w = b - a - 0.003, q = below.vinylPiece(w, 1.24, { seed: seed + i, step, torn: i === torn ? [w * 0.3, -0.3, 0.13, 0.23] : undefined }), g = new THREE.Group(); g.add(stage.mesh(q.face, vinyl), stage.mesh(q.print(w > 0.9 ? ['VAPOR RETARDER THIS SIDE IN', 'R-11  BASEMENT WALL'] : ['R-11  BASEMENT WALL']), blue), stage.mesh(at(box(w, 0.036, 0.008, { grain: 'x', uv: [i, seed] }), 0, 0.6, 0.016), M.joist)); (g.children[1] as THREE.Mesh).castShadow = false
    // where it was ripped, the wool stands out of it and the flap hangs down
    if (q.wool) { g.add(stage.mesh(q.wool, wool)); const flap = low.limp(stage, [[0.05, 0.0], [0.105, 0.035], [0.1, 0.1], [0.07, 0.18], [0.02, 0.25]], 0.25, vinyl, wool, { t: 0.022, crush: 0.045, ragged: 1, seed: 14, seg: 0.012 }); flap.position.set(w * 0.3 + 0.02, -0.72, 0.035); flap.rotation.set(0, 0.25, -0.24); g.add(flap) }
    f.add(g); stage.field(disc, washer, q.pins.map((p) => ({ p })), { castShadow: false }, g); g.position.set((a + b) / 2, 1.835 + (r() - 0.5) * 0.012, -0.1135); g.rotation.z = (r() - 0.5) * 0.006; stage.show(g, -1, pic(when[i]))
  })
  const bays = (a: number, b: number) => { const n = Math.max(1, Math.round((b - a) / 1.22)); return Array.from({ length: n }, (_, i) => [a + ((b - a) * i) / n, a + ((b - a) * (i + 1)) / n] as [number, number]) }
  // on the west wall they stop at the drain stack and go on behind it
  hang(frames.w.g, [...bays(1.2, 7.36), [7.58, 7.72]], [...GONE.w, GONE.w[4]], 11, 0.02, 3); hang(frames.s.g, bays(-0.1, 8.4), GONE.s, 31, 0.03); hang(frames.n.g, [...bays(-0.1, WIN[0] - 0.12), ...bays(WIN[2] + 0.12, DOOR[0] - 0.12), ...bays(DOOR[2] + 0.12, 8.4)], GONE.n, 51, 0.026)
  // Old steel-framed window and a tired aluminium slider
  const old = m.plain({ color: '#8b867a', rough: 0.5, metal: 0.35 }), wo = windowUnit(stage, WIN, { cols: 2, rows: 1, depth: 0.19, frame: old })
  const gone = new Parts().put(new Parts().from(wo), [WIN[0], WIN[1], -0.19]).put(new Parts().from(slider(stage, old, m.glass({ tint: '#d3d8da', opacity: 0.16, rough: 0.06 }), 0.19)), [DOOR[0], 0, -0.19])
  for (const o of [WIN, DOOR]) gone.add(m.plain({ color: '#6d6a63', rough: 0.8 }), jamb(o, 0.12, 0.03).translate(0, 0, -0.11))
  // under its plastic well cover the old window is only a bright, cool square
  const glare = m.copy(m.surface('wellLight')); glare.emissiveMap = glare.map; glare.color.set('#000000'); glare.emissive.set('#e2ecf8'); glare.emissiveIntensity = 1.25; const pane = stage.mesh(plane(1.4, 1.15), glare); pane.castShadow = false; { const g = new THREE.Group(); g.add(pane); pane.position.set((WIN[0] + WIN[2]) / 2, (WIN[1] + WIN[3]) / 2, -0.33); stage.add(g, on(0, 57), frames.n.g) }
  stage.add(gone.group(stage), on(0, 57), frames.n.g)

  // Open-tread stairs on two notched 2x12s, 2x4 rail
  const tr: FieldItem[] = [], s = new Parts(), a = Math.atan2(2.85, 3.6), L = Math.hypot(3.6, 2.85)
  // the upper treads are cut back to the new wall when it goes up beside them
  for (let i = 0; i < ST.n; i++) { const x = ST.x0 - (i + 0.5) * ST.run, y = (i + 1) * ST.rise - 0.019, color = ['#d9c3a2', '#cdb48f', '#e0ccb0'][i % 3], out = part([0.735, 0.775], i, 15, 0.3), w = x < 1.5; tr.push({ p: [x, y, ST.z + 0.475], ...(w ? on(0, 63) : { out }), color }); if (w) tr.push({ p: [x, y, (ST.z + 0.112 + 3.79) / 2], s: [1, 1, (0.94 - 0.112) / 0.93], in: on(63).in, out, color }) }
  stage.field(box(0.27, 0.038, 0.93, { bevel: 0.004, grain: 'z' }), M.pine, tr, { uvJitter: [2, 0.5] })
  const stringer = (z: number) => at(box(L + 0.1, 0.286, 0.038, { grain: 'x' }), (ST.x0 + ST.x1) / 2 + 0.02, 1.425 - 0.13, z, 0, 0, -a)
  s.add(M.joist, stringer(R[5] - 0.03)); stage.add(s.group(stage)); stage.add(new Parts().add(M.joist, stringer(ST.z + 0.03)).group(stage), on(0, 63)); stage.add(new Parts().add(M.joist, stringer(ST.z + 0.125)).group(stage), on(63)) // set back a hand's width so the new wall fits in front of it
  const rail = new Parts()
  for (const x of [2.95, 1.9]) rail.add(M.pine, at(box(0.038, 1.05, 0.089, { grain: 'y' }), x, (ST.x0 - x) * 0.7917 + 0.5, ST.z - 0.02))
  rail.add(M.pine, at(box(2.1, 0.089, 0.038, { grain: 'x' }), 2.15, 0.673 + 0.98, ST.z - 0.055, 0, 0, -a))
  stage.add(rail.group(stage), on(0, 59))

  // Workbench, shelves, cartons, bicycle and chair made by hand stand in where the scans are not loaded (see lumber)
  const toy = !hasScan('workbench-tools')
  const wb = new Parts(), junk = new Parts(), top = 0.88
  wb.add(M.pine, at(box(1.9, 0.045, 0.6, { grain: 'x' }), 0, top, 0), at(box(1.8, 0.02, 0.5, { grain: 'x' }), 0, 0.28, 0), at(box(1.8, 0.09, 0.038, { grain: 'x' }), 0, top - 0.07, 0.25))
  for (const x of [-0.88, 0.88]) for (const z of [-0.24, 0.24]) wb.add(M.pine, at(box(0.089, top - 0.02, 0.089, { grain: 'y' }), x, (top - 0.02) / 2, z))
  junk.add(m.plain({ color: '#2f5a4a', rough: 0.45, metal: 0.3 }), at(softBox(0.2, 0.09, 0.12, 0.02), 0.62, top + 0.075, 0.18), at(box(0.05, 0.1, 0.14, { bevel: 0.008 }), 0.74, top + 0.1, 0.18), at(box(0.05, 0.1, 0.14, { bevel: 0.008 }), 0.67, top + 0.1, 0.18)).add(M.steel, at(cyl(0.009, 0.009, 0.24, 10), 0.86, top + 0.08, 0.18))
  junk.add(m.plain({ color: '#a03626', rough: 0.4 }), at(softBox(0.46, 0.22, 0.24, 0.02), -0.55, top + 0.135, -0.05)).add(M.black, at(box(0.18, 0.02, 0.03, { bevel: 0.006 }), -0.55, top + 0.27, -0.05))
  for (let i = 0; i < 5; i++) junk.add(m.plain({ color: ['#c9c4b6', '#7e8890', '#b7a27a', '#dad5c8', '#5f6d58'][i], rough: 0.4, metal: 0.3 }), at(cyl(0.05 + r() * 0.03, 0.05 + r() * 0.03, 0.13 + r() * 0.07, 22, 'y', 0.004), -0.75 + i * 0.33, 0.29 + 0.09, (r() - 0.5) * 0.2))
  if (toy) { place(wb, on(0, 41), [-3.72, 0, -0.9], Math.PI / 2); place(junk, on(0, 39), [-3.72, 0, -0.9], Math.PI / 2) }

  // Wire shelving with bins and paint cans between window and slider
  const sh = new Parts(), kept = new Parts(), chrome = m.plain({ color: '#9a9da0', rough: 0.4, metal: 0.7 })
  for (const x of [-0.6, 0.6]) for (const z of [-0.2, 0.2]) sh.add(chrome, at(box(0.035, 1.8, 0.035, { bevel: 0.002 }), x, 0.9, z))
  for (const y of [0.12, 0.66, 1.2, 1.76]) sh.add(m.plain({ color: '#7f8488', rough: 0.5, metal: 0.5 }), at(box(1.22, 0.035, 0.44, { bevel: 0.004 }), 0, y, 0))
  const bins = ['#4a5866', '#6d7a78', '#7d5348', '#b5b0a2']
  for (let i = 0; i < 6; i++) { const y = [0.14, 0.14, 0.68, 0.68, 1.22, 1.22][i], x = i % 2 ? 0.29 : -0.29; kept.add(m.plain({ color: bins[i % 4], rough: 0.45 }), at(softBox(0.48, 0.28 + (i % 3) * 0.04, 0.36, 0.03), x, y + 0.155 + (i % 3) * 0.02, 0), at(box(0.51, 0.02, 0.39, { bevel: 0.006 }), x, y + 0.31 + (i % 3) * 0.04, 0)) }
  for (let i = 0; i < 6; i++) kept.add(m.plain({ color: ['#d9d6cc', '#b9bcbd', '#c8b27c'][i % 3], rough: 0.35, metal: 0.5 }), at(cyl(0.084, 0.084, 0.19, 24, 'y', 0.005), -0.48 + i * 0.19, 1.78 + 0.095, (r() - 0.5) * 0.12, 0, r()))
  if (toy) { place(sh, on(0, 40), [0.02, 0, -3.62], 0); place(kept, on(0, 39), [0.02, 0, -3.62], 0) }

  // Cardboard boxes in drifts
  const boxes: [number, number, number, number, number][] = [[-3.35, 0, -2.75, 1.1, 0.15], [-3.3, 0.41, -2.78, 0.9, -0.2], [-2.62, 0, -2.95, 1, 0.5], [-3.6, 0, 1.05, 1.15, 0.05], [-3.58, 0.43, 1.08, 1, 0.25], [-2.95, 0, 0.98, 1, -0.3], [-3.52, 0, 0.42, 0.95, -0.1], [0.75, 0, 2.38, 1.1, 0.12], [0.18, 0, 2.42, 1, -0.2], [0.5, 0.41, 2.4, 0.95, 0.4], [3.45, 0, -3.2, 1.1, 0.3], [3.42, 0.42, -3.24, 0.9, -0.1], [-1.75, 0, -3.3, 0.9, 0.1]]
  const card: FieldItem[] = boxes.map(([x, y, z, q, a], i) => ({ p: [x, y + 0.19 * q, z], r: [0, a, 0], s: [q, q, q * (0.9 + 0.2 * r())], color: ['#ffffff', '#e8dccb', '#f4ead9', '#d6c4ab'][i % 4], out: on(0, [39, 38, 39, 40, 39, 39, 39, 38, 38, 38, 39, 39, 38][i]).out }))
  // Gathered into one stack by the door, then carted out
  for (let i = 0; i < 12; i++) { const l = i % 9 === i ? Math.floor(i / 3) : 0, a = [38, 38, 38, 39, 39, 39, 39, 40, 40, 39, 40, 40][i], b = [43, 43, 42, 43, 42, 41, 42, 41, 41, 42, 41, 41][i]; card.push({ p: [-0.62 + (i % 3) * 0.56 + (r() - 0.5) * 0.03, 0.188 + l * 0.376, i < 9 ? -2.98 : -2.52], r: [0, (r() - 0.5) * 0.07, 0], color: ['#ffffff', '#e8dccb', '#f4ead9', '#d6c4ab'][(i * 3) % 4], ...on(a, b) }) }
  if (toy) stage.field(box(0.52, 0.375, 0.4, { bevel: 0.003 }), m.surface('kraft', { color: '#e6dccd' }), card, { uvJitter: [1, 1] })
  if (toy) stage.field(merge([at(box(0.522, 0.001, 0.055, { bevel: 0 }), 0, 0.188, 0), at(box(0.001, 0.09, 0.055, { bevel: 0 }), 0.2608, 0.143, 0), at(box(0.001, 0.09, 0.055, { bevel: 0 }), -0.2608, 0.143, 0), at(box(0.516, 0.0012, 0.002, { bevel: 0 }), 0, 0.1885, 0)]), m.plain({ color: '#c9a878', rough: 0.25 }), card.map((c) => ({ ...c, color: undefined })), { castShadow: false })

  if (toy) { place(bicycle(stage, M), on(0, 38), [-0.98, 0, 0.5], 0.06); place(oldChair(stage), on(0, 38), [-1.95, 0, 0.35], 2.4) }
  const rug = new Parts().add(m.surface('carpetOld', { color: '#b9a58f' }), at(cyl(0.13, 0.13, 2.1, 28, 'x'), 0, 0.13, 0)); if (toy) place(rug, on(0, 38), [2.6, 0, 2.62], 0.03)
  // Dehumidifier and a hose to the floor drain
  place(ware.dehumidifier(stage, M), on(0, 39), [0.62, 0, 1.75], Math.PI / 2 - 0.3)
  stage.add(job.cord(stage, [[0.5, 0.01, 1.78], [0.1, 0.006, 1.5], [-0.5, 0.006, 1.62], [-1.4, 0.006, 1.3]], '#4b4d4a'), on(0, 39))
}
/** Something scanned: name, where it stands (a height of `ON` is on top of the one before it), turn, until which picture it stays or [from, to], then [size factor or factors, lean x, lean z, tint] */
type Thing = [string, V3, number, number | [number, number], (number | V3)?, number?, number?, string?]
const ON = -1, CARTONS = ['box-tied', 'box-shipped', 'box-fragile', 'box-taped'] // flat enough on top to carry another
/** Scans of real used things (src/content/models.json). Nothing here is drawn when they are not loaded. */
function hoard({ stage }: Kit, list: Thing[]) {
  let top = 0
  for (const [name, p, ry, when, size, rx = 0, rz = 0, tint] of list) {
    const g = scan(stage, name, { size, tint }); if (!g) continue; const y = p[1] === ON ? top : p[1], t = new THREE.Group(); top = y + scanHeight(name) * (typeof size === 'number' ? size : size ? size[1] : 1) - 0.004
    g.rotation.set(rx, 0, rz); t.add(g); t.position.set(p[0], y, p[2]); t.rotation.y = ry; stage.add(t, Array.isArray(when) ? on(...when) : on(0, when))
  }
}
/** What a family has carried down over thirty years and never carried up again: along the walls, under the bench, on racks that were full long ago */
function lumber(k: Kit) {
  const W = Math.PI / 2, have = CARTONS.filter(hasScan), c = (i: number) => have[i % have.length]
  hoard(k, [
    // workbench on the west wall, and the drill press at its far end
    ['workbench-tools', [-3.86, 0, -0.9], W, 41], ['drill-press', [-3.9, 0.965, 0.05], W + 0.12, 39], ['toolbox-red', [-3.72, 0.965, -0.62], W - 0.35, 39], ['rusty-tin', [-4.02, 0.965, -1.02], 0.4, 39], ['mason-jar', [-4.05, 0.965, -1.2], 0, 39], ['mason-jar', [-4.0, 0.965, -1.34], 2, 39, 0.92], ['oil-can', [-3.84, 0.965, -1.56], 2.2, 39], ['work-gloves', [-3.64, 0.965, -1.16], 1.1, 39],
    ['paint-can-white', [-3.86, 0.34, -1.18], 0.7, 39], ['paint-can-green', [-3.9, 0.34, -1.48], 2.4, 39], ['paint-can-rusted', [-3.76, 0.34, -1.66], 0.2, 39], ['gas-can', [-3.32, 0, -1.62], 1.2, 39], ['paint-can-white', [-3.38, 0, -0.32], 2.9, 39], ['cleaner-tin', [-3.4, 0, -0.08], 0, 39],
    // steel rack beside it
    ['rack-worn', [-3.9, 0, 1.36], W, 40], ['tote-navy', [-3.88, 0.005, 1.36], W + 0.03, 39], ['tote-blue', [-3.9, 0.43, 1.24], W - 0.05, 39], ['paint-can-green', [-3.8, 0.43, 1.7], 1.9, 39], ['milk-crate', [-3.88, 0.92, 1.2], W + 0.08, 39], ['cleaner-jug-blue', [-3.8, 0.92, 1.55], W, 39], ['jug-gallon', [-3.86, 0.92, 1.735], W - 0.4, 39], ['cooler-metal', [-3.86, 1.41, 1.22], W + 0.1, 39], ['oil-tin', [-3.78, 1.41, 1.62], W, 39], ['laundry-basket', [-3.9, 1.9, 1.34], W - 0.12, 39],
    [c(0), [-3.3, 0, 0.98], W + 0.25, 39], ['box-shipped', [-3.28, ON, 1.0], W - 0.1, 39], ['bucket-galvanized', [-3.08, 0, 1.5], 0.5, 39], ['broom', [-4.08, 0, 0.62], W, 39, 1, -0.1], ['shovel', [-4.06, 0, -2.42], W, 38, 1, -0.11, 0.05], ['sledgehammer', [-4.04, 0, -2.7], W + 0.3, 38, 1, -0.13],
    // corner under the window: cartons, trunk, cooler, a stack of old records nobody plays
    [c(2), [-3.72, 0, -3.35], 0.12, 39, 1.05], [c(0), [-3.7, ON, -3.36], -0.14, 39], ['box-low', [-3.74, ON, -3.34], 0.3, 39, 0.8], [c(1), [-3.12, 0, -3.42], -0.2, 39], [c(4), [-3.1, ON, -3.44], 0.1, 39], ['box-open-worn', [-2.95, 0, -2.76], 0.62, 39, 0.8], ['trunk-footlocker', [-2.24, 0, -3.56], 0.04, 39], ['suitcase-tweed', [-2.2, ON, -3.58], -0.08, 39], ['cooler-red', [-1.52, 0, -3.02], 0.7, 38], ['trash-can', [-1.5, 0, -3.6], 0.6, 39], ['skateboard', [-2.24, 0, -3.04], 0.12, 38], ['garden-hose', [-2.6, 0, -2.1], 0.9, 38, 0.9],
    // shelf between window and slider
    ['shelf-plank', [-0.45, 0, -3.6], 0.015, 40], ['tote-black-red', [-0.652, 0.163, -3.58], 0.03, 39], ['bucket-plastic', [-0.055, 0.163, -3.56], 0.1, 39], ['toolbox-blue', [-0.82, 0.673, -3.5], -0.06, 39], ['tool-chest', [-0.36, 0.673, -3.6], 0.03, 39, 0.72], ['paint-can-white', [0.02, 0.673, -3.5], 0.1, 39], ['milk-crate', [-0.77, 1.183, -3.58], 0.05, 39], ['paint-can-green', [-0.4, 1.183, -3.5], 0.1, 39], ['paint-can-rusted', [-0.21, 1.183, -3.48], 2, 39], ['spray-cans', [-0.24, 1.183, -3.68], 0.4, 39], ['mason-jar', [-0.1, 1.183, -3.56], 0, 39], ['rusty-tin', [0.04, 1.183, -3.5], 1, 39], ['oil-tin', [0.04, 1.183, -3.68], 0.2, 39],
    [c(1), [-0.76, 1.693, -3.6], 0.06, 39], ['fan-old', [-0.2, 1.693, -3.6], 0.35, 39], ['trash-bag-tied', [0.56, 0, -3.44], 0.4, 38], ['box-fragile', [0.66, 0, -2.7], 0.5, 38],
    // the bicycle against the column, a chair somebody sat on to fix it
    ['bicycle-cruiser', [-0.86, 0, 0.72], W + 0.1, 38, 1, -0.13], ['tire-pump', [-1.5, 0, 0.98], 0.5, 38], ['chair-oak', [-2.05, 0, 0.18], 1.25, 38], ['paint-can-rusted', [-1.72, 0, 0.5], 0, 38],
    // along the stairs: the old hi-fi, the television, more cartons
    ['hifi-rack', [-0.3, 0, 2.42], Math.PI - 0.12, 39], ['speaker-floor', [0.32, 0, 2.5], Math.PI + 0.15, 39], [c(5), [0.95, 0, 2.38], 0.15, 38], [c(2), [0.97, ON, 2.4], -0.2, 38], ['tv-1980s', [1.62, 0, 2.42], Math.PI - 0.3, 39], ['box-open', [1.63, ON, 2.44], 0.25, 38, 0.9], [c(0), [0.32, 0.615, 2.5], 0.3, 38, 0.9], ['lamp-table', [-0.12, 0.98, 2.5], 0, 38, 0.85],
    ['carpet-cleaner', [-1.02, 0, 2.3], Math.PI + 0.5, 39], ['shop-vac', [-2.85, 0, 2.14], 1.9, 39, 0.95], ['laundry-basket', [-1.3, 0, 2.95], 0.4, 38], ['rug-rolled', [2.84, 0, 2.62], 0.03, 38, 1.05],
    // on the way out: one stack by the door, then everything that still closes, big under small, until the truck takes the last of it
    ...Array.from({ length: 3 }, (_, i): Thing => [c(i * 5), [-0.62 + i * 0.02, i ? ON : 0, -3.02 + (i % 2) * 0.03], [0.1, -0.08, 0.2][i], [38, 39]]),
    ['box-low', [-0.36, 0, -3.04], 0.07, [39, 42], 1, 0, 0, '#e6dac8'], ['box-tied', [-0.42, ON, -3.02], W - 0.16, [39, 42], 0.86, 0, 0, '#cfc0ab'], ['box-shipped', [-0.33, ON, -3.05], 0.24, [39, 41], [0.74, 0.8, 0.78], 0, 0, '#f1e6d6'],
    ['box-taped', [0.31, 0, -2.98], -0.12, [39, 41], [1.22, 1.08, 1.16], 0, 0, '#c2ae92'], ['box-shipped', [0.28, ON, -2.96], Math.PI + 0.13, [39, 40], 1.02, 0, 0, '#d2c1aa'],
    ['box-tied', [0.98, 0, -2.94], W + 0.1, [39, 40], [1.18, 1.1, 1.12], 0, 0, '#ddd0bb'], ['box-open', [0.95, ON, -2.92], 0.3, [39, 40], 0.78, 0, 0, '#d9ccb9'],
    // what stands on the hand truck, a load for every trip
    ...([['box-tied', W, 0.387, [39, 40], [0.96, 0.98, 1], '#c9b497'], ['box-shipped', 0.04, 0.4, [39, 40], [0.9, 0.86, 0.94], '#e2d3bd'], ['box-taped', -0.08, 0.36, [39, 40], [0.62, 0.52, 0.66], '#d3bb98'], ['box-tied', W + 0.02, 0.44, [40, 41], [1.18, 1.1, 1.12], '#ddd0bb'], ['box-shipped', Math.PI - 0.06, 0.42, [40, 41], 1.02, '#d2c1aa'], ['box-taped', -0.03, 0.48, [41, 42], [1.22, 1.08, 1.16], '#c2ae92'], ['box-shipped', 0.1, 0.42, [41, 42], [0.74, 0.8, 0.78], '#f1e6d6'], ['box-low', 0.02, 0.476, [42, 43], 1, '#e6dac8'], ['box-tied', W - 0.09, 0.44, [42, 43], 0.86, '#cfc0ab']] as [string, number, number, [number, number], number | V3, string][]).map(([name, turn, deep, when, size, tint], i): Thing => [name, [-1.15 + 0.343 * (0.018 + deep / 2), [0, 3, 5, 7].includes(i) ? 0.0157 : ON, -3.05 + 0.939 * (0.018 + deep / 2)], 0.35 + turn, when, size, 0, 0, tint]),
  ])
}
/** Webs between the joists and in the corners, and all that lies along the walls and round whatever has stood there for years. Gone when the room has been emptied and swept. */
function neglected({ stage }: Kit, things: [number, number, number][]) {
  const grey = old.dustyWeb(stage), J = (i: number) => R[0] + 0.06 + i * 0.4064, hang = (g: THREE.BufferGeometry[], out: number) => { const w = stage.mesh(merge(g), grey); w.castShadow = false; stage.add(w, on(0, out)) }
  // in the bays, where joist, blocking and floor meet
  const bay = (i: number, z: number, side: 1 | -1, seed: number, d = 0.2) => old.web([J(i) + side * 0.021, DECK - 0.012, z], [J(i) + side * 0.021, JOIST + 0.02, z + d * 0.25], [J(i) + side * 0.24, DECK - 0.01, z + d], seed, 22), low = 2.46
  hang([bay(18, -1.42, -1, 1), bay(16, -0.35, 1, 2, -0.24), bay(15, -1.58, -1, 3, -0.2), bay(13, 0.62, -1, 4, -0.22), bay(12, -1.4, 1, 5), bay(10, -2.6, -1, 6, 0.26), bay(9, 0.64, 1, 7, -0.2), bay(7, -1.42, -1, 8), bay(5, -0.4, 1, 9, 0.2), bay(4, -1.6, -1, 10, -0.24), bay(17, 1.72, 1, 21, -0.2), bay(14, 1.74, -1, 22, -0.22), bay(11, 1.72, 1, 23, -0.2),
    old.strands([[[J(17), JOIST - 0.004, -0.7], [J(16), JOIST - 0.004, -0.58]], [[J(14), JOIST - 0.004, -1.1], [J(13), JOIST - 0.004, -1.22]], [[J(12), JOIST - 0.004, -0.4], [J(12) - 0.1, 2.39, 0.13], 0.1], [[J(9), JOIST - 0.004, -2.0], [J(8), JOIST - 0.004, -1.86]], [[1.43, 2.4, -0.95], [J(14), JOIST - 0.004, -0.8], 0.12], [[J(16), JOIST - 0.004, 1.1], [J(15), JOIST - 0.004, 1.3]], [[J(6), JOIST - 0.004, -0.9], [J(5), JOIST - 0.004, -0.8]]], 31)], 57)
  // under the beam at the posts, between trunk and joists, in the corners, round window, stairs and heater
  hang([...POSTS.map((x, i) => old.web([x + 0.046, 2.285, BEAM], [x + 0.3, 2.297, BEAM], [x + 0.045, 1.97, BEAM + 0.01], 40 + i, 30)), old.web([-2.4, 2.485, 0.125], [-2.05, 2.49, 0.125], [-2.4, 2.485, -0.13], 44), old.web([0.75, 2.485, 0.125], [1.15, 2.49, 0.125], [0.75, 2.488, -0.12], 45),
    old.web([-4.13, low, -3.78], [-3.72, low - 0.01, -3.78], [-4.12, 2.12, -3.77], 46, 34), old.web([-4.13, low, 3.78], [-3.8, low, 3.78], [-4.12, 2.15, 3.77], 47), old.web([4.12, low, -3.78], [3.7, low, -3.78], [4.12, 2.1, -3.77], 48), old.web([-2.74, 1.94, -3.84], [-2.42, 1.945, -3.84], [-2.745, 1.6, -3.84], 49, 30), old.web([-1.56, 1.02, -3.84], [-1.8, 1.015, -3.84], [-1.555, 1.22, -3.84], 50),
    old.web([-1.76, 1.52, 3.1], [-1.95, 1.72, 3.1], [-1.72, 1.2, 3.2], 51, 18), old.web([-2.75, 0.02, 3.6], [-2.4, 0.03, 3.7], [-2.75, 0.4, 3.62], 52), old.strands([[[-4.0, 2.41, -3.7], [-4.0, 2.1, -3.77]], [[-0.91, 2.36, -3.2], [-0.7, JOIST, -3.0]], [[-2.02, 2.1, 3.12], [-2.3, 2.42, 2.9], 0.1], [[2.6, 2.25, 0.84], [2.3, 2.3, 0.6], 0.1], [[-1.15, 2.2, 0.84], [-1.4, 2.29, 0.5], 0.12]], 53, 0.0008)], 43)
  const wall = (x0: number, z0: number, x1: number, z1: number, nx: number, nz: number): [number, number, number, number, number, number] => [x0, z0, x1, z1, nx, nz], a = 4.262, b = 3.912
  old.floorDirt(stage, { room: [-a, -b, a, b], walls: [wall(-a, -b, -a, b, 1, 0), wall(-a, -b, 1.05, -b, 0, 1), wall(2.85, -b, a, -b, 0, 1), wall(a, -b, a, b, -1, 0), wall(-a, b, a, b, 0, -1), wall(1.05, -3.7, 2.85, -3.7, 0, 1)], things,
    // leaves blown in at the slider and into the corner beside it, sawdust under the bench, mortar fallen from the block at the old window
    spill: [[1.95, -3.45, 0.75, 34, 'leaf'], [3.95, -3.6, 0.35, 16, 'leaf'], [0.7, -3.1, 1.1, 9, 'leaf'], [3.2, -2.3, 1.0, 6, 'leaf'], [-3.45, -0.8, 0.75, 330, 'saw'], [-2.15, -3.7, 0.5, 190, 'grit'], [-2.6, 3.2, 0.5, 130, 'grit'], [0.9, 0.6, 1.4, 120, 'grit']] }, on(0, 41))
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

// ---- tear-out and prep --------------------------------------------------------------------------------

/** Pictures at which each insulation blanket comes down, left to right as seen from inside */
const GONE = { w: [43, 42, 42, 41, 40], s: [43, 43, 43, 42, 43, 44, 44], n: [41, 43, 43, 44] }
/** Drain trench as [x, z]: a trunk from the old main to the wet bar and a leg to the floor drain in the mechanical room */
const TRENCH: V2[] = [[-3.06, -1.2], [-2.5, -1.2], [-2.5, 1.55], [-1.15, 1.55], [-1.15, 3.12], [-1.55, 3.12], [-1.55, 1.95], [-2.5, 1.95], [-2.5, 2.68], [-3.06, 2.68]]
/** The same as rectangles: trunk, link and the leg to the floor drain */
const OPEN: Opening[] = [[-3.06, -1.2, -2.5, 2.68], [-2.5, 1.55, -1.15, 1.95], [-1.55, 1.95, -1.15, 3.12]]
/** Where the first length stopped breaking, from saw cut to saw cut: small bites on a slow wave */
const SNAP = Array.from({ length: 23 }, (_, i): V2 => { const u = i / 22; return [-2.5 - 0.56 * u + (i % 22 ? 0.006 * Math.sin(i * 12.9) : 0), 0.335 + 0.03 * Math.sin(u * 9 + 3.4) + 0.028 * Math.sin(u * 23 + 1) + 0.011 * Math.sin(i * 7.7) + 0.007 * Math.sin(i * 4.1 + 2)] })
const FIRST: V2[] = [[-3.06, -1.2], [-2.5, -1.2], ...SNAP], TRUNK: V2[] = [[-3.06, -1.2], [-2.5, -1.2], [-2.5, 2.68], [-3.06, 2.68]]
/** From this picture on the slab is dry, its cracks filled and the edges of the patch feathered out for the new floor */
const PREP = 84
/** Shrinkage cracks as [x, z]: from the columns to the walls and from a corner of the trench-to-be; the piece where the trench comes goes with it */
const CRACKS: { at: V2[]; until?: number }[] = [{ at: [[2.44, 0.66], [1.35, -1.15], [0.75, -3.9]] }, { at: [[-1.02, 0.63], [-0.72, -0.95], [-1.62, -2.35], [-1.8, -3.9]] }, { at: [[1.35, -1.15], [0.2, -1.62]] }, { at: [[0.55, 3.9], [0.95, 2.1], [2.46, 0.95]] }, { at: [[-4.26, 1.92], [-3.62, 1.66], [-3.06, 1.72]] }, { at: [[-3.06, 1.72], [-2.5, 1.36]], until: 47 }, { at: [[-2.5, 1.36], [-1.32, 0.93]] }]

/** Blankets off the block: scraps on the fasteners, rolls and wads on the floor, then bags. Behind them damp, salts and a stepped crack, scrubbed, patched and sealed. */
function tearOff({ m, stage, M, frames }: Kit) {
  const foil = m.copy(m.surface('foilBlanket', { color: '#d9d6cf', scale: 0.8, vertexColors: true })), wool = m.surface('fiberglass', { cA: '#d9bd7c', cB: '#a5864a', scale: 0.8 }), fluff = m.plain({ color: '#e2d7b4', rough: 1 }), r = rng(41); foil.name = 'facing'
  const show = <O extends THREE.Object3D>(o: O, pos: V3, rot: V3, a: number, b = 260, g: THREE.Object3D = stage.group) => { o.position.set(...pos); o.rotation.set(...rot); g.add(o); stage.show(o, pic(a), pic(b)); return o }
  // Torn strips still held by the fasteners, foil toward the room or folded down with the wool showing
  const scrap = (f: { g: THREE.Group }, x: number, y: number, w: number, l: number, a: number, k: number) => { const c = 0.05 + 0.1 * r(); show(low.limp(stage, k % 3 === 2 ? [[0.0, l], [0.05, l + 0.015], [0.1, l * 0.8], [0.09 + c, l * 0.45], [0.05 + c, 0.02]] : [[0.05 + c, 0.02], [0.03 + c * 0.6, l * 0.35], [0.03, l * 0.75], [0.0, l]], w, foil, wool, { t: 0.05, crush: 0.02, ragged: 1, seed: k + x, turn: k % 3 === 2, seg: 0.02 }), [x, y - l, -0.108], [0, 0, (r() - 0.5) * 0.12], a, f === frames.w ? 44 : 45, f.g) }
  const strips = (f: { g: THREE.Group }, spans: [number, number][], when: number[]) => spans.forEach(([a, b], i) => { const n = Math.round((b - a) / 0.4); for (let q = 0; q < n; q++) { const x = a + ((q + 0.3 + 0.4 * r()) / n) * (b - a), top = r() < 0.72, y = top ? 2.5 : r() < 0.5 ? 2.08 : 1.64; scrap(f, x, y, 0.16 + 0.5 * r() ** 2, (top ? 0.14 : 0.1) + 0.6 * r() ** 2.4, when[i], Math.floor(r() * 60)) } })
  const even = (a: number, b: number, n: number) => Array.from({ length: n }, (_, i) => [a + ((b - a) * i) / n, a + ((b - a) * (i + 1)) / n] as [number, number])
  strips(frames.w, even(1.2, 7.7, 5), GONE.w); strips(frames.s, even(-0.1, 8.4, 7).slice(3), GONE.s.slice(3)); strips(frames.n, [[0.02, 1.28], ...even(2.72, 5.08, 2)], GONE.n)
  // Pins and washers stay in the block until the wall is scraped
  const pins = (f: { g: THREE.Group }, x0: number, x1: number, a: number) => stage.field(merge([at(cyl(0.017, 0.017, 0.0012, 16, 'z'), 0, 0, 0), at(cyl(0.0025, 0.0025, 0.03, 8, 'z'), 0, 0, 0.012)]), m.plain({ color: '#8b8578', rough: 0.5, metal: 0.7 }), Array.from({ length: Math.round((x1 - x0) / 0.41) }, (_, i) => [1.24, 1.66, 2.08, 2.49].map((y) => ({ p: [x0 + (i + 0.5) * 0.41 + (r() - 0.5) * 0.05, y + (r() - 0.5) * 0.04, -0.112] as V3, r: [(r() - 0.5) * 0.4, (r() - 0.5) * 0.4, 0] as V3 }))).flat(), on(a, f === frames.w ? 44 : 45), f.g)
  pins(frames.w, 1.2, 7.7, 40); pins(frames.n, 2.72, 5.08, 43); pins(frames.s, 3.5, 8.3, 42)

  // Rolls, folded lengths and wads at the foot of the walls; the pile grows, then goes into bags
  const flatWad: V2[] = [[0.5, 0.05], [0.24, 0.07], [0.12, 0.2], [0.02, 0.33], [-0.1, 0.27], [-0.16, 0.1], [-0.34, 0.09], [-0.5, 0.13], [-0.6, 0.04]], folded: V2[] = [[0.42, 0.05], [0.1, 0.06], [-0.3, 0.05], [-0.42, 0.12], [-0.3, 0.2], [0.05, 0.19], [0.34, 0.22]], slumped: V2[] = [[0.62, 0.04], [0.4, 0.07], [0.22, 0.17], [0.1, 0.42], [0.05, 0.72], [0.03, 0.95]], tent: V2[] = [[0.55, 0.04], [0.34, 0.13], [0.16, 0.4], [0.02, 0.5], [-0.12, 0.36], [-0.2, 0.1], [-0.42, 0.05]]
  const lay = (p: V2[], w: number, seed: number, pos: V3, yaw: number, a: number, b: number, o: low.LimpOptions = {}) => show(low.limp(stage, p, w, foil, wool, { t: 0.07, crush: 0.035, ragged: 0.45, seed, seg: 0.014, ...o }), pos, [0, yaw, 0], a, b)
  lay(slumped, 1.2, 1, [-4.02, 0, -3.0], Math.PI / 2, 40, 43); lay(flatWad, 1.1, 2, [-3.3, 0, -2.35], 0.5, 40, 44, { turn: true })
  lay(tent, 1.2, 3, [-3.55, 0, -1.45], Math.PI / 2 + 0.2, 41, 44); lay(folded, 1.15, 4, [-2.75, 0, -3.0], 2.6, 41, 45)
  show(low.roll(stage, 1.2, foil, wool, { r: 0.17, turns: 2.6, seed: 5, flat: 0.16, press: [0.1, 0.07] }), [-3.17, 0, -1.5], [0, 1.27, 0], 42, 45); lay(flatWad, 1.2, 6, [-3.5, 0, -0.35], 2.0, 42, 45); lay(slumped, 1.25, 7, [-4.02, 0, 0.55], Math.PI / 2, 42, 44)
  show(low.roll(stage, 1.18, foil, wool, { r: 0.165, turns: 3.2, seed: 8, flat: 0.13, press: [0, 0.06] }), [-2.72, 0, -1.72], [0, 1.33, 0], 43, 45); show(low.roll(stage, 1.2, foil, wool, { r: 0.16, turns: 3.6, seed: 9, flat: 0.08 }), [-2.95, 0.262, -1.6], [0, 1.3, 0], 43, 45); lay(tent, 1.1, 10, [-3.4, 0, -2.75], 0.9, 43, 45); lay(folded, 1.2, 11, [-1.2, 0, -3.25], 0.2, 43, 44); lay(flatWad, 1.0, 12, [-3.3, 0.0, 0.75], 0.3, 43, 45, { turn: true })
  // wool that came loose: most of it along the wall and round what lies there, next to none out on the floor
  const near = (n: number, l: [number, number, number, number][]): V3[] => Array.from({ length: n }, (_, i) => { const [x, z, a, c] = l[i % l.length], g = () => (r() + r() + r() - 1.5) * 1.1; return [Math.max(-4.17, x + a * g()), Math.max(-3.76, z + c * g()), below.spread(r, 0.008, 0.1, 1)] })
  for (const [q, a, b] of [[near(70, [[-4.12, -2.3, 0.08, 1.4], [-3.5, -2.2, 0.55, 0.5], [-3.6, -3.4, 0.6, 0.25]]), 40, 45], [near(130, [[-4.12, -0.4, 0.07, 1.6], [-3.1, -0.95, 0.35, 0.28], [-3.4, -0.3, 0.6, 0.45], [-2.6, -1.4, 0.3, 0.6], [-3.4, 0.7, 0.55, 0.35]]), 42, 45], [near(90, [[-1.6, -3.68, 1.2, 0.07], [-2.6, -2.7, 0.6, 0.4], [-1.9, -2.3, 0.5, 0.4], [-2.7, -0.4, 0.5, 0.5]]), 43, 45]] as [V3[], number, number][]) for (const t of low.tufts(stage, q, fluff, a)) stage.show(stage.add(t), pic(a), pic(b))
  ;([[1, -1.75, -2.62, 43], [2, -1.13, -2.22, 44], [3, -2.05, -2.02, 44], [4, -1.2, -2.98, 44], [5, -0.6, -2.72, 44]] as const).forEach(([i, x, z, a]) => show(below.trashBag(stage, i - 1), [x, 0, z], [0, i * 1.7, 0], a, i < 3 ? 46 : 45))
  show(low.handTruck(stage), [-1.15, 0, -3.05], [0, 0.35, 0], 39, 43); show(demo.pryBar(stage), [-2.2, 0.012, -0.75], [Math.PI / 2, 0, 0.7], 40, 44); show(job.broom(stage), [-4.02, 0.0, -0.2], [0, Math.PI / 2, 0.12], 44, 45); show(job.ladder(stage, 1.8), [-3.1, 0, 0.2], [0, 1.45, 0], 41, 43)

  // Behind: damp climbing in from the grade line, white salts, one stepped crack
  const block = m.surface('cmu', { vertexColors: true }), z = -0.1152
  const mark = (f: { g: THREE.Group }, by: V3, x: number, y: number, w: number, h: number, a: number, b: number, o: { seed: number; cover?: number; fine?: number; soft?: number }, d = 0.0006) => show(low.tint(stage, w, h, block, by, { uv: [x + 0.2, y + 0.2], ...o }), [x, y, z + d], [0, 0, 0], a, b, f.g)
  for (const [f, x, y, w, h, i] of [[frames.w, 6.1, 1.75, 2.9, 1.4, 1], [frames.w, 3.6, 1.7, 2.6, 1.5, 3], [frames.n, 3.7, 1.8, 2.2, 1.3, 4], [frames.s, 6.0, 1.8, 2.8, 1.3, 5]] as [typeof frames.w, number, number, number, number, number][]) {
    mark(f, [0.5, 0.43, 0.36], x, y, w, h, 40, 47, { seed: i, cover: 0.5, soft: 0.7, fine: 0.25 }); mark(f, [0.55, 0.48, 0.42], x + 0.05, y + 0.05, w * 0.7, h * 0.7, 40, 47, { seed: i, cover: 0.36, soft: 0.4, fine: 0.3 }, 0.0011)
    mark(f, [1.75, 1.76, 1.74], x - 0.1, y - 0.1, w * 0.95, h * 0.95, 40, 44, { seed: i + 20, cover: 0.2, soft: 0.3, fine: 0.62 }, 0.0016); mark(f, [1.25, 1.24, 1.22], x - 0.1, y - 0.1, w, h, 44, 47, { seed: i + 20, cover: 0.3, soft: 0.7, fine: 0.5 }, 0.0016)
  }
  const step: V3[] = []; { let x = 4.8768, y = 2.4384; for (let i = 0; i < 6; i++) { step.push([x, y, 0], [x + 0.2032, y, 0]); x += 0.2032; y -= 0.2032 } }
  const crack = step.map((p, i) => [p[0] + (i % 2 ? 0.004 : -0.004), p[1], 0.0014] as V3), line = (rad: number) => tube(crack, rad, { straight: true, seg: 40, radial: 6 })
  show(stage.mesh(line(0.0022), m.plain({ color: '#1c1a17', rough: 0.95 })), [0, 0, z], [0, 0, 0], 40, 43, frames.w.g); show(stage.mesh(line(0.008), m.surface('gravel', { color: '#57514a', scale: 0.3 })), [0, 0, z - 0.004], [0, 0, 0], 43, 44, frames.w.g)
  show(stage.mesh(line(0.012).scale(1, 1, 0.16), m.surface('plaster', { color: '#a5a29b' })), [0, 0, z], [0, 0, 0], 44, 45, frames.w.g)
  // Brushed down to the bare block and swept, then a coat of penetrating sealer: milky in the pail, clear on the wall, all of it dry before the saw starts
  for (const [x, zz, w, d] of [[-3.95, -1.6, 0.5, 3.4], [-3.95, 1.0, 0.45, 2.4], [0.0, -3.68, 2.6, 0.4]]) show(demo.dust(stage, w, d, { seed: x + 9, color: '#cfccc4', h: 0.004, cover: 0.34 }), [x, 0.001, zz], [0, 0, 0], 44, 45)
  const seal = m.surface('cmu', { color: '#f5f4f1', rough: 0.92 }), seals: [keyof typeof frames, Opening[], number, number][] = [['w', [], 44.7, 46.2], ['n', [WIN, DOOR], 45.6, 46.9], ['s', [], 45.8, 46.9]]
  // on the south wall only past the stairs, twelve blocks in
  for (const [q, ops, a, b] of seals) { const x0 = q === 's' ? 4.8768 : 0, f = { g: new THREE.Group(), w: frames[q].w - x0, h: 2.46 }; f.g.position.set(x0, 0, -0.1128); frames[q].g.add(f.g); fit.rollOn(stage, f, seal, { openings: ops, in: [pic(a), pic(b)], z: 0, from: q === 'w' ? 'right' : 'left', steps: true }); const done = skin(stage, panel(f.w, f.h, ops), seal); f.g.add(done); stage.show(done, pic(b), T.trim[0]) }
  // the filled crack still shows through the coat; the roller's pole lies on the rim of the bucket
  show(stage.mesh(line(0.012).scale(1, 1, 0.16), seal), [0, 0, z + 0.0005], [0, 0, 0], 45, 60, frames.w.g)
  show(job.bucket(stage, '#e8e6df', { mud: '#e6e5e0' }), [-3.09, 0, -1.68], [0, 0, 0], 45, 47); show(fit.rollerTray(stage, '#e6e5e0'), [-3.05, 0, -1.02], [0, Math.PI + 0.06, 0], 45, 47); void M
}

/** The slab sawn, broken out and dug for the bar and floor drains, new pipe laid in gravel, and the trench closed with fresh concrete. */
function openSlab({ m, stage }: Kit) {
  const show = <O extends THREE.Object3D>(o: O, pos: V3, rot: V3, a: number, b = 260, g: THREE.Object3D = stage.group) => { o.position.set(...pos); o.rotation.set(...rot); g.add(o); stage.show(o, pic(a), b > 200 ? T.floor[1] : pic(b)); return o }, O: V3 = [0, 0, 0], r = rng(17)
  const loam = { cA: '#62584c', cB: '#393129', cC: '#877d70' }, bedding = m.surface('soil', { cA: '#8b8880', cB: '#625f59', cC: '#a09b91' }), GREY = ['#d0d4d6', '#b0b6b9', '#e4e2da', '#9aa0a3', '#c2bcb0']
  // one mix for everything that came out of this slab: trowelled face, broken face, the back that lay in the dirt, crumbs. Both sides of a skin are drawn: a chip can be thinner than its own dents
  const face = m.surface('slabOld', { vertexColors: true, k: [0.3, 0, 0, 0] }), snap = m.surface('concreteBroken', { vertexColors: true }), two = (q: LitMaterial) => { const c = m.copy(q); c.side = THREE.DoubleSide; return c }, CRUMB = ['#cfcabf', '#bdb8ad', '#dcd8ce', '#aaa59a', '#c8c0b0', '#b3aea4', '#d3cdc0', '#c2bdb2', '#9f9a8f', '#857f75'], EARTH = ['#ffffff', '#e4ddd4', '#cdc4b8', '#f3ece2', '#b7ab9d', '#d8d0c5'], STONE = ['#c9c5bc', '#a9a49a', '#8f8a82', '#d3c8b4', '#8a7a66', '#7a746c']
  // new plastic straight from the rack: hardly any dust on it yet, and it shines
  const fresh = <O extends THREE.Object3D>(o: O): O => { o.traverse((q) => { const k = q as THREE.Mesh, a = k.material as LitMaterial; if (!k.isMesh || a.name !== 'plain') return; const c = m.copy(a); c.name = 'fresh'; if (c.roughness < 0.45) c.roughness = 0.3; k.material = c }); return o }
  const skins: below.DebrisSkins = { top: two(face), side: two(snap), back: two(below.dug(stage, 'earth', { cA: '#a8a49c', cB: '#85817a', cC: '#b9b4a9', vertexColors: true })), tones: CRUMB }, pieces = (n: string) => below.debris(stage, n, skins)
  // Layout lines and the saw cuts (what the blade throws up is painted into the slab, see `mess`)
  const line = (a: V2, b: V2) => at(box(Math.hypot(b[0] - a[0], b[1] - a[1]) + 0.5, 0.0006, 0.004, { bevel: 0 }), (a[0] + b[0]) / 2, 0.0016, (a[1] + b[1]) / 2, 0, -Math.atan2(b[1] - a[1], b[0] - a[0])), chalk = stage.mesh(merge(TRENCH.map((q, i) => line(q, TRENCH[(i + 1) % TRENCH.length]))), m.plain({ color: '#2f5f9e', rough: 0.9 })); chalk.castShadow = false; show(chalk, O, O, 46, 47)
  // the saw comes from the far end: behind it the line is gone and the slurry stands along the cut
  const ahead = stage.mesh(merge([...TRENCH.flatMap((q, i) => ([0, 1, 7].includes(i) ? [] : [line(q, TRENCH[(i + 1) % TRENCH.length])])), at(box(0.004, 0.0006, 1.8, { bevel: 0 }), -2.5, 0.0016, -0.55)]), chalk.material as LitMaterial), cut = stage.mesh(merge([at(box(0.72, 0.001, 0.0045, { bevel: 0 }), -2.78, 0.002, -1.2), at(box(0.0045, 0.001, 2.41, { bevel: 0 }), -2.5, 0.002, 1.555)]), m.plain({ color: '#1d1b19', rough: 0.95 })); ahead.castShadow = cut.castShadow = false; show(ahead, O, O, 47, 48); show(cut, O, O, 47, 48)
  show(low.kerf(stage, TRENCH), O, O, 48, 50)
  // once it is open, all that is left of the cuts are the ends run past the corners
  const over = TRENCH.flatMap((q, i) => [TRENCH[(i + 9) % 10], TRENCH[(i + 1) % 10]].flatMap((b) => { const l = Math.hypot(q[0] - b[0], q[1] - b[1]), u = [(q[0] - b[0]) / l, (q[1] - b[1]) / l], x = q[0] + u[0] * 0.04, z = q[1] + u[1] * 0.04; return low.inside(TRENCH, x, z) ? [] : [at(box(u[0] ? 0.08 : 0.0045, 0.001, u[0] ? 0.0045 : 0.08, { bevel: 0 }), x, 0.0014, z)] })), ends = stage.mesh(merge(over), m.plain({ color: '#1d1b19', rough: 0.95 })); ends.castShadow = false; show(ends, O, O, 50, 57)
  show(low.floorSaw(stage, { hose: [[0.04, 0.2, 0.62], [0.09, 0.03, 0.85], [0.2, 0.0098, 0.98], [0.5, 0.0098, 1.06], [0.9, 0.0098, 1.08], [1.4, 0.0098, 1.0], [2.8, 0.0098, 1.15]], cable: [[-0.25, 0.3, 0.78], [-0.12, 0.0053, 1.0], [0.2, 0.0053, 1.2], [0.9, 0.0053, 1.16], [2.1, 0.0053, 1.0], [3.7, 0.0053, 0.95]] }), [-2.5, 0, 0.35], O, 47, 48)
  show(low.floorSaw(stage, { up: true, hose: [[0.03, 0.22, 0.7], [0.12, 0.03, 0.92], [0.3, 0.0098, 1.0], [0.8, 0.0098, 0.95], [1.9, 0.0098, 0.7]], cable: [[-0.3, 0.3, 0.82], [-0.34, 0.0053, 1.02], [-0.1, 0.0053, 1.2], [0.7, 0.0053, 1.15], [1.9, 0.0053, 0.85]] }), [-1.35, 0, 1.95], [0, 0.5, 0], 48, 49)
  // slurry that stands in ridges along the cuts, powder the day after; none where a length has been lifted out
  const EDGES = TRENCH.map(([x, z], i) => [x, z, ...TRENCH[(i + 1) % TRENCH.length]]); show(low.sludge(stage, [[-3.14, -1.2, -2.42, -1.2], [-2.5, 0.36, -2.5, 2.76]], true), O, O, 47, 48); show(low.sludge(stage, EDGES, true, { skip: [FIRST] }), O, O, 48, 49); show(low.sludge(stage, EDGES, false, { skip: [TRUNK] }), O, O, 49, 50)
  // Broken out piece by piece, then dug
  const loose = below.dug(stage, 'crushedStone', { vertexColors: true }), P = (o: V2[], depth: number, bed: LitMaterial, a: number, b: number, q: { stones?: number; crushed?: string[]; crumbs?: string[]; rough?: number } = {}) => show(low.pit(stage, o, { depth, bed, earth: bed === loose ? below.dug(stage, 'crushedStone') : bed, broken: m.surface('concreteBroken', {}), seed: 4, ...q }), O, O, a, b)
  P(FIRST, 0.125, loose, 48, 49, { stones: 1300, crumbs: CRUMB, rough: 0.017 }); P(TRUNK, 0.125, loose, 49, 50, { stones: 2300, crumbs: CRUMB, rough: 0.017 }); P(TRENCH, 0.115, bedding, 54, 55, { crushed: GREY, rough: 0.014 })
  // from the day the pipe goes in there is a bed of crushed stone under it, raked to its fall
  const fall = (z: number) => -0.295 + (z + 0.95) * 0.018, runs = (x: number, z: number): V2[] => [[Math.hypot(x + 2.8, Math.max(-0.75 - z, 0, z - 2.5)), fall(z)], [Math.hypot(z - 1.75, Math.max(-2.6 - x, 0, x + 1.35)), lerp(fall(1.7), fall(3), (x + 2.6) / 1.25)], [Math.hypot(x + 1.35, Math.max(1.75 - z, 0, z - 2.95)), z > 2.6 ? fall(4) - 0.06 * Math.min(1, (z - 2.6) / 0.24) : lerp(fall(3), fall(4), (z - 1.75) / 0.85)]], raked = (x: number, z: number) => Math.max(...runs(x, z).map(([d, h]) => h - 0.02 - 0.5 * Math.max(0, d - 0.07)))
  // the branch of the floor drain leaves the wye rolled up, so it runs higher than the main and along the far side of its cut
  const ARM = -0.142, HIGH2 = -0.166, reach = (x: number, z: number, [a, b, c]: V3, [d, e, f]: V3): V2 => { const X = d - a, Z = f - c, t = Math.max(0, Math.min(1, ((x - a) * X + (z - c) * Z) / (X * X + Z * Z))); return [Math.hypot(a + X * t - x, c + Z * t - z), b + (e - b) * t] }, raked2 = (x: number, z: number) => Math.max(runs(x, z)[0][1] - 0.02 - 0.5 * Math.max(0, runs(x, z)[0][0] - 0.07), ...[reach(x, z, [-2.7, HIGH2, 1.58], [-2.4, HIGH2, 1.875]), reach(x, z, [-2.4, HIGH2, 1.875], [-1.458, ARM - 0.004, 1.875]), reach(x, z, [-1.458, ARM - 0.004, 1.875], [-1.458, ARM, 2.56])].map(([d, h]) => h - 0.026 - 0.55 * Math.max(0, d - 0.05)), Math.hypot(x + 1.4, z - 2.95) < 0.2 ? -0.292 : -0.33)
  for (const [a, b, under] of [[50, 52, undefined], [52, 53, raked], [53, 54, raked2]] as [number, number, typeof raked | undefined][]) show(below.trench(stage, TRENCH, { depth: 0.37, clay: below.dug(stage, 'earth', { cA: '#6e6052', cB: '#443a30', cC: '#8f8373', vertexColors: true }), stone: below.dug(stage, 'crushedStone', { vertexColors: true }), saw: m.surface('concrete', { color: '#ffffff', scale: 0.4, vertexColors: true, k: [0.1, 0, 0, 0] }), broken: snap, tones: STONE, earth: EARTH, from: [-1.2, -1.5], bed: under }), O, O, a, b)
  const laidOut: V3[] = []; for (const [x0, z0, x1, z1] of [[-2.8, -0.75, -2.8, 2.6], [-2.65, 1.75, -1.35, 1.75], [-1.35, 1.75, -1.35, 3.05]]) { const l = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / l, uz = (z1 - z0) / l; for (let e = 0; e < l; e += 0.0175) for (let d = -0.15; d <= 0.15; d += 0.0175) { const u = e + 0.016 * (r() - 0.5), v = d + 0.016 * (r() - 0.5), x = x0 + ux * u - uz * v, z = z0 + uz * u + ux * v; if (low.inside(TRENCH, x, z) && Math.abs(v) < 0.1 + 0.05 * r()) laidOut.push([x, raked(x, z) - 0.004, z]) } }
  for (const f of low.crushed(stage, laidOut, GREY, [0.0075, 0.0165], 9)) show(f, O, O, 52, 53)
  const r4 = rng(18), laid2: V3[] = []; for (const [x0, z0, x1, z1] of [[-2.8, -0.75, -2.8, 2.6], [-2.8, 1.48, -2.4, 1.875], [-2.42, 1.875, -1.458, 1.875], [-1.458, 1.8, -1.458, 2.62]]) { const l = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / l, uz = (z1 - z0) / l; for (let e = 0; e < l; e += 0.0175) for (let d = -0.15; d <= 0.15; d += 0.0175) { const u = e + 0.016 * (r4() - 0.5), v = d + 0.016 * (r4() - 0.5), x = x0 + ux * u - uz * v, z = z0 + uz * u + ux * v; if (low.inside(TRENCH, x, z) && Math.abs(v) < 0.1 + 0.05 * r4()) laid2.push([x, raked2(x, z) - 0.004, z]) } }
  for (const f of low.crushed(stage, laid2, GREY, [0.0075, 0.0165], 9)) show(f, O, O, 53, 54)
  // Broken where it lay, still in the cut like loose paving; what is lifted out goes to the wall, where the pile grows and is then wheeled away
  for (const [k, z, a, n] of [['cut', 0, 48, 1500], ['cut2', 1.82, 49, 2300]] as const) { const q = pieces(k), g = new THREE.Group(); g.add(...q.parts, ...q.relief.flatMap((h, i) => (i ? below.litter(stage, h, { n, reach: 0.09, tones: CRUMB, keep: [-0.272, k === 'cut' ? -1.1 : -1.6, 0.272, k === 'cut' ? 0.38 : 0.84], top: 0.45, seed: a }) : []))); show(g, [-2.78, -0.1, z], O, a, a + 1) }
  const load = pieces('heap'), rest = pieces('left'), bed = (a: number, b: number, h: number, k: number) => below.fines(stage, [-0.655, -0.85, 0.5, 0.85], (x, z) => h * ss(1, 0.35, Math.hypot((x + 0.1) / a, z / b)), CRUMB, { n: k, seed: 3, step: 0.0145 })
  load.parts.forEach((g, i) => { g.add(...below.litter(stage, load.relief[i], { n: [1500, 900, 1000][i], reach: 0.16, tones: CRUMB, keep: [-0.65, -1.35, 0.5, 2], seed: 13 + i })); if (i < 2) g.add(i ? bed(0.5, 0.78, 0.05, 900) : bed(0.4, 0.62, 0.026, 700)); show(g, [-3.6, 0, 0.42], O, [48, 49, 50][i], 52) })
  // half of it is wheeled out: what stays has shifted, on the powder of the rest
  rest.parts.forEach((g, i) => { g.add(...below.litter(stage, rest.relief[i], { n: 2000, reach: 0.3, tones: CRUMB, keep: [-0.65, -1.35, 0.53, 2], seed: 33 + i })); if (i) g.add(bed(0.54, 0.84, 0.02, 1500)); show(g, [-3.6, 0, 0.42], O, 52, 53) })
  show(below.strays(stage, [[-2.33, 0.1, 0.18], [-2.41, -0.3, 0.06], [-2.24, -1.0, 0.08], [-3.22, 1.78, 0.19], [-3.27, 2.16, 0.07], [-2.35, 2.32, 0.11], [-2.4, 1.4, 0.05], [-1.93, 0.08, 0.05], [-2.86, -1.36, 0.1], [-2.6, -1.38, 0.05], [-3.14, -0.66, 0.07]], skins), O, O, 50, 53)
  // barrow and pails wear the dust of the job inside and out
  const grime = low.field2(41), dusty = (base: string, k: number, up: number) => { const t = below.tone(base, '#aea691'), scrape = below.tone(base, '#8f9490'), splash = below.tone(base, '#c4bfb3'); return (p: V3, v: number): V3 => { const a = Math.atan2(p[2], p[0]) * 3, d = ss(0.3, 0.75, grime(p[0] * 9 + 4, p[2] * 9 + p[1] * 7, 4) + up * (1 - v)) * k, w = ss(0.62, 0.7, grime(a * 5, p[1] * 60 + a * 3, 2)) * 0.5, q = t(d), c = scrape(w * (1 - d)), run = ss(0.66, 0.76, grime(a * 1.3 + 30, p[1] * 2.5, 4)) * ss(0.25, 0.6, grime(a * 6, p[1] * 14 + 9, 2)), smear = splash(Math.max(0.8 * run, 0.7 * ss(0.86, 0.97, v) * ss(0.42, 0.6, grime(a * 4 + 7, 3, 3)))); return q.map((v, i) => Math.max(v + c[i] - 1, smear[i])) as V3 } }
  const barrow = demo.wheelbarrow(stage), tub = pieces('tray'), GREEN = '#3f5f52', r2 = rng(61); barrow.add(below.coat(stage, below.TRAY, m.plain({ color: GREEN, rough: 0.7 }), dusty(GREEN, 0.9, 0.45), { step: 0.005 }), ...tub.parts, ...below.litter(stage, tub.relief[1], { n: 170, reach: 0.02, tones: CRUMB, keep: [-0.28, -0.4, 0.28, 0.4], top: 0.6, seed: 5 }))
  const sand = below.fines(stage, [-0.2, -0.27, 0.2, 0.39], (x, z) => 0.03 * ss(1, 0.7, Math.max(Math.abs(x) / 0.2, Math.abs(z - 0.06) / 0.29)), CRUMB, { n: 800, seed: 7, step: 0.0115 }); sand.position.y = 0.335; barrow.add(sand); show(barrow, [-1.05, 0, -0.25], [0, 2.5, 0], 49, 52)
  // two pails, neither the same: pieces stood on edge in one, sweepings half way up the other
  for (const [c, x, z, q, k, y] of [['#d9762b', -2.1, 0.75, 3, 'edge', 0.085], ['#e8e6df', -1.7, 0.86, 5, 'pour', 0.15]] as const) {
    const pail = job.bucket(stage, c), out: V3[][] = [[0.133, 0.004], [0.15, 0.299]].map(([e, h]) => Array.from({ length: 40 }, (_, i) => [e * Math.cos((i / 40) * 6.2832), h, e * Math.sin((i / 40) * 6.2832)])), mat = m.plain({ color: c, rough: 0.55 }), fill = Array.from({ length: k === 'edge' ? 420 : 1050 }, () => { const a = r2() * 6.2832, e = 0.131 * Math.sqrt(r2()); return { p: [Math.cos(a) * e, y - 0.004 + 0.016 * r2(), Math.sin(a) * e] as V3, k: below.spread(r2, 0.0022, 0.016, 1.1) } })
    pail.add(below.coat(stage, below.PAIL, mat, dusty(c, 0.75, 0.35)), below.coat(stage, out, mat, dusty(c, 0.7, 0.3), { lift: -0.0008 }), stage.mesh(at(cyl(0.133, 0.133, 0.01, 40), 0, y - 0.006, 0), m.surface('concrete', { color: '#a9a399', scale: 0.3, k: [0, 0, 0, 0] })), ...pieces(k).parts, ...below.grit(stage, fill, CRUMB, q)); show(pail, [x, 0, z], [0, q, 0], 50, 52)
  }
  // its cord runs east over whole floor, past the foot of the column
  for (const [x, z, ry, a, b, run] of [[-2.05, 0.35, 2.7, 48, 49, [[-1.62, 0.02, 0.5], [-1.45, 0.007, 0.44], [-1.3, 0.007, 0.2], [-0.95, 0.007, 0.12], [-0.5, 0.007, 0.4], [0.3, 0.007, 0.5], [1.2, 0.007, 0.3]]], [-2.1, 1.15, 2.9, 49, 50, [[-1.66, 0.02, 1.25], [-1.5, 0.007, 1.33], [-1.28, 0.007, 1.22], [-0.95, 0.007, 1.12], [-0.4, 0.007, 1.3], [0.4, 0.007, 1.1], [1.2, 0.007, 1.2]]]] as [number, number, number, number, number, V3[]][]) {
    const real = low.chipper(stage, x, z, ry, run); if (real) { show(real, O, O, a, b); continue }
    show(below.settled(stage, low.breaker(stage), 0.35, 3), [x, 0, z], [0, ry, 0], a, b); const c = Math.cos(ry), q = Math.sin(ry); show(job.cord(stage, [[x - 0.3 * c + 0.02 * q, 0.06, z + 0.3 * q + 0.02 * c], ...run], '#191a1b'), O, O, a, b)
  }
  show(below.settled(stage, demo.sledge(stage), 0.35, 5), [-2.3, 0.033, -0.6], [Math.PI / 2, 0, -2.3], 48, 50)
  // Dug earth on a sheet against the wall, tipped a pailful at a time; the big lumps roll to the foot. It grows, and goes back in over the pipe
  const film = stage.mesh(metricUV(new THREE.PlaneGeometry(1.14, 2.2, 56, 104).rotateX(-Math.PI / 2)), m.plain({ color: '#e3e6e6', rough: 0.25, opacity: 0.38, side: THREE.DoubleSide })), fp = film.geometry.attributes.position as THREE.BufferAttribute, wob = low.field2(6), fold = (x: number, z: number) => (1 - Math.abs(2 * wob(x, z, 2) - 1)) ** 9; for (let i = 0; i < fp.count; i++) { const x = fp.getX(i), z = fp.getZ(i); fp.setY(i, 0.002 + 0.02 * fold(x * 2.1 + 3, z * 3.3) + 0.011 * fold(x * 7, z * 4.5 + 20) + 0.004 * wob(x * 11, z * 11)) } film.geometry.computeVertexNormals(); show(film, [-3.68, 0, -1.58], [0, 0.015, 0], 50, 55)
  const tips: V3[][] = [[[-3.95, -1.5, 0.48], [-3.9, -1.02, 0.42], [-3.98, -1.95, 0.34], [-3.72, -1.3, 0.34], [-3.88, -0.74, 0.26]], [[-3.97, -1.72, 0.57], [-3.93, -1.2, 0.52], [-4.0, -2.15, 0.4], [-3.72, -1.62, 0.36]], [[-4.0, -1.55, 0.27], [-3.95, -2.0, 0.24], [-3.9, -1.1, 0.16]]], spoil = (t: V3[], n: number) => below.spoil(stage, t, { m: below.dug(stage, 'earth', { ...loam, vertexColors: true }), clod: below.dug(stage, 'earth', loam), earth: EARTH, tones: [...STONE, '#a39d91', '#8f897e', '#b5ae9f', '#7d776c', '#99907f', '#c0baad'], seed: 4, crumbs: n, near: -1.95, keep: [-4.262, -2.9, -3.09, -0.1] })
  const dug = [spoil(tips[0], 4200), spoil([...tips[0], ...tips[1]], 5000)]; show(dug[0].g, O, O, 50, 52); show(dug[1].g, O, O, 52, 54); show(spoil(tips[2], 2600).g, O, O, 54, 55)
  // left standing in the heap, later against the wall
  const stuck = (h: (x: number, z: number) => number, x: number, z: number, lean: number, to: number, turn: number, a: number, b: number) => { const up = new THREE.Vector3(Math.sin(lean) * Math.cos(to), Math.cos(lean), Math.sin(lean) * Math.sin(to)), e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), up).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn))); show(below.digger(stage, a), [x - up.x * 0.17, h(x, z) - up.y * 0.17, z - up.z * 0.17], [e.x, e.y, e.z], a, b) }
  stuck(dug[0].at, -3.62, -1.2, 0.34, 0.9, 1.25, 50, 52); stuck(dug[1].at, -3.6, -1.08, 0.3, 1.3, 1.4, 52, 54); const idle = new THREE.Group(), blade = below.digger(stage); blade.rotation.y = Math.PI / 2; idle.add(blade); show(idle, [-3.82, 0.004, -0.42], [0, 0, 0.306], 54, 55)
  // what fell off the shovel on the way, most of it between the trench and the heap
  const r3 = rng(29), strewn = (n: number, far: number, west: number, a: number, b: number, c: number, from = -1.25, to = 2.65) => Array.from({ length: n }, () => { const s = r3() < west ? -1 : 1, z = from + (to - from) * r3() ** 1.15, d = 0.004 - Math.log(1 - 0.97 * r3()) * far; return { p: [s < 0 ? -3.062 - d : -2.498 + d, 0, z] as V3, k: below.spread(r3, a, b, c) } }).filter((q) => (q.p[0] < -3.07 || q.p[2] < 1.52 || q.p[2] > 2.0) && grime(q.p[0] * 5 + 9, q.p[2] * 5, 3) > 0.3 + 0.3 * r3())
  for (const [t, u, n, a] of [[-0.75, 0.55, 3200, 48], [0.7, 2.7, 3000, 49]]) { const chips = new THREE.Group(); chips.add(...below.grit(stage, strewn(n, 0.15, 0.5, 0.0018, 0.016, 1.35, t, u), CRUMB, a)); show(chips, O, O, a, 50) }
  const trail = new THREE.Group(); trail.add(...below.clods(stage, strewn(2000, 0.1, 0.62, 0.0018, 0.028, 1.6), EARTH, 9), ...below.grit(stage, strewn(1300, 0.14, 0.5, 0.0018, 0.013, 1.4), [...STONE, ...CRUMB], 9)); show(trail, O, O, 50, 55)

  // Old iron main across the north end, a wye clamped into it, plastic pipe with fall to the bar and the floor drain
  const iron = m.surface('soil', { color: '#6a5f57', scale: 0.35, normal: 0.5, rough: 0.8 }), main = (a: V3, b: V3) => tube([a, b], 0.052, { straight: true, seg: 1, radial: 28 }), A: V3 = [-3.25, -0.295, -1.0], B: V3 = [-2.25, -0.31, -0.9], mix = (t: number): V3 => [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t]
  show(stage.mesh(main(A, B), iron), O, O, 50, 52); show(stage.mesh(merge([main(A, mix(0.4)), main(mix(0.72), B)]), iron), O, O, 52, 54)
  const band = (t: number) => { const g = new THREE.Group(); g.add(stage.mesh(cyl(0.061, 0.061, 0.11, 32, 'x', 0.004), m.plain({ color: '#1b1b1c', rough: 0.65 })), stage.mesh(merge([-0.036, 0.036].flatMap((d) => [at(cyl(0.0625, 0.0625, 0.013, 32, 'x'), d, 0, 0), at(box(0.014, 0.016, 0.022), d, 0.067, 0.008)])), m.surface('brushed', { color: '#c4c7c9' }))); show(g, mix(t), [0, -0.1, 0], 52, 54) }; band(0.4); band(0.72)
  const y = (z: number) => -0.295 + (z + 0.95) * 0.018, wye = [[mix(0.4), mix(0.56), mix(0.72)], [mix(0.56), [-2.8, y(-0.834), -0.834], [-2.8, y(-0.3), -0.3]]] as V3[][] // the branch comes in at 45 degrees, with the flow
  show(fresh(demo.drain(stage, [...wye, [[-2.8, y(-0.3), -0.3], [-2.8, y(1.4), 1.4]]], { r: 0.044 })), O, O, 52, 54);
  // 3 by 2 wye with its branch rolled up, a coupling and a cleanout-size reducer on the main, elbows with purple primer run out of every hub, and the trap under the drain
  const M2 = { pvc: m.plain({ color: '#ebe8df', rough: 0.36 }), primer: m.plain({ color: '#7d5f9c', rough: 0.45 }) }, lay = new Parts(), S2 = 0.0302, WY: V3 = [-2.8, y(1.47), 1.47], UP: V3 = [0.085, HIGH2 - WY[1], 0.12], a2: V3 = [WY[0] + UP[0], HIGH2, WY[2] + UP[2]], trap = low.trapped(stage, M2, ARM), end: V3 = [-1.35 + trap.out[0], ARM, 2.95 + trap.out[2]]
  below.wye(lay, M2, WY, [0, 0.018, 1], UP, 0.044, S2); below.dwv(lay, M2, [[-2.8, y(1.4), 1.4], WY], 0.044); below.dwv(lay, M2, [WY, [-2.8, y(2.505), 2.505], [-2.8, 0.36, 2.505]], S2); below.dwv(lay, M2, [WY, a2, [-2.4, HIGH2 + 0.002, 1.875], [-1.35 + trap.out[0], ARM - 0.004, 1.875], end], S2)
  lay.add(M2.pvc, at(cyl(0.0505, 0.0375, 0.06, 28, 'z', 0.003), -2.8, y(1.62), 1.62), at(cyl(0.0365, 0.0365, 0.03, 28, 'z', 0.002), -2.8, y(1.66), 1.66), at(cyl(0.0365, 0.0365, 0.1, 28, 'x', 0.002), -1.93, HIGH2 + 0.012, 1.875), at(cyl(0.0355, 0.0355, 0.1, 28, 'y', 0.002), -2.8, -0.05, 2.505)).add(M2.primer, at(cyl(S2 * 1.014, S2 * 1.014, 0.026, 28, 'z'), -2.8, y(1.686), 1.686), ...[-0.06, 0.06].map((d) => at(cyl(S2 * 1.014, S2 * 1.014, 0.024, 28, 'x'), -1.93 + d, HIGH2 + 0.012, 1.875)), ...[-0.06, 0.06].map((d) => at(cyl(S2 * 1.014, S2 * 1.014, 0.022, 28), -2.8, -0.05 + d, 2.505)))
  show(fresh(lay.group(stage)), O, O, 53, 54); show(fresh(trap.g), [-1.35, 0.002, 2.95], O, 53, 56)
  // What stands out of the floor afterwards: capped riser for the bar, drain body with its grate
  show(fresh(demo.drain(stage, [[[-2.8, -0.2, 2.505], [-2.8, 0.36, 2.505]]], { r: 0.03, joints: [[-2.8, -0.05, 2.505]] })), O, O, 54); const cap = m.plain({ color: '#c0392b', rough: 0.5 }); show(stage.mesh(at(cyl(0.031, 0.031, 0.02, 24, 'y', 0.003), 0, 0, 0), cap), [-2.8, 0.375, 2.505], O, 53, 68)
  show(stage.mesh(merge([at(cyl(0.075, 0.075, 0.09, 32), 0, -0.045, 0)]), m.plain({ color: '#ebe8df', rough: 0.4 })), [-1.35, 0.002, 2.95], O, 56); show(stage.mesh(merge(Array.from({ length: 7 }, (_, i) => at(box(2 * Math.sqrt(0.066 ** 2 - ((i - 3) * 0.018) ** 2), 0.004, 0.009, { bevel: 0.0005 }), 0, 0.006, (i - 3) * 0.018))), m.surface('brushed', { color: '#b8bbbd' })), [-1.35, 0, 2.95], O, 56)
  // the run stops at an open hub till the next length goes in; lengths of pipe lie ready, sawn off by hand
  const hub = below.pvc(stage, 0.0525, 0.085, { wall: 0.0085, seed: 6 }), dark = stage.mesh(new THREE.CircleGeometry(0.0445, 28), m.plain({ color: '#141312', rough: 1 })); dark.position.set(0.012, 0.0525, 0); dark.rotation.y = -Math.PI / 2; hub.children.pop(); hub.add(dark); show(fresh(hub), [-2.8, y(1.4) - 0.0525, 1.413], [0, Math.PI / 2, 0], 52, 53)
  const ready = new THREE.Group(); for (const [r, l, x, z, k, turn] of [[0.0444, 1.5, 0, 0, 2, 0.6], [0.0302, 1.9, 0.1, 0.094, 3, -0.35], [0.0302, 1.2, -0.2, 0.166, 4, 1.1]]) { const q = below.pvc(stage, r, l, { seed: k, turn }); q.position.set(x, 0, z); q.rotation.y = (k - 3) * 0.012; ready.add(q) } show(fresh(ready), [-1.75, 0, 0.35], [0, 1.25, 0], 52, 53)
  for (const [r, l, x, z, k, turn] of [[0.0444, 0.35, -1.86, 0.62, 5, 0.9], [0.0302, 0.5, -1.62, 0.2, 7, 1.9]]) show(fresh(below.pvc(stage, r, l, { seed: k })), [x, 0, z], [0, turn, 0], 53, 54)
  for (const [i, c] of ['#6d4e93', '#3d5f8c'].entries()) show(stage.mesh(merge([at(cyl(0.036, 0.036, 0.09, 24, 'y', 0.003), 0, 0.045, 0), at(cyl(0.024, 0.024, 0.018, 20, 'y', 0.002), 0, 0.099, 0)]), m.plain({ color: c, rough: 0.35, metal: 0.2 })), [-2.13 + i * 0.09, 0, 0.2 + i * 0.05], O, 52, 54)
  const pail3 = job.bucket(stage, '#e8e6df'); pail3.add(low.pailFull(stage, GREY, [0.008, 0.0165], 330, 8)); show(pail3, [-2.2, 0, -0.9], O, 53, 54); const last = job.bucket(stage, '#e8e6df'); last.add(...low.crushed(stage, Array.from({ length: 60 }, () => { const a = 6.283 * r(), e = 0.115 * Math.sqrt(r()); return [Math.cos(a) * e, 0.024, Math.sin(a) * e] as V3 }), GREY, [0.006, 0.0165], 12)); show(last, [-2.04, 0, -0.86], [0, 1.9, 0], 54, 55); show(fit.level(stage, 0.6), [-2.2, 0.0, 0.75], [Math.PI / 2, 0, 1.3], 52, 54)
  // Short bars doweled into the old slab, then concrete: poured, floated, and lighter as it dries
  const rod = (l: number, x: number, z: number, along: 'x' | 'z' = 'x', y = -0.052) => at(cyl(0.0055, 0.0055, l, 10, along), x, y, z), bars = [...[-1.0, -0.59, -0.18, 0.23, 0.64, 1.05, 1.46, 2.28].map((z) => rod(0.8, -2.78, z)), rod(2.15, -2.105, 1.87), ...[-2.3, -1.89].map((x) => rod(0.64, x, 1.75, 'z', -0.041)), ...[2.3, 2.65].map((z) => rod(0.64, -1.35, z))]; show(stage.mesh(merge(bars), m.surface('soil', { color: '#a5714d', scale: 0.2 })), O, O, 54, 55)
  const wetMix = m.surface('concreteNew', { color: '#a4a9ad', rough: 0.55 })
  const under = stage.mesh(plane(2.2, 4.6, 'y'), wetMix, [-2.1, -0.002, 0.95]); under.castShadow = false; show(under, [-2.1, -0.002, 0.95], O, 55) // no daylight in the hairline round the patch
  // struck off level with the slab and floated: dark and damp on the day, light from the edges in as it dries. Its edge is the saw cut; what was wiped over that is laid with the floor in `shell`
  show(low.placed(stage, OPEN as unknown as number[][], m.surface('concreteNew', { color: '#b4b1a9', rough: 0.5 }), 0), O, O, 55, 56); show(low.placed(stage, OPEN as unknown as number[][], m.surface('concreteNew', { color: '#b7b4ac', rough: 0.75 }), 0.55), O, O, 56, 57)
  for (const [c, a, b] of [[{ color: '#d6d1c6', rough: 0.95 }, 57, 62], [{ color: '#dfdeda' }, 62, 127]] as const) { const top = stage.mesh(low.floorShape(TRENCH), m.surface('concreteNew', c), [0, 0.0016, 0]); top.castShadow = false; show(top, [0, 0.0016, 0], O, a, b) }
  const mud = m.copy(m.surface('concreteNew', { color: '#9b9891', rough: 0.62 })); mud.name = 'fresh'
  show(low.bagStack(stage, 6) ?? low.sacks(stage, 8), [-0.95, 0, 0.1], [0, 0.3, 0], 53, 55); const spent = low.spentBag(stage)
  if (spent) { show(low.bagStack(stage, 1, 3)!, [-0.98, 0, -0.1], [0, 0.42, 0], 55, 56); show(spent, [-0.7, 0, 0.56], [0, -1.45, 0], 55, 56) } else show(low.sacks(stage, 2, 2, { open: true }), [-0.95, 0, 0.1], [0, 0.3, 0], 55, 56)
  show(low.mortarTub(stage, mud), [-1.7, 0, 0.45], [0, 1.2, 0], 55, 56); show(low.usedTrowels(stage), [-2.25, 0.004, -0.35], [0, 1.1, 0], 55, 57)
  show(low.screed(stage), [-2.72, 0.047, 0.95], [0, 0.08, 0], 55, 56); show(job.shopVac(stage), [-1.5, 0, -1.6], [0, 2.2, 0], 55, 57)
}

// ---- the work ----------------------------------------------------------------------------------------

/** Framing, rough-in, board, paint, floor and trim: everything the finished styles share. */
function build(k: Kit) {
  const { m, stage, M, frames, glow, place } = k, hide = HIDE, W = T as unknown as Record<keyof typeof T, Win>, gym = k.style === 'gym'
  const mdoor: Opening = [0.18, 0, 0.96, 2.03]
  const walls = [
    { f: frames.n, ops: [WIN, DOOR] as Opening[], k: 0 }, { f: frames.w, ops: [] as Opening[], k: 1 }, { f: frames.bar, ops: [mdoor], k: 2 },
    { f: frames.nib, ops: [], k: 3 }, { f: frames.s, ops: [], k: 1 }, { f: frames.e, ops: [], k: 2 },
  ]
  const sub = (w: Win, i: number, l = 0.6): Win => [lerp(w[0], w[1], (i / 3) * (1 - l)), lerp(w[0], w[1], (i / 3) * (1 - l) + l)]
  for (const { f, ops, k: i } of walls) {
    const done = skin(stage, panel(f.w, f.h, ops, 0.0024), M.paint); f.g.add(done); const cuts = gym ? [] : f === frames.w ? MEDIA_BOXES : f === frames.bar ? BAR_BOXES : []
    if (cuts.length) { // from close up the electrical boxes need real holes to lie in, until a door, the tile or a cover plate is over them
      const cut = skin(stage, panel(f.w, f.h, [...ops, ...cuts.map(([x, y]): Opening => [x - 0.0285, y - 0.047, x + 0.0285, y + 0.047])], 0.0024), M.paint), after = skin(stage, done.geometry, M.paint), z = pic(f === frames.w ? 106 : 112); f.g.add(cut, after); stage.show(done, PAINTED, pic(102)); stage.show(cut, pic(102), z); stage.show(after, z)
    } else stage.show(done, PAINTED)
    if (f === frames.e) continue // behind every camera: only its block and its paint light the room
    const outer = f !== frames.bar && f !== frames.nib, wip = { coveredAt: outer ? BOARDED : f === frames.bar ? pic(99) : hide }
    // every wall is nailed up flat on the floor and raised with its plates; the bar wall starts a board's thickness back from the corner
    const raised = pic(f === frames.n ? 60 : f === frames.nib ? 63 : 61)
    if (f === frames.bar) { const g = new THREE.Group(); g.position.x = BACK; f.g.add(g); studs(stage, { g, w: f.w - BACK, h: JOIST - 0.003 }, { openings: ops.map(([a, b, c, d]) => [a - BACK, b, c - BACK, d] as Opening), in: [pic(62), pic(62) + 0.0005], notch: CROSS.map((x) => [x - 0.024, x + 0.024]), ...LUMBER, ...wip }); overPipes(k, g) }
    else studs(stage, { ...f, w: f === frames.nib ? f.w - 0.1 : f.w, h: JOIST - 0.003 }, { openings: ops, in: [raised, raised + 0.0005], ...LUMBER, ...wip })
    if (outer) { foam(k, f, ops, 57.5 + i * 0.7); fill(k, f, ops, sub(W.batts, i)) }
    const holes = f === frames.w && !gym ? BREAST : ops, up = drywallSheets(stage, { ...f, h: LOW }, { openings: holes, in: [T.board[0] + 0.016 + 0.004 * i, W.paint[0] - 0.006], coveredAt: PAINTED, bare: true })
    // tape, three coats, sanding, white primer, then the colour: the window wall and the fireplace wall first, the bar last
    const steps = f === frames.w ? [0, 1, 1, 1] : f === frames.n ? [0.42, 1, 0.46, 1] : f === frames.bar ? [-1, 1, 0, 0.55] : [-1, 1, 0, 1], sanded = { coat: 4 } as mudwork.Finish, primed = { ...sanded, prime: 1 }, end = f === frames.bar ? 0 : f.w // the end that runs out into the metal corner by the stairs
    mudwork.finish(stage, { g: f.g, w: f.w, h: LOW, ops: holes, rows: [[up.half, 0, f.w]], butts: up.butts, screws: up.screws, seed: i + 1 + (f === frames.s ? 4 : 0), corners: [[[0, LOW], [f.w, LOW]], ...[0, f.w].filter((x) => outer || x !== end).map((x): [V2, V2] => [[x, 0], [x, LOW]])], beads: outer ? [] : [[[end, 0], [end, LOW]]], dot: f === frames.s ? 0.008 : 0.0036 }, { paint: hex(M.paint) },
      [[pic(80), { tape: 1 }], [pic(81), { tape: 3 }], [pic(82), { coat: 2 }], [pic(83), { coat: 3 }], [pic(84), sanded], [pic(85), steps[0] < 0 ? sanded : { ...sanded, prime: steps[0] }], [pic(86), primed], [pic(87), { ...primed, paint: steps[2] }], [pic(88), { ...primed, paint: steps[3] }]], PAINTED, (z) => mudwork.flat(f.w, LOW, holes, z))
    sill(k, f, ops, f === frames.bar ? pic(61) : sub(W.frame, i)[0])
  }
  ceilings(k); stairs(k); roughIn(k, gym)
  // metal bead over the outside corner by the stairs, bare until the first coat of mud
  const nose = stage.mesh(merge([at(box(0.0012, LOW - 0.03, 0.03, { bevel: 0 }), ST.x1 + 0.0006, LOW / 2, MECH + 0.0145), at(box(0.03, LOW - 0.03, 0.0012, { bevel: 0 }), ST.x1 - 0.0145, LOW / 2, MECH - 0.0006)]), m.plain({ color: '#dcdcd8', rough: 0.55 })); nose.castShadow = false; stage.add(nose, on(78.5, 80))

  // Underlayment rolled out a strip or two ahead of the planks, seams taped
  const film = m.surface('underlay'), strips = 7, sw = (R[5] - R[2]) / strips, first = 89, last = 98
  for (let i = 0; i < strips; i++) {
    const z = R[2] + (i + 0.5) * sw, a = first + 0.6 + i * 1.12; const y = 0.0025 + i * 0.0002, lay = (o: THREE.Object3D, x: number, zz: number, up: number, from: number) => { o.position.set(x, y + up, zz); stage.group.add(o); stage.show(o, pic(from), 0.79) }; lay(fin.film(stage, R[3] - R[0], sw, film, POST_CUTS.map(([p, q, u, v]) => [p, q - z, u, v - z] as Opening)), 0, z, 0, a); if (i) lay(fin.seamTape(stage, R[3] - R[0] - 0.02, i), 0, z - sw / 2, 0.0006, a + 0.45)
    if (Math.abs(BEAM - z) < sw / 2) for (const x of POSTS) { const q = fin.seamTape(stage, 0.17, 9); q.rotation.y = Math.PI / 2; lay(q, x + 0.012, (z - sw / 2 + BEAM - 0.11) / 2, 0.0011, a) } // slit from the edge to the post, taped shut
    const roll = stage.mesh(cyl(0.085 - i * 0.004, 0.085 - i * 0.004, sw - 0.02, 28, 'x'), film); stage.group.add(roll); roll.position.set(3.2 - (i % 2) * 0.6, 0.085, z + sw * 0.5 + 0.12); roll.scale.setY(1); stage.show(roll, pic(a), pic(i < strips - 1 ? a + 1.12 : a))
  }
  // first course ends where the saw left it; no two neighbours end within a foot of each other
  const planks: fin.Plank[] = [], pw = 0.181, rows = Math.ceil((R[5] - R[2]) / pw), PL = 1.52, r = rng(31), tone = k.style === 'bar' ? ['#ffffff', '#e4d8cb', '#cfc0b0', '#f2e9df'] : ['#ffffff', '#f4ede4', '#ebe0d2', '#f9f4ed', '#efe3d3']; let off = 0.6
  for (let j = 0; j < rows; j++) { off = (off + 0.38 + r() * 0.76) % PL; let x = R[0] - off - 0.02; const z = R[2] + (j + 0.5) * pw; while (x < R[3]) { const a = Math.max(x, R[0]), b = Math.min(x + PL, R[3]), c = (a + b) / 2, t = pic(first + 2 + ((j + 2.6 * seg(c, R[0], R[3])) / (rows + 2.6)) * (last - first - 2)); if (b - a > 0.03) planks.push({ x0: a, x1: b, z, t, color: tone[Math.floor(r() * tone.length)] }); x += PL } }
  const wood = k.style === 'bar' ? m.surface('walnut', { rough: 0.85, color: '#d9cbbd' }) : m.surface('lvpOak', { rough: 0.92, color: '#f3f0ea', cA: '#c6aa85', cB: '#b0926e', cC: '#8a6f50' })
  fin.boards(stage, wood, planks, pw, FF - 0.004, POST_CUTS)
  layFloor(k, first, last, pw, planks); const gap = stage.mesh(merge(POSTS.map((x) => at(box(0.23, 0.0012, 0.23, { bevel: 0 }), x, 0.0006, BEAM))), m.plain({ color: '#1f1c1a', rough: 0.95 })); gap.castShadow = false; stage.add(gap, on(95, 101)) // the slab down in the cut round the plates

  // New window and slider, then trim
  const nw = new Parts().put(new Parts().from(windowUnit(stage, WIN, { cols: 3, rows: 2 })), [WIN[0], WIN[1], -0.13]).put(new Parts().from(slider(stage, m.plain({ color: '#f4f3ef', rough: 0.35 }), m.glass(), 0.13, 0.07)), [DOOR[0], 0, -0.13])
  stage.add(nw.group(stage), on(58), frames.n.g)
  for (const [x0, y0, x1, y1] of [WIN, DOOR]) { const q = gear.windowFilm(stage, x1 - x0, y1 - y0, Math.round(x0)); q.position.set(x0, y0, 0); frames.n.g.add(q); stage.show(q, pic(84), pic(89)) }
  const tr = (g: THREE.BufferGeometry, f: THREE.Group, i: number) => stage.add(stage.mesh(g, M.trim), { in: part(W.trim, i, 8, 0.4) }, f)
  const nj = new Parts().add(M.trim, jamb(WIN, 0.2), jamb(DOOR, 0.2)); stage.add(nj.group(stage), on(97), frames.n.g); stage.add(new Parts().add(M.pine, jamb(WIN, 0.2)).group(stage), on(82, 97), frames.n.g) // the wooden buck, until the white liner covers it
  tr(merge([casing(WIN), casing(DOOR)]), frames.n.g, 0); tr(trimRun(8.3, PROFILES.base, FF, [DOOR]), frames.n.g, 3)
  tr(merge([casing(mdoor), jamb(mdoor, 0.115)]), frames.bar.g, 1); const past: Opening = [0, 0, mdoor[2], mdoor[3]]; tr(trimRun(3.55, PROFILES.base, FF, gym ? [past] : [past, [1.18, 0, 3.55, 1]]), frames.bar.g, 5) // the short piece left of the door belongs to the run round the corner
  stage.add(stage.mesh(trimRun(7.6, PROFILES.base, FF, gym ? [] : [[-0.1, 0, 1.92, 1], [3.45, 0, 7.6, 1]]), M.trim), on(102), frames.w.g) // with the cabinets it runs between
  // east wall to the foot of the stairs, then the stair wall and round its end
  const run = (path: [number, number][]) => crownRun(path, FF, PROFILES.base.slice(1))
  stage.add(stage.mesh(merge([run([[R[3], R[2]], [R[3], R[5]], [ST.x0, R[5]]]), run([[ST.x0 - 0.06, ST.z], [ST.x1, ST.z], [ST.x1, MECH], [ST.x1 - mdoor[0] + 0.0755, MECH]])]), M.trim), { in: part(W.trim, 6, 8, 0.4) })
  // Door hung flush with the casing side: an eighth of an inch of air all round, stops behind it, three hinges, a knob on a rosette
  const dw = mdoor[2] - mdoor[0] - 0.032 - 0.006, dh = mdoor[3] - 0.016 - 0.003 - FF - 0.012, dr = new Parts().add(M.trim, at(F.panelDoor(dw, dh), 0, FF + 0.012, 0), ...[-0.003, dw + 0.003].map((x, k) => at(box(0.012, dh + 0.012, 0.03, { bevel: 0.001 }), x + (k ? -0.006 : 0.006), FF + 0.006 + dh / 2, -0.051)), at(box(dw, 0.012, 0.03, { bevel: 0.001 }), dw / 2, FF + 0.012 + dh - 0.003, -0.051))
  dr.add(M.brass, at(F.knob(), dw - 0.062, 0.94, 0), at(box(0.0022, 0.057, 0.025, { bevel: 0 }), dw + 0.0004, 0.94, -0.0175), at(box(0.003, 0.018, 0.012, { bevel: 0 }), dw + 0.0018, 0.94, -0.0175)); for (const y of [0.2, 1.0, 1.8]) dr.add(M.trim, at(cyl(0.0058, 0.0058, 0.089, 14, 'y', 0.001), -0.0016, y, 0.0045), at(cyl(0.0045, 0.002, 0.006, 12), -0.0016, y + 0.0475, 0.0045), at(cyl(0.002, 0.0045, 0.006, 12), -0.0016, y - 0.0475, 0.0045))
  place(dr, { in: part(W.trim, 2, 8, 0.4) }, [mdoor[0] + 0.019, 0, -0.002], 0, frames.bar.g)
  // caulk where casing and jamb meet, and the mudded bead under the paint of the outside corner: no light through either
  tr(merge([...[mdoor[0] - 0.0005, mdoor[2] + 0.0005].map((x) => at(box(0.007, mdoor[3], 0.0125, { bevel: 0.001 }), x, mdoor[3] / 2, -0.0025)), at(box(mdoor[2] - mdoor[0], 0.007, 0.0125, { bevel: 0.001 }), (mdoor[0] + mdoor[2]) / 2, mdoor[3] + 0.0005, -0.0025)]), frames.bar.g, 1)
  const bead = stage.mesh(at(box(0.022, LOW - 0.002, 0.022, { bevel: 0.0012 }), ST.x1 - 0.0092, LOW / 2, MECH + 0.0092), M.paint); stage.add(bead); stage.show(bead, PAINTED)
  const pl = new Parts(), sw1 = m.plain({ color: '#f7f5f0', rough: 0.35 }); for (const [x, y] of [[3.62, 0.38], [0.6, 0.38]]) pl.add(sw1, at(plate(), x, y, 0.003)); pl.add(sw1, at(plate('switch'), 4.98, 1.15, 0.003), at(plate('switch'), 4.905, 1.15, 0.003))
  stage.add(pl.group(stage), on(102), frames.n.g)

  // Cans: housings go up with the wiring, trims and lenses with the paint
  const spots = LIGHTS
  cans(k, spots)
  const ring = extrude(circle(0.092, 40), 0.006, { holes: [circle(0.072, 40)] }); ring.rotateX(Math.PI / 2)
  const lens = new THREE.CircleGeometry(0.073, 32); lens.rotateX(Math.PI / 2)
  stage.field(ring, m.plain({ color: '#f6f5f1', rough: 0.4 }), spots.map((p) => ({ p: [p[0], p[1] - 0.003, p[2]] as V3 })), { ...on(99), castShadow: false })
  const lm = stage.field(metricUV(lens), glow('#ffeedb', 14, { base: '#d8d5cd' }), spots.map((p) => ({ p: [p[0], p[1] - 0.004, p[2]] as V3 })), { ...on(99), castShadow: false }).material as LitMaterial
  stage.tween((p) => { lm.emissiveIntensity = 14 * lit(p) }); const shine = { power: 0, color: '#ffe3c6' }; stage.group.traverse((o) => { if ((o as THREE.Mesh).material === lm) o.userData.can = shine }); stage.tween((p) => { shine.power = 17 * lit(p) })

  // What every finished ceiling and wall has: supply registers in the duct soffit, a smoke alarm, switches, outlets with ground fault over the bar
  const grille = m.plain({ color: '#e4e1da', rough: 0.42 }), slot = m.plain({ color: '#1d1c1a', rough: 0.9 }), reg = new Parts()
  for (const x of [-2.75, 0.55]) { reg.add(grille, at(box(0.34, 0.006, 0.14, { bevel: 0.002 }), x, LOW - 0.0054, 0.42)); for (let i = 0; i < 6; i++) reg.add(slot, at(box(0.28, 0.0016, 0.007, { bevel: 0 }), x, LOW - 0.0088, 0.42 + (i - 2.5) * 0.017)) }
  reg.add(grille, at(lathe([[0, -0.041], [0.03, -0.041], [0.056, -0.036], [0.066, -0.02], [0.066, -0.0035]], 36), -1.25, HIGH, -1.7)).add(slot, at(cyl(0.0035, 0.0035, 0.002, 10), -1.21, HIGH - 0.0395, -1.7))
  stage.add(reg.group(stage), on(100))
  if (!gym) { const bp = new Parts().put(bench.outletCover(stage, { gfci: true }), [1.74, 1.13, 0.0093]).put(bench.outletCover(stage), [2.62, 1.13, 0.0093]); stage.add(bp.group(stage), on(112), frames.bar.g) } // the one next to the sink trips by itself and guards the second

  // Oak wraps on the steel: beam box and columns with a plain base and cap
  const wrap = new Parts(), bm = M.oak
  wrap.add(bm, at(box(8.3, 0.022, 0.26, { bevel: 0.002, grain: 'x' }), 0, LOW - 0.11, BEAM), at(box(8.3, 0.12, 0.02, { bevel: 0.002, grain: 'x' }), 0, LOW - 0.06, BEAM - 0.12), at(box(8.3, 0.12, 0.02, { bevel: 0.002, grain: 'x' }), 0, LOW - 0.06, BEAM + 0.12))
  stage.add(wrap.group(stage), on(100))
  const c = new Parts(), h = LOW - 0.12 - FF
  POSTS.forEach((x, i) => { for (const s of [-1, 1]) c.add(bm, at(box(0.2, h, 0.018, { bevel: 0.002, grain: 'y', uv: [i, s] }), x, FF + h / 2, BEAM + s * 0.091), at(box(0.018, h, 0.164, { bevel: 0.001, grain: 'y', uv: [s, i] }), x + s * 0.091, FF + h / 2, BEAM)); c.add(bm, at(box(0.224, 0.12, 0.224, { bevel: 0.003 }), x, FF + 0.06, BEAM)) })
  stage.add(c.group(stage), on(101))
}

/** Housings on their bar hangers between the rungs of the soffit; under the joists of the tray only flat plates, their driver boxes on the side of a joist. Cables come through the joists along the north wall and run down beside them. */
function cans({ m, stage, M }: Kit, spots: V3[]) {
  const jx = (i: number) => R[0] + 0.06 + i * 0.4064, ye = m.plain({ color: '#e3b92e', rough: 0.55 }), wh = m.plain({ color: '#e7e5dc', rough: 0.55 }), put = (o: THREE.Object3D, a: number) => { stage.group.add(o); stage.show(o, pic(a), HIDE) }, run = (pts: V3[], c: LitMaterial, r = 0.0048) => stage.mesh(tube(pts, r, { radial: 7, seg: Math.min(160, pts.length * 7), tension: 0.35 }), c), staple = (p: V3, up: boolean) => at(box(up ? 0.0022 : 0.004, up ? 0.012 : 0.0022, up ? 0.004 : 0.015, { bevel: 0 }), ...p)
  spots.forEach(([x, y, z], i) => {
    if (y > LOW + 0.1) { // tray: plate over two joists, box on the side of the nearer one
      const j = Math.floor((x - jx(0)) / 0.4064), c = (jx(j) + jx(j + 1)) / 2, west = x < c || x < -2, near = west ? j : j + 1, s = west ? 1 : -1, bx = jx(near) + s * 0.0425, g = new THREE.Group()
      g.add(stage.mesh(merge([at(below.flatPlate(0.444, 0.2, [x - c, 0, 0.078]), c, JOIST - 0.0003, z), at(box(0.045, 0.05, 0.105, { bevel: 0.002 }), bx, 2.545, z + 0.17), at(cyl(0.008, 0.008, 0.012, 12, 'z'), bx, 2.55, z + 0.112)]), M.zinc), run([[bx, 2.55, z + 0.1], [bx + s * 0.01, 2.535, z + 0.06], [x, 2.52, z + 0.03], [x, 2.505, z]], wh, 0.004)); put(g, 66 + i * 0.25); return
    }
    const west = x < -3.4, l = west ? (z < -3 ? [-3.419, -3.119] : z < -2 ? [-2.471, -1.899] : z < -1 ? [-1.251, -0.679] : [-0.281, 0.059]) : [-3.5, -3.1, -2.4, -2.0, -0.4, 0, 0.8, 1.2, 2.0, 2.4, 3.2, 3.7].filter((q) => Math.abs(q - x) < 0.32).map((q) => q + (q < x ? 0.019 : -0.019)), c = west ? z : x, w = l.length > 1 ? l : [c - 0.184, c + 0.184], back = west && z > -0.2, f = back ? -1 : 1
    const g = stage.mesh(below.canFrame(w[1] - w[0], f * ((w[0] + w[1]) / 2 - c)), M.zinc, [x, y + 0.004, z], [0, west ? (back ? Math.PI / 2 : -Math.PI / 2) : 0, 0]); put(g, 66 + i * 0.25)
  })
  // tray circuits: along the wall through bored holes, then down one joist each, stapled, with a loop left at every box
  const st: THREE.BufferGeometry[] = [], hole: FieldItem[] = [], zw = -3.8, yb = 2.6
  ;[[-2.55, 3], [0.05, 10], [2.65, 16]].forEach(([x], n) => {
    const j = Math.floor((x - jx(0)) / 0.4064), west = x < (jx(j) + jx(j + 1)) / 2 || x < -2, s = west ? 1 : -1, e = jx(west ? j : j + 1) + s * 0.0242, bx = e + s * 0.018, yc = n ? 2.58 : 2.549, a: V3[] = [[jx(0) - 0.05, yb + n * 0.012, zw + n * 0.012]]; for (let q = 1; jx(q) < e - 0.1; q++) { a.push([jx(q), yb + n * 0.012, zw + n * 0.012]); if (jx(q + 1) < e - 0.1) a.push([jx(q) + 0.2, yb - 0.016 + n * 0.009, zw + n * 0.014]) }
    a.push([e + s * 0.05, yb - 0.012, zw + 0.02], [e + s * 0.004, yc + 0.005, zw + 0.14]); for (let z = -3.36; z < -0.98; z += 0.46) { if (Math.abs(z + 2.52) < 0.24) { a.push([e + s * 0.002, yc - 0.003, -2.72], [e + s * 0.03, 2.522, -2.56], [bx, 2.51, -2.44], [bx, 2.545, -2.37], [e + s * 0.03, 2.6, -2.3], [e, yc + 0.002, -2.16]); st.push(staple([e + s * 0.003, yc - 0.003, -2.72], true), staple([e + s * 0.003, yc + 0.002, -2.16], true)); z = -2.0; continue } a.push([e, yc - 0.005 * (n % 2), z], [e + s * 0.003, yc - 0.006, z + 0.23]); st.push(staple([e + s * 0.003, yc, z], true)) }
    a.push([e, yc - 0.004, -0.92], [e + s * 0.03, 2.52, -0.75], [bx, 2.508, -0.62], [bx, 2.545, -0.53]); put(run(a, n === 1 ? wh : ye), 67 + n * 0.4)
  })
  for (let q = 1; jx(q) < 2.4; q++) hole.push({ p: [jx(q), yb + 0.008, zw + 0.012] }); const bored = stage.field(merge([-1, 1].map((q) => at(cyl(0.0165, 0.0165, 0.0006, 18, 'x'), q * 0.0193, 0, 0))), m.plain({ color: '#2a1d12', rough: 1 }), hole, { castShadow: false }); stage.show(bored, pic(67), HIDE)
  // soffit circuits: on the side of the ladder framing, a loop dropping to each junction box
  const feed = (pts: V3[], drops: [V3, V3][], c: LitMaterial, a: number) => { const g = new THREE.Group(); g.add(run(pts, c), ...drops.map(([p, q]) => run(below.spare(p, q, 0.05), c))); put(g, a) }
  const bar: V3[] = []; for (let x = -3.62; x < 3.7; x += 0.3) { bar.push([x, 2.476 - (bar.length % 2) * 0.007, 1.3625]); if (bar.length % 2) st.push(staple([x, 2.476, 1.359], true)) } feed(bar, spots.filter((q) => q[2] > 1).map(([x, y, z]) => [[x + 0.1, 2.474, 1.3625], [x + 0.13, y + 0.085, z - 0.055]]), ye, 67.6)
  const lad: V3[] = []; for (let z = -3.4; z < -0.02; z += 0.3) { lad.push([-3.6765, 2.476 - (lad.length % 2) * 0.007, z]); if (lad.length % 2) st.push(at(box(0.0022, 0.012, 0.004, { bevel: 0 }), -3.6795, 2.476, z)) } feed(lad, spots.filter((q) => q[0] < -3.8).map(([x, y, z]) => { const e = z > -0.2 ? -0.13 : 0.13; return [[-3.6765, 2.474, z + e], [x + 0.055, y + 0.07, z + e]] }), wh, 67.8)
  put(stage.mesh(merge(st), M.steel), 68)
}

type Fr = { g: THREE.Group; w: number; h: number }
/** Studs off the pile: from nearly white to honey, a few a hair out of plumb */
const TONES = ['#ffffff', '#efe0c6', '#e2cca8', '#f7ecd8', '#e8d5b4', '#dcc4a0', '#f3e4ca'], LUMBER = { tones: TONES, natural: true }
/** How far the framing of the bar wall stays behind its outside corner */
const BACK = 0.0135
/** Electrical boxes that stay in view until the end: x and y on the fireplace wall (inside the low cabinets) and on the wall of the bar, each nailed to the side of its stud */
const MEDIA_BOXES: V2[] = [[4.132, 0.485], [6.8788, 0.485]], BAR_BOXES: V2[] = [[1.74, 1.13], [2.62, 1.13], [1.3007, 0.45]]
/** Where the framed chimney breast stands against the west wall: no board behind it */
const BREAST: Opening[] = [[4.47, 0, 6.43, LOW]]
/** R-13 batts cut to every bay: full height, under the window and over the headers */
function fill({ m, stage }: Kit, f: Fr, ops: Opening[], when: Win) {
  const tw = 0.038, top = JOIST - 0.08, it: FieldItem[] = [], q: number[] = [f.w - tw / 2]; for (let x = tw / 2; x < f.w - tw / 2; x += 0.4064) q.push(x)
  const bays = (xs: number[], a: number, b: number, y0: number, y1: number) => { const l = xs.filter((x) => x > a - 0.03 && x < b + 0.03).sort((p, r) => p - r); for (let i = 1; i < l.length; i++) { const w = l[i] - l[i - 1] - tw; if (w > 0.05 && y1 - y0 > 0.1) { const c = (l[i] + l[i - 1]) / 2, t = lerp(when[0], when[1], c / f.w); it.push({ p: [c, (y0 + y1) / 2, -0.0575], s: [w + 0.002, (y1 - y0) / 1.2, 1], in: [t, t] }) } } }
  let x = tw / 2; for (const o of [...ops].sort((a, b) => a[0] - b[0])) { bays([...q.filter((v) => !ops.some((p) => v > p[0] - tw && v < p[2] + tw)), o[0] - tw / 2, x], x, o[0] - tw / 2, tw, top); const c = [...q, o[0] - tw / 2, o[2] + tw / 2]; bays(c, o[0] - tw / 2, o[2] + tw / 2, o[3] + 0.14, top); if (o[1] > 0.2) bays(c, o[0] - tw / 2, o[2] + tw / 2, tw, o[1] - tw); x = o[2] + tw / 2 } bays([...q, x], x, f.w, tw, top)
  // cut in two above and below every block, so the wood stays in sight in each bay
  const wood: V2[] = [...blocking(f, ops).map((b): V2 => [b.p[0], b.p[1]]), ...(f.w > 8 && ops.length ? [[0.019 + 1.5 * 0.4064, 0.3125] as V2] : [])], by = new Map<number, [number, number, number, number][]>()
  for (const b of it) { const [c, y] = b.p, [w, h] = b.s as V3, i = Math.ceil((b.in as Win)[0] * 126 - 1e-6), l = by.get(i) ?? [], cuts = wood.filter(([x, v]) => Math.abs(x - c) < 0.12 && Math.abs(v - y) < h * 0.6).map((q) => q[1]).sort((p, r) => p - r); let y0 = y - h * 0.6; for (const v of cuts) { l.push([c, y0, v - 0.019, w]); y0 = v + 0.019 } l.push([c, y0, y + h * 0.6, w]); by.set(i, l) }
  for (const [i, l] of by) { const o = stage.mesh(job.battFill(l, -0.0127, i + Math.round(f.w)), WOOL(m)); f.g.add(o); stage.show(o, pic(i), BOARDED) }
}
/** Half-inch rigid foam glued to the block, seams taped, so the studs never touch the masonry */
function foam({ m, stage }: Kit, f: Fr, ops: Opening[], a: number) {
  const face = m.surface('drywall', { color: '#97b2c0', normal: 0.12, rough: 0.8 }), tape = m.plain({ color: '#e6e8e7', rough: 0.3 }), it: FieldItem[] = [], tp: FieldItem[] = [], pr: FieldItem[] = [], sw = 1.2192, n = Math.ceil(f.w / sw), out: Win = [BOARDED, BOARDED]
  for (let i = 0; i < n; i++) {
    const t = pic(a + (1.6 * i) / n), x1 = Math.min(f.w, (i + 1) * sw); for (const [p, q, c, d] of cut([i * sw, 0.01, x1 - 0.004, JOIST - 0.01], ops)) it.push({ p: [(p + c) / 2, (q + d) / 2, -0.1085], s: [c - p, d - q, 1], in: [t, t], out, color: ['#ffffff', '#f5f8f9', '#fbfbf8'][i % 3] }); if (i) for (const [p, q, c, d] of cut([i * sw - 0.033, 0.01, i * sw + 0.031, JOIST - 0.01], ops)) tp.push({ p: [(p + c) / 2, (q + d) / 2, -0.1019], s: [c - p, d - q, 1], in: [t + 0.004, t + 0.004], out })
    // the maker's name every two feet, in rows that skip
    for (let v = 0; v < 4; v++) for (let u = 0; u < 2; u++) { const X = i * sw + 0.09 + u * 0.61 + (v % 2) * 0.12, Y = 0.3 + v * 0.61; if (X + 0.44 < x1 - 0.04 && !ops.some((q) => X + 0.46 > q[0] && X < q[2] && Y + 0.08 > q[1] && Y < q[3])) pr.push({ p: [X, Y, -0.1017], in: [t, t], out }) }
  }
  stage.field(below.letters('RIGID FOAM R-2.5', 0.0055), m.plain({ color: '#7d9cb0', rough: 0.7 }), pr, { castShadow: false }, f.g)
  stage.field(box(1, 1, 0.0125, { bevel: 0 }), face, it, { uvJitter: [1, 1] }, f.g); stage.field(box(1, 1, 0.0004, { bevel: 0 }), tape, tp, { castShadow: false }, f.g)
}
/** Pressure-treated bottom plate on a foam gasket, and blocks between the studs that stop fire */
function sill({ m, stage, frames }: Kit, f: Fr, ops: Opening[], a: number) {
  const pt = m.surface('pine', { color: '#a9ad84' }), gasket = m.plain({ color: '#8fa3b5', rough: 0.8 }), it: FieldItem[] = [], doors = ops.filter((q) => q[1] < 0.02).sort((p, q) => p[0] - q[0]); let x = f === frames.bar ? BACK : 0; if (f === frames.w) doors.push([STACK - 0.06, 0, STACK + 0.06, 0]) // sawn out for the drain stack
  const end = f === frames.nib ? f.w - 0.1 : f.w; for (const q of [...doors, [end, 0, end, 0] as Opening]) { if (q[0] - x > 0.05) it.push({ p: [(x + q[0]) / 2, 0, -0.0577], s: [q[0] - x + 0.002, 1, 1] }); x = q[2] }
  const g = new THREE.Group(); f.g.add(g); stage.field(at(box(1, 0.0385, 0.0905, { bevel: 0, grain: 'x' }), 0, 0.0195, 0), pt, it, { uvJitter: [2.4, 0.6] }, g); stage.field(at(box(1, 0.005, 0.099, { bevel: 0 }), 0, 0.0026, 0), gasket, it, {}, g); stage.show(g, a, BOARDED)
  if (f === frames.nib) return
  const fb = blocking(f, ops), hand = rng(Math.round(f.w * 100) + 1)
  stage.field(box(1, 0.038, 0.0888, { bevel: 0, grain: 'x' }), m.surface('pine'), fb, { uvJitter: [2.4, 0.6], out: [BOARDED, BOARDED] }, f.g)
  // the mill's stamp on the broad side of some studs, where the camera comes past them
  const flip = f === frames.bar ? -1 : 1, B = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, flip), new THREE.Vector3(flip, 0, 0)), st: FieldItem[] = [], stood = pic(f === frames.bar ? 62 : f === frames.n ? 60 : 61)
  for (let x = 0.019; x < f.w; x += 0.4064) { if (hand() < 0.45 || Math.floor(Math.abs(x * 53)) % 4 === 0 || ops.some((q) => x > q[0] - 0.05 && x < q[2] + 0.05)) continue; st.push({ p: [x + (f === frames.bar ? BACK : 0) + flip * 0.0197, (hand() < 0.5 ? 0.5 : 1.42) + 0.3 * hand(), -0.0577 - flip * 0.019] }) }
  stage.field(below.letters(f === frames.bar ? 'KD-HT  S-P-F  NO.2' : 'KD-HT  SPF 2', 0.0034).applyMatrix4(B), m.plain({ color: '#6b6268', rough: 0.85 }), st, { in: [stood, stood], out: [BOARDED, BOARDED], castShadow: false }, f.g)
}
/** The blocks between the studs of a wall, two rows out of line so each can be nailed through its stud */
function blocking(f: Fr, ops: Opening[]): FieldItem[] {
  const hand = rng(Math.round(f.w * 100)), fb: FieldItem[] = []; for (let i = 0; i < Math.floor(f.w / 0.4064); i++) { const c = (i + 0.5) * 0.4064 + 0.019, y = 1.262 + (i % 2 ? -0.038 : 0.038) + 0.022 * (hand() - 0.5); if (ops.some((q) => c > q[0] - 0.22 && c < q[2] + 0.22 && y > q[1] - 0.1)) continue; const t = pic(65 + 1.2 * (i / 20)); fb.push({ p: [c, y, -0.0575 + 0.004 * (hand() - 0.5)], s: [0.366, 1, 1], r: [0, 0, 0.012 * (hand() - 0.5)], color: TONES[Math.floor(hand() * 7)], in: [t, t] }) }
  return fb
}
/** Where the two water lines cross the bar wall, in metres along its studs, and the drain stack along the west wall */
const CROSS = [1.93, 2.11].map((x) => x + ST.x1 - BACK), STACK = R[5] + 3.67
/** Wool of the batts */
const WOOL = (m: Kit['m']) => m.surface('fiberglass', { cA: '#f0c0c4', cB: '#dd9fa8', scale: 0.6 })
/** The lines were there first: the lower plate is notched round them and a steel tie nailed across the gap, so the plate still holds together */
function overPipes({ m, stage }: Kit, g: THREE.Group) {
  const mid = (CROSS[0] + CROSS[1]) / 2, tie = stage.mesh(merge([at(box(0.42, 0.0345, 0.0016, { bevel: 0.0005 }), mid, JOIST - 0.0225, -0.0118), ...[-0.19, -0.165, -0.14, -0.05, -0.02, 0.02, 0.05, 0.14, 0.165, 0.19].map((x, i) => at(cyl(0.0042, 0.0042, 0.0016, 10, 'z'), mid + x, JOIST - 0.0225 + (i % 2 ? 0.0085 : -0.0085), -0.0103))]), m.surface('galvanized', { color: '#dfe1e2' })); g.add(tie); stage.show(tie, pic(62), HIDE)
}
/** Board screwed up under the joists: long sheets with staggered ends, three coats of mud, then rolled with paint. `r`: x0, y, z0, x1, z1. */
function overhead({ m, stage, M }: Kit, [x0, y, z0, x1, z1]: [number, number, number, number, number], holes: Opening[], a: number, b: number, edges: Pick<mudwork.Board, 'corners' | 'beads'>) {
  const g = new THREE.Group(); g.position.set(x0, y, z0); g.rotation.x = Math.PI / 2; stage.group.add(g)
  const f = { g, w: x1 - x0, h: z1 - z0 }, S = 1.2192, L = 3.6576, rows = Math.ceil(f.h / S - 0.05), it: FieldItem[] = [], seams: number[] = [], butts: [number, number, number][] = [], screws: V2[] = [], bare = m.surface('drywall', { color: '#cbc8bf' }), end: Win = [pic(99), pic(99)], all: Opening[] = [], when: number[] = [], round = LIGHTS.filter((q) => q[1] === y).map((q): [number, number, number] => [q[0] - x0, q[2] - z0, 0.072]), cells = round.map(([u, v]): Opening => [u - mudwork.CELL, v - mudwork.CELL, u + mudwork.CELL, v + mudwork.CELL])
  for (let j = 0; j < rows; j++) { const p = j * S, q = Math.min(f.h, p + S); if (j) seams.push(p); for (let x = j % 2 ? -L / 2 : 0; x < f.w; x += L) { const l = Math.max(0, x), c = Math.min(f.w, x + L); if (x > 0) butts.push([x, p, q]); all.push([l, p, c, q]) } }
  all.forEach((o, i) => { const t = pic(a + ((b - a) * i) / all.length); when.push(t); for (const [p, q, c, d] of cut([o[0] + 0.001, o[1] + 0.001, o[2] - 0.001, o[3] - 0.001], [...holes, ...cells])) it.push({ p: [(p + c) / 2, (q + d) / 2, -0.0066], s: [c - p, d - q, 1], in: [t, t] }) })
  const hand = rng(Math.round(x1 * 10) + 3); for (let x = 0.06; x < f.w; x += 0.4064) for (let v = 0.06; v < f.h; v += 0.305) if (![...holes, ...cells].some((o) => x > o[0] - 0.02 && x < o[2] + 0.02 && v > o[1] - 0.02 && v < o[3] + 0.02)) screws.push([x + (hand() - 0.5) * 0.018, v + (hand() - 0.5) * 0.055])
  stage.field(box(1, 1, 0.0127, { bevel: 0 }), bare, it, { out: end, uvJitter: [1, 1] }, g)
  stage.field(cyl(0.0042, 0.0042, 0.0009, 10, 'z'), m.plain({ color: '#2d2c2b', rough: 0.6, metal: 0.4 }), screws.map(([x, v]) => { const t = when[Math.max(0, all.findIndex((o) => x > o[0] && x < o[2] && v > o[1] && v < o[3]))]; return { p: [x, v, 0.0002] as V3, in: [t, t] as Win } }), { out: end, castShadow: false }, g) // every sheet is screwed off before the next goes up
  round.forEach(([u, v, q], i) => mudwork.lightHole(stage, g, [u, v], q, { seed: i + Math.round(y * 10), t: when[Math.max(0, all.findIndex((o) => u > o[0] && u < o[2] && v > o[1] && v < o[3]))], until: pic(99), joist: y > LOW, bare }))
  // tape and mud, a day ahead of the walls; then primer, and a flat white of its own before the walls get their colour
  const sanded = { coat: 4 } as mudwork.Finish, primed = { ...sanded, prime: 1 }; mudwork.finish(stage, { ...f, ops: holes, rows: seams.map((v) => [v, 0, f.w]), butts, screws, ...edges, seed: Math.round(y * 10), dot: 0.0045 }, { paint: hex(M.ceiling) }, [[pic(79), { tape: 2 }], [pic(80), { tape: 3 }], [pic(81), { coat: 2 }], [pic(82), { coat: 3 }], [pic(83), sanded], [pic(85), { ...sanded, prime: y > LOW ? 0.72 : 1 }], [pic(86), primed], [pic(87), { ...primed, paint: 1 }]], pic(99), (z) => mudwork.flat(f.w, f.h, holes.map(([p, q, c, d]): Opening => [p + 0.004, q + 0.004, c - 0.004, d - 0.004]), z, round)) // laps the edge of the tray, so that no daylight shows in the corner
}
/** Boxes, cable, nail plates, and the bar's pipes; the board is cut out round every box until the plates go on. Every box is nailed to the side of a stud, and its cable runs up that same stud. */
function roughIn({ m, stage, frames }: Kit, gym: boolean) {
  const z = -0.055, blue = m.plain({ color: '#2b62b8', rough: 0.55 }), zinc = m.surface('galvanized'), up = JOIST - 0.02, hide = HIDE, { n, w, bar } = frames, put = (o: THREE.Object3D, f: Fr, a: number, b = hide) => { f.g.add(o); stage.show(o, pic(a), b < 1 ? b : pic(b)) }
  /** Middle of stud i, and of a box on its right (1) or left (-1) side */
  const stud = (i: number) => 0.019 + i * 0.4064, by = (x: number, side: 1 | -1) => x + side * 0.049
  const shell = merge([at(box(0.058, 0.095, 0.004), 0, 0, -0.035), ...[-1, 1].map((q) => at(box(0.004, 0.095, 0.07), q * 0.027, 0, 0)), ...[-1, 1].map((q) => at(box(0.058, 0.004, 0.07), 0, q * 0.046, 0))])
  const open = [[box(0.05, 0.088, 0.0005, { bevel: 0 }), m.plain({ color: '#0f1720', rough: 0.9 })], [merge([-1, 1].flatMap((q) => [at(box(0.004, 0.096, 0.003), q * 0.027, 0, 0.0008), at(box(0.058, 0.004, 0.003), 0, q * 0.046, 0.0008)])), blue], [merge([tube([[-0.012, 0.03, 0.002], [-0.014, 0, 0.014], [0.004, -0.02, 0.012], [0.012, 0.004, 0.006]], 0.0017, { radial: 6 }), tube([[0.01, 0.032, 0.002], [0.014, 0.006, 0.012], [-0.006, -0.028, 0.01]], 0.0017, { radial: 6 })]), m.plain({ color: '#e9e7e0', rough: 0.5 })]] as [THREE.BufferGeometry, LitMaterial][]
  /** `d`: how far in front of the wall its face lies */
  const boxes = (f: Fr, l: V2[], a: number, plates: number, d = 0, from = a + l.length * 0.4) => { stage.field(shell, blue, l.map(([x, y], i) => ({ p: [x, y, d - 0.03] as V3, in: on(a + i * 0.4).in })), { out: d ? on(0, plates).out : [hide, hide] }, f.g); for (const [g, mat] of open) stage.field(g, mat, l.map(([x, y]) => ({ p: [x, y, d + 0.0028] as V3 })), { ...on(from, plates), castShadow: false }, f.g) }
  // Seen from close up they are deep, each wired in its own way. `squash`: less depth where the board behind is not cut yet
  const deep = (f: Fr, [x, y]: V2, d: number, a: number, b: number, seed: number, nut = '', squash = 1) => { const o = close.deviceBox(stage, 1, seed, seed % 2 ? 1 : -1, false, nut); o.position.set(x, y, d); o.scale.z = squash; f.g.add(o); stage.show(o, pic(a), pic(b)) }
  // Up from the box and along the side of the stud, stapled close to the box and then every few feet; along the wall through drilled holes at knee height
  const drop = (f: Fr, x: number, y: number, side: 1 | -1, a: number, color?: string) => { const c = by(x, side), e = x + side * 0.0245, h = z + 0.024; put(demo.cable(stage, [[[c, y + 0.045, z + 0.014], [c - side * 0.008, y + 0.1, z + 0.018], [e, y + 0.19, h], [e, y + 0.4, h], [e, 1.5, h], [e, up - 0.3, h], [e, up, z]]], { color, staples: [y + 0.22, 1.05, 1.75, up - 0.16].filter((v) => v > y + 0.2).map((v) => [e, v, h] as V3) }), f, a) }
  const along = (f: Fr, xa: number, xb: number, y0: number, y: number, a: number) => { const p: V3[] = [[xa, y0 + 0.045, z + 0.014], [xa + 0.012, y - 0.03, z + 0.008], [xa + 0.07, y, z]], c = Math.round((xb - xa) / 0.2); for (let i = 1; i < c; i++) p.push([xa + 0.07 + ((xb - xa - 0.14) * i) / c, y + (i % 2 ? -0.012 : 0.008), z]); p.push([xb - 0.07, y, z], [xb - 0.012, y - 0.03, z + 0.008], [xb, y0 + 0.045, z + 0.014]); put(demo.cable(stage, [p]), f, a) }
  const plates = (f: Fr, x0: number, x1: number, y: number, a: number, shift = 0) => { const l: FieldItem[] = []; for (let x = 0.019 + shift; x < f.w; x += 0.4064) if (x > x0 && x < x1) l.push({ p: [x, y, -0.0119], in: on(a).in }); stage.field(box(0.038, 0.13, 0.0016, { bevel: 0 }), zinc, l, { out: [hide, hide] }, f.g) }
  // Window wall: the cover plates of the finished room decide; the box at the west end sits on a block between two studs
  boxes(n, [[0.6, 0.38], [by(stud(9), -1), 0.38], [4.905, 1.15], [4.98, 1.15]], 66, 102); stage.field(box(0.3676, 0.038, 0.0888, { bevel: 0, grain: 'x' }), m.surface('pine'), [{ p: [(stud(1) + stud(2)) / 2, 0.3125, -0.0575] }], { ...on(65.6), out: [BOARDED, BOARDED] }, n.g)
  along(n, 0.6, by(stud(9), -1), 0.38, 0.56, 67.4); drop(n, stud(9), 0.38, -1, 68, '#e7e5dc'); put(demo.cable(stage, [[[4.905, 1.2, z + 0.014], [4.925, 1.34, z], [4.925, up, z]], [[4.98, 1.2, z + 0.014], [4.96, 1.34, z + 0.01], [4.94, up, z + 0.01]]]), n, 67.4); plates(n, 0.6, 3.6, 0.56, 69.4)
  // Fireplace wall: outlets either side, and a box high on the front of the chimney framing for the television
  const L = stud(10), Q = stud(17), hy = 0.485; boxes(w, [[by(L, 1), hy], [by(Q, -1), hy]], 66.4, 102); drop(w, L, hy, 1, 68.3, '#e7e5dc'); along(w, by(L, 1), by(Q, -1), hy, 0.66, 67.7); plates(w, 4.1, 7.0, 0.66, 69.4)
  // high enough to clear the shelf of the cabinets that come in front of them: their backs are cut out round the boxes
  if (!gym) MEDIA_BOXES.forEach((q, i) => deep(w, q, 0.0027, 102, 106, 3 + i, i ? '' : '#d9b023'))
  if (!gym) { const x = 5.261, e = x + 0.0245; boxes(w, [[by(x, 1), 1.38]], 67, 102, 0.27); deep(w, [by(x, 1), 1.38], 0.3003, 102, 103, 8, '#c8452e', 0.36); deep(w, [by(x, 1), 1.38], 0.3003, 103, 111, 8, '#c8452e'); put(demo.cable(stage, [[[by(x, 1), 1.425, 0.23], [e + 0.012, 1.5, 0.228], [e, 1.6, 0.225], [e, 1.9, 0.225], [e, 2.1, 0.21], [e, 2.17, 0.1], [e, 2.32, -0.03], [e, up, z]]], { color: '#e7e5dc', staples: [[e, 1.62, 0.225], [e, 2.0, 0.22]] }), w, 68.6) }
  const A = BACK + stud(3), B = BACK + stud(8); boxes(bar, gym ? [[by(A, 1), 0.45], [by(B, -1), 0.45]] : [[by(A, 1), 0.45]], 67, 102); drop(bar, A, 0.45, 1, 68.6)
  if (gym) { along(bar, by(A, 1), by(B, -1), 0.45, 0.62, 68.2); plates(bar, 1.3, 3.2, 0.62, 69.4, BACK) }
  else { // low one for the wine cooler; two for the counter, set above it on blocks from the start, where the tile will be cut round them
    boxes(bar, [[1.74, 1.13], [2.62, 1.13]], 67, 102); stage.field(box(0.3676, 0.038, 0.0888, { bevel: 0, grain: 'x' }), m.surface('pine'), [4, 6].map((i) => ({ p: [BACK + stud(i) + 0.2032, 1.0625, -0.0575] as V3 })), { ...on(65.6), out: [BOARDED, BOARDED] }, bar.g)
    const a = by(A, 1); put(demo.cable(stage, [[[a + 0.012, 0.495, z + 0.014], [a + 0.02, 0.6, z + 0.01], [a - 0.02, 0.8, z + 0.02], [A + 0.0245, 1.0, z + 0.024], [A + 0.0245, 1.2, z + 0.024], [A + 0.05, 1.3, z + 0.01], [A + 0.12, 1.33, z], [1.5, 1.34, z], [1.66, 1.325, z], [1.72, 1.27, z + 0.006], [1.73, 1.175, z + 0.014]]], { staples: [[A + 0.0245, 1.02, z + 0.024]] }), bar, 68.2); along(bar, 1.752, 2.62, 1.13, 1.34, 68.4); plates(bar, 1.3, 2.6, 1.34, 69.4, BACK)
  }
  if (gym) return
  // brought out flush with the tile, which is cut round the two over the counter; on the last day the outlets are in, their plates are not
  BAR_BOXES.forEach((q, i) => { const n = ['#d9b023', '#c8452e', ''][i]; if (i < 2) { deep(bar, q, 0.0027, 102, 107, 11 + i, n); deep(bar, q, 0.0092, 107, 112, 11 + i, n) } else deep(bar, q, 0.0027, 102, 112, 14, n); const o = bench.outletCover(stage, { gfci: !i, bare: true }).group(stage); o.position.set(q[0], q[1], i < 2 ? 0.0094 : 0.0029); bar.g.add(o); stage.show(o, pic(111), pic(112)) })
  put(demo.drain(stage, [[[2.22, 0.34, z], [2.22, up, z]], [[2.22, 0.46, z], [2.22, 0.46, 0.07]]], { r: 0.03, joints: [[2.22, 0.46, z], [2.22, 1.5, z]] }), bar, 67, 103)
  ;[2.11, 2.33].forEach((x, i) => { const top: V3[] = [[x, up - 0.03, -1.35], [x, up - 0.03, z], [x, 0.54, z], [x, 0.54, 0.012]]; put(stage.mesh(merge([pipe([[x, up - 0.03, 1.36 - i * 0.06], ...top.slice(1)], 0.0085, 0.06, 14), ...[0.9, 1.7].map((y) => at(box(0.03, 0.012, 0.022, { bevel: 0.002 }), x, y, z - 0.006))]), m.plain({ color: i ? '#2a63b5' : '#c23a2c', rough: 0.4 })), bar, 67.5 + i * 0.5, 74); put(stage.mesh(merge([pipe([[x, 0.54, z], [x, 0.54, 0.012]], 0.0085, 0.02, 14)]), m.plain({ color: i ? '#2a63b5' : '#c23a2c', rough: 0.4 })), bar, 74, 103); const v = demo.stopValve(stage); v.position.set(x, 0.54, -0.002); put(v, bar, 69, 103) })
}
/** What lies about while the planks go down: wedges at the walls, tapping block, bar and mallet, cartons getting fewer */
function layFloor({ m, stage }: Kit, first: number, last: number, pw: number, laid: fin.Plank[]) {
  const w: FieldItem[] = [], n = (R[5] - R[2]) / pw, at0 = (z: number) => pic(first + 2 + ((z - R[2]) / pw / n) * (last - first - 2)); for (let x = -3.9; x < 4; x += 0.6) w.push({ p: [x, 0.016, R[2] + 0.007], r: [0, 0, 0], in: on(first + 2.2).in }); for (let z = R[2] + 0.3; z < R[5]; z += 0.55) w.push({ p: [R[0] + 0.007, 0.016, z], r: [0, Math.PI / 2, 0], in: [at0(z), at0(z)] })
  stage.field(box(0.045, 0.03, 0.013, { bevel: 0.001 }), m.plain({ color: '#d8a01d', rough: 0.5 }), w, { out: on(0, 98.6).out })
  const show = (o: THREE.Object3D, pos: V3, rot: V3, a: number, b: number) => { o.position.set(...pos); o.rotation.set(...rot); stage.group.add(o); stage.show(o, pic(a), pic(b)) }
  const pack = (c: number) => gear.cartons(stage, c, { open: c < 15 }); for (const [c, a, b] of [[15, 88.6, 91], [12, 91, 93], [8, 93, 95], [4, 95, 96.5]] as const) show(pack(c), [0.4, 0, 1.9], [0, 0.06, 0], a, b)
  // What the layer has in hand moves along with the row: the block against the open edge, the mallet dropped behind it, the next boards set down flat within reach
  const oak = m.surface('lvpOak', { rough: 0.92, color: '#f3f0ea', cA: '#c6aa85', cB: '#b0926e', cC: '#8a6f50' }), edge = (x0: number, x1: number, i: number) => Math.max(R[2], ...laid.filter((q) => q.t <= i / 126 && q.x0 < x1 && q.x1 > x0).map((q) => q.z + pw / 2)), WAIT: [number, number, number, number][][] = [[[0, 0, 0, 0.012], [0.42, 0, 0.23, -0.02], [0.1, 1, 0.03, 0.03]], [[0, 0, 0, -0.01], [0.05, 1, 0.012, 0.014], [-0.35, 0, 0.26, 0.05]], [[0, 0, 0, 0.02], [0.5, 0, 0.21, 0.006]]]
  for (let i = first + 2; i < last - 1; i++) {
    const bx = -0.4 + (i % 3) * 0.7, bz = edge(bx - 0.17, bx + 0.17, i); show(fin.tapBlock(stage), [bx, 0.0035, bz + 0.053 + 0.012 * (i % 2)], [0, 0.03 - 0.05 * (i % 2), 0], i, i + 1); show(fin.mallet(stage), [bx + (i % 2 ? 0.3 : -0.12), 0.0035, bz + 0.26], [0, i % 2 ? 0.5 : -0.35, 0], i, i + 1)
    let sx = -1.7 + 0.5 * (i % 2); const far = (x: number) => edge(x - 1.2, x + 1.2, i) + 0.36; if (POSTS.some((x) => Math.abs(x - sx) < 1.35 && Math.abs(far(sx) + 0.12 - BEAM) < 0.4)) sx = -2.95; show(fin.looseBoards(stage, oak, WAIT[i % 3], pw, i), [sx, 0.0035, far(sx)], [0, 0, 0], i, i + 1)
  }
  show(job.toolBag(stage), [2.1, 0, 1.3], [0, 0.7, 0], first, 96); show(fin.pullBar(stage), [1.25, 0.0035, 0.9], [0, 0.8, 0], first + 2, 95)
}

/** Soffits, tray with a light cove, and the ceiling board and paint. */
function ceilings(k: Kit) {
  const { m, stage, M, led, style } = k
  const { x0, x1, z0, z1 } = TRAY, hide = HIDE
  const hole: Opening = [x0 - R[0], z0 - R[2], x1 - R[0], z1 - R[2]], well: Opening = [WELL[0], WELL[1], WELL[2], WELL[3] - 0.012]
  // Ladder framing for the dropped ring and the duct soffit
  const fr: FieldItem[] = [], w = 0.038, add = (a: V3, l: number, ax: 'x' | 'y' | 'z', i: number) => fr.push({ p: a, s: [l, 1, 1], r: ax === 'x' ? [0, 0, 0] : ax === 'z' ? [0, Math.PI / 2, 0] : [0, 0, Math.PI / 2], color: TONES[(i * 3) % 7] })
  let i = 0; const lo = LOW + T0, hi = JOIST - w / 2
  for (const [z, l, c] of [[z0 - w, 8.2, 0], [z1 + w, 8.2, 0], [1.4, 8.2, 0], [2.817, 4.6, 1.8], [-3.74, 8.2, 0]]) { add([c, lo + w / 2, z], l, 'x', i++); if (z !== 2.817) add([c, hi - 0.002, z], l, 'x', i++) }
  for (const x of [x0 - w, x1 + w]) { add([x, lo + w / 2, (z0 + z1) / 2], z1 - z0, 'z', i++); add([x, hi - 0.002, (z0 + z1) / 2], z1 - z0, 'z', i++) }
  for (let x = -4.0; x < 4.1; x += 0.61) { for (const z of [z0 - w, z1 + w, 1.4]) add([x, (lo + hi) / 2, z], hi - lo - w, 'y', i++); add([x, lo + w / 2, -3.57], 0.3, 'z', i++); add([x, lo + w / 2, 0.73], 1.28, 'z', i++) }
  for (const s of [-1, 1]) (s < 0 ? [-2.95, -2.49, -1.88, -1.45, -0.66, 0.02] : [-3.1, -2.49, -1.88, -1.27, -0.66, -0.05]).forEach((z) => { const e = s < 0 ? x0 - w : x1 + w, far = s * 4.12; add([e, (lo + hi) / 2, z], hi - lo - w, 'y', i++); add([(e + far) / 2, lo + w / 2, z], Math.abs(far - e) - w, 'z', i++); fr[fr.length - 1].r = [0, 0, 0] })
  for (const x of [-3.9, -3.5, -3.1, -2.7, -2.4, -2.0, -1.6, -1.2, -0.8, -0.4, 0, 0.4, 0.8, 1.2, 1.6, 2.0, 2.4, 2.8, 3.2, 3.7]) add(x < -0.5 ? [x, lo + w / 2, 1.935] : [x, lo + w / 2, 2.108], x < -0.5 ? 1.03 : 1.378, 'z', i++)
  // plates on the joists first, uprights hung from them, then the lower plates and the rungs
  const turn = (q: FieldItem) => (q.r as V3)[2] ? 1 : (q.p as V3)[1] > 2.4 ? 0 : (q.s as V3)[0] > 2 ? 2 : 3; fr.sort((a, b) => turn(a) - turn(b)).forEach((q, j) => { const t = pic(62.5 + (3.5 * j) / fr.length); q.in = [t, t] })
  stage.field(box(1, w, 0.064, { bevel: 0, grain: 'x' }), M.pine, fr, { uvJitter: [2.4, 0.6], out: [hide, hide + 0.001] })

  // Board, mud and paint on the two ceiling levels and the tray's inner faces
  const ring = (o: number) => { const h = HIGH - LOW, q = (l: number) => panel(l, h).translate(-l / 2, 0, 0); return merge([at(q(z1 - z0), x0 + o, LOW, (z0 + z1) / 2, 0, Math.PI / 2, 0), at(q(z1 - z0), x1 - o, LOW, (z0 + z1) / 2, 0, -Math.PI / 2, 0), at(q(x1 - x0), 0, LOW, z0 + o, 0, 0, 0), at(q(x1 - x0), 0, LOW, z1 - o, 0, Math.PI, 0)]) }
  // the lower level reaches 4 mm over the edge of the tray, or cove light would sparkle through the seam
  const edge = hole.map((v, i) => v + (i < 2 ? 0.004 : -0.004)) as Opening
  const all = (o: number) => merge([lid(R[0], R[2], R[3], R[5], [edge, well]).translate(0, LOW - o, 0), lid(x0, z0, x1, z1).translate(0, HIGH - o, 0)])
  const painted = skin(stage, all(0.0024), M.ceiling); stage.group.add(painted); stage.show(painted, pic(99)) // until the lights are in, the boards show with their holes
  for (const x of [-2.75, 0.55]) { const b = fin.ductBoot(stage); b.position.set(x, LOW - 0.0042, 0.42); stage.group.add(b); stage.show(b, pic(76), pic(100)) }
  const box4 = ([a, b, c, d]: Opening): [V2, V2][] => [[[a, b], [c, b]], [[c, b], [c, d]], [[c, d], [a, d]], [[a, d], [a, b]]]
  overhead(k, [R[0], LOW, R[2], R[3], R[5]], [hole, well], 74.2, 76, { corners: [...box4([0, 0, R[3] - R[0], R[5] - R[2]]), [[0, MECH - R[2]], [ST.x1 - R[0], MECH - R[2]]], [[ST.x1 - R[0], MECH - R[2]], [ST.x1 - R[0], ST.z - R[2]]]], beads: box4(hole) }); overhead(k, [x0, HIGH, z0, x1, z1], [], 73, 74.2, { corners: box4([0, 0, x1 - x0, z1 - z0]) })
  // The tray's upright faces: strips of board, metal bead on the edge, then skimmed whole
  const strip = (o: number, mat: LitMaterial, a: number, b: number) => { const q = skin(stage, ring(o), mat); stage.group.add(q); stage.show(q, pic(a), pic(b)) }
  strip(0, m.surface('drywall', { color: '#cbc8bf' }), 76, 87); strip(0.0008, m.surface('plaster', { color: '#cfccc4', normal: 0.5 }), 80, 82); strip(0.0008, m.surface('plaster', { color: '#e6e3da', normal: 0.4 }), 82, 85); strip(0.0008, m.surface('drywall', { color: '#efeeea' }), 85, 87); strip(0.0024, M.ceiling, 87, 260)
  const bead = stage.mesh(merge([...[x0, x1].flatMap((x, i) => [at(box(0.0012, 0.03, z1 - z0, { bevel: 0 }), x + (i ? -0.0008 : 0.0008), LOW + 0.015, (z0 + z1) / 2), at(box(0.03, 0.0012, z1 - z0, { bevel: 0 }), x + (i ? 0.015 : -0.015), LOW - 0.0008, (z0 + z1) / 2)]), ...[z0, z1].flatMap((z, i) => [at(box(x1 - x0, 0.03, 0.0012, { bevel: 0 }), 0, LOW + 0.015, z + (i ? -0.0008 : 0.0008)), at(box(x1 - x0, 0.0012, 0.03, { bevel: 0 }), 0, LOW - 0.0008, z + (i ? 0.015 : -0.015))])]), m.plain({ color: '#dcdcd8', rough: 0.55 })); bead.castShadow = false; stage.show(stage.add(bead), pic(76.5), pic(80))

  // Cove: a lip hides the LED strip, the glow lands on the tray above it
  const lip = new Parts(), d = 0.1
  for (const s of [0, 1]) { const x = s ? x1 : x0, q = s ? -1 : 1, z = s ? z1 : z0; lip.add(M.ceiling, at(box(d, 0.02, z1 - z0 - 2 * d, { bevel: 0 }), x + (q * d) / 2, LOW + 0.0076, (z0 + z1) / 2), at(box(0.014, 0.06, z1 - z0, { bevel: 0.003 }), x + q * d, LOW + 0.03, (z0 + z1) / 2), at(box(x1 - x0, 0.02, d, { bevel: 0 }), 0, LOW + 0.0076, z + (q * d) / 2), at(box(x1 - x0, 0.06, 0.014, { bevel: 0.003 }), 0, LOW + 0.03, z + q * d)) ; lip.add(led, at(box(0.01, 0.006, z1 - z0 - 0.2, { bevel: 0 }), x + q * 0.05, LOW + 0.022, (z0 + z1) / 2), at(box(x1 - x0 - 0.2, 0.006, 0.01, { bevel: 0 }), 0, LOW + 0.022, z + q * 0.05)) }
  const cove = lip.group(stage), early = cove.clone(); early.position.y = 0.0014; stage.add(early); stage.show(early, pic(87), pic(99)); stage.add(cove); stage.show(cove, pic(99)) // under the sheets with the light holes it lies a hair higher, or its edge would draw a line
  const c = style === 'bar' ? '#e89a4a' : '#ffc793', cz = (z0 + z1) / 2, H = HIGH - 0.005, g: THREE.BufferGeometry[] = [], W2 = x1 - x0, D2 = z1 - z0, up1 = { strength: 1.1, reach: 0.2 }, up2 = { strength: 1.8, reach: 0.1 }
  g.push(at(wash(D2, 0.95, c, up1), x0 + 0.02, H, cz, Math.PI / 2, 0, -Math.PI / 2), at(wash(D2, 0.95, c, up1), x1 - 0.02, H, cz, Math.PI / 2, 0, Math.PI / 2), at(wash(W2, 0.95, c, up1), 0, H, z0 + 0.02, Math.PI / 2), at(wash(W2, 0.95, c, up1), 0, H, z1 - 0.02, Math.PI / 2, 0, Math.PI))
  g.push(at(wash(D2, 0.2, c, up2), x0 + 0.004, LOW + 0.03, cz, 0, Math.PI / 2), at(wash(W2, 0.2, c, up2), 0, LOW + 0.03, z0 + 0.004), at(wash(W2, 0.2, c, up2), 0, LOW + 0.03, z1 - 0.004, 0, Math.PI))
  stage.group.add(glowLayer(stage, g, lit))
  cutCeiling(k)
}
const T0 = 0.013

/** Recessed lights: six in the tray, four over the fireplace wall, the rest over bar and stairs */
const LIGHTS: V3[] = [...[-2.55, 0.05, 2.65].flatMap((x) => [-2.6, -0.75].map((z) => [x, HIGH, z] as V3)), ...[-3.2, -2.2, -1.2, -0.2].map((z) => [-3.5, LOW, z] as V3), [-3.3, LOW, 1.55], [-2.2, LOW, 1.55], [-1.05, LOW, 1.55], [-0.2, LOW, 1.75], [1.0, LOW, 1.75], [2.2, LOW, 1.75], [3.5, LOW, 1.75]]
/** From here on the walls are painted and dry */
const PAINTED = pic(89), hex = (m: LitMaterial) => '#' + m.color.getHexString()
/** The dropped ceiling where the gable opens: board, framing with batts, the end of the beam in its oak box. Only a camera on its way out of the house sees it. */
function cutCeiling({ m, stage, M }: Kit) {
  const c = new Parts(), a = R[3], b = a + 0.168, end = m.surface('endGrain'), pink = m.surface('fiberglass', { scale: 0.6, cA: '#f3cdcb', cB: '#dfa9a8' }), ink = m.plain({ color: '#0c0d0e', rough: 0.9, envMapIntensity: 0.3 })
  const bar = (mat: LitMaterial, y0: number, y1: number, z0: number, z1: number, x1 = b, x0 = a) => c.add(mat, at(box(x1 - x0, y1 - y0, z1 - z0, { bevel: 0, grain: 'z' }), (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2))
  const lo = LOW + 0.0127, w = 0.038, steel = [BEAM - 0.1, BEAM + 0.1]
  bar(M.ceiling, LOW - 0.0024, lo, R[2], R[5]); bar(ink, LOW - 0.0084, LOW - 0.0024, R[2], BEAM - 0.13, b, b - 0.02); bar(ink, LOW - 0.0084, LOW - 0.0024, BEAM + 0.13, R[5], b, b - 0.02)
  for (const [z0, z1] of [[R[2], steel[0]], [steel[1], R[5]]]) {
    bar(M.pine, lo, lo + w, z0, z1); bar(M.pine, HIGH - w, HIGH - 0.001, z0, z1)
    const n = Math.max(2, Math.ceil((z1 - z0) / 0.4064)), step = (z1 - z0 - w) / n
    for (let i = 0; i <= n; i++) { const z = z0 + i * step; bar(M.pine, lo + w, HIGH - w, z, z + w); if (i < n) bar(pink, lo + w, HIGH - w, z + w, z + step, b - 0.03) }
  }
  // the steel runs through its gap; blocking fills the oak box under it
  const I = extrude([[-0.065, 0], [0.065, 0], [0.065, 0.013], [0.005, 0.013], [0.005, 0.159], [-0.005, 0.159], [-0.005, 0.013], [-0.065, 0.013]], 0.066); I.rotateY(Math.PI / 2)
  c.add(m.plain({ color: '#5b5f60', rough: 0.55, metal: 0.25 }), at(metricUV(I, 'x'), a + 0.1 + 0.033, JOIST - 0.2, BEAM)); bar(ink, lo, HIGH - 0.001, steel[0], steel[1], a + 0.06)
  bar(M.oak, LOW - 0.121, LOW - 0.099, BEAM - 0.13, BEAM + 0.13); for (const s of [-1, 1]) bar(M.oak, LOW - 0.099, LOW - 0.0024, BEAM + s * 0.12 - 0.01, BEAM + s * 0.12 + 0.01); bar(end, LOW - 0.099, LOW - 0.0024, BEAM - 0.11, BEAM + 0.11, b - 0.015)
  stage.add(c.group(stage), on(100))
}

/** Finished stairs: oak treads, painted risers and stringer, square metal balusters, oak rail. */
function stairs({ m, stage, M, frames }: Kit) {
  const sl = ST.rise / ST.run, a = Math.atan(sl), f = frames.stair.g, hide = HIDE, xt = 1.62
  // Wall under and beside the stairs, following the rake
  const shape: [number, number][] = [[0.12, 0], [3.6, 0], [3.6, LOW + 0.02], [xt, LOW + 0.02], [xt, xt * sl - 0.06], [0.12, 0.035]]
  // The full-height studs run up past the ceiling and are nailed to the header of the stairwell; under the flight the studs are cut to the rake
  const tall = [0.019, 0.4254, 0.8318, 1.2382, 1.6446, 1.961].map((x) => xt + x), top = (x: number) => x * sl - 0.065 - 0.038 * Math.hypot(1, sl), q = 0.019, foot = (0.038 + 0.065 + 0.038 * Math.hypot(1, sl)) / sl, cutTo = [0.4198, 0.8262, 1.2326]
  const lumber = (g: THREE.BufferGeometry[], a: number) => stage.add(stage.mesh(merge(g), M.pine, [0, 0, -0.0572]), on(a, 78), f)
  lumber([at(box(3.48, 0.038, 0.089, { bevel: 0, grain: 'x' }), 1.86, 0.019, 0), ...tall.map((x, i) => at(box(0.038, DECK - 0.043, 0.089, { bevel: 0, grain: 'y', uv: [i * 0.37, i * 0.6] }), x, (DECK + 0.033) / 2, 0))], 63)
  lumber([extrude([[foot, 0.038], [xt, top(xt)], [xt, xt * sl - 0.065], [0.103 / sl, 0.038]], 0.089, { grain: 'x' }), ...cutTo.map((x) => extrude([[x - q, 0.038], [x + q, 0.038], [x + q, top(x + q)], [x - q, top(x - q)]], 0.089, { grain: 'y' }))], 64)
  const skinOn = (mat: LitMaterial, z: number, a: number, b = 260) => { const q = skin(stage, poly(shape).translate(0, 0, z), mat); f.add(q); stage.show(q, pic(a), b > 200 ? 2 : pic(b)) }
  skinOn(m.surface('drywall', { color: '#cbc8bf' }), 0, 78, 89); skinOn(M.paint, 0.0024, 89)
  // seams and screws of the full-height part
  const full = new THREE.Group(); full.position.x = xt; f.add(full); const xs = tall.map((x) => x - xt), sc = xs.flatMap((x) => Array.from({ length: 7 }, (_, i) => [x, 0.12 + i * 0.32] as V2)), heads = stage.field(cyl(0.0042, 0.0042, 0.0009, 10, 'z'), m.plain({ color: '#2d2c2b', rough: 0.6, metal: 0.4 }), sc.map(([x, y]) => ({ p: [x, y, 0.0008] as V3 })), { castShadow: false }, full); stage.show(heads, pic(78), pic(80))
  const sanded = { coat: 4 } as mudwork.Finish, primed = { ...sanded, prime: 1 }; mudwork.finish(stage, { g: f, w: 3.6, h: LOW + 0.02, rows: [[LOW / 2, 1.0, 3.6]], butts: [[xt + 0.03, 0.8, LOW]], screws: sc.map(([x, y]) => [x + xt, y]), corners: [[[xt, LOW], [3.6, LOW]], [[3.6, 0], [3.6, LOW]]], seed: 9 }, { paint: hex(M.paint) },
    [[pic(80), { tape: 1 }], [pic(81), { tape: 3 }], [pic(82), { coat: 2 }], [pic(83), { coat: 3 }], [pic(84), sanded], [pic(86), primed], [pic(87), { ...primed, paint: 0 }], [pic(88), { ...primed, paint: 1 }]], pic(89), (z) => poly(shape).translate(0, 0, z))
  // South wall above the flight and the ceiling edge round the well
  const tread: FieldItem[] = [], riser: FieldItem[] = []
  for (let i = 0; i <= ST.n; i++) { const x = ST.x0 - i * ST.run, y = i * ST.rise, w = part([0.735, 0.775], i, 15, 0.3); if (i < ST.n) tread.push({ p: [x - ST.run / 2 + 0.014, y + ST.rise - 0.0135, ST.z + 0.475], in: w }); riser.push({ p: [x, y + ST.rise / 2 - 0.013, ST.z + 0.475], in: w }) }
  stage.field(box(ST.run + 0.03, 0.027, 0.945, { bevel: 0.008, grain: 'z' }), M.oak, tread, { uvJitter: [2, 0.6] }); stage.field(box(0.016, ST.rise - 0.026, 0.944, { bevel: 0.001 }), M.trim, riser)
  const run = Math.hypot(1, sl), p = new Parts(), L = (xt - 0.07) * run
  // Closed stringer with a cap, balusters on top
  const along = (g: THREE.BufferGeometry, x: number, dy: number, z: number) => at(g, x, x * sl + dy, z, 0, 0, a)
  p.add(M.trim, along(box(L, 0.3, 0.03, { bevel: 0.003 }), xt / 2 - 0.005, 0.09, 0.0), along(box(L, 0.024, 0.075, { bevel: 0.005 }), xt / 2 - 0.005, 0.29, 0.0), at(box(0.05, LOW - xt * sl - 0.3, 0.09, { bevel: 0.002 }), xt + 0.012, (LOW + xt * sl + 0.3) / 2, -0.03))
  p.add(M.trim, at(box(0.1, 1.12, 0.1, { bevel: 0.004 }), 0.0, 0.56, 0.0), at(box(0.13, 0.13, 0.13, { bevel: 0.004 }), 0, 0.065, 0), at(box(0.125, 0.018, 0.125, { bevel: 0.004 }), 0, 1.07, 0)).add(M.oak, at(box(0.135, 0.035, 0.135, { bevel: 0.01 }), 0, 1.137, 0), along(softBox(L, 0.045, 0.062, 0.018), xt / 2 - 0.005, 1.17, 0))
  for (let x = 0.14; x < xt - 0.03; x += 0.098) p.add(M.black, at(box(0.013, 0.87, 0.013, { bevel: 0.001 }), x, x * sl + 0.3 + 0.43, 0))
  stage.add(p.group(stage), on(101), f)
}

// ---- crews and materials passing through ------------------------------------------------------------

function jobsite({ stage, m, M }: Kit) {
  const kit = (size: number) => scan(stage, 'toolbox-blue', { size }) ?? job.toolBag(stage)
  const show = (o: THREE.Object3D, pos: V3, ry: number, a: number, b: number, rx = 0, rz = 0) => { o.position.set(...pos); o.rotation.set(rx, ry, rz); stage.group.add(o); stage.show(o, pic(a), pic(b)) }, wood = m.surface('pine'), foamed = m.surface('drywall', { color: '#97b2c0', normal: 0.12, rough: 0.8 }), bare = m.surface('drywall', { color: '#cbc8bf' })
  show(job.workLight(stage), [2.9, 0, -2.9], -1.05, 42, 89); show(job.workLight(stage, 1.7), [-0.5, 0, 1.75], -2.1, 42, 58); show(job.workLight(stage, 1.7), [-0.5, 0, 1.75], -1.88, 58, 73.5); show(job.workLight(stage, 1.7), [-0.5, 0, 1.75], -2.54, 73.5, 89); show(job.broom(stage), [-4.02, 0, 0.4], Math.PI / 2, 56, 57.5, 0, 0.12)
  // framing: foam sheets, lumber that gets used up, saw, nailer, level
  stage.add(job.cord(stage, [[-0.5, 1.5, 1.72], [-0.47, 0.6, 1.71], [-0.45, 0.12, 1.66], [-0.4, 0.0065, 1.57], [-0.1, 0.0062, 1.5], [0.5, 0.0062, 1.44], [1.1, 0.0062, 1.52], [1.62, 0.0062, 1.4], [2.1, 0.0062, 1.05], [2.8, 0.0062, 0.82], [3.4, 0.0062, 0.9]], '#232426'), on(58, 60)) // round the pile of foam while it lies there
  for (const [n, a, b] of [[20, 57, 58], [12, 58, 59], [4, 59, 60]]) show(job.foamStack(stage, n, foamed, m.plain({ color: '#7d9cb0', rough: 0.7 })), [0.28, 0, 0.69], 0.03, a, b)
  // the plumber: two new lengths wait on the floor, the old drains come down off the joists and lie there until they are carried out
  show(below.pvc(stage, 0.045, 3.05, { seed: 4 }), [-3.32, 0, -0.05], Math.PI / 2 + 0.03, 57, 59); show(below.pvc(stage, 0.03, 3.05, { seed: 7 }), [-3.19, 0, 0.06], Math.PI / 2 + 0.045, 57, 59)
  show(job.ladder(stage, 1.8), [-2.55, 0, -1.15], 0.5, 58, 62); show(job.oldDrain(stage, 'trap'), [-1.92, 0, -0.22], -0.35, 58, 60); show(job.oldDrain(stage, 'run'), [-2.3, 0, 0.32], -0.62, 59, 60.5); show(job.primerCans(stage), [-2.13, 0, -0.62], 2.0, 58, 62)
  for (const [rows, a, b] of [[6, 58, 60.5], [4, 60.5, 62], [2, 62, 64], [1, 64, 66]]) show(job.lumberStack(stage, rows, 6), [1.0, 0, 2.2], 0.05, a, b)
  show(fit.miterSaw(stage), [0.75, 0, -2.75], 0.12, 59, 67); show(fit.offcuts(stage, 1.7, 1.2, { n: 14, seed: 4, wood }), [0.7, 0.001, -2.55], 0, 59.5, 67); show(fit.nailer(stage), [-1.7, 0, -1.7], 0.8, 60, 63); show(scan(stage, 'work-gloves') ?? fit.nailer(stage), [-1.1, 0.002, 1.1], 2.3, 63, 66)
  show(fit.level(stage, 1.2), [-3.3, 0.014, -1.2], 0, 60, 64, Math.PI / 2, 0.42); show(kit(1.2), [-0.3, 0.003, -2.2], 0.7, 60, 70)
  stage.add(job.cord(stage, [[-0.5, 1.5, 1.72], [-0.47, 0.6, 1.71], [-0.45, 0.12, 1.66], [-0.4, 0.0065, 1.55], [-0.28, 0.0062, 1.38], [-0.12, 0.0062, 1.14], [0.1, 0.0062, 0.98], [0.5, 0.0062, 0.93], [0.9, 0.0062, 1.0], [1.4, 0.0062, 0.85], [2.1, 0.0062, 0.94], [2.8, 0.0062, 0.82], [3.4, 0.0062, 0.9]], '#232426'), on(60, 89)) // the work light is plugged in
  // rough-in: ladder, cable, pipe, bench with small parts
  show(job.ladder(stage, 1.8), [-2.3, 0, -0.35], 0.5, 62, 66); show(job.ladder(stage, 1.8), [-3.15, 0, 0.95], 0.3, 66, 71); show(job.sawhorses(stage, 1.7, 'plywood'), [-0.15, 0, -3.15], 0.05, 67, 73); show(job.drill(stage), [0.1, 0.8, -3.05], 0.6, 67, 73)
  show(fit.pipeCoil(stage, '#e3b92e', 0.15, 8), [-1.7, 0, -0.5], 0.3, 66, 69); show(fit.pipeCoil(stage, '#e3b92e', 0.15, 8), [-0.45, 0.8, -3.15], 1.3, 67, 70); show(fit.pipeCoil(stage, '#c23a2c', 0.26, 5), [-1.75, 0, 1.75], 0.8, 67, 69); show(fit.pipeCoil(stage, '#2a63b5', 0.26, 5), [-1.45, 0, 1.15], 2.2, 67, 69)
  // insulation in bags, then board: the stack goes down as the ceiling and walls close
  // bags of batts against the framing of the bar, one cut open and its batts laid out
  const bags: V3[] = [[-3.33, 0, 2.18], [-2.12, 0, 2.19], [-3.3, 0.392, 2.17], [-2.16, 0.392, 2.2]]; bags.forEach((q, i) => show(below.battBag(stage, i + 1, i === 3 ? WOOL(m) : undefined), q, [0.02, -0.03, -0.035, 0.05][i], 69, [72, 70, 70.5, 70][i])); show(below.battBag(stage, 2, WOOL(m)), bags[1], -0.03, 70, 71.5); show(below.foldedBatts(stage, WOOL(m)), [-1.78, 0, 1.46], 0.1, 69, 71)
  // what gathers at the foot of the walls: sawdust, cut ends of two-by-four, a carton of screws somebody kicked
  const ends = (n: number, w: number, d: number, seed: number) => { const q = rng(seed), g = new THREE.Group(); stage.field(box(1, 0.038, 0.0888, { bevel: 0.0015, grain: 'x' }), wood, Array.from({ length: n }, () => { const up = q() < 0.25; return { p: [(q() + q() - 1) * w * 0.5, up ? 0.0446 : 0.0192, (q() + q() - 1) * d * 0.5] as V3, r: [up ? Math.PI / 2 : 0, q() * 6.28, 0] as V3, s: [0.045 + 0.26 * q() ** 2, 1, 1] as V3, color: TONES[Math.floor(q() * 7)] } }), { uvJitter: [2.4, 0.6] }, g); g.add(fit.offcuts(stage, w * 1.2, d * 1.4, { n: 5, seed, wood })); return g }
  show(ends(7, 0.7, 1.5, 5), [-3.72, 0, 0.35], 0, 60.5, 72); show(ends(5, 1.3, 0.35, 7), [-1.7, 0, -3.5], 0, 60.5, 72); show(ends(6, 1.1, 0.5, 11), [-0.2, 0, 1.15], 0.4, 62, 72)
  show(below.sawdust(stage, [[-3.72, 0.35, 0.5, 1.7, 5200], [-1.7, -3.5, 1.5, 0.36, 3800], [-0.2, 1.15, 0.9, 0.7, 4600]]), [0, 0, 0], 0, 61, 73); show(below.sawdust(stage, [[0.72, -2.55, 1.5, 0.9, 6000]], 5), [0, 0, 0], 0, 59.5, 73)
  show(job.screwBox(stage), [-1.75, 0, 0.62], 0.6, 62, 72)
  for (const [n, a, b] of [[18, 72, 74], [12, 74, 75.5], [7, 75.5, 77], [3, 77, 78.5]]) show(job.drywallStack(stage, n), [1.2, 0, 1.7], 0.03, a, b)
  show(low.boardLift(stage, HIGH - 0.014), [-1.9, 0, -2.5], 0, 73, 74); show(low.boardLift(stage, LOW - 0.014), [-1.6, 0, 1.25], 0, 74, 75); show(low.boardLift(stage, LOW - 0.014), [-1.05, 0, 1.3], Math.PI, 75, 76.5); show(job.ladder(stage, 1.8), [-2.75, 0, 0.6], 0.3, 74, 78)
  show(demo.heap(stage, { r: [0.22, 0.3], h: 0.14, n: 16, seed: 21, mix: { drywall: 1 }, paint: '#cbc8bf', crumbs: 260 }), [-1.5, 0, -3.1], 0, 75, 78.5); show(job.drill(stage), [0.3, 0.798, -2.86], 0.7, 73.5, 76.5); show(job.drill(stage), [-0.55, 0.798, -2.98], 2.5, 76.5, 79); show(gear.screwBox(stage), [-0.2, 0.7985, -2.84], 0.25, 73.5, 79); show(stage.mesh(box(0.0127, 1.05, 0.62, { bevel: 0 }), bare), [-4.0315, 0.512, -3.15], 0, 76, 78.5, 0, 0.24) // offcut leaning on the bare studs
  // mud, sanding dust, paint
  const MUD = '#e4e0d5', WHITE = '#efeeea', WALL = hex(M.paint), COAT = '#b3afa4'
  for (const [x, z, a, b, level, lid, seed] of [[-0.75, -1.3, 79, 81, 0.82, 0, 1], [-0.75, -1.3, 81, 84.5, 0.45, 0, 1], [-0.35, -1.55, 79, 83, 0.8, 1, 2], [-2.9, 0.5, 80.5, 83, 0.3, 0, 3]]) show(gear.pail(stage, { fill: MUD, level, lid: !!lid, seed }), [x, 0, z], 0.6 - lid * 2.1, a, b)
  show(job.ladder(stage, 1.8), [-1.9, 0, 0.35], 0.4, 79, 83.5); show(job.sawhorses(stage, 1.7, 'plywood', { dust: 0.45 }), [-0.15, 0, -3.15], 0.05, 73, 79); show(job.sawhorses(stage, 1.7, 'plywood', { dust: 0.6, mud: 1 }), [-0.15, 0, -3.15], 0.05, 79, 84.5); show(low.mudPan(stage), [-0.3, 0.795, -3.1], 0.5, 79, 84.5)
  // gypsum on the floor: crumbs under the bench while the boards are cut, drops of mud, then sanding dust over the whole slab; broom and vacuum take it up again, last out of the corners
  const room: [V2, V2][] = [[[-4.15, -3.8], [4.15, -3.8]], [[-4.15, -3.8], [-4.15, -2.65]], [[-3.87, -2.65], [-3.87, -0.65]], [[-4.15, -0.65], [-4.15, 2.45]], [[-4.15, 2.45], [-0.6, 2.45]]], floor: Opening = [-4.15, -3.8, 4.15, 3.78], drops: [number, number, number, number][] = [[-0.2, -2.6, 0.5, 90], [-3.6, -0.2, 0.6, 60], [-2.2, -3.2, 0.7, 60], [-1.9, 0.6, 0.6, 90], [-3.2, 1.7, 0.6, 50], [-0.7, -1.4, 0.4, 50], [1.6, -3.3, 0.8, 40]]
  const about = [[[-0.6, -2.2], [-1.9, -1.2], [-3.3, -0.9], [-3.4, 0.6]], [[2.9, -1.0], [1.2, -0.6], [-0.4, -0.7], [-1.5, 0.3], [-2.8, 1.5]], [[-0.9, -2.0], [-2.6, -2.7], [-3.6, -3.1]], [[1.9, -2.9], [0.6, -2.0], [-0.9, -0.2]]].flatMap((w, i) => below.walk(w as V2[], [1, 1, 1], i + 40).map((q): [number, number, number, number] => [q.x, q.z, q.a, q.kind === 'left' ? 1 : -1]))
  const lanes: V2[][] = [[[-1.2, -1.6], [-2.4, -2.5], [-3.5, -2.9]], [[-1.1, -1.5], [-2.7, -1.9], [-3.6, -1.6]], [[-1.0, -1.3], [-2.6, -1.0], [-3.7, -0.3]], [[-0.9, -1.1], [-2.0, -0.2], [-3.6, 0.7]], [[0.2, -1.5], [2.0, -2.3], [3.8, -2.4]], [[0.3, -1.2], [2.2, -1.4], [3.9, -1.2]], [[-0.3, -2.4], [1.4, -2.9], [3.6, -3.1]], [[-0.4, -0.9], [0.9, -0.2], [2.6, 0.4]]]
  const piles: [number, number, number, number][] = [[-0.1, -2.75, 1.25, 0.42], [-3.5, -2.9, 0.7, 0.2]]
  mudwork.sanding(stage, floor, 0.0027, pic(74), pic(77), { k: 0, walls: room, piles, steps: about.slice(0, 14) }); mudwork.sanding(stage, floor, 0.0027, pic(77), pic(80), { k: 0.09, walls: room, piles, steps: about }); mudwork.sanding(stage, floor, 0.0027, pic(80), pic(83), { k: 0.12, walls: room, piles, steps: about, drops })
  mudwork.sanding(stage, floor, 0.0027, pic(83), pic(84), { k: 1.05, walls: room, piles: [[-0.1, -2.75, 1.2, 0.25]], steps: about, drops }); mudwork.sanding(stage, floor, 0.0027, pic(84), pic(85), { k: 0.72, walls: room, steps: about, swept: lanes, drops: drops.map(([x, z, w, n]) => [x, z, w, Math.round(n * 0.4)]) }); mudwork.sanding(stage, floor, 0.0027, pic(85), pic(86), { k: 0.18, walls: room, swept: [...lanes, [[-3.4, -2.6], [-3.4, 1.8]], [[-3.0, 2.0], [-1.0, 2.1]]] })
  show(gear.poleSander(stage, 0.2), [-3.3, 0.003, -3.5], 0.15, 82.5, 84.5); show(scan(stage, 'shop-vac', { size: 0.95 }) ?? job.shopVac(stage), [-1.3, 0, -1.9], 2.4, 83.5, 85.5)
  // the painters' corner: pails, can and tray stand on canvas, the pole leans on the cement board, which gets no paint; white first, then the colour of the walls
  const CX = -2.35, CZ = -0.75, CA = 0.12, stood = (x: number, z: number, q: number): V3 => { const a = x - CX, b = z - CZ; return [a * Math.cos(CA) - b * Math.sin(CA), a * Math.sin(CA) + b * Math.cos(CA), q] }, spot = { pail: [-2.62, -0.3], other: [-1.98, -0.42], can: [-2.5, -1.32], tray: [-3.17, -0.98] } as Record<string, V2>
  const cloth = gear.canvas(stage, 2.6, 1.7, 3, WHITE, [stood(-2.62, -0.3, 0.135), stood(-1.98, -0.42, 0.135), stood(-2.5, -1.32, 0.09), stood(-3.17, -0.98, 0.24)]).cloth; show(cloth, [CX, 0.0015, CZ], CA, 85, 88.6); const up1 = 0.0045
  for (const [c, a, b] of [[WHITE, 85, 87], [WALL, 87, 88.6]] as const) { show(gear.pail(stage, { kind: a < 86 ? 'primer' : 'paint', fill: c, level: a < 86 ? 0.55 : 0.75, own: true, seed: a < 86 ? 4 : 5 }), [spot.pail[0], up1, spot.pail[1]], 0.3, a, b); show(gear.tray(stage, c), [spot.tray[0], up1, spot.tray[1]], -Math.PI / 2, a, b); show(gear.roller(stage, c, { pole: 1.28, lean: 1.115 }), [spot.tray[0] - 0.035, up1 + 0.027, spot.tray[1]], Math.PI, a, b); show(gear.gallon(stage, c, { seed: a, own: true }), [spot.can[0], up1, spot.can[1]], a < 86 ? 0.9 : 2.2, a, b) }
  show(gear.pail(stage, { kind: 'primer', fill: WHITE, lid: true, seed: 4 }), [spot.other[0], up1, spot.other[1]], 1.1, 87, 88.6); show(job.ladder(stage, 1.8), [-1.95, 0, 1.45], 0.5, 84.5, 87.5)
  // floor prep: a moisture test while the walls are painted, then patching compound and a scraper
  show(gear.moisture(stage), [-0.4, 0.0012, -1.15], 0.12, 84, 89); for (const [p, ry, a, b] of [[[-0.42, 0.002, 0.55], 2.2, 88, 89], [[-0.55, 0.002, 1.3], 2.5, 89, 94]] as [V3, number, number, number][]) show(gear.pail(stage, { kind: 'patch', fill: COAT, level: 0.35, own: true, seed: 6 }), p, ry, a, b); show(gear.scraper(stage), [-0.05, 0.002, 0.95], -0.5, 89, 94)
  // trim and cabinets: paper over the new floor, saw, cartons, white lengths waiting
  paper(stage, 4.4, 2.7, [-1.35, FF + 0.0004, -1.35]); show(job.sawhorses(stage, 1.7, null), [-0.9, FF, -3.05], 0.05, 97, 101); show(stage.mesh(merge(Array.from({ length: 6 }, (_, i) => at(box(3.0, 0.016, 0.11, { bevel: 0.002 }), (i % 3) * 0.05, 0.009 + Math.floor(i / 2) * 0.017, (i % 2) * 0.115))), m.plain({ color: '#f4f2ec', rough: 0.45 })), [-0.9, FF + 0.78, -3.05], 0.05, 97, 101)
  show(scan(stage, 'work-gloves') ?? fit.nailer(stage), [-2.6, FF + 0.003, -0.4], 0.8, 98, 102); for (const [x, z, a, b, ry] of [[-2.95, -1.75, 100, 101, 0.6], [-3.2, -1.55, 101, 102.5, 2.3], [-2.7, -0.6, 103, 104, -0.5]]) show(fit.caulkGun(stage), [x, FF + 0.004, z], ry, a, b)
  for (const [name, size, q, ry, a, b] of [['box-taped', [1.7, 1.7, 1.25], [-1.6, FF, 1.75], 0.2, 100, 103], ['box-open', [1.45, 1.45, 1.45], [-2.75, FF, -3.15], Math.PI / 2 + 0.15, 101, 104], ['box-fragile', [1.3, 1.6, 1.15], [-2.7, FF + 0.004, -2.25], 0.25, 101, 103]] as [string, V3, V3, number, number, number][]) show(scan(stage, name, { size }) ?? fit.carton(stage, 0.8, 0.72, 0.5, { open: a > 100 }), q, ry, a, b)
  show(low.handTruck(stage), [-1.9, FF, -3.1], 0.5, 101, 103)
  show(kit(1.2), [-1.7, FF + 0.005, -1.3], 0.4, 100, 107); for (const [x, z, a, b, ry] of [[-2.25, -0.95, 102, 103, 2.2], [-2.95, -1.75, 104, 105, 0.7], [-2.05, -0.35, 105, 106, -2.5], [-2.5, -1.35, 106, 107, 1.2]]) show(job.drill(stage), [x, FF + 0.004, z], ry, a, b)
  stoneTools(stage, show); show(job.bucket(stage, '#e8e6df', { mud: '#d9d7d1' }), [-1.72, FF, 1.42], 0, 106.5, 110)
}

/** Patio, lawn and woods seen through the slider. */
function outside({ m, stage }: Kit) {
  const day = (mat: LitMaterial, k: number) => { const c = m.copy(mat); c.emissiveMap = c.map; c.emissive.set('#cfe0ff'); c.emissiveIntensity = k; return c }
  const y = 0.03, r = rng(9)
  stage.yard.add(stage.mesh(at(plane(16, 9.4, 'y'), 2, y, -8.75), day(m.surface('grass'), 0.35)))
  const pav: FieldItem[] = []; for (let i = 0; i < 8; i++) for (let j = 0; j < 6; j++) pav.push({ p: [-1 + i * 0.75 + (j % 2) * 0.2, y + 0.012, -4.35 - j * 0.5], color: ['#ffffff', '#dfe3e6', '#cfd3d4', '#ece8e0'][Math.floor(r() * 4)] })
  stage.field(box(0.74, 0.04, 0.49, { bevel: 0.004 }), day(m.surface('concrete', { color: '#b9bec2', k: [0.15, 0.25, 0, 0] }), 0.3), pav, { uvJitter: [3, 3], castShadow: false }, stage.yard)
  yardRing(stage, R, -2.2)
  // The lawn of that picture lies level with the slab: keep it out of the house, or it would cover the open trench
  const lawn = (stage.yard.children.at(-1) as THREE.Mesh).material as THREE.ShaderMaterial
  lawn.vertexShader = lawn.vertexShader.replace('void main(){', 'varying vec3 at; void main(){ at=(modelMatrix*vec4(position,1.)).xyz;'); lawn.fragmentShader = lawn.fragmentShader.replace('void main(){', 'varying vec3 at; uniform vec3 lo,hi; void main(){ if(all(greaterThan(at.xz,lo.xz))&&all(lessThan(at.xz,hi.xz))) discard;')
}

// ---- finished rooms ----------------------------------------------------------------------------------

/** Paper over the planks, with the way the men take across it: mortar and board dust off their boots */
function paper(stage: Stage, w: number, d: number, pos: V3) {
  const g = fin.trodPaper(stage, w, d, { wet: [-w / 2 + 0.15, 0.1, 1.5] }), { lift, tone, paper: mat } = g.userData as { lift: (x: number, z: number) => number; tone: (x: number, z: number) => V3; paper: LitMaterial }, put = (o: THREE.Object3D, a: number, b: number) => { stage.group.add(o); stage.show(o, pic(a), pic(b)) }; g.position.set(...pos); put(g, 99, 111)
  const PALE: V3 = [1.6, 1.85, 2.3], GREY: V3 = [0.5, 0.55, 0.64], ways: [V2[], V3, number, number, number][] = [[[[1.9, 0.9], [0.6, 0.7], [-0.7, 0.45], [-1.6, 0.3]], PALE, 21, 0.75, 0.3], [[[-1.75, -0.2], [-0.6, -0.55], [0.7, -0.4], [1.9, -0.7]], PALE, 22, 0.95, 0.3], [[[-1.7, 0.75], [-1.2, 0.1], [-1.65, -0.6]], GREY, 23, 0.6, 0.5]]
  const p = below.prints(stage, ways.flatMap(([q, by, sd, a, b]) => below.walk(q, by, sd, a, b)), tone, mat), at0 = p.geometry.attributes.position as THREE.BufferAttribute; for (let i = 0; i < at0.count; i++) at0.setY(i, lift(at0.getX(i), at0.getZ(i)) + at0.getY(i) - 0.0009); p.geometry.computeVertexNormals(); p.position.set(...pos); put(p, 100, 111)
}
/** Setting big stone: used pail of mortar with the paddle draining in it, the notched trowel beside it, the vacuum lifter put down once the last panel hangs */
function stoneTools(stage: Stage, show: (o: THREE.Object3D, pos: V3, ry: number, a: number, b: number, rx?: number, rz?: number) => void) {
  const pail = (level: number, stick: boolean) => { const g = fin.mudPail(stage, { level, seed: level * 100 }); if (stick) { const q = fin.paddle(stage); q.position.set(-0.055, 0.02, 0.02); q.rotation.set(0.05, 0, -0.485); g.add(q) } return g }, y = FF + 0.005
  show(pail(0.29, true), [-2.9, y, -0.55], 0.5, 99, 101); show(pail(0.23, false), [-2.95, y, -0.5], 1.7, 101, 102); show(pail(0.15, true), [-2.86, y, -0.42], 2.6, 102, 103.5)
  show(low.tileTools(stage, 'notched'), [-2.52, y, -0.72], 0.7, 99, 101); show(low.tileTools(stage, 'notched'), [-3.0, y, -0.98], -0.5, 101, 102); show(low.tileTools(stage, 'notched'), [-3.05, y, -0.08], 0.5, 102, 103.5) // by the pail, out of the way of the drill
  show(fin.cupLifter(stage), [-3.2, y, -1.5], 0, 102.5, 104, -Math.PI / 2, 2.2)
}
function mediaWall({ m, stage, M, frames, led, place, glow }: Kit) {
  const g = frames.w.g, xa = 3.4, xb = 7.585, b0 = 4.45, b1 = 6.45, mid = (b0 + b1) / 2, dp = 0.3
  // Chimney breast in large stone panels with 3 mm reveals, linear fire set in. `SLAB`: where on the slab each panel is cut, clear of the lines where the pattern folds back
  const SLAB: V2[] = [[0.71, 0.37], [1.42, 0.74], [0.16, 0.5], [1.94, 0.5], [0.55, 0.95], [1.55, 0.95], [2.65, 2.35], [3.65, 2.35]]
  const s = new Parts(), row = [0, 1, 2, 3, 4].map(() => new Parts()), fy0 = 0.36, fy1 = 0.7, fw = 0.78, ys = [FF, fy0, fy1, 1.46, LOW], pc = (x0: number, y0: number, x1: number, y1: number, i: number) => row[(i - 1) >> 1].add(M.stone, at(box(x1 - x0 - 0.003, y1 - y0 - 0.003, 0.02, { bevel: 0.0015, grain: 'x', uv: SLAB[i - 1] }), (x0 + x1) / 2, (y0 + y1) / 2, dp - 0.01))
  pc(b0, FF, mid, fy0, 1); pc(mid, FF, b1, fy0, 2); pc(b0, fy0, mid - fw, fy1, 3); pc(mid + fw, fy0, b1, fy1, 4); pc(mid, fy1, b1, 1.46, 6); pc(b0, 1.46, mid, LOW, 7); pc(mid, 1.46, b1, LOW, 8)
  for (const x of [b0 + 0.01, b1 - 0.01]) row[4].add(M.stone, at(box(0.02, LOW - FF, dp - 0.02, { bevel: 0.0015, grain: 'y', uv: [x, 0.4] }), x, (LOW + FF) / 2, (dp - 0.02) / 2))
  // the fifth panel and the dark behind the joints are cut out round the box for the television, until it hangs in front
  const four = (x: number, y: number, w: number, h: number): V2[] => [[x - w, y - h], [x + w, y - h], [x + w, y + h], [x - w, y + h]], cutTV = (w: number, h: number, k: number, x: number, y: number, uv: V2, b: number) => metricUV(extrude(four(0, 0, w / 2, h / 2), k, { bevel: b, holes: [four(5.31 - x, 1.38 - y, 0.0315, 0.05)] }), 'x', uv), p5: V2 = [(b0 + mid) / 2, (fy1 + 1.46) / 2], [w5, h5] = [mid - b0 - 0.003, 1.457 - fy1], yv = (LOW + 0.72) / 2
  place(new Parts().add(M.stone, at(cutTV(w5, h5, 0.02, ...p5, SLAB[4], 0.0015), ...p5, dp - 0.01)), on(101.9, 111), [0, 0, 0], 0, g); place(new Parts().add(M.stone, at(box(w5, h5, 0.02, { bevel: 0.0015, grain: 'x', uv: SLAB[4] }), ...p5, dp - 0.01)), on(111), [0, 0, 0], 0, g)
  place(new Parts().add(M.void, at(cutTV(b1 - b0 - 0.05, LOW - 0.72, 0.004, mid, yv, [0, 0], 0), mid, yv, dp - 0.022)), on(102.85, 111), [0, 0, 0], 0, g); place(new Parts().add(M.void, at(box(b1 - b0 - 0.05, LOW - 0.72, 0.004, { bevel: 0 }), mid, yv, dp - 0.022)), on(111), [0, 0, 0], 0, g)
  // Firebox lined with smoked glass that mirrors the fire; its flange goes over the stone edge at the very end
  const liner = F.gloss(stage, '#0b0a0a', 0.13), cheek = F.gloss(stage, '#1c1a19', 0.3); s.add(liner, at(box(2 * fw, fy1 - fy0, 0.01, { bevel: 0 }), mid, (fy0 + fy1) / 2, 0.06)).add(M.void, at(box(2 * fw, 0.01, 0.24, { bevel: 0 }), mid, fy1 - 0.005, 0.17)).add(cheek, at(box(2 * fw, 0.05, 0.24, { bevel: 0 }), mid, fy0 + 0.025, 0.17))
  for (const x of [mid - fw, mid + fw]) s.add(cheek, at(box(0.01, fy1 - fy0, 0.24, { bevel: 0 }), x, (fy0 + fy1) / 2, 0.17))
  const fl = new Parts(), fr = m.plain({ color: '#121212', rough: 0.4, metal: 0.3 }), fb = 0.019; for (const y of [fy0 - fb / 2, fy1 + fb / 2]) fl.add(fr, at(box(2 * (fw + fb), fb, 0.018, { bevel: 0.0012 }), mid, y, dp + 0.0045)); for (const x of [-1, 1]) fl.add(fr, at(box(fb, fy1 - fy0, 0.018, { bevel: 0.0012 }), mid + x * (fw + fb / 2), (fy0 + fy1) / 2, dp + 0.0045), at(box(0.003, fy1 - fy0, 0.024, { bevel: 0 }), mid + x * (fw - 0.0015), (fy0 + fy1) / 2, dp)); for (const y of [fy0 + 0.0015, fy1 - 0.0015]) fl.add(fr, at(box(2 * fw - 0.006, 0.003, 0.024, { bevel: 0 }), mid, y, dp))
  place(fl, on(105), [0, 0, 0], 0, g)
  // Framed out with the walls, cement board over it, then the firebox and the stone course by course in combed mortar
  const zf = 0.2145, stud: FieldItem[] = [], bar = (x: number, y: number, l: number, up = false, z = zf) => { const t = pic(64.9); stud.push({ p: [x, y, z], s: [l, 1, 1], r: up ? [0, 0, Math.PI / 2] : [0, 0, 0], in: [t, t], color: stud.length % 2 ? '#f3e9d8' : '#ffffff' }) }
  bar(mid, 0.019, 1.9); for (let i = 0; i < 6; i++) { const x = b0 + 0.055 + i * ((b1 - b0 - 0.11) / 5); if (i % 5) { bar(x, 0.18, 0.283, true); bar(x, (0.748 + LOW) / 2, LOW - 0.83, true) } else bar(x, LOW / 2, LOW - 0.08, true) } bar(mid, fy0 - 0.02, 1.8); bar(mid, fy1 + 0.03, 1.8); bar(mid, fy1 + 0.07, 1.8); bar(mid, LOW - 0.022, 1.9)
  stage.field(box(1, 0.038, 0.089, { bevel: 0, grain: 'x' }), M.pine, stud, { uvJitter: [2.4, 0.6], out: [T.built[0], T.built[0]] }, g)
  const ties: FieldItem[] = [0.019, 0.76, 1.48, LOW - 0.022].flatMap((y) => [b0 + 0.055, b1 - 0.055].map((x) => ({ p: [x, y, 0.085] as V3, r: [0, Math.PI / 2, 0] as V3, s: [0.17, 1, 1] as V3 }))); stage.field(box(1, 0.038, 0.089, { bevel: 0, grain: 'x' }), M.pine, ties, { ...on(65), uvJitter: [2.4, 0.6] }, g)
  const cb = m.surface('plaster', { color: '#aeb0ad', normal: 1.2 }), boardOn = (q: THREE.BufferGeometry[], mat: LitMaterial, a: number, b: number) => { const o = stage.mesh(merge(q), mat); g.add(o); stage.show(o, pic(a), pic(b)) }
  boardOn([at(wall(b1 - b0 - 0.045, LOW - 0.02, 0.0127, [[mid - fw - b0 - 0.0225, fy0 - 0.01, mid + fw - b0 - 0.0225, fy1 - 0.01]]), b0 + 0.0225, 0.01, 0.2655), ...[b0 + 0.029, b1 - 0.029].map((x) => at(box(0.0127, LOW - 0.02, 0.255, { bevel: 0 }), x, LOW / 2, 0.13))], cb, 79, 103)
  const cbf = new THREE.Group(); cbf.position.set(b0 + 0.0225, 0.01, 0.272); g.add(cbf); const hits = [0.03, 0.42, 0.83, 1.23, 1.64, 1.925].flatMap((x) => Array.from({ length: 11 }, (_, i): V2 => [x + ((i % 3) - 1) * 0.004, 0.08 + i * 0.205])).filter(([x, y]) => !(x > mid - fw - b0 - 0.06 && x < mid + fw - b0 + 0.02 && y > fy0 - 0.05 && y < fy1 + 0.03))
  mudwork.cement(stage, { g: cbf, w: b1 - b0 - 0.045, h: LOW - 0.02, rows: [[1.21, 0, b1 - b0 - 0.045]], butts: [[mid - 0.3 - b0 - 0.0225, 1.21, LOW - 0.02]], corners: [], screws: hits, ops: [[mid - fw - b0 - 0.0225, fy0 - 0.01, mid + fw - b0 - 0.0225, fy1 - 0.01]] }, pic(79), pic(81), pic(103))
  boardOn([at(box(2 * fw + 0.32, fy1 - fy0 + 0.4, 0.0127, { bevel: 0 }), mid, (fy0 + fy1) / 2, 0.03)], m.surface('plaster', { color: '#6f7171', normal: 1.2 }), 81, 99) // and a back for the firebox to stand against
  place(s, on(99), [0, 0, 0], 0, g); row.forEach((q, i) => place(q, on(100 + i * 0.95), [0, 0, 0], 0, g))
  for (let i = 0; i < 4; i++) for (const [x0, x1] of i === 1 ? [[b0 + 0.03, mid - fw - 0.03], [mid + fw + 0.03, b1 - 0.03]] : [[b0 + 0.03, b1 - 0.03]]) { const bed = fit.mortarBed(stage, x0, ys[i] + 0.012, x1, ys[i] + Math.min(0.5, ys[i + 1] - ys[i] - 0.012), { z: 0.2722, seed: i + 2, color: '#d6d4cf', scale: 2 }); g.add(bed); stage.show(bed, pic(99 + i * 0.95), pic(100 + i * 0.95)) }
  const c0 = b0 + 0.105, c1 = b1 - 0.115; fit.levelClips(stage, g, [[mid, 0.09, 1], [mid, 0.275, 1], [c0, fy0, 0], [c1, fy0, 0], [c0 + 0.02, fy1, 0], [c1 - 0.01, fy1, 0], [mid, 0.79, 1], [mid, 0.99, 1], [mid, 1.17, 1], [mid, 1.36, 1], [b0 + 0.17, 1.46, 0], [b0 + 0.46, 1.46, 0], [mid - 0.21, 1.46, 0], [mid + 0.16, 1.46, 0], [mid + 0.52, 1.46, 0], [b1 - 0.19, 1.46, 0], [mid, 1.55, 1], [mid, 1.74, 1], [mid, 1.92, 1], [mid, 2.12, 1]], { z: dp, at: (_x, y) => pic(100 + 0.95 * (y < 0.3 ? 0 : y < 0.5 ? 1 : y < 1.4 ? 2 : 3)), until: pic(105) })
  // The panels wait beside the chimney on foam, the fire stays covered until the last one hangs
  for (const [l, a, b] of [[[7, 6, 5, 4], 98.5, 101.9], [[7, 6], 101.9, 102.85]] as [number[], number, number][]) { const q = fin.leaningSlabs(stage, M.stone, (b1 - b0) / 2, 0.76, l.map((i) => SLAB[i]), { cups: true }); q.position.set(7.02, FF, 0); g.add(q); stage.show(q, pic(a), pic(b)) }
  const cover = fin.fireCover(stage, 2 * fw - 0.012, fy1 - fy0 - 0.01); cover.position.set(mid, (fy0 + fy1) / 2, 0.2925); g.add(cover); stage.show(cover, pic(99), pic(104))
  fire({ m, stage, place, glow }, g, mid, fy0 + 0.05, fw)
  place(F.television(stage, 1.72).add(M.black, at(softBox(1.05, 0.06, 0.075, 0.02), 0, -0.58, 0.045)), { in: [0.862, 0.885] }, [mid, 1.44, dp], 0, g)

  // Side bays: low cabinets, slatted oak back, lit shelves
  const slats: FieldItem[] = [], glows: THREE.BufferGeometry[] = []
  const base0 = new Parts(), ledge = new Parts(), sh = new Parts(), bays: V2[] = []
  ;[[xa, b0], [b1, xb]].forEach(([a, b], i) => {
    const w = b - a, c = (a + b) / 2, base = 0.66
    bays.push([a, w]); base0.put(F.baseCabinets(stage, [{ w: w - 0.004, kind: 'doors' }], { paint: M.cabinet, metal: M.brass, h: base - 0.036, d: 0.42, toe: 0.08 }), [a + 0.002, FF, 0])
    const n = Math.floor((w - 0.02) / 0.042); for (let q = 0; q < n; q++) slats.push({ p: [a + 0.016 + (q + 0.5) * ((w - 0.03) / n), (LOW + base) / 2, 0.026], in: on(103 + i + q / n).in })
    place(fin.slatBack(stage, w - 0.004, LOW - base, n, i + 1), on(102.6), [c, (LOW + base) / 2, 0.008], 0, g)
    // Shelves die into the stone on one side and into an oak end panel on the other; the right one is scribed to the side wall
    const e0 = i ? a + 0.001 : a, e1 = i ? 7.576 : b - 0.001, ec = (e0 + e1) / 2, ew = e1 - e0, l0 = i ? e0 : a - 0.02, l1 = i ? 7.5985 : e1
    ledge.add(M.oak, at(box(l1 - l0, 0.036, 0.44, { bevel: 0.002, grain: 'x', uv: [i, 0.2] }), (l0 + l1) / 2, base - 0.006, 0.22))
    ledge.add(M.oak, at(box(i ? 0.022 : 0.02, LOW - 0.673, 0.29, { bevel: 0.0015, grain: 'y', uv: [0.3 + i, 0.6] }), i ? 7.5875 : a - 0.01, (LOW + 0.671) / 2, 0.146))
    for (const y of [1.06, 1.46, 1.86]) { sh.put(F.litShelf(M.oak, led, ew, 0.249, 0.036, [y, y * 0.3]), [ec, y, 0.0355]); tape(stage, g, [e0 + 0.04, y - 0.007, 0.0445], [e1 - 0.04, y - 0.007, 0.0445], '#ffb877', 0.11, lit, [0, -1, 0.12]) }
    for (const y of [1.06, 1.46, 1.86]) glows.push(at(wash(w - 0.02, 0.4, '#e0a062', { strength: 0.4, reach: 0.12, slats: [n, 0.67] }), c, y - 0.019, 0.0365, 0, 0, Math.PI))
  })
  place(base0, on(106), [0, 0, 0], 0, g); place(ledge, on(105), [0, 0, 0], 0, g); place(sh, on(106), [0, 0, 0], 0, g)
  // The boxes first, clamped and levelled; doors and handles go on once the rest is done
  const birch = m.surface('birch'); bays.forEach(([x, w], i) => { const [fr, inside] = fit.openBox({ w: w - 0.004, y0: FF, y1: FF + 0.624, d: 0.42, toe: 0.08, mid: true, cut: [MEDIA_BOXES[i][0] - x - 0.035, 0.434, MEDIA_BOXES[i][0] - x + 0.032, 0.537] }), o = new THREE.Group(); o.add(stage.mesh(fr, M.cabinet), stage.mesh(inside, birch)); o.position.x = x + 0.002; g.add(o); stage.show(o, pic(102.5 + i * 0.5), pic(106)) })
  const lv = fit.level(stage, 0.6); lv.position.set(xa + 0.5, FF + 0.627, 0.3); g.add(lv); stage.show(lv, pic(102.5), pic(105))
  stage.field(box(0.028, LOW - 0.66, 0.018, { bevel: 0.002, grain: 'y' }), M.oak, slats, { uvJitter: [2.4, 0.6] }, g)
  g.add(glowLayer(stage, glows, lit))

  // Things on the shelves: few, grouped, no two alike
  const o = new Parts(), clayware = F.glaze(stage), y1 = 0.672, y2 = 1.078, y3 = 1.478, y4 = 1.878, z = 0.17, pot = (...a: Parameters<typeof F.pot>) => F.pot(...a)
  o.put(F.bookRow(stage, 0.44, 3, { lean: 2 }), [xa + 0.05, y2, z + 0.085]).put(F.bookRow(stage, 0.36, 11, { h: 0.235, lean: 1 }), [xb - 0.45, y3, z + 0.08]).put(F.bookStack(stage, 3, 2), [xa + 0.66, y1, z + 0.06], -0.08).put(F.bookStack(stage, 2, 9), [b1 + 0.62, y1, z + 0.05], 0.12)
  o.add(clayware, at(pot('round', 1.05, '#dfd6c2', '#a98462', { line: 0.2, seed: 3, speck: 0.05 }), xa + 0.8, y2, z), at(pot('urn', 0.95, '#3b4640', '#6b5140', { line: 0.12, seed: 5 }), xa + 0.3, y3, z), at(pot('crock', 0.62, '#b7664a', '#8f5038', { line: 0.4, seed: 6 }), xa + 0.46, y3, z + 0.05), at(pot('bowl', 0.82, '#23282a', '#23282a', { line: 0, seed: 8 }), xa + 0.74, y4, z), at(pot('tall', 0.66, '#2b3136', '#7b5f49', { line: 0.1, seed: 9 }), xa + 0.27, y1, z + 0.02))
  o.add(clayware, at(pot('flask', 1.02, '#e8e1d2', '#b98d68', { line: 0.14, seed: 12, speck: 0.03 }), b1 + 0.2, y2, z), at(pot('dish', 0.72, '#7d8a78', '#a07c5c', { line: 0.1, seed: 14 }), b1 + 0.52, y2, z + 0.02), at(pot('jar', 1.08, '#cbbd9f', '#96714f', { line: 0.34, seed: 15, speck: 0.06 }), b1 + 0.26, y1, z + 0.05), at(pot('gourd', 0.9, '#8c4a34', '#5a3426', { line: 0.08, seed: 17 }), xb - 0.3, y4, z), at(pot('round', 0.6, '#48555a', '#48555a', { line: 0, seed: 19 }), xb - 0.5, y4, z + 0.03))
  // A turned oak bowl, a brass ring on a foot
  o.add(M.oak, at(F.vase('bowl', 0.62), b1 + 0.2, y4, z)).add(M.brass, at(tube(Array.from({ length: 20 }, (_, i) => [Math.cos((i / 20) * Math.PI * 2) * 0.062, 0.078 + Math.sin((i / 20) * Math.PI * 2) * 0.062, 0] as V3), 0.006, { closed: true, seg: 48, radial: 8 }), b1 + 0.9, y1, z + 0.05, 0, 0.5), at(cyl(0.028, 0.03, 0.02, 24, 'y', 0.002), b1 + 0.9, y1 + 0.01, z + 0.05))
  const lean = (w: number, h: number, art: number, fr: LitMaterial, x: number, y: number, ry = 0) => { const q = F.framedArt(stage, w, h, art, fr, { mat: 0.034, depth: 0.02 }); q.m.forEach((l) => l.forEach((k) => { k.translate(0, h / 2, 0); k.rotateX(-0.13) })); o.put(q, [x, y, 0.045 + h * 0.13], ry) }
  lean(0.24, 0.31, 2, M.black, xa + 0.78, y3, -0.05); lean(0.22, 0.3, 1, M.oak, xb - 0.24, y2, 0.06); lean(0.19, 0.25, 0, M.brass, xb - 0.15, y4, -0.04)
  place(o, { in: [0.88, 0.905] }, [0, 0, 0], 0, g)
  place(F.plant(stage, { kind: 'trail', h: 0.34, seed: 4, pot: m.surface('plaster', { color: '#e9e3d6' }) }), { in: [0.885, 0.91] }, [b1 + 0.25, y3, z], 0, g)
  const sprig = bench.cutBranches(stage, [['branch-g', 0.36, 0.003, 0, 0.9, [0.05, 0, -0.1]]], 0.14, 0.04), crock = new Parts().add(clayware, F.pot('crock', 0.85, '#2a2e2f', '#5a4a3e', { line: 0.08, seed: 52 })); if (sprig) place(sprig, { in: [0.885, 0.91] }, [xa + 0.22, y4 + 0.012, z], 0, g); else crock.add(m.plain({ color: '#64724d', rough: 0.85 }), at(F.branches(9, 0.2, 16), 0, 0.045, 0))
  place(crock, { in: [0.885, 0.91] }, [xa + 0.22, y4, z], 0, g)
}
/** Linear electric fire: three uneven sheets of flame standing in a bed of crushed glass and charred splits, part of it glowing, behind a clear front. */
function fire({ m, stage, place, glow }: Pick<Kit, 'm' | 'stage' | 'place' | 'glow'>, g: THREE.Group, x: number, y: number, fw: number) {
  // Nobody lights it while there is still tile dust about. After that no two pictures show the same flames: six fires take turns, one to a picture
  const w = 2 * fw - 0.03, fires = 6, burn = (p: number) => (p < pic(111) ? 0 : lit(p))
  for (let i = 0; i < fires; i++) {
    const e = 1 + 0.16 * Math.sin(i * 2.4 + 1), f = F.flameLayer(stage, [at(F.flameSheet(w, 15 + ((i * 3) % 5), 0.06 * e, 0.2 * e, 5 + i * 31, 0.42), 0, 0, 0.105), at(F.flameSheet(w, 19 + ((i * 2) % 5), 0.05, 0.165 * e, 11 + i * 17, 0.62), 0, 0, 0.165), at(F.flameSheet(w, 17 + (i % 4), 0.03, 0.105 * (2 - e), 23 + i * 13, 0.6), 0, 0, 0.215)], (p) => (Math.floor(p * 126 + 0.5) % fires === i ? burn(p) : 0)); f.position.set(x, y + 0.004, 0); g.add(f)
  }
  // Crushed glass: most of it dark and only catching the light, the rest lit from below, four steps from dull red to nearly white
  const r = rng(6), bed = new Parts(), dark = [m.plain({ color: '#141110', rough: 0.09 }), m.plain({ color: '#3a322b', rough: 0.12 }), m.plain({ color: '#231d1a', rough: 0.07 })], hot = [glow('#6a1a06', 0.32, { base: '#1c100b' }), glow('#c8480f', 0.5, { base: '#1c100b' }), glow('#ff8426', 1.05, { base: '#1c100b' }), glow('#ffb765', 2.6, { base: '#1c100b' })]; stage.tween((p) => { if (p < pic(111)) for (const q of hot) q.emissiveIntensity = 0 })
  for (let i = 0; i < 330; i++) {
    const X = x + (r() - 0.5) * (2 * fw - 0.06), Z = 0.085 + r() * 0.185, near = Math.exp(-(((Z - 0.165) / 0.06) ** 2)) * (0.6 + 0.4 * Math.sin(X * 11)), k = r(), q = new THREE.IcosahedronGeometry(0.0095 + r() * 0.009, 0); q.scale(1, 0.55 + r() * 0.5, 0.7 + r() * 0.6)
    bed.add(k < 0.13 * near ? hot[3] : k < 0.3 * near ? hot[2] : k < 0.52 * near ? hot[1] : k < 0.72 * near ? hot[0] : dark[Math.floor(r() * 3)], at(q, X, y + 0.004 + r() * 0.012, Z, r() * 6, r() * 6, r() * 6))
  }
  // Short charred splits lying across it
  const char = m.plain({ color: '#1a1512', rough: 0.9 }), ash = m.plain({ color: '#5b524a', rough: 0.95 })
  for (let i = 0; i < 7; i++) {
    const l = 0.13 + r() * 0.09, k = new THREE.CylinderGeometry(0.013 + r() * 0.005, 0.015 + r() * 0.005, l, 9, 7), v = k.attributes.position; k.rotateZ(Math.PI / 2); for (let j = 0; j < v.count; j++) { const b = v.getX(j) * 60 + i * 3, e = 1 + 0.16 * Math.sin(b) * Math.sin(v.getY(j) * 300 + i) + 0.1 * Math.sin(b * 2.3 + v.getZ(j) * 260); v.setXYZ(j, v.getX(j), v.getY(j) * e, v.getZ(j) * e) } k.computeVertexNormals()
    const X = x - fw + 0.13 + (i + 0.5 + (r() - 0.5) * 0.5) * ((2 * fw - 0.26) / 7), a = (r() - 0.5) * 1.1, zz = 0.165 + (r() - 0.5) * 0.05; bed.add(char, at(k, X, y + 0.026, zz, 0, a, (r() - 0.5) * 0.03)).add(i % 3 ? char : ash, at(new THREE.CylinderGeometry(0.012, 0.012, 0.0012, 9), X + Math.cos(a) * (l / 2 + 0.0006), y + 0.026, zz - Math.sin(a) * (l / 2 + 0.0006), 0, a, Math.PI / 2))
  }
  place(bed, { in: [0.8, 0.81] }, [0, 0, 0], 0, g)
  place(new Parts().add(m.glass({ tint: '#f2f2ee', opacity: 0.05, rough: 0.012 }), plane(2 * fw - 0.006, 0.282)), { in: [0.82, 0.83] }, [x, y + 0.143, 0.291], 0, g)
  tape(stage, g, [x - fw + 0.06, y + 0.075, 0.2], [x + fw - 0.06, y + 0.075, 0.2], '#ff8b3d', 0.42, burn, [0, -0.25, 1])
}

function wetBar({ m, stage, M, frames, led, place, glow, style }: Kit) {
  const g = frames.bar.g, x0 = 1.13, L = 3.55 - x0, H = 0.87
  const look = { paint: M.cabinet, metal: M.brass, h: H, d: 0.6, on: glow('#fff0d8', 5), inside: glow('#e9dfc9', 0.22, { base: '#5f6568' }) }, units = [0.76, 0.46, L - 1.83]
  for (const bare of [true, false]) place(F.baseCabinets(stage, [{ w: units[0], kind: 'doors', sink: true }, { w: units[1], kind: 'drawers' }, { w: units[2], kind: 'door' }], { ...look, ends: [false, true], bare }), bare ? on(111, 112) : on(112), [x0 + 0.61, FF, 0], 0, g); for (const empty of [true, false]) place(F.baseCabinets(stage, [{ w: 0.61, kind: 'fridge', empty }], { ...look, ends: [true, false] }).add(M.cabinet, at(F.shaker(0.598, H - 0.001, 0.014, 0.07), 0.0005, H / 2, 0.299, 0, -Math.PI / 2)), empty ? on(112, 113) : on(113), [x0, FF, 0], 0, g)
  // Boxes set and joined first, a thin pattern of the top taken off them, stone, tile and grout; doors, pulls and the empty fridge only when the wet work is over, bottles last
  const birch = m.surface('birch'), put = (o: THREE.Object3D, pos: V3, a: number, b: number, rot: V3 = [0, 0, 0]) => { o.position.set(...pos); o.rotation.set(...rot); g.add(o); stage.show(o, pic(a), pic(b)) }; let ux = x0 + 0.61
  units.forEach((w, i) => { const [fr, inside] = fit.openBox({ w: w - 0.002, y0: FF, y1: FF + H, d: 0.6, toe: 0.1, mid: i === 0, drawers: i === 1 ? 3 : 0 }), o = new THREE.Group(); o.add(stage.mesh(fr, M.cabinet), stage.mesh(inside, birch)); put(o, [ux, 0, 0], 102 + i * 0.6, 111); ux += w })
  put(stage.mesh(box(0.018, H - 0.001, 0.58, { bevel: 0.001 }), M.cabinet), [x0 + 0.009, FF + H / 2, 0.29], 103, 112)
  // The day after grouting: fronts hung but no pulls yet, held shut with blue tape, the hole for each pull marked on it; board over the corner of the stone where everybody passes; the cooler still to come
  put(live.tapeMarks(stage, [[2.118, 0.815, 0.6004, 0.085, 0.07], [2.957, 0.79, 0.6004, 0.08, -0.05], [2.735, 0.833, 0.6004, 0.042, 0.02], [2.555, 0.672, 0.6004, 0.07, 1.62], [x0 + 0.1, 0.9, 0.6362, 0.075, 0.12]]), [0, 0, 0], 111, 112)
  const card = m.surface('drywall', { color: '#a9855a', rough: 1 }), cy = FF + H + 0.03, cx0 = x0 - 0.02; put(stage.mesh(merge([at(extrude([[0, 0], [0.15, 0], [0.142, 0.012], [0.012, 0.146], [0, 0.15]], 0.003, { bevel: 0.0004 }), cx0 - 0.002, cy + 0.0026, 0.632, -Math.PI / 2), at(box(0.138, 0.034, 0.003, { bevel: 0.0004 }), cx0 + 0.067, cy - 0.0125, 0.6338, -0.1), at(box(0.003, 0.034, 0.14, { bevel: 0.0004 }), cx0 - 0.0038, cy - 0.0125, 0.561, 0, 0, -0.1)]), card), [0, 0, 0], 111, 112)
  for (const x of [x0 + 1.37, x0 + 1.83]) put(fit.clamp(stage, 0.09), [x, FF + H - 0.03, 0.66], 102.6, 105); put(fit.level(stage, 0.9), [x0 + 1.5, FF + H + 0.001, 0.4], 103, 105); put(fin.stickPattern(stage, [x0 - 0.02, 0.002, x0 + L, 0.63], { seed: 2, notes: [['FRONT', x0 + 0.42, 0.61], ['SINK CL', x0 + 0.74, 0.611], ['WALL', x0 + 1.5, 0.045, 0]] }), [0, FF + H + 0.001, 0], 105, 106)
  // Quartz top with a real sink cut-out, tile to the soffit
  const top = wall(L + 0.02, 0.63, 0.03, [[0.78, 0.13, 1.2, 0.5]]); top.rotateX(-Math.PI / 2); const sx = x0 + 0.99
  const c = new Parts().add(M.quartz, at(metricUV(top, 'x'), x0 - 0.02, H + FF + 0.015, 0.63))
  c.put(F.basin(stage, 0.426, 0.376, 0.19, M.steel), [sx - 0.02, H + FF - 0.0005, 0.315])
  place(new Parts().add(M.brass, at(F.faucet(0.33), sx - 0.02, H + FF + 0.03, 0.075)), on(111), [0, 0, 0], 0, g)
  place(c, on(106), [0, 0, 0], 0, g); place(bench.sinkUnderside(stage, 0.426, 0.376, 0.19), on(107), [sx - 0.02, H + FF - 0.0005, 0.315], 0, g)
  const zel = m.surface('barTile', style === 'bar' ? { cA: '#33524a', cB: '#24403a', cC: '#6f6a5e' } : {}), y0 = H + FF + 0.03, full = LOW - y0, tile = skin(stage, panel(L, full), zel, [x0, y0, 0.009]); g.add(tile); stage.show(tile, pic(112))
  // cut round the two boxes until the cover plates hide them; on grouting day the sponge has come two thirds of the way
  const holes = BAR_BOXES.slice(0, 2).map(([x, y]): Opening => [x - x0 - 0.0315, y - y0 - 0.05, x - x0 + 0.0315, y - y0 + 0.05]), cut = skin(stage, panel(L, full, holes), zel); put(cut, [x0, y0, 0.009], 110, 112); put(live.groutHaze(stage, L, full, holes, '#a39d8d', 1.65, 6), [x0, y0, 0.0098], 110, 111)
  // four-inch tile, a few rows a day, mortar combed on ahead of it and spacers left in
  for (const [i, n] of [3, 7, 11].entries()) { const part0 = skin(stage, panel(L, n * 0.1, holes), zel, [x0, y0, 0.009]); g.add(part0); stage.show(part0, pic(107 + i), pic(108 + i)); const yt = y0 + n * 0.1, x1 = x0 + L * [0.86, 0.74, 0.92][i], y1 = Math.min(LOW - 0.02, yt + 0.26); put(fit.mortarBed(stage, x0 + 0.02, yt - 0.034, x1, y1, { z: 0.001, seed: 5 + i, end: 0.34, normal: 1.7 }), [0, 0, 0.003], 107 + i, 108 + i); put(fit.mortarStrokes(stage, x0 + 0.02, yt + 0.02, x1, y1, 5 + i, LOW - 0.012), [0, 0, 0.0028], 107 + i, 108 + i) } // the comb runs in under the last row; where the trowel was scraped off, thin strokes past the end of it
  fit.spacers(stage, g, Array.from({ length: 11 }, (_, j) => Array.from({ length: Math.floor(L / 0.1) - 1 }, (_, i) => [x0 + (i + 1) * 0.1, y0 + (j + 1) * 0.1] as V2)).flat().filter(([x, y]) => !holes.some((q) => x - x0 > q[0] && x - x0 < q[2] && y - y0 > q[1] && y - y0 < q[3])), { z: 0.0105, at: (_x, y) => pic(107 + (y > y0 + 0.75 ? 2 : y > y0 + 0.35 ? 1 : 0)), until: pic(110) })
  place(new Parts().add(zel, at(box(0.01, LOW - H - FF - 0.03, 0.01, { bevel: 0 }), x0, (LOW + H + FF + 0.03) / 2, 0.005)), on(110), [0, 0, 0], 0, g)
  const sh = new Parts(), dim = new Parts(), dark = m.plain({ color: '#ddd6c6', rough: 0.6 }), a = x0 + 0.24, b = 3.545, y1 = 1.4, y2 = 1.78, w = b - a, mid = (a + b) / 2
  for (const y of [y1, y2]) { sh.put(F.litShelf(M.oak, led, w, 0.25, 0.042, [y, y]), [mid, y, 0.0105]); dim.put(F.litShelf(M.oak, dark, w, 0.25, 0.042, [y, y]), [mid, y, 0.0105]); tape(stage, g, [a + 0.05, y - 0.009, 0.0195], [b - 0.05, y - 0.009, 0.0195], '#ffb877', 0.16, (p) => (p < pic(112) ? 0 : lit(p)), [0, -1, 0.12]) }
  place(dim, on(111, 112), [0, 0, 0], 0, g); place(sh, on(112), [0, 0, 0], 0, g) // up for a day before their light is connected
  const warm = style === 'bar' ? '#7f8f68' : '#ffc793' // lamp colour times tile colour
  g.add(glowLayer(stage, [...[[y1, 0.48], [y2, 0.34]].map(([y, h]) => at(wash(w, h, warm, { strength: 0.6, reach: 0.12, ends: 0.3, edge: 0 }), mid, y - 0.022, 0.0135, 0, 0, Math.PI)), at(wash(w, 0.4, warm, { strength: 0.55, reach: 0.12, ends: 0.3, edge: 0 }), mid, y2 + 0.022, 0.0135)], (p) => (p < pic(112) ? 0 : lit(p))))
  tape(stage, g, [x0 + 0.07, FF + H - 0.05, 0.535], [x0 + 0.54, FF + H - 0.05, 0.535], '#ffe9cc', 0.8, (p) => (p < pic(112) ? 0 : lit(p)), [0, -1, -0.45]) // lamp behind the head of the cooler door
  // While the wall is tiled and grouted the new stone lies under taped paper, sagging a little over the sink; pieces cut for the ends wait on it
  const over = bench.benchPaper(stage, L - 0.06, 0.585, { mud: '#b8b5ad', seed: 4, spots: 90, work: [[-0.75, -0.2, 0.3], [0.1, -0.22, 0.34], [0.8, -0.18, 0.3]], wet: [[0.35, 0.02, 0.11]], sag: [sx - 0.02 - x0 - L / 2, 0, 0.42, 0.37], joint: 0.3 }); put(over, [x0 + L / 2, H + FF + 0.0301, 0.322], 107, 111)
  // Bottles, glasses and bar tools: few of each, set down by hand and not by ruler
  const items = new THREE.Group(), r = rng(5), up = H + FF + 0.0305, s1 = y1 + 0.0212, s2 = y2 + 0.0212, clayware = F.glaze(stage)
  const o = F.bottles(stage, [
    { at: [a + 0.1, s1, 0.12], kind: 'whiskey', label: 0, turn: 0.35, fill: 0.62 }, { at: [a + 0.215, s1, 0.15], kind: 'gin', label: 2, turn: -0.2, fill: 0.7 }, { at: [a + 0.32, s1, 0.1], kind: 'amaro', label: 5, turn: 0.15 }, { at: [a + 0.41, s1, 0.155], kind: 'whiskey', label: 1, turn: -0.45, fill: 1.08 },
    { at: [b - 0.5, s1, 0.12], kind: 'burgundy', label: 4, turn: 0.2 }, { at: [b - 0.385, s1, 0.14], kind: 'bordeaux', label: 3, turn: -0.3 }, { at: [b - 0.19, s1, 0.13], kind: 'decanter' }, { at: [x0 + 1.62, up, 0.13], kind: 'bordeaux', label: 7, turn: 0.5, fill: 0.55, open: true }, { at: [x0 + 1.735, up, 0.185], kind: 'gin', label: 6, turn: 0.1, fill: 0.85 },
  ])
  F.glasses(stage, 'wine', [[a + 0.2, s2, 0.085], [a + 0.29, s2, 0.12], [a + 0.21, s2, 0.175]], items); F.glasses(stage, 'rocks', [[b - 0.55, s2, 0.1], [b - 0.462, s2, 0.112], [b - 0.505, s2, 0.19], [b - 0.415, s2, 0.195]], items)
  // Cutting boards leaning on the tile, a cocktail shaker, stoneware
  o.add(M.oak, at(box(0.27, 0.38, 0.02, { bevel: 0.005, grain: 'y' }), x0 + 0.2, up + 0.189, 0.057, -0.12)).add(m.surface('oakNatural', { color: '#94705a', rough: 1.1 }), at(box(0.2, 0.29, 0.018, { bevel: 0.005, grain: 'y', uv: [0.4, 0.1] }), x0 + 0.27, up + 0.1445, 0.092, -0.14, 0, 0.0))
  o.add(M.steel, at(lathe([[0, 0], [0.029, 0], [0.031, 0.003], [0.0405, 0.13], [0.0408, 0.134], [0.0395, 0.137], [0.037, 0.156], [0.026, 0.174], [0.0205, 0.18], [0.0205, 0.205], [0.018, 0.21], [0, 0.211]], 36, 0.5), x0 + 0.44, up, 0.17))
  o.add(clayware, at(F.pot('jar', 0.92, '#e2d9c6', '#a98462', { line: 0.26, seed: 21, speck: 0.05 }), a + 0.62, s1, 0.14), at(F.pot('urn', 0.8, '#5d6f66', '#6b5140', { line: 0.14, seed: 27 }), a + 1.05, s2, 0.14), at(F.pot('bowl', 1.15, '#ddd5c4', '#a98462', { line: 0.05, seed: 23, speck: 0.03 }), 3.2, up, 0.3)); for (let i = 0; i < 5; i++) o.add(clayware, at(F.pot('dish', 0.66 - (i > 2 ? 0.13 : 0), i % 2 ? '#d8cfbd' : '#cfc8b8', '#b59a78', { line: 0.2, seed: 30 + i }), a + 1.03 + (r() - 0.5) * 0.006, s1 + i * 0.0085, 0.135))
  o.put(F.heapFruit(stage, [[0, 0.0161], [0.046, 0.0184], [0.115, 0.0575], [0.161, 0.1]], 8, ['#d9b13a', '#7c9440'], 4), [3.2, up, 0.3])
  items.add(o.group(stage)); place(items, { in: [0.88, 0.905] }, [0, 0, 0], 0, g)
}

function island({ m, stage, M, place, glow }: Kit) {
  const x0 = -3.42, x1 = -1.41, z0 = 0.42, z1 = 1.02, h = 0.93, cx = (x0 + x1) / 2, L = x1 - x0, p = new Parts(), top = new Parts(), t = 0.04
  const slab = m.copy(M.quartz); slab.name = 'quartzVein'; top.add(slab, at(waterfall(L, z1 - z0, h - FF, t, [2.45, 0.9]), cx, FF, (z0 + z1) / 2))
  p.add(M.cabinet, at(box(L - 2 * t, h - t - FF, z1 - 0.7, { bevel: 0 }), cx, (h - t + FF) / 2, (z1 + 0.68) / 2)).add(M.void, at(box(L - 2 * t, 0.09, 0.02, { bevel: 0 }), cx, 0.055, 0.672))
  place(p, on(107)); place(top, on(107))
  const show = (o: THREE.Object3D, pos: V3, a: number, b: number) => { o.position.set(...pos); stage.group.add(o); stage.show(o, pic(a), pic(b)) }, ply = m.surface('birch')
  // cabinet boxes from the shop, open to the side of the bar, plain ply backs to the room; a second layer of plywood goes over the backs and carries the overhang
  const a0 = x0 + t, W3 = (L - 2 * t) / 3, H = h - t - FF - 0.002, y0 = FF + 0.001, birch = m.surface('birch', { normal: 0.4 }), zb = 0.6946
  const posts = [0, 1, 2].flatMap((i) => [a0 + i * W3 + 0.0105, a0 + (i + 1) * W3 - 0.0105]) // the sides of the boxes: there is wood to screw into
  show(stage.mesh(merge([0, 1, 2].flatMap((i) => { const c = a0 + (i + 0.5) * W3, w = W3 - 0.0008, d = z1 - 0.02 - zb - 0.0062, z = z1 - 0.02 - d / 2, b = (l: number, k: number, d: number, x: number, y: number, z: number) => at(box(l, k, d, { bevel: 0.0005, grain: k > l ? 'y' : 'x', uv: [i * 0.7, y] }), x, y0 + y, z); return [b(0.018, H, d, c - w / 2 + 0.009, H / 2, z), b(0.018, H, d, c + w / 2 - 0.009, H / 2, z), b(w - 0.036, 0.018, d, c, 0.1, z), b(w - 0.036, 0.018, d - 0.03, c, 0.45, z - 0.012), b(w - 0.036, 0.018, 0.09, c, H - 0.009, 0.95), b(w - 0.036, 0.018, 0.09, c, H - 0.009, zb + 0.052)] })), birch), [0, 0, 0], 102, 107)
  for (const i of [0, 1, 2]) show(stage.mesh(at(box(W3 - 0.0008, H, 0.006, { bevel: 0.0004, grain: 'y', uv: [i * 1.37 + 0.2, i * 0.6] }), a0 + (i + 0.5) * W3, y0 + H / 2, zb + 0.003), m.surface('birch', { normal: 0.4, color: ['#fbf3e6', '#efe2cd', '#f6ecda'][i] })), [0, 0, 0], 102, 107)
  // backs stapled to sides, bottom and stretcher; the number of each box in pencil and the shop's sticker; clamped together at the top until the first sheet is on
  const nails: FieldItem[] = [], nr = rng(12); for (const i of [0, 1, 2]) { const a = a0 + i * W3 + 0.0105, b = a0 + (i + 1) * W3 - 0.0105; for (let k = 0; k < 8; k++) for (const x of [a, b]) nails.push({ p: [x + (nr() - 0.5) * 0.006, y0 + 0.03 + k * 0.115 + (nr() - 0.5) * 0.02, zb - 0.0002], r: [0, 0, 1.57 + (nr() - 0.5) * 0.5] }); for (let k = 1; k < 5; k++) for (const y of [0.1, H - 0.01]) nails.push({ p: [a + ((b - a) * k) / 5 + (nr() - 0.5) * 0.03, y0 + y + (nr() - 0.5) * 0.005, zb - 0.0002], r: [0, 0, (nr() - 0.5) * 0.4] }) }
  stage.field(box(0.012, 0.0014, 0.0008, { bevel: 0 }), m.plain({ color: '#8d8a83', rough: 0.4, metal: 0.8 }), nails, { ...on(102, 107), castShadow: false })
  for (const i of [0, 1, 2]) { const q = stage.mesh(merge([fin.marker(['ISL-R', 'ISL-M', 'ISL-L'][i], 0.05, 0.0032, 20 + i), at(box(0.0022, 0.075, 0.0002, { bevel: 0 }), 0.3, 0.02, 0), ...[-1, 1].map((k) => at(box(0.0022, 0.032, 0.0002, { bevel: 0 }), 0.3 + k * 0.0095, 0.045, 0, 0, 0, k * 0.65))]), m.plain({ color: '#5d564e', rough: 0.95 })); q.castShadow = false; q.rotation.set(0, Math.PI, 0.04 * (i - 1)); show(q, [a0 + (i + 0.76) * W3, y0 + H * [0.7, 0.74, 0.66][i], zb - 0.0005], 102, 107) }
  for (const i of [1, 2]) { const q = fit.clamp(stage, 0.06); q.rotation.x = -Math.PI / 2; show(q, [a0 + i * W3, y0 + H + 0.012, 0.86 - 0.05 * i], 102, 104) }
  // sheathing goes on over the backs, screwed into the boxes, and stays: the oak and the stone cover it, nothing is painted first
  const S1 = 2 * W3 - 0.0015, S2 = L - 2 * t - S1 - 0.003, sheath = (x: number, w: number, a: number, o: Parameters<typeof fin.sheathed>[4]) => show(fin.sheathed(stage, w, H, posts.filter((q) => q > x - w / 2 - 0.01 && q < x + w / 2 + 0.01).map((q) => Math.max(-w / 2 + 0.012, Math.min(w / 2 - 0.012, q - x))), o), [x, y0 + H / 2, 0.688], a, 107)
  sheath(a0 + S1 / 2, S1, 103, { uv: [0.3, 0.4], stamp: [0.2, 0.18], marks: true, seed: 3 }); sheath(a0 + S1 + 0.003 + S2 / 2, S2, 104, { uv: [1.9, 1.1], color: '#f3e9da', seed: 5, marks: true })
  const end = fin.sheathed(stage, 0.32, H, [-0.147, 0.147], { uv: [1.2, 0.2], color: '#f8f0e4', seed: 7 }); end.rotation.y = -Math.PI / 2; show(end, [x1 - t + 0.0064, y0 + H / 2, 0.8545], 104, 107)
  // plywood deck with flat steel let into it for the overhang; the top is measured on that, then the stone comes
  const [df, dd] = fin.plyGeo(L - 2 * t, 0.316, 0.019, [0.5, 0.7]); for (const [q, c] of [[df, '#ffffff'], [dd, '#9a7a54']] as const) show(stage.mesh(q.rotateX(-Math.PI / 2), q === df ? m.surface('subfloor', fin.PLY(c)) : m.surface('pineOld', { color: c })), [cx, h - t - 0.0098, 0.8535], 104, 107)
  const irons = [a0 + 0.22, a0 + 0.72, a0 + 1.22, a0 + 1.72]; show(stage.mesh(merge(irons.map((x) => at(fin.flatBracket(), x, 0, 0))), m.surface('brushed', { color: '#6a6a69', rough: 1.6 })), [0, h - t - 0.0002, 0.71], 104, 200); stage.field(cyl(0.0075, 0.0075, 0.002, 16), m.plain({ color: '#8b8a84', rough: 0.4, metal: 0.8 }), irons.flatMap((x) => [0.74, 0.83, 0.91].map((z) => ({ p: [x + 0.012 * ((z * 100) % 2 ? 1 : -1), h - t + 0.0004, z] as V3 }))), { ...on(104, 107), castShadow: false })
  show(stage.mesh(at(box(L - 2 * t, 0.087, 0.0165, { bevel: 0.0008 }), cx, 0.0565, 0.6697), m.surface('drywall', { color: '#33302d', rough: 0.9 })), [0, 0, 0], 104, 300)
  show(fin.stickPattern(stage, [x0, z0, x1, z1], { seed: 4, notes: [['FRONT 10 O/H', cx + 0.2, z0 + 0.016, 1, Math.PI], ['LEG', x1 - 0.12, z0 + 0.016, 1, Math.PI], ['BACK', cx + 0.3, z1 - 0.046, 1, Math.PI]] }), [0, h - t + 0.0016, 0], 105, 106)
  // Meanwhile the new top is the tile setter's bench: board over the stone, a box of tile, mortar, laser on its stand behind
  // Paper taped over the stone first. Setting days: thinset in a small pail, notched trowel, tile, rinse water and sponge. Grouting day: the same place, other mud, a rubber float.
  const tile = m.surface('barTile'), y = h + 0.003, px = -2.4, pz = 0.735, mud = '#b8b5ad', cement = '#8d9091', set = (o: THREE.Object3D, x: number, z: number, ry: number, a: number, b: number, lift = 0) => { o.rotation.y = ry; show(o, [x, y - 0.001 + lift, z], a, b) }
  const paper = (day: number) => { const grouting = day > 0, o = bench.benchPaper(stage, 1.78, 0.485, { mud: grouting ? '#a3a39f' : mud, seed: 9, spots: grouting ? 95 : 60, joint: -0.44, work: [[0.72, 0.03, 0.17], [0.36, 0, 0.2]], flat: [[-1.68 - px, 0.8 - pz, 0.13], [-1.99 - px, 0.74 - pz, 0.17], [-2.3 - px, 0.68 - pz, 0.16], [-2.7 - px, 0.8 - pz, 0.19], [-3.04 - px, 0.73 - pz, 0.13]], rings: [[-1.68 - px, 0.8 - pz, 0.1], [-1.74 - px, 0.72 - pz, 0.1], [-3.0 - px, 0.77 - pz, 0.1]], wet: day > 1 ? [] : grouting ? [[-2.36 - px, 0.7 - pz, 0.13], [-3.0 - px, 0.75 - pz, 0.15]] : [[-3.0 - px, 0.75 - pz, 0.14]] }); o.rotation.y = 0.008; show(o, [px, h + 0.0001, pz], [107, 110, 111][day], [110, 111, 112][day]) }
  // the setter has crossed the floor paper with mortar on his boots
  show(bench.mudPrints(stage, [[-1.62, -0.36, 3.0, 1, 1], [-2.2, -0.24, 3.05, -1, 0.85], [-2.78, -0.44, 3.2, 1, 0.7], [-3.3, -0.36, 3.3, -1, 0.6], [-2.5, -0.62, 0.4, 1, 0.75], [-1.95, -0.58, 0.2, -1, 0.6]], '#bdb9af'), [0, FF + 0.0034, 0], 107, 111)
  paper(0); paper(1); paper(2); [38, 24, 11].forEach((left, i) => set(live.tileCarton(stage, m.plain({ color: '#ddd6c8', rough: 0.25, clearcoat: 0.5 }), { open: true, left, seed: 2 }), -2.72, 0.79, 0.12, 107 + i, 108 + i))
  // the day the fronts are hung: the box of pulls, the drill, the sheet that came with the faucet
  set(live.pullBox(stage, M.brass), -2.42, 0.76, 0.25, 111, 112); set(job.drill(stage), -3.02, 0.82, 2.7, 111, 112); set(live.leaflet(stage, 0), -1.93, 0.72, 0.35, 111, 112, 0.001)
  set(bench.pail(stage, { mud, dry: '#c0bdb5', tool: true, seed: 3 }), -1.68, 0.8, 2.5, 107, 110); set(bench.pail(stage, { mud: cement, dry: '#a9aaa6', level: 0.1, seed: 6 }), -1.68, 0.8, 2.2, 110, 111); set(bench.pail(stage, { mud: '#8b887f', water: true, level: 0.15, seed: 8 }), -3.04, 0.73, 1.2, 107, 111)
  for (const [n, a, b] of [[9, 107, 108], [5, 108, 110]]) show(stage.mesh(merge(Array.from({ length: n }, (_, i) => at(box(0.099, 0.009, 0.099, { bevel: 0.001, uv: [i * 0.1 + 0.05, 0.05] }), Math.floor(i / 5) * 0.125, 0.005 + (i % 5) * 0.0094, (i % 3) * 0.004, 0, (i % 4) * 0.05))), tile), [-2.36, y, 0.68], a, b)
  set(bench.notchedTrowel(stage, mud, '#c0bdb5'), -1.99, 0.74, 1.9, 107, 110); set(bench.groutFloat(stage, '#a3a5a3'), -2.0, 0.74, 0.7, 110, 111); set(bench.sponge(stage, '#8f897a'), -2.36, 0.7, 0.35, 110, 111)
  // The laser stands in the aisle behind and looks into the corner, so one level line runs along both walls
  // It is the same height everywhere but lies on whatever is there: wall, casing, the stiles and sunk panels of the door, and round the end of the shelves
  const leaf = [[0, 0], [0.112, 0], [0.1235, -0.0092], [0.1325, -0.0094], [0.162, -0.0018], [0.272, -0.0018], [0.3015, -0.0094], [0.3105, -0.0092], [0.322, 0]], pw = 0.308, onDoor = [...leaf, ...leaf.slice(1).map(([a, b]) => [a + pw, b]), [0.742, 0]].map(([a, b]) => [0.199 + a, b - 0.0008])
  const beam = [[0.003, 0.0036], [0.1042, 0.0036], [0.1042, 0.0192], [0.1808, 0.0192], [0.1808, 0.0012], [0.196, 0.0012], ...onDoor, [0.944, 0.0012], [0.9592, 0.0012], [0.9592, 0.0192], [1.0358, 0.0192], [1.0358, 0.0036], [1.128, 0.0036], [1.128, 0.0145], [3.546, 0.0145]].map(([u, v]): V3 => [ST.x1 - u, 1.217, MECH - v]).concat([[R[0] + 0.004, 1.217, 0.4212], [R[0] + 0.2922, 1.217, 0.4212], [R[0] + 0.2922, 1.217, 0.4005]])
  show(fit.tripod(stage, 1.15, -0.72), [-2.55, FF, 1.5], 107, 110); show(fit.laser(stage, beam.slice(1).map((q, i): [V3, V3] => [beam[i], q]), '#b81d12'), [0, 0, 0], 107, 110)
  const n = Math.floor((L - 2 * t) / 0.042), sl: FieldItem[] = Array.from({ length: n }, (_, i) => ({ p: [x0 + t + (i + 0.5) * ((L - 2 * t) / n), (h - t + 0.1) / 2, 0.67], in: on(104 + (i / n) * 2.4).in }))
  stage.field(box(0.03, h - t - 0.1, 0.022, { bevel: 0.003, grain: 'y' }), M.oak, sl, { uvJitter: [2.4, 0.6] }); stage.field(box((L - 2 * t) / n + 0.0002, h - t - 0.1, 0.0012, { bevel: 0 }), m.surface('drywall', { color: '#423e3b', rough: 0.94 }), sl.map((q) => ({ p: [q.p[0], q.p[1], 0.681] as V3, in: q.in })), { castShadow: false }) // black felt the slats come glued to
  const seat = m.surface('leather', { cA: '#96633c', cB: '#754926', sheen: 0.2 })
  const st = new Parts(), one = F.stool({ seat, frame: m.plain({ color: '#191a1b', rough: 0.34, metal: 0.5 }) }); [cx - 0.61, cx, cx + 0.6].forEach((x, i) => st.put(one, [x, FF, 0.36 + (i % 2) * 0.025], [-0.14, 0.05, 0.19][i])); place(st, { in: part(T.furnish as Win, 5, 10, 0.4) })
  // Pendants under the oak beam
  const gl = Object.assign(glow('#ffd9ac', 7), { name: 'bulb' }), hang = [cx - 0.5, cx + 0.5], globe = m.glass({ tint: '#efe9dc', opacity: 0.2, rough: 0.012 }), lampGlass = lathe([[0.0215, 0], [0.0225, -0.012], [0.045, -0.024], [0.078, -0.05], [0.0965, -0.085], [0.1, -0.118], [0.094, -0.148], [0.079, -0.172], [0.077, -0.1735]], 48, 1.4)
  const pendants = (gl: LitMaterial) => { const pd = new Parts(); for (const x of hang) pd.add(M.brass, at(lathe([[0, 0], [0.055, 0], [0.055, -0.006], [0.05, -0.014], [0.012, -0.018], [0.006, -0.03], [0, -0.03]].reverse() as [number, number][], 32, 0.5), x, LOW - 0.121, BEAM), at(cyl(0.0032, 0.0032, 0.32, 8), x, LOW - 0.31, BEAM), at(lathe([[0, 0.03], [0.008, 0.028], [0.016, 0.012], [0.024, 0.004], [0.0245, -0.014], [0.018, -0.016], [0.0165, -0.034], [0, -0.034]].reverse() as [number, number][], 28, 0.5), x, LOW - 0.478, BEAM)).add(gl, at(lathe([[0.0125, 0], [0.013, -0.012], [0.02, -0.028], [0.0285, -0.046], [0.03, -0.06], [0.026, -0.075], [0.014, -0.0865], [0, -0.089]].reverse() as [number, number][], 24, 1.2), x, LOW - 0.512, BEAM)).add(globe, at(lampGlass.clone(), x, LOW - 0.482, BEAM)); return pd }
  place(pendants(gl), on(112)); place(pendants(m.plain({ color: '#efe8da', rough: 0.35 })), on(111, 112)) // hung once the dusty work is over, a day in their bags and without power; capped wires until then
  hang.forEach((x, i) => show(live.lampBag(stage, 0.118, 0.262, 3 + i), [x, LOW - 0.436, BEAM], 111, 112))
  for (const x of hang) { const w = demo.whip(stage); w.rotation.x = Math.PI; show(w, [x, LOW - 0.121, BEAM], 100, 111) }
  const tr = new Parts().add(M.oak, at(lathe([[0, 0], [0.17, 0], [0.18, 0.008], [0.18, 0.028], [0.172, 0.028], [0.168, 0.012], [0, 0.012]], 48), -2.3, h, 0.76)).add(F.glaze(stage), at(F.pot('urn', 1.02, '#d9cfba', '#8f6a4c', { line: 0.42, seed: 31, speck: 0.05 }), -2.36, h + 0.012, 0.79))
  // Two cut branches with their leaves, leaning on the rim, feet down in the vase; drawn stems only where the scans are not loaded
  const bunch = bench.cutBranches(stage, [['branch-f', 0.62, 0.006, -0.004, 0.6, [0.06, 0, -0.16]], ['branch-g', 0.68, -0.012, 0.007, 2.1, [-0.1, 0, 0.13]]], 0.216, 0.05)
  if (bunch) place(bunch, { in: [0.885, 0.91] }, [-2.36, h + 0.026, 0.79]); else tr.add(m.plain({ color: '#7d8a5c', rough: 0.8 }), at(F.branches(9, 0.42, 5), -2.36, h + 0.2, 0.79))
  place(tr, { in: [0.885, 0.91] })
}

function living(k: Kit) {
  const { m, stage, M, place, glow } = k, W = T.furnish as Win, win = (i: number): Win => part(W, i, 10, 0.4)
  const linen = m.surface('linen', { color: '#c0b6a5', scale: 1.4, sheen: 0.2 }), boucle = m.surface('boucle', { color: '#d9d0c1', sheen: 0.3, scale: 0.7, normal: 0.75 }), clayware = F.glaze(stage)
  place(new Parts().add(m.surface('rugTrellis'), box(3.24, 0.014, 2.54, { bevel: 0.004, grain: 'z' })).add(m.surface('linen', { color: '#a89c8a' }), ...[-1, 1].flatMap((s) => [at(box(3.3, 0.015, 0.03, { bevel: 0.003 }), 0, 0.0005, s * 1.285), at(box(0.03, 0.015, 2.54, { bevel: 0.003 }), s * 1.635, 0.0005, 0)])), { in: win(0) }, [-1.5, FF + 0.007, -1.72])
  // Sofa under the window with the chaise at the near end, two swivel chairs opposite
  const sofa = { len: 2.95, chaise: 1.78, press: 0.021 }, SX = -2.35, SZ = -3.45
  place(F.weave(F.sectional(stage, { ...sofa, fabric: linen, leg: M.black }), 0.42, linen), { in: win(1) }, [SX, FF, SZ])
  place(new Parts().put(F.barrelChair(stage, boucle, 1), [-2.42, 0, -0.64], Math.PI - 0.46).put(F.barrelChair(stage, boucle, 4), [-1.1, 0, -0.72], Math.PI + 0.34), { in: win(4) }, [0, FF + 0.012, 0])
  // Pillows: velvet, wool and linen, three sizes, every one squashed its own way
  const soft = new Parts(), velvet = (c: string, name: 'linen' | 'boucle' = 'linen') => { const q = m.copy(m.surface(name, { color: c, scale: 0.8, normal: 0.6 })); q.name = 'wool'; return q }, rust = velvet('#9a5f3c'), olive = velvet('#62684f'), wool = m.surface('boucle', { color: '#d3c7b3', sheen: 0.3, scale: 0.7, normal: 0.75 }), sand = velvet('#b9a88c')
  const pil = (mat: LitMaterial, w: number, h: number, x: number, y: number, z: number, tilt: number, ry: number, roll: number, f: F.PillowForm, t = 0.17) => { const g = F.pillow(w, h, t, x * 7 + z, { n: 40, ...f }); g.rotateZ(roll); g.rotateX(tilt); g.rotateY(ry); soft.add(mat, g.translate(x, y, z)) }
  pil(rust, 0.55, 0.55, -1.88, 0.735, -2.955, -0.27, 0.32, 0.03, { chop: 1, twist: 0.4, cord: 0.003 }, 0.19); pil(wool, 0.5, 0.5, -1.47, 0.7, -2.915, -0.34, 0.06, -0.05, { chop: 0.35, slump: 0.55, twist: -0.4 }, 0.2); pil(olive, 0.46, 0.46, -1.74, 0.67, -2.755, -0.42, 0.36, 0.06, { chop: 0.9, slump: 0.25, cord: 0.003 }, 0.15)
  pil(sand, 0.5, 0.5, -0.17, 0.705, -2.95, -0.3, -0.06, 0.04, { chop: 0.8, slump: 0.35, twist: 0.45 }, 0.19); pil(olive, 0.55, 0.55, 0.21, 0.73, -2.93, -0.27, -0.34, -0.04, { chop: 0.6, slump: 0.2, twist: -0.3, cord: 0.003 }, 0.19); pil(rust, 0.5, 0.31, -0.02, 0.625, -2.745, -0.5, -0.2, 0.05, { chop: 0.25, slump: 0.3, cord: 0.003 }, 0.14)
  // Woven throw, dropped rather than folded, over the near side of the chaise
  const seat = F.chaiseTop(sofa), cloth = m.surface('linen', { side: THREE.DoubleSide, sheen: 0.3, scale: 1.4, vertexColors: true }); soft.put(F.weave(new Parts().add(cloth, F.throwBlanket({ top: (x, z) => seat(x - SX, z - SZ), edge: SX + sofa.len + 0.0085, from: SX + sofa.len - 0.83, z: SZ + 1.36, width: 0.58, hem: 0.2, turn: 0.2, seed: 7, color: '#b79a76', band: '#e2d8c4' })), 0.3))
  place(soft, { in: part(W, 7, 10, 0.3) }, [0, FF, 0])

  // Drum table with a stone top, small black one between the chairs
  const tb = new Parts().put(F.drumTable({ r: 0.5, h: 0.37, body: M.oak, top: m.surface('marbleGreige') }), [-1.42, 0, -1.78]).put(F.drumTable({ r: 0.2, h: 0.48, body: M.black, top: M.black }), [-1.76, 0, -0.62])
  tb.put(F.bookStack(stage, 3, 1), [-1.55, 0.37, -1.66], 0.5).add(clayware, at(F.pot('flask', 1.12, '#8b9a92', '#a9825f', { line: 0.12, seed: 41 }), -1.24, 0.37, -1.96), at(F.pot('dish', 0.8, '#e3dbca', '#b08a64', { line: 0.25, seed: 43, speck: 0.03 }), -1.17, 0.37, -1.6)).add(m.plain({ color: '#8a7a58', rough: 0.9 }), at(F.branches(8, 0.5, 9), -1.24, 0.63, -1.96)).add(M.brass, at(cyl(0.026, 0.026, 0.09, 28, 'y', 0.003), -1.72, 0.525, -0.58))
  place(tb, { in: win(3) }, [0, FF + 0.014, 0])
  lampOn(k, F.floorLamp({ metal: M.brass, shade: glow(...SHADE), hem: m.plain({ color: '#d8cbb2', rough: 0.9 }), h: 1.6 }), F.FLOOR_SHADE, 1.48, win(5), [-3.02, FF, -3.5], 0)
}
/** Cloth of a lit shade away from the bulb: no brighter than a sunlit wall */
const SHADE: [string, number, { side: THREE.Side; base: string }] = ['#ffb45d', 0.3, { side: THREE.DoubleSide, base: '#b3a286' }]
/** A lamp with its bulb at height `y`: brightest there, softer toward the rims, and light thrown out above and below the shade */
function lampOn({ stage, place }: Kit, p: Parts, size: [number, number, number], y: number, t: Win, pos: V3, ry: number, bulb: V3 = [0, y, 0], power = 20) {
  const on = (q: number) => (q < t[1] ? 0 : lit(q)), o = p.group(stage); o.add(glowLayer(stage, [at(F.shadeGlow(...size, '#ffb968', 2.3), bulb[0], y, bulb[2])], on)); place(o, { in: t }, pos, ry)
  for (const k of [-1, 1]) tape(stage, o, [bulb[0] - 0.03, y + 0.02 * k, bulb[2] + (k < 0 ? 0.05 : 0)], [bulb[0] + 0.03, y + 0.02 * k, bulb[2] + (k < 0 ? 0.05 : 0)], '#ffc68e', power, on, [0, k, 0]) // up and down past the socket: the shade keeps the rest
}

/** Shared by every style: console, lamp and art on the stair wall, plants, drapes. */
function dressing(k: Kit) {
  const { m, stage, M, place, glow, density } = k, W = T.furnish as Win, win = (i: number): Win => part(W, i, 10, 0.4), cer = m.surface('plaster', { color: '#e9e3d6' })
  const piles = [F.bookStack(stage, 3, 3), F.bookStack(stage, 3, 6)], cs = new Parts().put(F.consoleTable({ w: 1.35, wood: M.oak, metal: M.black })).put(F.tableLamp({ base: cer, metal: M.brass, shade: glow(...SHADE), h: 0.6 }), [-0.44, 0.76, 0]).put(piles[0], [0.3, 0.76, 0], 0.2).put(piles[1], [-0.36, 0.182, 0], 0.1).add(M.black, at(F.vase('bowl', 0.7), 0.3, 0.76 + F.stackTop(piles[0]), 0)).add(F.glaze(stage), at(F.pot('gourd', 1.05, '#d8cdb6', '#a07c5c', { line: 0.18, seed: 51, speck: 0.04 }), 0.32, 0.182, 0))
  const k6 = 0.6 / 0.62, [t0, t1, th] = F.TABLE_SHADE; lampOn(k, cs, [t0 * k6, t1 * k6, th * k6], 0.76 + 0.49 * k6, win(5), [0.45, FF, 2.66], Math.PI, [-0.44, 0.76 + 0.49 * k6, 0], 16)
  place(F.framedArt(stage, 0.86, 1.02, m.surface('artField', { scale: 0.7 }), M.oak), { in: win(9) }, [2.52, 1.42, 0], 0, k.frames.stair.g)
  place(F.plant(stage, { kind: 'olive', h: 1.75, seed: 3, density }), { in: win(8) }, [3.58, FF, -3.25])
  place(F.plant(stage, { kind: 'fig', h: 1.4, seed: 5, density, pot: M.black }), { in: win(8) }, [-0.36, FF, 2.52])
  const dp = m.surface('linen', { color: k.style === 'bar' ? '#8f8676' : '#e6dfd2', scale: 1.2, side: THREE.DoubleSide }), dr = new Parts()
  for (const [x, w] of [[0.84, 0.36], [3.1, 0.4]]) dr.add(dp, F.curtain(w, 2.16, 5).translate(x, FF + 0.006, -3.68))
  dr.add(M.brass, at(cyl(0.011, 0.011, 2.78, 14, 'x'), 1.99, 2.185, -3.68), at(new THREE.SphereGeometry(0.02, 16, 12), 0.6, 2.185, -3.68), at(new THREE.SphereGeometry(0.02, 16, 12), 3.38, 2.185, -3.68))
  place(dr, { in: win(6) })
}

/** Style "bar": stone-front bar, pool table under a brass light, leather chairs. */
function games({ m, stage, M, frames, place, glow, shade }: Kit) {
  const W = T.furnish as Win, x0 = -3.5, x1 = -1.29, z0 = 0.62, z1 = 1.02, h = 1.06, cx = (x0 + x1) / 2, L = x1 - x0, stone = m.surface('ledgestone'), top = m.surface('marbleGreige', { color: '#7d766c', rough: 0.8 }), brass = M.brass
  const b = new Parts().add(stone, at(box(L, h - FF, 0.05, { bevel: 0, grain: 'x' }), cx, (h + FF) / 2, z0 + 0.025), ...[x0, x1].map((x) => at(box(0.05, h - FF, z1 - z0, { bevel: 0, uv: [x, 0.3] }), x, (h + FF) / 2, (z0 + z1) / 2)))
  b.add(M.cabinet, at(box(L - 0.06, h - FF - 0.1, z1 - z0 - 0.08, { bevel: 0 }), cx, (h + FF) / 2 + 0.04, (z0 + z1) / 2 + 0.03)).add(top, at(box(L + 0.12, 0.05, 0.72, { bevel: 0.004, grain: 'x' }), cx, h + 0.025, 0.72))
  b.add(brass, at(cyl(0.019, 0.019, L, 20, 'x', 0.003), cx, 0.19, z0 - 0.13)); for (const x of [-3.3, cx, -1.5]) b.add(brass, tube([[x, 0.19, z0 - 0.13], [x, 0.13, z0 - 0.1], [x, 0.1, z0]], 0.011, { radial: 12 }))
  b.put(F.bookStack(stage, 2, 9, ['#2c2622', '#6a4a33']), [-1.6, h + 0.05, 0.72], 0.3).add(m.plain({ color: '#e9e2d0', rough: 0.4 }), at(F.vase('bowl', 0.8), -2.7, h + 0.05, 0.75))
  place(b, { in: part(T.built as Win, 2, 8, 0.4) })
  stage.group.add(glowLayer(stage, [at(wash(L - 0.02, 0.75, '#a87a4e', { strength: 0.32, reach: 0.18 }), cx, h - 0.012, z0 - 0.003, 0, Math.PI, Math.PI)], lit))
  const seat = m.surface('leather', { cA: '#7a4a2a', cB: '#57331d', sheen: 0.2 }); const st = new Parts(), one = F.stool({ seat, frame: brass, h: 0.76 }); [-3.12, -2.42, -1.72].forEach((x, i) => st.put(one, [x, FF, 0.24], (i - 1) * 0.12)); place(st, { in: part(W, 5, 10, 0.4) })
  F.glasses(stage, 'rocks', [[-2.3, h + 0.05, 0.62], [-2.18, h + 0.05, 0.68]], stage.group)

  // Pool table with a long brass light over it
  place(F.poolTable(stage, { wood: m.surface('walnut', { color: '#c4a68c' }), cloth: m.surface('linen', { color: '#2d6152', scale: 0.5 }), metal: brass }), { in: part(W, 1, 10, 0.4) }, [-1.35, FF, -1.7])
  const pl = new Parts(), bulb = glow('#ffd6a2', 7)
  pl.add(brass, at(cyl(0.014, 0.014, 1.7, 18, 'x', 0.003), 0, 1.86, 0), at(box(0.5, 0.012, 0.06, { bevel: 0.003 }), 0, HIGH - 0.008, 0)); for (const x of [-0.6, 0.6]) pl.add(brass, at(cyl(0.0035, 0.0035, HIGH - 1.86, 8), x * 0.35, (HIGH + 1.86) / 2, 0))
  for (const x of [-0.62, 0, 0.62]) pl.add(brass, at(cyl(0.012, 0.03, 0.05, 20, 'y', 0.003), x, 1.83, 0), at(lathe([[0.035, 0], [0.075, -0.02], [0.125, -0.075], [0.135, -0.11], [0.131, -0.11], [0.12, -0.075], [0.07, -0.025], [0.035, -0.006]], 40, 0.8), x, 1.81, 0)).add(bulb, at(new THREE.SphereGeometry(0.045, 24, 16), x, 1.745, 0))
  place(pl, { in: [0.84, 0.86] }, [-1.35, 0, -1.7])
  // Cue rack beside the window and a reading corner
  const c = new Parts().add(M.oak, ...[0.62, 1.52].map((y) => at(box(0.62, 0.05, 0.05, { bevel: 0.004, grain: 'x' }), 0, y, 0.03)), at(box(0.62, 0.02, 0.09, { bevel: 0.003, grain: 'x' }), 0, 0.6, 0.05)); for (let i = 0; i < 5; i++) c.add(m.surface('oakNatural'), at(cyl(0.0062, 0.0145, 1.44, 12, 'y', 0.001), -0.22 + i * 0.11, 1.33, 0.05))
  place(c, { in: part(W, 6, 10, 0.4) }, [1.62, 0, 0], 0, frames.n.g)
  place(F.barrelChair(stage, seat), { in: part(W, 3, 10, 0.4) }, [-3.45, FF, -3.1], 0.75); place(F.floorLamp({ metal: brass, shade, h: 1.6 }), { in: part(W, 5, 10, 0.4) }, [-2.72, FF, -3.45])
}

/** Style "gym": rubber floor, mirror wall, free weights and a glass-front cedar sauna. */
function gym({ m, stage, M, frames, place, glow, density }: Kit) {
  const W = T.furnish as Win, B = T.built as Win, win = (i: number): Win => part(W, i, 10, 0.4), y = FF + 0.012, frame = m.plain({ color: '#1a1b1d', rough: 0.45, metal: 0.4 }), rubber = m.plain({ color: '#17181a', rough: 0.75 }), steel = M.steel
  const mat = new Parts().add(m.surface('rubberFleck'), at(box(5.0, 0.012, 4.3, { bevel: 0 }), -1.64, FF + 0.002 + 0.006, -1.64)).add(steel, at(box(0.03, 0.013, 4.3, { bevel: 0.003 }), 0.875, FF + 0.007, -1.64), at(box(5.03, 0.013, 0.03, { bevel: 0.003 }), -1.625, FF + 0.007, 0.525)); place(mat, { in: part(B, 0, 8, 0.4) })
  // Mirror wall in three panels between oak slats, light washing down from a slim valance
  const g = frames.w.g, a = 3.42, b = 7.02, mh = 2.0, my = 0.13 + mh / 2, mc = (a + b) / 2, mw = b - a
  const mir = new Parts().add(m.plain({ color: '#dfe3e1', rough: 0.02, metal: 1 }), at(box(mw, mh, 0.012, { bevel: 0 }), mc, my, 0.008)).add(frame, ...[1, 2].map((i) => at(box(0.004, mh, 0.002, { bevel: 0 }), a + (mw * i) / 3, my, 0.0165)), at(box(mw + 0.03, 0.02, 0.03, { bevel: 0.003 }), mc, 0.12, 0.015)); place(mir, { in: part(B, 1, 8, 0.4) }, [0, 0, 0], 0, g)
  if (density >= 0.7) { const r = new PlanarReflection(new THREE.PlaneGeometry(mw - 0.004, mh - 0.004), stage, { res: 1024, tint: '#e6ebe8' }); r.position.set(mc, my, 0.0155); stage.add(r, { in: part(B, 1, 8, 0.4) }, g) }
  const sl: FieldItem[] = [], sx = [[2.92, a - 0.02], [b + 0.02, 7.56]]; sx.forEach(([p, q]) => { const n = Math.floor((q - p) / 0.042); for (let i = 0; i < n; i++) sl.push({ p: [p + (i + 0.5) * ((q - p) / n), LOW / 2, 0.026], in: part(B, 2 + i / n, 8, 0.4) }) })
  stage.field(box(0.028, LOW - 0.03, 0.018, { bevel: 0.002, grain: 'y' }), M.oak, sl, { uvJitter: [2.4, 0.6] }, g); place(new Parts().add(M.void, ...sx.map(([p, q]) => at(box(q - p, LOW, 0.014, { bevel: 0 }), (p + q) / 2, LOW / 2, 0.008))), { in: part(B, 1, 8, 0.3) }, [0, 0, 0], 0, g)

  const pad = m.surface('leather', { cA: '#2c2d2f', cB: '#1d1e20' })
  place(F.powerRack(stage, { frame, steel, rubber }), { in: win(1) }, [-2.75, y, -3.05]); place(F.gymBench({ frame, pad }), { in: win(3) }, [-2.75, y, -2.35])
  place(F.dumbbellRack({ frame, steel, rubber, w: 1.9 }), { in: win(2) }, [-3.72, y, -0.78], Math.PI / 2)
  place(F.treadmill(stage, { frame, steel, glow: glow('#7fc3e8', 1.6) }), { in: win(4) }, [0.35, y, -3.15], -Math.PI / 2)
  const sm = new Parts(), sage = m.plain({ color: '#7f8f7e', rough: 0.85 }), clay = m.plain({ color: '#b97a55', rough: 0.85 })
  sm.add(sage, at(box(0.62, 0.006, 1.75, { bevel: 0.002 }), -0.75, 0.003, -0.55, 0, 1.15)).add(clay, at(cyl(0.075, 0.075, 0.45, 28, 'x', 0.006), -1.35, 0.075, 0.22, 0, 0.35)).add(m.plain({ color: '#c9cdca', rough: 0.35 }), at(new THREE.SphereGeometry(0.31, 40, 28), -3.22, 0.305, 0.36))
  ;[[-2.35, 0.27, 0.105], [-2.05, 0.3, 0.095], [-1.78, 0.27, 0.085]].forEach(([x, z, r]) => sm.add(rubber, at(F.kettlebell(r), x, 0, z, 0, 0.4)))
  place(sm, { in: win(7) }, [0, y, 0])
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
  place(s, { in: part(W, 2, 8, 0.5) })
  const gl = new Parts().add(m.glass({ tint: '#e6d8c6', opacity: 0.1 }), at(plane(L - 0.08, h - 0.05), cx, h / 2, z0 + 0.02)).add(M.black, ...[-0.36, 0.36].map((q) => at(box(0.006, h - 0.05, 0.014, { bevel: 0 }), cx + 0.1 + q, h / 2, z0 + 0.02)), at(cyl(0.012, 0.012, 0.6, 16), cx - 0.18, 1.05, z0 - 0.025), ...[0.78, 1.32].map((q) => at(cyl(0.007, 0.007, 0.045, 10, 'z'), cx - 0.18, q, z0)))
  place(gl, { in: part(W, 5, 8, 0.4) })
  const w1 = { strength: 1, reach: 0.22 }; stage.group.add(glowLayer(stage, [at(wash(L - 0.12, 0.5, '#b98254', w1), cx, 1.27, z1 - 0.019, 0, Math.PI, 0), at(wash(L - 0.12, 0.36, '#b98254', w1), cx, 0.84, z1 - 0.55, 0, Math.PI, Math.PI), at(wash(L - 0.12, 0.38, '#b98254', w1), cx, 0.4, z1 - 0.89, 0, Math.PI, Math.PI)], lit))
}


// ---- light, cameras, notes ---------------------------------------------------------------------------

const OLD: CamKey[] = [
  { p: 0, pos: [3.95, 1.55, -0.5], look: [-3, 1.24, 0], fov: 52, exposure: 3.4, blur: 0.05 },
  { p: 0.1, pos: [3.7, 1.55, -0.85], look: [-3, 1.2, 0.1], fov: 52, exposure: 3.4, blur: 0.05 },
  { p: 0.2, pos: [3.6, 1.95, -1.7], look: [-1.5, 0.15, 0.05], fov: 54, exposure: 3.4, blur: 0 },
  { p: 0.28, pos: [3.65, 1.9, -1.8], look: [-1.6, 0.35, 0.1], fov: 54, exposure: 3.4, blur: 0 },
  { p: 0.36, pos: [3.75, 1.6, -1.5], look: [-2.4, 0.95, 0.1], fov: 54, exposure: 3.2, blur: 0.04 },
  { p: 0.5, pos: [3.5, 1.55, -1.75], look: [-3.2, 1.15, 0.5], fov: 54, exposure: 2.6, blur: 0.05 },
]
function story({ stage, style }: Kit): SceneInstance {
  blueprint(stage, {
    window: [0.13, 0.335], fade: [0.2981, 0.3005], thickness: 0.008, // gone when the first blanket comes down
    volumes: [[-4.13, 0.004, -3.7, -3.85, LOW, 0.4], [-4.13, 0.004, 1.82, -1.72, 0.9, MECH], [-3.42, 0.004, 0.42, -1.41, 0.93, 1.02], [-4.13, 0.004, MECH, ST.x1, LOW, 3.78], [-2.35, 0.004, -3.45, 0.6, 0.75, -2.49], [TRAY.x0, LOW, TRAY.z0, TRAY.x1, LOW + 0.01, TRAY.z1]],
    dims: [{ a: [-3.0, 0.006, -3.7], b: [-3.0, 0.006, 0.4], text: "13'-6\"" }, { a: [1.3, 0.006, -3.75], b: [1.3, 0.006, 3.75], text: "24'-11\"" }, { a: [-3.42, 0.006, 0.12], b: [-1.41, 0.006, 0.12], text: "6'-7\"" }],
  })
  const lamps = (p: number): Lamp[] => {
    const l: Lamp[] = [], on = lit(p), bulbs = p < pic(DARK) ? 1 : 0, work = p < pic(42) || p >= pic(89) ? 0 : 1 - 0.4 * seg(p, 0.69, 0.7), mid = (p < pic(89) ? 0.4 * seg(p, 0.69, 0.7) : 1) * (1 - on)
    if (on > 0) {
      const c = '#ffecd8', a = (pos: V3, target: V3, intensity: number, shadow = false, angle = 0.95, color = c, stand = true) => l.push({ pos, target, intensity: intensity * on, shadow, angle, color, penumbra: 0.9, stand })
      if (style === 'bar') a([-1.35, 1.7, -1.7], [-1.35, 0, -1.7], 6.5, true, 1.25, '#ffe0b8', false); else a([-1.6, 2.44, -1.45], [-1.6, 0, -1.55], 17, true, 1.15); a([-2.7, 2.18, 1.3], [-2.8, 1.0, 2.3], 11, true, 1.15); a([1.9, 2.44, -0.6], [1.7, 0, -0.7], 13, true, 1.2)
      a([-3.35, 2.2, -2.75], [-4.05, 0.8, -2.85], 7); a([-3.35, 2.2, -0.45], [-4.05, 0.8, -0.35], 7); a([0.4, 2.2, 1.75], [0.4, 0.6, 2.85], 8); a([-0.2, 2.2, -2.7], [-0.4, 0, -3.3], 7)
      if (style === 'gym') a([-3, 2.08, 1.5], [-3, 0.4, 2.1], 11, false, 1.2, '#ffd9b0', false); else a([3.1, 2.2, 1.6], [2.4, 0, 2.9], 7)
    } else {
      // bare bulbs: a pool on the slab and a hot spot on the joists over each; next to a work light they hardly count
      const dim = work > 0 ? 0.3 : 1; if (bulbs) BULBS.forEach(([x, z]) => l.push({ pos: [x, 2.37, z], target: [x, 0, z], intensity: 15 * dim, shadow: true, angle: 1.5, penumbra: 0.35, color: '#ffe0bc', distance: 9 }, { pos: p < pic(57) ? [x, 2.365, z] : [x + 0.15, 2.28, z - 0.03], target: p < pic(57) ? [x, 3, z] : [x + 0.15, 3, z - 0.03], intensity: 3.4 * dim, /* later a little to our side, or the bulb itself shades its white holder */ angle: 1.5, penumbra: 0.3, color: '#ffd9ab', distance: 3 }))
      // a wide lamp by the door; the other on its tripod low beside the job: down into the trench, then along the new framing, and round to the far wall for the boards
      const dig = p >= pic(47.5) && p < pic(58), boards = p >= pic(73.5), framing = p >= pic(58) && !boards
      if (work > 0) { l.push({ pos: [2.8, 1.5, -2.75], target: [-2.4, 1.0, 0.2], intensity: (dig ? 6 : framing ? 11 : 32) * work, shadow: true, angle: 1.0, color: '#fff0da', distance: 14 }); l.push(framing ? { pos: [-0.66, 1.69, 1.7], target: [-3.95, 0.8, 0.62], intensity: 26 * work, shadow: true, angle: 1.22, penumbra: 0.5, color: '#fff1de', distance: 11 } : { pos: [-0.62, 1.7, 1.62], target: boards ? [-2.8, 1.3, -1.6] : [-2.85, 0, 0.45], intensity: (dig ? 44 : 17) * work, shadow: !bulbs || dig, angle: dig ? 0.98 : 0.78, penumbra: 0.6, color: '#fff1de', distance: 11 }) }
    }
    if (mid > 0) l.push({ pos: [0.5, 2.4, -0.5], target: [0.2, 0, -0.6], intensity: 26 * mid, shadow: true, angle: 1.35, color: '#ffeedd', distance: 9 }, { pos: [-2.6, 2.2, 1.2], target: [-2.6, 0, 1.2], intensity: 15 * mid, angle: 1.3, color: '#ffeedd' })
    return l
  }
  // The film up to picture 37 keeps the path it was made with
  const was = new CameraPath(OLD), start: CamKey[] = Array.from({ length: 38 }, (_, i) => ({ p: i / 126, ...was.at(i / 126) }))
  return {
    camera: [...start,
      { p: 0.33, pos: [2.3, 1.62, -1.55], look: [-2.95, 0.72, 0.05], fov: 54, exposure: 3.15, blur: 0.04 },
      { p: 0.363, pos: [0.4, 1.68, -1.52], look: [-2.85, 0.28, 0.3], fov: 54, exposure: 2.9, blur: 0.04 },
      { p: 0.4, pos: [-1.2, 1.74, -1.55], look: [-2.75, 0.03, 0.62], fov: 54, exposure: 2.6, blur: 0.04 },
      { p: 0.44, pos: [-1.2, 1.76, -1.6], look: [-2.75, 0.05, 0.65], fov: 54, exposure: 2.6, blur: 0.04 },
      { p: 0.467, pos: [-0.2, 1.72, -1.65], look: [-3.0, 0.5, 0.6], fov: 54, exposure: 2.6, blur: 0.04 },
      { p: 0.5, pos: [1.2, 1.62, -1.55], look: [-3.3, 1.05, 0.65], fov: 54, exposure: 2.6, blur: 0.05 },
      { p: 0.54, pos: [1.6, 1.55, -1.35], look: [-3.5, 1.2, 0.7], fov: 54, exposure: 2.5, blur: 0.05 },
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
    lamps,
    // until the walls are closed the sun is over the street in front and the garden side has only the sky; then it comes round. What stands outside the new window does not turn with it
    sun: (p) => { const t = smooth(seg(p, 0.63, 0.74)), a = [-0.35, 0.75, 0.56]; return { dir: REAR_SUN.map((v, i) => lerp(a[i], v, t)) as V3, view: p > pic(71.5) ? REAR_SUN : undefined, day: 0.85, cloud: lerp(0.9, 0.4, t), intensity: lerp(2.4, 13, t) } },
    gi: [{ id: 'before', p: 0.1 }, { id: 'frame', p: 0.5 }, { id: 'board', p: 0.66 }, { id: 'trim', p: 0.82 }, { id: 'after', p: 1 }], envSwitch: 0.72,
    stills: { card: { p: 1, ...(style === 'gym' ? { pos: [2.2, 1.45, -1.3], look: [-3.3, 0.98, -0.85], fov: 47 } : style === 'bar' ? { pos: [1.7, 1.5, -3.05], look: [-3.0, 0.9, 0.0], fov: 47 } : { pos: [2.4, 1.4, 0.35], look: [-3.4, 0.95, -1.35], fov: 46 }) as { pos: V3; look: V3; fov: number }, exposure: style === 'bar' ? 2.6 : style === 'gym' ? 2.1 : 1.8 }, hero: { p: 1, pos: [3.6, 1.38, -0.35], look: [-3.2, 1, -0.85], fov: 48, exposure: 1.8 } },
  }
}
