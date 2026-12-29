import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import type { Catalog, Deployment } from '../scripts/types'

const catalog: Catalog = JSON.parse(readFileSync('dist/api/v1/index.json', 'utf8'))
const all = catalog.deployments
const byId = new Map(all.map((d) => [d.id, d]))
const href = (d: Deployment) => '#model/' + encodeURIComponent(d.id)
const select = (page: Page, name: string) => page.getByRole('combobox', { name, exact: true })
const links = (page: Page) => page.locator('tbody a[href^="#model/"]')

async function fits(page: Page) {
  const overflow = await page
    .locator('html, dialog[open]')
    .evaluateAll((nodes) =>
      nodes
        .map((el) => ({ tag: el.tagName, overflow: el.scrollWidth - el.clientWidth }))
        .filter((r) => r.overflow > 0),
    )
  expect(overflow).toEqual([])
}

async function count(page: Page, expected: number) {
  await expect(page.getByRole('status')).toHaveText(
    expected.toLocaleString('en-US') + (expected === 1 ? ' deployment' : ' deployments'),
  )
  await expect(links(page)).toHaveCount(Math.min(expected, 25))
}

async function visibleDeployments(page: Page) {
  const ids = await links(page).evaluateAll((nodes) =>
    nodes.map((n) => decodeURIComponent((n as HTMLAnchorElement).hash.slice('#model/'.length))),
  )
  return ids.map((id) => byId.get(id)!)
}

test('pagination, combined filters, empty search and reset', async ({ page }) => {
  await page.goto('/')
  await count(page, all.length)
  await fits(page)
  const previous = page.getByRole('button', { name: 'Previous' })
  await expect(previous).toBeDisabled()
  const first = await links(page).first().getAttribute('href')
  await page.getByRole('button', { name: 'Next' }).click()
  await expect(previous).toBeEnabled()
  await expect(links(page).first()).not.toHaveAttribute('href', first!)
  await previous.click()
  await expect(links(page).first()).toHaveAttribute('href', first!)
  await page.getByRole('button', { name: 'Next' }).click()

  const routerRoutes = all.filter((d) => d.provider === 'openrouter')
  await select(page, 'Provider').selectOption('openrouter')
  await count(page, routerRoutes.length)
  await expect(previous).toBeDisabled()
  const measured = routerRoutes.filter((d) => d.tokensPerSecond != null)
  await select(page, 'Cost').selectOption('free')
  await count(page, routerRoutes.filter((d) => d.freeTier).length)
  await select(page, 'Cost').selectOption('')
  await select(page, 'Benchmark coverage').selectOption('speed')
  await count(page, measured.length)
  await select(page, 'Capability').selectOption('Tool calling')
  const tools = measured.filter((d) => d.tools)
  await count(page, tools.length)
  await select(page, 'Evidence').selectOption('probe')
  const search = page.getByRole('searchbox')
  const example = tools.find(
    (d) => tools.filter((item) => item.modelId.includes(d.modelId)).length === 1,
  )!
  await search.fill('OPENROUTER  ' + example.modelId.toUpperCase())
  await count(page, 1)
  await expect(links(page)).toHaveAttribute('href', href(example))
  await fits(page)
  await select(page, 'Evidence').selectOption('seed')
  await expect(page.getByRole('heading', { name: 'No matching deployments' })).toBeVisible()
  await count(page, 0)
  await page.getByRole('button', { name: 'Clear filters' }).click()
  await expect(search).toBeFocused()
  await expect(search).toHaveValue('')
  for (const name of ['Provider', 'Cost', 'Capability', 'Evidence'])
    await expect(select(page, name)).toHaveValue('')
  await count(page, all.length)
})

test('numeric sorting, missing prices and zero rates stay distinct', async ({ page }) => {
  await page.goto('/')
  await count(page, all.length)
  for (const key of ['context', 'inputUsd', 'outputUsd'] as const) {
    await select(page, 'Sort by').selectOption(key)
    const values = all
      .map((d) => d[key])
      .filter((v): v is number => v !== undefined)
      .sort((a, b) => (key === 'context' ? b - a : a - b))
    expect((await visibleDeployments(page)).map((d) => d[key])).toEqual(values.slice(0, 25))
  }
  await select(page, 'Cost').selectOption('zero')
  await count(page, all.filter((d) => d.inputUsd === 0 && d.outputUsd === 0).length)
  await expect(page.locator('tbody .rates').first()).toContainText('$0.00 / $0.00')
  await select(page, 'Cost').selectOption('unknown')
  const missing = all.filter((d) => d.inputUsd == null || d.outputUsd == null)
  await count(page, missing.length)
  await expect(page.locator('tbody .rates')).toHaveText(Array(Math.min(25, missing.length)).fill(/—/))
  await fits(page)
})

