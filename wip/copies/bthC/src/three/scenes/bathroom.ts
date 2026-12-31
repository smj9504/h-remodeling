import * as THREE from 'three'
import { batts, canLight, casing, crownRun, jamb, panel, PROFILES, sheathing, skin, trimRun, wallFrame, windowUnit, yardRing, type Opening, type Room6 } from '../kit/envelope'
import { plateSet } from '../kit/appliances'
import { at, box, cyl, extrude, lathe, merge, metricUV, pipe, plane, rng, softBox, tube, type V3 } from '../kit/geo'
import { blueprint } from '../kit/blueprint'
import * as job from '../kit/jobsite'
import * as bath from '../kit/bath'
import * as demo from '../kit/demolition'
import * as fit from '../kit/install'
import * as plumb from '../kit/plumbing'
import * as tile from '../kit/bathtile'
import * as bench from '../kit/bench'
import * as gearKit from '../kit/paintgear'
import * as set from '../kit/setting'
import { tileBits } from '../kit/livein'
import { scan } from '../kit/scans'
import { seg, smooth, stagger, type FieldItem, type PartTiming } from '../engine/stage'
import type { LitMaterial, MaterialSet, SurfaceOptions } from '../engine/materials'
import { CameraPath, type CamKey } from '../engine/camera-path'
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
/** Where the arms of the two rain heads leave the wall, and the exhaust fan in the shower ceiling */
const HEAD_Y = 2.13, FAN = [-1.83, -0.665] as const
const T = { grout: [0.7585, 0.777] as [number, number], done: 0.782, lights: [0.826, 0.845] as [number, number] }
/** The strip has 127 pictures. Work on site is timed by picture number: a state that starts at F(44) is there in picture 44. */
const F = (i: number) => (i - 0.5) / 126, on = (i: number): PartTiming => ({ in: [F(i), F(i)] })

type Look = { stone: SurfaceOptions; metal: SurfaceOptions; metal2: SurfaceOptions; slat: 'oakNatural' | 'oakWhite' | 'walnut'; slatTint: string; vanity: LitMaterial; pull: LitMaterial; classic?: boolean; towel: string; ceiling: string }
function looks(m: MaterialSet, style?: string): Look {
  const gold = { color: '#cbb079', rough: 0.86 }
  if (style === 'classic') return { stone: {}, metal: { color: '#d9d4ca', rough: 0.45 }, metal2: { color: '#d9d4ca', rough: 0.45 }, slat: 'oakWhite', slatTint: '#ffffff', vanity: m.plain({ color: '#efeeea', rough: 0.36 }), pull: m.surface('brushed', { color: '#d9d4ca', rough: 0.45 }), classic: true, towel: '#f3f1ec', ceiling: '#f4f3ef' }
  if (style === 'dark') return { stone: { cA: '#4c4a48', cB: '#312f2e', cC: '#857f78', k: [0.16, 0.65, 0, 0] }, metal: { color: '#26241f', rough: 1.25 }, metal2: gold, slat: 'walnut', slatTint: '#ffffff', vanity: m.surface('walnut'), pull: m.surface('brushed', gold), towel: '#d9d2c6', ceiling: '#efede8' }
  return { stone: { color: '#fff5e8' }, metal: gold, metal2: gold, slat: 'oakNatural', slatTint: '#f3dcc2', vanity: m.surface('oakWhite', { color: '#f2dcc0' }), pull: m.plain({ color: '#141312', rough: 0.42, metal: 0.6 }), towel: '#f1ebe0', ceiling: '#f3f0ea' }
}

export const bathroom: SceneDef = {
  id: 'bathroom',
  room: R,
  build(ctx) {
    const { mats: m, stage } = ctx, L = looks(m, ctx.style), side = (k: 'n' | 's' | 'e' | 'w') => wallFrame(stage, R, k)
    const env: Env = {
      ctx, L, W: { n: side('n'), s: side('s'), w: side('w'), e: side('e') },
      put: (o, t = {}, parent) => stage.add(o, t, parent),
      rest: (o, p, r, a, b = 999, parent = stage.group) => { o.position.set(...p); if (typeof r === 'number') o.rotation.y = r; else o.rotation.set(...r); parent.add(o); stage.show(o, F(a), F(b)); return o },
      gold: m.surface('brushed', L.metal), brass: m.surface('brushed', L.metal2), white: m.plain({ color: '#f3f1ec', rough: 0.34 }),
      porcelain: m.plain({ color: '#f4f5f5', rough: 0.1, clearcoat: 0.7 }), chrome: m.surface('brushed', { color: '#c9cbcc', rough: 0.35 }),
    }
    shell(env); before(env); design(env); tearOut(env); structure(env); mess(env); construction(env); finish(env); gear(env); styling(env)
    bath.ledStrips(stage, ledPlan(env)); yardRing(stage, R, -6.1)
    return story(L.classic ? 1.6 : 1.85)
  },
}
interface Env {
  ctx: BuildContext; L: Look; W: Record<'n' | 's' | 'e' | 'w', { g: THREE.Group; w: number; h: number }>
  put<O extends THREE.Object3D>(o: O, t?: PartTiming, parent?: THREE.Object3D): O
  /** Put something down for a while: place, turn (about y, or all three), first picture it is in, first picture it is gone */
  rest<O extends THREE.Object3D>(o: O, p: V3, r: number | V3, a: number, b?: number, parent?: THREE.Object3D): O
  gold: LitMaterial; brass: LitMaterial; white: LitMaterial; porcelain: LitMaterial; chrome: LitMaterial
}

const quad = (a: V3, b: V3, c: V3, d: V3) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3)); g.computeVertexNormals(); return metricUV(g) }
/** Horizontal one-sided sheet facing up or down, with holes given in room x/z */
function deck(x0: number, z0: number, x1: number, z1: number, holes: [number, number, number, number][] = [], up = true) {
  const w = x1 - x0, h = z1 - z0
  const g = up ? panel(w, h, holes.map(([a, b, c, d]) => [a - x0, z1 - d, c - x0, z1 - b] as Opening)) : panel(w, h, holes.map(([a, b, c, d]) => [a - x0, b - z0, c - x0, d - z0] as Opening))
  g.rotateX(up ? -Math.PI / 2 : Math.PI / 2); g.translate(x0, 0, up ? z1 : z0); return metricUV(g, 'x')
}

/** Everything that is there from first to last: window, skylight, ceiling, outer sheathing. */
function shell({ ctx: { mats: m, stage }, W, white, put }: Env) {
  const back = m.surface('drywall', { color: '#978a75' })
  sheathing(stage, W.n, m.surface('osb', { cA: '#ad936c', cB: '#978059', cC: '#b89e78' }), [WIN]); for (const k of ['s', 'w', 'e'] as const) sheathing(stage, W[k], back)
  // Ceiling with the skylight shaft climbing to the roof slope
  const [sx0, sz0, sx1, sz1] = SKYLIGHT, y0 = 3.23, y1 = 3.93, old = m.surface('plaster', { color: '#ded9ce', normal: 1.6 })
  const lidMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, shadowSide: THREE.DoubleSide })
  const ceil = skin(stage, deck(X0 - 0.2, Z0 - 0.2, X1 + 0.2, Z1 + 0.2, [SKYLIGHT], false), old, [0, H, 0]), lid = new THREE.Mesh(ceil.geometry, lidMat); lid.position.y = 0.06; lid.castShadow = true; ceil.add(lid); put(ceil)
  const shaft = merge([quad([sx0, H, sz0], [sx1, H, sz0], [sx1, y0, sz0], [sx0, y0, sz0]), quad([sx1, H, sz1], [sx0, H, sz1], [sx0, y1, sz1], [sx1, y1, sz1]), quad([sx0, H, sz1], [sx0, H, sz0], [sx0, y0, sz0], [sx0, y1, sz1]), quad([sx1, H, sz0], [sx1, H, sz1], [sx1, y1, sz1], [sx1, y0, sz0])])
  // The probe grid stops at the ceiling, so the shaft carries its own share of sky light
  const well = skin(stage, shaft, m.surface('drywall', { color: '#f3f2ee' })), wm = well.material as LitMaterial; wm.emissive.set('#c9d9ec'); wm.emissiveIntensity = 0.5; put(well)
  const tilt = Math.atan2(y1 - y0, sz1 - sz0), len = Math.hypot(y1 - y0, sz1 - sz0), cx = (sx0 + sx1) / 2, cy = (y0 + y1) / 2, cz = (sz0 + sz1) / 2, sky = new THREE.Group()
  const fr = bath.frame(sx1 - sx0, len, 0.05, 0.06, 0.003); fr.rotateX(-Math.PI / 2 - tilt); const gl = plane(sx1 - sx0 - 0.08, len - 0.08, 'y'); gl.rotateX(-tilt)
  sky.add(stage.mesh(fr, m.plain({ color: '#f3f1ec', rough: 0.34, emissive: '#c9d9ec', emissiveIntensity: 0.3 })), stage.mesh(gl, m.glass({ opacity: 0.06 }))); sky.position.set(cx, cy - 0.03, cz); put(sky)
  // Window
  const w = windowUnit(stage, WIN); W.n.g.add(w, stage.mesh(casing(WIN), white), stage.mesh(jamb(WIN), m.plain({ color: '#f3f1ec', rough: 0.4, emissive: '#cfdcea', emissiveIntensity: 0.22 })))
}

/** Full-scale drawing of the new layout over the old room. */
function design({ ctx: { stage } }: Env) {
  const y = 0.03, tub: [number, number, number, number, number, number] = [-0.19, y, -1.64, 1.51, 0.6, -0.86]
  const n = stage.group.children.length
  blueprint(stage, {
    window: [0.14, 0.345], thickness: 0.007,
    volumes: [[X0, y, Z0 + 0.01, S.x1, H - 0.3, S.z], [S.x0, y, S.z, S.x1, H - 0.3, S.screen], tub, [0.08, y, Z1 - 0.54, 1.91, 0.87, Z1 - 0.01], [X0 + 0.02, y, 0.97, X0 + 0.71, 0.46, 1.37], [X0 + 0.005, NICHE[1], Z1 - NICHE[2], X0 + 0.02, NICHE[3], Z1 - NICHE[0]], [X0, y, Z0 + 0.01, S.x0, S.benchH, S.bench]],
    dims: [{ a: [-0.36, y, Z0 + 0.05], b: [-0.36, y, S.z], text: "7'-3\"", at: [-0.36, 0.2, -0.75] }, { a: [-0.19, y, -0.72], b: [1.51, y, -0.72], text: '67"', at: [0.6, 0.16, -0.72] }],
    tags: [{ text: "6'-0\"", at: [0.3, 0.95, 1.27] }, { text: "Niche 6'-1\"", at: [X0 + 0.05, 1.37, -0.69] }],
  })
  // The drawing is put away when the tools come in
  const lines = stage.group.children.slice(n); stage.tween((p) => { if (p >= F(40)) lines.forEach((o) => { o.visible = false }) })
}

/** The tired 1990s bathroom, up to the moment the crew takes it out. */
function before(env: Env) {
  const { ctx: { mats: m, stage }, W, rest, put, white, porcelain, chrome } = env
  const paint = m.surface('drywall', { color: '#c6bfb3' }), tile = m.surface('tileOld', { cA: '#e9e3d8', cB: '#ddd5c7', cC: '#a5937f', scale: 2 / 3 }), cream = m.plain({ color: '#e3dccd', rough: 0.45 }), cast = m.surface('castMarble')
  const yellowed = m.surface('castMarble', { color: '#efdcb4' }), old = m.plain({ color: '#e6e1d6', rough: 0.4 }), O: V3 = [0, 0, 0], NW: V3 = [X0, 0, Z0]
  for (const k of ['n', 's', 'w', 'e'] as const) {
    rest(skin(stage, panel(W[k].w, H, k === 'n' ? [WIN] : [], 0.0006), paint), O, 0, -999, SHELL[k], W[k].g)
    if (k !== 'e') rest(stage.mesh(trimRun(W[k].w, PROFILES.base, 0), old), O, 0, -999, 43, W[k].g)
  }
  // Tile, set around everything that stands on the subfloor. It comes off in `tearOut`.
  const chunk = 0.2032, floor = bath.layTiles({ ...FLOOR, tw: chunk, th: chunk, out: () => [F(43), F(43)] }), deckT = bath.CORNER
  const walls = splash().map((a) => bath.layTiles({ ...a, tw: chunk, th: Math.min(chunk, a.h), out: () => [F(43), F(43)] }))
  bath.metricInstances(stage.field(bath.tileGeo(0.009, 0), tile, [...floor.items, ...walls.flatMap((w) => w.items)], {}))
  rest(stage.mesh(bath.deckTop(), tile), [X0, 0.012, Z0], 0, -999, 44)
  const tub = bath.cornerTub(stage, m.plain({ color: '#e9e6dd', rough: 0.2, clearcoat: 0.3 }), chrome); tub.position.set(...NW); stage.group.add(tub); stage.show(tub.children[1], -9, F(44))
  // Lifted out and stood on its rim against the wall
  demo.poses(stage, tub, [[F(45), [X0 + 0.17, -0.229, 1.5], [0, Math.PI + 0.03, 1.33]]], F(46))
  // Shower stall in the south-west corner
  const stall = bath.framedStall(stage, yellowed, chrome, m.glass({ tint: '#d7d9d2', opacity: 0.3, rough: 0.28 }), m.plain({ color: '#8a8780', rough: 0.5, metal: 0.6 }))
  rest(stall.cage, [X0, 0, Z1 - 0.95], 0, -999, 41); rest(stall.base, [X0, 0, Z1 - 0.95], 0, -999, 43)
  // Toilet: unbolted and set aside, then gone
  const wc = bath.oldToilet(stage, porcelain, chrome); wc.position.set(1.62, 0, 0); W.w.g.add(wc); demo.poses(stage, wc, [[F(41), [1.18, 0.004, 1.02], [0, -0.75, 0]]], F(43))
  // Vanity: pulled off the wall with its top still on, then gone
  const van = bath.oldVanity(stage, cream, cast, chrome, white); van.position.set(0.42, 0, 0); W.s.g.add(van); demo.poses(stage, van, [[F(41), [0.5, 0.004, 0.42], [0, 0.13, 0]]], F(42))
  const bulbs = m.copy(m.plain({ color: '#fff6e6', emissive: '#ffd9a0', emissiveIntensity: 9 })); stage.tween((p) => { bulbs.emissiveIntensity = p < F(40) ? 9 : 0 })
  for (const [i, u] of MIRRORS.entries()) {
    const g = new bath.Parts(stage).put(chrome, at(new THREE.TorusGeometry(0.33, 0.011, 12, 64), 0, 0, 0.018)).put(m.plain({ color: '#e9eceb', rough: 0.03, metal: 1 }), cyl(0.328, 0.328, 0.008, 64, 'z'), 0, 0, 0.012).group([u, 1.44, 0]); W.s.g.add(g)
    // Lifted off its glue and stood against the window wall
    demo.poses(stage, g, [[F(40), [1.9 + i * 0.52, 0.34, 3.5 - i * 0.03], [0.17, Math.PI, 0.2 * i]]], F(43))
    const b = bath.globeBar(stage, chrome, bulbs); rest(b, [u, 2.0, 0], 0, -999, 40, W.s.g)
  }
  put(bath.miniBlind(stage, m.plain({ color: '#ddd5c2', rough: 0.55 }), WIN), { out: [F(39), F(39)] }, W.n.g)
  // Lived-in leftovers
  const dressing = new bath.Parts(stage), towelA = m.surface('terry', { color: '#c9b6a6' }), towelB = m.surface('terry', { color: '#9fa8a4' }), hard = m.plain({ color: '#d7d3c8', rough: 0.4 })
  dressing.put(chrome, cyl(0.008, 0.008, 0.42, 12, 'x'), -0.3, 1.32, Z0 + 0.07); for (const k of [-0.25, 0.25]) dressing.put(chrome, cyl(0.02, 0.024, 0.07, 18, 'z'), k * 0.84 - 0.3, 1.32, Z0 + 0.036)
  dressing.put(towelA, bath.drapedTowel(0.3, 0.5, 0.42, 0.012, 0.01, 3), -0.31, 1.32, Z0 + 0.07)
  bath.foldedTowels(dressing, [towelB, towelA], 0.3, 0.22, X0 + 0.95, deckT.H + 0.012, Z0 + 1.16, 0.75)
  const [b1, c1] = bath.pumpBottle(0.15, 0.03), [b2, c2] = bath.pumpBottle(0.18, 0.026)
  dressing.put(m.plain({ color: '#7a9c86', rough: 0.3 }), b1, 1.05, 0.805, 1.56).put(white, c1, 1.05, 0.805, 1.56).put(m.plain({ color: '#c9a25f', rough: 0.25 }), b2, 0.94, 0.805, 1.62).put(hard, c2, 0.94, 0.805, 1.62)
  dressing.put(hard, softBox(0.12, 0.02, 0.08, 0.009, 3), 0.62, 0.815, 1.52).put(m.plain({ color: '#d58f95', rough: 0.5 }), softBox(0.07, 0.022, 0.045, 0.01, 3), 0.62, 0.832, 1.52).put(hard, lathe([[0, 0], [0.03, 0], [0.036, 0.09], [0.033, 0.09], [0.028, 0.006], [0, 0.006]], 28), 0.76, 0.805, 1.6)
  dressing.put(m.plain({ color: '#6d5a48', rough: 0.8 }), lathe([[0, 0], [0.1, 0], [0.13, 0.27], [0.126, 0.27], [0.098, 0.01], [0, 0.01]], 36), X0 + 0.2, 0.012, 0.62).put(m.surface('terry', { color: '#6f6e6d', scale: 2.4 }), softBox(1.25, 0.03, 0.55, 0.013, 3), 0.75, 0.024, 0.86, 0, 0.05).put(white, cyl(0.055, 0.055, 0.1, 28, 'x', 0.003), X0 + 0.13, 0.72, 0.63)
  put(dressing.group(), { out: [F(38), F(38)] })
}
const MIRRORS = [0.86, 1.66]
/** Frame in which each old wall changes from a clean sheet to one that breaks */
const SHELL = { n: 42, s: 40, w: 41, e: 50 }
/** Where no floor tile was ever laid: under the vanity, the stall and the tub platform (stepped along the diagonal, one mosaic at a time) */
const BARE: Opening[] = [[X1 - 2.09 - X0, 0, X1 - 0.43 - X0, 0.43], [0, 0, 0.88, 0.88], ...Array.from({ length: 28 }, (_, i): Opening => { const y0 = Z1 - Z0 - (i + 1) * 0.0508, d = Math.min(1.43, 2.2 - (i + 1) * 0.0508); return [0, y0, Math.round(d / 0.0508) * 0.0508, y0 + 0.0508] })]
const FLOOR = { o: [X0, 0, Z1] as V3, r: [-Math.PI / 2, 0, 0] as V3, w: X1 - X0, h: Z1 - Z0, gap: 0, continuous: true, lift: 0.0012, holes: BARE }
/** Tiled faces of the tub platform and the row above it */
const splash = () => [
  ...bath.deckFaces().map((f) => ({ o: [X0 + f.o[0], 0, Z0 + f.o[2]] as V3, r: [0, f.ry, 0] as V3, w: f.w, h: bath.CORNER.H, gap: 0, continuous: true, lift: 0.006 })),
  { o: [X0, bath.CORNER.H, Z0] as V3, r: [0, 0, 0] as V3, w: 1.52, h: 0.204, gap: 0, continuous: true, lift: 0.005 },
  { o: [X0, bath.CORNER.H, Z0 + 1.52] as V3, r: [0, Math.PI / 2, 0] as V3, w: 1.52, h: 0.204, gap: 0, continuous: true, lift: 0.005 },
]

