import * as THREE from 'three'
import { at, box, cyl, extrude, lathe, merge, metricUV, molding, pipe, plane, rng, softBox, tube, type V3 } from '../kit/geo'
import { seg, smooth, stagger, type FieldItem, type PartTiming, type Stage } from '../engine/stage'
import type { LitMaterial, MaterialSet } from '../engine/materials'
import type { Lamp, SceneDef, SceneInstance } from '../engine/types'
import { batts, canLight, casing, ceilingSkin, crownRun, doorSlab, drywallSheets, floorSkin, jamb, panel, plate, PROFILES, sheathing, skin, studs, trimRun, wallFrame, windowUnit, type Opening, type Room6 } from '../kit/envelope'
import { blueprint } from '../kit/blueprint'
import * as job from '../kit/jobsite'
import { barPull, cabinet, groups, hoodBand, loft, RAISED, rect, roundRect, SHAKER, SLAB, slab, sweptHood, waterfall, type CabinetOptions, type DoorStyle, type Row, type V2 } from '../kit/cabinetry'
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

type Win = [number, number]
interface Look { paint: string; low: string; island: 'oak' | string; metal: { color: string; rough: number }; tile: 'zellige' | 'subway' | 'stack'; tileColor: string; grout: string; vein: string; gold: string; vein2: number; hood: 'plaster' | 'paint'; seat: string; wood: string; wall: string }
const BRASS = { color: '#d3a45c', rough: 0.95 }
const LOOKS: Record<string, Look> = {
  warm: { paint: '#f2efe8', low: '#f2efe8', island: 'oak', metal: BRASS, tile: 'zellige', tileColor: '#ffffff', grout: '#c4b9a5', vein: '#857c71', gold: '#b48a55', vein2: 1, hood: 'plaster', seat: '#e7dfd0', wood: '#e9d3b6', wall: '#efece4' },
  classic: { paint: '#f3f2ee', low: '#f3f2ee', island: '#f3f2ee', metal: { color: '#c9c7c1', rough: 0.8 }, tile: 'subway', tileColor: '#ffffff', grout: '#c9c8c4', vein: '#8d8f92', gold: '#8d8f92', vein2: 0, hood: 'paint', seat: '#b9bfc2', wood: '#d9c3a6', wall: '#dfe2e0' },
  navy: { paint: '#f1efe8', low: '#293b57', island: '#293b57', metal: { color: '#d8a552', rough: 0.85 }, tile: 'stack', tileColor: '#ffffff', grout: '#d9d5cb', vein: '#83878d', gold: '#9d8a6b', vein2: 0.4, hood: 'paint', seat: '#b98f63', wood: '#ffffff', wall: '#ece9e1' },
}

export const kitchen: SceneDef = {
  id: 'kitchen',
  room: LIGHT_BOX,
  build({ mats, stage, style }): SceneInstance {
    const k = new Kit(stage, mats, LOOKS[style ?? 'warm'] ?? LOOKS.warm)
    envelope(k); before(k); roughIn(k); cabinets(k); stoneAndTile(k); machines(k); lights(k); furniture(k); stillLife(k); dining(k); jobsite(k); backyard(k)
    blueprint(stage, {
      window: [0.145, 0.3], thickness: 0.009, color: '#7cc0ff',
      volumes: [[ISLAND.x0, 0, ISLAND.z0, ISLAND.x1, TOP, ISLAND.z1], [-3.09, 0, -2.59, 0.84, TOP, -1.96], [-3.09, 0, -1.96, -2.46, TOP, 1.14], [-3.09, 1.4, -2.59, -2.74, 2.62, 1.14], [-2.74, 1.4, -2.59, -1.74, 2.62, -2.24], [-3.09, 1.68, IZ - 0.6, -2.55, 2.62, IZ + 0.6]],
      dims: [{ a: [ISLAND.x0, 0.012, 0.68], b: [ISLAND.x1, 0.012, 0.68], text: '' }, { a: [1.52, 0.012, ISLAND.z1], b: [1.52, 0.012, ISLAND.z0], text: '' }, { a: [-0.35, 0.012, -1.96], b: [-0.35, 0.012, ISLAND.z0], text: '' }, { a: [-2.46, 0.012, -0.95], b: [ISLAND.x0, 0.012, -0.95], text: '' }],
    })
    dimension(k, "8'-6\"", [IX, 1.06, 0.45], 0); dimension(k, "3'-7\"", [1.3, 0.5, IZ + 0.1], 1); dimension(k, "4'-3\"", [-0.35, 0.16, -1.32], 2); dimension(k, "3'-9\"", [-1.9, 0.16, -0.95], 3)
    blueprint(stage, { window: [0.2, 0.3], thickness: 0.011, color: '#ff9d6e', volumes: [[-3.08, 0.01, PART_Z - 0.012, 3.08, H - 0.01, PART_Z - 0.012]] })
    return {
      camera: [
        { p: 0, pos: [2.95, 1.52, 0.74], look: [-1.1, 1.1, -1.12], fov: 57, blur: 0.05, exposure: 2.5 },
        { p: 0.13, pos: [2.6, 1.52, 0.64], look: [-1.3, 1.1, -1.12], fov: 56 },
        { p: 0.2, pos: [2.8, 2.45, 0.86], look: [-0.45, 0.4, -0.9], fov: 60, exposure: 2.3 },
        { p: 0.285, pos: [2.35, 2.52, 0.82], look: [-0.65, 0.45, -0.85], fov: 60 },
        { p: 0.345, pos: [1.35, 1.75, 0.5], look: [-2.3, 1.4, -1.5], fov: 55, exposure: 2.3 },
        { p: 0.372, pos: [2.42, 1.7, -1.05], look: [-1.95, 1.25, 0.25], fov: 57 },
        { p: 0.41, pos: [2.55, 1.7, -1.2], look: [-1.2, 1.15, 1.5], fov: 58 },
        { p: 0.5, pos: [2.85, 1.65, 2.1], look: [-1.3, 1.25, -1.2], fov: 56, exposure: 2.4 },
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
        { p: [0.03, 0.12], at: [-0.35, 2.6, -0.7], text: 'Fluorescent box' }, { p: [0.03, 0.12], at: [-1.6, 2.4, -2.23], text: 'Boxed-in soffit' }, { p: [0.19, 0.28], at: [-1.9, 1.7, PART_Z], text: 'Wall comes out' },
        { p: [0.47, 0.52], at: [-3.1, 1.1, -0.75], text: 'New wiring' }, { p: [0.785, 0.815], at: [ISLAND.x1, 0.55, IZ], text: 'Waterfall quartz' }, { p: [0.955, 1], at: [-2.76, 2.45, -1.4], text: 'Cabinets to ceiling' },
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

/** Dimension text standing at its line, turned to face the design camera. */
function dimension(k: Kit, text: string, p: V3, i: number) {
  const c = document.createElement('canvas'), x = c.getContext('2d')!; c.width = 512; c.height = 160
  x.fillStyle = '#0d2238'; x.beginPath(); x.roundRect(6, 6, 500, 148, 26); x.fill(); x.strokeStyle = '#8cc8ff'; x.lineWidth = 5; x.stroke()
  x.font = '600 104px Archivo Variable, Archivo, Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#eaf5ff'; x.fillText(text, 256, 86)
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4
  const m = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, depthTest: false }), o = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.194), m)
  o.position.set(...p); o.up.set(0, 1, 0); o.lookAt(2.6, 2.5, 0.84); o.renderOrder = 6; o.userData.overlay = true; k.stage.group.add(o)
  k.stage.tween((q) => { const a = smooth(seg(q, 0.205 + i * 0.008, 0.222 + i * 0.008)) * (1 - seg(q, 0.283, 0.3)); o.visible = a > 0.01; m.opacity = a; m.color.setScalar(0.85) })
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
  /** Carry a piece out of the house: clear of its place, across the room, through the patio opening (or past the camera, east). */
  haul(o: THREE.Object3D, f: { g: THREE.Object3D } | null, [a, b]: Win, dy = 0.1, by: 'door' | 'east' = 'door', turn = 0) {
    const parent = f?.g ?? this.stage.group, toRoom = f ? f.g.matrix.clone() : new THREE.Matrix4(), inv = toRoom.clone().invert(), S = o.position.clone(), rot = o.rotation.y
    if (o.parent !== parent) parent.add(o)
    const s = S.clone().applyMatrix4(toRoom), out = new THREE.Vector3(0, 0.04, f ? 0.75 : 0.1).transformDirection(toRoom).multiplyScalar(f ? 0.75 : 0.1), v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
    const far = s.x < -1.2, way = by === 'door' ? [...(far ? [v(0.2, s.y + dy, -0.55)] : []), v(1.62, s.y + dy, -1.75), v(1.62, s.y + dy, -3.6), v(1.62, -3.6, -6.2)] : [v(5.5, s.y + dy, s.z + out.z)]
    const path = new THREE.CatmullRomCurve3([s, s.clone().add(out).setY(s.y + dy * 0.4), ...way], false, 'centripetal')
    this.stage.tween((p) => { const t = seg(p, a, b); o.visible = t < 1; if (t >= 1) return; const e = t * t * (3 - 2 * t); o.position.copy(t ? path.getPointAt(e).applyMatrix4(inv) : S); o.rotation.y = rot + turn * smooth(Math.min(1, e * 1.6)) })
    return o
  }
  /** An emissive material that follows the light switch */
  glow(color: string, on: (p: number) => number, base = '#ffffff') { const g = this.m.copy(this.m.plain({ color: base, emissive: color, rough: 0.35 })); this.stage.tween((p) => { g.emissiveIntensity = on(p) }); return g }
  readonly on = (p: number) => smooth(seg(p, 0.835, 0.875))
  lamps = (p: number): Lamp[] => {
    const f = 1 - seg(p, 0.29, 0.31), work = seg(p, 0.33, 0.345) * (1 - seg(p, 0.815, 0.835)), n = this.on(p), warm = '#fff4e6', w = '#ffe6c6'
    return [
      { pos: [-0.35, 2.55, -0.7], target: [-0.35, 0, -0.7], intensity: 17 * f, color: '#f1f3e0', angle: 1.35, penumbra: 1, shadow: true },
      { pos: [2.55, 2.35, -0.35], target: [-1.4, 0.8, -0.3], intensity: 27 * work, color: '#ffe9cc', angle: 1.1, shadow: true, distance: 12 },
      { pos: [IX, 2.68, IZ], target: [IX, 0, IZ], intensity: 15 * n, color: warm, angle: 1.2, penumbra: 1, shadow: true },
      { pos: [-1.75, 2.68, -1.3], target: [-2.5, 0.9, -1.5], intensity: 9 * n, color: warm, angle: 1.05, penumbra: 1, shadow: true },
      { pos: [1.4, 2.68, 1.5], target: [0.7, 0, 0.9], intensity: 9 * n, color: warm, angle: 1.05, penumbra: 1, shadow: true },
      { pos: [-2.78, 1.62, IZ], target: [-2.8, 0.9, IZ], intensity: 1.6 * n, color: w, angle: 1.2, penumbra: 1, distance: 2.5 },
      { pos: [-1.75, 2.68, 1.4], target: [-2.6, 1.0, 1.3], intensity: 8 * n, color: warm, angle: 1.0, penumbra: 1 },
      { pos: [0, 2.0, 4.4], target: [0, 0.6, 4.4], intensity: 11 * n, color: warm, angle: 1.3, penumbra: 1 },
      { pos: [-0.35, 2.55, 3.6], target: [-0.35, 0, 4], intensity: 7 * seg(p, 0.36, 0.4) * (1 - n), color: '#ffe9cc', angle: 1.2, penumbra: 1 },
    ].filter((l) => l.intensity > 0) as Lamp[]
  }
}

