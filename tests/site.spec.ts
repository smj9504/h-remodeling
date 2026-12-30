import { expect, test } from '@playwright/test'

const PAGES = ['/', '/basement', '/kitchen', '/bathroom', '/decking']
for (const path of PAGES) test(`${path} loads cleanly and never scrolls sideways`, async ({ page }) => {
  const errors: string[] = []; page.on('console', (m) => m.type() === 'error' && errors.push(m.text())); page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(path); await expect(page.locator('h1')).toHaveCount(1); await expect(page).toHaveTitle(/H Remodeling/)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0); expect(errors).toEqual([])
})

test('scrolling walks through the phases in order', async ({ page }) => {
  await page.goto('/kitchen'); const seen: string[] = []
  const h = await page.locator('.tour-stage').evaluate((e) => (e as HTMLElement).offsetHeight), n = await page.locator('.tour').evaluate((e) => (e as HTMLElement).offsetHeight) / h
  for (let y = 0; y < n - 1; y += 0.4) { await page.evaluate((t) => scrollTo({ top: t, behavior: 'instant' }), y * h); await page.waitForTimeout(140); const k = await page.locator('.phase[data-on]').getAttribute('data-copy', { timeout: 2000 }); if (k && k !== seen.at(-1)) seen.push(k) }
  expect(seen).toEqual(['before', 'design', 'demolition', 'construction', 'finished'].map((p) => `kitchen.${p}`))
})

test('each room can be opened on its own, and leads to its own prices', async ({ page }) => {
  await page.goto('/'); await page.locator('[data-jump=bathroom]').click(); await expect(page.locator('.tour-stage')).toHaveAttribute('data-chapter', 'bathroom')
  await page.locator('[data-step="bathroom.finished"]').click(); await page.locator('[data-copy="bathroom.finished"]').getByRole('link', { name: 'See a price range' }).click()
  await expect(page.locator('.est-services [aria-pressed=true]')).toHaveText('Bathroom')
})

test('estimator: pictures, layout, size and extras all move the range, and the link brings it back', async ({ page }) => {
  await page.goto('/?service=kitchen#estimate'); const range = page.locator('.est-range'), read = () => range.innerText()
  await expect(page.locator('.est-services [aria-pressed=true]')).toHaveText('Kitchen'); let last = await read()
  const step = async (f: () => Promise<unknown>) => { await f(); await expect.poll(read).not.toBe(last); last = await read() }
  await step(() => page.getByRole('radio', { name: /Classic white/ }).check()); await step(() => page.getByRole('radio', { name: /U-shape/ }).check())
  await step(() => page.getByRole('button', { name: /Large eat-in/ }).click()); await step(() => page.getByLabel('Island with sink and dishwasher').check()); await step(() => page.getByRole('radio', { name: /^Essential/ }).check())
  await page.goto('/kitchen?service=kitchen&tier=better&size=80&layout=l#estimate'); await expect(range).toContainText('$46,000 to $68,000')
})

test('/bathroom: a heated floor is included in High-end and has its price in the other levels', async ({ page }) => {
  await page.goto('/bathroom#estimate'); const heated = page.getByRole('checkbox', { name: /^Heated floor/ }), range = page.locator('.est-range')
  await page.getByRole('radio', { name: /^High-end/ }).check(); await expect(heated).toBeChecked(); await expect(heated).toBeDisabled(); await expect(page.locator('.extra', { has: heated })).toContainText('Included in High-end')
  await page.getByRole('radio', { name: /^Mid-range/ }).check(); await expect(heated).toBeEnabled(); await expect(heated).not.toBeChecked(); const before = (await range.textContent())!
  await heated.check(); await expect(range).not.toHaveText(before); await expect(page.locator('.est-lines')).toContainText('Heated floor$2,000 to $4,500')
})

