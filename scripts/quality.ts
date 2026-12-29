// Run manually with bun scripts/quality.ts. Review upstream data, terms, effort labels
// and every model mapping before changing a release or its fingerprint.
// Results permission: https://github.com/LiveBench/LiveBench/issues/558
// V2 run settings: https://livebench.ai/data/20261216/notes.json and the model
// labels in https://livebench.ai/static/js/main.0fbe8384.js (read, never executed).
import { rename, rm } from 'node:fs/promises'
import type { QualitySuite } from './bench-types'
import type { Catalog } from './types'

const v2 = {
  long_agentic: 'Long agentic tasks',
  reasoning: 'Reasoning',
  coding: 'Coding',
  browser: 'Browser use',
  data_analysis: 'Data analysis',
  research: 'Research',
  design: 'Design',
}
const v1 = {
  AMPS_Hard: 'AMPS Hard',
  code_completion: 'Code completion',
  code_generation: 'Code generation',
  connections: 'Connections',
  consecutive_events: 'Consecutive events',
  integrals_with_game: 'Integrals with game',
  javascript: 'Agentic coding in JavaScript',
  logic_with_navigation: 'Logic with navigation',
  math_comp: 'Competition math',
  olympiad: 'Olympiad',
  paraphrase: 'Paraphrase',
  plot_unscrambling: 'Plot unscrambling',
  python: 'Agentic coding in Python',
  simplify: 'Simplify',
  spatial: 'Spatial reasoning',
  story_generation: 'Story generation',
  summarize: 'Summarization',
  tablejoin: 'Table join',
  tablereformat: 'Table reformat',
  theory_of_mind: 'Theory of mind',
  typescript: 'Agentic coding in TypeScript',
  typos: 'Typos',
  zebra_puzzle: 'Zebra puzzle',
}

// Releases deliberately have distinct metric IDs. Even when column names match,
// the tests, scoring or task mix may have changed.
export const releases = [
  {
    date: '2026-12-16',
    columns: v2,
    url: 'https://livebench.ai/data/20261216/table.csv',
    sha256: '6fc9c1694b125e226d86ff091e5566a98d5db1a27958ab77c852741da5c25952',
  },
  {
    date: '2026-06-25',
    columns: v1,
    url: 'https://livebench.ai/v1/table_2026_06_25.csv',
    sha256: '09d810986777c92b75b40a58a1829e0318e34cb5693ecae970b3145852271ba7',
  },
  {
    date: '2026-01-08',
    columns: v1,
    url: 'https://livebench.ai/v1/table_2026_01_08.csv',
    sha256: 'bcb52d78b463adeccdd06899452a0bf68ffa84906bd37f68fdc0659d9f241241',
  },
] as const
type Release = (typeof releases)[number]

// Explicit allowlist. No prefix search, fallback to the newest model, or
// inference that variants with similar names or different dates are identical.
const reviewed = new Map<string, string[]>()
function link(ref: string, subjects: string) {
  for (const subject of subjects.split(' ')) {
    const refs = reviewed.get(subject) ?? []
    refs.push(ref)
    reviewed.set(subject, refs)
  }
}
function exact(publisher: string, subjects: string) {
  for (const subject of subjects.split(' ')) link('models.dev/' + publisher + '/' + subject, subject)
}
exact(
  'alibaba',
  'qwen3-235b-a22b-instruct-2507 qwen3-235b-a22b-thinking-2507 qwen3-next-80b-a3b-instruct qwen3-next-80b-a3b-thinking',
)
exact(
  'alibaba',
  'qwen3.6-27b qwen3.6-plus qwen3.6-flash qwen3.7-max qwen3.8-max qwen3.8-27b qwen3.8-flash-next qwen4-35b-a3b qwen4-max',
)
exact('amazon', 'ergo-1.0')
exact('abacusai', 'smaug-flash')
exact(
  'deepseek',
  'deepseek-v4-flash-0731 deepseek-v4-flash-vision-exp deepseek-v4-pro-0813 deepseek-v4.1-flash-1017 deepseek-v4.1-flash-1214',
)
exact('google', 'gemma-4-31b-it gemini-4-carbon gemini-4-hydrogen gemini-4-neon gemini-helium')
exact('meta', 'muse-ember-1.1 muse-glimmer-1.5 muse-spark-1.3 muse-wonder-1.0')
exact('mistral', 'devstral-2512 mistral-5-flash mistral-5-nano')
exact('moonshotai', 'kimi-k2-instruct kimi-k2-thinking kimi-k2.7-code kimi-k3 kimi-k3.1-pro')
exact(
  'openai',
  'gpt-5.1-codex gpt-5.1-codex-mini gpt-5.2-codex gpt-oss-120b gpt-6-luna gpt-6.1-terra gpt-6.2-sol gpt-6.3-astra',
)
exact('thinkingmachines', 'inkling-2-mini inkling-2-small')
exact('xai', 'grok-4.3 grok-4.5 grok-4.6 grok-4.7 grok-build-0.1')
exact('xiaomi', 'mimo-v2-pro mimo-v2.6-pro')
exact(
  'zhipuai',
  'glm-4.6 glm-4.6v glm-4.7 glm-5 glm-5v-turbo glm-5.1 glm-5.2 glm-5.3 glm-5.3-flash glm-5.4',
)