// ---- shell -----------------------------------------------------------------------------------------

function envelope(k: Kit) {
  const { stage, m, n, w, s, trim } = k, all: Room6 = [R[0], 0, R[2], R[3], H, DIN[5]]
  const old = m.surface('drywall', { color: '#d5c8a4' }), oldCeil = m.surface('drywall', { color: '#d9d3c1' }), osb = m.surface('osb'), ceil = m.surface('drywall', { color: '#f4f2ec' })
  stage.add(floorSkin(stage, all, m.surface('subfloor'), -0.021))
  stage.add(ceilingSkin(stage, all, oldCeil)); stage.wipe(ceilingSkin(stage, all, ceil, -0.002), { dir: [1, 0, 0.25], range: [-3.6, 4.8], in: [0.575, 0.612] })

  // North and west walls: old paint, then framing, new drywall and paint
  for (const [f, ops, back] of [[n, [WIN, DOOR], osb], [w, [], m.surface('drywall', { color: '#a7a196' })]] as [typeof n, Opening[], LitMaterial][]) {
    sheathing(stage, f, back, ops)
    stage.wipe(skin(stage, panel(f.w, f.h, ops, 0.001), old), { dir: [0, 1, 0], range: [-0.1, H], out: [0.375, 0.42], rough: 0.12 }, f.g)
    stage.show(studs(stage, f, { openings: ops }), 0.37, 0.64)
    if (f === n) batts(stage, f, { openings: ops, in: [0.505, 0.53], coveredAt: 0.623 })
    drywallSheets(stage, f, { openings: ops, in: [0.53, 0.565], coveredAt: 0.623 })
    stage.wipe(skin(stage, panel(f.w, f.h, ops, 0.002), k.wall), { dir: f === n ? [1, 0.3, 0] : [0, 0.3, 1], range: [-3.2, 3.8], in: [0.582, 0.622] }, f.g)
  }
  // Boards everywhere, laid from the north wall toward the dining room
  const r = rng(11), items: FieldItem[] = [], bw = 0.19, rows = Math.ceil((DIN[5] - R[2]) / bw)
  for (let j = 0; j < rows; j++) for (let x = R[0] - r() * 1.4, i = 0; x < R[3]; i++) {
    const L = 1.3 + r() * 0.9, a = Math.max(x, R[0]), b = Math.min(x + L, R[3]); x += L; if (b - a < 0.05) continue
    const t = 0.622 + 0.05 * ((j + i * 0.6) / rows)
    items.push({ p: [(a + b) / 2, -0.0095, R[2] + (j + 0.5) * bw], s: [(b - a - 0.0012) / 2, 1, 1], uv: [r() * 2.4, 0.1 + 0.2 * Math.floor(r() * 5)], in: [t, t + 0.012], color: ['#ffffff', '#f3e9da', '#eadcc6', '#fbf5ec', '#efe2cf'][Math.floor(r() * 5)] })
  }
  stage.field(box(2, 0.019, bw - 0.001, { bevel: 0.0011, grain: 'x' }), m.surface('oakPlank', { rough: 0.82 }), items, { from: [0, 0.35, 0.5] })

  // South wall with the cased opening, dining room, and the plain east wall behind the camera
  const d = { n: wallFrame(stage, DIN, 'n'), s: wallFrame(stage, DIN, 's'), w: wallFrame(stage, DIN, 'w'), e: wallFrame(stage, DIN, 'e') }, e = wallFrame(stage, R, 'e'), repaint: LitMaterial[] = []
  for (const [f, ops] of [[s, [ARCH_S]], [d.n, [ARCH_D]], [d.s, [DWIN]], [d.w, []], [d.e, []], [e, []]] as [typeof n, Opening[]][]) {
    const face = skin(stage, panel(f.w, f.h, ops), k.wall); f.g.add(face); repaint.push(face.material as LitMaterial)
    if (f === e || f === d.e) sheathing(stage, f, osb, ops)
    if (f === e || f === d.e) continue
    f.g.add(k.mesh(merge([trimRun(f.w, PROFILES.base, 0, ops, 0.09), ...ops.map((o) => casing(o, 0.09, 0.02)), at(crown(f.w), 0, H, 0)]), trim))
  }
  const c0 = new THREE.Color('#d5c8a4'), c1 = new THREE.Color(k.look.wall); stage.tween((p) => repaint.forEach((q) => q.color.lerpColors(c0, c1, smooth(seg(p, 0.585, 0.615)))))
  s.g.add(k.mesh(jamb(ARCH_S, 0.12), trim)); d.s.g.add(k.mesh(jamb(DWIN), trim), windowUnit(stage, DWIN, { cols: 4 }))

  // Trim on the two rebuilt walls
  const tIn: Win = [0.672, 0.69]
  k.put(k.mesh(merge([casing(WIN, 0.075), jamb(WIN), casing(DOOR, 0.085), jamb(DOOR)]), trim), { in: tIn, from: [0, 0, 0.4] }, n.g)
  k.put(k.mesh(merge([at(trimRun(0.21, PROFILES.base, 0), 3.93, 0, 0), at(trimRun(0.16, PROFILES.base, 0), 6.04, 0, 0)]), trim), { in: [0.74, 0.752], from: [0, 0.2, 0.3] }, n.g)
  n.g.add(windowUnit(stage, WIN))
  k.put(k.mesh(plate(), trim, [1.0, 1.16, 0.013]), { in: [0.83, 0.84], from: [0, 0, 0.2] }, n.g)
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
  const o = new THREE.Group(); o.add(k.mesh(merge(al), m.plain({ color: '#6d5c47', rough: 0.45, metal: 0.4 })), k.mesh(merge(gl), k.glass)); k.put(o, { out: [0.298, 0.312], to: [0, -0.6, -2.6], toRot: [-0.5, 0, 0] }, n.g)
  k.put(k.mesh(merge([casing(DOOR, 0.057, 0.014), casing(WIN, 0.057, 0.014)]), m.plain({ color: '#d8cfb8', rough: 0.45 })), { out: [0.36, 0.38], to: [0, -0.4, 0.7] }, n.g)
  const vinyl = m.plain({ color: '#cdc2a4', rough: 0.6, side: THREE.DoubleSide })
  k.stage.field(plane(0.089, 1.95, 'z'), vinyl, Array.from({ length: 19 }, (_, i) => ({ p: [x0 + 0.06 + i * (i < 13 ? 0.028 : 0.05) + (i >= 13 ? -0.286 + 0.0 : 0), 1.03, 0.07] as V3, r: [0, 1.32 - (i % 3) * 0.05, 0] as V3 })), { out: [0.286, 0.3], to: [-0.3, -0.5, 0.9] }, n.g)
  k.put(k.mesh(box(x1 - x0 + 0.16, 0.09, 0.1, { bevel: 0.004 }), m.plain({ color: '#cdc2a4', rough: 0.6 }), [(x0 + x1) / 2, 2.09, 0.055]), { out: [0.288, 0.302], to: [0, -0.6, 0.9] }, n.g)
}

