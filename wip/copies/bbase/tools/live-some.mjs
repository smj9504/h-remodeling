import { writeFile, mkdir, readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { openStudio } from './lib.mjs'
const [out, strip, list, w0 = 640, h0 = 360] = process.argv.slice(2), w = +w0, h = +h0, ORDER = ['exterior', 'basement', 'kitchen', 'bathroom', 'decking'], need = strip === 'decking' ? ['decking', 'exterior', 'kitchen'] : [strip]
await mkdir(out, { recursive: true }); const s = await openStudio({ only: need, w, h, tex: 0.5 })
for (const q of need) await s.page.evaluate(([i, gi]) => window.studio.load(i, { place: true, gi }).then(() => 0), [q, existsSync(`public/gi/${q}.bin`) ? [...(await readFile(`public/gi/${q}.bin`))] : null])
for (const i of list.split(",").map(Number)) { const r = await s.page.evaluate((o) => window.studio.frame(o), { strip, p: i / 126, order: ORDER, quality: 1 }); await writeFile(`${out}/${strip}-${String(i).padStart(3, '0')}.png`, Buffer.from(r.url.split(',')[1], 'base64')); console.log(strip, i) }
await s.close()
