import * as THREE from 'three'
import type { BuildContext, Lamp, SceneDef, SceneInstance } from '../engine/types'
import { lerp, seg, smooth, stagger, type FieldItem, type PartTiming, type Stage } from '../engine/stage'
import type { LitMaterial } from '../engine/materials'
import { at, box, cyl, extrude, lathe, merge, metricUV, pipe, rng, softBox, tube, type V3 } from '../kit/geo'
import { blueprint, type Box6 } from '../kit/blueprint'
import * as job from '../kit/jobsite'
import * as demo from '../kit/demolition'
import * as install from '../kit/install'
import { Garden, GREEN } from '../kit/foliage'
import { laps, setHouseGlow } from '../kit/house'
import { Parts } from '../kit/furniture'
import * as out from '../kit/outdoor'
import * as yard from '../kit/deckyard'
import * as build from '../kit/deckbuild'
import { heads, sticks, tapeMeasure, tote } from '../kit/teardown'
import { chalkLine } from '../kit/setting'
import { spentBag } from '../kit/basement'
import { hasScan, scan } from '../kit/scans'
import { DECK, REAR_SUN } from './house-plan'

type Win = [number, number]
const [X0, X1] = DECK.x, [Z0, Z1] = DECK.z, Y = DECK.y, GROUND = -2.8
const BT = 0.0254, JH = 0.235, PITCH = 0.1429, FRAME = Y - BT, SOFFIT = FRAME - JH
/** Straight flight along the outer edge, down to the west */
const STAIR = { z: [-9.05, -7.55] as Win, n: 15, run: 0.28, rise: (Y - GROUND - 0.03) / 15 }
const POSTS = [0.98, 3.75, 6.52], BEAM_Z = -8.42
/** Footings: three of 20 in under the beam, two of 12 in under the stairs. x, z, size */
const FOOT: V3[] = [...POSTS.map((x): V3 => [x, BEAM_Z, 1.6]), [-1.3, STAIR.z[0] + 0.12, 1], [-1.3, STAIR.z[1] - 0.12, 1]]
/** The old deck: smaller, one step down */
const OLD = { x0: 3.45, x1: 6.88, z0: -7.62, y: -0.16 }
/** Coach lights either side of the kitchen window */
const COACH = [1.78, 4.25]
/** Stepping stones from the foot of the stairs to the patio, and the lower level of the premium version */
const PATH: [number, number][] = [[-3.98, -9.72], [-3.42, -10.2], [-2.74, -10.46], [-2.02, -10.56], [-1.3, -10.5], [-0.6, -10.3], [0.04, -9.98], [0.58, -9.56]]
const FIRE: V3 = [4.35, GROUND + 0.18, -10.75], LOW = { x0: 1.9, x1: X1, z0: -12.3, z1: -9.24, y: GROUND + 0.18 }

/** Yard corner, late sun: the last frame of the story and the poster */
const HERO: { pos: V3; look: V3; fov: number; blur: number; focus: number; exposure: number } = { pos: [-2.6, 1, -16.4], look: [3.7, 0.15, -6.6], fov: 41, blur: 0.1, focus: 10.5, exposure: 1.18 }

export const decking: SceneDef = {
  id: 'decking',
  build({ stage, style = 'composite', density }: BuildContext): SceneInstance {
    const look = looks(stage, style)
    old(stage, density); design(stage); hauling(stage); wall(stage); earth(stage); footings(stage, look); frame(stage, look); surface(stage, look); rails(stage, look); below(stage, look)
    furnish(stage, look, density); site(stage, look); mow(stage, look); evening(stage); out.lamplight(stage)
    out.daylight(stage, [{ x0: X0, x1: X1, z0: Z0, y: Y - 0.03, k: (p) => smooth(seg(p, 0.635, 0.72)) }, { x0: OLD.x0, x1: OLD.x1, z0: OLD.z0, y: OLD.y - 0.03, k: (p) => 1 - smooth(seg(p, 0.345, 0.395)) }], Z1 - 0.07, GROUND + 0.006)
    const on = (p: number) => smooth(seg(p, 0.89, 0.95))
    const gold = (p: number) => Math.round(smooth(seg(p, 0.8, 0.98)) * 12) / 12
    return {
      camera: [
        // eye height in the yard, then up for the drawing
        { p: 0, pos: [-0.9, -1.12, -14.9], look: [3.5, -0.62, -6.2], fov: 41, blur: 0.1, focus: 9.5, exposure: 0.86 },
        { p: 0.12, pos: [-0.2, -0.95, -14.5], look: [3.7, -0.6, -6.2], fov: 41, exposure: 0.86 },
        { p: 0.21, pos: [-3, 1.95, -16.9], look: [2.8, -1.1, -7.1], fov: 44, exposure: 0.92 },
        { p: 0.29, pos: [-2.6, 2.1, -16.6], look: [2.9, -1.1, -7.1], fov: 44, exposure: 0.92 },
        // (the next two hold the drawing in the very same view as ever, whatever follows)
        { p: 0.291, pos: [-2.585155, 2.1, -16.58896], look: [2.90125, -1.1, -7.1], fov: 44, focus: 11.420102, exposure: 0.92 },
        { p: 0.2936508, pos: [-2.55035, 2.09456, -16.56562], look: [2.90453, -1.10027, -7.10031], fov: 44.00606, focus: 11.38685, exposure: 0.91976 },
        // demolition: over the deck, close to the joists and the wall behind them, back out for the digging
        { p: 0.34, pos: [-0.1, 1.3, -15], look: [2.95, -1.15, -7.15], fov: 45, exposure: 0.89 },
        { p: 0.37, pos: [1.6, 0.72, -12.6], look: [3.9, -0.9, -6.7], fov: 45, exposure: 0.88 },
        { p: 0.397, pos: [2.4, 0.45, -10], look: [4.95, -0.5, -5.7], fov: 46, exposure: 0.9 },
        { p: 0.4165, pos: [2.75, -0.15, -8.75], look: [5.2, -0.5, -4.9], fov: 46, exposure: 0.92 },
        { p: 0.4345, pos: [1.2, -0.4, -11.4], look: [3.7, -1.3, -6.6], fov: 45, exposure: 0.9 },
        // layout and ledger, then down to the footings while they are poured
        { p: 0.455, pos: [0.35, -0.6, -12.3], look: [3.25, -1.4, -6.9], fov: 45, exposure: 0.9 },
        { p: 0.47, pos: [0.6, -0.9, -11.7], look: [3.1, -1.6, -7.1], fov: 45, exposure: 0.9 },
        { p: 0.488, pos: [1.05, -1.15, -10.9], look: [2.4, -2.3, -8.2], fov: 47, exposure: 0.92 },
        { p: 0.512, pos: [-0.4, -1.35, -12.2], look: [3.3, -1.7, -7.5], fov: 47, exposure: 0.92 },
        // along the joists while the boards come in
        { p: 0.58, pos: [-0.3, 0.95, -11.9], look: [3.6, -0.75, -6.9], fov: 46, exposure: 0.88 },
        { p: 0.645, pos: [2, 0.62, -10.2], look: [4, -0.4, -6.1], fov: 48, exposure: 0.85 },
        { p: 0.695, pos: [3.6, 0.66, -10.2], look: [3.3, -0.35, -6.3], fov: 48, exposure: 0.85 },
        // stairs and railing
        { p: 0.76, pos: [-1.6, 0.9, -13.6], look: [2, -0.95, -7.2], fov: 46, exposure: 0.88 },
        { p: 0.82, pos: [0.4, 1.35, -13], look: [2.9, -0.45, -7.2], fov: 45, exposure: 0.88 },
        // over the rail and through the seating
        { p: 0.88, pos: [1.35, 1.75, -9.6], look: [4.1, 0.2, -5.9], fov: 52, blur: 0.12, exposure: 0.95 },
        { p: 0.925, pos: [1.12, 1.52, -8.75], look: [4.3, 0.36, -5.75], fov: 54, blur: 0.15, focus: 3.6, exposure: 1 },
        { p: 0.955, pos: [1.2, 1.56, -9.1], look: [4.1, 0.3, -5.8], fov: 52, blur: 0.12, focus: 3.8, exposure: 1 },
        { p: 1, ...HERO },
      ],
      // soffit lights over the patio, a kitchen with its lights on behind the glass, coach lights on the siding
      lamps: (p): Lamp[] => [
        ...(look.kit.pergola ? [3.7] : [2.2, 5.2]).map((x): Lamp => ({ pos: [x, SOFFIT - 0.12, -7], target: [x, GROUND, -7.2], intensity: 9 * on(p), angle: 1.2, distance: 5, color: '#ffc98c' })),
        { pos: [4, 2.5, -3.5], target: [3.8, 0.9, -0.4], intensity: 60 * on(p), angle: 1.3, penumbra: 1, distance: 9, color: '#ffc58a' },
        ...(look.kit.pergola ? [{ pos: [FIRE[0], FIRE[1] + 1.5, FIRE[2]], target: FIRE, intensity: 7 * on(p), angle: 1.25, penumbra: 1, distance: 4.5, color: '#ff9a4a' } as Lamp] : []),
        ...COACH.map((x): Lamp => ({ pos: [x, 1.72, -5.02], target: [x, 0, -4.86], intensity: 2.4 * on(p), angle: 1.1, penumbra: 1, distance: 3, color: '#ffb766' })),
      ],
      notes: [
        { p: [0.03, 0.12], at: [4.9, 0.72, -7.6], text: 'Loose balusters' }, { p: [0.03, 0.12], at: [0.9, -1.2, -7.6], text: 'Sagging stairs' }, { p: [0.2, 0.28], at: [1.6, 0.9, -9.1], text: 'Nearly triple size' },
        { p: [0.55, 0.62], at: [3.75, -0.1, -9.1], text: style === 'classic' ? 'Joists every 16"' : 'Joists every 12"' }, { p: [0.68, 0.725], at: [2.2, 0, -7.2], text: style === 'classic' ? 'Boards laid tight and straight' : 'Hidden fasteners' }, { p: [0.967, 1], at: [3.7, 1.0, -9.04], text: ({ cedar: 'Cedar and black balusters', premium: 'Open cable railing', classic: 'Stained wood railing' } as Record<string, string>)[style] ?? 'No-paint railing' },
      ],
      sun: (p) => { const g = gold(p); return { dir: REAR_SUN, day: lerp(0.9, 0.22, g), dusk: 0.18 * g, cloud: lerp(0.8, 0.5, g), color: new THREE.Color('#ffecd2').lerp(new THREE.Color('#ffc080'), g), intensity: lerp(lerp(9.5, 12, smooth(seg(p, 0.14, 0.45))), 12.6, g) } },
      stills: {
        hero: { p: 1, ...HERO },
        // same viewpoint, old deck
        before: { p: 0, ...HERO, exposure: 0.88 },
        corner: { p: 1, pos: [9.8, 1.3, -15.8], look: [3.3, 0.1, -6], fov: 42, blur: 0.1, focus: 11, exposure: 1.15 },
        card: look.kit.pergola ? { p: 1, pos: [-1.7, 2.4, -17.1], look: [3.35, -0.5, -8], fov: 46, blur: 0.08, focus: 10, exposure: 1.18 } : { p: 1, pos: [-1.2, 2.3, -14.3], look: [3.15, -0.25, -6.8], fov: 46, blur: 0.08, focus: 8.6, exposure: 1.12 },
      },
    }
  },
}

// ---- finishes --------------------------------------------------------------------------------------

function looks(stage: Stage, id: string) {
  const m = stage.mats, white = m.plain({ color: '#efeee9', rough: 0.4 }), black = m.plain({ color: '#17181a', rough: 0.42, metal: 0.3 }), linen = (color: string) => m.surface('linen', { color, scale: 0.55, sheen: 0.25 })
  const glow = (color: string, power: number) => { const g = m.copy(m.plain({ color: '#fff3df', rough: 0.4, emissive: color, emissiveIntensity: 0 })); g.userData.glow = [power, 0.89, 0.95]; return g }
  const cap = (o: { cA: string; cB: string; cC: string; color?: string }) => m.surface('capstock', o)
  const lights = { cap: glow('#ffbf7c', 14), step: glow('#ffc487', 16), bulb: glow('#ffb566', 13), coach: glow('#ffb766', 20), fire: [out.flameMaterial(m, '#ff7a26', 3.4, 0.5, 0.25), out.flameMaterial(m, '#ffb65c', 8, 0.62, 0.14)] as [LitMaterial, LitMaterial] }
  // what each version is furnished with, besides its boards and rail
  const kits = {
    composite: { fabric: '#ddd6c9', accent: '#5f7681', accent2: '#b4775a', umbrella: '#e7dfcd', lounge: true, pergola: false, lights: true, step: true },
    cedar: { fabric: '#e2dccd', accent: '#566b4c', accent2: '#c29a4c', umbrella: '#50634a', lounge: true, pergola: false, lights: true, step: true },
    premium: { fabric: '#cfccc5', accent: '#33383b', accent2: '#b08f63', umbrella: '', lounge: true, pergola: true, lights: true, step: true },
    classic: { fabric: '#d9d6cc', accent: '#3f5670', accent2: '#3f5670', umbrella: '#46607c', lounge: false, pergola: false, lights: false, step: false },
  }, kit = kits[id as keyof typeof kits] ?? kits.composite
  const patio: out.PatioLook = { frame: m.plain({ color: '#2a2927', rough: 0.5, metal: 0.3 }), wood: m.surface('oakNatural', { cA: '#b98a57', cB: '#9a6d3f', cC: '#6b4826' }), fabric: linen(kit.fabric), accent: linen(kit.accent), accent2: linen(kit.accent2), weave: m.surface('weave', { color: '#8d8478' }) }
  const base = { id, kit, white, black, lights, patio, cloth: linen('#e9e2d2'), pt: m.surface('ptLumber'), steel: m.surface('brushed', { color: '#d3d4d4', rough: 1.1 }), zinc: m.surface('galvanized'), stone: m.surface('bluestone'), cast: m.surface('castStone'), dark: m.plain({ color: '#1b1b1c', rough: 0.7 }), soil: m.surface('soil'), gravel: m.surface('gravel', { scale: 0.9 }) }
  const cedar = m.surface('cedarDeck'), composite = cap({ cA: '#917c65', cB: '#735f4c', cC: '#4d3f33' }), premium = cap({ cA: '#54463d', cB: '#382e29', cC: '#1f1916' }), stained = m.surface('pine', { cA: '#b0813f', cB: '#8f622c', cC: '#5f3d1a' })
  const V = {
    composite: { board: composite, border: cap({ cA: '#5d4b40', cB: '#43362e', cC: '#2a211c' }), fascia: white, post: white, rail: { kind: 'vinyl', post: white, rail: white, infill: white, lamp: lights.cap } as out.RailLook, riser: white, wrap: true },
    cedar: { board: cedar, border: cedar, fascia: cedar, post: cedar, rail: { kind: 'cedar', post: cedar, rail: cedar, infill: black, lamp: lights.cap } as out.RailLook, riser: cedar, wrap: false },
    premium: { board: premium, border: cap({ cA: '#a08a72', cB: '#7f6a56', cC: '#54453a' }), fascia: premium, post: black, rail: { kind: 'cable', post: black, rail: black, infill: base.steel } as out.RailLook, riser: premium, wrap: true },
    classic: { board: stained, border: null, fascia: stained, post: stained, rail: { kind: 'wood', post: stained, rail: stained, infill: stained } as out.RailLook, riser: null, wrap: false },
  }
  return { ...base, ...(V[id as keyof typeof V] ?? V.composite) }
}
type Look = ReturnType<typeof looks>

const during = out.during
/** Box between two corners */
const slab = (a: V3, b: V3, o: { bevel?: number; grain?: 'x' | 'y' | 'z'; uv?: [number, number] } = {}) => at(box(b[0] - a[0], b[1] - a[1], b[2] - a[2], { bevel: 0.002, ...o }), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2)
const put = (stage: Stage, o: THREE.Object3D, p: V3, ry: number, t: PartTiming = {}, parent?: THREE.Object3D) => { o.position.set(...p); o.rotation.y = ry; return stage.add(o, t, parent) }

/** Moment from which picture `n` of the film shows a change. Between two pictures the site stands still, so work is planned picture by picture. */
const F = (n: number) => (n - 0.5) / 126
/** There from picture `a` (0: from the start) until picture `b` (left out: for good) */
const from = (a: number, b?: number): PartTiming => ({ ...(a ? { in: [F(a), F(a)] as Win } : {}), ...(b ? { out: [F(b), F(b)] as Win } : {}) })
/** Lay an object down at p, turned by `r` (around y, or all three axes), from picture `a` until picture `b` */
const lay = <T extends THREE.Object3D>(stage: Stage, o: T, p: V3, r: number | V3, a: number, b?: number, parent?: THREE.Object3D): T => { o.position.set(...p); if (typeof r === 'number') o.rotation.y = r; else o.rotation.set(...r); return stage.add(o, from(a, b), parent) }
/** Length of lumber between two points, `w` high and `t` thick */
const stick = (a: V3, b: V3, w = 0.089, t = 0.038): THREE.BufferGeometry => { const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), x = d.clone().normalize(), z = new THREE.Vector3().crossVectors(x, new THREE.Vector3(0, 1, 0)).normalize(), y = new THREE.Vector3().crossVectors(z, x); return box(d.length(), w, t, { bevel: 0.002 }).applyMatrix4(new THREE.Matrix4().makeBasis(x, y, z).setPosition(A.addScaledVector(d, 0.5))) }
/** Smooth value noise, 0..1 */
const vn = (x: number, z: number, s = 0) => { const h = (a: number, b: number) => { const q = Math.sin(a * 127.1 + b * 311.7 + s * 7.13) * 43758.5453; return q - Math.floor(q) }, i = Math.floor(x), j = Math.floor(z), u = smooth(x - i), v = smooth(z - j); return lerp(lerp(h(i, j), h(i + 1, j), u), lerp(h(i, j + 1), h(i + 1, j + 1), u), v) }
/** House and lawn belong to the exterior scene. Swap its meshes of one material for copies without some of their triangles between two pictures, so that this scene can put its own there. */
type Drop = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => boolean
function without(stage: Stage, name: string, steps: [number, number, Drop][]) {
  const list: { m: THREE.Mesh; whole: THREE.BufferGeometry; cut?: (THREE.BufferGeometry | null)[] }[] = []; let ready = false, was = -2
  // `userData.whole` stays with the house when this scene is built again in another style
  const find = () => stage.group.parent?.children.find((o) => o.name === 'exterior')?.traverse((o) => { const m = o as THREE.Mesh; ready = true; if (m.isMesh && (m.material as THREE.Material).name === name && !(o as THREE.InstancedMesh).isInstancedMesh) list.push({ m, whole: (m.userData.whole ??= m.geometry) }) })
  const cutting = (whole: THREE.BufferGeometry) => {
    const P = whole.attributes.position as THREE.BufferAttribute, I = whole.index, n = I ? I.count : P.count, id = (i: number) => (I ? I.getX(i) : i), v = [0, 1, 2].map(() => new THREE.Vector3())
    return steps.map(([, , drop]) => {
      const keep: number[] = []; for (let i = 0; i < n; i += 3) { v.forEach((q, k) => q.fromBufferAttribute(P, id(i + k))); if (!drop(v[0], v[1], v[2])) keep.push(id(i), id(i + 1), id(i + 2)) }
      if (keep.length === n) return null
      const g = new THREE.BufferGeometry(); for (const k in whole.attributes) g.setAttribute(k, whole.attributes[k]); g.setIndex(keep); g.boundingSphere = whole.boundingSphere; g.boundingBox = whole.boundingBox; return g
    })
  }
  stage.tween((p) => { if (!ready) find(); const k = steps.findIndex(([a, b]) => p >= F(a) && p < F(b)); if (k === was || !ready) return; was = k; list.forEach((q) => { q.m.geometry = (k >= 0 && (q.cut ??= cutting(q.whole))[k]) || q.whole }) })
}
/** Concrete landing at the basement door (it belongs to the house) and its top */
const LAND = { x0: 3.42, x1: 5.78, z0: -6.38 }, SLAB = -2.862
/** How far inside the landing a spot lies; below 0 it is outside */
const onLand = (x: number, z: number) => Math.min(x - LAND.x0, LAND.x1 - x, z - LAND.z0)

// ---- before ----------------------------------------------------------------------------------------

