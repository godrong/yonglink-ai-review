import test from 'node:test'
import { expiryLabel } from './expiry-labels.mjs'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { timing, anniversary, shanghaiDay } from '../src/data/expiry.ts'
import { alertsService } from '../server/expiry.mjs'
const client = '00000000-0000-0000-0000-000000000001'
const chats = { 供应商: { 示例: 'supplier' }, 品控: 'qa', 采购负责人: 'purchase' }
const one = { id: '1', owner: '示例', title: '证照', basis: '到期', deadline: '2026-12-31' }
const now = Date.parse('2026-12-31T01:00:00Z')
const day = 86400000
function temp(t) {
  const dir = mkdtempSync(join(tmpdir(), 'yl-alert-test-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}
test('签发日滚动 12 个月，到期日含当天，按上海日期判断', () => {
  assert.equal(anniversary('2024-02-29'), '2025-02-28')
  assert.equal(anniversary('2026-02-29'), '')
  assert.equal(anniversary('2025-07-24'), '2026-07-24')
  assert.equal(shanghaiDay(Date.parse('2026-12-31T16:00Z')), '2027-01-01')
  for (const [days, level] of [
    [31, ''],
    [30, '30天'],
    [8, '30天'],
    [7, '7天'],
    [1, '7天'],
    [0, '当天'],
    [-1, '逾期'],
  ]) {
    assert.equal(timing(one, shanghaiDay(now - days * day)).level, level)
  }
  assert.equal(timing({ ...one, deadline: '' }, '2026-12-31').stage, '待核实')
  assert.equal(timing({ ...one, deadline: '', long: true }, '2026-12-31').level, '')
  assert.equal(timing({ ...one, basis: '复检' }, '2027-01-01').label, '复检逾期')
})
test('分级合并，同一群只收一次，重启不重复，换新和停止后旧提醒失效', async (t) => {
  const dir = temp(t)
  const sent = []
  const send = async (chat, text) => {
    sent.push([chat, text])
    return { data: { message_id: 'm' } }
  }
  const srv = alertsService(dir, chats, send)
  srv.sync({ client, rows: [one, one, { ...one, id: '2', title: '另一证照' }] })
  await srv.tick(now - 30 * day)
  assert.equal(sent.length, 1)
  assert.match(sent[0][1], /另一证照/)
  const restarted = alertsService(dir, chats, send)
  await restarted.tick(now - 29 * day)
  assert.equal(sent.length, 1)
  await restarted.tick(now - 7 * day)
  assert.deepEqual(
    sent.map((x) => x[0]),
    ['supplier', 'supplier', 'qa'],
  )
  await restarted.tick(now)
  await restarted.tick(now + day)
  assert.equal(sent.length, 8)
  assert.equal(sent.at(-1)[0], 'purchase')
  assert.throws(() => restarted.sync({ client: client.replace(/1$/, '2'), rows: [] }))
  restarted.sync({ client, rows: [{ ...one, deadline: '2027-12-31' }] })
  await restarted.tick(now + 2 * day)
  assert.equal(sent.length, 8)
  restarted.sync({ client, stop: true })
  await restarted.tick(now + 365 * day)
  assert.equal(sent.length, 8)
})
test('仅对明示失败重试，超时保留未知，接收人缺失不误发', async (t) => {
  let n = 0
  const srv = alertsService(temp(t), { 品控: 'qa' }, async () => {
    n++
    if (n === 1) throw Object.assign(new Error(), { code: 400 })
    throw Error('timeout')
  })
  srv.sync({ client, rows: [one] })
  await srv.tick(now)
  await srv.tick(now + 60000)
  assert.equal(n, 1)
  await srv.tick(now + 3600000)
  await srv.tick(now + 7200000)
  assert.equal(n, 2)
  assert.deepEqual(
    srv.status(client, '2026-12-31').records[0].events.map((e) => e.status),
    ['缺接收群', '结果未知'],
  )
})

test('仅接受原件明确到期栏，过滤无关日期、非法日期及冲突行', () => {
  const box = (t, x = 0.1, y = 0.4) => ({ t, x, y, w: 0.2, h: 0.03 })
  const result = expiryLabel([
    box('签发日期 2023-01-03', 0.1, 0.1),
    box('有效期至'),
    box('2027年 1月 3日', 0.33),
  ])
  assert.equal(result.until, '2027-01-03')
  assert.ok(result.box[0] < 10 && result.box[0] + result.box[2] > 53)
  for (const t of [
    '营业期限 2020-02-01 至长期',
    '有效期至 2026-02-29',
    '签发日期 2025-01-01',
    '营业期限 2024-01-01',
  ])
    assert.equal(expiryLabel([box(t)]), undefined)
  assert.equal(
    expiryLabel([box('有效期至 2027-01-03'), box('有效期至 2029-01-03', 0.1, 0.7)]),
    undefined,
  )
})
test('切换报告或重新打开演示页不覆盖先前开启的清单', (t) => {
  const srv = alertsService(temp(t), chats, async () => {})
  const scope = 'yl-review-v1--123'
  srv.sync({ client, scope, rows: [one] })
  assert.throws(() => srv.sync({ client, scope: 'archive', rows: [] }), /其他报告/)
  assert.throws(() => srv.sync({ client, scope: 'yl-review-v1-45', rows: [one] }), /其他报告/)
  assert.equal(srv.status(client).scope, scope)
  assert.equal(srv.status(client).records.length, 1)
  srv.sync({ client, stop: true })
  assert.equal(srv.sync({ client, scope: 'yl-review-v1-45', rows: [one] }).active, true)
})
