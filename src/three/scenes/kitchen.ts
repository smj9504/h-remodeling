import * as THREE from 'three'
import { at, box, cyl, extrude, lathe, merge, metricUV, molding, pipe, plane, rng, softBox, tube, type V3 } from '../kit/geo'
import { seg, smooth, stagger, type FieldItem, type PartTiming, type Stage } from '../engine/stage'
import type { LitMaterial, MaterialSet } from '../engine/materials'
import type { Lamp, SceneDef, SceneInstance } from '../engine/types'
import { canLight, casing, ceilingSkin, crownRun, doorSlab, drywallSheets, floorSkin, jamb, panel, PROFILES, sheathing, skin, studs, trimRun, wallFrame, windowUnit, yardRing, type Opening, type Room6 } from '../kit/envelope'
import { blueprint } from '../kit/blueprint'
import * as plumb from '../kit/plumbing'
import * as job from '../kit/jobsite'
import * as demo from '../kit/demolition'
import * as fit from '../kit/install'
import * as tear from '../kit/teardown'
import { scan as scanned } from '../kit/scans'
import { trodPaper } from '../kit/fitout'
import { barPull, cabinet, groups, hoodBand, loft, RAISED, raisedPanel, rect, roundRect, SHAKER, SLAB, slab, sweptHood, waterfall, type CabinetOptions, type DoorStyle, type Row, type V2 } from '../kit/cabinetry'
import * as app from '../kit/appliances'
import * as day from '../kit/setting'
import * as bench from '../kit/bench'
import * as live from '../kit/livein'
import { film } from '../kit/finishing'
import { glasses } from '../kit/furniture'
import { pail } from '../kit/paintgear'
import { scan } from '../kit/scans'
import * as home from '../kit/oldhome'
import * as closein from '../kit/closein'
import * as mudwork from '../kit/finishing'
import * as gear from '../kit/paintgear'
import * as low from '../kit/basement'
import * as below from '../kit/cellar'
import { PLAN, REAR_SUN } from './house-plan'

// ---- plan ------------------------------------------------------------------------------------------
// Room coordinates: x west(-) to east(+), z north(-) to south(+). Wall coordinates: north x+3.1, west 2.6-z.

const R = PLAN.kitchen.room, H = R[4], WIN = PLAN.kitchen.north.windows[0], DOOR = PLAN.kitchen.north.doors[0]
/** Dining room beyond the south wall, seen through a wide cased opening */
const DIN: Room6 = [-3.1, 0, 2.72, 3.1, H, 6.3]
const ARCH_S: Opening = [1.2, 0, 5.2, 2.36], ARCH_D: Opening = [1.0, 0, 5.0, 2.36], DWIN: Opening = [2.0, 0.6, 4.2, 2.25]
/** Probe box: both rooms plus the depth of the walls, so studs and jambs catch bounce light too */
const LIGHT_BOX: Room6 = [-3.25, -0.05, -2.75, 3.25, 2.86, 6.4]
/** The old partition: north face of the wall that used to close the kitchen in */
const PART_Z = 1.15, PART_DOOR: Opening = [2.05, 0, 2.86, 2.03]
const TOP = 0.92, STONE = 0.04, BASE_D = 0.6
const ISLAND = { x0: -1.325, x1: 1.265, z0: -0.66, z1: 0.432 }, IX = (ISLAND.x0 + ISLAND.x1) / 2, IZ = (ISLAND.z0 + ISLAND.z1) / 2
/** Range centre in west-wall coordinates: on the island's axis */
const RANGE = 2.6 - IZ, SINK = (WIN[0] + WIN[2]) / 2
/** Demolition: first hole in the walls, everything swept out, and how long the ceiling stays open for the beam */
const T0 = 0.316, SWEPT = 0.4405, OPEN = [0.4, 0.5198] as const, SOFFIT = [0.344, 0.366] as const, PART = [0.376, 0.414] as const
/** Where the electrician sets his boxes: north and west backsplash, switches by the patio door */
const OUTLETS: { n: V2[]; w: V2[]; door: V2 } = { n: [[0.7, 1.1], [1.19, 1.1], [3.46, 1.1]], w: [[2.1, 1.1], [3.318, 1.1], [4.3, 1.1]], door: [4.005, 1.1] }
/** Where the cable for the island's outlet comes up: inside its west cabinet */
const CABLE: V2 = [-1.17, -0.05]
/** From picture i of the strip on */
const F = (i: number) => (i - 0.5) / 126
/** The day the family is back in: furniture, rug, everything on the counters. One moment, and nothing moves after it */
const LIVED: PartTiming = { in: [F(107), F(107)] }
/** Floor joists run north to south like those overhead. The old plywood is cut open over six of their bays, along the sink wall. */
const JOISTS = Array.from({ length: 16 }, (_, i) => R[0] + 0.05 + i * 0.4064), CUT = { x0: JOISTS[4], x1: JOISTS[10], z0: R[2] - 0.006, z1: -1.72 }, HOLE: Opening = [CUT.x0, CUT.z0, CUT.x1, CUT.z1]
/** Floor open; closed again with new plywood in two sheets; scraped for the new boards, from when the picture sits lower by their thickness; felt; boards */
/** Box for the fridge in the west wall; the rough opening is a finger wider than the new door unit */
const FRIDGE: V2 = [0.88, 0.4], RANGE_OUT: V2 = [RANGE + 0.06, 0.2], ROUGH: Opening = [DOOR[0] - closein.PLAY, 0, DOOR[2] + closein.PLAY, DOOR[3] + closein.PLAY]
const UNDER = { open: F(56), sheet: [F(62), F(63)], scraped: F(78), felt: [F(79), F(80)], boards: [0.623, 0.662] } as const

type Win = [number, number]
interface Look { paint: string; low: string; island: 'oak' | string; metal: { color: string; rough: number }; tile: 'zellige' | 'subway' | 'stack'; tileColor: string; grout: string; vein: string; gold: string; vein2: number; hood: 'plaster' | 'paint'; seat: string; wood: string; wall: string }
const BRASS = { color: '#cbb079', rough: 0.86 }
const LOOKS: Record<string, Look> = {
  warm: { paint: '#f2efe8', low: '#f2efe8', island: 'oak', metal: BRASS, tile: 'zellige', tileColor: '#ffffff', grout: '#c4b9a5', vein: '#857c71', gold: '#b48a55', vein2: 1, hood: 'plaster', seat: '#e7dfd0', wood: '#e9d3b6', wall: '#efece4' },
  classic: { paint: '#f3f2ee', low: '#f3f2ee', island: '#f3f2ee', metal: { color: '#c9c7c1', rough: 0.8 }, tile: 'subway', tileColor: '#ffffff', grout: '#c9c8c4', vein: '#8d8f92', gold: '#8d8f92', vein2: 0, hood: 'paint', seat: '#b9bfc2', wood: '#d9c3a6', wall: '#dfe2e0' },
  navy: { paint: '#f1efe8', low: '#293b57', island: '#293b57', metal: { color: '#cbb079', rough: 0.86 }, tile: 'stack', tileColor: '#ffffff', grout: '#d9d5cb', vein: '#83878d', gold: '#9d8a6b', vein2: 0.4, hood: 'paint', seat: '#b98f63', wood: '#ffffff', wall: '#ece9e1' },
}

export const kitchen: SceneDef = {
  id: 'kitchen',
  room: LIGHT_BOX,
  build({ mats, stage, style }): SceneInstance {
    const k = new Kit(stage, mats, LOOKS[style ?? 'warm'] ?? LOOKS.warm)
    envelope(k); before(k); tearOut(k); oldServices(k); roughIn(k); underFloor(k); cabinets(k); stoneAndTile(k); machines(k); lights(k); furniture(k); stillLife(k); dining(k); jobsite(k); yardRing(stage, LIGHT_BOX)
    blueprint(stage, {
      window: [0.145, 0.3], thickness: 0.009, color: '#7cc0ff',
      volumes: [[ISLAND.x0, 0, ISLAND.z0, ISLAND.x1, TOP, ISLAND.z1], [-3.09, 0, -2.59, 0.84, TOP, -1.96], [-3.09, 0, -1.96, -2.46, TOP, 1.14], [-3.09, 1.4, -2.59, -2.74, 2.62, 1.14], [-2.74, 1.4, -2.59, -1.74, 2.62, -2.24], [-3.09, 1.68, IZ - 0.6, -2.55, 2.62, IZ + 0.6]],
      dims: [{ a: [ISLAND.x0, 0.012, 0.68], b: [ISLAND.x1, 0.012, 0.68], text: "8'-6\"", at: [IX, 1.06, 0.45] }, { a: [1.52, 0.012, ISLAND.z1], b: [1.52, 0.012, ISLAND.z0], text: "3'-7\"", at: [1.3, 0.5, IZ + 0.1] }, { a: [-0.35, 0.012, -1.96], b: [-0.35, 0.012, ISLAND.z0], text: "4'-3\"", at: [-0.35, 0.16, -1.32] }, { a: [-2.46, 0.012, -0.95], b: [ISLAND.x0, 0.012, -0.95], text: "3'-9\"", at: [-1.9, 0.16, -0.95] }],
    })
    blueprint(stage, { window: [0.2, 0.3], thickness: 0.011, color: '#ff9d6e', volumes: [[-3.08, 0.01, PART_Z - 0.012, 3.08, H - 0.01, PART_Z - 0.012]] })
    return {
      camera: [
        { p: 0, pos: [2.95, 1.52, 0.74], look: [-1.1, 1.1, -1.12], fov: 57, blur: 0.05, exposure: 2.5 },
        { p: 0.13, pos: [2.6, 1.52, 0.64], look: [-1.3, 1.1, -1.12], fov: 56 },
        { p: 0.2, pos: [2.8, 2.45, 0.86], look: [-0.45, 0.4, -0.9], fov: 60, exposure: 2.3 },
        { p: 0.285, pos: [2.35, 2.52, 0.82], look: [-0.65, 0.45, -0.85], fov: 60 },
        { p: 0.33, pos: [1.85, 1.95, 0.62], look: [-1.9, 1.05, -1.75], fov: 57, exposure: 2.3 },
        { p: 0.362, pos: [0.75, 1.42, -0.42], look: [-0.95, 0.72, -2.55], fov: 56 },
        { p: 0.38, pos: [0.85, 1.42, -0.5], look: [-1.25, 0.78, -2.3], fov: 57 },
        { p: 0.413, pos: [2.5, 1.72, -1.05], look: [-1.7, 0.95, 0.35], fov: 60 },
        { p: 0.434, pos: [2.45, 1.7, -0.45], look: [-1.5, 0.8, -1.0], fov: 58 },
        { p: 0.458, pos: [1.1, 1.72, -0.2], look: [-0.42, 0.22, -2.4], fov: 57, exposure: 2.35 },
        { p: 0.492, pos: [1.0, 1.66, -0.1], look: [-0.5, 0.3, -2.45], fov: 57 },
        { p: 0.525, pos: [2.85, 1.65, 2.1], look: [-1.3, 1.25, -1.2], fov: 56, exposure: 2.4 },
        { p: 0.58, pos: [2.75, 1.6, 2.2], look: [-1.3, 1.25, -1.1], fov: 55 },
        { p: 0.65, pos: [2.3, 1.15, 2.05], look: [-1.0, 0.35, -0.6], fov: 52, exposure: 2.8 },
        { p: 0.715, pos: [1.0, 1.5, 1.3], look: [-2.6, 1.1, -1.3], fov: 52 },
        { p: 0.77, pos: [2.0, 1.6, 1.25], look: [-1.2, 0.95, -0.7], fov: 50, exposure: 2.8 },
        { p: 0.82, pos: [2.2, 1.5, 0.6], look: [-1.6, 1.05, -0.9], fov: 50, exposure: 2.7 },
        { p: 0.875, pos: [2.62, 1.42, -1.75], look: [-0.9, 0.95, 0.85], fov: 54, exposure: 1.95 },
        { p: 0.935, pos: [2.05, 1.3, 0.75], look: [-0.5, 1.0, -0.25], fov: 36, blur: 0.5 },
        { p: 1, pos: [2.95, 1.5, 2.28], look: [-1.3, 1.08, -0.8], fov: 54, blur: 0.06, exposure: 1.88 },
      ],
      notes: [
        { p: [0.03, 0.12], at: [-0.95, 2.42, -0.5], text: 'Fluorescent box' }, { p: [0.03, 0.12], at: [-1.6, 2.4, -2.23], text: 'Boxed-in soffit' }, { p: [0.19, 0.28], at: [0.6, 1.75, PART_Z], text: 'Wall comes out' },
        { p: [0.374, 0.392], at: [SINK - 3.1, 0.5, -2.6], text: 'Old pipes and wiring' }, { p: [0.412, 0.436], at: [-0.6, 1.9, PART_Z - 0.62], text: 'Temporary wall' }, { p: [0.458, 0.4875], at: [-0.35, -0.1, -2.36], text: 'New drain, on a slope' }, { p: [0.4805, 0.5035], at: [SINK - 3.2, 0.74, -2.55], text: 'Pressure test' }, { p: [0.785, 0.815], at: [-0.9, TOP, IZ], text: 'Quartz, covered for now' }, { p: [0.965, 1], at: [-2.74, 2.4, 0.75], text: 'Cabinets to ceiling' },
      ],
      lamps: k.lamps, sun: (p) => ({ dir: REAR_SUN, day: 0.85, cloud: 0.7, intensity: 4 + 9 * smooth(seg(p, 0.42, 0.9)) }),
      gi: [{ id: 'before', p: 0.06 }, { id: 'open', p: 0.42 }, { id: 'white', p: 0.8 }, { id: 'after', p: 0.885 }], envSwitch: 0.5,
      stills: {
        card: { p: 1, pos: [2.85, 1.5, 1.95], look: [-1.3, 1.05, -0.75], fov: 48, exposure: 1.88 },
        hero: { p: 1, pos: [2.95, 1.5, 2.28], look: [-1.3, 1.08, -0.8], fov: 54, exposure: 1.88 },
        before: { p: 0, pos: [2.95, 1.52, 0.74], look: [-1.1, 1.1, -1.12], fov: 57, exposure: 2.5 },
      },
    }
  },
}

/** Shared materials, wall frames and small helpers, so each trade below reads like a work order. */
class Kit {
  readonly n; readonly w; readonly s; readonly paint; readonly trim; readonly reveal; readonly metal; readonly oak; readonly stone; readonly wall; readonly glass
  constructor(readonly stage: Stage, readonly m: MaterialSet, readonly look: Look) {
    this.n = wallFrame(stage, R, 'n'); this.w = wallFrame(stage, R, 'w'); this.s = wallFrame(stage, R, 's')
    this.paint = m.plain({ color: look.paint, rough: 0.34 }); this.trim = m.plain({ color: '#f1eee7', rough: 0.36 }); this.reveal = m.plain({ color: '#4d4943', rough: 0.9 })
    this.metal = m.surface('brushed', { color: look.metal.color, rough: look.metal.rough })
    this.oak = m.surface('oakVeneer', { color: look.wood }); this.wall = m.surface('drywall', { color: look.wall }); this.glass = m.glass()
    this.stone = m.surface('quartzVein', { cB: look.vein, cC: look.gold, k: [1, look.vein2, 0, 0], clearcoat: 0.35, clearcoatRoughness: 0.08 })
  }
  mesh = (g: THREE.BufferGeometry, m: THREE.Material | THREE.Material[], p?: V3, r?: V3) => this.stage.mesh(g, m, p, r)
  put<T extends THREE.Object3D>(o: T, t: PartTiming = {}, parent?: THREE.Object3D) { return this.stage.add(o, t, parent) }
  /** Taken away at moment `at`. Demolition is a time-lapse: things are there, then they are not. */
  gone<T extends THREE.Object3D>(o: T, at: number, parent: THREE.Object3D = this.stage.group) { if (o.parent !== parent) parent.add(o); this.stage.show(o, -9, at); return o }
  /** An emissive material that follows the light switch */
  glow(color: string, on: (p: number) => number, base = '#ffffff') { const g = this.m.copy(this.m.plain({ color: base, emissive: color, rough: 0.35 })); this.stage.tween((p) => { g.emissiveIntensity = on(p) }); return g }
  readonly on = (p: number) => smooth(seg(p, 0.835, 0.875))
  lamps = (p: number): Lamp[] => {
    const f = 1 - seg(p, 0.29, 0.31), work = seg(p, 0.33, 0.345) * (1 - seg(p, 0.815, 0.835)), n = this.on(p), warm = '#fff4e6', w = '#ffe6c6'
    return [
      { pos: [-0.35, 2.55, -0.7], target: [-0.35, 0, -0.7], intensity: 17 * f, color: '#f1f3e0', angle: 1.35, penumbra: 1, shadow: true },
      { pos: [2.55, 2.35, -0.35], target: [-1.4, 0.8, -0.3], intensity: 27 * work, color: '#ffe9cc', angle: 1.1, shadow: true, distance: 12 },
      { pos: [IX, 2.68, IZ], target: [IX, 0, IZ], intensity: 15 * n, color: warm, angle: 1.2, penumbra: 1, shadow: true },
      { stand: true, pos: [-1.75, 2.68, -1.3], target: [-2.5, 0.9, -1.5], intensity: 9 * n, color: warm, angle: 1.05, penumbra: 1, shadow: true },
      { stand: true, pos: [1.4, 2.68, 1.5], target: [0.7, 0, 0.9], intensity: 9 * n, color: warm, angle: 1.05, penumbra: 1, shadow: true },
      { pos: [-2.78, 1.62, IZ], target: [-2.8, 0.9, IZ], intensity: 1.6 * n, color: w, angle: 1.2, penumbra: 1, distance: 2.5 },
      { stand: true, pos: [-1.75, 2.68, 1.4], target: [-2.6, 1.0, 1.3], intensity: 8 * n, color: warm, angle: 1.0, penumbra: 1 },
      { pos: [0, 2.0, 4.4], target: [0, 0.6, 4.4], intensity: 11 * n, color: warm, angle: 1.3, penumbra: 1 },
      { pos: [-0.35, 2.55, 3.6], target: [-0.35, 0, 4], intensity: 7 * seg(p, 0.36, 0.4) * (1 - n), color: '#ffe9cc', angle: 1.2, penumbra: 1 },
      // the closed-off front rooms, seen only when the whole house is open; aimed away from the old kitchen
      { pos: [1.3, 1.5, 1.35], target: [1.0, 1.1, 3.4], intensity: 9 * f, color: '#ffe2b8', angle: 1.1, penumbra: 1 },
    ].filter((l) => l.intensity > 0) as Lamp[]
  }
}

// ---- shell -----------------------------------------------------------------------------------------

function envelope(k: Kit) {
  const { stage, m, n, w, s, trim } = k, all: Room6 = [R[0], 0, R[2], R[3], H, DIN[5]]
  const old = m.surface('drywall', { color: '#d6ccb4' }), oldCeil = m.surface('drywall', { color: '#d9d3c1' }), osb = m.surface('osb'), ceil = m.surface('drywall', { color: '#f4f2ec' })
  // the old plywood: whole, cut open at the sink, then scraped clean and lower by the thickness of the boards that go on it
  const wide = all[3] - all[0] + 0.4, deep = all[5] - all[2] + 0.4, sheets: Opening = [all[0] - 0.2, all[2] - 0.2, all[3] + 0.2, all[5] + 0.2]
  stage.show(stage.add(tear.deck(stage, sheets, -0.003, JOISTS[0], -2.72)), -9, UNDER.open); stage.show(stage.add(tear.deck(stage, sheets, -0.003, JOISTS[0], -2.72, HOLE)), UNDER.open, UNDER.scraped)
  for (const [mat, y, a, b] of [[m.surface('subfloorSwept'), -0.021, UNDER.scraped, 9]] as [LitMaterial, number, number, number][]) {
    const g = panel(wide, deep, [[CUT.x0 - all[0] + 0.2, all[5] + 0.2 - CUT.z1, CUT.x1 - all[0] + 0.2, all[5] + 0.2 - CUT.z0]]); g.translate(-wide / 2, -deep / 2, 0); g.rotateX(-Math.PI / 2)
    stage.show(stage.add(skin(stage, metricUV(g), mat, [(all[0] + all[3]) / 2, y, (all[2] + all[5]) / 2])), a, b)
  }
  stage.show(stage.add(ceilingSkin(stage, all, oldCeil)), -9, OPEN[0]); stage.show(stage.add(ceilingSkin(stage, all, ceil, -0.003)), F(105)) // from the last light on; until then `overhead`

  // North and west walls: old paint, then framing, new drywall and paint
  for (const [f, ops, back] of [[n, [WIN, DOOR], osb], [w, [], m.surface('drywall', { color: '#a28f76' })]] as [typeof n, Opening[], LitMaterial][]) {
    sheathing(stage, f, back, ops)
    k.gone(skin(stage, panel(f.w, f.h, ops, 0.001), old), T0, f.g)
    const north = f === n, boxes = [...(north ? OUTLETS.n : [...OUTLETS.w, FRIDGE, RANGE_OUT]).map((q) => closein.boxCut(q)), ...(north ? [closein.boxCut(OUTLETS.door, 2)] : [[1.2215, 0.4215, 1.3785, 0.5785] as Opening])], holes = [...ops, ...boxes]
    stage.show(tear.framing(stage, f, { openings: ops.map((q) => (q === DOOR ? ROUGH : q)) }), T0, 0.64)
    if (north) insulate(k, boxes)
    // twelve-foot sheets on their side, upper row first; tape, three coats, sanding, primer, then the colour: the picture of each wall is cut like the boards under it (kit/finishing)
    const up = drywallSheets(stage, f, { openings: holes, in: [F(north ? 67 : 68.05), F(north ? 67 : 68.05) + (north ? 0.0529 : 0.0423)], coveredAt: F(78), bare: true }), done = { coat: 4, prime: 1 } as mudwork.Finish
    mudwork.finish(stage, { g: f.g, w: f.w, h: f.h, ops, rows: [[up.half, 0, f.w]], butts: up.butts, screws: up.screws, seed: north ? 2 : 5, corners: [[[0, f.h], [f.w, f.h]], [[0, 0], [0, f.h]], [[f.w, 0], [f.w, f.h]]], dot: 0.0036 }, { paint: k.look.wall },
      [[F(71), { tape: 1 }], [F(72), { tape: 3 }], [F(73), { coat: 2 }], [F(74), { coat: 3 }], [F(75), { coat: 4 }], [F(76), north ? { coat: 4, prime: 0.5 } : done], [F(77), { ...done, paint: north ? 0.42 : 1 }]], F(78), (z) => mudwork.flat(f.w, f.h, holes, z))
    const painted = skin(stage, panel(f.w, f.h, holes, 0.002), k.wall); f.g.add(painted); stage.show(painted, F(78))
  }
  openCeiling(k, all, oldCeil)
  // Boards everywhere, laid from the north wall toward the dining room
  const r = rng(11), items: FieldItem[] = [], bw = 0.19, rows = Math.ceil((DIN[5] - R[2]) / bw)
  for (let j = 0; j < rows; j++) for (let x = R[0] - r() * 1.4, i = 0; x < R[3]; i++) {
    const L = 1.3 + r() * 0.9, a = Math.max(x, R[0]), b = Math.min(x + L, R[3]); x += L; if (b - a < 0.05) continue
    const u = Math.min(1, (j + i * 0.6) / rows), t = UNDER.boards[0] + (UNDER.boards[1] - UNDER.boards[0]) * u * (2 - u)
    items.push({ p: [(a + b) / 2, -0.0095, R[2] + (j + 0.5) * bw], s: [(b - a - 0.0012) / 2, 1, 1], uv: [r() * 2.4, 0.1 + 0.2 * Math.floor(r() * 10)], in: [t, t + 0.012], color: ['#ffffff', '#f3e9da', '#eadcc6', '#fbf5ec', '#efe2cf'][Math.floor(r() * 5)] })
  }
  stage.field(box(2, 0.019, bw - 0.001, { bevel: 0.0011, grain: 'x' }), m.surface('oakPlank', { rough: 0.82 }), items, { from: [0, 0.35, 0.5] })
  nailing(k, items, bw)

  // South wall with the cased opening, dining room, and the plain east wall behind the camera
  const d = { n: wallFrame(stage, DIN, 'n'), s: wallFrame(stage, DIN, 's'), w: wallFrame(stage, DIN, 'w'), e: wallFrame(stage, DIN, 'e') }, e = wallFrame(stage, R, 'e'), repaint: LitMaterial[] = []
  for (const [f, ops] of [[s, [ARCH_S]], [d.n, [ARCH_D]], [d.s, [DWIN]], [d.w, []], [d.e, []], [e, []]] as [typeof n, Opening[]][]) {
    const face = skin(stage, panel(f.w, f.h, ops), k.wall); f.g.add(face); repaint.push(face.material as LitMaterial)
    if (f === e || f === d.e) sheathing(stage, f, osb, ops)
    if (f === e || f === d.e) continue // their trim is one-sided too, see below
    f.g.add(k.mesh(merge([trimRun(f.w, PROFILES.base, 0, ops, 0.09), ...ops.map((o) => casing(o, 0.09, 0.02)), at(crown(f.w), 0, H, 0)]), trim))
  }
  // trim on the east walls faces the room only: the camera pulls out through them
  const eastBase = (z0: number, z1: number) => crownRun([[3.1, z0], [3.1, z1]], 0, PROFILES.base.slice(1))
  stage.group.add(k.mesh(merge([eastBase(DIN[2], DIN[5]), crownRun([[3.1, DIN[2]], [3.1, DIN[5]]], H)]), trim))
  k.put(k.mesh(eastBase(R[2], R[5]), trim), { in: [0.74, 0.752], from: [-0.3, 0.2, 0] })
  const c0 = new THREE.Color('#d6ccb4'), c1 = new THREE.Color(k.look.wall); stage.tween((p) => repaint.forEach((q) => q.color.copy(p < 0.602 ? c0 : c1)))
  s.g.add(k.mesh(jamb(ARCH_S, 0.12), trim)); d.s.g.add(k.mesh(jamb(DWIN), trim), windowUnit(stage, DWIN, { cols: 4 }))

  // Trim on the two rebuilt walls
  const tIn: Win = [0.672, 0.69]
  k.put(k.mesh(merge([casing(WIN, 0.075), jamb(WIN), casing(DOOR, 0.085), jamb(DOOR)]), trim), { in: tIn, from: [0, 0, 0.4] }, n.g)
  k.put(k.mesh(merge([at(trimRun(0.21, PROFILES.base, 0), 3.93, 0, 0), at(trimRun(0.16, PROFILES.base, 0), 6.04, 0, 0)]), trim), { in: [0.74, 0.752], from: [0, 0.2, 0.3] }, n.g)
  n.g.add(windowUnit(stage, WIN))
  // ground-fault outlets on the tile over every rough box, two rockers between the last tile and the patio door
  OUTLETS.n.forEach(([x, y]) => k.put(app.plateSet(stage, ['outlet']), { in: [F(105), F(105)] }, n.g).position.set(x, y, 0.0132)); OUTLETS.w.forEach(([x, y]) => k.put(app.plateSet(stage, ['outlet']), { in: [F(105), F(105)] }, w.g).position.set(x, y, 0.0132))
  k.put(app.plateSet(stage, ['switch', 'switch']), { in: [F(105), F(105)] }, n.g).position.set(OUTLETS.door[0], OUTLETS.door[1], 0.0005)
  frenchDoors(k)
}
/** Crown run in wall coordinates: origin at the wall/ceiling corner, projecting along +z. */
const crown = (len: number) => molding(PROFILES.crown.map(([a, b]) => [-a, b] as V2).reverse(), len, 'x')

