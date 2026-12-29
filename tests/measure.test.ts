import { expect, test } from 'bun:test'
import { measure } from '../scripts/measure'

const model = 'qwen3:4b'
const digest = 'ab'.repeat(32)
const args = [
  '--run-local',
  '--model',
  model,
  '--hardware',
  'CPU only',
  '--warmups',
  '0',
  '--samples',
  '1',
]
const tag = { name: model, model, digest, size: 2_500_000_000 }
const stamp = '2026-01-01T10:30:00.000Z'
const event = (data: object) =>
  JSON.stringify({ model, created_at: stamp, response: '', done: false, ...data })
const last = (data: object = {}) =>
  event({
    done: true,
    done_reason: 'length',
    eval_count: 100,
    eval_duration: 2_000_000_000,
    prompt_eval_count: 14,
    load_duration: 3_000_000,
    ...data,
  })
const visible = event({ response: '1' }) + '\n'

type Send = NonNullable<Parameters<typeof measure>[1]>
function fixture(
  replies: Array<string | Response> = [],
  override?: (path: string) => Response | undefined,
) {
  let clock = 0
  const calls: Array<{ url: string; init: Parameters<Send>[1] }> = []
  const send: Send = async (url, init) => {
    calls.push({ url, init })
    const path = new URL(url).pathname
    clock += 100
    const response = override?.(path)
    if (response) return response
    switch (path) {
      case '/api/status':
        return Response.json({ cloud: { disabled: true, source: 'env' } })
      case '/api/version':
        return Response.json({ version: '0.20.0' })
      case '/api/tags':
        return Response.json({ models: [tag] })
      case '/api/show':
        return Response.json({ details: { format: 'gguf', quantization_level: 'Q4_K_M' } })
      case '/api/generate': {
        const reply = replies.shift()
        if (!reply) throw new Error('Unexpected generation')
        return typeof reply === 'string' ? new Response(reply) : reply
      }
      default:
        throw Error('Unexpected endpoint')
    }
  }
  return {
    calls,
    run: (argv = args) => measure(argv, send, () => clock),
    advance: (ms: number) => {
      clock += ms
    },
  }
}

test('measures TTFT from request to first visible response across fragmented NDJSON and UTF-8', async () => {
  const bytes = new TextEncoder().encode(event({ response: 'é' }) + '\r\n')
  const split = bytes.indexOf(0xc3) + 1
  const chunks = [
    new TextEncoder().encode(event({ thinking: 'hidden' }) + '\n' + event({ response: ' \n' }) + '\n'),
    bytes.slice(0, split),
    bytes.slice(split),
    new TextEncoder().encode(last()),
  ]
  const stream = new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        const chunk = chunks.shift()
        if (!chunk) return controller.close()
        mock.advance(20)
        controller.enqueue(chunk)
      },
    },
    { highWaterMark: 0 },
  )
  const mock = fixture([new Response(stream)])
  const result = await mock.run([...args, '--url', 'http://localhost:12400/'])
  expect(result.digest).toBe(digest)
  expect(result.environment).toMatchObject({
    hardware: 'CPU only',
    quantization: 'Q4_K_M',
    ollama: '0.20.0',
  })
  expect(result.samples[0]).toMatchObject({
    ok: true,
    ttftMs: 160,
    elapsedMs: 180,
    evalCount: 100,
    evalDurationNs: 2e9,
    tokensPerSecond: 50,
    promptEvalCount: 14,
    loadDurationNs: 3e6,
  })
  expect(JSON.stringify(result)).not.toContain('hidden')
  for (const { url, init } of mock.calls) {
    expect(url.startsWith('http://127.0.0.1:12400/api/')).toBe(true)
    expect(init).toMatchObject({ credentials: 'omit', proxy: false, redirect: 'manual' })
    expect(new Headers(init.headers).has('authorization')).toBe(false)
  }
  const request = mock.calls.find((call) => call.url.endsWith('/generate'))!.init
  expect(JSON.parse(String(request.body))).toMatchObject({
    model,
    prompt: result.protocol.prompt,
    stream: true,
    think: false,
    options: result.protocol.options,
  })
})

