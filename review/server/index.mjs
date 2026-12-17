// 小后端：识别图片、写飞书。查标准。密钥只从环境变量读，不返回给页面，也不写进日志。
import { createServer } from 'node:http'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { Fail, date, kinds, text } from './common.mjs'
import * as gateway from './gateway.mjs'
import { licence } from './licence.mjs'
import * as lark from './lark.mjs'
import { look, parseProof, parseSlip, prepare, scan, unit, verdictOf } from './local.mjs'
import * as standards from './standards.mjs'
import { alertsService } from './expiry.mjs'
import * as store from './store.mjs'

const env = process.env
const port = Number(env.API_PORT || 8787)
const llm = { url: env.LLM_BASE_URL, key: env.LLM_API_KEY, model: env.LLM_MODEL }
const fs = {
  base: env.FEISHU_BASE_URL || 'https://open.feishu.cn',
  id: env.FEISHU_APP_ID,
  secret: env.FEISHU_APP_SECRET,
  app: env.FEISHU_APP_TOKEN,
  table: env.FEISHU_TABLE_ID,
}
const dir = env.DATA_DIR || fileURLToPath(new URL('./.data/', import.meta.url))
mkdirSync(dir, { recursive: true })
standards.load(dir)
store.load(dir)
// 默认在本机识别，单据不出这台电脑；只有写明 RECOGNIZE=cloud 才把图片发给模型服务
const plug = !!(llm.url && llm.key && llm.model)
const cloud = env.RECOGNIZE === 'cloud' && plug
const local = cloud
  ? false
  : await prepare(dir).catch(() => {
      console.error('本机识别没装好，需要 Xcode 命令行工具')
      return false
    })
// 飞书有两种接法：填了应用密钥就直接调接口，没填就用已登录的 lark-cli
const direct = !!(fs.id && fs.secret)
const cli = !direct && env.LARK_CLI !== 'off' && (await lark.ready())
const tableFile = dir + '/feishu-table.json'
if (!fs.app)
  try {
    Object.assign(fs, JSON.parse(readFileSync(tableFile, 'utf8')))
  } catch {}
const status = async () => ({
  recognize: cloud || local,
  engine: cloud ? '云端模型' : local ? '本机' : '',
  model: plug && !cloud ? llm.model : '', // 本机认不出时，可以点按钮改用它
  feishu: (direct || cli) && !!(fs.app && fs.table),
  cli,
  table: fs.url || '',
})

// ---------- 识别 ----------
// 外挂模型的提示词放在 skills 里，每次用时现读，改了马上生效
const skill = (name) =>
  readFileSync(new URL('./skills/' + name + '.md', import.meta.url), 'utf8').trim()
const skills = { note: '送货单识别', proof: '材料识别' }
// 编号前面印的 No. 不是编号
const number = (v) => text(v).replace(/^(No\.?|№|编号)[:：\s]*/i, '')
async function recognize({ type, image, file, model, localOnly }, sid) {
  if (localOnly && (!local || model)) throw new Fail(503, '当前无法使用本机识别')
  // 手机刚传过这张照片，不用再传一遍
  if (file) {
    const f = store.getFile(text(file, 40))
    image = 'data:' + f.type + ';base64,' + f.data.toString('base64')
  }
  if (!Object.hasOwn(skills, type)) throw new Fail(400, '不支持的识别类型')
  if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(image || ''))
    throw new Fail(400, '只能识别图片')
  // 手机交来的照片，看到了什么由这里记下，不听手机报的
  const keep = (out) => {
    if (file && type === 'proof') store.remember(file, out.seen)
    return out
  }
  if (local && !model) {
    const [head, data] = image.split(',')
    const [page] = await scan(Buffer.from(data, 'base64'), head.match(/image\/(\w+)/)[1])
    const seen = look(page)
    return type === 'note'
      ? { ...parseSlip(page.boxes), clear: seen.clear, engine: '本机' }
      : keep({ ...parseProof(page.boxes), seen, engine: '本机' })
  }
  // 图片会发给外挂模型：要么配置里写明，要么电脑上的人点了按钮。手机不能点
  if (!(cloud || (model && plug && !sid))) throw new Fail(503, '没有配置识别服务')
  const res = await fetch(llm.url.replace(/\/$/, '') + '/chat/completions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + llm.key },
    signal: AbortSignal.timeout(60000),
    body: JSON.stringify({
      model: llm.model,
      temperature: 0,
      enable_thinking: false,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'image_url', image_url: { url: image } },
            { type: 'text', text: skill('通用要求') + '\n\n' + skill(skills[type]) },
          ],
        },
      ],
    }),
  }).catch(() => {
    throw new Fail(502, '识别服务连不上或超时')
  })
  if (!res.ok) throw new Fail(502, '识别服务返回错误 ' + res.status)
  let raw
  try {
    const out = (await res.json()).choices[0].message.content
    raw = JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1))
  } catch {
    throw new Fail(502, '识别结果读不出来')
  }
  if (type === 'proof') {
    const kind = kinds.includes(raw.kind) ? raw.kind : ''
    return keep({
      engine: '云端模型',
      kind,
      seen: {
        clear: raw.clear !== '否',
        stamp: raw.stamp === '是',
        verdict: verdictOf(text(raw.conclusion, 200)),
      },
      results: (Array.isArray(raw.results) ? raw.results : [])
        .slice(0, 80)
        .map((r) => ({ item: text(r?.item), value: text(r?.value), unit: unit(r?.unit) }))
        .filter((r) => r.item && r.value),
      items: text(Array.isArray(raw.items) ? raw.items.join('、') : raw.items, 200),
      no: number(raw.no),
      name: text(raw.name),
      date: date(['出厂检验报告', '肉品品质检验合格证', ''].includes(kind) ? raw.made : raw.issued),
    })
  }
  return {
    engine: '云端模型',
    other: kinds.includes(raw.other) ? raw.other : '',
    clear: raw.clear !== '否',
    no: number(raw.no),
    supplier: text(raw.supplier),
    date: date(raw.date),
    lines: (Array.isArray(raw.lines) ? raw.lines : []).slice(0, 60).map((l) => ({
      name: text(l?.name),
      spec: text(l?.spec),
      qty: text(l?.qty, 12),
      unit: text(l?.unit, 8),
      made: date(l?.made),
    })),
  }
}

