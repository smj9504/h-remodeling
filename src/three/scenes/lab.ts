import { box, cyl, softBox, wall, lathe, type V3 } from '../kit/geo'
import { stagger } from '../engine/stage'
import type { BuildContext, SceneDef, SceneInstance } from '../engine/types'
import { batts, casing, ceilingSkin, canLight, drywallSheets, floorSkin, jamb, panel, PROFILES, sheathing, skin, studs, trimRun, wallFrame, windowUnit, doorSlab, plate, type Opening, type Room6 } from '../kit/envelope'
import { blueprint } from '../kit/blueprint'
import * as job from '../kit/jobsite'
import * as demo from '../kit/demolition'
import { RECIPES, type RecipeName } from '../engine/recipes'

/** Small test room used to judge materials and lighting while developing. Not shown on the site. */
export const lab: SceneDef = {
  id: 'lab',
  room: [-2.5, 0, -2, 2.5, 2.6, 2],
  build({ mats, stage, style }) {
    if (style === 'story') return story(mats, stage)
    if (style === 'demo') return wreck(mats, stage)
    if (style) return swatches(mats, stage, +style)
    const m = mats
    const paint = m.surface('drywall', { color: '#dcd8cf' })
    const add = (g: ReturnType<typeof box>, mat: Parameters<typeof stage.mesh>[1], p: V3, r: V3 = [0, 0, 0]) => stage.add(stage.mesh(g, mat, p, r))
    add(wall(5, 2.6, 0.14, [[1.4, 0.9, 3.4, 2.2]]), paint, [-2.5, 0, -2.07])
    add(wall(5, 2.6, 0.14), paint, [-2.5, 0, 2.07])
    add(box(0.14, 2.6, 4.28, { bevel: 0 }), m.surface('marbleGreige'), [-2.57, 1.3, 0])
    add(box(0.14, 2.6, 4.28, { bevel: 0 }), paint, [2.57, 1.3, 0])
    add(box(5.28, 0.12, 4.28, { bevel: 0 }), m.surface('drywall', { color: '#f1efea' }), [0, 2.66, 0])
    const n = 27, items = []
    for (let r = 0; r < n; r++) for (let k = -1; k < 3; k++) { const L = 1.8, x = -2.5 + k * L + ((r * 0.67) % L); items.push({ p: [x, -0.01, -2 + (r + 0.5) * (4 / n)] as V3, in: stagger(r * 4 + k, n * 4, 0.0, 0.5), from: [0, 0.6, 0] as V3, color: ['#ffffff', '#efe6da', '#f8f2ea'][(r * 7 + k * 3 + 9) % 3] }) }
    stage.field(box(1.798, 0.02, 4 / n - 0.0012, { bevel: 0.0012 }), m.surface('oakWhite', { rough: 0.8 }), items, { uvJitter: [2.4, 0.6] })
    stage.add(stage.mesh(box(1.8, 0.8, 0.55), m.surface('oakNatural'), [-1.1, 0.42, -1.7]))
    stage.add(stage.mesh(box(1.84, 0.03, 0.58, { bevel: 0.003 }), m.surface('quartzWhite'), [-1.1, 0.835, -1.7]))
    stage.add(stage.mesh(softBox(1.7, 0.42, 0.85, 0.1), m.surface('boucle', { color: '#e9e2d6', sheen: 0.4 }), [1.2, 0.25, 0.9], [0, -0.5, 0]))
    stage.add(stage.mesh(lathe([[0, 0], [0.09, 0], [0.13, 0.08], [0.1, 0.24], [0.05, 0.3], [0.06, 0.34], [0.045, 0.34], [0.03, 0.3]]), m.plain({ color: '#e8e4dc', rough: 0.25, clearcoat: 0.6 }), [-1.6, 0.85, -1.7]))
    stage.add(stage.mesh(cyl(0.012, 0.012, 0.5, 20), m.surface('brushed', { color: '#d8a85a' }), [-0.7, 1.1, -1.8]))
    stage.add(stage.mesh(box(1.8, 0.012, 0.012), m.plain({ color: '#000', emissive: '#ffb765', emissiveIntensity: 14 }), [-1.1, 1.9, -1.99]))
    const names = ['brick', 'cmu', 'concrete', 'osb', 'oakHoney', 'walnut', 'shingle', 'epoxyFlake', 'fiberglass', 'graniteOld'] as const
    names.forEach((k, i) => stage.add(stage.mesh(box(0.42, 0.42, 0.03), m.surface(k), [-1.05 + (i % 5) * 0.52, 1.25 + Math.floor(i / 5) * 0.55, 1.97], [0, Math.PI, 0])))
    return {
      camera: [{ p: 0, pos: [1.9, 1.5, 1.7], look: [-0.9, 0.9, -1.2], fov: 52, blur: 0.2, exposure: 1.6 }, { p: 1, pos: [1.2, 1.4, 1.5], look: [-1, 0.9, -1.6], fov: 48, exposure: 1.6 }],
      lamps: () => [{ pos: [0.6, 2.55, 0.2], target: [0.6, 0, 0.2], intensity: 12, shadow: true, angle: 1 }, { pos: [-1.1, 2.55, -1], target: [-1.1, 0.4, -1.5], intensity: 10, shadow: true }],
      sun: () => ({ dir: [0.35, 0.55, -0.75], day: 0.7 }),
      stills: { back: { p: 1, pos: [0, 1.5, -1.6], look: [0, 1.45, 2], fov: 50, exposure: 1.6 } },
    }
  },
}

