/** Collect what has been rendered into src/content/render-manifest.json and src/content/note-tracks.json */
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { readdir, readFile, stat, writeFile } from 'node:fs/promises'
import sharp from 'sharp'
import { load } from './lib.mjs'
// The label files next to the pictures stay on the computer that rendered them, so elsewhere the tracks we have are kept
const tracks = JSON.parse(await readFile('src/content/note-tracks.json', 'utf8').catch(() => '{}'))
const frames = {}, images = {}, hash = createHash('sha1'), ls = (d) => (existsSync(d) ? readdir(d) : [])
for (const set of await ls('public/frames')) for (const strip of await ls(`public/frames/${set}`)) {
  const files = (await readdir(`public/frames/${set}/${strip}`)).sort(), pics = files.filter((f) => f.endsWith('.webp')); if (!pics.length) continue
  if (+pics.at(-1).slice(0, 3) !== pics.length - 1) { console.log(`skipped ${set}/${strip}: frames are missing`); continue }
  frames[`${set}/${strip}`] = pics.length; for (const f of pics) hash.update(f + (await stat(`public/frames/${set}/${strip}/${f}`)).size)
  if (files.includes('moves.json')) hash.update(await readFile(`public/frames/${set}/${strip}/moves.json`))
  const notes = []; for (const f of files.filter((q) => /^\d+\.json$/.test(q))) notes.push(JSON.parse(await readFile(`public/frames/${set}/${strip}/${f}`)))
  if (set === 'wide' && notes.length === pics.length) // By wording, not by position: a strip can hold pictures from before a label was added
    tracks[strip] = [...new Set(notes.flatMap((q) => q.texts))].map((text) => ({ text, at: notes.map((q) => q.notes[q.texts.indexOf(text)] ?? null) })).filter((n) => n.at.some(Boolean))
}
for (const f of (await ls('public/renders')).filter((q) => q.endsWith('.webp'))) {
  const p = `public/renders/${f}`, m = await sharp(p).metadata(), blur = await sharp(p).resize(16, 16, { fit: 'inside' }).webp({ quality: 40 }).toBuffer()
  images[f.slice(0, -5)] = { w: m.width, h: m.height, blur: `data:image/webp;base64,${blur.toString('base64')}` }; hash.update(await readFile(p))
}
// "Try your finishes" (tools/stills.mjs finishes): sizes of the base picture, and a small sample of every material cut out of the room with it. A version of its own, so new layers do not make visitors fetch the film again.
const rooms = {}, around = {}, { FINISHES, AROUND } = await load('src/content/finishes.ts'), { picturesOf, stackOf, starting } = await load('src/lib/finishes.ts')
for (const [room, parts] of Object.entries(FINISHES)) {
  const dir = `public/renders/finishes/${room}`, files = await ls(dir), widths = files.map((f) => +/^base-(\d+)\.webp$/.exec(f)?.[1]).filter(Boolean).sort((a, b) => a - b); if (!widths.length) continue
  const lost = picturesOf(room).flatMap((n) => widths.map((w) => `${n}-${w}.webp`)).filter((f) => !files.includes(f)); if (lost.length) { console.log(`skipped the finishes of the ${room}: no ${lost.join(', ')}`); continue }
  const big = `${dir}/base-${widths.at(-1)}.webp`, { width: w, height: h } = await sharp(big).metadata(), samples = {}, mark = createHash('sha1')
  for (const p of parts) for (const o of p.options) {
    const [x, y, s] = p.sample, d = Math.round(s * w), spot = { left: Math.round(x * w - d / 2), top: Math.round(y * h - d / 2), width: d, height: d }, [under, ...over] = stackOf(room, { ...starting(room), ...p.sampleWith, [p.id]: o.id }), part = (n) => sharp(`${dir}/${n}-${w}.webp`).extract(spot).png().toBuffer()
    // Rooms without a stack: the sample must be all this part
    if (under === 'base' && (await sharp(await part(`${p.id}-${o.id}`)).ensureAlpha().stats()).channels[3].mean < 250) console.log(`the sample of ${room} ${p.id} ${o.id} is not all ${p.id}: move "sample" in src/content/finishes.ts`)
    const cut = await sharp(await sharp(await part(under)).composite(await Promise.all(over.map(async (n) => ({ input: await part(n) })))).png().toBuffer()).removeAlpha().resize(p.sample[2] > 0.12 ? 160 : 96).linear([...p.light], [0, 0, 0]).webp({ quality: 62, effort: 6 }).toBuffer()
    samples[`${p.id}-${o.id}`] = `data:image/webp;base64,${cut.toString('base64')}`
  }
  for (const f of files.sort()) mark.update(await readFile(`${dir}/${f}`))
  rooms[room] = { v: mark.digest('hex').slice(0, 8), w, h, widths, blur: `data:image/webp;base64,${(await sharp(big).resize(16, 16, { fit: 'inside' }).webp({ quality: 40 }).toBuffer()).toString('base64')}`, samples }
}
// The same rooms to look around in (--around): only their sizes, the swatches come from the flat pictures
for (const room of Object.keys(AROUND)) {
  const dir = `public/renders/finishes/${room}-around`, files = (await ls(dir)).sort(), widths = files.map((f) => +/^base-(\d+)\.webp$/.exec(f)?.[1]).filter(Boolean).sort((a, b) => a - b); if (!widths.length) continue
  const lost = picturesOf(room).flatMap((n) => widths.map((w) => `${n}-${w}.webp`)).filter((f) => !files.includes(f)); if (lost.length) { console.log(`skipped looking around in the ${room}: no ${lost.join(', ')}`); continue }
  const big = `${dir}/base-${widths.at(-1)}.webp`, { width: w, height: h } = await sharp(big).metadata(), mark = createHash('sha1').update(JSON.stringify(AROUND[room])); for (const f of files) mark.update(await readFile(`${dir}/${f}`))
  around[room] = { v: mark.digest('hex').slice(0, 8), w, h, widths, blur: `data:image/webp;base64,${(await sharp(big).resize(32, 16, { fit: 'inside' }).webp({ quality: 40 }).toBuffer()).toString('base64')}` }
}
// Link previews: first frame of the house, last frame of each room. They travel without the page, so the picture itself says what it is.
const tag = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><rect x="28" y="562" width="186" height="42" rx="3" fill="#0c1310" fill-opacity=".72"/><text x="121" y="591" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="24" font-weight="600" fill="#fff">3D rendering</text></svg>')
for (const [strip, last, name] of [['exterior', 0, 'og'], ...['basement', 'kitchen', 'bathroom', 'decking'].map((s) => [s, 1, `og-${s}`])]) { const n = frames[`wide/${strip}`]; if (n) await sharp(`public/frames/wide/${strip}/${String(last * (n - 1)).padStart(3, '0')}.webp`).resize(1200, 630, { fit: 'cover' }).composite([{ input: tag }]).jpeg({ quality: 86, mozjpeg: true }).toFile(`public/${name}.jpg`) }
await writeFile('src/content/render-manifest.json', JSON.stringify({ v: hash.digest('hex').slice(0, 8), frames, images, rooms, around }) + '\n'); await writeFile('src/content/note-tracks.json', JSON.stringify(tracks) + '\n')
console.log(Object.keys(frames).length, 'strips,', Object.keys(images).length, 'pictures,', Object.keys(rooms).length, 'rooms to try finishes in,', Object.keys(around).length, 'to look around in,', Object.keys(tracks).length, 'label tracks')
