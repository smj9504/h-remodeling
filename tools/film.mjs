/**
 * Render a scroll strip the slow, real way: moments of the 3D scene go to a path tracer, so light, glass and shadows behave as in a photograph.
 *   node tools/film.mjs kitchen [--set wide|tall] [--n 127] [--spp 8] [--quality 80] [--work .assets/film] [--out public/frames]
 *   strips: exterior | basement | kitchen | bathroom | decking | exterior-basement | basement-kitchen | ...
 *   --polish         have an open image model retouch key moments as photographs (tools/polish.py; needs KLEIN, the folder with FLUX.2 klein 4B) and carry what it adds to the rest
 *   --only 0,20,63   just look at these moments (they land in <work>, nothing is planned or filled)
 *   --upto 37        only the first part, 0 to 37, out of what is already rendered: for a look at a strip that is still being made
 * 1. plan: quick live pictures tell which moments have to be rendered, and which can be laid out exactly from their neighbours
 * 2. render those   3. fill in the rest   4. develop
 * Needs BPY_PYTHON (Python with bpy and OpenEXR) and PHOTO_PYTHON (numpy, scipy, opencv, Pillow). Finished moments are kept: a stopped run can simply be started again. Then run tools/manifest.mjs.
 */
import { existsSync } from 'node:fs'
import { link, mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { execFile, spawn } from 'node:child_process'
import { args, openStudio } from './lib.mjs'

const a = args(), strip = a._[0], set = a.set ?? 'wide', move = strip.includes('-'), ORDER = ['exterior', 'basement', 'kitchen', 'bathroom', 'decking'], skip = JSON.parse(await readFile('tools/look.json', 'utf8')).skip ?? []
const n = +(a.n ?? (move ? 31 : strip === 'exterior' ? 63 : 127)), [w, h] = set === 'tall' ? [720, 1280] : [1440, 810], only = String(a.only ?? '').split(',').filter(Boolean).map(Number)
const m = a.upto ? +a.upto + 1 : n
const dir = `${a.work ?? '.assets/film'}/${set}/${strip}`, inbox = dir + '/in', raw = dir + '/raw', all = dir + '/all', id = (i) => String(i).padStart(3, '0'), t0 = Date.now(), log = (m) => console.log(`${((Date.now() - t0) / 1000).toFixed(0)}s ${strip} ${set}: ${m}`)
const bpy = process.env.BPY_PYTHON ?? 'python3', py = process.env.PHOTO_PYTHON ?? 'python3'
const run = (cmd, argv) => { const s = { dead: null }; s.done = new Promise((ok, no) => { const c = spawn(cmd, argv.map(String), { stdio: ['ignore', 'pipe', 'pipe'] }); let err = ''; const see = (d) => { for (const l of String(d).split('\n')) if (/^frame|^plan|s key |Error|error/.test(l)) log(l) }; c.stdout.on('data', see); c.stderr.on('data', (d) => { err = (err + d).slice(-1500) }); c.on('close', (k, sig) => (k !== 0 ? no(new Error(`${argv[0]} stopped (${k ?? sig}): ${err}`)) : ok())) }); s.done.catch((e) => { s.dead = e }); return s }

let studio = null
const page = async () => {
  if (studio) return studio.page
  const need = move || strip === 'exterior' ? ORDER : strip === 'decking' ? ['decking', 'exterior', 'kitchen'] : [strip]
  studio = await openStudio({ only: need, w: Math.round(w / 3), h: Math.round(h / 3), tex: +(a.tex ?? (need.length > 3 ? 0.25 : 0.5)) })
  for (const s of need) await studio.page.evaluate(([i, gi]) => window.studio.load(i, { place: true, gi }).then(() => 0), [s, existsSync(`public/gi/${s}.bin`) ? [...(await readFile(`public/gi/${s}.bin`))] : null])
  log('scene ready'); return studio.page
}
/** A worker reads files from the inbox while we write them */
const feed = async (worker, ext, most, work) => {
  let c = 0; const room = async () => { while (!worker.dead && (await readdir(inbox)).filter((f) => f.endsWith(ext)).length >= most) await new Promise((k) => setTimeout(k, 100)); if (worker.dead) throw worker.dead }
  await work(async (call, o, name, meta) => {
    await room(); const p = await page(), [file, r] = await Promise.all([p.waitForEvent('download'), p.evaluate(([f, x]) => window.studio[f](x), [call, { strip, order: ORDER, ...o }])]), q = `${inbox}/${name ?? c++}`
    if (meta) { await file.saveAs(q + '.bin'); await writeFile(inbox + '/part', JSON.stringify({ ...meta, ...r, w: o.w, h: o.h })); await rename(inbox + '/part', q + '.json') } else { await file.saveAs(inbox + '/part'); await rename(inbox + '/part', q + '.bin') }
    return r
  })
  await writeFile(inbox + '/end', ''); await worker.done
}
const fresh = async () => { await rm(inbox, { recursive: true, force: true }); await mkdir(inbox, { recursive: true }) }, P = (i) => i / (n - 1)
/** Next to a room the house and the real garden give way to the light the room has in its own chapter: how much of that a moment of a move gets, and at which end */
const FADE = 7, alone = (i) => { const e = Math.min(i, n - 1 - i), end = i < n / 2 ? 'a' : 'b', t = e / FADE; return move && e && t < 1 && !['exterior', 'decking'].includes(strip.split('-')[end === 'a' ? 0 : 1]) ? { end, k: 1 - t * t * (3 - 2 * t) } : null }
const info = async (i, to, r) => { const { overlay, ...rest } = r; if (overlay) await writeFile(`${to}/${i}-over.png`, Buffer.from(overlay.split(',')[1], 'base64')); else await rm(`${to}/${i}-over.png`, { force: true }); await writeFile(`${to}/${i}.json`, JSON.stringify(rest)) }

/** The retouch: plain pictures; key moments as far apart as the one before still shows nearly all there is to see; those through the model; what it added laid on all of them */
async function polish(from) {
  const plain = dir + '/plain', tab = dir + '/tab', layers = dir + '/layers', worn = dir + '/worn', K = [0]
  await run(py, ['tools/film.py', from, plain, '--plain']).done; await mkdir(tab, { recursive: true }); await mkdir(layers, { recursive: true })
  const table = async (i, pair) => {
    const to = `${tab}/${id(i)}`; if (existsSync(to + '.json') && JSON.parse(await readFile(to + '.json', 'utf8')).pair.join() === pair.join()) return
    const p = await page(), [file, r] = await Promise.all([p.waitForEvent('download'), p.evaluate((o) => window.studio.motion(o), { strip, order: ORDER, p: P(i), pairs: [pair.map(P)], w, h, skip, glass: true })])
    await file.saveAs(to + '.bin'); await writeFile(to + '.json', JSON.stringify({ i, pair, w, h, ...r }))
  }
  await table(0, [0, 1])
  while (K.at(-1) < m - 1) {
    const a0 = K.at(-1), work = !move && strip !== 'exterior' && P(a0) > 0.28 && P(a0) < 0.86; let b = a0 + 1
    for (const step of work ? [8, 6, 4, 3, 2] : [16, 12, 9, 6, 4, 2]) {
      const t = Math.min(a0 + step, m - 1); if (t <= a0 + 1) break
      await table(t, [a0, t]); const seen = await new Promise((ok, no) => execFile(py, ['tools/polish.py', 'cover', plain, tab, '-', '--only', String(t)], (e, out) => (e ? no(e) : ok(+out.trim().split(' ').pop())))); if (seen > +(a.seen ?? 0.86)) { b = t; break }
    }
    await table(b, [a0, b]); K.push(b); for (let i = a0 + 1; i < b; i++) await table(i, [a0, b])
  }
  // A move starts and ends on the very pictures of the two chapters: it wears what they wear
  if (move) for (const [q, i, k] of [[0, 0, 126], [1, n - 1, 0]]) { const f = `${a.work ?? '.assets/film'}/${set}/${strip.split('-')[q]}/layers/${id(strip.startsWith('exterior') && !q ? 62 : k)}.npy`, to = `${layers}/${id(i)}.npy`; if (existsSync(f)) { await rm(to, { force: true }); await link(f, to) } }
  await writeFile(dir + '/keys.json', JSON.stringify(K)); await studio?.close(); studio = null; log(`${K.length} moments to retouch: ${K.join()}`)  // the model needs the memory
  await run(py, ['tools/polish.py', 'keys', plain, tab, layers, '--keys', K.join(), '--strip', strip]).done; log('retouched')
  await run(py, ['tools/polish.py', 'apply', plain, tab, layers, worn, '--only', Array.from({ length: m }, (_, i) => i).join()]).done; await rm(tab, { recursive: true, force: true }); return worn
}

async function main() {
  await mkdir(raw, { recursive: true })
  let real = only
  if (!only.length && !a.upto) {
    if (!existsSync(dir + '/plan.json')) {
      await fresh(); const s = { w: Math.round(w / 3), h: Math.round(h / 3), skip, live: true }
      await feed(run(py, ['tools/tween.py', 'plan', inbox, dir + '/plan.json', '--n', n, ...(a.error ? ['--error', a.error] : [])]), '.json', 40, async (send) => {
        for (let i = 0; i < n; i++) { const pairs = [8, 4, 2].map((k) => [i - (i % k), Math.min(i - (i % k) + k, n - 1)]).filter(([p, q]) => i !== p && i !== q); if (!pairs.length) pairs.push([i, i]); await send('motion', { p: P(i), pairs: pairs.map((q) => q.map(P)), ...s }, null, { i, pairs }) }
      })
    }
    // From the first line of the plan on, something new stands in almost every picture, and in the finished room lamps and glass pass close by
    // the camera: a picture mixed from two others would show ghosts of them
    const work = (i) => !move && strip !== 'exterior' && P(i) > 0.13
    real = JSON.parse(await readFile(dir + '/plan.json', 'utf8')).real; real = Array.from({ length: n }, (_, i) => i).filter((i) => real.includes(i) || work(i) || alone(i)); if (a.plan) { log(`${real.length} of ${n} to render`); return }
  }
  const todo = real.flatMap((i) => [{ i, name: id(i) }, ...(alone(i) ? [{ i, name: id(i) + '-alone', alone: alone(i).end }] : [])]).filter((q) => a.force || !existsSync(`${raw}/${q.name}.npy`))
  if (todo.length) {
    log(`${todo.length} moments to render`)
    // A lot at a time: first all of it is written out, then the browser goes, and the path tracer has the memory to itself
    const lot = +(a.lot ?? 30)
    for (let k = 0; k < todo.length; k += lot) {
      await fresh()
      await feed({ dead: null, done: null }, '.bin', Infinity, async (send) => { for (const q of todo.slice(k, k + lot)) await info(q.name, raw, await send('exportStrip', { p: P(q.i), w, h, alone: q.alone }, q.name)) })
      await studio?.close(); studio = null; log(`${Math.min(k + lot, todo.length)} of ${todo.length} written out`)
      await run(bpy, ['tools/pathtrace.py', inbox, raw, '--film', '--fast', '--layers', '--w', w, '--h', h, '--spp', a.spp ?? 8, '--look', 'tools/look.json']).done
      const lost = todo.slice(k, k + lot).filter((q) => !existsSync(`${raw}/${q.name}.npy`)); if (lost.length) throw new Error('not rendered: ' + lost.map((q) => q.name).join())
    }
  }
  const from = only.length ? raw : all
  if (!only.length) {
    await rm(all, { recursive: true, force: true }); await mkdir(all, { recursive: true }); await fresh()
    const have = (await readdir(raw)).filter((f) => /^\d+\.npy$/.test(f)).map((f) => parseInt(f)).filter((i) => i < m).sort((x, y) => x - y), s = { w: w * 1.5, h: h * 1.5, skip }
    for (const f of await readdir(raw)) if (!(parseInt(f) >= m)) await link(`${raw}/${f}`, `${all}/${f}`)
    if (have.length < m) await feed(run(py, ['tools/tween.py', 'fill', inbox, raw, all]), '.json', 3, async (send) => {
      let known = -1; const key = async (k) => { if (k > known) { await send('motion', { p: P(k), pairs: [[P(k), P(k)]], ...s }, null, { key: k }); known = k } }
      for (let i = 0; i < have.length - 1; i++) for (let j = have[i] + 1; j < have[i + 1]; j++) {
        await key(have[i]); await key(have[i + 1]); await send('motion', { p: P(j), pairs: [[P(have[i]), P(have[i + 1])]], ...s }, null, { i: j, pair: [have[i], have[i + 1]] })
        await info(id(j), all, await (await page()).evaluate((o) => window.studio.exportStrip(o), { strip, order: ORDER, p: P(j), w, h, scene: false }))
      }
    })
    log(`${m - have.length} moments filled in`)
  }
  await writeFile(from + '/fade.json', JSON.stringify(Object.fromEntries(real.filter(alone).map((i) => [id(i), alone(i).k]))))
  // Leaves and grass make big files and hide what compression does to them
  const worn = a.polish && !only.length ? await polish(from) : null
  await run(py, ['tools/film.py', from, `${a.out ?? 'public/frames'}/${set}/${strip}`, ...(worn ? ['--worn', worn] : []), '--quality', a.quality ?? (move || ['exterior', 'decking'].includes(strip) ? 64 : 80)]).done
  if (!only.length) { await rm(all, { recursive: true, force: true }); if (!a.upto) await run(py, ['tools/moves.py', `${a.out ?? 'public/frames'}/${set}/${strip}`]).done }
  log('done')
}
try { await main() } finally { await studio?.close() }
