/**
 * Render the scroll strips the site plays: public/frames/<set>/<strip>/000.webp, plus tape-label tracks.
 *   node tools/frames.mjs kitchen [--set wide|tall] [--n 64] [--part 0/2] [--force]
 *   strips: exterior | basement | kitchen | bathroom | decking | exterior-basement | basement-kitchen | ...
 * Finished frames are skipped, so a stopped run can simply be started again. Then run tools/manifest.mjs.
 */
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import sharp from 'sharp'
import { args, openStudio } from './lib.mjs'

const a = args(), strip = a._[0], set = a.set ?? 'wide', link = strip.includes('-')
const ORDER = ['exterior', 'basement', 'kitchen', 'bathroom', 'decking'], n = +(a.n ?? (link ? 16 : strip === 'exterior' ? 32 : 64)), [part, parts] = String(a.part ?? '0/1').split('/').map(Number)
// Tall frames show the same moment through a phone-shaped window
const [w, h] = set === 'tall' ? [720, 1280] : [1440, 810], dir = `public/frames/${set}/${strip}`, only = String(a.only ?? '').split(',').filter(Boolean).map(Number), budget = +(a.seconds ?? 1e9) * 1000, t0 = Date.now()
await mkdir(dir, { recursive: true })
const todo = Array.from({ length: n }, (_, i) => i).filter((i) => i % parts === part && (only.length ? only.includes(i) : a.force || !existsSync(`${dir}/${String(i).padStart(3, '0')}.webp`)))
if (todo.length) {
  const need = link ? ORDER : strip === 'decking' ? ['decking', 'exterior', 'kitchen'] : [strip]
  const { page, close } = await openStudio({ only: need, w, h, tex: link ? 0.5 : 1 })
  try {
    for (const id of need) await page.evaluate(([i, gi]) => window.studio.load(i, { place: true, gi }).then(() => 0), [id, existsSync(`public/gi/${id}.bin`) ? [...(await readFile(`public/gi/${id}.bin`))] : null])
    let done = 0
    for (const i of todo) {
      if (Date.now() - t0 > budget) break
      const r = await page.evaluate((o) => window.studio.frame(o), { strip, p: i / (n - 1), order: ORDER })
      await sharp(Buffer.from(r.url.split(',')[1], 'base64')).webp({ quality: 74, effort: 5, smartSubsample: true }).toFile(`${dir}/${String(i).padStart(3, '0')}.webp`)
      if (set === 'wide' && r.texts.length) await writeFile(`${dir}/${String(i).padStart(3, '0')}.json`, JSON.stringify({ texts: r.texts, notes: r.notes }))
      done++
    }
    console.log(`${strip} ${set}: ${done}/${todo.length} frames in ${((Date.now() - t0) / 1000).toFixed(0)}s`)
  } finally { await close() }
} else console.log(`${strip} ${set}: complete`)
