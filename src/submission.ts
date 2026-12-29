export const fields = {
  taskScore: 'Benchmark result · %',
  tokensPerSecond: 'Output speed · tokens/s',
  ttftMs: 'First token · ms',
  context: 'Context · tokens',
  maxOutput: 'Max output · tokens',
  inputUsd: 'Input · USD / 1M tokens',
  outputUsd: 'Output · USD / 1M tokens',
  tools: 'Tool calling · yes/no',
  reasoning: 'Reasoning · yes/no',
  structuredOutput: 'Structured output · yes/no',
  freeTier: 'Free tier · yes/no',
}
export type Field = keyof typeof fields
export const isFlag = (field: Field) => fields[field].endsWith('yes/no')
export const categories = [
  'Benchmark report',
  'Provider documentation',
  'Independent study',
  'Public catalog',
] as const
export const maxRows = 100
export type Observation = {
  provider: string
  modelId: string
  revision: string
  value: string
  locator: string
}
export interface Submission {
  rightsUrl?: string
  source: string
  category: (typeof categories)[number]
  observed: string
  field: Field
  protocol: string
  evidence: string
  rows: Observation[]
}
function check(valid: unknown, message: string): asserts valid {
  if (!valid) throw new Error(message)
}
function record(input: unknown) {
  check(input && typeof input === 'object' && !Array.isArray(input), 'Expected an object.')
  return input as Record<string, unknown>
}
function clean(raw: unknown, name: string, max = 200, min = 1) {
  check(
    typeof raw === 'string' && raw.trim().length >= min && raw.length <= max && !/\p{C}/u.test(raw),
    'Check ' + name + ' (' + min + '–' + max + ' characters on one line).',
  )
  check(
    !/(?:bearer\s+|(?:sk-|ghp_|github_pat_|hf_)[\w-]{12,}|(?:api[-_]?key|access_token|password)\s*[:=])/i.test(
      raw,
    ),
    'Remove credentials before sending.',
  )
  return raw.trim()
}
function source(raw: unknown) {
  const input = clean(raw, 'source URL', 1200)
  const message = 'Use a public HTTPS link without a login, query string or access token.'
  let url: URL
  try {
    url = new URL(input)
  } catch {
    throw Error(message)
  }
  check(
    url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      !url.port &&
      !url.search &&
      !url.hash &&
      /\.[a-z]{2,}$/i.test(url.hostname) &&
      !/\.(?:localhost|local|internal|lan|home)$/i.test(url.hostname),
    message + ' Put section links in the evidence locator.',
  )
  return url.href
}
export function parseSubmission(raw: unknown): Submission {
  const input = record(raw)
  check(
    typeof input.field === 'string' && Object.hasOwn(fields, input.field),
    'Choose a supported metric.',
  )
  const field = input.field as Field
  const category = categories.find((c) => c === input.category)
  check(category, 'Choose the kind of source.')
  const observed = clean(input.observed, 'retrieval date', 10)
  check(
    /^\d{4}-\d{2}-\d{2}$/.test(observed) &&
      Number.isFinite(Date.parse(observed)) &&
      new Date(observed).toISOString().startsWith(observed) &&
      observed <= new Date().toISOString().slice(0, 10),
    'Enter a valid retrieval date up to today (UTC).',
  )
  check(
    Array.isArray(input.rows) && input.rows.length > 0 && input.rows.length <= maxRows,
    'Provide between 1 and ' + maxRows + ' observations.',
  )
  const seen = new Set<string>()
  const rows = input.rows.map((raw, index) => {
    const row = record(raw)
    const prefix = 'Row ' + (index + 1) + ' · '
    const provider = clean(row.provider, prefix + 'provider')
    const modelId = clean(row.modelId, prefix + 'model ID', 300)
    const revision = clean(row.revision, prefix + 'revision')
    const locator = clean(row.locator, prefix + 'table row or JSON path', 400, 2)
    let value = clean(row.value, prefix + 'result', 30).toLowerCase()
    if (isFlag(field)) check(['yes', 'no'].includes(value), prefix + 'use yes or no.')
    else {
      const n = Number(value)
      check(
        /^\d+(\.\d+)?$/.test(value) &&
          Number.isFinite(n) &&
          n <= Number.MAX_SAFE_INTEGER &&
          (field !== 'taskScore' || n <= 100) &&
          (!['context', 'maxOutput'].includes(field) || (Number.isSafeInteger(n) && n > 0)) &&
          (field !== 'tokensPerSecond' || n > 0),
        prefix + 'invalid ' + fields[field] + '.',
      )
      value = value
        .replace(/^0+(?=\d)/, '')
        .replace(/(\.\d*?)0+$/, '$1')
        .replace(/\.$/, '')
    }
    const key = JSON.stringify([provider, modelId, revision])
    check(
      !seen.has(key),
      prefix + 'duplicate model and revision. Submit conflicting sources separately.',
    )
    seen.add(key)
    return { provider, modelId, revision, value, locator }
  })
  return {
    source: source(input.source),
    ...(input.rightsUrl !== '' && input.rightsUrl != null
      ? { rightsUrl: source(input.rightsUrl) }
      : {}),
    category,
    observed,
    field,
    protocol: clean(input.protocol, 'method or plan', 500, 5),
    evidence: clean(
      typeof input.evidence === 'string' ? input.evidence.replace(/[\r\n]+/g, ' ') : '',
      'supporting evidence',
      1000,
      10,
    ),
    rows,
  }
}
export function parseTable(text: string) {
  return text
    .trim()
    .split(/\r?\n/)
    .map((line, i) => {
      const cols = line.split('\t')
      check(cols.length === 5, 'Row ' + (i + 1) + ' needs five tab-separated columns.')
      const [provider, modelId, revision, value, locator] = cols
      return { provider, modelId, revision, value, locator }
    })
}
