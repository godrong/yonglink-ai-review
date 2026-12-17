// Serve only build assets and known client routes on the loopback interface.
import { createServer } from 'node:http'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
const root = new URL('../dist/', import.meta.url)
const files = new Map()
for (const path of [
  'index.html',
  'symbol.svg',
  'fleet.svg',
  ...readdirSync(new URL('samples/', root))
    .filter((name) => /^[a-z0-9-]+\.png$/i.test(name))
    .map((name) => 'samples/' + name),
  ...readdirSync(new URL('assets/', root)).map((n) => 'assets/' + n),
]) {
  const type = {
    html: 'text/html',
    png: 'image/png',
    svg: 'image/svg+xml',
    css: 'text/css',
    js: 'text/javascript',
  }[path.split('.').at(-1)]
  if (type)
    files.set('/' + path, { type, buffer: readFileSync(fileURLToPath(new URL(path, root))) })
}
const routes = [
  '/',
  '/dashboard',
  '/review',
  '/review-notes',
  '/review-alerts',
  '/inspect',
  '/portal',
  '/delivery',
  '/standards',
  '/orders',
  '/sunshine',
  '/weekly',
  '/processing',
  '/customers',
  '/fulfillment',
  '/supplier',
  '/quality',
  '/complaints',
]
const port = 4173
createServer((req, res) => {
  const path = req.url.split('?')[0]
  const resource = files.get(routes.includes(path) ? '/index.html' : path)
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
  console.log('永润智链 Demo  http://127.0.0.1:' + port + '/dashboard   Ctrl+C 停止'),
)
