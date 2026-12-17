// 供应商的手机入口：手机从局域网连进来，所以另开一个端口，只放行手机页面和这一家自己的数据。
// 其余接口（标准库、飞书、全部送货单）仍然只有本机能访问。没有生成过二维码，这个端口就不开
import { execFile, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { networkInterfaces } from 'node:os'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Fail } from './common.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const port = Number(process.env.PHONE_PORT ?? 8790)
const hours = 24 // 现在没有登录，拿到链接就能替这家交单，所以只留一天；过期了再生成会给新的
// 外网地址：另在本机监听一份，由加密通道把外网请求送进来。没填就只有局域网
const outside = (process.env.PHONE_URL || '').replace(/\/$/, '')
if (outside && !/^https:\/\/[\w.-]+(\/[\w-]+)*$/.test(outside))
  throw Error('PHONE_URL 要写成 https 网址')
const home = outside ? new URL(outside).pathname.replace(/\/$/, '') : ''
// 通道：服务器的 ssh 名称:服务器上的端口
const [remote, remotePort] = (process.env.PHONE_TUNNEL || '').split(':')
let site = '',
  keep = '',
  routes = {},
  passes = new Map(), // 随机码 → 哪家供应商、什么时候失效
  servers = {} // 地址 → 正在监听的服务

// 电脑在局域网里的地址。真网卡优先，跳过代理软件的虚拟网卡
export function address(all = networkInterfaces()) {
  const real = (n) => /^(en|eth|wl|wi-?fi|bridge|以太|无线)/i.test(n)
  return (
    Object.entries(all)
      .flatMap(([name, list]) => (list || []).map((a) => ({ ...a, name })))
      .filter((a) => a.family === 'IPv4' && !a.internal)
      .filter((a) => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address))
      .sort((a, b) => Number(real(b.name)) - Number(real(a.name)))[0]?.address || ''
  )
}
const live = (token) => {
  const p = passes.get(token)
  return p && Date.now() < p.until ? p : undefined
}
const save = () => writeFileSync(keep, JSON.stringify([...passes]), { mode: 0o600 })

// 手机用的是单独打包的供应商页面，不含内部页面，也不把开发服务器露到局域网。源码比它新就重新打包
const newest = (dir) =>
  Math.max(
    ...readdirSync(dir, { recursive: true, withFileTypes: true })
      .filter((f) => f.isFile())
      .map((f) => statSync(join(f.parentPath, f.name)).mtimeMs),
  )
async function build() {
  const index = join(site, 'phone.html')
  const at = Math.max(newest(join(root, 'src')), newest(join(root, 'public')))
  if (existsSync(index) && statSync(index).mtimeMs > at) return
  await new Promise((resolve, reject) =>
    execFile(
      process.execPath,
      ['node_modules/vite/bin/vite.js', 'build', '--outDir', site, '--emptyOutDir'],
      { cwd: root, timeout: 120000, env: { ...process.env, SUPPLIER_PHONE: '1' } },
      (e) => (e ? reject(new Fail(500, '手机页面没有打包成功')) : resolve()),
    ),
  )
}

const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
}
const gone = `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>二维码已失效</title><body style="font:17px/1.7 -apple-system,sans-serif;padding:60px 24px;text-align:center;color:#17343b"><h1 style="font-size:22px">二维码已失效</h1><p>请让对方重新给你一个二维码，再扫一次。</p></body></html>`
async function handle(req, res, out) {
  const send = (status, body, type = mime['.html'], more = {}) => {
    res.writeHead(status, {
      'content-type': type,
      'cache-control': 'no-store',
      'referrer-policy': 'no-referrer',
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'DENY',
      ...more,
    })
    res.end(body)
  }
  const url = new URL(req.url, 'http://local')
  // 扫码进来：随机码换成只有服务器能读的 cookie，地址栏里不留
  const key = url.searchParams.get('k')
  if (req.method === 'GET' && url.pathname === '/portal' && key) {
    if (!live(key)) return send(410, gone)
    return send(302, '', undefined, {
      location: 'portal',
      'set-cookie': `yl=${key}; HttpOnly; SameSite=Lax; Path=${(out && home) || '/'}; Max-Age=${hours * 3600}${out ? '; Secure' : ''}`,
    })
  }
  const pass = live((req.headers.cookie || '').match(/(?:^|; )yl=([\w-]+)/)?.[1])
  if (url.pathname.startsWith('/api/')) {
    const from = req.headers.origin
    const ok =
      pass && (!from || from === (out ? new URL(outside).origin : 'http://' + req.headers.host))
    if (!ok)
      return send(401, JSON.stringify({ error: '二维码已失效，请重新扫码' }), 'application/json')
    pass.seen = Date.now()
    return routes(req, res, pass.sid)
  }
  if (!pass) return send(410, gone)
  if (req.method !== 'GET') return send(405, '')
  if (url.pathname === '/portal') {
    const html = readFileSync(join(site, 'phone.html'), 'utf8')
    return send(200, html.replace('<html', `<html data-supplier="${pass.sid}"`))
  }
  const path = normalize(decodeURIComponent(url.pathname))
  const file = join(site, path)
  const allowed = /^\/(assets|samples)\/[\w.-]+$|^\/\w+\.svg$/.test(path)
  if (path === '/') return send(302, '', undefined, { location: 'portal' })
  if (!allowed || !existsSync(file)) return send(404, '')
  // 打包后的文件名带指纹，可以放心缓存
  const cache = path.startsWith('/assets/') ? 'public, max-age=86400' : 'no-store'
  send(200, readFileSync(file), mime[extname(file)] || 'application/octet-stream', {
    'cache-control': cache,
  })
}