// Publisher-specific punctuation, release spellings or explicit run settings.
// A dated subject without a corresponding dated reference stays unlinked.
link('models.dev/arcee-ai/trinity-large-preview', 'arcee-trinity-large-preview')
link(
  'models.dev/anthropic/claude-opus-4-1-20250805',
  'claude-4-1-opus-20250805-base claude-4-1-opus-20250805-thinking-32k',
)
link(
  'models.dev/anthropic/claude-haiku-4-5-20251001',
  'claude-haiku-4-5-20251001 claude-haiku-4-5-20251001-thinking-64k',
)
link(
  'models.dev/anthropic/claude-sonnet-4-5-20250929',
  'claude-sonnet-4-5-20250929 claude-sonnet-4-5-20250929-thinking-64k',
)
link(
  'models.dev/anthropic/claude-opus-4-5-20251101',
  'claude-opus-4-5-20251101-high-effort claude-opus-4-5-20251101-medium-effort claude-opus-4-5-20251101-low-effort',
)
link(
  'models.dev/anthropic/claude-opus-4-5-20251101',
  'claude-opus-4-5-20251101-thinking-64k-high-effort claude-opus-4-5-20251101-thinking-64k-medium-effort claude-opus-4-5-20251101-thinking-64k-low-effort',
)
link('models.dev/anthropic/claude-opus-4-6', 'claude-opus-4-6-thinking-auto-high-effort')
link(
  'models.dev/anthropic/claude-sonnet-4-6',
  'claude-sonnet-4-6-thinking-auto-high-effort claude-sonnet-4-6-thinking-auto-medium-effort claude-sonnet-4-6-thinking-auto-low-effort',
)
link(
  'models.dev/anthropic/claude-opus-4-7',
  'claude-opus-4-7-xhigh-effort claude-opus-4-7-high-effort claude-opus-4-7-medium-effort claude-opus-4-7-low-effort',
)
link(
  'models.dev/anthropic/claude-opus-4-8',
  'claude-opus-4-8-max-effort claude-opus-4-8-xhigh-effort claude-opus-4-8-high-effort claude-opus-4-8-medium-effort claude-opus-4-8-low-effort',
)
link('models.dev/anthropic/claude-opus-5', 'claude-opus-5-max-effort')
link('models.dev/anthropic/claude-sonnet-5', 'claude-sonnet-5-xhigh-effort')
link('models.dev/anthropic/claude-fable-5', 'claude-fable-5-max-effort')
link('models.dev/anthropic/claude-fable-5-1', 'claude-fable-5-1-max-effort')
link('models.dev/anthropic/claude-fable-5-2', 'claude-fable-5.2')
for (const name of ['opus', 'sonnet', 'haiku']) {
  const id = 'claude-' + name + '-5-5'
  link('models.dev/anthropic/' + id, id + '-max-effort ' + id + '-xhigh-effort claude-' + name + '-5.5')
}
// LiveBench explicitly reports fallback to earlier models on Opus/Sonnet 5.6.
// Retain those measured configurations without linking to a standalone model.
link('models.dev/deepseek/deepseek-v3.2', 'deepseek-v3.2 deepseek-v3.2-thinking')
link('models.dev/deepseek/deepseek-v3.2-exp', 'deepseek-v3.2-exp deepseek-v3.2-exp-thinking')
link('models.dev/deepseek/deepseek-v4.1-flash', 'deepseek-v4.1-flash-max')
link('models.dev/google/gemini-2.5-flash-lite', 'gemini-2.5-flash-lite-highthinking')
link(
  'models.dev/google/gemini-3-flash-preview',
  'gemini-3-flash-preview-high gemini-3-flash-preview-minimal',
)
for (const id of [
  'gemini-3.1-pro-preview',
  'gemini-3.1-flash-lite-preview',
  'gemini-3.5-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.6-flash',
  'gemini-3.7-flash',
  'gemini-3.8-flash',
]) {
  link('models.dev/google/' + id, id + '-high')
}
for (const id of ['muse-spark-1.1', 'muse-spark-1.2', 'muse-spark-1.3'])
  link('models.dev/meta/' + id, id + '-xhigh')