function frenchDoors(k: Kit) {
  const { m, n } = k, [x0, , x1, h] = DOOR, w = (x1 - x0 - 0.036) / 2, z = -0.06, wood: THREE.BufferGeometry[] = [], glass: THREE.BufferGeometry[] = [], brass: THREE.BufferGeometry[] = []
  for (const side of [0, 1]) {
    const a = x0 + 0.017 + side * (w + 0.002), y0 = 0.02, H1 = h - 0.022, st = 0.105, bot = 0.21, b = (v: number, y: number, ww: number, hh: number, t = 0.044) => wood.push(at(box(ww, hh, t, { bevel: 0.004 }), a + v, y, z))
    b(st / 2, (y0 + H1) / 2, st, H1 - y0); b(w - st / 2, (y0 + H1) / 2, st, H1 - y0); b(w / 2, H1 - st / 2, w - 2 * st, st); b(w / 2, y0 + bot / 2, w - 2 * st, bot)
    const gy = y0 + bot, gh = H1 - st - gy, gw = w - 2 * st
    b(w / 2, gy + gh / 2, 0.02, gh, 0.03); for (let i = 1; i < 5; i++) b(w / 2, gy + (gh * i) / 5, gw, 0.02, 0.03)
    glass.push(at(plane(gw, gh), a + w / 2, gy + gh / 2, z))
    const hx = a + (side ? st / 2 : w - st / 2)
    brass.push(at(box(0.04, 0.2, 0.006, { bevel: 0.002 }), hx, 0.98, z + 0.025), at(cyl(0.009, 0.009, 0.045, 14, 'z'), hx, 1.0, z + 0.045), at(cyl(0.008, 0.0095, 0.115, 14, 'x', 0.002), hx + (side ? 0.045 : -0.045), 1.0, z + 0.066))
  }
  wood.push(at(box(x1 - x0, 0.02, 0.14, { bevel: 0.002 }), (x0 + x1) / 2, 0.01, z))
  const g = new THREE.Group(); g.add(k.mesh(merge(wood), k.trim), k.mesh(merge(glass), k.glass)); k.stage.show(g, F(61)); n.g.add(g); k.put(k.mesh(merge(brass), k.metal), { in: [0.828, 0.8281] }, n.g) // levers go on with the rest of the hardware, once nobody carries sheets past them
  // old slider out and the hole closed for the night, sill taped, new unit in its own frame on shims, foam round it and round the window; casing comes with the trim
  const work = closein.doorWork(k.stage, DOOR, WIN), step = (o: THREE.Object3D, a: number, b: number) => { n.g.add(o); k.stage.show(o, a, b) }
  step(work.ply, F(58), F(60)); step(work.sill, F(60), F(62)); step(k.mesh(jamb(DOOR), k.trim), F(61), 0.681); step(work.shims, F(61), F(63)); step(work.foam, F(63), 0.681); step(work.glass, F(61), F(75))
  // the bronze slider and its vertical blinds
  const al: THREE.BufferGeometry[] = [], gl: THREE.BufferGeometry[] = [], pw = (x1 - x0) / 2 + 0.03
  for (const [a, zz] of [[x0, -0.04], [x1 - pw, -0.08]]) { for (const [bx, by, bw, bh] of [[0.03, h / 2, 0.06, h], [pw - 0.03, h / 2, 0.06, h], [pw / 2, 0.04, pw, 0.08], [pw / 2, h - 0.03, pw, 0.06]]) al.push(at(box(bw, bh, 0.03, { bevel: 0.002 }), a + bx, by, zz)); gl.push(at(plane(pw - 0.12, h - 0.14), a + pw / 2, h / 2, zz)) }
  const o = new THREE.Group(); o.add(k.mesh(merge(al), m.plain({ color: '#6d5c47', rough: 0.45, metal: 0.4 })), k.mesh(merge(gl), k.glass)); k.gone(o, F(58), n.g)
  k.put(k.mesh(merge([casing(DOOR, 0.057, 0.014), casing(WIN, 0.057, 0.014), ...home.windowLining(WIN)]), m.plain({ color: '#d8cfb8', rough: 0.45 })), { out: [0.35, 0.351] }, n.g)
  k.put(home.verticalBlinds(k.stage, x0, x1, h), { out: [0.292, 0.293] }, n.g)
}

// ---- before and demolition -------------------------------------------------------------------------

function before(k: Kit) {
  const { stage, m, n, w } = k, oak = m.surface('oakBuilder', { clearcoat: 0.45, clearcoatRoughness: 0.28, rough: 0.85 }), counter = m.surface('graniteOld', { scale: 0.6, rough: 1.3 }), hinge = m.plain({ color: '#8a6a35', rough: 0.35, metal: 1 })
  const doorRow: Row[] = [{ h: 0.15, kind: 'drawer' }, {}], pair: Row[] = [{ h: 0.15, n: 2, kind: 'drawer', pull: 'none' }, { n: 2 }]
  const knobs: { f: typeof n; items: FieldItem[] }[] = [{ f: n, items: [] }, { f: w, items: [] }]
  /** `rest`: where a cabinet lies once it is off the wall: until, room position, on its back or side, turn. `off`: when its counter is gone and one looks down into it */
  const cab = (f: typeof n, x: number, o: Omit<CabinetOptions, 'style'>, out: number, rest?: [number, V3, 'back' | 'side', number], off?: number) => {
    // the sink base has no top: its bowls hang down into it
    const from = off && f === n && o.rows[0].pull === 'none' ? -9 : off, c = cabinet({ ...o, style: RAISED }), open = () => { const g = demo.openBase(stage, { w: o.w, d: o.d, y1: o.y1, toe: o.toe ?? 0, rows: o.rows, seed: o.seed ?? 1, sink: o.rows[0].pull === 'none' && f === n }, oak); g.add(k.mesh(demo.fronts(c.geo, o.d), oak)); return g }; k.gone(k.mesh(c.geo, [oak, k.reveal], [x, 0, 0]), from ?? out, f.g)
    if (off) { const g = open(); g.position.x = x; f.g.add(g); stage.show(g, from ?? off, out) }
    knobs.find((q) => q.f === f)!.items.push(...c.pulls.map((q) => ({ p: [q.p[0] + x, q.p[1], q.p[2]] as V3, out: [out - 0.001, out] as Win })))
    // hands, steam and thirty years on the doors, no two alike
    const wear = home.doorWear(stage, `${f === n ? 'n' : 'w'}${x}-${o.y0}`, o.w, o.y1 - o.y0 - (o.toe ?? 0), c.pulls.map((q) => [q.p[0], q.p[1] - o.y0 - (o.toe ?? 0)] as V2), f === w && x > 2.3 && x < 3.8 ? 0.8 : 0.25); wear.position.set(x, o.y0 + (o.toe ?? 0), o.d + 0.0208); k.gone(wear, from && from > 0 ? from : out, f.g)
    if (!rest) return
    if (off) { const g = new THREE.Group(), q = open(); q.position.set(-o.w / 2, -(o.y0 + o.y1) / 2, -o.d / 2); g.add(q); const t = new THREE.Group(); t.add(g); if (rest[2] === 'back') g.rotation.x = -Math.PI / 2; else g.rotation.z = Math.PI / 2; t.position.set(rest[1][0], rest[1][1] + (rest[2] === 'back' ? o.d : o.w) / 2, rest[1][2]); t.rotation.y = rest[3]; stage.show(stage.add(t), out, rest[0]); return }
    const g = c.geo.clone().translate(-o.w / 2, -(o.y0 + o.y1) / 2, -o.d / 2); if (rest[2] === 'back') g.rotateX(-Math.PI / 2); else g.rotateZ(Math.PI / 2)
    stage.show(stage.add(k.mesh(g, [oak, k.reveal], [rest[1][0], rest[1][1] + (rest[2] === 'back' ? o.d : o.w) / 2, rest[1][2]], [0, rest[3], 0])), out, rest[0])
  }
  // wall cabinets come down first, then counters, then the bases
  const up: [typeof n, number, number, number, number, Parameters<typeof cab>[4]?][] = [[n, 3.22, 0.7, 1.37, 2, [0.36, [0.5, 0, -0.35], 'back', 0.35]], [n, 0.86, 0.54, 1.37, 1, [0.356, [-0.35, 0, 0.2], 'side', -0.5]], [n, 0.36, 0.5, 1.37, 1], [w, 4.28, 0.56, 1.37, 1, [0.36, [0.42, 0.33, -0.3], 'back', 0.1]], [w, 3.73, 0.55, 1.37, 1, [0.364, [-0.95, 0, 0.35], 'back', 1.2]], [w, 2.965, 0.76, 1.72, 2], [w, 2.36, 0.6, 1.37, 2, [0.364, [-0.9, 0.33, 0.4], 'back', 1.75]], [w, 1.47, 0.86, 1.78, 2]]
  up.forEach(([f, x, cw, y0, nd, rest], i) => cab(f, x, { w: cw, y0, y1: 2.13, d: 0.32, rows: [{ n: nd }], upper: true, seed: i + 3 }, T0 + 0.003 * i, rest))
  const low: [typeof n, number, number, Row[], Parameters<typeof cab>[4]?][] = [[w, 2.36, 0.6, doorRow], [w, 3.73, 0.84, pair, [0.373, [-0.2, 0, 0.55], 'back', 0.25]], [n, 0.63, 0.61, doorRow, [0.373, [0.95, 0, 0.5], 'side', 0.7]], [n, 1.24, 0.6, doorRow], [n, 1.84, 0.92, pair], [n, 3.36, 0.56, doorRow]]
  low.forEach(([f, x, cw, rows, rest], i) => cab(f, x, { w: cw, y0: 0, y1: 0.876, d: BASE_D, toe: 0.1, rows, seed: 18 - i }, 0.341 + 0.0028 * i, rest, f === n ? 0.334 : 0.339))
  knobs.forEach((q) => stage.field(merge([at(cyl(0.016, 0.012, 0.012, 20, 'z', 0.003), 0, 0, 0.018), at(cyl(0.006, 0.008, 0.014, 12, 'z'), 0, 0, 0.007)]), hinge, q.items, {}, q.f.g))
  const z0 = -2.6, zf = -1.962
  const top = [slab(rect(-3.1, z0, 0.845, zf), 0.038, [rect(-1.17, -2.5, -0.43, -2.06).reverse() as V2[]]), slab(rect(-3.1, zf, -2.462, -1.128), 0.038), slab(rect(-3.1, -0.362, -2.462, 0.24), 0.038)]
  const lip = [at(box(3.94, 0.1, 0.02), -1.13, 0.05, z0 + 0.011), at(box(0.02, 0.1, 1.46), -3.089, 0.05, -1.86), at(box(0.02, 0.1, 0.6), -3.089, 0.05, -0.062)]
  k.gone(k.mesh(merge([top[0], lip[0]]), counter, [0, 0.914, 0]), 0.334); k.gone(k.mesh(merge([top[1], top[2], lip[1], lip[2]]), counter, [0, 0.914, 0]), 0.339)
  // appliances: pulled out from the wall, then gone
  const roll = (g: THREE.Object3D, f: typeof n, p: V3, steps: [number, V3, V3?][], until: number) => { g.position.set(...p); f.g.add(g); demo.poses(stage, g, steps, until) }
  const oven = home.real(stage, 'microwave-1980s', () => app.oldMicrowave(stage)); oven.rotation.y = 0.74; roll(oven, n, [0.4, 0.914, 0.4], [], F(37)); roll(home.oldFridge(stage), w, [1.9, 0, 0.03], [[0.296, [1.85, 0, 0.7], [0, 0.35, 0]]], 0.306)
  roll(home.oldRange(stage), w, [3.345, 0, 0.02], [[0.306, [3.25, 0, 0.62], [0, 0.28, 0]]], 0.315); roll(home.oldHood(stage), w, [3.345, 1.585, 0], [], 0.313)
  roll(app.oldSink(stage), n, [SINK, 0.914, 0.32], [[0.331, [SINK + 1.75, 0.2, 1.5], [0, 0.8, 0]]], 0.352); roll(home.oldDishwasher(stage), n, [3.06, 0, 0], [[0.322, [2.98, 0, 0.62], [0, -0.2, 0]]], 0.331)

  // soffit: drywall pieces over 2x4 blocking. It comes apart in `tearOut`.
  const oldPaint = m.surface('drywall', { color: '#d6ccb4' }), border = m.surface('wallBorder'), sy = 2.13, sh = H - sy, sd = 0.37, pine = m.surface('pineOld')
  const pieces: { f: typeof n; x: number; w: number }[] = []
  for (const [f, a, b] of [[n, 0, 3.94], [w, 1.45, 5.2 - sd]] as [typeof n, number, number][]) { const c = Math.round((b - a) / 1.0); for (let i = 0; i < c; i++) pieces.push({ f, x: a + ((b - a) * i) / c, w: (b - a) / c }) }
  pieces.forEach(({ f, x, w: pw }, i) => {
    k.gone(k.mesh(groups([merge([at(box(pw, sh, 0.013, { bevel: 0 }), 0, sh / 2, sd - 0.0065), at(box(pw, 0.013, sd, { bevel: 0 }), 0, 0.0065, sd / 2), ...(f === n && i === 3 ? [at(box(0.013, sh, sd, { bevel: 0 }), pw / 2 - 0.0065, sh / 2, sd / 2)] : [])]), at(metricUV(box(pw, 0.18, 0.0012, { bevel: 0 }), 'x', [x, 0.09]), 0, sh - 0.1, sd + 0.001)]), [oldPaint, border], [x + pw / 2, sy, 0]), SOFFIT[0], f.g)
  })
  for (const [f, a, b] of [[n, 0, 3.94], [w, 1.45, 4.8]] as [typeof n, number, number][]) {
    const items: FieldItem[] = [], c = Math.round((b - a) / 0.41)
    for (const [y, z] of [[sy + 0.035, sd - 0.05], [H - 0.02, sd - 0.05]]) items.push({ p: [(a + b) / 2, y, z], s: [b - a, 1, 1], out: [0.377, 0.378] })
    for (let i = 0; i <= c; i++) { const x = a + 0.03 + ((b - a - 0.06) * i) / c, t = 0.367 + 0.009 * (((i * 7) % c) / c), out: Win = [t, t + 0.001]; items.push({ p: [x, (sy + H) / 2, sd - 0.05], r: [0, 0, Math.PI / 2], s: [sh - 0.08, 1, 1], out }, { p: [x, sy + 0.035, sd / 2 - 0.02], r: [0, Math.PI / 2, 0], s: [sd - 0.1, 1, 1], out }) }
    stage.show(stage.field(box(1, 0.038, 0.064, { bevel: 0 }), pine, items, { uvJitter: [2, 0.5] }, f.g), SOFFIT[0], 0.379)
  }

  // the partition: paint and border, door, drywall on both faces, studs
  const g = new THREE.Group(); g.position.set(R[3], 0, PART_Z); g.rotation.y = Math.PI; stage.group.add(g); g.updateMatrixWorld(true)
  const P = { g, w: 6.2, h: H }, ops = [PART_DOOR]
  k.gone(skin(stage, panel(P.w, H, ops, 0.0004), oldPaint), PART[0], g); k.gone(k.mesh(at(metricUV(plane(6.2, 0.18), 'x', [0, 0.09]), 3.1, H - 0.1, 0.002), border), PART[0], g)
  k.gone(skin(stage, panel(P.w, H, ops, -0.105), m.surface('drywallRaw')), 0.394, g); breakPartition(k, P, oldPaint, border)
  const cream = m.plain({ color: '#d8cfb8', rough: 0.45 })
  k.put(k.mesh(merge([casing(PART_DOOR, 0.057, 0.014), jamb(PART_DOOR, 0.118), trimRun(6.2, PROFILES.base, 0, ops)]), cream), { out: [0.352, 0.353] }, g)
  k.put(k.mesh(merge([at(doorSlab(0.79, 2.0), PART_DOOR[0] + 0.01, 0.012, -0.035), at(lathe([[0, 0], [0.024, 0], [0.024, 0.01], [0.012, 0.018], [0.027, 0.04], [0.024, 0.06], [0, 0.066]], 24), PART_DOOR[2] - 0.08, 0.95, -0.017, Math.PI / 2)]), cream), { out: [0.337, 0.338] }, g)

  // floors: vinyl sheet in squares (pattern repeats at the seams), carpet beyond the wall
  const vinyl: FieldItem[] = [], v = 0.915, sheet = m.surface('vinylSheet', { rough: 0.9, cA: '#c6b893', cB: '#a08e68', cC: '#77684a' })
  for (let j = 0; j < 5; j++) for (let i = 0; i < 7; i++) { const x = -3.1 + (i + 0.5) * v, z = -2.6 + (j + 0.5) * v; if (x - v / 2 < 3.1) vinyl.push({ p: [x, -0.001, z] }) }
  k.gone(stage.field(box(v, 0.004, v, { bevel: 0, uv: [v / 2, v / 2] }), sheet, vinyl), 0.341)
  const wear = home.floorWear(stage, R[0], R[2], R[3] - R[0], PART_Z - R[2], [[-0.85, -1.72], [-1.5, -1.35], [-2.12, -0.75], [-2.05, 0.45], [-0.6, 0.35], [0.65, 1.05], [0.2, 0.1], [-0.85, -1.72]], [[[-2.545, 1.1], [-2.545, -2.05], [0.845, -2.05], [0.845, -2.6], [3.1, -2.6]], [[-3.1, 1.13], [3.1, 1.13]]], [[1.0, -0.72], [2.35, -1.62]]); wear.position.set(R[0], 0.0022, R[2]); k.gone(wear, 0.418)
  stage.wipe(skin(stage, plane(6.4, DIN[5] - PART_Z + 0.1, 'y'), m.surface('carpetOld', { cA: '#a3957c', cB: '#8b7d65' }), [0, 0.0025, (DIN[5] + PART_Z + 0.24) / 2]), { dir: [-1, 0, 0.3], range: [-3.2, 5.2], out: [0.4075, 0.408] })

  // ceiling box light, window treatment, breakfast table and counter clutter
  const box4 = app.fluorescentBox(stage, oak); box4.group.position.set(-0.35, H, -0.7); k.gone(box4.group, 0.33)
  stage.tween((p) => { box4.lens.emissiveIntensity = 5.5 * (1 - seg(p, 0.29, 0.31)) })
  oldDressing(k, oak)
}

function oldDressing(k: Kit, oak: LitMaterial) {
  const { stage, m, n, w } = k, chintz = m.surface('chintz', { side: THREE.DoubleSide })
  // scalloped valance on a board, gathered folds
  const W = WIN[2] - WIN[0] + 0.3, g = new THREE.PlaneGeometry(W, 1, 120, 14), p = g.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), t = 0.5 - p.getY(i), u = ((x / W + 0.5) * 3) % 1.0001, drop = 0.3 + 0.12 * Math.sin(Math.PI * Math.min(1, Math.max(0, u))) ** 0.7, edge = Math.max(0, Math.abs(x) - W / 2 + 0.012) / 0.012; p.setXYZ(i, x, -t * drop, (0.1 + 0.018 * t * Math.sin(x * 34) + 0.012 * t * Math.cos(u * 6.283)) * (1 - edge * 0.9)) }
  g.computeVertexNormals()
  k.put(k.mesh(metricUV(g, 'x'), chintz, [SINK, 2.36, 0]), { out: [0.298, 0.299] }, n.g)
  k.put(home.miniBlind(stage, WIN[0] + 0.02, WIN[2] - 0.02, WIN[3] - 0.017, 1.85, -0.034), { out: [0.298, 0.299] }, n.g)
  // Clearing out, before anyone touches a tool: open cartons come in, shelves and counters go into them, last the table, the chairs, the machines and the cartons themselves
  const [IN, A, B, C, D] = [F(34), F(35), F(36), F(37), F(38)], y = 0.914, none = () => new THREE.Group()
  /** On the north wall (`n`), the west wall (`w`) or in the room, until it is packed */
  const lay = <T extends THREE.Object3D>(o: T, f: typeof n | null, q: V3, ry: number, out: number, from = -9) => { o.position.set(...q); o.rotation.y = ry; (f?.g ?? stage.group).add(o); stage.show(o, from, out); return o }
  const set = (name: string, f: typeof n | null, q: V3, ry: number, out: number, other: () => THREE.Object3D = none, o: Parameters<typeof home.real>[3] = {}) => lay(home.real(stage, name, other, o), f, q, ry, out)
  const cream = m.plain({ color: '#cfc4a5', rough: 0.35 }), dark = m.plain({ color: '#2a2622', rough: 0.45 }), red = m.plain({ color: '#8f3a30', rough: 0.5 })
  // pedestal table and two chairs
  const table = merge([at(lathe([[0, 0.7], [0.5, 0.7], [0.525, 0.712], [0.525, 0.726], [0.51, 0.738], [0, 0.738]], 56), 0, 0, 0), lathe([[0, 0.12], [0.1, 0.12], [0.115, 0.2], [0.07, 0.27], [0.055, 0.34], [0.085, 0.46], [0.09, 0.52], [0.06, 0.6], [0.075, 0.66], [0.14, 0.7], [0, 0.7]], 30), ...[0, 1, 2, 3].map((i) => at(extrude([[0.06, 0.12], [0.06, 0.24], [0.2, 0.15], [0.38, 0.035], [0.4, 0], [0.33, 0], [0.2, 0.08]], 0.05, { bevel: 0.006 }), 0, 0, 0, 0, (i * Math.PI) / 2 + 0.6))])
  const T: V3 = [1.62, 0, -1.3], tt = 0.7385
  k.gone(k.mesh(table, oak, T), D); lay(home.tableWear(stage, 0.505), null, [T[0], tt, T[2]], 0, D)
  for (const [x, z, ry] of [[0.98, -0.74, 2.45], [2.35, -1.64, -1.25]]) set('chair-oak', null, [x, 0, z], ry, C, () => k.mesh(bowBack(), oak))
  set('fruit-bowl-wood', null, [1.51, tt, -1.52], 0.4, B, () => k.mesh(lathe([[0, 0], [0.07, 0], [0.13, 0.07], [0.125, 0.072], [0.065, 0.01], [0, 0.01]], 32), red))
  lay(home.placeMat(stage), null, [1.42, tt, -1.115], -0.82, B); lay(home.placeMat(stage), null, [1.872, tt, -1.41], 1.98, B); lay(home.mail(stage), null, [1.875, tt + 0.0045, -1.42], 1.72, B); lay(home.keys(stage), null, [1.655, tt, -1.25], 0.7, B)
  set('mug-blue', null, [1.46, tt + 0.004, -1.16], 2.2, B); lay(home.newspaper(stage), null, [1.72, tt, -1.0], 0.5, B); set('salt-pepper', null, [1.63, tt, -1.39], 0.5, B)
  // north counter, left to right: microwave in the corner (above), paper towels, dishes, sink, knives, tins, cookbooks
  set('paper-towels', n, [1.08, y, 0.19], 0.6, B, () => k.mesh(at(cyl(0.058, 0.058, 0.26, 32), 0, 0.13, 0), cream)); set('dish-rack', n, [1.5, y, 0.3], 0.04, B)
  set('dish-soap', n, [2.83, y, 0.1], -0.3, C); set('sponge', n, [2.77, y, 0.19], 0.5, C)
  const board = home.real(stage, 'cutting-board', none), lean = new THREE.Group(); board.rotation.x = 1.33; board.position.y = 0.125; lean.add(board); lay(lean, n, [3.03, y, 0.062], 0, A); set('knife-block', n, [2.98, y, 0.23], 0.35, A)
  lay(home.canisters(stage), n, [3.44, y, 0.13], 0, A); set('cookbooks', n, [3.72, y, 0.42], 0.42, B)
  // west counter, either side of the range
  set('coffee-maker', w, [3.93, y, 0.2], 0.12, C, () => k.mesh(merge([at(softBox(0.19, 0.03, 0.24, 0.01), 0, 0.015, 0), at(softBox(0.18, 0.33, 0.09, 0.015), 0, 0.17, -0.07), at(softBox(0.18, 0.08, 0.22, 0.015), 0, 0.3, 0), at(lathe([[0, 0], [0.06, 0], [0.072, 0.05], [0.058, 0.12], [0.045, 0.13], [0, 0.13]], 24), 0, 0.032, 0.04)]), dark))
  set('mug-red', w, [4.15, y, 0.33], 0.9, B); set('spice-rack', w, [4.36, y, 0.2], 0.3, A); set('oil-bottle', w, [2.885, y, 0.11], 0, A); set('toaster', w, [2.62, y, 0.2], 0.1, B, () => k.mesh(at(softBox(0.28, 0.18, 0.16, 0.03), 0, 0.1, 0), m.plain({ color: '#cfd2d3', rough: 0.2, metal: 1 })))
  set('kettle-enamel', w, [3.158, 0.92, 0.318], 0.7, B); set('skillet-iron', w, [3.53, 0.92, 0.515], -0.75, A); lay(home.hungTowel(stage), w, [3.24, 0.789, 0.709], 0, B)
  // refrigerator: boxes on top, papers on the doors
  set('dry-food-boxes', w, [1.76, 1.692, 0.5], 0.05, A); set('cereal-box', w, [2.15, 1.692, 0.49], 0.3, A)
  const paper = home.fridgePapers(stage); lay(paper.early, w, [1.9, 0, 0.738], 0, B); lay(paper.late, w, [1.9, 0, 0.738], 0, C)
  // walls and window
  set('clock-wood', n, [2.3, 2.17, 0.3845], 0, B); set('calendar-1999', n, [3.932, 1.53, 0.19], Math.PI / 2, B, none, { size: 0.8 }); set('plant-haworthia', n, [1.84, WIN[1] + 0.006, 0.012], 0.4, B); set('plant-succulent', n, [2.72, WIN[1] + 0.006, 0.014], 1.1, B, none, { size: 0.8 })
  set('phone-wall', n, [4.035, 1.31, 0.036], 0, C); lay(home.coilCord(stage, [4.0, 1.325, 0.05], [4.055, 1.32, 0.036], 0.42), n, [0, 0, 0], 0, C)
  // floor
  set('rug-striped', null, [-0.82, 0.0025, -1.6], 0.035, B, none, { tint: '#a99c86', rough: 1.2 }); set('trash-bin-bag', n, [4.12, 0.001, 0.36], 0.3, C); set('shoes-worn', null, [-0.62, 0.001, 0.9], 2.8, B); set('dog-bowl', null, [-1.6, 0.001, 0.95], 0.3, B); set('dog-bowl', null, [-1.86, 0.001, 0.99], 1.7, B)
  // outlets and switches where the boxes will show later; machines are plugged into them. The covers come off when the electrician makes the walls safe.
  const g2 = new THREE.Group(); g2.position.set(R[3], 0, PART_Z); g2.rotation.y = Math.PI; stage.group.add(g2)
  for (const [f, x, yy, kind, until] of [[n.g, 0.47, 1.12, 'duplex', 0.339], [n.g, 3.32, 1.12, 'combo', 0.339], [w.g, 4.535, 1.12, 'duplex', 0.339], [w.g, 2.503, 1.12, 'duplex', 0.339], [w.g, 2.097, 0.5, 'duplex', 0.339], [g2, 1.69, 1.16, 'switch', 0.352]] as [THREE.Object3D, number, number, 'duplex' | 'switch' | 'combo', number][]) { const q = home.wallPlate(stage, kind); for (const [o, t] of [[q.device, until], [q.cover, F(41)]] as [THREE.Object3D, number][]) { o.position.set(x, yy, 0.0006); k.gone(o, t, f) } }
  k.gone(home.plugged(stage, [2.503, 1.1005, 0.007], [0, 0, 1], [[2.49, 1.02, 0.075], [2.5, 0.935, 0.07], [2.56, 0.921, 0.08], [2.6, 0.94, 0.145]], '#cfcabb'), B, w.g); k.gone(home.plugged(stage, [4.535, 1.1395, 0.007], [0, 0, 1], [[4.52, 1.03, 0.08], [4.49, 0.925, 0.06], [4.3, 0.92, 0.055], [4.1, 0.92, 0.07], [3.97, 0.94, 0.11]]), C, w.g); k.gone(home.plugged(stage, [0.47, 1.1395, 0.007], [0, 0, 1], [[0.45, 1.03, 0.09], [0.4, 0.93, 0.09], [0.3, 0.925, 0.13], [0.29, 0.98, 0.24]]), C, n.g)
  // counters: crumbs, rings, yellowed caulk, and the clean patches once they are empty; laminate knocked off the front edge
  lay(home.counterFilm(stage, 'north', 3.94, 0.612, [[0.4, 0.38, 0.5, 0.5], [1.08, 0.17, 0.15, 0.15], [1.5, 0.28, 0.41, 0.33], [2.98, 0.2, 0.13, 0.22], [3.62, 0.12, 0.5, 0.13]], [[0.9, 0.42], [2.88, 0.47], [3.3, 0.35], [3.34, 0.39]], [SINK - 0.41, 0.03, SINK + 0.41, 0.57]), n, [0, y + 0.0005, 0.022], 0, 0.334)
  lay(home.counterFilm(stage, 'west', 0.832, 0.612, [[0.2, 0.18, 0.25, 0.2], [0.63, 0.18, 0.15, 0.15]], [[0.42, 0.31], [0.45, 0.4]]), w, [3.73, y + 0.0005, 0.022], 0, 0.339); lay(home.counterFilm(stage, 'toast', 0.6, 0.612, [[0.26, 0.18, 0.28, 0.12]], [[0.12, 0.45]]), w, [2.36, y + 0.0005, 0.022], 0, 0.339)
  lay(home.chippedEdge(stage, 'north', 3.3, 0.038, [[1.66, 0.03, 0.037], [2.31, 0.016, 0.002], [2.72, 0.036, 0.036], [3.292, 0.03, 0.026]]), n, [0.642, 0.876, 0.6387], 0, 0.334); lay(home.chippedEdge(stage, 'west', 0.83, 0.038, [[0.008, 0.024, 0.034], [0.52, 0.018, 0.036]]), w, [3.732, 0.876, 0.6387], 0, 0.339); lay(home.chippedEdge(stage, 'toast', 0.6, 0.038, [[0.594, 0.03, 0.03], [0.2, 0.014, 0.036]]), w, [2.36, 0.876, 0.6387], 0, 0.339)
  // what comes to light when the refrigerator and the range roll out: outline, lint, crumbs, lost things, the range receptacle, and the cords while they still hang on
  const out1 = 0.296, out2 = 0.306, end = 0.341
  lay(home.floorGhost(stage, 'fridge', 0.83, 0.68, 0.2), w, [1.485, 0.003, 0.012], 0, end, out1); lay(home.lost(stage, 0.83, 0.68, 0), w, [1.485, 0.0032, 0.012], 0, end, out1); lay(home.wallGhost(stage, 'fridge', 0.83, 1.66, 0.1), w, [1.485, 0.002, 0.0026], 0, T0, out1)
  lay(home.floorGhost(stage, 'range', 0.756, 0.66, 1), w, [2.967, 0.003, 0.012], 0, end, out2); lay(home.lost(stage, 0.756, 0.66, 1), w, [2.967, 0.0032, 0.012], 0, end, out2); lay(home.wallGhost(stage, 'range', 0.75, 1.1, 1, 0.45), w, [2.97, 0.002, 0.0026], 0, T0)
  lay(home.plugged(stage, [2.097, 0.4805, 0.007], [0, 0, 1], [[2.1, 0.3, 0.09], [2.06, 0.03, 0.22], [1.95, 0.012, 0.42], [1.93, 0.1, 0.68]], '#8d8a80', 0.0042), w, [0, 0, 0], 0, out2, out1)
  lay(home.rangeOutlet(stage), w, [3.44, 0.13, 0.001], 0, 0.339, out2); lay(home.rangeOutlet(stage, [[0, -0.02, 0.07], [0, -0.09, 0.1], [-0.04, -0.118, 0.24], [-0.1, -0.1, 0.42], [-0.12, 0.02, 0.6]]), w, [3.44, 0.13, 0.0012], 0, 0.315, out2)
  // the cartons
  lay(home.carton(stage, false, 0), null, [0.12, 0.001, -1.22], 0.35, A, IN); lay(home.carton(stage, false, 1), null, [0.12, 0.001, -1.22], 0.35, D, A); lay(home.carton(stage, true, 0), null, [-1.2, 0.001, -0.72], -0.42, B, IN); lay(home.carton(stage, true, 1), null, [-1.2, 0.001, -0.72], -0.42, D, B)
}
/** Dated bow-back oak chair, facing +z. */
function bowBack() {
  const p = [at(softBox(0.43, 0.035, 0.42, 0.015, 3), 0, 0.44, 0), tube([[-0.19, 0.45, -0.17], [-0.21, 0.66, -0.23], [-0.16, 0.88, -0.29], [0, 0.95, -0.31], [0.16, 0.88, -0.29], [0.21, 0.66, -0.23], [0.19, 0.45, -0.17]], 0.013, { seg: 40 })]
  for (let i = -2; i <= 2; i++) p.push(tube([[i * 0.055, 0.45, -0.18], [i * 0.068, 0.7, -0.245], [i * 0.07, 0.935 - 0.017 * i * i, -0.306]], 0.0075, { radial: 8, seg: 12 }))
  for (const x of [-1, 1]) for (const z of [-1, 1]) p.push(tube([[x * 0.15, 0.43, z * 0.14], [x * 0.175, 0.25, z * 0.17], [x * 0.2, 0, z * 0.2]], 0.017, { radial: 10, seg: 8 }))
  p.push(at(cyl(0.009, 0.009, 0.34, 10, 'z'), -0.18, 0.2, 0), at(cyl(0.009, 0.009, 0.34, 10, 'z'), 0.18, 0.2, 0), at(cyl(0.009, 0.009, 0.36, 10, 'x'), 0, 0.2, 0))
  return merge(p)
}

