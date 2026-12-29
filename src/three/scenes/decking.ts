import * as THREE from 'three'
import type { BuildContext, Lamp, SceneDef, SceneInstance } from '../engine/types'
import { lerp, seg, smooth, stagger, type FieldItem, type PartTiming, type Stage } from '../engine/stage'
import type { LitMaterial } from '../engine/materials'
import { at, box, cyl, extrude, merge, metricUV, rng, tube, type V3 } from '../kit/geo'
import { blueprint, type Box6 } from '../kit/blueprint'
import * as job from '../kit/jobsite'
import { Garden, GREEN } from '../kit/foliage'
import { setHouseGlow } from '../kit/house'
import { Parts } from '../kit/furniture'
import * as out from '../kit/outdoor'
import { DECK, REAR_SUN } from './house-plan'

type Win = [number, number]
const [X0, X1] = DECK.x, [Z0, Z1] = DECK.z, Y = DECK.y, GROUND = -2.8
const BT = 0.0254, JH = 0.235, PITCH = 0.1429, FRAME = Y - BT, SOFFIT = FRAME - JH
/** Straight flight along the outer edge, down to the west */
const STAIR = { z: [-9.05, -7.55] as Win, n: 15, run: 0.28, rise: (Y - GROUND - 0.03) / 15 }
const POSTS = [0.98, 3.75, 6.52], BEAM_Z = -8.42
/** The old deck: smaller, one step down */
const PILE = [-1.3, -9.3], OLD = { x0: 3.45, x1: 6.88, z0: -7.62, y: -0.16 }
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
    old(stage, density); design(stage); demolition(stage); frame(stage, look); surface(stage, look); rails(stage, look); below(stage, look)
    furnish(stage, look, density); site(stage); mow(stage, look); evening(stage); out.lamplight(stage)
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
        // demolition, then down to the footings
        { p: 0.37, pos: [0.7, 0.75, -14.2], look: [3, -1.2, -7.2], fov: 45, exposure: 0.88 },
        { p: 0.43, pos: [0.2, -0.3, -13.6], look: [3.1, -1.55, -7.4], fov: 45, exposure: 0.88 },
        { p: 0.5, pos: [-0.7, -1.5, -12.3], look: [3.3, -1.75, -7.6], fov: 47, exposure: 0.92 },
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
        { p: [0.55, 0.62], at: [3.75, -0.1, -9.1], text: 'Joists every 16"' }, { p: [0.68, 0.725], at: [2.2, 0, -7.2], text: style === 'classic' ? 'Boards laid tight and straight' : 'Hidden fasteners' }, { p: [0.967, 1], at: [3.7, 1.0, -9.04], text: ({ cedar: 'Cedar and black balusters', premium: 'Open cable railing', classic: 'Stained wood railing' } as Record<string, string>)[style] ?? 'No-paint railing' },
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
  const cedar = m.surface('cedarDeck'), composite = cap({ cA: '#978067', cB: '#6d5a48', cC: '#40342a' }), premium = cap({ cA: '#54463d', cB: '#382e29', cC: '#1f1916' }), stained = m.surface('pine', { cA: '#b0813f', cB: '#8f622c', cC: '#5f3d1a' })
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
  stage.add(stage.mesh(metricUV(dirt), soil), { out: [0.76, 0.775], to: [0, -0.06, 0] })
}
function old(stage: Stage, density: number) {
  const m = stage.mats, r = rng(7), { x0, x1, z0, y } = OLD, W = x1 - x0, wood = m.surface('deckPainted'), raw = m.surface('deckPainted', { k: [8, 0.07, 0.7, 1], seed: 305, color: '#c9c2b8' })
  // the whole thing has settled away from the house
  const sunk = new THREE.Group(); sunk.position.set(x1, y, Z1); sunk.rotation.set(-0.013, 0, 0.017); stage.group.add(sunk); const inner = new THREE.Group(); inner.position.set(-x1, -y, -Z1); sunk.add(inner)
  const J = () => (r() - 0.5) * 2, off = (p: V3): V3 => [PILE[0] - p[0] + J() * 0.7, GROUND + 0.4 - p[1], PILE[1] - p[2] + J() * 0.4]
  const add = (g: THREE.BufferGeometry, mat: LitMaterial, items: FieldItem[], w: Win, on: THREE.Object3D = inner) => stage.field(g, mat, items.map((q, i) => ({ ...q, out: q.out ?? stagger(i, items.length, w[0], w[1], 0.4), to: q.to ?? off(q.p), toSpin: J() * 2 })), { uvJitter: [2.4, 0.6] }, on)
  // cupped boards, some split, some gone
  const cup = extrude([[-0.069, 0.004], [-0.035, -0.001], [0, -0.003], [0.035, -0.001], [0.069, 0.004], [0.069, -0.026], [0, -0.031], [-0.069, -0.026]].reverse() as [number, number][], W); cup.rotateY(Math.PI / 2); metricUV(cup, 'x')
  const n = 19, boards: FieldItem[] = []
  for (let i = 0; i < n; i++) {
    const z = Z1 - 0.09 - i * 0.1475; if (i === 11) continue
    const cut = i === 6 || i === 14, tint = ['#ffffff', '#e4ddd4', '#cfc8bf', '#f2e6dc', '#b9b2a8'][Math.floor(r() * 5)], q = (cx: number, s: number) => boards.push({ p: [cx, y + J() * 0.006, z + J() * 0.004], r: [J() * 0.03, J() * 0.004, J() * 0.0035], s: [s, 1, 1], color: tint })
    if (cut) { q(x0 + W * 0.27, 0.54); q(x1 - W * 0.17, 0.34) } else q((x0 + x1) / 2, 1 + J() * 0.012)
  }
  add(cup, wood, boards.reverse(), [0.34, 0.392])
  add(at(box(0.05, 0.19, z0 * -1 + Z1, { bevel: 0.002, grain: 'z' }), 0, 0, 0), raw, Array.from({ length: 8 }, (_, i) => ({ p: [x0 + 0.03 + (i * (W - 0.06)) / 7, y - 0.127, (z0 + Z1) / 2 - 0.01] as V3, r: [J() * 0.006, 0, J() * 0.02] as V3 })), [0.385, 0.412])
  add(box(W, 0.19, 0.04, { bevel: 0.002 }), raw, [{ p: [(x0 + x1) / 2, y - 0.127, z0 + 0.0], r: [0, 0, 0.006] }, { p: [(x0 + x1) / 2, y - 0.31, z0 + 0.42], r: [0, 0, 0.012] }, { p: [(x0 + x1) / 2, y - 0.31, z0 + 0.46], r: [0, 0, 0.01] }], [0.4, 0.422])
  const lean = [[x0 + 0.1, 0.035, 0.02], [(x0 + x1) / 2 + 0.15, -0.03, 0.045], [x1 - 0.12, 0.02, -0.03]], ph = y - 0.4 - GROUND - 0.2
  add(box(0.09, ph + 0.04, 0.09, { bevel: 0.003, grain: 'y' }), raw, lean.map(([x, a, b]) => ({ p: [x, GROUND + 0.2 + ph / 2, z0 + 0.44] as V3, r: [b, 0, a] as V3 })), [0.415, 0.43])
  add(box(0.4, 0.2, 0.2, { bevel: 0.004 }), m.surface('cmu'), lean.map(([x], i) => ({ p: [x + 0.03, GROUND + 0.085, z0 + 0.44 + 0.02 * i] as V3, r: [0.03, 0.25 * i - 0.2, 0.04 * (i - 1)] as V3, to: [0, 0.3, -2] as V3 })), [0.425, 0.44], stage.group)
  // wobbly rail: posts, flat caps, 2x2 balusters nailed to the outside
  const P: [number, number, number][] = [[x0 + 0.05, z0 + 0.05, 0.05], [x0 + W * 0.36, z0 + 0.05, -0.03], [x0 + W * 0.7, z0 + 0.05, 0.02], [x1 - 0.05, z0 + 0.05, -0.05], [x1 - 0.05, Z1 - 0.12, 0.01], [x1 - 0.05, (z0 + Z1) / 2, -0.03], [x0 + 0.05, Z1 - 0.12, 0.02], [x0 + 0.05, z0 + 1.02, 0.04]]
  add(box(0.088, 1.14, 0.088, { bevel: 0.003, grain: 'y' }), wood, P.map(([x, z, a]) => ({ p: [x, y + 0.36, z] as V3, r: [a * 0.8, 0, a] as V3 })), [0.335, 0.352])
  const rail: FieldItem[] = [], bal: FieldItem[] = []
  const run = (a: V3, b: V3, sag: number, gone: (t: number) => boolean) => {
    const dx = b[0] - a[0], dz = b[2] - a[2], L = Math.hypot(dx, dz), ry = -Math.atan2(dz, dx), at_ = (h: number, dy: number, tilt: number, s = 1) => rail.push({ p: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + h + dy, (a[2] + b[2]) / 2], r: [0, ry, tilt], s: [L + 0.06, s, s] })
    at_(0.93, -sag, sag * 0.6); at_(0.84, -sag * 0.6, sag * 0.3, 0.9); at_(0.1, 0, sag * 0.2, 0.9)
    const k = Math.round(L / 0.15); for (let i = 0; i < k; i++) { const t = (i + 0.5) / k; if (gone(t)) continue; const loose = r() > 0.86; bal.push({ p: [lerp(a[0], b[0], t) - Math.sin(ry) * -0.05, y + 0.42 + J() * 0.012, lerp(a[2], b[2], t) - Math.cos(ry) * 0.05], r: [J() * 0.03, ry, loose ? J() * 0.22 : J() * 0.02], s: [1, 1 + J() * 0.02, 1] }) }
  }
  run([x0 + 0.05, y, z0 + 0.05], [x0 + W * 0.36, y, z0 + 0.05], 0.03, (t) => t > 0.3 && t < 0.62); run([x0 + W * 0.36, y, z0 + 0.05], [x0 + W * 0.7, y, z0 + 0.05], 0.11, (t) => r() > 0.78 || (t > 0.55 && t < 0.8)); run([x0 + W * 0.7, y, z0 + 0.05], [x1 - 0.05, y, z0 + 0.05], 0.015, (t) => t > 0.8)
  run([x1 - 0.05, y, z0 + 0.05], [x1 - 0.05, y, Z1 - 0.12], 0.03, () => r() > 0.86); run([x0 + 0.05, y, Z1 - 0.12], [x0 + 0.05, y, z0 + 1.02], 0.02, () => r() > 0.8)
  add(box(1, 0.036, 0.12, { bevel: 0.003 }), wood, rail, [0.322, 0.345]); add(box(0.036, 0.92, 0.036, { bevel: 0.002, grain: 'y' }), wood, bal, [0.306, 0.34])
  // stairs to the west: open risers, tired treads
  const nS = 14, rise = (y - GROUND) / nS, rn = 0.25, zs: Win = [z0 + 0.08, z0 + 0.96], slope = Math.atan2(rise, rn), L = Math.hypot(rise, rn) * (nS - 0.4), mid: V3 = [x0 - ((nS - 0.4) * rn) / 2, y - ((nS - 0.4) * rise) / 2 - 0.13, 0]
  const dip = (t: number) => -0.075 * Math.sin(Math.PI * t) ** 1.5, bow: [number, number][] = Array.from({ length: 13 }, (_, i) => [((i / 12) - 0.5) * L, dip(i / 12)])
  add(extrude([...bow.map(([a, b]): [number, number] => [a, b - 0.12]), ...bow.reverse().map(([a, b]): [number, number] => [a, b + 0.12])], 0.04, { grain: 'x' }), raw, zs.map((z, i) => ({ p: [mid[0], mid[1], z] as V3, r: [i ? 0.025 : -0.025, 0, slope] as V3 })), [0.362, 0.38])
  const tr: FieldItem[] = []; for (let i = 1; i < nS; i++) { if (i === 9) continue; const sag = i === 6 ? 0.09 : J() * 0.02; for (const q of [0, 1]) if (!(i === 4 && q)) tr.push({ p: [x0 - (i - 0.5) * rn + 0.06 - q * 0.13, y - i * rise + J() * 0.006 + dip(i / nS) * 1.15, (zs[0] + zs[1]) / 2], r: [sag, Math.PI / 2 + J() * 0.012, J() * 0.02] }) }
  add(box(zs[1] - zs[0] + 0.02, 0.036, 0.122, { bevel: 0.003 }), wood, tr.reverse(), [0.34, 0.366])
  const hp = [0, 5, 10, 13].map((i) => [x0 - i * rn - 0.05, y - i * rise] as [number, number]), hrail: FieldItem[] = []
  add(box(0.088, 1.2, 0.088, { bevel: 0.003, grain: 'y' }), wood, hp.slice(1).map(([x, yy], i) => ({ p: [x, yy + 0.3, zs[0] - 0.06] as V3, r: [0.05 - i * 0.03, 0, 0.05 * (i - 1)] as V3 })), [0.34, 0.355])
  for (const h of [0.86, 0.42]) hrail.push({ p: [(hp[0][0] + hp[3][0]) / 2, (hp[0][1] + hp[3][1]) / 2 + h, zs[0] - 0.02], r: [0, 0, slope + (h < 0.5 ? 0.012 : -0.006)], s: [Math.hypot(hp[0][0] - hp[3][0], hp[0][1] - hp[3][1]) + 0.1, 1, h < 0.5 ? 0.7 : 1] })
  add(box(1, 0.036, 0.12, { bevel: 0.003 }), wood, hrail, [0.325, 0.34])
  // left behind on it
  const gone: PartTiming = { out: [0.3, 0.322], to: [0, 1.1, -1.2] }, resin = m.plain({ color: '#cfccbf', rough: 0.55 })
  put(stage, out.resinChair(resin).group(stage), [4.35, y, -6.75], 2.75, gone, inner); put(stage, out.kettleGrill({ enamel: m.surface('rustEnamel'), steel: m.surface('galvanized', { color: '#8a7c70' }), dark: m.plain({ color: '#26221e', rough: 0.8 }) }).group(stage), [6.25, y, -6.95], 0.8, gone, inner)
  put(stage, out.planter(m.plain({ color: '#8d5238', rough: 0.9 }), m.surface('soil'), 0.34, 0.3, true).group(stage), [3.85, y, -7.25], 0, gone, inner)
  const twig: THREE.BufferGeometry[] = []; for (let i = 0; i < 16; i++) { const a = r() * 6.28, l = 0.14 + r() * 0.24, s = 0.1 + r() * 0.14; twig.push(tube([[Math.cos(a) * 0.05, 0.24, Math.sin(a) * 0.05], [Math.cos(a) * s * 0.7, 0.24 + l * 0.7, Math.sin(a) * s * 0.7], [Math.cos(a) * s * 1.5, 0.24 + l * 0.8, Math.sin(a) * s * 1.5]], 0.0025, { seg: 5, radial: 4 })) }
  put(stage, stage.mesh(merge(twig), m.plain({ color: '#6b5636', rough: 0.95 })), [3.85, y, -7.25], 0, gone, inner)
  // nothing but weeds and bare earth in its shade
  trodden(stage)
  const g = new Garden(during(stage, { out: [0.425, 0.44], to: [0, -0.5, 0] }), density), weed = ['#6d7a3a', '#7f8344', '#5c6b33', '#948a52']
  for (let i = 0; i < 46; i++) { const post = lean[i % 3], near = i < 24, a = r() * 6.28, d = 0.16 + r() * 0.34, x = near ? post[0] + Math.cos(a) * d * 1.3 : lerp(2.7, 6.6, r()), z = near ? z0 + 0.44 + Math.sin(a) * d : r() > 0.5 ? -7.85 - r() * 0.5 : -5.1 - r() * 0.3; if (!near && x > 3.2 && x < 5.9 && z > -6.5) continue; g.clump([x, GROUND, z], 0.16 + r() * 0.26, 0.3, i + 700, weed) }
  g.plant()
  // forgotten under it: warped plywood, a bucket, leftover lumber
  put(stage, stage.mesh(box(1.15, 0.9, 0.014, { bevel: 0.001 }), m.surface('subfloor', { color: '#a59a8c' })), [6.15, GROUND + 0.42, -5.25], 3.05, { ...gone }).rotation.x = -0.3
  put(stage, stage.mesh(merge([0, 1, 2].map((i) => at(box(2.1, 0.04, 0.09), 0, 0.03 + i * 0.042, i * 0.03, 0, i * 0.05))), raw), [2.6, GROUND, -5.35], 0.06, gone); put(stage, job.bucket(stage, '#c9c4b2'), [3.15, GROUND, -5.75], 0.4, gone)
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
}