test('quote form explains what is missing and never claims a failed send worked', async ({ page }) => {
  await page.goto('/#quote'); await page.getByRole('button', { name: 'Request a quote' }).click(); await expect(page.getByText('Please tell us your name.')).toBeVisible(); await expect(page.getByLabel('Name')).toBeFocused()
  await page.getByLabel('Name').fill('Test Person'); await page.getByLabel('Phone').fill('703 555 0134')
  await page.route('**/api/quote', (r) => r.fulfill({ status: 502, json: { error: 'Your request was not sent. Please call us.' } })); await page.getByRole('button', { name: 'Request a quote' }).click(); await expect(page.getByRole('alert').filter({ hasText: 'not sent' })).toBeVisible()
  let sent: { selection?: { service: string } } = {}; await page.unroute('**/api/quote'); await page.route('**/api/quote', (r) => { sent = r.request().postDataJSON(); return r.fulfill({ json: { ok: true } }) })
  await page.getByRole('button', { name: 'Request a quote' }).click(); await expect(page.getByText('Your request is on its way.')).toBeInViewport(); expect(sent.selection).toBeUndefined()
})

test('the quote form carries the price range only once the visitor has chosen something', async ({ page }) => {
  await page.goto('/#estimate'); await expect(page.locator('.est-range')).toContainText('$'); await expect(page.locator('.attach')).toHaveCount(0)
  await page.getByRole('button', { name: 'Garage epoxy' }).click(); await expect(page.locator('.attach')).toHaveCount(0); await page.getByRole('radio', { name: /^Solid color/ }).check(); await expect(page.locator('.attach')).toContainText('Garage epoxy')
  await page.goto('/kitchen'); await expect(page.locator('.attach')).toHaveCount(0); await page.getByRole('link', { name: 'Ask for a real quote' }).click(); await expect(page.locator('.attach')).toContainText('Kitchen')
})

test('own answers survive another picture, and a typed count is corrected to what is priced', async ({ page }) => {
  await page.goto('/decking#estimate'); const size = page.locator('.size-now output'), radio = (name: RegExp) => page.getByRole('radio', { name })
  await page.getByRole('button', { name: /Table for four/ }).click(); await radio(/^Premium Dark/).check(); await expect(size).toHaveText('140'); await expect(page.getByText('Pergola, fire pit and patio are priced separately.')).toBeVisible()
  await radio(/^Composite Warm/).check(); await page.getByLabel('Glass railing').check(); const count = page.getByRole('spinbutton'); await count.fill('900'); await count.blur(); await expect(count).toHaveValue('120')
})

test('answers survive a reload, the back button and a look at another service', async ({ page }) => {
  await page.goto('/?service=kitchen#estimate'); const range = page.locator('.est-range'), pressed = page.locator('.est-services [aria-pressed=true]'); await expect(pressed).toHaveText('Kitchen'); await expect(page.locator('.attach')).toHaveCount(0)
  await page.getByRole('radio', { name: /U-shape/ }).check(); await page.getByRole('radio', { name: /^Essential/ }).check(); const mine = (await range.textContent())!
  await page.reload(); await expect(range).toHaveText(mine); await expect(page.locator('.attach')).toContainText('essential')
  await page.locator('.est-services').getByRole('button', { name: 'Deck' }).click(); await expect(pressed).toHaveText('Deck'); await page.locator('.est-services').getByRole('button', { name: 'Kitchen' }).click(); await expect(page.getByRole('radio', { name: /U-shape/ })).toBeChecked()
  await page.goto('/bathroom'); await page.goBack(); await expect(page.getByRole('radio', { name: /U-shape/ })).toBeChecked()
})

