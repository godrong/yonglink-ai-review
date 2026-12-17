// Serve only build assets and known client routes on the loopback interface.
import { createServer } from 'node:http'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
const root = new URL('../dist/', import.meta.url)
const files = new Map()
for (const path of [
  'index.html',
  'symbol.svg',
  ...readdirSync(new URL('samples/', root))
    .filter((n) => n.endsWith('.png'))
    .map((n) => 'samples/' + n),
  ...readdirSync(new URL('assets/', root)).map((n) => 'assets/' + n),
]) {
  const type = {
    png: 'image/png',
    html: 'text/html',
    svg: 'image/svg+xml',
    css: 'text/css',
    js: 'text/javascript',
  }[path.split('.').at(-1)]
  if (type)
    files.set('/' + path, { type, buffer: readFileSync(fileURLToPath(new URL(path, root))) })
}
const routes = [
  '/',
  '/inspect',
  '/portal',
  '/supplier',
  '/delivery',
  '/chase',
  '/standards',
  '/archive',
  // 旧书签仍能进入审核页。
  '/dashboard',
  '/orders',
  '/sunshine',
  '/weekly',
  '/processing',
  '/customers',
  '/fulfillment',
  '/quality',
  '/complaints',
]
const port = 4173
createServer((req, res) => {
  const path = req.url.split('?')[0]
  const resource = files.get(
    routes.includes(path.replace(/(?:\.html|\/)$/, '') || '/') ? '/index.html' : path,
  )
  if (!resource) {
    res.writeHead(404)
    res.end('Not found')
    return
  }
  res.writeHead(200, {
    'Content-Type': resource.type + '; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  })
  res.end(resource.buffer)
}).listen(port, '127.0.0.1', () =>
  console.log('送货单审核  http://127.0.0.1:' + port + '/inspect   Ctrl+C 停止'),
)
