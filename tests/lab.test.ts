import { expect, test } from 'bun:test'
import { measure } from '../scripts/measure'
import { grade, prompts, readSession, readSpeed, sessionKey } from '../src/lab'

const answers = ['115', 'M4,B2', 'Ivo>Noah>Vera>Asha', '57PARK', '{"red":2,"blue":3}', '8']
const score = (values: string[]) => grade('vendor/name', 'test-v1', 'seed 7', values)

test('exact-match v1 ignores only outer whitespace and saves marks without answers', () => {
  expect(prompts.map((p) => String(p.answer))).toEqual(answers)
  expect(score(answers.map((a) => '\n ' + a + '  ')).correct).toBe(6)
  const report = score([
    '115',
    'm4,b2',
    'Ivo > Noah > Vera > Asha',
    '57PARK',
    '{"blue":3,"red":2}',
    'PRIVATE',
  ])
  expect(report.matches).toEqual([true, false, false, true, false, false])
  expect(report.correct).toBe(2)
  expect(JSON.stringify(report)).not.toContain('PRIVATE')
  expect(JSON.stringify(report)).not.toContain('57PARK')
  expect(readSession({ ...report, correct: 99, answers })).toEqual(report)
  expect(() => readSession({ ...report, matches: [true] })).toThrow()
  expect(() => readSession({ ...report, version: 2 })).toThrow()
})

test('requires exact run identity, settings and a response to every prompt', () => {
  expect(() => score([])).toThrow()
  expect(() => score([...answers, '7'])).toThrow()
  expect(() => score(['  ', ...answers.slice(1)])).toThrow()
  expect(() => grade('', 'v1', 'x', answers)).toThrow()
  expect(() => grade('x', '', 'x', answers)).toThrow()
  expect(() => grade('x', 'v1', '\n', answers)).toThrow()
})

async function cliReport(allFailed = false) {
  const model = 'example:small'
  const rows = [100, 10, 40, 60, 30, 0]
  let timer = 0
  return measure(
    ['--run-local', '--model', model, '--hardware', 'test CPU', '--warmups', '1', '--samples', '5'],
    async (url) => {
      switch (new URL(url).pathname) {
        case '/api/status':
          return Response.json({ cloud: { disabled: true } })
        case '/api/version':
          return Response.json({ version: 'test' })
        case '/api/show':
          return Response.json({ details: { format: 'gguf' } })
        case '/api/tags':
          return Response.json({ models: [{ model, name: model, digest: 'f'.repeat(64) }] })
        case '/api/generate': {
          const count = rows.shift()
          if (!count || allFailed) return new Response('failure', { status: 500 })
          timer += count
          return new Response(
            JSON.stringify({ model, response: '1', done: false }) +
              '\n' +
              JSON.stringify({
                model,
                response: '',
                done: true,
                eval_count: count,
                eval_duration: 1e9,
              }),
          )
        }
        default:
          throw Error('Unexpected transport')
      }
    },
    () => timer,
  )
}

test('reads the actual CLI format and independently recomputes nearest-rank p50 and p95', async () => {
  const input = await cliReport()
  const session = readSpeed(JSON.parse(JSON.stringify(input)))
  expect(session.summary).toEqual({
    sampleSize: 4,
    errors: 1,
    warmupErrors: 0,
    tokensPerSecond: { p50: 30, p95: 60 },
    ttftMs: { p50: 30, p95: 60 },
  })
  expect(readSession(session)).toEqual(session)
  expect(sessionKey(readSession(session))).toBe(sessionKey(session))
  const failed = readSpeed(await cliReport(true))
  expect(failed.summary).toEqual({
    sampleSize: 0,
    errors: 5,
    warmupErrors: 1,
    tokensPerSecond: null,
    ttftMs: null,
  })
})

test('rejects invalid identity, protocol, timestamps, counters, TTFT and dishonest summaries', async () => {
  const input = await cliReport()
  const bad = [
    { version: 2 },
    { kind: 'other' },
    { digest: 'fff' },
    { modelId: 'sample:cloud' },
    { startedAt: 'broken' },
    { finishedAt: '2000-01-01T00:00:00.000Z' },
    { environment: {} },
    { protocol: { ...input.protocol, think: true } },
    { protocol: { ...input.protocol, prompt: 'new' } },
    { warmups: [] },
    { samples: [] },
    { summary: { ...input.summary, errors: 0 } },
    { summary: { ...input.summary, ttftMs: { p50: 5, p95: 4 } } },
    ...[
      { evalCount: 0 },
      { evalCount: 8.1 },
      { tokensPerSecond: 1e5 },
      { evalDurationNs: 1 },
      { ttftMs: -1 },
      { ttftMs: 11 },
      { elapsedMs: NaN },
      { ok: 'yes' },
    ].map((change) => ({ samples: [{ ...input.samples[0], ...change }, ...input.samples.slice(1)] })),
  ]
  for (const override of bad) expect(() => readSpeed({ ...input, ...override })).toThrow()
})

test('removes arbitrary file fields and error text from the stored speed session', async () => {
  const input = await cliReport()
  const session = readSpeed({
    ...input,
    rawAnswers: ['PRIVATE'],
    environment: { ...input.environment, host: 'PRIVATE' },
    samples: input.samples.map((s) =>
      s.ok ? { ...s, response: 'PRIVATE' } : { ...s, error: 'PRIVATE' },
    ),
  })
  expect(JSON.stringify(session)).not.toContain('PRIVATE')
})
