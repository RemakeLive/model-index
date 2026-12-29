import { arch, cpus, platform, release, totalmem } from 'node:os'
import { parseArgs } from 'node:util'

const usage =
  'bun scripts/measure.ts --run-local --model NAME:TAG --hardware DESCRIPTION [--samples 20] [--warmups 2] [--url http://127.0.0.1:11434]'
const prompt =
  'List the integers from 1 to 200 in ascending order, separated by commas. Output only the list.'
const options = { seed: 42, temperature: 0, num_ctx: 2048, num_predict: 128 }
const timeoutMs = 180_000

function count(value: string, min: number, max: number) {
  if (!/^(0|[1-9]\d*)$/.test(value) || +value < min || +value > max)
    throw Error('Expected an integer from ' + min + ' to ' + max)
  return +value
}

function config(args: string[]) {
  const { values } = parseArgs({
    args,
    options: {
      'run-local': { type: 'boolean' },
      model: { type: 'string' },
      hardware: { type: 'string' },
      url: { type: 'string', default: 'http://127.0.0.1:11434' },
      warmups: { type: 'string', default: '2' },
      samples: { type: 'string', default: '20' },
    },
  })
  if (!values['run-local']) throw Error('Explicit --run-local consent required. Usage: ' + usage)
  const { model, hardware, url } = values
  if (!model || !/^(?:[\w-]+\/)?[\w][\w.-]*:[\w][\w.-]*$/.test(model) || /cloud|remote/i.test(model))
    throw Error('Specify an installed local model with its exact tag using --model NAME:TAG')
  if (!hardware?.trim() || hardware.length > 300 || /[\p{C}]/u.test(hardware))
    throw Error('Describe the CPU or GPU used in --hardware (maximum 300 characters)')
  // Never resolve a user-provided hostname, even "localhost".
  const port = /^http:\/\/(?:127\.0\.0\.1|localhost):([1-9]\d{0,4})\/?$/.exec(url)?.[1]
  if (!port || +port > 65535) throw Error('Use http://127.0.0.1:PORT for local Ollama')
  return {
    model,
    hardware: hardware.trim(),
    origin: 'http://127.0.0.1:' + port,
    warmups: count(values.warmups, 0, 10),
    samples: count(values.samples, 1, 100),
  }
}

type Json = Record<string, unknown>
type Transport = (url: string, init: RequestInit & { proxy: false }) => Promise<Response>
class Unsafe extends Error {}

function object(value: unknown): Json {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw Error('Invalid Ollama response')
  return value as Json
}

function localOnly(data: Json) {
  if (data.remote_host || data.remote_model || data.remote || data.cloud === true)
    throw new Unsafe('Remote model metadata detected')
}

function integer(value: unknown, min = 0) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min ? value : null
}

async function readGeneration(response: Response, model: string, start: number, now: () => number) {
  if (!response.body) throw Error('Missing response stream')
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let pending = ''
  let size = 0
  let ttftMs: number | undefined
  let final: Json | undefined
  function accept(line: string) {
    if (!line.trim()) return
    if (final) throw Error('Data after terminal event')
    const event = object(JSON.parse(line))
    localOnly(event)
    if (event.error) throw Error('Ollama reported an error')
    if (event.model !== model) throw new Unsafe('Unexpected model in stream')
    if (typeof event.done !== 'boolean' || typeof event.response !== 'string')
      throw Error('Malformed generation event')
    if (ttftMs === undefined && /[^\s\p{Cf}\p{Cc}]/u.test(event.response)) ttftMs = now() - start
    if (event.done) final = event
  }

  const reader = response.body.getReader()
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.length
      if (size > 4_194_304) throw Error('Oversized response stream')
      pending += decoder.decode(value, { stream: true })
      const lines = pending.split('\n')
      pending = lines.pop()!
      for (const line of lines) accept(line)
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
  accept(pending + decoder.decode())
  if (!final) throw Error('Missing terminal event')
  if (ttftMs === undefined) throw Error('No visible content')
  const evalCount = integer(final.eval_count, 1)
  const evalDurationNs = integer(final.eval_duration, 1)
  if (!evalCount || !evalDurationNs) throw Error('Missing or invalid generation metrics')
  return {
    ok: true as const,
    ttftMs,
    evalCount,
    evalDurationNs,
    tokensPerSecond: (evalCount * 1e9) / evalDurationNs,
    elapsedMs: now() - start,
    promptEvalCount: integer(final.prompt_eval_count),
    promptEvalCachedCount: integer(final.prompt_eval_cached_count),
    promptEvalDurationNs: integer(final.prompt_eval_duration),
    loadDurationNs: integer(final.load_duration),
    doneReason: typeof final.done_reason === 'string' ? final.done_reason : null,
  }
}

