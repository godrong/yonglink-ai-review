import test from 'node:test'
import assert from 'node:assert/strict'
import {
  addCompared,
  check,
  fits,
  guessCategory,
  open,
  points,
  review,
  slotState,
  tableRows,
  toSupplier,
} from '../src/data/receiving.ts'

const report = (date, v = {}) => ({ kind: '出厂检验报告', no: 'R-201', name: '面粉', date, ...v })
const third = (v = {}) => report('2026-03-01', { kind: '第三方检测报告', no: 'T-9', ...v })
const cert = (no, date, v = {}) => ({ kind: '承诺达标合格证', no, name: '小青菜', date, ...v })
const line = (proofs = [], v = {}) => ({
  id: '1',
  cat: '粮油调料',
  name: '面粉',
  spec: '25kg/袋',
  qty: '30',
  unit: '袋',
  made: '2026-11-20',
  proofs,
  ...v,
})
const note = (id, lines, v = {}) => ({
  id,
  no: 'NO-' + id,
  sid: 'S005',
  date: '2026-12-17',
  source: '供应商上传',
  entry: '手工填写',
  lines,
  issues: [],
  status: '待人审',
  updated: '',
  rev: 0,
  versions: [],
  notices: [],
  ...v,
})
const flour = (proof, v) => line([proof, third()], v)
const green = (proof) => line([proof], { cat: '蔬菜', name: '小青菜', made: '' })
const frozen = (proofs) => line(proofs, { cat: '冻品', name: '冻鸡腿' })
const meat = (proofs) => line(proofs, { cat: '鲜肉', name: '猪前腿肉' })
const quarantine = (name, v = {}) => ({
  kind: '动物检疫证明',
  no: 'Q1',
  name,
  date: '2026-12-16',
  ...v,
})
const quality = (v = {}) => ({
  kind: '肉品品质检验合格证',
  no: 'SL1',
  name: '猪-胴体',
  date: '2026-11-20',
  ...v,
})
// 第三方报告固定有一条提示，比较时去掉
const levels = (n, all = []) =>
  check(n, all)
    .filter((i) => !i.key.includes('|annual|'))
    .map((i) => i.level)
const at = '2026-12-17 15:00:00'