// ---- tear-out --------------------------------------------------------------------------------------

/** Centre lines of the 16" studs of a wall */
const studsOf = (w: number) => [...Array.from({ length: Math.floor((w - 0.038) / 0.4064) + 1 }, (_, i) => 0.019 + i * 0.4064), w - 0.019]
/** Middle of the stud bay; the old cast-iron stack from the bathroom above, and the plastic one that takes its place, clear of the stud */
const MID = -0.057, STACK = 3.62, PVC = 3.6

/** Drywall, soffit and vinyl coming off in pieces, and the mess they make on the floor. */
function tearOut(k: Kit) {
  const { stage, m, n, w } = k, paint = m.surface('drywall', { color: '#d6ccb4' }), sy = 2.13, cut = (x: number, y: number): [number, number, number, number, number] => [x - 0.0285, y - 0.042, x + 0.0285, y + 0.042, 0.339]
  const moments = [T0, 0.326, 0.334, 0.339, 0.3555, 0.3635, 0.3715, 0.379, 0.3865, 0.394, 0.4015, 0.4085]
  // what the cabinets hid: the colour from two paint jobs ago, bare board, glue from the backsplash
  demo.torn(stage, n, {
    openings: [WIN, DOOR], seed: 21, cell: [0.27, 0.36], seams: [1.22], front: paint, moments, studs: studsOf(n.w), holes: [[1.05, 1.74, 0.05, 0.325], [3.52, 1.62, 0.062, 0.325], [0.5, 1.5, 0.04, 0.334]],
    patches: [{ at: [0, 0, 3.94, H], m: tear.traces(stage, 'traces-n', { x0: 0, w: 3.94, h: H, cabs: [[0.36, 1.37, 1.4, sy], [3.22, 1.37, 3.92, sy]], bases: [[0, 0, 3.92, 0.876]], splash: [[0, 0.914, 3.94, 1.014]], sink: SINK, paper: true, seed: 3, soffit: sy }) }], cuts: [cut(0.47, 1.12), cut(3.32, 1.12)],
    gone: (x, y, r) => (Math.abs(x - SINK) < 0.24 && y > 0.25 && y < 0.75 ? 0.35 : y > 2.25 && r > 0.72 ? 0.406 : 0.358 + 0.026 * Math.hypot(x - SINK, (y - 0.5) * 0.7) / 3 + 0.005 * r + (y > 1.22 ? 0.007 : 0)),
  })
  demo.torn(stage, w, {
    seed: 34, cell: [0.3, 0.36], seams: [1.22], front: paint, moments, studs: studsOf(w.w), holes: [[2.72, 1.66, 0.058, 0.333], [4.42, 1.86, 0.042, 0.333], [4.08, 1.52, 0.07, 0.3405], [1.9, 1.95, 0.045, 0.3405]],
    patches: [{ at: [1.45, 0, 5.2, H], m: tear.traces(stage, 'traces-w', { x0: 1.45, w: 3.75, h: H, cabs: [[1.47, 1.78, 2.33, sy], [2.36, 1.37, 2.96, sy], [2.965, 1.72, 3.725, sy], [3.73, 1.37, 4.84, sy]], bases: [[2.36, 0, 2.96, 0.876], [3.725, 0, 5.2, 0.876]], splash: [[2.36, 0.914, 2.96, 1.014], [3.725, 0.914, 5.2, 1.014]], range: [2.965, 0, 3.725, 0.93], fridge: [1.47, 0, 2.33, 1.72], paper: true, seed: 8, soffit: sy }) }], cuts: [cut(4.535, 1.12), cut(2.503, 1.12), cut(2.097, 0.5)],
    gone: (x, y, r) => (Math.hypot(x - 3.35, y - 1.95) < 0.2 ? 0.316 : y > 2.2 && r > 0.7 ? 0.406 : 0.371 + 0.021 * Math.hypot(Math.min(x, 4.7) - 3.6, (y - 1.2) * 0.7) / 3.4 + 0.005 * r + (y > 1.22 ? 0.008 : -0.002)),
  })
  // soffit: front and underside
  const sh = H - sy, sd = 0.37, sm = [SOFFIT[0], 0.349, 0.354, 0.359, 0.363, SOFFIT[1]], band = m.surface('wallBorder')
  for (const [f, a, len, sx] of [[n, 0, 3.94, 1], [w, 1.45, 3.38, 2]] as [typeof n, number, number, number][]) {
    const front = new THREE.Group(), under = new THREE.Group(); front.position.set(a, sy, sd); under.position.set(a, sy, 0); under.rotation.x = Math.PI / 2; f.g.add(front, under)
    const c = Math.round((len + (f === w ? -0.03 : 0)) / 0.41), ribs = Array.from({ length: c + 1 }, (_, i) => 0.03 + ((len - 0.06) * i) / c), gone = (x: number, y: number, r: number) => SOFFIT[0] + 0.02 * (0.55 * Math.abs(x - len * 0.55) / len + 0.65 * r) - (y < 0.3 ? 0.002 : 0)
    demo.torn(stage, { g: front, w: len, h: sh }, { seed: 40 + sx, cell: [0.24, 0.3], studs: ribs, front: paint, moments: sm, gone, patches: [{ at: [0, sh - 0.19, len, sh - 0.01], m: band, uv: [0, 0.19 - sh] }] })
    demo.torn(stage, { g: under, w: len, h: sd }, { seed: 50 + sx, cell: [0.26, 0.2], studs: ribs, front: paint, moments: sm, gone })
  }
  // vinyl: cut around the old cabinets, scraped up in ragged strips
  const floor = new THREE.Group(); floor.position.set(R[0], 0, PART_Z); floor.rotation.x = -Math.PI / 2; stage.group.add(floor)
  demo.torn(stage, { g: floor, w: 6.2, h: PART_Z - R[2] }, {
    seed: 61, cell: [0.5, 0.3], thick: 0.003, z: 0.001, rim: 0.02, front: m.surface('vinylSheet', { rough: 1, cA: '#b3a684', cB: '#90805e', cC: '#6a5d42' }), core: m.plain({ color: '#7d705a', rough: 0.9 }), back: m.plain({ color: '#6f675a', rough: 0.95 }),
    openings: [[0, 3.13, 2.76, 3.75], [3.36, 3.13, 3.94, 3.75], [0, 1.79, 0.63, 3.13], [0, 0.91, 0.63, 1.03]], moments: [0.341, 0.418, 0.4225, 0.427, 0.4315, 0.436], gone: (x, y, r) => 0.4185 + 0.014 * (x / 6.2) + 0.004 * r + (y > 3 ? -0.003 : 0),
  })

  // left on the plywood: paper and glue of the vinyl, then dust that no broom gets, with the ways of barrow and boots in it
  const kitchen4: Opening = [R[0], R[2], R[3], PART_Z - 0.002], bare: Opening[] = [[-3.1, -2.6, -0.34, -1.98], [0.26, -2.6, 0.84, -1.98], [-3.1, -1.98, -2.47, -0.64], [-3.1, 0.12, -2.47, 0.24]]
  tear.backing(stage, kitchen4, -0.0026, 0.418, UNDER.open, { bare }); tear.backing(stage, kitchen4, -0.0026, UNDER.open, UNDER.scraped, { bare, hole: HOLE })
  tear.standing(stage, [{ at: [-3.088, 0.285, -2.41, 1.115], greasy: 0.2, from: 0.341 }, { at: [-3.088, -1.123, -2.43, -0.367], greasy: 1, from: 0.341 }], 0.0016, 0.418)
  for (const [from, until, hole] of [[0.4365, UNDER.open, undefined], [UNDER.open, F(69), HOLE]] as [number, number, Opening | undefined][]) tear.leftDust(stage, [R[0], R[2], R[3], DIN[5]], -0.0021, from, until, hole)

  // ---- the mess. What fell earlier stays where it is and what falls later lies on it, until it is carried out.
  const show = (o: THREE.Object3D, p: V3, r: number | V3, a: number, b: number) => { o.position.set(...p); if (typeof r === 'number') o.rotation.y = r; else o.rotation.set(...r); stage.show(stage.add(o), a, b) }
  // carpet next door papered over while the walls come down; it goes before the second temporary wall is built, its tack strips a little later
  show(tear.walkedOn(stage, trodPaper(stage, 6.1, 4.78), 4.78, '#cfdcea'), [0, 0.0065, 3.86], 0, 0.376, 0.4078); show(tear.tackStrips(stage, [[-3.08, 1.3, -3.08, 6.28], [-3.05, 6.27, 3.05, 6.27], [3.08, 1.3, 3.08, 6.28], [-3.05, 1.29, 3.05, 1.29]]), [0, -0.003, 0], 0, 0.4075, SWEPT)
  const OUT = 0.4165, lie = new demo.Lie([R[0], R[2], R[3], PART_Z]), faces = ['#d6ccb4', '#d6ccb4', '#cbc5b7', '#d3d5c2'], south: [V2, V2] = [[-3, PART_Z], [2.6, PART_Z]], north: [V2, V2] = [[-3, R[2]], [0.84, R[2]]], west: [V2, V2] = [[R[0], PART_Z - 0.1], [R[0], R[2] + 0.1]]
  lie.path = [[3.1, -0.35], [1.0, -0.95], [-0.2, -1.4], [-1.35, -1.45], [-1.95, -0.75], [-1.75, 0.3]]; lie.tread = 0.21
  const valves: Opening = [SINK + R[0] - 0.42, R[2] - 0.1, SINK + R[0] + 0.42, R[2] + 0.7]
  /** Wave after wave: [from, what comes down]; the powder between the pieces is new each time */
  const waves = (l: demo.Lie, list: [number, demo.FallOptions[], (() => void)?][], out: number, y: number) => list.forEach(([a, falls, first], i) => { first?.(); falls.forEach((f) => show(demo.fall(stage, l, { faces, ...f }), [0, y, 0], 0, a, out)); show(demo.powder(stage, l, { seed: 3, haze: 0.12 + 0.02 * i, fill: 0.16, load: 0.5, deep: 0.0025, drag: i > 3 ? [[-2.0, -0.75, -1.35, -1.1], [-1.75, -1.2, -1.1, -1.35], [-1.35, -1.68, -0.7, -1.62]] : [] }), [0, y, 0], 0, a, list[i + 1]?.[0] ?? out) })
  // where cabinets, cans and tools stand
  const box4 = (l: demo.Lie, q: [number, number, number, number, number][], y = 9) => q.forEach(([x, z, ww, d, a]) => l.keep([x - ww / 2, z - d / 2, x + ww / 2, z + d / 2], y, a)), early: [number, number, number, number, number][] = [[-1.13, -2.28, 3.95, 0.66, 0], [0.5, -0.35, 0.72, 0.78, 0.35], [-0.35, 0.2, 0.78, 0.36, -0.5], [-0.95, 0.35, 0.57, 0.78, 1.2], [-0.2, 0.55, 0.86, 0.9, 0.25], [0.95, 0.5, 0.9, 0.63, 0.7]], late: typeof early = [[1.02, -2.1, 0.66, 0.66, 0], [-0.02, -2.4, 0.3, 0.44, 0], [-0.05, 0.15, 0.66, 0.66, 0], [1.55, -0.55, 0.7, 1.5, 2.5], [0.79, -1.42, 0.3, 0.3, 0], [0, PART_Z - 0.62, 5.42, 0.13, 0], [0, PART_Z + 0.52, 6.2, 1.06, 0]]
  // what is left of the row under the window when the soffit comes down
  const row: typeof early = [[-1.1, -2.28, 1.52, 0.66, 0], [0.54, -2.28, 0.57, 0.66, 0], ...early.slice(1)]
  box4(lie, early)
  const door = (ww: number, h: number, i: number): [number, number, THREE.BufferGeometry] => [ww, h, raisedPanel(ww, h, [i * 0.31, i * 0.23], h > 0.5 && i % 2 ? 0.04 : 0).rotateX(-Math.PI / 2).translate(0, -0.01, 0)], oak = m.surface('oakBuilder', { rough: 0.95 })
  // The heap of broken cabinets grows from round to round, then goes out in three loads; the bottom of it lies longest. What falls on it goes out with it, so the floor below stays free for later.
  const lots = tear.heap(stage, oak, 0.0015), days: Win[] = [[0.327, F(47)], [0.327, F(46)], [F(43), F(45)], [0.3435, F(45)]], under = (n: number) => { const l = new demo.Lie([R[0], R[2], R[3], PART_Z]); lots.slice(0, n).forEach((g) => tear.underfoot(l, g)); return l }
  const pile = under(4), heaped = (l: demo.Lie) => l.h.forEach((v, i) => { if (v > 0.002 && v < 5) lie.h[i] = 9 }); lots.forEach((g, i) => show(g, [0, 0, 0], 0, ...days[i]))
  box4(pile, row); show(demo.fall(stage, pile, { seed: 57, faces, at: [-1.75, -1.0], r: [0.34, 0.34], slabs: 1, most: 0.6, pieces: 7, chips: 40, crumbs: 380 }), [0, 0.0015, 0], 0, SOFFIT[0], F(45)); heaped(pile)
  waves(lie, [
    [0.327, [{ seed: 31, wall: [[-3, -1.93], [0.8, -1.93]], out: [0, 1], reach: 0.3, pieces: 3, chips: 30, crumbs: 260 }]],
    [SOFFIT[0], [{ seed: 32, wall: [[-3, -1.93], [0.8, -1.93]], out: [0, 1], reach: 0.42, slabs: 4, pieces: 15, chips: 90, crumbs: 800 }, { seed: 33, wall: west, out: [1, 0], reach: 0.45, slabs: 4, pieces: 12, chips: 80, crumbs: 700 }], () => { lie.free(); box4(lie, row); heaped(pile) }],
    [0.3555, [{ seed: 34, wall: north, out: [0, 1], reach: 0.5, clear: [valves], slabs: 5, lean: 1, pieces: 18, chips: 110, crumbs: 900 }], () => { lie.free(); box4(lie, early.slice(3)); box4(lie, late, 8.4); heaped(under(2)) }],
    [0.3635, [{ seed: 35, wall: north, out: [0, 1], reach: 0.42, clear: [valves], slabs: 5, lean: 2, pieces: 20, chips: 130, crumbs: 1000 }, { seed: 41, at: [-0.8, -0.9], r: [1.2, 0.75], pieces: 4, chips: 60, crumbs: 900 }], () => { lie.free(); box4(lie, early.slice(3)); heaped(under(1)) }],
    [0.3725, [{ seed: 36, wall: west, out: [1, 0], reach: 0.45, slabs: 10, lean: 3, pieces: 36, chips: 220, crumbs: 2000 }, { seed: 37, wall: north, out: [0, 1], reach: 0.5, clear: [valves], slabs: 4, lean: 1, pieces: 24, chips: 150, crumbs: 1400 }, { seed: 42, at: [-0.9, -0.5], r: [1.4, 0.9], pieces: 5, chips: 70, crumbs: 900 }], () => { lie.free() }],
    [0.383, [{ seed: 38, wall: south, out: [0, -1], reach: 0.45, slabs: 8, lean: 2, pieces: 24, chips: 130, crumbs: 1000 }, { seed: 39, wall: west, out: [1, 0], reach: 0.5, slabs: 4, pieces: 13, chips: 70, crumbs: 500 }]],
    [0.3955, [{ seed: 40, wall: south, out: [0, -1], reach: 0.55, slabs: 8, lean: 1, pieces: 22, chips: 120, crumbs: 900, faces: ['#aaa498', '#d6ccb4'] }]],
  ], OUT, 0.0015)
  // on the frames of the cabinets that still stand, and down inside them: a sink base is open to the floor, the others have a drawer in front and a shelf behind
  for (const [x0, x1, sink, seed, slabs, until] of [[-1.26, -0.34, true, 51, 1, 0.3522], [-1.86, -1.26, false, 53, 2, 0.3494], [0.26, 0.82, false, 55, 1, 0.355]] as const) {
    const l = new demo.Lie([x0, R[2], x1, -1.99]).ground((x, z) => (z < R[2] + 0.016 || z > -2.02 || x < x0 + 0.013 || x > x1 - 0.013 ? 0 : sink ? -0.752 : z < -2.47 ? -0.46 : x < x0 + 0.05 || x > x1 - 0.05 ? 0 : -0.134)); l.least = -0.8
    show(demo.fall(stage, l, { seed, faces, at: [(x0 + x1) / 2, -2.32], r: [0.2, 0.15], slabs, pieces: 6, chips: 26, crumbs: 260, most: 0.62 }), [0, 0.8765, 0], 0, SOFFIT[0], until)
  }
  // carried out: first the walls, then what is shovelled together; the vinyl comes up last
  const mid = (seed: number, at0: V2, r: V2, a: number, b: number, o: Partial<demo.FallOptions>, y: number) => { const l = new demo.Lie([at0[0] - 1.5, at0[1] - 1.1, at0[0] + 1.5, at0[1] + 1.1]); box4(l, late.slice(2)); const g = demo.fall(stage, l, { seed, at: at0, r, faces, ...o }); show(g, [0, y, 0], 0, a, b); show(demo.powder(stage, l, { seed, fill: 0.16, haze: 0.18, load: 0.6, deep: 0.003 }), [0, y, 0], 0, a, b) }
  mid(61, [-1.0, -0.6], [0.55, 0.42], OUT, 0.427, { slabs: 15, pieces: 40, chips: 220, crumbs: 2000 }, 0.0015); mid(62, [0.55, 0.85], [0.75, 0.17], OUT, 0.4305, { slabs: 8, pieces: 26, chips: 120, crumbs: 1000 }, 0.0015)
  mid(63, [-1.0, -0.6], [0.42, 0.34], 0.427, SWEPT, { slabs: 6, pieces: 22, chips: 160, crumbs: 1800 }, -0.0029); mid(64, [-1.75, -0.2], [0.21, 0.15], SWEPT, F(58), { slabs: 1, most: 0.4, pieces: 13, chips: 190, crumbs: 3400 }, -0.0029)
  show(demo.looseBatt(stage, 3, 1.15), [0.2, 0.004, -1.35], 0.55, 0.394, OUT); show(demo.looseBatt(stage, 5, 0.7), [1.75, 0.004, -1.75], -0.7, 0.4085, OUT)
  // broken lengths of counter leaning on the wall that goes last
  show(demo.brokenTop(stage, 1.25, 0.62, m.surface('graniteOld', { scale: 0.6, rough: 1.5 }), 2), [-1.55, 0.3, 1.0], [-1.33, 0, 0], 0.334, 0.379); show(demo.brokenTop(stage, 0.9, 0.62, m.surface('graniteOld', { scale: 0.6, rough: 1.5 }), 5), [-0.75, 0.3, 0.9], [-1.24, 0, 0.05], 0.339, 0.379)
  show(demo.carcass(stage, 0.6, 0.76, 0.32, m.surface('oakBuilder', { rough: 1 })), [1.35, 0, 0.62], 0.5, 0.33, 0.367)
  // tools and what carries it all out
  show(job.ladder(stage), [-2.05, 0, 0.35], 1.1, 0.33, 0.3985); show(tear.wreckingBar(stage), [0.35, 0.0015, -1.66], 0.7, 0.327, 0.424); show(tear.flatBar(stage), [-0.62, 0.0015, -1.36], 2.5, F(43), F(45))
  show(demo.sledge(stage), [-0.02, 0.006, -2.475], [-0.115, 0.4, 0], 0.3595, 0.3715); show(demo.sledge(stage), [0.019, 0.006, -2.475], [-0.131, 0.4, 0], 0.3715, 0.424) /* on the board, then on the stud behind it */; show(demo.shovel(stage), [0.79, 0.03, -1.36], [-0.515, 0, -0.152], 0.3715, 0.4245) /* leans on the rim of the can */; show(demo.shovel(stage), [1.18, 0.0, -2.42], [-0.12, 0, 0.04], 0.4245, SWEPT)
  for (const [tone, seed, x, z, turn, from, to] of [['#54585a', 4, 1.02, -2.1, 0.5, 0.3635, 0.4305], ['#474b46', 6, -0.05, 0.15, 1.2, 0.379, OUT], ['#474b46', 9, -0.05, 0.15, 2.6, OUT, 0.427]] as const) { const can = tear.contractorCan(stage, tone, seed, { liner: seed === 9 }); can.add(demo.canLoad(stage, { seed })); if (seed === 4) can.add(tear.oakIn(stage, oak, seed)); show(can, [x, 0, z], turn, from, to) }
  const full = demo.load(stage, { seed: 18, r: [0.3, 0.42], round: false, deep: 0.07, slabs: 4, pieces: 20, chips: 110, crumbs: 500, most: 0.72, peak: 0.14, faces }), barrow = demo.wheelbarrow(stage, full); full.scale.setScalar(1); full.position.y = 0.618; show(barrow, [1.55, 0, -0.55], 2.5, 0.3865, SWEPT)
  const recip = scanned(stage, 'recip-saw', { rough: 1.15 }); if (recip) show(tear.tipped(recip, 0.1), [1.3, 0.0015, 0.1], 2.4, 0.411, 0.4305); else show(demo.recipSaw(stage), [1.3, 0.03, 0.1], [0, 2.4, 0], 0.411, 0.4305); for (const [i, x, z, a] of [[1, 2.5, 0.87, 0.394], [2, 1.92, 0.87, 0.4015], [3, 2.42, 0.18, 0.4085], [4, 2.6, -0.45, 0.4245], [5, 2.72, -1.08, 0.4305], [6, 1.33, 0.88, 0.4305]]) show(demo.bag(stage, i, 0.92 + 0.06 * (i % 3)), [x, 0, z], i * 1.9, a, SWEPT)
}

