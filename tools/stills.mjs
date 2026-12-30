/**
 * Path-trace the site's still pictures into public/renders.
 *   node tools/stills.mjs kitchen-warm garage-before ...   (no names: everything that is missing)
 *   [--w 1600 --h 1200] [--spp 96] [--python path/to/python-with-bpy] [--out dir]
 */
import { existsSync } from 'node:fs'
import { mkdir, rm } from 'node:fs/promises'
import { execFile } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import sharp from 'sharp'
import { args } from './lib.mjs'

const run = promisify(execFile), a = args(), out = a.out ?? 'public/renders', python = a.python ?? process.env.BPY_PYTHON ?? 'python3'
const style = (scene, ...ids) => Object.fromEntries(ids.map((id) => [`${scene}-${id}`, { scene, still: 'card', style: id, w: 1600, h: 1200 }]))
const pair = (scene) => ({ [`${scene}-before`]: { scene, still: 'before', w: 1920, h: 1080 }, [`${scene}-after`]: { scene, still: 'after', w: 1920, h: 1080 } })
/** name -> which scene, camera and style. The deck is shown on the real house. */
export const STILLS = { ...style('kitchen', 'warm', 'classic', 'navy'), ...style('bathroom', 'woodland', 'classic', 'dark'), ...style('basement', 'lounge', 'bar', 'gym'), ...style('decking', 'composite', 'cedar', 'premium', 'classic'), ...pair('garage'), ...pair('hardwood'), ...pair('powerwash') }

await mkdir(out, { recursive: true })
for (const name of a._.length ? a._ : Object.keys(STILLS).filter((n) => !existsSync(join(out, n + (a.png ? '.png' : '.webp'))))) {
  const s = STILLS[name]; if (!s) { console.log('unknown picture', name); continue }
  const t = Date.now(), bin = join(tmpdir(), `hr-${name}-${process.pid}.bin`), png = join(tmpdir(), `hr-${name}-${process.pid}.png`), w = +(a.w ?? s.w), h = Math.round((w * s.h) / s.w)
  try {
    await run('node', ['tools/export.mjs', s.scene, '--still', s.still, '--out', bin, ...(s.style ? ['--style', s.style] : []), ...(s.scene === 'decking' ? ['--with', 'exterior:0,kitchen:1'] : []), ...(a.tex ? ['--tex', String(a.tex)] : [])], { maxBuffer: 1e8 })
    await run(python, ['tools/pathtrace.py', bin, png, '--w', w, '--h', h, '--spp', String(a.spp ?? 96), '--exposure', String(a.exposure ?? 1), ...(a.plain ? [] : ['--look', 'tools/look.json', '--straight', '--layers'])].map(String), { maxBuffer: 1e8 })
    if (a.png) { await sharp(png).png().toFile(join(out, name + '.png')); console.log(name, ((Date.now() - t) / 1000).toFixed(0) + 's'); continue }
    await sharp(png).webp({ quality: 84, effort: 6, smartSubsample: true }).toFile(join(out, name + '.webp')); console.log(name, ((Date.now() - t) / 1000).toFixed(0) + 's')
  } catch (e) { console.log(name, 'FAILED', String(e.stdout ?? '').slice(-600), String(e.stderr ?? e).slice(-900)) } finally { await rm(bin, { force: true }); await rm(png, { force: true }) }
}