/** Patch where the old deck kept the grass from growing */
const BARE = { x: 4.7, z: -6.55 }
const bare = (a: number): [number, number] => { const k = 1 + 0.1 * Math.sin(a * 3 + 1) + 0.06 * Math.sin(a * 7) + 0.035 * Math.sin(a * 13 + 2); return [BARE.x + Math.cos(a) * 2.05 * k, BARE.z + Math.sin(a) * 1.5 * k] }
/** Trodden earth, thinning out and dipping under the lawn at its edge */
function trodden(stage: Stage) {
  const P: number[] = [], C: number[] = [], I: number[] = [], N = 120, rings = [0, 0.5, 0.78, 0.92, 1.08]
  rings.forEach((q, k) => { for (let i = 0; i <= N; i++) { const [x, z] = bare((i / N) * 6.2832); P.push(lerp(BARE.x, x, q), GROUND + (k > 2 ? 0.012 - (q - 0.78) * 0.075 + 0.004 * Math.sin(i * 1.7 + k) + 0.004 * Math.sin(i * 0.6) : 0.012), lerp(BARE.z, z, q)); C.push(1, 1, 1, [1, 0.96, 0.86, 0.5, 0][k]) } })
  for (let k = 0; k < rings.length - 1; k++) for (let i = 0; i < N; i++) { const v = k * (N + 1) + i, w = v + N + 1; I.push(v, v + 1, w, w, v + 1, w + 1) }
  const dirt = new THREE.BufferGeometry(); dirt.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); dirt.setAttribute('color', new THREE.Float32BufferAttribute(C, 4)); dirt.setIndex(I); dirt.setAttribute('normal', new THREE.Float32BufferAttribute(P.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3))
  const m = stage.mats, soil = m.copy(m.surface('soil', { cA: '#927c60', cB: '#735d43', cC: '#ab977b', vertexColors: true })); soil.transparent = true; soil.depthWrite = false; soil.side = THREE.DoubleSide
  stage.add(stage.mesh(metricUV(dirt), soil), from(0, 41))
}
/** Spacing of the old framing, from the stairs to the east end */
const OLD_J = Array.from({ length: 8 }, (_, i) => OLD.x0 + 0.03 + (i * (OLD.x1 - OLD.x0 - 0.06)) / 7)
/** Picture in which old board row i (0 at the house) is gone: from the outer edge back to the patio door */
const pried = (i: number) => 42 + Math.floor(((18 - i) / 18) * 6.99)
function old(stage: Stage, density: number) {
  const m = stage.mats, r = rng(7), { x0, x1, z0, y } = OLD, W = x1 - x0, wood = m.surface('deckPainted'), raw = m.surface('deckPainted', { k: [8, 0.07, 0.7, 1], seed: 305, color: '#c9c2b8' }), JOUT = [49, 49, 50, 50, 50, 50, 51, 51]
  // the whole thing has settled away from the house
  const sunk = new THREE.Group(); sunk.position.set(x1, y, Z1); sunk.rotation.set(-0.013, 0, 0.017); stage.group.add(sunk); const inner = new THREE.Group(); inner.position.set(-x1, -y, -Z1); sunk.add(inner)
  // `spend` keeps the random numbers, and with them the look of the old deck, as they were first drawn
  const J = () => (r() - 0.5) * 2, spend = (n: number) => { for (; n > 0; n--) r() }
  const add = (g: THREE.BufferGeometry, mat: LitMaterial, items: FieldItem[], on: THREE.Object3D = inner, n = 3) => { spend(items.length * n); return stage.field(g, mat, items, { uvJitter: [2.4, 0.6] }, on) }
  const gone = (n: number): Win => [F(n), F(n)]
  // cupped boards, some split, some gone
  const cup = extrude([[-0.069, 0.004], [-0.035, -0.001], [0, -0.003], [0.035, -0.001], [0.069, 0.004], [0.069, -0.026], [0, -0.031], [-0.069, -0.026]].reverse() as [number, number][], W); cup.rotateY(Math.PI / 2); metricUV(cup, 'x')
  const n = 19, boards: FieldItem[] = [], rowZ = (i: number) => Z1 - 0.09 - i * 0.1475
  for (let i = 0; i < n; i++) {
    const z = rowZ(i); if (i === 11) continue
    const cut = i === 6 || i === 14, tint = ['#ffffff', '#e4ddd4', '#cfc8bf', '#f2e6dc', '#b9b2a8'][Math.floor(r() * 5)], q = (cx: number, s: number) => boards.push({ p: [cx, y + J() * 0.006, z + J() * 0.004], r: [J() * 0.03, J() * 0.004, J() * 0.0035], s: [s, 1, 1], color: tint, out: gone(pried(i)) })
    if (cut) { q(x0 + W * 0.27, 0.54); q(x1 - W * 0.17, 0.34) } else q((x0 + x1) / 2, 1 + J() * 0.012)
  }
  add(cup, wood, boards.reverse())
  add(at(box(0.05, 0.19, z0 * -1 + Z1, { bevel: 0.002, grain: 'z' }), 0, 0, 0), raw, Array.from({ length: 8 }, (_, i) => ({ p: [OLD_J[i], y - 0.127, (z0 + Z1) / 2 - 0.01] as V3, r: [J() * 0.006, 0, J() * 0.02] as V3, out: gone(38) })))
  add(box(W, 0.19, 0.04, { bevel: 0.002 }), raw, [{ p: [(x0 + x1) / 2, y - 0.127, z0 + 0.0], r: [0, 0, 0.006], out: gone(49) }, { p: [(x0 + x1) / 2, y - 0.31, z0 + 0.42], r: [0, 0, 0.012], out: gone(51) }, { p: [(x0 + x1) / 2, y - 0.31, z0 + 0.46], r: [0, 0, 0.01], out: gone(51) }])
  const lean = [[x0 + 0.1, 0.035, 0.02], [(x0 + x1) / 2 + 0.15, -0.03, 0.045], [x1 - 0.12, 0.02, -0.03]], ph = y - 0.4 - GROUND - 0.2
  add(box(0.09, ph + 0.04, 0.09, { bevel: 0.003, grain: 'y' }), raw, lean.map(([x, a, b], i) => ({ p: [x, GROUND + 0.2 + ph / 2, z0 + 0.44] as V3, r: [b, 0, a] as V3, out: gone(38) })))
  add(box(0.4, 0.2, 0.2, { bevel: 0.004 }), m.surface('cmu'), lean.map(([x], i) => ({ p: [x + 0.03, GROUND + 0.085, z0 + 0.44 + 0.02 * i] as V3, r: [0.03, 0.25 * i - 0.2, 0.04 * (i - 1)] as V3, out: gone(38) })), stage.group, 1)
  // wobbly rail: posts, flat caps, 2x2 balusters nailed to the outside. It is sawn into sections, the posts go last.
  const P: [number, number, number][] = [[x0 + 0.05, z0 + 0.05, 0.05], [x0 + W * 0.36, z0 + 0.05, -0.03], [x0 + W * 0.7, z0 + 0.05, 0.02], [x1 - 0.05, z0 + 0.05, -0.05], [x1 - 0.05, Z1 - 0.12, 0.01], [x1 - 0.05, (z0 + Z1) / 2, -0.03], [x0 + 0.05, Z1 - 0.12, 0.02], [x0 + 0.05, z0 + 1.02, 0.04]]
  add(box(0.088, 1.14, 0.088, { bevel: 0.003, grain: 'y' }), wood, P.map(([x, z, a], i) => ({ p: [x, y + 0.36, z] as V3, r: [a * 0.8, 0, a] as V3, out: gone(i < 4 ? 41 : 42) })))
  const rail: FieldItem[] = [], bal: FieldItem[] = []
  const run = (a: V3, b: V3, sag: number, off: number, miss: (t: number) => boolean) => {
    const dx = b[0] - a[0], dz = b[2] - a[2], L = Math.hypot(dx, dz), ry = -Math.atan2(dz, dx), at_ = (h: number, dy: number, tilt: number, s = 1) => rail.push({ p: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + h + dy, (a[2] + b[2]) / 2], r: [0, ry, tilt], s: [L + 0.06, s, s], out: gone(off) })
    at_(0.93, -sag, sag * 0.6); at_(0.84, -sag * 0.6, sag * 0.3, 0.9); at_(0.1, 0, sag * 0.2, 0.9)
    const k = Math.round(L / 0.15); for (let i = 0; i < k; i++) { const t = (i + 0.5) / k; if (miss(t)) continue; const loose = r() > 0.86; bal.push({ p: [lerp(a[0], b[0], t) - Math.sin(ry) * -0.05, y + 0.42 + J() * 0.012, lerp(a[2], b[2], t) - Math.cos(ry) * 0.05], r: [J() * 0.03, ry, loose ? J() * 0.22 : J() * 0.02], s: [1, 1 + J() * 0.02, 1], out: gone(off) }) }
  }
  run([x0 + 0.05, y, z0 + 0.05], [x0 + W * 0.36, y, z0 + 0.05], 0.03, 38, (t) => t > 0.3 && t < 0.62); run([x0 + W * 0.36, y, z0 + 0.05], [x0 + W * 0.7, y, z0 + 0.05], 0.11, 38, (t) => r() > 0.78 || (t > 0.55 && t < 0.8)); run([x0 + W * 0.7, y, z0 + 0.05], [x1 - 0.05, y, z0 + 0.05], 0.015, 39, (t) => t > 0.8)
  run([x1 - 0.05, y, z0 + 0.05], [x1 - 0.05, y, Z1 - 0.12], 0.03, 40, () => r() > 0.86); run([x0 + 0.05, y, Z1 - 0.12], [x0 + 0.05, y, z0 + 1.02], 0.02, 39, () => r() > 0.8)
  add(box(1, 0.036, 0.12, { bevel: 0.003 }), wood, rail); add(box(0.036, 0.92, 0.036, { bevel: 0.002, grain: 'y' }), wood, bal)
  // stairs to the west: open risers, tired treads. The way up until the boards are off; then sawn off at the top, dropped onto the lawn in one piece and knocked apart.
  const nS = 14, rise = (y - GROUND) / nS, rn = 0.25, zs: Win = [z0 + 0.08, z0 + 0.96], slope = Math.atan2(rise, rn), L = Math.hypot(rise, rn) * (nS - 0.4), mid: V3 = [x0 - ((nS - 0.4) * rn) / 2, y - ((nS - 0.4) * rise) / 2 - 0.13, 0]
  const dip = (t: number) => -0.075 * Math.sin(Math.PI * t) ** 1.5, bow: [number, number][] = Array.from({ length: 13 }, (_, i) => [((i / 12) - 0.5) * L, dip(i / 12)]), flight = new THREE.Group(); inner.add(flight)
  add(extrude([...bow.map(([a, b]): [number, number] => [a, b - 0.12]), ...bow.reverse().map(([a, b]): [number, number] => [a, b + 0.12])], 0.04, { grain: 'x' }), raw, zs.map((z, i) => ({ p: [mid[0], mid[1], z] as V3, r: [0, 0, slope] as V3 })), flight)
  const tr: FieldItem[] = []; for (let i = 1; i < nS; i++) { if (i === 9) continue; const sag = i === 6 ? 0.09 : J() * 0.02; for (const q of [0, 1]) if (!(i === 4 && q)) tr.push({ p: [x0 - (i - 0.5) * rn + 0.06 - q * 0.13, y - i * rise + J() * 0.006 + dip(i / nS) * 1.15, (zs[0] + zs[1]) / 2], r: [sag, Math.PI / 2 + J() * 0.012, J() * 0.02], ...((i * 5 + q * 3) % 7 === 0 ? { out: gone(48) } : {}) }) }
  add(box(zs[1] - zs[0] + 0.02, 0.036, 0.122, { bevel: 0.003 }), wood, tr.reverse(), flight)
  { const q = -slope - 0.02, R = new THREE.Euler(0.06, 0.34, 0), M = new THREE.Matrix4().makeRotationFromEuler(R).multiply(new THREE.Matrix4().makeRotationZ(q)), v = new THREE.Vector3(mid[0], mid[1], (zs[0] + zs[1]) / 2).applyMatrix4(M), e = new THREE.Euler().setFromRotationMatrix(M); demo.poses(stage, flight, [[F(48), [2.9 - v.x, GROUND + 0.2 - v.y, -9.75 - v.z], [e.x, e.y, e.z]]], F(49)) }
  const hp = [0, 5, 10, 13].map((i) => [x0 - i * rn - 0.05, y - i * rise] as [number, number]), hrail: FieldItem[] = []
  add(box(0.088, 1.2, 0.088, { bevel: 0.003, grain: 'y' }), wood, hp.slice(1).map(([x, yy], i) => ({ p: [x, yy + 0.3, zs[0] - 0.06] as V3, r: [0.05 - i * 0.03, 0, 0.05 * (i - 1)] as V3, out: gone(41) })))
  for (const h of [0.86, 0.42]) hrail.push({ p: [(hp[0][0] + hp[3][0]) / 2, (hp[0][1] + hp[3][1]) / 2 + h, zs[0] - 0.02], r: [0, 0, slope + (h < 0.5 ? 0.012 : -0.006)], s: [Math.hypot(hp[0][0] - hp[3][0], hp[0][1] - hp[3][1]) + 0.1, 1, h < 0.5 ? 0.7 : 1], out: gone(40) })
  add(box(1, 0.036, 0.12, { bevel: 0.003 }), wood, hrail)
  // left behind on it
  const away = from(0, 38), resin = m.plain({ color: '#cfccbf', rough: 0.55 })
  put(stage, out.resinChair(resin).group(stage), [4.35, y, -6.75], 2.75, away, inner); put(stage, out.kettleGrill({ enamel: m.surface('rustEnamel'), steel: m.surface('galvanized', { color: '#8a7c70' }), dark: m.plain({ color: '#26221e', rough: 0.8 }) }).group(stage), [6.25, y, -6.95], 0.8, away, inner)
  put(stage, out.planter(m.plain({ color: '#8d5238', rough: 0.9 }), m.surface('soil'), 0.34, 0.3, true).group(stage), [3.85, y, -7.25], 0, away, inner)
  const twig: THREE.BufferGeometry[] = []; for (let i = 0; i < 16; i++) { const a = r() * 6.28, l = 0.14 + r() * 0.24, s = 0.1 + r() * 0.14; twig.push(tube([[Math.cos(a) * 0.05, 0.24, Math.sin(a) * 0.05], [Math.cos(a) * s * 0.7, 0.24 + l * 0.7, Math.sin(a) * s * 0.7], [Math.cos(a) * s * 1.5, 0.24 + l * 0.8, Math.sin(a) * s * 1.5]], 0.0025, { seg: 5, radial: 4 })) }
  put(stage, stage.mesh(merge(twig), m.plain({ color: '#6b5636', rough: 0.95 })), [3.85, y, -7.25], 0, away, inner)
  // nothing but weeds and bare earth in its shade
  trodden(stage)
  const g = new Garden(during(stage, from(0, 38)), density), weed = ['#6d7a3a', '#7f8344', '#5c6b33', '#948a52'], grown: V3[] = []
  for (let i = 0; i < 46; i++) { const post = lean[i % 3], near = i < 24, a = r() * 6.28, d = 0.16 + r() * 0.34, x = near ? post[0] + Math.cos(a) * d * 1.3 : lerp(2.7, 6.6, r()), z = near ? z0 + 0.44 + Math.sin(a) * d : r() > 0.5 ? -7.85 - r() * 0.5 : -5.1 - r() * 0.3; if (!near && x > 3.2 && x < 5.9 && z > -6.5) continue; const h = 0.16 + r() * 0.26; grown.push([x, h, z]); g.clump([x, GROUND, z], h, 0.3, i + 700, weed) }
  g.plant()
  // the same weeds once people work there: first the ones by the scrap and on the way in are trodden down, then all of them, then only stubble and a few pulled up plants are left
  { const path = (x: number, z: number) => Math.min(Math.hypot((x - 4) / 1.3, (z + 9.1) / 0.8), Math.hypot((x - 2.2) / 1.1, (z + 8.7) / 0.7), Math.hypot((x - 4.45) / 0.4, (z + 8) / 0.75)), wild = rng(71)
    const plants = grown.map(([x, h, z], i) => ({ x: x + (wild() - 0.5) * 0.12, z: z + (wild() - 0.5) * 0.12, h: 0.1 + h * (0.35 + 0.85 * wild()), w: 0.13 + 0.17 * wild(), i, near: path(x, z), turn: wild() * 6.28, luck: wild() })).filter((q) => q.luck > 0.12)
    for (const [a, b] of [[38, 42], [42, 44], [44, 46], [46, 54]]) yard.weeds(stage, plants.flatMap((q): yard.Weed[] => { const as = a < 44 ? (q.near < (a < 42 ? 0.85 : 1.15) ? 'down' : 'up') : a < 46 ? (q.luck > 0.9 ? 'up' : q.luck > 0.35 ? 'down' : 'stub') : q.luck > 0.9 ? 'out' : q.luck > 0.3 ? 'stub' : 'down'; return a > 45 && q.luck > 0.6 && q.luck < 0.8 ? [] : [{ p: [q.x + (as === 'out' ? 0.2 : 0), GROUND + (a < 41 ? 0.012 : Math.max(0, soilAt(q.x, q.z, a)[0])), q.z], h: q.h, w: q.w, seed: q.i + 700, as, to: q.turn }] }), from(a, b)) }
  // forgotten under it: warped plywood, a bucket, leftover lumber
  put(stage, stage.mesh(box(1.15, 0.9, 0.014, { bevel: 0.001 }), m.surface('subfloor', { color: '#a59a8c' })), [6.15, GROUND + 0.42, -5.25], 3.05, from(0, 41)).rotation.x = -0.3
  put(stage, stage.mesh(merge([0, 1, 2].map((i) => at(box(2.1, 0.04, 0.09), 0, 0.03 + i * 0.042, i * 0.03, 0, i * 0.05))), raw), [2.6, GROUND, -5.35], 0.06, from(0, 40)); put(stage, job.bucket(stage, '#c9c4b2'), [3.15, GROUND, -5.75], 0.4, from(0, 40))

  // Taken down from here on. The footings show as they are: three pours, no two alike, with earth washed up against them.
  OLD_CAST.forEach((c, i) => { const [x, z] = OLD_FOOT[i], f = yard.footing(stage, { ...c, mud: 0.5, fine: 18, stones: 260, snap: i ? undefined : [[[0.75, 0.5, -0.62], 0.2]] }); lay(stage, f, [x, GROUND + OLD_TOP[i], z], [[0.02, 0.4, 0.015], [-0.015, 0, 0.02], [0.055, 0.3, -0.06]][i] as V3, 38, i ? 54 : 55) })
  { sunk.updateMatrixWorld(true); const feet = lean.map(([x, a, b], i) => { const w = new THREE.Vector3(x, GROUND + 0.1, z0 + 0.44).applyMatrix4(inner.matrixWorld), low = GROUND + OLD_TOP[i] + 0.012 - (w.y - GROUND - 0.1), L = GROUND + 0.22 + ph - low, g2 = new THREE.BoxGeometry(0.09, L, 0.09, 1, 24, 1), P2 = g2.attributes.position, K2 = new Float32Array(P2.count * 3); for (let k = 0; k < P2.count; k++) { const h = P2.getY(k) + L / 2, wet = Math.max(0, 1 - h / (0.16 + 0.12 * vn(P2.getX(k) * 40, P2.getZ(k) * 40, i))), v = 1 - 0.55 * smooth(wet); K2.set([v, v * (1 - 0.1 * wet), v * (1 - 0.18 * wet)], k * 3) } g2.setAttribute('color', new THREE.BufferAttribute(K2, 3)); metricUV(g2, 'y', [i * 0.7, i * 0.21]); const c = new THREE.Vector3(x, GROUND + 0.2 + ph / 2, z0 + 0.44), d = new THREE.Vector3(0, 1, 0).applyEuler(new THREE.Euler(b, 0, a)); return g2.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(b, 0, a)).setPosition(c.addScaledVector(d, (ph + 0.04 - L) / 2))) }); stage.add(stage.mesh(mergeAll(feet), m.surface('deckPainted', { k: [8, 0.07, 0.7, 1], seed: 305, color: '#c9c2b8', vertexColors: true })), from(38, 51), inner) }

  // ---- what the boards hid. Joists that kept their colour under each board, black where water ran down between two of them; nails bent over or snapped.
  const q = rng(91), K = () => (q() - 0.5) * 2, iron = m.plain({ color: '#5b3f2e', rough: 0.85, metal: 0.25 }), nails: FieldItem[][] = [[], [], []], lifted = new yard.Yard(stage, from), JL = Z1 - z0, turn = (x: V3, y_: V3, z: V3, p: V3) => new THREE.Matrix4().makeBasis(new THREE.Vector3(...x), new THREE.Vector3(...y_), new THREE.Vector3(...z)).setPosition(...p), flat = (x: number, h: number, z: number, ry: number, flip = false) => new THREE.Matrix4().makeRotationY(ry).multiply(new THREE.Matrix4().makeRotationX(flip ? Math.PI : 0)).setPosition(x, h, z)
  OLD_J.forEach((x, i) => { const c = (z0 + Z1) / 2 - 0.01, t = K() * 0.02; lifted.put(yard.wood({ l: JL, w: 0.19 + K() * 0.003, t: 0.042, seed: 140 + i, drip: 0.1475, gapAt: rowZ(3) + 0.0737 - c }), turn([0, 0, 1], [Math.cos(t), Math.sin(t), 0], [-Math.sin(t), Math.cos(t), 0], [x, y - 0.127, c]), 38, JOUT[i]) })
  for (let i = 0; i < n; i++) OLD_J.forEach((x, j) => {
    const t: Win = gone(pried(i)), o: Win = gone(JOUT[j]); if (t[0] >= o[0]) return
    for (const s of [-0.04, 0.04]) if (q() > 0.22) nails[q() < 0.62 ? 1 : q() < 0.5 ? 0 : 2].push({ p: [x + K() * 0.008, y - 0.032, rowZ(i) + s + K() * 0.006], r: [K() * 0.2, q() * 6.28, K() * 0.24], s: 0.6 + q() * 0.55, in: t, out: o })
  })
  const nail = (pts: V3[]) => { const e = pts[pts.length - 1]; return merge([tube(pts, 0.0021, { radial: 5, seg: 2 * pts.length - 2 }), at(cyl(0.005, 0.005, 0.0014, 7), e[0], e[1], e[2], 0, 0, pts.length > 2 ? -0.9 : 0)]) }
  ;[nail([[0, -0.01, 0], [0, 0.018, 0], [0.003, 0.027, 0], [0.014, 0.035, 0]]), nail([[0, -0.01, 0], [0.002, 0.036, 0.001]]), nail([[0, -0.01, 0], [0, 0.007, 0], [0.007, 0.011, 0], [0.026, 0.01, 0]])].forEach((g2, i) => stage.field(g2, iron, nails[i], {}, inner))
  // slivers the nails tore out of the boards, rot and wet leaves that had packed in on top of the joists
  for (const [a, b, i0, i1, c] of [[43, 46, 14, 18, 150], [46, 49, 6, 18, 330], [49, 50, 0, 18, 330], [50, 51, 0, 18, 110]]) yard.chips(stage, c, a, (r2) => { const rim = r2() < 0.22, j = Math.floor(r2() * 8), k = i0 + Math.floor(r2() * (i1 - i0 + 1)); return JOUT[j] < b || (rim && b > 49) ? null : rim ? [lerp(x0 + 0.02, x1 - 0.02, r2()), y - 0.031, z0 + (r2() - 0.5) * 0.036] : [OLD_J[j] + (r2() - 0.5) * 0.036, y - 0.031, rowZ(k) + (r2() - 0.5) * 0.15] }, { long: 0.06, rot: 0.6, grain: 0.45, ...from(a, b) }, inner)
  // Boards that snapped when the bar went under them: what is left is still nailed to two joists or more, until the next pull. Row, first and last joist, pictures.
  const snapped = (i: number, a: number, b: number, from_: number, to: number, e: [yard.End, yard.End]) => { const u = OLD_J[a] - (a ? 0.05 + 0.2 * q() : 0.03), v = OLD_J[b] + (b < 7 ? 0.05 + 0.22 * q() : 0.03); lifted.put(yard.wood({ l: v - u, w: 0.138, t: 0.03, seed: 300 + i, ends: e, face: i % 3 ? 'paint' : 'grey', nails: 0.485 }), flat((u + v) / 2, y - 0.0165, rowZ(i) + K() * 0.004, K() * 0.006), from_, to) }
  snapped(17, 0, 3, 42, 43, ['old', 'long']); snapped(14, 4, 7, 43, 44, ['nail', 'old']); snapped(13, 0, 1, 44, 46, ['old', 'nail']); snapped(9, 3, 7, 45, 46, ['split', 'old']); snapped(10, 5, 7, 45, 48, ['long', 'rot']); snapped(6, 0, 2, 46, 48, ['old', 'nail']); snapped(15, 2, 4, 43, 49, ['nail', 'split']); snapped(4, 3, 7, 47, 49, ['long', 'old']); snapped(1, 0, 2, 48, 49, ['rot', 'nail'])
  // boards that are loose already lie across the ones still nailed down, or across the joists to walk on, with the bar that lifted them
  for (const [k, [a, b, z, ry, l, x, h]] of ([[42, 44, -6.1, 0.13, 3.2, 5.2, 0.021], [44, 46, -5.75, -0.09, 1.7, 4.6, 0.021], [45, 47, -5.35, 0.06, 3.38, 5.22, 0.021], [47, 48, -5.12, -0.05, 2.1, 4.7, 0.021], [44, 49, -6.93, 0.05, 3.3, 5.24, -0.004], [46, 49, -6.33, -0.42, 2.45, 5.05, -0.002]] as number[][]).entries()) lifted.put(yard.wood({ l, w: 0.138, t: 0.03, seed: 330 + k, ends: k % 2 ? ['split', 'old'] : ['old', 'old'], face: k % 3 ? 'paint' : 'grey', nails: 0.485 }), flat(x, y + h, z, ry, k === 1 || k === 5), a, b)
  lay(stage, demo.pryBar(stage), [4.75, y + 0.012, -5.55], [Math.PI / 2, 0, 0.9], 42, 47, inner); lay(stage, demo.recipSaw(stage), [5.6, y + 0.02, -6.35], [0, 0.6, 0], 38, 43, inner)
  lifted.build(inner)
  // ledger spiked to the house, joists in rusted hangers; the sawn ends stay in them until it comes off and is stood against the wall in one piece
  const U = merge([at(box(0.002, 0.15, 0.045, { bevel: 0 }), 0.027, 0, 0), at(box(0.002, 0.15, 0.045, { bevel: 0 }), -0.027, 0, 0), at(box(0.056, 0.002, 0.045, { bevel: 0 }), 0, -0.076, 0), at(box(0.028, 0.15, 0.002, { bevel: 0 }), 0.041, 0, 0.022), at(box(0.028, 0.15, 0.002, { bevel: 0 }), -0.041, 0, 0.022), ...[-0.05, 0.05].flatMap((h) => [-0.043, 0.043].map((u) => at(cyl(0.004, 0.004, 0.004, 8, 'z'), u, h, 0.019)))])
  const LX = [x0 + 0.01, 6.7], C: V3 = [(LX[0] + LX[1]) / 2, y - 0.127, Z1 - 0.035], stubs = OLD_J.slice(0, -1).map((x) => { const s = 0.35 + 2 * q() ** 2.2; return { x: x - C[0], z: -0.019 - 0.055 * s, t: K() * 0.02, s, h: K() * 0.03 } })
  const ledger = (on: (i: number) => PartTiming) => {
    const g2 = new THREE.Group(); g2.add(stage.mesh(box(LX[1] - LX[0], 0.19, 0.038, { bevel: 0.002 }), m.surface('pineOld', { color: '#8d8274' })))
    stage.field(U, m.surface('galvanized', { color: '#8a5f42', rough: 2.2, metal: 0.45 }), stubs.slice(1).map((s) => ({ p: [s.x, -0.018, -0.043] as V3, r: [0, 0, s.h] as V3 })), {}, g2)
    stage.field(box(0.05, 0.19, 0.11, { bevel: 0.002, grain: 'z' }), raw, stubs.map((s, i) => ({ p: [s.x, 0, s.z] as V3, r: [0, 0, s.t] as V3, s: [1, 1, s.s] as V3, ...on(i) })), { uvJitter: [2, 0.6] }, g2)
    stage.field(cyl(0.007, 0.007, 0.012, 6, 'z'), iron, Array.from({ length: 16 }, (_, i) => ({ p: [x0 + 0.18 + Math.floor(i / 2) * 0.42 - C[0], 0.047 - (i % 2) * 0.09, -0.023] as V3 })), {}, g2); return g2
  }
  lay(stage, ledger((i) => ({ in: gone(JOUT[i]) })), C, 0, 38, 52, inner); lay(stage, ledger(() => ({})), [2.72, -1.19, -5.235], [0.225, 0, Math.PI / 2 + 0.03], 52, 54)
}

// ---- design ----------------------------------------------------------------------------------------

function design(stage: Stage) {
  const { z, n, run, rise } = STAIR, wire = (a: V3, b: V3): Box6 => [...a, ...b], vol: Box6[] = [[X0, SOFFIT, Z0, X1, Y, Z1], ...POSTS.map((x): Box6 => [x - 0.09, GROUND, BEAM_Z - 0.09, x + 0.09, SOFFIT, BEAM_Z + 0.09])]
  // every third joist, the rail with its posts, and the stairs
  for (let x = X0 + 1.05; x < X1 - 0.5; x += 1.05) vol.push(wire([x, Y, Z0], [x, Y, Z1]))
  const top = Y + 0.95; vol.push([X0, top, Z0, X1, top, Z1]); for (const x of [X0, 2.7, 4.8, X1]) vol.push(wire([x, Y, Z0], [x, top, Z0])); for (const x of [X0, X1]) for (const q of [-6.95, Z1]) vol.push(wire([x, Y, q], [x, top, q]))
  for (let i = 1; i < n; i++) vol.push([X0 - i * run, Y - i * rise - 0.03, z[0], X0 - (i - 1) * run, Y - i * rise, z[1]])
  blueprint(stage, {
    window: [0.145, 0.315], volumes: vol, thickness: 0.026, color: '#1a66e8', dims: [
      { a: [X0, Y, Z0 - 0.45], b: [X1, Y, Z0 - 0.45], text: "20'-8\"", at: [3.7, Y - 0.1, Z0 - 0.45] },
      { a: [X1 + 0.5, Y, Z0], b: [X1 + 0.5, Y, Z1], text: "14'-1\"", at: [X1 + 0.1, Y + 0.42, -6.3] },
      { a: [X1 + 0.4, GROUND, Z0], b: [X1 + 0.4, Y, Z0], text: "9'-0\"", at: [X1 + 0.65, -1.7, Z0] },
    ],
  })
  // its labels are gone once the crew starts
  const labels = stage.group.children.filter((o) => o.userData.overlay); stage.tween((p) => { if (p >= F(38)) for (const l of labels) l.visible = false })
}

// ---- demolition --------------------------------------------------------------------------------------

/** Length of wood that ends up on a pile: size, where it is dropped, which way it points. `flip`: underside up. */
interface Stick { l: number; w: number; t: number; x: number; z: number; yaw: number; flip?: boolean; in: number; out: number }
/** Drop lengths of wood one after another: each comes to rest on two of the ones below, as a real one does. Returns their places around the middle of the pile. */
function settle(list: Stick[], y0 = 0): FieldItem[] {
  const C = 0.05, N = 150, top = new Float32Array(N * N).fill(y0), ix = (v: number) => Math.min(N - 1, Math.max(0, Math.round(v / C + N / 2))), E = new THREE.Euler(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0)
  return list.map((q, n) => {
    const c = Math.cos(q.yaw), s = Math.sin(q.yaw), k = Math.max(3, Math.ceil(q.l / 0.12)), u = Array.from({ length: 2 * k + 1 }, (_, i) => ((i - k) / k) * (q.l / 2 - 0.01)), v = [-q.w * 0.42, 0, q.w * 0.42], cell = (a: number, b: number) => ix(q.z - s * a + c * b) * N + ix(q.x + c * a + s * b)
    const h = u.map((a) => Math.max(...v.map((b) => top[cell(a, b)])))
    let y = h[k], m = 0; for (let i = 0; i < k; i++) for (let j = k + 1; j <= 2 * k; j++) { const a = (h[i] * u[j] - h[j] * u[i]) / (u[j] - u[i]); if (a > y) { y = a; m = (h[j] - h[i]) / (u[j] - u[i]) } }
    u.forEach((a) => v.forEach((b) => { const i = cell(a, b); top[i] = Math.max(top[i], y + m * a + q.t) }))
    E.setFromQuaternion(Q.setFromEuler(E.set((q.flip ? Math.PI : 0) + 0.05 * Math.sin(n * 2.7), 0, Math.atan(m), 'ZYX')).premultiply(new THREE.Quaternion().setFromAxisAngle(Y, q.yaw)), 'XYZ')
    return { p: [q.x, y + q.t / 2 + 0.001, q.z] as V3, r: [E.x, E.y, E.z] as V3, ...from(q.in, q.out) }
  })
}
/** Open steel container for the waste. Origin: middle of its footprint on the ground. */
function rollOff(stage: Stage): THREE.Group {
  const m = stage.mats, g = new THREE.Group(), L = 3.7, W = 2.2, H = 1.28, paint = m.surface('concrete', { color: '#5f8674', rough: 0.8, scale: 2.4, normal: 0.3 }), rust = m.surface('concrete', { color: '#6d4a35', rough: 1 }), parts: THREE.BufferGeometry[] = [], inner: THREE.BufferGeometry[] = []
  for (const s of [-1, 1]) {
    parts.push(at(box(L, H - 0.2, 0.012, { bevel: 0 }), 0, (H + 0.2) / 2, s * W / 2), at(box(L + 0.1, 0.1, 0.1, { bevel: 0.006 }), 0, H, s * (W / 2 + 0.02)), at(box(L + 0.06, 0.11, 0.07, { bevel: 0.004 }), 0, 0.22, s * (W / 2 + 0.02)), at(box(0.012, H - 0.2, W, { bevel: 0 }), s * L / 2, (H + 0.2) / 2, 0), at(box(0.1, 0.1, W + 0.1, { bevel: 0.006 }), s * L / 2, H, 0))
    for (let x = -L / 2; x <= L / 2 + 0.01; x += L / 6) parts.push(at(box(0.07, H - 0.24, 0.06, { bevel: 0.004 }), x, (H + 0.22) / 2, s * (W / 2 + 0.03)))
    for (const z of [-0.7, 0, 0.7]) parts.push(at(box(0.06, H - 0.24, 0.07, { bevel: 0.004 }), s * (L / 2 + 0.03), (H + 0.22) / 2, z))
    inner.push(at(box(L - 0.02, H - 0.24, 0.01, { bevel: 0 }), 0, (H + 0.2) / 2, s * (W / 2 - 0.012)), at(box(0.01, H - 0.24, W - 0.03, { bevel: 0 }), s * (L / 2 - 0.012), (H + 0.2) / 2, 0), at(box(L, 0.13, 0.1, { bevel: 0.004 }), 0, 0.13, s * 0.48))
    for (const x of [-1.5, 1.5]) inner.push(at(cyl(0.09, 0.09, 0.14, 20, 'z', 0.008), x, 0.09, s * 0.75))
  }
  inner.push(at(box(L - 0.02, 0.04, W - 0.02, { bevel: 0 }), 0, 0.23, 0)); g.add(stage.mesh(merge(parts), paint), stage.mesh(merge(inner), rust)); return g
}

