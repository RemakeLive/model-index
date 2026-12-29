import { test, expect } from 'bun:test'
import {
  chmodSync,
  existsSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const server = resolve(import.meta.dir, '../scripts/serve.ts')

function sandbox() {
  const base = mkdtempSync(join(tmpdir(), 'model-index-test-'))
  const cwd = join(base, 'app')
  const db = join(base, 'private', 'test.sqlite')
  const build = join(cwd, 'dist')
  mkdirSync(join(base, 'private'), { mode: 0o700 })
  mkdirSync(build, { recursive: true })
  const options = (path = db) => ({
    cwd,
    env: { ...process.env, MODEL_INDEX_INBOX: path, HOST: '127.0.0.1', PORT: '0' },
  })
  return {
    base,
    cwd,
    db,
    build,
    options,
    cli: (path: string, ...args: string[]) =>
      Bun.spawnSync([process.execPath, server, ...args], options(path)),
    clean: () => rmSync(base, { recursive: true, force: true }),
  }
}

test('the CLI never creates a missing database or uses a public or linked path', () => {
  const { base, cwd, db, build, cli, clean } = sandbox()
  try {
    expect(cli(db, 'list').exitCode).not.toBe(0)
    expect(existsSync(db)).toBeFalse()
    expect(cli(db).stderr.toString()).toContain('Run bun run build')
    const link = join(base, 'private', 'alias.sqlite')
    const unsafe = join(base, 'private', 'public.sqlite')
    writeFileSync(unsafe, '')
    chmodSync(unsafe, 0o644)
    symlinkSync(db, link)
    const shared = join(base, 'shared')
    mkdirSync(shared)
    chmodSync(shared, 0o755)
    for (const path of [
      link,
      unsafe,
      join(shared, 'test.db'),
      'relative.db',
      join(cwd, 'test.db'),
      join(build, 'test.db'),
    ]) {
      const result = cli(path, 'list')
      expect(result.exitCode).not.toBe(0)
      expect(result.stderr.toString()).toMatch(/owner-only|outside|absolute/)
    }
    expect(existsSync(db)).toBeFalse()
  } finally {
    clean()
  }
})

test('Bun serves a fixture build with a write-only inbox and a separate review CLI', async () => {
  const { base, db, build, cli, clean, options } = sandbox()
  const files = [
    'index.html',
    'api/v1/index.json',
    'assets/app.js',
    'docs/index.html',
    'docs/assets/chunks/theme.js',
    'docs/assets/chunks/@localSearchIndexroot.abcde.js',
    'docs/assets/chunks/@localSearchPreviewroot.ab_c-d.js',
    'docs/assets/search/a7/a78082e176bc9e141e30.json',
    'docs/images/overview.png',
    'assets/Figtree.woff2',
    'Figtree-OFL.txt',
    'Inter-LICENSE.txt',
    'downloads/release.zip',
    'downloads/review.patch',
  ]
  for (const dir of [
    'assets',
    'api/v1',
    'docs/images',
    'docs/assets/chunks',
    'docs/assets/search/a7',
    'downloads',
  ]) {
    mkdirSync(join(build, dir), { recursive: true })
  }
  const privateFiles = [
    'server.ts',
    '.env',
    'assets/demo.sqlite',
    'assets/app.js.map',
    'assets/.hidden/a.js',
    'inbox.json',
    'docs/assets/chunks/@private.js',
    'docs/assets/search/a7/a7.json',
    'docs/assets/search/a7/private.json',
    'docs/assets/search/a7/cc8082e176bc9e141e30.json',
  ]
  mkdirSync(join(build, 'assets/.hidden'))
  for (const file of [...files, ...privateFiles]) writeFileSync(join(build, file), 'sample')
  const secret = join(base, 'outside.js')
  writeFileSync(secret, 'private fixture')
  symlinkSync(secret, join(build, 'assets/alias.js'))
  linkSync(secret, join(build, 'assets/backup.js'))
  const proc = Bun.spawn([process.execPath, server], { ...options(), stdout: 'pipe', stderr: 'pipe' })
  try {
    const first = await proc.stdout.getReader().read()
    if (first.done) throw Error(await new Response(proc.stderr).text())
    const url = new TextDecoder().decode(first.value).trim().split(' ').at(-1)!
    expect(url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/$/)
    const request = (file: string, init?: RequestInit) => fetch(new URL(file, url), init)
    for (const file of [...files, '', 'docs/']) {
      const response = await request(file)
      expect(response.status).toEqual(200)
      expect(await response.text()).toBe('sample')
    }
    for (const file of [...privateFiles, 'assets/alias.js', 'assets/backup.js', 'missing.js'])
      expect((await request(file)).status).toBe(404)
    for (const [accept, encoding] of [
      ['gzip', 'gzip'],
      ['br, gzip;q=0', null],
      ['identity', null],
    ] as const) {
      const response = await request('api/v1/index.json', { headers: { 'Accept-Encoding': accept } })
      expect(response.headers.get('vary')).toBe('Accept-Encoding')
      expect(response.headers.get('content-encoding')).toBe(encoding)
      expect(await response.text()).toBe('sample')
    }
    const info = await request('api/contributions/info')
    expect(info.headers.get('cache-control')).toBe('no-store')
    expect(await info.json()).toEqual({ enabled: true })
    expect((await request('api/contributions/info', { method: 'POST' })).status).toBe(405)
    expect((await request('api/contributions')).status).toBe(405)
    expect((await request('api/contributions', { method: 'POST' })).status).toBe(403)
    const receipt = await request('api/contributions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Model-Index': 'evidence-v1' },
      body: JSON.stringify({
        source: 'https://example.org/paper',
        category: 'Independent study',
        observed: '2024-01-01',
        field: 'taskScore',
        protocol: 'Fixture protocol',
        evidence: 'Illustrative test fixture.',
        rows: [
          { provider: 'fixture', modelId: 'demo', revision: 'v1', value: '0', locator: 'table 1' },
        ],
      }),
    })
    expect(receipt.status).toBe(202)
    const { id } = (await receipt.json()) as { id: string }
    expect(statSync(db).mode & 0o077).toBe(0)
    expect(cli(db, 'list', 'unknown').exitCode).not.toBe(0)
    expect(JSON.parse(cli(db, 'list').stdout.toString())[0].id).toBe(id)
    expect(cli(db, 'review', id, 'candidate', 'test reason').exitCode).toBe(0)
    expect(JSON.parse(cli(db, 'list', 'candidate').stdout.toString())[0].id).toBe(id)
    expect(await (await request('api/contributions/info')).json()).toEqual({ enabled: true })
  } finally {
    proc.kill()
    await proc.exited
    clean()
  }
})
