import { expect, test } from 'bun:test'
import { catalog, seed } from '../scripts/catalogs'
import { compile, serializeSnapshot, sha } from '../scripts/merge'
import { readSnapshots, assertOrigin } from '../scripts/generate'
import { diff } from '../scripts/diff'
import type { Catalog, Row, Snapshot } from '../scripts/types'

const stamp = '2026-01-01T00:00:00.000Z'
const direct: Snapshot = {
  kind: 'provider',
  id: 'host',
  retrievedAt: stamp,
  url: 'https://example.org/models',
  fields: {
    provider: 'host',
    modelId: 'id',
    tools: 'features.tools',
    context: 'window',
    inputUsd: 'input',
    input: 'modalities',
    freeTier: 'free',
  },
  rows: [
    {
      provider: 'api',
      modelId: 'a/b',
      context: 8192,
      tools: false,
      inputUsd: 0,
      input: ['image', 'text'],
    },
  ],
}
const secondary: Snapshot = {
  ...direct,
  id: 'secondary',
  kind: 'catalog',
  rows: [
    { provider: 'api', modelId: 'a/b', context: 4096, input: ['text', 'image'] },
    { provider: 'api', modelId: 'A/b', context: 4096 },
  ],
}

test('stable by exact pair and order, source priority and field conflicts', () => {
  const index = compile([secondary, direct])
  expect(index).toEqual(compile([direct, { ...secondary, rows: secondary.rows.toReversed() }]))
  expect(index.deployments).toHaveLength(2)
  const d = index.deployments.find((d) => d.modelId === 'a/b')!
  expect(d.id).toBe(sha('["api","a/b"]'))
  expect(d.context).toBe(8192)
  expect(d.evidence.context).toBe('host')
  expect(d.conflicts).toEqual([{ field: 'context', source: 'secondary', value: 4096 }])
  expect(d.inputUsd).toBe(0)
  expect(d.tools).toBeFalse()
  expect(d.freeTier).toBeUndefined()
  expect(d.quality).toBeUndefined()
  expect(diff(compile([secondary]), index)).toMatchObject({
    added: 0,
    removed: 0,
    updated: 1,
    conflictsAfter: 1,
  })
  expect(diff(index, compile([direct])).removed).toBe(1)
})

test('detect missing provenance, invalid facts, unreviewed quality and duplicate rows', () => {
  const row = direct.rows[0]
  for (const snapshot of [
    { ...direct, fields: { provider: 'host', modelId: 'id' } },
    { ...direct, rows: [row, row] },
    { ...direct, rows: [{ ...row, quality: 1 }], fields: { ...direct.fields, quality: 'unknown' } },
    { ...direct, rows: [{ ...row, context: 0 }] },
    { ...direct, rows: [{ ...row, inputUsd: -1 }] },
    { ...direct, rows: [{ ...row, extra: true }] },
    { ...direct, kind: 'seed' },
    { ...direct, retrievedAt: '2999-01-01T00:00:00Z' },
    { ...direct, url: 'https://example.org/models?token=test' },
    { ...secondary, rows: [{ ...row, freeTier: true }] },
  ])
    expect(() => compile([snapshot as Snapshot])).toThrow()
  expect(() => compile([direct, direct])).toThrow()
})

test('inventory names never conflate variants and vector dimensions are not output tokens', () => {
  const data = seed(
    {
      models: [
        {
          id: 'same',
          displayName: 'shared',
          deployments: [
            { platform: 'one', modelId: 'large' },
            { platform: 'two', modelId: 'small' },
          ],
        },
      ],
    },
    stamp,
  )
  expect(compile([data]).modelCount).toEqual(2)
  expect(data.rows[0].name).toBeUndefined()
  const rows = catalog(
    {
      one: {
        id: 'one',
        models: {
          vector: {
            id: 'vector',
            name: 'Vector',
            limit: { context: 512, output: 1024 },
            modalities: { input: ['text'], output: ['text'] },
          },
        },
      },
    },
    stamp,
  ).rows
  expect(rows[0].maxOutput).toBeUndefined()
})

test('all committed facts, including losing values, trace to the exact source rows', async () => {
  const snapshots = await readSnapshots()
  const index: Catalog = await Bun.file('public/api/v1/index.json').json()
  const evidence = new Map<string, Row>()
  for (const snapshot of snapshots) {
    expect(await Bun.file('data/' + snapshot.id + '.json').text()).toBe(serializeSnapshot(snapshot))
    for (const row of snapshot.rows)
      evidence.set(JSON.stringify([snapshot.id, row.provider, row.modelId]), row)
  }
  expect(new Set(index.deployments.map((d) => d.id)).size).toBe(index.deployments.length)
  for (const d of index.deployments) {
    const { id, evidence: fields, model, conflicts, ...facts } = d
    const lookup = (source: string) => evidence.get(JSON.stringify([source, d.provider, d.modelId]))!
    expect(id).toBe(sha(JSON.stringify([d.provider, d.modelId])))
    expect(model).toBe(d.modelRef ?? 'deployment/' + id)
    expect(Object.keys(fields).sort()).toEqual(Object.keys(facts).sort())
    for (const k of Object.keys(fields) as (keyof Row)[])
      expect(facts[k]).toEqual(lookup(fields[k]!)[k])
    for (const c of conflicts ?? []) expect(lookup(c.source)[c.field]).toEqual(c.value)
  }
}, 15000)

test('a snapshot cannot relabel the secondary catalog as direct provider evidence', async () => {
  const rows = await readSnapshots()
  const catalog = rows.find((s) => s.id === 'models-dev')!
  expect(() => assertOrigin({ ...catalog, kind: 'provider' })).toThrow()
  expect(() => assertOrigin({ ...catalog, url: 'https://example.org/models' })).toThrow()
  const source = rows.find((s) => s.id === 'llm-bench')!
  expect(() => assertOrigin({ ...source, rows: [{ provider: 'other', modelId: 'wrong' }] })).toThrow()
})
