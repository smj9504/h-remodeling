/** node tools/bake-gi.mjs kitchen bathroom basement   Pre-bake bounce light to public/gi/<scene>.bin (half floats) */
import { mkdir, writeFile } from 'node:fs/promises'
import { args, openStudio } from './lib.mjs'
const a = args(), ids = a._.length ? a._ : ['basement', 'kitchen', 'bathroom']
await mkdir('public/gi', { recursive: true })
for (const id of ids) {
  const { page, close } = await openStudio({ only: [id], w: 320, h: 180, tex: 0.25 })
  try {
    const b64 = await page.evaluate(([i, o]) => window.studio.load(i, o).then((r) => {
      const f = new Float32Array(1), u = new Uint32Array(f.buffer), all = r.states.flat(), out = new Uint16Array(all.length)
      for (let k = 0; k < all.length; k++) { f[0] = Math.max(-65000, Math.min(65000, all[k])); const x = u[0], s = (x >>> 16) & 0x8000, e = ((x >>> 23) & 255) - 112, m = (x >>> 13) & 1023; out[k] = e <= 0 ? s : s | (Math.min(e, 30) << 10) | m }
      let q = ''; const b = new Uint8Array(out.buffer); for (let k = 0; k < b.length; k += 32768) q += String.fromCharCode(...b.subarray(k, k + 32768)); return btoa(q)
    }), [id, { bounces: 3, cube: 16 }])
    const buf = Buffer.from(b64, 'base64'); await writeFile(`public/gi/${id}.bin`, buf); console.log(id, (buf.length / 1024).toFixed(0) + ' KB')
  } finally { await close() }
}
