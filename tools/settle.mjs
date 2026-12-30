// node tools/settle.mjs <python with bpy> [heap ...] : lets the pieces of broken concrete fall and writes down how they come to rest (src/three/kit/settled.ts).
// Run it again after any change to the shapes or numbers in kit/cellar (`shatter`, `plate`, `shard`, `HEAPS`).
import { build } from 'esbuild'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
const [py, ...only] = process.argv.slice(2), dir = mkdtempSync(join(tmpdir(), 'settle-')), file = 'src/three/kit/settled.ts'
await build({ stdin: { contents: `export * from './src/three/kit/cellar'; export { SETTLED } from './src/three/kit/settled'; export { rng } from './src/three/kit/geo'`, resolveDir: resolve('.') }, bundle: true, platform: 'node', format: 'esm', outfile: join(dir, 'kit.mjs'), logLevel: 'error' })
const { HEAPS, lie, TRAY, PAIL, SETTLED, rng } = await import(pathToFileURL(join(dir, 'kit.mjs'))), quat = (x, y, z, a) => { const s = Math.sin(a / 2), l = Math.hypot(x, y, z) || 1; return [(x / l) * s, (y / l) * s, (z / l) * s, Math.cos(a / 2)] }, mul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]]
// what they fall on, as solid blocks: corners of each
const block = (x0, y0, z0, x1, y1, z1) => [x0, x1].flatMap((x) => [y0, y1].flatMap((y) => [z0, z1].map((z) => [x, y, z]))), bowl = (rings, y) => { const [A, B] = rings, n = A.length, top = B.map(([x, h, z], i) => [x + (x - A[i][0]) * 2.2, h + (h - A[i][1]) * 2.2, z + (z - A[i][2]) * 2.2]), out = ([x, h, z]) => [x * 1.9, h, z * 1.9]; return [block(-0.6, y - 0.4, -0.7, 0.6, y, 0.7), ...A.map((a, i) => { const e = (i + 1) % n, q = [a, A[e], top[i], top[e]]; return [...q, ...q.map(out)] })] }
const done = { ...SETTLED }
for (const [name, make] of Object.entries(HEAPS)) {
  if (only.length && !only.includes(name)) continue
  const { lumps, parts, drop } = make(), r = rng(name.length * 71 + 5), g = () => (r() + r() + r() + r() - 2) * 0.87, turn = () => quat(g(), g(), g(), 6.283 * r())
  let len = 0; for (const q of lumps) len = Math.max(len, Math.abs(q.home[1]) + 0.12)
  const wall = [block(-6, -1, -6, 6, 0, 6), block(-2, -1, -4, -0.655, 3, 4)], still = { toss: wall, strew: wall, stay: [block(-6, -1, -6, 6, -0.022, 6), block(-4, -0.5, -5, -0.279, 0.1, 5), block(0.279, -0.5, -5, 4, 0.1, 5), block(-4, -0.5, len, 4, 0.1, 6), block(-4, -0.5, -6, 4, 0.1, -len)], tray: bowl(TRAY, 0.35), edge: bowl(PAIL, 0.115), pour: bowl(PAIL, 0.15) }[drop]
  let first = 0; const batches = parts.map((end, lot) => {
    const b = lumps.slice(first, end).map((q, k) => {
      let p, w, t = k * 0.05
      if (drop === 'strew' || (drop === 'toss' && !lot)) { const big = q.R > 0.05; p = [(big ? 0.21 : 0.24) * g() - 0.08, 0.28 + 0.12 * r(), (big ? 0.42 : 0.5) * g()]; w = mul(quat(g(), 0.2 * g(), g(), (r() < 0.25 ? Math.PI : 0) + 0.25 * g()), quat(0, 1, 0, 6.283 * r())); t = k * 0.2 }
      else if (drop === 'toss') { const far = r() < 0.07; p = [far ? 0.2 * g() + 0.05 : 0.17 * g(), 0.6 + 0.2 * r(), (far ? 0.75 : 0.33) * g()]; w = mul(quat(g(), 0.3 * g(), g(), (r() < 0.36 ? Math.PI : 0) + 0.8 * g()), quat(0, 1, 0, 6.283 * r())); t = k * 0.16 }
      else if (drop === 'stay') { const bit = q.home[0] === 0 && q.home[1] === 0; w = bit ? turn() : quat(g(), 0.25 * g(), g(), 0.15 * g() * Math.min(1, 0.09 / q.R)); const low = Math.min(...q.hull.map((v) => 2 * (w[0] * w[1] + w[2] * w[3]) * v[0] + (1 - 2 * (w[0] * w[0] + w[2] * w[2])) * v[1] + 2 * (w[1] * w[2] - w[0] * w[3]) * v[2])); p = bit ? [(r() - 0.5) * 0.48, 0.05 + 0.1 * r(), (r() - 0.5) * 2 * (len - 0.15)] : [q.home[0] * 0.985, 0.006 - low + 0.035 * r(), q.home[1]]; t = 0 }
      else if (drop === 'tray') { const mid = q.R > 0.04; p = [(mid ? 0.055 : 0.07) * g(), mid ? 0.8 : 0.42 + 0.1 * r(), 0.04 + (k < 2 ? 0.05 : 0.15) * g()]; w = mid ? mul(quat(g(), 0, g(), (r() < 0.25 ? Math.PI : 0) + 0.12 * g()), quat(0, 1, 0, k < 2 ? 1.57 * (1 + 2 * (k % 2)) : 6.283 * r())) : turn(); t = lot ? k * 0.4 : k * 0.03 }
      else if (drop === 'edge') { const big = q.R > 0.1, a = k * 3.14; p = big ? [0.054 * Math.sin(a), 0.36, 0.054 * Math.cos(a)] : [0.035 * g(), q.R > 0.04 ? 0.6 + 0.1 * r() : 0.15, 0.035 * g()]; w = big ? mul(quat(0, 1, 0, a + Math.PI / 2), mul(quat(0, 0, 1, Math.PI / 2 + 0.05 * g()), quat(0, 1, 0, lie(q)[1]))) : turn(); t = k * (q.R > 0.04 ? 0.35 : 0.05) }
      else { p = [0.05 * g(), 0.5 + 0.1 * r(), 0.05 * g()]; w = turn(); t = k * 0.06 }
      return { hull: q.hull.map((v) => v.map((x) => +x.toFixed(4))), p, w, t }
    }); first = end; return b
  })
  writeFileSync(join(dir, 'in.json'), JSON.stringify({ still, batches, squeeze: drop === 'stay' ? 0.935 : 0.99, calm: drop === 'stay', keep: drop === 'toss' || drop === 'strew' ? [-0.66, -1.3, 0.47, 1.9] : null }))
  execFileSync(py, ['tools/settle.py', join(dir, 'in.json'), join(dir, 'out.json')], { stdio: ['ignore', 'ignore', 'inherit'] })
  done[name] = JSON.parse(readFileSync(join(dir, 'out.json'), 'utf8')).flatMap((q) => ((drop === 'edge' || drop === 'pour') && Math.hypot(q[0], q[2]) > 128) || (drop === 'tray' && q[1] < 325) ? [0, -9000, 0, 0, 0, 0, 1000] : q); console.log(name, lumps.length, 'pieces, highest', Math.max(...done[name].filter((_, i) => i % 7 === 1)) / 1000)
}
writeFileSync(file, `/** Where the pieces of every heap in kit/cellar came to rest when they were let fall (tools/settle.mjs): x, y, z in millimetres and the turn as a quaternion in thousandths, seven numbers a piece. */\nexport const SETTLED: Record<string, number[]> = {\n${Object.entries(done).map(([k, v]) => `  ${k}: [${v.join(',')}],`).join('\n')}\n}\n`)
rmSync(dir, { recursive: true })
