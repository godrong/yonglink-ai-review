export const groups = ['体系问题', '证照初筛', '人工核验'] as const
export type Group = (typeof groups)[number]
export const tones = {
  严重: 'red',
  一般: 'orange',
  不符: 'red',
  存疑: 'orange',
  初筛通过: 'green',
  人工核验: 'blue',
}
export type Level = keyof typeof tones
export type Check = {
  id: string
  group: Group
  level: Level
  title: string
  source: string
  evidence: string
  finding: string
  basis?: string
  advice?: string
  original?: string
}
export type Review = {
  company: string
  date: string
  items: Check[]
  warning?: string
  opinion?: string
  previous?: { key: string; unchanged: string[]; previous?: Review['previous'] }
}
export type Decision = '待复核' | '需整改' | '已核实'
export type RecordOfCheck = { decision: Decision; comment: string; time: string }
export type Decisions = Record<string, RecordOfCheck>
export const system = '体系评审报告'
export const licence = '证照初筛报告'
const number = (n: number) => String(n).padStart(2, '0')

// 只读取两类报告的标题、表格和条目。所有内容都按纯文本显示。
const clean = (s: string) => s.replace(/[*\x60]/g, '').trim()
const rows = (s: string) =>
  s
    .split('\n')
    .filter((line) => line.startsWith('|'))
    .map((line) => ({
      original: line,
      cols: line.slice(1, -1).split('|').map(clean),
    }))
