/** node tools/assets.mjs   Download the scanned materials and sky named in tools/look.json into .assets (all CC0: ambientCG, Poly Haven) */
import { existsSync } from 'node:fs'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
const look = JSON.parse(await readFile('tools/look.json', 'utf8')), dir = '.assets', get = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(`${r.status} ${u}`); return Buffer.from(await r.arrayBuffer()) }
await mkdir(dir, { recursive: true })
for (const id of new Set(Object.values(look.materials).map((m) => m.set).filter(Boolean))) {
  const d = join(dir, id); if (existsSync(d)) continue
  if (!/^\w+$/.test(id)) throw new Error('odd material name ' + id)
  await mkdir(d); const z = join(dir, id + '.zip')
  try { await writeFile(z, await get(`https://ambientcg.com/get?file=${id}_2K-JPG.zip`)); execFileSync('unzip', ['-qo', z, '*_Color.jpg', '*_Roughness.jpg', '*_NormalGL.jpg', '-d', d], { stdio: 'ignore' }) } catch (e) { if (e.status !== 11) { await rm(d, { recursive: true }); throw e } } finally { await rm(z, { force: true }) }
  console.log(id)
}
const env = join(dir, look.env.file); if (!existsSync(env)) { const id = look.env.file.replace(/\.hdr$/, ''); await writeFile(env, await get(`https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/4k/${id}_4k.hdr`)); console.log(env) }
