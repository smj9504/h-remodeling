import { build } from 'esbuild'
import { chromium } from '@playwright/test'
import { createServer } from 'node:http'
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/** Bundle the studio, open it in headless Chromium, return the page and a close function. */
export async function openStudio({ w = 960, h = 540, quality = 'high', tex, msaa, entry = 'tools/studio.ts', only } = {}) {
  const release = await slot()
  const dir = await mkdtemp(join(tmpdir(), 'hr-studio-'))
  await build({ entryPoints: [entry], bundle: true, format: 'esm', splitting: true, outdir: dir, entryNames: 'studio', target: 'es2022', logLevel: 'error', plugins: only ? [onlyScenes(only)] : [], define: { 'process.env.NODE_ENV': '"production"' } })
  const server = createServer(async (q, r) => {
    const u = q.url.split('?')[0]
    if (u === '/') { r.setHeader('content-type', 'text/html'); return r.end('<!doctype html><style>body{margin:0}</style><canvas></canvas><script type="module" src="/studio.js"></script>') }
    if (u === '/models.json' || /^\/models\/[\w-]+\.glb$/.test(u)) try { return r.end(await readFile(u === '/models.json' ? 'src/content/models.json' : 'tools' + u)) } catch { r.statusCode = 404; return r.end() }
    try { r.setHeader('content-type', 'text/javascript'); r.end(await readFile(join(dir, u))) } catch { r.statusCode = 404; r.end() }
  }).listen(0)
  await new Promise((k) => server.once('listening', k))
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
  const page = await browser.newPage({ viewport: { width: w, height: h } })
  page.setDefaultTimeout(0)
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|swiftshader|GL Driver Message/i.test(m.text())) console.log('[browser]', m.text().slice(0, 1800)) })
  page.on('pageerror', (e) => console.log('[pageerror]', e.stack?.slice(0, 1200)))
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.waitForFunction(() => window.studio)
  await page.evaluate((o) => window.studio.init(o), { w, h, quality, tex, msaa })
  return { page, close: async () => { await browser.close(); server.close(); await rm(dir, { recursive: true, force: true }); await release() } }
}
/** Leave other scenes out of the bundle, so one half-written scene cannot break work on another. */
const onlyScenes = (ids) => ({ name: 'only', setup(b) {
  b.onResolve({ filter: /^\.\/[a-z]+$/ }, (a) => (/scenes[\\/]index\.ts$/.test(a.importer) && !ids.includes(a.path.slice(2)) ? { path: a.path, namespace: 'skip' } : undefined))
  b.onLoad({ filter: /.*/, namespace: 'skip' }, (a) => ({ contents: `export const ${a.path.slice(2)} = null`, loader: 'js' }))
} })

/** At most two software-rendered browsers at once: more would just starve each other. */
async function slot(n = +(process.env.HR_SLOTS ?? 2)) {
  for (let t = 0; ; t++) {
    for (let i = 0; i < n; i++) {
      const d = join(tmpdir(), `hr-slot-${i}`)
      try { await mkdir(d); await writeFile(join(d, 'pid'), String(process.pid)); const free = () => rm(d, { recursive: true, force: true }); process.on('SIGTERM', () => free().then(() => process.exit(143))); process.on('SIGINT', () => free().then(() => process.exit(130))); return free } catch (e) {
        if (e.code !== 'EEXIST') throw e
        const pid = +(await readFile(join(d, 'pid'), 'utf8').catch(() => '0'))
        if (pid) try { process.kill(pid, 0) } catch { await rm(d, { recursive: true, force: true }) }
        else if (Date.now() - (await stat(d).catch(() => ({ mtimeMs: Date.now() }))).mtimeMs > 60_000) await rm(d, { recursive: true, force: true }) // its owner died between making the folder and signing it
      }
    }
    if (t === 0) console.log('(waiting for a free render slot)')
    await new Promise((k) => setTimeout(k, 700))
  }
}

export const args = (argv = process.argv.slice(2)) => {
  const o = { _: [] }
  for (let i = 0; i < argv.length; i++) { const a = argv[i]; if (a.startsWith('--')) { const v = argv[i + 1]; if (v === undefined || v.startsWith('--')) o[a.slice(2)] = true; else { o[a.slice(2)] = v; i++ } } else o._.push(a) }
  return o
}
