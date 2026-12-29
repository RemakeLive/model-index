import { expect, test } from 'bun:test'
import { checkFile } from '../scripts/benchmarks'
import type { BenchmarkFile } from '../scripts/bench-types'
import type { Catalog } from '../scripts/types'
import { cost, median, prepareBenchmarks, ranked } from '../src/bench'
import { prepare } from '../src/catalog'
const index: Catalog = await Bun.file('public/api/v1/index.json').json()
const results: BenchmarkFile = await Bun.file('public/api/v1/benchmarks.json').json()
const manifest = await Bun.file('public/api/v1/manifest.json').json()
test('all linked evaluations and advertised rates are traceable and reflect the same revision', () => {
  checkFile(results, index)
  const b = prepareBenchmarks(results, prepare(index))
  expect(b.scores).toBe(manifest.benchmarks.observations)
  expect(b.cases).toBe(manifest.benchmarks.evaluations)
  expect(b.coverage).toBe(manifest.benchmarks.linkedDeployments)
  expect(b.probes.every((p) => !b.claims.some((c) => c.item.d.id === p.d.id))).toBeTrue()
  expect(b.probes).toHaveLength(manifest.known.ttftMs)
  expect(b.file.suites.every((s) => s.rows.every((r) => !r.refs.length || !!r.mapping))).toBeTrue()
  expect(index.deployments.some((d) => d.quality != null)).toBeFalse()
})
test('rejects duplicate evaluations, mismatched releases, unverifiable IDs and out-of-range scores', () => {
  for (const change of [
    (f: BenchmarkFile) => f.suites.push(f.suites[0]),
    (f: BenchmarkFile) => f.suites[0].rows.push(f.suites[0].rows[0]),
    (f: BenchmarkFile) => {
      f.catalogRevision = 'a'.repeat(64)
    },
    (f: BenchmarkFile) => {
      f.suites[0].rows[0].refs = ['unknown']
    },
    (f: BenchmarkFile) => {
      f.suites[0].rows[0].scores.fake = 100
    },
    (f: BenchmarkFile) => {
      f.suites[0].rows[0].scores[f.suites[0].metrics[0].id] = 101
    },
    (f: BenchmarkFile) => {
      f.suites[0].url = 'javascript:alert()'
    },
    (f: BenchmarkFile) => {
      f.advertised.rows.push({
        modelId: 'unknown',
        provider: 'missing',
        tokensPerSecond: 1,
        plan: 'trial',
      })
    },
  ]) {
    const draft = structuredClone(results)
    change(draft)
    expect(() => checkFile(draft, index)).toThrow()
  }
})
test('ranking preserves zero and omits missing values without blending metrics', () => {
  const s = structuredClone(results.suites[0])
  s.rows = [
    { subject: 'scored', refs: [], scores: { a: 0 } },
    { subject: 'missing', refs: [], scores: { b: 98 } },
  ]
  expect(ranked(s, 'a').map((r) => r.subject)).toEqual(['scored'])
  expect(median([50, 10, 20, 40])).toBe(30)
  expect(median([])).toBeUndefined()
  const d = { ...index.deployments[0], inputUsd: 2, outputUsd: undefined }
  expect(cost(d, 1000, 500)).toBeUndefined()
  expect(cost(d, 1000, 0)).toBe(0.002)
  expect(cost({ ...d, outputUsd: 0 }, 0, 500)).toBe(0)
})