// ---- before and demolition -------------------------------------------------------------------------

function before(k: Kit) {
  const { stage, m, n, w } = k, oak = m.surface('oakBuilder', { clearcoat: 0.45, clearcoatRoughness: 0.28, rough: 0.85 }), counter = m.surface('graniteOld', { scale: 0.6, rough: 1.3 }), hinge = m.plain({ color: '#8a6a35', rough: 0.35, metal: 1 })
  const doorRow: Row[] = [{ h: 0.15, kind: 'drawer' }, {}], pair: Row[] = [{ h: 0.15, n: 2, kind: 'drawer', pull: 'none' }, { n: 2 }]
  const knobs: { f: typeof n; items: FieldItem[] }[] = [{ f: n, items: [] }, { f: w, items: [] }]
  const cab = (f: typeof n, x: number, o: Omit<CabinetOptions, 'style'>, out: Win, dy: number) => {
    const c = cabinet({ ...o, style: RAISED }); k.haul(k.mesh(c.geo, [oak, k.reveal], [x, 0, 0]), f, out, dy)
    knobs.find((q) => q.f === f)!.items.push(...c.pulls.map((q) => ({ p: [q.p[0] + x, q.p[1], q.p[2]] as V3, out: [out[0] - 0.012, out[0] - 0.002] as Win })))
  }
  // wall cabinets come down first, then counters, then the bases
  const up: [typeof n, number, number, number, number][] = [[n, 3.22, 0.7, 1.37, 2], [n, 0.86, 0.54, 1.37, 1], [n, 0.36, 0.5, 1.37, 1], [w, 4.28, 0.56, 1.37, 1], [w, 3.73, 0.55, 1.37, 1], [w, 2.965, 0.76, 1.72, 2], [w, 2.36, 0.6, 1.37, 2], [w, 1.47, 0.86, 1.78, 2]]
  up.forEach(([f, x, cw, y0, nd], i) => cab(f, x, { w: cw, y0, y1: 2.13, d: 0.32, rows: [{ n: nd }], upper: true, seed: i + 3 }, stagger(i, up.length, 0.322, 0.372, 0.42), -0.65))
  const low: [typeof n, number, number, Row[]][] = [[n, 3.36, 0.56, doorRow], [n, 1.84, 0.92, pair], [n, 1.24, 0.6, doorRow], [n, 0.63, 0.61, doorRow], [w, 3.73, 0.84, pair], [w, 2.36, 0.6, doorRow]]
  low.forEach(([f, x, cw, rows], i) => cab(f, x, { w: cw, y0: 0, y1: 0.876, d: BASE_D, toe: 0.1, rows, seed: i + 13 }, stagger(i, low.length, 0.354, 0.402, 0.45), 0.16))
  knobs.forEach((q) => stage.field(merge([at(cyl(0.016, 0.012, 0.012, 20, 'z', 0.003), 0, 0, 0.018), at(cyl(0.006, 0.008, 0.014, 12, 'z'), 0, 0, 0.007)]), hinge, q.items, { to: [0, -0.3, 0.2] }, q.f.g))
  const z0 = -2.6, zf = -1.962
  const top = [slab(rect(-3.1, z0, 0.845, zf), 0.038, [rect(-1.17, -2.5, -0.43, -2.06).reverse() as V2[]]), slab(rect(-3.1, zf, -2.462, -1.128), 0.038), slab(rect(-3.1, -0.362, -2.462, 0.24), 0.038)]
  const lip = [at(box(3.94, 0.1, 0.02), -1.13, 0.05, z0 + 0.011), at(box(0.02, 0.1, 1.46), -3.089, 0.05, -1.86), at(box(0.02, 0.1, 0.6), -3.089, 0.05, -0.062)]
  k.haul(k.mesh(merge([top[0], lip[0]]), counter, [0, 0.914, 0]), null, [0.334, 0.358], 0.45, 'east')
  k.haul(k.mesh(merge([top[1], top[2], lip[1], lip[2]]), counter, [0, 0.914, 0]), null, [0.342, 0.366], 0.4, 'east')
  // appliances
  const roll = (g: THREE.Object3D, f: typeof n, p: V3, out: Win, dy = 0.03, turn = 0) => { g.position.set(...p); k.haul(g, f, out, dy, 'door', turn) }
  roll(app.oldFridge(stage), w, [1.9, 0, 0.03], [0.298, 0.322], 0.03, 0.5); roll(app.oldRange(stage), w, [3.345, 0, 0.02], [0.32, 0.346], 0.03, 0.5); roll(app.oldDishwasher(stage), n, [3.06, 0, 0], [0.336, 0.356])
  roll(app.oldHood(stage), w, [3.345, 1.585, 0], [0.31, 0.33], -0.4); roll(app.oldSink(stage), n, [SINK, 0.914, 0.32], [0.328, 0.347], 0.35); roll(app.oldMicrowave(stage), n, [0.42, 0.914, 0.12], [0.287, 0.304], 0.25)

  // soffit: drywall pieces over 2x4 blocking
  const oldPaint = m.surface('drywall', { color: '#d5c8a4' }), border = m.surface('wallBorder'), sy = 2.13, sh = H - sy, sd = 0.37, pine = m.surface('pine')
  const pieces: { f: typeof n; x: number; w: number }[] = []
  for (const [f, a, b] of [[n, 0, 3.94], [w, 1.45, 5.2 - sd]] as [typeof n, number, number][]) { const c = Math.round((b - a) / 1.0); for (let i = 0; i < c; i++) pieces.push({ f, x: a + ((b - a) * i) / c, w: (b - a) / c }) }
  pieces.forEach(({ f, x, w: pw }, i) => {
    const out = stagger(i, pieces.length, 0.362, 0.392, 0.3), g = k.mesh(groups([merge([at(box(pw, sh, 0.013, { bevel: 0 }), 0, sh / 2, sd - 0.0065), at(box(pw, 0.013, sd, { bevel: 0 }), 0, 0.0065, sd / 2), ...(f === n && i === 3 ? [at(box(0.013, sh, sd, { bevel: 0 }), pw / 2 - 0.0065, sh / 2, sd / 2)] : [])]), at(metricUV(box(pw, 0.18, 0.0012, { bevel: 0 }), 'x', [x, 0.09]), 0, sh - 0.1, sd + 0.001)]), [oldPaint, border], [x + pw / 2, sy, 0])
    k.put(g, { out, to: [0, -1.9, 0.5], toRot: [1.1, 0, (i % 3) * 0.2 - 0.2] }, f.g)
  })
  for (const [f, a, b] of [[n, 0, 3.94], [w, 1.45, 4.8]] as [typeof n, number, number][]) {
    const items: FieldItem[] = [], c = Math.round((b - a) / 0.41)
    for (const [y, z] of [[sy + 0.035, sd - 0.05], [H - 0.02, sd - 0.05]]) items.push({ p: [(a + b) / 2, y, z], s: [b - a, 1, 1], out: [0.41, 0.425] })
    for (let i = 0; i <= c; i++) { const x = a + 0.03 + ((b - a - 0.06) * i) / c; items.push({ p: [x, (sy + H) / 2, sd - 0.05], r: [0, 0, Math.PI / 2], s: [sh - 0.08, 1, 1], out: stagger(i, c, 0.398, 0.418) }, { p: [x, sy + 0.035, sd / 2 - 0.02], r: [0, Math.PI / 2, 0], s: [sd - 0.1, 1, 1], out: stagger(i, c, 0.398, 0.418) }) }
    stage.show(stage.field(box(1, 0.038, 0.064, { bevel: 0 }), pine, items, { to: [0, -1.2, 0.8], uvJitter: [2, 0.5] }, f.g), 0.36, 0.43)
  }

  // the partition: paint and border, door, drywall on both faces, studs
  const g = new THREE.Group(); g.position.set(R[3], 0, PART_Z); g.rotation.y = Math.PI; stage.group.add(g); g.updateMatrixWorld(true)
  const P = { g, w: 6.2, h: H }, ops = [PART_DOOR]
  const face = skin(stage, panel(P.w, H, ops, 0.0004), oldPaint); g.add(face); stage.show(face, -1, 0.371)
  const band = k.mesh(at(metricUV(plane(6.2, 0.18), 'x', [0, 0.09]), 3.1, H - 0.1, 0.002), border); g.add(band); stage.show(band, -1, 0.371)
  drywallSheets(stage, P, { openings: ops, in: [-2, -1], out: [0.371, 0.399], material: oldPaint })
  studs(stage, P, { openings: ops, out: [0.406, 0.443] })
  const back = skin(stage, panel(P.w, H, ops, -0.105), m.surface('drywallRaw')); stage.wipe(back, { dir: [1, 0, 0], range: [-3.2, 3.2], out: [0.392, 0.414], rough: 0.2 }, g)
  const cream = m.plain({ color: '#d8cfb8', rough: 0.45 })
  k.put(k.mesh(merge([casing(PART_DOOR, 0.057, 0.014), jamb(PART_DOOR, 0.118), trimRun(6.2, PROFILES.base, 0, ops)]), cream), { out: [0.345, 0.36], to: [0, -0.3, 0.7] }, g)
  k.put(k.mesh(merge([at(doorSlab(0.79, 2.0), PART_DOOR[0] + 0.01, 0.012, -0.035), at(lathe([[0, 0], [0.024, 0], [0.024, 0.01], [0.012, 0.018], [0.027, 0.04], [0.024, 0.06], [0, 0.066]], 24), PART_DOOR[2] - 0.08, 0.95, -0.017, Math.PI / 2)]), cream), { out: [0.334, 0.35], to: [-0.5, 0, -1.6], toRot: [0, 0.3, 0] }, g)

  // floors: vinyl sheet in squares (pattern repeats at the seams), carpet beyond the wall
  const vinyl: FieldItem[] = [], v = 0.915, r = rng(4)
  for (let j = 0; j < 5; j++) for (let i = 0; i < 7; i++) { const x = -3.1 + (i + 0.5) * v, z = -2.6 + (j + 0.5) * v, o = stagger(Math.floor(((i + j * 0.8) / 9.2) * 34), 35, 0.388, 0.432, 0.25); if (x - v / 2 < 3.1) vinyl.push({ p: [x, -0.001, z], out: o, to: [0.4 + r() * 0.8, 0.8 + r() * 0.5, 0.3], toSpin: (r() - 0.5) * 1.5 }) }
  stage.field(box(v, 0.004, v, { bevel: 0, uv: [v / 2, v / 2] }), m.surface('vinylSheet', { rough: 0.9, cA: '#c6b893', cB: '#a08e68', cC: '#77684a' }), vinyl, {}, stage.group)
  stage.wipe(skin(stage, plane(6.4, DIN[5] - PART_Z + 0.1, 'y'), m.surface('carpetOld', { cA: '#a3957c', cB: '#8b7d65' }), [0, 0.0025, (DIN[5] + PART_Z + 0.24) / 2]), { dir: [-1, 0, 0.3], range: [-3.2, 5.2], out: [0.41, 0.445] })

  // ceiling box light, window treatment, breakfast table and counter clutter
  const box4 = app.fluorescentBox(stage, oak); box4.group.position.set(-0.35, H, -0.7); k.put(box4.group, { out: [0.352, 0.37], to: [0.4, -1, 0.6], toRot: [0.4, 0, 0.3] })
  stage.tween((p) => { box4.lens.emissiveIntensity = 5.5 * (1 - seg(p, 0.29, 0.31)) })
  oldDressing(k, oak)
}

