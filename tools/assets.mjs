/** node tools/assets.mjs   (needs PHOTO_PYTHON: Python with numpy and opencv)   Download the scanned materials and sky named in tools/look.json into .assets (all CC0: ambientCG, Poly Haven) */
import { existsSync } from 'node:fs'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
const look = JSON.parse(await readFile('tools/look.json', 'utf8')), dir = '.assets', get = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(`${r.status} ${u}`); return Buffer.from(await r.arrayBuffer()) }
await mkdir(dir, { recursive: true })
/** Poly Haven: colour, roughness and normal picture of one surface */
const haven = async (id) => {
  const d = join(dir, id); if (existsSync(d)) return; const files = JSON.parse(await get(`https://api.polyhaven.com/files/${id}`)), pics = ['Diffuse', 'Rough', 'nor_gl'].map((k) => files[k]?.['2k']?.jpg?.url)
  if (pics.some((u) => !u?.startsWith('https://dl.polyhaven.org/'))) throw new Error('no pictures for ' + id)
  const got = await Promise.all(pics.map(get)); await mkdir(d); for (const [i, u] of pics.entries()) await writeFile(join(d, u.split('/').pop()), got[i]); console.log(id)
}
let boards = false
for (const id of new Set(Object.values(look.materials).map((m) => m.set).filter(Boolean))) {
  const d = join(dir, id); if (existsSync(d) || existsSync(join('tools/stone', id))) continue
  if (!/^\w+$/.test(id)) throw new Error('odd material name ' + id)
  if (id === 'OakBoards') { boards = true; continue }
  if (/^[a-z]/.test(id)) { await haven(id); continue }
  await mkdir(d); const z = join(dir, id + '.zip')
  try { await writeFile(z, await get(`https://ambientcg.com/get?file=${id}_2K-JPG.zip`)); execFileSync('unzip', ['-qo', z, '*_Color.jpg', '*_Roughness.jpg', '*_NormalGL.jpg', '-d', d], { stdio: 'ignore' }) } catch (e) { if (e.status !== 11) { await rm(d, { recursive: true }); throw e } } finally { await rm(z, { force: true }) }
  console.log(id)
}
const env = join(dir, look.env.file); if (!existsSync(env)) { const id = look.env.file.replace(/\.hdr$/, ''); await writeFile(env, await get(`https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/4k/${id}_4k.hdr`)); console.log(env) }
// Floor boards: single boards cut out of a scanned oak floor (tools/boards.py)
if (boards) { await haven('oak_wood_planks'); execFileSync(process.env.PHOTO_PYTHON ?? 'python3', ['tools/boards.py', dir], { stdio: 'inherit' }) }