// ---- demolition --------------------------------------------------------------------------------------

/** What was thrown off, lying on a tarp until it is hauled away */
function demolition(stage: Stage) {
  const m = stage.mats, r = rng(31), J = () => (r() - 0.5) * 2, haul: PartTiming = { out: [0.52, 0.55], to: [-3, 0.4, -2] }, n = 54
  const tarp = metricUV(new THREE.PlaneGeometry(3.6, 2.8, 30, 24).rotateX(-Math.PI / 2)), p = tarp.attributes.position as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) p.setY(i, 0.02 + 0.035 * Math.abs(Math.sin(p.getX(i) * 4 + p.getZ(i) * 2) * Math.cos(p.getZ(i) * 5 + p.getX(i))) * 1.2); tarp.computeVertexNormals()
  put(stage, stage.mesh(tarp, m.plain({ color: '#5d6b55', rough: 0.55, side: THREE.DoubleSide })), [PILE[0], GROUND + 0.05, PILE[1]], 0.12, { in: [0.3, 0.315], ...haul, grow: 0.2 })
  stage.field(box(1.7, 0.03, 0.135, { bevel: 0.002 }), m.surface('deckPainted'), Array.from({ length: n }, (_, i) => { const t = 0.318 + (i / n) * 0.1, d = 1 - i / n; return { p: [PILE[0] + J() * 0.75 * (0.4 + d), GROUND + 0.09 + (i / n) * 0.62, PILE[1] + J() * 0.5 * (0.4 + d)] as V3, r: [J() * 0.22, J() * 0.9 + 0.1, J() * 0.16] as V3, s: [0.6 + r() * 0.75, 1, i % 4 ? 1 : 0.4] as V3, in: [t, t + 0.004] as Win } }), { ...haul, uvJitter: [2.4, 0.6] })
}