/** Demolition: tile smashed, boards broken off, the floor opened where it is rotten. A few hours between two frames; everything rests. */
function tearOut(env: Env) {
  const { ctx: { mats: m, stage }, W, rest } = env, O: V3 = [0, 0, 0]
  const paint = m.surface('drywall', { color: '#c6bfb3' }), bare = m.surface('drywall', { color: '#b1a999' }), sage = m.surface('drywall', { color: '#c1c8bb' }), green = m.surface('drywall', { color: '#aebaa6' }), bed = m.surface('thinset', { color: '#d8d2c6' }), kraft = m.surface('kraft', { color: '#a58a66' }), glue = m.plain({ color: '#5d4327', rough: 0.55 })
  const tile = m.surface('tileOld', { cA: '#e9e3d8', cB: '#ddd5c7', cC: '#a5937f', scale: 2 / 3 }), span = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => F(a + i)), hash = (x: number, y: number) => { const q = Math.sin(Math.floor(x / 0.13) * 127.1 + Math.floor(y / 0.13) * 311.7) * 43758.5453; return q - Math.floor(q) }
  // Walls: what hung on them left its outline. The hammer starts at the tub and the old shower valve.
  demo.torn(stage, W.n, { openings: [WIN], studs: studsOf(W.n.w), holes: [[2.62, 1.5, 0.055, F(43)], [3.72, 1.7, 0.045, F(44)]], seed: 211, seams: [1.22], cell: [0.29, 0.36], front: paint, moments: span(SHELL.n, 52), patches: [{ at: [0, 0.5, 1.52, 0.704], m: bed }, { at: [0, 0, 1.5, 0.5], m: bare }, { at: [1.5, 0, 4.2, 0.125], m: bare }], gone: (x, y, r) => F(44.6 + 4 * Math.min(1, Math.hypot(x - 0.7, (y - 0.7) * 0.7) / 3) + 1.7 * r + (y > 2.2 && r > 0.6 ? 1.4 : 0)) })
  demo.torn(stage, W.w, { studs: studsOf(W.w.w), holes: [[1.66, 1.52, 0.06, F(42)], [2.68, 1.66, 0.045, F(43)]], seed: 212, seams: [1.22], cell: [0.28, 0.36], front: paint, moments: span(SHELL.w, 52), patches: [{ at: [0, 0, 0.95, 2.015], m: green }, { at: [2.08, 0.5, 3.6, 0.704], m: bed }, { at: [2.1, 0, 3.6, 0.5], m: bare }, { at: [1.37, 0.39, 1.87, 0.77], m: sage }, { at: [0.95, 0, 2.1, 0.125], m: bare }], gone: (x, y, r) => F(Math.hypot(x - 0.43, y - 1.1) < 0.24 ? 43 : x < 1.05 ? 44.8 + 3 * r + (y > 1.9 ? 1.5 : 0) : 43.7 + 3.4 * Math.min(1, Math.hypot(x - 2.95, (y - 0.7) * 0.75) / 2.1) + 1.9 * r + (y > 2.2 && r > 0.6 ? 1.6 : 0)) })
  demo.torn(stage, W.s, { studs: studsOf(W.s.w), holes: [[0.62, 1.58, 0.05, F(43)], [2.66, 1.4, 0.065, F(43)]], seed: 213, seams: [1.22], cell: [0.3, 0.36], front: paint, moments: span(SHELL.s, 52), patches: [{ at: [0.43, 0, 2.09, 0.79], m: bare }, { at: [0.43, 0.79, 2.09, 0.895], m: sage }, { at: [3.25, 0, 4.2, 2.015], m: green }, { at: [0, 0, 0.43, 0.125], m: bare }, { at: [2.09, 0, 3.25, 0.125], m: bare }], gone: (x, y, r) => F(Math.hypot(x - 1.26, y - 0.45) < 0.26 ? 44 : x > 3.25 ? 45 + 3 * r : x < 2.2 && y > 1 && y < 2.15 ? 46.6 : 45.2 + 2.6 * Math.abs(x - 1.8) / 2.4 + 2 * r + (y > 2.2 && r > 0.6 ? 1.2 : 0)) })
  // Mirror glue: paper pulled off the board, brown mastic left in blobs
  const r = rng(77), blob = (x: number, y: number, s: number): THREE.BufferGeometry => { const g = new THREE.SphereGeometry(1, 20, 12), p = g.attributes.position as THREE.BufferAttribute, k = r() * 6; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getY(i), p.getX(i)), q = 1 + 0.16 * Math.sin(a * 3 + k) + 0.1 * Math.sin(a * 5 - k); p.setXYZ(i, p.getX(i) * s * q, p.getY(i) * s * q * 0.85, Math.max(-0.2, p.getZ(i) * (0.55 + 0.45 * Math.sin(p.getX(i) * 6 + k) * Math.sin(p.getY(i) * 5))) * 0.009) } g.computeVertexNormals(); return at(metricUV(g), x, y, 0.001) }
  const ripped = (x: number, y: number, a: number, b: number) => { const s = new THREE.Shape(Array.from({ length: 34 }, (_, i) => { const t = (i / 34) * 6.283, q = 0.75 + 0.5 * r() * r() + 0.14 * Math.sin(t * 3 + x * 9); return new THREE.Vector2(Math.cos(t) * a * q, Math.sin(t) * b * q) })); return at(metricUV(new THREE.ShapeGeometry(s)), x, y, 0.0008) }
  const glued = MIRRORS.flatMap((u) => [[-0.15, 0.13], [0.16, 0.1], [0.02, -0.17], [-0.17, -0.1], [0.18, -0.13]].map(([a, b]) => [u + a, 1.44 + b] as [number, number])), tornPaper = glued.filter((_, i) => i % 5 !== 2 && i !== 6)
  rest(stage.mesh(merge(tornPaper.map(([x, y]) => ripped(x, y, 0.06 + 0.05 * r(), 0.07 + 0.07 * r()))), kraft), O, 0, 40, 47, W.s.g); rest(stage.mesh(merge(glued.map(([x, y]) => blob(x, y, 0.03 + 0.012 * r()))), glue), O, 0, 40, 47, W.s.g)
  const beads = (n: number, x0: number, w: number, seed: number) => { const q = rng(seed), l: THREE.BufferGeometry[] = []; for (let i = 0; i < n; i++) l.push(blob(x0 + w * (0.12 + 0.76 * ((i % 3) / 2)) + 0.05 * q(), 0.3 + 0.28 * Math.floor(i / 3) + 0.08 * q(), 0.028 + 0.014 * q())); return stage.mesh(merge(l), m.plain({ color: '#b9a884', rough: 0.6 })) }
  rest(beads(12, 0.02, 0.9, 5), O, 0, 43, 45, W.w.g); rest(beads(12, 3.28, 0.9, 6), O, 0, 43, 45, W.s.g)
  // Mosaic comes off sheet by sheet, broken along the joints; first the platform, then the floor
  const bit = 0.0508, crack = (at0: number, len: number, x: number, y: number): [number, number] => { const k = F(at0 + len * Math.min(1, Math.max(0, 0.78 * seg(wear(x * 1.9 + 20, y * 1.9 + 20), 0.3, 0.7) + 0.14 * hash(x, y) + 0.08 * hash(x * 3.1 + 5, y * 2.7)))); return [k, k] }, wear = murk(23)
  const faces = splash(), old = faces.flatMap((a, i) => bath.layTiles({ ...a, tw: bit, th: bit, out: (x, y) => crack(i < 3 ? 42.6 : 43.2, i < 3 ? 2 : 2.4, x + i * 1.3, y) }).items)
  // Mortar dust trodden into the floor, thickest around the work
  const film = murk(17), grime = ([x, , z]: V3) => { const d = Math.min(1, Math.max(0, 1.25 - 0.45 * Math.hypot(x + 0.9, z + 0.1) + (film(x * 2.4, z * 2.4) - 0.5) * 1.6 + (film(x * 11, z * 11, 3) - 0.5) * 0.7)); return new THREE.Color('#ffffff').lerp(new THREE.Color('#b9b0a0'), 0.62 * d) }
  const ground = bath.layTiles({ ...FLOOR, tw: bit, th: bit, out: (x, y) => crack(48.1 + 1.6 * (x / 4.2), 1.9, x, y) }).items
  bath.metricInstances(stage.field(bath.tileGeo(0.009, 0), tile, [...old.map((i) => ({ ...i, in: [F(43), F(43)] as [number, number] })), ...ground.map((i) => ({ ...i, in: [F(43), F(43)] as [number, number], color: grime(i.p) }))]))
  // The hammer does not stop at a joint: next to what still lies there halves and corners are left in the mortar, slivers a little longer
  const goes = (i: FieldItem) => Math.ceil(i.out![0] * 126 - 1e-6), dug = (x: number, z: number) => x < S.x1 + 0.1 || (x < CUT.strip[1] + 0.06 && z < CUT.strip[2] + 0.06)
  for (let k = 49; k < 53; k++) {
    const left = ground.filter((i) => goes(i) > k), q = ground.filter((i) => goes(i) === k && !(k > 51 && dug(i.p[0], i.p[2])) && hash(i.p[0] * 7.7 + 3, i.p[2] * 5.3) < (left.some((l) => Math.abs(l.p[0] - i.p[0]) + Math.abs(l.p[2] - i.p[2]) < bit * 1.2) ? 0.6 : 0.025))
    if (q.length) rest(demo.snapped(stage, q.map((i): [number, number] => [i.p[0], i.p[2]]), { size: bit, t: 0.009, y: 0.0045, glaze: '#dcd5c8', seed: k }), O, 0, k, k + 1)
  }
  // Platform: board behind the tile, then only its frame, then nothing
  bath.deckFaces().forEach((f, i) => { const g = new THREE.Group(); g.position.set(X0 + f.o[0], 0, Z0 + f.o[2]); g.rotation.y = f.ry; stage.group.add(g); demo.torn(stage, { g, w: f.w, h: bath.CORNER.H }, { seed: 220 + i, cell: [0.2, 0.2], front: bed, moments: span(42, 46), gone: (_x, y, q) => F(43.4 + 1.5 * q + (y > 0.3 ? -0.5 : 0.3)) }) })
  const carcass = new bath.Parts(stage), s = m.surface('pineOld'); for (const f of bath.deckFaces()) { for (const y of [0.02, 0.46]) carcass.put(s, at(box(f.w - 0.03, 0.038, 0.06, { uv: [f.w, y] }), f.w / 2, y, -0.045).rotateY(f.ry).translate(...f.o)); for (let i = 0; i <= 2; i++) carcass.put(s, at(box(0.038, 0.42, 0.06, { grain: 'y', uv: [i, f.w] }), 0.04 + (i * (f.w - 0.08)) / 2, 0.24, -0.045).rotateY(f.ry).translate(...f.o)) }
  rest(carcass.group(), [X0, 0, Z0], 0, -999, 46)
  // Mortar bed under the mosaic, chipped and scraped off last
  const sheet = new THREE.Group(); sheet.position.set(X0, -0.0036, Z1); sheet.rotation.x = -Math.PI / 2; stage.group.add(sheet)
  demo.torn(stage, { g: sheet, w: X1 - X0, h: Z1 - Z0 }, { seed: 231, cell: [0.2, 0.18], thick: 0.005, rim: 0.02, front: bed, core: m.surface('plaster', { color: '#b7b1a5' }), back: bed, openings: [BARE[0], BARE[1], [0, 2.82, 1.46, 3.6], [0, 2.1, 0.78, 2.82]], moments: [F(40), ...span(48, 56)], gone: (x, y, q) => { const z = Z1 - y; return F(x < S.x1 - X0 + 0.1 && z < S.z + 0.1 ? 48.6 + 2.6 * q : x < 1 && z < 1.6 ? 49.5 + 1.8 * q : z < -0.5 && x < 3.2 ? 49.6 + 2 * q : 50.6 + 2.4 * (x / 4.2) + 2.4 * q) } })
}

/** Centres of the studs, 16" apart from the left end of a wall */
const studsOf = (w: number) => [...Array.from({ length: Math.floor((w - 0.038) / 0.4064) + 1 }, (_, i) => 0.019 + i * 0.4064), w - 0.019]
/** Middle of the stud bay */
const MID = -0.0572
/** Joists run north to south; the floor was opened over the shower, at the toilet and in a strip to the new tub */
const JOISTS = Array.from({ length: 11 }, (_, i) => X0 + 0.019 + i * 0.4064), CUT = { toilet: [-1.25, 1.45], strip: [-1.45, 0.95, -0.65] } as const
/** Cast-iron stack: in the west wall, wall coordinate */
const STACK = 1.44

/** What the old finishes hid: framing with nail holes and black mould, brass and copper, cast iron, a floor gone soft around the drain. */
function structure(env: Env) {
  const { ctx: { mats: m, stage }, W, rest } = env, O: V3 = [0, 0, 0], old = m.surface('pineOld'), pine = m.surface('pine'), stick = box(1, 0.038, 0.089, { bevel: 0, grain: 'x' }), DONE = T.done * 126
  const up = (x: number, y0: number, y1: number): FieldItem => ({ p: [x, (y0 + y1) / 2, MID], r: [0, 0, Math.PI / 2], s: [y1 - y0, 1, 1] }), across = (x0: number, x1: number, y: number, h = 1): FieldItem => ({ p: [(x0 + x1) / 2, y, MID], s: [x1 - x0, h, 1] })
  const plates = (w: number) => [across(0, w, 0.019), across(0, w, H - 0.019), across(0, w, H - 0.057)], hit = (x: number, q: Opening) => x > q[0] - 0.038 && x < q[2] + 0.038
  const opening = (q: Opening) => [up(q[0] - 0.019, 0.038, H - 0.076), up(q[2] + 0.019, 0.038, H - 0.076), across(q[0] - 0.038, q[2] + 0.038, q[3] + 0.07, 3.6), across(q[0], q[2], q[1] - 0.019)], split = (x: number, q: Opening) => [up(x, 0.038, q[1] - 0.038), up(x, q[3] + 0.139, H - 0.076)]
  const field = (items: FieldItem[], mat: LitMaterial, f: Env['W']['n'], a: number, b: number, seed = 0) => rest(stage.field(stick, mat, items.map((i, k) => ({ ...i, uv: [((k + seed) * 0.713) % 2.4, ((k + seed) * 0.271) % 0.6], color: ['#ffffff', '#f1e6d6', '#e6d8c2'][k % 3] })), {}, f.g), O, 0, a, b, f.g)
  // [wall, window, recess that is coming, rotten studs]
  for (const [f, win, cut, bad] of [[W.n, WIN, GOLD, (x: number) => x < 1.4], [W.w, null, NICHE, (x: number) => x > 2.3], [W.s, null, SHELF, () => false]] as [Env['W']['n'], Opening | null, Opening, (x: number) => boolean][]) {
    const xs = studsOf(f.w), tall = xs.filter((x) => !(win && hit(x, win))), k = f === W.n ? 0 : f === W.w ? 20 : 40, base = [...plates(f.w), ...(win ? [...opening(win), ...xs.filter((x) => hit(x, win)).flatMap((x) => split(x, win))] : [])]
    field([...base, ...tall.map((x) => up(x, 0.038, H - 0.076))], old, f, 41, 58, k)
    // the plate under the rotten studs went with them
    const wet: [number, number] | null = f === W.n ? [0, 1.4] : f === W.w ? [2.3, f.w] : null, sound = wet ? [across(wet[0] ? 0 : wet[1], wet[0] || f.w, 0.019), ...base.slice(1)] : base
    if (wet) { const l = wet[1] - wet[0], g = stained(l, 0.0394, 0.0904, 60 + k); if (wet[0]) g.rotateY(Math.PI); rest(stage.mesh(g, m.surface('pineOld', { vertexColors: true })), [(wet[0] + wet[1]) / 2, 0.019, MID], 0, 41, 58, f.g); field([across(wet[0], wet[1], 0.019)], pine, f, 58, DONE, k + 3) }
    // Reframed: sound studs stay (cut where the recess goes), the rotten ones are new
    field([...sound, ...tall.filter((x) => !bad(x)).flatMap((x) => (hit(x, cut) ? split(x, cut) : [up(x, 0.038, H - 0.076)]))], old, f, 58, DONE, k)
    field(tall.filter(bad).flatMap((x) => (hit(x, cut) ? split(x, cut) : [up(x, 0.038, H - 0.076)])), pine, f, 58, DONE, k + 7); field(opening(cut), pine, f, f === W.w ? 58 : 60, DONE, k + 11)
    rest(demo.scars(stage, tall, H, { seed: 31 + k, paint: '#c6bfb3', scraps: 0.12, joint: f !== W.n }), O, 0, 44, 57, f.g)
    tall.filter(bad).forEach((x, i) => { const g = stained(H - 0.076, 0.0394, 0.0904, 40 + k + i); g.rotateZ(Math.PI / 2); rest(stage.mesh(g, m.surface('pineOld', { vertexColors: true })), [x, H / 2, MID], 0, 41, 58, f.g) })
  }
  // The plates stand on the subfloor
  rest(stage.mesh(merge([...[Z0 + MID, Z1 - MID].map((zz) => at(box(4.4, 0.0108, 0.089, { bevel: 0 }), 0, -0.0052, zz)), at(box(0.089, 0.0108, 3.6, { bevel: 0 }), X0 + MID, -0.0052, 0)]), old), O, 0, 41, DONE)
  // Behind the tub: tide marks and black mould on the sheathing
  for (const [f, x, w, h, mat] of [[W.n, 0.62, 1.9, 1.55, m.surface('osb', { cA: '#ad936c', cB: '#978059', cC: '#b89e78', vertexColors: true })], [W.w, 2.95, 1.9, 1.35, m.surface('drywall', { color: '#978a75', vertexColors: true })]] as [Env['W']['n'], number, number, number, LitMaterial][]) { rest(stage.mesh(tide(w, h, x * 10, (u, v) => h * (0.42 - 1.15 * Math.abs(u / (w * 0.5)) ** 2.6) - v, [x, h / 2]), mat), [0, 0, -0.1146], 0, 41, 58, f.g); rest(mould(stage, m, w * 0.66, h * 0.62, 5200, x * 7), [x, 0.05, -0.1128], 0, 41, 58, f.g) }
  rest(demo.oldBatts(stage, [{ x: 0.222, y1: 2.5 }, { x: 0.629, y1: 1.5 }, { x: 1.035, y1: 2.45 }, { x: 1.44, y1: 2.2 }, { x: 1.85, y1: 2.5 }, { x: 3.68, y1: 2.45 }], { seed: 12, color: '#f2d2ca' }), O, 0, 41, 52, W.n.g); rest(demo.flop(stage, 1, 0.47), [0.629, 1.49, -0.0127], 0, 47, 52, W.n.g)

  // ---- below the floor
  const top = -0.0105, ply = m.surface('subfloorOld'), hole = (l: [number, number][]) => { const g = extrude([[X0 - 0.12, Z0 - 0.12], [X1 + 0.12, Z0 - 0.12], [X1 + 0.12, Z1 + 0.12], [X0 - 0.12, Z1 + 0.12]], 0.018, { holes: l.length ? [l] : [] }); g.rotateX(Math.PI / 2); return metricUV(g, 'x') }, slab = (l: [number, number][], a: number, b: number) => rest(stage.mesh(hole(l), ply), [0, top - 0.009, 0], 0, a, b)
  const [tx, tz] = CUT.toilet, [sz0, sx, sz1] = CUT.strip
  slab([[-1.63, -1.38], [-1.47, -1.38], [-1.47, -1.22], [-1.63, -1.22]], -999, 50); slab([[X0, -1.7], [-1.19, -1.71], [-1.18, -0.82], [X0, -0.8]], 50, 52)
  slab([[X0, Z0], [S.x1, Z0], [S.x1, sz0], [sx, sz0], [sx, sz1], [S.x1, sz1], [S.x1, S.z], [tx, S.z], [tx, tz], [X0, tz]], 52, 999)
  // Water marks and rot around the tub drain and under the stall
  const damp = m.surface('subfloorOld', { vertexColors: true }); for (const [x, z, w, d, sd] of [[-1.5, -1.2, 1.7, 1.6, 3], [-1.62, 1.3, 1.2, 1.1, 4], [-1.8, 0.2, 0.75, 0.75, 5]]) rest(stage.mesh(tide(w, d, sd, (u, v) => (0.8 - Math.hypot((2 * u) / w, (2 * v) / d)) * Math.min(w, d) * 0.5, [x, -z]).rotateX(-Math.PI / 2), damp), [0, top + 0.0003, 0], 0, 41, sd === 3 ? 50 : 52)
  const below = rest(skin(stage, deck(X0 - 0.15, Z0 - 0.15, 1.05, Z1 + 0.15), m.surface('kraft', { color: '#a49c8e' })), [0, -0.2655, 0], 0, 41, 62); below.receiveShadow = true
  const AGED = '#ccb595', jo = box(0.038, 0.235, 3.6, { bevel: 0.002, grain: 'z' }), jy = top - 0.018 - 0.1185; rest(stage.field(jo, old, JOISTS.map((x, i) => ({ p: [x, jy, 0] as V3, color: i === 1 || i === 2 ? AGED : ['#c9b292', '#d6c3a6', '#bfa684'][i % 3] })), { uvJitter: [2, 0.6] }), O, 0, 41, 62)
  rest(stage.mesh(merge([Z0 - 0.02, Z1 + 0.02].map((zz) => at(box(4.4, 0.235, 0.038, { bevel: 0.002 }), 0, jy, zz))), m.surface('pineOld', { color: AGED })), O, 0, 41, 62)
  for (const [i, x] of [JOISTS[1], JOISTS[2]].entries()) { const g = stained(1.5, 0.2354, 0.0384, 70 + i, true); g.rotateY(Math.PI / 2); rest(stage.mesh(g, m.surface('pineOld', { vertexColors: true, color: AGED })), [x, jy, -1.1], 0, 41, 58) }
  // what fifty years and the saw dropped on the ceiling below, and what came off with the floor on top of the joists
  const pit = new demo.Lie([X0 + 0.05, Z0 + 0.02, sx + 0.02, tz + 0.02]).ground(() => -0.2652); pit.least = -0.3; JOISTS.forEach((x) => pit.keep([x - 0.019, Z0, x + 0.019, Z1])); for (const [x, z, a] of [[-1.47, -1.3, 0.8], [-1.47, -0.1, 0.35], [-1.85, 0.3, 0.6], [-1.05, -0.9, 0.55], [-0.6, -1.05, 0.5], [0.1, -1.05, 0.4], [-1.45, 1.2, 0.5]]) pit.soil(x, z, 0.3, a)
  rest(demo.fall(stage, pit, { seed: 92, at: [-1.45, -0.95], r: [0.28, 0.6], tile: { clumps: 0, shards: 16, glaze: '#e6dfd2', lumps: 40 }, chips: 5, crumbs: 420 }), O, 0, 50, 57); rest(demo.powder(stage, pit, { seed: 9, color: '#b0a694', dirt: '#857b6d', haze: 0.32, deep: 0.012 }), O, 0, 50, 57)
  const dug = (x: number, z: number) => (x < S.x1 && z < S.z) || (x < sx && z > sz0 && z < sz1) || (x < tx && z < tz), wood = JOISTS.filter((x) => x < sx)
  rest(demo.joistTops(stage, wood.slice(1, 3), -1.7, -0.81, top - 0.018, { seed: 3, nicks: [-1.69, -0.83] }), O, 0, 50, 52); rest(demo.joistTops(stage, wood.slice(1), Z0 + 0.03, tz - 0.01, top - 0.018, { seed: 3, nicks: [S.z - 0.015, sz0 + 0.012, sz1 - 0.012, tz - 0.02], free: dug }), O, 0, 52, 57)

  // ---- old plumbing and wiring
  const waste = (pts: V3[], r: number) => stage.mesh(merge([pipe(pts, r, r * 1.5, 22), ...pts.slice(1, -1).map((q) => at(new THREE.SphereGeometry(r * 1.22, 20, 14) as THREE.BufferGeometry, ...q))].map((g) => metricUV(g))), m.plain({ color: '#cfc8b8', rough: 0.42 }))
  rest(waste([[-1.795, -0.02, 0.18], [-1.795, -0.16, 0.18], [-1.86, -0.172, 0.36], [-2.2, -0.18, 0.36]], 0.05), O, 0, 41, 57); rest(demo.stack(stage, STACK, -0.068, -0.28, H, { r: 0.044, hubs: [0.1, 1.75] }), O, 0, 41, 57, W.w.g)
  // tub and stall ran down one bay, met in a wye and went through the joist into the closet bend, in holes somebody bored on site
  const low = (zz: number) => -0.1 - 0.02 * (zz + 1.3)
  rest(demo.drain(stage, [[[-1.55, 0.012, -1.3], [-1.55, -0.2, -1.3], [-1.455, -0.2, -1.3], [-1.455, low(-1.3), -1.3], [-1.455, low(0.24), 0.24], [-1.53, low(0.36), 0.36], [-1.87, -0.15, 0.36]], [[-1.625, 0.006, 1.32], [-1.625, -0.2, 1.32], [-1.53, -0.2, 1.32], [-1.53, -0.105, 1.32], [-1.53, low(0.36), 0.36]]], { r: 0.024, dirty: true }), O, 0, 41, 56)
  rest(stage.mesh(at(cyl(0.031, 0.031, 0.1, 24, 'z', 0.003), -1.53, low(0.36) + 0.001, 0.375), m.plain({ color: '#cfc8b8', rough: 0.42 })), O, 0, 41, 56); rest(stage.mesh(merge([plumb.boreRing(0.032, JOISTS[1], -0.142, 0.36), plumb.boreRing(0.057, JOISTS[0], -0.1775, 0.36)]), m.plain({ color: '#20170f', rough: 1 })), O, 0, 41, 57)
  rest(demo.straps(stage, [-0.86, -0.02].map((zz) => ({ p: [-1.455, low(zz), zz] as V3, r: 0.024, to: JOISTS[2] - 0.019 + 1.455, up: 0.045 })).concat([{ p: [-1.53, -0.118, 0.92], r: 0.024, to: JOISTS[1] + 0.019 + 1.53, up: 0.05 }])), O, 0, 41, 56)
  for (const [i, [x, y, zz]] of ([[-1.55, 0.014, -1.3], [-1.625, 0.008, 1.32]] as V3[]).entries()) rest(demo.rag(stage, 0.026, i ? '#9a938a' : '#8b9196'), [x, y, zz], 0.6 + i, 46, 56)
  const flange = rest(demo.flange(stage), [-1.795, top + 0.001, 0.18], 0.4, 41, 52); flange.castShadow = true
  // Tub taps stood on the platform: two risers out of the floor, capped
  rest(demo.copper(stage, [[[-1.98, -0.1, 1.76], [-1.98, -0.1, -1.53], [-1.98, 0.36, -1.53]], [[-1.915, -0.1, 1.76], [-1.915, -0.1, -1.68], [-1.84, -0.1, -1.68], [-1.84, 0.41, -1.68]]], { joints: [[-1.98, 0.1, -1.53], [-1.84, 0.13, -1.68]], caps: [[-1.98, 0.36, -1.53], [-1.84, 0.41, -1.68]] }), O, 0, 41, 55)
  // held up by cleats nailed across the bay, a copper strap over both
  const cleats = [-1.05, 0.02, 0.86]; rest(stage.mesh(merge(cleats.map((zz, i) => at(box(0.367, 0.019, 0.064, { uv: [i * 0.4, 0.1] }), -1.877, -0.1178, zz))), old), O, 0, 41, 55); rest(stage.mesh(merge(cleats.flatMap((zz) => [-1.98, -1.915].flatMap((x) => [at(cyl(0.0092, 0.0092, 0.014, 16, 'z'), x, -0.1, zz), at(box(0.05, 0.0012, 0.014, { bevel: 0 }), x, -0.1078, zz)]))), m.plain({ color: '#a06a48', rough: 0.5, metal: 1 })), O, 0, 41, 55)
  // Shower valve: brass body, hot and cold from below, riser to the arm; drops to the basins behind the vanity
  const brass = m.plain({ color: '#94733c', rough: 0.5, metal: 1 }), v: [number, number] = [0.4275, 1.08], z = MID
  rest(stage.mesh(merge([softBox(0.12, 0.07, 0.055, 0.014, 3), at(cyl(0.03, 0.034, 0.05, 24, 'z', 0.004), 0, 0, 0.045), at(cyl(0.011, 0.011, 0.05, 14, 'z'), 0, 0, 0.085), ...[-0.068, 0.068].map((x) => at(cyl(0.017, 0.017, 0.028, 6, 'x'), x, 0, 0)), at(cyl(0.017, 0.017, 0.028, 6), 0, 0.045, 0)]), brass), [v[0] + 0.05, v[1], z], 0, 41, 57, W.w.g)
  rest(demo.copper(stage, [[[v[0] + 0.21, -0.2, z], [v[0] + 0.21, v[1], z], [v[0] + 0.12, v[1], z]], [[v[0] - 0.13, -0.2, z], [v[0] - 0.13, v[1], z], [v[0] - 0.02, v[1], z]], [[v[0] + 0.05, v[1] + 0.05, z], [v[0] + 0.05, 1.98, z], [v[0] + 0.05, 1.98, 0.03]]], { joints: [[v[0] + 0.21, 0.62, z], [v[0] - 0.13, 0.5, z], [v[0] + 0.05, 1.5, z]] }), O, 0, 41, 57, W.w.g)
  for (const [i, u] of [0.857, 1.663].entries()) {
    rest(demo.copper(stage, [-0.1, 0.1].map((d): V3[] => [[u + d, -0.2, z], [u + d, 0.52, z], [u + d, 0.52, 0.02]]), { joints: [[u - 0.1, 0.24, z], [u + 0.1, 0.2, z]] }), O, 0, 41, 57, W.s.g)
    rest(demo.drain(stage, [[[u, 0.45, 0.07], [u, 0.45, z], [1.26, 0.41 - 0.03 * i, z], [1.26, -0.2, z]]], { r: 0.02, dirty: true }), O, 0, 41, 57, W.s.g)
    for (const [k, d] of [-0.1, 0.1].entries()) rest(demo.stopValve(stage, { hose: 0.26 + 0.07 * ((i + k) % 3), seed: 11 + i * 2 + k }), [u + d, 0.52, 0], 0, 41, 57, W.s.g)
    rest(demo.rag(stage, 0.03, i ? '#8d9aa6' : '#b9a58a'), [u, 0.45, 0.08], 0, 41, 57, W.s.g)
    // Light boxes over the mirrors, fed one from the other
    rest(demo.steelBox(stage, 5 + i), [u, 2.0, 0.001], 0, 40, 57, W.s.g)
  }
  rest(demo.cable(stage, [[[0.857, 2.05, z], [0.9, 2.3, z], [1.26, 2.36, z], [1.62, 2.3, z], [1.663, 2.05, z]], [[1.74, 2.04, z], [2.2, 1.98, z], [2.52, 2.1, z], [2.54, H, z]], [[2.62, H, z], [2.61, 1.4, z], [2.63, 0.5, z], [2.6, -0.05, z]]], { staples: [[2.54, 2.35, z + 0.004], [2.61, 1.7, z + 0.004], [2.62, 0.9, z + 0.004]] }), O, 0, 41, 57, W.s.g)
  rest(demo.copper(stage, [[[1.92, -0.05, z], [1.92, 0.19, z], [1.92, 0.19, 0.02]]]), O, 0, 41, 57, W.w.g); rest(demo.stopValve(stage, { hose: 0.16, seed: 4 }), [1.92, 0.19, 0], 0, 41, 57, W.w.g)
}
/** Smooth random field, three sizes on top of each other, 0 to 1 */
function murk(seed: number) {
  const h = (a: number, b: number, c: number) => { const q = Math.sin(a * 127.1 + b * 311.7 + c * 74.7 + seed * 7.13) * 43758.5453; return q - Math.floor(q) }, mix = (a: number, b: number, t: number) => a + (b - a) * t
  const one = (x: number, y: number, z: number) => { const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), u = smooth(x - i), v = smooth(y - j), at0 = (c: number) => mix(mix(h(i, j, c), h(i + 1, j, c), u), mix(h(i, j + 1, c), h(i + 1, j + 1, c), u), v); return mix(at0(k), at0(k + 1), smooth(z - k)) }
  return (x: number, y: number, z = 0) => 0.5 * one(x, y, z) + 0.3 * one(x * 2.3, y * 2.3, z * 2.3) + 0.2 * one(x * 5.3, y * 5.3, z * 5.3)
}
/**
 * Dried water stain: the same board again, darkened by vertex colours. The water came back several times, each time not quite as far, and left a
 * thin dark line where it stopped; black bloom where it stayed longest. `wet`: distance to the edge from inside, in metres. Cut off where nothing is stained.
 */
