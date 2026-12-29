import * as THREE from 'three'
import { batts, canLight, casing, crownRun, drywallSheets, jamb, panel, plate, PROFILES, sheathing, skin, studs, trimRun, wallFrame, windowUnit, yardRing, type Opening, type Room6 } from '../kit/envelope'
import { at, box, cyl, lathe, merge, metricUV, pipe, plane, softBox, tube, type V3 } from '../kit/geo'
import { blueprint } from '../kit/blueprint'
import * as job from '../kit/jobsite'
import * as bath from '../kit/bath'
import { seg, smooth, stagger, type FieldItem, type PartTiming } from '../engine/stage'
import type { LitMaterial, MaterialSet, SurfaceOptions } from '../engine/materials'
import type { BuildContext, Lamp, SceneDef, SceneInstance } from '../engine/types'
import { PLAN, REAR_SUN, SKYLIGHT } from './house-plan'

/**
 * Primary bathroom. New layout, seen from the east: wet-room shower along the west wall with a full-length lit niche,
 * slatted privacy screen hiding the toilet (south-west), tub under the north window, double vanity on the south wall.
 */
const R: Room6 = PLAN.bathroom.room, [X0, , Z0, X1, H, Z1] = R
const WIN = PLAN.bathroom.north.windows[0]
/** Shower: curb line, partition to the toilet, bench depth */
const S = { x0: -0.95, x1: -0.83, z: 0.42, zb: 0.54, screen: 1.12, bench: -1.46, benchH: 0.45, curb: 0.09 }
/** Openings in wall coordinates */
const NICHE: Opening = [1.56, 1.2, 3.42, 1.54], GOLD: Opening = [1.38, 0.98, 2.02, 1.2], SHELF: Opening = [2.2, 1.2, 2.52, 2.0]
const DEPTH = 0.085, FACE = 0.011
const T = { tileOn: 0.625, grout: [0.752, 0.775] as [number, number], done: 0.76, lights: [0.845, 0.885] as [number, number] }

type Look = { stone: SurfaceOptions; metal: SurfaceOptions; metal2: SurfaceOptions; slat: 'oakNatural' | 'oakWhite' | 'walnut'; slatTint: string; vanity: LitMaterial; pull: LitMaterial; classic?: boolean; towel: string; ceiling: string }
function looks(m: MaterialSet, style?: string): Look {
  const gold = { color: '#cfae6c', rough: 0.9 }
  if (style === 'classic') return { stone: {}, metal: { color: '#d9d4ca', rough: 0.45 }, metal2: { color: '#d9d4ca', rough: 0.45 }, slat: 'oakWhite', slatTint: '#ffffff', vanity: m.plain({ color: '#efeeea', rough: 0.36 }), pull: m.surface('brushed', { color: '#d9d4ca', rough: 0.45 }), classic: true, towel: '#f3f1ec', ceiling: '#f4f3ef' }
  if (style === 'dark') return { stone: { cA: '#4c4a48', cB: '#312f2e', cC: '#857f78', k: [0.16, 0.65, 0, 0] }, metal: { color: '#26241f', rough: 1.25 }, metal2: gold, slat: 'walnut', slatTint: '#ffffff', vanity: m.surface('walnut'), pull: m.surface('brushed', gold), towel: '#d9d2c6', ceiling: '#efede8' }
  return { stone: {}, metal: gold, metal2: gold, slat: 'oakNatural', slatTint: '#f3dcc2', vanity: m.surface('oakWhite', { color: '#f2dcc0' }), pull: m.plain({ color: '#141312', rough: 0.42, metal: 0.6 }), towel: '#f1ebe0', ceiling: '#f3f0ea' }
}

export const bathroom: SceneDef = {
  id: 'bathroom',
  room: R,
  build(ctx) {
    const { mats: m, stage } = ctx, L = looks(m, ctx.style), side = (k: 'n' | 's' | 'e' | 'w') => wallFrame(stage, R, k)
    const env: Env = {
      ctx, L, W: { n: side('n'), s: side('s'), w: side('w'), e: side('e') },
      put: (o, t = {}, parent) => stage.add(o, t, parent),
      visible: (o, a, b, timed = true) => { stage.tween((p) => { const on = p >= a && p < b; if (!on) o.visible = false; else if (!timed) o.visible = true }); return o },
      gold: m.surface('brushed', L.metal), brass: m.surface('brushed', L.metal2), white: m.plain({ color: '#f3f1ec', rough: 0.34 }),
      porcelain: m.plain({ color: '#f1efea', rough: 0.1, clearcoat: 0.7 }), chrome: m.surface('brushed', { color: '#c9cbcc', rough: 0.35 }),
    }
    shell(env); before(env); design(env); construction(env); finish(env); styling(env)
    bath.ledStrips(stage, ledPlan(env)); yardRing(stage, R, -6.1)
    return story(L.classic ? 1.6 : 1.85)
  },
}
interface Env {
  ctx: BuildContext; L: Look; W: Record<'n' | 's' | 'e' | 'w', { g: THREE.Group; w: number; h: number }>
  put<O extends THREE.Object3D>(o: O, t?: PartTiming, parent?: THREE.Object3D): O
  /** Skip drawing outside a window; call after the object is on the timeline */
  visible<O extends THREE.Object3D>(o: O, a: number, b: number, timed?: boolean): O
  gold: LitMaterial; brass: LitMaterial; white: LitMaterial; porcelain: LitMaterial; chrome: LitMaterial
}

const quad = (a: V3, b: V3, c: V3, d: V3) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3)); g.computeVertexNormals(); return metricUV(g) }
/** Horizontal one-sided sheet facing up or down, with holes given in room x/z */
function deck(x0: number, z0: number, x1: number, z1: number, holes: [number, number, number, number][] = [], up = true) {
  const w = x1 - x0, h = z1 - z0
  const g = up ? panel(w, h, holes.map(([a, b, c, d]) => [a - x0, z1 - d, c - x0, z1 - b] as Opening)) : panel(w, h, holes.map(([a, b, c, d]) => [a - x0, b - z0, c - x0, d - z0] as Opening))
  g.rotateX(up ? -Math.PI / 2 : Math.PI / 2); g.translate(x0, 0, up ? z1 : z0); return metricUV(g, 'x')
}

/** Everything that is there from first to last: window, skylight, ceiling, outer sheathing, structure below the floor. */
function shell({ ctx: { mats: m, stage }, W, white, put, visible, L }: Env) {
  const back = m.surface('drywallRaw', { color: '#b9ad9b' })
  sheathing(stage, W.n, m.surface('osb', { cA: '#c39b62', cB: '#ab8550', cC: '#cdaa72' }), [WIN]); for (const k of ['s', 'w', 'e'] as const) sheathing(stage, W[k], back)
  // Ceiling with the skylight shaft climbing to the roof slope
  const [sx0, sz0, sx1, sz1] = SKYLIGHT, y0 = 3.23, y1 = 3.93, old = m.surface('plaster', { color: '#ded9ce', normal: 1.6 }), fresh = m.surface('drywall', { color: L.ceiling })
  const lidMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, shadowSide: THREE.DoubleSide })
  const ceil = skin(stage, deck(X0 - 0.2, Z0 - 0.2, X1 + 0.2, Z1 + 0.2, [SKYLIGHT], false), old, [0, H, 0]), lid = new THREE.Mesh(ceil.geometry, lidMat); lid.position.y = 0.06; lid.castShadow = true; ceil.add(lid); put(ceil)
  stage.wipe(skin(stage, deck(X0, Z0, X1, Z1, [SKYLIGHT], false), fresh, [0, H - 0.0015, 0]), { dir: [-1, 0, 0.3], range: [-2.7, 2.7], in: [0.6, 0.66], rough: 0.03 })
  const shaft = merge([quad([sx0, H, sz0], [sx1, H, sz0], [sx1, y0, sz0], [sx0, y0, sz0]), quad([sx1, H, sz1], [sx0, H, sz1], [sx0, y1, sz1], [sx1, y1, sz1]), quad([sx0, H, sz1], [sx0, H, sz0], [sx0, y0, sz0], [sx0, y1, sz1]), quad([sx1, H, sz0], [sx1, H, sz1], [sx1, y1, sz1], [sx1, y0, sz0])])
  // The probe grid stops at the ceiling, so the shaft carries its own share of sky light
  const well = skin(stage, shaft, m.surface('drywall', { color: '#f3f2ee' })), wm = well.material as LitMaterial; wm.emissive.set('#c9d9ec'); wm.emissiveIntensity = 0.5; put(well)
  const tilt = Math.atan2(y1 - y0, sz1 - sz0), len = Math.hypot(y1 - y0, sz1 - sz0), cx = (sx0 + sx1) / 2, cy = (y0 + y1) / 2, cz = (sz0 + sz1) / 2, sky = new THREE.Group()
  const fr = bath.frame(sx1 - sx0, len, 0.05, 0.06, 0.003); fr.rotateX(-Math.PI / 2 - tilt); const gl = plane(sx1 - sx0 - 0.08, len - 0.08, 'y'); gl.rotateX(-tilt)
  sky.add(stage.mesh(fr, m.plain({ color: '#f3f1ec', rough: 0.34, emissive: '#c9d9ec', emissiveIntensity: 0.3 })), stage.mesh(gl, m.glass({ opacity: 0.06 }))); sky.position.set(cx, cy - 0.03, cz); put(sky)
  // Window
  const w = windowUnit(stage, WIN); W.n.g.add(w, stage.mesh(casing(WIN), white), stage.mesh(jamb(WIN), m.plain({ color: '#f3f1ec', rough: 0.4, emissive: '#cfdcea', emissiveIntensity: 0.22 })))
  // Joists and the back of the ceiling below, seen only while the shower floor is open
  const aged = m.surface('pine', { color: '#b28a62' }), below = put(skin(stage, deck(X0, Z0, S.x1 + 0.4, S.z + 0.4), back, [0, -0.27, 0])); visible(below, 0.36, 0.56, false)
  const j: FieldItem[] = [0, 1, 2, 3].map((i) => ({ p: [X0 + 0.2 + i * 0.4064, -0.135, -0.69] })); visible(stage.field(box(0.038, 0.235, 2.5, { bevel: 0.002, grain: 'z' }), aged, j, { uvJitter: [2, 0.6] }), 0.36, 0.56, false)
  // Original studs; the west wall is reframed around the niche
  const win = [WIN, GOLD]
  visible(studs(stage, W.n, { openings: win, material: aged }), 0.34, T.done, false); visible(studs(stage, W.s, { openings: [SHELF], material: aged }), 0.34, T.done, false)
  visible(studs(stage, W.w, { material: aged, out: [0.455, 0.475] }), 0.34, 0.5)
  studs(stage, W.w, { openings: [NICHE], in: [0.462, 0.505], from: [0, 0.1, 0.8], coveredAt: T.done })
}