test('Back after a button to a section returns to the right page, with the answers still there', async ({ page }) => {
  await page.goto('/'); await page.getByRole('link', { name: 'See prices' }).click(); await page.getByRole('radio', { name: /^Home gym/ }).check(); await page.getByRole('link', { name: 'Ask for a real quote' }).click(); await expect(page).toHaveURL(/#quote$/)
  await page.locator('.foot').getByRole('link', { name: 'Kitchen remodeling' }).click(); await expect(page).toHaveTitle(/^Kitchen/); await page.goBack(); await expect(page).not.toHaveTitle(/^Kitchen/); await expect(page.getByRole('radio', { name: /^Home gym/ })).toBeChecked(); await expect(page.locator('.attach')).toContainText('Basement')
})

test('scrolling with a finger on the size slider changes nothing, now or after a reload', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'phones only'); await page.goto('/kitchen'); const size = page.locator('.size-now output'), bar = page.locator('.size input[type=range]'); await bar.evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' })); await page.waitForTimeout(300); const was = await size.innerText(), at = await page.evaluate(() => scrollY)
  const b = (await bar.boundingBox())!, x = b.x + b.width * 0.85, y = b.y + b.height / 2, cdp = await page.context().newCDPSession(page), touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', dy = 0) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: y - dy }] })
  await touch('touchStart'); for (let d = 10; d <= 200; d += 10) { await touch('touchMove', d); await page.waitForTimeout(16) } await touch('touchEnd'); await page.waitForTimeout(400)
  expect(await page.evaluate(() => scrollY)).toBeGreaterThan(at + 50); await expect(size).toHaveText(was); await expect(page.locator('.attach')).toHaveCount(0); await page.reload(); await expect(size).toHaveText(was); await expect(page.locator('.attach')).toHaveCount(0)
})

test('turning the phone below the film keeps the same part of the page on screen', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'phones only'); await page.goto('/'); await page.locator('#garage-epoxy').scrollIntoViewIfNeeded(); await page.locator('#garage-epoxy h3').evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' })); await page.waitForTimeout(300)
  await page.setViewportSize({ width: 844, height: 390 }); await page.waitForTimeout(400); await expect(page.locator('#garage-epoxy')).toBeInViewport(); await page.setViewportSize({ width: 390, height: 664 }); await page.waitForTimeout(400); await expect(page.locator('#garage-epoxy')).toBeInViewport()
})

test('without scripts the quote form still answers in words', async ({ request }) => {
  const r = await request.post('/api/quote', { form: { name: 'A', phone: '', email: '', zip: '', message: '' } }); expect(r.status()).toBe(422); expect(await r.text()).toContain('Please tell us your name.')
})

test('a price link works twice, and every page keeps "See prices" on its own tool', async ({ page }) => {
  await page.goto('/'); const pressed = page.locator('.est-services [aria-pressed=true]'), link = page.locator('.addons').getByRole('link', { name: 'Floor sanding prices' })
  await link.click(); await expect(pressed).toHaveText('Floor sanding'); await page.getByRole('button', { name: 'Kitchen', exact: true }).click(); await expect(pressed).toHaveText('Kitchen'); await link.click(); await expect(pressed).toHaveText('Floor sanding')
  await page.goto('/kitchen'); await page.getByRole('link', { name: 'See prices' }).click(); await expect(page).toHaveURL(/\/kitchen#estimate$/)
})

test('small screens reach every service from the menu', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'the header shows the links'); await page.goto('/kitchen'); await page.getByText('Menu', { exact: true }).click()
  await page.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'Garage epoxy' }).click(); await expect(page).toHaveURL(/\/#garage-epoxy$/); await expect(page.getByRole('navigation', { name: 'Menu' })).toBeHidden()
})

test('turning the phone keeps the moment on screen, and nothing downloads in full before the first scroll', async ({ page }) => {
  let frames = 0; page.on('request', (r) => { if (/\/frames\/.*webp/.test(r.url())) frames++ })
  await page.goto('/kitchen'); await page.waitForTimeout(1500); expect(frames).toBeLessThan(25)
  await page.locator('[data-step="kitchen.construction"]').click(); const on = page.locator('.phase[data-on]'); await expect(on).toHaveAttribute('data-copy', 'kitchen.construction')
  await page.setViewportSize({ width: 844, height: 390 }); await page.waitForTimeout(400); await expect(on).toHaveAttribute('data-copy', 'kitchen.construction')
})

test('works as a normal page with reduced motion', async ({ browser }) => {
  const page = await (await browser.newContext({ reducedMotion: 'reduce', baseURL: 'http://localhost:3457' })).newPage(); await page.goto('/basement')
  for (const t of ['Unfinished', 'Design', 'Construction', 'Finished']) await expect(page.locator('.phase .tag', { hasText: new RegExp(`^${t}$`) })).toBeVisible()
})
