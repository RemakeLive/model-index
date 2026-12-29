import { test, expect } from 'bun:test'
import { inbox } from '../scripts/inbox'
import { parseSubmission, parseTable } from '../src/submission'
const row = {
  provider: 'demo',
  modelId: 'id/version',
  revision: 'unknown',
  value: '00.100',
  locator: 'table 3',
}
const sample: import('../src/submission').Submission = {
  source: 'https://example.org/report',
  protocol: 'test protocol',
  category: 'Independent study',
  field: 'taskScore',
  observed: '2024-01-01',
  evidence: 'Example fixture for the test.',
  rows: [row],
}
test('validate source, retrieval date, identity, secrets and evidence', () => {
  for (const bad of [
    { source: 'https://user:secret@example.org/file' },
    { source: 'http://example.org' },
    { source: 'https://example.org/?key=x' },
    { source: 'https://127.0.0.1' },
    { observed: '2999-01-01' },
    { observed: '2024-02-31' },
    { category: 'unchecked' },
    { protocol: 'abc' },
    { evidence: 'Authorization Bearer private' },
    { rows: [] },
    { rows: [row, row] },
    { rows: [{ ...row, locator: '' }] },
    { rows: [{ ...row, revision: '' }] },
    { field: 'constructor' },
    { field: 'quality' },
    { rows: Array(101).fill(row) },
  ])
    expect(() => parseSubmission({ ...sample, ...bad })).toThrow()
  expect(parseSubmission({ ...sample, status: 'approved' })).toEqual({
    ...sample,
    rows: [{ ...row, value: '0.1' }],
  })
})
test('field-specific constraints keep unknown and negative observations distinct', () => {
  const read = (field: string, value: string) =>
    parseSubmission({ ...sample, field, rows: [{ ...row, value }] }).rows[0].value
  for (const [f, v] of [
    ['taskScore', '101'],
    ['maxOutput', '0'],
    ['context', '1.2'],
    ['tokensPerSecond', '0'],
    ['inputUsd', '-1'],
    ['ttftMs', 'nan'],
    ['tools', 'unknown'],
  ])
    expect(() => read(f, v)).toThrow()
  expect(read('tools', 'no')).toBe('no')
  expect(read('inputUsd', '0.000')).toBe('0')
  expect(read('taskScore', '100')).toBe('100')
  expect(read('context', '1000')).toBe('1000')
  expect(parseTable('demo\tid/version\tunknown\t00.100\ttable 3\r\n')).toEqual([row])
  expect(() => parseTable('one\ttwo')).toThrow()
})
test('real SQLite inbox deduplicates retried batches and keeps conflicts without publishing', async () => {
  const db = inbox(':memory:')
  const headers = { 'Content-Type': 'application/json', 'X-Model-Index': 'evidence-v1' }
  const send = (data: unknown, h: Record<string, string> = headers) =>
    db.receive(
      new Request('https://example.org/api/contributions', {
        method: 'POST',
        headers: h,
        body: JSON.stringify(data),
      }),
    )
  try {
    expect((await db.receive(new Request('https://example.org/api/contributions'))).status).toBe(405)
    expect((await send(sample, {})).status).toBe(403)
    expect((await send(sample, { ...headers, 'sec-fetch-site': 'cross-site' })).status).toBe(403)
    expect((await send({})).status).toBe(422)
    expect((await send('x'.repeat(150001))).status).toBe(413)
    expect(db.list()).toEqual([])
    const other = { ...row, modelId: 'other' }
    const result = await send({ ...sample, rows: [row, other], status: 'candidate' })
    expect(result.status).toBe(202)
    const { id } = (await result.json()) as { id: string }
    expect(await (await send({ ...sample, rows: [other, row] })).json()).toEqual({ id })
    await send({ ...sample, rows: [other, { ...row, value: '3' }] })
    expect(db.list()).toHaveLength(2)
    expect(() => db.review(id, 'publish', 'test')).toThrow()
    db.review(id, 'candidate', 'checked source')
    expect(db.list('candidate')[0].id).toBe(id)
    expect(() => db.review(id, 'rejected', 'attempt to rewrite')).toThrow()
    db.review(db.list()[0].id, 'rejected', 'incorrect result')
    expect(db.list()).toHaveLength(0)
  } finally {
    db.close()
  }
})
test('a rights citation is optional, preserved and subject to the same public URL checks', () => {
  const rightsUrl = 'https://example.org/license'
  expect(parseSubmission({ ...sample, rightsUrl }).rightsUrl).toBe(rightsUrl)
  expect(parseSubmission({ ...sample, rightsUrl: '' })).toEqual(parseSubmission(sample))
  for (const invalid of [
    'http://example.org',
    'https://example.org/?key=private',
    'https://localhost/terms',
    'javascript:alert(1)',
  ])
    expect(() => parseSubmission({ ...sample, rightsUrl: invalid })).toThrow()
})
