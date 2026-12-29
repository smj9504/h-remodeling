/** node tools/export.mjs <scene> --still card [--style id] [--p 1] --out scene.bin   Freeze a scene for tools/pathtrace.py */
import { args, openStudio } from './lib.mjs'
const a = args(), id = a._[0], extra = a.with ? String(a.with).split(',').map((x) => x.split(':')) : []
const { page, close } = await openStudio({ only: [id, ...extra.map((x) => x[0])], w: 320, h: 240, quality: 'high', tex: a.tex ? +a.tex : 1 })
try {
  for (const [x, p] of extra) await page.evaluate(([i, q]) => window.studio.load(i, { place: true, bake: false }).then(() => window.studio.hold(i, q)), [x, +(p ?? 1)])
  await page.evaluate(([i, o]) => window.studio.load(i, o).then(() => 0), [id, { style: a.style, place: extra.length > 0, bake: false }])
  for (const still of String(a.still ?? '').split(',')) {
    const [file] = await Promise.all([page.waitForEvent('download'), page.evaluate((o) => window.studio.export(o), { id, still: still || undefined, p: a.p === undefined ? undefined : +a.p })])
    await file.saveAs(String(a.out ?? 'scene.bin').replace('%', still)); console.log('exported', still || a.p)
  }
} finally { await close() }
