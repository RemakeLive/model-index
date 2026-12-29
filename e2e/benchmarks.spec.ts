import { test, expect } from '@playwright/test'
import { createHash } from 'node:crypto'

test('overview switches metrics, opens a scored model, and never mixes releases', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.rank')).toHaveCount(6)
  await expect(page.locator('circle[data-id]')).toHaveCount(561)
  await page.getByLabel('Quality benchmark').selectOption('lb-2026-12-16-coding')
  await page.getByLabel('Horizontal axis').selectOption('quality')
  await expect(page.locator('.x-title')).toContainText('Coding')
  expect(await page.locator('circle[data-id]').count()).toBeGreaterThan(0)
  await page.getByRole('button', { name: 'DeepSeek', exact: true }).click()
  await expect(page.getByRole('button', { name: 'DeepSeek', exact: true })).toHaveAttribute(
    'aria-pressed',
    'false',
  )
  await page.locator('.rank').first().click()
  await expect(page.locator('.ranking h2')).toContainText('Coding')
  await expect(page.locator('.score-sheet h2')).toContainText('2026-12-16')
  await page.getByRole('combobox', { name: 'Source', exact: true }).selectOption('leaderboard')
  await page.getByRole('combobox', { name: 'Benchmark', exact: true }).selectOption('mmlu-pro')
  await page.getByRole('searchbox').fill('moonshotai/Kimi-K2.5')
  await expect(page.locator('.rank')).toHaveCount(1)
  await expect(page.locator('.rank strong')).toHaveText('87.1')
  await expect(page.locator('.score-sheet')).toContainText('No verified link')
  await page.getByRole('searchbox').fill('')
  await page.getByRole('combobox', { name: 'Source', exact: true }).selectOption('quality')
  await page.getByRole('searchbox').fill('claude-fable-5.2')
  await expect(page.locator('.score-sheet h2')).toContainText('claude-fable-5.2')
  await page.locator('.score-sheet summary').click()
  await page.locator('.related').first().click()
  await expect(page.getByRole('dialog').locator('.bench-card')).toContainText('claude-fable-5.2')
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(page.locator('.score-sheet h2')).toContainText('claude-fable-5.2')
})
test('route filters and speed dataset, then compare from the directory', async ({ page }) => {
  await page.goto('/#speed')
  await page.getByLabel('Model publisher').selectOption('anthropic')
  await page.getByLabel('Order measurements').selectOption('ttftMs')
  await expect(page.locator('.data-table tbody tr').first()).toContainText('anthropic')
  await page.getByLabel('Horizontal axis').selectOption('outputUsd')
  await expect(page.locator('.x-title')).toContainText('price')
  await page.locator('.data-table button').first().click()
  await expect(page.getByRole('dialog')).toContainText('Router probe')
  await page.keyboard.press('Escape')
  await expect(page.getByLabel('Model publisher')).toHaveValue('anthropic')
  await page.goto('/#overview')
  await page.getByLabel('Benchmark coverage').selectOption('both')
  const boxes = page.locator('.directory input[type=checkbox]')
  for (let n = 0; n < 4; n++) await boxes.nth(n).check()
  await expect(boxes.nth(4)).toBeDisabled()
  await page.locator('a[href="#compare"]').first().click()
  await expect(page.locator('.compare-table thead th')).toHaveCount(5)
  await page.reload()
  await expect(page.locator('.compare-table thead th')).toHaveCount(5)
  await page.getByLabel('Input tokens', { exact: true }).fill('0')
  await page.getByLabel('Output tokens', { exact: true }).fill('0')
  await expect(page.locator('.compare-table tbody td').first()).toHaveText('$0.00')
  await page.getByLabel('Requests', { exact: true }).fill('0')
  await expect(page.getByRole('alert')).toBeVisible()
  await page.getByRole('button', { name: 'Clear all' }).click()
  await expect(page.locator('.compare-table')).toHaveCount(0)
})
test('lab reviews and saves only graded answers and rejects malformed measurements', async ({
  page,
}) => {
  await page.goto('/#lab')
  await page.getByLabel('Exact model ID').fill('test')
  await page.getByLabel('Model version').fill('1')
  await page.getByLabel('Run settings').fill('temperature 0')
  const answers = ['115', 'M4,B2', 'Ivo>Noah>Vera>Asha', '57PARK', '{"red":2,"blue":3}', 'do-not-store']
  for (const [i, v] of answers.entries()) await page.locator('#lab-answer-' + i).fill(v)
  await page.getByRole('button', { name: 'Score answers' }).click()
  await expect(page.locator('.lab-score')).toContainText('5 / 6')
  await page.getByRole('button', { name: 'Save to notebook' }).click()
  await page.reload()
  await expect(page.locator('.lab-record')).toHaveCount(1)
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('do-not-store')
  await page.getByRole('button', { name: 'Speed report' }).click()
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{}') })
  await expect(page.getByRole('alert')).toBeVisible()
  await page.getByRole('button', { name: 'Add manual evidence' }).click()
  const form = page.locator('.manual-book')
  await form.getByLabel('Measurement').selectOption('time')
  for (const [label, value] of [
    ['Model identifier', 'test'],
    ['Revision or digest', 'rev1'],
    ['Backend and hardware', 'local CPU'],
    ['Decoded tokens', '100'],
    ['Decode duration', '2000'],
    ['Protocol and settings', 'fixed test'],
  ])
    await form.getByLabel(label).fill(value)
  await form.getByRole('button', { name: 'Review record' }).click()
  await expect(form.locator('h3')).toContainText('50 tok/s')
  await form.getByRole('button', { name: 'Save record' }).click()
  await form.locator('summary').click()
  await form.getByRole('button', { name: 'Remove record' }).click()
  await expect(form.locator('summary')).toHaveCount(0)
})
test('benchmarks have a separate digest and release, and support an offline guide', async ({
  request,
}) => {
  const manifest = await (await request.get('/api/v1/manifest.json')).json()
  const bytes = await (await request.get('/api/v1/benchmarks.json')).body()
  expect(createHash('sha256').update(bytes).digest('hex')).toBe(manifest.benchmarks.sha256)
  expect(JSON.parse(bytes.toString()).catalogRevision).toBe(manifest.revision)
  for (const page of ['benchmarks', 'measure'])
    expect(await (await request.get('/docs/' + page + '.html')).text()).toContain('<h1')
})
