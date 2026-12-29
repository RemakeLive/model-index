import { deepStrictEqual, ok } from 'node:assert/strict'
import pins from '../ifeval/pins.json'
import cpu from '../cpu/pins.json'
import { sha } from './merge'
import { summarize, type Pilot } from '../src/ifeval'

// Reviewed projection of the pinned official JSONL, including order, prompt text and every kwarg.
const subsetHash = '3f47768efff3f11ff8bfe18aa0684a53428fde9dcffa24c3831cfbb084b92b90'
const protocol = {
  seed: 42,
  temperature: 0,
  outputTokens: 256,
  contextPerSlot: 1024,
  threads: 3,
  slots: 8,
  gpuLayers: 0,
  cachePrompt: false,
  ignoreEos: false,
  template: '<|im_start|>user\n{}<|im_end|>\n<|im_start|>assistant\n',
  system: null,
  langdetectSeed: 0,
  selection: 'model-index/ifeval/v1:',
  size: 24,
  maxUtf8Bytes: 320,
  minWordBound: 100,
  minSentenceBound: 10,
  forceKey: 2785,
  exclude: [1122, 1129],
}
export async function validatePilot(r: Pilot) {
  ok(r.version === 1 && r.suite === 'IFEval' && r.leaderboardComparable === false)
  deepStrictEqual(r.sources, pins.sources)
  deepStrictEqual(r.engine, cpu.engine)
  deepStrictEqual(r.protocol, protocol)
  deepStrictEqual(
    r.runs.map((x) => x.weights),
    [...cpu.models, pins.reference],
  )
  ok(sha(JSON.stringify(r.items)) === subsetHash, 'IFEval item drift')
  ok(r.runnerSha256 === sha(await Bun.file('ifeval/pilot.py').text()), 'IFEval runner drift')
  ok(r.serverHelperSha256 === sha(await Bun.file('cpu/run.py').text()))
  const packages = (await Bun.file('ifeval/requirements.txt').text())
    .trim()
    .split('\n')
    .map((l) => l.split('=='))
  deepStrictEqual(r.packages, Object.fromEntries(packages))
  deepStrictEqual(r.controls, [
    { answer: '*A* [a] *B* [b] *C* [c]', strict: true, flags: [true, true] },
    { answer: '*A* [a] *B* *C*', strict: false, flags: [true, false] },
    { answer: 'incorrect', strict: false, flags: [false, false] },
  ])
  ok(r.machine.cpu && r.machine.memoryMax && r.machine.python)
  for (const run of r.runs) {
    ok(run.build.includes(cpu.engine.version) && run.backend.includes('cpu'))
    ok(run.rows.length === r.items.length)
    for (const [i, row] of run.rows.entries()) {
      ok(row.key === r.items[i].key)
      ok(
        Date.parse(row.startedAt) >= Date.parse(r.startedAt) &&
          Date.parse(row.finishedAt) >= Date.parse(row.startedAt) &&
          Date.parse(row.finishedAt) <= Date.parse(r.finishedAt),
      )
      if (row.error !== undefined) {
        ok(
          typeof row.error === 'string' &&
            row.error.trim() &&
            !('answer' in row) &&
            !('flags' in row) &&
            !('strict' in row) &&
            !('stop' in row),
        )
        continue
      }
      ok(typeof row.answer === 'string')
      ok(
        Number.isSafeInteger(row.inputTokens) &&
          row.inputTokens > 0 &&
          row.inputTokens + protocol.outputTokens <= protocol.contextPerSlot,
      )
      ok(
        Number.isSafeInteger(row.outputTokens) &&
          row.outputTokens >= 0 &&
          row.outputTokens <= protocol.outputTokens,
      )
      ok(['eos', 'word', 'limit'].includes(row.stop))
      if (row.stop === 'limit') ok(row.outputTokens === protocol.outputTokens)
      ok(
        row.flags.length === r.items[i].instruction_id_list.length &&
          row.flags.every((b) => typeof b === 'boolean'),
      )
      ok(row.strict === row.flags.every(Boolean))
      if (!row.answer.trim()) ok(!row.flags.some(Boolean))
    }
    deepStrictEqual(run.summary, summarize(run.rows))
  }
}
export async function pilotManifest() {
  const url = 'ifeval.json'
  const raw = await Bun.file('public/api/v1/' + url).text()
  const r: Pilot = JSON.parse(raw)
  await validatePilot(r)
  return {
    url,
    sha256: sha(raw),
    bytes: Buffer.byteLength(raw),
    measuredAt: r.startedAt,
    models: r.runs.length,
    promptsPerModel: r.items.length,
    instructionsPerModel: r.items.reduce((n, i) => n + i.instruction_id_list.length, 0),
    attempts: r.runs.reduce((n, x) => n + x.summary.attempted, 0),
    errors: r.runs.reduce((n, x) => n + x.summary.errors, 0),
    capHits: r.runs.reduce((n, x) => n + x.summary.capHits, 0),
    leaderboardComparable: false,
  }
}
