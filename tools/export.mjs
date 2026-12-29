/** node tools/export.mjs <scene> --still card [--style id] [--p 1,0.9] --out scene.bin (% = still name or number)   Freeze a scene for tools/pathtrace.py */
import { args, openStudio } from './lib.mjs'
const a = args(), id = a._[0], extra = a.with ? String(a.with).split(',').map((x) => x.split(':')) : []
const { page, close } = await openStudio({ only: [id, ...extra.map((x) => x[0])], w: 320, h: 240, quality: 'high', tex: a.tex ? +a.tex : 1 })
try {
  for (const [x, p] of extra) await page.evaluate(([i, q]) => window.studio.load(i, { place: true, bake: false }).then(() => window.studio.hold(i, q)), [x, +(p ?? 1)])
  await page.evaluate(([i, o]) => window.studio.load(i, o).then(() => 0), [id, { style: a.style, place: extra.length > 0, bake: false }])
  const shots = a.still ? String(a.still).split(',').map((still) => ({ still, name: still })) : String(a.p ?? 1).split(',').map((p, i) => ({ p: +p, name: String(i).padStart(3, '0') }))
  for (const { name, ...o } of shots) {
    const [file] = await Promise.all([page.waitForEvent('download'), page.evaluate((x) => window.studio.export(x), { id, ...o, p: o.p ?? (a.p === undefined ? undefined : +a.p) })])
    await file.saveAs(String(a.out ?? 'scene.bin').replace('%', name)); console.log('exported', name)
  }
} finally { await close() }