/** Every surface recipe on a board, lit from the side to show relief. */
function swatches(m: BuildContext['mats'], stage: BuildContext['stage'], page: number): SceneInstance {
  const names = (Object.keys(RECIPES) as RecipeName[]).slice(page * 12 - 12, page * 12)
  names.forEach((k, i) => stage.add(stage.mesh(box(0.98, 0.98, 0.03), m.surface(k), [-1.5 + (i % 4) * 1, 2.1 - Math.floor(i / 4) * 1, 0])))
  console.warn('swatches: ' + names.join(', '))
  return { camera: [{ p: 0, pos: [0, 1.1, 4.3], look: [0, 1.1, 0], fov: 40, exposure: 0.75, blur: 0 }], lamps: () => [], sun: () => ({ dir: [-0.75, 0.6, 0.75], day: 1, intensity: 6 }) }
}

/** Shared-kit check: one wall goes old -> design -> demo -> studs -> drywall -> paint. */
function story(m: BuildContext['mats'], stage: BuildContext['stage']): SceneInstance {
  const R: Room6 = [-2.5, 0, -2, 2.5, 2.6, 2], win: Opening = [2.9, 0.95, 4.1, 2.2], door: Opening = [0.4, 0, 1.25, 2.05]
  const white = m.plain({ color: '#f4f3ef', rough: 0.4 }), paint = m.surface('drywall', { color: '#e7e4dc' })
  stage.add(floorSkin(stage, R, m.surface('subfloor'), -0.012)); stage.add(ceilingSkin(stage, R, m.surface('drywall', { color: '#f3f1ec' })))
  for (const side of ['n', 's', 'e', 'w'] as const) {
    const f = wallFrame(stage, R, side), ops = side === 'n' ? [win] : side === 'w' ? [door] : []
    sheathing(stage, f, m.surface('osb'), ops)
    if (side === 's' || side === 'e') { f.g.add(skin(stage, panel(f.w, f.h, ops), paint)); continue }
    const old = skin(stage, panel(f.w, f.h, ops, 0.001), m.surface('wallpaperOld')); stage.wipe(old, { dir: [0, 1, 0], range: [0, 2.6], out: [0.35, 0.45] }, f.g)
    studs(stage, f, { openings: ops, in: [0.4, 0.55], coveredAt: 0.86 }); batts(stage, f, { openings: ops, in: [0.55, 0.62], coveredAt: 0.86 }); drywallSheets(stage, f, { openings: ops, in: [0.62, 0.74], coveredAt: 0.86 })
    const fin = skin(stage, panel(f.w, f.h, ops, 0.002), paint); stage.wipe(fin, { dir: [1, 0.2, 0], range: [-3, 3.2], in: [0.76, 0.85] }, f.g)
    stage.add(stage.mesh(trimRun(f.w, PROFILES.base, 0, ops), white), { in: [0.86, 0.9], from: [0, 0.3, 0.3] }, f.g)
    for (const o of ops) { stage.add(stage.mesh(casing(o), white), { in: [0.88, 0.92], from: [0, 0, 0.4] }, f.g); f.g.add(stage.mesh(jamb(o), white)) }
    if (side === 'n') f.g.add(windowUnit(stage, win))
    if (side === 'w') { const d = stage.mesh(doorSlab(0.85, 2.03), white, [0.4, 0.01, -0.04], [0, 0.5, 0]); stage.add(d, { in: [0.9, 0.94], from: [0, 0, 0.6] }, f.g); f.g.add(stage.mesh(plate(), white, [2, 0.35, 0.003])) }
  }
  blueprint(stage, { window: [0.12, 0.34], volumes: [[-1, 0, -1.98, 1.2, 0.9, -1.35], [-0.6, 0, -0.3, 0.9, 0.9, 0.5]], dims: [{ a: [-1, 0.01, -1.1], b: [1.2, 0.01, -1.1], text: "7'-3\"" }, { a: [1.4, 0.01, -1.98], b: [1.4, 0.01, 0.5], text: "8'-2\"" }] })
  const put = (o: ReturnType<typeof job.ladder> | ReturnType<typeof job.trashBag>, p: V3, r = 0) => { o.position.set(...p); o.rotation.y = r; stage.add(o, { in: [0.38, 0.42], out: [0.86, 0.9], from: [0, 0.5, 0], to: [0, 0.6, 0] }) }
  put(job.ladder(stage), [-1.2, 0, -1.2], 0.5); put(job.bucket(stage, '#e8e6df', { mud: '#e9e6de' }), [0.2, 0, -0.9]); put(job.sawhorses(stage), [0.9, 0, 0.5], 0.2); put(job.workLight(stage), [1.9, 0, -1.4], -0.9); put(job.toolBag(stage), [-0.3, 0, 0.3], 0.7); put(job.trashBag(stage), [-2, 0, 0.6]); put(job.shopVac(stage), [-1.7, 0, -0.1], 1); put(job.drill(stage), [0.6, 0.8, 0.4], 0.4)
  for (const [x, z] of [[-1, -0.8], [1, -0.8], [-1, 0.9], [1, 0.9]]) { const c = canLight(stage); c.position.set(x, 2.6, z); stage.add(c, { in: [0.86, 0.9] }) }
  return {
    camera: [{ p: 0, pos: [1.9, 1.6, 1.8], look: [-0.7, 1.05, -1.6], fov: 58, blur: 0.1, exposure: 2.3 }, { p: 1, pos: [1.6, 1.5, 1.7], look: [-0.8, 1.05, -1.6], fov: 56, exposure: 2.5 }],
    lamps: (p) => [{ pos: [0, 2.55, 0], target: [0, 0, -0.4], intensity: p > 0.86 ? 16 : 5, shadow: true, angle: 1.15, color: p > 0.86 ? '#ffe8cf' : '#ffd9a8' }, { pos: [1.85, 1.5, -1.3], target: [-1.5, 1, -0.8], intensity: p > 0.4 && p < 0.88 ? 14 : 0, shadow: true, angle: 1.1 }],
    sun: () => ({ dir: [0.35, 0.55, -0.75], day: 0.8 }), gi: [{ id: 'before', p: 0.1 }, { id: 'mid', p: 0.6 }, { id: 'after', p: 1 }],
  }
}