// ---------- 飞书多维表格 ----------
let token = { value: '', until: 0 }
async function feishu(method, path, body, auth = true) {
  if (cli) return lark.api(method, path, body)
  const headers = { 'content-type': 'application/json; charset=utf-8' }
  if (auth) headers.authorization = 'Bearer ' + (await login())
  const res = await fetch(fs.base + '/open-apis' + path, {
    method,
    headers,
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  }).catch(() => {
    throw new Fail(502, '飞书连不上或超时')
  })
  const out = await res.json().catch(() => ({}))
  if (out.code !== 0) {
    const e = new Fail(502, '飞书返回错误 ' + (out.code ?? res.status))
    e.code = out.code
    throw e
  }
  return out
}
async function login() {
  if (Date.now() < token.until) return token.value
  const out = await feishu(
    'POST',
    '/auth/v3/tenant_access_token/internal',
    { app_id: fs.id, app_secret: fs.secret },
    false,
  )
  token = { value: out.tenant_access_token, until: Date.now() + (out.expire - 300) * 1000 }
  return token.value
}
const table = () =>
  '/bitable/v1/apps/' + encodeURIComponent(fs.app) + '/tables/' + encodeURIComponent(fs.table)
// 记住每一行对应飞书的哪条记录，重新提交时更新原来那条
const mapFile = () => dir + '/feishu-' + String(fs.table || 'none').replace(/\W/g, '') + '.json'
let map = {}
const loadMap = () => {
  try {
    map = JSON.parse(readFileSync(mapFile(), 'utf8'))
  } catch {
    map = {}
  }
}
loadMap()
let known
async function columns(names) {
  if (!known) {
    known = new Set()
    let page = ''
    do {
      const { data } = await feishu(
        'GET',
        table() + '/fields?page_size=100' + (page && '&page_token=' + page),
      ).catch((e) => {
        known = undefined
        throw e
      })
      for (const f of data.items || []) known.add(f.field_name)
      page = data.has_more ? data.page_token : ''
    } while (page)
  }
  for (const name of names)
    if (!known.has(name)) {
      await feishu('POST', table() + '/fields', { field_name: name, type: 1 })
      known.add(name)
    }
}
let queue = Promise.resolve()
async function write(rows) {
  await columns([...new Set(rows.flatMap((r) => Object.keys(r.fields)))])
  const update = async (r) => {
    try {
      await feishu('PUT', table() + '/records/' + map[r.key], { fields: r.fields })
    } catch (e) {
      if (e.code !== 1254043) throw e // 这条记录在飞书里被删了，重新建
      await create(r)
    }
  }
  const create = async (r) => {
    const { data } = await feishu('POST', table() + '/records', { fields: r.fields })
    map[r.key] = data.record.record_id
    writeFileSync(mapFile(), JSON.stringify(map))
  }
  for (const r of rows) await (map[r.key] ? update(r) : create(r))
  return { count: rows.length }
}
function sync({ rows }) {
  const ok =
    Array.isArray(rows) &&
    rows.length > 0 &&
    rows.length <= 60 &&
    rows.every(
      (r) =>
        typeof r?.key === 'string' &&
        r.fields &&
        Object.keys(r.fields).length <= 40 &&
        Object.values(r.fields).every((v) => typeof v === 'string' && v.length < 5000),
    )
  if (!ok) throw new Fail(400, '表格内容不对')
  if (!fs.app || !fs.table || !(direct || cli))
    throw new Fail(503, cli ? '还没有建飞书表格' : '没有配置飞书')
  const job = queue.then(() => write(rows)) // 排队写，避免同一行同时新增两次
  queue = job.catch(() => {})
  return job
}

