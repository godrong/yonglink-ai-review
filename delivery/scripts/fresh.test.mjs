import test from 'node:test'
import assert from 'node:assert/strict'
import { bindFresh, editFresh, displayNote, freshKinds } from '../src/data/fresh.ts'
import { check, needed, review, tableRows } from '../src/data/receiving.ts'
const made = '2026-12-16'
const row = (id, extra = {}) => ({
  id: String(id),
  cat: '鲜肉',
  name: '鲜猪肉' + id,
  spec: '',
  made,
  qty: '5',
  unit: 'kg',
  proofs: [],
  ...extra,
})
const batch = () => ({
  id: '1',
  lines: Array.from({ length: 6 }, (_, i) => row(i + 1)),
  issues: [],
  versions: [],
  notices: [],
})
const pair = () => freshKinds.map((kind, i) => ({ kind, date: made, name: '猪-胴体', no: 'P' + i }))
const missing = (n) => check(n, []).filter((i) => i.level === '待补')
test('同单六项鲜肉只交两证，跨页不重复，导出留有来源', () => {
  const n = batch()
  n.lines[1].pageKey = 'page2'
  assert.equal(missing(n).length, 2)
  n.lines[0].proofs = pair()
  const saved = review(n, [], '2026-12-17')
  assert.equal(saved.lines.flatMap((l) => l.proofs).length, 2)
  assert.equal(missing(saved).length, 0)
  assert.equal(saved.lines[5].freshOwner, '1')
  assert.match(JSON.stringify(tableRows(saved, '示例')[1]), /同批共用/)
  assert.equal(missing(batch()).length, 2)
})
test('冻肉、预包装、原料、独立批次与不同生产日期分别提交', () => {
  const n = batch()
  n.lines[0].proofs = pair()
  n.lines.push(
    row(7, { name: '冻猪肉' }),
    row(8, { cat: '冻品' }),
    row(9, { cat: '原料' }),
    row(10, { prepacked: true }),
    row(11, { name: '预包装猪肉' }),
    row(12, { made: '2026-12-15' }),
    row(13, { separateBatch: true }),
  )
  assert.equal(missing(n).length, 11)
  assert.equal(missing(n).filter((i) => i.kind === '出厂检验报告').length, 3)
  assert.deepEqual(
    bindFresh(n.lines)
      .slice(6)
      .map((l) => needed(l).length),
    [1, 1, 1, 2, 2, 2, 2],
  )
})
test('首项改预包装、删除或改日期，原批仍保留两证', () => {
  for (const change of [
    (n) => (n.lines[0].prepacked = true),
    (n) => n.lines.shift(),
    (n) => (n.lines[0].made = '2026-12-15'),
    (n) => (n.lines[0].cat = '冻品'),
    (n) => (n.lines[0].name = '冷冻肉'),
  ]) {
    const n = batch()
    n.lines[0].proofs = pair()
    editFresh(n, change)
    assert.equal(n.lines.find((l) => l.id === '2').proofs.length, 2)
    assert.equal(n.lines.flatMap((l) => l.proofs).length, 2)
  }
})
test('历史单据缺件按组展示，已有不同编号的两证不能覆盖', () => {
  const n = batch()
  n.issues = n.lines.flatMap((l) => missing({ ...n, lines: [l] }))
  assert.equal(displayNote(n).issues.length, 2)
  n.lines[0].proofs = pair()
  n.lines[1].proofs = pair()
  n.lines[1].proofs[0].no = '另一批'
  assert.equal(bindFresh(n.lines).flatMap((l) => l.proofs).length, 4)
})
test('共用证明与其他商品动物种类不一致时提醒复核', () => {
  const n = batch()
  n.lines[0].proofs = pair()
  n.lines[1].name = '鲜牛肉'
  assert.ok(check(n, []).some((i) => i.text.includes('鲜牛肉')))
})