/** Full-scale drawing of the new layout over the old room. */
function design({ ctx: { stage } }: Env) {
  const y = 0.03, tub: [number, number, number, number, number, number] = [-0.19, y, -1.64, 1.51, 0.6, -0.86]
  blueprint(stage, {
    window: [0.14, 0.345], thickness: 0.007,
    volumes: [[X0, y, Z0 + 0.01, S.x1, H - 0.3, S.z], [S.x0, y, S.z, S.x1, H - 0.3, S.screen], tub, [0.08, y, Z1 - 0.54, 1.91, 0.87, Z1 - 0.01], [X0 + 0.02, y, 0.97, X0 + 0.71, 0.46, 1.37], [X0 + 0.005, NICHE[1], Z1 - NICHE[2], X0 + 0.02, NICHE[3], Z1 - NICHE[0]], [X0, y, Z0 + 0.01, S.x0, S.benchH, S.bench]],
    dims: [{ a: [-0.36, y, Z0 + 0.05], b: [-0.36, y, S.z], text: "7'-3\"", at: [-0.36, 0.2, -0.75] }, { a: [-0.19, y, -0.72], b: [1.51, y, -0.72], text: '67"', at: [0.6, 0.16, -0.72] }],
    tags: [{ text: "6'-0\"", at: [0.3, 0.95, 1.27] }, { text: "Niche 6'-1\"", at: [X0 + 0.05, 1.37, -0.69] }],
  })
}

/** The tired 1990s bathroom and how it is taken apart. */
function before({ ctx: { mats: m, stage }, W, put, white, porcelain, chrome }: Env) {
  const paint = m.surface('drywall', { color: '#c6bfb3' }), tile = m.surface('tileOld', { cA: '#e9e3d8', cB: '#ddd5c7', cC: '#a5937f', scale: 2 / 3 }), cream = m.plain({ color: '#e3dccd', rough: 0.45 }), cast = m.surface('castMarble')
  const yellowed = m.surface('castMarble', { color: '#efdcb4' }), old = m.plain({ color: '#e6e1d6', rough: 0.4 })
  for (const k of ['n', 's', 'w', 'e'] as const) {
    const a = { n: 0.372, s: 0.365, w: 0.382, e: 0.38 }[k]
    stage.wipe(skin(stage, panel(W[k].w, H, k === 'n' ? [WIN] : [], 0.0006), paint), { dir: [0, 1, 0], range: [0, H], out: [a, a + 0.05], rough: 0.22, scale: 3.1 }, W[k].g)
    if (k !== 'e') put(stage.mesh(trimRun(W[k].w, PROFILES.base, 0), old), { out: [0.355, 0.375], to: [0, 0.4, 0.8], toRot: [0.4, 0, 0.2] }, W[k].g)
  }
  put(stage.mesh(deck(X0, Z0, X1, Z1, [[X0, Z0, S.x1, S.z]]), m.surface('subfloor')).translateY(-0.01))
  // Plywood over the future shower comes up, exposing the joists
  for (const i of [0, 1]) put(stage.mesh(box(1.268, 0.018, 1.108, { bevel: 0.001, uv: [i * 0.7, i * 0.4] }), m.surface('subfloor'), [(X0 + S.x1) / 2, -0.02, Z0 + 0.555 + i * 1.11]), { out: [0.424 + i * 0.01, 0.448 + i * 0.01], to: [1.4, 1.1, 0.4], toRot: [0.2, 0.4, 0.9] })
  // Floor tiles lift in rows from the door side; wall and platform tiles drop
  const chunk = 0.2032, floor = bath.layTiles({ o: [X0, 0, Z1], r: [-Math.PI / 2, 0, 0], w: X1 - X0, h: Z1 - Z0, tw: chunk, th: chunk, gap: 0, continuous: true, lift: 0.0012, out: (x, y) => { const k = 0.385 + 0.045 * (1 - x / 4.2) + 0.012 * Math.sin(x * 9 + y * 7); return [k, k + 0.016] }, to: [0.35, 0.12, 0.42], toSpin: 1.6 })
  const deckT = bath.CORNER, walls = [
    ...bath.deckFaces().map((f) => bath.layTiles({ o: [X0 + f.o[0], 0, Z0 + f.o[2]], r: [0, f.ry, 0], w: f.w, h: deckT.H, tw: chunk, th: chunk, gap: 0, continuous: true, lift: 0.006, out: (x, y) => { const k = 0.348 + 0.014 * (1 - y / 0.5) + 0.004 * Math.sin(x * 9); return [k, k + 0.018] }, to: [0, -0.35, 0.45], toSpin: 1.5 })),
    bath.layTiles({ o: [X0, deckT.H, Z0], r: [0, 0, 0], w: 1.52, h: 0.204, tw: chunk, th: 0.204, gap: 0, continuous: true, lift: 0.005, out: (x) => [0.35 + x * 0.006, 0.368 + x * 0.006], to: [0, -0.7, 0.4], toSpin: 1 }),
    bath.layTiles({ o: [X0, deckT.H, Z0 + 1.52], r: [0, Math.PI / 2, 0], w: 1.52, h: 0.204, tw: chunk, th: 0.204, gap: 0, continuous: true, lift: 0.005, out: (x) => [0.352 + x * 0.006, 0.37 + x * 0.006], to: [0, -0.7, 0.4], toSpin: 1 }),
  ]
  bath.metricInstances(stage.field(bath.tileGeo(0.009, 0), tile, [...floor.items, ...walls.flatMap((w) => w.items)], {}))
  put(stage.mesh(bath.deckTop(), tile, [X0, 0.012, Z0]), { out: [0.352, 0.366], to: [0.5, 0.5, 0.6], toRot: [0.4, 0, 0.6] })
  const tub = bath.cornerTub(stage, m.plain({ color: '#e9e6dd', rough: 0.2, clearcoat: 0.3 }), chrome); tub.position.set(X0, 0, Z0); put(tub, { out: [0.368, 0.396], to: [1.7, 1.0, 1.3], toRot: [0.25, 0.4, -0.3] })
  const carcass = new bath.Parts(stage); for (const f of bath.deckFaces()) { const s = m.surface('pine', { color: '#b28a62' }); for (const y of [0.02, 0.46]) carcass.put(s, at(box(f.w - 0.03, 0.038, 0.06), f.w / 2, y, -0.045).rotateY(f.ry).translate(...f.o)); for (let i = 0; i <= 2; i++) carcass.put(s, at(box(0.038, 0.42, 0.06, { grain: 'y' }), 0.04 + (i * (f.w - 0.08)) / 2, 0.24, -0.045).rotateY(f.ry).translate(...f.o)) }
  put(carcass.group([X0, 0, Z0]), { out: [0.385, 0.405], to: [0.8, 0.4, 0.8], toRot: [0, 0.5, 0.4] })
  // Shower stall in the south-west corner
  const stall = bath.framedStall(stage, yellowed, chrome, m.glass({ tint: '#d7d9d2', opacity: 0.3, rough: 0.28 }), m.plain({ color: '#8a8780', rough: 0.5, metal: 0.6 }))
  for (const g of [stall.base, stall.cage]) g.position.set(X0, 0, Z1 - 0.95)
  put(stall.cage, { out: [0.33, 0.356], to: [1.3, 0.7, -0.6], toRot: [0, 0.6, 0.35] }); put(stall.base, { out: [0.358, 0.385], to: [1.2, 0.6, -0.5], toRot: [0.2, 0.3, 0.35] })
  const wc = bath.oldToilet(stage, porcelain, chrome); wc.position.set(1.62, 0, 0); put(wc, { out: [0.322, 0.345], to: [0, 0.7, 1.5], toRot: [0.3, 0.5, 0] }, W.w.g)
  // Vanity wall
  const van = bath.oldVanity(stage, cream, cast, chrome, white); van.position.set(0.42, 0, 0); put(van, { out: [0.336, 0.362], to: [0, 0.6, 1.3], toRot: [0.3, 0.3, 0] }, W.s.g)
  const bulbs = m.copy(m.plain({ color: '#fff6e6', emissive: '#ffd9a0', emissiveIntensity: 9 })); stage.tween((p) => { bulbs.emissiveIntensity = p < 0.312 ? 9 : 0 })
  for (const [i, u] of [0.86, 1.66].entries()) {
    const g = new bath.Parts(stage).put(chrome, at(new THREE.TorusGeometry(0.33, 0.011, 12, 64), 0, 0, 0.018)).put(m.plain({ color: '#e9eceb', rough: 0.03, metal: 1 }), cyl(0.328, 0.328, 0.008, 64, 'z'), 0, 0, 0.012).group([u, 1.44, 0]); put(g, { out: [0.316 + i * 0.006, 0.336 + i * 0.006], to: [1.0, 0.3, 0.5], toRot: [0.3, 0.2, -0.3] }, W.s.g)
    const b = bath.globeBar(stage, chrome, bulbs); b.position.set(u, 2.0, 0); put(b, { out: [0.312 + i * 0.006, 0.33 + i * 0.006], to: [0, -0.2, 1.1], toRot: [0.6, 0, 0] }, W.s.g)
  }
  const blind = bath.miniBlind(stage, m.plain({ color: '#ddd5c2', rough: 0.55 }), WIN); put(blind, { out: [0.318, 0.336], to: [0, -0.5, 0.8], toRot: [0.6, 0, 0.3] }, W.n.g)
  // Lived-in leftovers
  const away: PartTiming = { out: [0.296, 0.318], to: [-0.7, 0.5, -0.1], toRot: [0, 0.3, 0.1] }, dressing = new bath.Parts(stage), towelA = m.surface('terry', { color: '#c9b6a6' }), towelB = m.surface('terry', { color: '#9fa8a4' }), hard = m.plain({ color: '#d7d3c8', rough: 0.4 })
  dressing.put(chrome, cyl(0.008, 0.008, 0.42, 12, 'x'), -0.3, 1.32, Z0 + 0.07); for (const k of [-0.25, 0.25]) dressing.put(chrome, cyl(0.02, 0.024, 0.07, 18, 'z'), k * 0.84 - 0.3, 1.32, Z0 + 0.036)
  dressing.put(towelA, bath.drapedTowel(0.3, 0.5, 0.42, 0.012, 0.01, 3), -0.31, 1.32, Z0 + 0.07)
  bath.foldedTowels(dressing, [towelB, towelA], 0.3, 0.22, X0 + 0.95, bath.CORNER.H + 0.012, Z0 + 1.16, 0.75)
  const [b1, c1] = bath.pumpBottle(0.15, 0.03), [b2, c2] = bath.pumpBottle(0.18, 0.026)
  dressing.put(m.plain({ color: '#7a9c86', rough: 0.3 }), b1, 1.05, 0.805, 1.56).put(white, c1, 1.05, 0.805, 1.56).put(m.plain({ color: '#c9a25f', rough: 0.25 }), b2, 0.94, 0.805, 1.62).put(hard, c2, 0.94, 0.805, 1.62)
  dressing.put(hard, softBox(0.12, 0.02, 0.08, 0.009, 3), 0.62, 0.815, 1.52).put(m.plain({ color: '#d58f95', rough: 0.5 }), softBox(0.07, 0.022, 0.045, 0.01, 3), 0.62, 0.832, 1.52).put(hard, lathe([[0, 0], [0.03, 0], [0.036, 0.09], [0.033, 0.09], [0.028, 0.006], [0, 0.006]], 28), 0.76, 0.805, 1.6)
  dressing.put(m.plain({ color: '#6d5a48', rough: 0.8 }), lathe([[0, 0], [0.1, 0], [0.13, 0.27], [0.126, 0.27], [0.098, 0.01], [0, 0.01]], 36), X0 + 0.2, 0.012, 0.62).put(m.surface('terry', { color: '#6f6e6d', scale: 2.4 }), softBox(1.25, 0.03, 0.55, 0.013, 3), 0.75, 0.024, 0.86, 0, 0.05).put(white, cyl(0.055, 0.055, 0.1, 28, 'x', 0.003), X0 + 0.13, 0.72, 0.63)
  put(dressing.group(), away)
}

