import { Database } from 'bun:sqlite'
import { createHash } from 'node:crypto'
import { parseSubmission } from '../src/submission'

export function inbox(path: string, initialize = true) {
  const db = new Database(path, { create: initialize, readwrite: true, strict: true })
  db.run('PRAGMA busy_timeout=3000')
  if (initialize)
    db.run(`CREATE TABLE IF NOT EXISTS submissions (
    id TEXT PRIMARY KEY, digest TEXT UNIQUE, created TEXT NOT NULL, payload TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending', reviewed TEXT, reason TEXT
  )`)
  const save = db.transaction((payload: string) => {
    const digest = createHash('sha256').update(payload).digest('hex')
    const id = crypto.randomUUID()
    db.query(
      'INSERT INTO submissions (id,digest,created,payload) VALUES (?,?,?,?) ON CONFLICT(digest) DO NOTHING',
    ).run(id, digest, new Date().toISOString(), payload)
    return db.query<{ id: string }, [string]>('SELECT id FROM submissions WHERE digest=?').get(digest)!
  })
  return {
    async receive(req: Request) {
      const reply = (status: number, body: object) =>
        Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
      if (req.method !== 'POST') return reply(405, { error: 'Only submissions are supported.' })
      if (
        req.headers.get('sec-fetch-site') === 'cross-site' ||
        req.headers.get('x-model-index') !== 'evidence-v1' ||
        req.headers.get('content-type')?.split(';')[0] !== 'application/json'
      )
        return reply(403, { error: 'Use the contribution form on this site.' })
      let raw: unknown
      try {
        const body = await req.text()
        if (body.length > 150000)
          return reply(413, { error: 'Split this submission into smaller batches.' })
        raw = JSON.parse(body)
      } catch {
        return reply(400, { error: 'Invalid JSON.' })
      }
      let payload
      try {
        const data = parseSubmission(raw)
        data.rows.sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1))
        payload = JSON.stringify(data)
      } catch (e) {
        return reply(422, { error: (e as Error).message })
      }
      try {
        return reply(202, save(payload))
      } catch {
        return reply(503, { error: 'The inbox is unavailable. Please try again.' })
      }
    },
    list(status = 'pending') {
      return db
        .query<
          {
            id: string
            created: string
            status: string
            payload: string
            reviewed: string | null
            reason: string | null
          },
          [string]
        >(
          'SELECT id,created,status,payload,reviewed,reason FROM submissions WHERE status=? ORDER BY created',
        )
        .all(status)
        .map((r) => ({ ...r, payload: JSON.parse(r.payload) }))
    },
    review(id: string, decision: string, reason: string) {
      if (!['candidate', 'rejected'].includes(decision) || !reason?.trim())
        throw Error('Specify candidate or rejected and give a review reason.')
      const result = db
        .query("UPDATE submissions SET reviewed=?,status=?,reason=? WHERE id=? AND status='pending'")
        .run(new Date().toISOString(), decision, reason, id)
      if (result.changes !== 1) throw Error('Unknown or already reviewed submission.')
    },
    close() {
      db.close()
    },
  }
}
