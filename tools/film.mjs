/**
 * Render a scroll strip the slow, real way: every moment of the 3D scene goes to the path tracer, so light, glass and shadows behave as in a photograph.
 *   node tools/film.mjs kitchen [--set wide|tall] [--n 64] [--only 0,20,63] [--spp 8] [--work .assets/film] [--out public/frames]
 *   strips: exterior | basement | kitchen | bathroom | decking | exterior-basement | basement-kitchen | ...
 * Needs BPY_PYTHON (Python with bpy) and PHOTO_PYTHON (Python with numpy and Pillow). Finished moments are kept, so a stopped run can simply be started again. Then run tools/manifest.mjs.
 */
import { existsSync } from 'node:fs'
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { args, openStudio } from './lib.mjs'

const a = args(), strip = a._[0], set = a.set ?? 'wide', link = strip.includes('-'), ORDER = ['exterior', 'basement', 'kitchen', 'bathroom', 'decking']
const n = +(a.n ?? (link ? 16 : strip === 'exterior' ? 32 : 64)), [w, h] = set === 'tall' ? [720, 1280] : [1440, 810], only = String(a.only ?? '').split(',').filter(Boolean).map(Number)
const dir = `${a.work ?? '.assets/film'}/${set}/${strip}`, inbox = dir + '/in', raw = dir + '/raw', id = (i) => String(i).padStart(3, '0'), t0 = Date.now(), log = (m) => console.log(`${((Date.now() - t0) / 1000).toFixed(0)}s ${m}`)
await rm(inbox, { recursive: true, force: true }); await mkdir(inbox, { recursive: true }); await mkdir(raw, { recursive: true })
const todo = (only.length ? only : Array.from({ length: n }, (_, i) => i)).filter((i) => a.force || !existsSync(`${raw}/${id(i)}.npy`))
const run = (cmd, argv) => new Promise((ok, no) => { const c = spawn(cmd, argv, { stdio: ['ignore', 'pipe', 'pipe'] }); let err = ''; const see = (d) => { for (const l of String(d).split('\n')) if (/^frame|Error|error/.test(l)) log(`${strip} ${l}`) }; c.stdout.on('data', see); c.stderr.on('data', (d) => { err = (err + d).slice(-1500) }); c.on('close', (k) => (k ? no(new Error(`${cmd} stopped (${k}): ${err}`)) : ok())) })
if (todo.length) {
  const need = link || strip === 'exterior' ? ORDER : strip === 'decking' ? ['decking', 'exterior', 'kitchen'] : [strip]
  const tracer = run(process.env.BPY_PYTHON ?? 'python3', ['tools/pathtrace.py', inbox, raw, '--film', '--fast', '--w', w, '--h', h, '--spp', a.spp ?? 8, '--look', 'tools/look.json'].map(String)); let dead = null; tracer.catch((e) => { dead = e })
  const { page, close } = await openStudio({ only: need, w: Math.round(w / 3), h: Math.round(h / 3), tex: +(a.tex ?? 0.5) })
  try {
    for (const s of need) await page.evaluate(([i, gi]) => window.studio.load(i, { place: true, gi }).then(() => 0), [s, existsSync(`public/gi/${s}.bin`) ? [...(await readFile(`public/gi/${s}.bin`))] : null])
    log(`${strip} ${set}: ${todo.length} moments to render`)
    for (const i of todo) {
      while (!dead && (await readdir(inbox)).filter((f) => f.endsWith('.bin')).length >= 2) await new Promise((k) => setTimeout(k, 300))
      if (dead) throw dead
      const [file, r] = await Promise.all([page.waitForEvent('download'), page.evaluate((o) => window.studio.exportStrip(o), { strip, p: i / (n - 1), order: ORDER, w, h })])
      const { overlay, ...info } = r; if (overlay) await writeFile(`${raw}/${id(i)}-over.png`, Buffer.from(overlay.split(',')[1], 'base64')); else await rm(`${raw}/${id(i)}-over.png`, { force: true })
      await writeFile(`${raw}/${id(i)}.json`, JSON.stringify(info)); await file.saveAs(`${inbox}/part`); await rename(`${inbox}/part`, `${inbox}/${id(i)}.bin`)
    }
  } finally { await writeFile(`${inbox}/end`, ''); await close() }
  await tracer
}
await run(process.env.PHOTO_PYTHON ?? 'python3', ['tools/film.py', raw, `${a.out ?? 'public/frames'}/${set}/${strip}`])
log(`${strip} ${set}: done`)
