import test from 'node:test'
import assert from 'node:assert/strict'
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// 不联网：本地模型指到一个不存在的端口，飞书命令行工具换成假的
const dir = mkdtempSync(join(tmpdir(), 'yl-lib-'))
const fake = join(dir, 'lark')
writeFileSync(
  fake,
  `#!/usr/bin/env node
const fs = require('fs')
const args = process.argv.slice(2)
const input = args.includes('-') ? fs.readFileSync(0, 'utf8') : ''
fs.appendFileSync(${JSON.stringify(join(dir, 'calls'))}, JSON.stringify({ args, input }) + '\\n')
const say = (v) => console.log(JSON.stringify(v))
if (args[0] === 'auth') say({ identities: { bot: { available: true } } })
else if (args[1] === '+create') say({ ok: true, data: { document: { url: 'https://x.feishu.cn/docx/a' } } })
else if (args[1] === '+fetch') say({ ok: true, data: { document: { title: '标准', content: '## 一\\n凭证收货' } } })
else if (args[2].endsWith('/apps')) say({ code: 0, data: { app: { app_token: 'app', url: 'https://x.feishu.cn/base/app' } } })
else { console.error(JSON.stringify({ ok: false, error: { code: 99991672, missing_scopes: ['docx:document'], console_url: 'https://open.feishu.cn/page/scope-apply' } })); process.exit(1) }
`,
)
chmodSync(fake, 0o755)
process.env.LARK_CLI = fake
process.env.OLLAMA_URL = 'http://127.0.0.1:9'
const { date } = await import('../server/common.mjs')
const { parseProof, parseSlip } = await import('../server/local.mjs')
const std = await import('../server/standards.mjs')
const lark = await import('../server/lark.mjs')
std.load(dir)

const box = (t, x, y, w = 0.1) => ({ t, x, y, w, h: 0.03 })
const grid = (rows, y0 = 0.4) =>
  rows.flatMap((r, i) => r.flatMap((t, j) => (t ? [box(t, 0.1 + j * 0.2, y0 + i * 0.08)] : [])))