/** Rough-in, board, waterproofing, mortar and the trade gear standing around. */
function construction({ ctx: { mats: m, stage }, W, put, visible, L }: Env) {
  const pine = m.surface('pine'), red = m.plain({ color: '#b3302a', rough: 0.4 }), blue = m.plain({ color: '#2c5fa8', rough: 0.4 }), copper = m.surface('brushed', { color: '#d98b5f' }), pvc = m.plain({ color: '#efede6', rough: 0.35 }), brass = m.surface('brushed', { color: '#c79a4e' }), wire = m.plain({ color: '#d9b43a', rough: 0.55 }), boxBlue = m.plain({ color: '#2f63b5', rough: 0.5 })
  const board = m.surface('cementBoard'), wet = m.surface('membrane'), ops = { n: [WIN, GOLD], s: [SHELF], w: [NICHE] }, hid = (o: THREE.Object3D) => visible(o, 0, T.done)
  // Partition, privacy screen, bench and curb in 2x lumber
  const lum: [V3, V3, 'x' | 'y' | 'z'][] = [], v = (x: number, z: number, y0 = 0.038, y1 = H - 0.04) => lum.push([[x, (y0 + y1) / 2, z], [0.038, y1 - y0, 0.089], 'y'])
  for (const y of [0.019, H - 0.019]) lum.push([[(X0 + S.x1) / 2, y, 0.48], [S.x1 - X0, 0.038, 0.089], 'x'], [[-0.89, y, 0.83], [0.089, 0.038, 0.58], 'z'])
  for (const x of [X0 + 0.02, -1.7, -1.29, -0.86]) v(x, 0.48); for (const z of [0.62, 0.86, 1.1]) lum.push([[-0.89, H / 2, z], [0.089, H - 0.076, 0.038], 'y'])
  for (const z of [S.bench - 0.03, Z0 + 0.03]) for (const y of [0.03, S.benchH - 0.03]) lum.push([[(X0 + S.x0) / 2, y, z], [1.13, 0.038, 0.06], 'x'])
  for (const x of [X0 + 0.03, -1.52, S.x0 - 0.03]) lum.push([[x, S.benchH / 2, S.bench - 0.03], [0.038, S.benchH - 0.08, 0.06], 'y'])
  for (const y of [0.02, 0.058]) lum.push([[-0.89, y, (Z0 + S.z) / 2], [0.089, 0.037, S.z - Z0], 'z'])
  for (const ax of ['x', 'y', 'z'] as const) lum.filter((l) => l[2] === ax).forEach(([p, s], i, a) => hid(put(stage.mesh(box(...s, { grain: ax, uv: [i * 0.37, i * 0.13] }), pine, p), { in: stagger(i, a.length, ax === 'y' ? 0.475 : 0.462, ax === 'y' ? 0.51 : 0.49, 0.4), from: ax === 'y' ? [0.7, 0.05, 0] : [0.6, 0.4, 0] })))
  // New subfloor and sloped mortar pan
  ;[0, 1].forEach((i) => visible(put(stage.mesh(box(1.268, 0.018, 1.108, { bevel: 0.001, uv: [i, 0.4] }), m.surface('subfloor'), [(X0 + S.x1) / 2, -0.02, Z0 + 0.555 + i * 1.11]), { in: [0.522 + i * 0.008, 0.54 + i * 0.008], from: [1.1, 0.9, 0.3], fromRot: [0, 0.2, -0.5] }), 0, T.done))
  stage.wipe(stage.mesh(deck(X0, S.bench, S.x0, S.z), m.surface('plaster', { color: '#a7a39a' }), [0, -0.004, 0]), { dir: [0, 0, 1], range: [-1.5, 0.5], in: [0.548, 0.566], rough: 0.1 })
  // Plumbing in the west wall: hot and cold to two valves, copper to the heads
  const rough = new bath.Parts(stage), z = -0.052
  for (const u of [1.8, 2.62]) {
    rough.put(red, pipe([[u - 0.3, -0.12, z], [u - 0.06, 0.12, z], [u - 0.06, 0.98, z], [u - 0.03, 0.98, z]], 0.008, 0.05)).put(blue, pipe([[u + 0.34, -0.12, z - 0.012], [u + 0.06, 0.16, z - 0.012], [u + 0.06, 0.98, z - 0.012], [u + 0.03, 0.98, z]], 0.008, 0.05))
    rough.put(brass, merge([softBox(0.09, 0.075, 0.06, 0.012, 3), at(cyl(0.026, 0.026, 0.05, 20, 'z'), 0, 0, 0.04), at(cyl(0.013, 0.013, 0.13, 14), 0, 0, 0)]), u, 0.98, z)
    rough.put(copper, pipe([[u, 1.04, z], [u, 1.12, z], [u + 0.08, 1.16, z], [u + 0.16, 1.16, -0.103], [u + 0.16, 2.18, -0.103], [u + 0.16, 2.18, 0.03]], 0.008, 0.03)).put(copper, pipe([[u + 0.045, 0.98, z], [u + 0.32, 0.98, z], [u + 0.32, 0.98, 0.03]], 0.008, 0.03)).put(pine, box(0.36, 0.089, 0.038), u, 1.115, z - 0.02).put(pine, box(0.3, 0.089, 0.038), u + 0.16, 2.18, z - 0.02)
  }
  hid(put(rough.group(), { in: [0.505, 0.527], from: [0, 0.35, 0.5] }, W.w.g))
  const drain = new bath.Parts(stage).put(pvc, pipe([[-1.82, -0.02, -0.65], [-1.82, -0.13, -0.65], [-1.6, -0.18, -0.65], [-1.5, -0.12, -0.65], [-1.3, -0.14, -0.65], [-0.8, -0.16, -0.65]], 0.027, 0.08)).put(m.surface('brushed', { color: '#c4c6c7' }), merge([bath.frame(0.075, 1.0, 0.004, 0.03).rotateX(Math.PI / 2), at(box(0.07, 0.003, 1), 0, -0.012, 0)]), -1.825, -0.012, -0.65)
  put(drain.group(), { in: [0.5, 0.52], from: [0.5, 0.6, 0] })
  // Vanity, tub and electrical rough-in
  const s = new bath.Parts(stage)
  for (const u of [0.62, 1.54]) s.put(red, pipe([[u - 0.1, -0.05, z], [u - 0.1, 0.56, z], [u - 0.1, 0.56, 0.05]], 0.008, 0.03)).put(blue, pipe([[u + 0.1, -0.05, z], [u + 0.1, 0.56, z], [u + 0.1, 0.56, 0.05]], 0.008, 0.03)).put(pvc, pipe([[u, -0.05, z], [u, 0.48, z], [u, 0.48, 0.06]], 0.022, 0.05))
  s.put(boxBlue, box(0.06, 0.1, 0.06), 2.36, 1.02, -0.04).put(boxBlue, box(0.06, 0.1, 0.06), 1.1, 1.62, -0.04).put(wire, tube([[2.36, 1.07, -0.05], [2.4, 1.5, -0.07], [2.34, 2.2, -0.06], [2.2, 2.57, -0.05]], 0.0055, { radial: 6 })).put(wire, tube([[1.1, 1.67, -0.05], [1.14, 2.1, -0.07], [1.1, 2.57, -0.05]], 0.0055, { radial: 6 })).put(wire, tube([[2.33, 1.06, -0.05], [2.1, 1.16, -0.03], [1.6, 1.6, -0.06], [1.13, 1.64, -0.04]], 0.0055, { radial: 6 }))
  hid(put(s.group(), { in: [0.512, 0.532], from: [0, 0.3, 0.5] }, W.s.g))
  batts(stage, W.n, { openings: [WIN, GOLD], in: [0.528, 0.55], coveredAt: T.done })
  // Backer board on every wall, liquid membrane in the wet zone, then thinset ahead of the tile
  drywallSheets(stage, W.n, { openings: ops.n, in: [0.545, 0.578], material: board, coveredAt: T.done }); drywallSheets(stage, W.w, { openings: ops.w, in: [0.55, 0.585], material: board, coveredAt: T.done }); drywallSheets(stage, W.s, { openings: ops.s, in: [0.556, 0.59], material: board, coveredAt: T.done })
  const core = new bath.Parts(stage), wrap = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => box(x1 - x0, y1 - y0, z1 - z0, { bevel: 0.001, grain: 'x' }).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
  core.put(board, wrap(X0, 0, S.z, S.x1, H, S.zb)).put(board, wrap(S.x0, 0, S.zb, S.x1, H, S.screen)); put(core.group(), { in: [0.566, 0.59], from: [0.8, 0, 0] })
  put(new bath.Parts(stage).put(board, wrap(X0, 0, Z0, S.x0, S.benchH, S.bench)).put(board, wrap(S.x0, 0, Z0, S.x1, S.curb, S.z)).group(), { in: [0.57, 0.592], from: [0.7, 0.3, 0] })
  // Ready-made foam recesses for the niche, the lined recess and the shelves
  for (const [f, o, a] of [[W.w, NICHE, 0.572], [W.n, GOLD, 0.566], [W.s, SHELF, 0.576]] as const) {
    const w = o[2] - o[0], h = o[3] - o[1], cx = (o[0] + o[2]) / 2, cy = (o[1] + o[3]) / 2, b = new bath.Parts(stage).put(wet, box(w, h, 0.004, { bevel: 0 }), cx, cy, -DEPTH - 0.004)
    for (const k of [-1, 1]) b.put(wet, box(w, 0.004, DEPTH, { bevel: 0 }), cx, cy + (k * (h + 0.004)) / 2, -DEPTH / 2 - 0.002).put(wet, box(0.004, h, DEPTH, { bevel: 0 }), cx + (k * (w + 0.004)) / 2, cy, -DEPTH / 2 - 0.002)
    put(b.group(), { in: [a, a + 0.016], from: [0, 0, 0.6] }, f.g)
  }
  const wetIn = { rough: 0.05, scale: 3 }, wetW = (g: THREE.BufferGeometry, t: [number, number], pos: V3, ry: number, dir: V3 = [0, 1, 0], range: [number, number] = [0, H]) => stage.wipe(skin(stage, g, wet, pos, [0, ry, 0]), { dir, range, in: t, ...wetIn })
  wetW(panel(2.22, H, [[NICHE[0] - 1.38, NICHE[1], NICHE[2] - 1.38, NICHE[3]]]), [0.594, 0.618], [X0 + 0.0008, 0, S.z], Math.PI / 2)
  wetW(panel(1.2, H), [0.592, 0.612], [X0, 0, Z0 + 0.0008], 0); wetW(panel(1.27, H), [0.6, 0.62], [S.x1, 0, S.z - 0.0012], Math.PI)
  const low = new bath.Parts(stage).put(wet, wrap(X0, 0, Z0, S.x0 + 0.001, S.benchH + 0.001, S.bench + 0.001)).put(wet, wrap(S.x0 - 0.001, 0, Z0, S.x1 + 0.001, S.curb + 0.001, S.z)).group().children[0] as THREE.Mesh
  stage.wipe(low, { dir: [-1, 0, 0], range: [0.7, 2.2], in: [0.606, 0.624], ...wetIn })
  stage.wipe(skin(stage, deck(X0, S.bench, S.x0, S.z), wet, [0, -0.002, 0]), { dir: [0, 0, -1], range: [-0.5, 1.5], in: [0.61, 0.628], ...wetIn })
  const mud = m.surface('thinset'), mudW = (f: Env['W']['n'], o: Opening[], t: [number, number]) => stage.wipe(skin(stage, panel(f.w, H, o, 0.002), mud), { dir: [0, 1, 0], range: [0, H], in: t, rough: 0.16, scale: 2.4 }, f.g)
  mudW(W.w, ops.w, [T.tileOn - 0.004, 0.695]); mudW(W.n, ops.n, [0.638, 0.71]); mudW(W.s, ops.s, [0.652, 0.725])
  stage.wipe(skin(stage, deck(X0, Z0, X1, Z1, [[X0, Z0, S.x1, S.z]]), mud, [0, 0.0005, 0]), { dir: [1, 0, 0], range: [X0, X1], in: [0.692, 0.742], rough: 0.14, scale: 2.4 })
  // Trade gear
  const gear = (o: THREE.Object3D, p: V3, ry: number, a: number, b: number) => { o.position.set(...p); o.rotation.y = ry; put(o, { in: [a, a + 0.016], out: [b, b + 0.016], from: [0.5, 0.6, 0], to: [0.7, 0.6, 0] }) }
  gear(job.trashBag(stage), [1.55, 0, -1.35], 0, 0.345, 0.44); gear(job.trashBag(stage, 2.4), [1.1, 0, -1.45], 1, 0.362, 0.44)
  gear(job.debris(stage, 0.62, 70, 5, ['drywall', 'wood']), [0.35, 0, -0.75], 0, 0.372, 0.446)
  gear(job.shopVac(stage), [1.35, 0, 1.25], 2.4, 0.425, 0.5); gear(job.ladder(stage), [0.15, 0, 1.2], 2.7, 0.43, 0.535); gear(job.workLight(stage, 1.5), [1.35, 0, -1.45], -0.9, 0.44, 0.75)
  gear(job.bucket(stage, '#d8622a'), [-0.32, 0, -1.3], 0.5, 0.45, 0.6); gear(job.drill(stage), [-0.42, 0, 0.3], 0.7, 0.47, 0.565); gear(job.sawhorses(stage, 1.0, 'lumber'), [0.55, 0, -1.2], 0.1, 0.452, 0.52)
  gear(job.bucket(stage, '#2f7472', { mud: '#3f8f8b' }), [-0.45, 0, 0.1], 0.5, 0.585, 0.628); gear(job.bucket(stage, '#c23a2c', { mud: '#a9a49b' }), [-0.4, 0, -0.95], 0.2, 0.62, 0.692)
  const cartons = new bath.Parts(stage), card = m.surface('kraft', { color: '#e9d6b8' }); for (let i = 0; i < 4; i++) cartons.put(i === 3 ? m.surface('porcelain', L.stone) : card, box(1.22, i === 3 ? 0.009 : 0.05, 0.62, { bevel: 0.002 }), 0, i === 3 ? 0.158 : 0.028 + i * 0.053, 0, 0, i * 0.02)
  gear(cartons.group(), [0.95, 0, 1.2], 0.04, 0.6, 0.692)
}

