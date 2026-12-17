import test from 'node:test'
import assert from 'node:assert/strict'
import { findings, matchDelivery, policyFor, eligibility } from '../src/data/admission.ts'
import { needed } from '../src/data/receiving.ts'
const company = '测试供应企业'
const today = '2026-12-17'
const line = { cat: '粮油调料', name: '大米', proofs: [] }
const note = { lines: [line], sid: 'S002' }
function make(cat = '粮油调料') {
  const e = {
    files: [{}],
    name: company,
    until: '2027-01-16',
    scope: cat,
    no: 'X',
    source: '演示数据',
  }
  const profile = {
    company,
    cat,
    approved: { basis: '', at: today, rule: policyFor(cat, {}) },
    docs: {
      business: { ...e },
      permit: { ...e, kind: '食品经营许可证' },
      annual: { ...e, no: 'T-01', scope: '大米、酱油' },
    },
  }
  return { state: '已通过', sid: note.sid, id: 'demo', round: 2, profile }
}
const run = (p, n = note) => matchDelivery(n, [p], {}, today, company)
test('逐项精确复用，临期提醒，当天仍有效，过期后重算并清除历史引用', () => {
  const p = make()
  const a = run(p, { ...note, lines: [line, { ...line, name: '大米粉' }] })
  assert.equal(a.count, 1)
  assert.match(a.warnings.join(''), /提前更新/)
  assert.deepEqual(needed(a.note.lines[0]), ['出厂检验报告'])
  assert.deepEqual(needed(a.note.lines[1]), ['出厂检验报告', '第三方检测报告'])
  p.profile.docs.annual.until = today
  assert.equal(run(p).count, 1)
  p.profile.docs.annual.until = '2026-12-16'
  assert.equal(run(p, a.note).count, 0)
  assert.match(run(p).warnings.join(''), /到期/)
})
test('缺件、空日期、变更、范围、主体、跨账号和未审核都不能复用', () => {
  for (const change of [
    (p) => delete p.profile.docs.business,
    (p) => (p.profile.docs.permit.until = ''),
    (p) => (p.profile.docs.permit.scope = '鲜肉'),
    (p) => (p.profile.docs.permit.kind = '营业执照'),
    (p) => (p.profile.docs.annual.name = '经销商的生产厂'),
    (p) => (p.profile.company = '另一家'),
    (p) => (p.sid = 'S001'),
    (p) => (p.state = '待审核'),
    (p) => (p.state = '需补交'),
    (p) => (p.profile.approved.rule.annual = false),
  ]) {
    const p = make()
    change(p)
    assert.equal(run(p).count, 0)
  }
  assert.equal(run(make(), { ...note, slipSupplier: '公司更名' }).count, 0)
})
test('厂家不同、无法识别应由品控核实，保留明确依据后才能复用', () => {
  const p = make()
  const doc = p.profile.docs.annual
  doc.name = '测试工厂'
  doc.source = '未识别'
  const list = findings(p.profile, p.profile.approved.rule, today, company)
  assert(list.filter((x) => x.level === '人工核实').length >= 2)
  assert.equal(run(p).count, 0)
  p.profile.approved.basis = '已对照演示授权书和报告原件'
  assert.equal(run(p).count, 1)
})
test('原料和冻品只收批次出厂报告，企业资质不足也不增加拦截', () => {
  for (const cat of ['原料', '冻品']) {
    const p = make(cat),
      n = { ...note, lines: [{ ...line, cat }] }
    assert.equal(run(p, n).count, 1)
    assert.deepEqual(needed(run(p, n).note.lines[0]), ['出厂检验报告'])
    delete p.profile.docs.annual
    assert.deepEqual(needed(run(p, n).note.lines[0]), ['出厂检验报告'])
  }
})