/** Height above the lawn of whatever lies at a spot in picture n: worn earth, the landing, an old footing, the block under the downspout */
const lies = (x: number, z: number, n: number): number => { const e = onLand(x, z); return n < 54 && OLD_FOOT.some(([a, b]) => Math.hypot(x - a, z - b) < 0.19) ? 0.14 : Math.abs(x - 6.8) < 0.14 && z > -5.53 ? 0.038 : e > 0.05 ? SLAB - GROUND + 0.006 : Math.max(0.006, soilAt(x, z, n)[0]) }
/** Old deck boards as they come up: most of them whole, some snapped where they had gone soft, a few short bits. Painted or walked bare on top, brown and nail-studded below. */
function boardsOff(q: () => number, seed: number, u = q()): Pick<yard.Piece, 'l' | 'w' | 't' | 'flip' | 'make'> {
  const l = u < 0.6 ? 3.2 + 0.23 * q() : u < 0.85 ? 1.1 + 1.35 * q() : 0.16 + 0.44 * q() ** 1.4, off = (): yard.End => (['split', 'long', 'nail', 'nail', 'rot', 'cut'] as yard.End[])[Math.floor(q() * 6)], ends: [yard.End, yard.End] = u < 0.6 ? ['old', q() < 0.7 ? 'old' : q() < 0.5 ? 'nail' : 'rot'] : u < 0.85 ? ['old', off()] : [off(), off()]; if (q() < 0.5) ends.reverse()
  return { l, w: 0.138, t: 0.03, flip: q() < 0.4, make: () => yard.wood({ l, w: 0.138, t: 0.03, seed, ends, face: q() < 0.62 ? 'paint' : 'grey', nails: 0.485 }) }
}
/** Where things were piled up on the grass, and pressed it down: middle, reach, pictures */
const PILES: [number, number, number, number, number, number][] = [[-1.25, -8.45, 1.45, 0.75, 38, 45], [4, -9.1, 1.3, 0.75, 38, 46], [5.35, -9.5, 0.5, 0.5, 39, 46], [2.15, -8.7, 1.05, 0.65, 41, 47], [6.45, -8.45, 1.95, 0.6, 43, 54], [1.7, -8.55, 1.35, 0.9, 49, 55]]
/** How far inside one of them a spot is in picture n; below 0 it is outside */
const under = (x: number, z: number, n: number) => Math.max(-9, ...PILES.filter((q) => n >= q[4] && n < q[5]).map(([a, b, c, d]) => (1 - Math.hypot((x - a) / c, (z - b) / d) + 0.35 * (vn(x * 5, z * 5, 29) - 0.5)) * Math.min(c, d)))
/** The way out for the old deck: sawn into sections, pried apart, piled up next to where it stood, loaded into the container */
function hauling(stage: Stage) {
  const m = stage.mats, r = rng(31), J = () => (r() - 0.5) * 2, site = new yard.Yard(stage, from), at_ = (p: [number, number], n: number): yard.Ground => (x, z) => lies(p[0] + x, p[1] + z, n)
  const LEGS = [[3.23, -7.47], [3.02, -6.94], [2.46, -7.77], [2.26, -7.24]] // the ladder stands among it from 48 on
  /** Throw a pile together around p: n pieces, clear of the posts that still stand, of the house and of the container */
  const heap = (p: [number, number], n: number, when: number, seed: number, one: (i: number, q: () => number) => yard.Piece) => { const q = rng(seed), clear = (o: yard.Piece) => { const c = Math.cos(o.yaw), s = Math.sin(o.yaw), deep = (Math.abs(s) * o.l + Math.abs(c) * o.w) / 2; if (p[1] + o.z + deep > -4.9 || [-1, -0.5, 0, 0.5, 1].some((k) => { const x = p[0] + o.x + (c * k * o.l) / 2 - 9.5, z = p[1] + o.z - (s * k * o.l) / 2 + 7; return Math.abs(x * 0.697 - z * 0.717) < 2.02 && Math.abs(x * 0.717 + z * 0.697) < 1.32 })) return false; return o.from >= 51 || ![...OLD_FOOT, [5.88, -8.83], ...(o.to > 48 ? LEGS : [])].some(([a, b]) => { const x = a - p[0] - o.x, z = b - 0.02 - p[1] - o.z; return Math.abs(x * c - z * s) < o.l / 2 + 0.09 && Math.abs(x * s + z * c) < o.w / 2 + 0.09 }) }, list = Array.from({ length: n }, (_, i) => { for (let t = 0; ; t++) { const o = one(i, q); if (t > 40 || clear(o)) return o } }); for (const o of list) o.or = o.or?.map(([x, z, a]): V3 => [o.x + x, o.z + z, o.yaw + a]).filter(([x, z, a]) => clear({ ...o, x, z, yaw: a })); site.pile(list, [p[0], GROUND, p[1]], at_(p, when)) }
  const near = (q: () => number, d: number, turn: number) => Array.from({ length: 5 }, (): V3 => [(q() - 0.5) * 2 * d, (q() - 0.5) * 2 * d, (q() - 0.5) * 2 * turn])
  // rail sections as they were sawn out, stacked on the grass; the balusters, caps and posts that came off by themselves
  heap([-1.3, -8.45], 4, 38, 7, (i, q) => { const l = [1.15, 2.45, 1.2, 1.9][i]; return { l, w: 0.95, t: 0.125, x: [0.2, -0.3, 0.55, 0.1][i], z: [0.1, 0, -0.12, 0.05][i], yaw: [0.3, 0.05, -0.5, 0.75][i], flip: i === 2, make: () => yard.railing(l, 5 + i, [0.15, 0.3, 0.1, 0.25][i]), from: [38, 39, 40, 40][i], to: i < 2 ? 45 : 44 } });
  heap([4.0, -9.1], 32, 40, 11, (i, q) => { const cap = i % 9 === 4, u = q(), l = cap ? 0.75 + 1.3 * q() : u < 0.3 ? 0.14 + 0.55 * q() : 0.9 + 0.03 * q(), snapped = l < 0.88, e: [yard.End, yard.End] = [q() < 0.6 ? 'old' : 'nail', snapped ? (q() < 0.5 ? 'split' : 'long') : q() < 0.6 ? 'old' : 'nail'], f = q() < 0.7 ? 'paint' as const : 'grey' as const, s = 400 + i, fat = q() < 0.2 ? 0.044 : 0.036; return { l, w: cap ? 0.12 : fat, t: cap ? 0.036 : fat, x: (q() + q() - 1) * 0.95, z: (q() + q() - 1) * 0.45, yaw: 0.35 + (q() + q() + q() - 1.5) * (snapped ? 2.4 : 1.1), or: near(q, 0.25, 0.5), make: () => (cap || snapped || e[0] === 'nail' ? yard.wood({ l, w: cap ? 0.12 : fat, t: cap ? 0.036 : fat, seed: s, ends: e, face: f, nails: cap ? 0.15 : l > 0.5 ? l - 0.12 : 0 }) : yard.post(l, fat, s, e, f, true)), from: 38 + Math.floor(i / 10.7), to: 46 } })
  // bits of rail that came off with balusters still hanging on by their nails
  site.put(yard.remnant(0.95, 31), new THREE.Matrix4().makeRotationY(-0.5).setPosition(5.4, GROUND + 0.045, -9.62), 39, 46); site.put(yard.remnant(0.5, 34), new THREE.Matrix4().makeRotationY(1.1).setPosition(5.32, GROUND + 0.045, -9.0), 40, 46)
  // rail posts: sawn off over the deck wherever the saw got at them, thrown on one another
  heap([2.15, -8.7], 9, 41, 12, (i, q) => { const l = [1.13, 0.86, 1.2, 0.42, 1.02, 1.15, 0.64, 1.08, 0.3][i], s = 440 + i, stray = i === 3 || i === 8; return { l, w: 0.088, t: 0.088, x: stray ? (i === 3 ? 0.72 : -0.62) : (q() - 0.5) * 0.35, z: stray ? (i === 3 ? 0.12 : -0.3) : (q() - 0.5) * 0.42, yaw: stray ? q() * 3.14 : 0.42 + (q() - 0.5) * 0.5, or: stray ? undefined : near(q, 0.16, 0.16), make: () => yard.post(l, 0.088, s, ['old', q() < 0.5 ? 'cut' : q() < 0.5 ? 'rot' : 'split']), from: i < 5 ? 41 : 42, to: 47 } })
  // boards: thrown clear on the side of the container, loaded from the top down
  heap([6.45, -8.45], 15, 48, 13, (i, q) => { const b = boardsOff(q, 500 + i, [0.1, 0.3, 0.7, 0.2, 0.5, 0.95, 0.4, 0.05, 0.8, 0.55, 0.3, 0.75, 0.2, 0.92, 0.45][i]), long = b.l > 2.8, wild = i === 6 || i === 11; return { ...b, x: (q() + q() - 1) * (long ? 0.3 : 1.1) + 0.05, z: (q() + q() - 1) * (long ? 0.42 : 0.6), yaw: b.l < 1 ? q() * 3.14 : 0.1 + (wild ? 0.42 * (i > 9 ? -1 : 1) : (q() + q() + q() - 1.5) * 0.16), or: near(q, long ? 0.24 : 0.4, 0.07), from: 43 + Math.floor((i / 15) * 6), to: 54 - Math.floor((i / 15) * 5) } })
  // what fell through between the joists and still lies where it dropped
  heap([4.65, -6.65], 5, 48, 24, (i, q) => { const [x, z, yaw, u, a, b] = [[5.95, -6.62, 0.5, 0.7, 43, 52], [4.35, -7.75, -0.25, 0.9, 44, 51], [4.5, -6.05, 1.75, 0.97, 45, 50], [2.95, -6.35, 1.2, 0.78, 46, 50], [6.35, -5.55, 0.15, 0.88, 47, 49]][i]; return { ...boardsOff(q, 560 + i, u), x: x - 4.65 + 0.1 * (q() - 0.5), z: z + 6.65, yaw, from: a, to: b } })
  // one stands against the frame, on its way down
  { const l = 3.4, out_ = 1.24, h0 = 0.02, X = new THREE.Vector3(0.17, OLD.y - 0.075 - GROUND - h0, out_).normalize(), n = new THREE.Vector3(0, X.z, -X.y).normalize(), z = new THREE.Vector3().crossVectors(X, n), o = new THREE.Vector3(6.05, GROUND + h0, OLD.z0 - 0.045 - out_).addScaledVector(X, l / 2 + 0.02); site.put(yard.wood({ l, w: 0.138, t: 0.03, seed: 591, ends: ['old', 'long'], face: 'grey', nails: 0.485 }), new THREE.Matrix4().makeBasis(X, n, z).setPosition(o), 45, 48) }
  // the flight in pieces: both stringers sawn through, treads, cleats
  heap([1.7, -8.55], 22, 49, 15, (i, q) => { const s = 600 + i, string = i < 4, l = string ? [2.05, 1.85, 2.2, 1.7][i] : i > 17 ? 0.4 + 0.5 * q() : 0.92, e: [yard.End, yard.End] = ['old', q() < 0.25 ? 'split' : 'old']; return { l, w: string ? 0.24 : 0.122, t: string ? 0.04 : 0.036, x: (q() - 0.5) * (string ? 0.7 : 1.7), z: (q() - 0.5) * (string ? 0.7 : 1.2), yaw: string ? 0.25 + (q() - 0.5) * 0.7 : q() * 3.14, flip: q() < (string ? 0.2 : 0.45), or: string ? undefined : near(q, 0.4, 1), make: () => (string ? yard.stringer(l, i + 2, 0.64, i % 2 ? ['cut', 'rot'] : ['old', 'cut']) : yard.wood({ l, w: 0.122, t: 0.036, seed: s, ends: e, face: q() < 0.7 ? 'grey' : 'paint', nails: l > 0.8 ? 0.8 : 0 })), from: 49, to: 55 - Math.floor(i / 5) } })
  // joists, rim and beam cut into lengths that two people can carry, dropped where they were cut; the posts on top as soon as the beam is off them
  heap([6.72, -5.62], 18, 52, 16, (i, q) => {
    const s = 640 + i, pole = i > 14, rim = i < 2 || i === 13, u = q(), l = pole ? [2.1, 1.35, 0.8][i - 15] : rim ? [1.72, 1.35, 2.2][i % 11] : u < 0.45 ? 1.85 + 0.55 * q() : u < 0.8 ? 0.95 + 0.7 * q() : 0.35 + 0.4 * q(), e: [yard.End, yard.End] = [i % 7 === 3 ? 'cut' : 'old', (['old', 'split', 'rot', 'old', 'nail', 'split'] as yard.End[])[i % 6]]
    return { l, w: pole ? 0.09 : 0.19, t: pole ? 0.09 : 0.042, x: (q() - 0.5) * (l > 1.7 ? 0.25 : 0.9), z: (q() - 0.5) * 0.62, yaw: -0.17 + (q() + q() - 1) * (l > 1.7 ? 0.17 : 0.55), flip: q() < 0.5, or: near(q, l > 1.7 ? 0.14 : 0.3, 0.12), make: () => (pole ? yard.post(l, 0.09, s, ['cut', 'rot']) : [...yard.wood({ l, w: 0.19, t: 0.042, seed: s, ends: e, ...(rim ? { face: 'paint' as const } : { drip: 0.1475 }) }), ...(i % 4 === 2 ? yard.hanger(l / 2 - 0.03, s) : [])]), from: pole ? 51 : i > 12 ? 51 : 49 + Math.floor(i / 5), to: pole ? 54 : 56 - Math.floor(i / 9) }
  })
  site.build()
  // The container by the corner of the house. One small deck covers little more than its floor, deeper at the far end; only a few long lengths reach up to the rim, and shift when the next load comes in.
  const bin = lay(stage, rollOff(stage), [9.5, GROUND, -7.0], 0.8, 38, 58), load = new yard.Yard(stage, from), q = rng(77), inside: yard.Ground = (x, z) => (Math.abs(x) < 1.8 && Math.abs(z) < 1.06 ? 0.255 : Math.abs(x) < 1.93 && Math.abs(z) < 1.2 ? 1.335 : 0), T0 = [40, 43, 45, 47, 49, 51, 53, 58]
  const fits = (l: number, w: number): Pick<yard.Piece, 'x' | 'z' | 'yaw' | 'or'> => { const list: V3[] = []; for (let t = 0; t < 120 && list.length < 3; t++) { const a = (q() + q() - 1) * (l > 1.9 ? 0.5 : 1.6), u = (l * Math.abs(Math.cos(a)) + w * Math.abs(Math.sin(a))) / 2, v = (l * Math.abs(Math.sin(a)) + w * Math.abs(Math.cos(a))) / 2, x = (q() + q() - 1) * 1.5 - 0.5, z = (q() + q() - 1) * 0.95 + 0.3; if (Math.abs(x) + u < 1.77 && Math.abs(z) + v < 1.03) list.push([x, z, a]) } const [x, z, yaw] = list[0] ?? [0, 0, 0]; return { x, z, yaw, or: list.slice(1) } }
  const flat_: yard.Piece[] = [], one = (i: number, k: number): yard.Piece => {
    const s = 700 + i, t = { from: T0[k], to: 58 }, v = q()
    // railing first, then boards, then stair parts and joists
    if (i === 0) return { l: 1.6, w: 0.95, t: 0.125, ...fits(1.6, 0.95), make: () => yard.railing(1.6, 23, 0.3), ...t }
    if (k === 0 || (k === 1 && v < 0.5)) { const l = v < 0.3 ? 0.3 + 0.4 * q() : 0.92; return { l, w: 0.036, t: 0.036, ...fits(l, 0.036), make: () => yard.wood({ l, w: 0.036, t: 0.036, seed: s, ends: ['old', l < 0.9 ? 'split' : 'nail'], face: v < 0.6 ? 'paint' : 'grey' }), ...t } }
    if (k > 4 && v < 0.62) { const l = 0.4 + 1.6 * q(), pole = v < 0.1, tread = v > 0.42; return { l: tread ? 0.92 : l, w: pole ? 0.09 : tread ? 0.122 : 0.19, t: pole ? 0.09 : tread ? 0.036 : 0.042, ...fits(tread ? 0.92 : l, 0.19), make: () => (pole ? yard.post(l, 0.09, s, ['cut', 'rot']) : tread ? yard.wood({ l: 0.92, w: 0.122, t: 0.036, seed: s, ends: ['old', 'old'], face: 'grey', nails: 0.8 }) : yard.wood({ l, w: 0.19, t: 0.042, seed: s, ends: [q() < 0.2 ? 'cut' : 'old', q() < 0.5 ? 'split' : 'rot'], drip: 0.1475 })), ...t } }
    const b = boardsOff(q, s, k > 3 ? undefined : 0.3 + 0.7 * q()); return { ...b, ...fits(b.l, 0.138), ...t }
  }
  let made = 0; [9, 5, 5, 4, 9, 9, 8].forEach((n, k) => { for (let i = 0; i < n; i++) flat_.push(one(made++, k)) })
  // long lengths leaning on the rim, as each load left them: load, length, middle, turn, board
  const leaning = ([[1, 3.35, 0.35, 0.42, 1.02, 0], [2, 3.35, 0.1, 0.46, 0.6, 0], [2, 2.5, -1.0, 0.35, 0.92, 1], [3, 3.35, -0.15, 0.62, 0.36, 0], [3, 3.4, 0.6, 0.35, -0.85, 2], [3, 2.45, -0.72, 0.52, 0.66, 7], [4, 3.4, 0.75, 0.4, -0.6, 2], [4, 2.1, -0.7, 0.62, 1.25, 3], [5, 2.1, -0.7, 0.62, 1.25, 3], [5, 3.4, 0.55, 0.5, -0.42, 2], [5, 2.75, -0.45, -0.42, 2.35, 4], [6, 2.75, -0.1, -0.5, 2.62, 4], [6, 3.3, 0.7, 0.4, 0.8, 5], [6, 1.9, -1.15, 0.5, 1.1, 6]] as number[][]).map(([k, l, x, z, yaw, s]): yard.Piece => ({ l, w: 0.138, t: 0.03, x, z, yaw, flip: s % 3 === 1, loose: true, make: () => yard.wood({ l, w: 0.138, t: 0.03, seed: 780 + s, ends: [s % 2 ? 'old' : 'nail', s % 3 ? 'old' : 'long'], face: s % 2 ? 'grey' : 'paint', nails: 0.485 }), from: T0[k], to: T0[k + 1] }))
  load.pile(T0.slice(0, -1).flatMap((a, k) => [...flat_.filter((o) => o.from === a), ...leaning.filter((o) => o.from === T0[k])]), [0, 0, 0], inside, undefined, 4.4).build(bin)
  // under the deck: leaves of twenty-five autumns blown in between the boards, splinters and rot from above
  const blown = (n: number, wide = 1) => (q2: () => number): V3 | null => { const x = lerp(2.5, 7.35, q2()), z = lerp(-8.5, -4.86, q2()), e = onLand(x, z), k = 1.5 * Math.max(0, vn(x * 1.9 + 2, z * 1.9, 101) - 0.52) + 0.75 * Math.exp(-Math.abs(z + 4.86) / 0.07) + 0.5 * Math.exp(-Math.abs(e - 0.03) / 0.07) + 0.5 * Math.exp(-Math.min(...OLD_FOOT.map(([a, b]) => Math.abs(Math.hypot(x - a, z - b) - 0.2))) / 0.08) + (wide > 1 && n >= 48 ? 0.55 * Math.exp(-(((z + 6.7 + 0.1 * Math.sin(x * 3)) / 0.17) ** 2)) : 0) + 0.03; return q2() > k * wide || (z < -7.9 && q2() < 0.6) || (n >= 54 && soilAt(x, z, n)[0] < -0.02) ? null : [x, GROUND + lies(x, z, n) + (e > 0.05 ? 0.004 : 0.002), z] }
  for (const [a, b, c, d] of [[41, 44, 2600, 260], [44, 46, 2300, 1100], [46, 48, 2000, 1900], [48, 54, 1700, 3600], [54, 56, 1100, 2600]]) { yard.leaves(stage, c, a, blown(a), from(a, b)); yard.chips(stage, d, a, blown(a, 1.5), { long: 0.2, rot: 0.42, ...from(a, b) }) }
  // grass trodden flat, dry and yellow, where the bare earth begins
  for (const [a, b] of [[41, 44], [44, 48], [48, 54], [54, 57]]) yard.straw(stage, 2600, 110, (q2) => { const x = lerp(0.2, 8.6, q2()), z = lerp(-10, -4.95, q2()), d = worn(x, z, a); return d > 0.3 || d < -0.45 || onLand(x, z) > -0.02 || q2() < Math.abs(d + 0.03) * 2.4 ? null : [x, GROUND + Math.max(0.012, soilAt(x, z, a)[0]) + 0.004, z] }, from(a, b))
  // the lawn comes up over the lowest pieces of what was thrown on it
  for (const [i, [x, z, c, d, a, b]] of PILES.entries()) yard.tufts(stage, 900, 300 + i, (q2) => { const w = q2() * 6.283, k = 0.72 + 0.5 * q2(), u = x + Math.cos(w) * c * k, v = z + Math.sin(w) * d * k; return (a >= 41 && worn(u, v, a) > -0.05) || worn(u, v, 41) > 0 ? null : [u, GROUND - 0.004, v] }, 0.085, from(a, b))
  // splinters and paint flakes round the piles
  for (const [x, z, sx, sz, a, b, c] of [[6.4, -8.4, 1.5, 0.7, 44, 54, 700], [6.7, -5.75, 1.05, 0.5, 50, 56, 420], [1.7, -8.55, 1.1, 0.8, 49, 55, 500], [4, -9.1, 0.9, 0.6, 39, 46, 200]]) yard.chips(stage, c, c + a, (q2) => { const u = x + (q2() + q2() + q2() - 1.5) * sx * 1.3, v = z + (q2() + q2() + q2() - 1.5) * sz * 1.3; return [u, GROUND + lies(u, v, Math.max(a, 48)) + 0.004, v] }, { long: 0.18, rot: 0.25, ...from(a, b) })
  // raked together at the end: a low mound of leaves, rot and splinters with a few short ends in it
  { const c: V3 = [2.75, GROUND, -7.75], over = (x: number, z: number) => { const q2 = Math.hypot((x - c[0]) / 0.62, (z - c[2]) / 0.46) * (0.8 + 0.4 * vn(x * 4, z * 4, 107)); return lies(x, z, 56) + 0.2 * Math.max(0, 1 - q2) ** 0.8 * (0.7 + 0.6 * vn(x * 9, z * 9, 108)) }, on = (q2: () => number): V3 => { const x = c[0] + (q2() + q2() + q2() - 1.5) * 0.85, z = c[2] + (q2() + q2() + q2() - 1.5) * 0.66; return [x, GROUND + over(x, z) + 0.004, z] }
    const g = new THREE.PlaneGeometry(1.7, 1.3, 48, 38).rotateX(-Math.PI / 2).translate(c[0], 0, c[2]), P = g.attributes.position; for (let i = 0; i < P.count; i++) { const h = over(P.getX(i), P.getZ(i)), low = lies(P.getX(i), P.getZ(i), 56); P.setY(i, GROUND + (h - low < 0.004 ? low - 0.05 : h)) } g.computeVertexNormals(); stage.add(stage.mesh(metricUV(g), m.surface('soil', { cA: '#6b5138', cB: '#46331f', cC: '#8d7a62' })), from(55, 57))
    yard.leaves(stage, 900, 55, on, from(55, 57)); yard.chips(stage, 2600, 56, on, { long: 0.26, rot: 0.3, ...from(55, 57) }); const q3 = rng(57), rest = new yard.Yard(stage, from); rest.pile(Array.from({ length: 9 }, (_, i): yard.Piece => { const l = 0.18 + 0.5 * q3(), w = q3() < 0.5 ? 0.138 : 0.036; return { l, w, t: w > 0.1 ? 0.03 : 0.036, x: (q3() - 0.5) * 0.8, z: (q3() - 0.5) * 0.6, yaw: q3() * 3.14, flip: q3() < 0.5, make: () => yard.wood({ l, w, t: w > 0.1 ? 0.03 : 0.036, seed: 800 + i, ends: ['split', q3() < 0.5 ? 'cut' : 'split'], face: i % 3 ? 'paint' : 'grey' }), from: 55, to: 57 } }), c, (x, z) => over(c[0] + x, c[2] + z)).build() }
  // tools: only what the hour needs
  lay(stage, demo.recipSaw(stage), [5.3, GROUND + 0.04, -9.35], [0, 2.4, 0], 43, 48); lay(stage, demo.sledge(stage), [3.35, GROUND + 0.032, -8.35], [Math.PI / 2, 0, 1.1], 39, 46)
  lay(stage, job.toolBag(stage), [0.75, GROUND, -8.35], 0.5, 38, 49); lay(stage, job.ladder(stage, 2.1), [2.75, GROUND + 0.01, -7.35], 1.2, 48, 52)
  const saw = demo.recipSaw(stage); lay(stage, saw, [3.0, GROUND + 0.05, -6.75], [0, 0.8, 0], 51, 54); lay(stage, demo.pryBar(stage), [5.25, SLAB + 0.012, -5.3], [Math.PI / 2, 0, 0.6], 52, 55)
  // Digging out the footings: earth still caked on what was below ground, the one by the container snapped in two on the way out. Crumbs of concrete round them, from fist size down.
  for (const o of OUT) { const G = yard.footing(stage, { ...o.c, fine: o.c === OUT[0].c ? 30 : 25, stones: 560 }, o.r); lay(stage, G, [o.x, GROUND + soilAt(o.x, o.z, o.a)[0] + 0.012 - o.sink, o.z], 0, o.a, o.b) }
  for (const [a, b, n] of [[54, 55, 150], [55, 56, 190]]) yard.rubble(stage, n, 90, (q2) => { const o = OUT[Math.floor(q2() * (a > 54 ? 4 : 3))], w = q2() * 6.283, d = o.reach * (0.95 + 1.5 * q2() ** 1.8), x = o.x + Math.cos(w) * d, z = o.z + Math.sin(w) * d; return soilAt(x, z, a)[0] < -0.05 ? null : [x, GROUND + lies(x, z, a), z] }, from(a, b))
  lay(stage, demo.shovel(stage), [4.95, GROUND - 0.16, -7.62], [0.2, 0.5, 0.14], 54, 56)
  lay(stage, demo.wheelbarrow(stage, demo.heap(stage, { r: [0.22, 0.28], h: 0.25, n: 26, seed: 6, mix: { stud: 2, deck: 1, lath: 1 }, crumbs: 40, crumb: '#8a7a66', dust: false })), [7.35, GROUND + 0.01, -8.75], 2.4, 54, 57)
  const rake = new THREE.Group(); rake.add(stage.mesh(merge([at(cyl(0.013, 0.014, 1.5, 12), 0, 0.8, 0), at(box(0.4, 0.02, 0.012), 0, 0.055, 0), ...Array.from({ length: 13 }, (_, i) => at(box(0.006, 0.055, 0.008, { bevel: 0 }), -0.19 + i * 0.0317, 0.028, 0.006, -0.25))]), m.surface('pineOld'))); lay(stage, rake, [2.2, GROUND + 0.016 + Math.max(...Array.from({ length: 9 }, (_, i) => [2.2 - i * 0.056, -5.6 - i * 0.185]).map(([x, z]) => (worn(x, z, 55) > 0 ? soilAt(x, z, 55)[0] : 0))), -5.6], [-Math.PI / 2, 0, 0.3], 55, 57)
  // siding cut off square for the new ledger: strips on the ground below the cut, ladder still at the wall
  { const w = m.surface('vinylLap', { color: '#e5dfd0' }), strips: Stick[] = Array.from({ length: 9 }, (_, i) => ({ l: i % 3 ? 1.1 : 1.9, w: 0.2, t: 0.012, x: J() * 0.3, z: J() * 0.35, yaw: 0.25 + J() * 0.5, in: 57, out: 59 })), S2 = settle(strips), heapF = new THREE.Group(); heapF.position.set(1.7, GROUND + 0.03, -5.75); stage.group.add(heapF)
    for (const l of [1.1, 1.9]) stage.field(metricUV(extrude([[-0.1, 0], [0, 0.009], [0, 0.001], [0.1, 0.01], [0.1, 0.0085], [0.0015, -0.001], [0.0015, 0.0075], [-0.1, -0.0015]], l).rotateY(Math.PI / 2), 'x'), w, S2.filter((_, i) => strips[i].l === l), {}, heapF) }
  lay(stage, job.ladder(stage, 1.8), [2.9, GROUND + 0.01, -5.7], Math.PI + 0.15, 57, 59)
  // no deck behind the door any more: a bar across it
  // two lengths of 2x4 screwed to the casing, until the rail stands all round
  stage.add(sticks(stage, [[0.45, 2, 0.0], [0.98, 5, 0.012]].map(([y, k, t]) => ({ l: 2.05 + t * 5, p: [5.7 + t, y, Z1 - 0.075] as V3, r: [Math.PI / 2, 0, t] as V3, k, u: 0.4 * k }))), from(44, 104)); stage.add(heads(stage, [0.45, 0.98].flatMap((y) => [-0.93, 0.93].flatMap((u) => [-0.02, 0.022].map((v) => ({ p: [5.7 + u + v * 0.5, y + v, Z1 - 0.0942] as V3, d: [0, 0, -1] as V3 }))))), from(44, 104))
}

// ---- the wall behind the deck ---------------------------------------------------------------------------