// ---- structure ---------------------------------------------------------------------------------------

function frame(stage: Stage, L: Look) {
  const m = stage.mats, r = rng(3), xs: number[] = [X0 + 0.045]; for (let x = X0 + 0.4064; x < X1 - 0.2; x += 0.4064) xs.push(x); xs.push(X1 - 0.045)
  const concrete = m.surface('concrete', { k: [0.15, 0.08, 0, 0], color: '#e6e3dc' }), tubeM = m.surface('kraft', { color: '#c7a987' }), end = Z0 + 0.06, top = SOFFIT, ply = 0.038
  // footings: hole, spoil, form tube, pour, post base
  const spots: V3[] = POSTS.map((x) => [x, GROUND, BEAM_Z]); spots.push([-1.3, GROUND, STAIR.z[0] + 0.12], [-1.3, GROUND, STAIR.z[1] - 0.12])
  spots.forEach(([x, , z], i) => {
    const a = 0.446 + i * 0.003, k = i > 2 ? 0.8 : 1
    stage.add(stage.mesh(out.mound(0.44 * k, 0.26 * k, i), L.soil, [x + 0.62, GROUND, z + (i > 3 ? 0.55 : -0.5)]), { in: [a, a + 0.018], grow: 0.05, out: [0.72, 0.75], to: [0, -0.3, 0] })
    stage.add(stage.mesh(out.disc(0.24 * k, 0.012), m.plain({ color: '#17100b', rough: 1 }), [x, GROUND + 0.004, z]), { in: [a, a + 0.01], out: [0.72, 0.725], grow: 0.1 })
    stage.add(stage.mesh(extrude(ring(0.165 * k), 0.09, { holes: [ring(0.158 * k)] }).rotateX(-Math.PI / 2), tubeM, [x, GROUND + 0.005, z]), { in: [a + 0.02, a + 0.032], from: [0, 0.9, 0], out: [0.7, 0.71] })
    stage.add(stage.mesh(out.disc(0.158 * k, 0.05), concrete, [x, GROUND + 0.005, z]), { in: [a + 0.032, a + 0.04], from: [0, -0.2, 0] })
    stage.add(stage.mesh(merge([at(box(0.13, 0.01, 0.13), 0, 0, 0), at(box(0.005, 0.1, 0.12), 0.073 * k, 0.05, 0), at(box(0.005, 0.1, 0.12), -0.073 * k, 0.05, 0)]), L.zinc, [x, GROUND + 0.037, z]), { in: [a + 0.042, a + 0.05], from: [0, 0.3, 0] })
  })
  const y0 = GROUND + 0.045, post = (h: number, s = 0.14) => box(s, h, s, { bevel: 0.004, grain: 'y' }), wood = L.id === 'cedar' || L.id === 'classic' ? L.post : L.pt
  POSTS.forEach((x, i) => stage.add(stage.mesh(post(top - JH - y0), wood, [x, (top - JH + y0) / 2, BEAM_Z]), { in: stagger(i, 3, 0.496, 0.522, 0.5), from: [0, 0.5, -1.4], fromRot: [-0.9, 0, 0] }))
  // ledger, triple beam, joists with hangers, blocking, rim
  const lum = (g: THREE.BufferGeometry, t: PartTiming) => stage.add(stage.mesh(g, L.pt), t), uv = (): [number, number] => [r() * 2.4, r() * 0.6]
  lum(slab([X0 + 0.02, SOFFIT, Z1 - ply - 0.02], [X1 - 0.02, FRAME, Z1 - 0.02], { uv: uv() }), { in: [0.478, 0.494], from: [0, 0.2, -1.2] })
  stage.field(cyl(0.012, 0.012, 0.012, 6, 'z'), L.zinc, Array.from({ length: 30 }, (_, i) => ({ p: [X0 + 0.15 + Math.floor(i / 2) * 0.43, SOFFIT + (i % 2 ? 0.06 : 0.175), Z1 - ply - 0.027] as V3 })), { in: [0.492, 0.498], from: [0, 0, -0.3] })
  for (const k of [0, 1, 2]) lum(slab([X0 + 0.08, top - JH, BEAM_Z - 0.057 + k * ply], [X1 - 0.08, top, BEAM_Z - 0.0195 + k * ply], { uv: uv() }), { in: stagger(k, 3, 0.52, 0.54, 0.5), from: [0, 0.9, -0.5] })
  const nJ = xs.length, jw = (i: number): Win => stagger(i, nJ, 0.54, 0.602, 0.16)
  const deep = Z1 - 0.06 - end
  stage.field(box(ply, JH, deep, { bevel: 0.0025, grain: 'z' }), L.pt, xs.map((x, i) => ({ p: [x, (SOFFIT + FRAME) / 2, (end + Z1 - 0.06) / 2] as V3, in: jw(i), color: ['#ffffff', '#eee6d2', '#f7f2e4'][i % 3] })), { from: [0, 0.7, -1.6], uvJitter: [2.4, 0.6] })
  stage.field(merge([at(box(0.0025, 0.19, 0.05), 0.0205, 0, 0), at(box(0.0025, 0.19, 0.05), -0.0205, 0, 0), at(box(0.045, 0.0025, 0.05), 0, -0.096, 0), at(box(0.032, 0.19, 0.002), 0.036, 0, 0.026), at(box(0.032, 0.19, 0.002), -0.036, 0, 0.026)]), L.zinc, xs.slice(1, -1).map((x, i) => ({ p: [x, SOFFIT + 0.094, Z1 - 0.086] as V3, in: [jw(i + 1)[0] - 0.006, jw(i + 1)[0]] as Win })), { from: [0, 0, -0.3] })
  const gaps = xs.slice(1).map((x, i) => [(x + xs[i]) / 2, x - xs[i] - ply] as const)
  stage.field(box(1, JH - 0.005, ply, { bevel: 0.002 }), L.pt, gaps.map(([x, w], i) => ({ p: [x, (SOFFIT + FRAME) / 2, -6.85 + (i % 2 ? 0.02 : -0.02)] as V3, s: [w, 1, 1] as V3, in: stagger(i, gaps.length, 0.598, 0.618, 0.3) })), { from: [0, 0.4, 0], uvJitter: [2.4, 0.6] })
  lum(slab([X0 + 0.026, SOFFIT, end - ply], [X1 - 0.026, FRAME, end], { uv: uv() }), { in: [0.606, 0.622], from: [0, 0.3, -1] })
  // stair supports
  if (L.id !== 'classic') for (const z of [STAIR.z[0] + 0.12, STAIR.z[1] - 0.12]) stage.add(stage.mesh(post(1.16, 0.09), wood, [-1.3, y0 + 0.58, z]), { in: [0.612, 0.624], from: [0, -1, 0] })
}
const ring = (r: number, n = 40): [number, number][] => Array.from({ length: n }, (_, i) => [Math.cos((i / n) * 6.2832) * r, Math.sin((i / n) * 6.2832) * r])