/** Permanent finishes in the order the trades install them. */
function finish(env: Env) {
  const { ctx: { mats: m, stage, density }, L, W, put, gold, brass, white, porcelain } = env
  const stone = m.surface('porcelain', L.stone), groutC = L.stone.cA ? '#3a3836' : '#c4b8a8', tint = ['#ffffff', '#f6f1ea', '#faf6f0', '#efe9e0'], P2 = Math.PI / 2
  const seq = (a: number, b: number, w: number, h: number) => (x: number, y: number): [number, number] => { const k = (Math.floor(y / 0.6) + x / w) / Math.ceil(h / 0.6), d = (b - a) * 0.24, s = a + Math.min(1, Math.max(0, k)) * (b - a - d); return [s, s + d] }
  const big = { tw: 1.2, th: 0.6, shift: 0.5, lift: 0.0065, tint, from: [0, 0.12, 0.7] as V3 }
  const wall = (o: V3, ry: number, w: number, h: number, t: [number, number], more: Partial<bath.TileArea> = {}) => bath.layTiles({ ...big, o, r: [0, ry, 0], w, h, in: seq(t[0], t[1], w, h), ...more })
  const flat = (x0: number, z1: number, w: number, d: number, t: [number, number], more: Partial<bath.TileArea> = {}) => bath.layTiles({ ...big, o: [x0, 0, z1], r: [-P2, 0, 0], w, h: d, in: seq(t[0], t[1], w, d), from: [0, 0, 0.55], ...more })
  const sets = L.classic ? [] : [
    wall([X0, 0, Z1], P2, Z1 - Z0, H, [T.tileOn, 0.7], { holes: [NICHE], x0: 0.42, seed: 11 }),
    wall([X0, 0, Z0], 0, X1 - X0, H, [0.645, 0.715], { holes: [WIN, GOLD], x0: 0.3, seed: 12 }),
    wall([X1, 0, Z1], Math.PI, X1 - X0, H, [0.66, 0.728], { holes: [SHELF], x0: 0.7, seed: 13 }),
    wall([S.x1, 0, S.z], Math.PI, S.x1 - X0, H, [0.652, 0.7], { seed: 14 }), wall([X0, 0, S.zb], 0, S.x0 - X0, H, [0.66, 0.71], { seed: 15 }), wall([S.x0, 0, S.zb], -P2, S.screen - S.zb, H, [0.67, 0.71], { seed: 16 }), wall([S.x0, 0, S.screen], 0, S.x1 - S.x0, H, [0.69, 0.72], { seed: 17, shift: 0 }),
    wall([X0, 0, S.bench], 0, S.x0 - X0, S.benchH, [0.655, 0.675], { seed: 18 }), wall([S.x0, 0, S.bench], P2, S.bench - Z0, S.benchH, [0.66, 0.675], { seed: 24, shift: 0 }), wall([S.x1, 0, S.z], P2, S.z - Z0, S.curb, [0.68, 0.7], { seed: 19, x0: 0.5 }), wall([S.x0, 0, Z0], -P2, S.z - Z0, S.curb, [0.68, 0.7], { seed: 20 }),
    // Niche lining
    wall([X0 - DEPTH, NICHE[1], Z1 - NICHE[0]], P2, NICHE[2] - NICHE[0], NICHE[3] - NICHE[1], [0.69, 0.705], { seed: 21, tw: 1.9, shift: 0, lift: 0.0045 }),
  ]
  const top = (y: number, a: bath.TileSet) => a.items.map((i) => ({ ...i, p: [i.p[0], y + i.p[1], i.p[2]] as V3 }))
  const tops = L.classic ? [] : [...top(S.benchH, flat(X0, S.bench, S.x0 - X0, S.bench - Z0, [0.675, 0.69], { seed: 22 })), ...top(S.curb, bath.layTiles({ ...big, o: [S.x1 + 0.011, 0, S.z], r: [-P2, 0, P2], w: S.z - Z0, h: 0.142, in: () => [0.69, 0.705], from: [0, 0, 0.4], seed: 23, shift: 0 }))]
  if (!L.classic) {
    const walls = bath.metricInstances(stage.field(bath.tileGeo(), stone, [...sets.flatMap((s) => s.items), ...tops])).material as LitMaterial
    // The cube map shows the old room, then the lit one: keep it faint on polished tile until the lights are on
    stage.tween((p) => { walls.envMapIntensity = 0.1 + 0.6 * smooth(seg(p, ...T.lights)) })
  }
  // Floors
  const showerFloor = flat(X0, S.z, S.x0 - X0, S.z - S.bench, [0.684, 0.702], { tw: 0.575, th: 1.2, shift: 0, holes: [[0.24, 0.57, 0.31, 1.57]], seed: 25 }), drainCover = flat(X0 + 0.247, S.z - 0.577, 0.056, 0.986, [0.705, 0.712], { tw: 0.056, th: 0.986, shift: 0, seed: 26 })
  const mainFloor = flat(X0, Z1, X1 - X0, Z1 - Z0, [0.7, 0.75], { holes: [[0, Z1 - S.zb, S.x1 - X0, 9], [S.x0 - X0, Z1 - S.screen, S.x1 - X0, Z1 - S.zb]], x0: 0.33, y0: 0.2, seed: 27 })
  const floorMat = L.classic ? m.surface('hexMarble') : m.copy(stone)
  let floorMesh: THREE.Mesh
  if (L.classic) { floorMesh = put(skin(stage, deck(X0, Z0, X1, Z1), floorMat, [0, FACE, 0])) } else floorMesh = bath.metricInstances(stage.field(bath.tileGeo(), floorMat, [...showerFloor.items, ...drainCover.items, ...mainFloor.items]))
  if (density >= 1 && !L.classic) {
    const sheen = new bath.PlanarReflection(new THREE.PlaneGeometry(X1 - X0, Z1 - Z0), stage, { floor: true, res: 1024, soft: 1.2 })
    sheen.rotation.x = -P2; sheen.position.y = FACE + 0.0008; put(sheen)
    // The planar image replaces the cube-map sheen once the floor is clean
    stage.tween((p) => { const k = smooth(seg(p, 0.775, 0.8)); sheen.visible = k > 0; sheen.material.uniforms.k.value = k; (floorMesh.material as LitMaterial).envMapIntensity = 0.1 * (1 - k) })
  }
  // Red levelling clips, pulled before grouting
  const clipItems = [...sets.slice(0, 4).map((s, k) => ({ s, t: [[T.tileOn, 0.7], [0.645, 0.715], [0.66, 0.728], [0.652, 0.7]][k], w: [3.6, 4.2, 4.2, 1.27][k], h: H })), { s: mainFloor, t: [0.7, 0.75], w: 4.2, h: 3.6 }].flatMap(({ s, t, w, h }) => s.clips.map((c, i): FieldItem => { const a = seq(t[0], t[1], w, h)(c.cx, c.cy)[1], k = 0.752 + 0.012 * ((i * 0.618) % 1); return { p: c.p, r: c.r, in: [a, a + 0.004], out: [k, k + 0.006], to: [0, -0.12, 0] } }))
  if (clipItems.length) { stage.field(bath.clipWedge(), m.plain({ color: '#b4231c', rough: 0.42 }), clipItems, { castShadow: false }); stage.field(bath.clipStrap(), m.plain({ color: '#e9e7e1', rough: 0.5 }), clipItems, { castShadow: false }) }
  // Grout, just below the tile face
  if (!L.classic) {
    const grout = m.surface('drywall', { color: groutC }), gz = FACE - 0.0014, g = (f: Env['W']['n'], o: Opening[], dir: V3, range: [number, number]) => stage.wipe(skin(stage, panel(f.w, H, o, gz), grout), { dir, range, in: T.grout, rough: 0.1 }, f.g)
    g(W.w, [NICHE], [0, 1, 0], [0, H]); g(W.n, [WIN, GOLD], [1, 0, 0], [X0, X1]); g(W.s, [SHELF], [-1, 0, 0], [-X1, -X0])
    stage.wipe(skin(stage, deck(X0, Z0, X1, Z1, [[S.x0, S.zb, S.x1, S.screen], [-1.861, -1.15, -1.789, -0.15]]), grout, [0, gz, 0]), { dir: [1, 0, 0], range: [X0, X1], in: T.grout, rough: 0.1 })
    const box6 = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => box(x1 - x0, y1 - y0, z1 - z0, { bevel: 0 }).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
    put(stage.mesh(merge([box6(X0, 0, S.z - gz, S.x1 - 0.002, H, S.zb + gz), box6(S.x0 - gz, 0, S.zb, S.x1 - 0.002, H, S.screen + gz), box6(X0, 0, Z0, S.x0, S.benchH + gz, S.bench + gz), box6(S.x0 - gz, 0, Z0, S.x1 + gz, S.curb + gz, S.z)]), grout), { in: [0.7525, 0.753] })
  } else {
    const sub = m.surface('subway'), paint = m.surface('drywall', { color: '#dfe3e2' })
    W.w.g.add(skin(stage, panel(W.w.w, H, [NICHE], FACE), sub)); W.n.g.add(skin(stage, panel(W.n.w, H, [WIN, GOLD], FACE), sub)); W.s.g.add(skin(stage, panel(W.s.w, H, [SHELF], FACE), paint))
    const b = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => box(x1 - x0, y1 - y0, z1 - z0, { bevel: 0.002, grain: Math.abs(z1 - z0) > Math.abs(x1 - x0) ? 'z' : 'x' }).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), q = m.surface('quartzWhite')
    put(stage.mesh(merge([b(X0, 0, S.z - FACE, S.x0, H, S.zb + FACE), b(S.x0 - FACE, 0, S.z - FACE, S.x1 + FACE, H, S.screen + FACE), b(X0, 0, Z0, S.x0 + FACE, S.benchH, S.bench + FACE), b(S.x0 - FACE, 0, Z0, S.x1 + FACE, S.curb, S.z)]), sub))
    // Caulked inside corners and ceiling line
    const c = 0.017, run = (x0: number, z0: number, x1: number, z1: number, y = H - 0.004) => b(x0 - c / 2, y - c / 2, z0 - c / 2, x1 + c / 2, y + c / 2, z1 + c / 2), f = FACE + 0.001, up = (x: number, z: number) => b(x - c / 2, 0, z - c / 2, x + c / 2, H, z + c / 2)
    put(stage.mesh(merge([run(X0, Z0 + f, X1, Z0 + f), run(X0 + f, Z0, X0 + f, Z1), run(X0, Z1 - f, X1, Z1 - f), run(X0, S.z - f, S.x1, S.z - f), run(S.x1 + f, S.z, S.x1 + f, S.screen), run(S.x0, S.screen + f, S.x1, S.screen + f), up(X0 + f, Z0 + f), up(X0 + f, S.z - f), up(X0 + f, Z1 - f)]), white))
    put(stage.mesh(merge([b(X0, S.benchH, Z0, S.x0 + 0.025, S.benchH + 0.02, S.bench + 0.025), b(S.x0 - 0.02, S.curb, Z0, S.x1 + 0.02, S.curb + 0.02, S.z)]), q))
    put(stage.mesh(plane(NICHE[2] - NICHE[0], NICHE[3] - NICHE[1]), q, [(NICHE[0] + NICHE[2]) / 2, (NICHE[1] + NICHE[3]) / 2, -DEPTH + 0.002]), {}, W.w.g)
  }
  // The open east side is never seen directly, only in the mirror and in bounced light
  stage.wipe(skin(stage, panel(W.e.w, H, [], 0.001), L.classic ? m.surface('drywall', { color: '#dfe3e2' }) : stone), { dir: [0, 1, 0], range: [0, H], in: [0.7, 0.74], rough: 0.02 }, W.e.g)
  // The painted walls of the classic bath get a baseboard, tiled ones do not
  if (L.classic) put(stage.mesh(crownRun([[X1 - 0.001, Z0 + FACE], [X1 - 0.001, Z1 - FACE], [X0 + FACE, Z1 - FACE]], FACE, PROFILES.base.slice(1)), white), { in: [0.755, 0.77], from: [0, 0.2, -0.4] })
  // Edge trims, niche returns and drain frame
  const trim = new bath.Parts(stage), [nx0, ny0, nx1, ny1] = NICHE, nw = nx1 - nx0, nh = ny1 - ny0, D = DEPTH + FACE, ret = L.classic ? m.surface('quartzWhite') : stone
  for (const y of [ny0, ny1]) trim.put(ret, box(nw, 0.006, D - 0.002, { bevel: 0 }), (nx0 + nx1) / 2, y, -DEPTH + D / 2 - 0.001)
  for (const x of [nx0, nx1]) trim.put(ret, box(0.006, nh, D - 0.002, { bevel: 0, grain: 'y' }), x, (ny0 + ny1) / 2, -DEPTH + D / 2 - 0.001)
  trim.put(brass, bath.frame(nw + 0.02, nh + 0.02, 0.011, 0.006), (nx0 + nx1) / 2, (ny0 + ny1) / 2, FACE + 0.0005)
  put(trim.group(), { in: [0.768, 0.782], from: [0, 0, 0.35] }, W.w.g)
  const corner = new bath.Parts(stage), v = (x: number, z: number) => corner.put(brass, box(0.0125, H, 0.0125, { bevel: 0.001, grain: 'y' }), x, H / 2, z)
  v(S.x1 + 0.0055, S.z - 0.0055); v(S.x1 + 0.0055, S.screen + 0.0055); v(S.x0 - 0.0055, S.screen + 0.0055)
  corner.put(brass, box(S.x0 - X0, 0.0125, 0.0125, { bevel: 0.001 }), (X0 + S.x0) / 2, S.benchH + 0.0055, S.bench + 0.0055)
  corner.put(brass, bath.frame(0.07, 1.0, 0.004, 0.006).rotateX(P2), -1.825, FACE - 0.0025, -0.65)
  put(corner.group(), { in: [0.77, 0.784], from: [0.3, 0.2, 0] })
  const lined = new bath.Parts(stage); bath.linedNiche(lined, brass, GOLD, DEPTH); put(lined.group(), { in: [0.772, 0.786], from: [0, 0, 0.4] }, W.n.g)
  const shelf = new bath.Parts(stage); bath.linedNiche(shelf, brass, SHELF, DEPTH, [0.27, 0.535]); put(shelf.group(), { in: [0.774, 0.788], from: [0, 0, 0.4] }, W.s.g)
  // Slat screen: black felt first, battens one by one
  if (!L.classic) {
    const felt = m.plain({ color: '#0d0c0b', rough: 1 }), wood = m.surface(L.slat, { color: L.slatTint, turn: false }), w0 = S.z + 0.022, w1 = S.screen - 0.022, n = 16, pitch = (w1 - w0) / n, wall2 = 1.215
    put(stage.mesh(box(0.009, H, w1 - w0, { bevel: 0 }), felt, [S.x1 + 0.0045, H / 2, (w0 + w1) / 2]), { in: [0.776, 0.788], from: [0.6, 0, 0] })
    put(stage.mesh(box(0.009, H - wall2, Z1 - S.zb - 0.03, { bevel: 0 }), felt, [X0 + FACE + 0.0045, (H + wall2) / 2, (Z1 + S.zb) / 2]), { in: [0.776, 0.788], from: [0.6, 0, 0] })
    const items: FieldItem[] = Array.from({ length: n }, (_, i) => ({ p: [S.x1 + 0.0195, H / 2, w0 + (i + 0.5) * pitch], s: [1, H - 0.002, 1], in: stagger(i, n, 0.786, 0.816, 0.18), uv: [i * 0.53, i * 0.171] }))
    const m2 = 29, p2 = (Z1 - S.zb - 0.03) / m2; for (let i = 0; i < m2; i++) items.push({ p: [X0 + FACE + 0.0195, (H + wall2) / 2, S.zb + 0.015 + (i + 0.5) * p2], s: [1, H - wall2 - 0.002, 1], in: stagger(i, m2, 0.782, 0.806, 0.18), uv: [i * 0.37, i * 0.233] })
    const slat = box(0.021, 1, 0.027, { bevel: 0.0014, grain: 'y' })
    slatField(env, slat, wood, items)
  }
  // Vanity wall
  const top2 = m.plain({ color: '#f6f5f2', rough: 0.16, clearcoat: 0.5 }), van = bath.vanity(stage, { wood: L.vanity, top: L.classic ? m.surface('quartzWhite') : top2, pull: L.pull, metal: gold, shaker: L.classic, topT: L.classic ? 0.032 : 0.085 }); van.position.set(0.19, FACE, FACE)
  put(van, { in: [0.79, 0.812], from: [0, 0.35, 1.2] }, W.s.g)
  const taps = new bath.Parts(stage); for (const k of [0.25, 0.75]) taps.put(gold, bath.faucet(), 0.19 + k * 1.83, 0.86 + FACE, FACE + 0.075); put(taps.group(), { in: [0.826, 0.84], from: [0, 0.3, 0.2] }, W.s.g)
  mirror(env)
  // Tub under the window, lowered on straps
  const lower: PartTiming = { in: [0.796, 0.828], from: [0.05, 1.3, 0.45], fromRot: [0, -0.35, 0.04] }, tub = bath.slipperTub(stage, porcelain, gold); tub.position.set(0.66, FACE, -1.25); put(tub, lower)
  const strap = stage.mesh(merge([-0.45, 0.45].flatMap((x) => [-1, 1].map((k) => at(box(0.045, 2.4, 0.002, { bevel: 0 }), x, 1.55, k * 0.21, k * 0.17)))), m.plain({ color: '#1f5fbf', rough: 0.7 }), [0.66, FACE, -1.25]); put(strap, { ...lower, out: [0.828, 0.838], to: [0, 2.4, 0] })
  const fill = bath.tubFiller(stage, gold); fill.position.set(0.02, FACE, -0.745); fill.rotation.y = Math.PI; put(fill, { in: [0.83, 0.844], from: [0, 0.4, 0.3] })
  // Shower glass slides in from the opening side
  const glass = new THREE.Group(), gL = 1.285, gH = 2.02, gy = S.curb + FACE + 0.012, gz = Z0 + FACE + 0.006 + gL / 2, clear = m.glass({ opacity: 0.07, tint: '#e4efe9' }), edge = m.plain({ color: '#8fb8a8', rough: 0.1, opacity: 0.55 })
  glass.add(stage.mesh(box(0.01, gH, gL, { bevel: 0.0005 }), clear, [0, gH / 2, 0]), stage.mesh(merge([at(box(0.0102, gH, 0.002, { bevel: 0 }), 0, gH / 2, gL / 2), at(box(0.0102, 0.002, gL, { bevel: 0 }), 0, gH, 0)]), edge)); glass.children.forEach((c) => (c.castShadow = false)); glass.position.set(-0.89, gy, gz)
  put(glass, { in: [0.812, 0.834], from: [0.0, 0.02, 1.7] })
  const chan = new bath.Parts(stage).put(gold, merge([at(box(0.02, 0.014, gL), 0, 0, 0), at(box(0.02, gH, 0.014), 0, gH / 2, -gL / 2)]), -0.89, gy, gz).put(gold, box(-0.89 - X0 + 0.02, 0.018, 0.018, { bevel: 0.002 }), (X0 - 0.89 + 0.01) / 2, gy + gH + 0.004, gz + gL / 2 - 0.05).put(gold, box(0.03, 0.05, 0.04, { bevel: 0.002 }), -0.89, gy + gH - 0.01, gz + gL / 2 - 0.05).put(gold, box(0.006, 0.05, 0.05), X0 + FACE + 0.003, gy + gH + 0.004, gz + gL / 2 - 0.05)
  put(chan.group(), { in: [0.804, 0.816], from: [0, 0.2, 0.3] })
  // Shower fixtures, towel warmer, toilet
  const fx = new bath.Parts(stage), nozzle = m.plain({ color: '#2a2622', rough: 0.7 }); for (const u of [1.8, 2.62]) { bath.rainHead(fx, gold, nozzle, u + 0.16, 2.18, FACE); bath.valveTrim(fx, gold, u, 0.95, FACE); bath.handShower(fx, gold, u + 0.32, 0.98, FACE) } put(fx.group(), { in: [0.824, 0.842], from: [0, 0, 0.45] }, W.w.g)
  const warm = new THREE.Group(), tw = bath.towelWarmer(stage, brass); warm.add(tw); warm.position.set(1.7, 1.36, FACE); put(warm, { in: [0.828, 0.844], from: [0, 0, 0.5] }, W.n.g)
  const wc = bath.smartToilet(stage, porcelain, m.plain({ color: '#0b0b0c', rough: 0.3 }), gold); wc.position.set(Z1 - 1.17, FACE, FACE); put(wc, { in: [0.822, 0.84], from: [0, 0.4, 0.9] }, W.w.g)
  put(bath.shutters(stage, white, WIN), { in: [0.836, 0.85], from: [0, 0, 0.5] }, W.n.g)
  const plates = new bath.Parts(stage).put(white, plate('switch'), 2.30, 1.06, FACE).put(white, plate('switch'), 2.38, 1.06, FACE); put(plates.group(), { in: [0.83, 0.842], from: [0, 0, 0.2] }, W.s.g)
}