/** Siding is opened where the deck hangs on the house: torn and rotten behind the old ledger, then cut back square, sheathed, wrapped and flashed for the new one. */
function wall(stage: Stage) {
  const m = stage.mats, siding = m.surface('vinylLap', { color: '#e5dfd0', vertexColors: true }), lap = 0.1016, yT = -0.01, yB = yT - 7 * lap, N = new THREE.Matrix4().makeRotationY(Math.PI).setPosition(0, 0, Z1), A0 = 42, A = 52, B = 57, C = 81
  const on = (o: THREE.Object3D, a: number, b: number) => { o.applyMatrix4(N); stage.add(o, from(a, b)); return o }
  without(stage, 'vinylLap', [[A0, C, (a, b, c) => { const y0 = Math.min(a.y, b.y, c.y), y1 = Math.max(a.y, b.y, c.y); return y1 < yT + 0.002 && y0 > yB - 0.002 && [a, b, c].every((q) => q.z < -4.79 && q.z > -4.835) }]])
  // rain ran down behind the ledger for years
  const grime = (x: number, y: number) => { const in_ = smooth(seg(x, 3.2, 3.7)), run_ = 0.45 * vn(x * 9, y * 0.8, 3) + 0.35 * vn(x * 24, y * 1.4, 4) + 0.2 * vn(x * 3, 1, 5); return in_ * Math.max(0, Math.min(1, 1.5 * run_ - 0.15 - 0.9 * Math.max(0, -0.36 - y))) }
  const skin = (g: THREE.BufferGeometry[], mat = siding) => {
    const o = mergeAll(g), P = o.attributes.position as THREE.BufferAttribute, K = o.attributes.color as THREE.BufferAttribute; for (let i = 0; i < P.count; i++) { const k = grime(-P.getX(i), P.getY(i)); K.setXYZ(i, K.getX(i) * lerp(1, 0.4, k), K.getY(i) * lerp(1, 0.38, k), K.getZ(i) * lerp(1, 0.3, k)) }
    return stage.mesh(o, mat)
  }
  on(skin([laps({ u: () => [-6.9, 6.9], y: [yB, yT], seam: 3.66 })]), A0, A)
  // The siding was sawn out round the ledger when the deck was built. Coming off, the ledger took a corner with it, snapped the strip above it in places and left one length hanging by a nail.
  // Where the ledger sat (it had slipped a little at the west end): distance inside its outline
  const LE = [OLD.x0 + 0.01, 6.7], yL = (x: number) => OLD.y - 0.127 - 0.017 * (6.88 - x), inLedger = (x: number, y: number) => Math.min(0.095 - Math.abs(y - yL(x)), x - LE[0], LE[1] - x)
  const course = (j: number): [number, number] => [yB + j * lap, yB + (j + 1) * lap], lip = 0.015, broken = (pts: [number, number][]) => (x: number) => { const i = Math.max(1, pts.findIndex((c) => c[0] > x)), [a, b] = [pts[i - 1], pts[i]]; return lerp(a[1], b[1], Math.max(0, Math.min(1, (x - a[0]) / (b[0] - a[0])))) + 0.0016 * Math.sin(x * 9) + 0.0022 * (vn(x * 26, 3, 24) - 0.5) }
  const sheet = (j: number, x0: number, x1: number, lo: (x: number) => number, hi: (x: number) => number) => {
    const [b] = course(j), nx = Math.ceil((x1 - x0) / 0.008), X = Array.from({ length: nx + 1 }, (_, i) => lerp(x0, x1, i / nx)), ny = 4, P: number[] = [], K: number[] = [], U: number[] = [], I: number[] = []
    for (const x of X) { const y0 = lo(x), y1 = Math.max(y0, hi(x)); for (let q = 0; q <= ny; q++) { const y = lerp(y0, y1, q / ny), f = (y - b) / lap, v = f < 0.8 ? 1 : lerp(1, 0.36, Math.min(1, (f - 0.8) / 0.2) ** 1.5); P.push(-x, y, lip * (1 - f) + 0.001); K.push(v, v, v); U.push(-x, y) } }
    for (let i = 0; i < X.length - 1; i++) for (let q = 0; q < ny; q++) { const a = i * (ny + 1) + q, c = a + ny + 1; if (P[(a + ny - q) * 3 + 1] - P[(a - q) * 3 + 1] < 0.003 && P[(c + ny - q) * 3 + 1] - P[(c - q) * 3 + 1] < 0.003) continue; I.push(a, a + 1, c, c, a + 1, c + 1) }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(K, 3)); g.setIndex(I); g.computeVertexNormals(); return g
  }
  {
    const e0 = 3.405, e1 = 6.765, [b2] = course(2), [, t5] = course(5), [, t2] = course(2), g = [laps({ u: () => [-6.9, 6.9], y: [yB, yB + 2 * lap], seam: 3.66 }), laps({ u: () => [-6.9, 6.9], y: [course(6)[0], yT], seam: 3.66 })], edge = (j: number, s: number) => (y: number) => 0.003 * (vn(y * 40, j, 25) - 0.5) + s
    for (let j = 2; j < 6; j++) { const [b, u] = course(j), w = edge(j, 0.004 * (vn(j, 4, 26) - 0.5)); g.push(laps({ u: (y) => [-6.9, -(e1 + w(y))], y: [b, u] }), laps({ u: (y) => [-(e0 + w(y)), 6.9], y: [b, u] })) }
    const cT = course(6)[0]
    g.push(sheet(5, e0, e1, broken([[3.4, -0.1575], [4.34, -0.1555], [4.352, cT], [4.79, cT], [4.835, -0.139], [4.99, -0.154], [5.93, -0.157], [5.985, cT], [6.29, cT], [6.302, -0.1535], [6.77, -0.155]]), () => t5))
    g.push(sheet(2, e0, e1, () => b2, broken([[3.4, -0.4555], [3.66, -0.4545], [3.672, -0.494], [3.845, -0.4535], [4.9, -0.457], [5.34, -0.455], [5.35, -0.4605], [6.3, -0.4585], [6.345, -0.498], [6.43, b2 - 0.004], [6.77, b2 - 0.004]])))
    on(skin(g, m.surface('vinylLap', { color: '#e5dfd0', vertexColors: true, side: THREE.DoubleSide })), A, B)
    // cracks that did not go all the way, and the length that hangs by one nail
    const line = (pts: [number, number][]) => { const Z = (y: number) => lip * (1 - (((y - yB) % lap) + lap) % lap / lap) + 0.0016, q: THREE.BufferGeometry[] = []; for (let i = 1; i < pts.length; i++) { const [a, b] = [pts[i - 1], pts[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]); q.push(at(box(l + 0.001, 0.0022, 0.0008, { bevel: 0 }), -(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (Z(a[1]) + Z(b[1])) / 2, 0, 0, Math.atan2(b[1] - a[1], -(b[0] - a[0])))) } return q }
    on(stage.mesh(merge([...line([[4.62, -0.459], [4.655, -0.487], [4.65, -0.5165]]), ...line([[5.32, -0.112], [5.345, -0.082], [5.335, -0.06]]), ...line([[6.765, -0.24], [6.8, -0.252], [6.838, -0.243]]), ...line([[3.405, -0.37], [3.33, -0.385], [3.29, -0.38]])]), m.plain({ color: '#2b2621', rough: 1 })), A, B)
    const hang = extrude([[-0.02, 0.016], [0.41, 0.021], [0.43, -0.004], [0.395, -0.024], [0.13, -0.022], [0.1, -0.03], [-0.03, -0.028]], 0.0035, { bevel: 0.0006, grain: 'x' }); on(stage.mesh(at(hang, -4.33, -0.137, 0.021, 0.03, -0.05, -0.74), m.surface('vinylLap', { color: '#cfc7b6' })), A, B); on(stage.mesh(at(cyl(0.005, 0.005, 0.004, 10, 'z'), -4.325, -0.136, 0.0255), m.plain({ color: '#5f3a26', rough: 0.9 })), A, B)
  }
  on(skin([laps({ u: () => [-(X0 - 0.03), 6.9], y: [yB, yT], seam: 3.66 }), laps({ u: () => [-6.9, -(X0 - 0.03)], y: [yB, SOFFIT - 0.045], seam: 3.66 })]), B, C)
  // sheathing: sound to the west, black and soft under the door
  const soft = (x: number, y: number) => { const n = 0.5 * vn(x * 3.1, y * 5, 11) + 0.3 * vn(x * 9, y * 10, 12) + 0.2 * vn(x * 26, y * 14, 13), k = Math.exp(-(((x - 5.8) / 0.52) ** 2)), h = Math.exp(-(((y + 0.27) / 0.17) ** 2)); return Math.max(0, Math.min(1, (k * h * 1.25 + 0.22 * h) * (0.55 + n) - 0.12 + 0.35 * k * (vn(x * 14, 2, 14) - 0.4))) }
  const tinted = (g: THREE.BufferGeometry, k = 1, tone = rot) => { const P = g.attributes.position as THREE.BufferAttribute, K = new Float32Array(P.count * 3); for (let i = 0; i < P.count; i++) K.set(tone(-P.getX(i), P.getY(i)).map((v) => v * k), i * 3); g.setAttribute('color', new THREE.BufferAttribute(K, 3)); return metricUV(g) }
  const board = (x0: number, x1: number, cell: number, a = yB, b = yT) => new THREE.PlaneGeometry(x1 - x0, b - a, Math.round((x1 - x0) / cell), Math.round((b - a) / cell)).translate(-(x0 + x1) / 2, (a + b) / 2, 0.0002)
  const lag = Array.from({ length: 16 }, (_, i) => { const x = OLD.x0 + 0.16 + Math.floor(i / 2) * 0.42 + (i % 2) * 0.1 + 0.02 * (vn(i * 3, 1, 27) - 0.5); return [x, yL(x) + (i % 2 ? -0.05 : 0.048)] })
  const rot = (x: number, y: number): [number, number, number] => {
    const k = soft(x, y), a = smooth(Math.min(1, k * 2)), b = smooth(Math.max(0, k * 2 - 1)), d = inLedger(x, y), n = fbm(x * 3, y * 16, 28), run = fbm(x * 21, y * 1.6, 29), side = x > 3.38 && x < 6.8 && y > -0.47 && y < -0.1
    // clean and pale where the ledger covered it; outside, weathered and streaked by what ran down behind the siding, with a line of dirt along its edge
    let c: V3 = d > 0 ? [0.98, 0.92, 0.83] : side ? [0.6, 0.53, 0.45] : [0.86, 0.82, 0.76]; const v = d > 0 ? 0.88 + 0.22 * n : 0.62 + 0.75 * run; c = c.map((q) => q * v) as V3
    if (side) { const l = Math.exp(-((d / 0.0065) ** 2)) * (0.55 + 0.6 * vn(x * 13, y * 13, 30)); c = c.map((q, i) => lerp(q, [0.16, 0.13, 0.1][i], Math.min(0.92, l))) as V3 }
    for (const [i, [p, q]] of lag.entries()) { if (Math.abs(x - p) > 0.03 || y > q + 0.02 || y < q - 0.2) continue; const L = 0.05 + 0.13 * vn(i, 5, 31), s = Math.max(0, 1 - (q - y) / L) * Math.exp(-(((x - p - 0.004 * Math.sin(y * 60)) / (0.0075 + 0.004 * vn(i, 8, 31))) ** 2)) + 0.8 * Math.exp(-((Math.hypot(x - p, y - q) / 0.017) ** 2)); c = c.map((w, e) => lerp(w, [0.36, 0.16, 0.075][e], Math.min(0.85, s))) as V3 }
    return [lerp(lerp(c[0], 0.3, a), 0.075, b), lerp(lerp(c[1], 0.21, a), 0.058, b), lerp(lerp(c[2], 0.145, a), 0.045, b)]
  }
  // where it was softest the boards came away with the bolts: a hole with a frayed rim, black wood behind it
  const HO = [5.83, -0.295], edge = (a: number) => 1 + 0.55 * (vn(Math.cos(a) * 2 + 9, Math.sin(a) * 2 + 9, 15) - 0.5) + 0.3 * (vn(Math.cos(a) * 9 + 20, Math.sin(a) * 9 + 20, 16) - 0.5), rim = (a: number, k: number): [number, number] => [-HO[0] + Math.cos(a) * 0.3 * edge(a) * k, HO[1] + Math.sin(a) * 0.082 * edge(a) * k], away = (x: number, y: number) => { const a = Math.atan2((y - HO[1]) / 0.082, (x + HO[0]) / 0.3); return Math.hypot((x + HO[0]) / 0.3, (y - HO[1]) / 0.082) / edge(a) }
  const strip = (rows: [number, number][], n = 110) => { const P: number[] = [], I: number[] = []; rows.forEach(([k, z]) => { for (let i = 0; i <= n; i++) P.push(...rim((i / n) * 6.2832, k), z) }); for (let r = 0; r < rows.length - 1; r++) for (let i = 0; i < n; i++) { const a = r * (n + 1) + i, b = a + n + 1; I.push(a, b, b + 1, a, b + 1, a + 1) } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); return g }
  const holed = (g: THREE.BufferGeometry) => { const p = g.attributes.position as THREE.BufferAttribute; g.setIndex(Array.from({ length: g.index!.count / 3 }, (_, t) => [0, 1, 2].map((k) => g.index!.getX(t * 3 + k))).filter((t) => Math.min(...t.map((v) => away(p.getX(v), p.getY(v)))) > 1.06).flat()); return g }, fine = holed(board(3.3, 6.9, 0.0078, -0.475, -0.1))
  const old_ = m.surface('subfloorOld', { vertexColors: true }); on(stage.mesh(tinted(merge([board(0.4, 3.3, 0.05), board(3.3, 6.9, 0.03, -0.1, yT), board(3.3, 6.9, 0.03, yB, -0.475)])), old_), A, 59); on(stage.mesh(tinted(fine), old_), A, 59); on(stage.mesh(tinted(strip([[1, 0.0008], [1.1, 0.0007], [1.25, 0.0006], [1.45, 0.0005]])), old_), A, 59)
  // from picture 59 on wrap and new siding cover it but for a few slivers
  const soft0 = (x: number, y: number) => { const n = 0.5 * vn(x * 3.1, y * 5, 11) + 0.3 * vn(x * 9, y * 10, 12) + 0.2 * vn(x * 26, y * 14, 13), k = Math.max(Math.exp(-(((x - 5.75) / 0.85) ** 2)), 0.75 * Math.exp(-(((x - 3.75) / 0.4) ** 2))), h = Math.exp(-(((y + 0.27) / 0.17) ** 2)); return Math.max(0, Math.min(1, (k * h * 1.25 + 0.22 * h) * (0.55 + n) - 0.12 + 0.35 * k * (vn(x * 14, 2, 14) - 0.4))) }, rot0 = (x: number, y: number): [number, number, number] => { const k = soft0(x, y), a = smooth(Math.min(1, k * 2)), b = smooth(Math.max(0, k * 2 - 1)); return [lerp(lerp(0.86, 0.36, a), 0.075, b), lerp(lerp(0.82, 0.25, a), 0.058, b), lerp(lerp(0.76, 0.17, a), 0.045, b)] }
  { const rim0 = strip([[1, 0.0008], [1.1, 0.0007], [1.25, 0.0006], [1.45, 0.0005]]), wide = holed(board(3.3, 6.9, 0.012)); for (const g of [board(0.4, 3.3, 0.05), wide, rim0]) on(stage.mesh(tinted(g, 1, rot0), old_), 59, C) }
  on(stage.mesh(tinted(strip([[0.97, -0.0115], [1, 0.0008]]), 0.7), old_), A, 58); on(stage.mesh(metricUV(at(box(0.95, 0.3, 0.001, { bevel: 0 }), -HO[0], HO[1], -0.012)), m.surface('pineOld', { color: '#120c08' })), A, C)
  // what is left of the black felt behind the siding, torn off in straight rips; the metal that was bent over the top of the ledger; the bolt holes, three bolts still in them
  const paper = m.plain({ color: '#262421', rough: 0.95, side: THREE.DoubleSide }), black = m.plain({ color: '#0c0a08', rough: 1 }), r = rng(61)
  const felt = (x0: number, x1: number, y: number, deep: number, seed: number) => { const q = rng(seed), cuts: [number, number][] = [[x0, 0.3 * deep]]; while (cuts[cuts.length - 1][0] < x1) { const [a, b] = cuts[cuts.length - 1]; cuts.push([a + (q() < 0.35 ? 0.006 : 0.05 + 0.2 * q()), q() < 0.5 ? b * (0.8 + 0.4 * q()) : deep * (0.15 + q())]) } const nx = Math.ceil((x1 - x0) / 0.012), P: number[] = [], I: number[] = []; for (let i = 0; i <= nx; i++) { const x = lerp(x0, x1, i / nx), k = Math.max(1, cuts.findIndex((c) => c[0] > x)), [a, b] = [cuts[k - 1], cuts[k] ?? cuts[k - 1]], l = lerp(a[1], b[1], Math.min(1, (x - a[0]) / Math.max(1e-4, b[0] - a[0]))); for (const v of [0, 0.6, 1]) P.push(-x, y - Math.sign(deep) * v * Math.abs(l), 0.0012 + 0.012 * v * v * vn(x * 5, seed, 23)) } for (let i = 0; i < nx; i++) for (const k of [0, 1]) { const a = i * 3 + k; I.push(a, a + 1, a + 4, a, a + 4, a + 3) } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); return metricUV(g) }
  on(stage.mesh(merge([felt(3.4, 3.98, -0.13, 0.075, 1), felt(4.5, 5.2, -0.1, 0.05, 2), felt(6.3, 6.765, -0.12, 0.085, 4), felt(3.4, 4.2, -0.475, -0.055, 5), felt(4.5, 6.05, -0.475, -0.04, 6), felt(6.2, 6.765, -0.505, -0.075, 7)]), paper), A, B)
  const flash = (x0: number, x1: number, seed: number, wild: number) => { const nx = Math.ceil((x1 - x0) / 0.02), P: number[] = [], I: number[] = []; for (let i = 0; i <= nx; i++) { const u = i / nx, x = lerp(x0, x1, u), w = wild * (vn(x * 3.3, seed, 32) - 0.35) + 0.25 * wild * (vn(x * 14, seed, 33) - 0.5), top = yL(x) + 0.101, tilt = -0.25 + 1.5 * w; P.push(-x, -0.125, 0.0022, -x, top + 0.004, 0.003 + 0.012 * Math.max(0, w), -x, top - 0.036 * Math.sin(tilt + 0.35), 0.006 + 0.036 * Math.cos(tilt + 0.35), -x, top - 0.036 * Math.sin(tilt + 0.35) - 0.011, 0.008 + 0.037 * Math.cos(tilt + 0.35)) } for (let i = 0; i < nx; i++) for (const k of [0, 1, 2]) { const a = i * 4 + k; I.push(a, a + 1, a + 5, a, a + 5, a + 4) } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); return metricUV(g) }
  on(stage.mesh(merge([flash(3.44, 4.3, 1, 0.35), flash(5.02, 5.62, 2, 1.1)]), m.surface('galvanized', { color: '#9a948b', rough: 1.6, side: THREE.DoubleSide })), A, B)
  // caulk along its top edge, what did not come away with it
  on(stage.mesh(merge([[3.9, 4.28], [4.5, 4.62], [4.68, 5.02], [6.05, 6.32], [6.52, 6.68]].map(([a, b], i) => tube(Array.from({ length: 6 }, (_, k): V3 => { const x = lerp(a, b, k / 5); return [-x, yL(x) + 0.097 + 0.002 * Math.sin(k * 2.1 + i), 0.001] }), 0.0032 + 0.001 * (i % 2), { radial: 5, seg: 14 }))), m.plain({ color: '#c9c3b4', rough: 0.8 })), A, B)
  on(stage.mesh(merge(lag.map(([x, y]) => at(cyl(0.0085, 0.0085, 0.002, 12, 'z'), -x, y, 0.001))), black), A, 58); const stuck = [2, 5, 13].map((i) => lag[i]); on(stage.mesh(merge(stuck.flatMap(([x, y], i) => [at(cyl(0.006, 0.006, 0.05 + 0.02 * i, 9, 'z'), -x, y - 0.003, 0.02, 0.1 - 0.12 * i, 0.08, 0), at(cyl(0.011, 0.011, 0.008, 6, 'z'), -x + 0.003, y - 0.004 + 0.003 * i, 0.047 + 0.01 * i, 0.1 - 0.12 * i, 0.08, 0.3 * i)])), m.plain({ color: '#5f3a26', rough: 0.95, metal: 0.2 })), A, 58)
  // fibres left hanging along the rim
  stage.field(metricUV(extrude([[-0.03, -0.004], [0.012, -0.0035], [0.034, 0], [0.01, 0.0035], [-0.03, 0.003]], 0.003, { bevel: 0 })), m.surface('pineOld', { color: '#5d4936' }), Array.from({ length: 54 }, () => { const a = r() * 6.2832, [x, y] = rim(a, 1.03 + 0.06 * r()), side = Math.cos(a) > 0 ? 1 : -1; return { p: [-x, y, Z1 - 0.003 - 0.004 * r()] as V3, r: [0, (r() - 0.5) * 0.5, (side > 0 ? 0 : Math.PI) + (r() - 0.5) * 0.7] as V3, s: [0.4 + 0.9 * r(), 0.6 + 0.7 * r(), 1] as V3 } }), from(A, 58))
  // new sheathing over the soft half, wrap, self-stick flashing, and later the metal over the ledger
  const osb = m.surface('osb'), y0 = SOFFIT - 0.044; on(stage.mesh(merge([[3.3, 4.62], [4.624, 6.9]].map(([a, b]) => at(box(b - a, yT - y0 - 0.002, 0.003, { bevel: 0, uv: [a, 0] }), -(a + b) / 2, (yT + y0) / 2, 0.002))), osb), 58, 59)
  const pins = (n: number, z: number, y: number[]) => merge(Array.from({ length: n }, (_, i) => at(cyl(0.004, 0.004, 0.0015, 8, 'z'), -(3.36 + i * (3.5 / n)), y[i % y.length], z))); on(stage.mesh(pins(26, 0.0045, [y0 + 0.03, yT - 0.03]), m.plain({ color: '#7d7f80', rough: 0.4, metal: 0.8 })), 58, 59)
  on(stage.mesh(at(box(X1 - X0 + 0.036, yT - y0 - 0.002, 0.003, { bevel: 0 }), -(X0 + X1 - 0.036) / 2, (yT + y0) / 2, 0.0025), m.plain({ color: '#dfe3e4', rough: 0.55 })), 59, C)
  on(stage.mesh(merge([[X0 + 0.005, 3.1], [3.02, 6.9]].map(([a, b], i) => at(box(b - a, 0.29, 0.0016, { bevel: 0 }), -(a + b) / 2, SOFFIT + 0.125, 0.005 + i * 0.001))), m.plain({ color: '#17181a', rough: 0.42 })), 59, C)
  // spacer strip and metal flashing, bent over the top of the ledger
  on(stage.mesh(merge([at(box(X1 - X0 - 0.06, 0.2, 0.012, { bevel: 0 }), -(X0 + X1) / 2, SOFFIT + 0.12, 0.0125)]), m.plain({ color: '#202124', rough: 0.7 })), 60, C)
  on(stage.mesh(merge([at(box(X1 - X0 - 0.03, 0.052, 0.0012, { bevel: 0 }), -(X0 + X1) / 2, FRAME + 0.0262, 0.0078), at(box(X1 - X0 - 0.03, 0.0012, 0.056, { bevel: 0 }), -(X0 + X1) / 2, FRAME + 0.0006, 0.036), at(box(X1 - X0 - 0.03, 0.02, 0.0012, { bevel: 0 }), -(X0 + X1) / 2, FRAME - 0.0095, 0.064)]), m.plain({ color: '#d5d6d4', rough: 0.45, metal: 0.5 })), 62, C)
}
/** Put geometries with the same attributes together */
const mergeAll = (l: THREE.BufferGeometry[]) => out.mergeGeometries(l)!

// ---- ground ------------------------------------------------------------------------------------------------