// ---- boards, border, fascia, stairs ------------------------------------------------------------------

function surface(stage: Stage, L: Look) {
  const r = rng(19), W = PITCH - 0.0048, framed = !!L.border, b = framed ? PITCH : 0, mid = (X0 + X1) / 2, cy = Y - BT / 2, tone = ['#ffffff', '#f1ebe6', '#e6dfd9', '#faf6f2', '#dcd4cd'], rows = Math.floor((Z1 - 0.012 - (Z0 + b)) / PITCH + 0.02), z = (i: number) => Z1 - 0.012 - (i + 0.5) * ((Z1 - 0.012 - Z0 - b) / rows)
  const cols: [number, number][] = framed ? [[X0 + b, mid - PITCH / 2], [mid + PITCH / 2, X1 - b]] : [[X0, mid - 0.45], [mid - 0.45, X1]], len = cols[0][1] - cols[0][0] - 0.0048, items: FieldItem[] = []
  for (let i = 0; i < rows; i++) cols.forEach(([a, c], k) => { const jog = framed ? 0 : (i % 3) * 0.41, x0 = k ? a + jog : a, x1 = k ? c : c + jog; items.push({ p: [(x0 + x1) / 2, cy, z(i)], s: [(x1 - x0 - 0.0048) / len, 1, 1], in: stagger(i * 2 + k, rows * 2, 0.636, 0.716, 0.09), color: tone[Math.floor(r() * 5)] }) })
  stage.field(box(len, BT, W, { bevel: 0.0035 }), L.board, items, { from: [0, 0.55, -1.1], uvJitter: [3.6, 0.6] })
  if (L.border) {
    const B = (g: THREE.BufferGeometry, i: number, from: V3) => stage.add(stage.mesh(g, L.border!), { in: stagger(i, 5, 0.712, 0.736, 0.4), from }), o = { bevel: 0.0035 }, y: Win = [Y - BT, Y], g = 0.0024
    B(slab([mid - PITCH / 2 + g, y[0], Z0 + b + g], [mid + PITCH / 2 - g, y[1], Z1 - 0.012], { ...o, grain: 'z' }), 0, [0, 0.5, 0])
    for (const [i, [a, c]] of [[X0, X0 + b], [X1 - b, X1]].entries()) B(mitred(c - a - g, Z1 - 0.012 - Z0, i === 0).translate((a + c) / 2, cy, 0), i + 1, [i ? 1 : -1, 0.2, 0])
    B(mitredFront(X1 - X0, b - g).translate(0, cy, 0), 3, [0, 0.2, -1])
  }
  // fascia hides the rim
  const F = (g: THREE.BufferGeometry, i: number, from: V3) => stage.add(stage.mesh(g, L.fascia), { in: stagger(i, 3, 0.736, 0.752, 0.5), from }), fy: Win = [SOFFIT - 0.045, FRAME - 0.001], t = 0.019
  F(slab([X0 + 0.006, fy[0], Z0 + 0.003], [X1 - 0.006, fy[1], Z0 + 0.003 + t]), 0, [0, 0, -0.8]); F(slab([X1 - 0.006 - t, fy[0], Z0 + 0.02], [X1 - 0.006, fy[1], Z1 - 0.026], { grain: 'z' }), 1, [0.8, 0, 0]); F(slab([X0 + 0.006, fy[0], Z0 + 0.02], [X0 + 0.006 + t, fy[1], Z1 - 0.026], { grain: 'z' }), 2, [-0.8, 0, 0])
  out.stairs(stage, { x: X0, y: Y, z: STAIR.z, n: STAIR.n, rise: STAIR.rise, run: STAIR.run, tread: L.board, riser: L.riser, skirt: L.fascia, frame: L.pt, led: L.kit.step ? L.lights.step : undefined, t: [[0.622, 0.644], [0.716, 0.758], [0.754, 0.768]] })
}
/** Side board of the picture frame, mitred at the outer end. Centred on x, world z. */
function mitred(w: number, len: number, west: boolean) { const h = w / 2, s = west ? 1 : -1, g = extrude([[-h, -Z1 + 0.012], [h, -Z1 + 0.012], [h, -Z0 - (s > 0 ? w : 0)], [-h, -Z0 - (s > 0 ? 0 : w)]], BT, { bevel: 0.003 }); void len; g.rotateX(-Math.PI / 2); return metricUV(g, 'z') }
function mitredFront(w: number, d: number) { const g = extrude([[X0, -Z0], [X0 + d, -Z0 - d], [X0 + w - d, -Z0 - d], [X0 + w, -Z0]], BT, { bevel: 0.003 }); g.rotateX(-Math.PI / 2); return metricUV(g, 'x', [0.7, 0.21]) }