function slatField({ ctx: { stage } }: Env, g: THREE.BufferGeometry, wood: LitMaterial, items: FieldItem[]) {
  const f = stage.field(g, wood, items, { from: [0.55, 0, 0.1] })
  // Unit-height batten: stretch the grain coordinate with the length
  bath.metricLength(f)
}

/** Backlit mirror with a frosted light band; a true planar reflection on capable devices. */
function mirror({ ctx: { mats: m, stage, density }, W, put }: Env) {
  const w = 1.65, h = 0.88, g = new THREE.Group(), glow = m.copy(m.plain({ color: '#fdf6ea', rough: 0.4, emissive: '#ffe2bd', emissiveIntensity: 5 }))
  stage.tween((p) => { glow.emissiveIntensity = 5.5 * seg(p, ...T.lights) })
  g.add(stage.mesh(box(w, h, 0.026, { bevel: 0.002 }), m.plain({ color: '#e9eceb', rough: 0.03, metal: 1 }), [0, 0, 0.016]))
  const band = stage.mesh(bath.frame(w - 0.07, h - 0.07, 0.034, 0.0012, 0), glow, [0, 0, 0.0305]); band.castShadow = false; g.add(band)
  if (density >= 0.7) { const r = new bath.PlanarReflection(new THREE.PlaneGeometry(w - 0.002, h - 0.002), stage, { res: 1024, tint: '#eef1ef' }); r.position.z = 0.0296; g.add(r) } else g.add(stage.mesh(plane(w, h), m.plain({ color: '#e9eceb', rough: 0.02, metal: 1 }), [0, 0, 0.0296]))
  g.position.set(1.105, 1.58, FACE); put(g, { in: [0.808, 0.824], from: [0, 0.1, 0.9] }, W.s.g)
}

