import { deepStrictEqual, ok } from 'node:assert/strict'
import type snapshot from '../public/api/v1/cpu.json'
import pins from '../cpu/pins.json'
import checks from '../cpu/prompts.json'
import { sha } from './merge'

export function summarize(values: number[]) {
  const xs = values.toSorted((a, b) => a - b)
  const n = xs.length
  ok(n > 0 && xs.every((v) => Number.isFinite(v) && v > 0))
  const center = (a: number[]) => (a[Math.floor((n - 1) / 2)] + a[Math.floor(n / 2)]) / 2
  const median = center(xs)
  const mad = center(xs.map((v) => Math.abs(v - median)).sort((a, b) => a - b))
  return { median, mad, p05: xs[Math.ceil(n * 0.05) - 1], p95: xs[Math.ceil(n * 0.95) - 1] }
}

export async function validateCpu(report: typeof snapshot) {
  ok(report.version === 1 && report.machine.cpu && report.machine.memoryMax && report.machine.cpuMax)
  ok(report.runnerSha256 === sha(await Bun.file('cpu/run.py').text()), 'CPU runner drift')
  deepStrictEqual(
    report.runs.map((r) => r.weights),
    pins.models,
  )
  deepStrictEqual(report.engine, pins.engine)
  deepStrictEqual(report.checks, checks)
  const p = report.protocol
  ok(p.warmups === 2 && p.repetitions === 24 && p.threads === 1 && p.gpuLayers === 0)
  ok(p.outputTokens === 32 && p.context === 1024 && p.slots === 1 && p.seed === 42)
  ok(p.temperature === 0 && p.cachePrompt === false && p.prompt && p.template)
  let last = Date.parse(report.startedAt)
  for (const run of report.runs) {
    ok(run.samples.length === p.repetitions && run.warmups.length === p.warmups)
    ok(run.build.includes(pins.engine.version) && run.backend.includes('cpu'))
    for (const row of [...run.warmups, ...run.samples, ...run.checks]) {
      const date = Date.parse(row.startedAt)
      ok(date >= last && date < Date.parse(report.finishedAt))
      last = date
      ok(
        Number.isInteger(row.inputTokens) &&
          row.inputTokens > 0 &&
          row.inputTokens + p.outputTokens <= p.context,
      )
      ok(
        Number.isInteger(row.outputTokens) &&
          row.outputTokens > 0 &&
          row.outputTokens <= p.outputTokens,
      )
    }
    for (const row of [...run.warmups, ...run.samples]) {
      ok(row.outputTokens === p.outputTokens && row.inputTokens === run.samples[0].inputTokens)
      ok(
        [row.serverPromptMs, row.serverPredictedMs, row.ttftMs, row.decodeMs].every(
          (v) => v > 0 && Number.isFinite(v),
        ),
      )
      ok(/^[0-9a-f]{64}$/.test(row.tokenHash))
      ok(Math.abs(((row.outputTokens - 1) * 1000) / row.decodeMs - row.tokensPerSecond) < 1e-8)
    }
    for (const key of ['tokensPerSecond', 'ttftMs'] as const)
      deepStrictEqual(run.summary[key], summarize(run.samples.map((row) => row[key])))
    ok(run.checks.length === checks.length)
    run.checks.forEach((r, i) => ok(r.match === (r.answer.trim() === checks[i].answer)))
  }
}

export async function cpuManifest() {
  const url = 'cpu.json'
  const body = await Bun.file('public/api/v1/' + url).text()
  const report: typeof snapshot = JSON.parse(body)
  await validateCpu(report)
  return {
    url,
    sha256: sha(body),
    bytes: Buffer.byteLength(body),
    measuredAt: report.startedAt,
    models: report.runs.length,
    samples: report.runs.reduce((n, r) => n + r.samples.length, 0),
  }
}