/** What was behind the drywall: old copper and iron, cut cable, sagging insulation, the nails nobody pulled. */
function oldServices(k: Kit) {
  const { stage, m, n, w } = k, z = MID, y = 0.5, own = (o: THREE.Object3D, f: typeof n, a: number, b: number) => { f.g.add(o); stage.show(o, a, b); return o }, UNTIL = 0.449
  own(demo.scars(stage, studsOf(n.w), H, { openings: [WIN, DOOR], seed: 3 }), n, 0.3555, 0.444); own(demo.scars(stage, studsOf(w.w), H, { seed: 4, joint: true }), w, 0.3555, 0.444)
  // sink: hot, cold and waste tied into the stack
  own(demo.copper(stage, [[[SINK - 0.1, 0, z], [SINK - 0.1, y, z], [SINK - 0.1, y, 0.02]], [[SINK + 0.1, 0, z], [SINK + 0.1, y, z], [SINK + 0.1, y, 0.02]], [[SINK + 0.1, 0.24, z], [SINK + 0.62, 0.24, z], [SINK + 0.62, 0.24, 0.05]]], { joints: [[SINK - 0.1, 0.3, z], [SINK + 0.1, 0.24, z]], caps: [[SINK + 0.62, 0.24, 0.055]] }), n, T0, UNTIL)
  own(demo.drain(stage, [[[SINK, 0.44, 0.075], [SINK, 0.44, z], [STACK, 0.4, z]]], { r: 0.022, dirty: true }), n, T0, UNTIL); own(demo.drain(stage, [[[SINK, 0.44, z], [SINK, 0.9, z], [2.72, 0.93, z]]], { r: 0.018, dirty: true }), n, T0, UNTIL)
  own(demo.stack(stage, STACK, -0.071, 0, H, { r: 0.044, hubs: [0.12, 0.44, 1.95] }), n, T0, UNTIL)
  for (const [i, x] of [SINK - 0.1, SINK + 0.1].entries()) { const v = demo.stopValve(stage, { hose: 0.3 + 0.08 * i, seed: 5 + i }); v.position.set(x, y, 0); own(v, n, 0.334, UNTIL) }
  const r = demo.rag(stage, 0.032, '#a9b2b8'); r.position.set(SINK, 0.44, 0.085); own(r, n, 0.337, UNTIL)
  // cable: down from the ceiling, stapled, through the studs, into steel boxes
  own(demo.cable(stage, [[[0.47, H, z], [0.48, 1.9, z], [0.47, 1.155, z]], [[0, 1.0, z], [0.6, 0.98, z], [1.24, 1.0, z], [1.38, 1.0, z]], [[3.3, H, z], [3.31, 1.8, z], [3.315, 1.155, z]], [[3.3, 1.06, z], [3.7, 1.02, z], [4.1, 1.05, z]], [[1.3, 2.52, z], [2.3, 2.5, z], [3.3, 2.53, z]], [[2.95, 0, z], [2.96, 0.16, z], [2.94, 0.2, 0.0], [2.9, 0.1, 0.1], [2.82, 0.012, 0.22]]], { ends: [[2.82, 0.03, 0.22]], staples: [[0.475, 2.2, z + 0.004], [0.475, 1.5, z + 0.004], [3.31, 2.1, z + 0.004]] }), n, 0.334, UNTIL)
  own(demo.cable(stage, [[[4.535, H, z], [4.545, 1.7, z], [4.535, 1.155, z]], [[2.503, 1.085, z], [2.52, 1.0, z], [3.4, 0.97, z], [4.4, 1.0, z]], [[3.345, H, z], [3.36, 2.2, z], [3.3, 1.94, 0], [3.34, 1.76, 0.07]], [[2.097, H, z], [2.107, 1.6, z], [2.097, 0.535, z]]], { ends: [[3.34, 1.76, 0.07]], staples: [[4.54, 2.0, z + 0.004], [2.105, 1.4, z + 0.004]] }), w, 0.318, UNTIL)
  own(demo.cable(stage, [[[3.1, H, z], [3.09, 1.5, z], [3.1, 0.4, z], [3.12, 0.2, 0.0], [3.2, 0.06, 0.1], [3.4, 0.02, 0.22], [3.62, 0.02, 0.26]]], { color: '#d9d5c8', r: 0.0065 }), w, 0.339, UNTIL)
  for (const [f, x, yy, i] of [[n, 0.47, 1.12, 1], [n, 3.32, 1.12, 2], [w, 4.535, 1.12, 3], [w, 2.503, 1.12, 4], [w, 2.097, 0.5, 5]] as [typeof n, number, number, number][]) { const b = tear.oldBox(stage, i); b.position.set(x, yy, 0.0005); own(b, f, 0.339, UNTIL) }
  // pink batts in the outside wall, pulled one bay at a time
  const bays = studsOf(n.w).slice(0, -1).map((x) => x + 0.203).filter((x) => x < 1.4 || (x > 3.2 && x < 4.1 && Math.abs(x - STACK) > 0.2)), top = [2.55, 2.2, 2.5, 1.7, 2.45, 2.55]
  const pink = demo.oldBatts(stage, [...bays.map((x, i) => ({ x, y1: top[i % 6] })), { x: 1.86, y1: 0.98 }, { x: 2.67, y1: 0.86 }], { seed: 6 }); n.g.add(pink); pink.children.forEach((c, i) => stage.show(c, 0.334, 0.409 + 0.0035 * ((i * 3) % 8)))
}

/** The wall between kitchen and dining room, stripped to the studs, held up and cut out. */
function breakPartition(k: Kit, P: { g: THREE.Group; w: number; h: number }, paint: LitMaterial, border: LitMaterial) {
  const { stage, m } = k, ops = [PART_DOOR], far = (x: number) => Math.abs(x - 2.45) / 3.75, show = (o: THREE.Object3D, a: number, b: number, parent: THREE.Object3D = P.g) => { if (o.parent !== parent) parent.add(o); stage.show(o, a, b); return o }
  demo.torn(stage, P, { openings: ops, seed: 71, seams: [1.22], cell: [0.32, 0.36], front: paint, moments: [PART[0], 0.383, 0.39, 0.397, 0.404], gone: (x, y, r) => 0.376 + 0.021 * far(x) + 0.008 * r - (Math.hypot(x - 1.4, y - 1.2) < 0.3 ? 0.012 : 0), patches: [{ at: [0, H - 0.19, 6.2, H - 0.01], m: border, uv: [-3.1, 0.19 - H] }], cuts: [[1.6615, 1.118, 1.7185, 1.202, 0.352]] })
  const back = new THREE.Group(); back.position.z = -0.102; P.g.add(back)
  demo.torn(stage, { g: back, w: P.w, h: H }, { openings: ops, seed: 72, cell: [0.4, 0.45], front: m.surface('drywall', { color: '#aaa498' }), moments: [0.394, 0.399, 0.404, 0.409, PART[1]], gone: (x, _y, r) => 0.396 + 0.012 * far(x) + 0.006 * r })
  show(demo.scars(stage, studsOf(P.w), H, { openings: ops, seed: 8 }), 0.383, PART[1])
  show(demo.cable(stage, [[[1.69, H, MID], [1.7, 1.6, MID], [1.69, 1.195, MID]], [[0, 0.42, MID], [0.9, 0.4, MID], [1.8, 0.43, MID]]], { staples: [[1.695, 2.0, MID + 0.004]] }), 0.379, PART[1]); const b = tear.oldBox(stage, 9); b.position.set(1.69, 1.16, 0.0005); show(b, 0.352, PART[1])
  // the studs go one by one once the temporary wall carries the floor above; some are cut halfway first
  show(tear.framing(stage, P, { openings: ops }), PART[0], PART[1])
  for (const { part, until } of tear.remains(stage, P, PART_DOOR)) show(part, PART[1], until)
  // two temporary walls, one each side, stand from before the first stud goes until the new beam hangs in its brackets and its post is in
  for (const [z, out, seed] of [[PART_Z - 0.62, -1, 1], [PART_Z + 0.72, 1, 2]] as [number, 1 | -1, number][]) { const g = tear.shoring(stage, { x0: -2.85, x1: 2.85, z, h: H, out, seed }); g.position.y = 0.0012; show(g, 0.4085, F(63), stage.group) }
}

/** A strip of ceiling opened along the old wall: joists, the new beam flush between them, hangers, then patched. */
function openCeiling(k: Kit, all: Room6, face: LitMaterial) {
  const { stage, m } = k, [a, b] = OPEN, z0 = 0.35, z1 = 2.05, up = new THREE.Group(), X = (x: number) => x - R[0], lap = 0.2; up.position.set(R[0], H, 0); up.rotation.x = Math.PI / 2; stage.group.add(up)
  const w = all[3] - all[0], d = all[5] - all[2] + 2 * lap, lid = skin(stage, panel(w + 2 * lap, d, [[lap, z0 - all[2] + lap, w + lap, z1 - all[2] + lap]]), face, [-lap, all[2] - lap, 0]); up.add(lid); stage.show(lid, a, F(60)) // then `overhead` below, cut for lights and duct
  // where the soffit and the light box hung nobody ever painted the ceiling
  const never = m.surface('drywall', { color: '#cbc5b7' }), mark = (x: number, zz: number, ww: number, dd: number, from: number) => { const q = skin(stage, panel(ww, dd), never, [x - R[0], zz, 0.0006]); up.add(q); stage.show(q, from, F(60)) }
  mark(R[0], R[2], 3.94, 0.37, SOFFIT[1]); mark(R[0], R[2] + 0.37, 0.37, z0 - R[2] - 0.37, SOFFIT[1]); mark(-0.99, -1.04, 1.28, 0.68, 0.33)
  const feed = demo.whip(stage, 6), hole = k.mesh(cyl(0.024, 0.024, 0.001, 24), m.plain({ color: '#14110e', rough: 1 })); feed.position.set(-0.3, H, -0.66); hole.position.set(-0.3, H - 0.0008, -0.66); stage.group.add(feed, hole); stage.show(feed, 0.33, F(60)); stage.show(hole, 0.33, F(66))
  const strip = new THREE.Group(); strip.position.y = z0; up.add(strip); demo.torn(stage, { g: strip, w, h: z1 - z0 }, { seed: 81, cell: [0.34, 0.3], front: face, moments: [a, b], gone: (_x, y, r) => (Math.abs(y + z0 - PART_Z - 0.05) < 0.3 + 0.2 * r ? 0 : 3) })
  const y = H + 0.0127 + 0.1175, zc = PART_Z + 0.05, xs = Array.from({ length: 16 }, (_, i) => R[0] + 0.05 + i * 0.4064), show = (o: THREE.Object3D, p: number) => { stage.show(o, p, 0.6) }
  show(stage.add(tear.joists(stage, xs, y, (z0 + z1) / 2, 2.1)), a)
  const above = skin(stage, metricUV(plane(w + 0.4, 2.3, 'y').rotateX(Math.PI)), m.surface('osb'), [0, H + 0.25, (z0 + z1) / 2]); stage.group.add(above); show(above, a)
  // the new beam: three plies between the joists, west end on a post in the wall, east end in the wall behind the camera; each joist in its own bracket
  show(stage.add(tear.lvlBeam(stage, { x0: -3.19, x1: 3.19, y: y + 0.0015, z: zc, screws: xs.map((x) => x + 0.2) })), F(55)); show(stage.add(tear.hangers(stage, xs.flatMap((x) => [{ p: [x, y, zc + 0.0685] as V3 }, { p: [x, y, zc - 0.0685] as V3, r: [0, Math.PI, 0] as V3 }]))), F(56))
  const post = tear.builtPost(stage, { x: 2.6 - zc + 0.02, y0: 0.038, y1: H - 0.076, z: MID, n: 3 }); k.w.g.add(post); stage.show(post, F(55), 0.64)
  const cable = demo.cable(stage, [[[X(-2.2), z0 + 0.1, -0.06], [X(-2.21), 1.1, -0.05], [X(-2.2), z1 - 0.1, -0.06]]]); up.add(cable); show(cable, a)
  // from the rough-in on: holes for lights, slot for the pipe of the hood, new board over both openings, tape, mud, primer and paint
  const over = new THREE.Group(), N = R[2]; over.position.y = N; up.add(over)
  closein.overhead(stage, { g: over, w, h: 4.9, far: all[5] - N, strip: [z0 - N, z1 - N], cans: CANS.map(([x, zz]) => [X(x), zz - N]), pendants: PENDANTS.map((x) => [X(x), IZ - N]), duct: [0.24, IZ - N], bay: [X(xs[0]), X(xs[1])], joists: xs.map(X), bare: [[0, 0, 3.94, 0.37], [0, 0.37, 0.37, z0 - N], [X(-0.99), -1.04 - N, X(0.29), -0.36 - N]], feed: [X(-0.3), -0.66 - N], old: face, oldTone: '#d9d3c1', bareTone: '#cbc5b7', done: m.surface('drywall', { color: '#f4f2ec' }), paint: '#f4f2ec', F, lamps: F(105), lit: [...CANS.map((_, i) => { const [p, q] = stagger(i, CANS.length, 0.822, 0.834, 0.5); return (p + q) / 2 }), 0.824, 0.828, 0.832], hung: 0.749 })
}

// ---- rough-in --------------------------------------------------------------------------------------

function roughIn(k: Kit) {
  const { stage, m, n, w } = k, z = -0.05, hide = 0.64
  const wire = m.plain({ color: '#e3b92e', rough: 0.55 }), white = m.plain({ color: '#e9e7e0', rough: 0.5 }), blue = m.plain({ color: '#2c69b8', rough: 0.6 })
  const run = (f: typeof n, lines: V3[][], mat: LitMaterial, r: number, dir: V3, range: Win, win: Win) => { const o = k.mesh(merge(lines.map((pts) => pipe(pts, r, 0.05, 9))), mat); stage.wipe(o, { dir, range, in: win, rough: 0 }, f.g); stage.tween((p) => { if (p >= hide) o.visible = false }) }
  // cable through the studs to device boxes, home runs to the ceiling
  run(n, [[[0.3, H, z], [0.3, 1.16, z], [1.19, 1.16, z], [1.19, 1.1, z]], [[3.31, H, z], [3.31, 1.16, z], [3.46, 1.16, z], [3.46, 1.1, z]], [[3.8, H, z], [3.8, 1.16, z], [4.005, 1.16, z], [4.005, 1.1, z]]], wire, 0.006, [1, 0, 0], [-3.1, 1], [F(60), F(61)])
  run(n, [[[1.36, 2.62, z], [1.36, 2.45, z], [3.35, 2.45, z], [3.35, H, z]]], white, 0.0055, [1, 0, 0], [-1.8, 0.4], [F(60), F(61)])
  run(w, [[[4.9, H, z], [4.9, 1.16, z], [3.318, 1.16, z], [3.318, 1.1, z]], [[1.9, H, z], [1.9, 1.16, z], [2.09, 1.16, z], [2.09, 1.135, z]], [[0.905, H, z], [0.905, 0.46, z], [0.89, 0.435, z]], [[RANGE + 0.2, H, z], [RANGE + 0.2, 2.08, z]]], wire, 0.006, [0, 0, 1], [-2.4, 0.8], [F(60), F(61)])
  const box1 = (f: typeof n, [x, y]: V2, seed: number, gangs = 1, side: 1 | -1 = -1, until = F(105)) => { const o = closein.deviceBox(stage, gangs, seed, side); o.position.set(x, y, 0); f.g.add(o); stage.show(o, F(59), until) } // real boxes, front edge where the board will end
  const wb = OUTLETS.w
  OUTLETS.n.forEach((q, i) => box1(n, q, i + 1, 1, i === 1 ? 1 : -1)); box1(n, OUTLETS.door, 4, 2, 1); wb.forEach((q, i) => box1(w, q, i + 5)); box1(w, FRIDGE, 7, 1, -1, F(105)); box1(w, RANGE_OUT, 8, 1, 1, F(106)) // the last two stay open until fridge and range stand before them
  // tile reaches one box after the other (see `lay`) and is not cut: the same boxes, pressed flat, lie in front of it until the electrician comes back with devices and plates
  for (const [f, l, up] of [[n, OUTLETS.n, [99, 99, 100]], [w, wb, [99, 99, 98]]] as [typeof n, V2[], number[]][]) l.forEach((q, i) => { const o = closein.deviceBox(stage, 1, (f === n ? 1 : 5) + i, f === n && i === 1 ? 1 : -1, true); o.position.set(q[0], q[1], 0.0164); f.g.add(o); stage.show(o, F(up[i]), F(105)) })
  // boxes between two studs hang on a bar; the one beside the stack only reaches the stud on its left
  for (const [f, x, b] of [[n, 0.7, 0], [n, 4.005, 0], [n, 3.46, 3.49], [w, 4.3, 0]] as [typeof n, number, number][]) { const s = studsOf(f.w), l = Math.max(...s.filter((q) => q < x)) + 0.019, r = b || Math.min(...s.filter((q) => q > x)) - 0.019, bar = k.mesh(box(r - l, 0.022, 0.003, { bevel: 0 }), m.surface('galvanized'), [(l + r) / 2, 1.1, -0.068]); f.g.add(bar); stage.show(bar, F(59), hide) }
  // in the wall: new stack above the sleeve, sink arm and its air valve, hot and cold, plates where a screw could reach a pipe. Where it all comes from: `underFloor`
  const add = (o: THREE.Object3D, at0: number, f = n, until = hide) => { f.g.add(o); stage.show(o, at0, until) }, pz = MID, py = 0.46, HUNG = 0.8151
  add(demo.drain(stage, [[[PVC, -0.2, -0.068], [PVC, H, -0.068]]], { r: 0.0445, joints: [[PVC, 0.42, -0.068], [PVC, 1.6, -0.068]] }), F(57))
  add(demo.drain(stage, [[[SINK, py, 0.012], [SINK, py, pz], [SINK, -0.02, pz]]], { r: 0.0245, joints: [[SINK, 0.2, pz]] }), F(58)); add(demo.drain(stage, [[[SINK, py, pz], [SINK, 0.61, pz]]], { r: 0.0205, joints: [] }), F(58))
  const air = plumb.airValve(stage), grille = plumb.airGrille(stage); air.position.set(SINK, 0.6, pz); grille.position.set(SINK, 0.647, 0.004); add(air, F(58)); add(grille, F(78), n, HUNG)
  // a board behind the drain and a bracket across the bay carry the arm and the valves
  const bay = studsOf(n.w).filter((x) => x < SINK).pop()! + 0.2032; add(k.mesh(box(0.368, 0.089, 0.019, { grain: 'x' }), m.surface('pine'), [bay, py, -0.0915]), F(58)); add(k.mesh(box(0.368, 0.03, 0.002, { bevel: 0 }), m.surface('galvanized'), [bay, 0.56, -0.0145]), F(59))
  // the stubs stay in view until the sink cabinet is closed: arm with its test cap, then the trap; valves for hot and cold
  const arm = demo.drain(stage, [[[SINK, py, 0], [SINK, py, 0.09]]], { r: 0.0245 }); add(arm, F(58), n, F(100)); add(k.mesh(at(cyl(0.0295, 0.0295, 0.03, 26, 'z', 0.003), SINK, py, 0.086), m.plain({ color: '#c8472b', rough: 0.5 })), F(61), n, F(100))
  for (const [i, c] of (['#c23a2c', '#2a63b5'] as const).entries()) {
    const x = SINK - 0.1 + 0.2 * i; add(k.mesh(merge([pipe([[x, -0.02, pz], [x, 0.56, pz], [x, 0.56, 0.01]], 0.0085, 0.055, 14), ...[0.14, 0.4].map((yy) => at(box(0.03, 0.012, 0.022, { bevel: 0.002 }), x, yy, pz - 0.006))]), m.plain({ color: c, rough: 0.4 })), F(59))
    const v = demo.stopValve(stage); v.position.set(x, 0.56, -0.002); add(v, F(59), n, HUNG)
  }
  add(stage.field(box(0.038, 0.13, 0.0016, { bevel: 0 }), m.surface('galvanized'), studsOf(n.w).flatMap((x) => (x > 0.3 && x < 1.22 ? [{ p: [x, 1.16, -0.0119] as V3 }] : [])), {}, n.g), F(60)); add(stage.field(box(0.13, 0.036, 0.0016, { bevel: 0 }), m.surface('galvanized'), [SINK, PVC].map((x) => ({ p: [x, 0.02, -0.0119] as V3 })), {}, n.g), F(60))
  // gas for the range, a supply box for the fridge; both stay until the machine stands in front of them
  add(k.mesh(pipe([[RANGE - 0.3, -0.02, z], [RANGE - 0.3, 0.2, z], [RANGE - 0.3, 0.2, 0.0]], 0.0135, 0.02, 14), m.plain({ color: '#26282a', rough: 0.5, metal: 0.6 })), F(59), w)
  const gas = plumb.gasCock(stage), ice = plumb.supplyBox(stage); gas.position.set(RANGE - 0.3, 0.2, 0); ice.position.set(1.3, 0.5, -0.0215); add(gas, F(59), w, F(106)); add(ice, F(59), w, F(105)); add(k.mesh(pipe([[1.33, -0.02, z], [1.33, 0.36, z], [1.3, 0.42, z + 0.016]], 0.0085, 0.05, 12), m.plain({ color: '#2a63b5', rough: 0.4 })), F(59), w)
  // everything stays under pressure until the inspector has read the gauge and left a card
  const dial = plumb.gauge(stage, 0.045); dial.position.set(SINK - 0.1, 0.615, 0.035); add(dial, F(61), n, F(64)); const card = closein.permit(stage); card.position.set(1.462, 1.46, -0.0112); card.rotation.z = -0.03; add(card, F(63), n, F(67))
  // trap and hoses once stone, sink and tile are in, just before the doors go on
  const hook = plumb.sinkHookup(stage, { out: 0.3, up: TOP - 0.254 - py, hoses: [[-0.1, 0.14], [0.1, 0.14]] }); hook.position.set(SINK, py, 0); add(hook, F(100), n, HUNG)
  // hood and pot filler: line to a brass ear on a block, capped where the faucet will sit; cable for the hood out of the wall behind it. Round holes in the board, then the tile, close round both
  const px = RANGE + 0.1, hx = RANGE + 0.2, pot = closein.potFiller(stage, px, 1.36, 2.4764, 2.8448); add(pot.rough, F(60), w); add(pot.stub, F(60), w, 0.818)
  add(k.mesh(mudwork.flex([[hx, 2.1, z], [hx, 2.045, -0.03], [hx + 0.004, 2.02, 0.012], [hx + 0.016, 1.97, 0.036], [hx + 0.03, 1.88, 0.03], [hx + 0.05, 1.83, 0.045], [hx + 0.085, 1.85, 0.06]], 0.0115, 0.0055, { turn: 0.5 }), wire), F(61), w, 0.749); add(k.mesh(merge([[px, 1.36, 0.0165], [hx + 0.002, 2.024, 0.014]].map(([x, y, q], i) => at(new THREE.CircleGeometry(q, 26) as THREE.BufferGeometry, x, y, 0.0027 + i * 0.0001))), m.plain({ color: '#191410', rough: 1 })), F(69), w, 0.77)
}
/** Paper-faced batts in every bay of the outside wall, once the inspector has been: cut round boxes, tucked in behind drain and water lines, narrow bays and the space over door and window filled too */
function insulate({ stage, n }: Kit, boxes: Opening[]) {
  const by: closein.Batt[][] = [[], [], []]
  for (const [a, b, y0, y1] of closein.wallBays(n.w, H, [WIN, ROUGH])) {
    const x = (a + b) / 2, w = b - a, l = by[x < 1.4 ? 0 : x < 3.2 ? 1 : 2], cuts = boxes.filter((q) => q[0] < b + 0.01 && q[2] > a - 0.01 && q[1] < y1 && q[3] > y0)
    if (y1 < 1.1 && SINK > a && SINK < b) l.push({ x, w, y0, y1: 0.414, deep: 0.078 }, { x, w, y0: 0.506, y1, deep: 0.078 }); else if (PVC > a && PVC < b) l.push({ x: (a + PVC - 0.049) / 2, w: PVC - 0.049 - a, y0, y1, cuts }); else l.push({ x, w, y0, y1, cuts })
  }
  by.forEach((l, i) => { const o = closein.facedBatts(stage, l, i + 1); n.g.add(o); stage.show(o, F(64 + i), F(78)) })
}
const CANS: V2[] = [[-1.75, -1.5], [0.1, -1.5], [1.95, -1.5], [-1.75, 1.45], [0.1, 1.55], [1.95, 1.45], [2.1, 0]], PENDANTS = [IX - 0.82, IX, IX + 0.82]

/**
 * Plumbing goes in before the floor does. The ceiling below is finished, so the old plywood is cut out along the sink wall:
 * old iron and copper out, joists bored, new drain on a slope to the stack, water lines clipped to a joist, tested, and
 * only then new plywood, glued and screwed. After the painters: scraped, felt, boards.
 */
