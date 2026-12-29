// Manual rebuild: bun scripts/leaderboard.ts
// Review the license, measurement units and model identifiers before pinning a new release.
// https://huggingface.co/docs/hub/en/leaderboard-data-guide#pre-aggregated-multi-benchmark-dataset
import type { QualitySuite } from './bench-types'
import { readSnapshots } from './generate'
import { compile, sha } from './merge'

const repo = 'https://huggingface.co/datasets/OpenEvals/leaderboard-data'
const revision = 'd22dd54c048ab6753b37fcb594deca3013de4886'
const file = revision + '/leaderboard.json'
const fingerprint = '70789906bf57672bf5333bccea175153d65341bdba575af8776a43a4d342931e'
const date = '2026-03-16'

// Preserve the publisher's percentages independently. ArguAna has no observations
// and uses a different unit. The publisher's cross-task aggregate is not imported.
const tasks = [
  ['gsm8k', 'GSM8K', 'Accuracy', 'Grade-school math'],
  ['mmluPro', 'MMLU-Pro', 'Accuracy', 'Multidisciplinary reasoning'],
  ['gpqa', 'GPQA Diamond', 'Accuracy', 'Graduate science questions'],
  ['hle', "Humanity's Last Exam", 'Accuracy', 'Expert questions across disciplines'],
  ['olmOcr', 'olmOCR-bench', 'Accuracy', 'Document text extraction'],
  ['sweVerified', 'SWE-bench Verified', 'Resolved', 'Software issues'],
  ['swePro', 'SWE-bench Pro', 'Resolved', 'Software issues'],
  ['aime2026', 'AIME 2026', 'Accuracy', 'Competition math'],
  ['terminalBench', 'Terminal-Bench 2.0', 'Success Rate', 'Terminal tasks'],
  ['evasionBench', 'EvasionBench', 'Accuracy', 'Evasive answer detection'],
  ['hmmt2026', 'HMMT February 2026', 'Accuracy', 'Competition math'],
] as const

function object(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    throw Error('Invalid OpenEvals object')
  return value as Record<string, unknown>
}

export function leaderboard(
  input: unknown,
  models: ReadonlySet<string>,
  retrievedAt: string,
): QualitySuite {
  const { metadata, benchmarks, models: records } = object(input)
  const info = object(metadata)
  if (
    info.version !== '1.0.0' ||
    !Array.isArray(records) ||
    !records.length ||
    records.length !== info.totalModels
  )
    throw Error('Unexpected OpenEvals release or model count')
  const definitions = object(benchmarks)
  const ids = new Map<string, string>()
  const metrics = tasks.map(([key, name, measure, domain]) => {
    const task = object(definitions[key])
    if (task.id !== key || task.name !== name || task.metric !== measure || task.metricUnit !== '%')
      throw Error('Unexpected OpenEvals metric ' + key)
    const id = key.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())
    ids.set(key, id)
    return { id, name, description: domain + '. ' + measure + ' (%) as reported by OpenEvals.' }
  })

  const rows: QualitySuite['rows'] = []
  const seen = new Set<string>()
  for (const record of records) {
    const { name: subject, provider, type, benchmarks: samples } = object(record)
    if (
      typeof subject !== 'string' ||
      !/^[\w-][\w.-]*\/[\w-][\w.-]*$/.test(subject) ||
      subject.split('/')[0] !== provider ||
      type !== 'open' ||
      seen.has(subject)
    )
      throw Error('Invalid or duplicate OpenEvals model ' + subject)
    seen.add(subject)
    const scores: Record<string, number> = {}
    for (const [key, sample] of Object.entries(object(samples))) {
      const { score, confidence, date: sampleDate, source } = object(sample)
      const id = ids.get(key)
      if (
        !id ||
        confidence !== 'official' ||
        sampleDate !== date ||
        typeof source !== 'string' ||
        !source.endsWith(' API') ||
        typeof score !== 'number' ||
        !Number.isFinite(score) ||
        score < 0 ||
        score > 100
      )
        throw Error('Unreviewed OpenEvals observation ' + subject + ' ' + key)
      scores[id] = score
    }
    if (!Object.keys(scores).length) throw Error('No OpenEvals scores for ' + subject)
    const ref = 'hf/' + subject
    const linked = models.has(ref)
    rows.push({
      subject,
      refs: linked ? [ref] : [],
      ...(linked && {
        mapping: 'OpenEvals models[].name matches the complete case-sensitive Hub ID in ' + ref + '.',
      }),
      scores,
    })
  }
  rows.sort((a, b) => (a.subject < b.subject ? -1 : a.subject > b.subject ? 1 : 0))
  return {
    id: 'leaderboard',
    name: 'OpenEvals · Hub benchmarks (March 2026)',
    publisher: 'OpenEvals',
    url: repo + '/blob/' + file,
    license:
      'MIT per OpenEvals dataset card. Factual scores only. Underlying benchmarks and models have separate terms.',
    licenseUrl: repo + '/blob/' + revision + '/README.md',
    retrievedAt,
    protocol:
      'OpenEvals 1.0.0, observations dated ' +
      date +
      '. ' +
      'All published open model IDs with percentage results. Each value is the original models[].benchmarks[key].score, ' +
      'with camelCase keys rendered in kebab-case. Missing tests, non-percent metrics and the cross-task aggregate are omitted. ' +
      'The publisher labels these API results official. They may include self-reports, with differing prompts, tools and evaluation settings. ' +
      'Sample counts, checkpoint revisions and numerical precision are unspecified unless indicated in the model ID. ' +
      'These historical model results do not measure current deployments.',
    metrics,
    rows,
  }
}

export async function refreshLeaderboard(): Promise<QualitySuite> {
  const response = await fetch(repo + '/raw/' + file, {
    redirect: 'error',
    credentials: 'omit',
    signal: AbortSignal.timeout(30000),
  })
  if (!response.ok) throw Error('OpenEvals returned HTTP ' + response.status)
  const raw = await response.text()
  if (sha(raw) !== fingerprint)
    throw Error('Unexpected OpenEvals content. Review the upstream release.')
  const catalog = compile(await readSnapshots())
  return leaderboard(
    JSON.parse(raw),
    new Set(catalog.deployments.map((d) => d.model)),
    new Date().toISOString(),
  )
}

if (import.meta.main) {
  const suite = await refreshLeaderboard()
  await Bun.write('benchmarks/leaderboard.json', JSON.stringify(suite, null, 2) + '\n')
}