/** Can lights, exhaust grille and the visible LED tape, plus the line lights that go with them. */
function ledPlan({ ctx: { mats: m, stage }, put, L }: Env): bath.Strip[] {
  const warm = '#ffdab0', on = (p: number) => smooth(seg(p, ...T.lights)), test = (p: number) => Math.max(on(p), 0.75 * smooth(seg(p, 0.786, 0.792)) * (1 - smooth(seg(p, 0.8, 0.806)))), tape = m.copy(m.plain({ color: '#fff4e2', emissive: warm, emissiveIntensity: 1 })), lens = m.copy(m.plain({ color: '#ffffff', emissive: '#ffdfb8', emissiveIntensity: 1 }))
  stage.tween((p) => { tape.emissiveIntensity = 11 * test(p); lens.emissiveIntensity = 0.05 + 13 * on(p) })
  const t = new bath.Parts(stage), out: bath.Strip[] = [], line = (a: V3, b: V3, power: number, face?: V3, r = 0.006, show = true) => {
    const s: V3 = [Math.abs(b[0] - a[0]) + r, Math.abs(b[1] - a[1]) + r, Math.abs(b[2] - a[2]) + r]; if (show) t.put(tape, box(...s, { bevel: 0 }), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2)
    out.push({ a, b, color: warm, power, face, on: test })
  }
  const nz0 = Z1 - NICHE[2] + 0.01, nz1 = Z1 - NICHE[0] - 0.01, nx = X0 - DEPTH + 0.028
  line([nx, NICHE[3] - 0.008, nz0], [nx, NICHE[3] - 0.008, nz1], 0.6, [0.1, -1, 0])
  line([X0 + GOLD[0] + 0.01, GOLD[3] - 0.008, Z0 - DEPTH + 0.02], [X0 + GOLD[2] - 0.01, GOLD[3] - 0.008, Z0 - DEPTH + 0.02], 0.5, [0, -1, 0.1])
  if (!L.classic) { line([S.x1 + 0.012, 0.02, S.z + 0.012], [S.x1 + 0.012, H - 0.02, S.z + 0.012], 0.13, undefined, 0.007); line([S.x1 + 0.012, 0.02, S.screen - 0.012], [S.x1 + 0.012, H - 0.02, S.screen - 0.012], 0.11, undefined, 0.007); line([X0 + 0.05, H - 0.02, S.zb + 0.05], [X0 + 0.05, H - 0.02, Z1 - 0.05], 0.35, [0, -1, 0]) }
  const sx0 = X1 - SHELF[2] + 0.01, sx1 = X1 - SHELF[0] - 0.01, sz = Z1 + DEPTH - 0.02; line([sx0, SHELF[3] - 0.008, sz], [sx1, SHELF[3] - 0.008, sz], 0.42, [0, -1, -0.1]); line([sx0, SHELF[1] + 0.52, sz], [sx1, SHELF[1] + 0.52, sz], 0.3, [0, -1, -0.1])
  // Toe-kick glow and the mirror's halo
  line([X1 - 0.24, 0.1, Z1 - 0.44], [X1 - 1.97, 0.1, Z1 - 0.44], 0.34, [0, -1, -0.3], 0.006)
  const my = 1.58, mu0 = X1 - 0.3, mu1 = X1 - 1.91; line([mu0, my + 0.4, Z1 - 0.06], [mu1, my + 0.4, Z1 - 0.06], 0.34, undefined, 0.006, false); line([mu0, my - 0.4, Z1 - 0.06], [mu1, my - 0.4, Z1 - 0.06], 0.34, undefined, 0.006, false)
  const g = t.group(); put(g, { in: [0.78, 0.788], from: [0.2, 0, 0] });
  for (const [i, [x, z]] of CANS.entries()) { const c = canLight(stage, 0.06); (c.userData.lens as THREE.Mesh).material = lens; c.position.set(x, H - 0.0015, z); put(c, { in: [0.79 + i * 0.002, 0.8 + i * 0.002], from: [0, -0.35, 0] }) }
  return out
}
const CANS: [number, number][] = [[-1.72, -1.45], [-1.72, 0.12], [-1.72, 1.17], [-0.2, -1.2], [1.35, -1.2], [-0.2, 0.75], [0.62, 0.75], [1.45, 0.75]]