function underFloor(k: Kit) {
  const { stage, m } = k, a = UNDER.open, closed = UNDER.sheet[1], show = (o: THREE.Object3D, from: number, to: number, p: V3 = [0, 0, 0], ry = 0) => { o.position.set(...p); o.rotation.y = ry; stage.show(stage.add(o), from, to); return o }
  const top = -0.003, T = 0.018, D = 0.235, jy = top - T - D / 2, wx = (x: number) => x + R[0], sx = wx(SINK), kx = wx(STACK), nx = wx(PVC), wz = R[2] + MID, old = m.surface('pineOld'), pine = m.surface('pine'), { x0, x1, z0, z1 } = CUT, w = x1 - x0, d = z1 - z0
  const bays = JOISTS.filter((x) => x > x0 - 0.5 && x < x1 + 0.5), inner = JOISTS.filter((x) => x > x0 - 0.01 && x < x1 + 0.01)
  // joists, darker where the old sink leaked; the back of the ceiling below with fifty years of dust; cut edge of the plywood
  show(stage.field(box(0.038, D, 2.1, { bevel: 0.002, grain: 'z' }), old, bays.map((x) => ({ p: [x, jy, -1.72] as V3, color: Math.abs(x - sx) < 0.35 ? '#b39a80' : '#e6dccf' })), { uvJitter: [2, 0.6] }), a, closed)
  show(k.mesh(box(w + 1, 0.0127, 2.2, { bevel: 0 }), m.surface('drywall', { color: '#8b8375' })), a, closed, [(x0 + x1) / 2, top - T - D - 0.008, -1.75]); show(k.mesh(box(w + 1, D, 0.038, { bevel: 0, grain: 'x' }), old), a, closed, [(x0 + x1) / 2, jy, R[2] - 0.13])
  const pit = new demo.Lie([x0 + 0.01, R[2] - 0.112, x1 - 0.01, z1 - 0.02]).ground(() => 0); inner.forEach((x) => pit.keep([x - 0.019, R[2] - 0.12, x + 0.019, z1])); for (let i = 0; i < 6; i++) pit.soil(x0 + 0.2 + i * 0.4064, z1 - 0.06, 0.17, 0.75, 0.11); for (const [x, z, q] of [[sx, -2.2, 0.7], [kx - 0.1, -2.3, 0.9], [x0 + 1.1, -2.05, 0.35]]) pit.soil(x, z, 0.24, q)
  show(demo.fall(stage, pit, { seed: 44, at: [(x0 + x1) / 2, -2.1], r: [0.95, 0.3], chips: 16, crumbs: 520, faces: ['#c9b08c', '#a98a62', '#d6ccb4'], back: '#8d7050', core: '#c3a47c' }), a, closed, [0, top - T - D - 0.0013, 0]); show(demo.powder(stage, pit, { seed: 12, color: '#b3a78f', dirt: '#857b6d', haze: 0.34, deep: 0.012 }), a, closed, [0, top - T - D - 0.0013, 0])
  show(demo.joistTops(stage, inner, z0 + 0.12, z1 - 0.01, top - T, { seed: 6, nicks: [z1 - 0.014] }), a, UNDER.sheet[0])
  show(k.mesh(merge([at(box(w, T, 0.002, { bevel: 0, grain: 'x' }), (x0 + x1) / 2, top - T / 2, z0 - 0.0008), at(box(w, T, 0.002, { bevel: 0, grain: 'x' }), (x0 + x1) / 2, top - T / 2, z1 + 0.0008), ...[x0, x1].map((x, i) => at(box(0.002, T, d, { bevel: 0, grain: 'z' }), x + (i ? 0.0008 : -0.0008), top - T / 2, (z0 + z1) / 2))]), m.surface('pineOld', { color: '#c9b08c' })), a, UNDER.scraped)
  show(k.mesh(box(6.2, 0.038, 0.089, { bevel: 0.001, grain: 'x' }), old), a, 0.64, [0, top + 0.0195, wz]) // the plate of the wall, seen from above and from the cut
  // old pipes, still there when the floor comes up
  show(demo.stack(stage, kx, R[2] - 0.071, top - T - D, 0.02, { r: 0.044, hubs: [-0.08] }), a, F(57)); show(demo.copper(stage, [[[sx - 0.1, 0.0, wz], [sx - 0.1, -0.075, wz], [sx - 0.1, -0.085, -2.42], [sx - 0.1, -0.085, -1.3]], [[sx + 0.1, 0.0, wz], [sx + 0.1, -0.11, wz], [sx + 0.1, -0.12, -2.36], [sx + 0.1, -0.12, -1.3]]], { joints: [] }), a, F(57))
  show(demo.cable(stage, [[[-1.35, -0.05, -1.3], [-1.33, -0.06, -2.1], [-1.36, -0.03, -2.6]], [[0.36, -0.06, -1.3], [0.4, -0.05, -2.0], [0.36, -0.02, -2.6]]]), a, F(57))
  // swept before it was cut: a broom by the wall, sawdust only along the cut
  show(demo.sawdust(stage, [[x0 - 0.05, z1 + 0.012, x1 + 0.05, z1 + 0.012], [x0 - 0.012, z0, x0 - 0.012, z1], [x1 + 0.012, z0, x1 + 0.012, z1]], [[x0, z0 - 0.3, x1, z1]], { seed: 4, y: top + 0.0004 }), a, F(59)); const sweep = show(demo.pushBroom(stage), a, F(58), [R[0] + 0.27, top, -0.2]); sweep.rotation.set(-0.17, Math.PI / 2, 0, 'YXZ')
  // what came out, and what took it out
  for (const [x, z, l, dd, r, y, end] of [[-2.35, -1.45, 1.21, 0.86, 0.25, 0.002, F(58)], [-2.28, -1.4, 1.2, 0.84, 0.02, 0.022, F(57)]]) show(tear.deckPiece(stage, l, dd, T, y > 0.01 ? 1 : 2, y > 0.01 ? 0.3 : 1.05, 0.2), a, end, [x, y + T / 2 - 0.003, z], r)
  show(scanned(stage, 'circular-saw', { rough: 1.2, tint: '#e6e0d6' }) ?? plumb.circularSaw(stage), a, F(58), [0.66, top, -1.33], 0.9); show(tear.flatBar(stage), a, F(57), [-0.75, top, -1.45], -0.5); show(tear.hammer(stage), a, F(57), [-0.36, top + 0.0145, -1.3]).rotation.set(Math.PI / 2, 0.9, 0, 'YXZ'); show(fit.offcuts(stage, 2.7, 0.7, { n: 5, wood: old, dust: '#c9ad7c', seed: 21 }), a, F(63), [-0.2, 0, -1.5])

  // ---- new: blocks under the cut edge, sleeve on the iron, holes bored through the joists, drain on a slope, water on clips
  show(stage.field(box(0.366, D - 0.004, 0.038, { bevel: 0.0015, grain: 'x' }), pine, inner.slice(0, -1).map((x) => ({ p: [x + 0.2032, jy - 0.001, z1 + 0.002] as V3 })), { uvJitter: [2, 0.6] }), F(57), closed)
  show(stage.field(box(0.366, 0.038, 0.089, { bevel: 0.0015, grain: 'x' }), pine, inner.slice(0, -1).filter((x) => sx < x || sx > x + 0.4064).map((x) => ({ p: [x + 0.2032, top - T - 0.0192, z0] as V3 })), { uvJitter: [2, 0.6] }), F(57), closed)
  show(demo.stack(stage, nx, R[2] - 0.071, top - T - D, -0.205, { r: 0.044, sleeve: true }), F(57), closed)
  const run = -2.36, drop = (x: number) => -0.118 - 0.021 * (x - sx), pipeR = 0.0302, cross = inner.filter((x) => x > sx + 0.1 && x < nx - 0.1)
  show(demo.drain(stage, [[[sx, 0.0, wz], [sx, -0.06, wz], [sx, drop(sx), run], [nx - 0.17, drop(nx - 0.17), run], [nx, drop(nx), run - 0.17], [nx, drop(nx) - 0.004, R[2] - 0.05]]], { r: pipeR, joints: [] }), F(58), closed); show(k.mesh(at(cyl(0.0515, 0.0515, 0.15, 28, 'y', 0.004), nx, drop(nx), R[2] - 0.068), m.plain({ color: '#ebe8df', rough: 0.36 })), F(58), closed)
  const mid = (cross[1] + cross[2]) / 2; show(k.mesh(at(cyl(pipeR * 1.16, pipeR * 1.16, 0.1, 28, 'x', 0.003), mid, drop(mid), run), m.plain({ color: '#ebe8df', rough: 0.36 })), F(58), closed); show(k.mesh(at(cyl(pipeR * 1.015, pipeR * 1.015, 0.15, 28, 'x'), mid, drop(mid), run), m.plain({ color: '#5a3a86', rough: 0.5 })), F(58), closed)
  show(k.mesh(merge(cross.map((x) => plumb.boreRing(pipeR + 0.0065, x, drop(x), run))), m.plain({ color: '#20170f', rough: 1 })), F(57), closed)
  const side = inner.find((x) => x > sx - 0.3)! + 0.019 + 0.011 // both lines on the face of the joist that looks at the stack; the cold one passes under the drain
  for (const [c, x, y, path] of [['#c23a2c', side, -0.068, [[side, -0.068, -2.5], [sx - 0.1, -0.06, -2.6], [sx - 0.1, -0.04, wz], [sx - 0.1, 0, wz]]], ['#2a63b5', side, -0.15, [[side, -0.15, -2.36], [sx + 0.1, -0.15, -2.6], [sx + 0.1, -0.09, wz], [sx + 0.1, 0, wz]]]] as [string, number, number, V3[]][]) { show(k.mesh(pipe([[x, y, -1.3], ...path], 0.0085, 0.05, 14), m.plain({ color: c, rough: 0.4 })), F(59), closed); show(k.mesh(plumb.clips([-1.62, -1.95, -2.28].map((zz) => [x - 0.002, y, zz] as V3)), m.plain({ color: '#efede6', rough: 0.5 })), F(59), closed) }
  show(job.primerCans(stage), F(57), F(60), [0.25, 0.0, -1.5], 0.5); show(closein.shopRag(stage), F(58), F(60), [0.62, -0.002, -1.52], 0.7)

  // ---- closed again: glue on the joists, two sheets, screws every 15 cm; then everything a step lower for the finished floor
  show(k.mesh(merge(inner.map((x, i) => tube(Array.from({ length: 9 }, (_, j) => [x + 0.006 * Math.sin(j * 1.9 + i), top - T + 0.002, z0 + 0.04 + (j * (d - 0.08)) / 8] as V3), 0.0042, { radial: 6, seg: 30 }))), m.plain({ color: '#d9c48f', rough: 0.4 })), UNDER.sheet[0], closed)
  for (const [i, xa] of [x0, JOISTS[7]].entries()) for (const [y, from, to] of [[top, UNDER.sheet[i], UNDER.scraped], [top - T, UNDER.scraped, 0.68]]) {
    const xb = xa + 1.2192, on = JOISTS.filter((x) => x > xa - 0.01 && x < xb + 0.01).map((x) => Math.min(xb - 0.012, Math.max(xa + 0.012, x)))
    show(k.mesh(box(1.2162, T, d - 0.003, { bevel: 0.0008, uv: [0.6 * i + 0.2, 0.31 * i] }), m.surface('subfloor')), from, to, [(xa + xb) / 2, y - T / 2 + 0.0002, (z0 + z1) / 2])
    show(stage.field(cyl(0.0045, 0.0045, 0.0008, 10), m.plain({ color: '#6a5a34', rough: 0.5, metal: 0.6 }), on.flatMap((x) => Array.from({ length: 7 }, (_, j) => ({ p: [x, 0, z0 + 0.03 + (j * (d - 0.06)) / 6] as V3 }))), { castShadow: false }), from, to, [0, y + 0.0004, 0])
  }
  show(scan(stage, 'caulk-gun') ?? fit.caulkGun(stage), UNDER.sheet[0], F(64), [-0.4, top, -1.5], 0.4); show(job.drill(stage), UNDER.sheet[0], F(64), [0.5, 0.0, -1.5], 2.4)
  // cable for the island's outlets, coiled up until the island stands over it
  for (const [y, from, to] of [[-0.0028, F(60), F(73)], [0.0065, F(73), UNDER.scraped], [-0.0204, UNDER.scraped, F(82)], [0.0002, F(82), F(85)], [0.0036, F(85), 0.7351]]) show(day.islandCable(stage), from, to, [CABLE[0], y, CABLE[1]], Math.PI - 0.12)

  // ---- scraped, vacuumed, felt rolled out from the sink wall with a hand's width of lap, stapled
  show(day.scraper(stage), UNDER.scraped, UNDER.felt[0], [0.62, -0.0208, -0.42], 0.5); show(day.scan(stage, 'shop-vac') ?? job.shopVac(stage), UNDER.scraped, UNDER.felt[0], [-1.75, -0.0208, -1.05], 0.7); const broom = show(day.scan(stage, 'broom') ?? job.broom(stage), UNDER.scraped, UNDER.felt[0], [-0.42, -0.02, -2.37]); broom.rotation.x = -0.14
  show(day.sweepings(stage, 0.24, 3), UNDER.scraped, UNDER.felt[0], [-0.35, -0.0206, -0.75], 0.4); show(day.sweepings(stage, 0.15, 8), UNDER.scraped, UNDER.felt[0], [1.05, -0.0206, -0.2], 1.9); show(day.scan(stage, 'trash-bag-tied', { tint: '#6a6d72' }) ?? job.trashBag(stage), UNDER.scraped, UNDER.felt[0], [-2.66, -0.0208, 1.32], 1.1)
  const felt = m.surface('felt'), lap = 0.812, rows = Math.ceil((DIN[5] - R[2]) / lap); for (let j = 0; j < rows; j++) {
    const z = R[2] + 0.457 + j * lap, end = j === 3 ? 0.9 : R[3], o = (x: number, from: number, to: number) => show(k.mesh(box(x - R[0], 0.0008, 0.9144, { bevel: 0, uv: [0, 0] }), felt), from, to, [(R[0] + x) / 2, -0.0203 + 0.0005 * (j % 2), z]); if (j <= 3) o(end, UNDER.felt[0], UNDER.felt[1]); o(R[3], UNDER.felt[1], 0.69)
    if (j === 3) show(day.feltRoll(stage, 0.062, 0.9144, felt), UNDER.felt[0], UNDER.felt[1], [0.93, 0.0418, z])
  }
  const spare = show(day.feltRoll(stage, 0.08, 0.9144, felt), UNDER.felt[0], UNDER.felt[1], [-2.6, 0.4372, 1.4]); spare.rotation.x = Math.PI / 2
}

// ---- cabinets --------------------------------------------------------------------------------------

function cabinets(k: Kit) {
  const { stage, m, n, w, look } = k, low = look.low === look.paint ? k.paint : m.plain({ color: look.low, rough: 0.36 })
  const three: Row[] = [{ h: 0.15, kind: 'drawer' }, { kind: 'drawer' }, { kind: 'drawer' }], two: Row[] = [{ h: 0.15, kind: 'drawer' }, { n: 2 }], one: Row[] = [{ h: 0.15, kind: 'drawer' }, {}]
  const pulls = new Map<THREE.Group, FieldItem[]>([[n.g, []], [w.g, []]])
  const birch = m.surface('birch')
  /** The empty box goes up at `t`; doors and drawer fronts are hung once stone and tile are done */
  const cab = (f: { g: THREE.Group }, x: number, o: CabinetOptions, mat: LitMaterial, t: number, doors: number) => {
    const c = cabinet(o); stage.show(stage.add(k.mesh(c.geo, [mat, k.reveal], [x, 0, 0]), {}, f.g), doors)
    const drawers = o.rows.filter((q) => q.kind === 'drawer').length, [frame, inside] = fit.openBox({ w: o.w, y0: o.y0, y1: o.y1, d: o.d, toe: o.toe, drawers: drawers > 1 ? drawers : 0, mid: drawers < 2 && o.w > 0.7, shelves: o.y1 - o.y0 > 1.5 ? 5 : o.upper && o.y1 - o.y0 > 1 ? 3 : 1 }), g = new THREE.Group(); g.add(k.mesh(frame, mat), k.mesh(inside, birch)); g.position.x = x; f.g.add(g); stage.show(g, t, doors)
    if (o.toe) g.add(k.mesh(merge(day.toeSides(o.w, o.d, o.toe)), birch)) // sides stand on the floor, notched for the toes
    pulls.get(f.g)!.push(...c.pulls.map((q) => ({ p: [q.p[0] + x, q.p[1], q.p[2]] as V3, r: [0, 0, q.vertical ? Math.PI / 2 : 0] as V3 })))
  }
  // bases, one by one from the corner outward, after the wall cabinets
  const y1 = TOP - STONE, B: [typeof n, number, number, Row[], number?][] = [[w, 3.78, 0.78, two], [w, RANGE + 0.459, 3.78 - RANGE - 0.459, three], [n, 0.66, 0.59, three], [n, 1.25, SINK - 0.45 - 1.25, one], [n, SINK - 0.45, 0.9, [{ n: 2 }], TOP - 0.254], [n, SINK + 0.45 + 0.6, 3.92 - SINK - 1.05, one], [w, 1.6, RANGE - 0.459 - 1.6, three]]
  B.forEach(([f, x, cw, rows, top], i) => cab(f, x, { w: cw, y0: 0, y1: top ?? y1, d: BASE_D, toe: 0.1, rows, seed: i }, low, 0.705 + 0.0034 * i, 0.8115 + 0.0009 * i))
  // the sink base: its sides and front stiles run up to the stone on either side of the sink, which stands on the box between them
  k.put(k.mesh(merge([-1, 1].flatMap((q) => [at(box(0.018, 0.254 - STONE, BASE_D - 0.03), SINK + q * 0.441, TOP - STONE - (0.254 - STONE) / 2, BASE_D / 2 - 0.012), at(box(0.028, 0.254 - STONE, 0.02), SINK + q * 0.436, TOP - STONE - (0.254 - STONE) / 2, BASE_D - 0.012)])), low), { in: [0.7186, 0.7187] }, n.g)
  // painted fillers and toe boards close the inside corner, where the two runs of doors meet
  const corner = (x: number, cw: number) => merge([at(box(cw, y1 - 0.104, 0.02), x, (y1 + 0.1) / 2, BASE_D - 0.012), at(box(cw + 0.06, 0.1, 0.018), x, 0.05, BASE_D - 0.075)])
  for (const [f, x, cw] of [[w, 4.585, 0.054], [n, 0.628, 0.068]] as [typeof n, number, number][]) k.put(k.mesh(corner(x, cw), low), { in: [0.728, 0.73] }, f.g)
  // wall cabinets: tall doors with a short row above, up to the crown
  const D = 0.34, stack = (nd: number): Row[] => [{ h: 0.34, n: nd, pull: 'none' }, { n: nd }], U: [typeof n, number, number, number][] = [[w, 4.07, 0.79, 2], [w, 3.31, 0.76, 2], [n, 0.36, 1.0, 2], [w, 1.6, RANGE - 0.6 - 1.6 - 0.005, 1]]
  U.forEach(([f, x, cw, nd], i) => cab(f, x, { w: cw, y0: 1.4, y1: 2.63, d: D, rows: stack(nd), upper: true, seed: i + 20 }, k.paint, 0.686 + 0.0034 * i, 0.8185 + 0.0009 * i))
  // fridge surround and pantry
  cab(w, 0.03, { w: 0.56, y0: 0, y1: 2.63, d: 0.64, toe: 0.1, rows: [{ h: 0.66 }, { h: 1.0 }, {}], seed: 31 }, k.paint, 0.7, 0.822)
  cab(w, 0.62, { w: 0.95, y0: 1.83, y1: 2.63, d: 0.64, rows: [{ n: 2 }], upper: true, seed: 32 }, k.paint, 0.7025, 0.8225)
  const riser = 0.11
  const fill = merge([at(box(0.03, 2.63, 0.65), 0.605, 1.315, 0.325), at(box(0.03, 2.63, 0.65), 1.585, 1.315, 0.325), at(box(0.03, 2.63, 0.62), 0.015, 1.315, 0.31), at(box(1.6, riser, 0.66), 0.8, H - riser / 2, 0.33), at(box(RANGE - 2.205, riser, D + 0.02), (1.6 + RANGE - 0.605) / 2, H - riser / 2, D / 2 + 0.01), at(box(1.89, riser, D + 0.02), 4.255, H - riser / 2, D / 2 + 0.01)])
  k.put(k.mesh(fill, k.paint), { in: [0.734, 0.736] }, w.g)
  k.put(k.mesh(merge([at(box(1.0, riser, D + 0.02), 0.86, H - riser / 2, D / 2 + 0.01), at(box(0.02, 0.8, BASE_D + 0.02), 3.93, 0.48, (BASE_D + 0.02) / 2)]), k.paint), { in: [0.737, 0.739] }, n.g)

  // hood
  const hw = 1.16, hd = 0.5, band = look.hood === 'plaster' ? k.oak : k.paint
  k.put(k.mesh(at(sweptHood(hw, hd, 1.79, H, 0.86, 0.36), RANGE, 0, 0), look.hood === 'plaster' ? m.surface('plaster', { color: '#f0ece2' }) : k.paint), { in: [0.742, 0.756], from: [0, 0, 0.8] }, w.g)
  k.put(k.mesh(at(merge([hoodBand(hw, hd, 1.67, 0.125), at(box(hw, 0.01, hd, { bevel: 0 }), 0, 1.688, hd / 2)]), RANGE, 0, 0), band), { in: [0.75, 0.762], from: [0, -0.3, 0.6] }, w.g)

  // the strip above the wall cabinets ends flush with them; the short pieces beside the hood come with the hood
  k.put(k.mesh(merge([at(box(0.177, riser, D + 0.02), RANGE - 0.5165, H - riser / 2, D / 2 + 0.01), at(box(3.31 - RANGE - 0.428, riser, D + 0.02), (3.31 + RANGE + 0.428) / 2, H - riser / 2, D / 2 + 0.01)]), k.paint), { in: [0.742, 0.756] }, w.g)

  // crown: one mitred run from the pantry, over the wall cabinets and straight across the hood, along the window wall and back down the east wall
  const W = (x: number, d: number): V2 => [-3.1 + d, 2.6 - x], f0 = 0.006, f1 = D + 0.022, f2 = 0.662
  k.put(k.mesh(crownRun([W(0, f2), W(1.6, f2), W(1.6, f1), [-3.1 + f1, -2.6 + f1], [-1.74, -2.6 + f1], [-1.74, -2.6 + f0], [3.1, -2.6 + f0], [3.1, 2.6]], H), k.paint), { in: [0.757, 0.768], from: [0.12, -0.3, 0.12] })

  // island: drawers face the sink, slatted back under the overhang
  const wood = look.island === 'oak', isl = wood ? k.oak : low, iw = ISLAND.x1 - ISLAND.x0 - 2 * STONE - 0.004, dep = 0.74, gI = new THREE.Group(); gI.position.set(ISLAND.x1 - STONE - 0.002, 0, ISLAND.z0 + 0.02 + dep); gI.rotation.y = Math.PI
  stage.group.add(gI); gI.updateMatrixWorld(true)
  const st: DoorStyle = wood ? SLAB : SHAKER, cw = iw / 3
  pulls.set(gI, []); for (let i = 0; i < 3; i++) cab({ g: gI }, i * cw, { w: cw, y0: 0, y1, d: dep - 0.02, toe: 0.1, rows: i === 1 ? three : two, style: st, seed: 40 + i }, isl, 0.7295 + 0.0028 * i, 0.8195 + 0.0009 * i)
  const ns = Math.floor(iw / 0.042)
  if (wood) stage.field(box(0.03, y1 - 0.004, 0.016, { bevel: 0.0035, grain: 'y' }), isl, Array.from({ length: ns }, (_, i) => ({ p: [((i + 0.5) * iw) / ns, y1 / 2, -0.009] as V3, in: stagger(i, ns, 0.744, 0.758), uv: [i * 0.37 % 2.4, (i * 0.13) % 1] as V2 })), { from: [0, 0, -0.4] }, gI)
  else k.put(k.mesh(at(merge([0, 1, 2].map((i) => at(SHAKER.door(cw - 0.003, y1 - 0.004, [0, 0]), (i + 0.5) * cw, y1 / 2, 0))), 0, 0, 0, 0, Math.PI, 0).translate(iw, 0, 0), isl), { in: [0.744, 0.756], from: [0, 0, -0.4] }, gI)

  // light rail under the wall cabinets, mitred round the corner, with a return where a run ends: it hides the LED strips
  const rz = D - 0.005, rail = (a: number, b: number, z = rz, along = true) => at(along ? box(b - a, 0.038, 0.02, { bevel: 0.003 }) : box(0.02, 0.038, b - a, { bevel: 0.003 }), along ? (a + b) / 2 : z, 1.381, along ? z : (a + b) / 2), tl = 0.013
  k.put(k.mesh(merge([rail(3.31, 5.2 - rz + 0.01), rail(tl, rz, 3.32, false), rail(1.6, RANGE - 0.605), rail(tl, rz, RANGE - 0.615, false)]), k.paint), { in: [0.8225, 0.8226] }, w.g); k.put(k.mesh(merge([rail(rz - 0.01, 1.36), rail(tl, rz, 1.35, false)]), k.paint), { in: [0.8232, 0.8233] }, n.g)

  let j = 0
  for (const [g, items] of pulls) stage.field(barPull(0.17), k.metal, items.map((q, i) => ({ ...q, in: stagger(i, items.length, 0.8205 + j * 0.002, 0.8245 + j * 0.002) })), { from: [0, 0, 0.25] }, g), j++
}

// ---- stone and tile --------------------------------------------------------------------------------

