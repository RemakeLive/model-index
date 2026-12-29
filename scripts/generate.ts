import { checkRights } from './rights'
import { pilotManifest } from './ifeval'
import { cpuManifest } from './cpu'
import { benchmarkData, schema as benchmarkSchema } from './benchmarks'
import { readdir, mkdir } from 'node:fs/promises'
import { compile, lines, sha } from './merge'
import { apiSchema, snapshotSchema } from './schema'
import type { Snapshot } from './types'
import { seedURL, catalogURL } from './catalogs'
import { probeData, url as probeUrl } from './probes'

const registered = new Map(
  Object.entries({ seed: seedURL, 'models-dev': catalogURL, 'llm-bench': probeUrl }),
)
export function assertOrigin(snapshot: Snapshot) {
  const kind = snapshot.id === 'seed' ? 'seed' : snapshot.id === 'models-dev' ? 'catalog' : 'probe'
  if (
    !registered.has(snapshot.id) ||
    registered.get(snapshot.id) !== snapshot.url ||
    kind !== snapshot.kind
  )
    throw Error('Unregistered source or kind: ' + snapshot.id)
  if (kind === 'probe' && snapshot.rows.some((row) => row.provider !== 'openrouter'))
    throw Error('Provider mismatch: ' + snapshot.id)
}

export async function readSnapshots() {
  const files = (await readdir('data')).filter((f) => f.endsWith('.json')).sort()
  if (files.length !== registered.size) throw Error('Missing or unregistered snapshot')
  return Promise.all(
    files.map(async (file) => {
      const snapshot: Snapshot = await Bun.file('data/' + file).json()
      if (file !== snapshot.id + '.json') throw Error('Source filename mismatch ' + file)
      assertOrigin(snapshot)
      return snapshot
    }),
  )
}
export async function generate(check: boolean) {
  const snapshots = await readSnapshots()
  const { snapshot, report } = await probeData()
  if (JSON.stringify(snapshots.find((s) => s.id === 'llm-bench')) !== JSON.stringify(snapshot))
    throw Error('Measurements and catalog disagree. Run bun run refresh llm-bench')
  const data = compile(snapshots)
  const samples = JSON.stringify({ ...report, catalogRevision: data.revision }) + '\n'
  const body = lines(data, 'deployments')
  const rows = data.deployments
  const benchmarks = await benchmarkData(data)
  const rights = checkRights()
  const manifest = {
    rights: { url: 'rights.json', sha256: sha(rights), bytes: Buffer.byteLength(rights) },
    ifeval: await pilotManifest(),
    cpu: await cpuManifest(),
    benchmarks: benchmarks.manifest,
    measurements: {
      url: 'measurements.json',
      sha256: sha(samples),
      bytes: Buffer.byteLength(samples),
      ...report.summary,
    },
    version: data.version,
    revision: data.revision,
    asOf: data.asOf,
    url: 'index.json',
    schema: 'schema.json',
    sha256: sha(body),
    bytes: Buffer.byteLength(body),
    sources: data.sources.length,
    providers: new Set(rows.map((d) => d.provider)).size,
    models: data.modelCount,
    deployments: rows.length,
    conflicts: rows.reduce((sum, d) => sum + (d.conflicts?.length ?? 0), 0),
    known: Object.fromEntries(
      [
        'freeTier',
        'context',
        'maxOutput',
        'inputUsd',
        'outputUsd',
        'quality',
        'tokensPerSecond',
        'ttftMs',
      ].map((k) => [k, rows.filter((d) => Object.hasOwn(d, k)).length]),
    ),
  }
  const pretty = (value: object) => JSON.stringify(value, null, 2) + '\n'
  const files = {
    'public/api/v1/rights.json': rights,
    'schema/snapshot.json': pretty(snapshotSchema),
    'public/api/v1/schema.json': pretty(apiSchema),
    'public/api/v1/index.json': body,
    'public/api/v1/measurements.json': samples,
    'public/api/v1/benchmarks.json': benchmarks.body,
    'public/api/v1/benchmarks.schema.json': pretty(benchmarkSchema),
    'public/api/v1/manifest.json': pretty(manifest),
  }
  if (!check) await mkdir('public/api/v1', { recursive: true })
  for (const [path, value] of Object.entries(files)) {
    if (check) {
      if ((await Bun.file(path).text()) !== value) throw Error('Generated file drift: ' + path)
    } else await Bun.write(path, value)
  }
  console.log(JSON.stringify(manifest, null, 2))
}
if (import.meta.main) await generate(process.argv.includes('--check'))