/** Towels, plants and bottles. */
function styling({ ctx: { mats: m, stage }, W, L, put, gold, brass }: Env) {
  const terry = m.surface('terry', { color: L.towel }), sand = m.surface('terry', { color: '#c8b49a' }), oak = m.surface(L.slat === 'walnut' ? 'walnut' : 'oakNatural', { color: '#f3dcc2' }), ceramic = m.plain({ color: '#e7e1d6', rough: 0.55 }), amber = m.plain({ color: '#6b3a17', rough: 0.08, clearcoat: 1 }), black = m.plain({ color: '#171615', rough: 0.45 }), wax = m.plain({ color: '#f2e9d8', rough: 0.5 })
  const at0 = (i: number): PartTiming => ({ in: [0.848 + i * 0.004, 0.864 + i * 0.004], from: [0, 0.22, 0] })
  // Stool with folded towels at the tub, tray across the rim
  const st = new bath.Parts(stage).put(oak, bath.stool(0.43, 0.16)); bath.foldedTowels(st, [terry, sand, terry], 0.25, 0.19, 0, 0.43, 0, 0.3); put(st.group([-0.42, FACE, -0.64]), at0(0))
  const tray = new bath.Parts(stage).put(oak, softBox(0.17, 0.016, 0.86, 0.006, 2, 'z'), 0, 0, 0)
  tray.put(ceramic, lathe([[0, 0], [0.036, 0], [0.04, 0.004], [0.04, 0.075], [0.036, 0.075], [0.035, 0.05], [0, 0.05]], 32), 0.01, 0.009, 0.14).put(wax, cyl(0.034, 0.034, 0.012, 24), 0.01, 0.062, 0.14).put(black, softBox(0.12, 0.018, 0.17, 0.003, 2), 0, 0.018, -0.08, 0, 0.12).put(ceramic, box(0.114, 0.013, 0.164), 0.003, 0.018, -0.08, 0, 0.12)
  put(tray.group([0.86, FACE + 0.596, -1.25]), at0(1))
  // Towels on the warmer
  const tw = new bath.Parts(stage).put(terry, bath.drapedTowel(0.36, 0.44, 0.40, 0.014, 0.012, 2), 1.7, 1.36 + 0.668 + 0.004, FACE + 0.085); put(tw.group(), at0(2), W.n.g)
  // Niche bottles, bench towel
  const nb = new bath.Parts(stage), y = NICHE[1] + 0.004, z = -DEPTH + 0.05
  ;[[3.12, 0.17, 0.03, 0], [3.21, 0.17, 0.03, 0], [3.29, 0.12, 0.034, 1], [1.78, 0.15, 0.033, 1]].forEach(([u, h, r, k]) => { const [b, c] = bath.pumpBottle(h, r); nb.put(k ? ceramic : amber, b, u, y, z).put(k ? brass : black, c, u, y, z) })
  nb.put(ceramic, lathe([[0, 0], [0.03, 0], [0.036, 0.008], [0.037, 0.055], [0.033, 0.055], [0.031, 0.012], [0, 0.012]], 32), 1.92, y, z)
  put(nb.group(), at0(3), W.w.g)
  const bt = new bath.Parts(stage); bath.foldedTowels(bt, [sand, terry], 0.32, 0.22, -1.25, S.benchH + FACE, -1.63, 0.06, 5); put(bt.group(), at0(3))
  // Vanity top: tray, soaps, vase with eucalyptus, hand towel
  const vy = 0.86 + FACE + 0.001, vt = new bath.Parts(stage)
  vt.put(brass, softBox(0.24, 0.012, 0.12, 0.005, 2), 1.02, vy + 0.006, 1.68)
  ;[[0.96, 0.15, 0.03, 0], [1.04, 0.15, 0.03, 0]].forEach(([x, h, r]) => { const [b, c] = bath.pumpBottle(h, r); vt.put(amber, b, x, vy + 0.012, 1.68).put(gold, c, x, vy + 0.012, 1.68, 0, Math.PI) })
  vt.put(ceramic, lathe([[0, 0], [0.042, 0], [0.056, 0.012], [0.068, 0.035], [0.074, 0.065], [0.072, 0.1], [0.06, 0.135], [0.044, 0.162], [0.034, 0.182], [0.03, 0.205], [0.035, 0.22], [0.026, 0.22], [0.024, 0.2], [0, 0.19]], 44), 0.2, vy, 1.62)
  bath.foldedTowels(vt, [sand, terry], 0.2, 0.15, 1.72, vy, 1.45, 0.2, 9)
  put(vt.group(), at0(4))
  const sp = bath.sprigs(7, 0.44), leaf = m.plain({ color: '#c3cfba', rough: 0.6, side: THREE.DoubleSide }), sg = new THREE.Group(); sg.add(stage.mesh(sp.stem, m.plain({ color: '#6f6b4d', rough: 0.7 }))); stage.field(bath.coinLeaf(), leaf, sp.leaves, {}, sg); sg.position.set(0.2, vy + 0.2, 1.62); put(sg, at0(5))
  // Shelf contents
  const sh = new bath.Parts(stage), shx = 2.36, sy = SHELF[1]; bath.foldedTowels(sh, [terry, terry], 0.2, 0.07, shx, sy + 0.006, -0.03, 0, 3)
  ;[[shx - 0.06, 0.13, 0.024], [shx + 0.01, 0.1, 0.028], [shx + 0.075, 0.14, 0.022]].forEach(([u, h, r], i) => sh.put(i === 1 ? ceramic : amber, lathe([[0, 0], [r, 0], [r, h * 0.7], [r * 0.5, h * 0.82], [r * 0.5, h], [0, h]], 28), u, sy + 0.275, -0.03)); sh.put(ceramic, lathe([[0, 0], [0.03, 0], [0.045, 0.05], [0.04, 0.05], [0.028, 0.006], [0, 0.006]], 32), shx, sy + 0.54, -0.03)
  put(sh.group(), at0(4), W.s.g)
  // Snake plant by the tub, soft bath mat
  const pot = new THREE.Group(); pot.add(stage.mesh(lathe([[0, 0], [0.105, 0], [0.12, 0.02], [0.135, 0.2], [0.13, 0.23], [0.12, 0.23], [0.12, 0.205], [0, 0.205]], 44), ceramic), stage.mesh(cyl(0.118, 0.118, 0.01, 28), m.plain({ color: '#2b2118', rough: 1 }), [0, 0.203, 0])); const leaves = new THREE.Group(); leaves.position.y = 0.2; pot.add(leaves)
  stage.field(bath.bladeGeo(), m.surface('bladeLeaf', { side: THREE.DoubleSide }), bath.snakePlant(), {}, leaves); pot.position.set(-0.52, FACE, -1.5); put(pot, at0(1))
  put(stage.mesh(softBox(0.86, 0.022, 0.54, 0.01, 3), m.surface('terry', { color: '#ddd2c0', scale: 1.5 }), [0.78, FACE + 0.012, -0.4]), at0(2))
}

