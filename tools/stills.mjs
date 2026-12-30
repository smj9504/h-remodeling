/**
 * Path-trace the site's still pictures into public/renders.
 *   node tools/stills.mjs kitchen-warm garage-before ...   (no names: everything that is missing)
 *   [--w 1600 --h 1200] [--spp 96] [--python path/to/python-with-bpy] [--out dir]
 * The pictures of "Try your finishes": one base picture per room and a see-through layer per material (src/content/finishes.ts).
 *   node tools/stills.mjs finishes kitchen [--w 1600] [--spp 96] [--check]
 *   --check also renders a few whole rooms and puts them next to the same room made of layers, in .shots/finishes
 *   Before they are cut into layers the pictures are redrawn as photographs (tools/photo_layers.py); --no-photo leaves that out.
 *   Needs PHOTO_PYTHON too. What has been made stays in .assets/finishes, so a stopped run goes on where it was; --force starts over.
 */
import { existsSync } from 'node:fs'
import { mkdir, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { execFile, spawn } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import sharp from 'sharp'
import { args, load, openStudio } from './lib.mjs'

const run = promisify(execFile), a = args(), out = a.out ?? 'public/renders', python = a.python ?? process.env.BPY_PYTHON ?? 'python3'
const style = (scene, ...ids) => Object.fromEntries(ids.map((id) => [`${scene}-${id}`, { scene, still: 'card', style: id, w: 1600, h: 1200 }]))
const pair = (scene) => ({ [`${scene}-before`]: { scene, still: 'before', w: 1920, h: 1080 }, [`${scene}-after`]: { scene, still: 'after', w: 1920, h: 1080 } })
/** name -> which scene, camera and style. The deck is shown on the real house. */
export const STILLS = { ...style('kitchen', 'warm', 'classic', 'navy'), ...style('bathroom', 'woodland', 'classic', 'dark'), ...style('basement', 'lounge', 'bar', 'gym'), ...style('decking', 'composite', 'cedar', 'premium', 'classic'), ...pair('garage'), ...pair('hardwood'), ...pair('powerwash') }

/** The room of each set of layers, the camera, and whole rooms to compare the layers with */
export const ROOMS = {
  kitchen: { still: 'card', w: 1600, h: 1200, widths: [1600, 960], checks: {
    dark: { cabinets: 'navy', countertop: 'dark', backsplash: 'zellige', floor: 'walnut' }, light: { cabinets: 'white', countertop: 'plain', backsplash: 'subway', floor: 'stone' }, mixed: { cabinets: 'green', countertop: 'veined', backsplash: 'stacked', floor: 'walnut' },
  } },
}
async function finishes(room) {
  const R = ROOMS[room], { FINISHES } = await load('src/content/finishes.ts'), parts = FINISHES[room]; if (!R || !parts) throw new Error('no such room: ' + room)
  const w = +(a.w ?? R.w), h = Math.round((w * R.h) / R.w), spp = +(a.spp ?? 96), dir = `.assets/finishes/${room}-${w}-${spp}`, inbox = dir + '/in', raw = dir + '/raw', photo = dir + '/photo', t0 = Date.now(), log = (m) => console.log(`${((Date.now() - t0) / 1000).toFixed(0)}s ${room}: ${m}`)
  const start = Object.fromEntries(parts.map((p) => [p.id, p.options[0].id])), jobs = { base: start, ...Object.fromEntries(parts.flatMap((p) => p.options.slice(1).map((o) => [`${p.id}-${o.id}`, { ...start, [p.id]: o.id }]))), ...(a.check ? Object.fromEntries(Object.entries(R.checks).map(([k, v]) => ['check-' + k, v])) : {}) }
  if (a.force) await Promise.all([raw, photo].map((d) => rm(d, { recursive: true, force: true })))
  await rm(inbox, { recursive: true, force: true }); await mkdir(inbox, { recursive: true }); await mkdir(raw, { recursive: true })
  const py = (cmd, argv) => { const s = { dead: null }; s.done = new Promise((ok, no) => { const c = spawn(cmd, argv.map(String), { stdio: ['ignore', 'pipe', 'pipe'] }); let err = ''; c.stdout.on('data', (d) => { for (const l of String(d).split('\n')) if (l.trim() && !/^\d+:\d+|doubled faces/.test(l)) log(l) }); c.stderr.on('data', (d) => { err = (err + d).slice(-1500) }); c.on('close', (k) => (k ? no(new Error(`${argv[0]} stopped (${k}): ${err}`)) : ok())) }); s.done.catch((e) => { s.dead = e }); return s }
  const todo = Object.entries(jobs).filter(([n]) => !existsSync(`${raw}/${n}.npz`)); log(`${todo.length} of ${Object.keys(jobs).length} pictures to render`)
  // a new rendering needs a new photograph, and all of them take their light from the base
  for (const [n] of todo) await rm(n === 'base' ? photo : `${photo}/${n}.png`, { recursive: true, force: true })
  if (todo.length) {
    const tracer = py(python, ['tools/pathtrace.py', inbox, raw, '--layers', '--w', w, '--h', h, '--spp', spp, '--look', 'tools/look.json', '--straight']), { page, close } = await openStudio({ only: [room], w: 320, h: 240, quality: 'high', tex: +(a.tex ?? 1) })
    try {
      for (const [n, pick] of todo) {
        while (!tracer.dead && (await readdir(inbox)).length >= 2) await new Promise((k) => setTimeout(k, 200)); if (tracer.dead) throw tracer.dead
        await page.evaluate(([i, f]) => window.studio.load(i, { finishes: f, bake: false }).then(() => 0), [room, pick])
        const [file] = await Promise.all([page.waitForEvent('download'), page.evaluate((o) => window.studio.export(o), { id: room, still: R.still, share: true })]); await file.saveAs(`${dir}/part`); await file.delete(); await rename(`${dir}/part`, `${inbox}/${n}.bin`)
      }
    } finally { await close(); await writeFile(inbox + '/end', '') }
    await tracer.done
  }
  await writeFile(dir + '/plan.json', JSON.stringify({ parts: parts.map((p) => ({ id: p.id, options: p.options.map((o) => o.id) })), widths: w === R.w ? R.widths : [w], checks: a.check ? R.checks : {} }))
  if (!a['no-photo']) await py(process.env.PHOTO_PYTHON ?? python, ['tools/photo_layers.py', dir, '--room', room]).done
  const to = `${out}/finishes/${room}`; await rm(to, { recursive: true, force: true })
  await py(process.env.PHOTO_PYTHON ?? python, ['tools/layers.py', dir + '/plan.json', raw, to, ...(a['no-photo'] ? [] : ['--photo', photo]), ...(a.check ? ['--check', `.shots/finishes/${room}`] : [])]).done; log('done')
}

await mkdir(out, { recursive: true })
if (a._[0] === 'finishes') { for (const room of a._.length > 1 ? a._.slice(1) : Object.keys(ROOMS)) await finishes(room); process.exit() }
for (const name of a._.length ? a._ : Object.keys(STILLS).filter((n) => !existsSync(join(out, n + (a.png ? '.png' : '.webp'))))) {
  const s = STILLS[name]; if (!s) { console.log('unknown picture', name); continue }
  const t = Date.now(), bin = join(tmpdir(), `hr-${name}-${process.pid}.bin`), png = join(tmpdir(), `hr-${name}-${process.pid}.png`), w = +(a.w ?? s.w), h = Math.round((w * s.h) / s.w)
  try {
    await run('node', ['tools/export.mjs', s.scene, '--still', s.still, '--out', bin, ...(s.style ? ['--style', s.style] : []), ...(s.scene === 'decking' ? ['--with', 'exterior:0,kitchen:1'] : []), ...(a.tex ? ['--tex', String(a.tex)] : [])], { maxBuffer: 1e8 })
    await run(python, ['tools/pathtrace.py', bin, png, '--w', w, '--h', h, '--spp', String(a.spp ?? 96), '--exposure', String(a.exposure ?? 1), ...(a.plain ? [] : ['--look', 'tools/look.json', '--straight'])].map(String), { maxBuffer: 1e8 })
    if (a.png) { await sharp(png).png().toFile(join(out, name + '.png')); console.log(name, ((Date.now() - t) / 1000).toFixed(0) + 's'); continue }
    await sharp(png).webp({ quality: 84, effort: 6, smartSubsample: true }).toFile(join(out, name + '.webp')); console.log(name, ((Date.now() - t) / 1000).toFixed(0) + 's')
  } catch (e) { console.log(name, 'FAILED', String(e.stdout ?? '').slice(-600), String(e.stderr ?? e).slice(-900)) } finally { await rm(bin, { force: true }); await rm(png, { force: true }) }
}
