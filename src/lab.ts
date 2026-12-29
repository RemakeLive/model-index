import checks from '../cpu/prompts.json'
export const prompts = checks

function check(ok: unknown, message = 'Invalid or incomplete session data.'): asserts ok {
  if (!ok) throw Error(message)
}

function object(value: unknown) {
  check(value && typeof value === 'object' && !Array.isArray(value))
  return value as Record<string, unknown>
}

function text(value: unknown, max = 300) {
  check(
    typeof value === 'string' && value.trim() && value.length <= max && !/\p{C}/u.test(value),
    'Enter valid single-line model, version and settings details.',
  )
  return value
}

function date(value: unknown) {
  const iso = text(value)
  check(
    Number.isFinite(Date.parse(iso)) && new Date(iso).toISOString() === iso,
    'Invalid session date.',
  )
  return iso
}

function number(value: unknown, integer = false, min = 0, max = Number.MAX_SAFE_INTEGER) {
  check(
    typeof value === 'number' &&
      Number.isFinite(value) &&
      value >= min &&
      value <= max &&
      (!integer || Number.isSafeInteger(value)),
    'Invalid measurement counter or timing.',
  )
  return value
}

function quality(data: Record<string, unknown>) {
  const { matches } = data
  check(Array.isArray(matches) && matches.length === prompts.length)
  const marks = matches.map((value) => {
    check(typeof value === 'boolean')
    return value
  })
  return {
    version: 1,
    kind: 'exact-match' as const,
    modelId: text(data.modelId),
    revision: text(data.revision),
    settings: text(data.settings),
    startedAt: date(data.startedAt),
    matches: marks,
    correct: marks.filter(Boolean).length,
    total: marks.length,
  }
}

export function grade(modelId: string, revision: string, settings: string, answers: string[]) {
  check(
    answers.length === prompts.length && prompts.every((_, i) => answers[i]?.trim()),
    'Provide an answer for each prompt before scoring.',
  )
  return quality({
    modelId,
    revision,
    settings,
    startedAt: new Date().toISOString(),
    matches: prompts.map((task, i) => answers[i].trim() === task.answer),
  })
}

// Keep the browser independent of the CLI and pin the protocol to its reviewed v1 values.
const protocolV1 = {
  prompt:
    'List the integers from 1 to 200 in ascending order, separated by commas. Output only the list.',
  options: { seed: 42, temperature: 0, num_ctx: 2048, num_predict: 128 },
  timeoutMs: 180_000,
  concurrency: 1,
  think: false,
  keepAlive: '5m',
  percentiles: 'nearest-rank',
}

function verify(actual: unknown, expected: unknown, label: string) {
  if (expected !== null && typeof expected === 'object') {
    const supplied = object(actual)
    for (const [key, value] of Object.entries(expected)) verify(supplied[key], value, label)
  } else check(actual === expected, label)
}

function trial(raw: unknown) {
  const s = object(raw)
  const elapsedMs = number(s.elapsedMs)
  if (s.ok === false) {
    check(typeof s.error === 'string' && s.error.length > 0)
    return { ok: false as const, elapsedMs, error: 'Generation failed' }
  }
  check(s.ok === true)
  const ttftMs = number(s.ttftMs, false, 0, elapsedMs)
  const evalCount = number(s.evalCount, true, 1)
  const evalDurationNs = number(s.evalDurationNs, true, 1)
  const tokensPerSecond = (evalCount * 1e9) / evalDurationNs
  check(tokensPerSecond === s.tokensPerSecond, 'Sample speed disagrees with the generation counters.')
  return { ok: true as const, elapsedMs, evalCount, evalDurationNs, tokensPerSecond, ttftMs }
}

function ranks(values: number[]) {
  if (!values.length) return null
  values.sort((a, b) => a - b)
  return {
    p50: values[Math.ceil(values.length / 2) - 1],
    p95: values[Math.ceil(values.length * 0.95) - 1],
  }
}

export function readSpeed(input: unknown) {
  const data = object(input)
  check(
    data.kind === 'local-ollama' && data.version === 1,
    'Choose a v1 JSON file from scripts/measure.ts.',
  )
  const modelId = text(data.modelId)
  const digest = text(data.digest)
  check(
    /^(?:[\w-]+\/)?[\w][\w.-]*:[\w][\w.-]*$/.test(modelId) &&
      !/cloud|remote/i.test(modelId) &&
      /^(?:sha256:)?[a-f0-9]{64}$/.test(digest),
    'Invalid local model tag or digest.',
  )
  const startedAt = date(data.startedAt)
  const finishedAt = date(data.finishedAt)
  check(finishedAt >= startedAt, 'Invalid measurement period.')
  const env = object(data.environment)
  const environment = {
    hardware: text(env.hardware),
    platform: text(env.platform),
    release: text(env.release),
    arch: text(env.arch),
    cpu: env.cpu === null ? null : text(env.cpu),
    logicalCpus: number(env.logicalCpus, true),
    memoryBytes: number(env.memoryBytes, true),
    sizeBytes: env.sizeBytes === null ? null : number(env.sizeBytes, true),
    quantization: env.quantization === null ? null : text(env.quantization),
    format: env.format === null ? null : text(env.format),
    ollama: text(env.ollama),
    bun: text(env.bun),
  }
  const spec = object(data.protocol)
  verify(spec, protocolV1, 'Unsupported speed measurement protocol.')
  const protocol = {
    ...protocolV1,
    samples: number(spec.samples, true, 1, 100),
    warmups: number(spec.warmups, true, 0, 10),
  }
  check(
    Array.isArray(data.samples) &&
      data.samples.length === protocol.samples &&
      Array.isArray(data.warmups) &&
      data.warmups.length === protocol.warmups,
    'Trial count mismatch.',
  )
  const samples = data.samples.map(trial)
  const warmups = data.warmups.map(trial)
  const valid = samples.filter((s) => s.ok)
  const summary = {
    sampleSize: valid.length,
    errors: samples.length - valid.length,
    warmupErrors: warmups.filter((s) => !s.ok).length,
    tokensPerSecond: ranks(valid.map((s) => s.tokensPerSecond)),
    ttftMs: ranks(valid.map((s) => s.ttftMs)),
  }
  verify(data.summary, summary, 'Reported summary disagrees with the individual samples.')
  return {
    version: 1,
    kind: 'local-ollama' as const,
    startedAt,
    finishedAt,
    modelId,
    digest,
    environment,
    protocol,
    warmups,
    samples,
    summary,
  }
}

export type Session = ReturnType<typeof grade> | ReturnType<typeof readSpeed>

export function readSession(input: unknown): Session {
  const data = object(input)
  if (data.kind === 'exact-match' && data.version === 1) return quality(data)
  return readSpeed(input)
}

export function sessionKey(s: Session) {
  return [s.kind, s.startedAt, s.kind === 'local-ollama' ? s.digest : 'v1'].join('/')
}
