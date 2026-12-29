import { expect, test } from 'bun:test'
import { validatePilot, pilotManifest } from '../scripts/ifeval'
import { byInstruction, type Pilot, ratio, summarize } from '../src/ifeval'
import manifest from '../public/api/v1/manifest.json'
const report: Pilot = await Bun.file('public/api/v1/ifeval.json').json()
test('strict IFEval has identical ordered keys, independent speed data and no provider assignments', async () => {
  expect(await pilotManifest()).toEqual(manifest.ifeval)
  expect(manifest.ifeval).toMatchObject({
    promptsPerModel: 24,
    instructionsPerModel: 36,
    attempts: 96,
    models: 4,
    leaderboardComparable: false,
  })
  expect(manifest.cpu.sha256).toBe('0e3956f9373eb475811af168c6e31fb248aa3aee189d7f4b380daed7168ffa52')
  expect(report.items[0].key).toBe(2785)
  expect(report.items[0].prompt).toContain('at least 3 placeholders')
  expect(report.controls.map((t) => t.flags)).toEqual([
    [true, true],
    [true, false],
    [false, false],
  ])
  const keys = report.items.map((q) => q.key)
  expect(new Set(keys).size).toBe(24)
  for (const r of report.runs) expect(r.rows.map((v) => v.key)).toEqual(keys)
})
test('failed requests are excluded and capped passes remain scored', () => {
  const common = { key: 1, startedAt: '', finishedAt: '' }
  const error = { ...common, error: 'Timeout' }
  const capped = {
    ...common,
    answer: 'pass',
    strict: true,
    stop: 'limit' as const,
    inputTokens: 11,
    outputTokens: 256,
    flags: [true, true],
  }
  const empty = { ...capped, answer: '', flags: [false], strict: false, stop: 'eos' as const }
  expect(summarize([error, capped, empty])).toEqual({
    attempted: 3,
    errors: 1,
    prompts: 2,
    promptPass: 1,
    instructions: 3,
    instructionPass: 2,
    capHits: 1,
    empty: 1,
  })
  expect(ratio(0, 0)).toBe('—')
  expect(ratio(0, 24)).toBe('0.0%')
})
test('rejects drift in pins, prompts, controls, order, protocol, scores and cap accounting', async () => {
  for (const change of [
    (p: Pilot) => (p.runs[1].weights.sha256 = 'unknown'),
    (p: Pilot) => (p.items[0].prompt = 'old'),
    (p: Pilot) => p.runs[0].rows.reverse(),
    (p: Pilot) => (p.protocol.outputTokens = 32),
    (p: Pilot) => (p.controls[1].strict = true),
    (p: Pilot) => p.runs[1].summary.capHits++,
    (p: Pilot) => p.runs[2].summary.promptPass++,
    (p: Pilot) => p.runs[3].rows.length--,
    (p: Pilot) => (p.leaderboardComparable = true),
    (p: Pilot) => Object.assign(p.runs[0].rows[0], { stop: 'limit', outputTokens: 2 }),
    (p: Pilot) => Object.assign(p.runs[0].rows[0], { error: 'transport' }),
  ]) {
    const other = structuredClone(report)
    change(other)
    await expect(validatePilot(other)).rejects.toThrow()
  }
})

test('per-rule counts partition all instructed checks, including multi-rule cap hits', () => {
  for (const run of report.runs) {
    const groups = byInstruction(report.items, run)
    expect(groups.reduce((n, g) => n + g.total, 0)).toBe(run.summary.instructions)
    expect(groups.reduce((n, g) => n + g.passed, 0)).toBe(run.summary.instructionPass)
    expect(groups.reduce((n, g) => n + g.errors + g.total, 0)).toBe(36)
    expect(groups.reduce((n, g) => n + g.capped, 0)).toBeGreaterThanOrEqual(run.summary.capHits)
  }
})