test('deployment links, per-field provenance, history and direct reload', async ({ page }) => {
  const d = all.find((d) => d.evidence.ttftMs === 'llm-bench' && d.modelId.includes('/'))!
  const source = catalog.sources.find((s) => s.id === 'llm-bench')!
  await page.goto('/')
  await count(page, all.length)
  await page.keyboard.press('/')
  const search = page.getByRole('searchbox')
  await expect(search).toBeFocused()
  await search.fill(d.provider + ' ' + d.modelId)
  await page.locator('tbody a[href="' + href(d) + '"]').click()
  const detail = page.getByRole('dialog', { name: d.name || d.modelId })
  await expect(detail).toBeVisible()
  expect(new URL(page.url()).hash).toBe(href(d))
  const fact = detail.locator('.fact').filter({ hasText: 'Time to first token' })
  await expect(fact.locator('dd').first()).toHaveText(d.ttftMs + ' ms')
  await fact.getByRole('button', { name: 'llm-bench' }).click()
  const article = detail.locator('article#source-llm-bench')
  await expect(article).toBeFocused()
  await expect(article.getByRole('link')).toHaveAttribute('href', source.url)
  await article.getByText('Field references').click()
  await expect(article.getByText(source.fields.ttftMs!, { exact: true })).toBeVisible()
  await fits(page)
  await page.keyboard.press('Escape')
  await expect(detail).toBeHidden()
  await expect(search).toHaveValue(d.provider + ' ' + d.modelId)
  await page.goForward()
  await expect(detail).toBeVisible()
  await page.goBack()
  await expect(detail).toBeHidden()
  await page.goto('/' + href(d))
  await page.reload()
  await expect(detail).toBeVisible()
  await detail.getByRole('button', { name: 'Close' }).click()
  await expect(page).toHaveURL('/')
})

test('alternate reports have their own citations and missing quality stays unknown', async ({
  page,
}) => {
  // This release has no conflicts. Use a competing named source to exercise the conflict UI.
  const d = structuredClone(all.find((d) => d.quality == null && d.name && d.tokensPerSecond != null)!)
  const alternate = { field: 'name' as const, source: 'fixture', value: 'Other display name' }
  d.conflicts = [alternate]
  await page.route('**/api/v1/index.json', (r) =>
    r.fulfill({
      json: {
        ...catalog,
        deployments: all.map((x) => (x.id === d.id ? d : x)),
        sources: [
          ...catalog.sources,
          {
            id: 'fixture',
            kind: 'provider',
            url: 'https://example.org/report',
            retrievedAt: catalog.asOf,
            fields: { provider: 'id', modelId: 'model', name: 'display name' },
            count: 1,
          },
        ],
      },
    }),
  )
  await page.goto('/' + href(d))
  const detail = page.getByRole('dialog')
  await expect(detail).toContainText('Sources disagree')
  const quality = detail.locator('.fact').filter({ hasText: 'Quality' })
  await expect(quality.locator('dd')).toHaveText('Unknown')
  const names = detail.locator('.fact').filter({ hasText: 'Display name' })
  await expect(names.locator('dd').first()).toHaveText(d.name!)
  const report = names.locator('.alternate').filter({ hasText: String(alternate.value) })
  await report.getByRole('button', { name: alternate.source, exact: true }).click()
  await expect(detail.locator('article#source-' + alternate.source)).toBeFocused()
  await fits(page)
})

test('unavailable API and missing deployment can be recovered', async ({ page }) => {
  await page.route('**/api/v1/index.json', (route) => route.fulfill({ status: 503 }), { times: 1 })
  await page.goto('/#model/not-in-index')
  await expect(page.getByRole('alert')).toContainText('Catalog unavailable')
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByRole('dialog', { name: 'Deployment unavailable' })).toBeVisible()
  await page.getByRole('button', { name: 'Browse all models' }).click()
  await expect(page).toHaveURL('/')
  await count(page, all.length)
})

test('API manifest, schema and downloaded index match the deployment list', async ({
  page,
  request,
}) => {
  await page.goto('/')
  await count(page, all.length)
  const manifestLink = page.getByRole('link', { name: 'API manifest' })
  const response = await request.get((await manifestLink.getAttribute('href')) as string)
  expect(response.status()).toBe(200)
  const manifest = await response.json()
  expect(manifest.deployments).toBe(all.length)
  expect(manifest.revision).toBe(catalog.revision)
  const schema = await request.get(new URL(manifest.schema, response.url()).href)
  expect(schema.status()).toBe(200)
  expect((await schema.json()).type).toBe('object')
  const download = page.getByRole('link', { name: 'Download JSON' })
  const indexUrl = new URL(manifest.url, response.url()).href
  expect(await download.evaluate((el) => (el as HTMLAnchorElement).href)).toBe(indexUrl)
  expect((await request.head(indexUrl)).status()).toBe(200)
  const pending = page.waitForEvent('download')
  await download.click()
  const file = await pending
  expect(file.suggestedFilename()).toBe('model-index.json')
  const bytes = readFileSync(await file.path())
  expect(bytes.length).toBe(manifest.bytes)
  expect(createHash('sha256').update(bytes).digest('hex')).toBe(manifest.sha256)
})