/** Old blocks, and the moment each new hole is dug */
const OLD_FOOT: [number, number][] = [[3.58, -7.18], [5.345, -7.16], [6.79, -7.14]], DUG = [59, 59, 60, 60, 60]
/** The pours themselves, how far their tops stand above the lawn, and where they lie once they are out: x, z, turn, how far they sink in, reach, pictures. The last one snapped in two on the way. */
const OLD_CAST: yard.Cast[] = [{ seed: 8, r: 0.15, h: 0.42, square: true, bell: 0.12, show: 0.075 }, { seed: 3, r: 0.155, h: 0.5, bell: 0.36, show: 0.09 }, { seed: 12, r: 0.165, h: 0.47, square: true, bell: 0.22, show: 0.07 }], OLD_TOP = [0.105, 0.14, 0.1]
const OUT: { c: yard.Cast; x: number; z: number; r: V3; sink: number; reach: number; a: number; b: number }[] = [
  { c: { ...OLD_CAST[1], snap: [[[0.75, -0.6, -0.45], 0.16]] }, x: 6.02, z: -6.82, r: [0.45, 0.59, 1.45], sink: 0.045, reach: 0.25, a: 54, b: 56 },
  { c: { ...OLD_CAST[2], snap: [[[0.3, -1, 0.15], 0.03], [[-0.35, -0.8, -0.5], 0.09]] }, x: 6.78, z: -6.5, r: [2.27, -0.42, -1.01], sink: 0.035, reach: 0.21, a: 54, b: 56 },
  { c: { ...OLD_CAST[2], snap: [[[-0.3, 1, -0.15], -0.03], [[0.75, 0.55, 0.35], 0.045]] }, x: 5.98, z: -7.72, r: [0.09, -0.73, 0.16], sink: 0.05, reach: 0.21, a: 54, b: 56 },
  { c: { ...OLD_CAST[0], snap: [[[0.75, 0.5, -0.62], 0.2]] }, x: 4.42, z: -7.35, r: [-0.41, -0.09, 1.61], sink: 0.04, reach: 0.24, a: 55, b: 56 },
]
/** Which side of the hole the earth was thrown to */
const HEAPED: [number, number][] = [[-0.1, -0.62], [-0.35, -0.55], [0.42, -0.45]]
/** Where the earth from hole i is thrown, to one side of the strings */
const SPOIL: [number, number][] = [[0.74, -0.72], [0.78, 0.68], [-0.77, -0.74], [-0.76, -0.38], [-0.66, 0.66]]
const clampTo = (v: number, b = 1) => Math.max(0, Math.min(b, v))
const fbm = (x: number, z: number, s: number) => 0.55 * vn(x, z, s) + 0.28 * vn(x * 2.7, z * 2.7, s + 1) + 0.17 * vn(x * 7.1, z * 7.1, s + 2)
/** How far a spot lies inside the ground that is worn bare in picture n, in metres. Below 0 the lawn has survived. */
function worn(x: number, z: number, n: number): number {
  const [a, b] = bare(Math.atan2((z - BARE.z) / 1.5, (x - BARE.x) / 2.05)), shade = n < 96 ? Math.hypot(a - BARE.x, b - BARE.z) - Math.hypot(x - BARE.x, z - BARE.z) : -9; let d = -9
  const area = (f: number, t: number, x0: number, x1: number, z0: number, z1: number) => { if (n >= f && n < t) d = Math.max(d, Math.min(x - x0, x1 - x, z - z0, z1 - z)) }
  area(44, 96, 2.5, 7.1, -8.3, n < 57 ? -4.3 : -4.7); area(44, 48, 2.45, 7.5, -8.6, n < 57 ? -4.3 : -4.7); area(48, 96, 1.2, 7.7, -9.3, n < 57 ? -4.5 : -4.7)
  // while the old deck goes, islands of flattened grass are left between the paths people take
  if (n < 57 && d > 0) d = Math.min(d, 0.5) - 1.5 * smooth(seg(vn(x * 1.05 + 3, z * 1.05, 35), 0.5, 0.78)) * smooth(seg(Math.min(...OLD_FOOT.map(([p, q]) => Math.hypot(x - p, z - q))), 0.65, 1))
  // to the container and back
  if (n >= 44 && n < 62) d = Math.max(d, 0.42 - Math.min(...TRACKS.map((t) => away2(t, x, z))))
  area(57, 96, 0.1, 7.6, -9.6, -4.7); area(58, 96, -2.2, 1, -9.7, -6.9); area(77, 96, -4.7, 1, -9.5, -7.1); area(96, 105, -4.7, 1, -9.7, -7.0); area(96, 104, -0.1, 3.2, -9.85, -4.7); area(96, 102, 3, 7.4, -9.85, -4.7)
  d = Math.max(d, shade); if (d <= 0.9) d += 0.55 * (vn(x * 1.3, z * 1.3, 31) - 0.5) + 0.3 * (vn(x * 3.7, z * 3.7, 32) - 0.5) + (n < 57 ? 0.42 : 0.16) * (vn(x * 11, z * 11, 33) - 0.5)
  // no turf left round the landing
  return n >= 41 && n < 96 && onLand(x, z) > -0.3 ? Math.max(d, 0.5) : d
}
/** Ruts of the wheelbarrow between the porch and the container */
const TRACKS: [number, number, number, number][] = [[5.3, -8.0, 8.3, -7.95], [3.4, -8.75, 8.4, -8.35]]
/** Distance of a spot from a track that wanders a little */
const away2 = ([a, b, c, d]: [number, number, number, number], x: number, z: number) => { const u = Math.max(0, Math.min(1, ((x - a) * (c - a) + (z - b) * (d - b)) / ((c - a) ** 2 + (d - b) ** 2))); return Math.hypot(x - lerp(a, c, u), z - lerp(b, d, u) - 0.16 * Math.sin(u * 5 + a)) }
/** Height of the bare earth above the lawn, how much of it is clay from below, and how wet it is */
function soilAt(x: number, z: number, n: number): [number, number, number] {
  const d = worn(x, z, n); if (d < 0) return [d * 0.22, 0, 0]
  const k = Math.min(1, d / 0.3); let h = 0.006 + k * (0.1 * fbm(x * 1.4, z * 1.4, 41) ** 2 + 0.03 * vn(x * 5, z * 5, 43) * vn(x * 1.1, z * 1.1, 42) + 0.018 * vn(x * 10, z * 10, 44)), clay = 0
  h *= n < 57 ? 0.5 : 0.6
  // trodden to crumbs, and thin where it runs out into the grass
  if (n < 57) { const e = Math.min(1, d / 0.45); h = 0.004 + (h - 0.004) * e + (0.004 + 0.012 * vn(x * 2.3, z * 2.3, 56)) * e * (vn(x * 15, z * 15, 57) - 0.35) + 0.005 * e * vn(x * 29, z * 29, 58) }
  if (n >= 44 && n < 57) for (const t of TRACKS) { const q = away2(t, x, z); h = Math.max(0.004, h - 0.028 * Math.exp(-((q / 0.055) ** 2)) + 0.012 * Math.exp(-(((q - 0.13) / 0.045) ** 2))) }
  // blocks levered out: a pit with a rim, raked shut before the new layout
  if (n >= 54 && n < 56) OLD_FOOT.forEach(([a, b], i) => {
    if (!i && n < 55) return; const D = Math.hypot(x - a, z - b), w = Math.atan2(z - b, x - a), [p, r] = HEAPED[i]; if (D > 1.4) return
    // spade cuts for sides, some caved in; what came out thrown to one side, a few crumbs all round
    let R = 9; for (let k = 0; k < 8; k++) { const c = Math.cos(w - (k + 0.6 * vn(k, i, 45)) * 0.7854); if (c > 0.1) R = Math.min(R, (0.23 + 0.1 * vn(k * 3, i * 5, 46)) / c) } R += 0.05 * (vn(x * 14, z * 14, 47) - 0.5) + 0.025 * (vn(x * 33, z * 33, 48) - 0.5)
    const q = D / R, steep = lerp(1.6, 9, smooth(vn(Math.cos(w) * 1.4 + 5, Math.sin(w) * 1.4 + 5, 49 + i))), far = Math.hypot((x - a - p) / 0.42, (z - b - r) / 0.3) * (0.8 + 0.45 * vn(x * 4.5, z * 4.5, 50))
    if (q < 1) { h = lerp(h, -0.36 * (0.82 + 0.3 * vn(x * 7, z * 7, 49)), Math.min(1, (1 - q ** steep) * 1.15)); clay = Math.max(clay, 1 - 0.7 * q ** 4) } else { h += 0.2 * Math.max(0, 1 - far) ** 0.85 * (0.7 + 0.6 * vn(x * 9, z * 9, 52)) * smooth(Math.min(1, (q - 1) / 0.35)) + 0.03 * Math.exp(-(((q - 1.12) / 0.16) ** 2)) * vn(x * 8, z * 8, 53); clay = Math.max(clay, Math.min(1, 1.5 - 1.2 * far), 0.7 * Math.exp(-((q - 1) / 0.3))) }
  })
  // earth washed up against the footings that still stand; pushed up round the ones that have been dropped on it
  if (n < 55) OLD_FOOT.forEach(([a, b], i) => { if (i && n >= 54) return; const D = Math.hypot(x - a, z - b); if (D < 0.6) h = Math.max(h, 0.012) + (0.03 + 0.07 * vn(Math.atan2(z - b, x - a) * 0.8 + 4, i, 54)) * Math.exp(-((Math.max(0, D - 0.14) / 0.1) ** 2)) })
  if (n >= 54 && n < 56) for (const o of OUT) if (n >= o.a) { const D = Math.hypot(x - o.x, z - o.z); if (D < 0.6) h += 0.05 * Math.exp(-(((D - o.reach) / 0.05) ** 2)) * vn(Math.atan2(z - o.z, x - o.x) * 1.6 + 5, o.x, 55) - 0.012 * Math.exp(-((D / 0.2) ** 4)) }
  FOOT.forEach(([a, b, s], i) => {
    if (n < DUG[i]) return; const D = Math.hypot(x - a, z - b); clay = Math.max(clay, (n < 96 ? 0.75 : 0.3) * Math.exp(-((D / 0.5) ** 2)))
    if (n >= 66) return; const [p, q] = SPOIL[i], R = 0.52 * Math.min(s, 1.1) * (n < 64 ? 1 : 0.75), e = Math.hypot(x - a - p, z - b - q) / (R * (0.85 + 0.35 * vn(x * 4, z * 4, 51 + i))); if (e < 1.5) { h += (n < 64 ? 0.3 : 0.07) * Math.min(s, 1.1) * Math.max(0, 1 - e) * (0.75 + 0.5 * vn(x * 8, z * 8, 52)); clay = Math.max(clay, Math.min(1, 1.9 - 1.5 * e)) }
  })
  return [h, clay, smooth(seg(0.65 * vn(x * 0.8, z * 0.8, 61) + 0.35 * vn(x * 2.6, z * 2.6, 62), 0.4, 0.68)) * (n < 57 ? 1 : 0.8)]
}
function earth(stage: Stage) {
  const m = stage.mats, moments = [41, 44, 46, 48, 54, 55, 56, 57, 58, 59, 60, 64, 66, 77, 96, 102, 104, 105], x0 = -5, x1 = 8.9, z0 = -10.3, earthy = { cA: '#8d775b', cB: '#705a41', cC: '#87725a' }, soil = m.surface('soil', { ...earthy, vertexColors: true })
  // the turf of the lot has no depth: take it away where something is dug
  const spot = (l: [number, number, number][]): Drop => (a, b, c) => { const X = (Math.min(a.x, b.x, c.x) + Math.max(a.x, b.x, c.x)) / 2, Z = (Math.min(a.z, b.z, c.z) + Math.max(a.z, b.z, c.z)) / 2; return l.some(([p, q, r]) => Math.abs(X - p) < 0.25 + r && Math.abs(Z - q) < 0.25 + r) }
  without(stage, 'turf', [[54, 56, spot(OLD_FOOT.map(([p, q]) => [p, q, 0.24]))], [59, 96, spot(FOOT.map(([p, q, s]) => [p, q, 0.2 * s]))]])
  // years of rain off the deck have thrown earth up against the foundation: a ragged band, breaking up into spots
  { const cell = 0.0085, P: number[] = [], K: number[] = [], I: number[] = [], nx = Math.round(5.6 / cell), ny = 26, zf = Z1 - 0.0066; for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const x = 1.35 + i * cell, y = GROUND - 0.03 + j * cell, v = 0.62 + 0.4 * vn(x * 9, y * 22, 79) + 0.12 * vn(x * 60, y * 60, 80); P.push(x, y, zf - 0.0015 * vn(x * 50, y * 50, 81)); K.push(v * 1.06, v, v * 0.92) }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const x = 1.35 + (i + 0.5) * cell, u = (j * cell - 0.03 + 0.09 * (1 - Math.min(1, (x - 1.35) / 1.5))) / (0.045 + 0.11 * vn(x * 1.8, 3, 82) + 0.03 * vn(x * 14, 5, 83)), q = j * (nx + 1) + i; if ((x > 3.61 && x < 5.59) || u + 0.9 * (vn(x * 45, j * 0.4, 84) - 0.35) + 0.3 * (vn(x * 117, j, 85) - 0.5) > 1) continue; I.push(q, q + nx + 1, q + 1, q + 1, q + nx + 1, q + nx + 2) }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(K, 3)); g.setIndex(I); g.computeVertexNormals(); stage.add(stage.mesh(metricUV(g), soil), from(38, 59)) }
  // the mat at the basement door comes back when the place is clean again
  without(stage, 'plain', [[41, 103, (a, b, c) => [a, b, c].every((q) => Math.abs(q.x - 4.6) < 0.27 && Math.abs(q.z + 5.25) < 0.42 && Math.abs(q.y + 2.855) < 0.02)]])
  // what lies on that landing: earth washed under the old deck, scraped and swept off bit by bit
  for (const [a, b, cover, seed] of [[41, 44, 0.78, 1], [44, 48, 0.6, 2], [48, 57, 0.46, 3], [57, 75, 0.36, 4], [75, 103, 0.27, 5]]) {
    // how thick it lies at a spot: more along the edges and in patches, the concrete stained by what has been cleared
    const busy = b <= 57, step = rng(130 + seed), soles = Array.from({ length: busy ? 15 : 0 }, (_, i) => [lerp(3.6, 5.7, step()), lerp(-6.25, -5.0, step()), (i % 2 ? 0.5 : -0.75) + step(), 0.4 + 0.6 * step()])
    const sole = (x: number, z: number) => { let k = 0; for (const [p, q, w, v] of soles) { const c = Math.cos(w), s = Math.sin(w), l = (x - p) * c + (z - q) * s, d = (z - q) * c - (x - p) * s; if (Math.abs(l) > 0.15 || Math.abs(l + 0.035) < 0.012) continue; k = Math.max(k, v * smooth(Math.min(1, Math.max(0, 1.35 - Math.abs(d) / (l > 0 ? 0.052 : 0.04)) * 3)) * (0.55 + 0.6 * vn(x * 40, z * 40, 77))) } return k }
    // across the slab to the container: scraped clean in streaks, what was pushed along left at the sides
    const drag = (x: number, z: number) => { const l = (x - 4.3) * 0.912 - (z + 5.35) * 0.41, d = (x - 4.3) * 0.41 + (z + 5.35) * 0.912 + 0.05 * Math.sin(l * 2.4), k = smooth(seg(l, -0.1, 0.5)); return !busy || a < 48 ? 0 : k * (0.2 * Math.exp(-(((Math.abs(d) - 0.24) / 0.05) ** 2)) - 0.42 * smooth(seg(0.24 - Math.abs(d), 0, 0.05)) * (0.35 + 0.9 * vn(d * 70, l * 0.8, 78))) }
    const lies = (x: number, z: number) => fbm(x * 1.7, z * 1.7, 90) * 0.62 + 0.38 * fbm(x * 6, z * 6, 95 + seed) + 0.3 * Math.exp(-Math.max(0, onLand(x, z)) / 0.12) + cover - 1.12 + (busy ? 0.42 * Math.exp((z - Z1) / 0.07) + 0.12 + drag(x, z) : 0)
    const top = (nx: number, nz: number) => new THREE.PlaneGeometry(2.36, 1.56, nx, nz).rotateX(-Math.PI / 2).translate((LAND.x0 + LAND.x1) / 2, SLAB, LAND.z0 + 0.78), stain = busy ? top(150, 100) : top(80, 54), sp = stain.attributes.position as THREE.BufferAttribute, K = new Float32Array(sp.count * 3)
    for (let i = 0; i < sp.count; i++) { const x = sp.getX(i), z = sp.getZ(i), k = Math.max(smooth(seg(lies(x, z), busy ? -0.55 : -0.42, 0.02)) * (0.55 + 0.45 * smooth(seg(cover, 0.2, 0.8))), 0.85 * sole(x, z)), q = 0.9 + 0.2 * fbm(x * 5, z * 5, 71); K.set([q * lerp(0.93, 0.6, k), q * lerp(0.9, 0.47, k), q * lerp(0.85, 0.34, k)], i * 3); sp.setY(i, SLAB + 0.001) }
    stain.setAttribute('color', new THREE.BufferAttribute(K, 3)); stage.add(stage.mesh(metricUV(stain), m.surface('concrete', { k: [0.15, 0.08, 0, 0], color: '#f2efe8', vertexColors: true })), from(a, b))
    const dirt = top(160, 106), dp = dirt.attributes.position as THREE.BufferAttribute, D = new Float32Array(dp.count * 3), I = dirt.index as THREE.BufferAttribute
    for (let i = 0; i < dp.count; i++) { const x = dp.getX(i), z = dp.getZ(i), q = 0.72 + 0.3 * fbm(x * 4, z * 4, 71); D.set([q * 0.86, q * 0.77, q * 0.68], i * 3); dp.setY(i, SLAB + 0.001 + Math.max(-0.004, Math.min(0.011, 0.045 * lies(x, z)) + 0.004 * (vn(x * 26, z * 26, 72) - 0.5))) }
    dirt.setIndex(Array.from({ length: I.count / 3 }, (_, t) => [0, 1, 2].map((k) => I.getX(t * 3 + k))).filter((t) => t.some((v) => dp.getY(v) > SLAB)).flat()); dirt.setAttribute('color', new THREE.BufferAttribute(D, 3)); dirt.computeVertexNormals(); stage.add(stage.mesh(metricUV(dirt), soil), from(a, b))
  }
  const prints = rng(88), P = Array.from({ length: 420 }, () => [lerp(-4.4, 8.4, prints()), lerp(-9.9, -4.9, prints()), prints() * 6.28])
  const build = (n: number) => {
    const S = n < 57 ? 0.034 : 0.055, W = Math.round(0.22 / S), nx = Math.round((x1 - x0) / S), nz = Math.round((Z1 - z0) / S) + (n < 59 ? 1 : 0), Zj = (j: number) => (n < 59 ? Math.min(z0 + j * S, Z1 + 0.004) : z0 + j * S)
    const hs = new Float32Array((nx + 1) * (nz + 1)), cl = new Float32Array(hs.length), wt = new Float32Array(hs.length), id = (i: number, j: number) => j * (nx + 1) + i
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const x = x0 + i * S, z = Zj(j), [h, c, w] = soilAt(x, z, n); let y = h; { const e = onLand(x, z), k = 0.02 + 0.13 * vn(x * 4.5, z * 4.5, 37); if (e > k) y = -0.09; else if (e > -1) y = lerp(Math.min(h, 0.014 + 0.22 * Math.max(0, -0.13 - e)), -0.067, smooth(seg(e, n < 57 ? -0.04 : -0.13, k))) } if (n >= 96 && x > X0 - 0.09 && x < X1 + 0.05 && z > Z0 - 0.09) y = -0.06; hs[id(i, j)] = y; cl[id(i, j)] = c; wt[id(i, j)] = w }
    // boots and wheels
    for (const [a, b, t] of P) { const c = Math.cos(t), s = Math.sin(t), i0 = Math.round((a - x0) / S), j0 = Math.round((b - z0) / S); for (let j = j0 - W; j <= j0 + W; j++) for (let i = i0 - W; i <= i0 + W; i++) { if (i < 0 || j < 0 || i > nx || j > nz) continue; const k = id(i, j); if (hs[k] < 0.012) continue; const x = x0 + i * S - a, z = z0 + j * S - b, q = Math.hypot((x * c + z * s) / 0.15, (z * c - x * s) / 0.065); if (q < 1) hs[k] = Math.max(0.005, hs[k] - 0.016 * (1 - q * q)); else if (q < 1.6) hs[k] += 0.006 * (1.6 - q) } }
    const V: number[] = [], K: number[] = [], I: number[] = [], map = new Int32Array(hs.length).fill(-1), dug = FOOT.filter((_, i) => n >= DUG[i] && n < 96)
    const colour = (x: number, z: number, c: number, w: number, h: number) => { const v = (0.72 + 0.5 * fbm(x * 2.3, z * 2.3, 71)) * lerp(1.08, 0.56, w) * (h < 0.012 ? 0.8 : 1) * (n < 44 ? 1.4 : n < 46 ? 1.2 : 1), u: V3 = [v * lerp(0.7, 1.06, c), v * lerp(0.62, 0.74, c), v * lerp(0.55, 0.5, c)]
      // concrete dust where the lumps were dropped and hit, saw dust where the frame was cut up
      let k = 0; if (n >= 54 && n < 56) for (const o of OUT) if (n >= o.a) k = Math.max(k, Math.exp(-((Math.hypot(x - o.x - 0.05, z - o.z + 0.08) / (o.reach + 0.12)) ** 2)) * clampTo(1.6 * fbm(x * 9, z * 9, 73) - 0.25)); if (n >= 54 && n < 57) { const s = 0.4 * Math.exp(-(((z + 6.7) / 0.22) ** 2)) * clampTo(2.4 * fbm(x * 4, z * 12, 74) - 0.8) * (x > 3.2 && x < 7.1 ? 1 : 0); for (let e = 0; e < 3; e++) u[e] = lerp(u[e], [1.6, 1.75, 1.75][e], s) }
      for (let e = 0; e < 3; e++) u[e] = lerp(u[e], [1.3, 1.85, 2.8][e], 0.75 * k); K.push(...u) }
    const vert = (i: number, j: number) => { const k = id(i, j); if (map[k] < 0) { map[k] = V.length / 3; const x = x0 + i * S, z = Zj(j); V.push(x, GROUND + hs[k], z); colour(x, z, cl[k], wt[k], hs[k]) } return map[k] }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { if (Math.max(hs[id(i, j)], hs[id(i + 1, j)], hs[id(i, j + 1)], hs[id(i + 1, j + 1)]) < -0.012 && (onLand(x0 + (i + 0.5) * S, z0 + (j + 0.5) * S) > 0.06 || !(n >= 54 && n < 56))) continue; const x = x0 + (i + 0.5) * S, z = z0 + (j + 0.5) * S; if (dug.some(([a, b, s]) => Math.hypot(x - a, z - b) < 0.27 * s)) continue; const a = vert(i, j), b = vert(i + 1, j), c = vert(i + 1, j + 1), d = vert(i, j + 1); I.push(a, d, c, a, c, b) }
    // the holes themselves: crumbling rim, topsoil, clay
    dug.forEach(([a, b, s], q) => {
      const M = 40, open = n < 64, R0 = open ? 0.178 * s : 0.1605 * s, rings: [number, number, number][] = [[0.4 * s, -0.012, 0], [0.33 * s, 0.004, 0], [0.24 * s, 0.006, 0], [R0 + 0.02, 0.002, 0], [R0, -0.03, 0], [R0 - 0.004, -0.16, 1], [R0 - 0.012, -0.4, 1], [R0 - 0.01, -0.72, 1], [0, -0.74, 1]], v0 = V.length / 3
      rings.forEach(([rad, dy, deep], k) => { for (let t = 0; t <= M; t++) { const w = (t / M) * 6.2832, c = Math.cos(w), e = Math.sin(w), R = rad * (k > 2 && k < 8 && open ? 1 + 0.045 * (vn(c * 3 + 9, e * 3 + 9 + k * 0.4, 81 + q) - 0.5) * 2 : 1), x = a + c * R, z = b + e * R, [h, cy, wt_] = soilAt(a + c * Math.max(R, 0.18 * s), b + e * Math.max(R, 0.18 * s), n); V.push(x, GROUND + Math.max(0.004, h) + dy, z); if (deep) { const v = lerp(0.7, 0.34, Math.min(1, -dy / 0.6)) * (0.8 + 0.4 * vn(c * 6, dy * 9, 82)); K.push(v, v * 0.68, v * 0.46) } else colour(x, z, cy, wt_, 0.05) } })
      for (let k = 0; k < rings.length - 1; k++) for (let t = 0; t < M; t++) { const u = v0 + k * (M + 1) + t, w = u + M + 1; I.push(u, w, w + 1, u, w + 1, u + 1) }
    })
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(V, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(K, 3)); g.setIndex(I); g.computeVertexNormals(); return metricUV(g)
  }
  // built when it is first needed: most visitors never look below the grass
  const mesh = stage.mesh(out.disc(0.1, 0.001, 8), soil), ready = new Map<number, THREE.BufferGeometry>(); mesh.frustumCulled = false; mesh.castShadow = false; stage.group.add(mesh)
  stage.tween((p) => { const n = moments.findLast((q) => p >= F(q)); mesh.visible = n !== undefined && p < F(107); if (!mesh.visible) return; let g = ready.get(n!); if (!g) ready.set(n!, (g = build(n!))); if (mesh.geometry !== g) mesh.geometry = g })
  // clods and stones
  let q = rng(18); const clod = metricUV(new THREE.IcosahedronGeometry(1, 1)), shape = clod.attributes.position as THREE.BufferAttribute; for (let i = 0; i < shape.count; i++) { const k = 0.8 + 0.4 * vn(shape.getX(i) * 2 + 5, shape.getY(i) * 2 + shape.getZ(i) * 3 + 5, 7); shape.setXYZ(i, shape.getX(i) * k, shape.getY(i) * k * 0.75, shape.getZ(i) * k) } clod.computeVertexNormals()
  // most of them near where something was pulled out, dug or dropped, the rest trodden small
  const spots: [number, number][] = [[3.6, -7.35], [5.3, -7.3], [6.7, -7.3], [4.5, -8.4], [2.4, -8.7], [6.6, -8.4], [2.9, -6.3], [6.3, -5.4]]
  const clods = (count: number, a: number, b: number, dug: number[]) => { const l: FieldItem[] = []; for (let t = 0; l.length < count && t < count * 8; t++) { const near = q() > 0.22, u = q() * 6.28, d = (q() + q() + q() - 1.5) * 0.8, f = dug.length ? dug[Math.floor(q() * dug.length)] : 0, [sx, sz] = dug.length ? [FOOT[f][0] + SPOIL[f][0], FOOT[f][1] + SPOIL[f][1]] : spots[Math.floor(q() * spots.length)], x = near ? sx + Math.cos(u) * d : lerp(-2, 7.6, q()), z = near ? sz + Math.sin(u) * d : lerp(-9.6, -4.95, q()); if (onLand(x, z) > -0.2 || FOOT.some(([g, h, s]) => a >= 59 && Math.hypot(x - g, z - h) < 0.21 * s)) continue; const [h, c] = soilAt(x, z, a); if (h < 0.012) continue; const s = near ? 0.006 + 0.034 * q() ** 3 : 0.004 + 0.012 * q() ** 2, v = 0.6 + 0.4 * q(); l.push({ p: [x, GROUND + h + s * 0.25, z], r: [q() * 6, q() * 6, 0], s, color: new THREE.Color(v * lerp(0.66, 1.0, c), v * lerp(0.58, 0.68, c), v * lerp(0.5, 0.45, c)) }) } stage.field(clod, m.surface('soil', earthy), l, from(a, b)) }
  clods(380, 44, 54, []); clods(420, 54, 57, []); q = rng(17); for (let i = 0; i < 10994; i++) q() // the later ones lie where they always lay
  clods(330, 59, 60, [0, 1]); clods(640, 60, 64, [0, 1, 2, 3, 4]); clods(360, 64, 96, [0, 1, 2, 3, 4])
}

// ---- footings ------------------------------------------------------------------------------------------------

const ring = (r: number, n = 40): [number, number][] => Array.from({ length: n }, (_, i) => [Math.cos((i / n) * 6.2832) * r, Math.sin((i / n) * 6.2832) * r])
/** Concrete straight out of the mixer: grey-brown paste, damp */
const freshMix = (stage: Stage) => stage.mats.surface('concrete', { cA: '#99948a', cB: '#7f7a6f', cC: '#665f55', color: '#bdb29f', rough: 0.62, scale: 0.4, normal: 0.8 })
/** Its stones, half sunk into the surface and coated with paste */
function stones(stage: Stage, pts: V3[], size: number, seed: number, parent?: THREE.Object3D, t: PartTiming = {}) {
  const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position as THREE.BufferAttribute, r = rng(seed); for (let i = 0; i < p.count; i++) { const k = 0.82 + 0.36 * vn(p.getX(i) * 1.6 + 4, p.getY(i) * 1.6 + p.getZ(i) * 2 + 4, 3); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.7, p.getZ(i) * k * 0.85) } g.computeVertexNormals()
  return stage.field(metricUV(g), stage.mats.surface('concrete', { cA: '#a19a8c', cB: '#857e70', cC: '#6d675b', rough: 0.75, scale: 0.4 }), pts.map((q) => { const s = size * (0.45 + 0.75 * r() ** 2); return { p: [q[0], q[1] + s * 0.12, q[2]] as V3, r: [r() * 0.5, r() * 6.28, r() * 0.5] as V3, s, color: ['#c6c1b6', '#b2ada2', '#d3cec4', '#bcb6aa'][Math.floor(r() * 4)] } }), t, parent)
}
const sunk = stones // (site() has stones of its own)
/** Heap of it: tipped out and shovelled, so lumpy, with a steep edge. Comes with its stones. */
function batch(stage: Stage, rad: number, h: number, seed: number): THREE.Group {
  const n = 64, rings = 26, P: number[] = [], I: number[] = [], pts: V3[] = [], q = rng(seed), g = new THREE.Group()
  for (let j = 0; j <= rings; j++) for (let i = 0; i <= n; i++) { const a = (i / n) * 6.2832, k = j / rings, R = rad * k * (1 + 0.14 * (vn(Math.cos(a) * 2 + 5, Math.sin(a) * 2 + 5, seed) - 0.5)), x = Math.cos(a) * R, z = Math.sin(a) * R, u = x / rad, w = z / rad, body = Math.max(0, 1 - k ** 2.6), y = h * body * (0.62 + 0.75 * vn(u * 2.3 + 7, w * 2.3 + 7, seed) + 0.3 * vn(u * 6 + 7, w * 6 + 7, seed + 1) - 0.25) + 0.022 * body ** 0.4 * (vn(u * 17 + 9, w * 17 + 9, seed + 2) - 0.5) - 0.01; P.push(x, y, z); if (j > 1 && j < rings - 1 && q() < 0.05 + 0.17 * k) pts.push([x, y, z]) }
  for (let j = 0; j < rings; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + n + 1; I.push(a, a + 1, b, b, a + 1, b + 1) }
  const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); o.setIndex(I); o.computeVertexNormals(); g.add(stage.mesh(metricUV(o), freshMix(stage))); stones(stage, pts, 0.016, seed, g); return g
}
/** Layout strings, form tubes, concrete, post bases */
function footings(stage: Stage, L: Look) {
  const m = stage.mats, concrete = m.surface('concrete', { k: [0.15, 0.08, 0, 0], color: '#e6e3dc' }), wet = freshMix(stage), pine = m.surface('pine')
  // batter boards: two stakes and a level board outside the work, so the lines can come off for digging and go back to the same nail
  const batter = (x: number, z: number, along: 'x' | 'z') => { const u = (d: number, y: number, o = 0): V3 => (along === 'x' ? [x + d, GROUND + y, z + o] : [x + o, GROUND + y, z + d]), k = Math.abs(Math.round(x * 3 + z)); return [...[-0.36, 0.36].map((d, i) => build.spf(u(d * 1.02, -0.06), u(d * 0.98 + 0.012 * (i - 0.5), 0.63 + 0.05 * i), k + i, { flat: along === 'x' })), build.spf(u(-0.48, 0.5 - 0.004, 0.039), u(0.47, 0.5 + 0.004, 0.039), k + 2, { t: 0.0195 })] }
  const y = GROUND + 0.548, [a, b] = [POSTS[0], POSTS[2]], zN = -10.05, zS = -5.35
  stage.add(sticks(stage, [batter(a, zN, 'x'), batter(b, zN, 'x'), batter(a, zS, 'x'), batter(b, zS, 'x'), batter(-0.15, BEAM_Z, 'z'), batter(7.75, BEAM_Z, 'z')].flat()), from(57, 63))
  const line = (p: V3, q: V3) => { const M = p.map((v, i) => (v + q[i]) / 2) as V3; M[1] -= 0.006; return tube([p, M, q], 0.0024, { radial: 5, seg: 8 }) }, twist = (p: V3) => tube([p, [p[0] + 0.012, p[1] + 0.012, p[2]], [p[0], p[1] - 0.02, p[2] + 0.012], [p[0] - 0.01, p[1] - 0.06, p[2] + 0.004]], 0.0022, { radial: 5, seg: 10 })
  const pull = (p: V3, q: V3, t: [number, number][]) => t.forEach(([f, u]) => stage.add(stage.mesh(merge([line(p, q), twist(p), twist(q)]), m.plain({ color: '#ff5a24', rough: 0.6, emissive: '#ff4a10', emissiveIntensity: 0.12 })), from(f, u)))
  pull([a, y, zN], [a, y, zS], [[58, 59], [61, 63]]); pull([b, y, zN], [b, y, zS], [[58, 59], [61, 63]]); pull([-0.15, y + 0.004, BEAM_Z], [7.75, y + 0.004, BEAM_Z], [[58, 59], [61, 63]])
  // paint marks where the holes go
  const cross = merge([0.5, -0.5].map((t) => box(0.42, 0.004, 0.028, { bevel: 0 }).rotateY(t * 1.57))); stage.field(cross, m.plain({ color: '#ff6a2a', rough: 0.9 }), FOOT.map(([x, z], i) => ({ p: [x, GROUND + Math.max(0.01, soilAt(x, z, 57)[0]) + 0.006, z] as V3, ...from(58, DUG[i]) })), {})
  // The piers stand a hand's width out of the ground until gravel and paving come up round them
  const RIM = GROUND + 0.115, TOP = GROUND + 0.102, plate = (i: number) => build.postBase(i < 3 ? 0.14 : 0.089)
  FOOT.forEach(([x, z, k], i) => {
    const pour = i < 2 ? 61 : 62, R = 0.153 * k
    // tube held plumb between two boards until the concrete has set
    lay(stage, build.formTube(stage, 0.1595 * k, 0.8, { seed: i + 2, rag: 0.003 }), [x, RIM - 0.8, z], i * 1.9, 61, 64)
    const ply = 0.1595 * k + 0.021, half = 0.36 + 0.2 * k; stage.add(sticks(stage, [-1, 1].flatMap((q) => [build.spf([x - half, GROUND + 0.046, z + q * (ply + 0.006)], [x + half, GROUND + 0.05, z + q * ply], i * 2 + (q > 0 ? 1 : 0), { u: 0.3 * i }), ...[-1, 1].map((e) => build.spf([x + e * (half - 0.09), GROUND - 0.1, z + q * (ply + 0.041)], [x + e * (half - 0.09) + 0.01, GROUND + 0.15 + 0.03 * ((i + e + 3) % 3), z + q * (ply + 0.041)], i + e + 4, { w: 0.05 }))])), from(61, 63))
    // struck off level with the rim, stones showing
    const q = rng(i + 41), flat = new THREE.RingGeometry(0.001, R, 56, 14).rotateX(-Math.PI / 2), fp = flat.attributes.position as THREE.BufferAttribute; for (let t = 0; t < fp.count; t++) fp.setY(t, 0.012 * (vn(fp.getX(t) * 22 + 30, fp.getZ(t) * 22 + 30, i) - 0.6) + 0.006 * (vn(fp.getX(t) * 70 + 30, fp.getZ(t) * 70 + 30, i + 9) - 0.5)); flat.computeVertexNormals()
    stage.add(stage.mesh(metricUV(flat), wet, [x, TOP, z]), from(pour, 63)); stones(stage, Array.from({ length: Math.round(26 * k * k) }, () => { const a = q() * 6.28, d = R * 0.95 * Math.sqrt(q()); return [x + Math.cos(a) * d, TOP - 0.0045, z + Math.sin(a) * d] as V3 }), 0.0075, i + 5, undefined, from(pour, 63))
    // slopped over the rim while pouring
    stage.add(build.spatter(stage, wet, (u, v) => (Math.hypot(u - x, v - z) < 0.1595 * k + 0.01 || Math.abs(Math.abs(v - z) - 0.1595 * k - 0.021) < 0.03 ? -99 : GROUND + Math.max(0.006, soilAt(u, v, 61)[0])), [[x + 0.1 * k, z - 0.24 * k, 0.26, 60], [x - 0.24 * k, z + 0.02 * k, 0.2, 40]], i + 3), from(pour, 63))
    // anchor bolt set into the wet concrete
    stage.add(stage.mesh(merge([at(cyl(0.008, 0.008, 0.12, 14), x, TOP + 0.02, z), at(cyl(0.0145, 0.0145, 0.012, 6), x, TOP + 0.03, z)]), L.zinc), from(62, 64))
    // set; the card is torn off down to the ground
    lay(stage, build.pier(stage, R, 0.5, i + 1), [x, TOP, z], i * 2.3, 63, 96); lay(stage, build.formTube(stage, 0.1595 * k, 0.4, { seed: i + 9, rag: 0.014 }), [x, GROUND - 0.366, z], i * 1.3, 64, 96); stage.add(stage.mesh(plate(i), L.zinc, [x, TOP + 0.001, z]), from(64, 96))
    stage.add(stage.mesh(out.disc(i < 3 ? 0.158 : 0.126, 0.05), concrete, [x, GROUND + 0.005, z]), from(96)); stage.add(stage.mesh(plate(i), L.zinc, [x, GROUND + 0.037, z]), from(96))
  })
}