function percentiles(values: number[]) {
  if (!values.length) return null
  values.sort((a, b) => a - b)
  const rank = (p: number) => values[Math.ceil(p * values.length) - 1]
  return { p50: rank(0.5), p95: rank(0.95) }
}

export async function measure(args: string[], send: Transport = fetch, now = () => performance.now()) {
  const { model, hardware, origin, warmups, samples } = config(args)
  const startedAt = new Date().toISOString()
  async function request(path: string, body?: Json) {
    const response = await send(origin + '/api/' + path, {
      method: body ? 'POST' : 'GET',
      ...(body && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
      redirect: 'manual',
      proxy: false,
      credentials: 'omit',
      signal: AbortSignal.timeout(body && path === 'generate' ? timeoutMs : 10_000),
    })
    if (response.redirected || (response.status >= 300 && response.status < 400))
      throw new Unsafe('Ollama redirects are forbidden')
    if (!response.ok) throw Error('Ollama ' + path + ' returned HTTP ' + response.status)
    return response
  }
  async function metadata(path: string, body?: Json) {
    return object(await (await request(path, body)).json())
  }
  async function installed() {
    const status = await metadata('status')
    if (object(status.cloud).disabled !== true)
      throw new Unsafe('Start Ollama with cloud disabled (OLLAMA_NO_CLOUD=1)')
    const { models } = await metadata('tags')
    const matches = Array.isArray(models) ? models.map(object).filter((m) => m.name === model) : []
    if (matches.length !== 1) throw new Unsafe('Expected exactly one installed model with this tag')
    const tag = matches[0]
    localOnly(tag)
    const digest = tag.digest
    if (typeof digest !== 'string' || !/^(?:sha256:)?[a-f0-9]{64}$/.test(digest) || tag.model !== model)
      throw new Unsafe('Unverified local model identity')
    return { digest, sizeBytes: integer(tag.size) }
  }

  const { digest, sizeBytes } = await installed()
  const info = await metadata('show', { model })
  localOnly(info)
  const details = object(info.details)
  const { version } = await metadata('version')
  if (typeof version !== 'string' || !version) throw Error('Missing Ollama version')
  const processors = cpus()
  const environment = {
    hardware,
    ollama: version,
    bun: Bun.version,
    platform: platform(),
    release: release(),
    arch: arch(),
    cpu: processors[0]?.model ?? null,
    logicalCpus: processors.length,
    memoryBytes: totalmem(),
    sizeBytes,
    quantization: details.quantization_level ?? null,
    format: details.format ?? null,
  }
  const protocol = {
    prompt,
    options,
    warmups,
    samples,
    concurrency: 1,
    timeoutMs,
    think: false,
    keepAlive: '5m',
    percentiles: 'nearest-rank',
  }
  async function attempt() {
    if ((await installed()).digest !== digest) throw new Unsafe('Model digest changed during run')
    const start = now()
    try {
      const response = await request('generate', {
        model,
        prompt,
        options,
        stream: true,
        think: protocol.think,
        keep_alive: protocol.keepAlive,
      })
      return await readGeneration(response, model, start, now)
    } catch (error) {
      if (error instanceof Unsafe) throw error
      const message =
        error instanceof SyntaxError
          ? 'Invalid NDJSON'
          : error instanceof Error
            ? error.message
            : 'Generation failed'
      return { ok: false as const, elapsedMs: now() - start, error: message }
    }
  }
  const runs = []
  for (let i = 0; i < warmups + samples; i++) runs.push(await attempt())
  if ((await installed()).digest !== digest) throw new Unsafe('Model digest changed during run')
  const measured = runs.slice(warmups)
  const valid = measured.filter((s) => s.ok)
  return {
    version: 1,
    kind: 'local-ollama',
    modelId: model,
    digest,
    startedAt,
    finishedAt: new Date().toISOString(),
    environment,
    protocol,
    warmups: runs.slice(0, warmups),
    samples: measured,
    summary: {
      sampleSize: valid.length,
      errors: measured.length - valid.length,
      warmupErrors: runs.slice(0, warmups).filter((s) => !s.ok).length,
      tokensPerSecond: percentiles(valid.map((s) => s.tokensPerSecond)),
      ttftMs: percentiles(valid.map((s) => s.ttftMs)),
    },
  }
}

if (import.meta.main) {
  const args = Bun.argv.slice(2)
  if (args.includes('--help')) console.log(usage)
  else {
    try {
      const result = await measure(args)
      console.log(JSON.stringify(result, null, 2))
      if (result.summary.errors || result.summary.warmupErrors) process.exitCode = 1
    } catch (error) {
      console.error(error instanceof Error ? error.message : 'Measurement failed')
      process.exitCode = 1
    }
  }
}
