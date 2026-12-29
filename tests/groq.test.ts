import { expect, test } from 'bun:test'
import { groqSnapshot } from '../scripts/groq'

const at = '2026-01-01T00:00:00.000Z'
const header =
  '<table><thead><tr data-role="legend"><th>' +
  '<button class="happy bg-black dark:bg-white">Free Plan Limits</button>' +
  '<button class="hover:text-orange">Developer Plan Limits</button>' +
  '</th></tr><tr><th>MODEL ID</th><th><span>RPM</span></th><th>RPD</th>' +
  '<th>TPM</th><th>TPD</th><th>ASH</th><th>ASD</th></tr></thead></table>'
function row(...cells: string[]) {
  return '<tr>' + cells.map((cell) => '<td><div>' + cell + '</div></td>').join('') + '</tr>'
}
const voice = row('voice/v1', '10', '100', '-', '-', '1.8K', '7.2K')
const text = row('chat', '30', '1.2K', '8K', '2M', '-', '-')
const table = header + '<table><tbody>' + voice + text + '</tbody></table>'

test('reads selected free-plan facts and excludes examples and unknown token limits', () => {
  const snapshot = groqSnapshot(table + '<table><tbody>' + text + '</tbody></table>', at)
  expect(snapshot).toMatchObject({
    kind: 'provider',
    id: 'groq',
    url: 'https://console.groq.com/docs/rate-limits',
    retrievedAt: at,
  })
  expect(snapshot.rows).toStrictEqual([
    { provider: 'groq', modelId: 'chat', freeTier: true, rpm: 30, rpd: 1200, tpm: 8000, tpd: 2000000 },
    { provider: 'groq', modelId: 'voice/v1', freeTier: true, rpm: 10, rpd: 100 },
  ])
})

test('fails when the selected plan changes or becomes ambiguous', () => {
  for (const html of [
    table.replace('happy bg-black', '').replace('hover:text-orange', 'happy bg-black'),
    table.replace('happy bg-black', ''),
    table.replace('hover:text-orange', 'happy bg-black'),
    table.replace('Free Plan Limits', 'Trial'),
  ])
    expect(() => groqSnapshot(html, at)).toThrow('selection')
})

test('fails on missing, shifted, truncated or duplicated evidence', () => {
  for (const html of [
    table.replace('TPM', 'ITPM'),
    table.replace(text, '<tr><td>invalid</td></tr>'),
    table.replace(voice, text),
    table.replace(text + '</tbody></table>', ''),
    table.replace(voice + text, ''),
    table.replace('voice/v1', ' '),
  ])
    expect(() => groqSnapshot(html, at)).toThrow()
})

test('rejects non-integral, unsupported or malformed limits', () => {
  for (const invalid of ['0', '0.01', '1.2B', '1k?', '1,2', '', '9007199254740992']) {
    expect(() => groqSnapshot(table.replace('1.2K', invalid), at)).toThrow()
  }
})
