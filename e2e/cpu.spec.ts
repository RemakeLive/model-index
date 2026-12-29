import { test, expect } from '@playwright/test'
import { createHash } from 'node:crypto'
test('navigate from overview to first-party evidence, runs, answers and back to external data', async ({
  page,
  request,
}) => {
  await page.goto('/')
  await page.locator('.cpu-cta').click()
  await expect(page).toHaveURL(/#speed\/cpu$/)
  await expect(page.locator('.cpu-chart button')).toHaveCount(6)
  await expect(page.locator('circle[data-id]')).toHaveCount(0)
  await page.locator('.cpu-chart.ttftMs button').last().click()
  await expect(page.locator('.cpu-detail h2')).toContainText('Qwen2.5-0.5B')
  await expect(page.locator('.cpu-chart.tokensPerSecond button').last()).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await page.getByText('Inspect the six answers').click()
  await expect(page.locator('.cpu-answer')).toHaveCount(6)
  await page.getByText(/Inspect all 24/).click()
  await expect(page.locator('.cpu-detail tbody tr')).toHaveCount(24)
  await expect(page.getByRole('region', { name: 'Measured CPU runs' })).toHaveAttribute('tabindex', '0')
  await page.getByText(/Hardware, prompt/).click()
  await expect(page.locator('.cpu-detail')).toContainText('74a4da8c9fdbcd15')
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
  ).toBeLessThanOrEqual(0)
  const dl = page.waitForEvent('download')
  await page.getByText('Raw JSON').click()
  const downloaded = await (await dl).createReadStream()
  const digest = createHash('sha256')
  for await (const chunk of downloaded) digest.update(chunk)
  const manifest = await (await request.get('/api/v1/manifest.json')).json()
  expect(digest.digest('hex')).toBe(manifest.cpu.sha256)
  await page.getByRole('link', { name: 'Protocol', exact: true }).click()
  await expect(page.locator('h1').first()).toContainText('CPU')
  await page.goto('/#speed/cpu')
  await page.getByRole('link', { name: 'OpenRouter data' }).click()
  await expect(page.locator('circle[data-id]')).toHaveCount(10)
})
test('a failed CPU request can be retried without substituting provider data', async ({ page }) => {
  await page.route('**/api/v1/cpu.json', (route) => route.abort(), { times: 1 })
  const failed = page.waitForEvent('requestfailed', (r) => r.url().endsWith('/api/v1/cpu.json'))
  await page.goto('/#speed/cpu')
  await failed
  await expect(page.getByRole('alert')).toContainText('CPU measurements unavailable')
  await page.getByText('Retry CPU data').click()
  await expect(page.locator('.cpu-chart button')).toHaveCount(6)
})