// ---- structure ---------------------------------------------------------------------------------------

/** Six stringers, 11 in apart: composite treads bend on fewer */
const STRINGS = Array.from({ length: 6 }, (_, i) => lerp(STAIR.z[0] + 0.05, STAIR.z[1] - 0.05, i / 5))
/** Middle of the picture frame's divider board */
const MID = (X0 + X1) / 2
/** Centre lines of the joists: 12" apart under composite, 16" under pine, and always one under the ends of the boards */
function joists(L: Look): number[] {
  const line = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n)), side = [X0 + 0.045, X1 - 0.045]
  return [side[0], ...(L.border ? [...line(X0 + PITCH, MID - PITCH / 2, 10), ...line(MID + PITCH / 2, X1 - PITCH, 10)] : line(MID - 0.45 - 6 * 0.41, MID - 0.45 + 8 * 0.41, 14)), side[1]]
}
function frame(stage: Stage, L: Look) {
  const m = stage.mats, r = rng(3), xs = joists(L)
  const end = Z0 + 0.06, top = SOFFIT, ply = 0.038, pine = m.surface('pine'), y0 = GROUND + 0.045, post = (h: number, s = 0.14) => box(s, h, s, { bevel: 0.004, grain: 'y' }), own = L.id === 'cedar' || L.id === 'classic', wood = own ? L.post : L.pt, T: V3 = [0, Math.PI / 2, 0], half = (SOFFIT + FRAME) / 2
  // posts, plumbed and braced to stakes until the frame holds them
  POSTS.forEach((x, i) => {
    const a = i < 2 ? 64 : 65, y1 = GROUND + 0.13, h = top - JH - y1; if (own) stage.add(stage.mesh(post(h), wood, [x, y1 + h / 2, BEAM_Z]), from(a)); else stage.add(build.lumber(stage, [{ l: h, w: 0.14, t: 0.14, p: [x, y1 + h / 2, BEAM_Z], r: [0, 0, Math.PI / 2], k: [4, 1, 3][i], u: [0.2, 1.3, 0.7][i] }]), from(a))
    // (its foot shows once stone and gravel are up)
    stage.add(stage.mesh(post(y1 - y0), wood, [x, (y1 + y0) / 2, BEAM_Z]), from(96))
    const s = i === 1 ? 1 : i ? -1 : 1, stake = (p: V3, k: number) => build.spf([p[0], p[1] - 0.22, p[2]], [p[0] + 0.012 * (k - 1), p[1] + 0.24 + 0.03 * k, p[2] + 0.008], i + k + 3, { w: 0.062 }), f1: V3 = [x + s * 1.25, GROUND + 0.1, BEAM_Z - 0.09], f2: V3 = [x + 0.09, GROUND + 0.1, BEAM_Z - 1.2]
    stage.add(sticks(stage, [build.spf([x - s * 0.05, GROUND + 1.55, BEAM_Z - 0.09], f1, i * 2, { u: 0.5 }), build.spf([x + 0.09, GROUND + 1.62, BEAM_Z + 0.04], f2, i * 2 + 1, { u: 0.9 }), stake([f1[0] - s * 0.07, f1[1], f1[2] - 0.038], 0), stake([f2[0] + 0.038, f2[1], f2[2] + 0.08], 1)]), from(a, 77))
    stage.add(heads(stage, [[x + s * 0.02, GROUND + 1.49, BEAM_Z - 0.1091, 0, -1], [x - s * 0.025, GROUND + 1.545, BEAM_Z - 0.1091, 0, -1], [x + 0.1091, GROUND + 1.575, BEAM_Z + 0.005, 1, 0], [x + 0.1091, GROUND + 1.55, BEAM_Z - 0.035, 1, 0]].map(([p, q, r_, u, w]) => ({ p: [p, q, r_] as V3, d: [u, 0, w] as V3 }))), from(a, 77))
  })
  // ledger, triple beam, joists with hangers, blocking, rim
  const cut = MID + 0.62, runs = (x0: number, x1: number, y: number, z: number, k: number, j = cut): build.Timber[] => [[x0, j - 0.001], [j + 0.001, x1]].map(([a, b], i) => ({ l: b - a, p: [(a + b) / 2, y, z], k: k + i * 2, u: 0.3 + 0.7 * i })), xy = (l: [number, number][], z: number) => l.map(([x, y]) => ({ p: [x, y, z] as V3, d: [0, 0, -1] as V3 }))
  stage.add(build.lumber(stage, runs(X0 + 0.02, X1 - 0.02, half, Z1 - ply / 2 - 0.02, 4)), from(60))
  // where every joist goes, squared down the ledger in pencil with a cross on the side it takes
  stage.add(build.strokes(stage, xs.slice(1, -1).flatMap((x): [number, number, number, number, number][] => [[x + 0.02, SOFFIT + 0.012, x + 0.0205, FRAME - 0.006, Z1 - 0.058], [x - 0.012, SOFFIT + 0.13, x + 0.012, SOFFIT + 0.166, Z1 - 0.058], [x - 0.013, SOFFIT + 0.165, x + 0.013, SOFFIT + 0.132, Z1 - 0.058]]), -1), from(60))
  // held up on two props while the screws go in
  stage.add(sticks(stage, [1.7, 6.2].flatMap((x, i) => [build.spf([x, GROUND + 0.02, -5.55], [x + 0.03, SOFFIT - 0.04, Z1 - 0.075], i + 1), build.spf([x - 0.3, SOFFIT - 0.0195, Z1 - 0.066], [x + 0.31, SOFFIT - 0.0195, Z1 - 0.066], i + 4, { flat: true })])), from(60, 62))
  const gaps = xs.slice(1).map((x, i) => [(x + xs[i]) / 2, x - xs[i] - ply] as const), wide = gaps.filter((q) => q[1] > 0.12)
  // structural screws, high and low by turns, clear of every hanger
  stage.field(build.lagHead(), m.plain({ color: '#8d8468', rough: 0.5, metal: 0.6 }), wide.flatMap(([x], i) => [[x - 0.03, 0.055 + 0.11 * (i % 2)], [x + 0.05, 0.165 - 0.11 * (i % 2)]]).map(([x, y]) => ({ p: [x, SOFFIT + y, Z1 - ply - 0.0196] as V3, r: [0, Math.PI, x * 9] as V3 })), from(61))
  // (lengths meet over the middle post) three plies nailed together in two rows
  for (const k of [0, 1, 2]) stage.add(build.lumber(stage, runs(X0 + 0.08, X1 - 0.08, top - JH / 2, BEAM_Z - 0.038 + k * ply, [0, 3, 1][k], POSTS[1] + 0.012)), from(k ? 67 : 66))
  stage.add(heads(stage, [-1, 1].flatMap((f) => Array.from({ length: 30 }, (_, i) => [0.045, JH - 0.045].map((h, j) => ({ p: [X0 + 0.16 + i * 0.2032 + 0.1 * j + 0.012 * r(), top - JH + h + 0.012 * (r() - 0.5), BEAM_Z + f * 0.0571] as V3, d: [0, 0, f] as V3 }))).flat().filter((q) => q.p[0] < X1 - 0.1 && POSTS.every((x) => Math.abs(q.p[0] - x) > 0.11)))), from(67))
  // steel caps tie the beam to the posts
  stage.field(build.postCap(), L.zinc, POSTS.map((x) => ({ p: [x, top - JH, BEAM_Z] as V3 })), from(67, L.wrap ? 95 : undefined))
  // knee braces from the posts to the beam keep the whole of it from racking; they stay, and are cased in with the posts
  { const leg = 0.61, w = 0.126, o = 0.07, knee = (x: number, q: number, y: number, f = 0, d = leg): [number, number][] => { const l: [number, number][] = [[x + q * o, y - d + f], [x + q * o, y - d + w - f], [x + q * (d - w + o + f), y], [x + q * (d + o - f), y]]; return q > 0 ? l : l.reverse() }, at_ = (POSTS.flatMap((x, i) => (i === 1 ? [-1, 1] : [i ? -1 : 1]).map((q) => [x, q])) as [number, number][]), y = top - JH - 0.0005
    const g = at_.map(([x, q], i) => build.sawn(knee(x, q, y), 0.089, i + 1, (q * Math.PI) / 4, 0.4 * i).translate(0, 0, BEAM_Z)); stage.add(own ? stage.mesh(merge(at_.map(([x, q]) => at(extrude(knee(x, q, y), 0.089), 0, 0, BEAM_Z))), wood) : build.carved(stage, g), from(76))
    stage.add(heads(stage, at_.flatMap(([x, q]) => [[0.1, -0.54], [0.12, -0.5], [0.5, -0.05], [0.54, -0.03]].map(([u, v]) => ({ p: [x + q * (u + 0.02), y + v, BEAM_Z - 0.0447] as V3, d: [0, 0, -1] as V3 })))), from(76))
    if (L.wrap) stage.add(stage.mesh(merge(at_.map(([x, q]) => at(extrude(knee(x, q, SOFFIT - JH - 0.038, -0.019, leg - 0.02), 0.124, { bevel: 0.003 }), 0, 0, BEAM_Z))), L.fascia === L.white ? L.white : L.black), from(97)) }
  const nJ = xs.length, jp = (i: number) => (i === 0 || i === nJ - 1 ? 69 : 69 + Math.floor((i / nJ) * 5.99)), jw = (i: number) => from(jp(i)), deep = Z1 - 0.06 - end
  for (let n = 69; n < 75; n++) { const l = xs.map((x, i) => ({ x, i })).filter(({ i }) => jp(i) === n); if (!l.length) continue
    stage.add(build.lumber(stage, l.map(({ x, i }) => ({ l: deep, p: [x, half, (end + Z1 - 0.06) / 2], r: T, k: (i * 5 + 2) % 6, u: (i * 1.37) % 3.6, tone: ['#ffffff', '#efe8d8', '#f8f3e8', '#e3dcc9'][(i * 7) % 4], bow: 0.004 * Math.abs(Math.sin(i * 3)), crook: 0.003 * Math.sin(i * 5) }))), from(n))
    // the treater's tag is still stapled to the end of some; the rim will hide them. Each one is tied down to the beam.
    const tags = l.filter(({ i }) => i % 3 !== 1); if (tags.length) stage.add(build.endTags(stage, tags.map(({ x, i }) => ({ p: [x + 0.002, half + 0.05 * Math.sin(i * 2), end - 0.0005], r: [0, Math.PI, Math.PI / 2 + 0.1 * Math.sin(i * 7)], k: i }))), from(n, 76)) }
  for (const q of [1, -1] as const) stage.field(build.windTie(q, -1), L.zinc, xs.map((x, i) => ({ x, i })).filter(({ i }) => (i === 0 ? 1 : i === nJ - 1 ? -1 : i % 2 ? 1 : -1) === q).map(({ x, i }) => ({ p: [x, SOFFIT, BEAM_Z - 0.057] as V3, ...jw(i) })))
  // four tension ties run through the ledger into the house
  stage.add(stage.mesh(merge([[2, 1], [5, 1], [nJ - 6, -1], [nJ - 3, -1]].map(([i, q]) => at(build.tensionTie(q as 1 | -1), xs[i] + q * ply / 2, SOFFIT + 0.05, Z1 - 0.058))), L.zinc), from(75))
  // the layout is marked on the ledger first and every hanger nailed up before a joist is lifted
  stage.field(build.joistHanger(), L.zinc, xs.slice(1, -1).map((x) => ({ p: [x, SOFFIT + 0.094, Z1 - 0.086] as V3 })), from(68))
  // blocking between the joists; where two stand close under a seam, short blocks tie them into a ladder
  const block = (n: number) => stage.add(build.lumber(stage, gaps.flatMap(([x, w], i): build.Timber[] => w > 0.12 ? (75 + Math.floor((i / gaps.length) * 1.99) === n ? [{ l: w - 0.001, p: [x, half - 0.0015 + 0.002 * Math.sin(i * 3), -6.85 + (i % 2 ? 0.02 : -0.02)], k: i % 6, u: (i * 0.83) % 3, tone: i % 3 ? '#ffffff' : '#ece5d4' }] : []) : n === 75 ? Array.from({ length: 10 }, (_, k): build.Timber => ({ l: w, w: JH - 0.004, p: [x, half - 0.001, end + 0.35 + k * 0.4064], k: (k + i) % 6, u: k * 0.31 })) : [])), from(n)); block(75); block(76)
  stage.add(build.lumber(stage, runs(X0 + 0.026, X1 - 0.026, half, end - ply / 2, 1, MID).map((q, i) => ({ ...q, u: [0.15, 0.9][i] }))), from(76))
  stage.add(heads(stage, xs.flatMap((x, i) => xy([0.035, 0.115, 0.2].map((h, j): [number, number] => [x + 0.007 * Math.sin(i * 3 + j * 2), SOFFIT + h + 0.006 * Math.sin(i * 5 + j)]), end - ply))), from(76, 94))
  // butyl tape keeps water out of every screw hole; the boards hide it
  const tape = m.plain({ color: '#141517', rough: 0.5 }); stage.field(box(0.046, 0.0014, deep, { bevel: 0 }), tape, xs.map((x, i) => ({ p: [x, FRAME + 0.0004, (end + Z1 - 0.06) / 2] as V3, ...from(77 + Math.floor((i / nJ) * 1.99), 94) })), {})
  // The stringers start one step down, so most of their top end is below the frame: a header under the rim carries them, packed out flush, with a sloped steel hanger on each
  {
    const [a, b] = STAIR.z, y0_ = Y - 0.4, slope = Math.atan(STAIR.rise / STAIR.run), foot = Y - (STAIR.rise + 0.0254 + 0.13 * Math.hypot(1, STAIR.rise / STAIR.run))
    const zz = (x: number, y: number, y1: number, t: number, k: number): build.Timber => ({ l: b - a, w: y1 - y, t, p: [x, (y + y1) / 2, (a + b) / 2], r: T, k }); stage.add(build.lumber(stage, [zz(X0 + 0.0135, SOFFIT - 0.045, Y - STAIR.rise - 0.0254, 0.024, 0)]), from(79, 95)); stage.add(build.lumber(stage, [zz(X0 + 0.0135, y0_, SOFFIT - 0.0452, 0.024, 2), zz(X0 + 0.045, y0_, SOFFIT - 0.0005, 0.038, 5), ...[-8.48, -7.64].map((z, i): build.Timber => ({ l: FRAME - 0.02 - y0_, w: 0.14, t: 0.037, p: [X0 + 0.083, (FRAME - 0.02 + y0_) / 2, z], r: [Math.PI / 2, 0, Math.PI / 2], k: i + 2 }))]), from(79, 96))
    stage.field(build.stringerHanger(slope), L.zinc, STRINGS.map((z) => ({ p: [X0 + 0.0002, foot, z] as V3 })), from(79, 96))
  }
  // stair supports
  // two short posts with a 2x8 bolted across them, on which all six stringers rest half way
  if (L.id !== 'classic') { const h = 1.08, zs = [STAIR.z[0] + 0.12, STAIR.z[1] - 0.12], y1 = GROUND + 0.13; for (const [i, z] of zs.entries()) stage.add(own ? stage.mesh(post(y0 + h - y1, 0.089), wood, [-1.3, (y1 + y0 + h) / 2, z]) : build.lumber(stage, [{ l: y0 + h - y1, w: 0.089, t: 0.089, p: [-1.3, (y1 + y0 + h) / 2, z], r: [0, 0, Math.PI / 2], k: i + 2 }]), from(78)); stage.add(stage.mesh(merge(zs.map((z) => at(post(y1 - y0, 0.089), -1.3, (y1 + y0) / 2, z))), wood), from(96))
    const yb = -1.6965; stage.add(build.lumber(stage, [{ l: STAIR.z[1] - STAIR.z[0] - 0.05, w: 0.184, p: [-1.3640, yb - 0.092, (STAIR.z[0] + STAIR.z[1]) / 2], r: T, k: 4 }]), from(78)); stage.add(stage.mesh(merge(zs.flatMap((z) => [-0.03, 0.03].flatMap((v) => [at(cyl(0.017, 0.017, 0.003, 20, 'x'), -1.3845, yb - 0.092 + v, z + v * 0.6), at(cyl(0.0095, 0.0095, 0.012, 6, 'x'), -1.391, yb - 0.092 + v, z + v * 0.6)]))), L.zinc), from(78, 97))
    if (L.wrap) stage.add(stage.mesh(slab([-1.405, yb - 0.205, STAIR.z[0] + 0.015], [-1.3835, yb - 0.02, STAIR.z[1] - 0.015]), L.fascia === L.white ? L.white : L.black), from(97)) }
}

// ---- boards, border, fascia, stairs ------------------------------------------------------------------

/** Rows of boards: how many, where each one lies, and in which picture it is laid. They start at the house. */
function rowsOf(L: Look) {
  const b = L.border ? PITCH : 0, rows = Math.floor((Z1 - 0.012 - (Z0 + b)) / PITCH + 0.02), step = (Z1 - 0.012 - Z0 - b) / rows, lap = (i: number) => 80 + Math.floor((i / rows) * 9.99)
  /** Outer edge of what is laid by picture n */
  const front = (n: number) => { let k = 0; while (k < rows && lap(k) <= n) k++; return Z1 - 0.012 - k * step }
  return { b, rows, lap, front, z: (i: number) => Z1 - 0.012 - (i + 0.5) * step }
}
function surface(stage: Stage, L: Look) {
  const r = rng(19), W = PITCH - 0.0048, framed = !!L.border, mid = MID, cy = Y - BT / 2, tone = ['#ffffff', '#efe6dd', '#ddd3ca', '#f8f0e6', '#cdc3bb'], { b, rows, lap, z } = rowsOf(L)
  const cols: [number, number][] = framed ? [[X0 + b, mid - PITCH / 2], [mid + PITCH / 2, X1 - b]] : [[X0, mid - 0.45], [mid - 0.45, X1]], len = cols[0][1] - cols[0][0] - 0.0048, items: FieldItem[] = [], wild: FieldItem[] = [], q = rng(29)
  for (let i = 0; i < rows; i++) cols.forEach(([a, c], k) => { const jog = framed ? 0 : (i % 3) * 0.41, x0 = k ? a + jog : a, x1 = k ? c : c + jog; const color = tone[Math.floor(r() * 5)], over = b + 0.03 + 0.15 * q(), l = x1 - x0 - 0.0048; items.push({ p: [(x0 + x1) / 2, cy, z(i)], s: [l / len, 1, 1], ...from(framed ? 91 : lap(i)), color }); if (framed) wild.push({ p: [(x0 + x1 + (k ? over : -over)) / 2, cy, z(i)], s: [(l + over) / len, 1, 1], ...from(lap(i), 91), color }) })
  // rows start at the house. Outer ends run wild, are marked with a chalk line and sawn off together.
  const plank = build.deckBoard(len, BT, W); stage.field(plank, L.board, items, { uvJitter: [3.6, 0.6] }); if (wild.length) stage.field(plank, L.board, wild, { uvJitter: [3.6, 0.6] })
  if (framed) stage.add(stage.mesh(merge([X0 + b, X1 - b].map((x) => at(box(0.004, 0.0006, Z1 - Z0 - 0.05, { bevel: 0 }), x, Y + 0.0004, (Z0 + Z1) / 2))), stage.mats.plain({ color: '#2f5fb0', rough: 0.95 })), from(90, 91))
  // saw dust, clay off boots and prints gather on what is laid until it is all swept before the furniture comes
  if (framed) { const q = rng(61), all = Array.from({ length: rows }, (_, i) => i), at_: Win = [mid - PITCH / 2, mid + PITCH / 2], seams: Win[] = [[at_[0] - 0.003, at_[0] + 0.003], [at_[1] - 0.003, at_[1] + 0.003]]
    for (let n = 80; n < 90; n += 2) { const l = all.filter((i) => lap(i) >= n && lap(i) < n + 2); if (!l.length) continue; const z0 = z(l[l.length - 1]) - W / 2, z1 = z(l[0]) + W / 2, soles = Array.from({ length: 9 }, (_, i): V3 => [lerp(X0 + 0.5, X1 - 0.5, q()), lerp(z0 + 0.12, z1 - 0.12, q()), (i % 2 ? 0 : Math.PI) + (q() - 0.5) * 1.6]); build.deckDust(stage, [X0 + b + 0.004, z0, X1 - b - 0.004, z1], Y + 0.0006, F(Math.min(91, n + 2)), F(104), { rows: l.map(z), w: W, seams, across: at_, soles, k: 0.52, seed: n, cuts: [[lerp(1.4, 6.2, q()), lerp(z0, z1, q()), 0.5, 0.3]] }) }
    for (const s of [0, 1]) build.deckDust(stage, s ? [X1 - b - 0.62, Z0 + b, X1 - b - 0.002, Z1 - 0.02] : [X0 + b + 0.002, Z0 + b, X0 + b + 0.62, Z1 - 0.02], Y + 0.0011, F(91), F(104), { rows: all.map(z), w: W, k: 0, seed: 7 + s, lines: [[s ? X1 - b - 0.03 : X0 + b + 0.03, 0.2, 0.85], [s ? X1 - b - 0.1 : X0 + b + 0.1, 0.5, 0.3]] }) }
  // clips in the open groove of the last row, one on every joist
  const clips: FieldItem[] = []; const seat = joists(L).slice(1, -1).map((x) => x + (framed ? (Math.abs(x - mid) < PITCH ? Math.sign(x - mid) : Math.abs(x - X0 - b) < 0.01 ? 1 : Math.abs(x - X1 + b) < 0.01 ? -1 : 0) * 0.019 : 0)); for (let i = 0; i < rows - 1; i++) if (lap(i + 1) > lap(i)) for (const x of seat) clips.push({ p: [x, FRAME + 0.011, z(i) - W / 2 - 0.004], ...from(lap(i), lap(i) + 1) })
  stage.field(merge([box(0.034, 0.003, 0.02, { bevel: 0.0008 }), at(box(0.034, 0.012, 0.004, { bevel: 0.0008 }), 0, -0.005, 0.002), at(cyl(0.004, 0.004, 0.003, 10), 0, 0.003, -0.002)]), stage.mats.plain({ color: '#1c1d1f', rough: 0.45 }), clips)
  if (L.border) {
    const B = (g: THREE.BufferGeometry, n: number) => stage.add(stage.mesh(g, L.border!), from(n)), o = { bevel: 0.0035 }, y: Win = [Y - BT, Y], g = 0.0024
    B(slab([mid - PITCH / 2 + g, y[0], Z0 + b + g], [mid + PITCH / 2 - g, y[1], Z1 - 0.012], { ...o, grain: 'z' }), 80)
    for (const [i, [a, c]] of [[X0, X0 + b], [X1 - b, X1]].entries()) B(mitred(c - a - g, Z1 - 0.012 - Z0, i === 0).translate((a + c) / 2, cy, 0), 91 + i)
    B(mitredFront(X1 - X0, b - g).translate(0, cy, 0), 93)
  }
  // fascia hides the rim
  const face = (g: THREE.BufferGeometry, n: number) => stage.add(stage.mesh(g, L.fascia), from(n)), fy: Win = [SOFFIT - 0.045, FRAME - 0.001], t = 0.019
  face(slab([X0 + 0.006, fy[0], Z0 + 0.003], [X1 - 0.006, fy[1], Z0 + 0.003 + t]), 94); face(slab([X1 - 0.006 - t, fy[0], Z0 + 0.02], [X1 - 0.006, fy[1], Z1 - 0.026], { grain: 'z' }), 95); face(slab([X0 + 0.006, fy[0], Z0 + 0.02], [X0 + 0.006 + t, fy[1], Z1 - 0.026], { grain: 'z' }), 95)
  out.stairs(stage, { x: X0, y: Y, z: STAIR.z, n: STAIR.n, rise: STAIR.rise, run: STAIR.run, tread: L.board, riser: L.riser, skirt: L.fascia, frame: L.pt, led: L.kit.step ? L.lights.step : undefined, strings: build.carved(stage, STRINGS.map((z, i) => build.sawn(out.stringer(STAIR.n, STAIR.rise, STAIR.run, 0.13).map(([u, v]): [number, number] => [-u, v]).reverse(), 0.038, i + 1, Math.atan(STAIR.rise / STAIR.run), 0.25 * i).translate(X0, Y, z))), t: [[F(79), F(79)], [F(90), F(96)], [F(96), F(96)]] })
}
/** Side board of the picture frame, mitred at the outer end. Centred on x, world z. */
function mitred(w: number, len: number, west: boolean) { const h = w / 2, s = west ? 1 : -1, g = extrude([[-h, -Z1 + 0.012], [h, -Z1 + 0.012], [h, -Z0 - (s > 0 ? w : 0)], [-h, -Z0 - (s > 0 ? 0 : w)]], BT, { bevel: 0.003 }); void len; g.rotateX(-Math.PI / 2); return metricUV(g, 'z') }
function mitredFront(w: number, d: number) { const g = extrude([[X0, -Z0], [X0 + d, -Z0 - d], [X0 + w - d, -Z0 - d], [X0 + w, -Z0]], BT, { bevel: 0.003 }); g.rotateX(-Math.PI / 2); return metricUV(g, 'x', [0.7, 0.21]) }

// ---- railings ----------------------------------------------------------------------------------------

function rails(stage: Stage, L: Look) {
  const e = 0.062, xs = [X0 + e, X0 + e + (X1 - X0 - 2 * e) / 3, X1 - e - (X1 - X0 - 2 * e) / 3, X1 - e], zn = Z0 + e, zh = Z1 - 0.075, sz = STAIR.z[1] + 0.02, zm = (zn + zh) / 2, pw = (i: number): Win => stagger(i, 12, F(97), F(100), 0.1), capIn: Win = [F(105), F(105)]
  const posts: out.RailPost[] = [...xs.map((x): V3 => [x, Y, zn]), [X1 - e, Y, zm] as V3, [X1 - e, Y, zh] as V3, [X0 + e, Y, zh] as V3, [X0 + e, Y, (zh + sz) / 2] as V3, [X0 + e, Y, sz] as V3].map((p, i) => ({ p, in: pw(i), capIn }))
  const w = (i: number, a = 0.789, b = 0.809): Win => stagger(i, 11, a, b, 0.2), f = (i: number): Win => stagger(i, 11, 0.797, 0.838, 0.35), P = posts.map((q) => q.p), run = (a: V3, b: V3, i: number, lift = 0): out.RailRun => ({ a, b, in: w(i), infillIn: f(i), lift })
  const runs = [run(P[0], P[1], 0), run(P[1], P[2], 1), run(P[2], P[3], 2), run(P[3], P[4], 3), run(P[4], P[5], 4), run(P[6], P[7], 5), run(P[7], P[8], 6)]
  // stair rails: newels stand on treads, rails follow the slope
  const { n, run: rn, rise } = STAIR, foot = (i: number, z: number): V3 => [X0 - (i - 0.5) * rn, Y - i * rise, z], rowsZ: Win = [STAIR.z[0] + 0.05, STAIR.z[1] - 0.06]
  rowsZ.forEach((z, k) => {
    const mids = [7, n - 1].map((i) => foot(i, z)), top: V3 = [X0 + e, Y, z], start: V3 = [top[0], Y + 0.12, z]; mids.forEach((p, i) => posts.push({ p, in: pw(9 + i + k), h: i ? undefined : 1.12, capIn }))
    // the slope line runs along the nosings, a little above the newel feet
    const line = (p: V3): V3 => [p[0], Y - ((X0 - p[0]) / rn) * rise + 0.02, z]
    runs.push(run([start[0], line(start)[1], z], line(mids[0]), 7 + k * 2), run(line(mids[0]), line(mids[1]), 8 + k * 2))
    if (k) return
  })
  out.railing(stage, L.rail, posts, runs)
  // steel mounts are bolted down first, sleeves slide over them; the cable for the cap lights hangs out until the caps go on
  if (L.rail.kind === 'vinyl' || L.rail.kind === 'cable') stage.field(merge([at(box(0.1, 0.01, 0.1, { bevel: 0.002 }), 0, 0.005, 0), at(box(0.048, 0.9, 0.048, { bevel: 0.003, grain: 'y' }), 0, 0.45, 0), ...[-1, 1].flatMap((a) => [-1, 1].map((b) => at(cyl(0.007, 0.007, 0.008, 6), a * 0.038, 0.014, b * 0.038)))]), stage.mats.surface('galvanized'), posts.map((q) => ({ p: q.p, ...from(96, 102) })))
  if (L.rail.lamp) stage.field(tube([[0, 0.9, 0], [0.01, 1.05, 0], [0.045, 1.1, 0.02], [0.09, 1.04, 0.035], [0.075, 0.97, 0.03]], 0.0032, { radial: 6, seg: 16 }), L.dark, posts.map((q, i) => ({ p: [q.p[0], q.p[1] + (q.h ? q.h - 1.02 : 0), q.p[2]] as V3, r: [0, i * 2.2, 0] as V3, ...from(100, 105) })))
}

