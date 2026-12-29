import { attribution } from './rights'
import { createHash } from 'node:crypto'
import { validateSnapshot, validateApi } from './schema'
import type { Row, Facts, Catalog, Deployment, Snapshot } from './types'

const priority = { provider: 0, catalog: 1, seed: 2, probe: 3 }
export const sha = (value: string) => createHash('sha256').update(value).digest('hex')
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
const keys = <T extends object>(obj: T) => Object.keys(obj).sort() as (keyof T)[]
const ordered = <T extends object>(obj: T) => Object.fromEntries(keys(obj).map((k) => [k, obj[k]])) as T
const identity = ({ provider, modelId }: Row) => JSON.stringify([provider, modelId])

function normalize(raw: Snapshot): Snapshot {
  if (!validateSnapshot(raw)) throw Error('Snapshot schema ' + JSON.stringify(validateSnapshot.errors))
  const { id, kind, url, retrievedAt, fields } = raw
  const parsed = new URL(url)
  if (
    parsed.username ||
    parsed.password ||
    parsed.search ||
    parsed.hash ||
    !parsed.hostname.includes('.')
  )
    throw Error('Use a public HTTPS source without credentials, query or fragments')
  if (Date.parse(retrievedAt) > Date.now()) throw Error('Future retrieval timestamp')
  const seen = new Set<string>()
  const rows = raw.rows
    .map((row) => {
      const ref = identity(row)
      if (seen.has(ref)) throw Error('Duplicate deployment in ' + id + ' ' + ref)
      seen.add(ref)
      for (const k of keys(row)) {
        if (kind === 'probe' && !['provider', 'modelId', 'ttftMs', 'tokensPerSecond'].includes(k))
          throw Error('A timing study cannot attest other fields')
        if (!fields[k]) throw Error('Missing evidence path for ' + k + ' in ' + id)
        if (kind === 'seed' && !['provider', 'modelId'].includes(k))
          throw Error('Inventory cannot assert ' + k)
        if (
          kind !== 'provider' &&
          !(kind === 'probe' && ['tokensPerSecond', 'ttftMs'].includes(k)) &&
          ['freeTier', 'tokensPerSecond', 'ttftMs', 'rpm', 'rpd', 'tpm', 'tpd'].includes(k)
        )
          throw Error('Provider evidence required for ' + k)
      }
      return ordered(row)
    })
    .sort((a, b) => compare(identity(a), identity(b)))
  return {
    id,
    kind,
    url,
    retrievedAt: new Date(retrievedAt).toISOString(),
    fields: ordered(fields),
    rows,
  }
}

export function lines<T extends object>(obj: T, property: keyof T) {
  const { [property]: rows, ...header } = obj
  return (
    JSON.stringify(header, null, 2).slice(0, -2) +
    ',\n  "' +
    String(property) +
    '": [\n' +
    (rows as object[]).map((row) => '    ' + JSON.stringify(row)).join(',\n') +
    '\n  ]\n}\n'
  )
}
export const serializeSnapshot = (data: Snapshot) => lines(normalize(data), 'rows')

function same(a: unknown, b: unknown) {
  if (Array.isArray(a) && Array.isArray(b))
    return a.length === b.length && a.every((v) => b.includes(v))
  return a === b
}

export function compile(raw: Snapshot[]): Catalog {
  if (!raw.length) throw Error('No snapshots')
  const sorted = raw
    .map(normalize)
    .sort(
      (a, b) =>
        priority[a.kind] - priority[b.kind] ||
        compare(b.retrievedAt, a.retrievedAt) ||
        compare(a.id, b.id),
    )
  if (new Set(sorted.map((s) => s.id)).size !== sorted.length) throw Error('Duplicate source')
  const sources = sorted.map(({ rows, ...info }) => {
    const rights = attribution(info.id)
    return { ...info, count: rows.length, ...(rights ? { rights } : {}) }
  })
  const records = new Map<string, Deployment>()
  for (const snapshot of sorted) {
    const source = snapshot.id
    for (const { provider, modelId, ...facts } of snapshot.rows) {
      const pair = identity({ provider, modelId })
      let d = records.get(pair)
      if (!d && snapshot.kind === 'probe') throw Error('Unknown measured deployment: ' + pair)
      if (!d) {
        const id = sha(pair)
        d = {
          id,
          provider,
          modelId,
          model: 'deployment/' + id,
          evidence: { provider: source, modelId: source },
        }
        records.set(pair, d)
      }
      for (const field of keys<Facts>(facts)) {
        const value = facts[field]!
        if (d[field] === undefined) {
          Object.assign(d, { [field]: value })
          d.evidence[field] = source
          if (field === 'modelRef') d.model = value as string
        } else if (!same(d[field], value)) {
          ;(d.conflicts ??= []).push({ field, source, value })
        }
      }
    }
  }
  const deployments = [...records.entries()].sort(([a], [b]) => compare(a, b)).map(([, d]) => d)
  const payload = {
    asOf: sources
      .map((s) => s.retrievedAt)
      .sort()
      .at(-1)!,
    sources,
    modelCount: new Set(deployments.map((d) => d.model)).size,
    deployments,
  }
  const version = '1.0.0'
  const revision = sha(JSON.stringify({ version, ...payload }))
  const index: Catalog = { version, revision, ...payload }
  if (!validateApi(index)) throw Error('API schema ' + JSON.stringify(validateApi.errors))
  return index
}