function tide(w: number, h: number, seed: number, wet: (x: number, y: number) => number, [ox, oy]: [number, number]) {
  const g = new THREE.PlaneGeometry(w, h, Math.round(w / 0.011), Math.round(h / 0.011)).toNonIndexed(), p = g.attributes.position as THREE.BufferAttribute, n = murk(seed), white = new THREE.Color('#ffffff'), rot = new THREE.Color('#6f6653'), c = new THREE.Color(), at0: number[] = [], col: number[] = []
  const tone = (x: number, y: number) => {
    const d = wet(x, y) + (n(x * 2.6, y * 2.6) - 0.5) * 0.3 + (n(x * 14, y * 14, 4) - 0.5) * 0.045; let k = 1
    for (const [i, [inset, deep, line]] of [[0, 0.07, 0.16], [0.17, 0.06, 0.06]].entries()) { const e = d - inset - (n(x * 3 + i * 9, y * 3, i) - 0.5) * 0.12; if (e > 0) k *= 1 - deep * Math.min(1, e / 0.012) - line * (0.35 + 1.1 * n(x * 6, y * 6, 11)) * Math.exp(-((e / 0.013) ** 2)) - 0.05 * Math.exp(-e / 0.05) }
    const q = 1 - k; c.setRGB(1 - q * 0.86, 1 - q, 1 - q * 1.18); return c.lerp(rot, 0.5 * smooth(seg(d + (n(x * 9, y * 9, 7) - 0.5) * 0.55, 0.3, 0.85)))
  }
  for (let i = 0; i < p.count; i += 3) { const t = [0, 1, 2].map((k) => tone(p.getX(i + k), p.getY(i + k)).clone()); if (t.every((q) => q.g > 0.985)) continue; t.forEach((q, k) => { at0.push(p.getX(i + k) + ox, p.getY(i + k) + oy, 0); col.push(...(q.g > 0.985 ? white : q).toArray()) }) }
  const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(at0, 3)); o.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); o.computeVertexNormals(); return metricUV(o, 'x', [0.2, 0.2])
}
/** Colonies of black mould on a wall: thousands of pinhead specks, densest at the bottom in the middle */
function mould(stage: Env['ctx']['stage'], m: MaterialSet, w: number, h: number, n: number, seed: number) {
  // grows where it is dampest: dense at the bottom and in the corner, in patches that run into each other
  const r = rng(Math.round(seed)), f = murk(Math.round(seed) + 2), g = new THREE.CircleGeometry(1, 9), p = g.attributes.position as THREE.BufferAttribute; for (let i = 1; i < p.count; i++) { const k = 0.72 + 0.5 * r(); p.setXY(i, p.getX(i) * k, p.getY(i) * k) }
  const items: FieldItem[] = []; for (let i = 0; i < n * 14 && items.length < n; i++) { const x = (r() - 0.5) * w, y = h * r(), d = 0.62 * f(x * 5 + 9, y * 5) + 0.38 * f(x * 19, y * 19, 5) - 0.5 - 0.2 * (y / h) - 0.12 * Math.abs((2 * x) / w) ** 3; if (r() > d * 9) continue; const s = (0.0007 + 0.0026 * r() ** 4) * (0.8 + Math.min(1, d * 6)); items.push({ p: [x, Math.max(0.01, y), r() * 0.0009], r: [0, 0, r() * 6.28], s: [s, s * (0.7 + 0.5 * r()), 1], color: ['#5d5a4c', '#6b6757', '#4d4b41', '#787260'][Math.floor(r() * 4)] } as FieldItem) }
  const o = new THREE.Group(); stage.field(metricUV(g), m.plain({ color: '#ffffff', rough: 0.95 }), items, { castShadow: false }, o); return o
}
/** Length of old wood with rot and black mould drawn over it as vertex colours: worst at one end (or in the middle), nothing at the other. Lies along x, slightly larger than the piece it covers. */
function stained(l: number, h: number, d: number, seed: number, middle = false) {
  const seg0 = (v: number) => Math.max(3, Math.round(v / 0.012)), g = metricUV(new THREE.BoxGeometry(l, h, d, seg0(l), seg0(h), seg0(d)).toNonIndexed()), p = g.attributes.position as THREE.BufferAttribute, c = new Float32Array(p.count * 3), a = new THREE.Color('#ffffff'), wet = new THREE.Color('#a98e6f'), b = new THREE.Color('#5a4736'), q = new THREE.Color(), n = murk(seed), reach = middle ? 0.75 : 0.2 + 0.75 * rng(seed * 7)()
  for (let i = 0; i < p.count; i++) { const X = p.getX(i), Y = p.getY(i), Z = p.getZ(i), x = X / l + 0.5, k = middle ? 1 - Math.abs(x - 0.45) * 2 : 1 - (X + l / 2) / reach, e = k * 1.25 + (n(X * 5, Y * 9, Z * 9) - 0.5) * 1.1 + (n(X * 34, Y * 48, Z * 48 + 3) - 0.5) * 0.55; q.copy(a).lerp(wet, smooth(seg(e, 0.35, 0.75))).lerp(b, 0.85 * smooth(seg(e, 0.62, 1.05))); q.toArray(c, i * 3) }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g
}

/** Rubble, dust and the tools of the tear-out. Every heap stays as it is until the next one replaces it. */
function mess(env: Env) {
  const { ctx: { stage }, rest } = env, glaze = '#e6dfd2', paint = '#c6bfb3'
  // One floor for all of it: what fell earlier stays where it is, what comes later lies on it. Bare wood where no tile was ever laid.
  const inBare = (x: number, z: number) => BARE.some(([a, b, c, d]) => x - X0 > a && x - X0 < c && Z1 - z > b && Z1 - z < d), faces = [paint, paint, '#b1a999', '#c1c8bb'], tile = (clumps: number, shards: number, board = false) => ({ clumps, shards, glaze, board }), MUD: demo.PowderOptions = { color: '#b3aa9b', dirt: '#8f8676', haze: 0.2, deep: 0.014 }, O: V3 = [0, 0, 0]
  const waves = (l: demo.Lie, list: [number, demo.FallOptions[], (() => void)?][], out: number) => list.forEach(([a, falls, first], i) => { first?.(); falls.forEach((f) => rest(demo.fall(stage, l, { faces, ...f }), O, 0, a, out)); rest(demo.powder(stage, l, { seed: 5, haze: 0.18, joint: [0.0508, X0, Z1], drag: i > 2 ? [[-1.15, 0.0, -0.6, -0.32], [-0.95, 0.3, -0.4, 0.0]] : [] }), O, 0, a, list[i + 1]?.[0] ?? out) })
  const lie = new demo.Lie([X0, Z0, X1, Z1]).ground((x, z) => (inBare(x, z) ? -0.0102 : 0.0048)), tub: Opening[] = [[X0, Z0, X0 + 1.46, Z0 + 0.78], [X0, Z0, X0 + 0.78, Z0 + 1.46]], west: [[number, number], [number, number]] = [[X0, 1.7], [X0, Z0 + 0.1]], north: [[number, number], [number, number]] = [[X0 + 0.1, Z0], [X1 - 0.4, Z0]], south: [[number, number], [number, number]] = [[X0 + 0.3, Z1], [X1 - 0.4, Z1]]
  lie.path = [[2.1, 0.35], [0.7, 0.05], [-0.35, -0.2], [-1.0, 0.25], [-0.75, 0.75]]; lie.tread = 0.19; tub.forEach((q) => lie.keep(q)); lie.keep([X0, 0.12, X0 + 0.72, 1.62]); for (const [x, z, a] of [[-0.12, -1.36, 0.33], [-0.2, 0.45, 0.17], [0.42, -1.6, 0.13], [-0.35, -0.62, 0.13]]) lie.keep([x - a, z - a, x + a, z + a], 8.4)
  waves(lie, [
    [43, [{ seed: 71, at: [-0.68, -0.42], r: [0.42, 0.24], turn: 0.75, tile: tile(9, 110), crumbs: 700 }, { seed: 72, wall: [[-1.98, Z1], [-1.3, Z1]], out: [0, -1], faces: ['#efdcb4'], slabs: 3, lean: 1, pieces: 5, chips: 20, crumbs: 200, reach: 0.4 }]],
    [44, [{ seed: 73, at: [-0.66, -0.4], r: [0.55, 0.3], turn: 0.75, tile: tile(12, 220), crumbs: 900 }, { seed: 74, wall: [[-1.95, Z1], [-1.25, Z1]], out: [0, -1], faces: ['#efdcb4'], slabs: 3, lean: 1, pieces: 6, chips: 30, crumbs: 240, reach: 0.4 }, { seed: 75, wall: [[-0.6, -1.0], [-1.3, -0.35]], out: [0.7, 0.7], slabs: 5, pieces: 7, chips: 60, crumbs: 500, reach: 0.5 }]],
    [46, [{ seed: 76, wall: west, out: [1, 0], slabs: 5, lean: 2, pieces: 22, chips: 130, crumbs: 1100, reach: 0.5, tile: tile(8, 90, true) }, { seed: 77, wall: north, out: [0, 1], slabs: 4, lean: 1, pieces: 18, chips: 110, crumbs: 900, reach: 0.5, tile: tile(6, 80, true) }], () => { lie.free().keep([X0, 0.12, X0 + 0.72, 1.62]); for (const [x, z] of [[-1.98, -1.53], [-1.84, -1.68]]) lie.keep([x - 0.03, z - 0.03, x + 0.03, z + 0.03], 8.4) }], // the pipes of the tub stick up
    [47, [{ seed: 78, wall: south, out: [0, -1], slabs: 6, lean: 3, pieces: 20, chips: 130, crumbs: 1100, reach: 0.5 }, { seed: 79, wall: north, out: [0, 1], slabs: 2, pieces: 12, chips: 60, crumbs: 500, reach: 0.6 }, { seed: 93, at: [0.1, 0.1], r: [1.2, 0.8], pieces: 6, chips: 60, crumbs: 900, tile: tile(2, 50, true) }], () => lie.free()],
    [48, [{ seed: 80, wall: west, out: [1, 0], slabs: 3, pieces: 10, chips: 60, crumbs: 500, reach: 0.6 }, { seed: 81, wall: south, out: [0, -1], slabs: 3, pieces: 8, chips: 50, crumbs: 400, reach: 0.6 }]],
  ], 49)
  // The boards are out of the west end before the floor is opened there; the floor tile follows and is shovelled to the door.
  const second = (a: number, b: number, open: Opening[], seed: number, falls: demo.FallOptions[], y: number, o: demo.PowderOptions = {}) => { const l = new demo.Lie([X0, Z0, X1, Z1]).ground(() => y); open.forEach(([x0, z0, x1, z1]) => l.keep([x0 - 0.04, z0 - 0.04, x1 + 0.04, z1 + 0.04])); l.path = [[2.1, 0.2], [0.9, -0.1], [-0.4, -0.35]]; l.tread = 0.17; falls.forEach((f) => rest(demo.fall(stage, l, { faces, ...f }), O, 0, a, b)); rest(demo.powder(stage, l, { seed, haze: 0.14, ...o }), O, 0, a, b) }
  const small: Opening[] = [[-1.63, -1.38, -1.47, -1.22]], first: Opening[] = [[X0 - 0.2, -1.71, -1.18, -0.8]], [wz0, wx, wz1] = CUT.strip, wide: Opening[] = [[X0 - 0.2, Z0 - 0.2, S.x1, S.z], [S.x1 - 0.1, wz0, wx, wz1], [X0 - 0.2, S.z - 0.1, CUT.toilet[0], CUT.toilet[1]]]
  second(49, 50, small, 5, [{ seed: 82, at: [0.15, 0.55], r: [0.55, 0.36], slabs: 9, pieces: 26, chips: 130, crumbs: 1300 }, { seed: 83, at: [-0.7, -0.2], r: [0.6, 0.45], tile: tile(16, 260), crumbs: 1300 }, { seed: 84, wall: south, out: [0, -1], slabs: 4, pieces: 6, chips: 40, crumbs: 400 }], 0, MUD)
  second(50, 52, first, 6, [{ seed: 85, at: [-0.22, -0.5], r: [0.5, 0.33], turn: 0.3, tile: tile(26, 460), crumbs: 3000 }, { seed: 86, at: [-0.35, 0.1], r: [0.8, 0.7], tile: tile(5, 90), crumbs: 900 }, { seed: 87, wall: [[0.4, Z0], [X1 - 0.3, Z0]], out: [0, 1], pieces: 3, chips: 18, crumbs: 260 }], -0.0088, MUD)
  second(52, 53, wide, 6, [{ seed: 88, at: [0.35, 0.42], r: [0.42, 0.3], turn: 0.3, tile: tile(28, 300), crumbs: 1900 }, { seed: 89, at: [-0.25, 0.1], r: [0.5, 0.45], tile: tile(2, 40), crumbs: 700 }], -0.0088, MUD)
  second(53, 55, wide, 6, [{ seed: 90, at: [0.55, 0.85], r: [0.4, 0.28], turn: 0.3, tile: tile(20, 220), crumbs: 1500 }], -0.0098, MUD); second(55, 56, wide, 6, [{ seed: 91, at: [0.45, 0.9], r: [0.2, 0.15], tile: tile(2, 40), crumbs: 900 }], -0.0102, MUD)
  const cutAt = (a: number, b: number, line: [number, number][], open: Opening[], seed: number) => rest(demo.sawdust(stage, line.slice(1).map((q, i): Opening => [...line[i], ...q]), open, { seed, y: -0.0102 }), O, 0, a, b)
  cutAt(50, 52, [[X0, -1.73], [-1.17, -1.73], [-1.16, -0.78], [X0, -0.77]], first, 2); cutAt(52, 55, [[S.x1 + 0.02, Z0], [S.x1 + 0.02, wz0 - 0.02], [wx + 0.02, wz0 - 0.02], [wx + 0.02, wz1 + 0.02], [S.x1 + 0.02, wz1 + 0.02], [S.x1 + 0.02, S.z + 0.02], [CUT.toilet[0] + 0.02, S.z + 0.02], [CUT.toilet[0] + 0.02, CUT.toilet[1] + 0.02], [X0, CUT.toilet[1] + 0.02]], wide, 3)
  rest(demo.looseBatt(stage, 4, 1.0), [0.95, 0.002, -0.85], 0.5, 48, 50)
  // tools, where they were put down
  rest(demo.sledge(stage), [0.12, 0.02, -1.6], [-0.18, 0.3, 0], 43, 45); rest(demo.sledge(stage), [0.42, 0.02, -1.6], [-0.18, 0.2, 0], 47, 52); rest(demo.pryBar(stage), [-0.66, 0.02, 0.36], [Math.PI / 2, 0, 0.5], 41, 46); rest(demo.pryBar(stage), [-0.42, -0.002, 0.68], [Math.PI / 2, 0, -0.5], 49, 54)
  rest(demo.shovel(stage), [-0.35, 0.03, -0.62], [-0.515, 0, -0.152], 47, 48); rest(demo.shovel(stage), [-0.3, 0, 1.68], [0.13, Math.PI, 0.05], 48, 56)
  rest(job.toolBag(stage), [-0.15, 0.006, -0.75], 0.6, 39, 43); rest(demo.recipSaw(stage), [-0.62, -0.006, 0.12], [0, 2.7, 0], 50, 57)
  rest(job.bucket(stage, '#cf5d27'), [-0.4, 0.004, -0.05], 0.5, 39, 43); const pail = new THREE.Group(), load = demo.load(stage, { seed: 14, r: [0.142, 0.142], deep: 0.045, most: 0.15, slabs: 0, pieces: 0, chips: 0, crumbs: 260, tile: { ...tile(4, 70), lumps: 60 } }); load.position.y = 0.358; pail.add(job.bucket(stage, '#cf5d27', { mud: '#b9b3a6' }), load); rest(pail, [-0.2, 0.004, 0.45], 0.5, 44, 50)
  const bin = demo.wasteCan(stage, '#5d6466', false); bin.add(demo.canLoad(stage, { seed: 5, faces })); rest(bin, [-0.12, 0.004, -1.36], 0.6, 47, 50); rest(job.ladder(stage), [-1.05, 0.004, 1.02], 2.2, 47, 49)
  for (const [i, x, z, a] of [[1, 0.62, 1.48, 50], [2, 1.2, 1.46, 51], [3, 1.72, 1.4, 53], [4, 1.5, 0.92, 54]]) rest(demo.bag(stage, i, 0.86 + 0.05 * (i % 3)), [x, -0.006, z], i * 1.9, a, 56)
}

