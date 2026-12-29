import { expect, test } from 'bun:test'
import { parseScores, releases } from '../scripts/quality'
import type { QualitySuite } from '../scripts/bench-types'
import type { Catalog } from '../scripts/types'

const [dec, jun, jan] = releases
const header = 'model,' + Object.keys(dec.columns).join(',') + '\n'
const suite: QualitySuite = await Bun.file('benchmarks/quality.json').json()

test('LiveBench preserves zero and omits missing cells without deriving an overall', () => {
  const [row] = parseScores(dec, header + 'unreviewed-model,0,,100,n/a,1.2,5.1,4.5')
  expect(row.refs).toEqual([])
  expect(row.subject).toBe('unreviewed-model [2026-12-16]')
  expect(row.mapping).toBeUndefined()
  expect(row.scores).toEqual({
    'lb-2026-12-16-long-agentic': 0,
    'lb-2026-12-16-coding': 100,
    'lb-2026-12-16-data-analysis': 1.2,
    'lb-2026-12-16-research': 5.1,
    'lb-2026-12-16-design': 4.5,
  })
})

test('LiveBench refuses malformed columns, duplicate subjects and out-of-scale cells', () => {
  const valid = 'model-a,1,2,3,4,5,6,7'
  for (const text of [
    header,
    header.replace('coding', 'code') + valid,
    header + valid + '\n' + valid,
    header + 'model-a,1,2',
    header + 'model-a,,,,,,,',
    header + 'model-a,1,2,3,4,5,6,7,8',
  ]) {
    expect(() => parseScores(dec, text)).toThrow()
  }
  for (const bad of ['-1', '100.1', 'NaN', 'text', '5e1', '0.1234', ' ']) {
    expect(() => parseScores(dec, header + valid.replace(',1,', ',' + bad + ','))).toThrow()
  }
})

test('LiveBench keeps run settings and dated metrics separate, including unlinked runs', () => {
  const heading = 'model,' + Object.keys(jan.columns).join(',') + '\n'
  const cells = ',' + Array(23).fill('79.123').join(',')
  const csv =
    heading + ['gpt-5.4-high', 'gpt-5.4-xhigh', 'gpt-5.4-new'].map((id) => id + cells).join('\n')
  const [high, xhigh, unknown] = parseScores(jun, csv)
  const [earlier] = parseScores(jan, csv)
  expect(high.refs).toEqual(['models.dev/openai/gpt-5.4'])
  expect(high.refs).toEqual(xhigh.refs)
  expect(high.subject).not.toBe(xhigh.subject)
  expect(high.subject).not.toBe(earlier.subject)
  expect(high.scores['lb-2026-06-25-amps-hard']).toBe(79.123)
  expect(earlier.scores['lb-2026-06-25-amps-hard']).toBeUndefined()
  expect(unknown.refs).toEqual([])
  const partial = 'nemotron-3-super-120b-a12b,' + Array(20).fill('50').join(',')
  expect(parseScores(jan, csv + '\n' + partial)).toHaveLength(3)
  expect(() => parseScores(jun, csv + '\n' + partial)).toThrow()
})

test('reviewed public release includes per-row source links and only existing model references', async () => {
  const catalog: Catalog = await Bun.file('public/api/v1/index.json').json()
  const ids = new Set(catalog.deployments.map((d) => d.model))
  expect(suite.rows).toHaveLength(228)
  expect(suite.metrics).toHaveLength(53)
  expect(suite.rows.reduce((sum, row) => sum + Object.keys(row.scores).length, 0)).toBe(4652)
  expect(suite.rows.every((row) => releases.some((r) => r.url === row.url))).toBe(true)
  expect(
    suite.rows.every((row) => !row.refs.length || (row.mapping && row.refs.every((id) => ids.has(id)))),
  ).toBe(true)
  const fallback = suite.rows.filter((row) => row.subject.includes('refusal fallback'))
  expect(fallback).toHaveLength(2)
  expect(fallback.every((row) => row.refs.length === 0)).toBe(true)
  const astra = suite.rows.find((row) => row.subject === 'gpt-6.3-astra [2026-12-16, max]')!
  expect(astra.refs).toEqual(['models.dev/openai/gpt-6.3-astra'])
  expect(astra.scores['lb-2026-12-16-reasoning']).toBe(90.1)
  expect(
    suite.rows.find((row) => row.subject.startsWith('ergo-1.0 '))!.scores['lb-2026-12-16-browser'],
  ).toBe(0)
})