// ---- railings ----------------------------------------------------------------------------------------

function rails(stage: Stage, L: Look) {
  const e = 0.062, xs = [X0 + e, X0 + e + (X1 - X0 - 2 * e) / 3, X1 - e - (X1 - X0 - 2 * e) / 3, X1 - e], zn = Z0 + e, zh = Z1 - 0.075, sz = STAIR.z[1] + 0.02, zm = (zn + zh) / 2, pw = (i: number): Win => stagger(i, 12, 0.758, 0.784, 0.3)
  const posts: out.RailPost[] = [...xs.map((x): V3 => [x, Y, zn]), [X1 - e, Y, zm] as V3, [X1 - e, Y, zh] as V3, [X0 + e, Y, zh] as V3, [X0 + e, Y, (zh + sz) / 2] as V3, [X0 + e, Y, sz] as V3].map((p, i) => ({ p, in: pw(i) }))
  const w = (i: number, a = 0.782, b = 0.806): Win => stagger(i, 11, a, b, 0.4), f = (i: number): Win => stagger(i, 11, 0.797, 0.838, 0.35), P = posts.map((q) => q.p), run = (a: V3, b: V3, i: number, lift = 0): out.RailRun => ({ a, b, in: w(i), infillIn: f(i), lift })
  const runs = [run(P[0], P[1], 0), run(P[1], P[2], 1), run(P[2], P[3], 2), run(P[3], P[4], 3), run(P[4], P[5], 4), run(P[6], P[7], 5), run(P[7], P[8], 6)]
  // stair rails: newels stand on treads, rails follow the slope
  const { n, run: rn, rise } = STAIR, foot = (i: number, z: number): V3 => [X0 - (i - 0.5) * rn, Y - i * rise, z], rowsZ: Win = [STAIR.z[0] + 0.05, STAIR.z[1] - 0.06]
  rowsZ.forEach((z, k) => {
    const mids = [7, n - 1].map((i) => foot(i, z)), top: V3 = [X0 + e, Y, z], start: V3 = [top[0], Y + 0.12, z]; mids.forEach((p, i) => posts.push({ p, in: pw(9 + i + k), h: i ? undefined : 1.12 }))
    // the slope line runs along the nosings, a little above the newel feet
    const line = (p: V3): V3 => [p[0], Y - ((X0 - p[0]) / rn) * rise + 0.02, z]
    runs.push(run([start[0], line(start)[1], z], line(mids[0]), 7 + k * 2), run(line(mids[0]), line(mids[1]), 8 + k * 2))
    if (k) return
  })
  out.railing(stage, L.rail, posts, runs)
}

// ---- under the deck ------------------------------------------------------------------------------------