test('大写日期能读；中间被盖掉字的留空，不猜', () => {
  assert.equal(date('二〇二六年十二月十六日'), '2026-12-16')
  assert.equal(date('二○二六年十月三十一日'), '2026-10-31')
  assert.equal(date('2026 年 12 月 7 日'), '2026-12-07')
  assert.equal(date('〇二六年十二月十六日'), '')
  const p = (t) => parseProof([box('动物检疫证明', 0.3, 0.1), box('签发日期：' + t, 0.1, 0.5, 0.5)])
  assert.equal(p('二〇二六年十二月十六日二十时').date, '2026-12-16')
  assert.equal(p('二〇二六年十 月十六日二十时').date, '', '"十二月"被盖掉一个字不能当成十月')
})
test('检疫证明和品质检验证：编号、名称、日期各取各的', () => {
  const a = parseProof([
    box('动物检疫证明', 0.3, 0.1),
    box('No.9900012345', 0.6, 0.2),
    ...grid([
      ['入场畜禽检疫证明编号', '111,222'],
      ['产品名称', '牛-胴体'],
      ['签发日期', '2026-12-16'],
    ]),
  ])
  assert.deepEqual(
    [a.kind, a.no, a.name, a.date],
    ['动物检疫证明', '9900012345', '牛-胴体', '2026-12-16'],
  )
  const b = parseProof([
    box('肉品品质检验合格证', 0.3, 0.1),
    box('No.J$99000012345', 0.6, 0.2),
    ...grid([
      ['产品名称', '牛-胴体'],
      ['生产日期', '2026-12-16'],
    ]),
  ])
  assert.deepEqual([b.kind, b.no, b.date], ['肉品品质检验合格证', 'JS99000012345', '2026-12-16'])
})
test('报告上的实测结果按列取，页脚不会混进来', () => {
  const p = parseProof([
    box('产品出厂检验报告', 0.3, 0.1),
    ...grid([
      ['检测项目', '实测值', '单位', '判定'],
      ['甲', '130', 'ug/kg', '合格'],
      ['乙', '末检出', 'μg/kg', '合格'],
      ['说明', '仅对来样负责', '', ''],
    ]),
  ])
  assert.deepEqual(p.results, [
    { item: '甲', value: '130', unit: 'μg/kg' },
    { item: '乙', value: '未检出', unit: 'μg/kg' },
  ])
})
test('结果表里有一格没扫到，标出来给人看，不能整张表丢掉', () => {
  const p = parseProof([
    box('产品出厂检验报告', 0.3, 0.1),
    ...grid([
      ['检测项目', '实测值', '单位', '判定'],
      ['甲', '', 'μg/kg', '合格'],
      ['乙', '3', 'μg/kg', '合格'],
    ]),
  ])
  assert.deepEqual(
    p.results.map((r) => r.value),
    ['没读到', '3'],
  )
})
test('送货单按列取，缺单位就留空，不错位', () => {
  const s = parseSlip([
    box('单号：No.0002317', 0.7, 0.2),
    box('送货日期：2026年12月17日', 0.1, 0.25),
    ...grid([
      ['品名', '规格', '数量', '单位'],
      ['面粉', '25kg/袋', '30', '袋'],
      ['猪肉', '', '50', ''],
      ['合计', '', '', ''],
    ]),
  ])
  assert.equal(s.no, '0002317')
  assert.equal(s.date, '2026-12-17')
  assert.deepEqual(
    s.lines.map((l) => [l.name, l.spec, l.qty, l.unit]),
    [
      ['面粉', '25kg/袋', '30', '袋'],
      ['猪肉', '', '50', ''],
    ],
  )
})
test('标准文件按条切开，限量由程序比', async () => {
  await std.add(
    '示例.md',
    readFileSync(new URL('../server/sample-standard.md', import.meta.url), 'utf8'),
    '示例',
  )
  const line = { id: '1', kind: '出厂检验报告', cat: '冻品', name: '冻鸡腿' }
  const v = (item, value, unit = 'μg/kg', l = line) => std.judge(l, { item, value, unit }).verdict
  assert.equal(v('示例兽药A', '130'), '超过')
  assert.equal(v('示例兽药A', '100'), '没超过')
  const soy = { ...line, cat: '粮油调料', name: '酱油' }
  assert.equal(v('示例防腐剂A', '1.3', 'g/kg', soy), '超过')
  assert.equal(v('示例防腐剂A', '0.6', 'g/kg', soy), '没超过')
  assert.equal(v('示例防腐剂A', '1.3', 'g/kg'), '没有标准', '别的类别不能套用')
  assert.equal(v('示例兽药A', '0.13', 'mg/kg'), '超过')
  assert.equal(v('示例兽药A', '<50'), '没超过')
  assert.equal(v('示例兽药A', '<200'), '要人看')
  assert.equal(v('示例兽药A', '130', '%'), '要人看')
  assert.equal(v('示例兽药A', '偏高'), '要人看')
  assert.equal(v('示例兽药B', '未检出'), '没超过')
  assert.equal(v('示例兽药B', '1'), '超过')
  assert.equal(v('示例兽药C', '1'), '没有标准')
  assert.equal(v('示例兽苭A', '130'), '要人看', '认错一个字不能当成没有标准放过去')
  assert.equal(v('示例兽药A', '130', 'μg/kg', { ...line, cat: '水产', name: '鲈鱼' }), '没有标准')
})
test('没开本地模型也能用关键词查；不相干的不硬凑', async () => {
  assert.equal((await std.search({ q: '鲜肉的检疫证明' })).hits[0].title, '三、鲜肉')
  assert.deepEqual((await std.search({ q: '食堂几点开门' })).hits, [])
})
test('条文里写"不得超过"的也能取出限量', () => {
  const [l] = std.limitsOf({ text: '恩诺残留量不得超过 0.1 mg/kg。' })
  assert.deepEqual([l.item, l.max, l.unit], ['恩诺', 0.1, 'mg/kg'])
})
test('写飞书文档：正文走标准输入，特殊符号转义', async () => {
  const r = await lark.writeDoc({
    title: '记录',
    blocks: [
      { text: '<b>a*b' },
      {
        table: [
          ['甲|乙', '1'],
          ['x', ''],
        ],
      },
    ],
  })
  assert.equal(r.url, 'https://x.feishu.cn/docx/a')
  const last = JSON.parse(readFileSync(join(dir, 'calls'), 'utf8').trim().split('\n').at(-1))
  assert.ok(last.args.includes('bot'))
  assert.match(last.input, /\\<b>a\\\*b/)
  assert.match(last.input, /甲\\\|乙/)
})
test('飞书权限没开时，说清楚缺什么并给开通网址', async () => {
  await assert.rejects(lark.makeTable(['甲']), (e) => {
    assert.match(e.message, /还没开通权限：docx:document/)
    assert.match(e.link, /^https:\/\/open\.feishu\.cn\//)
    return true
  })
  await assert.rejects(lark.readDoc('https://evil.example/docx/a'), /飞书文档的网址/)
  assert.equal((await lark.readDoc('https://x.feishu.cn/docx/abc')).body, '## 一\n凭证收货')
})

// 版式照着真实单据的样子，内容全是编的
test('合格证截图没有标题，编号在右上角，也能读出来', () => {
  const box = (t, x, y, w = 0.2) => ({ t, x, y, w, h: 0.02 })
  const got = parseProof([
    box('AB 0000123', 0.62, 0.43),
    box('承诺依据：', 0.15, 0.59),
    box('产品名称：示例青菜', 0.15, 0.72),
    box('生产者盖章或签名：示例合作社', 0.15, 0.77, 0.46),
    box('开具日期：2026年/12月16日', 0.15, 0.86, 0.5),
  ])
  assert.deepEqual(
    [got.kind, got.no, got.name, got.maker, got.date],
    ['承诺达标合格证', 'AB0000123', '示例青菜', '示例合作社', '2026-12-16'],
  )
})
test('结果表一格占几行，结果归到最近的项目；几个平行样都留着', () => {
  const box = (t, x, y, w = 0.08) => ({ t, x, y, w, h: 0.02 })
  const got = parseProof([
    box('示例食品有限公司', 0.3, 0.04, 0.4),
    box('产品出厂检验报告', 0.35, 0.08, 0.3),
    box('检验项目', 0.2, 0.25),
    box('单位', 0.36, 0.25, 0.04),
    box('技术要求', 0.57, 0.26),
    box('检验', 0.83, 0.25, 0.04),
    box('结果', 0.83, 0.27, 0.04),
    box('示例项目', 0.2, 0.36),
    box('很长的要求第一行', 0.45, 0.35, 0.3),
    box('第二行', 0.45, 0.37, 0.3),
    box('符合', 0.83, 0.36, 0.04),
    box('示例菌', 0.2, 0.5),
    box('CFU/g', 0.35, 0.5, 0.06),
    box('<10，', 0.83, 0.48, 0.05),
    box('<10', 0.83, 0.5, 0.05),
    box('检验结论', 0.14, 0.8, 0.09),
  ])
  assert.equal(got.maker, '示例食品有限公司')
  assert.deepEqual(got.results, [
    { item: '示例项目', value: '符合', unit: '' },
    { item: '示例菌', value: '<10、<10', unit: 'CFU/g' },
  ])
})

test('销售单缺品名表头时按包装规格找商品，保留型号并区分数量和单价', () => {
  const sale = [
    box('示例公司销售单', 0.2, 0.08),
    box('单据编号：XS-0012', 0.5, 0.15),
    box('发单日期：2026-12-13', 0.1, 0.15),
    ...grid([
      ['不清楚', '单位', '数量', '单价'],
      ['冻虾仁71/90 10kg/箱', 'kg', '100', '40.5'],
      ['方腿 1.8kg×4/箱', '块', '模糊', '24.5'],
    ]),
  ]
  const data = parseSlip(sale)
  assert.equal(data.no, 'XS-0012')
  assert.equal(data.date, '2026-12-13')
  assert.equal(data.supplier, '示例公司')
  assert.deepEqual(
    data.lines.map((l) => [l.name, l.spec, l.qty, l.unit, l.made]),
    [
      ['冻虾仁71/90', '10kg/箱', '100', 'kg', ''],
      ['方腿', '1.8kg×4/箱', '', '块', ''],
    ],
  )
  assert.equal(parseSlip(sale.slice(-8)).lines.length, 0)
})
test('条码送货单识别箱数，手写月日不当作生产日期', () => {
  const data = parseSlip(
    grid([
      ['6900000000001', '鸡精1000g*10', '3箱', '9.11'],
      ['6900000000002', '生抽4.9L*2', '2箱', '10.18'],
    ]),
  )
  assert.deepEqual(
    data.lines.map((l) => [l.name, l.qty, l.unit, l.made]),
    [
      ['鸡精', '3', '箱', ''],
      ['生抽', '2', '箱', ''],
    ],
  )
})
