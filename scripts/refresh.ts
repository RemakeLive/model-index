import { benchmarkData } from './benchmarks'
import { rename, rm } from 'node:fs/promises'
import { refreshCatalog } from './catalogs'
import { compile, serializeSnapshot } from './merge'
import { readSnapshots, assertOrigin } from './generate'

import { probeData } from './probes'

const adapters = {
  'llm-bench': async () => (await probeData()).snapshot,
  seed: () => refreshCatalog('seed'),
  'models-dev': () => refreshCatalog('models-dev'),
}
const id = process.argv[2] as keyof typeof adapters
if (!Object.hasOwn(adapters, id)) throw Error('Choose one source: ' + Object.keys(adapters).join(', '))
const current = await readSnapshots()
const snapshot = await adapters[id]()
if (snapshot.id !== id) throw Error('Source ID mismatch')
assertOrigin(snapshot)
const next = compile([...current.filter((s) => s.id !== id), snapshot])
await benchmarkData(next)
const destination = 'data/' + id + '.json'
const temporary = destination + '.' + process.pid + '.tmp'
try {
  await Bun.write(temporary, serializeSnapshot(snapshot))
  await rename(temporary, destination)
} finally {
  await rm(temporary, { force: true })
}
console.log('Refreshed', id, snapshot.rows.length, 'rows. Proposed revision', next.revision)
console.log(
  'Review the snapshot and distribution rights, update rights.json, then run bun run generate and bun run validate.',
)
