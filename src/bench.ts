import type { BenchmarkFile, QualitySuite } from '../scripts/bench-types'
import type { Directory, Item } from './catalog'

export type Result = QualitySuite['rows'][number]
export const numeric = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 })
export const fmt = (n?: number | null) => (n == null ? '—' : numeric.format(n))
export const percent = (n?: number) => (n == null ? '—' : fmt(n) + '%')
export const median = (values: number[]) => {
  const v = values.toSorted((a, b) => a - b)
  if (!v.length) return undefined
  return (v[Math.floor((v.length - 1) / 2)] + v[Math.floor(v.length / 2)]) / 2
}
export function prepareBenchmarks(file: BenchmarkFile, directory: Directory) {
  if (file.catalogRevision !== directory.revision || file.version !== '1.0.0' || !file.suites.length)
    throw Error('Incompatible benchmark data')
  const results = new Map<string, { suite: QualitySuite; row: Result }[]>()
  for (const suite of file.suites)
    for (const row of suite.rows)
      for (const ref of row.refs) {
        const list = results.get(ref) ?? []
        list.push({ suite, row })
        results.set(ref, list)
      }
  const probes = directory.items.filter(
    ({ d }) =>
      d.tokensPerSecond != null &&
      d.ttftMs != null &&
      d.evidence.tokensPerSecond === 'llm-bench' &&
      d.evidence.ttftMs === 'llm-bench',
  )
  const claims = file.advertised.rows.map((row) => ({
    ...row,
    item: directory.items.find((i) => i.d.provider === row.provider && i.d.modelId === row.modelId)!,
  }))
  const coverage = directory.items.filter(({ d }) => results.has(d.model)).length
  return {
    file,
    results,
    probes,
    claims,
    coverage,
    cases: file.suites.reduce((n, s) => n + s.rows.length, 0),
    scores: file.suites.reduce(
      (n, s) => n + s.rows.reduce((m, r) => m + Object.keys(r.scores).length, 0),
      0,
    ),
  }
}
export type Bench = ReturnType<typeof prepareBenchmarks>
export function ranked(suite: QualitySuite, metric: string) {
  return suite.rows
    .filter((r) => Object.hasOwn(r.scores, metric))
    .sort((a, b) => b.scores[metric] - a.scores[metric] || a.subject.localeCompare(b.subject, 'en'))
}
export function cost(d: Item['d'], input: number, output: number) {
  if (!Number.isFinite(input) || !Number.isFinite(output) || input < 0 || output < 0) return
  if ((input && d.inputUsd == null) || (output && d.outputUsd == null)) return
  return (input * (d.inputUsd ?? 0) + output * (d.outputUsd ?? 0)) / 1e6
}
export function downloadJSON(value: unknown, filename: string) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }),
  )
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1500)
}
export function filterTerms(text: string, term: string) {
  return term
    .toLowerCase()
    .trim()
    .split(/\s+/)
    .every((q) => text.toLowerCase().includes(q))
}
export function short(id: string) {
  return id.slice(id.lastIndexOf('/') + 1).replaceAll('-Instruct', '')
}