test('excludes warmups and failed runs, records nearest-rank percentiles and per-run counts', async () => {
  const mock = fixture([
    visible + last({ eval_count: 200 }),
    'broken',
    ...[80, 20, 60, 40].map((eval_count) => visible + last({ eval_count })),
    new Response('ignored', { status: 503 }),
  ])
  const result = await mock.run([...args.slice(0, 5), '--samples', '5', '--warmups', '2'])
  expect(result.warmups).toHaveLength(2)
  expect(result.samples).toHaveLength(5)
  expect(result.summary).toEqual({
    sampleSize: 4,
    warmupErrors: 1,
    errors: 1,
    tokensPerSecond: { p50: 20, p95: 40 },
    ttftMs: { p50: 100, p95: 100 },
  })
})

test('incomplete streams and invalid metrics produce errors and no fabricated speed', async () => {
  const failures = [
    visible,
    last(),
    visible + last({ eval_duration: 0 }),
    visible + last({ eval_count: -1 }),
    visible + last({ eval_count: 1.1 }),
    visible + last({ eval_duration: '5' }),
    visible + event({ error: 'server response must remain private' }),
    visible + last() + '\n' + last(),
    visible + 'bad-json',
  ]
  const n = failures.length
  const result = await fixture(failures).run([...args.slice(0, -1), String(n)])
  expect(result.summary).toEqual({
    sampleSize: 0,
    errors: n,
    warmupErrors: 0,
    ttftMs: null,
    tokensPerSecond: null,
  })
  expect(JSON.stringify(result)).not.toContain('server response must remain private')
})

test('no requests without opt-in, valid counts, hardware and an explicit local model tag', async () => {
  const mock = fixture()
  for (const bad of [
    args.slice(1),
    args.slice(0, 3),
    [...args.slice(0, -1), '0'],
    [...args.slice(0, -1), '101'],
    ...[
      'untagged',
      'gpt-oss:120b-cloud',
      'qwen:cloud',
      'host/remote:1b',
      'https://example.org/model:latest',
    ].map((name) => args.map((arg) => (arg === model ? name : arg))),
  ])
    await expect(mock.run(bad)).rejects.toThrow()
  expect(mock.calls).toHaveLength(0)
})

test('rejects non-loopback origins, credentials, paths and query strings before any request', async () => {
  const mock = fixture()
  for (const url of [
    'https://ollama.com:443',
    'http://localhost.example.org:11434',
    'http://127.0.0.1:1@external.test',
    'http://localhost:11434#foo',
    'http://localhost:11434/?key=x',
    'http://localhost:11434/api',
    'http://127.0.0.1:65536',
    'http://127.1:80',
    'http://user:pass@localhost:11434',
  ])
    await expect(mock.run([...args, '--url', url])).rejects.toThrow()
  expect(mock.calls).toHaveLength(0)
})

test('fails closed for redirects, missing or enabled cloud status, unavailable tags and remote aliases', async () => {
  for (const [route, response] of [
    ['/api/status', Response.redirect('https://example.org')],
    ['/api/status', Response.json({ cloud: { disabled: false } })],
    ['/api/status', new Response('Unavailable', { status: 404 })],
    ['/api/tags', Response.json({ models: [] })],
    ['/api/tags', Response.json({ models: [{ ...tag, digest: 'missing' }] })],
    ['/api/show', Response.json({ details: {}, remote_host: 'https://example.org' })],
    ['/api/show', Response.json({ details: {}, remote_model: model })],
  ] as const) {
    const mock = fixture([], (path) => (path === route ? response : undefined))
    await expect(mock.run()).rejects.toThrow()
    expect(mock.calls.some((c) => c.url.endsWith('/generate'))).toBe(false)
  }
})

test('invalidates the entire run on identity drift or redirection during generation', async () => {
  for (const reply of [
    Response.redirect('https://example.org'),
    event({ model: 'other' }),
    event({ remote_model: model }),
    event({ remote_host: 'https://example.org' }),
  ])
    await expect(fixture([reply]).run()).rejects.toThrow()
  let checks = 0
  const mock = fixture([visible + last()], (path) => {
    if (path === '/api/tags' && ++checks === 3)
      return Response.json({ models: [{ ...tag, digest: 'cd'.repeat(32) }] })
  })
  await expect(mock.run()).rejects.toThrow('digest changed')
})
