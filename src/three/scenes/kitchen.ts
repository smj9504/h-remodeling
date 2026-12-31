import * as THREE from 'three'
import { at, box, cyl, extrude, lathe, merge, metricUV, molding, pipe, plane, rng, softBox, tube, type V3 } from '../kit/geo'
import { seg, smooth, stagger, type FieldItem, type PartTiming, type Stage } from '../engine/stage'
import type { LitMaterial, MaterialSet } from '../engine/materials'
import type { Lamp, SceneDef, SceneInstance } from '../engine/types'
import { batts, canLight, casing, ceilingSkin, crownRun, doorSlab, drywallSheets, floorSkin, jamb, panel, PROFILES, sheathing, skin, studs, trimRun, wallFrame, windowUnit, yardRing, type Opening, type Room6 } from '../kit/envelope'
import { blueprint } from '../kit/blueprint'
import * as plumb from '../kit/plumbing'
import * as job from '../kit/jobsite'
import * as demo from '../kit/demolition'
import * as fit from '../kit/install'
import { barPull, cabinet, groups, hoodBand, loft, RAISED, raisedPanel, rect, roundRect, SHAKER, SLAB, slab, sweptHood, waterfall, type CabinetOptions, type DoorStyle, type Row, type V2 } from '../kit/cabinetry'
import * as app from '../kit/appliances'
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
const T0 = 0.316, SWEPT = 0.4405, OPEN = [0.4, 0.576] as const, SOFFIT = [0.344, 0.366] as const, PART = [0.376, 0.414] as const
/** Where the electrician sets his boxes: north and west backsplash, switches by the patio door */
const OUTLETS: { n: V2[]; w: V2[]; door: V2 } = { n: [[0.7, 1.1], [1.19, 1.1], [3.46, 1.1]], w: [[2.1, 1.1], [3.318, 1.1], [4.3, 1.1]], door: [4.005, 1.1] }
/** From picture i of the strip on */
const F = (i: number) => (i - 0.5) / 126
/** Floor joists run north to south like those overhead. The old plywood is cut open over six of their bays, along the sink wall. */
const JOISTS = Array.from({ length: 16 }, (_, i) => R[0] + 0.05 + i * 0.4064), CUT = { x0: JOISTS[4], x1: JOISTS[10], z0: R[2] - 0.006, z1: -1.72 }
/** Floor open; closed again with new plywood in two sheets; scraped for the new boards, from when the picture sits lower by their thickness; felt; boards */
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
  const ply = m.surface('subfloorOld'), wide = all[3] - all[0] + 0.4, deep = all[5] - all[2] + 0.4
  stage.show(stage.add(floorSkin(stage, all, ply, -0.003)), -9, UNDER.open)
  for (const [mat, y, a, b] of [[ply, -0.003, UNDER.open, UNDER.scraped], [m.surface('subfloorSwept'), -0.021, UNDER.scraped, 9]] as [LitMaterial, number, number, number][]) {
    const g = panel(wide, deep, [[CUT.x0 - all[0] + 0.2, all[5] + 0.2 - CUT.z1, CUT.x1 - all[0] + 0.2, all[5] + 0.2 - CUT.z0]]); g.translate(-wide / 2, -deep / 2, 0); g.rotateX(-Math.PI / 2)
    stage.show(stage.add(skin(stage, metricUV(g), mat, [(all[0] + all[3]) / 2, y, (all[2] + all[5]) / 2])), a, b)
  }
  stage.show(stage.add(ceilingSkin(stage, all, oldCeil)), -9, OPEN[0]); stage.show(stage.add(ceilingSkin(stage, all, ceil, -0.003)), 0.594)
  const over = new THREE.Group(); over.position.set(R[0], H, R[2]); over.rotation.x = Math.PI / 2; stage.group.add(over); fit.rollOn(stage, { g: over, w: R[3] - R[0], h: 4.9 }, ceil, { in: [0.58, 0.594] })

  // North and west walls: old paint, then framing, new drywall and paint
  for (const [f, ops, back] of [[n, [WIN, DOOR], osb], [w, [], m.surface('drywall', { color: '#a28f76' })]] as [typeof n, Opening[], LitMaterial][]) {
    sheathing(stage, f, back, ops)
    k.gone(skin(stage, panel(f.w, f.h, ops, 0.001), old), T0, f.g)
    stage.show(studs(stage, f, { openings: ops, material: m.surface('pineOld') }), T0, 0.64)
    if (f === n) batts(stage, f, { openings: ops, in: [0.505, 0.53], coveredAt: 0.623 })
    drywallSheets(stage, f, { openings: ops, in: [0.527, 0.584], coveredAt: 0.623 })
    const painted = skin(stage, panel(f.w, f.h, ops, 0.002), k.wall), at0 = f === n ? 0.59 : 0.596; f.g.add(painted); stage.show(painted, at0 + 0.016); fit.rollOn(stage, f, k.wall, { openings: ops, in: [at0, at0 + 0.016], from: f === n ? 'right' : 'left' })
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
  OUTLETS.n.forEach(([x, y], i) => k.put(app.plateSet(stage, ['outlet']), { in: [0.83 + i * 0.002, 0.8301 + i * 0.002] }, n.g).position.set(x, y, 0.0132)); OUTLETS.w.forEach(([x, y], i) => k.put(app.plateSet(stage, ['outlet']), { in: [0.837 + i * 0.002, 0.8371 + i * 0.002] }, w.g).position.set(x, y, 0.0132))
  k.put(app.plateSet(stage, ['switch', 'switch']), { in: [0.828, 0.8281] }, n.g).position.set(OUTLETS.door[0], OUTLETS.door[1], 0.0005)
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
  const g = new THREE.Group(); g.add(k.mesh(merge(wood), k.trim), k.mesh(merge(glass), k.glass), k.mesh(merge(brass), k.metal))
  k.put(g, { in: [0.488, 0.508], from: [0, 0, 1.1] }, n.g)
  // the bronze slider and its vertical blinds
  const al: THREE.BufferGeometry[] = [], gl: THREE.BufferGeometry[] = [], pw = (x1 - x0) / 2 + 0.03
  for (const [a, zz] of [[x0, -0.04], [x1 - pw, -0.08]]) { for (const [bx, by, bw, bh] of [[0.03, h / 2, 0.06, h], [pw - 0.03, h / 2, 0.06, h], [pw / 2, 0.04, pw, 0.08], [pw / 2, h - 0.03, pw, 0.06]]) al.push(at(box(bw, bh, 0.03, { bevel: 0.002 }), a + bx, by, zz)); gl.push(at(plane(pw - 0.12, h - 0.14), a + pw / 2, h / 2, zz)) }
  const o = new THREE.Group(); o.add(k.mesh(merge(al), m.plain({ color: '#6d5c47', rough: 0.45, metal: 0.4 })), k.mesh(merge(gl), k.glass)); k.gone(o, 0.498, n.g)
  k.put(k.mesh(merge([casing(DOOR, 0.057, 0.014), casing(WIN, 0.057, 0.014)]), m.plain({ color: '#d8cfb8', rough: 0.45 })), { out: [0.35, 0.351] }, n.g)
  const vinyl = m.plain({ color: '#cdc2a4', rough: 0.6, side: THREE.DoubleSide })
  k.stage.field(plane(0.089, 1.95, 'z'), vinyl, Array.from({ length: 19 }, (_, i) => ({ p: [x0 + 0.06 + i * (i < 13 ? 0.028 : 0.05) + (i >= 13 ? -0.286 + 0.0 : 0), 1.03, 0.07] as V3, r: [0, 1.32 - (i % 3) * 0.05, 0] as V3 })), { out: [0.292, 0.293] }, n.g)
  k.put(k.mesh(box(x1 - x0 + 0.16, 0.09, 0.1, { bevel: 0.004 }), m.plain({ color: '#cdc2a4', rough: 0.6 }), [(x0 + x1) / 2, 2.09, 0.055]), { out: [0.292, 0.293] }, n.g)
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
  roll(app.oldMicrowave(stage), n, [0.42, 0.914, 0.12], [], 0.289); roll(app.oldFridge(stage), w, [1.9, 0, 0.03], [[0.296, [1.85, 0, 0.7], [0, 0.35, 0]]], 0.306)
  roll(app.oldRange(stage), w, [3.345, 0, 0.02], [[0.306, [3.25, 0, 0.62], [0, 0.28, 0]]], 0.315); roll(app.oldHood(stage), w, [3.345, 1.585, 0], [], 0.313)
  roll(app.oldSink(stage), n, [SINK, 0.914, 0.32], [[0.331, [SINK + 1.75, 0.2, 1.5], [0, 0.8, 0]]], 0.352); roll(app.oldDishwasher(stage), n, [3.06, 0, 0], [[0.322, [2.98, 0, 0.62], [0, -0.2, 0]]], 0.331)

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
  stage.wipe(skin(stage, plane(6.4, DIN[5] - PART_Z + 0.1, 'y'), m.surface('carpetOld', { cA: '#a3957c', cB: '#8b7d65' }), [0, 0.0025, (DIN[5] + PART_Z + 0.24) / 2]), { dir: [-1, 0, 0.3], range: [-3.2, 5.2], out: [0.424, 0.425] })

  // ceiling box light, window treatment, breakfast table and counter clutter
  const box4 = app.fluorescentBox(stage, oak); box4.group.position.set(-0.35, H, -0.7); k.gone(box4.group, 0.33)
  stage.tween((p) => { box4.lens.emissiveIntensity = 5.5 * (1 - seg(p, 0.29, 0.31)) })
  oldDressing(k, oak)
}

