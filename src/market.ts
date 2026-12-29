import type { Bench } from './bench'
import type { Item } from './catalog'

// The name is for visual grouping only. Never use a label to link scores.
export const series = [
  { name: 'OpenAI', code: 'O', color: '#57e6bb', ink: '#00634d' },
  { name: 'Anthropic', code: 'A', color: '#ff9a73', ink: '#994116' },
  { name: 'Google', code: 'G', color: '#75b2ff', ink: '#254cb3' },
  { name: 'DeepSeek', code: 'D', color: '#ffcf58', ink: '#825100' },
  { name: 'Other', code: '', color: '#abb8ca', ink: '#56627b' },
]
const publisherGroups = new Map([
  ['openai', 0],
  ['anthropic', 1],
  ['google', 2],
  ['deepseek', 3],
])
export function group(ref: string) {
  return publisherGroups.get(ref.split('/')[1]) ?? 4
}
export function taskScore(bench: Bench, ref: string, key: string) {
  const results = bench.results
    .get(ref)
    ?.filter((e) => e.suite.id === 'quality' && e.row.scores[key] != null)
  return results?.length === 1 ? results[0].row.scores[key] : undefined
}
export type Axis = 'market' | 'quality' | 'outputUsd' | 'ttftMs'
export function plotRows(items: Item[], bench: Bench, key: string, axis: Axis) {
  // Group identical points only for drawing. Each route remains keyboard-accessible.
  const cache = new Map<string, number | undefined>()
  const rows = []
  for (const item of items) {
    const { d } = item
    if (axis === 'market' && d.status === 'deprecated') continue
    if ((axis === 'market' || axis === 'quality') && !cache.has(d.model))
      cache.set(d.model, taskScore(bench, d.model, key))
    const score = cache.get(d.model)
    const x = axis === 'market' ? d.outputUsd : axis === 'quality' ? score : d[axis]
    const y = axis === 'market' ? score : d.tokensPerSecond
    if (x == null || y == null || (axis !== 'quality' && x <= 0) || (axis !== 'market' && y <= 0))
      continue
    rows.push({ item, x, y, band: group(d.model) })
  }
  return rows.sort((a, b) => a.x - b.x || a.y - b.y || a.item.d.id.localeCompare(b.item.d.id))
}

// One point for each new attainable score on an increasing price axis.
// Equal prices compete together. A tie at a higher price is never a new best.
export function bestByPrice<T extends { x: number; y: number }>(rows: readonly T[]) {
  const best: T[] = []
  for (const p of rows.toSorted((a, b) => a.x - b.x || b.y - a.y)) {
    if (!best.length || p.y > best[best.length - 1].y) best.push(p)
  }
  return best
}