function section(s: string, start: string, end: string) {
  return s.split(start)[1]?.split(end)[0] || ''
}
function manual(text: string, source: string, prefix: string): Check[] {
  return rows(text)
    .filter((r) => /^\d+$/.test(r.cols[0]))
    .map(({ cols: [n, title, finding], original }) => ({
      id: prefix + number(+n),
      group: '人工核验',
      level: '人工核验',
      title,
      source,
      evidence: title,
      finding,
      original,
    }))
}
function parseSystem(text: string): Check[] {
  const items: Check[] = []
  for (const raw of text.split(/^### /m).slice(1)) {
    const original = raw.split(/^---|^## /m)[0].trim()
    const heading = original.match(/^(NC-\d+)[^\S\n]+([^\n★]+)/)
    if (!heading) continue
    const fields = original.split(/^- /m).slice(1).map(clean)
    const field = (name: string) =>
      fields
        .find((f) => f.startsWith(name))
        ?.replace(/^[^：]+：/, '')
        .trim() || ''
    const finding = fields
      .filter((f) => !/^(证据|依据|整改要求)：/.test(f))
      .map((f) => f.replace(/^事实[^：]*：/, '').trim())
      .join('\n')
    items.push({
      id: heading[1],
      group: '体系问题',
      level: '严重',
      title: heading[2].trim(),
      source: system,
      evidence: field('证据'),
      finding,
      basis: field('依据'),
      advice: field('整改要求'),
      original,
    })
  }
  for (const {
    cols: [id, title, basis, evidence],
    original,
  } of rows(text)) {
    if (id.startsWith('OB-'))
      items.push({
        id,
        group: '体系问题',
        level: '一般',
        title,
        source: system,
        evidence: evidence === '同上' ? items.at(-1)?.evidence || evidence : evidence,
        finding: title,
        basis,
        original,
      })
  }
  return [...items, ...manual(section(text, '## 六、', '## 七、'), system, 'M')]
}
function parseLicences(text: string): Check[] {
  const items: Check[] = []
  let index = 0
  for (const { cols, original } of rows(text)) {
    const result = cols.at(-1) || ''
    if (!/^(❌|⚠|✅)/.test(result)) continue
    const level = result.startsWith('❌') ? '不符' : result.startsWith('⚠') ? '存疑' : '初筛通过'
    const finding = result.replace(/^[^\u4e00-\u9fff]+/, '')
    const [name, file, info] = cols
    const entry = { source: licence, group: '证照初筛', level, finding, original } as const
    if (/^[BQ]\d+/.test(name)) {
      const ids = name.split(/\s*\/\s*/)
      ids.forEach((id, i) =>
        items.push({
          ...entry,
          id,
          title: ids.length === 1 ? file : file.split(/\s+\/\s+/)[i],
          evidence: info,
        }),
      )
    } else if (cols.length === 5) {
      items.push({
        ...entry,
        id: 'S' + number(++index),
        title: name,
        evidence: [file, info, cols[3]].join(' · '),
      })
    } else if (cols.length === 3) {
      items.push({
        ...entry,
        id: 'S' + number(++index),
        title:
          !name || name === '无标题'
            ? name
            : '名录外供方 · ' + (name.length > 30 ? file.split('为')[0] : name),
        evidence: file,
      })
    }
  }
  const more = section(text, '### 5.2', '## 六、')
    .split('\n')
    .filter((s) => s.startsWith('- '))
    .map((original, i): Check => {
      const [title, finding] = clean(original.slice(2)).split('：')
      return {
        id: 'V' + number(i + 1),
        group: '人工核验',
        level: '人工核验',
        title,
        source: licence,
        evidence: finding,
        finding: title,
        original,
      }
    })
  return [
    ...items.sort(
      (a, b) =>
        ['不符', '存疑', '初筛通过'].indexOf(a.level) -
        ['不符', '存疑', '初筛通过'].indexOf(b.level),
    ),
    ...manual(section(text, '### 5.1', '### 5.2'), licence, 'A'),
    ...more,
  ]
}
// 原始行先分配编号，再按本次审核范围筛选，避免后面的证照或标注错位。
const agreement = /合同|协议|签约方|代签/
function scopedItem(item: Check): Check | undefined {
  if (!agreement.test(JSON.stringify(item))) return item
  const result = { ...item }
  // 混合材料用摘录，避免“报告原文”弹窗又带出已排除的部分。
  delete result.original
  if (item.group === '人工核验') {
    const keep = (s: string) =>
      s
        .split(/[、；]/)
        .filter((part) => !agreement.test(part))
        .join('、')
    if (agreement.test(item.title) && !/报告|证照|执照|许可|合格证|备案/.test(item.title)) return
    result.title = keep(item.title)
    result.evidence = keep(item.evidence)
    result.finding = keep(item.finding)
  } else if (item.group === '证照初筛') {
    if (agreement.test(item.title)) return
    const fields = item.evidence.split(' · ')
    // 审核意见只提到签约方或合同日期的异常，不作为证照不符，也不自动转为通过。
    const finding = item.finding.replace(/\s*\/\s*合同(?=，|。|$)/g, '')
    if (agreement.test(finding)) {
      if (!/营业执照|许可证|备案/.test(item.evidence)) return
      if (item.level === '初筛通过') {
        result.finding = finding.replace(/（[^）]*(?:合同|协议)[^）]*）/g, '')
      } else {
        const remaining = finding
          .split(/[；。]/)
          .filter((s) => !agreement.test(s) && /执照|许可|备案|检验|检测/.test(s))
        if (!remaining.length) return
        result.finding = remaining.join('。')
      }
      // 合同文件名未必包含类型，混合行只列有明确证照名称的附件。
      if (fields[1])
        fields[1] = fields[1]
          .split('、')
          .filter((f) => /营业执照|许可证|备案/.test(f))
          .join('、')
    } else result.finding = finding
    result.evidence = fields
      .map((f) =>
        f
          .replace(/与合同(?=，|。|$)/g, '')
          .split('、')
          .filter((p) => !agreement.test(p))
          .join('、'),
      )
      .filter(Boolean)
      .join(' · ')
  } else {
    if (agreement.test(item.title)) return
    result.evidence = item.evidence.replace(/供方三证（[^）]*合同[^）]*）\.zip/g, '供方证照压缩包')
    result.finding = item.finding.replace(/虽有合同但无/g, '无')
  }
  if (
    !result.title ||
    !result.finding ||
    !result.evidence ||
    agreement.test(JSON.stringify(result))
  )
    return
  return result
}

export function recordKey(report: Review) {
  let h = 0
  for (const c of JSON.stringify(report)) h = (Math.imul(31, h) + c.charCodeAt(0)) | 0
  return 'yl-review-v1-' + h
}

// 在分配原编号后清理条目。旧版缓存也走同一条路径，未改变的复核意见可继续使用。
function hasTitle(item: Check) {
  const name = (item.title || '').trim()
  return name !== '' && name !== '无标题'
}

function retainedItem(item: Check): Check | undefined {
  if (!hasTitle(item)) return
  if (!JSON.stringify(item).includes('管理手册')) return item
  const keep = (text: string) =>
    text
      .split('、')
      .filter((t) => !t.includes('管理手册'))
      .join('、')
  const title = keep(item.title)
  if (!title) return
  const evidence = keep(item.evidence)
  const finding = item.finding
    .replace(/《[^《》]*管理手册》(?:（五标合一）)?、?/g, '')
    .split('；')
    .filter((t) => !t.includes('管理手册'))
    .join('；')
  if (!evidence || !finding) return
  return { ...item, title, evidence, finding, original: undefined }
}

function withoutManual(report: Review): Review {
  const items = report.items.map(retainedItem).filter((x): x is Check => !!x)
  const unchanged = items.filter((x) => report.items.includes(x)).map((x) => x.id)
  if (unchanged.length === report.items.length) return report
  if (!items.length) throw Error('没有可复核的具名材料。')
  return {
    ...report,
    items,
    previous: { key: recordKey(report), unchanged, previous: report.previous },
  }
}

export function reviewScope(report: Review): Review {
  const cleaned = withoutManual(report)
  // 当前清单的第七项是 NC-08。按原编号和材料类型识别，避免重新导入时误删其他报告。
  const annual = cleaned.items.find(
    (item) =>
      item.group === '体系问题' &&
      item.id === 'NC-08' &&
      reviewTitle(item).startsWith(annualReport),
  )
  if (!annual) return cleaned
  const items = cleaned.items.filter((item) => item.group !== '体系问题' || item === annual)
  if (items.length === cleaned.items.length) return cleaned
  return {
    ...cleaned,
    items,
    previous: {
      key: recordKey(cleaned),
      unchanged: items.map((item) => item.id),
      previous: cleaned.previous,
    },
  }
}

export function parseReports(files: string[]): Review {
  const docs = files.map((s) => s.replace(/\r/g, ''))
  const a = docs.find((s) => s.includes('管理体系审核材料评审报告')) || ''
  const b = docs.find((s) => s.includes('证照 AI 初步筛查报告')) || ''
  const company = rows(a).find((r) => r.cols[0] === '受评审方')?.cols[1]
  const other = clean(b.match(/受审企业.*?：(.+)/)?.[1] || '')
  if (!company || !other || docs.length !== 2)
    throw Error('请同时选择体系评审和证照初筛两份 Markdown 报告。')
  if (company !== other) throw Error('两份报告的企业名称不同，请检查文件。')
  const date = clean(b.match(/审核日期.*?：(.+)/)?.[1] || '')
  const period = rows(a).find((r) => r.cols[0] === '审核日期')?.cols[1] || ''
  const days = period.match(/(\d{4})\D+(\d+)\D+(\d+)\D+(\d+)/)
  if (
    !days ||
    date !==
      [days[3], days[4]]
        .map((day) => [days[1], number(+days[2]), number(+day)].join('-'))
        .join(' 至 ')
  )
    throw Error('两个审核日期不一致或格式无法识别，请核对。')
  const items = [...parseSystem(a), ...parseLicences(b)].filter(hasTitle)
  if (
    new Set(items.map((x) => x.id)).size !== items.length ||
    !items.every((x) => x.title && x.finding && x.evidence) ||
    !groups.every((g) => items.some((x) => x.group === g)) ||
    !items.some((x) => x.level === '严重') ||
    !items.some((x) => x.level === '一般') ||
    !items.some((x) => x.id.startsWith('Q'))
  )
    throw Error('未能完整读取报告，请检查条目、表格与编号。')
  const vendors = items.filter((x) => x.id.startsWith('S') && !x.title.startsWith('名录外')).length
  const listed = items.find((x) => x.id === 'NC-09')?.evidence.match(/(\d+) 家/)?.[1]
  const certs = items.filter((x) => x.group === '证照初筛').length
  const totals = rows(b)
    .find((r) => r.cols[0] === '合计')
    ?.cols.slice(1)
    .reduce((s, n) => s + Number(n), 0)
  const warning = [
    listed &&
      +listed !== vendors &&
      '体系报告列出 ' + listed + ' 家供方，证照名录列出 ' + vendors + ' 家，请核对名录版本。',
    totals &&
      totals !== certs &&
      '证照报告汇总为 ' +
        totals +
        ' 项，逐条整理后有 ' +
        certs +
        ' 项（含名录外供方，合并行按证号拆开）。页面按明细计数。',
  ]
    .filter(Boolean)
    .join('')
  const opinion = clean(a.match(/^> .*?结论：(.+)$/m)?.[1] || '')
  const raw = { company, date, items, warning, opinion }
  const active = items.map(scopedItem).filter((x): x is Check => !!x)
  const unchanged = active.filter((x) => items.includes(x)).map((x) => x.id)
  if (unchanged.length === items.length) return reviewScope(raw)
  if (!active.length) throw Error('报告中没有可复核的检测或证照材料。')
  const activeCerts = active.filter((x) => x.group === '证照初筛').length
  return reviewScope({
    ...raw,
    items: active,
    warning: warning.replace(
      '逐条整理后有 ' + certs + ' 项',
      '本次复核范围内有 ' + activeCerts + ' 项',
    ),
    previous: { key: recordKey(raw), unchanged },
  })
}

// 仅统一页面和导出中的称呼，原始文件名、证据及复核记录所用的报告内容保持不变。
const annualReport = '第三方检测报告（年检报告）'
export function reviewTitle(item: Check) {
  return item.title.replace(
    /^(?:第三方检测报告|(?:第三方)?外检报告|年检报告)(?:（年检报告）)?/,
    annualReport,
  )
}

export function matchesReview(item: Check, query: string) {
  const keywords = [
    item.id,
    item.title,
    reviewTitle(item),
    item.finding,
    item.evidence,
    item.basis,
    item.advice,
  ]
  if (/年检[-_]/.test(item.evidence) && item.finding.includes('检测报告'))
    keywords.push(annualReport)
  return keywords.join(' ').toLowerCase().includes(query.trim().toLowerCase())
}

export function summary(report: Review, records: Decisions) {
  const items = report.items
  const decisions: Decision[] = ['需整改', '待复核', '已核实']
  const result = (x: Check) => records[x.id]?.decision || '待复核'
  return [
    '# ' + report.company + ' · 材料复核记录',
    report.date,
    report.opinion && '体系报告原结论　' + report.opinion,
    report.warning,
    '仅记录人工复核进度，未向供应商发送通知。',
    ...decisions.flatMap((d) => {
      const list = items.filter((x) => result(x) === d)
      return [
        '## ' + d + '（' + list.length + '）',
        ...list.map((x) => {
          const r = records[x.id]
          return [
            '### ' + x.id + ' ' + reviewTitle(x),
            x.source + ' · ' + x.level,
            x.evidence,
            x.finding,
            x.basis,
            x.advice,
            r?.comment && '审核意见　' + r.comment,
            r?.time && '记录时间　' + r.time,
          ]
            .filter(Boolean)
            .join('\n')
        }),
      ]
    }),
  ]
    .filter(Boolean)
    .join('\n\n')
}