function oldDressing(k: Kit, oak: LitMaterial) {
  const { stage, m, n, w } = k, away: PartTiming = { out: [0.294, 0.312], to: [0.3, 0.5, 0.8] }, chintz = m.surface('chintz', { side: THREE.DoubleSide })
  // scalloped valance on a board, gathered folds
  const W = WIN[2] - WIN[0] + 0.3, g = new THREE.PlaneGeometry(W, 1, 120, 14), p = g.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), t = 0.5 - p.getY(i), u = ((x / W + 0.5) * 3) % 1.0001, drop = 0.3 + 0.12 * Math.sin(Math.PI * Math.min(1, Math.max(0, u))) ** 0.7, edge = Math.max(0, Math.abs(x) - W / 2 + 0.012) / 0.012; p.setXYZ(i, x, -t * drop, (0.1 + 0.018 * t * Math.sin(x * 34) + 0.012 * t * Math.cos(u * 6.283)) * (1 - edge * 0.9)) }
  g.computeVertexNormals()
  k.put(k.mesh(metricUV(g, 'x'), chintz, [SINK, 2.36, 0]), away, n.g)
  stage.field(box(WIN[2] - WIN[0] - 0.05, 0.0012, 0.024, { bevel: 0 }), m.plain({ color: '#ded5bd', rough: 0.5 }), Array.from({ length: 13 }, (_, i) => ({ p: [SINK, 2.12 - i * (i < 5 ? 0.006 : 0.021) + (i >= 5 ? 0.075 : 0), -0.03] as V3, r: [0.35, 0, 0] as V3 })), { out: away.out, to: [0, -0.4, 0.6] }, n.g)
  // pedestal table and two bow-back chairs
  const table = merge([at(lathe([[0, 0.7], [0.5, 0.7], [0.525, 0.712], [0.525, 0.726], [0.51, 0.738], [0, 0.738]], 56), 0, 0, 0), lathe([[0, 0.12], [0.1, 0.12], [0.115, 0.2], [0.07, 0.27], [0.055, 0.34], [0.085, 0.46], [0.09, 0.52], [0.06, 0.6], [0.075, 0.66], [0.14, 0.7], [0, 0.7]], 30), ...[0, 1, 2, 3].map((i) => at(extrude([[0.06, 0.12], [0.06, 0.24], [0.2, 0.15], [0.38, 0.035], [0.4, 0], [0.33, 0], [0.2, 0.08]], 0.05, { bevel: 0.006 }), 0, 0, 0, 0, (i * Math.PI) / 2 + 0.6))])
  const T: V3 = [1.62, 0, -1.3]
  k.haul(k.mesh(table, oak, T), null, [0.296, 0.318], 0.15)
  for (const [x, z, ry] of [[1.0, -0.72, 2.45], [2.35, -1.62, -1.35]]) k.haul(k.mesh(bowBack(), oak, [x, 0, z], [0, ry, 0]), null, x > 2 ? [0.284, 0.302] : [0.288, 0.308], 0.3)
  const cream = m.plain({ color: '#cfc4a5', rough: 0.35 }), dark = m.plain({ color: '#2a2622', rough: 0.45 }), green = m.plain({ color: '#5f7350', rough: 0.6 }), red = m.plain({ color: '#8f3a30', rough: 0.5 })
  const jar = (r: number, h: number) => lathe([[0, 0], [r, 0], [r, h * 0.8], [r * 0.96, h * 0.83], [r * 1.03, h * 0.84], [r * 1.03, h * 0.9], [r * 0.5, h * 0.95], [r * 0.2, h * 0.96], [r * 0.22, h], [0, h]], 28)
  const y = 0.914, clutter = (g2: THREE.BufferGeometry, mat: LitMaterial, q: V3, f = n, ry = 0, t = away) => k.put(k.mesh(g2, mat, q, [0, ry, 0]), t, f.g), first: PartTiming = { ...away, out: [0.284, 0.297] }
  clutter(merge([at(jar(0.062, 0.2), 0, 0, 0), at(jar(0.056, 0.17), 0.14, 0, 0.01), at(jar(0.05, 0.14), 0.265, 0, 0.015)]), cream, [3.42, y, 0.16])
  clutter(merge([at(softBox(0.19, 0.03, 0.24, 0.01), 0, 0.015, 0), at(softBox(0.18, 0.33, 0.09, 0.015), 0, 0.17, -0.07), at(softBox(0.18, 0.08, 0.22, 0.015), 0, 0.3, 0), at(lathe([[0, 0], [0.06, 0], [0.072, 0.05], [0.058, 0.12], [0.045, 0.13], [0, 0.13]], 24), 0, 0.032, 0.04)]), dark, [3.95, y, 0.22], w, 0.25)
  clutter(merge([at(softBox(0.28, 0.18, 0.16, 0.03), 0, 0.1, 0), at(box(0.2, 0.004, 0.03), 0, 0.19, -0.035), at(box(0.2, 0.004, 0.03), 0, 0.19, 0.035)]), m.plain({ color: '#cfd2d3', rough: 0.2, metal: 1 }), [2.62, y, 0.2], w, 0.1)
  clutter(merge([at(cyl(0.006, 0.006, 0.3, 10), 0, 0.15, 0), at(cyl(0.07, 0.07, 0.012, 28), 0, 0.006, 0), at(cyl(0.058, 0.058, 0.26, 32), 0, 0.15, 0)]), m.plain({ color: '#e6e1d3', rough: 0.9 }), [1.62, y, 0.18])
  clutter(merge([at(box(0.012, 0.13, 0.36), -0.2, 0.065, 0), at(box(0.012, 0.13, 0.36), 0.2, 0.065, 0), ...Array.from({ length: 9 }, (_, i) => at(cyl(0.003, 0.003, 0.4, 6, 'x'), 0, 0.03, -0.16 + i * 0.04)), ...Array.from({ length: 5 }, (_, i) => at(lathe([[0, 0], [0.1, 0.012], [0.105, 0.016], [0, 0.006]], 28), -0.12 + i * 0.05, 0.12, 0, 0, 0, 1.35))]), cream, [1.5, y, 0.36])
  clutter(merge([at(lathe([[0, 0], [0.07, 0], [0.13, 0.07], [0.125, 0.072], [0.065, 0.01], [0, 0.01]], 32), 0, 0, 0), ...[[0.03, 0.02], [-0.04, 0.03], [0, -0.04]].map(([a, b]) => at(lathe([[0, 0], [0.025, 0.004], [0.036, 0.034], [0.022, 0.064], [0, 0.06]], 18), a, 0.02, b))]), red, [T[0] + 3.1, 0.738, T[2] + 2.6], n, 0, first)
  clutter(merge([at(box(0.07, 0.1, 0.002), 0.16, 1.42, 0), at(box(0.12, 0.16, 0.002), -0.12, 1.36, 0, 0, 0, 0.05), at(box(0.1, 0.075, 0.002), 0.06, 1.0, 0, 0, 0, -0.06)]), m.plain({ color: '#e9e4d2', rough: 0.8 }), [1.9, 0, 0.732], w, 0, first)
  clutter(merge([at(box(0.1, 0.13, 0.002), -0.12, 1.02, 0, 0, 0, 0.04), at(cyl(0.014, 0.014, 0.006, 16, 'z'), 0.16, 1.47, 0.004)]), green, [1.9, 0, 0.732], w, 0, first)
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

