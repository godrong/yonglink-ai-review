import { example } from './reviewSample'
import { anniversary, validDate, type Schedule } from './expiry'
import { type Review, recordKey } from './review'
import { supplierName, type DB } from './model'
import { type Packet } from './qualifications'
import type { Correction } from './corrections'
import type { Page } from '../pages/ReviewPreview'

export type Dates = { issued: string; until: string; long: boolean }
export type Material = Dates & {
  key: string
  owner: string
  title: string
  annual: boolean
  source: string
  description: string
  pages?: Page[]
  files?: File[]
  orders?: string[]
  demo?: boolean
  updated?: string
}
export type Entry = Material & Schedule
export type Overrides = Record<string, Dates & { at: string }>
const empty = { issued: '', until: '', long: false }

export function entries(list: Material[], edits: Overrides): Entry[] {
  return list.flatMap((m) => {
    const changed = edits[m.key]
    const row = changed ? { ...m, ...changed, updated: changed.at } : m
    const due = anniversary(row.issued)
    const expiry: Entry = { ...row, id: m.key + '-end', deadline: row.until, basis: '到期' }
    if (!m.annual) return [expiry]
    const annual: Entry = { ...row, id: m.key + '-year', deadline: due, basis: '复检' }
    return row.until && row.until !== due ? [annual, expiry] : [annual]
  })
}

