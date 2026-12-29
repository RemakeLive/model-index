import { test, expect } from '@playwright/test'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'

test('market frontier, hidden charts, task scoring, theme and keyboard navigation', async ({
  page,
}) => {
  await page.goto('/')
  await expect(page.locator('.frontier path')).toHaveCount(1)
  const frontier = page.getByRole('button', { name: 'Best score by budget' })
  await frontier.click()
  await expect(page.locator('.frontier path')).toHaveCount(0)
  await frontier.click()
  await page.getByLabel('Quality benchmark').selectOption('lb-2026-12-16-coding')
  await expect(page.locator('.task-head')).toContainText('Coding')
  await page.getByLabel('Sort by').selectOption('task')
  const scores = await page.locator('.task-value strong').allTextContents()
  expect(scores.length).toBe(25)
  expect(scores.map(Number)).toEqual(scores.map(Number).sort((a, b) => b - a))
  await page.getByRole('button', { name: 'Dark theme' }).click()
  await page.getByRole('button', { name: 'Hide charts', exact: true }).click()
  await expect(page.locator('#charts')).not.toBeVisible()
  await page.reload()
  await expect(page.getByRole('button', { name: 'Dark theme' })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Show charts', exact: true }).click()
  const plot = page.locator('.plot')
  await plot.focus()
  await page.keyboard.press('Home')
  const selected = await page.locator('.tooltip b').innerText()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog').locator('h2').first()).toHaveText(selected)
  await page.keyboard.press('Escape')
  await expect(plot).toBeFocused()
})
test('licenses and downloadable source register agree with the reviewed snapshot', async ({
  page,
  request,
}) => {
  await page.goto('/')
  await page.getByRole('link', { name: 'Source review' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sources and reuse')
  const manifest = await (await request.get('/api/v1/manifest.json')).json()
  const raw = await (await request.get('/api/v1/rights.json')).body()
  expect(createHash('sha256').update(raw).digest('hex')).toBe(manifest.rights.sha256)
  expect(JSON.parse(raw.toString()).excluded).toHaveLength(10)
  const url = await page.getByRole('link', { name: 'Read all notices' }).getAttribute('href')
  expect((await request.get(new URL(url!, page.url()).href)).ok()).toBe(true)
})
test('speed shows only eligible routes, keeps the raw audit and exports a scoped subset', async ({
  page,
}) => {
  await page.goto('/#speed')
  await expect(page.locator('.matrix tbody tr')).toHaveCount(10)
  await expect(page.locator('.daily .under').first()).toContainText('801 accepted')
  await page.getByLabel('Daily metric').selectOption('ttftMs')
  await expect(page.locator('.daily')).toContainText('latency')
  await page.getByLabel('Model publisher').selectOption('anthropic')
  await expect(page.locator('.matrix tbody tr')).toHaveCount(3)
  await page.getByText('Review exclusions by route').click()
  await expect(page.locator('details .data-table tbody tr')).toHaveCount(18)
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const result = JSON.parse(readFileSync(await (await download).path(), 'utf8'))
  expect(result.observations).toHaveLength(3)
  expect(result.source.id).toBe('llm-bench')
  expect(result.license).toBe('CC0-1.0')
})
test('workload cost graph tracks the table and explains over-limit requests', async ({ page }) => {
  await page.goto('/#compare')
  for (let j = 0; j < 2; j++) await page.locator('.choices button').first().click()
  await expect(page.locator('.cost-graph button')).toHaveCount(2)
  const amount = page.locator('.cost-graph button strong').first()
  await expect(amount).toHaveText(
    (await page.locator('.compare-table tbody td').first().innerText()).trim(),
  )
  await page.getByLabel('Requests', { exact: true }).fill('10')
  await expect(amount).toHaveText(
    (await page.locator('.compare-table tbody td').first().innerText()).trim(),
  )
  await page.getByLabel('Output tokens', { exact: true }).fill('1000000000')
  await expect(amount).toHaveText('Exceeds limit')
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
})

test('compare shortlist is calculated from the exact measured routes and opens a keyboard-ready comparison', async ({
  page,
  request,
}) => {
  const data = await (await request.get('/api/v1/index.json')).json()
  await page.goto('/#compare')
  const panel = page.getByRole('region', { name: 'Quick comparison' })
  for (const col of ['tokensPerSecond', 'outputUsd', 'ttftMs'] as const) {
    await page.getByLabel('Shortlist by').selectOption(col)
    const key = col
    const sorted = data.deployments
      .filter(
        (d: any) =>
          d.evidence.tokensPerSecond === 'llm-bench' && d.status !== 'deprecated' && d[key] != null,
      )
      .sort(
        (a: any, b: any) =>
          (col === 'tokensPerSecond' ? -1 : 1) * (a[key] - b[key]) || a.id.localeCompare(b.id),
      )
    const display = panel.locator('.shortlist button')
    await expect(display).toHaveCount(4)
    for (let i = 0; i < 4; i++)
      await expect(display.nth(i)).toContainText(sorted[i].name || sorted[i].modelId)
  }
  await panel.getByRole('button', { name: 'Compare these 4 routes' }).click()
  await expect(page.getByRole('heading', { name: 'Side by side' })).toBeFocused()
  await expect(page.locator('.compare-table thead th')).toHaveCount(5)
  await expect(page.locator('.cost-graph button')).toHaveCount(4)
  await page.getByRole('button', { name: 'Clear all' }).click()
  await expect(panel).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toEqual(0)
})
test('citation examples adapt to the metric and permission guidance preserves the draft', async ({
  page,
}) => {
  await page.goto('/#contribute')
  await page.getByLabel('Public source URL').fill('https://example.org/observed')
  await page.getByLabel('Metric and unit').selectOption('ttftMs')
  await expect(page.locator('.guide-example')).toContainText('ttft_ms')
  const guide = page.waitForEvent('popup')
  await page.getByRole('link', { name: 'Source permissions' }).click()
  const docs = await guide
  await expect(docs.getByRole('heading', { level: 1 })).toHaveText('Sources and reuse')
  await docs.close()
  await expect(page.getByLabel('Public source URL')).toHaveValue('https://example.org/observed')
})

test('documentation search opens the redistribution guide and all built assets are readable', async ({
  page,
  request,
}) => {
  const failures: string[] = []
  page.on('response', (res) => {
    if (res.status() >= 400 && res.url().includes('/docs/')) failures.push(new URL(res.url()).pathname)
  })
  await page.goto('/docs/')
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await page.locator('#localsearch-input').fill('Sources and reuse')
  await expect(page.locator('a[href="/docs/sources.html#sources-and-reuse"]').last()).toBeVisible()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/docs\/sources\.html#sources-and-reuse$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sources and reuse')
  expect(failures).toEqual([])
  const files = readdirSync('dist', { recursive: true, withFileTypes: true })
  for (const file of files) {
    if (!file.isFile()) continue
    const name = relative('dist', join(file.parentPath, file.name)).replaceAll('\\', '/')
    expect((await request.head('/' + name)).status(), name).toBe(200)
  }
})
