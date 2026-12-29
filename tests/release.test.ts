import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'bun:test'
import {
  readFileSync,
  readdirSync,
  mkdtempSync,
  writeFileSync,
  mkdirSync,
  symlinkSync,
  rmSync,
} from 'node:fs'
import { checkRights, attribution, checkPublic } from '../scripts/rights'
import { assertOrigin, readSnapshots } from '../scripts/generate'
import { exclusion, rollup, probeData, type Probe } from '../scripts/probes'
import { compile, sha } from '../scripts/merge'
import { bestByPrice, plotRows, group } from '../src/market'
import { prepare } from '../src/catalog'
import { prepareBenchmarks } from '../src/bench'
import type { Catalog, Snapshot } from '../scripts/types'
import type { BenchmarkFile } from '../scripts/bench-types'
import registry from '../rights.json'
import manifest from '../public/api/v1/manifest.json'
const get = (path: string) => readFileSync(path, 'utf8')
const directory: Catalog = JSON.parse(get('public/api/v1/index.json'))
const quality: BenchmarkFile = JSON.parse(get('public/api/v1/benchmarks.json'))
test('approved source digests and attributions travel with the API and standalone downloads', () => {
  const data = checkRights()
  expect(sha(data)).toBe(manifest.rights.sha256)
  expect(get('public/api/v1/rights.json')).toBe(data)
  expect(registry.sources.length).toBe(7)
  expect(registry.excluded.length).toBe(10)
  for (const s of directory.sources) {
    expect(s.rights).toEqual(attribution(s.id))
    if (s.id === 'llm-bench') expect(s.rights?.license).toBe('CC0-1.0')
    else expect(s.rights?.notice).toContain('Permission is hereby granted')
  }
  for (const s of quality.suites) expect(s.notice).toBe(attribution(s.id)?.notice)
  expect(quality.advertised.rows).toEqual([])
  expect(quality.advertised.url).toBeNull()
  expect(registry.originalData).toBe('CC-BY-4.0')
  expect(registry.code).toBe('Apache-2.0')
  expect(manifest.known.freeTier).toBe(0)
  expect(directory.deployments.some((d) => d.freeTier != null)).toBeFalse()
})
test('rights review fails closed on a changed digest or excluded source', () => {
  const record = registry.sources[0]
  const original = { ...record }
  try {
    record.sha256 = '0'.repeat(64)
    expect(() => checkRights()).toThrow(/Review redistribution/)
    Object.assign(record, original)
    record.noticeFile = 'LICENSE.models.dev'
    expect(() => checkRights()).toThrow(/Incorrect source notice/)
    Object.assign(record, original)
    record.id = 'cerebras'
    expect(() => checkRights()).toThrow(/Ambiguous/)
  } finally {
    Object.assign(record, original)
  }
  expect(checkRights().length).toBeGreaterThan(0)
})
test('restricted feeds are absent, and a parser cannot register them', async () => {
  const ids = new Set(directory.sources.map((s) => s.id))
  const inputs = await readSnapshots()
  expect([...ids].sort()).toEqual(['llm-bench', 'models-dev', 'seed'])
  for (const row of registry.excluded) {
    expect(ids.has(row.id)).toBeFalse()
    expect(readdirSync('data')).not.toContain(row.id + '.json')
    expect(readdirSync('benchmarks')).not.toContain(row.id + '.json')
    expect(quality.suites.some((s) => s.id === row.id)).toBeFalse()
    expect(() => assertOrigin({ ...inputs[0], id: row.id, url: row.url })).toThrow()
  }
})
const sample: Probe = {
  model: 'a/b',
  provider: 'openai',
  status: 'healthy',
  timestamp: '2026-12-26T00:00:00Z',
  ttft_ms: 300,
  latency_ms: 360,
  tokens_per_sec: 100,
  token_count: 7,
}
test('invalid telemetry never enters a route median and exclusions have a stable precedence', () => {
  expect(exclusion({ ...sample, status: 'error', ttft_ms: 0 })).toBe('errors')
  expect(exclusion({ ...sample, ttft_ms: 0 })).toBe('missingTiming')
  expect(exclusion({ ...sample, tokens_per_sec: 0 })).toBe('missingTiming')
  expect(exclusion({ ...sample, token_count: 21 })).toBe('outsideLength')
  expect(exclusion({ ...sample, token_count: 1 })).toBe('outsideLength')
  expect(exclusion({ ...sample, latency_ms: 349 })).toBe('shortInterval')
  expect(exclusion({ ...sample, latency_ms: 350, token_count: 20 })).toBeNull()
  expect(exclusion({ ...sample, status: 'degraded' })).toBeNull()
})
test('require five samples from three days and preserve missing days and exact slug', () => {
  const days = ['2026-12-26', '2026-12-27', '2026-12-28', '2026-12-29']
  const batch = [1, 2, 3, 4, 5].map((x, i) => ({
    ...sample,
    tokens_per_sec: x,
    timestamp: days[i % 3] + 'T0' + i + ':00:00Z',
  }))
  expect(rollup(batch, days)[0]).toMatchObject({
    eligible: true,
    n: 5,
    days: 3,
    tokensPerSecond: 3,
    ttftMs: 300,
  })
  expect(rollup(batch, days)[0].daily[3].tokensPerSecond).toBeNull()
  expect(rollup(batch.slice(0, 4), days)[0]).toMatchObject({ eligible: false, tokensPerSecond: 2.5 })
  expect(
    rollup(
      batch.map((r) => ({ ...r, timestamp: days[0] + r.timestamp.slice(10) })),
      days,
    )[0].eligible,
  ).toBeFalse()
  expect(() => rollup([...batch, batch[0]], days)).toThrow('Duplicate')
  expect(() => rollup([{ ...sample, model: 'broken' }], days)).toThrow()
  expect(() => rollup([{ ...sample, provider: 'mismatched' }], days)).toThrow()
  const untrusted = { ...sample, error: 'unfiltered sensitive detail' }
  expect(() => rollup([untrusted], days)).toThrow()
})
test('paired timings reproduce from sanitized files and sum across exclusions and coverage', async () => {
  const { report, snapshot } = await probeData()
  expect(report.summary).toMatchObject({
    attempts: 2520,
    routes: 18,
    valid: 829,
    reported: 801,
    measuredRoutes: 10,
  })
  expect(sha(get('public/api/v1/measurements.json'))).toBe(manifest.measurements.sha256)
  for (const r of report.routes) {
    expect(r.attempts).toBe(r.n + Object.values(r.rejected).reduce((a, b) => a + b, 0))
    expect(r.daily.reduce((n, d) => n + d.n, 0)).toBe(r.n)
    const d = directory.deployments.find((d) => d.provider === r.provider && d.modelId === r.modelId)!
    expect(d.tokensPerSecond).toBe(r.eligible ? r.tokensPerSecond! : undefined)
    expect(d.ttftMs).toBe(r.eligible ? r.ttftMs! : undefined)
  }
  expect(() => compile([snapshot])).toThrow(/Unknown measured/)
  const invalid: Snapshot = {
    ...snapshot,
    fields: { ...snapshot.fields, freeTier: 'unsupported claim' },
    rows: [{ ...snapshot.rows[0], freeTier: true }],
  }
  expect(() => compile([invalid])).toThrow(/cannot attest/)
})
test('the cost frontier never prefers a pricier tie and updates independently of ordering', () => {
  const pts = [
    { x: 5, y: 2 },
    { x: 3, y: 6 },
    { x: 1, y: 4 },
    { x: 4, y: 6 },
    { x: 1, y: 3 },
    { x: 6, y: 7 },
  ]
  expect(bestByPrice(pts)).toEqual([
    { x: 1, y: 4 },
    { x: 3, y: 6 },
    { x: 6, y: 7 },
  ])
  expect(bestByPrice(pts.toReversed())).toEqual(bestByPrice(pts))
  expect(bestByPrice([])).toEqual([])
})
test('market plot keeps routes distinct and omits ambiguous metrics, nonpositive costs and deprecated rows', () => {
  const d = prepare(directory)
  const bench = prepareBenchmarks(quality, d)
  const key = 'lb-2026-12-16-long-agentic'
  const rows = plotRows(d.items, bench, key, 'market')
  expect(rows.length).toBe(1804)
  expect(rows.every((p) => p.x > 0 && p.item.d.status !== 'deprecated')).toBeTrue()
  expect(new Set(rows.map((p) => [p.x, p.y, p.band].join(':'))).size).toBe(561)
  const it = rows[0].item
  const list = bench.results.get(it.d.model)!
  bench.results.set(it.d.model, [...list, ...list])
  expect(plotRows([it], bench, key, 'market')).toEqual([])
})

test('static files must be reviewed and regular files in approved paths', () => {
  const dir = mkdtempSync(join(tmpdir(), 'model-index-review-'))
  try {
    const dest = join(dir, 'api', 'v1')
    mkdirSync(dest, { recursive: true })
    writeFileSync(join(dest, 'index.json'), '{}')
    checkPublic(dir)
    symlinkSync('index.json', join(dest, 'benchmarks.json'))
    expect(() => checkPublic(dir)).toThrow(/Unreviewed public file/)
    rmSync(join(dest, 'benchmarks.json'))
    writeFileSync(join(dir, 'private-note.txt'), 'dummy')
    expect(() => checkPublic(dir)).toThrow(/Unreviewed public file/)
  } finally {
    rmSync(dir, { force: true, recursive: true })
  }
})
test('publisher group never inherits a property name', () => {
  expect(group('models.dev/constructor/model')).toBe(4)
  expect(group('models.dev/deepseek/model')).toBe(3)
})
