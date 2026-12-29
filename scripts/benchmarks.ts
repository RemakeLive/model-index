import { attribution } from './rights'
import { readdir } from 'node:fs/promises'
import Ajv from 'ajv'
import formats from 'ajv-formats'
import { sha } from './merge'
import type { Catalog } from './types'
import type { QualitySuite } from './bench-types'

const text = { type: 'string', minLength: 1, pattern: '\\S' }
const key = { type: 'string', pattern: '^[a-z0-9][a-z0-9-]*$' }
const url = { type: 'string', format: 'uri', pattern: '^https://[^/@ ?#]+/' }
const date = { type: 'string', format: 'date-time', pattern: 'Z$' }
const object = (properties: object, required = Object.keys(properties)) => ({
  type: 'object',
  properties,
  required,
  additionalProperties: false,
})
const list = (items: object) => ({ type: 'array', minItems: 1, items })
const row = object(
  {
    subject: text,
    refs: { type: 'array', items: text, uniqueItems: true },
    mapping: text,
    url,
    scores: {
      type: 'object',
      minProperties: 1,
      propertyNames: key,
      additionalProperties: { type: 'number', minimum: 0, maximum: 100 },
    },
  },
  ['subject', 'refs', 'scores'],
)
const suite = object({
  id: key,
  name: text,
  publisher: text,
  license: text,
  licenseUrl: url,
  notice: text,
  url,
  retrievedAt: date,
  protocol: text,
  metrics: list(object({ id: key, name: text, description: text })),
  rows: list(row),
})
const digest = { type: 'string', pattern: '^[a-f0-9]{64}$' }
export const schema = {
  $schema: 'http://json-schema.org/draft-07/schema#',
  ...object({
    version: { const: '1.0.0' },
    catalogRevision: digest,
    suites: list(suite),
    advertised: object({
      url: { anyOf: [url, { type: 'null' }] },
      retrievedAt: date,
      publisher: text,
      protocol: text,
      rows: {
        type: 'array',
        items: object({
          provider: text,
          modelId: text,
          tokensPerSecond: { type: 'number', exclusiveMinimum: 0 },
          plan: text,
        }),
      },
    }),
  }),
}
const validate = formats(new Ajv({ strict: true })).compile(schema)
const unique = (ids: string[]) => {
  if (new Set(ids).size !== ids.length) throw Error('Repeated identifier')
}
export function checkFile(file: import('./bench-types').BenchmarkFile, data: Catalog) {
  if (!validate(file)) throw Error('Benchmark schema ' + JSON.stringify(validate.errors))
  if (file.catalogRevision !== data.revision) throw Error('Wrong catalog revision')
  const models = new Set(data.deployments.map((d) => d.model))
  const routes = new Set(data.deployments.map((d) => JSON.stringify([d.provider, d.modelId])))
  unique(file.suites.map((s) => s.id))
  for (const s of file.suites) {
    unique(s.rows.map((r) => r.subject))
    unique(s.metrics.map((m) => m.id))
    const ids = new Set(s.metrics.map((m) => m.id))
    for (const r of s.rows) {
      if (Object.keys(r.scores).some((k) => !ids.has(k))) throw Error('Undeclared metric in ' + s.id)
      if (r.refs.length && (!r.mapping || r.refs.some((ref) => !models.has(ref))))
        throw Error('Invalid link for ' + r.subject)
    }
    for (const k of ids)
      if (!s.rows.some((r) => r.scores[k] != null)) throw Error('No observations for ' + k)
  }
  if (!file.advertised.url && file.advertised.rows.length)
    throw Error('Missing source for advertised rates')
  for (const source of [...file.suites, file.advertised]) {
    if (Date.parse(source.retrievedAt) > Date.now()) throw Error('Future retrieval time')
    for (const link of [
      source.url,
      ...('licenseUrl' in source
        ? [source.licenseUrl, ...source.rows.map((r) => r.url || source.url)]
        : []),
    ]) {
      if (link === null) continue
      const l = new URL(link)
      if (l.username || l.password || l.protocol !== 'https:') throw Error('Invalid source URL')
    }
  }
  const keys = file.advertised.rows.map((d) => JSON.stringify([d.provider, d.modelId]))
  unique(keys)
  if (keys.some((k) => !routes.has(k))) throw Error('Unknown advertised deployment')
}
export async function benchmarkData(data: Catalog) {
  const files = (await readdir('benchmarks')).filter((f) => f.endsWith('.json')).sort()
  const suites: QualitySuite[] = await Promise.all(
    files.map(async (f) => {
      const s = await Bun.file('benchmarks/' + f).json()
      if (f !== s.id + '.json') throw Error('Wrong suite filename: ' + f)
      return { ...s, notice: attribution(s.id)?.notice }
    }),
  )
  if (files.join(',') !== 'leaderboard.json,quality.json') throw Error('Unreviewed benchmark source')
  // The v1 slot stays empty until vendor estimates with reuse permission are reviewed.
  const advertised = {
    publisher: 'Model Index',
    url: null,
    retrievedAt: data.asOf,
    protocol: 'Vendor estimates excluded from this release. Observed timings are in measurements.json.',
    rows: [],
  }
  const file = { version: '1.0.0' as const, catalogRevision: data.revision, suites, advertised }
  checkFile(file, data)
  const records = suites.flatMap((s) => s.rows)
  const linked = new Set(records.flatMap((r) => r.refs))
  const body = JSON.stringify(file) + '\n'
  return {
    body,
    manifest: {
      url: 'benchmarks.json',
      schema: 'benchmarks.schema.json',
      sha256: sha(body),
      bytes: Buffer.byteLength(body),
      suites: suites.length,
      evaluations: records.length,
      observations: records.reduce((n, r) => n + Object.keys(r.scores).length, 0),
      linkedModelReferences: linked.size,
      linkedDeployments: data.deployments.filter((d) => linked.has(d.model)).length,
      advertisedRates: advertised.rows.length,
    },
  }
}
