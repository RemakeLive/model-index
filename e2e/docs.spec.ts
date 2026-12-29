import { test, expect } from '@playwright/test'

test('VizePress docs, data links, evidence and return navigation', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: 'Docs', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Static API', level: 1 })).toBeVisible()
  for (const name of ['Manifest', 'JSON Schema', 'Download JSON']) {
    const path = await page.getByRole('link', { name, exact: true }).first().getAttribute('href')
    const response = await page.request.get(new URL(path!, page.url()).href)
    expect(response.ok()).toBe(true)
    expect(response.headers()['content-type']).toContain('application/json')
  }
  await page.getByRole('link', { name: 'evidence', exact: true }).first().click()
  await expect(page.getByRole('heading', { name: 'Reading evidence', level: 1 })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Reading evidence', level: 1 })).toBeVisible()
  await page.goto('/docs/')
  await page.getByRole('link', { name: 'Browse deployments' }).click()
  await expect(page.getByRole('searchbox')).toBeVisible()
})

test('static bundle includes accessible dependency and dataset notices', async ({ request }) => {
  const response = await request.get('/NOTICES.txt')
  expect(response.ok()).toBe(true)
  const text = await response.text()
  for (const file of [
    'LICENSE.ifeval',
    'Figtree-OFL.txt',
    'LICENSE.openevals',
    'Apache License',
    'Jonathan Wrede',
    'https://livebench.ai/',
    '@lucide/vue/LICENSE',
    'vue/LICENSE',
    'vizepress/THIRD-PARTY-NOTICES.md',
  ])
    expect(text).toContain(file)
})