// ---- under the deck ------------------------------------------------------------------------------------

function below(stage: Stage, L: Look) {
  const r = rng(23), door = { x: [3.4, 5.8] as Win, z: -5.95 }, trim = L.wrap ? L.fascia === L.white ? L.white : L.black : null
  if (trim) {
    const yb = SOFFIT - JH, g = [slab([X0 + 0.06, yb - 0.02, BEAM_Z - 0.08], [X1 - 0.06, SOFFIT, BEAM_Z - 0.061]), slab([X0 + 0.06, yb - 0.02, BEAM_Z + 0.061], [X1 - 0.06, SOFFIT, BEAM_Z + 0.08]), slab([X0 + 0.06, yb - 0.039, BEAM_Z - 0.08], [X1 - 0.06, yb - 0.02, BEAM_Z + 0.08])]
    stage.add(stage.mesh(merge(g), trim), from(97))
    POSTS.forEach((x, i) => { const a = GROUND + 0.02, b = yb - 0.039, c = [at(box(0.19, b - a, 0.19, { bevel: 0.004 }), 0, (a + b) / 2, 0), at(box(0.235, 0.17, 0.235, { bevel: 0.006 }), 0, a + 0.085, 0), at(box(0.215, 0.022, 0.215, { bevel: 0.006 }), 0, a + 0.18, 0), at(box(0.22, 0.09, 0.22, { bevel: 0.006 }), 0, b - 0.045, 0), at(box(0.205, 0.02, 0.205, { bevel: 0.005 }), 0, b - 0.11, 0)]; stage.add(stage.mesh(merge(c), trim, [x, 0, BEAM_Z]), from(95 + i)) })
    for (const z of [STAIR.z[0] + 0.12, STAIR.z[1] - 0.12]) stage.add(stage.mesh(at(box(0.12, 0.92, 0.12, { bevel: 0.004 }), 0, 0.46, 0), trim, [-1.3, GROUND + 0.01, z]), from(97))
    // boarded soffit keeps the patio dry
    const n = 38, w = (X1 - X0 - 0.06) / n; stage.field(box(w - 0.003, 0.012, 1, { bevel: 0.0025, grain: 'z' }), trim === L.black ? L.patio.wood : L.white, [[Z0 + 0.03, BEAM_Z - 0.08], [BEAM_Z + 0.08, Z1 - 0.03]].flatMap(([a, b], k) => Array.from({ length: n }, (_, i) => ({ p: [X0 + 0.03 + (i + 0.5) * w, SOFFIT - 0.008, (a + b) / 2] as V3, s: [1, 1, b - a] as V3, in: stagger(i + k * 6, n + 6, 0.776, 0.798, 0.05) }))))
    stage.field(out.disc(0.045, 0.008, 24), L.lights.step, [1.6, 3.0, 4.6, 6.0].flatMap((x) => [-7.6, -5.9].map((z) => ({ p: [x, SOFFIT - 0.02, z] as V3 }))), { in: [0.86, 0.865], castShadow: false })
  }
  // bluestone on a gravel bed, stepping round the basement door landing
  const gravel = (a: V3, b: V3) => slab(a, b, { bevel: 0.004 }), top = GROUND + 0.012; stage.add(stage.mesh(merge([gravel([X0 - 0.12, GROUND - 0.1, Z0 - 0.12], [X1 + 0.08, top, door.z]), gravel([X0 - 0.12, GROUND - 0.1, door.z], [door.x[0], top, Z1 - 0.03]), gravel([door.x[1], GROUND - 0.1, door.z], [X1 + 0.08, top, Z1 - 0.03])]), L.gravel), from(96))
  if (L.kit.pergola) lower(stage, L)
  const pr = rng(77), slabG = extrude(Array.from({ length: 8 }, (_, i): [number, number] => { const a = (i / 8) * 6.2832 + pr() * 0.3, d = 0.27 + pr() * 0.05; return [Math.cos(a) * d, Math.sin(a) * d * 0.8] }), 0.05, { bevel: 0.009 }); slabG.rotateX(-Math.PI / 2)
  stage.field(metricUV(slabG), L.stone, PATH.map(([a, b], i) => ({ p: [a, GROUND - 0.002, b] as V3, r: [0, i * 2.1, 0] as V3, s: 0.92 + pr() * 0.2, color: ['#ffffff', '#e3e4e2', '#efe6da'][i % 3], in: stagger(i, PATH.length, 0.796, 0.822, 0.1) })), { uvJitter: [1.8, 1.8] })
  // landing slabs at the foot of the stairs: set first, the stringers stand on them
  const fx = X0 - (STAIR.n - 1) * STAIR.run; stage.field(box(0.7, 0.07, 0.86, { bevel: 0.008 }), L.stone, [0, 1].flatMap((i) => [0, 1].map((j) => ({ p: [fx - 0.33 - i * 0.71, GROUND - 0.004, -8.73 + j * 0.87] as V3, color: ['#ffffff', '#e3e4e2', '#d3d6d6', '#efe6da'][i + j * 2] }))), { ...from(78), uvJitter: [1.8, 1.8] })
  if (!L.kit.lounge) return
  const pave: FieldItem[] = [], tint = ['#ffffff', '#e3e4e2', '#d3d6d6', '#efe6da', '#cfd4d8']
  for (let k = 0, z = -8.98; z < Z1 - 0.1; k++) { const d = [0.61, 0.46, 0.61, 0.46, 0.89 - 0.0][k] ?? 0.53, near = z + 0.05 > door.z; for (let x = X0 + 0.12 - (k % 2) * 0.2; x < X1 - 0.1;) { let w = 0.46 + Math.floor(r() * 4) * 0.153; const a = Math.max(x, X0 + 0.06); if (near && a < door.x[0] && a + w > door.x[0]) w = door.x[0] - a; if (near && a >= door.x[0] - 0.01 && a < door.x[1]) { x = door.x[1]; continue } const e = Math.min(a + w, X1 - 0.02), dd = Math.min(d, Z1 - 0.06 - z); if (e - a > 0.12) pave.push({ p: [(a + e) / 2, top + 0.008 + r() * 0.003, z + dd / 2], s: [(e - a - 0.012) / 0.6, 1, (dd - 0.012) / 0.6], in: stagger(k * 6 + Math.round(x), 48, 0.772, 0.812, 0.1), color: tint[Math.floor(r() * 5)] }); x = a + w } z += d }
  stage.field(box(0.6, 0.05, 0.6, { bevel: 0.006 }), L.stone, pave, { uvJitter: [1.8, 1.8] })
}
/** Second level: a low platform in the sun beyond the patio, around a stone fire pit */
function lower(stage: Stage, L: Look) {
  const { x0, x1, z0, z1, y } = LOW, r = rng(41), b = PITCH, W = PITCH - 0.0048, n = Math.floor((z1 - z0 - 2 * b) / PITCH), step = (z1 - z0 - 2 * b) / n, len = (x1 - x0 - 2 * b) / 2, border = L.border ?? L.board, by = y - BT / 2, soon = during(stage, { in: [0.775, 0.8] })
  soon.field(box(len - 0.005, BT, W, { bevel: 0.0035 }), L.board, Array.from({ length: n * 2 }, (_, i) => ({ p: [x0 + b + len * ((i % 2) + 0.5), by, z0 + b + ((i >> 1) + 0.5) * step] as V3, in: stagger(i, n * 2, 0.778, 0.806, 0.2), color: ['#ffffff', '#f1ebe6', '#e6dfd9', '#faf6f2'][Math.floor(r() * 4)] })), { uvJitter: [3.6, 0.6] })
  soon.add(stage.mesh(merge([slab([x0, y - BT, z0], [x1, y, z0 + b - 0.004], { bevel: 0.0035 }), slab([x0, y - BT, z1 - b + 0.004], [x1, y, z1], { bevel: 0.0035 }), slab([x0, y - BT, z0 + b], [x0 + b - 0.004, y, z1 - b], { bevel: 0.0035, grain: 'z' }), slab([x1 - b + 0.004, y - BT, z0 + b], [x1, y, z1 - b], { bevel: 0.0035, grain: 'z' })]), border))
  soon.add(stage.mesh(merge([slab([x0 + 0.02, GROUND - 0.1, z0 + 0.02], [x1 - 0.02, y - BT, z0 + 0.04]), slab([x0 + 0.02, GROUND - 0.1, z1 - 0.04], [x1 - 0.02, y - BT, z1 - 0.02]), slab([x0 + 0.02, GROUND - 0.1, z0 + 0.03], [x0 + 0.04, y - BT, z1 - 0.03], { grain: 'z' }), slab([x1 - 0.04, GROUND - 0.1, z0 + 0.03], [x1 - 0.02, y - BT, z1 - 0.03], { grain: 'z' })]), L.fascia))
  const c = FIRE; put(stage, out.stonePit(stage, { stone: stage.mats.surface('fieldstone'), cap: L.stone, dark: L.dark, rock: stage.mats.plain({ color: '#4a4540', rough: 0.9 }), fire: L.lights.fire }), c, 0.2, { in: [0.845, 0.86] })
  for (const [i, a] of [2.65, 3.75, 5.75, 0.35].entries()) put(stage, out.adirondack(L.patio.wood).group(stage), [c[0] + Math.sin(a) * 1.32, y, c[2] + Math.cos(a) * 1.18], a + Math.PI, { in: [0.852 + i * 0.004, 0.872 + i * 0.004] })
}

// ---- furniture, planting, lights -----------------------------------------------------------------------

function furnish(stage: Stage, L: Look, density: number) {
  const m = stage.mats, { patio: P, lights } = L, t = (n: number) => from(n)
  const china = m.plain({ color: '#f3f0e8', rough: 0.22 })
  if (L.kit.lounge) lounge(stage, L, t)
  else {
    // the simple version: two chairs and a crate to share
    for (const [x, q] of [[1.75, 0.3], [3.05, -0.25]]) put(stage, out.adirondack(m.plain({ color: '#e9e7e0', rough: 0.5 })).group(stage), [x, Y, -6.3], Math.PI + q, t(107))
    put(stage, out.patioTable(P, 0.5, 0.5, 0.42).group(stage), [2.4, Y, -6.55], 0.1, t(108))
  }
  // dining under the umbrella
  const tb = new Parts(), C: [number, number, number][] = [[4.82, -8.5, 0.06], [5.62, -8.48, -0.05], [4.85, -6.93, Math.PI + 0.07], [5.65, -6.9, Math.PI - 0.12], [4.02, -7.72, Math.PI / 2 + 0.1]]
  tb.put(out.patioTable(P)); const set = out.setting({ china, cloth: m.surface('linen', { color: '#8b9a8c' }), steel: L.steel }), h = 0.745; for (const [x, z, q] of [[-0.42, -0.29, 0], [0.38, -0.29, 0], [-0.42, 0.29, Math.PI], [0.38, 0.29, Math.PI], [-0.74, 0, Math.PI / 2]]) tb.put(set, [x, h, z], q)
  const bowl = new Parts(); bowl.add(m.plain({ color: '#6f7f72', rough: 0.4 }), new THREE.LatheGeometry([[0, 0.01], [0.06, 0.01], [0.13, 0.07], [0.135, 0.075], [0.125, 0.07], [0.05, 0.022], [0, 0.02]].map(([a, b]) => new THREE.Vector2(a, b)), 32)); for (let i = 0; i < 6; i++) bowl.add(m.plain({ color: '#e0b22e', rough: 0.45 }), at(new THREE.SphereGeometry(0.033, 16, 12), Math.cos(i * 1.25) * 0.06 * (i ? 1 : 0), 0.055 + (i ? 0 : 0.03), Math.sin(i * 1.25) * 0.06 * (i ? 1 : 0), 0, i, 0)); tb.put(bowl, [0.62, h, 0.02])
  const TB: V3 = [5.2, Y, -7.7]; put(stage, out.patioTable(P).group(stage), TB, 0, from(109, 111)); put(stage, tb.group(stage), TB, 0, t(111)); const ch = out.patioDiningChair(P), all = new Parts(); C.forEach(([x, z, q]) => all.put(ch, [x - TB[0], 0, z - TB[2]], q)); put(stage, all.group(stage), TB, 0, t(110))
  stage.field(new THREE.LatheGeometry([[0.001, 0.002], [0.032, 0.002], [0.034, 0.006], [0.005, 0.012], [0.004, 0.09], [0.02, 0.11], [0.036, 0.14], [0.036, 0.165], [0.03, 0.21]].map(([a, b]) => new THREE.Vector2(a, b)), 20), m.glass({ tint: '#f2f6f5', opacity: 0.22 }), [[-0.24, -0.17], [0.56, -0.18], [-0.6, 0.17], [0.2, 0.16]].map(([x, z]) => ({ p: [TB[0] + x, Y + h, TB[2] + z] as V3 })), t(111))
  if (L.kit.umbrella) put(stage, out.umbrella({ cloth: m.surface('linen', { color: L.kit.umbrella, side: THREE.DoubleSide, scale: 0.6 }), pole: m.surface('oakNatural', { color: '#c99f74' }), base: L.dark }).group(stage), TB, 0.2, t(111))
  if (L.kit.lounge) put(stage, out.gasGrill({ steel: L.steel, dark: L.dark, knob: L.black }).group(stage), [6.48, Y, -6.02], -Math.PI / 2, t(110)); else put(stage, out.kettleGrill({ enamel: m.plain({ color: '#141516', rough: 0.22 }), steel: L.steel, dark: L.dark }).group(stage), [6.4, Y, -6.0], -1.2, t(110))
  // under the deck
  if (L.kit.lounge) { const adi = m.plain({ color: '#e9e7e0', rough: 0.5 }); put(stage, out.adirondack(adi).group(stage), [1.75, GROUND + 0.045, -7.5], Math.PI + 0.3, t(107)); put(stage, out.adirondack(adi).group(stage), [2.8, GROUND + 0.045, -7.6], Math.PI - 0.25, t(107)) }
  // coach lights either side of the kitchen window: a block on the siding with a box and capped wires first, the lamp when the electrician comes back
  for (const x of COACH) {
    const mount = new THREE.Group(), wire = (dx: number, k: number, color: string) => mount.add(stage.mesh(tube([[dx * 0.3, 0.01, 0.012], [dx, 0.02, 0.05], [dx * 1.6, -0.03 - 0.02 * k, 0.075], [dx * 1.2, -0.085 - 0.012 * k, 0.055]], 0.0024, { radial: 6, seg: 14 }), m.plain({ color, rough: 0.5 })), stage.mesh(at(cyl(0.0045, 0.008, 0.022, 12), dx * 1.16, -0.092 - 0.012 * k, 0.054, 0.5), m.plain({ color: '#c7772a', rough: 0.45 })))
    mount.add(stage.mesh(merge([at(box(0.17, 0.25, 0.02, { bevel: 0.005 }), 0, 0.03, 0.01), at(box(0.142, 0.222, 0.008, { bevel: 0.003 }), 0, 0.03, 0.023)]), L.white), stage.mesh(at(cyl(0.05, 0.05, 0.004, 8, 'z'), 0, 0.03, 0.0275), m.plain({ color: '#26282a', rough: 0.7 }))); wire(-0.02, 0, '#1b1c1e'); wire(0.02, 1, '#e8e6df'); wire(0.003, 2, '#b0743f')
    put(stage, mount, [x, 1.78, Z1 - 0.018], Math.PI, from(98, 105)); put(stage, out.wallLantern({ iron: L.black, glow: lights.coach, glass: m.glass({ opacity: 0.18 }) }).group(stage), [x, 1.78, Z1 - 0.018], Math.PI, t(105))
  }
  lay(stage, job.ladder(stage, 1.5), [COACH[1] - 0.05, Y, -5.52], Math.PI + 0.12, 104, 106)
  // cafe lights
  const sl = during(stage, t(111)), hook = (x: number): V3 => [x, 2.95, Z1 - 0.03]
  if (L.kit.pergola) { const f = (x: number, z: number): V3 => [x, Y + 2.5, z]; out.stringLights(sl, [[f(0.95, -5.0), f(1.9, -8.8)], [f(1.9, -8.8), f(2.9, -5.0)], [f(2.9, -5.0), f(3.95, -8.8)]], { cord: L.dark, bulb: lights.bulb }, 0.2) }
  else if (L.kit.lights) {
    const a: V3 = [X0 + 0.15, Y + 2.62, Z0 + 0.15], b: V3 = [2.71, Y + 2.62, Z0 + 0.15]
    sl.add(stage.mesh(merge([a, b].map((q) => at(cyl(0.019, 0.019, 2.66, 14), q[0], Y + 1.33, q[2]))), L.black)); out.stringLights(sl, [[hook(0.95), a], [a, hook(3.95)], [hook(3.95), b]], { cord: L.dark, bulb: lights.bulb })
  }
  planting(during(stage, t(107)), L, density)
}

/** Sectional around a fire table, back to the house; the premium version puts it under a pergola and moves the fire downstairs */
function lounge(stage: Stage, L: Look, t: (n: number) => PartTiming) {
  const m = stage.mats, { patio: P, lights } = L
  // frames are carried up first, their cushions wait in cartons
  const bare = (p: Parts) => { for (const q of [P.fabric, P.accent, P.accent2]) p.m.delete(q); return p.group(stage) }, seat = (p: () => Parts, at_: V3, ry: number, n: number) => { put(stage, bare(p()), at_, ry, from(n, 109)); put(stage, p().group(stage), at_, ry, t(109)) }
  lay(stage, install.carton(stage, 0.86, 0.5, 0.7), [5.35, Y, -7.95], 0.2, 106, 109); lay(stage, install.carton(stage, 0.86, 0.42, 0.7), [5.33, Y + 0.501, -7.93], 0.32, 106, 108); lay(stage, install.carton(stage, 0.86, 0.5, 0.7, { open: true }), [5.2, Y, -6.9], -0.25, 107, 109)
  put(stage, stage.mesh(box(2.8, 0.009, 2.3, { bevel: 0.002 }), m.surface('flatweave')), [2.6, Y + 0.005, -6.72], 0, t(106))
  seat(() => out.patioSectional(P, 2.85, 2.12), [3.72, Y, -4.99], Math.PI, 107); seat(() => out.patioChair(P), [3.35, Y, -7.95], -0.3, 108); seat(() => out.patioChair(P), [2.35, Y, -8.0], 0.2, 108)
  if (L.kit.pergola) {
    out.pergola(stage, { x: [0.84, 4.12], z: [-8.95, Z1 - 0.02], y: Y, h: 2.42 }, L.black, P.wood, [0.815, 0.842])
    const tb = new Parts(); tb.put(out.patioTable(P, 1.3, 0.72, 0.38)); tb.add(L.cast, at(cyl(0.07, 0.055, 0.12, 28, 'y', 0.006), -0.32, 0.44, 0.08)); tb.add(L.dark, at(box(0.44, 0.02, 0.3, { bevel: 0.006 }), 0.22, 0.392, 0)); put(stage, tb.group(stage), [2.75, Y, -6.68], 0, t(108))
  } else {
    const table = out.fireTable(stage, { stone: L.cast, dark: L.dark, rock: m.plain({ color: '#4a4540', rough: 0.9 }), fire: lights.fire }), flames: THREE.Object3D[] = []; put(stage, table, [2.75, Y, -6.68], 0, t(108))
    // lit when the last chair stands
    table.traverse((o) => { if (o instanceof THREE.Mesh && lights.fire.includes(o.material)) flames.push(o) }); stage.tween((p) => { for (const f of flames) f.visible = p >= F(112) })
  }
}

function planting(stage: Stage, L: Look, density: number) {
  const g = new Garden(stage, density), m = stage.mats, r = rng(55), pots = new Parts(), tall = m.plain({ color: '#3a3b3a', rough: 0.6 }), pale = L.cast, soil = m.surface('soil')
  const pot = (x: number, y: number, z: number, w: number, h: number, round: boolean, mat: LitMaterial) => { pots.put(out.planter(mat, soil, w, h, round), [x, y, z]); return y + h - 0.05 }
  // ornamental grass with purple flowers at its feet
  const grass = (x: number, z: number, s = 1) => { const y = pot(x, Y, z, 0.4 * s, 0.5 * s, false, tall); for (let i = 0; i < 6; i++) { const a = i * 1.05, d = i ? 0.07 : 0; g.clump([x + Math.cos(a) * d, y, z + Math.sin(a) * d], 0.62 * s, 0.34, i + x * 9, ['#8a9a55', '#7b8b48', '#a3a765', '#6c8042']) } g.hydrangea([x, y - 0.06, z], 0.17 * s, '#8f74c4', x * 3, 10) }
  grass(6.5, -8.68); grass(3.02, -8.72, 0.95); grass(4.42, -5.12, 1.05)
  { const y = pot(0.98, Y, -7.32, 0.34, 0.3, true, pale); g.boxwood([0.98, y - 0.03, -7.32], 0.17, 1, 4) }
  { const y = pot(6.2, GROUND + 0.045, -5.35, 0.46, 0.42, true, pale); g.boxwood([6.2, y - 0.03, -5.35], 0.25, 1, 6) } { const y = pot(3.05, GROUND + 0.045, -5.3, 0.46, 0.42, true, pale); g.boxwood([3.05, y - 0.03, -5.3], 0.25, 1, 7) }
  stage.add(pots.group(stage))
  // bed along the stairs
  const x = [-2.75, 0.42] as Win, zf = -9.86, zb = -9.1, bed = new THREE.PlaneGeometry(x[1] - x[0], zb - zf, 40, 10); bed.rotateX(-Math.PI / 2); const p = bed.attributes.position as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) { const u = (p.getX(i) / (x[1] - x[0])) * 2, v = (p.getZ(i) / (zb - zf)) * 2; p.setY(i, 0.02 + 0.11 * Math.max(0, 1 - Math.abs(u) ** 6) * Math.max(0, 1 - Math.max(0, -v) ** 4) + 0.012 * Math.sin(u * 30) * Math.cos(v * 9)) } bed.computeVertexNormals()
  stage.add(stage.mesh(metricUV(bed), m.surface('mulch'), [(x[0] + x[1]) / 2, GROUND, (zb + zf) / 2]))
  g.hydrangea([0.0, GROUND + 0.1, -9.42], 0.44, '#e9e8dc', 21); g.hydrangea([-1.75, GROUND + 0.1, -9.46], 0.38, '#b9c3e6', 22); g.boxwood([-0.88, GROUND + 0.08, -9.42], 0.33, 0.95, 23, GREEN.box); g.boxwood([-2.45, GROUND + 0.08, -9.44], 0.24, 0.95, 24, GREEN.box)
  for (let i = 0; i < 11; i++) g.clump([-2.6 + i * 0.29, GROUND + 0.05, -9.76 + r() * 0.05], 0.25, 0.36, i + 500)
  g.plant()
}

// ---- jobsite -------------------------------------------------------------------------------------------