/** Shared-kit check: everything a torn-out room can show, in one corner. */
function wreck(m: BuildContext['mats'], stage: BuildContext['stage']): SceneInstance {
  const R: Room6 = [-2.5, 0, -2, 2.5, 2.6, 2], win: Opening = [2.6, 1.05, 3.8, 2.2], paint = m.surface('drywall', { color: '#d5c8a4' }), old = m.surface('pineOld'), xs = (w: number) => Array.from({ length: Math.ceil(w / 0.4064) }, (_, i) => 0.019 + i * 0.4064)
  stage.add(floorSkin(stage, R, m.surface('subfloorOld'), 0)); stage.add(ceilingSkin(stage, R, m.surface('drywall', { color: '#d9d3c1' })))
  for (const side of ['n', 'w', 'e', 's'] as const) {
    const f = wallFrame(stage, R, side), ops = side === 'n' ? [win] : []; sheathing(stage, f, side === 'n' ? m.surface('osb', { color: '#a59a88' }) : m.surface('kraft', { color: '#8f8c86' }), ops)
    if (side === 'e' || side === 's') { f.g.add(skin(stage, panel(f.w, f.h), paint)); continue }
    studs(stage, f, { openings: ops, material: old }); f.g.add(demo.scars(stage, xs(f.w), f.h, { openings: ops, seed: side === 'n' ? 3 : 4 }))
    demo.torn(stage, f, { openings: ops, seed: side === 'n' ? 5 : 9, front: paint, moments: [-1, 2], gone: (x, y, r) => (y > 2.1 - r * 0.4 && x < 4.4 ? 3 : side === 'n' ? (x > 3.9 && y < 1.4 + r * 0.3 ? 3 : 0) - 1.5 : y < 0.5 + 0.5 * r && x < 1.6 ? 3 : -1.5), patches: [{ at: [0, 1.4, 2.5, 2.2], m: m.surface('drywall', { color: '#b9c4a8' }) }] })
    if (side === 'n') f.g.add(windowUnit(stage, win))
    const g = f.g, P = -0.057
    if (side === 'n') {
      g.add(demo.copper(stage, [[[2.95, 0, P], [2.95, 0.5, P], [2.95, 0.5, 0.0]], [[3.2, 0, P], [3.2, 0.5, P], [3.2, 0.5, 0.0]]], { joints: [[2.95, 0.25, P], [3.2, 0.33, P]] }), demo.drain(stage, [[[3.07, 0, P], [3.07, 0.42, P], [3.07, 0.42, 0.09]], [[3.07, 0.42, P], [3.07, 0.8, P], [2.45, 0.86, P], [2.45, 2.6, P]]], { joints: [[3.07, 0.2, P]], dirty: true }), demo.oldBatts(stage, [{ x: 0.22, y1: 2.4 }, { x: 0.63, y1: 1.3 }, { x: 1.85, y1: 2.45 }, { x: 4.3, y1: 0.9 }], { seed: 2 }))
      for (const x of [2.95, 3.2]) { const v = demo.stopValve(stage, { hose: 0.3, seed: x * 10 }); v.position.set(x, 0.5, 0); g.add(v) } const r = demo.rag(stage, 0.03); r.position.set(3.07, 0.42, 0.1); g.add(r)
    } else {
      g.add(demo.stack(stage, 1.0, P, 0, 2.6, { hubs: [0.3, 1.7] }), demo.cable(stage, [[[2.1, 2.55, P], [2.1, 1.3, P], [2.06, 1.2, P + 0.01]], [[0, 1.05, P], [0.6, 1.08, P], [1.24, 1.05, P], [2.03, 1.1, P]], [[3.4, 2.6, P], [3.42, 1.9, P], [3.36, 1.4, 0], [3.5, 1.0, 0.08]]], { ends: [[3.5, 1.0, 0.08]], staples: [[2.1, 2.0, P + 0.004]] })); const b = demo.steelBox(stage); b.position.set(2.05, 1.15, 0); g.add(b)
    }
  }
  const put = (o: Parameters<typeof stage.add>[0], p: V3, r: V3 = [0, 0, 0]) => { o.position.set(...p); o.rotation.set(...r); stage.add(o) }
  put(demo.heap(stage, { r: [0.65, 0.5], h: 0.42, n: 260, seed: 4, mix: { drywall: 6, stud: 1, lath: 1.2, oak: 0.8, vinyl: 0.8, fluff: 0.35 } }), [-0.9, 0, -1.0]); put(demo.heap(stage, { r: [0.4, 0.35], h: 0.25, n: 150, seed: 8, mix: { tile: 5, concrete: 1 } }), [0.75, 0, -0.2])
  put(demo.bag(stage, 2), [1.7, 0, -1.4]); put(demo.bag(stage, 5, 1.1), [2.1, 0, -0.9], [0, 1, 0]); put(demo.wheelbarrow(stage, demo.heap(stage, { r: [0.3, 0.36], h: 0.25, n: 70, mix: { drywall: 5, stud: 1 }, dust: false, crumbs: 60 })), [0.4, 0, -1.25], [0, 0.9, 0]); put(demo.wasteCan(stage), [-2.05, 0, -0.3])
  put(demo.shovel(stage), [-0.35, 0, -1.72], [-0.2, 0.3, 0.12]); put(demo.sledge(stage), [1.25, 0.09, 0.3], [0, 0.6, Math.PI / 2]); put(demo.pryBar(stage), [0.1, 0.02, 0.35], [Math.PI / 2, 0, 1.1]); put(demo.recipSaw(stage), [-0.55, 0.0, 0.35], [0, 2.2, 0]); put(demo.flange(stage), [1.75, 0.0, 0.2])
  return { camera: [{ p: 0, pos: [1.75, 1.6, 1.8], look: [-0.45, 0.75, -1.2], fov: 62, blur: 0, exposure: 2.3 }], lamps: () => [{ pos: [2.2, 2.2, 1.6], target: [-1, 0.6, -1.2], intensity: 24, shadow: true, angle: 1.1, color: '#ffe9cc' }, { pos: [0, 2.55, 0.4], target: [0, 0, -0.4], intensity: 5, angle: 1.3 }], sun: () => ({ dir: [0.35, 0.55, -0.75], day: 0.85 }), stills: { pipes: { p: 0, pos: [1.3, 0.9, -0.35], look: [0.55, 0.55, -2], fov: 50, exposure: 2.3 }, west: { p: 0, pos: [-0.6, 1.1, 0.5], look: [-2.5, 0.9, 0.4], fov: 60, exposure: 2.3 } } }
}
