// Derived from Jonathan Wrede's CC0 1.0 llm-bench-data. No inference or network in builds.
import { readdir } from 'node:fs/promises'
import { serializeSnapshot, sha } from './merge'
import type { Snapshot } from './types'
import pins from '../measurements/pins.json'

const project = 'Jwrede/llm-bench-data'
export const url = 'https://github.com/' + project + '/tree/' + pins.revision + '/data/2026-12'
const days = Object.keys(pins.originalSha256).sort()
const ids = [
  'timestamp',
  'model',
  'provider',
  'status',
  'ttft_ms',
  'latency_ms',
  'tokens_per_sec',
  'token_count',
]
export type Probe = {
  timestamp: string
  model: string
  provider: string
  status: string
  ttft_ms: number
  latency_ms: number
  tokens_per_sec: number
  token_count: number
}
const med = (v: number[]) => {
  if (!v.length) return null
  const sorted = v.toSorted((a, b) => a - b)
  return +((sorted[(v.length - 1) >> 1] + sorted[v.length >> 1]) / 2).toFixed(2)
}
export function exclusion(r: Probe) {
  if (r.status === 'error') return 'errors'
  if (r.ttft_ms <= 0 || r.tokens_per_sec <= 0) return 'missingTiming'
  if (r.token_count < 2 || r.token_count > 20) return 'outsideLength'
  if (r.latency_ms - r.ttft_ms < 50) return 'shortInterval'
  return null
}
export function rollup(records: Probe[], dayKeys: string[]) {
  const seen = new Set<string>()
  const groups = new Map<string, Probe[]>()
  for (const r of records) {
    if (
      Object.keys(r).sort().join(',') !== ids.toSorted().join(',') ||
      r.provider !== 'openai' ||
      !['healthy', 'degraded', 'error'].includes(r.status) ||
      typeof r.model !== 'string' ||
      !/^[a-z0-9.-]+\/[a-z0-9.-]+$/.test(r.model) ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(r.timestamp) ||
      !Number.isFinite(Date.parse(r.timestamp)) ||
      !dayKeys.includes(r.timestamp.slice(0, 10)) ||
      ![r.ttft_ms, r.latency_ms, r.tokens_per_sec, r.token_count].every(
        (v) => Number.isFinite(v) && v >= 0,
      ) ||
      !Number.isSafeInteger(r.token_count)
    )
      throw Error('Invalid telemetry record')
    const key = r.model + '/' + r.timestamp
    if (seen.has(key)) throw Error('Duplicate probe')
    seen.add(key)
    const group = groups.get(r.model) ?? []
    group.push(r)
    groups.set(r.model, group)
  }
  const routes = [...groups.keys()].sort().map((modelId) => {
    const rows = groups.get(modelId)!
    const rejected = { errors: 0, missingTiming: 0, outsideLength: 0, shortInterval: 0 }
    const valid = rows.filter((r) => {
      const why = exclusion(r)
      if (why) rejected[why]++
      return !why
    })
    const stats = (v: Probe[]) => ({
      n: v.length,
      ttftMs: med(v.map((r) => r.ttft_ms)),
      tokensPerSecond: med(v.map((r) => r.tokens_per_sec)),
    })
    const daily = dayKeys.map((day) => ({
      day,
      ...stats(valid.filter((r) => r.timestamp.startsWith(day))),
    }))
    const covered = daily.filter((d) => d.n > 0).length
    return {
      provider: 'openrouter',
      modelId,
      attempts: rows.length,
      rejected,
      eligible: valid.length >= 5 && covered >= 3,
      days: covered,
      ...stats(valid),
      daily,
    }
  })
  return routes
}
export async function probeData() {
  const files = await readdir('measurements')
  if (files.length !== days.length + 1 || days.some((d) => !files.includes(d + '.jsonl')))
    throw Error('Unexpected measurement files')
  const records: Probe[] = []
  for (const day of days) {
    const content = await Bun.file('measurements/' + day + '.jsonl').text()
    if (sha(content) !== pins.sanitizedSha256[day as keyof typeof pins.sanitizedSha256])
      throw Error('Review edited probe data for ' + day)
    for (const line of content.trimEnd().split('\n')) {
      const r = JSON.parse(line)
      if (!r.timestamp?.startsWith(day + 'T')) throw Error('Wrong observation day')
      records.push(r)
    }
  }
  const routes = rollup(records, days)
  const ranked = routes.filter((r) => r.eligible)
  const summary = {
    start: days[0],
    end: days.at(-1)!,
    routes: routes.length,
    attempts: records.length,
    valid: routes.reduce((s, r) => s + r.n, 0),
    reported: ranked.reduce((s, r) => s + r.n, 0),
    measuredRoutes: ranked.length,
  }
  const report = {
    version: '1.0.0',
    url,
    publisher: 'Jonathan Wrede · llm-bench-data',
    license: 'CC0-1.0',
    licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
    retrievedAt: pins.retrievedAt,
    revision: pins.revision,
    summary,
    protocol:
      'OpenRouter short probes, hourly. Separate medians of paired TTFT and reported output rate. Exclude errors, nonpositive readings, outputs outside 2–20 tokens and decode windows under 50 ms. Report routes with at least five accepted probes on at least three UTC days. Includes router overhead. Not sustained throughput.',
    routes,
  }
  const snapshot: Snapshot = {
    id: 'llm-bench',
    kind: 'probe',
    url,
    retrievedAt: pins.retrievedAt,
    fields: {
      provider: 'llm-bench-data README, probes use OpenRouter. The provider column denotes protocol.',
      modelId: 'model, exact OpenRouter slug',
      ttftMs: 'Median ttft_ms across accepted short probes. See measurements.json.',
      tokensPerSecond: 'Median tokens_per_sec across accepted short probes. See measurements.json.',
    },
    rows: ranked.map((r) => ({
      provider: r.provider,
      modelId: r.modelId,
      ttftMs: r.ttftMs!,
      tokensPerSecond: r.tokensPerSecond!,
    })),
  }
  return { report, snapshot: JSON.parse(serializeSnapshot(snapshot)) as Snapshot }
}
export type Measurements = Awaited<ReturnType<typeof probeData>>['report'] & { catalogRevision: string }

// Optional byte-for-byte reproducibility check using only the pinned public data files.
if (import.meta.main) {
  for (const [day, digest] of Object.entries(pins.originalSha256)) {
    const response = await fetch(
      'https://raw.githubusercontent.com/' +
        project +
        '/' +
        pins.revision +
        '/data/' +
        day.slice(0, 7) +
        '/' +
        day +
        '.jsonl',
    )
    if (!response.ok) throw Error('Cannot read ' + day)
    const content = await response.text()
    if (sha(content) !== digest) throw Error('Upstream bytes changed on ' + day)
    const filtered =
      content
        .trimEnd()
        .split('\n')
        .map((line) => {
          const r = JSON.parse(line)
          return JSON.stringify(Object.fromEntries(ids.map((id) => [id, r[id]])))
        })
        .join('\n') + '\n'
    if (filtered !== (await Bun.file('measurements/' + day + '.jsonl').text()))
      throw Error('Reproduction mismatch: ' + day)
  }
  console.log((await probeData()).report.summary)
}
