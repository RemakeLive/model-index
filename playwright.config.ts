import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4194'
export default defineConfig({
  testDir: './e2e',
  workers: 2,
  use: {
    baseURL,
    browserName: 'chromium',
    launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined },
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } } },
    { name: 'mobile', use: { viewport: { width: 320, height: 680 }, isMobile: true, hasTouch: true } },
  ],
  webServer: {
    command: 'MODEL_INDEX_INBOX=:memory: PORT=4194 bun scripts/serve.ts',
    url: baseURL,
    reuseExistingServer: false,
    gracefulShutdown: { signal: 'SIGINT', timeout: 5000 },
  },
})
