#!/usr/bin/env node
/**
 * Render stills of a scene without starting the site.
 *   node tools/shot.mjs <scene> --p 0,0.5,1 [--still name,name] [--cam "x,y,z,lx,ly,lz,fov[,exposure]"] [--style id]
 *        [--with exterior:1,kitchen:0]  also load these scenes at that progress; everything is placed at its spot in the house
 *        [--w 960 --h 540] [--quality high|medium|low] [--tex 0.5] [--nogi] [--bounces 2] [--out dir] [--sheet]
 * Prints build/bake time and triangle counts. --sheet also writes one contact sheet.
 */
import { mkdir, writeFile, readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'
import { args, openStudio } from './lib.mjs'

const a = args(), id = a._[0]
const w = +(a.w ?? 960), h = +(a.h ?? 540), out = a.out ?? '.shots'
await mkdir(out, { recursive: true })
const extra = a.with ? String(a.with).split(',').map((x) => x.split(':')) : []
const { page, close } = await openStudio({ only: [id, ...extra.map((x) => x[0])], w, h, quality: a.quality ?? 'high', tex: a.tex ? +a.tex : 0.5, msaa: a.msaa !== undefined ? +a.msaa : undefined })
try {
  for (const [x, p] of extra) await page.evaluate(([i, q]) => window.studio.load(i, { place: true, bake: false }).then(() => window.studio.hold(i, q)), [x, +(p ?? 1)])
  const giFile = `public/gi/${id}.bin`
  const gi = a.usegi && existsSync(giFile) ? [...(await readFile(giFile))] : null
  const r = await page.evaluate(([i, o]) => window.studio.load(i, o).then((x) => ({ ...x, states: x.states.length })), [id, { style: a.style, gi, place: extra.length > 0, bake: !a.nogi, bounces: a.bounces ? +a.bounces : 1, cube: 8 }])
  console.log(`build ${(r.build / 1e3).toFixed(1)}s  bake ${(r.bake / 1e3).toFixed(1)}s  tris ${r.info.tris.toLocaleString()}  meshes ${r.info.meshes}  textures ${r.info.textures}  programs ${r.info.programs}`)
  const jobs = []
  for (const s of a.still ? String(a.still).split(',') : []) jobs.push({ name: s, still: s, p: 1 })
  for (const p of a.p !== undefined ? String(a.p).split(',') : a.still ? [] : ['0', '0.5', '1']) {
    const c = a.cam ? String(a.cam).split(',').map(Number) : null
    jobs.push({ name: `p${(+p).toFixed(3)}${a.tag ? '-' + a.tag : ''}`, p: +p, cam: c ? { pos: c.slice(0, 3), look: c.slice(3, 6), fov: c[6] ?? 45, exposure: c[7] } : undefined })
  }
  const files = []
  for (const j of jobs) {
    const t = Date.now(), url = await page.evaluate((o) => window.studio.shot(o), { id, p: j.p, still: j.still, cam: j.cam })
    const f = join(out, `${id}${a.style ? '-' + a.style : ''}-${j.name}.png`)
    await writeFile(f, Buffer.from(url.split(',')[1], 'base64')); files.push([f, j.name]); console.log(f, ((Date.now() - t) / 1000).toFixed(1) + 's')
  }
  if (a.sheet && files.length > 1) {
    const cols = +(a.cols ?? (files.length > 4 ? 3 : 2)), cw = +(a.cell ?? 640), ch = Math.round((cw * h) / w), rows = Math.ceil(files.length / cols)
    const f = join(out, `${id}-sheet.jpg`)
    await sharp({ create: { width: cols * cw, height: rows * ch, channels: 3, background: '#222' } }).composite(await Promise.all(files.map(async ([p, n], i) => ({ input: await sharp(p).resize(cw, ch).composite([{ input: Buffer.from(`<svg width="${cw}" height="22"><rect width="90" height="22" fill="#000a"/><text x="6" y="16" fill="#fff" font-size="14" font-family="sans-serif">${n}</text></svg>`), top: 0, left: 0 }]).toBuffer(), left: (i % cols) * cw, top: Math.floor(i / cols) * ch })))).jpeg({ quality: 88 }).toFile(f)
    console.log(f)
  }
} finally { await close() }
