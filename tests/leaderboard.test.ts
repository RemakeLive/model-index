import { expect, test } from 'bun:test'
import { leaderboard } from '../scripts/leaderboard'
import type { QualitySuite } from '../scripts/bench-types'

const retrieved = '2026-03-28T22:00:00.000Z'
const refs = new Set(['hf/Studio/LM-FP8', 'models.dev/Studio/LM', 'hf/studio/LM-BF16'])

function example() {
  const benchmarks = Object.fromEntries(
    [
      ['gsm8k', 'GSM8K'],
      ['mmluPro', 'MMLU-Pro'],
      ['gpqa', 'GPQA Diamond'],
      ['hle', "Humanity's Last Exam"],
      ['olmOcr', 'olmOCR-bench'],
      ['sweVerified', 'SWE-bench Verified', 'Resolved'],
      ['swePro', 'SWE-bench Pro', 'Resolved'],
      ['aime2026', 'AIME 2026'],
      ['terminalBench', 'Terminal-Bench 2.0', 'Success Rate'],
      ['evasionBench', 'EvasionBench'],
      ['hmmt2026', 'HMMT February 2026'],
    ].map(([id, name, metric = 'Accuracy']) => [id, { id, name, metric, metricUnit: '%' }]),
  )
  const models = ['Studio/LM-FP8', 'Studio/LM-BF16', 'Studio/LM'].map((name) => ({
    name,
    provider: 'Studio',
    type: 'open',
    aggregateScore: 88,
    benchmarks: {
      mmluPro: { score: 0, confidence: 'official', source: 'MMLU-Pro API', date: '2026-03-16' },
    },
  }))
  return { metadata: { version: '1.0.0', totalModels: models.length }, benchmarks, models }
}

test('link only exact Hub identities and preserve unmatched precision variants and reported zeroes', () => {
  const suite = leaderboard(example(), refs, retrieved)
  expect(suite.rows.map((r) => [r.subject, r.refs])).toEqual([
    ['Studio/LM', []],
    ['Studio/LM-BF16', []],
    ['Studio/LM-FP8', ['hf/Studio/LM-FP8']],
  ])
  expect(suite.rows[2].mapping).toContain('hf/Studio/LM-FP8')
  expect(suite.rows[1].mapping).toBeUndefined()
  expect(suite.rows[0].scores).toEqual({ 'mmlu-pro': 0 })
})

test('reject duplicate subjects, drifted definitions and unreviewed evidence', () => {
  const input = example()
  const run = () => leaderboard(input, refs, retrieved)
  input.models[1].name = input.models[0].name
  expect(run).toThrow(/duplicate/)
  input.models[1].name = 'Studio/Other'
  input.benchmarks.mmluPro.metricUnit = 'fraction'
  expect(run).toThrow(/metric/)
  input.benchmarks.mmluPro.metricUnit = '%'
  const sample = input.models[0].benchmarks.mmluPro
  sample.confidence = 'unknown'
  expect(run).toThrow(/observation/)
  sample.confidence = 'official'
  for (const score of [-1, 101, Infinity, NaN, null, '40']) {
    Object.assign(sample, { score })
    expect(run).toThrow(/observation/)
  }
})

test('pinned release preserves source percentages without an aggregate', async () => {
  const suite: QualitySuite = await Bun.file('benchmarks/leaderboard.json').json()
  expect(suite.rows).toHaveLength(73)
  expect(suite.metrics).toHaveLength(11)
  expect(suite.rows.flatMap((r) => Object.keys(r.scores))).toHaveLength(165)
  expect(suite.rows.find((r) => r.subject === 'moonshotai/Kimi-K2.5')?.scores).toEqual({
    'mmlu-pro': 87.1,
    gpqa: 87.6,
    hle: 50.2,
    'swe-verified': 70.8,
    aime2026: 95.83,
    hmmt2026: 87.12,
    'terminal-bench': 43.2,
  })
  for (const row of suite.rows) {
    if (row.refs.length) expect(row.refs).toEqual(['hf/' + row.subject])
  }
})
