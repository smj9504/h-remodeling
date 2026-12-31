import { expect, test, type Page } from '@playwright/test'
import { FINISHES, type RoomId } from '../src/content/finishes'
import { picturesOf, stackOf, starting } from '../src/lib/finishes'

/** "Try your finishes". The phone shows the materials of one part at a time, so there a part is opened first. */
const fin = (page: Page) => page.locator('.fin'), radio = (page: Page, name: string) => fin(page).getByRole('radio', { name, exact: true }), shown = (page: Page) => fin(page).locator('.fin-stack.shown img[data-layer]')
const part = async (page: Page, name: string) => { const b = fin(page).locator('.fin-parts').getByRole('button', { name, exact: true }); if (await b.isVisible()) await b.click() }
const layers = async (page: Page) => (await shown(page).evaluateAll((all) => all.map((e) => (e as HTMLElement).dataset.layer!))).sort()
const START = ['backsplash-zellige', 'cabinets-white', 'countertop-veined', 'floor-oak'], open = async (page: Page, path = '/kitchen') => { const room = path === '/bathroom' ? 'bathroom' : 'kitchen'; await page.goto(path + '#finishes'); await expect(shown(page)).toHaveCount(stackOf(room, starting(room)).length - 1) }

for (const path of ['/', '/kitchen']) test(`${path}: a material changes the picture at once, above the price tool`, async ({ page }) => {
  await open(page, path); expect(await layers(page)).toEqual(START)
  expect(await page.evaluate(() => { const s = [...document.querySelectorAll('main > section')].map((e) => e.id); return s.indexOf('estimate') - s.indexOf('finishes') })).toBe(1)
  await radio(page, 'Navy').check(); await part(page, 'Floor'); await radio(page, 'Walnut').check()
  await expect.poll(() => layers(page)).toEqual(['backsplash-zellige', 'cabinets-navy', 'countertop-veined', 'floor-walnut'])
  await expect(fin(page).locator('.fin-side dd')).toHaveText(['Navy', 'Veined quartz', 'Zellige', 'Walnut']); await expect(fin(page).getByText('3D rendering, not a real project')).toBeVisible(); await expect(fin(page).getByText('Check a real sample')).toBeVisible()
})
test('rooms without pictures have no picker', async ({ page }) => { await page.goto('/basement'); await expect(fin(page)).toHaveCount(0) })

test('nothing blinks: the old material stays until the new picture is here', async ({ page }) => {
  let go = () => {}; const held = new Promise<void>((ok) => { go = ok }); await page.route('**/cabinets-green-*.webp*', async (r) => { await held; await r.continue() })
  await open(page); await radio(page, 'Deep green').check(); await expect(fin(page).locator('.fin-picture')).toHaveAttribute('aria-busy', 'true'); await page.waitForTimeout(500); expect(await layers(page)).toEqual(START)
  go(); await expect.poll(() => layers(page)).toContain('cabinets-green'); await expect.poll(() => layers(page)).not.toContain('cabinets-white'); await expect(fin(page).locator('.fin-picture')).toHaveAttribute('aria-busy', 'false')
})
test('a picture that fails says so, keeps the old one, and can be tried again', async ({ page }) => {
  let bad = true; await page.route('**/cabinets-navy-*.webp*', (r) => (bad ? r.abort() : r.continue())); await open(page); await radio(page, 'Navy').check()
  await expect(fin(page).getByRole('alert')).toContainText('did not load'); expect(await layers(page)).toEqual(START)
  bad = false; await fin(page).getByRole('button', { name: 'Try again' }).click(); await expect.poll(() => layers(page)).toContain('cabinets-navy'); await expect(fin(page).getByRole('alert')).toHaveCount(0)
})

test('first the picture on show is fetched, then the other materials, and nothing at all from far away', async ({ page }) => {
  const got: string[] = []; page.on('request', (r) => { const m = /finishes\/kitchen\/(.+)-\d+\.webp/.exec(r.url()); if (m) got.push(m[1]) })
  await page.goto('/'); await page.waitForTimeout(1200); expect(got.filter((n) => n !== 'base')).toEqual([])
  await fin(page).evaluate((e) => e.scrollIntoView({ behavior: 'instant' })); await expect(shown(page)).toHaveCount(4); await expect.poll(() => new Set(got).size).toBe(picturesOf('kitchen').length)
  expect(got.filter((n) => n !== 'base').slice(0, 4).sort()).toEqual(START); const before = got.length; await radio(page, 'Navy').check(); await expect.poll(() => layers(page)).toContain('cabinets-navy'); expect(got.length).toBe(before)
})