/** New drains between the joists, floor closed, framing, pipes and cable, boards, waterproofing. In the order the inspector wants to see it. */
function construction(env: Env) {
  const { ctx: { mats: m, stage }, W, rest, L } = env, O: V3 = [0, 0, 0], z = MID, DONE = T.done * 126, top = -0.0105
  const pine = m.surface('pine'), red = m.plain({ color: '#c23a2c', rough: 0.4 }), blue = m.plain({ color: '#2a63b5', rough: 0.4 }), white = m.plain({ color: '#efede6', rough: 0.35 }), brass = m.surface('brushed', { color: '#c79a4e' }), wire = m.plain({ color: '#e3b92e', rough: 0.55 }), boxBlue = m.plain({ color: '#2c69b8', rough: 0.6 }), zinc = m.surface('galvanized'), rubber = m.plain({ color: '#1b1b1c', rough: 0.65 })
  const raw = m.surface('cementBoard', { k: [0, 0, 0, 0] }), wet = m.surface('membrane'), coat = m.surface('membrane', { cA: '#7fb0aa', cB: '#8d9f9a' }), ply = m.surface('subfloor'), P2 = Math.PI / 2
  const group = (p: V3, r: V3) => { const g = new THREE.Group(); g.position.set(...p); g.rotation.set(...r); stage.group.add(g); return g }

  // ---- drains: PVC with a trap for shower and tub, 3 in. for the toilet, joined to what is left of the iron with a banded rubber sleeve
  rest(stage.mesh(metricUV(at(cyl(0.05, 0.05, 0.26, 28, 'x'), -2.09, -0.178, 0.36)), m.surface('soil', { color: '#4a4541', scale: 0.35, normal: 0.35, rough: 0.8 })), O, 0, 57, 62)
  rest(stage.mesh(at(cyl(0.058, 0.058, 0.12, 30, 'x', 0.004), -1.96, -0.178, 0.36), rubber), O, 0, 57, 62); rest(stage.mesh(merge([-0.04, 0.04].flatMap((d) => [at(cyl(0.0595, 0.0595, 0.014, 30, 'x'), -1.96 + d, -0.178, 0.36), at(box(0.014, 0.014, 0.022), -1.96 + d, -0.113, 0.365)])), zinc), O, 0, 57, 62)
  rest(demo.drain(stage, [[[-1.93, -0.178, 0.36], [-1.795, -0.175, 0.36], [-1.795, -0.158, 1.17], [-1.795, 0.0, 1.17]]], { r: 0.0445 }), O, 0, 57, 62)
  rest(demo.drain(stage, [[[-1.825, -0.012, -0.65], [-1.825, -0.215, -0.65], [-1.825, -0.215, -0.48], [-1.825, -0.115, -0.48], [-1.825, -0.14, 0.2], [-1.795, -0.165, 0.33]]], { r: 0.0302 }), O, 0, 58, 62)
  rest(demo.drain(stage, [[[TUB[0] + 0.1, 0.0, TUB[1]], [TUB[0] + 0.1, -0.2, TUB[1]], [TUB[0] - 0.05, -0.2, TUB[1]], [TUB[0] - 0.05, -0.11, TUB[1]], [-1.945, -0.15, TUB[1]], [-1.945, -0.17, 0.12], [-1.85, -0.18, 0.3]]], { r: 0.022 }), O, 0, 58, 62)
  rest(stage.mesh(merge([[-0.3, -0.172, 0.0325], [0.05, -0.18, 0.0325], [0.75, -0.212, 0.047], [1.05, -0.206, 0.047]].flatMap(([zz, y]) => [at(box(0.372, 0.0009, 0.02, { bevel: 0 }), -1.878, y, zz), ...[-1, 1].map((k) => at(box(0.0009, 0.07, 0.02, { bevel: 0 }), -1.878 + k * 0.1855, y + 0.035, zz))])), zinc), O, 0, 58, 62)
  // the stack: sawn off above the floor, new 3 in. PVC up to the vent, a banded sleeve at both ends
  const sleeve = (y: number) => rest(new bath.Parts(stage).put(rubber, cyl(0.051, 0.051, 0.11, 32, 'y', 0.004)).put(zinc, merge([-0.036, 0.036].flatMap((d) => [at(cyl(0.0525, 0.0525, 0.013, 32), 0, d, 0), at(box(0.022, 0.014, 0.013), 0.012, d, 0.055)]))).group(), [STACK, y, -0.068], 0, 57, DONE, W.w.g)
  rest(demo.stack(stage, STACK, -0.068, -0.28, 0.44, { r: 0.044, hubs: [0.1] }), O, 0, 57, DONE, W.w.g); rest(demo.drain(stage, [[[STACK, 0.44, -0.068], [STACK, 1.4, -0.068], [STACK, 2.36, -0.068]]], { r: 0.0445 }), O, 0, 57, DONE, W.w.g); rest(demo.stack(stage, STACK, -0.068, 2.36, H, { r: 0.044 }), O, 0, 57, DONE, W.w.g); sleeve(0.44); sleeve(2.36)
  rest(stage.mesh(merge([0.98, 1.88].map((y) => at(box(0.264, 0.02, 0.0012, { bevel: 0 }), 1.3896, y, -0.0225))), zinc), O, 0, 58, DONE, W.w.g)
  // sisters beside the rotten joists
  rest(stage.mesh(merge([JOISTS[1], JOISTS[2]].map((x, i) => at(box(0.037, 0.23, 2.6, { bevel: 0.002, grain: 'z', uv: [i * 0.8, i * 0.21] }), x + 0.038, top - 0.018 - 0.117, -0.5))), pine), O, 0, 57, 62)
  // hot and cold: one line each along the first bay, crimped tees through the joist into the wall, a branch across to the tub filler. Wall coordinates: `HOT`, `COLD` = height and distance from the wall
  const HOT = [-0.085, 0.056], COLD = [-0.113, 0.1], pex = (l: V3[][]) => merge(l.map((q) => pipe(q, 0.0085, 0.05, 12))), up = (u: number, [y, d]: number[], y1: number, zz = z): V3[] => [[u, y, d], [u, y, zz], [u, y1, zz]], fill = (u: number, [y, d]: number[], x: number, u1: number): V3[] => [[u, y, d], [u, y, x - X0], [u1, y, x - X0], [u1, 0, x - X0]]
  rest(stage.mesh(pex([[[0.04, HOT[0], HOT[1]], ...fill(2.88, HOT, 0, 2.565)], up(1.7, HOT, 0.05), up(2.52, HOT, 0.05)]), red), O, 0, 59, 62, W.w.g); rest(stage.mesh(pex([[[0.04, COLD[0], COLD[1]], ...fill(2.82, COLD, 0.045, 2.525)], up(2.72, COLD, 0.05, z - 0.014), up(1.9, COLD, 0.05, z - 0.014), up(0.83, COLD, 0.05)]), blue), O, 0, 59, 62, W.w.g)
  rest(stage.mesh(pex([[[1.7, 0.0, z], [1.7, 0.46, z]], [[2.52, 0.0, z], [2.52, 0.46, z]]]), red), O, 0, 59, 66, W.w.g); rest(stage.mesh(pex([[[1.9, 0.0, z - 0.014], [1.9, 0.5, z - 0.014]], [[2.72, 0.0, z - 0.014], [2.72, 0.5, z - 0.014]], [[0.83, 0, z], [0.83, 0.4, z]]]), blue), O, 0, 59, 66, W.w.g)
  // capped and under pressure, with a gauge on one of them, until somebody has looked at it
  rest(plumb.gauge(stage, 0.045), [1.7, 0.5, z - 0.035], 0, 59, 62, W.w.g)
  rest(stage.mesh(merge(([[2.52, 0.46, z], [1.9, 0.5, z - 0.014], [2.72, 0.5, z - 0.014], [0.83, 0.4, z]] as V3[]).map(([x, y, zz]) => at(cyl(0.0115, 0.0115, 0.02, 16, 'y', 0.001), x, y + 0.004, zz))), m.plain({ color: '#b98d46', rough: 0.35, metal: 1 })), O, 0, 59, 65, W.w.g)
  rest(stage.mesh(merge(([[1.7, HOT], [2.52, HOT], [0.83, COLD], [1.9, COLD], [2.72, COLD]] as [number, number[]][]).flatMap(([u, [y, d]]) => [at(cyl(0.0112, 0.0112, 0.052, 16, 'x'), u, y, d), at(cyl(0.0112, 0.0112, 0.026, 16, 'z'), u, y, d - 0.013)])), m.plain({ color: '#b98d52', rough: 0.35, metal: 1 })), O, 0, 59, 62, W.w.g)
  rest(stage.mesh(merge([0.45, 1.25, 2.1].flatMap((u) => [at(box(0.022, 0.024, 0.05, { bevel: 0.003 }), u, HOT[0], 0.0655), at(box(0.022, 0.024, 0.062, { bevel: 0.003 }), u + 0.06, COLD[0], 0.071)])), white), O, 0, 59, 62, W.w.g)
  const riser = (x: number, zz: number) => pipe([[x, -0.03, zz], [x, 0.13, zz]], 0.0085, 0.06, 12); rest(stage.mesh(riser(0.0, -0.89), red), O, 0, 59, 79); rest(stage.mesh(riser(0.045, -0.85), blue), O, 0, 59, 79)
  // new plywood, glued and screwed; what comes through it
  const cutZ = Z0 + 1.2192, [tx, tz] = CUT.toilet, [sz0, sx, sz1] = CUT.strip
  for (const [i, [x0, z0, x1, z1, a]] of ([[X0, Z0, S.x1, cutZ, 60], [S.x1, sz0, sx, sz1, 61], [X0, cutZ, S.x1, S.z, 61], [X0, S.z, tx, tz, 61]] as const).entries()) {
    const w = x1 - x0 - 0.003, d = z1 - z0 - 0.003, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2; rest(stage.mesh(box(w, 0.018, d, { bevel: 0.001, uv: [i * 0.53, i * 0.37] }), ply), [cx, top - 0.009, cz], 0, a, DONE)
    const heads = JOISTS.filter((x) => x > x0 - 0.03 && x < x1 + 0.03).flatMap((x) => Array.from({ length: Math.ceil(d / 0.2) }, (_, k) => ({ p: [Math.min(x1 - 0.02, Math.max(x0 + 0.02, x)), top + 0.0002, z0 + 0.03 + (k * (d - 0.06)) / Math.max(1, Math.ceil(d / 0.2) - 1)] as V3 }))); rest(stage.field(cyl(0.0045, 0.0045, 0.0008, 10), m.plain({ color: '#5b5547', rough: 0.5, metal: 0.6 }), heads, { castShadow: false }), O, 0, a, DONE)
  }
  const plug = m.plain({ color: '#b3302a', rough: 0.5 })
  rest(new bath.Parts(stage).put(white, lathe([[0.047, -0.03], [0.047, 0.006], [0.09, 0.006], [0.09, 0.014], [0.05, 0.014], [0.044, 0.008], [0.044, -0.03]], 40)).put(plug, cyl(0.043, 0.043, 0.012, 32), 0, 0.004, 0).put(zinc, merge([-1, 1].map((k) => at(cyl(0.003, 0.003, 0.05, 10), k * 0.074, 0.03, 0)))).group(), [-1.795, 0, 1.17], 0.3, 61, 104)
  rest(new bath.Parts(stage).put(white, merge([cyl(0.024, 0.024, 0.1, 24), at(cyl(0.029, 0.029, 0.02, 24, 'y', 0.003), 0, 0.05, 0)])).group(), [TUB[0] + 0.1, 0, TUB[1]], 0, 61, 98)

  // ---- framing: partition, privacy screen, bench and curb in 2x lumber
  type Stick = [V3, V3, 'x' | 'y' | 'z', number]; const lum: Stick[] = []
  lum.push([[(X0 + S.x1) / 2, 0.019 + top, 0.48], [S.x1 - X0, 0.038, 0.089], 'x', 62], [[-0.89, 0.019 + top, 0.83], [0.089, 0.038, 0.58], 'z', 62], [[(X0 + S.x1) / 2, H - 0.019, 0.48], [S.x1 - X0, 0.038, 0.089], 'x', 62], [[-0.89, H - 0.019, 0.83], [0.089, 0.038, 0.58], 'z', 63])
  for (const [i, x] of [X0 + 0.02, -1.7, -1.29, -0.86].entries()) lum.push([[x, H / 2, 0.48], [0.038, H - 0.084, 0.089], 'y', i < 2 ? 62 : 63]); for (const zz of [0.62, 0.86, 1.1]) lum.push([[-0.89, H / 2, zz], [0.089, H - 0.084, 0.038], 'y', 63])
  for (const zz of [S.bench - 0.044, Z0 + 0.03]) for (const y of [0.012, S.benchH - 0.033]) lum.push([[(X0 + S.x0) / 2 - 0.007, y, zz], [1.13, 0.038, 0.06], 'x', 64])
  for (const x of [X0 + 0.03, -1.72, -1.33, S.x0 - 0.044]) for (const zz of [S.bench - 0.044, Z0 + 0.03]) lum.push([[x, S.benchH / 2, zz], [0.038, S.benchH - 0.08, 0.06], 'y', 64]); for (const x of [X0 + 0.03, -1.52, S.x0 - 0.03]) lum.push([[x, S.benchH - 0.03, (S.bench + Z0) / 2], [0.038, 0.036, 0.22], 'z', 64])
  for (const y of [0.01, 0.048]) lum.push([[-0.89, y, (Z0 + S.z) / 2], [0.089, 0.037, S.z - Z0], 'z', 64])
  for (const [i, [p, s, ax, a]] of lum.entries()) rest(stage.mesh(box(...s, { grain: ax, uv: [i * 0.37, i * 0.13] }), pine), p, 0, a, DONE)

  // ---- shower valves on blocking, copper round the niche to the heads, PEX from the floor, plates where a screw could reach a pipe
  for (const [i, u] of [1.8, 2.62].entries()) {
    const a = 65 + i * 0.5
    rest(stage.mesh(merge([box(0.366, 0.089, 0.038, { uv: [i, 0] }), at(box(0.366, 0.089, 0.038, { uv: [i + 0.5, 0.2] }), i ? 0.04 : 0.045, 1.04, 0), at(box(0.366, 0.089, 0.038, { uv: [i, 0.4] }), i ? 0.04 : 0.045, -0.06, -0.012)]), pine), [u + (i ? 0.04 : 0.045), 1.14, z - 0.024], 0, a, DONE, W.w.g)
    rest(stage.mesh(merge([softBox(0.09, 0.075, 0.055, 0.012, 3), at(cyl(0.027, 0.03, 0.05, 24, 'z', 0.003), 0, 0, 0.04), at(cyl(0.013, 0.013, 0.13, 14), 0, 0, 0), at(cyl(0.013, 0.013, 0.13, 14, 'x'), 0, 0, 0)]), brass), [u, 0.98, z], 0, a, DONE, W.w.g)
    const side0 = i ? 3.51 : 1.503, zr = -0.05; rest(demo.copper(stage, [[[u, 1.04, z], [u, 1.12, zr], [side0, 1.12, zr], [side0, HEAD_Y, zr], [u + 0.16, HEAD_Y, zr], [u + 0.16, HEAD_Y, 0.0]], [[u + 0.06, 0.98, z], [u + 0.32, 0.98, z], [u + 0.32, 0.98, 0.0]]], { fresh: true, joints: [[side0, 1.7, zr]] }), O, 0, a + 0.4, DONE, W.w.g)
    rest(stage.mesh(pipe([[u - 0.1, -0.1, z], [u - 0.1, 0.98, z], [u - 0.06, 0.98, z]], 0.0085, 0.035, 12), red), O, 0, a + 1, DONE, W.w.g); rest(stage.mesh(pipe([[u + 0.1, -0.1, z - 0.014], [u + 0.1, 0.9, z - 0.014], [u + 0.0, 0.9, z - 0.004], [u + 0.0, 0.925, z]], 0.0085, 0.035, 12), blue), O, 0, a + 1, DONE, W.w.g)
    rest(stage.mesh(merge([0.35, 0.68].flatMap((y) => [-0.1, 0.1].map((d) => at(box(0.032, 0.012, 0.024, { bevel: 0.002 }), u + d, y, z - 0.014)))), white), O, 0, a + 1, DONE, W.w.g)
  }
  // caps and plaster guards stay on until the trim-out
  for (const u of [1.8, 2.62]) rest(new bath.Parts(stage).put(m.plain({ color: '#c9ccc9', rough: 0.5 }), merge([lathe([[0.034, 0], [0.056, 0], [0.056, 0.026], [0.05, 0.03], [0.034, 0.03], [0.034, 0]], 36)]), u, 0.95, 0.001, P2).put(m.plain({ color: '#17181a', rough: 0.8 }), cyl(0.034, 0.034, 0.004, 28, 'z'), u, 0.95, 0.013).put(brass, cyl(0.008, 0.008, 0.05, 14, 'z'), u, 0.95, 0.03).put(m.plain({ color: '#c67f55', rough: 0.25, metal: 1 }), merge([[u + 0.16, HEAD_Y], [u + 0.32, 0.98]].flatMap(([x, y]) => [at(cyl(0.0082, 0.0082, 0.07, 14, 'z'), x, y, 0.02), at(cyl(0.0105, 0.0105, 0.016, 14, 'z', 0.003), x, y, 0.052)]))).group(), O, 0, 70, 104, W.w.g)
  // ---- basins, toilet supply
  const [b0, b1] = [0.19 + 0.25 * 1.83, 0.19 + 0.75 * 1.83]
  rest(demo.drain(stage, [[[b0, 0.5, 0.0], [b0, 0.5, z], [b1, 0.44, z]], [[b1, 0.5, 0.0], [b1, 0.5, z], [b1, -0.2, z]], [[b1, 0.5, z], [b1, H, z]]], { r: 0.022, joints: [[b1, 0.24, z], [b1, 1.3, z]] }), O, 0, 65, DONE, W.s.g)
  for (const u of [b0, b1]) for (const [d, c] of [[-0.1, red], [0.1, blue]] as const) rest(stage.mesh(merge([pipe([[u + d, -0.2, z], [u + d, 0.58, z], [u + d, 0.58, 0.0]], 0.0085, 0.05, 12), at(box(0.032, 0.012, 0.024, { bevel: 0.002 }), u + d, 0.3, z - 0.01)]), c), O, 0, 66, DONE, W.s.g)
  rest(new bath.Parts(stage).put(white, merge([b0, b1].flatMap((u) => [at(cyl(0.022, 0.022, 0.09, 22, 'z'), u, 0.5, 0.035), at(cyl(0.027, 0.027, 0.018, 22, 'z', 0.003), u, 0.5, 0.082)]))).put(red, merge([b0, b1].map((u) => at(cyl(0.0085, 0.0085, 0.09, 12, 'z'), u - 0.1, 0.58, 0.035)))).put(blue, merge([b0, b1].map((u) => at(cyl(0.0085, 0.0085, 0.09, 12, 'z'), u + 0.1, 0.58, 0.035)))).put(brass, merge([b0, b1].flatMap((u) => [-0.1, 0.1].map((d) => at(cyl(0.0105, 0.0105, 0.016, 12, 'z', 0.002), u + d, 0.58, 0.082))))).group(), O, 0, 70, 100, W.s.g)
  rest(stage.mesh(pipe([[0.83, -0.1, z], [0.83, 0.18, z], [0.83, 0.18, 0]], 0.0085, 0.05, 12), blue), O, 0, 66, DONE, W.w.g); rest(demo.stopValve(stage), [0.83, 0.18, FACE], 0, 96, 104, W.w.g)
  const plate13 = (l: [number, number][], f: Env['W']['n'], a: number) => rest(stage.field(box(0.038, 0.13, 0.0016, { bevel: 0 }), zinc, l.map(([x, y]) => ({ p: [x, y, -0.0119] as V3 })), {}, f.g), O, 0, a, DONE, f.g)
  plate13([[2.051, 0.98], [2.8638, 0.98], ...[1.541, 1.6446, 2.8638, 3.2702, 3.439].flatMap((x): [number, number][] => [[x, 1.12], [x, HEAD_Y]])], W.w, 67); plate13(studsOf(X1 - X0).filter((x) => x > b0 && x < b1).map((x) => [x, 0.48]), W.s, 67); plate13([[2.4574, 0.92], [1.2382, 1.62]], W.s, 68)
  // ---- cable: from the ceiling to the switches, on to the mirror, and to the warmer and the niches; stapled and drilled through the studs
  const run = (f: Env['W']['n'], pts: V3[][], a: number) => rest(demo.cable(stage, pts, { color: '#e3b92e', r: 0.0055, staples: pts.flatMap((q) => q.slice(1, -1).map((v): V3 => [v[0], v[1], v[2] + 0.005])) }), O, 0, a, DONE, f.g), shell6 = merge([at(box(0.058, 0.095, 0.004), 0, 0, -0.0275), ...[-1, 1].map((s) => at(box(0.004, 0.095, 0.059), s * 0.027, 0, 0)), ...[-1, 1].map((s) => at(box(0.058, 0.004, 0.059), 0, s * 0.046, 0))])
  run(W.s, [[[2.42, H, z], [2.41, 2.1, z], [2.42, 1.5, z], [2.38, 1.12, z]], [[2.3, 1.1, z], [2.24, 1.3, z], [1.7, 1.36, z], [1.24, 1.4, z], [1.12, 1.56, z]], [[2.28, H, z], [2.28, 2.3, z], [2.28, 2.02, z - 0.03]], [[2.29, 1.1, z], [2.2, 1.17, z], [2.03, 1.15, z], [2.003, 1.06, z]]], 66); run(W.n, [[[1.86, H, z], [1.85, 1.9, z], [1.86, 1.45, z], [1.72, 1.4, z]], [[1.05, H, z], [1.06, 1.7, z], [1.1, 1.24, z - 0.03], [1.36, 1.19, z - 0.03]]], 67); run(W.w, [[[2.24, H, z], [2.26, 2.1, z], [2.25, 1.8, z], [2.25, 1.6, z]]], 67); rest(stage.mesh(tube([[2.25, 1.56, z], [2.25, 1.52, z], [2.262, 1.495, z + 0.012], [2.254, 1.465, z + 0.02]], 0.0024, { radial: 8 }), white), O, 0, 67, 99, W.w.g)
  // Boxes stand proud of the studs by the thickness of the board, which is cut out around them, and so is the tile later. The wires stay folded inside until the wall is done
  for (const [f, l, boarded, wires] of [[W.s, [[2.30, 1.06, 88], [2.38, 1.06, 88], [2.003, 1.02, 88], [1.105, 1.58, 88]], 72, 92], [W.n, [[1.7, 1.36, 85]], 71, 89]] as [Env['W']['n'], [number, number, number][], number, number][]) {
    rest(stage.field(shell6, boxBlue, l.map(([x, y]) => ({ p: [x, y, -0.0297] as V3 })), {}, f.g), O, 0, 66, DONE, f.g)
    const mouth = () => { const g = new THREE.Group(); g.add(stage.mesh(at(box(0.052, 0.09, 0.001, { bevel: 0 }), 0, 0, 0.0004), m.plain({ color: '#101113', rough: 0.9 })), stage.mesh(bath.frame(0.06, 0.098, 0.003, 0.003, 0), boxBlue)); return g }
    for (const [x, y, tiled] of l) { const end = f === W.n ? 104 : y > 1.5 ? 102 : 105, w = demo.whip(stage, x * 10); w.rotation.x = -0.6; rest(mouth(), [x, y, 0.0012], 0, boarded, tiled, f.g); rest(mouth(), [x, y, FACE], 0, tiled, end, f.g); const g = new THREE.Group(); w.position.set(0, 0.01, -0.006); g.add(w); rest(g, [x, y, FACE], 0, wires, end, f.g) }
  }
  // Holes for the cans, tails of cable hanging until the trims go in
  rest(stage.field(new THREE.CircleGeometry(0.056, 28).rotateX(P2) as THREE.BufferGeometry, m.plain({ color: '#0d0c0b', rough: 1 }), CANS.map(([x, zz]) => ({ p: [x, H - 0.004, zz] as V3 })), { castShadow: false }), O, 0, 67, 100); rest(stage.field(tube([[0, 0.02, 0], [0.012, -0.08, 0.005], [-0.012, -0.15, 0.012], [0.01, -0.21, 0]], 0.004, { radial: 7 }), wire, CANS.map(([x, zz], i) => ({ p: [x, H, zz] as V3, r: [0, i * 1.7, 0] as V3 }))), O, 0, 68, 100)
  // housing of the exhaust fan between two joists, open until the grille goes on
  rest(new bath.Parts(stage).put(m.plain({ color: '#131211', rough: 1 }), box(0.236, 0.001, 0.236, { bevel: 0 })).put(zinc, bath.frame(0.25, 0.25, 0.007, 0.004, 0).rotateX(P2), 0, 0.001, 0).put(zinc, box(0.09, 0.0012, 0.09, { bevel: 0 }), 0.03, -0.0008, 0.03).group(), [FAN[0], H - 0.0032, FAN[1]], 0, 67, 101)
  batts(stage, W.n, { openings: [WIN, GOLD], in: [F(67.6), F(69.8)], coveredAt: T.done })
  // short pieces cut to fit around the recess and the window
  rest(stage.mesh(merge(([[1.26, 0.05, 1.338, 2.5], ...[[1.383, 1.622], [1.667, 2.017]].flatMap(([p, q]) => [[p, 0.05, q, 0.935], [p, 1.345, q, 2.5]]), ...[[2.205, 2.435], [2.48, 2.84], [2.885, 3.245]].flatMap(([p, q]) => [[p, 0.05, q, 0.955], [p, 2.295, q, 2.5]])] as Opening[]).map(([x0, y0, x1, y1], i) => at(box(x1 - x0, y1 - y0, 0.07, { bevel: 0.018, grain: 'y', uv: [i * 0.37, i * 0.21] }), (x0 + x1) / 2, (y0 + y1) / 2, -0.0577))), m.surface('fiberglass')), O, 0, 70, DONE, W.n.g)

  // ---- cement board, 3x5 sheets with staggered joints, screws, then mesh tape and thinset over the joints
  const ops = { n: [WIN, GOLD], w: [NICHE], s: [SHELF] }, tones = ['#a7a298', '#a7a298', '#a7a298'], sheet = { tw: 1.524, th: 0.9144, gap: 0.003, shift: 0.5, continuous: true, lift: -0.0065 }, slabG = box(1, 1, 0.0125, { bevel: 0, grain: 'x' })
  for (const [k, a] of [['w', 69], ['n', 70], ['s', 71]] as const) {
    const f = W[k], n = Math.ceil(H / sheet.th) * Math.ceil(f.w / sheet.tw), when = (x: number, y: number) => F(a + 2.2 * ((Math.floor(y / sheet.th) * Math.ceil(f.w / sheet.tw) + x / sheet.tw) / n)), hang = bath.layTiles({ ...sheet, o: O, r: O, w: f.w, h: H - 0.004, holes: ops[k], in: (x, y) => [when(x, y), when(x, y)], out: () => [T.done, T.done] })
    bath.metricInstances(stage.field(slabG, raw, hang.items, {}, f.g))
    const heads: [number, number][] = [], free = (x: number, y: number) => !ops[k].some((q) => x > q[0] - 0.02 && x < q[2] + 0.02 && y > q[1] - 0.02 && y < q[3] + 0.02); for (const x of studsOf(f.w)) for (let y = 0.08; y < H - 0.03; y += 0.2) if (free(x, y)) heads.push([x, y])
    stage.field(cyl(0.0046, 0.0046, 0.0009, 10, 'z'), m.plain({ color: '#6d6a60', rough: 0.45, metal: 0.7 }), heads.map(([x, y]) => { const row = Math.floor(y / sheet.th), c = (Math.floor((x + (row % 2) * 0.762) / 1.524) + 0.5) * 1.524 - (row % 2) * 0.762, t = when(c, (row + 0.5) * sheet.th); return { p: [x, y, 0] as V3, in: [t, t] as [number, number], out: [T.done, T.done] as [number, number] } }), { castShadow: false }, f.g)
    const butts: [number, number, number][] = []; for (let r = 0; r < 3; r++) for (let x = r % 2 ? 0.762 : 1.524; x < f.w - 0.05; x += 1.524) butts.push([x, r * 0.9144, Math.min(H, (r + 1) * 0.9144)])
    fit.mud(stage, f, { openings: ops[k], rows: [0.9144, 1.8288], butts, screws: [], coats: [F(a + 3)], widths: [0.13], tones, until: T.done })
  }
  const wrap = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => box(x1 - x0, y1 - y0, z1 - z0, { bevel: 0.001, grain: 'x' }).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
  const rows3 = [[0, 0.9129], [0.9159, 1.8273], [1.8303, H]]; rest(new bath.Parts(stage).put(raw, merge(rows3.flatMap(([y0, y1]) => [wrap(X0, y0, S.z, S.x1, y1, S.zb), wrap(S.x0, y0, S.zb, S.x1, y1, S.screen)]))).group(), O, 0, 71, 999); rest(new bath.Parts(stage).put(raw, wrap(X0, 0, Z0, S.x0, S.benchH, S.bench)).put(raw, wrap(S.x0, 0, Z0, S.x1, S.curb, S.z)).group(), O, 0, 72, 999)
  const face = (p: V3, ry: number, w: number, h = H) => ({ g: group(p, [0, ry, 0]), w, h }), east = face([S.x1, 0, S.screen], P2, S.screen - S.z), part = face([S.x1, 0, S.z], Math.PI, S.x1 - X0)
  for (const f of [east, part]) {
    fit.mud(stage, f, { rows: [0.9144, 1.8288], butts: [], screws: [], coats: [F(73)], widths: [0.13], tones, until: F(f === east ? 98 : 88) })
    const heads = (f === east ? [0.022, 0.24, 0.46, 0.678] : [0.03, 0.44, 0.85, 1.24]).flatMap((x, i) => Array.from({ length: 13 }, (_, k) => ({ p: [x, 0.07 + k * 0.205 + 0.012 * ((i + k) % 3), 0] as V3 }))); rest(stage.field(cyl(0.0046, 0.0046, 0.0009, 10, 'z'), m.plain({ color: '#6d6a60', rough: 0.45, metal: 0.7 }), heads, { castShadow: false }, f.g), O, 0, 71, f === east ? 98 : 88, f.g)
  }
  // main floor: backer board screwed down over the plywood
  const under = bath.layTiles({ ...sheet, tw: 0.9144, th: 1.524, o: [X0, top + 0.0046, Z1], r: [-P2, 0, 0], lift: 0, w: X1 - X0, h: Z1 - Z0, holes: [[0, Z1 - S.zb, S.x1 - X0, 9], [S.x0 - X0, Z1 - S.screen, S.x1 - X0, Z1 - S.zb]], in: (x) => { const t = F(72.6 + 1.6 * (x / 4.2)); return [t, t] }, out: () => [T.done, T.done] }); bath.metricInstances(stage.field(box(1, 1, 0.009, { bevel: 0, grain: 'x' }), raw, under.items))
  const ground = { g: group([X0, top + 0.0092, Z1], [-P2, 0, 0]), w: X1 - X0, h: Z1 - Z0 }; fit.mud(stage, ground, { openings: [[0, Z1 - S.screen, S.x1 - X0, Z1 - Z0 + 0.1]], rows: [1.524, 3.048], butts: [0.9144, 1.8288, 2.7432, 3.6576].map((x) => [x, 0, 3.6]), screws: [], coats: [F(75)], widths: [0.1], tones, until: T.done })

  // ---- waterproofing: ready-made recesses, sloped mortar, corners first, two coats of membrane
  for (const [f, o, a] of [[W.w, NICHE, 72], [W.n, GOLD, 73], [W.s, SHELF, 73]] as const) {
    const w = o[2] - o[0], h = o[3] - o[1], cx = (o[0] + o[2]) / 2, cy = (o[1] + o[3]) / 2, b = new bath.Parts(stage)
    for (const k of [-1, 1]) b.put(wet, box(w, 0.004, DEPTH, { bevel: 0 }), cx, cy + (k * (h + 0.001)) / 2, -DEPTH / 2 - 0.002).put(wet, box(0.004, h, DEPTH, { bevel: 0 }), cx + (k * (w + 0.001)) / 2, cy, -DEPTH / 2 - 0.002)
    if (f === W.w) for (const k of [-1, 1]) b.put(wet, box(w + 0.1, 0.05, 0.002, { bevel: 0 }), cx, cy + k * (h / 2 + 0.025), 0.0002).put(wet, box(0.05, h, 0.002, { bevel: 0 }), cx + k * (w / 2 + 0.025), cy, 0.0002)
    rest(stage.mesh(box(w, h, 0.004, { bevel: 0 }), wet), [cx, cy, -DEPTH - 0.004], 0, a, 999, f.g); rest(b.group(), O, 0, a, f === W.w && !L.classic ? 88 : 98, f.g)
  }
  rest(stage.mesh(deck(X0, S.bench, S.x0, S.z), m.surface('plaster', { color: '#a7a39a' })), [0, -0.004, 0], 0, 73, 999)
  rest(new bath.Parts(stage).put(m.surface('brushed', { color: '#8d9193' }), merge([bath.frame(0.075, 1.0, 0.004, 0.012).rotateX(P2), at(box(0.07, 0.002, 1), 0, -0.0035, 0)])).put(rubber, merge([-0.3, 0, 0.3].map((k) => at(cyl(0.02, 0.02, 0.001, 20), 0, -0.002, k)))).group(), [-1.825, 0.0015, -0.65], 0, 73, 91)
  const lined: [ReturnType<typeof face>, Opening[], number][] = [[face([X0, 0, S.z], P2, S.z - Z0), [[NICHE[0] - (Z1 - S.z), NICHE[1], NICHE[2] - (Z1 - S.z), NICHE[3]]], 74], [face([X0, 0, Z0], 0, S.x1 - X0), [], 74.6], [part, [], 75.2]]
  for (const [f, o, a] of lined) { fit.rollOn(stage, f, coat, { tight: true, openings: o, in: [F(a), F(a + 1.8)], z: 0.0014, until: F(79) }); fit.rollOn(stage, f, wet, { tight: true, openings: o, in: [F(a + 2.4), F(a + 4)], z: 0.0022, until: F(79) }); rest(skin(stage, panel(f.w, H, o), wet), [0, 0, 0.0022], 0, 79, 999, f.g) }
  const low = (mat: LitMaterial, d: number, a: number, b: number) => rest(new bath.Parts(stage).put(mat, wrap(X0, 0, Z0, S.x0 + d, S.benchH + d, S.bench + d)).put(mat, wrap(S.x0 - d, 0, Z0, S.x1 + d, S.curb + d, S.z)).group(), O, 0, a, b); low(coat, 0.0006, 76, 78); low(wet, 0.001, 78, 999)
  const pan = { g: group([X0, -0.0034, S.z], [-P2, 0, 0]), w: S.x0 - X0, h: S.z - S.bench }; fit.rollOn(stage, pan, coat, { in: [F(75.6), F(76.8)], z: 0.0006, until: F(78) }); rest(skin(stage, deck(X0, S.bench, S.x0, S.z), wet), [0, -0.002, 0], 0, 78, 999)
  // ceiling primed and painted before anything finished stands below it
  const lid = { g: group([X0, H, Z0], [P2, 0, 0]), w: X1 - X0, h: Z1 - Z0 }, sky: Opening = [SKYLIGHT[0] - X0, SKYLIGHT[1] - Z0, SKYLIGHT[2] - X0, SKYLIGHT[3] - Z0], fresh = m.surface('drywall', { color: L.ceiling })
  fit.rollOn(stage, lid, fresh, { openings: [sky], in: [F(75), F(77)], z: 0.0012 }); rest(skin(stage, deck(X0, Z0, X1, Z1, [SKYLIGHT], false), fresh), [0, H - 0.0015, 0], 0, 77, 999)
}
/** Centre of the new tub, x and z */
const TUB = [0.66, -1.25] as const