link('models.dev/meta/muse-wonder-1.0', 'muse-wonder-1.0-max')
for (const id of ['MiniMax-M2.5', 'MiniMax-M2.7', 'MiniMax-M3', 'MiniMax-M3.1-Flash', 'MiniMax-M4']) {
  link('models.dev/minimax/' + id, id.toLowerCase())
}
link('models.dev/mistral/mistral-large-4', 'mistral-large-4-high')
link('models.dev/moonshotai/kimi-k2.5', 'kimi-k2.5-thinking')
link('models.dev/moonshotai/kimi-k2.6', 'kimi-k2.6-thinking')
link('models.dev/openai/gpt-5-mini', 'gpt-5-mini gpt-5-mini-low gpt-5-mini-high gpt-5-mini-minimal')
link('models.dev/openai/gpt-5-nano', 'gpt-5-nano gpt-5-nano-high gpt-5-nano-low')
link('models.dev/openai/gpt-5.1-codex-max', 'gpt-5.1-codex-max gpt-5.1-codex-max-high')
link('models.dev/openai/gpt-5.3-codex', 'gpt-5.3-codex-high gpt-5.3-codex-xhigh')
link('models.dev/openai/gpt-5.4', 'gpt-5.4-high gpt-5.4-xhigh')
link(
  'models.dev/openai/gpt-5.4-mini',
  'gpt-5.4-mini gpt-5.4-mini-low gpt-5.4-mini-medium gpt-5.4-mini-high gpt-5.4-mini-xhigh',
)
link(
  'models.dev/openai/gpt-5.4-nano',
  'gpt-5.4-nano gpt-5.4-nano-low gpt-5.4-nano-medium gpt-5.4-nano-high gpt-5.4-nano-xhigh',
)
link('models.dev/openai/gpt-5.5', 'gpt-5.5-medium gpt-5.5-high gpt-5.5-xhigh')
for (const id of [
  'gpt-5.6-sol',
  'gpt-5.6-luna',
  'gpt-5.6-terra',
  'gpt-6-astra',
  'gpt-6-sol',
  'gpt-6-luna',
  'gpt-6.1-sol',
]) {
  link('models.dev/openai/' + id, id + '-max')
}
link('models.dev/openai/gpt-6.1-sol', 'gpt-6.1-sol-xhigh')
link('models.dev/thinkingmachines/inkling', 'inkling-xhigh')
link('models.dev/xai/grok-4.7', 'grok-4.7-xhigh')
link('models.dev/xai/grok-4.1-fast-reasoning', 'grok-4-1-fast-reasoning')
link('models.dev/alibaba/qwen3-32b', 'qwen3-32b-thinking')
link('models.dev/alibaba/qwen3-30b-a3b', 'qwen3-30b-a3b-thinking')

function runLabel(id: string) {
  if (id === 'claude-opus-5.6' || id === 'claude-sonnet-5.6') return 'max, refusal fallback'
  if (['mistral-large-4-0', 'gemini-4-carbon', 'mimo-v2.6-pro'].includes(id)) return 'high'
  if (
    [
      'claude-fable-5.2',
      'gemini-4-hydrogen',
      'gemini-4-neon',
      'gemini-helium',
      'grok-4.7',
      'inkling-2-mini',
      'inkling-2-small',
      'muse-glimmer-1.5',
      'qwen4-max',
    ].includes(id)
  )
    return 'xhigh'
  if (
    [
      'claude-haiku-5.5',
      'claude-opus-5.5',
      'claude-sonnet-5.5',
      'deepseek-v4.1-flash-1017',
      'deepseek-v4.1-flash-1214',
      'ergo-1.0',
      'glm-5.3-flash',
      'glm-5.4',
      'gpt-6-luna',
      'gpt-6.1-terra',
      'gpt-6.2-sol',
      'gpt-6.3-astra',
      'kimi-k3.1-pro',
      'minimax-m3.1-flash',
      'minimax-m4',
      'mistral-5-flash',
      'mistral-5-nano',
      'muse-ember-1.1',
      'muse-spark-1.3',
      'muse-wonder-1.0',
      'nemotron-super-vl-3.5-nvfp4',
      'nemotron-super-vl-3.5',
      'qwen4-35b-a3b',
    ].includes(id)
  )
    return 'max'
  return undefined
}

function metrics(release: Release) {
  return Object.entries(release.columns).map(([column, title]) => ({
    id: 'lb-' + release.date + '-' + column.toLowerCase().replaceAll('_', '-'),
    name: title + ' · ' + release.date,
    description:
      'LiveBench ' +
      (release.columns === v2 ? '2.0 suite' : '1.0 task') +
      ' score from ' +
      release.date +
      ', column ' +
      column +
      '. Compare only within this release and metric.',
  }))
}