test('the keyboard is enough', async ({ page }) => {
  await open(page); await radio(page, 'White').focus(); await page.keyboard.press('ArrowRight'); await expect(radio(page, 'Navy')).toBeChecked(); await expect(radio(page, 'Navy')).toBeFocused(); await page.keyboard.press('ArrowRight'); await expect.poll(() => layers(page)).toContain('cabinets-green')
})

test('the address keeps the picks, and drops what is not on the list', async ({ page }) => {
  await open(page); await radio(page, 'Navy').check(); await expect(page).toHaveURL(/\?kitchen=cabinets\.navy_countertop\.veined_backsplash\.zellige_floor\.oak#finishes$/)
  await page.reload(); await expect(radio(page, 'Navy')).toBeChecked(); await expect.poll(() => layers(page)).toContain('cabinets-navy')
  await page.goto('/?kitchen=cabinets.green_floor.gold_roof.tin#finishes'); await expect(radio(page, 'Deep green')).toBeChecked(); await expect(fin(page).locator('.fin-side dd')).toHaveText(['Deep green', 'Veined quartz', 'Zellige', 'Light oak'])
})
test('picks made quickly one after the other all count', async ({ page }) => {
  await open(page); await radio(page, 'Navy').evaluate((e: HTMLInputElement) => { const all = [...e.closest('.fin')!.querySelectorAll<HTMLInputElement>('input[type=radio]')], by = (n: string) => all.find((i) => i.parentElement!.textContent === n)!; for (const n of ['Navy', 'Natural oak', 'Walnut', 'Deep green', 'Subway']) by(n).click() })
  await expect.poll(() => layers(page)).toEqual(['backsplash-subway', 'cabinets-green', 'countertop-veined', 'floor-walnut']); await page.waitForTimeout(300); await expect(radio(page, 'Deep green')).toBeChecked(); await expect(page).toHaveURL(/cabinets\.green_.*floor\.walnut/)
})

test('"See a price range" opens the same room, keeps the picks, and picking keeps the price answers', async ({ page }) => {
  await open(page, '/'); await radio(page, 'Navy').check(); await fin(page).getByRole('link', { name: 'See a price range' }).click()
  await expect(page.locator('.est-services [aria-pressed=true]')).toHaveText('Kitchen'); await expect(page).toHaveURL(/service=kitchen.*kitchen=cabinets\.navy/); await expect(radio(page, 'Navy')).toBeChecked()
  const range = page.locator('.est-range'); await page.getByRole('radio', { name: /U-shape/ }).check(); await page.getByRole('radio', { name: /^Essential/ }).check(); const mine = (await range.textContent())!
  await part(page, 'Floor'); await radio(page, 'Walnut').check(); await page.waitForTimeout(300); await expect(range).toHaveText(mine); await expect(page.getByRole('radio', { name: /U-shape/ })).toBeChecked()
  // Another price link leaves the picks out of the address; they come back
  await page.locator('.addons').getByRole('link', { name: 'Floor sanding prices' }).click(); await expect(page.locator('.est-services [aria-pressed=true]')).toHaveText('Floor sanding'); await expect(page).toHaveURL(/kitchen=cabinets\.navy.*floor\.walnut/); await expect(radio(page, 'Walnut')).toBeChecked()
  await page.goto('/kitchen'); await fin(page).getByRole('link', { name: 'See a price range' }).click(); await expect(page).toHaveURL(/\/kitchen#estimate$/); await expect(page.locator('#estimate')).toBeInViewport()
})

test('the quote form sends the picks only when there are any, and only if the visitor agrees', async ({ page }) => {
  type Sent = { selection?: { service: string; finishes?: object }; finishes?: { kitchen?: object } }; let sent: Sent = {}
  await page.route('**/api/quote', (r) => { sent = r.request().postDataJSON(); return r.fulfill({ status: 502, json: { error: 'Not sent.' } }) })
  const send = async () => { sent = {}; await page.getByRole('button', { name: 'Request a quote' }).click(); await expect.poll(() => Object.keys(sent).length).toBeGreaterThan(0); return sent }, navy = { cabinets: 'navy', countertop: 'veined', backsplash: 'zellige', floor: 'oak' }
  await open(page); await page.getByLabel('Name').fill('Test Person'); await page.getByLabel('Phone').fill('703 555 0134'); await expect(page.locator('.attach')).toHaveCount(0); let s = await send(); expect(s.finishes).toBeUndefined(); expect(s.selection).toBeUndefined()
  await radio(page, 'Navy').check(); await expect(page.locator('.attach')).toContainText('navy cabinets'); s = await send(); expect(s.finishes).toEqual({ kitchen: navy }); expect(s.selection).toBeUndefined()
  await page.getByRole('radio', { name: /U-shape/ }).check(); s = await send(); expect(s.selection).toMatchObject({ service: 'kitchen', finishes: navy }); expect(s.finishes).toBeUndefined()
  await page.getByLabel(/Include the finishes/).uncheck(); s = await send(); expect(s.selection!.service).toBe('kitchen'); expect(s.selection!.finishes).toBeUndefined(); expect(s.finishes).toBeUndefined()
})

test('materials and picture are on screen together, and the swatches are big enough for a finger', async ({ page, isMobile }) => {
  for (const path of ['/kitchen', '/bathroom']) for (const [width, height] of isMobile ? [[390, 664], [320, 568], [844, 390], [768, 1024]] : [[1440, 900], [1280, 720], [1024, 768]]) {
    await page.setViewportSize({ width, height }); await open(page, path); expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${width}`).toBeLessThanOrEqual(0)
    await fin(page).locator('.fin-bar').evaluate((e, up) => scrollTo({ top: Math.min(e.getBoundingClientRect().top, document.querySelector('.fin-picture')!.getBoundingClientRect().top) + scrollY - up, behavior: 'instant' }), 60); await page.waitForTimeout(200)
    const pic = (await fin(page).locator('.fin-picture').boundingBox())!; expect(pic.y, `${width}x${height}`).toBeGreaterThanOrEqual(59); expect(pic.y + pic.height, `${width}x${height}`).toBeLessThanOrEqual(height + 1)
    for (const { name } of FINISHES[path.slice(1) as RoomId]) { await part(page, name); for (const s of await fin(page).locator('.swatch:visible').all()) { const b = (await s.boundingBox())!; expect(Math.min(b.width, b.height), `${width} ${name}`).toBeGreaterThanOrEqual(44); expect(b.x).toBeGreaterThanOrEqual(0); expect(b.x + b.width).toBeLessThanOrEqual(width) } }
  }
})

test('with reduced motion the picture changes without a fade', async ({ browser }) => {
  const page = await (await browser.newContext({ reducedMotion: 'reduce', baseURL: 'http://localhost:3457' })).newPage(); await open(page); await radio(page, 'Navy').check(); await expect.poll(() => layers(page)).toContain('cabinets-navy')
  expect(await fin(page).locator('[data-layer=cabinets-navy]').evaluate((e) => getComputedStyle(e.parentElement!).transitionDuration)).toBe('0s')
})

/** Looking around */
const wide = (page: Page) => fin(page).locator('.around canvas'), yaw = async (page: Page) => Number(await wide(page).getAttribute('data-yaw'))
test('the kitchen can be looked around in: drag, buttons and arrow keys turn it, and the wide pictures come only when asked for', async ({ page }) => {
  const got: string[] = []; page.on('request', (r) => { if (r.url().includes('kitchen-around')) got.push(r.url()) }); await open(page); await page.waitForTimeout(400); expect(got).toEqual([])
  await fin(page).getByRole('button', { name: 'Look around' }).click(); await expect(wide(page)).toHaveAttribute('data-shown', /cabinets-white/); await expect(fin(page).getByText('Drag to look around')).toBeVisible(); await expect.poll(() => yaw(page)).toBe(0)
  await wide(page).scrollIntoViewIfNeeded(); const b = (await wide(page).boundingBox())!, y = b.y + b.height * 0.35; await page.mouse.move(b.x + b.width * 0.25, y); await page.mouse.down(); await page.mouse.move(b.x + b.width * 0.75, y, { steps: 8 }); await page.waitForTimeout(150); await page.mouse.up()
  const after = await yaw(page); expect(after).toBeLessThan(-30); expect(after).toBeGreaterThan(-60); await expect(fin(page).getByText('Drag to look around')).toHaveCount(0)
  await fin(page).getByRole('button', { name: 'Turn right' }).click(); await expect.poll(() => yaw(page)).toBe(after + 30); await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft'); await expect.poll(() => yaw(page)).toBe(after - 30)
  for (const n of ['Turn left', 'Turn right', 'Back to still view']) { const q = (await fin(page).getByRole('button', { name: n }).boundingBox())!; expect(Math.min(q.width, q.height)).toBeGreaterThanOrEqual(44) }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0); await fin(page).getByRole('button', { name: 'Back to still view' }).click(); await expect(wide(page)).toHaveCount(0); expect(await layers(page)).toEqual(START)
})
test('looking around: a material changes the whole room at once, the view stays where it is, and the still picture has it too', async ({ page }) => {
  let go = () => {}; const held = new Promise<void>((ok) => { go = ok }); await page.route('**/kitchen-around/cabinets-green-*.webp*', async (r) => { await held; await r.continue() })
  await open(page); await fin(page).getByRole('button', { name: 'Look around' }).click(); await expect(wide(page)).toHaveAttribute('data-shown', /cabinets-white/); await fin(page).getByRole('button', { name: 'Turn left' }).click(); await expect.poll(() => yaw(page)).toBeLessThan(-20); await page.waitForTimeout(600); const was = await yaw(page), before = await wide(page).screenshot()
  await radio(page, 'Deep green').check(); await expect(fin(page).locator('.fin-picture')).toHaveAttribute('aria-busy', 'true'); await page.waitForTimeout(400); expect(await wide(page).getAttribute('data-shown')).toContain('cabinets-white')
  go(); await expect(wide(page)).toHaveAttribute('data-shown', /cabinets-green/); await expect(fin(page).locator('.fin-picture')).toHaveAttribute('aria-busy', 'false'); await page.waitForTimeout(600); expect(await yaw(page)).toBe(was); expect((await wide(page).screenshot()).equals(before)).toBe(false)
  await fin(page).getByRole('button', { name: 'Back to still view' }).click(); await expect.poll(() => layers(page)).toContain('cabinets-green')
})
test('looking around: a wide picture that fails says so and can be tried again; without WebGL the still picture stays', async ({ page, browser }) => {
  let bad = true; await page.route('**/kitchen-around/floor-oak-*.webp*', (r) => (bad ? r.abort() : r.continue())); await open(page); await fin(page).getByRole('button', { name: 'Look around' }).click(); await expect(fin(page).getByRole('alert')).toContainText('did not load'); expect(await layers(page)).toEqual(START)
  bad = false; await fin(page).getByRole('button', { name: 'Try again' }).click(); await expect(wide(page)).toHaveAttribute('data-shown', /floor-oak/); await expect(fin(page).getByRole('alert')).toHaveCount(0)
  const plain = await (await browser.newContext({ baseURL: 'http://localhost:3457' })).newPage(); await plain.addInitScript(() => { const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, k: string, ...rest: unknown[]) { return k === 'webgl2' ? null : (get as (...a: unknown[]) => unknown).call(this, k, ...rest) } as typeof get })
  await open(plain); await fin(plain).getByRole('button', { name: 'Look around' }).click(); await expect(wide(plain)).toHaveCount(0); await expect(fin(plain).getByRole('button', { name: 'Look around' })).toHaveCount(0); expect(await layers(plain)).toEqual(START); await plain.context().close()
})
test('looking around with reduced motion: a step is a cut, not a turn', async ({ browser }) => {
  const page = await (await browser.newContext({ reducedMotion: 'reduce', baseURL: 'http://localhost:3457' })).newPage(); await open(page); await fin(page).getByRole('button', { name: 'Look around' }).click(); await expect(wide(page)).toHaveAttribute('data-shown', /cabinets-white/); expect(await yaw(page)).toBe(0)
  await fin(page).getByRole('button', { name: 'Turn right' }).click(); await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)))); expect(await yaw(page)).toBe(30); await page.context().close()
})

/** The bathroom: things change their shape there, and one pick can change several of them */
const bath = (picks: Record<string, string>) => stackOf('bathroom', { ...starting('bathroom'), ...picks }).slice(1).sort()
test('the home page has both rooms, each with its own picks and its own price link', async ({ page }) => {
  await open(page, '/'); const tab = (name: string) => fin(page).getByRole('tab', { name }); await expect(tab('Kitchen')).toHaveAttribute('aria-selected', 'true'); await radio(page, 'Navy').check()
  await tab('Bathroom').click(); await expect.poll(() => layers(page)).toEqual(bath({})); await part(page, 'Bathtub'); await radio(page, 'Built-in').check(); await expect.poll(() => layers(page)).toEqual(bath({ tub: 'builtin' }))
  await expect(page).toHaveURL(/kitchen=cabinets\.navy.*bathroom=.*tub\.builtin/); await tab('Bathroom').press('ArrowLeft'); await expect(tab('Kitchen')).toBeFocused(); await expect(radio(page, 'Navy')).toBeChecked()
  await page.reload(); await expect(tab('Kitchen')).toHaveAttribute('aria-selected', 'false'); await expect.poll(() => layers(page)).toEqual(bath({ tub: 'builtin' }))
  await fin(page).getByRole('link', { name: 'See a price range' }).click(); await expect(page.locator('.est-services [aria-pressed=true]')).toHaveText('Bathroom'); await expect.poll(() => layers(page)).toEqual(bath({ tub: 'builtin' }))
})
test('/bathroom: shapes, metal, partition and light change together, never half', async ({ page }) => {
  await open(page, '/bathroom'); await expect(fin(page).getByRole('tab')).toHaveCount(0); expect(await layers(page)).toEqual(bath({}))
  const now: Record<string, string> = {}; for (const [p, id] of [['tub', 'oval'], ['vanity', 'floating'], ['wood', 'walnut'], ['shower', 'booth'], ['niche', 'none'], ['screen', 'tile'], ['trim', 'black'], ['walls', 'subway'], ['light', 'ceiling']] as const) {
    const P = FINISHES.bathroom.find((q) => q.id === p)!, name = P.options.find((o) => o.id === id)!.name; now[p] = id; await part(page, P.name); await radio(page, name).check()
    await expect.poll(() => layers(page), P.name).toEqual(bath(now))
  }
  await expect(fin(page).locator('.fin-side dd')).toHaveText(['White subway', 'Warm stone', 'Modern oval', 'Floating', 'Walnut', 'Glass booth', 'No niche', 'Tile', 'Black', 'Ceiling only'])
})

test('/bathroom: the shower niche is the same in the picture and in the price', async ({ page }) => {
  await page.goto('/bathroom'); const niche = page.getByRole('checkbox', { name: /^Shower niche/ }), range = page.locator('.est-range'), said = page.locator('.fin-side dd').filter({ hasText: /niche/ }), form = page.getByRole('checkbox', { name: /Include the finishes I picked/ })
  await page.getByRole('radio', { name: /^High-end/ }).check(); await expect(niche).toBeChecked(); const full = (await range.textContent())!
  // Nothing picked yet: the price tool changes the picture, and that alone does not count as a pick
  await niche.uncheck(); await expect(range).not.toHaveText(full); await expect(page.locator('.est-lines')).toContainText('No shower niche-$'); await expect(said).toHaveText('No niche'); await expect(form).toHaveCount(0)
  // A room that has been picked: either side changes the other
  await page.locator('.fin-parts').getByRole('button', { name: 'Shower niche' }).click(); await page.getByRole('radio', { name: 'With niche' }).check({ force: true }); await expect(niche).toBeChecked(); await expect(range).toHaveText(full); await expect(form).toBeVisible()
  await page.getByRole('radio', { name: 'No niche' }).check({ force: true }); await expect(niche).not.toBeChecked(); await expect(page).toHaveURL(/niche\.none/)
  await niche.check(); await expect(said).toHaveText('With niche'); await expect(page).toHaveURL(/niche\.with/); await expect(range).toHaveText(full)
  await niche.uncheck(); await page.reload(); await expect(said).toHaveText('No niche'); await expect(niche).not.toBeChecked(); await expect(range).not.toHaveText(full)
  await page.getByRole('radio', { name: /^Mid-range/ }).check(); await expect(niche).not.toBeChecked(); await niche.check(); await expect(page.locator('.est-lines')).toContainText('Shower niche$'); await expect(said).toHaveText('With niche')
})
