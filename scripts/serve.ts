import { existsSync, lstatSync, readFileSync, realpathSync } from 'node:fs'
import { basename, dirname, isAbsolute, join, resolve, sep } from 'node:path'
import { inbox } from './inbox'

function databasePath(path: string | undefined, root?: string) {
  if (path === ':memory:') return path
  if (!path || !isAbsolute(path))
    throw Error(
      'Set MODEL_INDEX_INBOX to an absolute SQLite path in a private directory outside the checkout.',
    )
  const parent = realpathSync(dirname(path))
  const file = join(parent, basename(path))
  for (const dir of [realpathSync('.'), resolve(import.meta.dir, '..'), root]) {
    if (dir && (file === dir || file.startsWith(dir + sep)))
      throw Error('Keep the inbox outside the checkout and the static build.')
  }
  const folder = lstatSync(parent)
  const current = lstatSync(file, { throwIfNoEntry: false })
  if (!folder.isDirectory() || (folder.mode & 0o077) !== 0)
    throw Error('Use an owner-only inbox directory (mode 0700).')
  if (current && (!current.isFile() || current.nlink !== 1 || (current.mode & 0o077) !== 0))
    throw Error('Use an owner-only database file without links (mode 0600).')
  return file
}

// Only serve build outputs and deliberate downloads. Do not follow links to other files.
function publicFile(root: string, name: string) {
  if (
    name !== 'index.html' &&
    !/^(?:favicon\.ico|[\w.-]*(?:LICENSE|NOTICE|OFL)[\w.-]*\.txt|licenses\/[\w.-]+\.txt)$/.test(name) &&
    !/^api\/v1\/[\w.-]+\.json$/.test(name) &&
    !/^downloads\/[\w.-]+\.(?:zip|txt|patch)$/.test(name) &&
    !/^docs\/(?:[\w.-]+\.html|hashmap\.json)$/.test(name) &&
    // VizePress lazy-loads both indexes and content-addressed search previews.
    !/^docs\/assets\/chunks\/@localSearch(?:Index|Preview)root\.[\w-]+\.js$/.test(name) &&
    !/^docs\/assets\/search\/([0-9a-f]{2})\/\1[0-9a-f]{18}\.json$/.test(name) &&
    !/^(?:assets|docs\/(?:assets|images))\/[\w./-]+\.(?:js|css|woff2?|png|webp|svg|jpg|avif|ico)$/.test(
      name,
    )
  )
    return
  if (name.split('/').some((part) => part.startsWith('.'))) return
  const file = join(root, name)
  const stat = lstatSync(file, { throwIfNoEntry: false })
  if (stat?.isFile() && stat.nlink === 1 && realpathSync(file) === file) return file
}

// The reviewed JSON stays byte-identical on disk and after transfer decoding.
const compressed = new Map<string, { stamp: number; bytes: Uint8Array<ArrayBuffer> }>()
function encoded(file: string) {
  const stamp = lstatSync(file).mtimeMs
  const cached = compressed.get(file)
  if (cached?.stamp === stamp) return cached.bytes
  const bytes = new Uint8Array(Bun.gzipSync(readFileSync(file), { level: 5 }))
  compressed.set(file, { stamp, bytes })
  return bytes
}
function acceptsGzip(req: Request) {
  const codings = req.headers.get('accept-encoding')?.split(',') || []
  return codings.some((entry) => {
    const [coding, weight] = entry
      .trim()
      .toLowerCase()
      .split(/\s*;\s*q=/)
    return coding === 'gzip' && (weight === undefined || Number(weight) > 0)
  })
}
function serve() {
  if (!existsSync('dist/index.html')) throw Error('No web build found. Run bun run build first.')
  const root = realpathSync('dist')
  if (!publicFile(root, 'index.html')) throw Error('Expected a regular dist/index.html file.')
  const port = Number(process.env.PORT || 3000)
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw Error('Invalid PORT.')
  const queue = inbox(databasePath(process.env.MODEL_INDEX_INBOX, root))
  const server = Bun.serve({
    hostname: process.env.HOST || '127.0.0.1',
    port,
    development: false,
    maxRequestBodySize: 256 * 1024,
    fetch(req) {
      const { pathname } = new URL(req.url)
      if (pathname === '/api/contributions') return queue.receive(req)
      if (!['GET', 'HEAD'].includes(req.method))
        return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } })
      if (pathname === '/api/contributions/info')
        return Response.json({ enabled: true }, { headers: { 'Cache-Control': 'no-store' } })
      const name = pathname.slice(1) + (pathname.endsWith('/') ? 'index.html' : '')
      const file = publicFile(root, name)
      if (!file) return new Response('Missing file', { status: 404 })
      const catalog = name === 'api/v1/index.json' || name === 'api/v1/benchmarks.json'
      const gzip = catalog && acceptsGzip(req)
      return new Response(gzip ? encoded(file) : Bun.file(file), {
        headers: {
          ...(catalog ? { Vary: 'Accept-Encoding' } : {}),
          ...(gzip
            ? { 'Content-Encoding': 'gzip', 'Content-Type': 'application/json; charset=utf-8' }
            : {}),
          'X-Content-Type-Options': 'nosniff',
          'Referrer-Policy': 'no-referrer',
          'Cache-Control': 'no-cache',
        },
      })
    },
    error() {
      return new Response('Service unavailable', { status: 503 })
    },
  })
  console.info('Model Index listening at ' + server.url)
}

process.umask(0o077)
const [command, ...args] = process.argv.slice(2)
if (!command) serve()
else {
  if (command !== 'list' && command !== 'review') throw Error('Use list or review.')
  const db = databasePath(
    process.env.MODEL_INDEX_INBOX,
    existsSync('dist') ? realpathSync('dist') : undefined,
  )
  if (!existsSync(db)) throw Error('Use an existing persistent inbox for review.')
  const queue = inbox(db, false)
  try {
    if (command === 'list') {
      if (args.length > 1 || !['pending', 'candidate', 'rejected'].includes(args[0] ?? 'pending'))
        throw Error('Choose pending, candidate or rejected.')
      console.log(JSON.stringify(queue.list(args[0]), null, 2))
    } else queue.review(args[0], args[1], args.slice(2).join(' '))
  } finally {
    queue.close()
  }
}