function below(stage: Stage, L: Look) {
  const r = rng(23), door = { x: [3.4, 5.8] as Win, z: -5.95 }, wrapW: Win = [0.752, 0.77], trim = L.wrap ? L.fascia === L.white ? L.white : L.black : null
  if (trim) {
    const yb = SOFFIT - JH, g = [slab([X0 + 0.06, yb - 0.02, BEAM_Z - 0.08], [X1 - 0.06, SOFFIT, BEAM_Z - 0.061]), slab([X0 + 0.06, yb - 0.02, BEAM_Z + 0.061], [X1 - 0.06, SOFFIT, BEAM_Z + 0.08]), slab([X0 + 0.06, yb - 0.039, BEAM_Z - 0.08], [X1 - 0.06, yb - 0.02, BEAM_Z + 0.08])]
    stage.add(stage.mesh(merge(g), trim), { in: [0.766, 0.78], from: [0, -0.4, -0.4] })
    POSTS.forEach((x, i) => { const a = GROUND + 0.02, b = yb - 0.039, c = [at(box(0.19, b - a, 0.19, { bevel: 0.004 }), 0, (a + b) / 2, 0), at(box(0.235, 0.17, 0.235, { bevel: 0.006 }), 0, a + 0.085, 0), at(box(0.215, 0.022, 0.215, { bevel: 0.006 }), 0, a + 0.18, 0), at(box(0.22, 0.09, 0.22, { bevel: 0.006 }), 0, b - 0.045, 0), at(box(0.205, 0.02, 0.205, { bevel: 0.005 }), 0, b - 0.11, 0)]; stage.add(stage.mesh(merge(c), trim, [x, 0, BEAM_Z]), { in: stagger(i, 3, ...wrapW, 0.5), from: [0, 0, -0.7] }) })
    for (const z of [STAIR.z[0] + 0.12, STAIR.z[1] - 0.12]) stage.add(stage.mesh(at(box(0.12, 1.18, 0.12, { bevel: 0.004 }), 0, 0.59, 0), trim, [-1.3, GROUND + 0.01, z]), { in: wrapW, from: [0, 0, -0.5] })
    // boarded soffit keeps the patio dry
    const n = 38, w = (X1 - X0 - 0.06) / n; stage.field(box(w - 0.003, 0.012, 1, { bevel: 0.0025, grain: 'z' }), trim === L.black ? L.patio.wood : L.white, [[Z0 + 0.03, BEAM_Z - 0.08], [BEAM_Z + 0.08, Z1 - 0.03]].flatMap(([a, b], k) => Array.from({ length: n }, (_, i) => ({ p: [X0 + 0.03 + (i + 0.5) * w, SOFFIT - 0.008, (a + b) / 2] as V3, s: [1, 1, b - a] as V3, in: stagger(i + k * 6, n + 6, 0.776, 0.798, 0.3) }))), { from: [0, -0.4, 0] })
    stage.field(out.disc(0.045, 0.008, 24), L.lights.step, [1.6, 3.0, 4.6, 6.0].flatMap((x) => [-7.6, -5.9].map((z) => ({ p: [x, SOFFIT - 0.02, z] as V3 }))), { in: [0.86, 0.865], castShadow: false })
  }
  // bluestone on a gravel bed, stepping round the basement door landing
  const gravel = (a: V3, b: V3) => slab(a, b, { bevel: 0.004 }), top = GROUND + 0.012; stage.add(stage.mesh(merge([gravel([X0 - 0.12, GROUND - 0.1, Z0 - 0.12], [X1 + 0.08, top, door.z]), gravel([X0 - 0.12, GROUND - 0.1, door.z], [door.x[0], top, Z1 - 0.03]), gravel([door.x[1], GROUND - 0.1, door.z], [X1 + 0.08, top, Z1 - 0.03])]), L.gravel), { in: [0.758, 0.775], from: [0, -0.06, 0] })
  if (L.kit.pergola) lower(stage, L)
  const pr = rng(77), slabG = extrude(Array.from({ length: 8 }, (_, i): [number, number] => { const a = (i / 8) * 6.2832 + pr() * 0.3, d = 0.27 + pr() * 0.05; return [Math.cos(a) * d, Math.sin(a) * d * 0.8] }), 0.05, { bevel: 0.009 }); slabG.rotateX(-Math.PI / 2)
  stage.field(metricUV(slabG), L.stone, PATH.map(([a, b], i) => ({ p: [a, GROUND - 0.002, b] as V3, r: [0, i * 2.1, 0] as V3, s: 0.92 + pr() * 0.2, color: ['#ffffff', '#e3e4e2', '#efe6da'][i % 3], in: stagger(i, PATH.length, 0.796, 0.822, 0.4) })), { from: [0, 0.35, 0], uvJitter: [1.8, 1.8] })
  // landing slabs at the foot of the stairs
  const fx = X0 - (STAIR.n - 1) * STAIR.run; stage.field(box(0.7, 0.07, 0.86, { bevel: 0.008 }), L.stone, [0, 1].flatMap((i) => [0, 1].map((j) => ({ p: [fx - 0.33 - i * 0.71, GROUND - 0.004, -8.73 + j * 0.87] as V3, color: ['#ffffff', '#e3e4e2', '#d3d6d6', '#efe6da'][i + j * 2] }))), { in: [0.79, 0.81], from: [0, 0.4, 0], uvJitter: [1.8, 1.8] })
  if (!L.kit.lounge) return
  const pave: FieldItem[] = [], tint = ['#ffffff', '#e3e4e2', '#d3d6d6', '#efe6da', '#cfd4d8']
  for (let k = 0, z = -8.98; z < Z1 - 0.1; k++) { const d = [0.61, 0.46, 0.61, 0.46, 0.89 - 0.0][k] ?? 0.53, near = z + 0.05 > door.z; for (let x = X0 + 0.12 - (k % 2) * 0.2; x < X1 - 0.1;) { let w = 0.46 + Math.floor(r() * 4) * 0.153; const a = Math.max(x, X0 + 0.06); if (near && a < door.x[0] && a + w > door.x[0]) w = door.x[0] - a; if (near && a >= door.x[0] - 0.01 && a < door.x[1]) { x = door.x[1]; continue } const e = Math.min(a + w, X1 - 0.02), dd = Math.min(d, Z1 - 0.06 - z); if (e - a > 0.12) pave.push({ p: [(a + e) / 2, top + 0.008 + r() * 0.003, z + dd / 2], s: [(e - a - 0.012) / 0.6, 1, (dd - 0.012) / 0.6], in: stagger(k * 6 + Math.round(x), 48, 0.772, 0.812, 0.3), color: tint[Math.floor(r() * 5)] }); x = a + w } z += d }
  stage.field(box(0.6, 0.05, 0.6, { bevel: 0.006 }), L.stone, pave, { from: [0, 0.35, 0], uvJitter: [1.8, 1.8] })
}
/** Second level: a low platform in the sun beyond the patio, around a stone fire pit */
function lower(stage: Stage, L: Look) {
  const { x0, x1, z0, z1, y } = LOW, r = rng(41), b = PITCH, W = PITCH - 0.0048, n = Math.floor((z1 - z0 - 2 * b) / PITCH), step = (z1 - z0 - 2 * b) / n, len = (x1 - x0 - 2 * b) / 2, border = L.border ?? L.board, by = y - BT / 2, soon = during(stage, { in: [0.775, 0.8], from: [0, 0.4, 0] })
  soon.field(box(len - 0.005, BT, W, { bevel: 0.0035 }), L.board, Array.from({ length: n * 2 }, (_, i) => ({ p: [x0 + b + len * ((i % 2) + 0.5), by, z0 + b + ((i >> 1) + 0.5) * step] as V3, in: stagger(i, n * 2, 0.778, 0.806, 0.2), color: ['#ffffff', '#f1ebe6', '#e6dfd9', '#faf6f2'][Math.floor(r() * 4)] })), { uvJitter: [3.6, 0.6] })
  soon.add(stage.mesh(merge([slab([x0, y - BT, z0], [x1, y, z0 + b - 0.004], { bevel: 0.0035 }), slab([x0, y - BT, z1 - b + 0.004], [x1, y, z1], { bevel: 0.0035 }), slab([x0, y - BT, z0 + b], [x0 + b - 0.004, y, z1 - b], { bevel: 0.0035, grain: 'z' }), slab([x1 - b + 0.004, y - BT, z0 + b], [x1, y, z1 - b], { bevel: 0.0035, grain: 'z' })]), border))
  soon.add(stage.mesh(merge([slab([x0 + 0.02, GROUND - 0.1, z0 + 0.02], [x1 - 0.02, y - BT, z0 + 0.04]), slab([x0 + 0.02, GROUND - 0.1, z1 - 0.04], [x1 - 0.02, y - BT, z1 - 0.02]), slab([x0 + 0.02, GROUND - 0.1, z0 + 0.03], [x0 + 0.04, y - BT, z1 - 0.03], { grain: 'z' }), slab([x1 - 0.04, GROUND - 0.1, z0 + 0.03], [x1 - 0.02, y - BT, z1 - 0.03], { grain: 'z' })]), L.fascia))
  const c = FIRE; put(stage, out.stonePit(stage, { stone: stage.mats.surface('fieldstone'), cap: L.stone, dark: L.dark, rock: stage.mats.plain({ color: '#4a4540', rough: 0.9 }), fire: L.lights.fire }), c, 0.2, { in: [0.845, 0.86], from: [0, 0.5, 0] })
  for (const [i, a] of [2.65, 3.75, 5.75, 0.35].entries()) put(stage, out.adirondack(L.patio.wood).group(stage), [c[0] + Math.sin(a) * 1.32, y, c[2] + Math.cos(a) * 1.18], a + Math.PI, { in: [0.852 + i * 0.004, 0.872 + i * 0.004], from: [0, 0.6, 0] })
}

