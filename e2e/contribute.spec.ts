import { test, expect, type Page } from '@playwright/test'

async function source(page: Page) {
  await page.getByLabel('Public source URL').fill('https://example.org/report')
  await page.getByLabel('Benchmark, release').fill('Fixture v1, held-out split, strict')
  await page.getByLabel('Supporting evidence').fill('Test data for Playwright only.')
}

test('a deployment leads to a private cloud receipt without writing to browser storage', async ({
  page,
  request,
}) => {
  await page.goto('/')
  await page.locator('tbody a[href^="#model/"]').first().click()
  await page.getByRole('dialog').getByRole('link', { name: 'Contribute evidence' }).click()
  await expect(page.getByLabel('Exact model ID')).not.toHaveValue('')
  await expect(page.getByLabel('Provider or publisher')).not.toHaveValue('')
  await source(page)
  await page.getByLabel('Model revision').fill('unknown')
  await page.getByLabel('Reported value').fill('100.2')
  await page.getByLabel('Evidence locator').fill('Table 1, column 3')
  await page.getByText('Review evidence', { exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('invalid')
  await page.getByLabel('Reported value').fill('0')
  await page.getByText('Review evidence', { exact: true }).click()
  await page.getByRole('button', { name: 'Send for review' }).click()
  await expect(page.getByRole('status')).toHaveText('Evidence received')
  const receipt = await page.locator('.contrib code').innerText()
  expect(receipt).toMatch(/^[a-f0-9-]{36}$/)
  expect((await request.get('/api/contributions')).status()).toBe(405)
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain(
    'example.org',
  )
  const download = page.waitForEvent('download')
  await page.getByText('Download receipt').click()
  expect((await download).suggestedFilename()).toContain(receipt)
  await page.getByText('Reuse source').click()
  await expect(page.getByLabel('Public source URL')).toHaveValue('https://example.org/report')
  await expect(page.getByLabel('Reported value')).toHaveValue('')
})
test('paste table, edit and recover from a network failure without a false receipt', async ({
  page,
}) => {
  await page.goto('/#contribute')
  await source(page)
  await page.getByText('Paste table').click()
  await page.getByLabel('Table rows').fill('malformed')
  await page.getByText('Review evidence', { exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('five')
  await page.getByLabel('Table rows').fill('Acme\tfoo\tv1\t0\trow 1\nAcme\tbar\tv2\t100\trow 2')
  await page.getByText('Review evidence', { exact: true }).click()
  await expect(page.locator('.contrib li')).toHaveCount(2)
  await page.getByText('Edit', { exact: true }).click()
  await page.getByText('Review evidence', { exact: true }).click()
  await page.route('**/api/contributions', (r) => r.abort(), { times: 1 })
  await page.getByText('Send for review').click()
  await expect(page.getByRole('alert')).toContainText('Receipt unavailable')
  await page.getByText('Send for review').click()
  await expect(page.getByRole('status')).toHaveText('Evidence received')
  await expect(page.locator('.contrib')).toContainText('2 submitted')
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
  const guide = page.waitForEvent('popup')
  await page.getByText('Read the review criteria', { exact: false }).click()
  const docs = await guide
  await expect(docs).toHaveURL(/docs\/contribute\.html/)
  await expect(docs.getByRole('heading', { level: 1 })).toHaveText('Contribute evidence')
  await expect(page.getByRole('status')).toHaveText('Evidence received')
})

test('read-only hosting offers draft export without attempting to deliver it', async ({ page }) => {
  let attempts = 0
  await page.route('**/api/contributions/info', (route) => route.fulfill({ status: 404 }))
  await page.route('**/api/contributions', (route) => {
    attempts++
    return route.abort()
  })
  await page.goto('/#contribute')
  await expect(page.getByRole('status')).toContainText('Read-only mode')
  await source(page)
  await page.getByText('Paste table').click()
  await page.getByLabel('Table rows').fill('Demo\tmodel\tunknown\t0\trow 1')
  await page.getByText('Review evidence', { exact: true }).click()
  await expect(page.getByText('Send for review')).toHaveCount(0)
  const exported = page.waitForEvent('download')
  await page.getByText('Download draft').click()
  expect((await exported).suggestedFilename()).toBe('evidence-draft.json')
  expect(attempts).toEqual(0)
})
