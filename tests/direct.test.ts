import { expect, test } from 'bun:test'
import { directSnapshot } from '../scripts/direct'
import type { Snapshot } from '../scripts/types'

const stamp = '2026-01-01T00:00:00.000Z'

test('DeepInfra retains listed USD per million and excludes non-token charges', () => {
  const snapshot = directSnapshot(
    'deepinfra',
    {
      data: [
        {
          id: 'Org/Embed',
          metadata: {
            context_length: 512,
            max_tokens: 512,
            tags: ['embed'],
            pricing: { input_tokens: 0.005 },
          },
        },
        { id: 'Org/Speech', metadata: { tags: ['tts'], pricing: { input_characters: 0 } } },
        {
          id: 'Org/Chat',
          metadata: {
            context_length: 4096,
            max_tokens: 4096,
            tags: ['chat', 'vision', 'reasoning_effort'],
            pricing: { input_tokens: 0.12, output_tokens: 0.98, cache_read_tokens: 0.04 },
            discount: 0.2,
          },
        },
        { id: 'Org/Image', metadata: { tags: ['image-gen'], pricing: { per_image_unit: 0.01 } } },
      ],
    },
    stamp,
  )
  expect(snapshot.rows).toEqual([
    {
      provider: 'deepinfra',
      modelId: 'Org/Chat',
      context: 4096,
      inputUsd: 0.12,
      outputUsd: 0.98,
      input: ['text', 'image'],
      output: ['text'],
      reasoning: true,
    },
    { provider: 'deepinfra', modelId: 'Org/Embed', context: 512, inputUsd: 0.005 },
    { provider: 'deepinfra', modelId: 'Org/Image', output: ['image'] },
    { provider: 'deepinfra', modelId: 'Org/Speech', input: ['text'], output: ['audio'] },
  ])
})

test('Cerebras converts USD per token and retains explicit capabilities and limits', () => {
  const snapshot = directSnapshot(
    'cerebras',
    {
      data: [
        {
          id: 'exact-id',
          name: 'Shown name',
          hugging_face_id: 'Org/Exact.Model',
          description: 'excluded',
          pricing: { prompt: '0.00000035', completion: '0.00000149' },
          capabilities: { tools: false, structured_outputs: true, reasoning: false, vision: true },
          architecture: { modality: 'text+vision' },
          limits: {
            max_context_length: 65536,
            max_completion_tokens: 32768,
            requests_per_minute: null,
            tokens_per_minute: 123,
          },
        },
        { id: 'zero', pricing: { prompt: '0', completion: null }, deprecated: true },
      ],
    },
    stamp,
  )
  expect(snapshot.rows).toEqual([
    {
      provider: 'cerebras',
      modelId: 'exact-id',
      name: 'Shown name',
      modelRef: 'hf/Org/Exact.Model',
      context: 65536,
      maxOutput: 32768,
      inputUsd: 0.35,
      outputUsd: 1.49,
      tpm: 123,
      tools: false,
      reasoning: false,
      structuredOutput: true,
      input: ['text', 'image'],
      output: ['text'],
    },
    { provider: 'cerebras', modelId: 'zero', inputUsd: 0, status: 'deprecated' },
  ])
})

test('missing lists, duplicate identities, malformed limits, prices and flags are rejected', () => {
  for (const invalid of [
    {},
    { data: [] },
    { data: [{ id: 'a' }, { id: 'a' }] },
    { data: [{ id: ' a ' }] },
  ]) {
    expect(() => directSnapshot('deepinfra', invalid, stamp)).toThrow()
  }
  for (const malformed of [
    { pricing: { prompt: ' ' } },
    { pricing: { completion: '-1' } },
    { limits: { max_context_length: 1.8 } },
    { capabilities: { tools: 'false' } },
  ])
    expect(() => directSnapshot('cerebras', { data: [{ id: 'a', ...malformed }] }, stamp)).toThrow()
  for (const metadata of [{ pricing: { input_tokens: -1 } }, { tags: 'chat' }, { context_length: 0 }]) {
    expect(() => directSnapshot('deepinfra', { data: [{ id: 'a', metadata }] }, stamp)).toThrow()
  }
})

test('direct snapshots only contain sourced facts in stable order', async () => {
  for (const id of ['deepinfra', 'cerebras']) {
    const snapshot: Snapshot = directSnapshot(
      id as 'deepinfra' | 'cerebras',
      { data: [{ id: 'z' }, { id: 'a' }] },
      stamp,
    )
    expect(snapshot.id).toBe(id)
    expect(snapshot.kind).toBe('provider')
    expect(snapshot.rows.length).toBeGreaterThan(0)
    let previous = ''
    for (const row of snapshot.rows) {
      expect(row.provider).toBe(id)
      expect(row.modelId > previous).toBe(true)
      expect(Object.keys(row).every((key) => Object.hasOwn(snapshot.fields, key))).toBe(true)
      expect(row.freeTier).toBeUndefined()
      previous = row.modelId
    }
  }
})
