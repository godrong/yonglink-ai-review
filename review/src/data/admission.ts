import type { Category, Note } from './receiving'
import type { Packet } from './qualifications'

export const fields = ['business', 'permit', 'annual'] as const
export type FieldKey = (typeof fields)[number]
export type Policy = {
  permit: '生产或经营' | '生产' | '经营' | '不要求'
  annual: boolean
  warn: number
}
export type PolicyBook = Partial<Record<Category, Policy>>
export function policyFor(cat: Category, book: PolicyBook): Policy {
  return (
    book[cat] ?? {
      permit: '生产或经营',
      annual: ['原料', '冻品', '粮油调料'].includes(cat),
      warn: 30,
    }
  )
}
export function needsFor(rule: Policy) {
  return fields.filter(
    (k) => k === 'business' || (k === 'permit' ? rule.permit !== '不要求' : rule.annual),
  )
}
export const titleOf = (key: FieldKey, rule: Policy) =>
  key === 'business'
    ? '营业执照'
    : key === 'annual'
      ? '第三方检测报告（年检报告）'
      : '食品' + rule.permit + '许可证'
export type Evidence = {
  files: File[]
  source: '演示数据' | '本机识别' | '未识别' | '手工填写'
  kind: string
  no: string
  name: string
  issued?: string
  until: string
  scope: string
  long?: boolean
  edited?: boolean
  warning?: string
}
export type Profile = {
  cat: Category
  company: string
  docs: Partial<Record<FieldKey, Evidence>>
  returned?: FieldKey[]
  approved?: { basis: string; at: string; rule: Policy }
}
export type Finding = {
  key: FieldKey
  level: '缺失' | '需更新' | '人工核实' | '临期'
  text: string
}
export const norm = (s: string) => s.normalize('NFKC').replace(/\s+/g, '').toUpperCase()
export const names = (s: string) =>
  s
    .split(/[,，、;；\n]/)
    .map(norm)
    .filter(Boolean)
export function findings(profile: Profile, rule: Policy, today: string, company: string) {
  const list: Finding[] = []
  for (const key of needsFor(rule)) {
    const add = (level: Finding['level'], text: string) => list.push({ key, level, text })
    const e = profile.docs[key]
    if (!e?.files.length) {
      add('缺失', '请上传' + titleOf(key, rule))
      continue
    }
    if (e.warning) add('人工核实', e.warning)
    if (e.source === '未识别' || e.source === '手工填写')
      add('人工核实', '未能自动读取，请品控对照原件逐项核实')
    if (!e.no.trim() || !e.name.trim()) add('人工核实', '请补录编号和单位名称，并核对原件')
    if (e.name.trim() && norm(e.name) !== norm(company))
      add(
        '人工核实',
        key === 'annual'
          ? '生产或送检单位与供货企业不同，请核实经销授权或货源证明'
          : '证照主体与供货企业不同，请核实主体关系或更换证照',
      )
    if (
      key === 'permit' &&
      !['食品生产许可证', '食品经营许可证'].some(
        (t) => t === e.kind && (rule.permit === '生产或经营' || t.includes(rule.permit)),
      )
    )
      add('需更新', '请提供适用的食品' + rule.permit + '许可证')
    if (key === 'permit' && !names(e.scope).includes(norm(profile.cat)))
      add('需更新', '许可范围未列明「' + profile.cat + '」，请核对范围或补传附页')
    if (key === 'annual' && !names(e.scope).length) add('人工核实', '请填写报告覆盖的具体产品名称')
    if (key === 'business' && e.long) continue
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(e.until) ||
      !Number.isFinite(Date.parse(e.until)) ||
      new Date(e.until).toISOString().slice(0, 10) !== e.until
    )
      add('人工核实', '请核对并填写有效截止日')
    else if (e.until < today) add('需更新', '已于 ' + e.until + ' 到期，请补交有效版本')
    else if (Date.parse(e.until) - Date.parse(today) <= rule.warn * 86400000)
      add('临期', e.until + ' 到期，请提前更新')
  }
  return list
}
export const stops = (f: Finding) => f.level === '缺失' || f.level === '需更新'
export const complete = (p: Profile, rule: Policy) =>
  needsFor(rule).every((k) => {
    const e = p.docs[k]
    return (
      e?.files.length &&
      e.name.trim() &&
      e.no.trim() &&
      ((k === 'business' && e.long) ||
        (/^\d{4}-\d{2}-\d{2}$/.test(e.until) &&
          Number.isFinite(Date.parse(e.until)) &&
          new Date(e.until).toISOString().slice(0, 10) === e.until)) &&
      (k === 'business' || names(e.scope).length)
    )
  })
export const samePolicy = (a: Policy, b: Policy) => a.annual === b.annual && a.permit === b.permit
export function eligibility(packet: Packet, company: string, rule: Policy, today: string) {
  const profile = packet.profile
  if (!profile?.approved || packet.state !== '已通过')
    return packet.state === '草稿' ? '待提交' : packet.state
  if (norm(profile.company) !== norm(company)) return '企业主体有变化，请重新核实'
  if (!samePolicy(profile.approved.rule, rule)) return '必交材料有变化，请按新清单送审'
  const issues = findings(profile, rule, today, company)
  const invalid = issues.find(stops)
  if (invalid) return titleOf(invalid.key, rule) + ' · ' + invalid.text
  if (
    !complete(profile, rule) ||
    (issues.some((x) => x.level === '人工核实') && !profile.approved.basis.trim())
  )
    return '待品控核实'
  return ''
}
// 只写入本次送货的审核引用，附件始终留在供应商档案中。
export function matchDelivery(
  note: Note,
  packets: Packet[],
  rules: PolicyBook,
  today: string,
  company: string,
) {
  const warnings = new Set<string>()
  const covered = new Set<string>()
  const rows = packets.filter((x) => x.sid === note.sid && x.profile)
  const subjectChanged = note.slipSupplier && norm(note.slipSupplier) !== norm(company)
  if (subjectChanged) warnings.add('单据供货单位与账号主体不同，请品控核实')
  const lines = note.lines.map(({ qualification: _, ...line }) => {
    const cat = line.cat
    if (subjectChanged) return line
    if (!cat) {
      warnings.add('请选择商品类别以匹配资质')
      return line
    }
    const pkt = rows.find((x) => x.profile?.cat === cat)
    if (!pkt?.profile) {
      warnings.add(cat + '尚未提交企业资质')
      return line
    }
    const rule = policyFor(cat, rules)
    const p = pkt.profile
    const blocked = eligibility(pkt, company, rule, today)
    if (blocked) {
      warnings.add(cat + ' · ' + blocked)
      return line
    }
    const annual = rule.annual ? p.docs.annual : undefined
    if (annual && !names(annual.scope).includes(norm(line.name))) {
      warnings.add((line.name || '未填品名') + '未匹配年检报告，请核实产品范围')
      return line
    }
    if (!line.name.trim()) {
      warnings.add('请先填写商品名称')
      return line
    }
    findings(p, rule, today, company)
      .filter((x) => x.level === '临期')
      .forEach((x) => warnings.add(titleOf(x.key, rule) + ' · ' + x.text))
    covered.add(cat)
    return {
      ...line,
      qualification: { id: pkt.id, round: pkt.round, at: p.approved!.at, annual: annual?.no },
    }
  })
  return {
    note: { ...note, lines },
    warnings: [...warnings],
    covered: [...covered],
    count: lines.filter((x) => 'qualification' in x).length,
  }
}
