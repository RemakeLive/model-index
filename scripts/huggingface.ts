// Offline parser for authorized input only. Excluded from the release source registry.
// The Router lists chat deployments. The broader Hub model search also returns
// media adapters, which cannot be treated as OpenAI-compatible chat routes.
// https://huggingface.co/docs/inference-providers/en/hub-api
// https://huggingface.co/docs/inference-providers/en/routing
import type { Row, Snapshot } from './types'

export const url = 'https://router.huggingface.co/v1/models'
const fields: Snapshot['fields'] = {
  provider: 'Hugging Face Router',
  modelId:
    'data[].id + ":" + providers[].provider (live only, fireworks-ai → fireworks, featherless-ai → featherless)',
  modelRef: 'hf/ + data[].id',
  input: 'data[].architecture.input_modalities',
  output: 'data[].architecture.output_modalities',
  context: 'data[].providers[].context_length',
  maxOutput: 'data[].providers[].max_completion_tokens',
  inputUsd: 'data[].providers[].pricing.input (USD per million tokens)',
  outputUsd: 'data[].providers[].pricing.output (USD per million tokens)',
  freeTier: 'data[].providers[].is_free (current promotion only)',
  tools: 'data[].providers[].supports_tools',
  structuredOutput: 'data[].providers[].supports_structured_output',
  reasoning: 'data[].providers[].supported_parameters includes reasoning or reasoning_effort',
  tokensPerSecond: 'data[].providers[].throughput (latest provider validation probe)',
  ttftMs: 'data[].providers[].first_token_latency_ms (latest provider validation probe)',
}

// https://huggingface.co/docs/inference-providers/en/providers lists these
// two route suffixes differently from the identifiers returned by /v1/models.
function suffix(id: string) {
  if (id === 'fireworks-ai') return 'fireworks'
  if (id === 'featherless-ai') return 'featherless'
  return id
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Invalid Router object')
  return value as Record<string, unknown>
}

function strings(value: unknown): string[] {
  if (!Array.isArray(value) || !value.every((item) => typeof item === 'string' && item.trim())) {
    throw Error('Invalid Router string array')
  }
  return value
}

// Throw before touching the last snapshot on schema drift or ambiguous IDs.
// Missing facts stay absent, including an omitted is_free on a zero-price route.
export function huggingfaceSnapshot(payload: unknown, retrievedAt: string): Snapshot {
  const { data } = object(payload)
  if (!Array.isArray(data)) throw Error('Expected Router data array')
  const rows: Row[] = []
  const seen = new Set<string>()
  for (const entry of data) {
    const { id, architecture, providers } = object(entry)
    if (typeof id !== 'string' || !/^[\w.-]+\/[\w.-]+$/.test(id) || !Array.isArray(providers)) {
      throw Error('Invalid Router model')
    }
    const arch = object(architecture ?? {})
    for (const record of providers) {
      const p = object(record)
      if (p.status === 'error' || p.status === 'staging') continue
      if (
        p.status !== 'live' ||
        typeof p.provider !== 'string' ||
        !/^[a-z0-9][a-z0-9_-]*$/.test(p.provider)
      ) {
        throw Error('Invalid Router provider for ' + id)
      }
      const modelId = id + ':' + suffix(p.provider)
      if (seen.has(modelId)) throw Error('Duplicate Router deployment ' + modelId)
      seen.add(modelId)
      const row: Row = { provider: 'huggingface', modelId, modelRef: 'hf/' + id }
      if (arch.input_modalities != null) row.input = strings(arch.input_modalities)
      if (arch.output_modalities != null) row.output = strings(arch.output_modalities)
      const pricing = object(p.pricing ?? {})
      const numbers = {
        context: p.context_length,
        maxOutput: p.max_completion_tokens,
        inputUsd: pricing.input,
        outputUsd: pricing.output,
        tokensPerSecond: p.throughput,
        ttftMs: p.first_token_latency_ms,
      }
      for (const key of Object.keys(numbers) as (keyof typeof numbers)[]) {
        const value = numbers[key]
        if (value == null) continue
        const limit = key === 'context' || key === 'maxOutput'
        if (
          typeof value !== 'number' ||
          !Number.isFinite(value) ||
          value < 0 ||
          (limit && (!Number.isSafeInteger(value) || value === 0))
        ) {
          throw Error('Invalid ' + key + ' for ' + modelId)
        }
        row[key] = value
      }
      const flags = {
        freeTier: p.is_free,
        tools: p.supports_tools,
        structuredOutput: p.supports_structured_output,
      }
      for (const key of Object.keys(flags) as (keyof typeof flags)[]) {
        const value = flags[key]
        if (value == null) continue
        if (typeof value !== 'boolean') throw Error('Invalid ' + key + ' for ' + modelId)
        row[key] = value
      }
      if (p.supported_parameters != null) {
        const params = strings(p.supported_parameters)
        if (params.includes('reasoning') || params.includes('reasoning_effort')) row.reasoning = true
      }
      rows.push(row)
    }
  }
  if (!rows.length) throw Error('No live Router deployments')
  rows.sort((a, b) => (a.modelId < b.modelId ? -1 : a.modelId > b.modelId ? 1 : 0))
  return { id: 'huggingface', kind: 'provider', url, retrievedAt, fields, rows }
}
