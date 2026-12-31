import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { openStudio } from './lib.mjs'
const [i, ...pts] = process.argv.slice(2), s = await openStudio({ only: ['basement'], w: 1440, h: 810, tex: 0.25 })
await s.page.evaluate(([gi]) => window.studio.load('basement', { place: true, gi }).then(() => 0), [existsSync('public/gi/basement.bin') ? [...(await readFile('public/gi/basement.bin'))] : null])
await s.page.evaluate((o) => { window.studio.frame(o) }, { strip: 'basement', p: +i / 126, order: ['exterior', 'basement', 'kitchen', 'bathroom', 'decking'], quality: 1 })
for (const q of pts) { const [x, y] = q.split(',').map(Number); console.log(q, await s.page.evaluate(([x, y]) => window.studio.pick(x, y), [x / 1440, y / 810])) }
await s.close()