// 建一张自己的表，不碰企业正在用的表
async function makeTable({ columns: names }) {
  if (!cli) throw new Fail(503, '飞书命令行工具没有登录')
  if (fs.app && fs.table) return { url: fs.url || '' }
  if (!Array.isArray(names) || !names.length || names.length > 40) throw new Fail(400, '列名不对')
  Object.assign(fs, await lark.makeTable(names.map((n) => text(n, 30))))
  writeFileSync(tableFile, JSON.stringify({ app: fs.app, table: fs.table, url: fs.url }))
  loadMap()
  return { url: fs.url }
}
const needCli = () => {
  if (!cli) throw new Fail(503, '飞书命令行工具没有登录')
}

// ---------- 服务 ----------
async function bytes(req) {
  const parts = []
  let size = 0
  for await (const c of req) {
    size += c.length
    if (size > 12e6) throw new Fail(413, '图片太大，请控制在 8 MB 以内')
    parts.push(c)
  }
  return Buffer.concat(parts)
}
async function body(req) {
  try {
    const v = JSON.parse((await bytes(req)).toString())
    if (v && typeof v === 'object') return v
  } catch (e) {
    if (e.status) throw e
  }
  throw new Fail(400, '请求内容不对')
}
const post = (run) => async (req, sid) => run(await body(req), sid)
const sample = fileURLToPath(new URL('./sample-standard.md', import.meta.url))
const reminders = alertsService(
  dir,
  env.EXPIRY_FEISHU_ENABLED === '1' && direct && !cli && env.EXPIRY_FEISHU_CHATS
    ? JSON.parse(env.EXPIRY_FEISHU_CHATS)
    : null,
  (chat, content, uuid) =>
    feishu('POST', '/im/v1/messages?receive_id_type=chat_id', {
      receive_id: chat,
      msg_type: 'text',
      content: JSON.stringify({ text: content }),
      uuid,
    }),
)
setInterval(() => reminders.tick().catch(() => console.error('时效提醒任务异常')), 60000).unref()
const routes = {
  'POST /api/expiry/status': post(({ client }) => reminders.status(client)),
  'POST /api/expiry/sync': post(reminders.sync),
  'GET /api/status': status,
  'POST /api/recognize': post(recognize),
  'POST /api/feishu': post(sync),
  'POST /api/feishu/table': post(makeTable),
  'POST /api/feishu/doc': post((v) => (needCli(), lark.writeDoc(v))),
  'POST /api/notes/sync': post((v) => store.sync(v)),
  'POST /api/notes/reset': post(store.reset),
  'POST /api/archive/read': post(licence),
  'POST /api/phone': post(gateway.invite),
  'GET /api/standards': standards.list,
  'POST /api/standards': post(standards.upload),
  'POST /api/standards/remove': post(standards.remove),
  'POST /api/standards/search': post(standards.search),
  'POST /api/standards/compare': post(standards.compare),
  'POST /api/standards/sample': () =>
    standards.add('示例收货标准（自编）.md', readFileSync(sample, 'utf8'), '示例'),
  'POST /api/standards/feishu': post(async ({ url }) => {
    needCli()
    const d = await lark.readDoc(url)
    return standards.add(d.name, d.body, '飞书')
  }),
}
// 供应商手机能用的只有这三个，sid 来自二维码，不是手机报的
const phoneRoutes = {
  'POST /api/recognize': post(recognize),
  'POST /api/notes/sync': post((v, sid) => store.sync(v, sid)),
  'POST /api/notes/submit': post((v, sid) => store.handIn(v, sid)),
}
async function serve(req, res, table, sid) {
  const send = (status, data) => {
    res.writeHead(status, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    })
    res.end(JSON.stringify(data))
  }
  try {
    const key = req.url.match(/^\/api\/files\/([^/?]+)$/)?.[1]
    const type = String(req.headers['content-type'])
    if (
      req.method === 'POST' &&
      !type.startsWith(key ? 'application/octet-stream' : 'application/json')
    )
      throw new Fail(415, '请求格式不对')
    if (key && req.method === 'POST') return send(200, store.putFile(key, await bytes(req)))
    if (key && req.method === 'GET') {
      const f = store.getFile(key)
      res.writeHead(200, {
        'content-type': f.type,
        'cache-control': 'private, max-age=86400',
        'x-content-type-options': 'nosniff',
      })
      return res.end(f.data)
    }
    const run = table[req.method + ' ' + req.url]
    if (!run) throw new Fail(404, '没有这个接口')
    send(200, await run(req, sid))
  } catch (e) {
    if (!e.status) console.error(e.name, e.code || '')
    send(e.status || 500, { error: e.status ? e.message : '服务出错', link: e.link })
  }
}
setInterval(store.remind, 30000).unref()
await gateway.setup(dir, (req, res, sid) => serve(req, res, phoneRoutes, sid))
createServer((req, res) => {
  // 只给本机页面用，挡住别的网站借浏览器调用
  const from = req.headers.origin
  if (from && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(from)) {
    res.writeHead(403, { 'content-type': 'application/json; charset=utf-8' })
    return res.end(JSON.stringify({ error: '来源不允许' }))
  }
  serve(req, res, routes)
}).listen(port, '127.0.0.1', () =>
  status().then((s) => console.log('API http://127.0.0.1:' + port, s)),
)
