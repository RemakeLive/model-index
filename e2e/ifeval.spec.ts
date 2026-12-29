import { test, expect } from '@playwright/test'
import { createHash } from 'node:crypto'
import type { Pilot } from '../src/ifeval'

test('IFEval keeps a prompt across models, displays raw answers, supports filters and replay evidence', async ({
  page,
  request,
}) => {
  const r: Pilot = await (await request.get('/api/v1/ifeval.json')).json()
  await page.goto('/')
  await page.getByRole('link', { name: /IFEval pilot/ }).click()
  await expect(page).toHaveURL(/#quality\/ifeval$/)
  const models = page.locator('.ip-model')
  await expect(models).toHaveCount(r.runs.length)
  await expect(models.first()).toHaveAccessibleName(/SmolLM2-135M.*25.0%.*41.7%/)
  await expect(models.first()).toHaveAccessibleDescription(/Prompt passes, instruction passes/)
  const keys = page.locator('.ip-key')
  await expect(keys).toHaveCount(24)
  await expect(page.locator('.ip-prompt')).toHaveText(r.items[0].prompt)
  await keys.nth(2).click()
  for (const [i, run] of r.runs.entries()) {
    await models.nth(i).click()
    await expect(models.nth(i)).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('.ip-inspect h2')).toContainText('Key ' + r.items[2].key)
    const row = run.rows[2]
    if (row.error === undefined) {
      expect(await page.locator('.ip-inspect pre').textContent()).toBe(row.answer || '(empty response)')
      await expect(page.locator('.ip-condition b')).toHaveText(
        row.flags.map((f) => (f ? 'Pass' : 'Miss')),
      )
    }
  }
  const select = page.getByLabel('Filter prompt outcomes')
  await select.selectOption('Capped')
  await expect(keys).toHaveCount(r.runs.at(-1)!.summary.capHits)
  if (r.runs.at(-1)!.summary.capHits)
    await expect(page.locator('.ip-inspect')).toContainText('Capped at 256')
  await select.selectOption('Error')
  await expect(keys).toHaveCount(r.runs.at(-1)!.summary.errors)
  if (!r.runs.at(-1)!.summary.errors)
    await page.getByRole('button', { name: 'Show all prompts' }).click()
  else await select.selectOption('All')
  await page.locator('.ip-by-rule summary').click()
  await expect(page.locator('.ip-by-rule tbody tr')).toHaveCount(
    new Set(r.items.flatMap((item) => item.instruction_id_list)).size,
  )
  await page.getByText('Inspect three control responses').click()
  await expect(page.locator('.ip-control')).toHaveCount(3)
  await page.locator('.ip-browser summary').click()
  await expect(page.locator('.ip-browser')).toContainText(r.runs.at(-1)!.weights.sha256)
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
  ).toBeLessThanOrEqual(0)
  const dl = page.waitForEvent('download')
  await page.getByText('Raw JSON').click()
  const digest = createHash('sha256')
  for await (const chunk of await (await dl).createReadStream()) digest.update(chunk)
  const manifest = await (await request.get('/api/v1/manifest.json')).json()
  expect(digest.digest('hex')).toBe(manifest.ifeval.sha256)
  await page.getByRole('link', { name: 'Method', exact: true }).click()
  await expect(page.locator('h1').first()).toContainText('IFEval')
  await page.getByText('Open the pilot', { exact: true }).click()
  await expect(models).toHaveCount(4)
  await page.getByRole('link', { name: 'External scores' }).click()
  await expect(page.getByRole('combobox', { name: 'Source', exact: true })).toBeVisible()
})
test('IFEval failure never substitutes external scores', async ({ page }) => {
  await page.route('**/api/v1/ifeval.json', (route) => route.abort(), { times: 1 })
  const failed = page.waitForEvent('requestfailed', (r) => r.url().endsWith('/api/v1/ifeval.json'))
  await page.goto('/#quality/ifeval')
  await failed
  await expect(page.getByRole('alert')).toContainText('IFEval results unavailable')
  await expect(page.locator('.ranking')).toHaveCount(0)
  await page.getByText('Retry IFEval').click()
  await expect(page.locator('.ip-model')).toHaveCount(4)
})