// The pinned tables contain unquoted ASCII identifiers and decimal cells only.
// Reject any schema or quoting change so a shifted field cannot become a score.
export function parseScores(release: Release, csv: string): QualitySuite['rows'] {
  const [heading, ...lines] = csv.trimEnd().split(/\r?\n/)
  if (!lines.length || heading !== ['model', ...Object.keys(release.columns)].join(',')) {
    throw Error('Unexpected LiveBench columns or empty table')
  }
  const rows: QualitySuite['rows'] = []
  const fields = metrics(release)
  const seen = new Set<string>()
  for (const line of lines) {
    const [id, ...values] = line.split(',')
    if (!/^[a-z0-9][a-z0-9.-]*$/.test(id) || seen.has(id))
      throw Error('Invalid or duplicate LiveBench ID: ' + id)
    seen.add(id)
    // One upstream line has 20 scores for 23 columns. Missing positions are
    // unknowable, so skip the entire observation rather than misattribute scores.
    if (release.date === '2026-01-08' && id === 'nemotron-3-super-120b-a12b' && values.length === 20)
      continue
    if (values.length !== fields.length) throw Error('Unexpected score count for ' + id)
    const scores: Record<string, number> = {}
    values.forEach((cell, i) => {
      if (cell === '' || cell === 'n/a') return
      if (!/^\d+(?:\.\d{1,3})?$/.test(cell) || Number(cell) > 100)
        throw Error('Invalid LiveBench score for ' + id)
      scores[fields[i].id] = Number(cell)
    })
    if (!Object.keys(scores).length) throw Error('No LiveBench observations for ' + id)
    const refs = reviewed.get(id) ?? []
    const effort = release.columns === v2 ? runLabel(id) : undefined
    rows.push({
      subject: id + ' [' + release.date + (effort ? ', ' + effort : '') + ']',
      refs,
      ...(refs.length
        ? {
            mapping:
              'Reviewed LiveBench model ID ' +
              id +
              ' against publisher, model and version in ' +
              refs.join(', ') +
              '. Run settings belong to this evaluation only.',
          }
        : {}),
      url: release.url,
      scores,
    })
  }
  if (!rows.length) throw Error('No complete LiveBench observations')
  return rows
}

async function fetchRelease(release: Release) {
  const response = await fetch(release.url, {
    credentials: 'omit',
    redirect: 'error',
    signal: AbortSignal.timeout(30000),
  })
  if (!response.ok) throw Error('LiveBench returned HTTP ' + response.status)
  const csv = await response.text()
  if (new Bun.CryptoHasher('sha256').update(csv).digest('hex') !== release.sha256) {
    throw Error('Review changed LiveBench data before refreshing ' + release.date)
  }
  return parseScores(release, csv)
}

export async function refreshQuality(catalog: Catalog): Promise<QualitySuite> {
  const rows = (await Promise.all(releases.map(fetchRelease))).flat()
  const refs = new Set(catalog.deployments.map((d) => d.model))
  for (const row of rows) {
    for (const ref of row.refs)
      if (!refs.has(ref)) throw Error('Review missing catalog reference ' + ref)
  }
  return {
    id: 'quality',
    name: 'LiveBench · 2026 releases',
    publisher: 'LiveBench',
    url: 'https://livebench.ai/',
    license:
      'LiveBench results, CC BY 4.0. Extracted CSV scores, renamed columns, added release labels and reviewed references. No task content.',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    retrievedAt: new Date().toISOString(),
    protocol: [
      'Compare only the same dated metric. These are model evaluations, not provider measurements.',
      'LiveBench 2.0 (2026-12-16) reports single-run suite means on a 0–100 scale to one decimal.',
      'Unmeasurable tasks after retry and unsupported browser tasks score zero. Claude Fable 5.2 uses xhigh.',
      'Claude Opus and Sonnet 5.6 used earlier-model fallbacks for some steps and remain unlinked.',
      'LiveBench 1.0 (2026-06-25 and 2026-01-08) reports individual task scores to up to three decimals.',
      'The January nemotron-3-super-120b-a12b row is excluded because its 20 values cannot be aligned to 23 columns.',
      'The brackets identify the release and, for 2.0, effort. Each linked file gives the original model key.',
      'Blank or n/a cells are omitted. No overall score, rescaling, imputation or cross-release averaging.',
    ].join(' '),
    metrics: releases.flatMap(metrics),
    rows,
  }
}

if (import.meta.main) {
  const suite = await refreshQuality(await Bun.file('public/api/v1/index.json').json())
  const destination = 'benchmarks/quality.json'
  const temp = destination + '.' + process.pid + '.tmp'
  try {
    await Bun.write(temp, JSON.stringify(suite, null, 2) + '\n')
    await rename(temp, destination)
  } finally {
    await rm(temp, { force: true })
  }
  console.log('LiveBench evaluations:', suite.rows.length)
}