/** Lumber on stickers. `use`: [picture, pieces taken by then] - the pile goes down from the top as the work eats it. */
function pileOf(stage: Stage, mat: LitMaterial, s: { l: number; w: number; t: number; cols: number; rows: number }, p: V3, yaw: number, a: number, use: [number, number][], end = 200) {
  const g = new THREE.Group(), r = rng(s.cols * 31 + s.rows), n = s.cols * s.rows; g.position.set(...p); g.rotation.y = yaw; stage.group.add(g)
  stage.field(box(s.l, s.t - 0.0015, s.w - 0.003, { bevel: 0.002 }), mat, Array.from({ length: n }, (_, i) => { const left = n - i, gone = use.find(([, k]) => k >= left)?.[0] ?? end; return { p: [(r() - 0.5) * 0.06, 0.085 + (Math.floor(i / s.cols) + 0.5) * s.t, ((i % s.cols) - (s.cols - 1) / 2) * s.w] as V3, r: [0, (r() - 0.5) * 0.006, 0] as V3, color: ['#ffffff', '#f1eadb', '#e8e0cd'][i % 3], ...from(a, gone) } }), { uvJitter: [2.4, 0.6] }, g)
  stage.add(stage.mesh(merge([-0.36, 0, 0.36].map((x) => at(box(0.089, 0.083, s.cols * s.w + 0.1, { bevel: 0.002, grain: 'z' }), x * s.l, 0.0415, 0))), stage.mats.surface('pineOld')), from(a, Math.min(end, use[use.length - 1][0] + 2)), g)
}
const pallet = (stage: Stage, w: number, d: number) => stage.mesh(merge([...Array.from({ length: 7 }, (_, i) => at(box(w, 0.016, 0.09, { bevel: 0.001, uv: [i * 0.3, i * 0.1] }), 0, 0.127, -d / 2 + 0.045 + (i * (d - 0.09)) / 6)), ...[-1, 0, 1].map((q) => at(box(0.038, 0.09, d, { bevel: 0.001, grain: 'z' }), q * (w / 2 - 0.02), 0.074, 0)), ...[-1, 0, 1].map((q) => at(box(w, 0.016, 0.09, { bevel: 0.001 }), 0, 0.016, q * (d / 2 - 0.05)))]), stage.mats.surface('pineOld'))
/** Drum mixer on two wheels, mouth toward +x */
function mixer(stage: Stage): THREE.Group {
  const m = stage.mats, g = new THREE.Group(), drum = new THREE.Group(), shell = m.copy(m.plain({ color: '#c0762c', rough: 0.55 })), dark = m.plain({ color: '#1f2123', rough: 0.65 }); shell.side = THREE.DoubleSide
  drum.add(stage.mesh(lathe([[0, -0.3], [0.2, -0.29], [0.31, -0.16], [0.32, 0.06], [0.2, 0.34], [0.21, 0.36]], 44), shell), stage.mesh(at(new THREE.TorusGeometry(0.322, 0.016, 10, 60), 0, 0.02, 0, Math.PI / 2), dark)); const mix = batch(stage, 0.285, 0.03, 2); mix.position.set(0.02, 0.735, 0); g.add(mix); drum.position.set(0, 0.78, 0); drum.rotation.z = -0.95
  g.add(drum, stage.mesh(merge([...[-1, 1].flatMap((s) => [pipe([[-0.36, 0.13, s * 0.3], [0, 0.78, s * 0.37], [0.36, 0.02, s * 0.3]], 0.017, 0.08), at(new THREE.TorusGeometry(0.115, 0.04, 12, 36), -0.36, 0.15, s * 0.37)]), at(cyl(0.012, 0.012, 0.76, 12, 'z'), -0.36, 0.15, 0), at(cyl(0.013, 0.013, 0.6, 12, 'z'), 0.33, 0.06, 0), at(cyl(0.02, 0.02, 0.8, 14, 'z'), 0, 0.78, 0)]), dark), stage.mesh(at(softBox(0.2, 0.26, 0.2, 0.03), -0.45, 0.62, 0), m.plain({ color: '#2b2d30', rough: 0.5 }))); return g
}
/** Circular saw, blade down, base on whatever it stands on */
function circularSaw(stage: Stage): THREE.Group {
  const m = stage.mats, g = new THREE.Group(); g.add(stage.mesh(merge([at(box(0.28, 0.004, 0.14, { bevel: 0.001 }), 0, 0.002, 0), at(cyl(0.092, 0.092, 0.002, 44, 'z'), 0, 0.045, 0.045)]), m.surface('brushed', { color: '#b9bdbf', rough: 1.3 })), stage.mesh(merge([at(cyl(0.105, 0.105, 0.045, 36, 'z', 0.008), 0, 0.075, 0.045), at(cyl(0.045, 0.05, 0.16, 28, 'z', 0.01), 0.0, 0.08, -0.055), pipe([[-0.1, 0.06, -0.01], [-0.17, 0.12, -0.01], [-0.12, 0.2, -0.01], [0.02, 0.18, -0.01]], 0.017, 0.05)]), m.plain({ color: '#25272a', rough: 0.5 }))); return g
}
function site(stage: Stage, L: Look) {
  const m = stage.mats, pine = m.surface('pine'), G = GROUND + 0.012, dust = '#dcc394'
  // ---- framing lumber, posts and boards, delivered to the grass at the corner of the house
  const lifts = (o: { l: number; w: number; t: number; cols: number; rows: number }, p: V3, yaw: number, a: number, use: [number, number][]) => { const g = new THREE.Group(), end = use[use.length - 1][0] + 1; g.position.set(...p); g.rotation.y = yaw; stage.group.add(g); for (const [n, m] of build.lift(stage, o, (left) => use.find(([, k]) => k >= left)?.[0] ?? end)) { m.position.y = 0.084; stage.add(m, from(a, n), g) } stage.add(sticks(stage, [-0.36, 0, 0.36].map((x, i) => build.spf([x * o.l, 0.042, -o.cols * o.w / 2 - 0.08], [x * o.l + 0.03, 0.042, o.cols * o.w / 2 + 0.06], i + 2, { t: 0.083 }))), from(a, end), g) }
  lifts({ l: 4.3, w: 0.235, t: 0.038, cols: 4, rows: 8 }, [9.6, GROUND, -7.2], 0.85, 58, [[60, 2], [66, 3], [67, 5], [69, 9], [70, 13], [71, 17], [72, 21], [73, 25], [74, 28], [75, 30], [76, 32]])
  lifts({ l: 2.5, w: 0.14, t: 0.14, cols: 3, rows: 1 }, [7.6, GROUND, -10.0], 0.5, 58, [[64, 2], [65, 3]])
  pileOf(stage, L.board, { l: 3.2, w: 0.14, t: 0.0254, cols: 8, rows: 8 }, [8.9, GROUND, -9.2], 0.95, 74, Array.from({ length: 10 }, (_, i): [number, number] => [80 + i, 6 * (i + 1)]).concat([[91, 62], [93, 64]]))
  // ---- layout
  lay(stage, install.tripod(stage, 1.25), [2.35, G, -10.45], 0.3, 58, 59); lay(stage, demo.sledge(stage), [0.15, G + 0.032, -10.55], [Math.PI / 2, 0, 1.3], 57, 58)
  lay(stage, tote(stage), [4.6, G + 0.004, -9.9], 0.5, 57, 64)
  // ---- digging
  const dig = (x: number, z: number, a: number, b: number) => lay(stage, out.holeDigger({ wood: pine, steel: m.surface('galvanized') }).group(stage), [x + 0.05, GROUND - 0.42, z + 0.04], [0.1, 0.5, -0.13], a, b); dig(FOOT[1][0], FOOT[1][1], 59, 60); dig(FOOT[0][0], FOOT[0][1], 60, 61)
  lay(stage, demo.shovel(stage), [FOOT[1][0] + SPOIL[1][0] - 0.05, GROUND + 0.02, FOOT[1][1] + SPOIL[1][1]], [0.2, 0.7, 0.14], 59, 61); lay(stage, demo.shovel(stage), [FOOT[0][0] + SPOIL[0][0], GROUND + 0.02, FOOT[0][1] + SPOIL[0][1]], [-0.22, 0.2, 0.12], 60, 61)
  // ---- form tubes waiting, then concrete by the bag
  const RIM_ = GROUND + 0.115, land = (x: number, z: number, n = 60) => GROUND + Math.max(0.006, soilAt(x, z, n)[0]), paste = freshMix(stage)
  { const t = new THREE.Group(), roll = (R: number, l: number, x: number, z: number, seed: number, y = R) => { const o = build.formTube(stage, R, l, { seed, sag: 0.012 }); o.position.set(x, y, z); o.rotation.set(seed * 1.9, 0, -Math.PI / 2); t.add(o) }; roll(0.255, 1.22, -0.6, 0, 1); roll(0.255, 1.22, -0.53, 0.53, 2); roll(0.1595, 1.22, -0.49, 0.02, 3, 0.168); roll(0.1595, 1.22, -0.7, 0.51, 4, 0.168); const up = build.formTube(stage, 0.255, 1.22, { seed: 5 }); up.position.set(-0.1, 0, 1.12); up.rotation.y = 2.4; t.add(up); lay(stage, t, [2.0, G + 0.012, -7.35], -0.72, 59, 61) }
  const sack = softBox(0.6, 0.115, 0.38, 0.045), P0 = sack.attributes.position as THREE.BufferAttribute; for (let i = 0; i < P0.count; i++) { const x = P0.getX(i), y = P0.getY(i), z = P0.getZ(i); P0.setY(i, y * (1 + 0.14 * Math.sin(x * 11) * Math.cos(z * 9)) - 0.012 * (Math.abs(x) / 0.3) ** 2) } sack.computeVertexNormals()
  lay(stage, pallet(stage, 1.2, 1.0), [5.38, G + 0.01, -6.98], 0.2, 60, 63); const sacks = new THREE.Group(); sacks.position.set(5.38, G + 0.147, -6.98); sacks.rotation.y = 0.2; stage.group.add(sacks); const loads = [35, 21, 7].map((k, i) => { const o = build.bagLoad(stage, k, 4); return o && stage.add(o, from(60 + i, 61 + i), sacks) })
  if (!loads[0])
  stage.field(metricUV(sack), m.surface('drywall', { color: '#b3a892', rough: 1 }), Array.from({ length: 20 }, (_, i) => { const y = Math.floor(i / 4), k = i % 4, sw = y % 2; return { p: [(k % 2 ? 0.3 : -0.3) * (sw ? 0.97 : 1), 0.057 + y * 0.104, (k > 1 ? 0.2 : -0.2) + 0.01 * Math.sin(i * 3)] as V3, r: [0, (i * 1.7) % 0.12 - 0.06 + (k % 2 ? Math.PI : 0), 0] as V3, ...from(60, i > 13 ? 61 : i > 5 ? 62 : 63) } }), { uvJitter: [1, 1] }, sacks)
  { const real = scan(stage, 'concrete-mixer-tilted', { tint: '#d9d2c8' }); lay(stage, real ?? mixer(stage), [3.72, G + 0.008, -6.93], real ? -1.95 : 2.0, 60, 63) }
  // water comes by hose, power by a cord round the corner of the house
  const along = (l: [number, number][], r: number, up = 0) => { const c = new THREE.CatmullRomCurve3(l.map(([x, z]) => new THREE.Vector3(x, 0, z))), n = Math.round(c.getLength() / 0.16); return tube(c.getSpacedPoints(n).map((q): V3 => [q.x, Math.max(onLand(q.x, q.z) > -0.05 ? SLAB : -9, land(q.x, q.z)) + r * 0.7 + up, q.z]), r, { radial: 9, seg: n * 5 }) }
  stage.add(stage.mesh(along([[3.05, -6.3], [2.75, -6.05], [2.9, -5.7], [2.35, -5.42], [1.5, -5.75], [0.7, -5.3], [-0.6, -5.15], [-2.2, -5.35], [-3.6, -5.1]], 0.0095), m.plain({ color: '#3f6b46', rough: 0.5 })), from(60, 63)); stage.add(stage.mesh(along([[3.95, -6.35], [4.2, -6.2], [4.05, -5.75], [4.7, -5.5], [5.3, -5.72], [6.1, -5.25], [6.9, -5.05], [7.35, -4.6]], 0.0048), m.plain({ color: '#c8641f', rough: 0.55 })), from(60, 63))
  lay(stage, scan(stage, 'pail-used', { tint: '#d6d3cb' }) ?? job.bucket(stage), [2.98, land(2.98, -6.42) + 0.002, -6.42], 0.4, 60, 63)
  // the bag in use, empties dropped where they were shaken out, what the shovel and the drum have slopped
  const dry = m.surface('concreteNew', { color: '#c9c8c2' }), open = build.openBag(stage, dry); if (open) lay(stage, open, [4.42, land(4.42, -6.78) + 0.004, -6.78], -2.1, 61, 63)
  ;([[2.62, -6.62, 0.9, 61, 1], [4.62, -6.55, 2.2, 61, 2], [4.5, -6.42, 0.4, 62, 3], [3.3, -7.72, 2.6, 62, 4], [2.42, -6.35, 4.1, 62, 5]] as const).forEach(([x, z, q, a, k]) => { const e = spentBag(stage, k, { powder: false }); if (e) lay(stage, e, [x, land(x, z) + 0.012, z], q, a, 63) })
  for (const [n, l] of [[60, [[3.2, -7.08, 0.4, 30]]], [61, [[3.15, -7.1, 0.5, 150], [2.6, -7.35, 0.42, 90], [1.7, -7.95, 0.5, 70]]], [62, [[3.15, -7.1, 0.55, 230], [2.6, -7.35, 0.46, 130], [1.7, -7.95, 0.55, 110], [4.0, -7.5, 0.4, 40]]]] as [number, [number, number, number, number][]][]) stage.add(build.spatter(stage, paste, (x, z) => land(x, z, 60), l, 4), from(n, n < 62 ? n + 1 : 64))
  { const real = build.mixBarrow(stage, paste, (pts, size, g) => sunk(stage, pts, size, 7, g)); if (real) lay(stage, real, [2.24, G + 0.004, -7.5], 2.45, 61, 63); else { const wet = batch(stage, 0.42, 0.17, 3); lay(stage, demo.wheelbarrow(stage, wet), [2.3, G, -7.45], 0.9, 61, 63); wet.scale.set(0.66, 0.66, 0.88) } }
  lay(stage, sticks(stage, [{ l: 0.92, p: [0, 0, 0], k: 3, u: 1.1, tone: '#aaa294' }]), [POSTS[1] + 0.05, RIM_ + 0.0195, BEAM_Z], -0.4, 61, 63); stage.add(build.spatter(stage, paste, (x, z) => { const u = (x - POSTS[1] - 0.05) * Math.cos(0.4) + (z - BEAM_Z) * Math.sin(0.4), v = (z - BEAM_Z) * Math.cos(0.4) - (x - POSTS[1] - 0.05) * Math.sin(0.4); return Math.abs(v) < 0.043 && Math.abs(u) < 0.45 ? RIM_ + 0.0375 : -99 }, [[POSTS[1] + 0.1, BEAM_Z, 0.3, 60]], 9, { skirt: 0.0005, size: 0.6 }), from(61, 63))
  lay(stage, build.magFloat(stage, paste), [POSTS[0] + 0.3, GROUND + 0.0935, BEAM_Z - 0.283], 0.05, 61, 63)
  // ---- posts and frame
  lay(stage, demo.sledge(stage), [2.5, G + 0.032, -8.95], [Math.PI / 2, 0, 0.5], 64, 66); lay(stage, build.boxLevel(stage, 1.22), [POSTS[0] + 0.012, GROUND + 0.102 + 0.608, BEAM_Z - 0.1445], [0.1, 0, Math.PI / 2], 64, 66)
  lay(stage, job.ladder(stage, 2.1), [2.35, G, -9.15], 0.1, 65, 69); lay(stage, job.ladder(stage, 2.1), [5.35, G, -9.2], -0.15, 66, 77); lay(stage, job.ladder(stage, 2.1), [2.9, G, -5.75], Math.PI + 0.1, 68, 75)
  { const h = job.sawhorses(stage, 1.7, null), b = 0.78; h.add(build.lumber(stage, [{ l: 3.2, p: [0.15, b + 0.019, 0.06], r: [Math.PI / 2, 0, 0], k: 0, u: 0.1 }, { l: 2.1, w: 0.14, p: [0.5, b + 0.019, -0.16], r: [Math.PI / 2, 0.03, 0], k: 3, u: 1.4 }])); const s = scan(stage, 'circular-saw', { rough: 1.15, tint: '#d9d3c8' }) ?? circularSaw(stage); s.position.set(-0.35, b + 0.0385, 0.05); s.rotation.y = hasScan('circular-saw') ? 1.85 : 0.15; h.add(s); const q = build.speedSquare(stage); q.position.set(0.42, b + 0.0383, 0.12); q.rotation.y = 0.5; const tp = tapeMeasure(stage); tp.position.set(0.86, b + 0.0383, 0.1); tp.rotation.y = -0.6; h.add(q, tp); lay(stage, h, [7.7, G, -9.75], 0.45, 66, 77); lay(stage, install.offcuts(stage, 1.7, 1.2, { n: 0, seed: 4, dust }), [7.7, G + 0.01, -9.75], 0.45, 67, 80); settle(Array.from({ length: 7 }, (_, i): Stick => ({ l: 0.22, w: 0.235, t: 0.038, x: 6.9 + 0.35 * Math.sin(i * 2.3), z: -9.35 + 0.3 * Math.cos(i * 1.7), yaw: i * 1.9, in: 67 + i, out: 80 }))).forEach((q, i) => lay(stage, build.lumber(stage, [{ l: [0.22, 0.13, 0.22, 0.31, 0.08, 0.2, 0.16][i], p: [0, 0, 0], r: [Math.PI / 2, 0, 0], k: i % 6, u: i * 0.5 }]), [q.p[0], G + q.p[1], q.p[2]], q.r as V3, 67 + i, 80)) }
  // compressor by the saw; its hose lies coiled until the rim is nailed on, then runs up over the joists to the gun
  { const c = scan(stage, 'compressor', { tint: '#d8d0c6' }); if (c) { lay(stage, c, [6.62, G + 0.004, -9.62], 0.6, 66, 79); lay(stage, install.pipeCoil(stage, '#8e2f22', 0.19, 6), [6.2, G + 0.004, -9.78], 0.4, 66, 76)
    const y = FRAME + 0.0015, way = build.overJoists([[2.5, -7.1], [2.75, -6.8], [3.3, -7.0], [4.1, -7.75], [5.0, -7.9], [5.7, -8.5], [6.05, -9.0]], joists(L), y, 0.0072, 12), end = way[way.length - 1]; stage.add(stage.mesh(tube([[2.57, y + 0.0183 + 0.042, -7.39], [2.5, y + 0.03, -7.47], [2.36, y + 0.027, -7.38], [2.38, y + 0.027, -7.2], [2.5, y + 0.027, -7.09], ...way, [end[0] + 0.05, y + 0.012, Z0 + 0.02], [end[0] + 0.08, y - 0.06, Z0 - 0.02], [end[0] + 0.1, -1.4, Z0 - 0.06], [end[0] + 0.05, -2.5, Z0 - 0.1], [end[0] - 0.05, G + 0.012, Z0 - 0.25], [end[0] - 0.02, G + 0.01, Z0 - 0.7], [6.3, G + 0.012, -9.85], [6.55, G + 0.2, -9.85], [6.62, G + 0.42, -9.74]], 0.0072, { radial: 9, seg: 520 }), m.plain({ color: '#8e2f22', rough: 0.55 })), from(76, 78)) } }
  lay(stage, scan(stage, 'box-open-worn') ?? install.carton(stage, 0.42, 0.24, 0.3, { open: true }), [4.35, SLAB + 0.004, -5.75], 0.3, 67, 74); stage.field(at(build.joistHanger(), 0, 0.0365, 0, 0, 0, Math.PI / 2), L.zinc, [[4.02, -5.98, 0.4], [3.95, -5.86, 1.9], [4.1, -5.55, 2.8]].map(([x, z, q]) => ({ p: [x, SLAB + 0.006, z] as V3, r: [0, q, 0] as V3 })), from(67, 69))
  lay(stage, tote(stage), [1.75, G + 0.004, -8.0], 0.9, 65, 78)
  // a sheet of plywood to walk on over the open joists
  const J = FRAME + 0.0015; for (const [x, z, q, a, b] of [[3.35, -7.35, 0, 75, 78], [4.6, -8.05, 0, 78, 80], [2.28, -8.67, 0, 80, 88]]) lay(stage, build.walkSheet(stage), [x, J, z], q, a, b)
  lay(stage, job.drill(stage), [3.0, J + 0.018, -7.3], 0.7, 75, 77); lay(stage, scan(stage, 'spirit-level') ?? install.level(stage, 0.6), [3.85, J + 0.0185, -7.45], 0.2, 75, 77); lay(stage, build.nailGun(stage) ?? install.nailer(stage), [2.6, J + 0.0185, -7.22], hasScan('nailer') ? 0.0 : 1.0, 76, 78)
  const spool = lathe([[0.038, 0], [0.075, 0], [0.075, 0.046], [0.038, 0.046], [0.038, 0]], 40); lay(stage, stage.mesh(spool, m.plain({ color: '#141517', rough: 0.5 })), [3.9, J + 0.018, -7.4], 0, 77, 78); lay(stage, stage.mesh(merge([spool.clone(), at(spool.clone(), 0.16, 0, 0.05)]), m.plain({ color: '#141517', rough: 0.5 })), [4.4, J + 0.018, -8.1], 0, 78, 80)
  // ---- boards: a few laid out ahead, clips and drill moving outward with the work
  // each half has its own few boards lying on the joists, clear of the divider; those next to the work are used up first
  const { front } = rowsOf(L), reach = (z: number) => { let n = 80; while (n < 89 && front(n) > z + 0.1) n++; return n }, ahead = [0, 1].flatMap((k) => { const l = Array.from({ length: 6 }, (_, i): Stick => { const low = i < 4, z = -7.42 - 0.07 * k - 0.166 * (low ? i : i - 3.4); return { l: 3.2, w: 0.14, t: 0.0254, x: (k ? 5.48 : 2.02) + 0.03 * Math.sin(i * 4 + k), z, yaw: low ? 0.008 * Math.sin(i * 5 + k) : 0.035 * Math.cos(i * 3 + k), in: 80, out: low ? reach(z) : 82 + (5 - i) + k } }); return settle(l) })
  stage.field(build.deckBoard(3.2, 0.0254, 0.138), L.board, ahead.map((q) => ({ ...q, p: [q.p[0], J + q.p[1], q.p[2]] as V3 })), { uvJitter: [3.6, 0.6] })
  // the carton of clips stays where it was set down; the driver goes along with the last board, laid on its side as often as not
  lay(stage, build.clipBox(stage), [2.42, Y, -5.24], 0.35, 81, 94); stage.add(build.dropped(stage, [[2.62, -5.42, 0.16, 11]]).translateY(Y), from(82, 94))
  for (const [a, b, x, z, side] of [[81, 83, 4.7, -5.12, 0], [83, 85, 2.9, -5.86, 1], [85, 87, 4.5, -6.62, 0], [87, 91, 2.9, -7.36, 1]]) { const real = scan(stage, 'impact-driver', { rough: 1.2, tint: '#ddd6cb' }), o = new THREE.Group(); o.add(real ?? job.drill(stage)); if (side && real) { real.rotation.x = Math.PI / 2; real.position.y = 0.039 } lay(stage, o, [x, Y, z], 0.7 + a, a, b); stage.add(build.dropped(stage, [[x + 0.24, z + 0.06, 0.13, 7]], a).translateY(Y), from(a, b)) }
  { const s = install.miterSaw(stage), rest = stage.mesh(at(box(1.9, 0.0254, 0.14, { bevel: 0.003 }), 0.75, 0.933, 0.05), L.board); s.add(rest); lay(stage, s, [7.75, G, -10.05], 0.3, 79, 95); lay(stage, install.offcuts(stage, 1.5, 1.1, { n: 0, seed: 6, dust: '#a08a74' }), [7.75, G + 0.01, -9.8], 0.3, 81, 97) }
  // ends sawn off along the chalk line
  if (L.border) { const q = rng(83), g = () => (q() + q() + q() - 1.5) * 0.66; stage.field(box(0.16, 0.0254, 0.138, { bevel: 0.003 }), L.board, [0, 1].flatMap((k) => { const l = Array.from({ length: 21 }, (_, i): Stick => ({ l: 0.09 + 0.16 * q(), w: 0.138, t: 0.0254, x: g() * 0.45, z: i % 3 ? -0.7 + g() * 0.8 : g() * 2.2, yaw: q() * 6.28, in: 91, out: 95 })); return settle(l).map((s, i) => ({ ...s, s: [l[i].l / 0.16, 1, 1] as V3, p: [(k ? X1 + 0.32 : X0 - 0.35) + s.p[0], G + s.p[1] + 0.02, -6.95 + s.p[2]] as V3 })) }), { uvJitter: [3.6, 0.6] }) }
  { const real = scan(stage, 'circular-saw', { rough: 1.15, tint: '#d9d3c8' }); lay(stage, real ?? circularSaw(stage), [X0 + 0.75, Y, -7.2], real ? 0.25 : 1.5, 90, 92) } lay(stage, build.boxLevel(stage, 1.83), [1.9, Y + 0.0145, -8.3], [Math.PI / 2, 0, -0.06], 91, 94)
  if (L.border) lay(stage, chalkLine(stage, 0.35), [X0 + PITCH + 0.004, Y, Z0 + 0.62], Math.PI, 90, 91)
  // ---- railing in its boxes, cable for the lights
  const long = (x: number, z: number, q: number, a: number, b: number, y = Y) => lay(stage, install.carton(stage, 2.3, 0.14, 0.32), [x, y, z], q, a, b); long(3.4, -5.6, 0.05, 94, 101); long(3.45, -5.98, 0.02, 94, 100); long(3.42, -5.66, 0.0, 94, 99, Y + 0.142); lay(stage, install.carton(stage, 0.5, 0.4, 0.42, { open: true }), [5.2, Y, -5.75], 0.4, 96, 105)
  lay(stage, job.drill(stage), [4.35, Y, -8.15], 2.2, 95, 98); lay(stage, job.drill(stage), [2.35, Y, -8.0], 0.4, 98, 103); lay(stage, job.toolBag(stage), [2.0, Y, -6.6], 0.3, 95, 104); lay(stage, install.level(stage, 0.6), [3.6, Y, -8.3], 0.3, 99, 103)
  if (L.kit.lights) lay(stage, install.pipeCoil(stage, '#151617', 0.15, 6), [4.4, Y, -6.9], 0, 97, 104)
  // ---- stone for underneath
  const G2 = GROUND - 0.01; lay(stage, stage.mesh(out.mound(1.05, 0.62, 5), L.gravel), [-0.75, G2, -10.35], 0.4, 92, 96); lay(stage, stage.mesh(out.mound(0.6, 0.22, 6), L.gravel), [-0.75, G2, -10.35], 0.4, 96, 97); lay(stage, demo.shovel(stage), [-0.35, GROUND + 0.3, -10.75], [0.15, 0.3, -0.24], 92, 96)
  const stones = stage.mesh(out.mound(0.42, 0.1, 9), L.gravel); lay(stage, demo.wheelbarrow(stage, stones), [1.35, G, -10.0], 2.5, 94, 97); stones.scale.set(0.66, 0.62, 0.86)
  if (L.kit.lounge) { lay(stage, pallet(stage, 1.3, 1.3), [0.75, GROUND + 0.01, -10.65], 0.2, 96, 102); const st = new THREE.Group(); st.position.set(0.75, GROUND + 0.147, -10.65); st.rotation.y = 0.2; stage.group.add(st); stage.field(box(0.6, 0.05, 0.6, { bevel: 0.006 }), L.stone, Array.from({ length: 28 }, (_, i) => ({ p: [i % 2 ? 0.31 : -0.31, 0.026 + Math.floor(i / 4) * 0.053, (i >> 1) % 2 ? 0.31 : -0.31] as V3, color: ['#ffffff', '#e3e4e2', '#d3d6d6', '#efe6da'][i % 4], ...from(96, 98 + Math.floor(((27 - i) / 28) * 4)) })), { uvJitter: [1.8, 1.8] }, st) }
  // ---- swept, and the lawn made good with strips of sod
  lay(stage, job.broom(stage), [5.45, Y + 0.03, -6.75], [Math.PI / 2 - 0.03, 0.5, 0], 103, 106); lay(stage, demo.bag(stage, 3, 0.95), [6.1, Y, -5.55], 0.4, 103, 106)
  const sod: FieldItem[] = [], taken = (x: number, z: number) => (x > X0 - 0.13 && x < X1 + 0.09 && z > Z0 - 0.13) || (x > -4.75 && x < -3.1 && z > -9.2 && z < -7.4) || (x > -3 && x < 0.5 && z > -9.95 && z < -7.45); for (let j = 0, z = -10.2; z < Z1 - 0.1; z += 0.41, j++) for (let x = -5 + (j % 2) * 0.6; x < 8.4; x += 1.2) { if (taken(x - 0.5, z) || taken(x + 0.5, z) || taken(x, z - 0.15) || taken(x, z + 0.15) || Math.max(...[-0.5, 0, 0.5].map((d) => worn(x + d, z, 96))) < 0.02) continue; sod.push({ p: [x, GROUND + 0.012, z], s: [1, 1, 1], r: [0, 0.01 * Math.sin(j * 3 + x), 0], color: ['#ffffff', '#e4efcf', '#f4f6dc'][(j + Math.round(x)) % 3 < 0 ? 0 : (j + Math.round(x)) % 3], ...from(x > 3 ? 102 : x > 0 ? 104 : 105, 108) }) }
  stage.field(box(1.19, 0.03, 0.4, { bevel: 0.004 }), m.surface('turf'), sod, { uvJitter: [2, 2], castShadow: false })
  lay(stage, pallet(stage, 1.2, 1.0), [8.5, GROUND + 0.01, -8.9], 0.5, 101, 106); const rolls = new THREE.Group(); rolls.position.set(8.5, GROUND + 0.14, -8.9); rolls.rotation.y = 0.5; stage.group.add(rolls)
  const spiral: V3[] = Array.from({ length: 60 }, (_, i) => { const a = i * 0.32; return [Math.cos(a) * (0.03 + i * 0.0018), Math.sin(a) * (0.03 + i * 0.0018), 0] }), swirl = metricUV(extrude([...spiral.map(([x, y]): [number, number] => [x, y]), ...spiral.map(([x, y]): [number, number] => { const l = Math.hypot(x, y) || 1; return [x * (1 + 0.024 / l), y * (1 + 0.024 / l)] }).reverse()], 0.4, { bevel: 0 })); stage.field(at(swirl, 0, 0, -0.2), m.surface('soil', { color: '#d6e0a8' }), Array.from({ length: 24 }, (_, i) => { const y = Math.floor(i / 8), k = i % 8; return { p: [-0.45 + (k % 4) * 0.3, 0.14 + y * 0.25, k > 3 ? 0.22 : -0.22] as V3, r: [0, 0, i] as V3, ...from(101, y === 2 ? 102 : y ? 104 : 105) } }), { uvJitter: [1, 1] }, rolls)
}

/** Warm windows in the rest of the house once the lights come on */
function evening(stage: Stage) { let was = 0; stage.tween((p) => { const k = Math.round(0.45 * smooth(seg(p, 0.89, 0.97)) * 20) / 20, house = stage.group.parent?.children.find((o) => o.name === 'exterior'); if (k !== was && house) { was = k; setHouseGlow(house, k) } }) }

/**
 * Nothing grows under a deck: flatten the lawn blades of the exterior scene that would poke through the bare patch, and
 * later through the patio, the stepping stones and the lower deck. While the site is being worked on, whatever is
 * trampled goes too. (The exterior scene does not know about this deck.)
 */
function mow(stage: Stage, L: Look) {
  let lawn = null as THREE.InstancedMesh | null, full: Float32Array | undefined, was = -1
  const near: { i: number; x: number; z: number; q: number; now: boolean; later: boolean }[] = [], M = new THREE.Matrix4(), moments = [0, 38, 39, 41, 43, 44, 45, 46, 47, 48, 49, 54, 55, 57, 58, 62, 77, 96, 102, 104, 105, 108]
  const shade = (x: number, z: number) => { const [a, b] = bare(Math.atan2((z - BARE.z) / 1.5, (x - BARE.x) / 2.05)); return Math.hypot(x - BARE.x, z - BARE.z) < Math.hypot(a - BARE.x, b - BARE.z) * (0.8 + 0.12 * Math.sin(x * 23) * Math.cos(z * 19)) }
  const built = (x: number, z: number) => (x > X0 - 0.2 && x < X1 + 0.2 && z > Z0 - 0.2 && z < Z1) || (x > -4.85 && x < -3 && z > -9.4 && z < -7.2) || (x > -3 && x < 0.5 && z > -9.95 && z < -7.45) || PATH.some(([a, b]) => Math.hypot(x - a, z - b) < 0.27) || (L.kit.pergola && x > LOW.x0 - 0.1 && x < LOW.x1 + 0.1 && z > LOW.z0 - 0.45 && z < LOW.z1)
  stage.tween((p) => {
    if (!lawn) {
      lawn = (stage.group.parent?.children.find((o) => o.name === 'exterior')?.getObjectByName('foliage-blade') ?? null) as THREE.InstancedMesh | null; if (!lawn) return
      for (let i = 0; i < lawn.count; i++) { lawn.getMatrixAt(i, M); const x = M.elements[12], z = M.elements[14]; if (M.elements[13] > GROUND + 0.2) continue; const now = shade(x, z), later = built(x, z); if (now || later || (x > -5.6 && x < 9.6 && z > -10.8 && z < -4.7)) near.push({ i, x, z, q: vn(x * 57, z * 57, 5), now, later }) }
      full = (lawn.instanceMatrix.array as Float32Array).slice()
    }
    const n = moments.findLast((q) => !q || p >= F(q))!; if (n === was) return
    was = n; const A = lawn.instanceMatrix.array
    for (const b of near) {
      let k = 1; if (b.now || (b.later && n >= 96)) k = 0; else if (n >= 41 && n < 108) { const d = worn(b.x, b.z, n); if (d > 0.02) k = d < 0.45 && b.q > 0.45 + 1.15 * d ? 0.5 - 0.5 * d : 0; else if (d > -0.35) k = lerp(0.4, 1, -d / 0.35) }
      if (k > 0.25 && n >= 38 && n < 55) { const d = under(b.x, b.z, n); if (d > 0) k = Math.max(0.16, k * lerp(0.55, 0.2, Math.min(1, d / 0.2))) }
      for (let e = 0; e < 12; e++) A[b.i * 16 + e] = full![b.i * 16 + e] * (e > 3 && e < 8 ? k : k ? 1 : 0)
    }
    lawn.instanceMatrix.needsUpdate = true
  })
}
