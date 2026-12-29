import { defineConfig } from '@playwright/test'

/** Runs against a production build: `npm run build && npm run e2e`. */
export default defineConfig({
  testDir: 'tests', fullyParallel: true, workers: 3, timeout: 20_000, reporter: 'line',
  use: { baseURL: 'http://localhost:3457', trace: 'retain-on-failure' },
  webServer: { command: 'npx next start -p 3457', url: 'http://localhost:3457', reuseExistingServer: false, timeout: 20_000 },
  projects: [{ name: 'desktop', use: { viewport: { width: 1440, height: 900 } } }, { name: 'phone', use: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } }],
})
