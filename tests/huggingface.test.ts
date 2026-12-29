import { expect, test } from 'bun:test'
import { huggingfaceSnapshot } from '../scripts/huggingface'
import type { Snapshot } from '../scripts/types'

const stamp = '2026-01-01T00:00:00.000Z'
const route = { provider: 'engine', status: 'live' }
const listing = (...providers: object[]) => ({ data: [{ id: 'Org/Model', providers }] })

test('only live routes enter the Hugging Face namespace and keep the exact Hub ID', () => {
  const snapshot = huggingfaceSnapshot(
    listing(
      { ...route, provider: 'z' },
      { ...route, provider: 'fireworks-ai' },
      { ...route, provider: 'featherless-ai' },
      { ...route, provider: 'preview', status: 'staging' },
      { ...route, provider: 'offline', status: 'error' },
    ),
    stamp,
  )
  expect(snapshot.kind).toBe('provider')
  expect(snapshot.retrievedAt).toBe(stamp)
  expect(snapshot.rows).toEqual(
    ['featherless', 'fireworks', 'z'].map((id) => ({
      provider: 'huggingface',
      modelId: 'Org/Model:' + id,
      modelRef: 'hf/Org/Model',
    })),
  )
})

test('provider prices use USD per million, zero and false survive, unknown stays absent', () => {
  const { rows } = huggingfaceSnapshot(
    {
      data: [
        {
          id: 'Org/Model.v2',
          architecture: { input_modalities: ['text', 'image'], output_modalities: ['text'] },
          providers: [
            {
              ...route,
              context_length: 8192,
              max_completion_tokens: 2048,
              pricing: { input: 0.3, output: 1.2, input_cache_read: 0.1 },
              is_free: false,
              supports_tools: false,
              supports_structured_output: true,
              throughput: 53.5,
              first_token_latency_ms: 146,
              supported_parameters: ['reasoning_effort'],
            },
            { ...route, provider: 'other', pricing: { input: 0, output: 0 }, throughput: null },
          ],
        },
      ],
    },
    stamp,
  )
  expect(rows[0]).toEqual({
    provider: 'huggingface',
    modelId: 'Org/Model.v2:engine',
    modelRef: 'hf/Org/Model.v2',
    context: 8192,
    maxOutput: 2048,
    input: ['text', 'image'],
    output: ['text'],
    inputUsd: 0.3,
    outputUsd: 1.2,
    freeTier: false,
    tools: false,
    structuredOutput: true,
    tokensPerSecond: 53.5,
    ttftMs: 146,
    reasoning: true,
  })
  expect(rows[1]).toEqual({
    provider: 'huggingface',
    modelId: 'Org/Model.v2:other',
    modelRef: 'hf/Org/Model.v2',
    input: ['text', 'image'],
    output: ['text'],
    inputUsd: 0,
    outputUsd: 0,
  })
})

test('invalid, duplicate, and empty results cannot replace the last snapshot', () => {
  for (const bad of [
    undefined,
    { data: [] },
    listing(),
    listing(route, route),
    listing({ ...route, provider: 'fireworks' }, { ...route, provider: 'fireworks-ai' }),
    listing({ ...route, status: 'unknown' }),
    listing({ ...route, provider: 'bad:id' }),
    listing({ ...route, context_length: 1.5 }),
    listing({ ...route, supports_tools: 'true' }),
    listing({ ...route, pricing: { input: -1 } }),
    listing({ ...route, throughput: Infinity }),
    listing({ ...route, supported_parameters: 'reasoning' }),
  ])
    expect(() => huggingfaceSnapshot(bad, stamp)).toThrow()
})

test('synthetic rows have field provenance and unique sorted routes', async () => {
  const snapshot: Snapshot = huggingfaceSnapshot(
    listing({ ...route, provider: 'z' }, { ...route, provider: 'a' }),
    stamp,
  )
  expect(snapshot.url).toBe('https://router.huggingface.co/v1/models')
  expect(snapshot.rows.length).toBeGreaterThan(0)
  let previous = ''
  for (const row of snapshot.rows) {
    expect(row.modelId > previous).toBe(true)
    expect(row.modelRef).toBe('hf/' + row.modelId.split(':')[0])
    expect(Object.keys(row).every((key) => Object.hasOwn(snapshot.fields, key))).toBe(true)
    previous = row.modelId
  }
})
