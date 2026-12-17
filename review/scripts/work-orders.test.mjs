import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { submit, forSupplier, tableRows } from '../src/data/receiving.ts'
import { load, reset, handIn, sync } from '../server/store.mjs'

const draft = {
  id: '',
  no: 'TEST-001',
  sid: 'S002',
  date: '2026-12-13',
  entry: '手工填写',
  file: { key: '/samples/a.png' },
  extraPages: [{ key: '/samples/b.png' }, { key: '/samples/c.png' }],
  lines: ['面粉', '鸡精'].map((name, i) => ({
    id: String(i + 1),
    cat: '原料',
    name,
    spec: '',
    qty: '1',
    unit: '箱',
    made: '2026-12-01',
    proofs: [],
  })),
}
const send = (data, old, all = []) => submit(data, old, all, '2026-12-17 08:01:02', '供应商上传')
test('首次提交仅建一张工单，重复交单、换号和跨供应商同号分别处理', () => {
  const first = send(draft)
  assert.match(first.id, /^GD-20261217-[A-F0-9]{12}$/)
  assert.equal(first.status, '待补材料')
  assert.throws(() => send({ ...draft, no: ' ｔest -001 ' }, undefined, [first]), /已经交过/)
  assert.throws(() => send({ ...draft, no: 'other' }, first, [first]), /不能更换/)
  assert.notEqual(send({ ...draft, sid: 'S003' }, undefined, [first]).id, first.id)
  const old = { ...first, id: 'SH-001', checks: { a: { decision: '不对应', comment: '内部意见' } } }
  const updated = send(
    {
      ...draft,
      extraPages: [],
      lines: draft.lines.map((l) => ({
        ...l,
        proofs: [{ kind: '出厂检验报告', name: l.name, no: 'R-' + l.id, date: l.made }],
      })),
    },
    old,
    [old],
  )
  assert.equal(updated.id, old.id)
  assert.equal(updated.status, '待人审')
  assert.deepEqual(updated.extraPages, draft.extraPages)
  assert.equal(updated.createdAt, first.createdAt)
  assert.deepEqual(updated.versions[0].checks, old.checks)
  assert.equal(updated.checks, undefined)
  assert.ok(!JSON.stringify(forSupplier({ ...updated, checks: old.checks })).includes('内部意见'))
  assert.deepEqual(
    tableRows(updated, '示例').map((r) => r.fields.工单号),
    [old.id, old.id],
  )
})
test('手机先交三页，另一台电脑离线交同单，服务只保留原工单，补交后可重新读取', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'yl-work-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  load(dir)
  reset({ notes: [], drafts: [] })
  const { epoch } = sync({})
  const phone = { id: 'new-S002', data: draft }
  const { note } = handIn(phone, 'S002')
  assert.equal(note.extraPages.length, 2)
  assert.throws(() => handIn(phone, 'S002'), /已经交过/)
  const other = send(draft)
  const state = sync({ epoch, notes: [{ id: other.id, data: other }] })
  assert.deepEqual(state.duplicates, [{ id: other.id, existing: note.id }])
  assert.equal(state.notes.length, 1)
  assert.throws(
    () =>
      sync({
        epoch,
        notes: [{ id: note.id, base: state.notes[0].v, data: { ...note, no: 'NO-02' } }],
      }),
    /不匹配/,
  )
  const next = handIn({ id: note.id, data: { ...draft, extraPages: [] } }, 'S002')
  assert.equal(next.note.id, note.id)
  load(dir)
  const saved = sync({}).notes
  assert.equal(saved.length, 1)
  assert.equal(saved[0].data.versions.length, 1)
  assert.equal(saved[0].data.extraPages.length, 2)
})