function story(ex: number): SceneInstance {
  const day = '#e6efff'
  return {
    camera: [
      { p: 0, pos: [3.0, 1.6, 0.9], look: [-1.0, 0.92, -0.25], fov: 48, blur: 0.05, exposure: 1.85 },
      { p: 0.14, pos: [2.75, 1.6, 0.75], look: [-1.0, 0.9, -0.3], exposure: 1.85 },
      { p: 0.25, pos: [2.55, 1.95, 0.7], look: [-0.7, 0.35, -0.3], exposure: 1.8 },
      { p: 0.36, pos: [2.6, 1.7, 0.75], look: [-0.9, 0.75, -0.3], exposure: 2.1 },
      { p: 0.45, pos: [2.0, 1.75, 0.55], look: [-1.5, 0.55, -0.55], exposure: 2.2 },
      { p: 0.55, pos: [1.5, 1.6, 0.25], look: [-2.0, 1.0, -0.65], exposure: 2.2 },
      { p: 0.66, pos: [1.3, 1.5, 0.0], look: [-2.0, 1.1, -0.72], exposure: 2.2 },
      { p: 0.75, pos: [2.2, 1.6, 0.6], look: [-1.0, 0.95, -0.35], exposure: 2.2 },
      { p: 0.84, pos: [2.7, 1.55, 0.7], look: [-0.9, 1.0, -0.35], fov: 47, exposure: 2.1, blur: 0.05 },
      { p: 0.9, pos: [-1.25, 1.4, 0.13], look: [-2.05, 1.17, -0.66], fov: 40, focus: 0.95, exposure: 1.8, blur: 0.8 },
      { p: 0.93, pos: [-1.3, 1.34, 0.05], look: [-2.05, 1.18, -0.76], fov: 40, focus: 0.88, exposure: 1.8, blur: 0.8 },
      { p: 1, pos: [3.0, 1.45, 0.78], look: [-0.95, 1.06, -0.42], fov: 45, exposure: ex, blur: 0.08 },
    ],
    lamps(p) {
      const k = smooth(seg(p, ...T.lights)), old = p < 0.312 ? 1 : 0, work = seg(p, 0.45, 0.46) * (1 - seg(p, 0.75, 0.765)), warm = '#fff1e2', tidy = seg(p, 0.76, 0.8) * (1 - k)
      const down = (x: number, z: number, i: number, angle = 0.9, o: Partial<Lamp> = {}): Lamp => ({ pos: [x, 2.57, z], target: [x, 0, z], intensity: i * k * 0.66, angle, penumbra: 0.9, color: warm, ...o })
      return [
        k > 0 ? down(0.62, 0.55, 6.5, 1.05, { shadow: true, target: [0.45, 0, 0.2] }) : work > 0 ? { pos: [1.25, 1.55, -1.3], target: [-1.6, 1.0, -0.3], intensity: 17 * work, angle: 1.05, color: '#fff0d8', shadow: true } : { pos: [0.2, 2.5, 0.1], target: [0.2, 0, 0], intensity: 5 * old + 4 * tidy, angle: 1.25, penumbra: 1, color: tidy > 0 ? '#fff3e4' : '#ffe3bd', shadow: true },
        down(0.55, -1.05, 6, 0.95, { shadow: true }), down(-0.2, 0.75, 5, 0.95, { shadow: true }),
        { pos: [-1.05, 3.6, -0.7], target: [-1.6, 0.2, -0.72], intensity: 9 + 7 * seg(p, 0.4, 0.8), angle: 0.62, penumbra: 1, color: day, distance: 9 },
        ...(old ? [{ pos: [0.44, 2.0, 1.5], target: [0.2, 0.6, -0.4], intensity: 5, angle: 1.3, penumbra: 1, color: '#ffd3a0' }, { pos: [1.24, 2.0, 1.5], target: [1.1, 0.6, -0.4], intensity: 5, angle: 1.3, penumbra: 1, color: '#ffd3a0' }] as Lamp[] : []),
        down(-1.72, -1.45, 4, 0.8), down(-1.72, 0.12, 4, 0.8), down(-1.72, 1.17, 4, 0.9), down(1.45, 0.75, 4.5, 0.95),
      ]
    },
    // Thin overcast over the old room; the sun is out by the time walls are open
    sun: (p) => ({ dir: REAR_SUN, day: 0.75, cloud: 0.45, intensity: 4.5 + 8.5 * smooth(seg(p, 0.3, 0.46)) }),
    gi: [{ id: 'before', p: 0.08 }, { id: 'demo', p: 0.44 }, { id: 'board', p: 0.6 }, { id: 'tiled', p: 0.835 }, { id: 'after', p: 1 }],
    envSwitch: 0.765,
    notes: [
      { p: [0.03, 0.12], at: [-1.2, 1.75, 1.0], text: 'Cramped shower' }, { p: [0.03, 0.12], at: [-1.1, 0.5, -0.75], text: 'Unused corner tub' },
      { p: [0.608, 0.632], at: [X0, 1.9, -0.7], text: 'Waterproof membrane' }, { p: [0.7, 0.75], at: [X0, 1.9, -1.2], text: 'Leveling clips' },
      { p: [0.965, 1], at: [X0, NICHE[3], Z1 - 2.5], text: 'Lit niche' }, { p: [0.985, 1], at: [-0.2, 0.85, -1.1], text: 'Soaking tub' },
    ],
    stills: {
      card: { p: 1, pos: [3.0, 1.46, 0.74], look: [-1.0, 1.04, -0.5], fov: 50, exposure: ex },
      before: { p: 0, pos: [3.0, 1.45, 0.78], look: [-0.95, 1.06, -0.42], fov: 45, exposure: 1.85 },
      hero: { p: 1, pos: [3.0, 1.45, 0.78], look: [-0.95, 1.06, -0.42], fov: 45, exposure: ex, blur: 0.08 },
    },
  }
}
