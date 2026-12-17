import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// 用本机假接口代替识别服务和飞书，不联网
const calls = [],
  records = new Map(),
  fields = ['送货单号']
let answer = '',
  fail = 0,
  n = 0
const mock = createServer(async (req, res) => {
  let raw = ''
  for await (const c of req) raw += c
  const data = raw && JSON.parse(raw),
    url = req.url.split('?')[0]
  calls.push({ method: req.method, url, data, auth: req.headers.authorization })
  const ok = (v) => res.end(JSON.stringify({ code: 0, ...v }))
  if (fail) return res.end(JSON.stringify({ code: fail }))
  if (url.endsWith('/chat/completions')) return ok({ choices: [{ message: { content: answer } }] })
  if (url.endsWith('/internal')) return ok({ tenant_access_token: 'mock-token', expire: 7200 })
  if (url.endsWith('/fields')) {
    if (req.method === 'POST') fields.push(data.field_name)
    return ok({ data: { items: fields.map((field_name) => ({ field_name })), has_more: false } })
  }
  if (req.method === 'POST') {
    const id = 'rec' + ++n
    records.set(id, data.fields)
    return ok({ data: { record: { record_id: id } } })
  }
  const id = url.split('/').at(-1)
  if (!records.has(id)) return res.end(JSON.stringify({ code: 1254043 }))
  records.set(id, data.fields)
  ok({ data: {} })
})
const dir = mkdtempSync(join(tmpdir(), 'yl-'))
const port = 18787
let child,
  log = ''
const call = async (path, data, headers = {}) => {
  const r = await fetch('http://127.0.0.1:' + port + '/api/' + path, {
    method: data ? 'POST' : 'GET',
    headers: { 'content-type': 'application/json', ...headers },
    body: data && JSON.stringify(data),
  })
  return { status: r.status, ...(await r.json()) }
}
before(async () => {
  await new Promise((r) => mock.listen(0, '127.0.0.1', r))
  const base = 'http://127.0.0.1:' + mock.address().port
  child = spawn(process.execPath, ['server/index.mjs'], {
    env: {
      API_PORT: port,
      DATA_DIR: dir,
      RECOGNIZE: 'cloud',
      LARK_CLI: 'off',
      OLLAMA_URL: 'http://127.0.0.1:9',
      LLM_BASE_URL: base,
      LLM_API_KEY: 'mock-llm-key',
      LLM_MODEL: 'm',
      FEISHU_BASE_URL: base,
      FEISHU_APP_ID: 'a',
      FEISHU_APP_SECRET: 'mock-secret',
      FEISHU_APP_TOKEN: 'b',
      FEISHU_TABLE_ID: 't',
    },
  })
  child.stderr.on('data', (d) => (log += d))
  await new Promise((r) => child.stdout.on('data', (d) => ((log += d), r())))
})
after(() => {
  child.kill()
  mock.close()
})
const image = 'data:image/png;base64,AAAA'
const row = (key, state) => ({ key, fields: { 送货单号: 'N1', 审核状态: state } })

test('送货单识别：日期统一、开头的 0 保留、非法日期留空', async () => {
  answer =
    '```json\n{"no":"No.0012","supplier":"示例","date":"2026年12月7日","phone":"x","lines":[{"name":"面粉","qty":30,"unit":"袋","made":"2026-02-30"}]}\n```'
  const r = await call('recognize', { type: 'note', image })
  assert.equal(r.no, '0012')
  assert.equal(r.date, '2026-12-07')
  assert.equal(r.phone, undefined)
  assert.deepEqual(r.lines, [{ name: '面粉', spec: '', qty: '30', unit: '袋', made: '' }])
})
test('合格证取开具日期，出厂报告取生产日期', async () => {
  answer =
    '{"kind":"承诺达标合格证","no":"0000123","name":"小青菜","made":"","issued":"2026.12.16"}'
  assert.equal((await call('recognize', { type: 'proof', image })).date, '2026-12-16')
  answer = '{"kind":"出厂检验报告","no":"R","name":"面粉","made":"20261120","issued":"2026-11-21"}'
  assert.equal((await call('recognize', { type: 'proof', image })).date, '2026-11-20')
})
test('提示词来自技能文件；模型只报看到了什么，合不合格由程序归类', async () => {
  answer =
    '{"kind":"出厂检验报告","clear":"是","stamp":"否","conclusion":"所检项目不合格","no":"R","name":"面粉"}'
  const r = await call('recognize', { type: 'proof', image })
  assert.deepEqual(r.seen, { clear: true, stamp: false, verdict: '不合格' })
  const sent = calls.filter((c) => c.url.endsWith('/chat/completions')).at(-1)
  const prompt = sent.data.messages[0].content[1].text
  for (const f of ['通用要求', '材料识别'])
    assert.ok(prompt.includes(readFileSync('server/skills/' + f + '.md', 'utf8').trim()), f)
  assert.equal((await call('recognize', { type: 'toString', image })).status, 400)
})
test('识别结果读不出来时报错，不编结果', async () => {
  answer = '看不清'
  assert.equal((await call('recognize', { type: 'note', image })).status, 502)
})
test('同一行第二次提交是更新，不新增；缺的列自动建', async () => {
  // 同时提交两次，也只能有一条
  await Promise.all([
    call('feishu', { rows: [row('a#1', '待供应商修改')] }),
    call('feishu', { rows: [row('a#1', '待人审')] }),
  ])
  assert.equal((await call('feishu', { rows: [row('a#1', '已通过')] })).count, 1)
  assert.equal(records.size, 1)
  assert.equal([...records.values()][0]['审核状态'], '已通过')
  assert.equal(fields.filter((f) => f === '审核状态').length, 1)
  assert.equal(Object.keys(JSON.parse(readFileSync(join(dir, 'feishu-t.json')))).length, 1)
})
test('飞书里删掉的行会重新建', async () => {
  records.clear()
  await call('feishu', { rows: [row('a#1', '已通过')] })
  assert.equal(records.size, 1)
})
test('飞书出错时返回错误码，不带出密钥', async () => {
  fail = 1254302
  const r = await call('feishu', { rows: [row('b#1', '待人审')] })
  fail = 0
  assert.equal(r.status, 502)
  assert.match(r.error, /1254302/)
  assert.doesNotMatch(JSON.stringify(r) + log, /mock-(llm|secret|token)/)
})
test('别的网站、坏数据、不存在的地址都拒绝', async () => {
  assert.equal((await call('status', undefined, { origin: 'https://evil.example' })).status, 403)
  assert.equal((await call('feishu', { rows: [{ key: 1 }] })).status, 400)
  assert.equal((await call('recognize', { type: 'note', image: 'http://x' })).status, 400)
  assert.equal((await call('none')).status, 404)
  assert.deepEqual(await call('status'), {
    status: 200,
    recognize: true,
    engine: '云端模型',
    model: '',
    feishu: true,
    cli: false,
    table: '',
  })
})