// ---- furniture, planting, lights -----------------------------------------------------------------------

function furnish(stage: Stage, L: Look, density: number) {
  const m = stage.mats, { patio: P, lights } = L, from: V3 = [0, 0.7, 0], t = (i: number): PartTiming => ({ in: [0.842 + i * 0.005, 0.862 + i * 0.005], from })
  const china = m.plain({ color: '#f3f0e8', rough: 0.22 })
  if (L.kit.lounge) lounge(stage, L, t)
  else {
    // the simple version: two chairs and a crate to share
    for (const [x, q] of [[1.75, 0.3], [3.05, -0.25]]) put(stage, out.adirondack(m.plain({ color: '#e9e7e0', rough: 0.5 })).group(stage), [x, Y, -6.3], Math.PI + q, t(1))
    put(stage, out.patioTable(P, 0.5, 0.5, 0.42).group(stage), [2.4, Y, -6.55], 0.1, t(2))
  }
  // dining under the umbrella
  const tb = new Parts(), C: [number, number, number][] = [[4.82, -8.5, 0.06], [5.62, -8.48, -0.05], [4.85, -6.93, Math.PI + 0.07], [5.65, -6.9, Math.PI - 0.12], [4.02, -7.72, Math.PI / 2 + 0.1]]
  tb.put(out.patioTable(P)); const set = out.setting({ china, cloth: m.surface('linen', { color: '#8b9a8c' }), steel: L.steel }), h = 0.745; for (const [x, z, q] of [[-0.42, -0.29, 0], [0.38, -0.29, 0], [-0.42, 0.29, Math.PI], [0.38, 0.29, Math.PI], [-0.74, 0, Math.PI / 2]]) tb.put(set, [x, h, z], q)
  const bowl = new Parts(); bowl.add(m.plain({ color: '#6f7f72', rough: 0.4 }), new THREE.LatheGeometry([[0, 0.01], [0.06, 0.01], [0.13, 0.07], [0.135, 0.075], [0.125, 0.07], [0.05, 0.022], [0, 0.02]].map(([a, b]) => new THREE.Vector2(a, b)), 32)); for (let i = 0; i < 6; i++) bowl.add(m.plain({ color: '#e0b22e', rough: 0.45 }), at(new THREE.SphereGeometry(0.033, 16, 12), Math.cos(i * 1.25) * 0.06 * (i ? 1 : 0), 0.055 + (i ? 0 : 0.03), Math.sin(i * 1.25) * 0.06 * (i ? 1 : 0), 0, i, 0)); tb.put(bowl, [0.62, h, 0.02])
  const TB: V3 = [5.2, Y, -7.7]; put(stage, tb.group(stage), TB, 0, t(4)); const ch = out.patioDiningChair(P), all = new Parts(); C.forEach(([x, z, q]) => all.put(ch, [x - TB[0], 0, z - TB[2]], q)); put(stage, all.group(stage), TB, 0, t(5))
  stage.field(new THREE.LatheGeometry([[0.001, 0.002], [0.032, 0.002], [0.034, 0.006], [0.005, 0.012], [0.004, 0.09], [0.02, 0.11], [0.036, 0.14], [0.036, 0.165], [0.03, 0.21]].map(([a, b]) => new THREE.Vector2(a, b)), 20), m.glass({ tint: '#f2f6f5', opacity: 0.22 }), [[-0.24, -0.17], [0.56, -0.18], [-0.6, 0.17], [0.2, 0.16]].map(([x, z]) => ({ p: [TB[0] + x, Y + h, TB[2] + z] as V3 })), { in: [0.872, 0.88], from: [0, 0.2, 0] })
  if (L.kit.umbrella) put(stage, out.umbrella({ cloth: m.surface('linen', { color: L.kit.umbrella, side: THREE.DoubleSide, scale: 0.6 }), pole: m.surface('oakNatural', { color: '#c99f74' }), base: L.dark }).group(stage), TB, 0.2, { in: [0.868, 0.89], from: [0, 1.6, 0] })
  if (L.kit.lounge) put(stage, out.gasGrill({ steel: L.steel, dark: L.dark, knob: L.black }).group(stage), [6.48, Y, -6.02], -Math.PI / 2, t(6)); else put(stage, out.kettleGrill({ enamel: m.plain({ color: '#141516', rough: 0.22 }), steel: L.steel, dark: L.dark }).group(stage), [6.4, Y, -6.0], -1.2, t(6))
  // under the deck
  if (L.kit.lounge) { const adi = m.plain({ color: '#e9e7e0', rough: 0.5 }); put(stage, out.adirondack(adi).group(stage), [1.75, GROUND + 0.045, -7.5], Math.PI + 0.3, t(1)); put(stage, out.adirondack(adi).group(stage), [2.8, GROUND + 0.045, -7.6], Math.PI - 0.25, t(2)) }
  // coach lights either side of the kitchen window
  for (const x of COACH) put(stage, out.wallLantern({ iron: L.black, glow: lights.coach, glass: m.glass({ opacity: 0.18 }) }).group(stage), [x, 1.78, Z1 - 0.018], Math.PI, { in: [0.85, 0.862], from: [0, 0, -0.4] })
  // cafe lights
  const sl = during(stage, { in: [0.872, 0.89], from: [0, 0.5, 0] }), hook = (x: number): V3 => [x, 2.95, Z1 - 0.03]
  if (L.kit.pergola) { const f = (x: number, z: number): V3 => [x, Y + 2.5, z]; out.stringLights(sl, [[f(0.95, -5.0), f(1.9, -8.8)], [f(1.9, -8.8), f(2.9, -5.0)], [f(2.9, -5.0), f(3.95, -8.8)]], { cord: L.dark, bulb: lights.bulb }, 0.2) }
  else if (L.kit.lights) {
    const a: V3 = [X0 + 0.15, Y + 2.62, Z0 + 0.15], b: V3 = [2.71, Y + 2.62, Z0 + 0.15]
    sl.add(stage.mesh(merge([a, b].map((q) => at(cyl(0.019, 0.019, 2.66, 14), q[0], Y + 1.33, q[2]))), L.black)); out.stringLights(sl, [[hook(0.95), a], [a, hook(3.95)], [hook(3.95), b]], { cord: L.dark, bulb: lights.bulb })
  }
  planting(during(stage, { in: [0.846, 0.866], from: [0, 0.35, 0] }), L, density)
}