import { merge, mergeNote } from '../src/data/merge.ts'
test('手机和电脑同时改一张草稿，各改各的都留下', () => {
  const base = {
    no: '1',
    lines: [
      { id: '1', qty: '50', proofs: [] },
      { id: '2', qty: '8' },
    ],
  }
  const pc = { no: '1', lines: [{ id: '1', qty: '55', proofs: [] }] }
  const phone = {
    no: '1',
    lines: [{ id: '1', qty: '50', proofs: [{ kind: '检疫' }] }, { id: '2', qty: '8' }, { id: '3' }],
  }
  assert.deepEqual(merge(base, pc, phone), {
    no: '1',
    lines: [{ id: '1', qty: '55', proofs: [{ kind: '检疫' }] }, { id: '3' }],
  })
  assert.equal(merge({ a: '1' }, { a: '2' }, { a: '3' }).a, '2')
})
test('粮油要两份：出厂检验报告和第三方检测报告', () => {
  const n = review(note('a', [line()]), [], at)
  assert.equal(n.status, '待补材料', '没交齐和交错了是两回事')
  assert.match(n.returned.reason, /面粉：缺出厂检验报告/)
  assert.match(n.returned.reason, /面粉：缺第三方检测报告/)
})
test('鲜肉要两张证：动物检疫证明和肉品品质检验合格证', () => {
  assert.deepEqual(
    check(note('a', [meat([])]), []).map((i) => i.kind),
    ['动物检疫证明', '肉品品质检验合格证'],
  )
  assert.deepEqual(levels(note('a', [meat([quarantine('猪-胴体'), quality()])])), [])
})
test('鲜肉的证只比是不是同一种动物；品质检验证的生产日期要和货一致', () => {
  const beef = check(note('a', [meat([quarantine('牛-胴体'), quality()])]), [])
  assert.deepEqual(
    beef.map((i) => [i.level, i.kind]),
    [['疑点', '动物检疫证明']],
  )
  const old = check(note('a', [meat([quarantine('猪-胴体'), quality({ date: '2026-11-19' })])]), [])
  assert.deepEqual(
    old.map((i) => [i.level, i.kind]),
    [['退回', '肉品品质检验合格证']],
  )
})
test('原料、冻品只要求本批出厂检验报告，检疫证明不能替代', () => {
  for (const cat of ['原料', '冻品']) {
    const single = (proofs) => note('a', [line(proofs, { cat })])
    const missing = check(single([]), [])
    assert.deepEqual(
      missing.map((i) => [i.level, i.kind]),
      [['待补', '出厂检验报告']],
    )
    assert.deepEqual(levels(single([report('2026-11-20')])), [])
    assert.deepEqual(levels(single([report('2026-11-12')])), ['退回'])
  }
  assert.ok(
    check(note('a', [frozen([quarantine('鸡-分割')])]), []).some(
      (i) => i.level === '待补' && i.kind === '出厂检验报告',
    ),
  )
})
test('超过内部标准是疑点，不告诉供应商；写了核实或重新提交后不丢', () => {
  const n = review(note('a', [flour(report('2026-11-20'))]), [], at)
  const limits = (x) => x.issues.filter((i) => i.key.includes('|limit|'))
  const item = { line: '1', kind: '出厂检验报告', item: '甲', value: '1.3', unit: 'g/kg' }
  const out = { docs: 1, items: [{ ...item, limit: '1 g/kg', verdict: '超过' }], basis: {} }
  addCompared(n, out)
  assert.deepEqual(
    limits(n).map((i) => i.level),
    ['疑点'],
  )
  assert.match(limits(n)[0].text, /1\.3 g\/kg，标准限量 1 g\/kg/)
  assert.equal(toSupplier(n.issues).length, 0)
  limits(n)[0].remark = '已复检'
  addCompared(n, out)
  assert.equal(limits(n).length, 1)
  assert.equal(open(n.issues).length, 0)
  assert.equal(limits(review(n, [], at))[0].remark, '已复检')
  // 换了报告，旧的比对结果就作废
  const next = structuredClone(n)
  next.lines[0].proofs[0].no = 'R-202'
  assert.equal(limits(review(next, [], at)).length, 0)
})
test('蔬菜、水果、水产只要合格证；类别没选要退回', () => {
  for (const cat of ['蔬菜', '水果', '水产'])
    assert.deepEqual(
      check(note('a', [line([], { cat })]), []).map((i) => i.kind),
      ['承诺达标合格证'],
    )
  assert.deepEqual(levels(note('a', [line([], { cat: '' })])), ['退回'])
})
test('按品名猜类别，猜不出就留空', () => {
  const g = (...v) => v.map(guessCategory)
  assert.deepEqual(g('大米', '面粉', '酱油', '菜籽油', '鸡精'), Array(5).fill('粮油调料'))
  assert.deepEqual(g('猪前腿肉', '鸡胸肉', '冻鸡腿', '冻虾仁'), ['鲜肉', '鲜肉', '冻品', '冻品'])
  assert.deepEqual(g('鲈鱼', '苹果', '小青菜', '土豆', '西红柿', '玉米'), [
    '水产',
    '水果',
    '蔬菜',
    '蔬菜',
    '蔬菜',
    '',
  ])
  assert.deepEqual(g('鸡蛋', ''), ['', ''])
})
test('每种材料的状态分开算', () => {
  const l = line([report('2025-11-20')])
  const issues = check(note('a', [l]), [])
  assert.deepEqual(
    ['出厂检验报告', '第三方检测报告', '动物检疫证明'].map((k) => slotState(l, k, issues)),
    ['退回', '缺', '不需要'],
  )
})
test('报告和货是同一天生产的，没有问题，但仍然要人审', () => {
  const n = review(note('a', [flour(report('2026-11-20'))]), [], at)
  assert.deepEqual(levels(n), [])
  assert.equal(n.status, '待人审')
})
test('机审退回时发一条通知，短信里不写具体问题', () => {
  const n = review(note('a', [line()]), [], at)
  assert.equal(n.notices.length, 1)
  assert.doesNotMatch(n.notices[0].text, /面粉|报告/)
})
test('去年的报告退回', () => {
  const [i] = check(note('a', [flour(report('2025-11-20'))]), [])
  assert.equal(i.level, '退回')
  assert.match(i.text, /2025-11-20/)
})
test('第三方检测报告不比生产日期，只提示看有效期', () => {
  const issues = check(note('a', [flour(report('2026-11-20'))]), [])
  assert.deepEqual(
    issues.map((i) => i.level),
    ['提示'],
  )
})
test('品名、数量、生产日期没填，退回', () => {
  const n = note('a', [flour(report('2026-11-20'), { name: '', qty: '', made: '' })])
  assert.deepEqual(levels(n), ['退回', '退回'])
})
test('材料编号或日期没填，退回，不当作通过', () => {
  assert.deepEqual(levels(note('a', [green(cert('', '2026-12-16'))])), ['退回'])
  assert.deepEqual(levels(note('a', [green(cert('0000123', ''))])), ['退回'])
})
test('合格证同号不同日期，是疑点，不直接退给供应商', () => {
  const old = note('old', [green(cert('0000123', '2026-12-09'))])
  const n = review(note('a', [green(cert(' 0000123', '2026-12-16'))]), [old], at)
  assert.deepEqual(
    n.issues.map((i) => i.level),
    ['疑点'],
  )
  assert.equal(n.issues[0].past.proof.date, '2026-12-09')
  assert.equal(n.status, '待人审')
  assert.equal(n.returned, undefined)
})
test('开头的 0 不能去掉，别的供应商同号不算', () => {
  const short = note('old', [green(cert('123', '2026-12-09'))])
  const other = note('old', [green(cert('0000123', '2026-12-09'))], { sid: 'S003' })
  assert.deepEqual(levels(note('a', [green(cert('0000123', '2026-12-16'))]), [short, other]), [])
})
test('合格证同号同日期用在两张送货单上，只提示', () => {
  const old = note('old', [green(cert('0000207', '2026-12-16'))])
  const n = note('a', [green(cert('0000207', '2026-12-16'))])
  assert.deepEqual(levels(n, [old]), ['提示'])
  assert.deepEqual(open(check(n, [old])), [])
})
test('同一份出厂报告用在多次送货上是正常的', () => {
  const old = note('old', [flour(report('2026-11-20'))])
  assert.deepEqual(levels(note('a', [flour(report('2026-11-20'))]), [old]), [])
})
test('退回后只改日期、编号不变，是疑点', () => {
  const versions = [{ at, reason: '', lines: [flour(report('2025-11-20'))] }]
  const n = note('a', [flour(report('2026-11-20'))], { versions })
  assert.deepEqual(levels(n, [n]), ['疑点'])
})
test('品名对不上是疑点；材料写得更全不算', () => {
  assert.deepEqual(levels(note('a', [flour(report('2026-11-20', { name: '酱油' }))])), ['疑点'])
  assert.deepEqual(levels(note('a', [flour(report('2026-11-20', { name: '高筋面粉' }))])), [])
})
test('写了核实结论才算处理完，重新机审后结论还在', () => {
  const old = note('old', [green(cert('0000123', '2026-12-09'))])
  const n = review(note('a', [green(cert('0000123', '2026-12-16'))]), [old], at)
  assert.equal(open(n.issues).length, 1)
  n.issues[0].remark = '已看过原件'
  assert.equal(open(review(n, [old], at).issues).length, 0)
  n.lines[0].proofs[0].date = '2026-12-15'
  assert.equal(open(review(n, [old], at).issues).length, 1)
})
test('没通过的也写进表格，一个商品一行，改过后行标识不变', () => {
  const n = review(note('a', [line(), flour(report('2026-11-20'), { id: '2' })]), [], at)
  const rows = tableRows(n, '示例供应商')
  assert.deepEqual(
    rows.map((r) => r.key),
    ['a#1', 'a#2'],
  )
  assert.deepEqual(
    rows.map((r) => r.fields['机审结果']),
    ['待补', '通过，有提示'],
  )
  assert.equal(rows[0].fields['审核状态'], '待补材料')
  n.lines[0].proofs = [report('2026-11-20'), third()]
  assert.equal(tableRows(review(n, [], at), '')[0].key, 'a#1')
})

