// Any data change needs an explicit source, rights and digest review in the same PR.
import { readFileSync, readdirSync, lstatSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import registry from '../rights.json'

export const grants = new Map(registry.sources.map((item) => [item.id, item]))
export function attribution(id: string) {
  const grant = grants.get(id)
  if (!grant) return undefined
  if (
    grant.noticeFile &&
    ![
      'NOTICE',
      'LICENSE.freellmapi',
      'LICENSE.models.dev',
      'LICENSE.openevals',
      'LICENSE.ifeval',
    ].includes(grant.noticeFile)
  )
    throw Error('Unreviewed notice file')
  return {
    license: grant.license,
    terms: grant.terms,
    credit: grant.name,
    ...(grant.noticeFile ? { notice: readFileSync(grant.noticeFile, 'utf8') } : {}),
  }
}
// Vite copies everything under public. Reject stray files and links, even outside api/v1.
const publicFiles = new Set([
  'Figtree-OFL.txt',
  'Inter-LICENSE.txt',
  ...[
    'manifest.json',
    'index.json',
    'schema.json',
    'benchmarks.schema.json',
    'benchmarks.json',
    'measurements.json',
    'rights.json',
    'cpu.json',
    'ifeval.json',
  ].map((n) => 'api/v1/' + n),
])
export function checkPublic(root = 'public') {
  function walk(dir: string) {
    const full = join(root, dir)
    if (!lstatSync(full).isDirectory()) throw Error('Expected a real directory: ' + dir)
    for (const entry of readdirSync(full, { withFileTypes: true })) {
      const file = dir ? dir + '/' + entry.name : entry.name
      if (entry.isDirectory() && ['api', 'api/v1'].includes(file)) walk(file)
      else if (!entry.isFile() || !publicFiles.has(file)) throw Error('Unreviewed public file: ' + file)
    }
  }
  walk('')
}

const notices = new Map([
  ['models-dev', 'LICENSE.models.dev'],
  ['seed', 'LICENSE.freellmapi'],
  ['quality', 'NOTICE'],
  ['leaderboard', 'LICENSE.openevals'],
  ['ifeval', 'LICENSE.ifeval'],
])
export function checkRights() {
  checkPublic()
  const seen = new Set<string>()
  const ids = new Set(registry.excluded.map((item) => item.id))
  if (grants.size !== registry.sources.length) throw Error('Duplicate rights entry')
  if (ids.size !== registry.excluded.length) throw Error('Duplicate exclusion')
  for (const item of registry.sources) {
    if (
      ids.has(item.id) ||
      seen.has(item.file) ||
      !['MIT', 'CC0-1.0', 'CC-BY-4.0', 'Apache-2.0 AND CC-BY-4.0'].includes(item.license)
    )
      throw Error('Ambiguous terms for ' + item.id)
    if (!item.terms.startsWith('https://') || !item.scope || !item.url.startsWith('https://'))
      throw Error('Incomplete evidence for ' + item.id)
    if (!/^(?:data|benchmarks|public\/api\/v1)\/[a-z0-9-]+\.json$/.test(item.file))
      throw Error('Unexpected source path')
    if (notices.get(item.id) !== item.noticeFile) throw Error('Incorrect source notice for ' + item.id)
    if (item.date > registry.reviewed) throw Error('Review predates the source')
    if (!lstatSync(item.file).isFile()) throw Error('Expected a regular source file')
    const bytes = readFileSync(item.file)
    if (createHash('sha256').update(bytes).digest('hex') !== item.sha256)
      throw Error('Review redistribution and update rights.json for ' + item.file)
    const doc = JSON.parse(bytes.toString('utf8'))
    if (
      (doc.id != null && doc.id !== item.id) ||
      (doc.url != null && doc.url !== item.url) ||
      (doc.retrievedAt ?? doc.finishedAt)?.slice(0, 10) !== item.date
    )
      throw Error('Source record mismatch: ' + item.file)
    if (item.noticeFile && !attribution(item.id)?.notice?.trim()) throw Error('Missing license notice')
    seen.add(item.file)
  }
  for (const dir of ['data', 'benchmarks']) {
    for (const name of readdirSync(dir))
      if (!seen.has(dir + '/' + name)) throw Error('Unreviewed source file ' + name)
  }
  for (const kind of ['cpu', 'ifeval']) {
    if (!seen.has('public/api/v1/' + kind + '.json'))
      throw Error('Archive missing from register: ' + kind)
  }
  return (
    JSON.stringify(
      { ...registry, sources: registry.sources.map((s) => ({ ...s, ...attribution(s.id) })) },
      null,
      2,
    ) + '\n'
  )
}