/** Sectional around a fire table, back to the house; the premium version puts it under a pergola and moves the fire downstairs */
function lounge(stage: Stage, L: Look, t: (i: number) => PartTiming) {
  const m = stage.mats, { patio: P, lights } = L
  put(stage, stage.mesh(box(2.8, 0.009, 2.3, { bevel: 0.002 }), m.surface('flatweave')), [2.6, Y + 0.005, -6.72], 0, t(0))
  put(stage, out.patioSectional(P, 2.85, 2.12).group(stage), [3.72, Y, -4.99], Math.PI, t(1)); put(stage, out.patioChair(P).group(stage), [3.35, Y, -7.95], -0.3, t(3)); put(stage, out.patioChair(P).group(stage), [2.35, Y, -8.0], 0.2, t(3.6))
  if (L.kit.pergola) {
    out.pergola(stage, { x: [0.84, 4.12], z: [-8.95, Z1 - 0.02], y: Y, h: 2.42 }, L.black, P.wood, [0.815, 0.842])
    const tb = new Parts(); tb.put(out.patioTable(P, 1.3, 0.72, 0.38)); tb.add(L.cast, at(cyl(0.07, 0.055, 0.12, 28, 'y', 0.006), -0.32, 0.44, 0.08)); tb.add(L.dark, at(box(0.44, 0.02, 0.3, { bevel: 0.006 }), 0.22, 0.392, 0)); put(stage, tb.group(stage), [2.75, Y, -6.68], 0, t(2))
  } else put(stage, out.fireTable(stage, { stone: L.cast, dark: L.dark, rock: m.plain({ color: '#4a4540', rough: 0.9 }), fire: lights.fire }), [2.75, Y, -6.68], 0, t(2))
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

function site(stage: Stage) {
  const m = stage.mats, pt = m.surface('ptLumber'), t = (a: number, b: number): PartTiming => ({ in: [a, a + 0.018], out: [b, b + 0.018], from: [0, 0.6, 0], to: [0, 0.7, 0] }), on = GROUND + 0.05
  const lumber = (n: number, k: number, len: number, w: number, th: number, mat: LitMaterial) => { const r = rng(n * 7), g: THREE.BufferGeometry[] = []; for (let y = 0; y < k; y++) for (let x = 0; x < n; x++) g.push(at(box(len, th - 0.002, w - 0.003, { bevel: 0.002, uv: [r() * 2, r() * 0.5] }), (r() - 0.5) * 0.08, 0.09 + (y + 0.5) * th, (x - n / 2) * w)); for (const x of [-0.35, 0.35]) g.push(at(box(0.09, 0.09, n * w), x * len, 0.045, 0)); return stage.mesh(merge(g), mat) }
  put(stage, lumber(4, 6, 4.2, 0.24, 0.04, pt), [8.9, on, -11.6], 0.25, t(0.45, 0.62)); put(stage, lumber(5, 7, 3.6, 0.142, 0.027, m.surface('capstock')), [-0.6, on, -12.2], 0.1, t(0.57, 0.72))
  put(stage, out.wheelbarrow({ tray: m.plain({ color: '#2c5b46', rough: 0.5, side: THREE.DoubleSide }), wood: m.surface('pine'), dark: m.plain({ color: '#1d1e20', rough: 0.7 }), load: m.surface('concrete', { k: [0.15, 0.08, 0, 0] }) }).group(stage), [2.5, on, -10.3], 0.5, t(0.45, 0.6)); put(stage, out.holeDigger({ wood: m.surface('pine'), steel: m.surface('galvanized') }).group(stage), [4.1, on + 0.02, -8.95], 0.4, t(0.445, 0.48))
  put(stage, job.ladder(stage, 2.4), [5.2, on, -9.7], 0.15, t(0.5, 0.66)); put(stage, job.sawhorses(stage, 1.7, 'lumber'), [8.6, on, -8.6], 1.2, t(0.5, 0.72)); put(stage, job.bucket(stage), [1.9, on, -9.6], 0, t(0.46, 0.6)); put(stage, job.toolBag(stage), [2.9, on, -9.5], 0.6, t(0.5, 0.64))
  put(stage, job.drill(stage), [5.6, Y - 0.02, -5.2], 0.7, { in: [0.65, 0.66], out: [0.735, 0.745], from: [0, 0.3, 0], to: [0, 0.4, 0] })
}

/** Warm windows in the rest of the house once the lights come on */
function evening(stage: Stage) { let was = 0; stage.tween((p) => { const k = Math.round(0.45 * smooth(seg(p, 0.89, 0.97)) * 20) / 20, house = stage.group.parent?.children.find((o) => o.name === 'exterior'); if (k !== was && house) { was = k; setHouseGlow(house, k) } }) }

/**
 * Nothing grows under a deck: flatten the lawn blades of the exterior scene that would poke through the bare patch, and
 * later through the patio, the stepping stones and the lower deck. (The exterior scene does not know about this deck.)
 */
function mow(stage: Stage, L: Look) {
  let lawn = null as THREE.InstancedMesh | null, full: Float32Array | undefined, was = -1
  const now: number[] = [], later: number[] = [], M = new THREE.Matrix4()
  const shade = (x: number, z: number) => { const [a, b] = bare(Math.atan2((z - BARE.z) / 1.5, (x - BARE.x) / 2.05)); return Math.hypot(x - BARE.x, z - BARE.z) < Math.hypot(a - BARE.x, b - BARE.z) * (0.8 + 0.12 * Math.sin(x * 23) * Math.cos(z * 19)) }
  const built = (x: number, z: number) => (x > X0 - 0.2 && x < X1 + 0.2 && z > Z0 - 0.2 && z < Z1) || (x > -4.85 && x < -3 && z > -9.4 && z < -7.2) || (x > -3 && x < 0.5 && z > -9.95 && z < -7.45) || PATH.some(([a, b]) => Math.hypot(x - a, z - b) < 0.27) || (L.kit.pergola && x > LOW.x0 - 0.1 && x < LOW.x1 + 0.1 && z > LOW.z0 - 0.45 && z < LOW.z1)
  stage.tween((p) => {
    if (!lawn) {
      lawn = (stage.group.parent?.children.find((o) => o.name === 'exterior')?.getObjectByName('foliage-blade') ?? null) as THREE.InstancedMesh | null; if (!lawn) return
      for (let i = 0; i < lawn.count; i++) { lawn.getMatrixAt(i, M); const x = M.elements[12], z = M.elements[14]; if (M.elements[13] > GROUND + 0.2) continue; if (shade(x, z)) now.push(i); else if (built(x, z)) later.push(i) }
      full = (lawn.instanceMatrix.array as Float32Array).slice(); later.sort((a, b) => full![b * 16 + 12] - full![a * 16 + 12])
    }
    // the turf comes off from east to west just before the gravel goes down
    const upTo = Math.round(later.length * Math.round(seg(p, 0.738, 0.766) * 20) / 20); if (upTo === was) return
    const A = lawn.instanceMatrix.array, cut = (i: number, on: boolean) => { for (let k = 0; k < 12; k++) A[i * 16 + k] = on ? 0 : full![i * 16 + k] }
    if (was < 0) now.forEach((i) => cut(i, true))
    later.forEach((i, n) => cut(i, n < upTo)); was = upTo; lawn.instanceMatrix.needsUpdate = true
  })
}
