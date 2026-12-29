// Offline parser for authorized input only. Excluded from the release source registry.
import type { Row, Snapshot } from './types'

export const url = 'https://console.groq.com/docs/rate-limits'
const fields: Snapshot['fields'] = {
  provider: 'Groq',
  modelId: 'Free Plan Limits / MODEL ID',
  freeTier: 'Listed in the selected Free Plan Limits table. Organization-specific limits may vary.',
  rpm: 'Free Plan Limits / RPM (requests per minute)',
  rpd: 'Free Plan Limits / RPD (requests per day)',
  tpm: 'Free Plan Limits / TPM (tokens per minute)',
  tpd: 'Free Plan Limits / TPD (tokens per day)',
}

// Groq renders a sticky legend and header separately from the actual rows.
// Only read the first pair of tables. Later tables show example HTTP headers.
function freePlanRows(html: string): string[][] {
  const plans: { label: string; selected: boolean }[] = []
  const headers: string[] = []
  const rows: string[][] = []
  let table = 0
  let closed = 0
  new HTMLRewriter()
    .on('table', {
      element(el) {
        if (++table <= 2)
          el.onEndTag(() => {
            closed++
          })
      },
    })
    .on('thead tr[data-role="legend"] button', {
      element(el) {
        if (table !== 1) return
        // The active button has no aria-pressed or data-state marker.
        const classes = el.getAttribute('class')?.split(/\s+/) ?? []
        plans.push({ label: '', selected: classes.includes('happy') && classes.includes('bg-black') })
      },
      text(chunk) {
        if (table === 1) plans.at(-1)!.label += chunk.text
      },
    })
    .on('thead tr:not([data-role="legend"]) th', {
      element() {
        if (table === 1) headers.push('')
      },
      text(chunk) {
        if (table === 1) headers[headers.length - 1] += chunk.text
      },
    })
    .on('tbody tr', {
      element() {
        if (table === 2) rows.push([])
      },
    })
    .on('tbody tr td', {
      element() {
        if (table === 2) rows.at(-1)!.push('')
      },
      text(chunk) {
        if (table !== 2) return
        const cells = rows.at(-1)!
        cells[cells.length - 1] += chunk.text
      },
    })
    .transform(html)

  if (
    plans.length !== 2 ||
    plans[0].label.trim() !== 'Free Plan Limits' ||
    !plans[0].selected ||
    plans[1].label.trim() !== 'Developer Plan Limits' ||
    plans[1].selected
  ) {
    throw Error('Cannot verify Groq Free Plan selection')
  }
  if (
    closed !== 2 ||
    !rows.length ||
    headers.map((h) => h.trim()).join('|') !== 'MODEL ID|RPM|RPD|TPM|TPD|ASH|ASD'
  ) {
    throw Error('Unexpected Groq rate limits layout')
  }
  return rows
}

function limit(cell: string): number | undefined {
  if (cell === '-') return undefined
  const match = /^(\d+(?:\.\d+)?)([KM]?)$/.exec(cell)
  if (!match) throw Error('Unexpected Groq rate limit: ' + cell)
  const value = Number(match[1] + (match[2] === 'K' ? 'e3' : match[2] === 'M' ? 'e6' : ''))
  if (!Number.isSafeInteger(value) || value <= 0) throw Error('Invalid Groq rate limit: ' + cell)
  return value
}

export function groqSnapshot(html: string, retrievedAt: string): Snapshot {
  const seen = new Set<string>()
  const rows = freePlanRows(html).map((cells) => {
    if (cells.length !== 7) throw Error('Unexpected Groq rate limit column count')
    const [modelId, ...limits] = cells.map((cell) => cell.trim())
    if (!/^[\w.-]+(?:\/[\w.-]+)?$/.test(modelId) || seen.has(modelId)) {
      throw Error('Invalid or duplicate Groq model ID: ' + modelId)
    }
    seen.add(modelId)
    const row: Row = { provider: 'groq', modelId, freeTier: true }
    // Validate ASH and ASD but omit them. The catalog has no audio-seconds fields.
    const values = limits.map(limit)
    if (values.every((value) => value === undefined)) throw Error('No limits for ' + modelId)
    for (const [i, key] of (['rpm', 'rpd', 'tpm', 'tpd'] as const).entries()) {
      if (values[i] !== undefined) row[key] = values[i]
    }
    return row
  })
  rows.sort((a, b) => (a.modelId < b.modelId ? -1 : a.modelId > b.modelId ? 1 : 0))
  return { id: 'groq', kind: 'provider', url, retrievedAt, fields, rows }
}
