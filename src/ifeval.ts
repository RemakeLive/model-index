import type pins from '../ifeval/pins.json'
import type cpus from '../cpu/pins.json'

export type Prompt = {
  key: number
  prompt: string
  instruction_id_list: string[]
  kwargs: Record<string, unknown>[]
}
type Timed = { key: number; startedAt: string; finishedAt: string }
export type Reply = Timed &
  (
    | {
        error?: undefined
        answer: string
        stop: 'limit' | 'eos' | 'word'
        inputTokens: number
        outputTokens: number
        strict: boolean
        flags: boolean[]
      }
    | { error: string }
  )
export type Run = {
  weights: typeof pins.reference
  backend: string
  build: string
  rows: Reply[]
  summary: ReturnType<typeof summarize>
}
export interface Pilot {
  version: number
  suite: string
  leaderboardComparable: boolean
  sources: typeof pins.sources
  runnerSha256: string
  serverHelperSha256: string
  engine: typeof cpus.engine
  packages: Record<string, string>
  protocol: {
    seed: number
    temperature: number
    outputTokens: number
    contextPerSlot: number
    threads: number
    slots: number
    gpuLayers: number
    cachePrompt: boolean
    ignoreEos: boolean
    template: string
    system: null
    langdetectSeed: number
    selection: string
    size: number
    maxUtf8Bytes: number
    minWordBound: number
    minSentenceBound: number
    forceKey: number
    exclude: number[]
  }
  items: Prompt[]
  runs: Run[]
  controls: { answer: string; strict: boolean; flags: boolean[] }[]
  machine: { cpu: string; python: string; memoryMax: string }
  startedAt: string
  finishedAt: string
}

export function summarize(rows: Reply[]) {
  const scored = rows.filter((r) => r.error === undefined)
  const flags = scored.flatMap((r) => r.flags)
  return {
    attempted: rows.length,
    errors: rows.length - scored.length,
    prompts: scored.length,
    promptPass: scored.filter((r) => r.strict).length,
    instructions: flags.length,
    instructionPass: flags.filter(Boolean).length,
    capHits: scored.filter((r) => r.stop === 'limit').length,
    empty: scored.filter((r) => !r.answer.trim()).length,
  }
}
export function outcome(row: Reply) {
  if (row.error !== undefined) return 'Error'
  return row.strict ? 'Pass' : 'Miss'
}
export function ratio(n: number, total: number) {
  return total ? ((n / total) * 100).toFixed(1) + '%' : '—'
}
export const modelLabel = (run: Run) => run.weights.repo.split('/')[1].replace('-Instruct-GGUF', '')

export function byInstruction(items: Prompt[], run: Run) {
  const counts = new Map<
    string,
    { rule: string; passed: number; total: number; capped: number; errors: number }
  >()
  for (const [i, item] of items.entries()) {
    const response = run.rows[i]
    item.instruction_id_list.forEach((rule, j) => {
      const c = counts.get(rule) ?? { rule, passed: 0, total: 0, capped: 0, errors: 0 }
      if (response.error !== undefined) c.errors++
      else {
        c.total++
        if (response.flags[j]) c.passed++
        if (response.stop === 'limit') c.capped++
      }
      counts.set(rule, c)
    })
  }
  return Array.from(counts.values()).sort(
    (a, b) => b.total - a.total || a.rule.localeCompare(b.rule, 'en'),
  )
}
