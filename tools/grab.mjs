// node tools/grab.mjs <out dir> strip:index[:set] ... : keeps exported moments so one picture can be rendered again and again with other settings
import { writeFile, rename, mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { openStudio } from './lib.mjs'
const [out, ...jobs] = process.argv.slice(2), ORDER = ['exterior', 'basement', 'kitchen', 'bathroom', 'decking']; await mkdir(out, { recursive: true })
for (const j of jobs) {
  const [strip, i, set = 'wide'] = j.split(':'), move = strip.includes('-'), n = move ? 31 : strip === 'exterior' ? 63 : 127, [w, h] = set === 'tall' ? [720, 1280] : [1440, 810]
  const need = move || strip === 'exterior' ? ORDER : strip === 'decking' ? ['decking', 'exterior', 'kitchen'] : [strip]
  const st = await openStudio({ only: need, w: Math.round(w / 3), h: Math.round(h / 3), tex: need.length > 3 ? 0.25 : 0.5 })
  for (const s of need) await st.page.evaluate(([i, gi]) => window.studio.load(i, { place: true, gi }).then(() => 0), [s, existsSync(`public/gi/${s}.bin`) ? [...(await readFile(`public/gi/${s}.bin`))] : null])
  const [f, r] = await Promise.all([st.page.waitForEvent('download', { timeout: 120000 }), st.page.evaluate((o) => window.studio.exportStrip(o), { strip, order: ORDER, p: +i / (n - 1), w, h })]); const name = `${out}/${strip}-${set}-${String(i).padStart(3, '0')}`
  await f.saveAs(name + '.bin'); const { overlay, ...rest } = r; if (overlay) await writeFile(name + '-over.png', Buffer.from(overlay.split(',')[1], 'base64')); await writeFile(name + '.json', JSON.stringify(rest)); console.log(name); await st.close()
}