function stoneAndTile(k: Kit) {
  const { stage, m, n, w, look } = k, z0 = -2.6, zf = z0 + BASE_D + 0.045, sx = SINK - 3.1, xe = 0.85, xf = -3.1 + BASE_D + 0.045, zR = [2.6 - RANGE - 0.459, 2.6 - RANGE + 0.459], hw = 0.419
  // plywood pattern on the cabinets for the stone shop, then the real tops
  const pat = fit.template(stage, [[-3.1, z0 + 0.01, xe, zf], [-3.1, zf, xf, zR[0]], [-3.1, zR[1], xf, 1.0]]); pat.position.y = TOP - STONE + 0.001; stage.group.add(pat); stage.show(pat, 0.7475, 0.76)
  const seam = fit.seamSetter(stage); seam.position.set(-2.78, TOP, zf); seam.rotation.y = Math.PI / 2; stage.group.add(seam); stage.show(seam, 0.765, 0.776)
  const north = slab([[-3.1, z0], [xe, z0], [xe, zf], [sx + hw - 0.01, zf], [sx + hw - 0.01, zf - 0.455], [sx - hw + 0.01, zf - 0.455], [sx - hw + 0.01, zf], [-3.1, zf]], STONE, [], [3.55, 2.95])
  k.put(k.mesh(north, k.stone, [0, TOP, 0]), { in: [0.756, 0.768], from: [0, 0.8, 0.5] })
  k.put(k.mesh(merge([slab(rect(-3.1, zf, xf, zR[0]), STONE, [], [4.9, 2.17]), slab(rect(-3.1, zR[1], xf, 1.0), STONE, [], [6.4, 0.2])]), k.stone, [0, TOP, 0]), { in: [0.76, 0.772], from: [0.5, 0.8, 0] })
  // the island slab comes down in one piece
  k.put(k.mesh(waterfall(ISLAND.x1 - ISLAND.x0, ISLAND.z1 - ISLAND.z0, TOP, STONE, [2.46, 0.66]), k.stone, [IX, 0, IZ]), { in: [0.764, 0.784], from: [0, 1.25, 0] })

  // backsplash, row by row from the counter up
  const gloss = { rough: look.tile === 'zellige' ? 1 : 0.8, clearcoat: 0.6, clearcoatRoughness: 0.05 }, mat = m.surface('zellige', look.tile === 'zellige' ? gloss : { ...gloss, cA: '#f5f4f0', cB: '#efeeea', cC: '#e5e3dd', normal: 0.35 })
  const [tw, th] = { zellige: [0.1, 0.1], subway: [0.152, 0.076], stack: [0.064, 0.2] }[look.tile], bond = look.tile === 'subway', r = rng(21)
  // `up`: the picture from which on a tile at x, y is set. Mortar is only ever combed two or three feet ahead (`beds`), tile climbs in steps from one end
  const lay = (f: typeof n, x0: number, x1: number, top: number, skip: Opening[], up: (x: number, row: number) => number, beds: [number, number, number, number, number][]) => {
    const items: FieldItem[] = [], back: FieldItem[] = [], cross: V2[] = [], rows = Math.ceil((top - TOP) / th), when = (x: number, y: number) => F(up(x, Math.max(0, (y - TOP) / th - 0.5)))
    for (let j = 0; j < rows; j++) for (let x = x0 - (bond && j % 2 ? tw / 2 : 0); x < x1 - 0.004; x += tw) {
      const e = look.tile === 'zellige' ? 0.011 : 0.002, v = look.tile === 'zellige' ? 0.9 + 0.1 * r() : 0.97 + 0.03 * r(), t = F(up(x + tw / 2, j)), look1 = { r: [(r() - 0.5) * e, (r() - 0.5) * e, (r() - 0.5) * e * 0.6] as V3, in: [t, t] as V2, color: new THREE.Color(look.tileColor).multiplyScalar(v), uv: [r(), r()] as V2 }
      if (x >= x0 && j) cross.push([x, TOP + j * th])
      for (const l of live.cutTile([Math.max(x, x0), TOP + j * th, Math.min(x + tw, x1), Math.min(TOP + (j + 1) * th, top)], skip)) {
        const X = l.map((q) => q[0]), Y = l.map((q) => q[1]), a = Math.min(...X), b = Math.max(...X), c = Math.min(...Y), d = Math.max(...Y), p: V3 = [(a + b) / 2, (c + d) / 2, 0.0085]; if (b - a < 0.008 || d - c < 0.008) continue
        if (l.length === 4) { items.push({ ...look1, p, s: [(b - a - 0.003) / tw, (d - c - 0.003) / th, 1] }); back.push({ p: [p[0], p[1], 0.0022], s: [(b - a) / tw, (d - c) / th, 1], in: [t, t] }) }
        else { const at0 = l.map(([u, w]) => [u - p[0], w - p[1]] as V2); stage.field(extrude(live.inset(at0, 0.0015), 0.009, { bevel: 0.0016 }), mat, [{ ...look1, p }], { castShadow: false }, f.g); stage.field(extrude(at0, 0.003, { bevel: 0 }), m.surface('mortarComb'), [{ p: [p[0], p[1], 0.0022], in: [t, t] }], { castShadow: false }, f.g) }
      }
    }
    stage.field(box(tw, th, 0.009, { bevel: 0.0016 }), mat, items, { castShadow: false }, f.g); stage.field(box(tw, th, 0.003, { bevel: 0 }), m.surface('mortarComb'), back, { castShadow: false }, f.g)
    beds.forEach(([i, a, b, c, d], q) => { const o = fit.mortarBed(stage, a, b, c, d, { seed: q + 3 }); f.g.add(o); stage.show(o, F(i), F(i + 1)) })
    // crosses in the joints until the mortar has set; then grout, a day with the sponge, and a clean wall
    fit.spacers(stage, f.g, cross.filter(([a, b], i) => (bond ? i % 2 === 0 : true) && !skip.some((q) => a > q[0] - 0.012 && a < q[2] + 0.012 && b > q[1] - 0.012 && b < q[3] + 0.012)), { joint: 0.0028, size: 0.02, z: 0.0135, color: '#e9ece8', at: when, until: F(102) })
    const holes = skip.map((q) => [Math.max(0, q[0] - x0), Math.max(0, q[1] - TOP), Math.min(x1 - x0, q[2] - x0), Math.min(top - TOP, q[3] - TOP)] as Opening).filter((q) => q[2] - q[0] > 0.01 && q[3] - q[1] > 0.01)
    const grout = k.mesh(panel(x1 - x0, top - TOP, holes, 0.0065), m.surface('drywall', { color: look.grout }), [x0, TOP, 0]); f.g.add(grout); stage.show(grout, F(102)); const haze = live.groutHaze(stage, x1 - x0, top - TOP, holes, look.grout, f === n ? 2.35 : 9, f === n ? 4 : 7); haze.position.set(x0, TOP, 0.0145); f.g.add(haze); stage.show(haze, F(102), F(103))
  }
  const c = 0.078
  // north from the corner to the right, over the window last; west out of the corner, over the range on a board screwed to the wall
  lay(n, 0.01, 3.94, H - 0.09, [[0.36, 1.4, 1.36, H], [0.01, 1.4, 0.36, H], [WIN[0] - c, WIN[1] - 0.1, WIN[2] + c, WIN[3] + 0.105]], (x, j) => { const s = j + 1.2 * x; return s < 3.5 ? 99 : s < 9 ? 100 : s < 16.5 ? 101 : 102 }, [[99, 0.9, 1.151, 1.41, 1.33], [99, 0.03, 1.21, 0.95, 1.395], [99, 2.8, 0.922, 3.38, 0.965], [100, 3.2, 1.43, 3.92, 1.71], [101, 3.2, 2.11, 3.92, 2.34], [101, 1.95, 2.31, 2.72, 2.5]])
  // the joint between stone and tile is caulked, never grouted
  k.put(k.mesh(at(cyl(0.0035, 0.0035, 3.94, 8, 'x'), 1.98, TOP + 0.001, 0.0138), k.paint), { in: [F(103), F(103)] }, n.g); k.put(k.mesh(merge([[1.6, RANGE - 0.459], [RANGE + 0.459, 5.19]].map(([a, b]) => at(cyl(0.0035, 0.0035, b - a, 8, 'x'), (a + b) / 2, TOP + 0.001, 0.0138))), k.paint), { in: [F(103), F(103)] }, w.g)
  lay(w, 1.6, 5.19, 1.7, [[1.6, 1.4, RANGE - 0.6, 1.71], [RANGE + 0.6, 1.4, 5.2, 1.71]], (x, j) => (j + 1.3 * (5.19 - x) < 3.4 ? 98 : 99), [[98, 2.12, 0.922, 2.75, 1.022], [98, 2.72, 1.02, 3.272, 1.215], [98, 3.364, 1.02, 3.8, 1.215], [98, 3.7, 1.215, 4.5, 1.33], [98, 4.5, 1.31, 5.17, 1.392]])
  const ledger = k.mesh(box(0.916, 0.089, 0.019, { bevel: 0.001, grain: 'x' }), m.surface('pine'), [RANGE, TOP - 0.0445, 0.0105]); w.g.add(ledger); stage.show(ledger, F(98), F(101))
}

function machines(k: Kit) {
  const { stage, n, w } = k, roll = (o: THREE.Object3D, f: typeof n, p: V3, t: PartTiming) => { o.position.set(...p); k.put(o, t, f.g) }
  // the range waits on the truck while fridge and dishwasher go in (see `handover`)
  roll(app.proRange(stage, k.metal), w, [RANGE, 0, 0.012], { in: [F(106), F(106)] }); roll(app.fridge(stage), w, [1.095, 0, 0.012], { in: [F(105), F(105)] }); roll(app.dishwasher(stage), n, [SINK + 0.75, 0, 0.012], { in: [F(105), F(105)] })
  roll(app.apronSink(stage), n, [SINK, TOP - 0.004, BASE_D + 0.062], { in: [0.744, 0.756], from: [0, 0.5, 0.5] }); roll(app.faucet(stage, k.metal), n, [SINK, TOP, 0.12], { in: [F(104), F(104)] })
  k.put(app.potFiller(stage, k.metal), { in: [F(104), F(104)] }, w.g).position.set(RANGE + 0.1, 1.36, 0.014)
}

// ---- lights ----------------------------------------------------------------------------------------

function lights(k: Kit) {
  const { stage, m, n, w, on } = k, proto = canLight(stage), ring = (proto.children[0] as THREE.Mesh).geometry, lens = (proto.children[1] as THREE.Mesh).geometry
  const cans = CANS.map(([x, z]) => ({ p: [x, H - 0.0045, z] as V3, in: [F(105), F(105)] as V2 }))
  stage.field(ring, m.plain({ color: '#f4f2ec', rough: 0.4 }), cans, { from: [0, -0.3, 0], castShadow: false }); { const shine = { power: 0, color: '#ffeedb' }; stage.field(lens, k.glow('#fff0dc', (p) => 0.15 + 13 * on(p)), cans, { from: [0, -0.3, 0], castShadow: false }).userData.can = shine; stage.tween((p) => { shine.power = 17 * on(p) }) }
  // opal globes on brass stems
  const opal = k.glow('#ffe9cf', (p) => 1.1 * on(p), '#f7f3ea'); opal.name = 'opal'; opal.roughness = 0.1
  PENDANTS.forEach((x) => {
    const y = 1.84, g = new THREE.Group(); g.position.set(x, 0, IZ)
    g.add(k.mesh(merge([at(cyl(0.06, 0.06, 0.02, 36, 'y', 0.004), 0, H - 0.01, 0), at(cyl(0.0055, 0.0055, H - y - 0.19, 12), 0, (H + y + 0.19) / 2, 0), at(lathe([[0, 0.11], [0.05, 0.11], [0.058, 0.112], [0.056, 0.146], [0.05, 0.15], [0.016, 0.16], [0.012, 0.2], [0, 0.2]], 40), 0, y, 0)]), k.metal))
    const b = k.mesh(new THREE.SphereGeometry(0.135, 48, 32), opal, [0, y, 0]); b.castShadow = false; g.add(b)
    k.put(g, { in: [F(105), F(105)] })
  })
  // LED strips under the wall cabinets, and the pools of light they throw on tile and stone
  const strips: THREE.BufferGeometry[] = [], onTile: THREE.BufferGeometry[] = [], onStone: THREE.BufferGeometry[] = []
  for (const [f, x, len] of [[n, 0.4, 0.94], [w, 3.33, 1.5], [w, 1.62, RANGE - 0.6 - 1.65]] as [typeof n, number, number][]) {
    const c = x + len / 2, put = (g: THREE.BufferGeometry) => g.applyMatrix4(f.g.matrix)
    strips.push(put(at(box(len, 0.008, 0.014, { bevel: 0 }), c, 1.394, 0.28)))
    onTile.push(put(at(new THREE.PlaneGeometry(len + 0.1, 1.395 - TOP), c, (1.395 + TOP) / 2, 0.022))); onStone.push(put(at(new THREE.PlaneGeometry(len + 0.1, 0.56), c, TOP + 0.0015, 0.3, -Math.PI / 2)))
  }
  const s = k.mesh(merge(strips), k.glow('#ffe0ba', (p) => 9 * on(p))); s.castShadow = false; k.put(s, { in: [F(105), F(105)] })
  pool(k, merge(onTile), 3.2); pool(k, merge(onStone), 1.5)
}
/** Light pool: brightens what is behind it (framebuffer x (1 + pool)), so tile and stone keep their texture. Bright edge at v=1. */
function pool(k: Kit, g: THREE.BufferGeometry, gain: number) {
  const N = 64, d = new Uint8Array(N * N * 4)
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const u = Math.min(i, N - 1 - i) / (N - 1), v = 1 - j / (N - 1), e = smooth(Math.min(1, u * 7)) / (1 + (v * 2.1) ** 2) * (1 - smooth(Math.max(0, v - 0.75) * 4)); d.fill(255 * e, (j * N + i) * 4, (j * N + i) * 4 + 4) }
  const t = new THREE.DataTexture(d, N, N); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true
  const mat = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.OneFactor }), o = new THREE.Mesh(g, mat)
  o.userData.overlay = true; k.stage.group.add(o); k.stage.tween((q) => { const a = gain * k.on(q); o.visible = a > 0; mat.color.setRGB(a, a * 0.93, a * 0.8) })
}

// ---- furniture -------------------------------------------------------------------------------------

/** Upholstered barrel-back seat on tapered wood legs, facing -z. h = seat height. Groups: wood, fabric, metal. */
function seat(h: number, backTop: number, foot: boolean) {
  const wood: THREE.BufferGeometry[] = [], fab: THREE.BufferGeometry[] = [], met: THREE.BufferGeometry[] = [], y = h - 0.075, sp = 0.035, welt = 0.0034
  for (const x of [-1, 1]) for (const z of [-1, 1]) wood.push(tube([[x * 0.185, y, z * 0.17], [x * (0.185 + sp), 0, z * (0.17 + sp)]], 0.0155, { straight: true, seg: 3, radial: 14 }))
  wood.push(at(box(0.4, 0.04, 0.022, { bevel: 0.004 }), 0, y - 0.012, -0.17), at(box(0.4, 0.04, 0.022, { bevel: 0.004 }), 0, y - 0.012, 0.17), at(box(0.022, 0.04, 0.33, { bevel: 0.004 }), -0.187, y - 0.012, 0), at(box(0.022, 0.04, 0.33, { bevel: 0.004 }), 0.187, y - 0.012, 0))
  // cushion: a crowned cover sewn from three panels, a boxing strip round it, piping in both edges
  const E = [-1, -0.98, -0.94, -0.86, -0.72, -0.55], S0 = 0.4, groove = [-0.07, -0.035, -0.012, 0, 0.012, 0.035, 0.07], U = [...E.slice(0, 5), ...groove.map((g) => g - S0), -0.2, 0, 0.2, ...groove.map((g) => g + S0), ...E.slice(0, 5).reverse().map((e) => -e)], V = [...E, -0.35, -0.12, 0.12, 0.35, ...E.slice().reverse().map((e) => -e)]
  const plan = (u: number, v: number): V2 => [0.236 * u * (1 - 0.075 * v ** 8), 0.221 * v * (1 - 0.075 * u ** 8) - 0.01], puff = (u: number) => (1 - Math.abs(u) ** 6) ** 0.55
  const topAt = (u: number, v: number): V3 => { const [x, z] = plan(u, v), g = Math.exp(-(((Math.abs(u) - S0) / 0.022) ** 2)); return [x, h - 0.008 + 0.024 * puff(u) * puff(v) - 0.005 * g * puff(v) + 0.0016 * Math.sin(u * 9 + v * 5) * puff(u) * puff(v), z] }
  fab.push(loft([...V].reverse().map((v) => U.map((u) => topAt(u, v))), { crease: 1.1, grain: 'x' }))
  const edge: V2[] = [...[...V].reverse().map((v) => [1, v] as V2), ...[...U].reverse().slice(1).map((u) => [u, -1] as V2), ...V.slice(1).map((v) => [-1, v] as V2), ...U.slice(1, -1).map((u) => [u, 1] as V2)], round = (y0: number, o: number): V3[] => edge.map(([u, v]) => { const [x, z] = plan(u, v), l = Math.hypot(u ** 5, v ** 5); return [x + (o * u ** 5) / l, y0, z + (o * v ** 5) / l] })
  fab.push(loft([round(h - 0.07, -0.006), round(h - 0.066, 0), round(h - 0.052, 0.005), round(h - 0.036, 0.0065), round(h - 0.02, 0.005), round(h - 0.008, 0)], { closed: true, crease: 1.1, grain: 'x' }), at(box(0.44, 0.004, 0.41, { bevel: 0 }), 0, h - 0.069, -0.01))
  for (const [q, o] of [[h - 0.008, 0.001], [h - 0.066, 0.001]]) fab.push(tube(round(q, o).filter((_, i) => i % 2 === 0), welt, { closed: true, radial: 6, seg: 110 }))
  // back: a padded band with a seam on either side, piping all the way round
  const c0 = h + 0.11, B0 = 0.66, A = [-1.375, -1.36, -1.32, -1.24, -1.12, -1, -0.86, ...groove.map((g) => g * 1.3 - B0), -0.5, -0.36, -0.24, -0.12], N = [...A, 0, ...A.slice().reverse().map((q) => -q)]
  const backAt = (a: number, q: number, skin = 0): V3 => {
    const t = Math.abs(a) / 1.375, up = backTop - (backTop - c0) * 0.55 * t ** 2.4, lo = c0 + 0.02 * t, mid = (up + lo) / 2, hh = (up - lo) / 2, end = Math.min(1, 0.5 + ((1.375 - Math.abs(a)) / 0.11) ** 0.6 * 0.5), cs = Math.sign(Math.cos(q)) * Math.abs(Math.cos(q)) ** 0.6, sn = Math.sign(Math.sin(q)) * Math.abs(Math.sin(q)) ** 0.6
    const fat = 0.021 * end - 0.0045 * Math.exp(-(((Math.abs(a) - B0) / 0.022) ** 2)) + skin, rr = 0.235 + fat * cs + 0.03 * ((mid + hh * sn - c0) / (backTop - c0)); return [Math.sin(a) * rr, mid + (hh * end + skin) * sn, Math.cos(a) * rr * 0.97 - 0.015]
  }
  fab.push(loft(N.map((a) => Array.from({ length: 16 }, (_, j) => backAt(a, (j / 16) * Math.PI * 2)).reverse()), { closed: true, crease: 1.4, caps: true, grain: 'x' }))
  fab.push(tube([...N.map((a) => backAt(a, Math.PI / 2, 0.001)), ...[...N].reverse().map((a) => backAt(a, -Math.PI / 2, 0.001))], welt, { closed: true, radial: 6, seg: 150 }))
  for (const x of [-1, 1]) wood.push(tube([[x * 0.15, y, 0.168], [x * 0.158, c0 + 0.04, 0.178]], 0.012, { straight: true, seg: 2, radial: 12 }))
  if (foot) { const f = 0.24, o = 0.185 + sp * (1 - f / y), q = 0.17 + sp * (1 - f / y); met.push(pipe([[-o, f, q], [-o, f, -q], [o, f, -q], [o, f, q]], 0.008, 0.02, 12), at(cyl(0.008, 0.008, 2 * o, 12, 'x'), 0, f, q)) } else met.push(box(0.001, 0.001, 0.001, { bevel: 0 }))
  return groups([merge(wood), merge(fab), merge(met)])
}

function furniture(k: Kit) {
  const { m } = k, fabric = k.look.island === 'oak' ? app.alias(k.stage, m.surface('leather', { cA: '#a8734a', cB: '#8d5d3a' }), 'saddle') : m.surface('linen', { color: k.look.seat, scale: 1.4 }), g = seat(0.665, 0.95, true)
  // pushed in, but not in line; a scan of a real stool where it is loaded
  ;[IX - 0.8, IX + 0.02, IX + 0.83].forEach((x, i) => { const real = scan(k.stage, k.look.island === 'oak' ? 'stool-velvet-cognac' : 'stool-velvet-oat', { rough: 1.15 }), p: V3 = [x, 0, 0.62 + [0.02, 0.05, 0][i]], ry = [0.05, -0.04, 0.16][i]; if (real) { real.position.set(p[0], 0, p[2] + 0.04); real.rotation.y = Math.PI + ry } k.put(real ?? k.mesh(g, [k.oak, fabric, k.metal], p, [0, ry, 0]), LIVED) })
  k.put(k.mesh(box(2.6, 0.007, 0.8, { bevel: 0.002, uv: [1.3, 0.4] }), m.surface('runner', { turn: false }), [-0.45, 0.0035, -1.33]), LIVED)
}

// ---- still life ------------------------------------------------------------------------------------

/** Branches of narrow leaves in a vase; leaves are one instanced field. */
function branches(k: Kit, at0: V3, o: { n: number; h: number; spread: number; leaf: string; seed: number; len?: number }, t: PartTiming) {
  const r = rng(o.seed), stems: THREE.BufferGeometry[] = [], leaves: FieldItem[] = [], v = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler()
  for (let i = 0; i < o.n; i++) {
    const a = (i / o.n) * 6.283 + r() * 0.9, L = o.h * (0.7 + 0.45 * r()), s = o.spread * (0.45 + 0.7 * r()), pts: V3[] = [0, 0.35, 0.7, 1].map((u) => [Math.cos(a) * s * u ** 1.6, L * u - 0.18 * s * u * u, Math.sin(a) * s * u ** 1.6])
    const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))); stems.push(tube(pts, 0.0024, { radial: 6, seg: 14 }))
    const nl = Math.round(15 * L / o.h)
    for (let j = 0; j < nl; j++) { const u = 0.3 + (0.7 * j) / (nl - 1), p = c.getPointAt(u), d = c.getTangentAt(u), b = j * 2.4 + r(); v.set(Math.cos(b), 0.25, Math.sin(b)).addScaledVector(d, 0.75).normalize(); q.setFromUnitVectors(new THREE.Vector3(1, 0, 0), v); e.setFromQuaternion(q); const sh = 0.8 + 0.4 * r(); leaves.push({ p: [at0[0] + p.x, at0[1] + p.y, at0[2] + p.z], r: [e.x + r() * 1.2, e.y, e.z], s: 0.7 + 0.5 * r(), color: new THREE.Color(o.leaf).multiplyScalar(sh) }) }
  }
  const L = o.len ?? 0.062, leaf = new THREE.BufferGeometry(), P: number[] = [], I: number[] = [], ws = [0, 0.62, 1, 0.8, 0.42, 0]
  ws.forEach((w, i) => { const x = (i / 5) * L, z = w * L * 0.115; P.push(x, -0.12 * z - 0.1 * x * x / L, -z, x, 0.0 - 0.1 * x * x / L, 0, x, -0.12 * z - 0.1 * x * x / L, z) })
  for (let i = 0; i < 5; i++) for (const c of [0, 1]) { const a = i * 3 + c; I.push(a, a + 1, a + 4, a, a + 4, a + 3) }
  leaf.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); leaf.setIndex(I); leaf.computeVertexNormals(); metricUV(leaf, 'x')
  k.put(k.mesh(merge(stems), k.m.plain({ color: '#6b5b41', rough: 0.8 }), at0), t)
  k.stage.field(leaf, k.m.plain({ color: '#ffffff', rough: 0.55, side: THREE.DoubleSide }), leaves, { in: t.in, from: t.from })
}
const lemon = () => lathe([[0, 0], [0.004, 0.001], [0.007, 0.006], [0.019, 0.014], [0.0275, 0.03], [0.029, 0.041], [0.0265, 0.054], [0.017, 0.069], [0.008, 0.075], [0.006, 0.081], [0, 0.083]], 24, 3)
const bowl = (r: number, h: number, t = 0.006): V2[] => [[0, 0], [r * 0.42, 0], [r * 0.45, 0.006], [r * 0.78, h * 0.45], [r, h], [r - t, h + 0.001], [r * 0.76 - t, h * 0.47], [r * 0.4, 0.014], [0, 0.012]]
const book = (w: number, h: number, d: number) => [at(box(w, 0.0025, d, { bevel: 0.0008 }), 0, 0.00125, 0), at(box(w, 0.0025, d, { bevel: 0.0008 }), 0, h - 0.00125, 0), at(box(0.004, h, d, { bevel: 0.0012 }), -w / 2 + 0.002, h / 2, 0)]