/** Material and tools around the work. Three to six things at a time, none of them where something finished already stands. */
function gear(env: Env) {
  const { ctx: { mats: m, stage }, rest, L } = env, stone = m.surface('porcelain', L.stone), teal = '#3f8f8b', white = m.plain({ color: '#efede6', rough: 0.35 })
  // Work light: straight at the job first, turned up to the white ceiling once polished tile would mirror it
  const lamp = (up: boolean) => { const g = job.workLight(stage, 1.5); if (up) g.children.forEach((c) => { if (!(c as THREE.Mesh).isMesh) c.rotation.x = -1.3 }); return g }
  rest(lamp(false), [1.35, 0, -1.45], -0.9, 40, BOUNCE); rest(lamp(true), [1.82, 0, -1.2], -0.9, BOUNCE, 95); rest(lamp(true), [1.82, FACE, -1.2], -0.9, 95, 106)
  // drains and floor
  rest(new bath.Parts(stage).put(white, merge([0, 1, 2].map((i) => at(cyl([0.0302, 0.022, 0.0302][i], [0.0302, 0.022, 0.0302][i], 1.9 - i * 0.3, 22, 'x'), 0.1 * i, 0.03, i * 0.075, 0, i * 0.03)))).group(), [0.45, top0, 0.75], 0.2, 57, 60)
  const can = (color: string) => new bath.Parts(stage).put(m.plain({ color, rough: 0.4 }), cyl(0.034, 0.034, 0.09, 26, 'y', 0.003), 0, 0.045, 0).put(m.surface('brushed', { color: '#c4c7c9' }), merge([at(cyl(0.02, 0.02, 0.014, 20), 0, 0.097, 0), at(cyl(0.0345, 0.0345, 0.004, 26), 0, 0.002, 0)])).group()
  rest(can('#6a4a94'), [-0.62, top0, -0.32], 0, 57, 60); rest(can('#3b6fb0'), [-0.5, top0, -0.25], 0, 57, 60); rest(demo.recipSaw(stage), [-0.55, top0, 0.2], [0, 2.5, 0], 57, 59); rest(job.toolBag(stage), [-0.3, top0, 0.78], 0.5, 57, 65); rest(job.drill(stage), [-0.55, top0, 0.12], 0.8, 59, 62)
  // framing lumber on the new floor, nailer, level, saw
  rest(job.lumberStack(stage, 2, 4, 2.0), [-1.42, top0, -0.72], Math.PI / 2, 61, 63); rest(job.lumberStack(stage, 1, 3, 1.6), [-1.35, top0, -0.55], Math.PI / 2 + 0.06, 63, 64); rest(fit.nailer(stage), [-0.56, top0, 0.02], 2.2, 62, 65); rest(fit.level(stage, 1.2), [-0.78, top0, -0.4], [0, 1.45, 0], 62, 65)
  rest(fit.offcuts(stage, 0.8, 0.5, { wood: m.surface('pine'), n: 9, seed: 4 }), [-1.35, top0, 0.08], 0, 64, 67); rest(fit.offcuts(stage, 0.45, 0.45, { wood: m.surface('pine'), n: 6, seed: 9 }), [-0.42, top0, -0.95], 0.4, 62, 64)
  // pipe and cable
  rest(fit.pipeCoil(stage, '#c23a2c', 0.24), [-0.35, top0, -0.72], 0.4, 65, 67); rest(fit.pipeCoil(stage, '#2a63b5', 0.24), [-0.3, top0 + 0.07, -0.68], 1.9, 65, 67); rest(job.toolBag(stage), [-1.3, top0, -0.95], 0.5, 65, 67); rest(fit.pipeCoil(stage, '#e3b92e', 0.15, 6), [-0.45, top0, -0.1], 1, 66, 68); rest(job.drill(stage), [-1.04, top0, -0.28], 1.5, 65, 67); rest(job.drill(stage), [-1.1, top0, 0.14], 2.2, 67, 69)
  // insulation, then backer board that shrinks sheet by sheet
  const pack = (n: number) => { const p = new bath.Parts(stage), pink = m.surface('fiberglass'); for (let i = 0; i < n; i++) p.put(pink, softBox(1.15, 0.07, 0.37, 0.025, 3), 0.01 * (i % 2), 0.04 + i * 0.066, 0.012 * (i % 3), 0, 0.02 * i); return p.group() }
  rest(pack(5), [-1.4, top0, -0.7], 1.45, 67, 69)
  const slabs = (n: number) => stage.mesh(merge(Array.from({ length: n }, (_, i) => at(box(1.524, 0.0125, 0.9144, { bevel: 0.0006, uv: [i * 0.3, i * 0.2] }), 0.006 * (i % 3), 0.045 + i * 0.013, 0.005 * (i % 2)))), m.surface('cementBoard', { k: [0, 0, 0, 0] })), skids = () => stage.mesh(merge([-0.55, 0.55].map((x) => at(box(0.089, 0.038, 0.95, { grain: 'z' }), x, 0.019, 0))), m.surface('pine'))
  for (const [n, a, b] of [[14, 68, 70], [10, 70, 71], [6, 71, 72], [3, 72, 73]]) { const g = new THREE.Group(); g.add(slabs(n), skids()); rest(g, [-0.02, top0, -1.18], 0.03, a, b) }
  const cut = new THREE.Group(); cut.add(job.sawhorses(stage, 1.0, null), stage.mesh(box(1.5, 0.0125, 0.9, { bevel: 0.0006 }), m.surface('cementBoard', { k: [0, 0, 0, 0] }), [0, 0.79, 0])); rest(cut, [0.15, top0, 0.95], 0.12, 69, 73)
  rest(job.bucket(stage, '#d9d6cd', { mud: '#a7a298' }), [-0.5, top0, -0.25], 0.3, 71, 74); rest(job.drill(stage), [-0.6, top0, 0.25], 0.5, 69, 73)
  // membrane
  const mudC = '#b3ada1', deckY = 0.5; rest(tile.stepPlatform(stage), [-0.42, 0, -1.2], Math.PI / 2, 74, 92); rest(tile.seamFabric(stage), [-0.43, deckY, -1.32], 2.4, 74, 79); rest(gearKit.roller(stage, teal, { lean: 1.41 }), [-0.66, 0.002, -1.53], Math.PI / 2 - 0.05, 74, 79)
  // first the pan gives them a place to stand, then it is coated itself and everything goes over the curb
  rest(tile.membranePail(stage, teal), [-1.24, 0.004, 0.1], 0.5, 74, 76); rest(gearKit.tray(stage, teal), [-1.4, 0.001, -0.42], 0.7, 74, 76); rest(tile.cardScrap(stage, 0.6, 0.5, 2), [-1.24, 0, 0.1], 0.4, 74, 76); rest(tile.membranePail(stage, teal), [-0.42, deckY, -1.5], 1.9, 76, 79); rest(gearKit.tray(stage, teal), [-0.42, deckY, -0.99], 0.12, 76, 79)
  rest(tile.spatter(stage, teal, [[-1.3, -0.1, 0.35], [-1.5, -0.6, 0.45], [-1.9, 0.1, 0.2]], 170, 2, { smears: 3, rough: 0.6 }), [0, -0.0036, 0], 0, 74, 76); rest(tile.spatter(stage, teal, [[-0.89, 0.2, 0.05], [-0.89, -0.35, 0.05], [-0.89, -0.9, 0.05]], 40, 3, { rough: 0.6 }), [0, S.curb + 0.0004, 0], 0, 74, 76)
  // big porcelain comes in flat cartons
  for (const [n, a, b] of [[7, 77, 81], [5, 81, 84], [3, 84, 87], [2, 87, 91]]) rest(tile.slabStack(stage, stone, n, a > 78, a), [0.62, 0.002, -1.32], 0.03, a, b); for (const [n, a, b] of [[6, 77, 88], [4, 88, 91], [2, 91, 93]]) rest(tile.slabStack(stage, stone, n, a > 87, a + 1), [1.2, 0.002, 1.25], -0.05, a, b)
  // the ones in work stand on end against the screen wall, two to a carton, until the floor there is tiled
  for (const [c, l, a, b] of [[3, 2, 78, 81], [2, 2, 81, 83], [2, 1, 83, 85], [1, 2, 85, 87], [0, 2, 87, 88], [0, 1, 88, 90]]) rest(tile.tilesOnEnd(stage, stone, { closed: c, left: l, seed: a }), [S.x1 + 0.003, 0.001, 0.775], Math.PI / 2, a, b)
  rest(job.floorPaper(stage, 2.4, 2.6), [0.85, 0, -0.2], 0, 76, 89)
  // mortar is mixed where it is used: in the pan, then outside the curb, then back on the shower floor while the room is tiled
  rest(tile.mixing(stage, mudC, 1), [-1.27, -0.001, 0.12], 0.3, 79, 87); rest(tile.mixing(stage, mudC, 2, 0.16), [-0.52, 0.002, -0.5], 1.1, 87, 91); rest(tile.mixing(stage, mudC, 3, 0.11), [-1.3, FACE + 0.0004, 0.08], 2.0, 91, 94)
  rest(tile.cardScrap(stage, 0.66, 0.5, 4), [-1.3, -0.001, -1.0], 1.35, 79, 85); rest(tile.mortarBag(stage), [-1.31, 0.004, -1.02], 1.25, 79, 85); rest(tile.kneePads(stage), [-1.78, -0.001, 0.12], 2.1, 79, 87); rest(tile.kneePads(stage), [-1.62, FACE, 0.16], 1.6, 91, 95)
  rest(tile.wedgePail(stage), [-1.19, S.benchH + 0.0012, -1.65], 0.4, 79, 86); rest(tile.clipLitter(stage, [[-1.4, -1.6, 0.09]], 9, 0, 6), [0, S.benchH + 0.0012, 0], 0, 80, 86); rest(tile.wedgePail(stage, 34, 6), [-1.62, FACE, -0.12], 1.4, 91, 95)
  rest(tile.railCutter(stage), [-0.42, deckY, -1.14], Math.PI / 2 + 0.06, 79, 92); rest(tile.tileCuts(stage, stone, [[-0.42, -1.58, 0.13, 0.22, 0.2], [-0.43, -1.57, 0.09, 0.2, -0.12, 1]]), [0, deckY, 0], 0, 82, 92); rest(tile.tileCuts(stage, stone, [[-1.62, -1.2, 0.31, 0.075, 0.4], [-1.55, -1.13, 0.21, 0.05, 1.1], [-1.72, -1.06, 0.12, 0.09, 2.2]]), [0, -0.001, 0], 0, 81, 86)
  // what falls off a trowel: in the pan, on curb and bench, on the board outside, later on the new tile
  rest(tile.spatter(stage, mudC, [[-1.25, 0, 0.32], [-1.6, -0.5, 0.5], [-1.92, -0.7, 0.2], [-1.35, -1.05, 0.35]], 380, 4, { smears: 11 }), [0, -0.0014, 0], 0, 80, 87); rest(tile.spatter(stage, mudC, [0.3, 0, -0.35, -0.7, -1.1].map((z): V3 => [-0.89, z, 0.045]), 90, 5, { smears: 4, size: 0.8 }), [0, S.curb + 0.0011, 0], 0, 80, 89); rest(tile.spatter(stage, mudC, [[-1.5, -1.63, 0.12], [-1.2, -1.62, 0.1], [-1.8, -1.64, 0.1]], 80, 6, { smears: 3, size: 0.8 }), [0, S.benchH + 0.0011, 0], 0, 80, 87)
  rest(tile.spatter(stage, mudC, [[-0.5, -0.5, 0.4], [-0.2, -1.1, 0.5], [0.2, -0.3, 0.5]], 420, 7, { smears: 9 }), [0, 0.0008, 0], 0, 86, 92); rest(tile.spatter(stage, mudC, [[-1.3, 0.1, 0.3], [-1.4, -0.7, 0.5]], 150, 8, { smears: 3, size: 0.8 }), [0, FACE + 0.0002, 0], 0, 90, 95)
  const notched = () => scan(stage, 'trowel-notched', { rough: 1.2, tint: '#cfcac0' }) ?? trowel(stage, m); rest(notched(), [-1.68, S.benchH + 0.002, -1.6], 0.35, 79, 86); rest(notched(), [-0.3, 0.003, -0.78], 2.1, 87, 91)
  rest(fit.wetSaw(stage, stone), [0.4, 0.003, 1.3], 0.2, 79, 90)
  const y = 1.0, f = FACE + 0.0015; rest(fit.laser(stage, [y, y + 0.0018].flatMap((h): [V3, V3][] => [[[X0 + f, h, S.z - 0.01], [X0 + f, h, Z0 + 0.01]], [[X0 + 0.01, h, Z0 + f], [X1 - 0.6, h, Z0 + f]]])), [0, 0, 0], 0, 79, 87); rest(fit.tripod(stage, y - 0.055), [-1.2, 0.002, -0.3], 0.3, 79, 87)
  // grout: washed twice with a wrung sponge
  const gC = '#a3968a'; rest(bench.pail(stage, { mud: gC, dry: '#b8ada1', level: 0.12, seed: 5 }), [-0.45, FACE, 0.45], 0.4, 96, 98); rest(bench.pail(stage, { mud: '#a9a096', dry: '#b9b0a5', level: 0.15, water: true, seed: 8 }), [-0.13, FACE, 0.66], 1.2, 96, 98); rest(scan(stage, 'sponge-grout', { tint: '#c9bda4', rough: 1.2 }) ?? bench.sponge(stage, gC), [-0.25, FACE, 0.36], 0.6, 96, 98); rest(bench.groutFloat(stage, gC), [-0.05, FACE, 0.18], 2.3, 96, 98)
  // clips are knocked off along the joint: wedges and snapped heads all over the new floor, then swept to the wall
  rest(tile.clipLitter(stage, [[-0.45, 0.6, 0.55], [0, -0.3, 0.6], [-0.35, -1.2, 0.45], [-1.4, -0.4, 0.5], [0.4, 0.9, 0.5]], 74, 92, 7), [0, FACE + 0.0001, 0], 0, 95, 96); rest(set.mallet(stage), [-0.32, FACE, 0.42], 0.9, 95, 96); rest(tile.wedgePail(stage, 46, 9), [-0.56, FACE, 0.86], 2, 95, 98); rest(tile.clipLitter(stage, [[-0.7, 1.0, 0.09]], 12, 26, 9), [0, FACE + 0.0001, 0], 0, 96, 98)
  // film of grout on everything that was sponged once
  for (const [k, a, b] of [[0.62, 96, 97], [0.34, 97, 98]]) { rest(tile.skim(stage, X1 - X0, Z1 - Z0, [[0, Z1 - S.zb - 0.012, S.x1 - X0 + 0.012, Z1 - S.z + 0.012], [S.x0 - X0 - 0.012, Z1 - S.screen - 0.012, S.x1 - X0 + 0.012, Z1 - S.zb], [0.24, Z1 - S.z + 0.57, 0.31, Z1 - S.z + 1.57], [S.x0 - X0 - 0.012, Z1 - S.z, S.x1 - X0 + 0.012, 9], [0, Z1 - S.bench - 0.012, S.x0 - X0, 9]], '#cbc1b4', k, 31), [X0, FACE + 0.0005, Z1], [-Math.PI / 2, 0, 0], a, b); rest(tile.skim(stage, Z1 - Z0, H, [[NICHE[0] - 0.01, NICHE[1] - 0.01, NICHE[2] + 0.01, NICHE[3] + 0.01], [Z1 - S.zb - 0.012, 0, Z1 - S.z + 0.012, H]], '#cbc1b4', k * 0.85, 47), [0, 0, FACE + 0.0004], 0, a, b, env.W.w.g); rest(tile.skim(stage, X1 - X0, H, [WIN, [WIN[0] - 0.12, WIN[1] - 0.14, WIN[2] + 0.12, WIN[3] + 0.14], [GOLD[0] - 0.01, GOLD[1] - 0.01, GOLD[2] + 0.01, GOLD[3] + 0.01]], '#cbc1b4', k * 0.85, 59), [0, 0, FACE + 0.0004], 0, a, b, env.W.n.g) }
  // trim-out on paper; cartons leave as they are emptied
  const cover = (dirt: number, a: number, b: number) => rest(set.floorCover(stage, { area: [S.x1 + 0.03, Z0 + 0.05, X1 - 0.04, Z1 - 0.05], holes: [[TUB[0] - 0.62, TUB[1] - 0.29, TUB[0] + 0.62, TUB[1] + 0.29], [-0.08, -0.95, 0.12, -0.79]], dirt, dust: [[-0.62, 0.75, 0.42], [-0.45, 0.1, 0.4], [0.35, -0.2, 0.5]], ways: [{ by: [1.5, 1.72, 2.05], pts: [[1.95, 0.35], [0.7, 0.2], [-0.55, 0.45]], seed: 4, from: 1, to: 0.45 }, { by: [1.45, 1.65, 1.95], pts: [[-0.6, 0.15], [0.1, -0.35], [1.3, -0.2]], seed: 9, from: 0.8, to: 0.3 }] }), [0, FACE + 0.0004, 0], 0, a, b); cover(0.14, 98, 101); cover(0.3, 101, 106)
  const carton = (o: tile.GoodsOptions) => tile.goodsCarton(stage, o), onBoard = FACE + 0.007, lad = job.ladder(stage); lad.add(tile.ladderGrime(stage)); rest(tile.fillerRough(stage), [0.02, 0, -0.87], 0, 79, 105)
  if (!L.classic) rest(fit.offcuts(stage, 0.55, 0.5, { wood: m.surface(L.slat, { color: L.slatTint }), n: 8, seed: 12, dust: '#cfa877' }), [-0.42, onBoard, 0.12], 0.4, 99, 103)
  rest(carton({ key: 'vanity', w: 1.86, h: 0.88, d: 0.56, title: 'DOUBLE VANITY 72', sub: 'NATURAL OAK   WHITE TOP   TWO BOWLS', code: 'VN-72', notes: ['WALL HUNG   224 LB', 'LIFT WITH FOUR   KEEP UPRIGHT', 'CARTON 1 OF 2'], seed: 3, straps: true }), [0.98, onBoard, 1.2], 0.05, 98, 100)
  const wcBox = { key: 'toilet', w: 0.5, h: 0.44, d: 0.74, title: 'TOILET', sub: 'ONE PIECE   TANKLESS   WHITE', code: 'WC-1', notes: ['12 IN. ROUGH-IN', 'VITREOUS CHINA'], seed: 6 }; rest(carton(wcBox), [-0.35, onBoard, 0.75], 0.3, 101, 104); rest(carton({ ...wcBox, open: true }), [-0.2, onBoard, 0.6], 0.5, 104, 106); rest(carton({ key: 'trim', w: 0.36, h: 0.2, d: 0.3, title: 'SHOWER SET', sub: 'BRUSHED GOLD', code: 'SH-2', notes: ['RAIN HEAD + VALVE TRIM'], seed: 9, open: true }), [-0.5, onBoard, -0.1], 0.9, 103, 106)
  rest(job.toolBag(stage), [0.35, onBoard, 0.25], 0.4, 99, 106); rest(lad, [-0.36, onBoard, 0.86], 2.75, 99, 101); rest(fit.caulkGun(stage), [-0.62, onBoard, 0.25], 0.8, 103, 106)
  const battens = new bath.Parts(stage), oak = m.surface(L.slat, { color: L.slatTint }); for (let i = 0; i < 12; i++) battens.put(oak, box(2.3, 0.021, 0.027, { bevel: 0.0014, uv: [i * 0.3, i * 0.17] }), 0.02 * (i % 3), 0.012 + 0.022 * Math.floor(i / 6), (i % 6) * 0.034, 0, 0.004 * (i % 4)); if (!L.classic) rest(battens.group(), [0.85, onBoard, -0.35], 0.06, 98, 101)
}
/** From this picture on the work light is turned to the ceiling */
const BOUNCE = 80
/** Top of the old subfloor */
const top0 = -0.0105
/** One tile's worth of combed mortar, ragged at the edge: unit square, stretched to the tile */
function patch() {
  const r = rng(9), n = 22, p: [number, number][] = [], q = () => 0.004 + 0.03 * r(); for (let i = 0; i < n; i++) p.push([-0.5 + i / n, -0.5 + q()]); for (let i = 0; i < n; i++) p.push([0.5 - q() * 0.6, -0.5 + i / n]); for (let i = 0; i < n; i++) p.push([0.5 - i / n, 0.5 - q()]); for (let i = 0; i < n; i++) p.push([-0.5 + q() * 0.6, 0.5 - i / n])
  return metricUV(extrude(p, 0.0045, { bevel: 0 }))
}
/** Notched trowel laid down with mortar still on it */
function trowel(stage: Env['ctx']['stage'], m: MaterialSet) {
  const g = new THREE.Group(); g.add(stage.mesh(box(0.28, 0.0012, 0.115, { bevel: 0 }), m.surface('brushed', { color: '#c3c6c8' }), [0, 0.004, 0]), stage.mesh(merge([at(box(0.2, 0.014, 0.012), 0, 0.016, 0), at(cyl(0.015, 0.015, 0.13, 16, 'x', 0.004), 0, 0.05, 0), at(box(0.012, 0.035, 0.012), 0.05, 0.03, 0)]), m.plain({ color: '#1d1e20', rough: 0.55 })), stage.mesh(softBox(0.12, 0.012, 0.07, 0.005, 3), m.surface('plaster', { color: '#c9c5bb' }), [-0.05, 0.01, 0.01])); return g
}