// ---- rough-in --------------------------------------------------------------------------------------

function roughIn(k: Kit) {
  const { stage, m, n, w } = k, z = -0.05, hide = 0.64
  const wire = m.plain({ color: '#e3b92e', rough: 0.55 }), white = m.plain({ color: '#e9e7e0', rough: 0.5 }), blue = m.plain({ color: '#2c69b8', rough: 0.6 })
  const run = (f: typeof n, lines: V3[][], mat: LitMaterial, r: number, dir: V3, range: Win, win: Win) => { const o = k.mesh(merge(lines.map((pts) => pipe(pts, r, 0.05, 9))), mat); stage.wipe(o, { dir, range, in: win, rough: 0 }, f.g); stage.tween((p) => { if (p >= hide) o.visible = false }) }
  // cable through the studs to device boxes, home runs to the ceiling
  run(n, [[[0.3, H, z], [0.3, 1.16, z], [1.2, 1.16, z], [1.2, 1.1, z]], [[3.25, H, z], [3.25, 1.16, z], [3.9, 1.16, z], [3.9, 1.1, z]]], wire, 0.006, [1, 0, 0], [-3.1, 1], [0.448, 0.474])
  run(n, [[[1.36, 2.62, z], [1.36, 2.45, z], [3.35, 2.45, z], [3.35, H, z]]], white, 0.0055, [1, 0, 0], [-1.8, 0.4], [0.452, 0.474])
  run(w, [[[4.9, H, z], [4.9, 1.16, z], [3.35, 1.16, z], [3.35, 1.1, z]], [[1.9, H, z], [1.9, 1.16, z], [2.12, 1.16, z]], [[RANGE + 0.2, H, z], [RANGE + 0.2, 1.95, z]]], wire, 0.006, [0, 0, 1], [-2.4, 0.8], [0.45, 0.476])
  const boxes = (f: typeof n, l: V2[]) => stage.field(merge([at(box(0.058, 0.095, 0.004), 0, 0, -0.035), ...[-1, 1].map((s) => at(box(0.004, 0.095, 0.07), s * 0.027, 0, 0)), ...[-1, 1].map((s) => at(box(0.058, 0.004, 0.07), 0, s * 0.046, 0))]), blue, l.map(([x, y], i) => ({ p: [x, y, -0.03] as V3, in: stagger(i, l.length, 0.444, 0.462) })), { out: [hide, hide + 0.001], from: [0, 0, 0.3] }, f.g)
  boxes(n, [[1.2, 1.1], [3.9, 1.1], [3.55, 1.1], [0.7, 1.1]]); boxes(w, [[3.35, 1.1], [4.3, 1.1], [2.12, 1.1], [0.9, 0.4]])
  // sink rough-in: hot, cold, drain and vent; gas stub behind the range
  run(n, [[[SINK - 0.1, 0, z], [SINK - 0.1, 0.52, z], [SINK - 0.1, 0.52, 0.08]]], m.plain({ color: '#c0392b', rough: 0.4 }), 0.0085, [0, 1, 0], [0, 0.6], [0.462, 0.482])
  run(n, [[[SINK + 0.1, 0, z], [SINK + 0.1, 0.52, z], [SINK + 0.1, 0.52, 0.08]]], m.plain({ color: '#2a63b5', rough: 0.4 }), 0.0085, [0, 1, 0], [0, 0.6], [0.466, 0.486])
  run(n, [[[SINK, 0, z], [SINK, 0.42, z], [SINK, 0.42, 0.1]]], m.plain({ color: '#eceae3', rough: 0.35 }), 0.024, [0, 1, 0], [0, 0.6], [0.456, 0.478])
  run(w, [[[RANGE - 0.3, 0, z], [RANGE - 0.3, 0.2, z], [RANGE - 0.3, 0.2, 0.09]]], m.plain({ color: '#26282a', rough: 0.5, metal: 0.6 }), 0.0135, [0, 1, 0], [0, 0.4], [0.47, 0.485])
  // round holes cut for the cans, tails of cable hanging through until the trims go in
  stage.field(at(new THREE.CircleGeometry(0.076, 28), 0, 0, 0, Math.PI / 2) as THREE.BufferGeometry, m.plain({ color: '#0d0c0b', rough: 1 }), CANS.map(([x, zz], i) => ({ p: [x, H - 0.004, zz] as V3, in: stagger(i, CANS.length, 0.468, 0.492) })), { castShadow: false, out: [0.826, 0.828] })
  stage.field(tube([[0, 0.02, 0], [0.012, -0.08, 0.005], [-0.012, -0.15, 0.012], [0.01, -0.21, 0]], 0.004, { radial: 7 }), wire, [...CANS, ...PENDANTS.map((x) => [x, IZ] as V2)].map(([x, zz], i) => ({ p: [x, H, zz] as V3, r: [0, i * 1.7, 0] as V3, in: stagger(i, 12, 0.474, 0.498) })), { out: [0.822, 0.827], from: [0, 0.25, 0] })
}
const CANS: V2[] = [[-1.75, -1.5], [0.1, -1.5], [1.95, -1.5], [-1.75, 1.45], [0.1, 1.55], [1.95, 1.45], [2.1, 0]], PENDANTS = [IX - 0.82, IX, IX + 0.82]