function stillLife(k: Kit) {
  const { stage, m, n, w } = k, T = TOP, drop = (_i: number): PartTiming => LIVED
  const stoneware = m.plain({ color: '#e9e4d8', rough: 0.42 }), clay = m.surface('plaster', { color: '#cdb79a', scale: 0.4 }), white = m.plain({ color: '#f4f2ec', rough: 0.16, clearcoat: 0.6 }), walnut = m.surface('walnut'), page = m.plain({ color: '#e9e3d5', rough: 0.9 })
  /** A real thing where its scan is loaded; false where it is not, so that the handmade one takes its place */
  const real = (o: THREE.Object3D | null, p: V3, ry = 0, f?: typeof n, rx = 0) => { if (!o) return false; o.rotation.order = 'YXZ'; o.position.set(...p); o.rotation.set(rx, ry, 0); k.put(o, LIVED, f?.g); return true }
  // island: lemons, a jar of branches, two cookbooks and a mug
  const L: V3 = [IX + 0.2, T, IZ - 0.05]
  if (!real(scan(stage, 'lemon-bowl', { size: 1.08 }), L, 0.6)) {
    k.put(k.mesh(lathe(bowl(0.17, 0.066), 56, 0.7), stoneware, L), drop(1))
    const lem: [number, number, number, number, number][] = [[0.055, 0.03, 0.01, 0.3, 1.3], [-0.06, 0.03, 0.03, 1.4, 1.5], [0.0, 0.03, -0.065, 2.6, 1.2], [0.01, 0.032, 0.075, 4, 1.45], [-0.075, 0.045, -0.045, 5, 1.2], [0.085, 0.045, -0.05, 0.9, 1.6], [0.0, 0.078, 0.005, 2.1, 1.35], [0.058, 0.082, 0.05, 3.5, 1.2]]
    stage.field(at(lemon(), 0, -0.04, 0), m.plain({ color: '#e6b422', rough: 0.45 }), lem.map(([x, y, z, ry, rz]) => ({ p: [L[0] + x * 1.12, L[1] + y * 1.05 + 0.014, L[2] + z * 1.12] as V3, r: [0, ry, rz] as V3, s: 1.14 })), drop(1))
  }
  const V: V3 = [IX - 0.58, T, IZ + 0.07], cutLeaves = bench.cutBranches(stage, [['branch-f', 0.6, 0.004, -0.003, 0.7, [0.1, 0, -0.2]], ['branch-g', 0.66, -0.01, 0.006, 2.2, [-0.12, 0, 0.16]], ['branch-g', 0.52, 0.01, 0.01, 4.2, [0.18, 0, 0.05]]], 0.235, 0.042)
  if (!cutLeaves || !real(scan(stage, 'vase-white', { size: 0.8, tint: '#efe6d8' }), V, 0.4) || !real(cutLeaves, V)) { k.put(k.mesh(lathe([[0, 0], [0.055, 0], [0.085, 0.03], [0.1, 0.09], [0.088, 0.15], [0.05, 0.195], [0.036, 0.22], [0.042, 0.245], [0.036, 0.245], [0.03, 0.22], [0, 0.2]], 52, 0.8), clay, V), drop(0)); branches(k, [V[0], T + 0.2, V[2]], { n: 9, h: 0.5, spread: 0.36, leaf: '#8a9a72', seed: 5 }, drop(0)) }
  const B: V3 = [IX + 0.72, T, IZ + 0.17]
  if (!real(scan(stage, 'cookbooks', { size: 0.92 }), B, 1.12)) {
    k.put(k.mesh(merge(book(0.21, 0.028, 0.27)), m.surface('linen', { color: '#7c8574' }), B, [0, 0.35, 0]), drop(2)); k.put(k.mesh(merge(book(0.19, 0.022, 0.245)), m.surface('linen', { color: '#d9cbb2' }), [B[0], T + 0.028, B[2]], [0, 0.2, 0]), drop(3))
    k.put(k.mesh(merge([at(box(0.2, 0.022, 0.26, { bevel: 0 }), B[0] + 0.001, T + 0.014, B[2], 0, 0.35), at(box(0.182, 0.016, 0.236, { bevel: 0 }), B[0] + 0.001, T + 0.039, B[2], 0, 0.2)]), page), drop(3))
  }

  // west counter: boards leaning on the tile, a crock of spoons, oil and salt, a pot on the range, paper towels by the fridge
  const board = (bw: number, bh: number, r: number) => extrude(roundRect(bw, bh, r, 6).map(([a, b]) => [a, b + bh / 2] as V2), 0.02, { bevel: 0.003, grain: 'y' })
  const lean = -0.17, xw = RANGE + 0.86
  if (!real(scan(stage, 'cutting-board-acacia', { rough: 1.1 }), [xw + 0.17, T + 0.003, 0.081], 0, w, lean)) k.put(k.mesh(merge([at(board(0.27, 0.41, 0.03), 0, 0, 0), at(box(0.035, 0.12, 0.02, { bevel: 0.004, grain: 'y' }), 0, 0.45, 0)]), walnut, [xw + 0.06, T + 0.002, 0.105], [lean, 0, 0]), drop(4), w.g)
  if (!real(scan(stage, 'cutting-board-light', { size: 1.02 }), [xw, T, 0.178], 0, w)) k.put(k.mesh(board(0.3, 0.3, 0.15), k.oak, [xw - 0.1, T + 0.002, 0.135], [lean, 0, 0]), drop(5), w.g)
  real(live.utensils(stage, k.oak), [RANGE + 0.6, T, 0.15], 0.5, w); real(live.oilBottle(stage), [RANGE - 0.565, T, 0.13], 0.7, w)
  real(scan(stage, 'salt-pepper', { size: 1 }), [RANGE - 0.57, T, 0.25], 0.5, w); const roll = live.towelRoll(stage), stand = k.mesh(merge([at(cyl(0.078, 0.08, 0.016, 40, 'y', 0.003), 0, 0.008, 0)]), walnut), rod = k.mesh(merge([at(cyl(0.006, 0.006, 0.32, 18), 0, 0.17, 0), at(new THREE.SphereGeometry(0.0115, 22, 16), 0, 0.334, 0)]), k.metal); roll.children.forEach((c) => (c.position.y = 0.0165)); roll.add(stand, rod); real(roll, [1.79, T, 0.16], 0.2, w)
  if (!real(scan(stage, 'dutch-oven', { tint: k.look.paint === '#f1efe8' ? '#ffffff' : '#b9c7bf' }), [RANGE + 0.27, TOP + 0.0365, 0.245], 0.12, w)) {
    const pot = m.plain({ color: k.look.paint === '#f1efe8' ? '#e8e2d2' : '#5c7470', rough: 0.18, clearcoat: 0.9 })
    k.put(k.mesh(merge([lathe([[0, 0], [0.105, 0], [0.12, 0.012], [0.128, 0.11], [0.133, 0.115], [0.133, 0.122], [0.12, 0.135], [0.06, 0.155], [0.02, 0.158], [0, 0.158]], 52), ...[-1, 1].map((s) => at(tube([[0, 0, -0.045], [0.03, 0.004, -0.03], [0.035, 0.004, 0.03], [0, 0, 0.045]], 0.008), s * 0.123, 0.092, 0, 0, s > 0 ? 0 : Math.PI))]), pot, [RANGE + 0.29, TOP + 0.037, 0.21]), drop(7), w.g)
    k.put(k.mesh(at(lathe([[0, 0], [0.012, 0], [0.01, 0.008], [0.02, 0.016], [0.02, 0.026], [0, 0.03]], 24), RANGE + 0.29, TOP + 0.037 + 0.156, 0.21), k.metal), drop(7), w.g)
  }
  // tea towel over the oven rail, a dish cloth over the front of the sink
  const cloth = (tw: number, front: number, back: number, a: number, wave: number, seed: number) => {
    const L2 = front + back + Math.PI * a, g = new THREE.PlaneGeometry(tw, 1, 30, 48), cp = g.attributes.position as THREE.BufferAttribute, uv = new Float32Array(cp.count * 2)
    for (let i = 0; i < cp.count; i++) {
      const x = cp.getX(i), s = (0.5 - cp.getY(i)) * L2; let y: number, z: number; if (s < front) { y = -(front - s); z = a } else if (s < front + Math.PI * a) { const q = (s - front) / a; y = Math.sin(q) * a; z = Math.cos(q) * a } else { y = -(s - front - Math.PI * a); z = -a }
      const d = Math.max(0, -y), f = d ** 0.75 * wave * (Math.sin((x / tw) * 13 + seed + d * 2) + 0.45 * Math.sin((x / tw) * 27 + seed * 2.3 - d * 5)) * (z > 0 ? 1 : 0.4); cp.setXYZ(i, x * (1 - d * 0.16) + d * 0.02 * Math.sin(seed), y + (z > 0 ? 0.012 * (x / tw) * Math.min(1, d * 6) : 0), z + Math.max(-0.001, f + d ** 0.75 * wave * 1.1) + (z > 0 ? 0.001 : 0)); uv[i * 2] = x + 0.2; uv[i * 2 + 1] = s
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.computeVertexNormals(); return g
  }
  k.put(k.mesh(cloth(0.3, 0.4, 0.18, 0.018, 0.03, 1), m.surface('teaTowel', { side: THREE.DoubleSide }), [RANGE - 0.18, 0.685, 0.734]), drop(8), w.g)
  k.put(k.mesh(cloth(0.24, 0.2, 0.12, 0.0175, 0.04, 2.4), m.surface('teaTowel', { side: THREE.DoubleSide }), [SINK + 0.22, TOP - 0.004, BASE_D + 0.05]), drop(8), n.g)
  // by the faucet: hand soap and a dish brush in its cup, clear of the pump that belongs to the faucet; a towel laid down where glasses dry
  const S: V3 = [SINK + 0.33, T, 0.11]
  if (!real(scan(stage, 'soap-white', { size: 0.95 }), S, 0.5, n)) { k.put(k.mesh(lathe([[0.0002, 0], [0.03, 0], [0.034, 0.004], [0.034, 0.105], [0.028, 0.122], [0.014, 0.13], [0.014, 0.142], [0.0002, 0.142]], 32), m.plain({ color: '#6b3a17', rough: 0.09, clearcoat: 1 }), S), drop(6), n.g); k.put(k.mesh(merge([at(cyl(0.015, 0.015, 0.016, 20), S[0], T + 0.148, S[2]), pipe([[S[0], T + 0.15, S[2]], [S[0], T + 0.19, S[2]], [S[0] - 0.012, T + 0.19, S[2] + 0.04]], 0.0045, 0.008, 10)]), m.plain({ color: '#161514', rough: 0.4 })), drop(6), n.g) }
  k.put(k.mesh(lathe([[0.0002, 0], [0.036, 0], [0.038, 0.004], [0.038, 0.085], [0.034, 0.085], [0.033, 0.01], [0.0002, 0.01]], 28), stoneware, [S[0] + 0.115, T, 0.105]), LIVED, n.g); { const [stick, hair] = live.dishBrush(), b = new THREE.Group(); b.add(k.mesh(stick, k.oak), k.mesh(hair, m.plain({ color: '#d8c79c', rough: 0.95 }))); b.position.set(S[0] + 0.107, T + 0.0125, 0.104); b.rotation.set(0.05, 0.6, -0.2); k.put(b, LIVED, n.g) }
  real(scan(stage, 'towel-folded', { size: 0.62 }), [SINK + 0.78, T, 0.33], 0.25, n)
  // bread on its board under the wall cabinets
  k.put(k.mesh(at(extrude(roundRect(0.38, 0.25, 0.03, 6) as V2[], 0.019, { bevel: 0.003, grain: 'x' }), 0, 0.0095, 0, -Math.PI / 2), walnut, [0.86, T, 0.31], [0, 0.16, 0]), LIVED, n.g); real(scan(stage, 'bread-loaf', { size: [0.98, 0.98, 0.8] }), [0.85, T + 0.0185, 0.31], 0.5, n)
  const C: V3 = [IX + 1.0, T, IZ - 0.16]; if (!real(scan(stage, 'mug-modern', { size: 0.95, tint: '#7f8f8a' }), C, -0.7)) k.put(k.mesh(merge([lathe([[0.0002, 0], [0.03, 0], [0.038, 0.006], [0.0425, 0.03], [0.042, 0.082], [0.0385, 0.083], [0.038, 0.03], [0.0002, 0.012]], 40), tube([[0.04, 0.068, 0], [0.062, 0.07, 0], [0.071, 0.045, 0], [0.06, 0.02, 0], [0.039, 0.02, 0]], 0.0055, { radial: 9, seg: 24 })]), m.plain({ color: '#5f6b66', rough: 0.3, clearcoat: 0.4 }), C, [0, -0.7, 0]), drop(3)); k.put(k.mesh(at(new THREE.CircleGeometry(0.036, 32), 0, 0.066, 0, -Math.PI / 2), m.plain({ color: '#2a1509', rough: 0.05 }), C), drop(3))

  // window sill herbs, floating oak shelves with everyday china
  for (const [x, i] of [[SINK - 0.52, 0], [SINK + 0.5, 1]] as V2[]) { if (real(scan(stage, i ? 'basil-pot' : 'plant-white-pot', { size: i ? 0.62 : 0.56 }), [x, WIN[1] + 0.001, -0.014], i * 2 + 0.4, n)) continue; const y = WIN[1] + 0.002; k.put(k.mesh(lathe([[0, 0], [0.036, 0], [0.047, 0.075], [0.05, 0.076], [0.05, 0.088], [0.044, 0.088], [0.042, 0.07], [0, 0.07]], 28), i === 1 ? clay : stoneware, [x, y, -0.015]), drop(6 + i), n.g); branches(k, [x - 3.1, y + 0.07, -2.615], { n: 7, h: 0.13, spread: 0.08, leaf: i === 1 ? '#6f8f4a' : '#7d9560', seed: 30 + i, len: 0.034 }, drop(6 + i)) }
  const sx = 3.56, shelf = (y: number, i: number) => k.put(k.mesh(box(0.66, 0.045, 0.25, { bevel: 0.002, grain: 'x', uv: [i, 0.3 * i] }), k.oak, [sx, y, 0.139]), { in: [F(104), F(104)] }, n.g)
  shelf(1.5, 0); shelf(1.9, 1)
  const plates = (N: number, r: number) => Array.from({ length: N }, (_, i) => at(lathe([[0, 0], [r * 0.6, 0], [r, 0.014], [r, 0.017], [r * 0.58, 0.005], [0, 0.005]], 40), 0, i * 0.009, 0)), cups = (N: number) => Array.from({ length: N }, (_, i) => at(lathe([[0, 0], [0.024, 0], [0.038, 0.03], [0.041, 0.075], [0.038, 0.075], [0.034, 0.03], [0, 0.008]], 28), (i % 2) * 0.094 + 0.004 * i, 0, Math.floor(i / 2) * 0.09))
  k.put(k.mesh(merge([...plates(7, 0.125).map((g, i) => at(g, -0.185 + 0.002 * Math.sin(i * 2), 1.523, 0.14)), ...Array.from({ length: 4 }, (_, i) => at(lathe(bowl(0.075, 0.05, 0.004), 36, 0.7), 0.03 + 0.002 * i, 1.523 + i * 0.017, 0.14)), ...cups(4).map((g) => at(g, 0.168, 1.523, 0.085)), ...plates(4, 0.095).map((g) => at(g, 0.2, 1.923, 0.14))]), white, [sx, 0, 0]), drop(3), n.g)
  if (!real(scan(stage, 'vase-jug', { size: 0.66 }), [sx - 0.2, 1.923, 0.13], 0.5, n)) k.put(k.mesh(at(lathe([[0, 0], [0.05, 0], [0.07, 0.05], [0.058, 0.13], [0.045, 0.16], [0.052, 0.19], [0.047, 0.19], [0.04, 0.16], [0, 0.14]], 40, 0.8), -0.18, 1.923, 0.13), clay, [sx, 0, 0]), drop(4), n.g); branches(k, [sx - 3.28, 2.08, -2.47], { n: 6, h: 0.2, spread: 0.2, leaf: '#8a9a72', seed: 9, len: 0.045 }, drop(4))
  const tumblers = new THREE.Group(); n.g.add(tumblers); glasses(stage, 'rocks', [[-0.045, 0.1], [0.045, 0.095], [-0.04, 0.19], [0.05, 0.188]].map(([x, z]) => [sx + x, 1.9226, z] as V3), tumblers); k.put(tumblers, LIVED, n.g)
}

// ---- dining room beyond ----------------------------------------------------------------------------

function dining(k: Kit) {
  const { m } = k, z = 4.45, t = LIVED, g = seat(0.47, 0.83, false), fabric = m.surface('linen', { color: '#d8cdb9', scale: 1.4 })
  k.put(k.mesh(merge([at(box(2.0, 0.045, 0.98, { bevel: 0.006 }), 0, 0.735, 0), ...[-0.62, 0.62].flatMap((x) => [at(box(0.13, 0.62, 0.13, { bevel: 0.008, grain: 'y' }), x, 0.38, 0), at(box(0.13, 0.07, 0.78, { bevel: 0.01, grain: 'z' }), x, 0.035, 0), at(box(0.13, 0.06, 0.74, { bevel: 0.01, grain: 'z' }), x, 0.682, 0)]), at(box(1.24, 0.09, 0.05, { bevel: 0.005 }), 0, 0.3, 0)]), k.oak, [0, 0, z]), t)
  ;[[-0.5, z - 0.62, Math.PI], [0.5, z - 0.64, Math.PI], [-0.5, z + 0.62, 0], [0.5, z + 0.62, 0], [1.22, z, Math.PI / 2], [-1.22, z, -Math.PI / 2]].forEach(([x, zz, ry], i) => { const real = scan(k.stage, 'chair-linen', { rough: 1.1 }); if (real) { real.position.set(x, 0, zz); real.rotation.y = ry + Math.PI + [0.05, -0.08, 0.03, -0.04, 0.1, 0.02][i] } k.put(real ?? k.mesh(g, [k.oak, fabric, k.metal], [x, 0, zz], [0, ry, 0]), t) })
  // linear brass chandelier with opal shades
  const opal = k.glow('#ffe9cf', (p) => 1.6 * k.on(p), '#f7f3ea'), y = 1.72, c = new THREE.Group(); c.position.set(0, 0, z); opal.name = 'opal'; opal.roughness = 0.1
  c.add(k.mesh(merge([at(cyl(0.065, 0.065, 0.02, 32, 'y', 0.004), 0, H - 0.01, 0), at(cyl(0.006, 0.006, H - y - 0.02, 12), 0, (H + y) / 2, 0), at(cyl(0.009, 0.009, 1.1, 14, 'x', 0.002), 0, y, 0), ...[-0.5, -0.17, 0.17, 0.5].map((x) => at(cyl(0.02, 0.024, 0.05, 20), x, y - 0.02, 0))]), k.metal))
  const globes = k.mesh(merge([-0.5, -0.17, 0.17, 0.5].map((x) => at(new THREE.SphereGeometry(0.062, 28, 20), x, y - 0.09, 0))), opal); globes.castShadow = false; c.add(globes)
  k.put(c, { in: [F(105), F(105)] })
  // drapes, canvas, centrepiece
  const drape = (x0: number, w0: number) => { const n = 70, rings = [2.42, 1.2, 0.02].map((yy, j) => Array.from({ length: n + 1 }, (_, i) => [x0 + (w0 * i) / n, yy, 6.18 + (0.035 + 0.008 * j) * Math.sin((i / n) * 6.283 * 6 + j * 0.25)] as V3)); return loft(rings, { crease: 2, grain: 'y' }) }
  k.put(k.mesh(merge([drape(-1.75, 0.55), drape(1.2, 0.55)]), m.surface('linen', { color: '#f6f2e8', side: THREE.DoubleSide, scale: 1.6 })), t); k.put(k.mesh(at(cyl(0.011, 0.011, 3.7, 14, 'x', 0.002), 0, 2.44, 6.18), k.metal), t)
  k.put(k.mesh(box(1.2, 0.9, 0.035, { bevel: 0.002, grain: 'x', uv: [0.6, 0.45] }), m.surface('canvasArt'), [-3.075, 1.55, z], [0, Math.PI / 2, 0]), t)
  const fruit = scan(k.stage, 'fruit-bowl-wood'); if (fruit) { fruit.position.set(0.1, 0.7577, z); fruit.rotation.y = 0.7 } k.put(fruit ?? k.mesh(lathe(bowl(0.17, 0.1), 48, 0.7), m.plain({ color: '#e9e4d8', rough: 0.42 }), [0.1, 0.758, z]), t)
}

// ---- jobsite dressing ------------------------------------------------------------------------------

/** The jobsite kit is built from many small parts; fold a prop into one mesh with a material group each. */
function collapse(k: Kit, o: THREE.Object3D): THREE.Object3D {
  const by = new Map<THREE.Material, THREE.BufferGeometry[]>(), fields: THREE.InstancedMesh[] = []; o.updateMatrixWorld(true)
  o.traverse((c) => { const x = c as THREE.Mesh; if (!x.isMesh) return; if ((x as THREE.InstancedMesh).isInstancedMesh) { fields.push(x as THREE.InstancedMesh); return } const q = x.material as THREE.Material; by.set(q, [...(by.get(q) ?? []), x.geometry.clone().applyMatrix4(x.matrixWorld)]) })
  if (!by.size) return o
  const m = k.mesh(groups([...by.values()].map((l) => merge(l))), [...by.keys()]); fields.forEach((f) => m.add(f)); return m
}

// ---- floor and cabinet days: what stands about ------------------------------------------------------

/** Boards racked out ahead of the row that is being nailed, and the tools that travel with it. `items`: every board of the floor with the time it is laid. */
function nailing(k: Kit, items: FieldItem[], bw: number) {
  const { stage, m } = k, add = (o: THREE.Object3D, p: V3, ry: number, a: number, b: number) => { o.position.set(...p); o.rotation.y = ry; stage.show(stage.add(o), a, b); return o }, row = (q: FieldItem) => Math.round((q.p[2] - R[2]) / bw - 0.5), oak = m.surface('oakPlank', { rough: 0.82 }), geo = box(2, 0.019, bw - 0.001, { bevel: 0.0011, grain: 'x' })
  const laid = (q: number) => items.filter((i) => (i.in![0] + i.in![1]) / 2 <= q / 126), edge = (q: number, x: number) => R[2] + bw * (1 + Math.max(-1, ...laid(q).filter((i) => Math.abs(i.p[0] - x) < (i.s as V3)[0] + 0.02).map(row)))
  const STACK: Opening = [-3.1, 1.32, -0.85, 2.7], COIL: Opening = [-1.56, -0.3, -1.06, 0.2]
  // nailer, mallet and cleats go along the edge; the compressor stays by the patio door with its hose over the finished rows
  for (const [q, x, n] of [[80, 0.62, 5], [81, 0.35, 5], [82, 0.72, 5], [83, -0.55, 3]]) {
    const z = edge(q, x), a = F(q), b = F(q + 1), t = [0.1, -0.12, 0.06, 0.14][q - 80]
    stage.show(day.racked(stage, items, geo, oak, { z: R[2], pitch: bw, from: 1 + Math.max(...laid(q).map(row)), n, clear: q < 82 ? [STACK, COIL] : [STACK], seed: q }), a, b)
    add(day.cleatNailer(stage), [x, 0.0002, z], t, a, b); const e: V3 = [x - Math.sin(t) * 0.33, 0.184, z - Math.cos(t) * 0.33], c: V3 = [1.42, 0.0, -2.2]
    const w = Math.max(0.12, z - 0.62 + 1.9), mid = (f: number, s: number): V3 => [e[0] + (c[0] - 0.32 - e[0]) * f + 0.18 * s, 0.0075, Math.min(z - 0.12, Math.max(-2.5, e[2] - 0.12 - f * w * 0.72 + 0.22 * s * Math.min(1, w)))]
    stage.show(stage.add(day.hose(stage, [e, [e[0] - 0.02, 0.165, e[2] - 0.05], [e[0] - 0.03, 0.05, Math.max(-2.52, e[2] - 0.13)], mid(0.12, -0.4), mid(0.3, -1), mid(0.48, 0.5), mid(0.66, 1), mid(0.8, 0.2), mid(0.92, -0.2), [c[0] - 0.33, 0.027, c[2] + 0.2], [c[0] - 0.27, 0.0265, c[2] + 0.14], [c[0] - 0.22, 0.06, c[2] + 0.1], [c[0] - 0.16, 0.15, c[2] + 0.07], [c[0] - 0.1, 0.214, c[2] + 0.04]])), a, b)
    add(day.mallet(stage), [x - 0.52, 0.0003, z - 0.3], 0.5 + 0.7 * (q - 80), a, b); add(day.cleatBox(stage), [x + 0.55, 0.0003, z - (q === 80 ? 0.28 : 0.42)], -0.4 + 0.5 * (q - 80), a, b)
  }
  add(day.scan(stage, 'compressor') ?? plumb.glueCans(stage), [1.42, 0.0188, -2.2], -0.5, F(80), F(84)); add(day.plyScrap(stage, 0.78, 0.68, 3), [1.42, 0.0003, -2.18], -0.32, F(80), F(84)) // on a scrap of plywood: it bridges the open row on the first morning
  // the stack in the corner gets lower, one carton open; what is left of it goes on in the dining room
  add(day.scan(stage, 'flooring-stack') ?? fit.carton(stage, 1.95, 0.36, 0.24), [-2.06, -0.0196, 1.98], 0.05, UNDER.felt[1], F(82)); add(day.scan(stage, 'flooring-stack', { size: [1, 0.67, 1] }) ?? fit.carton(stage, 1.95, 0.24, 0.24), [-2.06, -0.0196, 1.98], 0.05, F(82), F(83))
  for (const [q, y, x, z, r] of [[80, -0.0196, -1.95, 1.52, -0.04], [81, -0.0196, -1.88, 1.5, 0.03], [82, -0.0196, -1.95, 1.54, -0.07], [83, 0.0002, -1.85, 0.75, 0.09]]) add(day.openPlanks(stage, oak, { n: [4, 3, 2, 3][q - 80], seed: q }), [x, y, z], r, F(q), F(q + 1))
  // swept and vacuumed before it is covered
  add(day.scan(stage, 'shop-vac') ?? job.shopVac(stage), [-1.95, 0.0002, -0.62], 0.4, F(84), F(85)); add(day.sweepings(stage, 0.13, 5), [-0.62, 0.0002, -1.1], 1.2, F(84), F(85)); const br = add(day.scan(stage, 'broom') ?? job.broom(stage), [-0.95, 0.0006, -2.35], 0, F(84), F(85)); br.rotation.x = -0.15
  add(day.chalkLine(stage, 3.4), [1.25, -0.0195, 0.42], Math.PI / 2 + 0.02, F(80), F(81)); add(fit.offcuts(stage, 2.4, 0.9, { n: 6, wood: oak, seed: 15 }), [0.9, 0.0003, -1.6], 0, F(81), F(83)); add(fit.offcuts(stage, 3.4, 1.8, { n: 9, wood: oak, seed: 25 }), [-0.4, 0.0003, 0.1], 0, F(83), F(85))
}

/** Building board over the new floor from the day it is finished until the last machine is in: cut round the cabinets, dirtier every few days */
function protection(k: Kit) {
  const { stage } = k, e = BASE_D - 0.012, area: Opening = [R[0] + 0.012, R[2] + 0.012, R[3] - 0.012, R[5] + 0.06], base: Opening[] = [[R[0], R[2], 0.812, R[2] + e], [R[0], 2.6 - 5.2, R[0] + e, 2.6 - RANGE - 0.455], [R[0], 2.6 - RANGE + 0.455, R[0] + e, 1.0], [R[0], 2.0, R[0] + e + 0.03, 2.6]]
  const isle: Opening = [ISLAND.x0 + 0.035, ISLAND.z0 + 0.03, ISLAND.x1 - 0.035, 0.108], slab: Opening = [ISLAND.x0 - 0.004, ISLAND.z0 - 0.004, ISLAND.x1 + 0.004, ISLAND.z1 + 0.004]
  const PALE: V3 = [1.75, 2.0, 2.4], DARK: V3 = [0.22, 0.24, 0.27], GREY: V3 = [1.3, 1.6, 2.1], show = (o: Partial<day.CoverOptions>, dirt: number, a: number, b: number) => stage.show(stage.add(day.floorCover(stage, { area, holes: base, dirt, ...o })), a, b)
  type Way = NonNullable<day.CoverOptions['ways']>[number]; const way = (by: V3, seed: number, from: number, to: number, ...pts: V2[]): Way => ({ by, seed, from, to, pts })
  const early = [way(PALE, 3, 0.8, 0.3, [0.5, 2.3], [-0.9, 1.3], [-2.0, 0.6], [-2.2, -0.6]), way(DARK, 5, 0.5, 0.25, [1.0, 2.2], [1.5, 0.6], [1.0, -1.1], [-0.6, -1.5], [-1.9, -1.5])], more = [...early, way(DARK, 8, 0.75, 0.4, [-2.1, 1.7], [-1.7, 0.6], [-2.1, -0.4], [-1.8, -1.6], [-0.6, -1.7]), way(PALE, 11, 0.7, 0.3, [-1.8, -1.2], [-0.6, -1.2], [0.6, -1.5], [1.7, -1.4], [2.2, 0.4])], late = [...more, way(GREY, 14, 1, 0.45, [0.9, -1.4], [-0.4, -1.4], [-1.7, -1.3], [-2.0, -0.2], [-1.7, 1.2]), way(DARK, 17, 0.8, 0.5, [0.8, 2.3], [-1.4, 1.5], [-2.0, 0.4], [-1.7, -0.9]), way(GREY, 19, 0.8, 0.4, [2.2, 1.8], [1.9, 0.2], [1.6, -1.2], [0.7, -1.5])]
  const saw: V3[] = [[-2.1, -1.3, 0.55], [-0.4, -1.75, 0.5], [-2.25, 0.5, 0.4]], isl: V3[] = [...saw, [-0.1, -0.85, 0.5], [-0.2, 0.4, 0.5]], mortar: V3[] = [[-0.6, -1.65, 0.55], [-2.2, -0.9, 0.4], [0.95, -1.3, 0.35], [-2.2, 0.6, 0.35]]
  show({ holes: base, until: [2, 0.35] }, 0.1, F(85), F(86)); const roll = day.scan(stage, 'paper-roll') ?? k.mesh(at(cyl(0.065, 0.065, 0.965, 40, 'x'), 0, 0.065, 0), k.m.surface('kraft')); roll.position.set(0.52, 0.0034, R[2] + 0.012 + 2 * 0.915 + 0.48); roll.rotation.y = -Math.PI / 2; stage.show(stage.add(roll), F(85), F(86))
  show({ ways: early.slice(0, 1) }, 0.22, F(86), F(89)); show({ ways: early, dust: saw }, 0.42, F(89), F(92)); show({ holes: [...base, isle], ways: more, dust: isl }, 0.6, F(92), F(95)); show({ holes: [...base, isle], ways: more, dust: isl }, 0.74, F(95), F(98))
  show({ holes: [...base, slab], ways: late, dust: saw, mortar }, 0.88, F(98), F(102)); show({ holes: [...base, slab], ways: late, dust: saw, mortar }, 1, F(102), 0.834)
}

/** Cartons as they come in and are emptied, the cabinet that is just being freed, and what the two men have in their hands these days */
function cabinetDays(k: Kit) {
  const { stage, m } = k, y = 0.0042, add = (o: THREE.Object3D, p: V3, ry: number, a: number, b: number, parent?: THREE.Object3D) => { o.position.set(...p); o.rotation.y = ry; stage.show(parent ? (parent.add(o), o) : stage.add(o), a, b); return o }, low = k.look.low === k.look.paint ? k.paint : m.plain({ color: k.look.low, rough: 0.36 })
  const box48 = (code: string, w: number, seed: number, straps = false) => day.cabCarton(stage, { name: `WALL CABINET ${code.slice(1, 3)} x 48`, h: 1.265, d: 0.38, code, w, seed, straps }), base = (code: string, name: string, w: number, seed: number, straps = false) => day.cabCarton(stage, { code, name, w, h: 0.925, d: 0.665, seed, straps })
  // each carton is gone in the picture in which its cabinet hangs or stands
  add(box48('W3048', 0.82, 1), [-1.3, y, -0.98], 0.32, F(86), F(87)); add(box48('W3048', 0.82, 2, true), [-0.42, y, -1.02], -0.1, F(86), F(87)); add(box48('W3948', 1.05, 3), [0.55, y, -0.98], 0.07, F(86), F(88))
  add(base('B33', 'BASE CABINET 33 IN', 0.9, 4, true), [-0.62, y, -0.42], 0.16, F(86), F(88)); add(base('DB24', 'DRAWER BASE 24 IN', 0.66, 5), [0.46, y, -0.62], -0.14, F(88), F(91)); add(base('B33', 'BASE CABINET 33 IN', 0.9, 4, true), [-0.3, y, 0.02], 0.16, F(88), F(92))
  add(day.unpacked(stage, { code: 'B30', name: 'BASE CABINET 30 IN', w: 0.83, h: 0.925, d: 0.665, seed: 6, paint: low, tray: 0.2 }), [-1.42, y, -0.34], 0.42, F(87), F(89))
  // empties knocked flat, foam out of them, the bag they stuff the rest in
  for (const [f, a, b] of [[0.4, 87, 89], [0.75, 89, 92], [1, 92, 98]]) add(day.scan(stage, 'cartons-flat', { size: [1, f, 1] }) ?? k.mesh(at(box(1.3, 0.09 * f, 0.98, { bevel: 0.002 }), 0, 0.045 * f, 0), m.surface('kraft')), [-2.12, y, 1.1], 0.14, F(a), F(b))
  add(day.scan(stage, 'foam-corners', { tint: new THREE.Color(1.5, 1.52, 1.56) }) ?? new THREE.Group(), [-2.02, y, 0.28], 0.7, F(88), F(91)); add(day.scan(stage, 'trash-bag-tied', { size: [1, 0.86, 1.05], tint: '#6a6d72' }) ?? job.trashBag(stage), [-1.36, y, 1.32], 2.3, F(90), F(98))
  const lamp = day.scan(stage, 'work-light'); if (lamp) add(lamp, [-2.42, y, 0.62], 2.3, F(87), F(93))
  add(job.cord(stage, [[2.9, 0.012, 1.7], [2.2, 0.0095, 1.1], [1.1, 0.0095, 0.82], [0.1, 0.0095, 0.98], [-0.8, 0.0095, 0.62], [-1.3, 0.0095, 0.42], [-1.9, 0.0095, 0.66], [-2.2, 0.0095, 0.5], [-2.36, 0.03, 0.56]]), [0, 0, 0], 0, F(87), F(93))
  // screws, shims, level, driver: where the work is
  const up = TOP - STONE + 0.0004, box1 = () => day.scan(stage, 'screw-box') ?? day.screwBox(stage), drv = () => day.scan(stage, 'impact-driver') ?? job.drill(stage), lvl = () => day.scan(stage, 'spirit-level') ?? fit.level(stage, 0.71)
  add(box1(), [-2.3, y, -1.05], 0.5, F(87), F(89)); add(drv(), [-2.12, y, -1.3], 2.2, F(87), F(89)); add(day.shims(stage, 5, 2), [-2.2, y, -0.92], 0.8, F(89), F(92)); add(lvl(), [-0.24, 0.931, 0.1], 0.3, F(88), F(92))
  add(box1(), [-2.575, up, -0.75], 1.45, F(90), F(94)); add(drv(), [-2.57, up, -1.02], 1.62, F(90), F(92)); add(drv(), [0.52, up, -2.07], 0.12, F(92), F(94)); add(lvl(), [-2.575, up, -1.52], 1.57, F(92), F(94)); add(day.shims(stage, 4, 5), [-0.55, y, -1.1], -0.4, F(92), F(94))
  add(day.scan(stage, 'coffee-cup') ?? new THREE.Group(), [-0.52, 0.931, -0.1], 0.4, F(88), F(92))
  // the fronts wait on the island's boxes until stone and tile are done: with foam between them, on a scrap of carton
  const ply = up + 0.0186; add(day.plyScrap(stage, 1.02, 0.78, 1), [-0.74, up, -0.27], 0.02, F(94), F(98)); add(day.doorStack(stage, (a, b) => SHAKER.door(a, b, [0, 0]), k.paint, 7, 2), [-0.76, ply, -0.28], 0.08, F(94), F(98))
  add(day.plyScrap(stage, 0.56, 0.8, 2), [0.72, up, -0.27], -0.03, F(94), F(98)); add(box1(), [0.62, ply, -0.4], 0.9, F(94), F(97)); add(drv(), [0.8, ply, -0.16], 2.6, F(94), F(98)); add(day.scan(stage, 'coffee-cup') ?? new THREE.Group(), [0.56, ply, -0.03], 1, F(94), F(96))
  // the island's cable once the boxes stand over it: up the back, through the partitions, down into a box in the end panel; a plate on the stone at the very end
  const wire = m.plain({ color: '#d9b02c', rough: 0.5 }), end = ISLAND.x1 - STONE + 0.0008, oz = -0.3, oy = 0.62
  stage.show(stage.add(k.mesh(tube([[CABLE[0], 0, CABLE[1]], [CABLE[0], 0.4, CABLE[1] + 0.02], [CABLE[0] + 0.02, 0.78, 0.04], [CABLE[0] + 0.12, 0.845, 0.06], [-0.4, 0.835, 0.066], [0.3, 0.845, 0.06], [1.0, 0.838, 0.064], [1.16, 0.83, 0.03], [1.19, 0.76, -0.2], [1.2, 0.68, oz]], 0.0056, { radial: 8, seg: 160, tension: 0.4 }), wire)), F(93), F(98))
  add(day.openOutlet(stage), [end, oy, oz], Math.PI / 2, F(92), F(98)); add(day.openOutlet(stage), [ISLAND.x1 + 0.0006, oy, oz], Math.PI / 2, F(98), F(105)); add(app.plateSet(stage, ['outlet']), [ISLAND.x1 + 0.0002, oy, oz], Math.PI / 2, F(105), 2)
}

/** What lies about while the walls close: sheets, offcuts and gypsum dust, the tapers' pails and knives, sanding dust with their steps in it, then canvas, primer and paint */
function closeIn(k: Kit) {
  const { stage } = k, show = (o: THREE.Object3D | null, [x, y, z]: V3, ry: number, a: number, b: number) => { if (!o) return; const g = new THREE.Group(); g.add(o); g.position.set(x, y, z); g.rotation.y = ry; stage.show(stage.add(g), F(a), F(b)) }, Y = -0.003, MUD = '#e4e0d5', WHITE = '#efeeea', WALL = k.look.wall
  // twelve sheets on the floor, less with every picture; what was cut off lies where it fell, then swept together
  for (const [n, a, b] of [[14, 64, 66], [11, 66, 67], [9, 67, 68], [5, 68, 69], [2, 69, 70], [1, 70, 71]]) show(closein.sheetStack(stage, n), [0.1, Y, -0.62], 0.035, a, b)
  show(closein.offcuts(stage, [[-1.2, -2.25, 0.62, 0.3, 0.2, true], [-0.35, -2.36, 0.94, 0.11, -0.1, false], [-1.62, -1.72, 0.36, 0.41, 0.7, false], [0.55, -2.2, 0.3, 0.17, 1.1, true], [-2.42, -1.1, 1.05, 0.14, 1.42, true]], 5), [0, Y, 0], 0, 67, 71)
  show(closein.offcuts(stage, [[-2.3, 0.35, 0.72, 0.44, 0.5, true], [-1.72, 0.72, 0.24, 0.2, 1.0, false], [-2.62, 0.9, 0.86, 0.09, 1.3, true], [-1.2, 1.02, 0.42, 0.16, -0.4, false], [0.9, 0.55, 0.52, 0.24, 0.3, false], [1.5, 0.2, 0.2, 0.13, 1.9, true]], 9), [0, Y, 0], 0, 68, 71)
  show(demo.heap(stage, { r: [0.24, 0.3], h: 0.13, n: 15, seed: 23, mix: { drywall: 1 }, paint: '#cbc8bf', crumbs: 260 }), [-2.45, Y, -0.55], 0.4, 69, 74)
  show(gear.screwBox(stage), [1.55, Y, 0.32], 0.5, 66, 71); show(scan(stage, 'impact-driver'), [1.2, Y, 0.42], 2.1, 67, 71)
  // tapers: two pails of compound, one with its lid on, pan and knives on the bench, paper tape
  for (const [x, z, a, b, level, lid, seed] of [[-1.3, -0.35, 71, 73, 0.82, 0, 1], [-1.3, -0.35, 73, 75, 0.45, 0, 1], [-1.72, -0.1, 71, 74, 0.8, 1, 2]]) show(gear.pail(stage, { fill: MUD, level, lid: !!lid, seed }), [x, Y, z], 0.6 - lid * 2.1, a, b)
  show(low.mudPan(stage), [-1.05, 0.798, 1.8], 0.5, 71, 75); show(gear.poleSander(stage, 0.16), [-2.9, Y, -2.42], 0.15, 74, 76)
  // gypsum on the floor: crumbs while boards are cut, drops of mud, sanding dust with steps in it, swept before the painters unfold their canvas
  const room: [V2, V2][] = [[[-3.1, -2.6], [3.1, -2.6]], [[-3.1, -2.6], [-3.1, 6.2]]], floor: Opening = [-3.1, -2.6, 3.1, 2.3], y = -0.0014, drops: [number, number, number, number][] = [[-1.4, -1.9, 0.6, 80], [-2.4, 0.3, 0.6, 80], [0.5, -2.1, 0.7, 60], [-1.3, -0.2, 0.4, 60], [0.2, 1.2, 0.8, 50]], piles: [number, number, number, number][] = [[0.6, 0.25, 0.9, 0.34], [-2.3, 0.2, 0.8, 0.24], [-0.9, -2.1, 0.9, 0.2]]
  const about = [[[1.9, 1.4], [0.9, 0.6], [-0.7, 0.5], [-2.0, -0.6]], [[-2.0, -1.4], [-0.8, -1.8], [0.9, -1.9], [2.2, -1.5]], [[2.2, -0.4], [1.4, 0.8], [-0.4, 1.0], [-1.9, 1.1]]].flatMap((w, i) => below.walk(w as V2[], [1, 1, 1], i + 60).map((q): [number, number, number, number] => [q.x, q.z, q.a, q.kind === 'left' ? 1 : -1]))
  const lanes: V2[][] = [[[2.4, -1.9], [0.2, -2.0], [-2.6, -2.1]], [[2.2, -1.4], [-0.3, -1.5], [-2.7, -1.4]], [[2.3, -0.7], [0.2, -0.9], [-2.5, -0.7]], [[2.2, 0.1], [-0.2, -0.1], [-2.6, 0.1]], [[2.3, 0.9], [0.1, 0.7], [-2.4, 0.9]], [[2.0, 1.7], [-0.6, 1.5], [-2.7, 1.7]]]
  for (const [a, b, o] of [[67, 69, { k: 0, piles: piles.slice(0, 1), steps: about.slice(0, 8) }], [69, 71, { k: 0.06, piles, steps: about }], [71, 74, { k: 0.1, piles, steps: about, drops }], [74, 75, { k: 0.95, steps: about, drops }], [75, 76, { k: 0.62, steps: about, swept: lanes.slice(0, 3), drops: drops.map(([x, z, w, n]) => [x, z, w, Math.round(n * 0.5)]) }], [76, 78, { k: 0.2, swept: lanes, drops: drops.map(([x, z, w, n]) => [x, z, w, Math.round(n * 0.3)]) }]] as [number, number, Omit<mudwork.Dust, 'walls'>][]) mudwork.sanding(stage, floor, y, F(a), F(b), { ...o, walls: room })
  show(scan(stage, 'ladder-fiberglass') ?? job.ladder(stage, 1.8), [-0.6, Y, -1.75], 1.4, 71, 75); show(job.ladder(stage, 1.2), [1.35, Y, -1.95], 0.4, 75, 78)
  // painters: canvas along the sink wall, white first, then the colour of the walls; film over window and door
  const cx = -1.35, cz = -1.72, press: V3[] = [[0.62, 0.18, 0.135], [1.18, 0.02, 0.135], [0.1, 0.32, 0.09], [-0.52, 0.1, 0.24]], at0 = (i: number): V3 => [cx + press[i][0], 0.0015, cz + press[i][1]]
  show(gear.canvas(stage, 3.1, 1.45, 4, WHITE, press).cloth, [cx, Y + 0.002, cz], 0, 75, 78)
  for (const [c, a, b] of [[WHITE, 75, 77], [WALL, 77, 78]] as const) { show(gear.pail(stage, { kind: a < 76 ? 'primer' : 'paint', fill: c, level: a < 76 ? 0.55 : 0.75, own: true, seed: a < 76 ? 4 : 5 }), at0(0), 0.3, a, b); show(gear.gallon(stage, c, { seed: a, own: true }), at0(2), a < 76 ? 0.9 : 2.2, a, b); const [tx, ty, tz] = at0(3); show(gear.tray(stage, c), [tx, ty, tz], Math.PI / 2, a, b); show(gear.roller(stage, c, { pole: 1.28, drop: 0.02 }), [tx + 0.035, ty + 0.027, tz], 0, a, b) }
  show(gear.pail(stage, { kind: 'primer', fill: WHITE, lid: true, seed: 4 }), at0(1), 1.1, 77, 78)
  for (const [x0, y0, x1, y1] of [WIN, DOOR]) { const q = gear.windowFilm(stage, x1 - x0, y1 - y0, Math.round(x0) + 3); q.position.set(x0, y0, 0); k.n.g.add(q); stage.show(q, F(75), F(78)) }
}

function jobsite(k: Kit) {
  const { stage } = k, put = (raw: THREE.Object3D, p: V3, r: number, a: number, b: number) => { const o = collapse(k, raw); o.position.set(...p); o.rotation.y = r; stage.show(stage.add(o), a, b) }
  // clear of the temporary wall while that stands
  for (const [y, x, z, a, b] of [[0, -2.4, 0.7, 0.343, 0.4085], [0, -2.3, 0.1, 0.4085, 0.449], [0, -2.4, 0.7, 0.466, UNDER.scraped], [-0.02, -2.4, 0.7, UNDER.scraped, 0.64]]) put(job.workLight(stage), [x, y, z], 1.15, a, b)
  for (const [o, x, z, r, a, b] of [[tear.tote(stage), 1.75, -1.95, 0.4, 0.325, 0.579], [scanned(stage, 'spirit-level', { rough: 1.1 }), 1.35, -2.2, 0.25, F(55), F(64)]] as [THREE.Object3D | null, number, number, number, number, number][]) if (o) { o.position.set(x, 0, z); o.rotation.y = r; stage.show(stage.add(o), a, b) }
  // rough-in: pipe and cable on hand, board stacked before it goes up
  put(job.ladder(stage), [-2.15, 0, 0.0], 0.9, 0.449, 0.533); for (const [a, b, o] of [[F(63), F(69), {}], [F(69), F(72), { dust: 0.45 }], [F(72), 0.606, { dust: 0.6, mud: 0.6 }]] as const) put(job.sawhorses(stage, 1.7, 'plywood', o), [-0.9, 0, 1.75], 0.12, a, b); put(job.drill(stage), [-0.5, 0.798, 1.6], 0.7, F(63), F(71)); put(scan(stage, 'shop-vac', { size: 0.95 }) ?? job.shopVac(stage), [-2.2, -0.003, -1.85], 0.7, F(67), F(75))
  put(closein.tubeCoil(stage, '#b9382b', 0.24, 1), [-0.3, 0, -1.1], 0.4, F(58), UNDER.sheet[0]); put(closein.tubeCoil(stage, '#2a5fae', 0.24, 2), [0.3, 0, -1.2], 2, F(58), UNDER.sheet[0])
  const lengths = stage.add(k.mesh(merge([0, 1, 2, 3].map((i) => at(cyl(0.024, 0.024, 2.2, 20, 'x'), 0, i < 3 ? 0.025 : 0.067, i < 3 ? i * 0.052 : 0.026))), k.m.plain({ color: '#ebe8df', rough: 0.36 }), [-0.95, 0, -1.2])); lengths.rotation.y = 0.12; stage.show(lengths, F(57), F(58))
  put(fit.offcuts(stage, 1.1, 0.55, { n: 9, wood: k.m.surface('pine'), dust: '#d9c199' }), [-1.3, -0.003, -1.28], 0, F(58), F(64))
  closeIn(k)
  // floor: boxes of oak, saw in the next room
  for (const [y, a, b] of [[-0.02, UNDER.felt[1], 0.67], [0, 0.67, 0.745]]) put(fit.miterSaw(stage), [-1.9, y, 4.9], 0.5, a, b)
  put(fit.offcuts(stage, 3, 2, { n: 10, wood: k.m.surface('oakPlank'), seed: 5 }), [-1.4, 0.001, 4.4], 0, 0.63, 0.676)
  // walkways papered until the last day
  protection(k)
  // cabinets: laser line at the bottom of the wall cabinets, ledger under them, boxes clamped to each other
  const line = fit.laser(stage, [[[-3.09, 1.4, 2.5], [-3.09, 1.4, -2.59]], [[-3.09, 1.4, -2.585], [3.09, 1.4, -2.585]]]); stage.group.add(line); stage.show(line, 0.675, 0.704); put(fit.tripod(stage, 1.34), [1.45, 0, -1.55], -2.3, 0.675, 0.704)
  const ledger = (g: THREE.Object3D, x0: number, x1: number) => { const o = k.mesh(at(box(x1 - x0, 0.06, 0.019, { bevel: 0 }), (x0 + x1) / 2, 1.369, 0.01), k.m.surface('pine')); g.add(o); stage.show(o, 0.68, 0.7465) }; ledger(k.w.g, 3.3, 4.86); ledger(k.w.g, 1.62, RANGE - 0.62); ledger(k.n.g, 0.36, 1.36)
  for (const [g, x, y, z, a, b] of [[k.w.g, 4.07, 1.52, 0.35, 0.69, 0.71], [k.w.g, 4.07, 2.45, 0.35, 0.69, 0.71], [k.w.g, 3.78, 0.8, BASE_D + 0.01, 0.709, 0.7265], [k.n.g, 1.25, 0.8, BASE_D + 0.01, 0.717, 0.734], [k.n.g, SINK + 0.45, 0.3, BASE_D + 0.01, 0.722, 0.734]] as [THREE.Object3D, number, number, number, number, number][]) { const c = fit.clamp(stage, 0.09); c.position.set(x, y, z + 0.07); g.add(c); stage.show(c, a, b) }
  cabinetDays(k)
  put(job.toolBag(stage), [1.75, 0.006, -1.85], 0.4, 0.676, 0.757)
  handover(k)
}

/** From the first tile to the cleaning crew: what stands about in the kitchen, picture by picture. Paper stays on the island until the last day. */
function handover(k: Kit) {
  const { stage, m, n, w } = k, tile = m.surface('zellige', { rough: 1, clearcoat: 0.6, clearcoatRoughness: 0.05 }), T = TOP + 0.0014
  const show = (o: THREE.Object3D | null, p: V3, ry: number, from: number, until: number, g: THREE.Object3D = stage.group) => { if (!o) return null; g.add(o); o.position.set(...p); o.rotation.y = ry; stage.show(o, F(from), F(until)); return o }
  /** On the island, from its middle: things press the paper flat where they stand */
  const lie = (o: THREE.Object3D | null, x: number, z: number, ry: number, from: number, until: number, r = 0.1) => { if (o) { flat.push([x, z, r]); show(o, [IX + x, T, IZ + z], ry, from, until) } return !!o }, flat: V3[] = []
  // 98-101: tile. Two boxes open at a time to mix the shades, mortar in the small pail, spacers, what the saw left over
  lie(live.tileCarton(stage, tile, { open: true, left: 34, seed: 2 }), 0.52, -0.16, 0.3, 98, 100, 0.2); lie(live.tileCarton(stage, tile, { open: true, left: 15, seed: 2 }), 0.52, -0.16, 0.3, 100, 102, 0.2); lie(live.tileCarton(stage, tile, { seed: 3 }), 0.05, -0.27, 0.06, 98, 101, 0.2)
  const second = live.tileCarton(stage, tile, { seed: 4 }); show(second, [IX + 0.065, T + 0.118, IZ - 0.262], -0.09, 98, 100)
  const grey = '#b8b5ad', dry = '#c9c6be'; lie(bench.pail(stage, { mud: grey, dry, tool: true, seed: 3 }), -0.5, 0.1, 2.4, 98, 102, 0.13); lie(bench.notchedTrowel(stage, grey, dry), -0.12, 0.23, 0.5, 98, 100, 0.15); lie(bench.notchedTrowel(stage, grey, dry), -0.2, 0.18, 2.2, 100, 102, 0.15); lie(bench.sponge(stage, '#a19c90'), -0.86, 0.22, 0.5, 98, 102, 0.1)
  lie(live.tileBits(stage, tile, { crosses: 70, r: 0.075, seed: 2 }), 0.3, 0.27, 0, 98, 102, 0.09); lie(live.tileBits(stage, tile, { crosses: 0, whole: [[0, 0, 0.2, 5], [0.125, 0.03, -0.3, 2]], cut: [[-0.13, 0.05, 0.6, 0.098, 0.05], [0.02, 0.12, 2.4, 0.098, 0.034]], seed: 3 }), 0.93, 0.22, 0.2, 98, 101, 0.16); lie(live.tileBits(stage, tile, { crosses: 0, whole: [[0, 0, 0.2, 2]], cut: [[-0.13, 0.05, 0.6, 0.098, 0.05], [0.02, 0.12, 2.4, 0.098, 0.034], [0.12, 0.02, 0.2, 0.06, 0.07], [-0.09, 0.14, 1.2, 0.098, 0.022]], seed: 5 }), 0.93, 0.22, 0.2, 101, 102, 0.16)
  // the saw where water may splash, boxes beside it getting fewer, the big bucket of mortar by the sink wall, a ladder for the rows over the window
  show(live.bridgeSaw(stage, tile), [-1.98, 0.004, 1.5], 1.32, 98, 102); for (const [i, u] of [100, 101, 102].entries()) show(live.tileCarton(stage, tile, { seed: 7 + i }), [-1.36 + 0.02 * i, 0.004 + 0.118 * (2 - i), 1.98 - 0.015 * i], 1.4 + 0.1 * i, 98, u)
  show(live.tileBits(stage, tile, { crosses: 0, cut: [[0.1, 0.5, 0.4, 0.098, 0.03], [0.32, 0.36, 1.9, 0.098, 0.055], [0.22, 0.12, 2.9, 0.05, 0.04], [0.42, 0.62, 0.9, 0.098, 0.02]], seed: 9 }), [-1.8, 0.004, 1.0], 0, 99, 102)
  film(stage, [-2.45, 0.9, -1.1, 2.15], 0.0048, 0.005, F(98), F(102), (S) => { const A = S.cover(), r = rng(31); for (let i = 0; i < 190; i++) { const a = r() * 6.28, d = 0.1 + 0.5 * r() ** 1.6, x = 0.55 + Math.cos(a) * d * 0.8, z = 0.6 + Math.sin(a) * d, q = 0.004 + 0.05 * r() ** 3; S.line(A, [x, z], [x + 0.002 + Math.cos(a) * q, z + Math.sin(a) * q], q, (_s, u) => 0.72 * smooth(Math.max(0, 1 - Math.abs(u) / q) * 1.6 > 1 ? 1 : Math.max(0, 1 - Math.abs(u) / q) * 1.6), q) } return A }, () => [0.62, 0.6, 0.565])
  show(pail(stage, { kind: 'mud', fill: grey, level: 0.55, seed: 4 }), [0.72, 0.004, -1.62], 0.8, 98, 102); const steps = scan(stage, 'ladder-fiberglass') ?? collapse(k, job.ladder(stage, 1.5)); show(steps, [0.56, 0.004, -1.42], 0.22 + Math.PI, 101, 103)
  // 102: grout. Another pail, the float, a rinse bucket, the sponge that goes round and round
  lie(bench.pail(stage, { mud: '#d3cec2', dry: '#dcd8cd', level: 0.11, seed: 6 }), -0.46, 0.12, 2.2, 102, 103, 0.13); lie(bench.groutFloat(stage, '#d5d0c5'), -0.08, 0.2, 0.7, 102, 103, 0.13); lie(bench.pail(stage, { mud: '#bdb8ab', water: true, level: 0.15, seed: 8 }), 0.5, -0.1, 1.2, 102, 103, 0.13); lie(bench.sponge(stage, '#cbc6b9', 3), 0.27, 0.06, 0.35, 102, 103, 0.1); lie(live.dropped(stage, '#c4beb0', 0.17, 2), 0.86, 0.14, 0.3, 102, 103, 0.1)
  // 103-105: doors, trim, fittings. The caulk gun first, then a drill, screws, a roll of tape, boxes and leaflets
  lie(scan(stage, 'caulk-gun') ?? collapse(k, fit.caulkGun(stage)), 0.42, 0.24, 0.5, 103, 105, 0.16); lie(live.towelRoll(stage), 0.02, -0.3, 0.9, 103, 106, 0.08); lie(live.dropped(stage, '#c9ccc8', 0.15, 6), 0.76, 0.12, 1.3, 103, 104, 0.1)
  lie(collapse(k, job.drill(stage)), -0.16, 0.12, 2.5, 103, 105, 0.14); lie(scan(stage, 'screw-box') ?? collapse(k, fit.carton(stage, 0.12, 0.13, 0.1)), -0.52, -0.06, 0.9, 103, 106, 0.09); lie(scan(stage, 'tape-blue'), 0.22, 0.05, 0.4, 103, 106, 0.08); lie(live.pullBox(stage, k.metal), 0.66, -0.2, 0.25, 103, 105, 0.18)
  lie(live.leaflet(stage, 2), -0.86, 0.14, 0.35, 103, 105, 0.16); lie(live.leaflet(stage, 0), 0.98, 0.16, 1.1, 104, 106, 0.16); lie(live.leaflet(stage, 1), 0.36, 0.2, 0.3, 105, 106, 0.16); lie(scan(stage, 'impact-driver'), -0.2, 0.1, 0.8, 105, 106, 0.12); lie(scan(stage, 'coffee-cup'), 1.08, -0.3, 0, 103, 106, 0.05)
  const paper = bench.benchPaper(stage, ISLAND.x1 - ISLAND.x0 - 0.05, ISLAND.z1 - ISLAND.z0 - 0.05, { mud: '#c6c3bb', seed: 14, spots: 130, joint: 0.18, work: [[-0.45, 0.12, 0.34], [0.55, 0.0, 0.3], [0.1, 0.2, 0.25]], wet: [[-0.86, 0.2, 0.13], [0.3, 0.05, 0.1]], rings: [[-0.5, 0.1, 0.1], [-0.42, 0.16, 0.1], [0.5, -0.1, 0.1]], flat }); show(paper, [IX, TOP + 0.0002, IZ], 0, 98, 106)
  // blue tape where the foreman wants another look
  show(live.tapeMarks(stage, [[3.52, 1.93, 0.3615, 0.052, 0.3], [4.3, 1.62, 0.3615, 0.045, -0.2]]), [0, 0, 0], 0, 104, 107, w.g); show(live.tapeMarks(stage, [[1.62, 0.66, 0.6215, 0.05, 0.15], [0.9, 2.1, 0.3615, 0.05, -0.35]]), [0, 0, 0], 0, 104, 107, n.g)
  // appliances. 104: the refrigerator in its carton. 105: it stands in its place under blue film, the range on the truck. 106: film coming off, last cleaning
  show(scan(stage, 'carton-appliance', { size: [1.16, 1.05, 0.95] }) ?? fit.carton(stage, 1.0, 1.9, 0.77), [-1.62, 0.004, 1.72], 0.95, 104, 105)
  const load = new THREE.Group(); load.add(app.proRange(stage, k.metal)); load.children[0].position.set(0, 0.012, 0.03); load.add(live.applianceTruck(stage, 0.912, 0.93, 0.7)); { const f = live.blueFilm(stage, [[-0.447, 0.18, 0.447, 0.73, 0.6785], [-0.447, 0.09, 0.447, 0.16, 0.636]], 3); f.position.set(0, 0.012, 0.03); load.add(f) } show(load, [-1.95, 0.004, 1.05], 1.2, 105, 106)
  const F1: [number, number, number, number, number, number?][] = [[-0.466, 0.724, -0.004, 1.806, 0.6905], [0.004, 0.724, 0.466, 1.806, 0.6905, 0.16], [-0.466, 0.08, 0.466, 0.382, 0.6905], [-0.466, 0.395, 0.466, 0.712, 0.6905]]
  show(live.blueFilm(stage, F1), [1.095, 0, 0.012], 0, 105, 106, w.g); show(live.blueFilm(stage, [[-0.466, 0.724, -0.004, 1.806, 0.6905], [0.004, 0.724, 0.466, 1.806, 0.6905, 0.62], [-0.466, 0.08, 0.466, 0.382, 0.6905]]), [1.095, 0, 0.012], 0, 106, 107, w.g); show(live.blueFilm(stage, [[-0.295, 0.118, 0.295, 0.866, 0.6235, 0.13]], 5), [SINK + 0.75, 0, 0.012], 0, 105, 106, n.g)
  show(scan(stage, 'cartons-flat', { size: 0.92 }), [-0.95, 0.004, 2.02], 0.35, 105, 107); show(scan(stage, 'foam-corners'), [-1.62, 0.004, 1.95], 0.6, 105, 106)
  show(live.filmHeap(stage, 0.26, 3), [-1.85, 0.001, 1.92], 0.4, 106, 107); show(live.cleaning(stage), [IX + 0.55, TOP, IZ - 0.02], 0.5, 106, 107)
}