test('厂检报告本来就没印编号的不退回，只提示', () => {
  const n = review(note('a', [flour(report('2026-11-20', { no: '' }))]), [], at)
  assert.equal(n.status, '待人审')
  assert(n.issues.some((i) => i.level === '提示' && /没有编号/.test(i.text)))
})

const seen = (v) => ({ clear: true, stamp: true, verdict: '合格', ...v })
const judged = (v, kind = '出厂检验报告') => {
  const l = flour(report('2026-11-20', { seen: v && seen(v) }))
  const issues = check(note('S', [l]), [])
  return { issues, list: points(l, kind, issues, {}) }
}
const state = (r, name) => r.list.find((p) => p.name === name)?.state
test('每张材料逐项对照：全对才算符合标准', () => {
  const r = judged({})
  assert.equal(fits(r.list), '符合')
  assert.equal(toSupplier(r.issues).length, 0)
})
test('结论不合格、拍糊的当场退回；没章、没结论的交给人看，不告诉供应商', () => {
  const bad = judged({ verdict: '不合格' })
  assert.equal(state(bad, '检验结论'), '不符合')
  assert.match(toSupplier(bad.issues)[0].text, /不合格/)
  const readable = judged({ clear: false })
  assert.equal(state(readable, '图片清楚'), '要人看', '发虚但读得出来的，不退')
  assert.equal(toSupplier(readable.issues).length, 0)
  const l0 = flour(report('', { name: '', seen: seen({ clear: false }) }))
  const lost = check(note('S', [l0]), [])
  const blur = { issues: lost, list: points(l0, '出厂检验报告', lost, {}) }
  assert.equal(state(blur, '图片清楚'), '不符合')
  assert.equal(state(blur, '盖章'), undefined, '看不清就不判断有没有章')
  for (const v of [{ stamp: false }, { verdict: '' }]) {
    const r = judged(v)
    assert.equal(fits(r.list), '要人看')
    assert.equal(toSupplier(r.issues).length, 0)
    r.issues.forEach((i) => (i.remark = '已看原件'))
    const l = flour(report('2026-11-20', { seen: seen(v) }))
    assert.equal(fits(points(l, '出厂检验报告', r.issues, {})), '符合')
  }
})
test('手工填的没有识别信息，不假装查过', () => {
  const r = judged(undefined)
  assert.equal(state(r, '图片清楚'), '要人看')
  assert.equal(state(r, '盖章'), '要人看')
  assert.equal(toSupplier(r.issues).length, 0)
})
test('日期对不上、超过内部标准，都算不符合；内部标准只在审核端出现', () => {
  const l = flour(report('2025-11-20', { seen: seen() }))
  assert.equal(fits(points(l, '出厂检验报告', check(note('D', [l]), []))), '不符合')
  const t = third({ seen: seen(), results: [{ item: '示例防腐剂A', value: '1.3', unit: 'g/kg' }] })
  const x = line([report('2026-11-20', { seen: seen() }), t])
  const n = note('L', [x])
  n.issues = check(n, [])
  const inner = () => points(x, t.kind, n.issues, { compared: n.compared })
  assert.equal(inner().find((p) => p.name === '检测数值').state, '要人看', '还没比对')
  const item = { line: '1', kind: t.kind, item: '示例防腐剂A', value: '1.3', unit: 'g/kg' }
  addCompared(n, { docs: 1, items: [{ ...item, limit: '1 g/kg', verdict: '超过' }], basis: {} })
  assert.equal(inner().find((p) => p.name === '检测数值').state, '不符合')
  assert.equal(fits(points(x, t.kind, n.issues)), '符合')
})
test('图不太清楚但读到不合格，照样退回', () => {
  const r = judged({ clear: false, verdict: '不合格' })
  assert.equal(state(r, '检验结论'), '不符合')
  assert.match(
    toSupplier(r.issues)
      .map((i) => i.text)
      .join(),
    /不合格/,
  )
})
test('审核通过的同时别的窗口更新了这张单，通过不会丢；供应商刚重交的，旧结论不套用', () => {
  const before = note('M', [green(cert('1', '2026-12-16'))], { rev: 3 })
  const mine = { ...before, status: '已通过', reviewed: { at: 'x', remark: '' }, rev: 4 }
  const wrote = { ...before, feishu: { rev: 3, at: 'y' } }
  const both = mergeNote(before, mine, wrote)
  assert.equal(both.status, '已通过')
  assert.deepEqual(both.feishu, wrote.feishu)
  const again = { ...before, versions: [{ at: 'z', lines: before.lines }], rev: 4 }
  assert.equal(mergeNote(before, mine, again), again)
  const returned = { ...before, status: '待供应商修改', rev: 4 }
  assert.equal(mergeNote(before, mine, returned), returned)
  assert.equal(mergeNote(before, mine, { ...before, stocked: 'now', rev: 4 }).rev, 5)
  // 同一种材料有两个问题，不能并成一个
  const two = [
    { key: 'a', kind: '出厂检验报告' },
    { key: 'b', kind: '出厂检验报告' },
  ]
  const noted = [{ ...two[0], remark: '看过' }, two[1]]
  const other = [two[0], { ...two[1], remark: '没事' }]
  assert.deepEqual(merge(two, noted, other), [noted[0], other[1]])
})
