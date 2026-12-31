import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { openStudio } from './lib.mjs'
const [i, x, y] = process.argv.slice(2).map(Number), s = await openStudio({ only: ['basement'], w: 1440, h: 810, tex: 0.1 })
await s.page.evaluate(([gi]) => window.studio.load('basement', { place: true, gi }).then(() => 0), [existsSync('public/gi/basement.bin') ? [...(await readFile('public/gi/basement.bin'))] : null])
console.log(await s.page.evaluate(([p, x, y]) => {
  const st = window.studio; st.frame({ strip: 'basement', p, order: ['exterior', 'basement', 'kitchen', 'bathroom', 'decking'], quality: 1 }); const e = st.engine(), all = []; e.scene.traverseVisible((o) => { if (o.isMesh || o.isPoints) all.push(o) })
  const c = new OffscreenCanvas(9, 9), g = c.getContext('2d', { willReadFrequently: true }), px = () => { e.render(0.016); e.renderer.getContext().finish(); g.drawImage(e.renderer.domElement, x - 4, y - 4, 9, 9, 0, 0, 9, 9); const d = g.getImageData(4, 4, 1, 1).data; return d[0] + d[1] + d[2] }
  const with0 = px(); let set = all, log = ['with all ' + with0 + ' of ' + all.length]
  while (set.length > 1) { const a = set.slice(0, set.length >> 1), b = set.slice(set.length >> 1); a.forEach((o) => (o.layers.mask = 0)); const v = px(); a.forEach((o) => (o.layers.mask = 1)); if (Math.abs(v - with0) > 60) { set = a; log.push('a ' + v) } else { set = b; log.push('b ' + v) } }
  const o = set[0], q = o.geometry.clone().applyMatrix4(o.matrixWorld); q.computeBoundingBox(); let par = o, n = []; while (par) { n.push(par.name + '/' + par.type); par = par.parent }
  const near = [-3,-2,-1,0,1,2,3].map((d) => st.pick(x / 1440, (y + d) / 810)[0]); return [near.join(' ;; '), log.join(', '), o.material?.name, o.material?.color?.getHexString(), JSON.stringify(q.boundingBox), o.count, n.join(' < ')].join('\n')
}, [i / 126, x, y]))
await s.close()
