// Offline parser for authorized input only. Excluded from the release source registry.
import type { Row, Snapshot } from './types'

export const urls = {
  deepinfra: 'https://api.deepinfra.com/v1/openai/models',
  cerebras: 'https://api.cerebras.ai/public/v1/models',
}
type Direct = keyof typeof urls
type RecordData = Record<string, unknown>

const fields: Record<Direct, Snapshot['fields']> = {
  deepinfra: {
    provider: 'DeepInfra OpenAI-compatible catalog',
    modelId: 'data[].id',
    context: 'data[].metadata.context_length (tokens)',
    inputUsd: 'data[].metadata.pricing.input_tokens (USD per million, as listed)',
    outputUsd: 'data[].metadata.pricing.output_tokens (USD per million, as listed)',
    reasoning: 'data[].metadata.tags includes reasoning or reasoning_effort',
    input: 'data[].metadata.tags (chat → text, vision → image, tts → text, stt → audio)',
    output:
      'data[].metadata.tags (chat or stt → text, tts → audio, image-gen → image, video-gen → video)',
  },
  cerebras: {
    provider: 'Cerebras public models',
    modelId: 'data[].id',
    name: 'data[].name',
    modelRef: 'hf/ + data[].hugging_face_id',
    status: 'data[].deprecated is true',
    context: 'data[].limits.max_context_length (tokens, account limits may differ)',
    maxOutput: 'data[].limits.max_completion_tokens (tokens)',
    rpm: 'data[].limits.requests_per_minute',
    tpm: 'data[].limits.tokens_per_minute',
    inputUsd: 'data[].pricing.prompt (USD per token) × 1,000,000',
    outputUsd: 'data[].pricing.completion (USD per token) × 1,000,000',
    tools: 'data[].capabilities.tools',
    structuredOutput: 'data[].capabilities.structured_outputs',
    reasoning: 'data[].capabilities.reasoning',
    input: 'data[].architecture.modality (text) and capabilities.vision (image input)',
    output: 'data[].architecture.modality (text output)',
  },
}

function object(value: unknown): RecordData {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw Error('Expected model metadata object')
  return value as RecordData
}

function count(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0)
    throw Error('Invalid token or request limit')
  return value
}

function flag(value: unknown): boolean {
  if (typeof value !== 'boolean') throw Error('Invalid model capability')
  return value
}

function price(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0)
    throw Error('Invalid token price')
  return value
}

// The native Cerebras feed sends decimal strings in USD per token. Shift
// the decimal before conversion to avoid multiplying an already rounded float.
function perMillion(value: unknown): number {
  if (typeof value !== 'string' || !/^\d+(?:\.\d+)?$/.test(value))
    throw Error('Invalid per-token USD string')
  const scaled = price(Number(value + 'e6'))
  if (scaled === 0 && /[1-9]/.test(value)) throw Error('Token price underflow')
  return scaled
}

// https://docs.deepinfra.com/integrations/microsoft-agent-framework
// Only the two token rates have per-million units. Image, character, second
// and cache charges are separate. Never infer a Hub reference from the ID.
function deepinfra(model: RecordData, row: Row) {
  const metadata = object(model.metadata ?? {})
  const pricing = object(metadata.pricing ?? {})
  if (metadata.context_length != null) row.context = count(metadata.context_length)
  // metadata.max_tokens also mirrors context_length for embedding models.
  // It is not sufficient evidence for a separate maximum output length.
  if (pricing.input_tokens != null) row.inputUsd = price(pricing.input_tokens)
  if (pricing.output_tokens != null) row.outputUsd = price(pricing.output_tokens)
  const tags = metadata.tags ?? []
  if (!Array.isArray(tags) || tags.some((t) => typeof t !== 'string'))
    throw Error('Invalid DeepInfra tags')
  if (tags.includes('reasoning') || tags.includes('reasoning_effort')) row.reasoning = true
  if (tags.includes('chat')) {
    row.input = tags.includes('vision') ? ['text', 'image'] : ['text']
    row.output = ['text']
  } else if (tags.includes('stt')) {
    row.input = ['audio']
    row.output = ['text']
  } else if (tags.includes('tts')) {
    row.input = ['text']
    row.output = ['audio']
  } else if (tags.includes('image-gen')) row.output = ['image']
  else if (tags.includes('video-gen')) row.output = ['video']
}

// https://inference-docs.cerebras.ai/api-reference/models/public-models
function cerebras(model: RecordData, row: Row) {
  const pricing = object(model.pricing ?? {})
  const limits = object(model.limits ?? {})
  const capabilities = object(model.capabilities ?? {})
  const { modality } = object(model.architecture ?? {})
  if (typeof model.name === 'string' && model.name.trim()) row.name = model.name
  if (model.hugging_face_id != null) {
    const id = model.hugging_face_id
    if (typeof id !== 'string' || !/^[\w.-]+\/[\w.-]+$/.test(id))
      throw Error('Invalid Hugging Face reference')
    row.modelRef = 'hf/' + id
  }
  if (model.deprecated != null && flag(model.deprecated)) row.status = 'deprecated'
  if (pricing.prompt != null) row.inputUsd = perMillion(pricing.prompt)
  if (pricing.completion != null) row.outputUsd = perMillion(pricing.completion)
  if (limits.max_context_length != null) row.context = count(limits.max_context_length)
  if (limits.max_completion_tokens != null) row.maxOutput = count(limits.max_completion_tokens)
  if (limits.requests_per_minute != null) row.rpm = count(limits.requests_per_minute)
  if (limits.tokens_per_minute != null) row.tpm = count(limits.tokens_per_minute)
  if (capabilities.tools != null) row.tools = flag(capabilities.tools)
  if (capabilities.structured_outputs != null)
    row.structuredOutput = flag(capabilities.structured_outputs)
  if (capabilities.reasoning != null) row.reasoning = flag(capabilities.reasoning)
  if (modality === 'text' || modality === 'text+vision') {
    row.input = capabilities.vision === true ? ['text', 'image'] : ['text']
    row.output = ['text']
  }
}

export function directSnapshot(id: Direct, payload: unknown, retrievedAt: string): Snapshot {
  const { data } = object(payload)
  if (!Array.isArray(data) || data.length === 0) throw Error('Missing ' + id + ' models')
  const seen = new Set<string>()
  const rows = data.map((entry) => {
    const model = object(entry)
    const modelId = model.id
    if (typeof modelId !== 'string' || !/^[\w.-]+(?:\/[\w.-]+)*$/.test(modelId))
      throw Error('Invalid ' + id + ' model ID')
    if (seen.has(modelId)) throw Error('Duplicate ' + id + ' model ID ' + modelId)
    seen.add(modelId)
    const row: Row = { provider: id, modelId }
    if (id === 'deepinfra') deepinfra(model, row)
    else cerebras(model, row)
    return row
  })
  rows.sort((a, b) => (a.modelId < b.modelId ? -1 : a.modelId > b.modelId ? 1 : 0))
  return { id, kind: 'provider', url: urls[id], retrievedAt, fields: fields[id], rows }
}
