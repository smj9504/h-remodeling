/**
 * Path-trace the site's still pictures into public/renders.
 *   node tools/stills.mjs kitchen-warm garage-before ...   (no names: everything that is missing)
 *   [--w 1600 --h 1200] [--spp 96] [--python path/to/python-with-bpy] [--out dir]
 * The pictures of "Try your finishes": one base picture per room and a see-through layer per material (src/content/finishes.ts).
 *   node tools/stills.mjs finishes kitchen [--w 1600] [--spp 96] [--check]
 *   --check also renders a few whole rooms and puts them next to the same room made of layers, in .shots/finishes
 *   --around makes the wide pictures of a room to look around in (AROUND in src/content/finishes.ts), as sharp as flat ones of the width --w
 *   --only base,check-dark renders just those, for a first look, and cuts nothing
 *   A room whose things change their shape (the bathroom) is rendered bare and with one thing at a time, and cut by tools/shapes.py.
 *   Before they are cut into layers the pictures get the fine detail of a photograph (tools/detail.py); --no-detail leaves that out, --dw 1024 is the width it is looked for at.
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
  // `bare`: the room without the things that have a layer of their own
  bathroom: { still: 'finishes', w: 1600, h: 1200, widths: [1600, 960], bare: { walls: 'warm', floor: 'warm', tub: 'none', vanity: 'none', wood: 'oak', shower: 'open', niche: 'with', screen: 'tile' }, checks: {
    dark: { walls: 'charcoal', floor: 'charcoal', tub: 'oval', vanity: 'floating', wood: 'walnut', shower: 'booth', niche: 'with', screen: 'slats', trim: 'black', light: 'led' }, light: { walls: 'subway', floor: 'hex', tub: 'oval', vanity: 'standing', wood: 'white', shower: 'panel', niche: 'none', screen: 'tile', trim: 'chrome', light: 'ceiling' }, mixed: { walls: 'matte', floor: 'charcoal', tub: 'tiled', vanity: 'floating', wood: 'oak', shower: 'booth', niche: 'with', screen: 'slats', trim: 'gold', light: 'led' },
  } },
}
/** What to render for a room with a stack, and which rendering each of its layers is cut from. Metal is rendered once, in chrome. */
function shapes(parts, S, R, stackOf, starting, partsBehind, room) {
  const jobs = { room: R.bare }, slots = {}, layers = {}, like = {}, dim = ['room'], first = (id) => parts.find((p) => p.id === id).options[0].id, bare = (id) => parts.find((p) => p.id === id).options.find((o) => o.bare)?.id
  for (const l of S.layers) {
    let all = [{}]; for (const b of new Set([...l.by, ...Object.values(l.also ?? {})])) all = all.flatMap((q) => parts.find((p) => p.id === b).options.map((o) => ({ ...q, [b]: o.id })))
    for (const q of all) {
      if (parts.find((p) => p.id === l.by[0]).options.find((o) => o.id === q[l.by[0]]).bare) continue
      // `on`: the wall tile this thing is made of too. It stands before a wall of the same tile, so it is cut out of that picture (`under`)
      const by = partsBehind(l, q), mine = by.filter((b) => b !== 'trim'), on = l.id !== 'walls' && by.includes('walls') && q.walls, raw = mine.length ? [l.id, ...mine.map((b) => q[b])].join('-') : 'room'; layers[[l.id, ...by.map((b) => q[b])].join('-')] = { id: l.id, raw, metal: q.trim, ...(on && on !== bare('walls') ? { under: `walls-${on}` } : {}) }
      if (raw in jobs) continue
      slots[raw] = l.id; jobs[raw] = { ...R.bare, ...Object.fromEntries(mine.map((b) => [b, q[b]])) }
      // Other colours of the same shape take the light without strips from the first one. What is made of wall tile is rendered both ways for every tile
      if (!on && mine.length > 1 && mine.slice(1).some((b) => q[b] !== first(b))) like[raw] = [l.id, q[mine[0]], ...mine.slice(1).map(first)].join('-'); else dim.push(raw)
    }
  }
  const checks = {}; if (a.check) for (const [k, v] of Object.entries(R.checks)) { jobs['check-' + k] = v; const off = v[S.dim] !== first(S.dim); if (off) dim.push('check-' + k); checks[k] = { stack: stackOf(room, v), metal: v.trim, dim: off } }
  return { jobs, dim, slots, plan: { layers, like, start: stackOf(room, starting(room)), checks } }
}
async function finishes(room) {
  const R = ROOMS[room], { FINISHES, STACKS, AROUND } = await load('src/content/finishes.ts'), { partsBehind, stackOf, starting } = await load('src/lib/finishes.ts'), parts = FINISHES[room]; if (!R || !parts) throw new Error('no such room: ' + room)
  const spot = a.around ? AROUND[room] : null; if (a.around && !spot) throw new Error('no spot to look around from in the ' + room)
  // A wide picture has the pixels of a flat one in its middle, and goes on in that measure
  const flat = +(a.w ?? R.w), rad = Math.PI / 180, wide = (v) => Math.round(((spot.left + spot.right) * rad * v * R.h) / R.w / (2 * Math.tan((spot.fov / 2) * rad)) / 16) * 16, size = (v) => (spot ? wide(v) : v)
  const w = size(flat), h = Math.round((flat * R.h) / R.w), spp = +(a.spp ?? 96), name = spot ? room + '-around' : room, dir = `.assets/finishes/${name}-${flat}-${spp}`, inbox = dir + '/in', raw = dir + '/raw', detail = dir + '/detail', t0 = Date.now(), log = (m) => console.log(`${((Date.now() - t0) / 1000).toFixed(0)}s ${name}: ${m}`)
  const S = STACKS[room] && shapes(parts, STACKS[room], R, stackOf, starting, partsBehind, room), start = Object.fromEntries(parts.map((p) => [p.id, p.options[0].id])), jobs = S ? S.jobs : { base: start, ...Object.fromEntries(parts.flatMap((p) => p.options.slice(1).map((o) => [`${p.id}-${o.id}`, { ...start, [p.id]: o.id }]))), ...(a.check ? Object.fromEntries(Object.entries(R.checks).map(([k, v]) => ['check-' + k, v])) : {}) }
  if (a.force) await Promise.all([raw, detail].map((d) => rm(d, { recursive: true, force: true })))
  await rm(inbox, { recursive: true, force: true }); await mkdir(inbox, { recursive: true }); await mkdir(raw, { recursive: true })
  const py = (cmd, argv) => { const s = { dead: null }; s.done = new Promise((ok, no) => { const c = spawn(cmd, argv.map(String), { stdio: ['ignore', 'pipe', 'pipe'] }); let err = ''; c.stdout.on('data', (d) => { for (const l of String(d).split('\n')) if (l.trim() && !/^\d+:\d+|doubled faces/.test(l)) log(l) }); c.stderr.on('data', (d) => { err = (err + d).slice(-1500) }); c.on('close', (k) => (k ? no(new Error(`${argv[0]} stopped (${k}): ${err}`)) : ok())) }); s.done.catch((e) => { s.dead = e }); return s }
  const only = a.only && String(a.only).split(','), todo = Object.entries(jobs).filter(([n]) => (!only || only.includes(n)) && !existsSync(`${raw}/${n}.npz`)); log(`${todo.length} of ${Object.keys(jobs).length} pictures to render`)
  for (const [n] of todo) await rm(`${detail}/${n}.npy`, { force: true })
  if (todo.length) {
    const tracer = py(python, ['tools/pathtrace.py', inbox, raw, '--picks', '--layers', '--w', w, '--h', h, '--spp', spp, '--look', 'tools/look.json', '--straight', ...(spot ? [`--cam=${[...spot.pos, ...spot.look, spot.fov]}`, `--turn=${spot.left},${spot.right}`] : []), ...(S ? ['--dim', S.dim.join(',')] : ['--pieces'])]), { page, close } = await openStudio({ only: [room], w: 320, h: 240, quality: 'high', tex: +(a.tex ?? 1) })
    try {
      for (const [n, pick] of todo) {
        while (!tracer.dead && (await readdir(inbox)).length >= 2) await new Promise((k) => setTimeout(k, 200)); if (tracer.dead) throw tracer.dead
        await page.evaluate(([i, f]) => window.studio.load(i, { finishes: f, bake: false }).then(() => 0), [room, pick])
        const [file] = await Promise.all([page.waitForEvent('download'), page.evaluate((o) => window.studio.export(o), { id: room, still: R.still, share: true })]); await file.saveAs(`${dir}/part`); await file.delete(); await rename(`${dir}/part`, `${inbox}/${n}.bin`)
      }
    } finally { await close(); await writeFile(inbox + '/end', '') }
    await tracer.done
  }
  await writeFile(dir + '/plan.json', JSON.stringify({ room, ...(spot ? { around: { left: spot.left, right: spot.right, fov: spot.fov } } : {}), picks: Object.fromEntries(Object.entries(jobs).filter(([n]) => !n.startsWith('check-'))), slots: S?.slots ?? Object.fromEntries(parts.flatMap((p) => p.options.slice(1).map((o) => [`${p.id}-${o.id}`, p.id]))), parts: parts.map((p) => ({ id: p.id, options: p.options.map((o) => o.id), bare: p.options.filter((o) => o.bare).map((o) => o.id) })), widths: flat === R.w ? R.widths.map(size) : [w], checks: a.check ? R.checks : {}, ...S?.plan }))
  if (only) { log('done, nothing cut'); return }
  const fine = a['no-detail'] ? [] : ['--detail', detail]; if (fine.length) await py(process.env.PHOTO_PYTHON ?? python, ['tools/detail.py', dir, '--w', size(+(a.dw ?? 1024))]).done
  if (S) { const to = `${out}/finishes/${name}`; await rm(to, { recursive: true, force: true }); await py(process.env.PHOTO_PYTHON ?? python, ['tools/shapes.py', dir + '/plan.json', raw, to, ...fine, ...(a.check ? ['--check', `.shots/finishes/${name}`] : [])]).done; log('done'); return }
  const to = `${out}/finishes/${name}`; await rm(to, { recursive: true, force: true })
  await py(process.env.PHOTO_PYTHON ?? python, ['tools/layers.py', dir + '/plan.json', raw, to, ...fine, ...(a.check ? ['--check', `.shots/finishes/${name}`] : [])]).done; log('done')
}

await mkdir(out, { recursive: true })
if (a._[0] === 'finishes') { for (const room of a._.length > 1 ? a._.slice(1) : Object.keys(ROOMS)) await finishes(room); process.exit() }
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
