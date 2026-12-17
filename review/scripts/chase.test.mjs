import test from 'node:test'
import assert from 'node:assert/strict'
import { arrive, chase, groupText } from '../src/data/chase.ts'
import { learn, similar } from '../src/data/archive.ts'
import { check, open, review, toSupplier } from '../src/data/receiving.ts'

const cert = (v = {}) => ({
  kind: '承诺达标合格证',
  no: '0000301',
  name: '小青菜',
  date: '2026-12-16',
  ...v,
})
const note = (proofs, v = {}) => ({
  id: 'a',
  no: '0004521',
  sid: 'S005',
  date: '2026-12-17',
  source: '供应商上传',
  entry: '手工填写',
  lines: [
    { id: '1', cat: '蔬菜', name: '小青菜', spec: '', qty: '50', unit: '公斤', made: '', proofs },
  ],
  issues: [],
  status: '待人审',
  updated: '',
  rev: 0,
  versions: [],
  notices: [],
  ...v,
})
const t = (s) => new Date('2026-12-' + s).getTime()
const at = (n, time) => chase(n, t(time))

test('没交齐：货到之前只提醒一次，货到了马上催，再按时催，第二天转人工', () => {
  const n = review(note([]), [], '2026-12-17 08:00:00')
  assert.equal(n.status, '待补材料')
  assert.equal(n.notices.length, 1)
  assert.equal(at(n, '17T15:00').due, false, '货没到不追着催')
  arrive(n, '2026-12-17 09:00:00')
  assert.equal(n.notices.length, 2)
  assert.match(n.notices[1].text, /货已经到了/)
  assert.equal(at(n, '17T10:59').due, false)
  assert.equal(at(n, '17T10:59').next, t('17T11:00'))
  assert.equal(at(n, '17T11:00').due, true)
  n.notices.push({ at: '2026-12-17 11:00:10', text: '' })
  assert.equal(at(n, '17T12:00').due, false, '催过就等下一次')
  assert.equal(at(n, '17T17:00').due, true)
  assert.equal(at(n, '17T21:00').due, false, '晚上不打扰')
  assert.equal(at(n, '18T08:59').call, false)
  assert.equal(at(n, '18T09:00').call, true)
  assert.equal(at(n, '18T09:00').due, false, '该打电话了，不再自动催')
})
test('晚上到的货，第二天早上七点再催', () => {
  const n = review(note([]), [], '2026-12-17 08:00:00')
  arrive(n, '2026-12-17 19:00:00')
  assert.equal(at(n, '17T19:30').next, t('18T07:00'))
})
test('交错了退回的，不等货到也按时催；改好了就停', () => {
  const n = review(note([cert({ date: '' })]), [], '2026-12-17 09:00:00')
  assert.equal(n.status, '待供应商修改')
  assert.equal(at(n, '17T11:00').due, true)
  n.status = '待人审'
  assert.equal(at(n, '17T11:00'), undefined)
})
test('群消息把同一家的几张单合在一起', () => {
  const a = review(note([]), [], '2026-12-17 08:00:00')
  const b = { ...a, id: 'b', no: '0004522', stocked: '2026-12-17 09:00:00' }
  const text = groupText([a, b], 'https://example.test/u')
  assert.match(text, /有 2 张送货单/)
  assert.match(text, /0004522（货已到），还差材料：\n小青菜：缺承诺达标合格证/)
  assert.match(text, /https:\/\/example\.test\/u$/)
})

const makers = (n, facts = []) =>
  check(n, [], { name: '示例蔬菜供应商', facts }).filter((i) => i.key.includes('|maker|'))
test('来源：是供应商自己或登记过的才算对得上', () => {
  assert.equal(makers(note([cert({ maker: '示例蔬菜供应商' })])).length, 0)
  const n = note([cert({ maker: '示例合作社（东）' })])
  const found = makers(n)
  assert.equal(found[0].level, '疑点')
  assert.equal(toSupplier(found).length, 0, '不告诉供应商')
  const link = { type: '货源', sid: 'S005', name: '示例合作社(东)', basis: '授权书' }
  assert.equal(makers(n, [link]).length, 0, '括号写法不同算同一家')
  assert.equal(makers(n, [{ ...link, sid: 'S002' }]).length, 1, '别家登记的不算')
  assert.equal(makers(n, [{ ...link, name: '示例合作社' }]).length, 1, '少几个字不算同一家')
  assert.equal(check(n, []).length, 0, '供应商那边不查来源')
})
test('检测报告上没写单位是疑点，合格证没读到单位不算', () => {
  const n = note([])
  n.lines[0].proofs = [cert(), { ...cert(), kind: '第三方检测报告' }]
  assert.deepEqual(
    makers(n).map((i) => i.kind),
    ['第三方检测报告'],
  )
})
test('证照在送货那天已经过期是疑点', () => {
  const facts = [
    { type: '证照', sid: 'S005', kind: '食品经营许可证', until: '2026-12-16' },
    { type: '证照', sid: 'S005', kind: '营业执照', until: '' },
  ]
  const found = check(note([cert()]), [], { name: '', facts })
  assert.equal(found.length, 1)
  assert.match(found[0].text, /食品经营许可证已在 2026-12-16 到期/)
})
test('人审结论留成案例，下次同类问题能查到', () => {
  const who = { name: '示例蔬菜供应商', facts: [] }
  const n = review(note([cert({ maker: '示例合作社' })]), [], '2026-12-17 08:00:00', who)
  assert.equal(n.status, '待人审')
  const [back] = learn(n, false, '2026-12-17 09:00:00', [])
  assert.equal(back.end, '退回')
  n.issues[0].remark = '看过授权书'
  assert.equal(open(n.issues).length, 0)
  const [ok] = learn(n, true, '2026-12-17 09:00:00', [])
  assert.deepEqual([ok.rule, ok.end, ok.say], ['maker', '核实没问题', '看过授权书'])
  assert.equal(learn(n, true, '', [ok]).length, 0, '不重复留')
  assert.equal(similar([ok], n.issues[0]).length, 1)
})

import { parseLicence } from '../server/licence.mjs'
test('证照只取单位、证号、到期日', () => {
  const box = (t, x, y) => ({ t, x, y, w: 0.1, h: 0.02 })
  const got = parseLicence([
    box('食品经营许可证', 0.4, 0.1),
    box('经营者名称', 0.1, 0.2),
    box('示例商行', 0.3, 0.2),
    box('法定代表人', 0.1, 0.25),
    box('某某', 0.3, 0.25),
    box('许可证编号:JY10000000000001', 0.1, 0.3),
    box('有效期至 2027年3月5日', 0.1, 0.4),
  ])
  assert.deepEqual(got, {
    kind: '食品经营许可证',
    name: '示例商行',
    no: 'JY10000000000001',
    until: '2027-03-05',
  })
})