async function listen(host, out) {
  if (servers[host]) return
  const s = createServer((req, res) =>
    handle(req, res, out).catch(() => {
      if (!res.headersSent) res.writeHead(400)
      res.end()
    }),
  )
  await new Promise((resolve, reject) => {
    s.once('error', reject)
    s.listen(port, host, resolve)
  }).catch(() => {
    throw new Fail(503, '手机入口的端口 ' + port + ' 被占用')
  })
  servers[host] = s
}
let lan = ''
async function open() {
  lan = process.env.PHONE_HOST || address()
  if (!lan && !outside) throw new Fail(503, '这台电脑没有连上 Wi-Fi 或热点，手机连不进来')
  await build()
  // 换了 Wi-Fi，旧地址就关掉
  for (const host of Object.keys(servers))
    if (host !== lan && host !== '127.0.0.1') {
      servers[host].close()
      servers[host].closeAllConnections()
      delete servers[host]
    }
  if (lan) await listen(lan, false)
  if (!outside) return
  await listen('127.0.0.1', true)
  if (remote && !tunnel) connect()
}
// 断了隔三秒重连；本程序退出时一起关
let tunnel
function connect() {
  const to = `127.0.0.1:${Number(remotePort)}:127.0.0.1:${port}`
  const options = [
    'BatchMode=yes',
    'ExitOnForwardFailure=yes',
    'ServerAliveInterval=15',
    'ServerAliveCountMax=2',
  ]
  tunnel = spawn('ssh', ['-N', ...options.flatMap((o) => ['-o', o]), '-R', to, remote], {
    stdio: ['ignore', 'ignore', 'inherit'],
  })
  tunnel.once('error', () => console.error('加密通道没有启动'))
  tunnel.once('close', () => setTimeout(connect, 3000))
}
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.once(s, () => process.exit())
process.once('exit', () => tunnel?.kill())
export async function setup(dir, api) {
  site = join(dir, 'site')
  keep = join(dir, 'passes.json')
  routes = api
  try {
    passes = new Map(JSON.parse(readFileSync(keep, 'utf8')).filter(([, p]) => Date.now() < p.until))
  } catch {}
  // 重启后，没过期的二维码继续能用
  if (passes.size) await open().catch((e) => console.error(e.message))
}
let opening = Promise.resolve()
// 每家供应商一个二维码。fresh 为真时换新的，旧的马上失效
export async function invite({ sid, fresh }) {
  if (!/^S\d{3}$/.test(sid || '')) throw new Fail(400, '没有这家供应商')
  const job = opening.then(open)
  opening = job.catch(() => {})
  await job
  let token = [...passes].find(([k, p]) => p.sid === sid && live(k))?.[0]
  if (token && fresh) {
    passes.delete(token)
    token = undefined
  }
  if (!token) {
    token = randomBytes(18).toString('base64url')
    passes.set(token, { sid, until: Date.now() + hours * 3600000 })
    save()
  }
  return {
    near: lan && 'http://' + lan + ':' + port + '/portal?k=' + token,
    far: outside && outside + '/portal?k=' + token,
    until: passes.get(token).until,
    seen: Date.now() - (passes.get(token).seen || 0) < 8000,
  }
}