// ---- cabinets --------------------------------------------------------------------------------------

function cabinets(k: Kit) {
  const { stage, m, n, w, look } = k, low = look.low === look.paint ? k.paint : m.plain({ color: look.low, rough: 0.36 })
  const three: Row[] = [{ h: 0.15, kind: 'drawer' }, { kind: 'drawer' }, { kind: 'drawer' }], two: Row[] = [{ h: 0.15, kind: 'drawer' }, { n: 2 }], one: Row[] = [{ h: 0.15, kind: 'drawer' }, {}]
  const pulls = new Map<THREE.Group, FieldItem[]>([[n.g, []], [w.g, []]])
  const cab = (f: typeof n, x: number, o: CabinetOptions, mat: LitMaterial, win: Win, from: V3) => {
    const c = cabinet(o); k.put(k.mesh(c.geo, [mat, k.reveal], [x, 0, 0]), { in: win, from }, f.g)
    pulls.get(f.g)!.push(...c.pulls.map((q) => ({ p: [q.p[0] + x, q.p[1], q.p[2]] as V3, r: [0, 0, q.vertical ? Math.PI / 2 : 0] as V3 })))
  }
  // bases, one by one from the corner outward
  const y1 = TOP - STONE, B: [typeof n, number, number, Row[], number?][] = [[w, 3.78, 0.78, two], [w, RANGE + 0.459, 3.78 - RANGE - 0.459, three], [n, 0.66, 0.59, three], [n, 1.25, SINK - 0.45 - 1.25, one], [n, SINK - 0.45, 0.9, [{ n: 2 }], y1 - 0.255], [n, SINK + 0.45 + 0.6, 3.92 - SINK - 1.05, one], [w, 1.6, RANGE - 0.459 - 1.6, three]]
  B.forEach(([f, x, cw, rows, top], i) => cab(f, x, { w: cw, y0: 0, y1: top ?? y1, d: BASE_D, toe: 0.1, rows, seed: i }, low, stagger(i, B.length, 0.685, 0.722, 0.32), [0, 0, 1.3]))
  // wall cabinets: tall doors with a short row above, up to the crown
  const D = 0.34, stack = (nd: number): Row[] => [{ h: 0.34, n: nd, pull: 'none' }, { n: nd }], U: [typeof n, number, number, number][] = [[w, 4.07, 0.79, 2], [w, 3.31, 0.76, 2], [n, 0.36, 1.0, 2], [w, 1.6, RANGE - 0.6 - 1.6 - 0.005, 1]]
  U.forEach(([f, x, cw, nd], i) => cab(f, x, { w: cw, y0: 1.4, y1: 2.63, d: D, rows: stack(nd), upper: true, seed: i + 20 }, k.paint, stagger(i, U.length, 0.706, 0.738, 0.4), [0, 0.1, 0.9]))
  // fridge surround and pantry
  cab(w, 0.03, { w: 0.56, y0: 0, y1: 2.63, d: 0.64, toe: 0.1, rows: [{ h: 0.66 }, { h: 1.0 }, {}], seed: 31 }, k.paint, [0.696, 0.712], [0, 0, 1.2])
  cab(w, 0.62, { w: 0.95, y0: 1.83, y1: 2.63, d: 0.64, rows: [{ n: 2 }], upper: true, seed: 32 }, k.paint, [0.712, 0.726], [0, 0.1, 1.0])
  const riser = 0.11
  const fill = merge([at(box(0.03, 2.63, 0.65), 0.605, 1.315, 0.325), at(box(0.03, 2.63, 0.65), 1.585, 1.315, 0.325), at(box(0.03, 2.63, 0.62), 0.015, 1.315, 0.31), at(box(1.6, riser, 0.66), 0.8, H - riser / 2, 0.33), at(box(RANGE - 2.028, riser, D + 0.02), (1.6 + RANGE - 0.428) / 2, H - riser / 2, D / 2 + 0.01), at(box(5.2 - RANGE - 0.428, riser, D + 0.02), (5.2 + RANGE + 0.428) / 2, H - riser / 2, D / 2 + 0.01)])
  k.put(k.mesh(fill, k.paint), { in: [0.724, 0.738], from: [0, 0, 0.5] }, w.g)
  k.put(k.mesh(merge([at(box(1.0, riser, D + 0.02), 0.86, H - riser / 2, D / 2 + 0.01), at(box(0.02, 0.48, BASE_D + 0.02), 3.93, 0.62, (BASE_D + 0.02) / 2), at(box(0.02, 0.8, BASE_D + 0.02), 3.93, 0.48, (BASE_D + 0.02) / 2)]), k.paint), { in: [0.738, 0.75], from: [0, 0.2, 0.3] }, n.g)

  // hood
  const hw = 1.16, hd = 0.5, band = look.hood === 'plaster' ? k.oak : k.paint
  k.put(k.mesh(at(sweptHood(hw, hd, 1.79, H, 0.86, 0.36), RANGE, 0, 0), look.hood === 'plaster' ? m.surface('plaster', { color: '#f0ece2' }) : k.paint), { in: [0.742, 0.756], from: [0, 0, 0.8] }, w.g)
  k.put(k.mesh(at(merge([hoodBand(hw, hd, 1.67, 0.125), at(box(hw, 0.01, hd, { bevel: 0 }), 0, 1.688, hd / 2)]), RANGE, 0, 0), band), { in: [0.75, 0.762], from: [0, -0.3, 0.6] }, w.g)

  // crown: one mitred run from the pantry, over the wall cabinets and straight across the hood, then on along the window wall
  const W = (x: number, d: number): V2 => [-3.1 + d, 2.6 - x], f0 = 0.006, f1 = D + 0.022, f2 = 0.662
  k.put(k.mesh(crownRun([W(0, f2), W(1.6, f2), W(1.6, f1), [-3.1 + f1, -2.6 + f1], [-1.74, -2.6 + f1], [-1.74, -2.6 + f0], [3.1, -2.6 + f0]], H), k.paint), { in: [0.757, 0.768], from: [0.12, -0.3, 0.12] })

  // island: drawers face the sink, slatted back under the overhang
  const wood = look.island === 'oak', isl = wood ? k.oak : low, iw = ISLAND.x1 - ISLAND.x0 - 2 * STONE - 0.004, dep = 0.74, gI = new THREE.Group(); gI.position.set(ISLAND.x1 - STONE - 0.002, 0, ISLAND.z0 + 0.02 + dep); gI.rotation.y = Math.PI
  stage.group.add(gI); gI.updateMatrixWorld(true); pulls.set(gI, [])
  const st: DoorStyle = wood ? SLAB : SHAKER, cw = iw / 3
  for (let i = 0; i < 3; i++) { const c = cabinet({ w: cw, y0: 0, y1, d: dep - 0.02, toe: 0.1, rows: i === 1 ? three : two, style: st, seed: 40 + i }); k.put(k.mesh(c.geo, [isl, k.reveal], [i * cw, 0, 0]), { in: stagger(i, 3, 0.724, 0.745, 0.6), from: [0, 0.25, 0] }, gI); pulls.get(gI)!.push(...c.pulls.map((q) => ({ p: [q.p[0] + i * cw, q.p[1], q.p[2]] as V3, r: [0, 0, q.vertical ? Math.PI / 2 : 0] as V3 }))) }
  const ns = Math.floor(iw / 0.042)
  if (wood) stage.field(box(0.03, y1 - 0.004, 0.016, { bevel: 0.0035, grain: 'y' }), isl, Array.from({ length: ns }, (_, i) => ({ p: [((i + 0.5) * iw) / ns, y1 / 2, -0.009] as V3, in: stagger(i, ns, 0.744, 0.758), uv: [i * 0.37 % 2.4, (i * 0.13) % 1] as V2 })), { from: [0, 0, -0.4] }, gI)
  else k.put(k.mesh(at(merge([0, 1, 2].map((i) => at(SHAKER.door(cw - 0.003, y1 - 0.004, [0, 0]), (i + 0.5) * cw, y1 / 2, 0))), 0, 0, 0, 0, Math.PI, 0).translate(iw, 0, 0), isl), { in: [0.744, 0.756], from: [0, 0, -0.4] }, gI)

  let j = 0
  for (const [g, items] of pulls) stage.field(barPull(0.17), k.metal, items.map((q, i) => ({ ...q, in: stagger(i, items.length, 0.8 + j * 0.004, 0.822 + j * 0.004) })), { from: [0, 0, 0.25] }, g), j++
}

