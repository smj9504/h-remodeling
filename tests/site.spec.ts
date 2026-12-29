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
  await page.goto('/kitchen?service=kitchen&tier=better&size=80&layout=l#estimate'); await expect(range).toHaveText('$46,000 to $68,000')
})

test('quote form explains what is missing and never claims a failed send worked', async ({ page }) => {
  await page.goto('/#quote'); await page.getByRole('button', { name: 'Request a quote' }).click(); await expect(page.getByText('Please tell us your name.')).toBeVisible(); await expect(page.getByLabel('Name')).toBeFocused()
  await page.getByLabel('Name').fill('Test Person'); await page.getByLabel('Phone').fill('703 555 0134')
  await page.route('**/api/quote', (r) => r.fulfill({ status: 502, json: { error: 'Your request was not sent. Please call us.' } })); await page.getByRole('button', { name: 'Request a quote' }).click(); await expect(page.getByRole('alert').filter({ hasText: 'not sent' })).toBeVisible()
  let sent: { selection?: { service: string } } = {}; await page.unroute('**/api/quote'); await page.route('**/api/quote', (r) => { sent = r.request().postDataJSON(); return r.fulfill({ json: { ok: true } }) })
  await page.getByRole('button', { name: 'Request a quote' }).click(); await expect(page.getByText('Your request is on its way.')).toBeVisible(); expect(sent.selection?.service).toBe('basement')
})

test('works as a normal page with reduced motion', async ({ browser }) => {
  const page = await (await browser.newContext({ reducedMotion: 'reduce', baseURL: 'http://localhost:3457' })).newPage(); await page.goto('/basement')
  for (const t of ['Unfinished', 'Design', 'Construction', 'Finished']) await expect(page.locator('.phase h3', { hasText: new RegExp(`^${t}$`) })).toBeVisible()
})
