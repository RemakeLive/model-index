import type { Catalog, Deployment, Evidence, Row } from '../scripts/types'

export const indexUrl = import.meta.env.BASE_URL + 'api/v1/index.json'
export const counts = new Intl.NumberFormat('en-US')
const rates = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 12,
})
const dates = new Intl.DateTimeFormat('en-US', {
  year: 'numeric',
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
})

export function date(value: string) {
  const stamp = new Date(value)
  return Number.isFinite(stamp.valueOf()) ? dates.format(stamp) : value
}

export function price(value?: number) {
  return value == null ? '—' : rates.format(value)
}

export const evidenceLabels = {
  provider: 'Provider-reported',
  probe: 'Measured route',
  catalog: 'Public catalog',
  seed: 'Inventory only',
}
export const evidenceOrder: Evidence[] = ['probe', 'provider', 'catalog', 'seed']

export const fieldLabels = {
  provider: 'Provider',
  modelId: 'Model ID',
  name: 'Display name',
  status: 'Release status',
  modelRef: 'Model reference',
  context: 'Context window',
  maxOutput: 'Max output',
  inputUsd: 'Input / 1M tokens',
  outputUsd: 'Output / 1M tokens',
  freeTier: 'Free tier',
  tools: 'Tool calling',
  reasoning: 'Reasoning',
  structuredOutput: 'Structured output',
  input: 'Input types',
  output: 'Output types',
  rpm: 'Requests / min',
  rpd: 'Requests / day',
  tpm: 'Tokens / min',
  tpd: 'Tokens / day',
  quality: 'Quality',
  tokensPerSecond: 'Tokens / second',
  ttftMs: 'Time to first token',
} satisfies Record<keyof Row, string>

export function fieldValue(field: keyof Row, value: Row[keyof Row]) {
  if (value == null) return 'Unknown'
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (Array.isArray(value)) return value.join(', ') || 'None'
  if (typeof value === 'string') return value
  if (field === 'inputUsd' || field === 'outputUsd') return price(value)
  if (field === 'context' || field === 'maxOutput') return counts.format(value) + ' tokens'
  if (field === 'ttftMs') return value + ' ms'
  return Number.isInteger(value) ? counts.format(value) : String(value)
}

function capabilities(d: Deployment) {
  const result: string[] = []
  if (d.tools) result.push(fieldLabels.tools)
  if (d.reasoning) result.push(fieldLabels.reasoning)
  if (d.structuredOutput) result.push(fieldLabels.structuredOutput)
  for (const field of ['input', 'output'] as const) {
    for (const type of d[field] ?? []) {
      result.push(type.charAt(0).toUpperCase() + type.slice(1) + ' ' + field)
    }
  }
  return result
}

export const costLabels = {
  free: 'Free tier',
  zero: 'Zero token rates',
  paid: 'Positive token rate',
  listed: 'Both rates listed',
  unknown: 'Missing rates',
}

export function matchesCost(d: Deployment, cost: string) {
  switch (cost) {
    case 'free':
      return d.freeTier === true
    case 'zero':
      return d.inputUsd === 0 && d.outputUsd === 0
    case 'paid':
      return (d.inputUsd ?? 0) > 0 || (d.outputUsd ?? 0) > 0
    case 'listed':
      return d.inputUsd != null && d.outputUsd != null
    case 'unknown':
      return d.inputUsd == null || d.outputUsd == null
    default:
      return true
  }
}

export function prepare(catalog: Catalog) {
  const sources = new Map(catalog.sources.map((s) => [s.id, s]))
  const providers = new Set<string>()
  const features = new Set<string>()
  const totals = { provider: 0, catalog: 0, seed: 0, probe: 0 }
  const items = catalog.deployments.map((d) => {
    const caps = capabilities(d)
    providers.add(d.provider)
    caps.forEach((c) => features.add(c))
    const kinds = new Set(Object.values(d.evidence).map((id) => sources.get(id)?.kind))
    const kind = evidenceOrder.find((k) => kinds.has(k)) ?? 'seed'
    totals[kind]++
    const title = d.name || d.modelId
    const search = [d.provider, d.name, d.modelId, d.modelRef, d.status, ...caps]
      .join(' ')
      .toLowerCase()
    return { d, title, caps, kind, search }
  })
  const byId = new Map(items.map((row) => [row.d.id, row]))
  return {
    items,
    byId,
    sources,
    totals,
    providers: [...providers].sort(),
    features: [...features].sort(),
    asOf: catalog.asOf,
    revision: catalog.revision,
    modelCount: catalog.modelCount,
    version: catalog.version,
  }
}

export type Directory = ReturnType<typeof prepare>
export type Item = Directory['items'][number]
const names = new Intl.Collator('en', { numeric: true, sensitivity: 'base' })
const byName = (a: Item, b: Item) =>
  names.compare(a.title, b.title) || names.compare(a.d.provider, b.d.provider)

export function order(items: Item[], sort: string) {
  return items.sort((a, b) => {
    switch (sort) {
      case 'name':
        return byName(a, b)
      case 'context':
        return (b.d.context ?? -1) - (a.d.context ?? -1) || byName(a, b)
      case 'inputUsd':
      case 'outputUsd':
        return (a.d[sort] ?? Infinity) - (b.d[sort] ?? Infinity) || byName(a, b)
      default:
        return (
          Number(a.d.status === 'deprecated') - Number(b.d.status === 'deprecated') ||
          evidenceOrder.indexOf(a.kind) - evidenceOrder.indexOf(b.kind) ||
          byName(a, b)
        )
    }
  })
}