function oldDressing(k: Kit, oak: LitMaterial) {
  let clear = 0.2845; const next = (): PartTiming => { clear += 0.0011; return { out: [clear - 0.0005, clear] } }
  const { stage, m, n, w } = k, chintz = m.surface('chintz', { side: THREE.DoubleSide })
  // scalloped valance on a board, gathered folds
  const W = WIN[2] - WIN[0] + 0.3, g = new THREE.PlaneGeometry(W, 1, 120, 14), p = g.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), t = 0.5 - p.getY(i), u = ((x / W + 0.5) * 3) % 1.0001, drop = 0.3 + 0.12 * Math.sin(Math.PI * Math.min(1, Math.max(0, u))) ** 0.7, edge = Math.max(0, Math.abs(x) - W / 2 + 0.012) / 0.012; p.setXYZ(i, x, -t * drop, (0.1 + 0.018 * t * Math.sin(x * 34) + 0.012 * t * Math.cos(u * 6.283)) * (1 - edge * 0.9)) }
  g.computeVertexNormals()
  k.put(k.mesh(metricUV(g, 'x'), chintz, [SINK, 2.36, 0]), { out: [0.298, 0.299] }, n.g)
  stage.field(box(WIN[2] - WIN[0] - 0.05, 0.0012, 0.024, { bevel: 0 }), m.plain({ color: '#ded5bd', rough: 0.5 }), Array.from({ length: 13 }, (_, i) => ({ p: [SINK, 2.12 - i * (i < 5 ? 0.006 : 0.021) + (i >= 5 ? 0.075 : 0), -0.03] as V3, r: [0.35, 0, 0] as V3 })), { out: [0.302, 0.303] }, n.g)
  // pedestal table and two bow-back chairs
  const table = merge([at(lathe([[0, 0.7], [0.5, 0.7], [0.525, 0.712], [0.525, 0.726], [0.51, 0.738], [0, 0.738]], 56), 0, 0, 0), lathe([[0, 0.12], [0.1, 0.12], [0.115, 0.2], [0.07, 0.27], [0.055, 0.34], [0.085, 0.46], [0.09, 0.52], [0.06, 0.6], [0.075, 0.66], [0.14, 0.7], [0, 0.7]], 30), ...[0, 1, 2, 3].map((i) => at(extrude([[0.06, 0.12], [0.06, 0.24], [0.2, 0.15], [0.38, 0.035], [0.4, 0], [0.33, 0], [0.2, 0.08]], 0.05, { bevel: 0.006 }), 0, 0, 0, 0, (i * Math.PI) / 2 + 0.6))])
  const T: V3 = [1.62, 0, -1.3]
  k.gone(k.mesh(table, oak, T), 0.295)
  for (const [x, z, ry] of [[1.0, -0.72, 2.45], [2.35, -1.62, -1.35]]) k.gone(k.mesh(bowBack(), oak, [x, 0, z], [0, ry, 0]), x > 2 ? 0.286 : 0.291)
  const cream = m.plain({ color: '#cfc4a5', rough: 0.35 }), dark = m.plain({ color: '#2a2622', rough: 0.45 }), green = m.plain({ color: '#5f7350', rough: 0.6 }), red = m.plain({ color: '#8f3a30', rough: 0.5 })
  const jar = (r: number, h: number) => lathe([[0, 0], [r, 0], [r, h * 0.8], [r * 0.96, h * 0.83], [r * 1.03, h * 0.84], [r * 1.03, h * 0.9], [r * 0.5, h * 0.95], [r * 0.2, h * 0.96], [r * 0.22, h], [0, h]], 28)
  const y = 0.914, clutter = (g2: THREE.BufferGeometry, mat: LitMaterial, q: V3, f = n, ry = 0) => k.put(k.mesh(g2, mat, q, [0, ry, 0]), next(), f.g)
  clutter(merge([at(jar(0.062, 0.2), 0, 0, 0), at(jar(0.056, 0.17), 0.14, 0, 0.01), at(jar(0.05, 0.14), 0.265, 0, 0.015)]), cream, [3.42, y, 0.16])
  clutter(merge([at(softBox(0.19, 0.03, 0.24, 0.01), 0, 0.015, 0), at(softBox(0.18, 0.33, 0.09, 0.015), 0, 0.17, -0.07), at(softBox(0.18, 0.08, 0.22, 0.015), 0, 0.3, 0), at(lathe([[0, 0], [0.06, 0], [0.072, 0.05], [0.058, 0.12], [0.045, 0.13], [0, 0.13]], 24), 0, 0.032, 0.04)]), dark, [3.95, y, 0.22], w, 0.25)
  clutter(merge([at(softBox(0.28, 0.18, 0.16, 0.03), 0, 0.1, 0), at(box(0.2, 0.004, 0.03), 0, 0.19, -0.035), at(box(0.2, 0.004, 0.03), 0, 0.19, 0.035)]), m.plain({ color: '#cfd2d3', rough: 0.2, metal: 1 }), [2.62, y, 0.2], w, 0.1)
  clutter(merge([at(cyl(0.006, 0.006, 0.3, 10), 0, 0.15, 0), at(cyl(0.07, 0.07, 0.012, 28), 0, 0.006, 0), at(cyl(0.058, 0.058, 0.26, 32), 0, 0.15, 0)]), m.plain({ color: '#e6e1d3', rough: 0.9 }), [1.62, y, 0.18])
  clutter(merge([at(box(0.012, 0.13, 0.36), -0.2, 0.065, 0), at(box(0.012, 0.13, 0.36), 0.2, 0.065, 0), ...Array.from({ length: 9 }, (_, i) => at(cyl(0.003, 0.003, 0.4, 6, 'x'), 0, 0.03, -0.16 + i * 0.04)), ...Array.from({ length: 5 }, (_, i) => at(lathe([[0, 0], [0.1, 0.012], [0.105, 0.016], [0, 0.006]], 28), -0.12 + i * 0.05, 0.12, 0, 0, 0, 1.35))]), cream, [1.5, y, 0.36])
  clutter(merge([at(lathe([[0, 0], [0.07, 0], [0.13, 0.07], [0.125, 0.072], [0.065, 0.01], [0, 0.01]], 32), 0, 0, 0), ...[[0.03, 0.02], [-0.04, 0.03], [0, -0.04]].map(([a, b]) => at(lathe([[0, 0], [0.025, 0.004], [0.036, 0.034], [0.022, 0.064], [0, 0.06]], 18), a, 0.02, b))]), red, [T[0] + 3.1, 0.738, T[2] + 2.6])
  clutter(merge([at(box(0.07, 0.1, 0.002), 0.16, 1.42, 0), at(box(0.12, 0.16, 0.002), -0.12, 1.36, 0, 0, 0, 0.05), at(box(0.1, 0.075, 0.002), 0.06, 1.0, 0, 0, 0, -0.06)]), m.plain({ color: '#e9e4d2', rough: 0.8 }), [1.9, 0, 0.732], w)
  clutter(merge([at(box(0.1, 0.13, 0.002), -0.12, 1.02, 0, 0, 0, 0.04), at(cyl(0.014, 0.014, 0.006, 16, 'z'), 0.16, 1.47, 0.004)]), green, [1.9, 0, 0.732], w)
  clutter(merge([at(cyl(0.13, 0.13, 0.03, 40, 'z', 0.008), 0, 0, 0.015)]), oak, [1.17, 1.8, 0]); clutter(at(cyl(0.108, 0.108, 0.004, 40, 'z'), 0, 0, 0.032), m.plain({ color: '#ece7da', rough: 0.5 }), [1.17, 1.8, 0])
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
  const { stage, m, n, w } = k, paint = m.surface('drywall', { color: '#d6ccb4' }), bare = m.surface('drywall', { color: '#cbc5b7' }), sage = m.surface('drywall', { color: '#d3d5c2' }), glue = m.surface('drywall', { color: '#a88f6b' }), grime = m.surface('drywall', { color: '#c6baa0' }), line = m.surface('drywall', { color: '#aa9c80' }), screw = m.plain({ color: '#3b352d', rough: 0.9 }), sy = 2.13
  // caulk and grease along the edge of what hung there, and the screw holes, two at every stud
  const edge = (q: Opening): Opening[] => { const o: Opening[] = [], cut = (a: number, b: number, f: (u: number, v: number, t: number) => Opening) => { for (let u = a, i = 0; u < b; i++) { const v = Math.min(b, u + 0.05 + 0.11 * (((i * 37 + Math.round(a * 91)) % 23) / 23)); if ((i * 7 + Math.round(b * 13)) % 9) o.push(f(u, v, 0.0016 + 0.0042 * (((i * 29 + Math.round(b * 57)) % 17) / 17))); u = v } }; cut(q[1], q[3], (u, v, t) => [q[0], u, q[0] + t, v]); cut(q[1], q[3], (u, v, t) => [q[2] - t, u, q[2], v]); cut(q[0], q[2], (u, v, t) => [u, q[1], v, q[1] + t]); return o }
  const holes = (q: Opening): Opening[] => { const o: Opening[] = []; for (let x = Math.ceil(q[0] / 0.406) * 0.406 + 0.012; x < q[2]; x += 0.406) for (const y of [q[1] + 0.05, q[3] - 0.06]) for (const d of [0, 0.035]) o.push([x + d * 0.15 - 0.0028, y + d - 0.0028, x + d * 0.15 + 0.0028, y + d + 0.0028]); return o }
  const hung = (q: Opening[]) => [{ at: q.flatMap(holes), m: screw }, { at: q.flatMap(edge), m: line }]
  const moments = [T0, 0.326, 0.334, 0.3555, 0.3635, 0.3715, 0.379, 0.3865, 0.394, 0.4015, 0.4085]
  // what the cabinets hid: the colour from two paint jobs ago, bare board, glue from the backsplash
  demo.torn(stage, n, {
    openings: [WIN, DOOR], seed: 21, cell: [0.27, 0.36], seams: [1.22], front: paint, moments, studs: studsOf(n.w), holes: [[1.05, 1.74, 0.05, 0.325], [3.52, 1.62, 0.062, 0.325], [0.5, 1.5, 0.04, 0.334]],
    patches: [...hung([[0.36, 1.37, 1.4, sy], [3.22, 1.37, 3.92, sy]]), { at: [0, sy, 3.94, H], m: bare }, { at: [0.36, 1.37, 1.4, sy], m: sage }, { at: [3.22, 1.37, 3.92, sy], m: sage }, { at: [0, 0.876, 3.94, 1.012], m: glue }, { at: [0, 0, 3.92, 0.876], m: bare }],
    gone: (x, y, r) => (Math.abs(x - SINK) < 0.24 && y > 0.25 && y < 0.75 ? 0.335 : y > 2.25 && r > 0.72 ? 0.406 : 0.358 + 0.026 * Math.hypot(x - SINK, (y - 0.5) * 0.7) / 3 + 0.005 * r + (y > 1.22 ? 0.007 : 0)),
  })
  demo.torn(stage, w, {
    seed: 34, cell: [0.3, 0.36], seams: [1.22], front: paint, moments, studs: studsOf(w.w), holes: [[2.72, 1.66, 0.058, 0.333], [4.42, 1.86, 0.042, 0.333], [4.08, 1.52, 0.07, 0.3405], [1.9, 1.95, 0.045, 0.3405]],
    patches: [...hung([[1.47, 1.78, 2.33, sy], [2.36, 1.37, 2.96, sy], [2.965, 1.72, 3.725, sy], [3.73, 1.37, 4.84, sy]]), { at: [1.45, sy, 4.83, H], m: bare }, { at: [1.47, 1.78, 2.33, sy], m: sage }, { at: [2.36, 1.37, 2.96, sy], m: sage }, { at: [2.965, 1.72, 3.725, sy], m: sage }, { at: [3.73, 1.37, 4.84, sy], m: sage }, { at: [2.36, 0, 2.96, 0.876], m: bare }, { at: [2.965, 0, 3.725, 0.93], m: grime }, { at: [3.725, 0.876, 5.2, 1.012], m: glue }, { at: [3.725, 0, 5.2, 0.876], m: bare }, { at: [1.47, 0, 2.33, 1.72], m: grime }],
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

  // ---- the mess. What fell earlier stays where it is and what falls later lies on it, until it is carried out.
  const show = (o: THREE.Object3D, p: V3, r: number | V3, a: number, b: number) => { o.position.set(...p); if (typeof r === 'number') o.rotation.y = r; else o.rotation.set(...r); stage.show(stage.add(o), a, b) }
  const OUT = 0.4165, lie = new demo.Lie([R[0], R[2], R[3], PART_Z]), faces = ['#d6ccb4', '#d6ccb4', '#cbc5b7', '#d3d5c2'], south: [V2, V2] = [[-3, PART_Z], [2.6, PART_Z]], north: [V2, V2] = [[-3, R[2]], [0.84, R[2]]], west: [V2, V2] = [[R[0], PART_Z - 0.1], [R[0], R[2] + 0.1]]
  lie.path = [[3.1, -0.35], [1.0, -0.95], [-0.2, -1.4], [-1.35, -1.45], [-1.95, -0.75], [-1.75, 0.3]]; lie.tread = 0.21
  const valves: Opening = [SINK + R[0] - 0.42, R[2] - 0.1, SINK + R[0] + 0.42, R[2] + 0.7]
  /** Wave after wave: [from, what comes down]; the powder between the pieces is new each time */
  const waves = (l: demo.Lie, list: [number, demo.FallOptions[], (() => void)?][], out: number, y: number) => list.forEach(([a, falls, first], i) => { first?.(); falls.forEach((f) => show(demo.fall(stage, l, { faces, ...f }), [0, y, 0], 0, a, out)); show(demo.powder(stage, l, { seed: 3, haze: 0.16 + 0.03 * i, drag: i > 3 ? [[-2.0, -0.75, -1.35, -1.1], [-1.75, -1.2, -1.1, -1.35], [-1.35, -1.68, -0.7, -1.62]] : [] }), [0, y, 0], 0, a, list[i + 1]?.[0] ?? out) })
  // where cabinets, cans and tools stand
  const box4 = (l: demo.Lie, q: [number, number, number, number, number][], y = 9) => q.forEach(([x, z, ww, d, a]) => l.keep([x - ww / 2, z - d / 2, x + ww / 2, z + d / 2], y, a)), early: [number, number, number, number, number][] = [[-1.13, -2.28, 3.95, 0.66, 0], [0.5, -0.35, 0.72, 0.78, 0.35], [-0.35, 0.2, 0.78, 0.36, -0.5], [-0.95, 0.35, 0.57, 0.78, 1.2], [-0.2, 0.55, 0.86, 0.9, 0.25], [0.95, 0.5, 0.9, 0.63, 0.7]], late: typeof early = [[1.02, -2.1, 0.66, 0.66, 0], [-0.02, -2.4, 0.3, 0.44, 0], [-0.05, 0.15, 0.66, 0.66, 0], [1.55, -0.55, 0.7, 1.5, 2.5], [0.79, -1.42, 0.3, 0.3, 0], [0, PART_Z - 0.62, 5.42, 0.13, 0], [0, PART_Z + 0.52, 6.2, 1.06, 0]]
  // what is left of the row under the window when the soffit comes down
  const row: typeof early = [[-1.1, -2.28, 1.52, 0.66, 0], [0.54, -2.28, 0.57, 0.66, 0], ...early.slice(1)]
  box4(lie, early)
  const door = (ww: number, h: number, i: number): [number, number, THREE.BufferGeometry] => [ww, h, raisedPanel(ww, h, [i * 0.31, i * 0.23], h > 0.5 && i % 2 ? 0.04 : 0).rotateX(-Math.PI / 2).translate(0, -0.01, 0)], oak = m.surface('oakBuilder', { rough: 0.95 })
  // smashed cabinets lie there for a while; what falls on them goes out with them, so the floor below stays free for later
  const pile = new demo.Lie([R[0], R[2], R[3], PART_Z]), heaped = () => pile.h.forEach((v, i) => { if (v > 0.002 && v < 5) lie.h[i] = 9 }); box4(pile, early)
  show(demo.wreck(stage, pile, { seed: 4, at: [-1.7, -1.15], r: [0.62, 0.42], turn: 0.4, wood: oak, boxes: [[0.6, 0.76, 0.32]], frames: [[0.76, 0.41], [0.55, 0.76]], panels: 7, doors: [door(0.3, 0.7, 1), door(0.34, 0.7, 2), door(0.36, 0.35, 3), door(0.27, 0.7, 5)], drawers: [[0.4, 0.45]], strips: 5 }), [0, 0.0015, 0], 0, 0.327, 0.3635)
  pile.free(); box4(pile, row); show(demo.fall(stage, pile, { seed: 57, faces, at: [-1.75, -1.3], r: [0.34, 0.24], slabs: 1, most: 0.6, pieces: 7, chips: 40, crumbs: 380 }), [0, 0.0015, 0], 0, SOFFIT[0], 0.3635); heaped()
  waves(lie, [
    [0.327, [{ seed: 31, wall: [[-3, -1.93], [0.8, -1.93]], out: [0, 1], reach: 0.3, pieces: 3, chips: 30, crumbs: 260 }]],
    [SOFFIT[0], [{ seed: 32, wall: [[-3, -1.93], [0.8, -1.93]], out: [0, 1], reach: 0.42, slabs: 4, pieces: 15, chips: 90, crumbs: 800 }, { seed: 33, wall: west, out: [1, 0], reach: 0.45, slabs: 4, pieces: 12, chips: 80, crumbs: 700 }], () => { lie.free(); box4(lie, row); heaped() }],
    [0.3555, [{ seed: 34, wall: north, out: [0, 1], reach: 0.5, clear: [valves], slabs: 5, lean: 1, pieces: 18, chips: 110, crumbs: 900 }], () => { lie.free(); box4(lie, early.slice(3)); box4(lie, late, 8.4); heaped() }],
    [0.3635, [{ seed: 35, wall: north, out: [0, 1], reach: 0.42, clear: [valves], slabs: 5, lean: 2, pieces: 20, chips: 130, crumbs: 1000 }, { seed: 41, at: [-0.8, -0.9], r: [1.2, 0.75], pieces: 4, chips: 60, crumbs: 900 }], () => { lie.free(); box4(lie, early.slice(3)) }],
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
  const mid = (seed: number, at0: V2, r: V2, a: number, b: number, o: Partial<demo.FallOptions>, y: number) => { const l = new demo.Lie([at0[0] - 1.5, at0[1] - 1.1, at0[0] + 1.5, at0[1] + 1.1]); box4(l, late.slice(2)); const g = demo.fall(stage, l, { seed, at: at0, r, faces, ...o }); show(g, [0, y, 0], 0, a, b); show(demo.powder(stage, l, { seed }), [0, y, 0], 0, a, b) }
  mid(61, [-1.0, -0.6], [0.55, 0.42], OUT, 0.427, { slabs: 15, pieces: 40, chips: 220, crumbs: 2000 }, 0.0015); mid(62, [0.55, 0.85], [0.75, 0.17], OUT, 0.4305, { slabs: 8, pieces: 26, chips: 120, crumbs: 1000 }, 0.0015)
  mid(63, [-1.0, -0.6], [0.42, 0.34], 0.427, SWEPT, { slabs: 6, pieces: 22, chips: 160, crumbs: 1800 }, -0.0029); mid(64, [-1.75, -0.2], [0.21, 0.15], SWEPT, F(58), { slabs: 1, most: 0.4, pieces: 13, chips: 190, crumbs: 3400 }, -0.0029)
  show(demo.looseBatt(stage, 3, 1.15), [0.2, 0.004, -1.35], 0.55, 0.394, OUT); show(demo.looseBatt(stage, 5, 0.7), [1.75, 0.004, -1.75], -0.7, 0.4085, OUT)
  // broken lengths of counter leaning on the wall that goes last
  show(demo.brokenTop(stage, 1.25, 0.62, m.surface('graniteOld', { scale: 0.6, rough: 1.5 }), 2), [-1.55, 0.3, 1.0], [-1.33, 0, 0], 0.334, 0.379); show(demo.brokenTop(stage, 0.9, 0.62, m.surface('graniteOld', { scale: 0.6, rough: 1.5 }), 5), [-0.75, 0.3, 0.9], [-1.24, 0, 0.05], 0.339, 0.379)
  show(demo.carcass(stage, 0.6, 0.76, 0.32, m.surface('oakBuilder', { rough: 1 })), [1.35, 0, 0.62], 0.5, 0.33, 0.367)
  // tools and what carries it all out
  show(job.ladder(stage), [-2.05, 0, 0.35], 1.1, 0.33, 0.3985); show(demo.pryBar(stage), [0.35, 0.012, -1.72], [Math.PI / 2, 0, 0.7], 0.334, 0.424)
  show(demo.sledge(stage), [-0.02, 0.006, -2.475], [-0.115, 0.4, 0], 0.3595, 0.3715); show(demo.sledge(stage), [0.019, 0.006, -2.475], [-0.131, 0.4, 0], 0.3715, 0.424) /* on the board, then on the stud behind it */; show(demo.shovel(stage), [0.79, 0.03, -1.36], [-0.515, 0, -0.152], 0.3715, 0.4245) /* leans on the rim of the can */; show(demo.shovel(stage), [1.18, 0.0, -2.42], [-0.12, 0, 0.04], 0.4245, SWEPT)
  for (const [tone, seed, x, z, turn, from, to] of [['#54585a', 4, 1.02, -2.1, 0.5, 0.3635, 0.4305], ['#474b46', 6, -0.05, 0.15, 1.2, 0.379, OUT], ['#474b46', 9, -0.05, 0.15, 2.6, OUT, 0.427]] as const) { const can = demo.wasteCan(stage, tone, false); can.add(demo.canLoad(stage, { seed })); show(can, [x, 0, z], turn, from, to) }
  const full = demo.load(stage, { seed: 18, r: [0.3, 0.42], round: false, deep: 0.07, slabs: 4, pieces: 20, chips: 110, crumbs: 500, most: 0.72, peak: 0.14, faces }), barrow = demo.wheelbarrow(stage, full); full.scale.setScalar(1); full.position.y = 0.618; show(barrow, [1.55, 0, -0.55], 2.5, 0.3865, SWEPT)
  show(demo.recipSaw(stage), [1.3, 0.03, 0.55], [0, 2.4, 0], 0.411, 0.4305); for (const [i, x, z, a] of [[1, 2.5, 0.87, 0.394], [2, 1.92, 0.87, 0.4015], [3, 2.42, 0.18, 0.4085], [4, 2.6, -0.45, 0.4245], [5, 2.72, -1.08, 0.4305], [6, 1.33, 0.88, 0.4305]]) show(demo.bag(stage, i, 0.92 + 0.06 * (i % 3)), [x, 0, z], i * 1.9, a, SWEPT)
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
  own(demo.cable(stage, [[[3.1, H, z], [3.09, 1.5, z], [3.1, 0.4, z], [3.12, 0.2, 0.0], [3.2, 0.06, 0.1], [3.4, 0.02, 0.22], [3.62, 0.02, 0.26]]], { color: '#d9d5c8', r: 0.0065 }), w, 0.306, UNTIL)
  for (const [f, x, yy, i] of [[n, 0.47, 1.12, 1], [n, 3.32, 1.12, 2], [w, 4.535, 1.12, 3], [w, 2.503, 1.12, 4], [w, 2.097, 0.5, 5]] as [typeof n, number, number, number][]) { const b = demo.steelBox(stage, i); b.position.set(x, yy, 0.001); own(b, f, 0.339, UNTIL) }
  // pink batts in the outside wall, pulled one bay at a time
  const bays = studsOf(n.w).slice(0, -1).map((x) => x + 0.203).filter((x) => x < 1.4 || (x > 3.2 && x < 4.1 && Math.abs(x - STACK) > 0.2)), top = [2.55, 2.2, 2.5, 1.7, 2.45, 2.55]
  const pink = demo.oldBatts(stage, [...bays.map((x, i) => ({ x, y1: top[i % 6] })), { x: 1.86, y1: 0.98 }, { x: 2.67, y1: 0.86 }], { seed: 6 }); n.g.add(pink); pink.children.forEach((c, i) => stage.show(c, 0.334, 0.409 + 0.0035 * ((i * 3) % 8)))
}

/** The wall between kitchen and dining room, stripped to the studs, held up and cut out. */
function breakPartition(k: Kit, P: { g: THREE.Group; w: number; h: number }, paint: LitMaterial, border: LitMaterial) {
  const { stage, m } = k, ops = [PART_DOOR], old = m.surface('pineOld'), far = (x: number) => Math.abs(x - 2.45) / 3.75, show = (o: THREE.Object3D, a: number, b: number, parent: THREE.Object3D = P.g) => { if (o.parent !== parent) parent.add(o); stage.show(o, a, b); return o }
  demo.torn(stage, P, { openings: ops, seed: 71, seams: [1.22], cell: [0.32, 0.36], front: paint, moments: [PART[0], 0.383, 0.39, 0.397, 0.404], gone: (x, y, r) => 0.376 + 0.021 * far(x) + 0.008 * r - (Math.hypot(x - 1.4, y - 1.2) < 0.3 ? 0.012 : 0), patches: [{ at: [0, H - 0.19, 6.2, H - 0.01], m: border, uv: [-3.1, 0.19 - H] }] })
  const back = new THREE.Group(); back.position.z = -0.102; P.g.add(back)
  demo.torn(stage, { g: back, w: P.w, h: H }, { openings: ops, seed: 72, cell: [0.4, 0.45], front: m.surface('drywall', { color: '#aaa498' }), moments: [0.394, 0.399, 0.404, 0.409, PART[1]], gone: (x, _y, r) => 0.396 + 0.012 * far(x) + 0.006 * r })
  show(demo.scars(stage, studsOf(P.w), H, { openings: ops, seed: 8 }), 0.383, PART[1])
  show(demo.cable(stage, [[[1.69, H, MID], [1.7, 1.6, MID], [1.69, 1.195, MID]], [[0, 0.42, MID], [0.9, 0.4, MID], [1.8, 0.43, MID]]], { staples: [[1.695, 2.0, MID + 0.004]] }), 0.379, PART[1]); const b = demo.steelBox(stage, 9); b.position.set(1.69, 1.16, 0.001); show(b, 0.352, PART[1])
  // the studs go one by one once the temporary wall carries the floor above; some are cut halfway first
  show(studs(stage, P, { openings: ops, material: old }), PART[0], PART[1])
  const left: FieldItem[] = [{ p: [P.w / 2, H - 0.019, MID], s: [P.w, 1, 1], out: [0.43, 0.431] }, { p: [1.02, 0.019, MID], s: [2.04, 1, 1], out: [0.43, 0.431] }, { p: [4.53, 0.019, MID], s: [3.34, 1, 1], out: [0.43, 0.431] }]
  studsOf(P.w).filter((x) => x < PART_DOOR[0] - 0.05 || x > PART_DOOR[2] + 0.05).forEach((x, i) => { const cut = i % 3 === 1, t = 0.416 + 0.013 * ((i * 5) % 11) / 11, l = cut ? 0.75 + 0.13 * (i % 5) : H - 0.076; left.push({ p: [x, 0.038 + l / 2, MID], r: [0, 0, Math.PI / 2 + (cut ? 0.05 * ((i % 4) - 1.5) : 0)], s: [l, 1, 1], out: [t, t + 0.001] }) })
  show(stage.field(box(1, 0.038, 0.089, { bevel: 0, grain: 'x' }), old, left, { uvJitter: [2.4, 0.6] }, P.g), PART[1], 0.431)
  const Z = PART_Z - 0.62, L = 5.4, props: FieldItem[] = [{ p: [0, 0.019, Z], s: [L, 1, 1] }, { p: [0, H - 0.019, Z], s: [L, 1, 1] }, { p: [0, H - 0.057, Z], s: [L, 1, 1] }, { p: [-1.35, 1.3, Z + 0.065], r: [0, 0, 1.05], s: [2.6, 1, 0.42] }]
  for (let i = 0; i <= 9; i++) props.push({ p: [-L / 2 + 0.02 + ((L - 0.04) * i) / 9, H / 2 - 0.019, Z], r: [0, 0, Math.PI / 2], s: [H - 0.114, 1, 1] })
  show(stage.field(box(1, 0.038, 0.089, { bevel: 0.001, grain: 'x' }), m.surface('pine'), props, { uvJitter: [2.4, 0.6] }), 0.4085, 0.466, stage.group)
}

/** A strip of ceiling opened along the old wall: joists, the new beam flush between them, hangers, then patched. */
function openCeiling(k: Kit, all: Room6, face: LitMaterial) {
  const { stage, m } = k, [a, b] = OPEN, z0 = 0.35, z1 = 2.05, up = new THREE.Group(), X = (x: number) => x - R[0], lap = 0.2; up.position.set(R[0], H, 0); up.rotation.x = Math.PI / 2; stage.group.add(up)
  const w = all[3] - all[0], d = all[5] - all[2] + 2 * lap, lid = skin(stage, panel(w + 2 * lap, d, [[lap, z0 - all[2] + lap, w + lap, z1 - all[2] + lap]]), face, [-lap, all[2] - lap, 0]); up.add(lid); stage.show(lid, a, 0.62)
  // where the soffit and the light box hung nobody ever painted the ceiling
  const never = m.surface('drywall', { color: '#cbc5b7' }), mark = (x: number, zz: number, ww: number, dd: number, from: number) => { const q = skin(stage, panel(ww, dd), never, [x - R[0], zz, 0.0006]); up.add(q); stage.show(q, from, 0.58) }
  mark(R[0], R[2], 3.94, 0.37, SOFFIT[1]); mark(R[0], R[2] + 0.37, 0.37, z0 - R[2] - 0.37, SOFFIT[1]); mark(-0.99, -1.04, 1.28, 0.68, 0.33)
  const feed = demo.whip(stage, 6), hole = k.mesh(cyl(0.024, 0.024, 0.001, 24), m.plain({ color: '#14110e', rough: 1 })); feed.position.set(-0.3, H, -0.66); hole.position.set(-0.3, H - 0.0008, -0.66); stage.group.add(feed, hole); stage.show(feed, 0.33, 0.58); stage.show(hole, 0.33, 0.58)
  const strip = new THREE.Group(); strip.position.y = z0; up.add(strip); demo.torn(stage, { g: strip, w, h: z1 - z0 }, { seed: 81, cell: [0.34, 0.3], front: face, moments: [a, b], gone: (_x, y, r) => (Math.abs(y + z0 - PART_Z - 0.05) < 0.3 + 0.2 * r ? 0 : 3) })
  const y = H + 0.0127 + 0.1175, zc = PART_Z + 0.05, xs = Array.from({ length: 16 }, (_, i) => R[0] + 0.05 + i * 0.4064), show = (o: THREE.Object3D, p: number) => { stage.show(o, p, 0.6) }
  show(stage.field(box(1, 0.235, 0.038, { bevel: 0, grain: 'x' }), m.surface('pineOld'), xs.map((x) => ({ p: [x, y, (z0 + z1) / 2] as V3, r: [0, Math.PI / 2, 0] as V3, s: [2.1, 1, 1] as V3 })), { uvJitter: [2.4, 0.6] }), a)
  const above = skin(stage, metricUV(plane(w + 0.4, 2.3, 'y').rotateX(Math.PI)), m.surface('osb'), [0, H + 0.25, (z0 + z1) / 2]); stage.group.add(above); show(above, a)
  show(stage.add(k.mesh(merge([0, 1].map((i) => at(box(w, 0.241, 0.044, { bevel: 0.001, grain: 'x', uv: [i, 0.3 * i] }), 0, y, zc - 0.0225 + 0.045 * i))), m.surface('pine', { color: '#d8b27c' }))), 0.451)
  show(stage.field(merge([at(box(0.046, 0.0016, 0.05, { bevel: 0 }), 0, -0.119, 0.026), ...[-1, 1].flatMap((q) => [at(box(0.0016, 0.18, 0.05, { bevel: 0 }), q * 0.0205, -0.03, 0.026), at(box(0.03, 0.18, 0.0016, { bevel: 0 }), q * 0.036, -0.03, 0.0015)])]), m.surface('galvanized'), xs.flatMap((x) => [{ p: [x, y, zc + 0.045] as V3 }, { p: [x, y, zc - 0.045] as V3, r: [0, Math.PI, 0] as V3 }])), 0.455)
  const cable = demo.cable(stage, [[[X(-2.2), z0 + 0.1, -0.06], [X(-2.21), 1.1, -0.05], [X(-2.2), z1 - 0.1, -0.06]]]); up.add(cable); show(cable, a)
  const patch = new THREE.Group(); patch.position.y = z0; up.add(patch); const sheet = skin(stage, panel(w, z1 - z0), m.surface('drywall', { color: '#cbc8bf' }), [0, 0, 0.0008]); patch.add(sheet); stage.show(sheet, 0.534, 0.62)
  fit.mud(stage, { g: patch, w, h: z1 - z0 }, { rows: [0.06], butts: [[2.44, 0, z1 - z0], [4.88, 0, z1 - z0]], screws: xs.flatMap((x) => [0.2, 0.55, 0.9, 1.25, 1.55].map((yy) => [X(x), yy] as V2)), coats: [0.561, 0.57, 0.579], until: 0.62 })
}

// ---- rough-in --------------------------------------------------------------------------------------

function roughIn(k: Kit) {
  const { stage, m, n, w } = k, z = -0.05, hide = 0.64
  const wire = m.plain({ color: '#e3b92e', rough: 0.55 }), white = m.plain({ color: '#e9e7e0', rough: 0.5 }), blue = m.plain({ color: '#2c69b8', rough: 0.6 })
  const run = (f: typeof n, lines: V3[][], mat: LitMaterial, r: number, dir: V3, range: Win, win: Win) => { const o = k.mesh(merge(lines.map((pts) => pipe(pts, r, 0.05, 9))), mat); stage.wipe(o, { dir, range, in: win, rough: 0 }, f.g); stage.tween((p) => { if (p >= hide) o.visible = false }) }
  // cable through the studs to device boxes, home runs to the ceiling
  run(n, [[[0.3, H, z], [0.3, 1.16, z], [1.19, 1.16, z], [1.19, 1.1, z]], [[3.31, H, z], [3.31, 1.16, z], [3.46, 1.16, z], [3.46, 1.1, z]], [[3.8, H, z], [3.8, 1.16, z], [4.005, 1.16, z], [4.005, 1.1, z]]], wire, 0.006, [1, 0, 0], [-3.1, 1], [F(60), F(61)])
  run(n, [[[1.36, 2.62, z], [1.36, 2.45, z], [3.35, 2.45, z], [3.35, H, z]]], white, 0.0055, [1, 0, 0], [-1.8, 0.4], [F(60), F(61)])
  run(w, [[[4.9, H, z], [4.9, 1.16, z], [3.318, 1.16, z], [3.318, 1.1, z]], [[1.9, H, z], [1.9, 1.16, z], [2.1, 1.16, z]], [[RANGE + 0.2, H, z], [RANGE + 0.2, 1.95, z]]], wire, 0.006, [0, 0, 1], [-2.4, 0.8], [F(60), F(61)])
  const boxes = (f: typeof n, l: V2[]) => stage.field(merge([at(box(0.058, 0.095, 0.004), 0, 0, -0.035), ...[-1, 1].map((s) => at(box(0.004, 0.095, 0.07), s * 0.027, 0, 0)), ...[-1, 1].map((s) => at(box(0.058, 0.004, 0.07), 0, s * 0.046, 0))]), blue, l.map(([x, y], i) => ({ p: [x, y, -0.03] as V3, s: [x === OUTLETS.door[0] ? 1.75 : 1, 1, 1] as V3, in: stagger(i, l.length, F(59), F(60)) })), { out: [hide, hide + 0.001], from: [0, 0, 0.3] }, f.g)
  // the board is cut out around every box, its wires folded in, until tile and plates close it
  const open = (f: typeof n, l: V2[], until: number, from = 0.546, dz = 0) => { for (const [g, mat] of [[at(box(0.05, 0.088, 0.0005, { bevel: 0 }), 0, 0, 0.0016), m.plain({ color: '#0f1720', rough: 0.9 })], [merge([-1, 1].flatMap((q) => [at(box(0.006, 0.098, 0.003), q * 0.027, 0, 0.0012), at(box(0.06, 0.006, 0.003), 0, q * 0.046, 0.0012)])), blue], [merge([tube([[-0.012, 0.03, 0.002], [-0.014, 0, 0.014], [0.004, -0.02, 0.012], [0.012, 0.004, 0.006]], 0.0017, { radial: 6 }), tube([[0.01, 0.032, 0.002], [0.014, 0.006, 0.012], [-0.006, -0.028, 0.01]], 0.0017, { radial: 6 })]), white]] as [THREE.BufferGeometry, LitMaterial][]) stage.field(g, mat, l.map(([x, y]) => ({ p: [x, y, 0.0012 + dz] as V3, s: [x === OUTLETS.door[0] ? 1.75 : 1, 1, 1] as V3 })), { in: [from, from], out: [until, until], castShadow: false }, f.g) }
  const nb: V2[] = [...OUTLETS.n, OUTLETS.door], wb = OUTLETS.w
  boxes(n, nb); boxes(w, [...wb, [0.88, 0.4]]); open(n, OUTLETS.n, 0.782); open(n, [OUTLETS.door], 0.828); open(w, wb, 0.784); open(w, [[0.88, 0.4]], 0.7); open(n, OUTLETS.n, 0.832, 0.782, 0.0135); open(w, wb, 0.839, 0.784, 0.0135)
  // boxes between two studs hang on a bar; the one beside the stack only reaches the stud on its left
  for (const [f, x, b] of [[n, 0.7, 0], [n, 4.005, 0], [n, 3.46, 3.49], [w, 4.3, 0]] as [typeof n, number, number][]) { const s = studsOf(f.w), l = Math.max(...s.filter((q) => q < x)) + 0.019, r = b || Math.min(...s.filter((q) => q > x)) - 0.019, bar = k.mesh(box(r - l, 0.022, 0.003, { bevel: 0 }), m.surface('galvanized'), [(l + r) / 2, 1.1, -0.068]); f.g.add(bar); stage.show(bar, F(59), hide) }
  // in the wall: new stack above the sleeve, sink arm and its air valve, hot and cold, plates where a screw could reach a pipe. Where it all comes from: `underFloor`
  const add = (o: THREE.Object3D, at0: number, f = n, until = hide) => { f.g.add(o); stage.show(o, at0, until) }, pz = MID, py = 0.46, HUNG = 0.8026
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
  const gas = plumb.gasCock(stage), ice = plumb.supplyBox(stage); gas.position.set(RANGE - 0.3, 0.2, 0); ice.position.set(1.3, 0.5, 0.0005); add(gas, F(59), w, 0.8155); add(ice, F(59), w, 0.816); add(k.mesh(pipe([[1.33, -0.02, z], [1.33, 0.36, z], [1.3, 0.42, z + 0.016]], 0.0085, 0.05, 12), m.plain({ color: '#2a63b5', rough: 0.4 })), F(59), w)
  // everything stays under pressure until the inspector has read the gauge and left a card
  const dial = plumb.gauge(stage, 0.045); dial.position.set(SINK - 0.1, 0.615, 0.035); add(dial, F(61), n, F(64)); add(k.mesh(merge([box(0.1, 0.15, 0.0005, { bevel: 0 })]), m.plain({ color: '#8fcf5f', rough: 0.7 }), [1.44, 1.42, -0.0118]), F(61), n, 0.53); add(k.mesh(merge([box(0.082, 0.055, 0.0004, { bevel: 0 })]), m.plain({ color: '#f4f3ec', rough: 0.7 }), [1.44, 1.44, -0.0112]), F(61), n, 0.53)
  // trap and hoses once stone, sink and tile are in, just before the doors go on
  const hook = plumb.sinkHookup(stage, { out: 0.3, up: TOP - 0.254 - py, hoses: [[-0.1, 0.14], [0.1, 0.14]] }); hook.position.set(SINK, py, 0); add(hook, F(100), n, HUNG)
  // round holes cut for the cans, tails of cable hanging through until the trims go in
  stage.field(at(new THREE.CircleGeometry(0.076, 28), 0, 0, 0, Math.PI / 2) as THREE.BufferGeometry, m.plain({ color: '#0d0c0b', rough: 1 }), CANS.map(([x, zz], i) => ({ p: [x, H - 0.004, zz] as V3, in: stagger(i, CANS.length, 0.468, 0.492) })), { castShadow: false, out: [0.826, 0.828] })
  stage.field(tube([[0, 0.02, 0], [0.012, -0.08, 0.005], [-0.012, -0.15, 0.012], [0.01, -0.21, 0]], 0.004, { radial: 7 }), wire, [...CANS, ...PENDANTS.map((x) => [x, IZ] as V2)].map(([x, zz], i) => ({ p: [x, H, zz] as V3, r: [0, i * 1.7, 0] as V3, in: stagger(i, 12, 0.474, 0.498) })), { out: [0.822, 0.827], from: [0, 0.25, 0] })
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
  for (const [x, z, l, dd, r, y, end] of [[-2.35, -1.45, 1.21, 0.86, 0.25, 0.002, F(58)], [-2.28, -1.4, 1.2, 0.84, 0.02, 0.022, F(57)]]) show(k.mesh(box(l, T, dd, { bevel: 0.001, uv: [x, z] }), m.surface('subfloorOld')), a, end, [x, y + T / 2, z], r)
  show(plumb.circularSaw(stage), a, F(58), [0.55, 0.0, -1.42], 0.25); const bar = demo.pryBar(stage); bar.rotation.x = Math.PI / 2; const lever = new THREE.Group(); lever.add(bar); show(lever, a, F(57), [-0.75, 0.012, -1.45], -0.5); show(fit.offcuts(stage, 2.7, 0.7, { n: 5, wood: old, dust: '#c9ad7c', seed: 21 }), a, F(63), [-0.2, 0, -1.5])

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
  show(plumb.glueCans(stage), F(57), F(60), [0.25, 0.0, -1.5], 0.5); show(demo.rag(stage, 0.05, '#c9c2b2'), F(58), F(60), [0.62, 0.02, -1.55])

  // ---- closed again: glue on the joists, two sheets, screws every 15 cm; then everything a step lower for the finished floor
  show(k.mesh(merge(inner.map((x, i) => tube(Array.from({ length: 9 }, (_, j) => [x + 0.006 * Math.sin(j * 1.9 + i), top - T + 0.002, z0 + 0.04 + (j * (d - 0.08)) / 8] as V3), 0.0042, { radial: 6, seg: 30 }))), m.plain({ color: '#d9c48f', rough: 0.4 })), UNDER.sheet[0], closed)
  for (const [i, xa] of [x0, JOISTS[7]].entries()) for (const [y, from, to] of [[top, UNDER.sheet[i], UNDER.scraped], [top - T, UNDER.scraped, 0.68]]) {
    const xb = xa + 1.2192, on = JOISTS.filter((x) => x > xa - 0.01 && x < xb + 0.01).map((x) => Math.min(xb - 0.012, Math.max(xa + 0.012, x)))
    show(k.mesh(box(1.2162, T, d - 0.003, { bevel: 0.0008, uv: [0.6 * i + 0.2, 0.31 * i] }), m.surface('subfloor')), from, to, [(xa + xb) / 2, y - T / 2 + 0.0002, (z0 + z1) / 2])
    show(stage.field(cyl(0.0045, 0.0045, 0.0008, 10), m.plain({ color: '#6a5a34', rough: 0.5, metal: 0.6 }), on.flatMap((x) => Array.from({ length: 7 }, (_, j) => ({ p: [x, 0, z0 + 0.03 + (j * (d - 0.06)) / 6] as V3 }))), { castShadow: false }), from, to, [0, y + 0.0004, 0])
  }
  show(fit.caulkGun(stage), UNDER.sheet[0], F(64), [-0.4, 0.0, -1.55], 0.4); show(job.drill(stage), UNDER.sheet[0], F(64), [0.5, 0.0, -1.5], 2.4)
  // cable for the island's outlets, coiled up until the island stands over it
  for (const [y, from, to] of [[0, F(60), UNDER.scraped], [-0.018, UNDER.scraped, 0.7295]]) show(k.mesh(tube([[0, -0.02, 0], [0, 0.18, 0], [0.03, 0.36, 0.01], [0.1, 0.42, 0.02], [0.15, 0.34, 0.03], [0.1, 0.27, 0.03], [0.04, 0.33, 0.02], [0.09, 0.41, 0.0], [0.17, 0.37, -0.01], [0.18, 0.29, 0.0]], 0.006, { radial: 8, seg: 60 }), m.plain({ color: '#e3b92e', rough: 0.55 })), from, to, [-1.1, y, 0.22], 0.6)

  // ---- scraped, vacuumed, felt rolled out from the sink wall with a hand's width of lap, stapled
  show(plumb.scraper(stage), UNDER.scraped, UNDER.felt[0], [0.7, -0.02, -0.3], 0.5); show(job.shopVac(stage), UNDER.scraped, UNDER.felt[0], [-1.5, -0.02, -0.7], 1.1); const broom = show(job.broom(stage), UNDER.scraped, UNDER.felt[0], [0.92, -0.018, -2.35]); broom.rotation.x = -0.16
  const felt = m.surface('felt'), lap = 0.812, rows = Math.ceil((DIN[5] - R[2]) / lap); for (let j = 0; j < rows; j++) {
    const z = R[2] + 0.457 + j * lap, end = j === 3 ? 0.9 : R[3], o = (x: number, from: number, to: number) => show(k.mesh(box(x - R[0], 0.0008, 0.9144, { bevel: 0, uv: [0, 0] }), felt), from, to, [(R[0] + x) / 2, -0.0203 + 0.0005 * (j % 2), z]); if (j <= 3) o(end, UNDER.felt[0], UNDER.felt[1]); o(R[3], UNDER.felt[1], 0.69)
    if (j === 3) show(k.mesh(at(cyl(0.062, 0.062, 0.9144, 32, 'z'), 0, 0.062, 0), felt), UNDER.felt[0], UNDER.felt[1], [0.93, -0.02, z])
  }
  show(k.mesh(at(cyl(0.08, 0.08, 0.9144, 32), 0, 0.457, 0), felt), UNDER.felt[0], UNDER.felt[1], [-2.6, -0.02, 1.4])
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
    pulls.get(f.g)!.push(...c.pulls.map((q) => ({ p: [q.p[0] + x, q.p[1], q.p[2]] as V3, r: [0, 0, q.vertical ? Math.PI / 2 : 0] as V3 })))
  }
  // bases, one by one from the corner outward, after the wall cabinets
  const y1 = TOP - STONE, B: [typeof n, number, number, Row[], number?][] = [[w, 3.78, 0.78, two], [w, RANGE + 0.459, 3.78 - RANGE - 0.459, three], [n, 0.66, 0.59, three], [n, 1.25, SINK - 0.45 - 1.25, one], [n, SINK - 0.45, 0.9, [{ n: 2 }], TOP - 0.254], [n, SINK + 0.45 + 0.6, 3.92 - SINK - 1.05, one], [w, 1.6, RANGE - 0.459 - 1.6, three]]
  B.forEach(([f, x, cw, rows, top], i) => cab(f, x, { w: cw, y0: 0, y1: top ?? y1, d: BASE_D, toe: 0.1, rows, seed: i }, low, 0.705 + 0.0034 * i, 0.799 + 0.0009 * i))
  // the sink base: its sides and front stiles run up to the stone on either side of the sink, which stands on the box between them
  k.put(k.mesh(merge([-1, 1].flatMap((q) => [at(box(0.018, 0.254 - STONE, BASE_D - 0.03), SINK + q * 0.441, TOP - STONE - (0.254 - STONE) / 2, BASE_D / 2 - 0.012), at(box(0.028, 0.254 - STONE, 0.02), SINK + q * 0.436, TOP - STONE - (0.254 - STONE) / 2, BASE_D - 0.012)])), low), { in: [0.7186, 0.7187] }, n.g)
  // painted fillers and toe boards close the inside corner, where the two runs of doors meet
  const corner = (x: number, cw: number) => merge([at(box(cw, y1 - 0.104, 0.02), x, (y1 + 0.1) / 2, BASE_D - 0.012), at(box(cw + 0.06, 0.1, 0.018), x, 0.05, BASE_D - 0.075)])
  for (const [f, x, cw] of [[w, 4.585, 0.054], [n, 0.628, 0.068]] as [typeof n, number, number][]) k.put(k.mesh(corner(x, cw), low), { in: [0.728, 0.73] }, f.g)
  // wall cabinets: tall doors with a short row above, up to the crown
  const D = 0.34, stack = (nd: number): Row[] => [{ h: 0.34, n: nd, pull: 'none' }, { n: nd }], U: [typeof n, number, number, number][] = [[w, 4.07, 0.79, 2], [w, 3.31, 0.76, 2], [n, 0.36, 1.0, 2], [w, 1.6, RANGE - 0.6 - 1.6 - 0.005, 1]]
  U.forEach(([f, x, cw, nd], i) => cab(f, x, { w: cw, y0: 1.4, y1: 2.63, d: D, rows: stack(nd), upper: true, seed: i + 20 }, k.paint, 0.686 + 0.0034 * i, 0.806 + 0.0009 * i))
  // fridge surround and pantry
  cab(w, 0.03, { w: 0.56, y0: 0, y1: 2.63, d: 0.64, toe: 0.1, rows: [{ h: 0.66 }, { h: 1.0 }, {}], seed: 31 }, k.paint, 0.7, 0.81)
  cab(w, 0.62, { w: 0.95, y0: 1.83, y1: 2.63, d: 0.64, rows: [{ n: 2 }], upper: true, seed: 32 }, k.paint, 0.7025, 0.811)
  const riser = 0.11
  const fill = merge([at(box(0.03, 2.63, 0.65), 0.605, 1.315, 0.325), at(box(0.03, 2.63, 0.65), 1.585, 1.315, 0.325), at(box(0.03, 2.63, 0.62), 0.015, 1.315, 0.31), at(box(1.6, riser, 0.66), 0.8, H - riser / 2, 0.33), at(box(RANGE - 2.028, riser, D + 0.02), (1.6 + RANGE - 0.428) / 2, H - riser / 2, D / 2 + 0.01), at(box(5.2 - RANGE - 0.428, riser, D + 0.02), (5.2 + RANGE + 0.428) / 2, H - riser / 2, D / 2 + 0.01)])
  k.put(k.mesh(fill, k.paint), { in: [0.734, 0.736] }, w.g)
  k.put(k.mesh(merge([at(box(1.0, riser, D + 0.02), 0.86, H - riser / 2, D / 2 + 0.01), at(box(0.02, 0.8, BASE_D + 0.02), 3.93, 0.48, (BASE_D + 0.02) / 2)]), k.paint), { in: [0.737, 0.739] }, n.g)

  // hood
  const hw = 1.16, hd = 0.5, band = look.hood === 'plaster' ? k.oak : k.paint
  k.put(k.mesh(at(sweptHood(hw, hd, 1.79, H, 0.86, 0.36), RANGE, 0, 0), look.hood === 'plaster' ? m.surface('plaster', { color: '#f0ece2' }) : k.paint), { in: [0.742, 0.756], from: [0, 0, 0.8] }, w.g)
  k.put(k.mesh(at(merge([hoodBand(hw, hd, 1.67, 0.125), at(box(hw, 0.01, hd, { bevel: 0 }), 0, 1.688, hd / 2)]), RANGE, 0, 0), band), { in: [0.75, 0.762], from: [0, -0.3, 0.6] }, w.g)

  // crown: one mitred run from the pantry, over the wall cabinets and straight across the hood, along the window wall and back down the east wall
  const W = (x: number, d: number): V2 => [-3.1 + d, 2.6 - x], f0 = 0.006, f1 = D + 0.022, f2 = 0.662
  k.put(k.mesh(crownRun([W(0, f2), W(1.6, f2), W(1.6, f1), [-3.1 + f1, -2.6 + f1], [-1.74, -2.6 + f1], [-1.74, -2.6 + f0], [3.1, -2.6 + f0], [3.1, 2.6]], H), k.paint), { in: [0.757, 0.768], from: [0.12, -0.3, 0.12] })

  // island: drawers face the sink, slatted back under the overhang
  const wood = look.island === 'oak', isl = wood ? k.oak : low, iw = ISLAND.x1 - ISLAND.x0 - 2 * STONE - 0.004, dep = 0.74, gI = new THREE.Group(); gI.position.set(ISLAND.x1 - STONE - 0.002, 0, ISLAND.z0 + 0.02 + dep); gI.rotation.y = Math.PI
  stage.group.add(gI); gI.updateMatrixWorld(true)
  const st: DoorStyle = wood ? SLAB : SHAKER, cw = iw / 3
  pulls.set(gI, []); for (let i = 0; i < 3; i++) cab({ g: gI }, i * cw, { w: cw, y0: 0, y1, d: dep - 0.02, toe: 0.1, rows: i === 1 ? three : two, style: st, seed: 40 + i }, isl, 0.7295 + 0.0028 * i, 0.812 + 0.0009 * i)
  const ns = Math.floor(iw / 0.042)
  if (wood) stage.field(box(0.03, y1 - 0.004, 0.016, { bevel: 0.0035, grain: 'y' }), isl, Array.from({ length: ns }, (_, i) => ({ p: [((i + 0.5) * iw) / ns, y1 / 2, -0.009] as V3, in: stagger(i, ns, 0.744, 0.758), uv: [i * 0.37 % 2.4, (i * 0.13) % 1] as V2 })), { from: [0, 0, -0.4] }, gI)
  else k.put(k.mesh(at(merge([0, 1, 2].map((i) => at(SHAKER.door(cw - 0.003, y1 - 0.004, [0, 0]), (i + 0.5) * cw, y1 / 2, 0))), 0, 0, 0, 0, Math.PI, 0).translate(iw, 0, 0), isl), { in: [0.744, 0.756], from: [0, 0, -0.4] }, gI)

  // light rail under the wall cabinets, mitred round the corner, with a return where a run ends: it hides the LED strips
  const rz = D - 0.005, rail = (a: number, b: number, z = rz, along = true) => at(along ? box(b - a, 0.038, 0.02, { bevel: 0.003 }) : box(0.02, 0.038, b - a, { bevel: 0.003 }), along ? (a + b) / 2 : z, 1.381, along ? z : (a + b) / 2), tl = 0.013
  k.put(k.mesh(merge([rail(3.31, 5.2 - rz + 0.01), rail(tl, rz, 3.32, false), rail(1.6, RANGE - 0.605), rail(tl, rz, RANGE - 0.615, false)]), k.paint), { in: [0.8135, 0.8136] }, w.g); k.put(k.mesh(merge([rail(rz - 0.01, 1.36), rail(tl, rz, 1.35, false)]), k.paint), { in: [0.8142, 0.8143] }, n.g)

  let j = 0
  for (const [g, items] of pulls) stage.field(barPull(0.17), k.metal, items.map((q, i) => ({ ...q, in: stagger(i, items.length, 0.815 + j * 0.003, 0.823 + j * 0.003) })), { from: [0, 0, 0.25] }, g), j++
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
  k.put(k.mesh(waterfall(ISLAND.x1 - ISLAND.x0, ISLAND.z1 - ISLAND.z0, TOP, STONE, [2.45, 0.9]), k.stone, [IX, 0, IZ]), { in: [0.764, 0.784], from: [0, 1.25, 0] })

  // backsplash, row by row from the counter up
  const gloss = { rough: look.tile === 'zellige' ? 1 : 0.8, clearcoat: 0.6, clearcoatRoughness: 0.05 }, mat = m.surface('zellige', look.tile === 'zellige' ? gloss : { ...gloss, cA: '#f5f4f0', cB: '#efeeea', cC: '#e5e3dd', normal: 0.35 })
  const [tw, th] = { zellige: [0.1, 0.1], subway: [0.152, 0.076], stack: [0.064, 0.2] }[look.tile], bond = look.tile === 'subway', r = rng(21)
  const lay = (f: typeof n, x0: number, x1: number, top: number, skip: Opening[], win: Win) => {
    const items: FieldItem[] = [], cross: V2[] = [], rows = Math.ceil((top - TOP) / th), when = (x: number, y: number) => win[0] + (win[1] - win[0]) * Math.min(0.97, ((y - TOP) / th + (x - x0) / (x1 - x0)) / (rows + 1))
    for (let j = 0; j < rows; j++) for (let x = x0 - (bond && j % 2 ? tw / 2 : 0); x < x1 - 0.004; x += tw) {
      let a = Math.max(x, x0), b = Math.min(x + tw, x1), c = TOP + j * th, d = Math.min(c + th, top)
      for (const q of skip) if (b > q[0] && a < q[2] && d > q[1] && c < q[3]) { const cut = [q[0] - a, b - q[2], q[1] - c, d - q[3]], i = cut.indexOf(Math.max(...cut)); if (i === 0) b = q[0]; else if (i === 1) a = q[2]; else if (i === 2) d = q[1]; else c = q[3] }
      if (b - a < 0.008 || d - c < 0.008) continue
      const e = look.tile === 'zellige' ? 0.011 : 0.002, v = look.tile === 'zellige' ? 0.9 + 0.1 * r() : 0.97 + 0.03 * r()
      if (a === x && c > TOP + 0.01) cross.push([a, c])
      items.push({ p: [(a + b) / 2, (c + d) / 2, 0.0085], s: [(b - a - 0.003) / tw, (d - c - 0.003) / th, 1], r: [(r() - 0.5) * e, (r() - 0.5) * e, (r() - 0.5) * e * 0.6], in: stagger(Math.round((j + (x - x0) / (x1 - x0)) * 20), rows * 20 + 21, win[0], win[1], 0.12), color: new THREE.Color(look.tileColor).multiplyScalar(v), uv: [r(), r()] })
    }
    stage.field(box(tw, th, 0.009, { bevel: 0.0016 }), mat, items, { from: [0, 0, 0.18], castShadow: false }, f.g)
    // mortar combed on a few rows at a time, crosses in the joints, grout when it has set
    const holes = (y0: number, y1: number) => skip.map((q) => [Math.max(0, q[0] - x0), Math.max(0, q[1] - y0), Math.min(x1 - x0, q[2] - x0), Math.min(y1 - y0, q[3] - y0)] as Opening).filter((q) => q[2] - q[0] > 0.01 && q[3] - q[1] > 0.01), step = Math.max(3, Math.round(0.4 / th)) * th, set = win[1] + 0.003
    for (let y = TOP; y < top - 0.01; y += step) { const y1 = Math.min(top, y + step), q = k.mesh(panel(x1 - x0, y1 - y, holes(y, y1), 0.003), m.surface('mortarComb'), [x0, y, 0]); q.castShadow = false; f.g.add(q); stage.show(q, when(x0, y) - 0.0025, set) }
    fit.spacers(stage, f.g, cross.filter((_, i) => bond ? i % 2 === 0 : true), { joint: 0.0028, size: 0.02, z: 0.0135, color: '#e9ece8', at: when, until: win[1] + 0.0005 })
    const grout = k.mesh(panel(x1 - x0, top - TOP, holes(TOP, top), 0.0065), m.surface('drywall', { color: look.grout }), [x0, TOP, 0]); f.g.add(grout); stage.show(grout, set)
  }
  const c = 0.078
  lay(n, 0.01, 3.94, H - 0.09, [[0.36, 1.4, 1.36, H], [0.01, 1.4, 0.36, H], [WIN[0] - c, WIN[1] - 0.1, WIN[2] + c, WIN[3] + 0.105]], [0.7765, 0.795])
  // the joint between stone and tile is caulked, never grouted
  k.put(k.mesh(at(cyl(0.0035, 0.0035, 3.94, 8, 'x'), 1.98, TOP + 0.001, 0.0138), k.paint), { in: [0.8, 0.8001] }, n.g); k.put(k.mesh(merge([[1.6, RANGE - 0.459], [RANGE + 0.459, 5.19]].map(([a, b]) => at(cyl(0.0035, 0.0035, b - a, 8, 'x'), (a + b) / 2, TOP + 0.001, 0.0138))), k.paint), { in: [0.8012, 0.8013] }, w.g)
  lay(w, 1.6, 5.19, 1.7, [[1.6, 1.4, RANGE - 0.6, 1.71], [RANGE + 0.6, 1.4, 5.2, 1.71]], [0.7785, 0.796])
}

function machines(k: Kit) {
  const { stage, n, w } = k, roll = (o: THREE.Object3D, f: typeof n, p: V3, t: PartTiming) => { o.position.set(...p); k.put(o, t, f.g) }
  roll(app.proRange(stage, k.metal), w, [RANGE, 0, 0.012], { in: [0.819, 0.8195] }); roll(app.fridge(stage), w, [1.095, 0, 0.012], { in: [0.8155, 0.816] }); roll(app.dishwasher(stage), n, [SINK + 0.75, 0, 0.012], { in: [0.822, 0.8225] })
  roll(app.apronSink(stage), n, [SINK, TOP - 0.004, BASE_D + 0.062], { in: [0.744, 0.756], from: [0, 0.5, 0.5] }); roll(app.faucet(stage, k.metal), n, [SINK, TOP, 0.12], { in: [0.81, 0.822], from: [0, 0.35, 0] })
  k.put(app.potFiller(stage, k.metal), { in: [0.812, 0.824], from: [0, 0, 0.3] }, w.g).position.set(RANGE + 0.1, 1.36, 0.014)
}

// ---- lights ----------------------------------------------------------------------------------------

function lights(k: Kit) {
  const { stage, m, n, w, on } = k, proto = canLight(stage), ring = (proto.children[0] as THREE.Mesh).geometry, lens = (proto.children[1] as THREE.Mesh).geometry
  const cans = CANS.map(([x, z], i) => ({ p: [x, H - 0.0045, z] as V3, in: stagger(i, CANS.length, 0.822, 0.834, 0.5) }))
  stage.field(ring, m.plain({ color: '#f4f2ec', rough: 0.4 }), cans, { from: [0, -0.3, 0], castShadow: false }); { const shine = { power: 0, color: '#ffeedb' }; stage.field(lens, k.glow('#fff0dc', (p) => 0.15 + 13 * on(p)), cans, { from: [0, -0.3, 0], castShadow: false }).userData.can = shine; stage.tween((p) => { shine.power = 17 * on(p) }) }
  // opal globes on brass stems
  const opal = k.glow('#ffe9cf', (p) => 1.1 * on(p), '#f7f3ea'); opal.name = 'opal'; opal.roughness = 0.1
  PENDANTS.forEach((x, i) => {
    const y = 1.84, g = new THREE.Group(); g.position.set(x, 0, IZ)
    g.add(k.mesh(merge([at(cyl(0.06, 0.06, 0.02, 36, 'y', 0.004), 0, H - 0.01, 0), at(cyl(0.0055, 0.0055, H - y - 0.19, 12), 0, (H + y + 0.19) / 2, 0), at(lathe([[0, 0.2], [0.012, 0.2], [0.016, 0.16], [0.05, 0.15], [0.056, 0.146], [0.058, 0.112], [0.05, 0.11], [0, 0.11]], 40), 0, y, 0)]), k.metal))
    const b = k.mesh(new THREE.SphereGeometry(0.135, 48, 32), opal, [0, y, 0]); b.castShadow = false; g.add(b)
    k.put(g, { in: [0.818 + i * 0.004, 0.83 + i * 0.004], from: [0, 0.6, 0] })
  })
  // LED strips under the wall cabinets, and the pools of light they throw on tile and stone
  const strips: THREE.BufferGeometry[] = [], onTile: THREE.BufferGeometry[] = [], onStone: THREE.BufferGeometry[] = []
  for (const [f, x, len] of [[n, 0.4, 0.94], [w, 3.33, 1.5], [w, 1.62, RANGE - 0.6 - 1.65]] as [typeof n, number, number][]) {
    const c = x + len / 2, put = (g: THREE.BufferGeometry) => g.applyMatrix4(f.g.matrix)
    strips.push(put(at(box(len, 0.008, 0.014, { bevel: 0 }), c, 1.394, 0.28)))
    onTile.push(put(at(new THREE.PlaneGeometry(len + 0.1, 1.395 - TOP), c, (1.395 + TOP) / 2, 0.022))); onStone.push(put(at(new THREE.PlaneGeometry(len + 0.1, 0.56), c, TOP + 0.0015, 0.3, -Math.PI / 2)))
  }
  const s = k.mesh(merge(strips), k.glow('#ffe0ba', (p) => 9 * on(p))); s.castShadow = false; k.put(s, { in: [0.82, 0.83] })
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
  ;[IX - 0.8, IX + 0.02, IX + 0.83].forEach((x, i) => k.put(k.mesh(g, [k.oak, fabric, k.metal], [x, 0, 0.62 + [0.02, 0.05, 0][i]], [0, [0.05, -0.04, 0.16][i], 0]), { in: [0.846 + i * 0.006, 0.864 + i * 0.006], from: [0, 0, 1.6] }))
  k.put(k.mesh(box(2.6, 0.007, 0.8, { bevel: 0.002, uv: [1.3, 0.4] }), m.surface('runner', { turn: false }), [-0.45, 0.0035, -1.33]), { in: [0.846, 0.862], from: [0, 0.4, 0] })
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
  const { stage, m, n, w } = k, T = TOP, drop = (i: number): PartTiming => ({ in: [0.852 + i * 0.0035, 0.866 + i * 0.0035], from: [0, 0.22, 0] })
  const stoneware = m.plain({ color: '#e9e4d8', rough: 0.42 }), clay = m.surface('plaster', { color: '#cdb79a', scale: 0.4 }), white = m.plain({ color: '#f4f2ec', rough: 0.16, clearcoat: 0.6 }), walnut = m.surface('walnut'), page = m.plain({ color: '#e9e3d5', rough: 0.9 })
  // island: lemons, branches, two books
  const L: V3 = [IX + 0.22, T, IZ - 0.02]
  k.put(k.mesh(lathe(bowl(0.17, 0.066), 56, 0.7), stoneware, L), drop(1))
  const lem: [number, number, number, number, number][] = [[0.055, 0.03, 0.01, 0.3, 1.3], [-0.06, 0.03, 0.03, 1.4, 1.5], [0.0, 0.03, -0.065, 2.6, 1.2], [0.01, 0.032, 0.075, 4, 1.45], [-0.075, 0.045, -0.045, 5, 1.2], [0.085, 0.045, -0.05, 0.9, 1.6], [0.0, 0.078, 0.005, 2.1, 1.35], [0.058, 0.082, 0.05, 3.5, 1.2]]
  stage.field(at(lemon(), 0, -0.04, 0), m.plain({ color: '#e6b422', rough: 0.45 }), lem.map(([x, y, z, ry, rz]) => ({ p: [L[0] + x * 1.12, L[1] + y * 1.05 + 0.014, L[2] + z * 1.12] as V3, r: [0, ry, rz] as V3, s: 1.14 })), drop(1))
  const V: V3 = [IX - 0.55, T, IZ + 0.08]
  k.put(k.mesh(lathe([[0, 0], [0.055, 0], [0.085, 0.03], [0.1, 0.09], [0.088, 0.15], [0.05, 0.195], [0.036, 0.22], [0.042, 0.245], [0.036, 0.245], [0.03, 0.22], [0, 0.2]], 52, 0.8), clay, V), drop(0)); branches(k, [V[0], T + 0.2, V[2]], { n: 9, h: 0.5, spread: 0.36, leaf: '#8a9a72', seed: 5 }, drop(0))
  const B: V3 = [IX + 0.72, T, IZ + 0.18]
  k.put(k.mesh(merge(book(0.21, 0.028, 0.27)), m.surface('linen', { color: '#7c8574' }), B, [0, 0.35, 0]), drop(2)); k.put(k.mesh(merge(book(0.19, 0.022, 0.245)), m.surface('linen', { color: '#d9cbb2' }), [B[0], T + 0.028, B[2]], [0, 0.2, 0]), drop(3))
  k.put(k.mesh(merge([at(box(0.2, 0.022, 0.26, { bevel: 0 }), B[0] + 0.001, T + 0.014, B[2], 0, 0.35), at(box(0.182, 0.016, 0.236, { bevel: 0 }), B[0] + 0.001, T + 0.039, B[2], 0, 0.2)]), page), drop(3))

  // west counter: boards leaning on the tile, crock, oil, a pot on the range
  const board = (bw: number, bh: number, r: number) => extrude(roundRect(bw, bh, r, 6).map(([a, b]) => [a, b + bh / 2] as V2), 0.02, { bevel: 0.003, grain: 'y' })
  const lean = -0.17, xw = RANGE + 0.78
  k.put(k.mesh(merge([at(board(0.27, 0.41, 0.03), 0, 0, 0), at(box(0.035, 0.12, 0.02, { bevel: 0.004, grain: 'y' }), 0, 0.45, 0)]), walnut, [xw + 0.06, T + 0.002, 0.105], [lean, 0, 0]), drop(4), w.g); k.put(k.mesh(board(0.3, 0.3, 0.15), k.oak, [xw - 0.1, T + 0.002, 0.135], [lean, 0, 0]), drop(5), w.g)
  k.put(k.mesh(lathe([[0, 0], [0.052, 0], [0.06, 0.02], [0.06, 0.14], [0.056, 0.15], [0.05, 0.15], [0.05, 0.03], [0, 0.03]], 40), stoneware, [RANGE + 0.55, T, 0.17]), drop(5), w.g)
  k.put(k.mesh(merge([[0.02, 0.1, 0.12], [-0.025, -0.12, 0.05], [0.0, 0.03, -0.16], [0.025, 0.2, -0.05]].map(([x, rx, rz], i) => at(merge([at(cyl(0.005, 0.006, 0.26, 10), 0, 0.13, 0), at(softBox(0.045 + 0.01 * (i % 2), 0.075, 0.01, 0.005, 3, 'y'), 0, 0.285, 0)]), x, 0.04, 0, rx, i, rz))), k.oak, [RANGE + 0.55, T, 0.17]), drop(6), w.g)
  k.put(k.mesh(merge([at(lathe([[0, 0], [0.03, 0], [0.034, 0.02], [0.034, 0.13], [0.012, 0.18], [0.012, 0.23], [0, 0.23]], 28), 0, 0, 0), at(lathe([[0, 0], [0.026, 0], [0.03, 0.015], [0.03, 0.1], [0.012, 0.14], [0.012, 0.18], [0, 0.18]], 28), 0.09, 0, 0.04)]), m.plain({ color: '#4b4a26', rough: 0.08, clearcoat: 1 }), [RANGE - 0.58, T, 0.15]), drop(6), w.g)
  const pot = m.plain({ color: k.look.paint === '#f1efe8' ? '#e8e2d2' : '#5c7470', rough: 0.18, clearcoat: 0.9 })
  k.put(k.mesh(merge([lathe([[0, 0], [0.105, 0], [0.12, 0.012], [0.128, 0.11], [0.133, 0.115], [0.133, 0.122], [0.12, 0.135], [0.06, 0.155], [0.02, 0.158], [0, 0.158]], 52), ...[-1, 1].map((s) => at(tube([[0, 0, -0.045], [0.03, 0.004, -0.03], [0.035, 0.004, 0.03], [0, 0, 0.045]], 0.008), s * 0.123, 0.092, 0, 0, s > 0 ? 0 : Math.PI))]), pot, [RANGE + 0.29, TOP + 0.037, 0.21]), drop(7), w.g)
  k.put(k.mesh(at(lathe([[0, 0], [0.012, 0], [0.01, 0.008], [0.02, 0.016], [0.02, 0.026], [0, 0.03]], 24), RANGE + 0.29, TOP + 0.037 + 0.156, 0.21), k.metal), drop(7), w.g)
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
  // by the faucet: hand soap and a dish brush in its cup; a mug left on the island
  const S: V3 = [SINK + 0.2, T, 0.095]; k.put(k.mesh(lathe([[0.0002, 0], [0.03, 0], [0.034, 0.004], [0.034, 0.105], [0.028, 0.122], [0.014, 0.13], [0.014, 0.142], [0.0002, 0.142]], 32), m.plain({ color: '#6b3a17', rough: 0.09, clearcoat: 1 }), S), drop(6), n.g)
  k.put(k.mesh(merge([at(cyl(0.015, 0.015, 0.016, 20), S[0], T + 0.148, S[2]), pipe([[S[0], T + 0.15, S[2]], [S[0], T + 0.19, S[2]], [S[0] - 0.012, T + 0.19, S[2] + 0.04]], 0.0045, 0.008, 10)]), m.plain({ color: '#161514', rough: 0.4 })), drop(6), n.g); k.put(k.mesh(at(box(0.036, 0.05, 0.0004, { bevel: 0 }), S[0], T + 0.06, S[2] + 0.0345), page), drop(6), n.g)
  k.put(k.mesh(lathe([[0.0002, 0], [0.036, 0], [0.038, 0.004], [0.038, 0.085], [0.034, 0.085], [0.033, 0.01], [0.0002, 0.01]], 28), stoneware, [S[0] + 0.1, T, 0.1]), drop(6), n.g); k.put(k.mesh(at(merge([at(cyl(0.0055, 0.0065, 0.19, 10), 0, 0.105, 0), at(softBox(0.045, 0.02, 0.03, 0.008, 3), 0, 0.205, 0.008)]), S[0] + 0.1, T + 0.012, 0.1, 0.06, 0.6, -0.16), k.oak), drop(6), n.g)
  const C: V3 = [IX + 1.02, T, IZ - 0.13]; k.put(k.mesh(merge([lathe([[0.0002, 0], [0.03, 0], [0.038, 0.006], [0.0425, 0.03], [0.042, 0.082], [0.0385, 0.083], [0.038, 0.03], [0.0002, 0.012]], 40), tube([[0.04, 0.068, 0], [0.062, 0.07, 0], [0.071, 0.045, 0], [0.06, 0.02, 0], [0.039, 0.02, 0]], 0.0055, { radial: 9, seg: 24 })]), m.plain({ color: '#5f6b66', rough: 0.3, clearcoat: 0.4 }), C, [0, -0.7, 0]), drop(3)); k.put(k.mesh(at(new THREE.CircleGeometry(0.0384, 32), 0, 0.066, 0, -Math.PI / 2), m.plain({ color: '#2a1509', rough: 0.05 }), C), drop(3))

  // window sill herbs, floating oak shelves with everyday china
  for (const [x, i] of [[SINK - 0.52, 0], [SINK + 0.5, 1]] as V2[]) { const y = WIN[1] + 0.002; k.put(k.mesh(lathe([[0, 0], [0.036, 0], [0.047, 0.075], [0.05, 0.076], [0.05, 0.088], [0.044, 0.088], [0.042, 0.07], [0, 0.07]], 28), i === 1 ? clay : stoneware, [x, y, -0.015]), drop(6 + i), n.g); branches(k, [x - 3.1, y + 0.07, -2.615], { n: 7, h: 0.13, spread: 0.08, leaf: i === 1 ? '#6f8f4a' : '#7d9560', seed: 30 + i, len: 0.034 }, drop(6 + i)) }
  const sx = 3.56, shelf = (y: number, i: number) => k.put(k.mesh(box(0.66, 0.045, 0.25, { bevel: 0.002, grain: 'x', uv: [i, 0.3 * i] }), k.oak, [sx, y, 0.139]), { in: [0.816 + i * 0.004, 0.826 + i * 0.004], from: [0, 0, 0.5] }, n.g)
  shelf(1.5, 0); shelf(1.9, 1)
  const plates = (N: number, r: number) => Array.from({ length: N }, (_, i) => at(lathe([[0, 0], [r * 0.6, 0], [r, 0.014], [r, 0.017], [r * 0.58, 0.005], [0, 0.005]], 40), 0, i * 0.009, 0)), cups = (N: number) => Array.from({ length: N }, (_, i) => at(lathe([[0, 0], [0.024, 0], [0.038, 0.03], [0.041, 0.075], [0.038, 0.075], [0.034, 0.03], [0, 0.008]], 28), (i % 3) * 0.092, 0, Math.floor(i / 3) * -0.09))
  k.put(k.mesh(merge([...plates(7, 0.125).map((g) => at(g, -0.17, 1.523, 0.14)), ...Array.from({ length: 4 }, (_, i) => at(lathe(bowl(0.075, 0.05, 0.004), 36, 0.7), 0.05, 1.523 + i * 0.017, 0.14)), ...cups(3).map((g) => at(g, 0.17, 1.523, 0.1)), ...plates(4, 0.095).map((g) => at(g, 0.2, 1.923, 0.14))]), white, [sx, 0, 0]), drop(3), n.g)
  k.put(k.mesh(at(lathe([[0, 0], [0.05, 0], [0.07, 0.05], [0.058, 0.13], [0.045, 0.16], [0.052, 0.19], [0.047, 0.19], [0.04, 0.16], [0, 0.14]], 40, 0.8), -0.18, 1.923, 0.13), clay, [sx, 0, 0]), drop(4), n.g); branches(k, [sx - 3.28, 2.08, -2.47], { n: 6, h: 0.2, spread: 0.2, leaf: '#8a9a72', seed: 9, len: 0.045 }, drop(4))
  k.put(k.mesh(merge(Array.from({ length: 4 }, (_, i) => at(cyl(0.034, 0.029, 0.11, 24), (i % 2) * 0.08, 1.923 + 0.056, Math.floor(i / 2) * -0.08))), m.glass({ opacity: 0.22 }), [sx - 0.03, 0, 0.18]), drop(5), n.g)
}

// ---- dining room beyond ----------------------------------------------------------------------------

function dining(k: Kit) {
  const { m } = k, z = 4.45, t = (i: number): PartTiming => ({ in: [0.842 + i * 0.004, 0.858 + i * 0.004], from: [0, 0, 0.9] }), g = seat(0.47, 0.83, false), fabric = m.surface('linen', { color: '#d8cdb9', scale: 1.4 })
  k.put(k.mesh(merge([at(box(2.0, 0.045, 0.98, { bevel: 0.006 }), 0, 0.735, 0), ...[-0.62, 0.62].flatMap((x) => [at(box(0.13, 0.62, 0.13, { bevel: 0.008, grain: 'y' }), x, 0.38, 0), at(box(0.13, 0.07, 0.78, { bevel: 0.01, grain: 'z' }), x, 0.035, 0), at(box(0.13, 0.06, 0.74, { bevel: 0.01, grain: 'z' }), x, 0.682, 0)]), at(box(1.24, 0.09, 0.05, { bevel: 0.005 }), 0, 0.3, 0)]), k.oak, [0, 0, z]), t(0))
  ;[[-0.5, z - 0.62, Math.PI], [0.5, z - 0.64, Math.PI], [-0.5, z + 0.62, 0], [0.5, z + 0.62, 0], [1.22, z, Math.PI / 2], [-1.22, z, -Math.PI / 2]].forEach(([x, zz, ry], i) => k.put(k.mesh(g, [k.oak, fabric, k.metal], [x, 0, zz], [0, ry, 0]), t(i + 1)))
  // linear brass chandelier with opal shades
  const opal = k.glow('#ffe9cf', (p) => 1.6 * k.on(p), '#f7f3ea'), y = 1.72, c = new THREE.Group(); c.position.set(0, 0, z); opal.name = 'opal'; opal.roughness = 0.1
  c.add(k.mesh(merge([at(cyl(0.065, 0.065, 0.02, 32, 'y', 0.004), 0, H - 0.01, 0), at(cyl(0.006, 0.006, H - y - 0.02, 12), 0, (H + y) / 2, 0), at(cyl(0.009, 0.009, 1.1, 14, 'x', 0.002), 0, y, 0), ...[-0.5, -0.17, 0.17, 0.5].map((x) => at(cyl(0.02, 0.024, 0.05, 20), x, y - 0.02, 0))]), k.metal))
  const globes = k.mesh(merge([-0.5, -0.17, 0.17, 0.5].map((x) => at(new THREE.SphereGeometry(0.062, 28, 20), x, y - 0.09, 0))), opal); globes.castShadow = false; c.add(globes)
  k.put(c, { in: [0.822, 0.832], from: [0, 0.6, 0] })
  // drapes, canvas, centrepiece
  const drape = (x0: number, w0: number) => { const n = 70, rings = [2.42, 1.2, 0.02].map((yy, j) => Array.from({ length: n + 1 }, (_, i) => [x0 + (w0 * i) / n, yy, 6.18 + (0.035 + 0.008 * j) * Math.sin((i / n) * 6.283 * 6 + j * 0.25)] as V3)); return loft(rings, { crease: 2, grain: 'y' }) }
  k.put(k.mesh(merge([drape(-1.75, 0.55), drape(1.2, 0.55)]), m.surface('linen', { color: '#f6f2e8', side: THREE.DoubleSide, scale: 1.6 })), { in: [0.842, 0.856], from: [0, 0.3, 0] }); k.put(k.mesh(at(cyl(0.011, 0.011, 3.7, 14, 'x', 0.002), 0, 2.44, 6.18), k.metal), { in: [0.838, 0.85], from: [0, 0.3, 0] })
  k.put(k.mesh(box(1.2, 0.9, 0.035, { bevel: 0.002, grain: 'x', uv: [0.6, 0.45] }), m.surface('canvasArt'), [-3.075, 1.55, z], [0, Math.PI / 2, 0]), { in: [0.846, 0.86], from: [0.5, 0, 0] })
  k.put(k.mesh(lathe(bowl(0.17, 0.1), 48, 0.7), m.plain({ color: '#e9e4d8', rough: 0.42 }), [0.1, 0.758, z]), t(4))
}

// ---- jobsite dressing ------------------------------------------------------------------------------

/** The jobsite kit is built from many small parts; fold a prop into one mesh with a material group each. */
function collapse(k: Kit, o: THREE.Object3D): THREE.Object3D {
  const by = new Map<THREE.Material, THREE.BufferGeometry[]>(), fields: THREE.InstancedMesh[] = []; o.updateMatrixWorld(true)
  o.traverse((c) => { const x = c as THREE.Mesh; if (!x.isMesh) return; if ((x as THREE.InstancedMesh).isInstancedMesh) { fields.push(x as THREE.InstancedMesh); return } const q = x.material as THREE.Material; by.set(q, [...(by.get(q) ?? []), x.geometry.clone().applyMatrix4(x.matrixWorld)]) })
  if (!by.size) return o
  const m = k.mesh(groups([...by.values()].map((l) => merge(l))), [...by.keys()]); fields.forEach((f) => m.add(f)); return m
}

function jobsite(k: Kit) {
  const { stage } = k, put = (raw: THREE.Object3D, p: V3, r: number, a: number, b: number) => { const o = collapse(k, raw); o.position.set(...p); o.rotation.y = r; stage.show(stage.add(o), a, b) }
  // clear of the temporary wall while that stands
  for (const [y, x, z, a, b] of [[0, -2.4, 0.7, 0.343, 0.4085], [0, -2.3, 0.1, 0.4085, 0.449], [0, -2.4, 0.7, 0.466, UNDER.scraped], [-0.02, -2.4, 0.7, UNDER.scraped, 0.64]]) put(job.workLight(stage), [x, y, z], 1.15, a, b)
  put(job.toolBag(stage), [1.75, 0, -1.95], 0.4, 0.325, 0.579)
  // rough-in: pipe and cable on hand, board stacked before it goes up
  put(job.ladder(stage), [-2.15, 0, 0.0], 0.9, 0.449, 0.533); put(job.sawhorses(stage), [-0.9, 0, 1.75], 0.12, 0.46, 0.606); put(job.drill(stage), [-0.5, 0.798, 1.6], 0.7, 0.465, 0.58); put(job.shopVac(stage), [-2.2, 0, 1.3], 2.2, 0.449, 0.6)
  put(fit.pipeCoil(stage, '#c23a2c', 0.24), [-0.3, 0, -1.1], 0.4, F(58), UNDER.sheet[0]); put(fit.pipeCoil(stage, '#2a63b5', 0.24), [0.3, 0, -1.2], 2, F(58), UNDER.sheet[0])
  const lengths = stage.add(k.mesh(merge([0, 1, 2, 3].map((i) => at(cyl(0.024, 0.024, 2.2, 20, 'x'), 0, i < 3 ? 0.025 : 0.067, i < 3 ? i * 0.052 : 0.026))), k.m.plain({ color: '#ebe8df', rough: 0.36 }), [-0.95, 0, -1.2])); lengths.rotation.y = 0.12; stage.show(lengths, F(57), F(58))
  put(fit.offcuts(stage, 2.2, 0.6, { n: 9, wood: k.m.surface('pine'), dust: '#d9c199' }), [-0.5, 0.002, -1.35], 0, F(58), F(64))
  for (const [i, n] of [14, 9, 4].entries()) put(job.drywallStack(stage, n), [0.2, 0, -0.35], 0.06, [F(64), 0.531, 0.542][i], [0.531, 0.542, 0.553][i])
  put(fit.offcuts(stage, 4.6, 2.4, { n: 14, wood: k.m.surface('drywall', { color: '#d8d4ca' }), dust: '#ece9e1', seed: 8 }), [-0.6, 0.002, -1.1], 0, 0.534, 0.59); put(demo.dust(stage, 5.4, 3.4, { seed: 9, cover: -0.02, h: 0.002, color: '#e2ded5' }), [-0.4, -0.0029, -0.9], 0, 0.571, 0.59)
  put(job.bucket(stage, '#e8e6df', { mud: '#e9e6de' }), [-1.5, 0, -0.5], 0, 0.558, 0.588); put(job.bucket(stage, '#d8622a'), [-1.95, 0, -0.2], 1, 0.558, 0.588); put(job.ladder(stage, 1.2), [-0.6, 0, -1.75], 1.4, 0.556, UNDER.scraped)
  // paint: everything masked, cloths down
  const wall = k.look.wall; put(fit.dropCloth(stage, 4.2, 1.7, 2), [-0.9, 0, -1.72], 0.02, 0.5795, UNDER.scraped); put(fit.dropCloth(stage, 1.8, 3.2, 5), [-2.15, 0.004, 0.45], 0.03, 0.5795, UNDER.scraped)
  put(fit.paintCan(stage, '#f4f2ec', 0.14, 0.36), [0.75, 0.01, -1.5], 0.4, 0.5795, 0.592); put(fit.paintCan(stage, wall, 0.14, 0.36), [0.75, 0.01, -1.5], 0.4, 0.592, UNDER.scraped); put(fit.rollerTray(stage, wall), [0.1, 0.012, -1.15], -0.6, 0.5795, UNDER.scraped)
  for (const [q, a] of [[WIN, 0.03], [DOOR, 0.03]] as [Opening, number][]) { const film = demo.polyWall(stage, q[2] - q[0] + 2 * a, q[3] - q[1] + a, q[0]); film.scale.z = 0.25; film.position.set(q[0] - a, q[1], 0.012); k.n.g.add(film); stage.show(film, 0.579, UNDER.scraped) }
  // floor: boxes of oak, saw in the next room
  for (const [i, h] of [4, 2].entries()) put(fit.carton(stage, 1.95, 0.09 * h, 0.24), [-2.0, -0.02, 2.0], 1.5, [UNDER.felt[1], 0.646][i], [0.646, 0.658][i]); for (const [y, a, b] of [[-0.02, UNDER.felt[1], 0.67], [0, 0.67, 0.745]]) put(fit.miterSaw(stage), [-1.9, y, 4.9], 0.5, a, b); for (const [q, x, zz, r] of [[80, 0.75, -2.12, 0.5], [81, 0.2, -1.1, 0.9], [82, 0.5, 0.2, 0.7], [83, -0.4, 0.0, 0.9]]) put(fit.nailer(stage), [x, 0.002, zz], r, F(q), F(q === 83 ? 85 : q + 1))
  put(fit.offcuts(stage, 3, 2, { n: 10, wood: k.m.surface('oakPlank'), seed: 5 }), [-1.4, 0.001, 4.4], 0, 0.63, 0.676)
  // walkways papered until the last day
  for (const [x, z, w, d] of [[0.1, 1.45, 5.4, 1.15], [2.1, -0.6, 1.4, 2.9], [-1.95, -0.55, 0.9, 2.7], [-0.05, -1.32, 2.8, 1.2]]) { const g = job.floorPaper(stage, w, d); put(g, [x, 0.001, z], 0, 0.676, 0.834) }
  // cabinets: laser line at the bottom of the wall cabinets, ledger under them, boxes clamped to each other
  const line = fit.laser(stage, [[[-3.09, 1.4, 2.5], [-3.09, 1.4, -2.59]], [[-3.09, 1.4, -2.585], [3.09, 1.4, -2.585]]]); stage.group.add(line); stage.show(line, 0.675, 0.704); put(fit.tripod(stage, 1.34), [1.45, 0, -1.55], -2.3, 0.675, 0.704)
  const ledger = (g: THREE.Object3D, x0: number, x1: number) => { const o = k.mesh(at(box(x1 - x0, 0.06, 0.019, { bevel: 0 }), (x0 + x1) / 2, 1.369, 0.01), k.m.surface('pine')); g.add(o); stage.show(o, 0.68, 0.7465) }; ledger(k.w.g, 3.3, 4.86); ledger(k.w.g, 1.62, RANGE - 0.62); ledger(k.n.g, 0.36, 1.36)
  for (const [g, x, y, z, a, b] of [[k.w.g, 4.07, 1.52, 0.35, 0.69, 0.71], [k.w.g, 4.07, 2.45, 0.35, 0.69, 0.71], [k.w.g, 3.78, 0.8, BASE_D + 0.01, 0.709, 0.7265], [k.n.g, 1.25, 0.8, BASE_D + 0.01, 0.717, 0.734], [k.n.g, SINK + 0.45, 0.3, BASE_D + 0.01, 0.722, 0.734]] as [THREE.Object3D, number, number, number, number, number][]) { const c = fit.clamp(stage, 0.09); c.position.set(x, y, z + 0.07); g.add(c); stage.show(c, a, b) }
  for (const [x, z, w, h, d, r, a, b] of [[0.35, -0.75, 0.95, 0.92, 0.66, 0.1, 0.676, 0.7225], [-0.75, -0.6, 0.8, 0.92, 0.66, -0.15, 0.676, 0.7055], [-0.7, -0.6, 0.76, 0.42, 0.36, 0.2, 0.676, 0.6925]]) put(fit.carton(stage, w, h, d), [x, h === 0.42 ? 0.925 : 0.004, z], r, a, b)
  put(fit.level(stage, 1.2), [-2.72, TOP - STONE + 0.001, -1.25], 1.56, 0.731, 0.747); put(job.drill(stage), [-1.95, 0.004, -0.2], 0.7, 0.73, 0.747); put(job.toolBag(stage), [1.75, 0.006, -1.85], 0.4, 0.676, 0.757)
  // tile day: mortar, sponge water, tile boxes and brown paper on the new stone
  const cover = stage.add(k.mesh(box(2.4, 0.0012, 1.02, { bevel: 0 }), k.m.surface('kraft'), [IX, TOP + 0.001, IZ])); stage.show(cover, 0.7755, 0.813)
  put(fit.carton(stage, 0.34, 0.13, 0.24, { open: true }), [-0.5, TOP + 0.002, -0.1], 0.3, 0.7755, 0.797); for (const [i, y] of [0, 0.13].entries()) put(fit.carton(stage, 0.34, 0.13, 0.24), [0.05 + 0.02 * i, TOP + 0.002 + y, -0.05], 0.1 - 0.2 * i, 0.7755, [0.795, 0.787][i])
  put(job.bucket(stage, '#e8e6df', { mud: '#cfcbc1' }), [0.95, 0.006, -1.3], 0, 0.7755, 0.7985); put(job.bucket(stage, '#d8622a'), [1.25, 0.006, -1.05], 1, 0.7985, 0.812); put(fit.caulkGun(stage), [-0.7, TOP + 0.003, 0.05], 0.8, 0.799, 0.813); put(job.drill(stage), [0.35, TOP + 0.003, -0.15], 2.2, 0.799, 0.826)
  put(fit.wetSaw(stage, k.m.surface('zellige')), [1.9, 0, 3.6], 0.5, 0.7755, 0.799)
}