/** Permanent finishes in the order the trades install them. */
function finish(env: Env) {
  const { ctx: { mats: m, stage, density }, L, W, put, gold, brass, white, porcelain } = env
  const stone = m.surface('porcelain', L.stone), groutC = L.stone.cA ? '#3a3836' : '#8c8074', tint = ['#ffffff', '#f3f0ec', '#fbf9f6', '#ebe8e4', '#f6f2ed'], P2 = Math.PI / 2
  // Row by row, each tile into a bed combed just before: `t` runs from the first picture with a tile to the first one with all of them
  const seq = (a: number, b: number, w: number, h: number) => (x: number, y: number): [number, number] => { const k = F(a + (b - a) * Math.min(1, Math.max(0, (Math.floor(y / 0.6) + x / w) / Math.ceil(h / 0.6)))); return [k, k] }
  const big = { tw: 1.2, th: 0.6, gap: 0.003, shift: 0.5, lift: 0.0065, tint, pick: tile.facePicker() }, beds: FieldItem[] = [], lay = (a: bath.TileArea) => { beds.push(...bath.layTiles({ ...a, pick: undefined, lift: 0.0025, gap: 0.014, in: (x, y) => { const k = a.in!(x, y)[0] - 0.95 / 126; return [k, k] }, out: () => [T.done, T.done] }).items.map((i) => ({ ...i, color: undefined }))); return bath.layTiles(a) }
  const wall = (o: V3, ry: number, w: number, h: number, t: [number, number], more: Partial<bath.TileArea> = {}) => lay({ ...big, o, r: [0, ry, 0], w, h, in: seq(t[0], t[1], w, h), ...more })
  const flat = (x0: number, z1: number, w: number, d: number, t: [number, number], more: Partial<bath.TileArea> = {}) => lay({ ...big, o: [x0, 0, z1], r: [-P2, 0, 0], w, h: d, in: seq(t[0], t[1], w, d), ...more })
  const WHEN = { w: [80, 85], n: [83, 88.4], s: [87, 91.6], part: [85, 88], floor: [89.5, 93.4] } as const, win = (k: keyof typeof WHEN) => [...WHEN[k]] as [number, number]
  const sets = L.classic ? [] : [
    wall([X0, 0, Z1], P2, Z1 - Z0, H, win('w'), { holes: [NICHE], x0: 0.42, seed: 11 }),
    wall([X0, 0, Z0], 0, X1 - X0, H, win('n'), { holes: [WIN, GOLD], x0: 0.3, seed: 12 }),
    wall([X1, 0, Z1], Math.PI, X1 - X0, H, win('s'), { holes: [SHELF], x0: 0.7, seed: 13 }),
    wall([S.x1, 0, S.z], Math.PI, S.x1 - X0, H, win('part'), { seed: 14 }), wall([X0, 0, S.zb], 0, S.x0 - X0, H, [87, 90], { seed: 15 }), wall([S.x0, 0, S.zb], -P2, S.screen - S.zb, H, [88, 90], { seed: 16 }), wall([S.x0, 0, S.screen], 0, S.x1 - S.x0, H, [89, 91], { seed: 17, shift: 0 }),
    wall([X0, 0, S.bench], 0, S.x0 - X0, S.benchH, [86, 87], { seed: 18 }), wall([S.x0, 0, S.bench], P2, S.bench - Z0, S.benchH, [87, 88], { seed: 24, shift: 0 }), wall([S.x1, 0, S.z], P2, S.z - Z0, S.curb, [90, 91.5], { seed: 19, x0: 0.5 }), wall([S.x0, 0, Z0], -P2, S.z - Z0, S.curb, [89, 90], { seed: 20 }),
    // Niche lining, cut from the same tiles as the wall round it: same joints, veins running through
    wall([X0 - DEPTH, NICHE[1], Z1 - NICHE[0]], P2, NICHE[2] - NICHE[0], NICHE[3] - NICHE[1], [87, 87], { seed: 21, x0: NICHE[0] - 0.78, shift: 0, lift: 0.0045 }),
  ]
  const top = (y: number, a: bath.TileSet) => a.items.map((i) => ({ ...i, p: [i.p[0], y + i.p[1], i.p[2]] as V3 }))
  const tops = L.classic ? [] : [...top(S.benchH, bath.layTiles({ ...big, o: [X0, 0, S.bench], r: [-P2, 0, 0], w: S.x0 - X0, h: S.bench - Z0, in: () => [F(88), F(88)], seed: 22 })), ...top(S.curb, bath.layTiles({ ...big, o: [S.x1 + 0.011, 0, S.z], r: [-P2, 0, P2], w: S.z - Z0, h: 0.142, in: () => [F(91), F(91)], seed: 23, shift: 0 }))]
  if (!L.classic) {
    const walls = bath.metricInstances(stage.field(bath.tileGeo(), stone, [...sets.flatMap((s) => s.items), ...tops])).material as LitMaterial
    // The cube map shows the old room, then the lit one: keep it faint on polished tile until the lights are on
    stage.tween((p) => { walls.envMapIntensity = 0.1 + 0.6 * smooth(seg(p, ...T.lights)) })
  }
  // Floors
  const showerFloor = lay({ ...big, o: [S.x0, 0, S.z], r: [-P2, 0, P2], w: S.z - S.bench, h: S.x0 - X0, in: seq(88, 89.5, S.z - S.bench, S.x0 - X0), th: 0.575, shift: 0, holes: [[0.57, 0.84, 1.57, 0.91]], seed: 25 })
  const mainFloor = flat(X0, Z1, X1 - X0, Z1 - Z0, win('floor'), { holes: [[0, Z1 - S.zb, S.x1 - X0, 9], [S.x0 - X0, Z1 - S.screen, S.x1 - X0, Z1 - S.zb]], x0: 0.33, y0: 0.2, seed: 27 })
  const floorMat = L.classic ? m.surface('hexMarble') : m.copy(stone)
  let floorMesh: THREE.Mesh
  if (L.classic) { floorMesh = put(skin(stage, deck(X0, Z0, X1, Z1), floorMat, [0, FACE, 0])) } else floorMesh = bath.metricInstances(stage.field(bath.tileGeo(), floorMat, [...showerFloor.items, ...mainFloor.items]))
  if (!L.classic) tile.jointBed(stage, [...sets.flatMap((s) => s.items), ...tops, ...showerFloor.items, ...mainFloor.items])
  if (!L.classic) bath.metricInstances(stage.field(patch(), m.surface('mortarComb', { color: '#e3dfd5' }), beds, { castShadow: false }))
  if (density >= 1 && !L.classic) {
    const sheen = new bath.PlanarReflection(new THREE.PlaneGeometry(X1 - X0, Z1 - Z0), stage, { floor: true, res: 1024, soft: 1.2 })
    sheen.rotation.x = -P2; sheen.position.y = FACE + 0.0008; put(sheen)
    // The planar image replaces the cube-map sheen once the floor is clean. Live view only: the path tracer reflects by itself, and there the sheet would cover the tile
    stage.tween((p) => { const k = smooth(seg(p, 0.775, 0.8)); sheen.visible = k > 0 && !stage.exporting; sheen.material.uniforms.k.value = k; (floorMesh.material as LitMaterial).envMapIntensity = 0.1 * (1 - k) })
  }
  // Red levelling clips, pulled before grouting
  const clipItems = [...(['w', 'n', 's', 'part'] as const).map((k, i) => ({ s: sets[i], t: win(k), w: [3.6, 4.2, 4.2, 1.27][i], h: H })), { s: mainFloor, t: win('floor'), w: 4.2, h: 3.6 }].filter((q) => q.s).flatMap(({ s, t, w, h }) => s.clips.map((c, i): FieldItem => { const a = seq(t[0], t[1], w, h)(c.cx, c.cy)[1], k = F(94.4 + ((i * 0.618) % 1) * 1.4); return { p: c.p, r: c.r, in: [a, a], out: [k, k] } }))
  if (clipItems.length) tile.levelling(stage, clipItems as Parameters<typeof tile.levelling>[1])
  // Grout, just below the tile face
  if (!L.classic) {
    const grout = m.surface('drywall', { color: groutC }), gz = FACE - 0.0014, g = (f: Env['W']['n'], o: Opening[], dir: V3, range: [number, number]) => stage.wipe(skin(stage, panel(f.w, H, o, gz), grout), { dir, range, in: T.grout, rough: 0.1 }, f.g)
    put(stage.mesh(box(NICHE[2] - NICHE[0], NICHE[3] - NICHE[1], 0.003, { bevel: 0 }), grout, [(NICHE[0] + NICHE[2]) / 2, (NICHE[1] + NICHE[3]) / 2, -DEPTH + 0.0064]), on(96), W.w.g)
    g(W.w, [NICHE], [0, 1, 0], [0, H]); g(W.n, [WIN, GOLD], [1, 0, 0], [X0, X1]); g(W.s, [SHELF], [-1, 0, 0], [-X1, -X0])
    stage.wipe(skin(stage, deck(X0, Z0, X1, Z1, [[S.x0, S.zb, S.x1, S.screen], [-1.861, -1.15, -1.789, -0.15]]), grout, [0, gz, 0]), { dir: [1, 0, 0], range: [X0, X1], in: T.grout, rough: 0.1 })
    const box6 = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => box(x1 - x0, y1 - y0, z1 - z0, { bevel: 0 }).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
    put(stage.mesh(merge([box6(X0, 0, S.z - gz, S.x1 - 0.002, H, S.zb + gz), box6(S.x0 - gz, 0, S.zb, S.x1 - 0.002, H, S.screen + gz), box6(X0, 0, Z0, S.x0 + gz, S.benchH + gz, S.bench + gz), box6(S.x0 - gz, 0, Z0, S.x1 + gz, S.curb + gz, S.z)]), grout), on(97))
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
  stage.wipe(skin(stage, panel(W.e.w, H, [], 0.001), L.classic ? m.surface('drywall', { color: '#dfe3e2' }) : stone), { dir: [0, 1, 0], range: [0, H], in: [F(91), F(94)], rough: 0.02 }, W.e.g)
  // The painted walls of the classic bath get a baseboard, tiled ones do not
  if (L.classic) put(stage.mesh(crownRun([[X1 - 0.001, Z0 + FACE], [X1 - 0.001, Z1 - FACE], [X0 + FACE, Z1 - FACE]], FACE, PROFILES.base.slice(1)), white), on(97))
  // Edge trims, niche returns and drain frame; metal edges are bedded with the tile they finish
  const trim = new bath.Parts(stage), [nx0, ny0, nx1, ny1] = NICHE, nw = nx1 - nx0, nh = ny1 - ny0, D = DEPTH + FACE, ret = L.classic ? m.surface('quartzWhite') : stone
  if (L.classic) for (const y of [ny0, ny1]) trim.put(ret, box(nw, 0.006, D - 0.002, { bevel: 0 }), (nx0 + nx1) / 2, y, -DEPTH + D / 2 - 0.001)
  // sill and head from strips of tile, joints in line with the wall; the head leaves a slot for the light right behind the metal edge
  else for (const [i, [a, b]] of [[nx0, 1.98], [1.98, 3.18], [3.18, nx1]].entries()) { const g = (k: number) => (k > nx0 && k < nx1 ? 0.0015 : 0), w = b - a - g(a) - g(b), c = (a + g(a) + b - g(b)) / 2; trim.put(ret, box(w, 0.006, D - 0.002, { bevel: 0.0005, uv: tile.faceAt(i * 5 + 1) }), c, ny0, -DEPTH + D / 2 - 0.001).put(ret, box(w, 0.006, DEPTH - 0.0165, { bevel: 0.0005, uv: tile.faceAt(i * 5 + 3) }), c, ny1, (-DEPTH - 0.0165) / 2) }
  if (!L.classic) trim.put(brass, box(nw, 0.006, 0.008, { bevel: 0 }), (nx0 + nx1) / 2, ny1, 0.0045).put(m.surface('drywall', { color: groutC }), merge([box(nw, 0.003, D - 0.004, { bevel: 0 }).translate((nx0 + nx1) / 2, ny0 - 0.0006, -DEPTH + D / 2 - 0.002)]))
  for (const x of [nx0, nx1]) trim.put(ret, box(0.006, nh, D - 0.002, { bevel: 0, grain: 'y' }), x, (ny0 + ny1) / 2, -DEPTH + D / 2 - 0.001)
  if (L.classic) trim.put(brass, bath.frame(nw + 0.02, nh + 0.02, 0.011, 0.006), (nx0 + nx1) / 2, (ny0 + ny1) / 2, FACE + 0.0005)
  else put(new bath.Parts(stage).put(brass, tile.mitred(nw + 0.02, nh + 0.02, 0.011, 0.006), (nx0 + nx1) / 2, (ny0 + ny1) / 2, FACE + 0.0005).group(), on(86), W.w.g)
  put(trim.group(), on(L.classic ? 98 : 87), W.w.g)
  const corner = new bath.Parts(stage), rims = new bath.Parts(stage), v = (x: number, z: number) => corner.put(brass, box(0.0125, H, 0.0125, { bevel: 0.001, grain: 'y' }), x, H / 2, z)
  v(S.x1 + 0.0055, S.z - 0.0055); v(S.x1 + 0.0055, S.screen + 0.0055); v(S.x0 - 0.0055, S.screen + 0.0055)
  // the bench: metal along the seat in front and over the end, and up the outer corner, bedded with its tile
  const seat = new bath.Parts(stage); tile.benchEdge(seat, brass, X0 + FACE, S.x0, Z0 + FACE, S.bench, S.curb, S.benchH); put(seat.group(), on(L.classic ? 97 : 88))
  // linear drain along the back wall: slotted grate in its frame over the dark channel
  const slots = Array.from({ length: 54 }, (_, i): [number, number][] => { const x = (i % 2 ? 0.0135 : -0.0135), y = (Math.floor(i / 2) - 13) * 0.0355; return [[x - 0.0105, y - 0.0045], [x - 0.0105, y + 0.0045], [x + 0.0105, y + 0.0045], [x + 0.0105, y - 0.0045]] })
  rims.put(brass, bath.frame(0.07, 1.0, 0.004, 0.006).rotateX(P2), -1.825, FACE - 0.0025, -0.65).put(m.plain({ color: '#0c0b0a', rough: 0.8 }), box(0.062, 0.001, 0.992, { bevel: 0 }), -1.825, 0.0025, -0.65).put(brass, extrude([[-0.0305, -0.4955], [0.0305, -0.4955], [0.0305, 0.4955], [-0.0305, 0.4955]], 0.003, { holes: slots }).rotateX(-P2), -1.825, FACE - 0.0012, -0.65)
  put(corner.group(), on(L.classic ? 97 : 90)); put(rims.group(), on(L.classic ? 97 : 91))
  const lined = new bath.Parts(stage); bath.linedNiche(lined, brass, GOLD, DEPTH); put(lined.group(), on(L.classic ? 98 : 89), W.n.g)
  const shelf = new bath.Parts(stage); bath.linedNiche(shelf, brass, SHELF, DEPTH, [0.27, 0.535]); put(shelf.group(), on(L.classic ? 98 : 92), W.s.g)
  // Slat screen: black felt first, battens one by one
  if (!L.classic) {
    const felt = m.plain({ color: '#0d0c0b', rough: 1 }), wood = m.surface(L.slat, { color: L.slatTint, turn: false }), w0 = S.z + 0.022, w1 = S.screen - 0.022, n = 16, pitch = (w1 - w0) / n, wall2 = 1.215
    put(stage.mesh(box(0.009, H, w1 - w0, { bevel: 0 }), felt, [S.x1 + 0.0045, H / 2, (w0 + w1) / 2]), on(98))
    put(stage.mesh(box(0.009, H - wall2, Z1 - S.zb - 0.03, { bevel: 0 }), felt, [X0 + FACE + 0.0045, (H + wall2) / 2, (Z1 + S.zb) / 2]), on(98))
    const items: FieldItem[] = Array.from({ length: n }, (_, i) => ({ p: [S.x1 + 0.0195, H / 2, w0 + (i + 0.5) * pitch], s: [1, H - 0.002, 1], in: stagger(i, n, F(98.4), F(102.4), 0.05), uv: [i * 0.53, i * 0.171] }))
    const m2 = 29, p2 = (Z1 - S.zb - 0.03) / m2; for (let i = 0; i < m2; i++) items.push({ p: [X0 + FACE + 0.0195, (H + wall2) / 2, S.zb + 0.015 + (i + 0.5) * p2], s: [1, H - wall2 - 0.002, 1], in: stagger(i, m2, F(97.6), F(101), 0.05), uv: [i * 0.37, i * 0.233] })
    const slat = box(0.021, 1, 0.027, { bevel: 0.0014, grain: 'y' })
    slatField(env, slat, wood, items)
  }
  // Vanity wall
  const top2 = m.plain({ color: '#f6f5f2', rough: 0.16, clearcoat: 0.5 }), van = bath.vanity(stage, { wood: L.vanity, top: L.classic ? m.surface('quartzWhite') : top2, pull: L.pull, metal: gold, shaker: L.classic, topT: L.classic ? 0.032 : 0.085 }); van.position.set(0.19, FACE, FACE)
  put(van, on(100), W.s.g)
  const taps = new bath.Parts(stage); for (const k of [0.25, 0.75]) taps.put(gold, bath.faucet(), 0.19 + k * 1.83, 0.86 + FACE, FACE + 0.075); put(taps.group(), on(103), W.s.g)
  mirror(env)
  // Tub under the window: goes in before the vanity takes up the room, rim covered until the end
  const tub = bath.slipperTub(stage, porcelain, gold); tub.position.set(TUB[0], FACE, TUB[1]); put(tub, on(98)); covered(env)
  const fill = bath.tubFiller(stage, gold, 0.28); fill.position.set(0.02, FACE, -0.87); fill.rotation.y = Math.PI; put(fill, on(105))
  // Shower glass goes in last, on setting blocks in its channel
  const glass = new THREE.Group(), gL = 1.285, gH = 2.02, gy = S.curb + FACE + 0.012, gz = Z0 + FACE + 0.006 + gL / 2, clear = m.glass({ opacity: 0.07, tint: '#e4efe9' }), edge = m.plain({ color: '#8fb8a8', rough: 0.1, opacity: 0.55 })
  glass.add(stage.mesh(box(0.01, gH, gL, { bevel: 0.0005 }), clear, [0, gH / 2, 0]), stage.mesh(merge([at(box(0.0102, gH, 0.002, { bevel: 0 }), 0, gH / 2, gL / 2), at(box(0.0102, 0.002, gL, { bevel: 0 }), 0, gH, 0)]), edge)); 
  // The path tracer takes the far side of a pane for the inside of solid glass and turns it black at a slant: there both faces look into the room
  const pane = glass.children[0], faces = stage.mesh(merge([-0.005, 0.005].map((x) => plane(gL, gH).rotateY(P2).translate(x, gH / 2, 0))), clear); glass.add(faces); stage.tween(() => { pane.visible = !stage.exporting; faces.visible = stage.exporting })
  glass.children.forEach((c) => (c.castShadow = false)); glass.position.set(-0.89, gy, gz)
  put(glass, on(105))
  const chan = new bath.Parts(stage).put(gold, merge([at(box(0.02, 0.014, gL), 0, 0, 0), at(box(0.02, gH, 0.014), 0, gH / 2, -gL / 2)]), -0.89, gy, gz)
  put(chan.group(), on(103))
  // header bar: from a clamp on the free corner of the pane straight to the end of the partition, so the glass cannot swing
  const hz0 = gz + gL / 2 - 0.07, hz1 = S.z - FACE, hy = gy + gH + 0.006; put(new bath.Parts(stage).put(gold, box(0.016, 0.016, hz1 - hz0, { bevel: 0.0015 }), -0.89, hy, (hz0 + hz1) / 2).put(gold, box(0.03, 0.042, 0.05, { bevel: 0.002 }), -0.89, hy - 0.014, hz0 + 0.03).put(gold, box(0.045, 0.045, 0.006, { bevel: 0.0015 }), -0.89, hy, hz1 - 0.003).group(), on(105))
  env.rest(stage.mesh(merge([-0.42, 0.42].map((d) => box(0.012, 0.007, 0.05).translate(-0.89, gy + 0.0095, gz + d))), m.plain({ color: '#1b1b1c', rough: 0.7 })), [0, 0, 0], 0, 103, 105)
  // Shower fixtures, towel warmer, toilet
  const fx = new bath.Parts(stage), nozzle = m.plain({ color: '#2a2622', rough: 0.7 }); for (const u of [1.8, 2.62]) { bath.rainHead(fx, gold, nozzle, u + 0.16, HEAD_Y, FACE); bath.valveTrim(fx, gold, u, 0.95, FACE); bath.handShower(fx, gold, u + 0.32, 0.98, FACE) } put(fx.group(), on(104), W.w.g)
  const warm = new THREE.Group(), tw = bath.towelWarmer(stage, brass); warm.add(tw); warm.position.set(1.7, 1.36, FACE); put(warm, on(104), W.n.g)
  const wc = bath.smartToilet(stage, porcelain, m.plain({ color: '#0b0b0c', rough: 0.3 }), gold); wc.position.set(Z1 - 1.17, FACE, FACE); put(wc, on(104), W.w.g)
  put(bath.shutters(stage, white, WIN), on(106), W.n.g)
  // two rockers under the shelf niche, a ground-fault outlet between the vanity top and the mirror
  for (const [x, y, k] of [[2.30, 1.06, 'switch'], [2.38, 1.06, 'switch'], [2.003, 1.02, 'outlet']] as const) put(plateSet(stage, [k]), on(105), W.s.g).position.set(x, y, FACE)
}

function slatField({ ctx: { stage } }: Env, g: THREE.BufferGeometry, wood: LitMaterial, items: FieldItem[]) {
  const f = stage.field(g, wood, items)
  // Unit-height batten: stretch the grain coordinate with the length
  bath.metricLength(f)
}

/** Cardboard bent over the rim and taped down, so nobody drops a tool into the new tub. Comes off for the final clean. */
function covered({ ctx: { stage }, rest }: Env) {
  rest(tile.tubCartons(stage, 0.866, 0.406, (x) => 0.575 + 0.165 * (Math.abs(x) / 0.853) ** 2.59 + 0.0175 * Math.max(0, x)), [TUB[0], FACE, TUB[1]], 0, 98, 106)
}

/** Backlit mirror with a frosted light band; a true planar reflection on capable devices. */
function mirror({ ctx: { mats: m, stage, density }, W, put }: Env) {
  const w = 1.65, h = 0.88, g = new THREE.Group(), glow = m.copy(m.plain({ color: '#fdf6ea', rough: 0.4, emissive: '#ffe2bd', emissiveIntensity: 5 }))
  stage.tween((p) => { glow.emissiveIntensity = 5.5 * seg(p, ...T.lights) })
  g.add(stage.mesh(box(w, h, 0.026, { bevel: 0.002 }), m.plain({ color: '#e9eceb', rough: 0.03, metal: 1 }), [0, 0, 0.016]))
  const band = stage.mesh(bath.frame(w - 0.07, h - 0.07, 0.034, 0.0012, 0), glow, [0, 0, 0.0305]); band.castShadow = false; g.add(band)
  if (density >= 0.7) { const r = new bath.PlanarReflection(new THREE.PlaneGeometry(w - 0.002, h - 0.002), stage, { res: 1024, tint: '#eef1ef' }); r.position.z = 0.0296; g.add(r) } else g.add(stage.mesh(plane(w, h), m.plain({ color: '#e9eceb', rough: 0.02, metal: 1 }), [0, 0, 0.0296]))
  g.position.set(1.105, 1.58, FACE); put(g, on(102), W.s.g)
}

/** Can lights, exhaust grille and the visible LED tape, plus the line lights that go with them. */
function ledPlan({ ctx: { mats: m, stage }, W, put, L }: Env): bath.Strip[] {
  const P2q = Math.PI / 2, warm = '#ffdab0', lit = (p: number) => smooth(seg(p, ...T.lights)), tape = m.copy(m.plain({ color: '#fff4e2', emissive: warm, emissiveIntensity: 1 })), lens = m.copy(m.plain({ color: '#ffffff', emissive: '#ffdfb8', emissiveIntensity: 1 }))
  tape.name = 'diffuser' // the tape lies in a channel behind a milky cover
  stage.tween((p) => { tape.emissiveIntensity = 11 * lit(p); lens.emissiveIntensity = 0.05 + 13 * lit(p) })
  const t = new bath.Parts(stage), out: bath.Strip[] = [], line = (a: V3, b: V3, power: number, face?: V3, r = 0.008, show = true) => {
    const s: V3 = [Math.abs(b[0] - a[0]) + r, Math.abs(b[1] - a[1]) + r, Math.abs(b[2] - a[2]) + r]; if (show) t.put(tape, box(...s, { bevel: 0 }), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2)
    out.push({ a, b, color: warm, power, face, on: lit })
  }
  const nz0 = Z1 - NICHE[2] + 0.004, nz1 = Z1 - NICHE[0] - 0.004, nx = X0 - 0.008
  line([nx, NICHE[3] - 0.004, nz0], [nx, NICHE[3] - 0.004, nz1], 0.6, [-0.12, -1, 0], 0.008, false)
  { const c = new bath.Parts(stage); tile.lightSlot(c, m.surface('brushed', { color: '#c9cbcc', rough: 0.9 }), tape, NICHE[0] + 0.003, NICHE[2] - 0.003, NICHE[3], -0.008); put(c.group(), on(L.classic ? 99 : 96), W.w.g) }
  line([X0 + GOLD[0] + 0.01, GOLD[3] - 0.008, Z0 - DEPTH + 0.02], [X0 + GOLD[2] - 0.01, GOLD[3] - 0.008, Z0 - DEPTH + 0.02], 0.5, [0, -1, 0.1])
  if (!L.classic) { line([S.x1 + 0.012, 0.02, S.z + 0.012], [S.x1 + 0.012, H - 0.02, S.z + 0.012], 0.13, undefined, 0.009); line([S.x1 + 0.012, 0.02, S.screen - 0.012], [S.x1 + 0.012, H - 0.02, S.screen - 0.012], 0.11, undefined, 0.009); line([X0 + 0.05, H - 0.02, S.zb + 0.05], [X0 + 0.05, H - 0.02, Z1 - 0.05], 0.35, [0, -1, 0]) }
  const sx0 = X1 - SHELF[2] + 0.01, sx1 = X1 - SHELF[0] - 0.01, sz = Z1 + DEPTH - 0.02; line([sx0, SHELF[3] - 0.008, sz], [sx1, SHELF[3] - 0.008, sz], 0.42, [0, -1, -0.1]); line([sx0, SHELF[1] + 0.52, sz], [sx1, SHELF[1] + 0.52, sz], 0.3, [0, -1, -0.1])
  // Toe-kick glow and the mirror's halo
  line([X1 - 0.24, 0.1, Z1 - 0.44], [X1 - 1.97, 0.1, Z1 - 0.44], 0.34, [0, -1, -0.3], 0.006)
  const my = 1.58, mu0 = X1 - 0.3, mu1 = X1 - 1.91; line([mu0, my + 0.4, Z1 - 0.06], [mu1, my + 0.4, Z1 - 0.06], 0.34, undefined, 0.006, false); line([mu0, my - 0.4, Z1 - 0.06], [mu1, my - 0.4, Z1 - 0.06], 0.34, undefined, 0.006, false)
  const g = t.group(); put(g, on(99));
  // exhaust grille, 11 in. square: thin rim, tilted blades over the dark housing
  const fan = new bath.Parts(stage), blade = m.plain({ color: '#efeeea', rough: 0.4 }); fan.put(m.plain({ color: '#1c1b1a', rough: 1 }), box(0.25, 0.001, 0.25, { bevel: 0 }), 0, -0.001, 0).put(blade, bath.frame(0.285, 0.285, 0.024, 0.011, 0.003).rotateX(P2q), 0, -0.0055, 0).put(blade, merge(Array.from({ length: 10 }, (_, i) => at(box(0.24, 0.0022, 0.02, { bevel: 0 }), 0, -0.006, (i - 4.5) * 0.0238, 0.42)))); put(fan.group([FAN[0], H - 0.0012, FAN[1]]), on(101))
  const shine = { power: 0, color: '#ffeedd' }; stage.tween((p) => { shine.power = 17 * lit(p) })
  for (const [i, [x, z]] of CANS.entries()) { const c = canLight(stage, 0.06); (c.userData.lens as THREE.Mesh).material = lens; (c.userData.lens as THREE.Mesh).userData.can = shine; c.position.set(x, H - 0.0015, z); put(c, on(100 + (i % 3) * 0.7)) }
  return out
}
const CANS: [number, number][] = [[-1.72, -1.45], [-1.72, 0.12], [-1.72, 1.17], [-0.2, -1.2], [1.35, -1.2], [-0.2, 0.75], [0.62, 0.75], [1.45, 0.75]]

/** Towels, plants and bottles. */
function styling({ ctx: { mats: m, stage }, W, L, put, gold, brass }: Env) {
  const terry = m.surface('terry', { color: L.towel }), sand = m.surface('terry', { color: '#c8b49a' }), oak = m.surface(L.slat === 'walnut' ? 'walnut' : 'oakNatural', { color: '#f3dcc2' }), ceramic = m.plain({ color: '#e7e1d6', rough: 0.55 }), amber = m.plain({ color: '#6b3a17', rough: 0.08, clearcoat: 1 }), black = m.plain({ color: '#171615', rough: 0.45 }), wax = m.plain({ color: '#f2e9d8', rough: 0.5 })
  // The room is dressed in one go, the day after the last carton went out
  const at0 = (_i: number): PartTiming => on(106)
  const real = (name: string, p: V3, ry: number, size: number | V3 = 1, parent?: THREE.Object3D, tint?: string) => { const o = scan(stage, name, { size, tint }); if (!o) return false; o.position.set(...p); o.rotation.y = ry; put(o, on(106), parent); return true }
  const sets = (o: THREE.Object3D, p: V3, ry = 0, parent?: THREE.Object3D) => { o.position.set(...p); o.rotation.y = ry; put(o, on(106), parent) }
  // Stool with folded towels at the tub, tray across the rim
  const st = new bath.Parts(stage).put(oak, bath.stool(0.43, 0.16)); if (!real('towel-stack-white', [-0.42, FACE + 0.4305, -0.64], 0.35, [0.9, 0.85, 0.66])) bath.foldedTowels(st, [terry, sand, terry], 0.25, 0.19, 0, 0.43, 0, 0.3); put(st.group([-0.42, FACE, -0.64]), at0(0))
  const tray = new bath.Parts(stage).put(oak, softBox(0.17, 0.016, 0.86, 0.006, 2, 'z'), 0, 0, 0)
  if (!real('candle-jar', [0.87, FACE + 0.6045, -1.1], 1.2)) tray.put(ceramic, lathe([[0, 0], [0.036, 0], [0.04, 0.004], [0.04, 0.075], [0.036, 0.075], [0.035, 0.05], [0, 0.05]], 32), 0.01, 0.009, 0.14).put(wax, cyl(0.034, 0.034, 0.012, 24), 0.01, 0.062, 0.14)
  tray.put(black, softBox(0.12, 0.018, 0.17, 0.003, 2), 0, 0.018, -0.08, 0, 0.12).put(ceramic, box(0.114, 0.013, 0.164), 0.003, 0.018, -0.08, 0, 0.12)
  put(tray.group([0.86, FACE + 0.596, -1.25]), at0(1))
  // Towels on the warmer
  const tw = new bath.Parts(stage).put(terry, bath.drapedTowel(0.36, 0.44, 0.40, 0.014, 0.012, 2), 1.7, 1.36 + 0.668 + 0.004, FACE + 0.085); put(tw.group(), at0(2), W.n.g)
  // Niche bottles, bench towel
  const nb = new bath.Parts(stage), y = NICHE[1] + 0.004, z = -DEPTH + 0.05
  ;([[3.09, 1, 0.35, 'amber'], [3.19, 0.94, -0.6, 'amber'], [3.29, 0.8, 0.9, 'white'], [1.72, 0.98, -0.25, 'white']] as [number, number, number, 'amber' | 'white'][]).forEach(([u, k, t, c]) => sets(tile.soapBottle(stage, c, k), [u, NICHE[1] + 0.0032, -0.036], t, W.w.g))
  // a dish with the bar in it, a folded cloth, a little water on the sill
  const dish = real('soap-dish-bamboo', [1.87, NICHE[1] + 0.0032, -0.037], 0.06, 0.84, W.w.g); sets(stage.mesh(tile.soapBar(), m.plain({ color: '#e9dfc9', rough: 0.4 })), [1.872, NICHE[1] + 0.0032 + (dish ? 0.034 : 0.018), -0.036], 0.1, W.w.g); real('washcloth-folded', [2.03, NICHE[1] + 0.0032, -0.038], Math.PI / 2 + 0.04, 0.7, W.w.g); sets(tile.beads(stage, 1.62, 3.36, -0.07, -0.004, 34, 3), [0, NICHE[1] + 0.0032, 0], 0, W.w.g)
  if (!dish) nb.put(ceramic, lathe([[0, 0], [0.03, 0], [0.036, 0.008], [0.037, 0.055], [0.033, 0.055], [0.031, 0.012], [0, 0.012]], 32), 1.92, y, z)
  put(nb.group(), at0(3), W.w.g)
  const bt = new bath.Parts(stage); if (!real('towels-rolled', [-1.27, S.benchH + FACE + 0.0005, -1.635], 0.05, 0.86)) bath.foldedTowels(bt, [sand, terry], 0.32, 0.22, -1.25, S.benchH + FACE, -1.63, 0.06, 5); put(bt.group(), at0(3))
  // Vanity top: tray, soaps, vase with eucalyptus, hand towel
  const vy = 0.86 + FACE + 0.001, vt = new bath.Parts(stage)
  const floorY = real('tray-bamboo', [1.0, vy, 1.67], 0.03, 0.86) ? 0.009 : 0.012; if (floorY > 0.01) vt.put(brass, softBox(0.24, 0.012, 0.12, 0.005, 2), 1.02, vy + 0.006, 1.68)
  sets(tile.soapBottle(stage, 'amber', 0.92), [0.94, vy + floorY, 1.672], Math.PI + 0.3); sets(tile.soapBottle(stage, 'white', 0.84), [1.035, vy + floorY, 1.668], Math.PI - 0.45)
  const vase = real('vase-ribbed-white', [0.2, vy, 1.62], 0.4, 0.72), twigs = vase ? bench.cutBranches(stage, [['branch-f', 0.6, 0.004, -0.003, 0.7, [0.1, 0, -0.2]], ['branch-g', 0.66, -0.01, 0.006, 2.2, [-0.12, 0, 0.16]]], 0.235, 0.042) : null; if (twigs) sets(twigs, [0.2, vy + 0.004, 1.62], 0.6)
  if (!vase) vt.put(ceramic, lathe([[0, 0], [0.042, 0], [0.056, 0.012], [0.068, 0.035], [0.074, 0.065], [0.072, 0.1], [0.06, 0.135], [0.044, 0.162], [0.034, 0.182], [0.03, 0.205], [0.035, 0.22], [0.026, 0.22], [0.024, 0.2], [0, 0.19]], 44), 0.2, vy, 1.62)
  if (!real('washcloth-folded', [1.72, vy, 1.45], 0.25)) bath.foldedTowels(vt, [sand, terry], 0.2, 0.15, 1.72, vy, 1.45, 0.2, 9)
  put(vt.group(), at0(4))
  const sp = bath.sprigs(7, 0.44), leaf = m.plain({ color: '#c3cfba', rough: 0.6, side: THREE.DoubleSide }), sg = new THREE.Group(); sg.add(stage.mesh(sp.stem, m.plain({ color: '#6f6b4d', rough: 0.7 }))); stage.field(bath.coinLeaf(), leaf, sp.leaves, {}, sg); sg.position.set(0.2, vy + 0.2, 1.62); if (!twigs) put(sg, at0(5))
  // Shelf contents
  const sh = new bath.Parts(stage), shx = 2.36, sy = SHELF[1]; bath.foldedTowels(sh, [terry, terry], 0.2, 0.07, shx, sy + 0.006, -0.03, 0, 3)
  ;[[shx - 0.06, 0.13, 0.024], [shx + 0.01, 0.1, 0.028], [shx + 0.075, 0.14, 0.022]].forEach(([u, h, r], i) => sh.put(i === 1 ? ceramic : amber, lathe([[0, 0], [r, 0], [r, h * 0.7], [r * 0.5, h * 0.82], [r * 0.5, h], [0, h]], 28), u, sy + 0.275, -0.03)); sh.put(ceramic, lathe([[0, 0], [0.03, 0], [0.045, 0.05], [0.04, 0.05], [0.028, 0.006], [0, 0.006]], 32), shx, sy + 0.54, -0.03)
  put(sh.group(), at0(4), W.s.g)
  // Snake plant by the tub, soft bath mat
  const pot = new THREE.Group(); pot.add(stage.mesh(lathe([[0, 0], [0.105, 0], [0.12, 0.02], [0.135, 0.2], [0.13, 0.23], [0.12, 0.23], [0.12, 0.205], [0, 0.205]], 44), ceramic), stage.mesh(cyl(0.118, 0.118, 0.01, 28), m.plain({ color: '#2b2118', rough: 1 }), [0, 0.203, 0])); const leaves = new THREE.Group(); leaves.position.y = 0.2; pot.add(leaves)
  stage.field(bath.bladeGeo(), m.surface('bladeLeaf', { side: THREE.DoubleSide }), bath.snakePlant(), {}, leaves); pot.position.set(-0.52, FACE, -1.5); if (!real('plant-snake', [-0.51, FACE, -1.51], 0.8, 1.45)) put(pot, at0(1))
  const mat = new bath.Parts(stage).put(m.surface('terry', { color: '#c4b59d', scale: 2.2 }), merge([softBox(0.77, 0.024, 0.45, 0.011, 3), ...[-1, 1].flatMap((q) => [at(softBox(0.022, 0.018, 0.52, 0.008, 2, 'z'), q * 0.416, -0.003, 0), at(softBox(0.8, 0.018, 0.022, 0.008, 2), 0, -0.003, q * 0.254)])])).put(m.surface('linen', { color: '#b8a98f' }), box(0.86, 0.008, 0.54, { bevel: 0.002 }), 0, -0.007, 0); put(mat.group([0.78, FACE + 0.0125, -0.4], 0.05), at0(2))
}

/** The walk through the old room. Pictures 0 to 37 follow it exactly. */
const OLD: CamKey[] = [
  { p: 0, pos: [3.0, 1.6, 0.9], look: [-1.0, 0.92, -0.25], fov: 48, blur: 0.05, exposure: 1.85 },
  { p: 0.14, pos: [2.75, 1.6, 0.75], look: [-1.0, 0.9, -0.3], exposure: 1.85 },
  { p: 0.25, pos: [2.55, 1.95, 0.7], look: [-0.7, 0.35, -0.3], exposure: 1.8 },
  { p: 0.36, pos: [2.6, 1.7, 0.75], look: [-0.9, 0.75, -0.3], exposure: 2.1 },
  { p: 0.45, pos: [2.0, 1.75, 0.55], look: [-1.5, 0.55, -0.55], exposure: 2.2 },
]

function story(ex: number): SceneInstance {
  const day = '#e6efff', way = new CameraPath(OLD)
  return {
    camera: [
      ...Array.from({ length: 39 }, (_, i): CamKey => ({ p: i / 126, ...way.at(i / 126) })),
      // Tear-out: step by step to the pipes in the corner, down to the open floor, back up with the new walls
      { p: 44 / 126, pos: [2.1, 1.68, 0.68], look: [-1.25, 0.62, -0.38], exposure: 2.3 },
      { p: 49 / 126, pos: [1.3, 1.62, 0.46], look: [-1.65, 0.5, -0.62], exposure: 2.4 },
      { p: 54 / 126, pos: [0.62, 1.6, 0.26], look: [-1.75, 0.16, -0.62], exposure: 2.4 },
      { p: 60 / 126, pos: [0.6, 1.6, 0.2], look: [-1.8, 0.2, -0.62], exposure: 2.3 },
      { p: 65 / 126, pos: [1.0, 1.6, 0.2], look: [-1.95, 0.75, -0.65], exposure: 2.2 },
      { p: 0.55, pos: [1.5, 1.6, 0.25], look: [-2.0, 1.0, -0.65], exposure: 2.2 },
      { p: 0.66, pos: [1.3, 1.5, 0.0], look: [-2.0, 1.1, -0.72], exposure: 2.2 },
      { p: 0.75, pos: [2.2, 1.6, 0.6], look: [-1.0, 0.95, -0.35], exposure: 2.2 },
      { p: 0.84, pos: [2.7, 1.55, 0.7], look: [-0.9, 1.0, -0.35], fov: 47, exposure: 2.1, blur: 0.05 },
      { p: 0.9, pos: [-1.25, 1.4, 0.13], look: [-2.05, 1.17, -0.66], fov: 40, focus: 0.95, exposure: 1.8, blur: 0.8 },
      { p: 0.93, pos: [-1.3, 1.34, 0.05], look: [-2.05, 1.18, -0.76], fov: 40, focus: 0.88, exposure: 1.8, blur: 0.8 },
      { p: 1, pos: [3.0, 1.45, 0.78], look: [-0.95, 1.06, -0.42], fov: 45, exposure: ex, blur: 0.08 },
    ],
    lamps(p) {
      const k = smooth(seg(p, ...T.lights)), old = p < F(40) ? 1 : 0, work = p >= F(40) && p < F(106) && k < 0.6 ? 1 : 0, up = p >= F(BOUNCE), warm = '#fff1e2', tidy = seg(p, 0.76, 0.8) * (1 - k)
      const down = (x: number, z: number, i: number, angle = 0.9, o: Partial<Lamp> = {}): Lamp => ({ pos: [x, 2.57, z], target: [x, 0, z], intensity: i * k * 0.66, angle, penumbra: 0.9, color: warm, stand: true, ...o })
      return [
        work ? { pos: up ? [1.72, 1.62, -1.1] : [1.25, 1.55, -1.3], target: up ? [1.69, 2.6, -1.06] : [-1.6, 1.0, -0.3], intensity: up ? 60 : 17, angle: up ? 1.2 : 1.05, color: '#fff0d8', shadow: true } : k > 0 ? down(0.62, 0.55, 6.5, 1.05, { shadow: true, target: [0.45, 0, 0.2] }) : { pos: [0.2, 2.5, 0.1], target: [0.2, 0, 0], intensity: 5 * old + 4 * tidy, angle: 1.25, penumbra: 1, color: tidy > 0 ? '#fff3e4' : '#ffe3bd', shadow: true },
        down(0.55, -1.05, 6, 0.95, { shadow: true }), down(-0.2, 0.75, 5, 0.95, { shadow: true }),
        // what the white ceiling sends back down
        ...(work && up ? [{ pos: [-0.1, 2.5, -0.2], target: [-0.1, 0, -0.2], intensity: 8, angle: 1.2, penumbra: 1, color: '#fff0d8' } as Lamp] : []),
        { pos: [-1.05, 3.6, -0.7], target: [-1.6, 0.2, -0.72], intensity: 9 + 7 * seg(p, 0.4, 0.8), angle: 0.62, penumbra: 1, color: day, distance: 9 },
        ...(old ? [{ pos: [0.44, 2.0, 1.5], target: [0.2, 0.6, -0.4], intensity: 5, angle: 1.3, penumbra: 1, color: '#ffd3a0' }, { pos: [1.24, 2.0, 1.5], target: [1.1, 0.6, -0.4], intensity: 5, angle: 1.3, penumbra: 1, color: '#ffd3a0' }] as Lamp[] : []),
        down(-1.72, -1.45, 4, 0.8), down(-1.72, 0.12, 4, 0.8), down(-1.72, 1.17, 4, 0.9, work ? { intensity: p >= F(70) ? 2.4 : 0, stand: false } : {}), down(1.45, 0.75, 4.5, 0.95),
      ]
    },
    // Thin overcast over the old room; the sun is out by the time walls are open
    sun: (p) => ({ dir: REAR_SUN, day: 0.75, cloud: 0.45, intensity: 4.5 + 8.5 * smooth(seg(p, 0.3, 0.46)) }),
    gi: [{ id: 'before', p: 0.08 }, { id: 'demo', p: 0.44 }, { id: 'board', p: 0.6 }, { id: 'tiled', p: 0.824 }, { id: 'after', p: 1 }],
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