// ---- stone and tile --------------------------------------------------------------------------------

function stoneAndTile(k: Kit) {
  const { stage, m, n, w, look } = k, z0 = -2.6, zf = z0 + BASE_D + 0.045, sx = SINK - 3.1, xe = 0.85, xf = -3.1 + BASE_D + 0.045, zR = [2.6 - RANGE - 0.459, 2.6 - RANGE + 0.459], hw = 0.419
  const north = slab([[-3.1, z0], [xe, z0], [xe, zf], [sx + hw - 0.01, zf], [sx + hw - 0.01, zf - 0.455], [sx - hw + 0.01, zf - 0.455], [sx - hw + 0.01, zf], [-3.1, zf]], STONE, [], [0.4, 0.2])
  k.put(k.mesh(north, k.stone, [0, TOP, 0]), { in: [0.756, 0.768], from: [0, 0.8, 0.5] })
  k.put(k.mesh(merge([slab(rect(-3.1, zf, xf, zR[0]), STONE, [], [0.4, 0.2]), slab(rect(-3.1, zR[1], xf, 1.0), STONE, [], [0.9, 0.6])]), k.stone, [0, TOP, 0]), { in: [0.76, 0.772], from: [0.5, 0.8, 0] })
  // the island slab comes down in one piece
  k.put(k.mesh(waterfall(ISLAND.x1 - ISLAND.x0, ISLAND.z1 - ISLAND.z0, TOP, STONE, [0.25, 1.35]), k.stone, [IX, 0, IZ]), { in: [0.764, 0.784], from: [0, 1.25, 0] })

  // backsplash, row by row from the counter up
  const gloss = { rough: look.tile === 'zellige' ? 1 : 0.8, clearcoat: 0.6, clearcoatRoughness: 0.05 }, mat = m.surface('zellige', look.tile === 'zellige' ? gloss : { ...gloss, cA: '#f5f4f0', cB: '#efeeea', cC: '#e5e3dd', normal: 0.35 })
  const [tw, th] = { zellige: [0.1, 0.1], subway: [0.152, 0.076], stack: [0.064, 0.2] }[look.tile], bond = look.tile === 'subway', r = rng(21)
  const lay = (f: typeof n, x0: number, x1: number, top: number, skip: Opening[], win: Win) => {
    const items: FieldItem[] = [], rows = Math.ceil((top - TOP) / th)
    for (let j = 0; j < rows; j++) for (let x = x0 - (bond && j % 2 ? tw / 2 : 0); x < x1 - 0.004; x += tw) {
      let a = Math.max(x, x0), b = Math.min(x + tw, x1), c = TOP + j * th, d = Math.min(c + th, top)
      for (const q of skip) if (b > q[0] && a < q[2] && d > q[1] && c < q[3]) { const cut = [q[0] - a, b - q[2], q[1] - c, d - q[3]], i = cut.indexOf(Math.max(...cut)); if (i === 0) b = q[0]; else if (i === 1) a = q[2]; else if (i === 2) d = q[1]; else c = q[3] }
      if (b - a < 0.008 || d - c < 0.008) continue
      const e = look.tile === 'zellige' ? 0.011 : 0.002, v = look.tile === 'zellige' ? 0.9 + 0.1 * r() : 0.97 + 0.03 * r()
      items.push({ p: [(a + b) / 2, (c + d) / 2, 0.0085], s: [(b - a - 0.003) / tw, (d - c - 0.003) / th, 1], r: [(r() - 0.5) * e, (r() - 0.5) * e, (r() - 0.5) * e * 0.6], in: stagger(Math.round((j + (x - x0) / (x1 - x0)) * 20), rows * 20 + 21, win[0], win[1], 0.12), color: new THREE.Color(look.tileColor).multiplyScalar(v), uv: [r(), r()] })
    }
    stage.field(box(tw, th, 0.009, { bevel: 0.0016 }), mat, items, { from: [0, 0, 0.18], castShadow: false }, f.g)
    stage.wipe(k.mesh(panel(x1 - x0, top - TOP, skip.map((q) => [q[0] - x0, Math.max(0.001, q[1] - TOP), q[2] - x0, Math.min(top - TOP - 0.001, q[3] - TOP)] as Opening), 0.0065), m.surface('drywall', { color: look.grout }), [x0, TOP, 0]), { dir: [0, 1, 0], range: [TOP, top], in: [win[0] - 0.004, win[1]] }, f.g)
  }
  const c = 0.078
  lay(n, 0.01, 3.94, H - 0.09, [[0.36, 1.4, 1.36, H], [0.01, 1.4, 0.36, H], [WIN[0] - c, WIN[1] - 0.1, WIN[2] + c, WIN[3] + 0.105]], [0.774, 0.808])
  lay(w, 1.6, 5.19, 1.7, [[1.6, 1.4, RANGE - 0.6, 1.71], [RANGE + 0.6, 1.4, 5.2, 1.71]], [0.778, 0.806])
}

function machines(k: Kit) {
  const { stage, n, w } = k, roll = (o: THREE.Object3D, f: typeof n, p: V3, t: PartTiming) => { o.position.set(...p); k.put(o, t, f.g) }
  roll(app.proRange(stage, k.metal), w, [RANGE, 0, 0.012], { in: [0.796, 0.814], from: [0, 0, 2.2] }); roll(app.fridge(stage), w, [1.095, 0, 0.012], { in: [0.79, 0.81], from: [0.2, 0, 2.6] }); roll(app.dishwasher(stage), n, [SINK + 0.75, 0, 0.012], { in: [0.8, 0.816], from: [0, 0, 1.4] })
  roll(app.apronSink(stage), n, [SINK, TOP - 0.004, BASE_D + 0.062], { in: [0.744, 0.756], from: [0, 0.5, 0.5] }); roll(app.faucet(stage, k.metal), n, [SINK, TOP, 0.12], { in: [0.81, 0.822], from: [0, 0.35, 0] })
  k.put(app.potFiller(stage, k.metal), { in: [0.812, 0.824], from: [0, 0, 0.3] }, w.g).position.set(RANGE + 0.1, 1.36, 0.014)
}

// ---- lights ----------------------------------------------------------------------------------------

