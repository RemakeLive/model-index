import type { Row, Snapshot } from './types'

export const seedURL =
  'https://raw.githubusercontent.com/nglmercer/freellmapiV2/659f2d41c7fcebd018585422bbfd59322e325e5c/public-index/data/model-index.json'
export const catalogURL = 'https://models.dev/api.json'

type Seed = {
  models: { id: string; displayName: string; deployments: { platform: string; modelId: string }[] }[]
}
export function seed(data: Seed, retrievedAt: string): Snapshot {
  return {
    id: 'seed',
    kind: 'seed',
    url: seedURL,
    retrievedAt,
    fields: { provider: 'models[].deployments[].platform', modelId: 'models[].deployments[].modelId' },
    rows: data.models.flatMap((m) => {
      if (!m.id || !m.deployments.length) throw Error('Missing seed identity')
      return m.deployments.map((d) => ({
        provider: d.platform,
        modelId: d.modelId,
      }))
    }),
  }
}

type Model = {
  id: string
  name: string
  canonical_model_id?: string
  status?: Row['status']
  limit: { context: number; output: number }
  cost?: { input: number; output: number }
  modalities: { input: string[]; output: string[] }
  tool_call?: boolean
  reasoning?: boolean
  structured_output?: boolean
}
type Providers = Record<string, { id: string; models: Record<string, Model> }>
export function catalog(data: Providers, retrievedAt: string): Snapshot {
  const rows: Row[] = []
  for (const [provider, p] of Object.entries(data)) {
    if (provider !== p.id) throw Error('Provider key mismatch')
    for (const [modelId, m] of Object.entries(p.models)) {
      if (m.id !== modelId) throw Error('Deployment key mismatch')
      const row: Row = {
        provider,
        modelId,
        name: m.name.trim(),
        input: m.modalities.input,
        output: m.modalities.output,
      }
      if (m.canonical_model_id) row.modelRef = 'models.dev/' + m.canonical_model_id
      if (m.status !== undefined) row.status = m.status
      if (m.tool_call !== undefined) row.tools = m.tool_call
      if (m.reasoning !== undefined) row.reasoning = m.reasoning
      if (m.structured_output !== undefined) row.structuredOutput = m.structured_output
      // Upstream uses zero for unavailable limits. Do not map token prices to plan eligibility.
      if (m.limit.context !== 0) row.context = m.limit.context
      // Embedding vendors can use limit.output for vector width. Require
      // explicit generative features and a plausible text-token envelope.
      if (
        (m.tool_call || m.reasoning || m.structured_output) &&
        m.modalities.output.includes('text') &&
        m.limit.output > 0 &&
        m.limit.output <= m.limit.context
      )
        row.maxOutput = m.limit.output
      if (m.cost) {
        row.inputUsd = m.cost.input
        row.outputUsd = m.cost.output
      }
      rows.push(row)
    }
  }
  return {
    id: 'models-dev',
    kind: 'catalog',
    url: catalogURL,
    retrievedAt,
    rows,
    fields: {
      provider: 'provider.id',
      modelId: 'provider.models[].id',
      name: 'name (trimmed)',
      modelRef: 'models.dev/ + canonical_model_id',
      status: 'status',
      context: 'limit.context (>0 tokens)',
      maxOutput:
        'limit.output (text generation with tools, reasoning or structured output, >0 and within context)',
      inputUsd: 'cost.input (USD per million tokens)',
      outputUsd: 'cost.output (USD per million tokens)',
      input: 'modalities.input',
      output: 'modalities.output',
      tools: 'tool_call',
      reasoning: 'reasoning',
      structuredOutput: 'structured_output',
    },
  }
}

export async function refreshCatalog(id: 'seed' | 'models-dev') {
  const res = await fetch(id === 'seed' ? seedURL : catalogURL, {
    credentials: 'omit',
    redirect: 'error',
    signal: AbortSignal.timeout(45000),
  })
  if (!res.ok) throw Error(id + ' HTTP ' + res.status)
  const raw = await res.json()
  return (id === 'seed' ? seed : catalog)(raw as Seed & Providers, new Date().toISOString())
}