export function collect(
  report: Review,
  db: DB,
  packets: Packet[],
  corrections: Correction[],
  pagesFor: (key: string, id: string) => Page[],
) {
  const list = new Map<string, Material>()
  function add(m: Material) {
    const last = list.get(m.key)
    if (!last) list.set(m.key, m)
    else if (m.orders) last.orders = [...new Set([...(last.orders || []), ...m.orders])]
  }
  const key = recordKey(report)
  const datePattern = /有效期至\s*[:：]?\s*(\d{4}-\d\d-\d\d)/
  for (const item of report.items) {
    const pages = pagesFor(key, item.id)
    const source = '审核报告 · ' + item.id
    const description = item.finding
    const edits = corrections.filter(
      (x) => x.documentId === key && x.itemId === item.id && x.owner === report.company,
    )
    if (item.group === '体系问题' && /年检|外检|第三方检测/.test(item.title)) {
      // 仅从报告列举的签发日期中拆分，审核日期和文件名中的数字不参与计算。
      const segment = description.split(/[；。]/)[0]
      const found = Array.from(
        segment.matchAll(/(?:^|、|，)([^、，；\n]{1,60}?)\s+(\d{4}-\d\d-\d\d)/g),
      ).filter((x) => !/审核日|生产日期|采样日期/.test(x[1]))
      for (const [, name, date] of found) {
        const page = pages.filter((p) => p.note.includes(date))
        const fix = edits.find(
          (x) =>
            x.field === '签发日期' &&
            x.original === date &&
            page.some((p) => p.file === x.file && p.page === x.page),
        )
        const title = name.replace(/(?:年检)?报告$/, '') + ' · 年检报告'
        add({
          ...empty,
          key: JSON.stringify([key, item.id, name, date]),
          title,
          source,
          description:
            name +
            '，评审报告列明的签发日期为 ' +
            date +
            '。' +
            (!page.length ? '该条未附对应原件，请对照原报告核实。' : ''),
          owner: report.company,
          annual: true,
          issued: fix?.corrected ?? date,
          pages: page,
          updated: fix?.time,
        })
      }
      if (!found.length)
        add({
          ...empty,
          key: key + item.id,
          owner: report.company,
          annual: true,
          source,
          title: '第三方检测报告（年检报告）',
          description,
          pages,
        })
    }
    if (item.group !== '证照初筛' || !/^[BS]/.test(item.id)) continue
    const owner = item.id.startsWith('B')
      ? report.company
      : item.title.replace(/^名录外供方 · /, '')
    const files = [...new Set(pages.map((p) => p.file))]
    if (!files.length) files.push(item.title)
    for (const file of files) {
      const type = file.match(
        /营业执照|食品经营许可证|食品生产许可证|经营许可|生产许可|防疫|备案|三证|年检报告|年检|第三方检测报告/,
      )?.[0]
      if (/供方名单|供方名录/.test(file)) continue
      if (!type && !/许可|营业执照|年检|报告/.test(item.evidence)) continue
      const annual = !!type && /年检|检测报告/.test(type)
      const subset = pages
        .filter((p) => p.file === file)
        .map((p) =>
          p.expiry
            ? {
                ...p,
                box: p.expiry.box,
                note: '原件标注有效期至 ' + p.expiry.until + '，请对照日期核实。',
              }
            : p,
        )
        .sort((a, b) => Number(!!b.expiry) - Number(!!a.expiry))
      const dates = new Set(subset.flatMap((p) => (p.expiry ? [p.expiry.until] : [])))
      const title =
        type === '年检'
          ? file.replace(/\.pdf$/i, '')
          : type === '经营许可'
            ? '食品经营许可证'
            : type === '生产许可'
              ? '食品生产许可证'
              : type || '供方资质'
      const until =
        files.length === 1 || type?.includes('许可')
          ? item.evidence.match(datePattern)?.[1] || ''
          : ''
      if (until) dates.add(until)
      const corrected = edits.find((x) => x.file === file && x.field === '有效截止日')
      const verified = dates.size === 1 ? [...dates][0] : ''
      const evidence =
        dates.size > 1
          ? '原件与记录日期不一致，请核实。'
          : subset[0]?.expiry
            ? '从原件的有效期栏识别出 ' + verified + '。'
            : ''
      add({
        ...empty,
        key: JSON.stringify([key, item.id, file]),
        owner,
        title:
          type === '备案'
            ? '经营备案材料'
            : type === '防疫'
              ? '动物防疫条件合格证'
              : type === '三证'
                ? '供方三证（合订）'
                : title,
        annual,
        source,
        description: evidence + item.evidence,
        pages: subset,
        until: corrected?.corrected ?? verified,
        updated: corrected?.time,
      })
    }
  }
  for (const f of db.archive || []) {
    if (f.type !== '证照' || (f.id.startsWith('demo-') && report !== example)) continue
    add({
      ...empty,
      key: 'archive:' + f.id,
      owner: f.name || supplierName(f.sid),
      title: f.kind,
      source: '供应商档案',
      description: f.no,
      annual: false,
      until: f.until,
      demo: f.id.startsWith('demo-'),
    })
  }
  for (const packet of packets) {
    const profile = packet.previousApproval || packet.profile
    if (!profile) {
      if (!['供方三证', '年检报告'].includes(packet.category)) continue
      for (const f of packet.files)
        add({
          ...empty,
          key: JSON.stringify([packet.id, packet.round, f.name, f.lastModified]),
          owner: supplierName(packet.sid),
          title: f.name,
          source: '供应商材料 · ' + packet.state,
          annual: packet.category === '年检报告',
          description: packet.description,
          files: [f],
        })
      continue
    }
    for (const [field, e] of Object.entries(profile.docs)) {
      if (!e?.files.length) continue
      const annual = field === 'annual'
      add({
        ...empty,
        key: JSON.stringify([
          packet.sid,
          e.name,
          field,
          e.no || e.files[0].name,
          e.scope,
          e.issued,
          e.until,
        ]),
        owner: profile.company || supplierName(packet.sid),
        title: annual ? (e.scope || '第三方检测') + ' · 年检报告' : e.kind || '供方资质',
        source: packet.previousApproval
          ? '原件 · 新件' + packet.state
          : '供应商材料 · ' + packet.state,
        description: [e.name, e.no, e.scope].filter(Boolean).join(' · '),
        files: e.files,
        annual,
        issued: e.issued || '',
        until: e.until,
        long: !!e.long && field === 'business',
        demo: e.source === '演示数据',
      })
    }
  }
  for (const note of db.notes || []) {
    if (note.entry === '模拟识别' && !note.createdAt) continue
    for (const line of note.lines)
      for (const p of line.proofs) {
        if (p.kind !== '第三方检测报告') continue
        add({
          ...empty,
          key: JSON.stringify([
            'note',
            note.sid,
            p.maker,
            p.no || p.file?.key || note.id,
            p.date,
            p.name,
          ]),
          owner: supplierName(note.sid),
          title: (p.name || line.name) + ' · 年检报告',
          annual: true,
          issued: validDate(p.date) ? p.date : '',
          source: '送货单审核',
          orders: [note.no],
          description: [p.maker, p.no, p.file?.name].filter(Boolean).join(' · '),
          demo: note.entry === '模拟识别',
        })
      }
  }
  return Array.from(list.values())
}