function lights(k: Kit) {
  const { stage, m, n, w, on } = k, proto = canLight(stage), ring = (proto.children[0] as THREE.Mesh).geometry, lens = (proto.children[1] as THREE.Mesh).geometry
  const cans = CANS.map(([x, z], i) => ({ p: [x, H - 0.003, z] as V3, in: stagger(i, CANS.length, 0.822, 0.834, 0.5) }))
  stage.field(ring, m.plain({ color: '#f4f2ec', rough: 0.4 }), cans, { from: [0, -0.3, 0], castShadow: false }); stage.field(lens, k.glow('#fff0dc', (p) => 0.15 + 13 * on(p)), cans, { from: [0, -0.3, 0], castShadow: false })
  // opal globes on brass stems
  const opal = k.glow('#ffe9cf', (p) => 1.1 * on(p), '#f7f3ea')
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
  const wood: THREE.BufferGeometry[] = [], fab: THREE.BufferGeometry[] = [at(softBox(0.47, 0.085, 0.44, 0.032, 4), 0, h - 0.035, -0.01)], met: THREE.BufferGeometry[] = [], y = h - 0.075, sp = 0.035
  for (const x of [-1, 1]) for (const z of [-1, 1]) wood.push(tube([[x * 0.185, y, z * 0.17], [x * (0.185 + sp), 0, z * (0.17 + sp)]], 0.0155, { straight: true, seg: 3, radial: 14 }))
  wood.push(at(box(0.4, 0.04, 0.022, { bevel: 0.004 }), 0, y - 0.012, -0.17), at(box(0.4, 0.04, 0.022, { bevel: 0.004 }), 0, y - 0.012, 0.17), at(box(0.022, 0.04, 0.33, { bevel: 0.004 }), -0.187, y - 0.012, 0), at(box(0.022, 0.04, 0.33, { bevel: 0.004 }), 0.187, y - 0.012, 0))
  const c0 = h + 0.11, rings: V3[][] = [], N = 26
  for (let i = 0; i <= N; i++) {
    const a = (i / N - 0.5) * 2.75, t = Math.abs(a) / 1.375, R0 = 0.235, up = backTop - (backTop - c0) * 0.55 * t ** 2.4, lo = c0 - 0.0 + 0.02 * t, mid = (up + lo) / 2, hh = (up - lo) / 2, end = i === 0 || i === N ? 0.55 : 1, ring: V3[] = []
    for (let j = 0; j < 16; j++) { const q = (j / 16) * Math.PI * 2, cs = Math.sign(Math.cos(q)) * Math.abs(Math.cos(q)) ** 0.6, sn = Math.sign(Math.sin(q)) * Math.abs(Math.sin(q)) ** 0.6, rr = R0 + 0.021 * cs * end + 0.03 * ((mid + hh * sn - c0) / (backTop - c0)); ring.push([Math.sin(a) * rr, mid + hh * sn * end, Math.cos(a) * rr * 0.97 - 0.015]) }
    rings.push(ring.reverse())
  }
  fab.push(loft(rings, { closed: true, crease: 1.4, caps: true, grain: 'x' }))
  for (const x of [-1, 1]) wood.push(tube([[x * 0.15, y, 0.168], [x * 0.158, c0 + 0.04, 0.178]], 0.012, { straight: true, seg: 2, radial: 12 }))
  if (foot) { const f = 0.24, o = 0.185 + sp * (1 - f / y), q = 0.17 + sp * (1 - f / y); met.push(pipe([[-o, f, q], [-o, f, -q], [o, f, -q], [o, f, q]], 0.008, 0.02, 12), at(cyl(0.008, 0.008, 2 * o, 12, 'x'), 0, f, q)) } else met.push(box(0.001, 0.001, 0.001, { bevel: 0 }))
  return groups([merge(wood), merge(fab), merge(met)])
}

function furniture(k: Kit) {
  const { m } = k, fabric = k.look.island === 'oak' ? m.surface('leather', { cA: '#bb8656', cB: '#a26f42' }) : m.surface('linen', { color: k.look.seat, scale: 1.4 }), g = seat(0.665, 0.95, true)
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
  stage.field(at(lemon(), 0, -0.04, 0), m.surface('leather', { cA: '#eec22e', cB: '#e0ab1c', scale: 0.25, normal: 0.5, rough: 0.9 }), lem.map(([x, y, z, ry, rz]) => ({ p: [L[0] + x * 1.12, L[1] + y * 1.05 + 0.014, L[2] + z * 1.12] as V3, r: [0, ry, rz] as V3, s: 1.14 })), drop(1))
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
  // tea towel over the oven rail
  const tw = 0.3, cloth = new THREE.PlaneGeometry(tw, 1, 24, 40), cp = cloth.attributes.position as THREE.BufferAttribute, uv = new Float32Array(cp.count * 2)
  for (let i = 0; i < cp.count; i++) { const x = cp.getX(i), t = 0.5 - cp.getY(i), L2 = 0.62, s = t * L2, front = 0.4, a = 0.018; let y: number, z: number; if (s < front) { y = -(front - s); z = a } else if (s < front + Math.PI * a) { const q = (s - front) / a; y = Math.sin(q) * a; z = Math.cos(q) * a } else { y = -(s - front - Math.PI * a); z = -a } const f = Math.max(0, -y) * 0.035 * Math.sin(x * 42 + 1) * (z > 0 ? 1 : 0.4); cp.setXYZ(i, x * (1 - Math.max(0, -y) * 0.12), y, z + f + (z > 0 ? 0.004 : 0)); uv[i * 2] = x + 0.2; uv[i * 2 + 1] = s }
  cloth.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); cloth.computeVertexNormals()
  k.put(k.mesh(cloth, m.surface('teaTowel', { side: THREE.DoubleSide }), [RANGE - 0.18, 0.685, 0.734]), drop(8), w.g)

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
  const opal = k.glow('#ffe9cf', (p) => 1.6 * k.on(p), '#f7f3ea'), y = 1.72, c = new THREE.Group(); c.position.set(0, 0, z)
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
  const { stage } = k, put = (raw: THREE.Object3D, p: V3, r: number, a: number, b: number) => { const o = collapse(k, raw); o.position.set(...p); o.rotation.y = r; k.put(o, { in: [a, a + 0.012], out: [b, b + 0.012], from: [0, 0.35, 0], to: [0, 0.4, 0] }) }
  put(job.workLight(stage), [-2.4, 0, 0.7], 1.15, 0.343, 0.655); put(job.toolBag(stage), [0.9, 0, -1.9], 0.4, 0.325, 0.6)
  put(job.debris(stage, 0.75, 90, 3), [-1.9, 0, -1.0], 0, 0.365, 0.444); put(job.debris(stage, 0.6, 60, 8), [-0.2, 0, 0.75], 0.5, 0.385, 0.444); put(job.trashBag(stage), [1.5, 0, 0.55], 0, 0.37, 0.448); put(job.trashBag(stage, 3), [1.95, 0, 0.35], 1, 0.38, 0.45)
  put(job.ladder(stage), [-0.9, 0, -1.5], 0.5, 0.455, 0.6); put(job.sawhorses(stage), [-0.9, 0, 1.75], 0.12, 0.46, 0.612); put(job.drill(stage), [-0.5, 0.798, 1.6], 0.7, 0.465, 0.61); put(job.bucket(stage, '#e8e6df', { mud: '#e9e6de' }), [-1.5, 0, -0.5], 0, 0.545, 0.615); put(job.bucket(stage, '#d8622a'), [-1.95, 0, -0.2], 1, 0.55, 0.615); put(job.drywallStack(stage, 9), [0.2, 0, -0.35], 0.06, 0.5, 0.56); put(job.shopVac(stage), [-2.2, 0, 1.3], 2.2, 0.45, 0.616)
  const paper = job.floorPaper(stage, 2.7, 1.0); put(paper, [0.1, 0.001, 1.25], 0, 0.68, 0.835)
}

/** Ring of wooded back yard around the house, seen only from inside: other scenes bring their own garden. */
function backyard(k: Kit) {
  const t = k.m.baker.get('yardView'), [w, h] = t.size, r = 22, o = k.stage.group.position, box = LIGHT_BOX
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, transparent: true, depthWrite: false, uniforms: { map: { value: t.map }, orm: { value: t.orm }, lo: { value: new THREE.Vector3(box[0], box[1], box[2]).add(o) }, hi: { value: new THREE.Vector3(box[3], box[4], box[5]).add(o) } },
    // probe and reflection captures (square 90 degree views) get the yard without its green, as a photographer would white-balance it
    vertexShader: 'varying vec2 q; varying float cap; uniform vec3 lo,hi; void main(){ q=uv; vec2 f=abs(vec2(projectionMatrix[0][0],projectionMatrix[1][1])); cap=step(max(abs(f.x-1.),abs(f.y-1.)),.002); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); vec3 i=step(lo,cameraPosition)*step(cameraPosition,hi); if(i.x*i.y*i.z<.5) gl_Position=vec4(2.,2.,2.,1.); }',
    fragmentShader: 'varying vec2 q; varying float cap; uniform sampler2D map,orm; void main(){ vec3 c=texture2D(map,q).rgb*1.9; c=mix(c,dot(c,vec3(.3,.55,.15))*vec3(1.02,1.,.95),cap*.9); gl_FragColor=vec4(c,texture2D(orm,q).b); }',
  })
  const g = new THREE.CylinderGeometry(r, r, h, 72, 1, true), uv = g.attributes.uv as THREE.BufferAttribute, n = Math.round((2 * Math.PI * r) / w)
  for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * n)
  // the lawn runs from the house to the foot of the trees, using the grass band of the same picture
  const lawn = new THREE.RingGeometry(2.3, r, 40, 3, 0.031).rotateX(Math.PI / 2), lp = lawn.attributes.position, lu = lawn.attributes.uv as THREE.BufferAttribute
  for (let i = 0; i < lu.count; i++) lu.setXY(i, lp.getX(i) / w, 0.12 + 0.045 * (lp.getZ(i) / r)); lawn.translate(0, 3 - h / 2 - 0.8, 0)
  const mesh = new THREE.Mesh(merge([g, lawn]), mat); mesh.position.y = h / 2 - 3; mesh.renderOrder = -5; k.stage.group.add(mesh)
}
