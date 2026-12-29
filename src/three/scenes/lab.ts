import { box, cyl, softBox, wall, lathe, type V3 } from '../kit/geo'
import { stagger } from '../engine/stage'
import type { BuildContext, SceneDef, SceneInstance } from '../engine/types'
import { batts, casing, ceilingSkin, canLight, drywallSheets, floorSkin, jamb, panel, PROFILES, sheathing, skin, studs, trimRun, wallFrame, windowUnit, doorSlab, plate, type Opening, type Room6 } from '../kit/envelope'
import { blueprint } from '../kit/blueprint'
import * as job from '../kit/jobsite'
import { RECIPES, type RecipeName } from '../engine/recipes'

/** Small test room used to judge materials and lighting while developing. Not shown on the site. */
export const lab: SceneDef = {
  id: 'lab',
  room: [-2.5, 0, -2, 2.5, 2.6, 2],
  build({ mats, stage, style }) {
    if (style === 'story') return story(mats, stage)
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
