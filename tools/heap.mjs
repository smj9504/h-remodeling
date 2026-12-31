// node tools/heap.mjs <python with bpy> : lets the broken cabinets of the kitchen fall on a heap, lot after lot, and writes down how they come to rest (src/three/kit/heaped.ts).
// Run it again after any change to `chunks` in src/three/kit/teardown.ts.
import { build } from 'esbuild'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
const py = process.argv[2], dir = mkdtempSync(join(tmpdir(), 'heap-')), file = 'src/three/kit/heaped.ts', out = join(dir, 'kit.mjs')
await build({ stdin: { contents: `export { chunks } from './src/three/kit/teardown'`, resolveDir: resolve('.') }, bundle: true, platform: 'node', format: 'esm', outfile: out, logLevel: 'error' })
const { chunks } = await import(pathToFileURL(out)), L = chunks()
writeFileSync(join(dir, 'in.json'), JSON.stringify(L.map((c) => ({ hit: c.hit, lot: c.lot, from: c.from, turn: c.turn }))))
execFileSync(py, ['tools/heap.py', join(dir, 'in.json'), join(dir, 'out.json')], { stdio: ['ignore', 'ignore', 'inherit'] })
const rest = JSON.parse(readFileSync(join(dir, 'out.json'), 'utf8')); rest.forEach((q, i) => console.log(i, 'lot', L[i].lot, q.slice(0, 3).map((v) => v / 1000).join(' ')))
writeFileSync(file, `${readFileSync(file, 'utf8').split('\n')[0]}\nexport const HEAPED: number[] = [${rest.flat().join(', ')}]\n`)
rmSync(dir, { recursive: true })
