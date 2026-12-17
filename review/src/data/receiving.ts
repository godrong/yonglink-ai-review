import { bindFresh, displayNote, freshKinds, members, labelFor, proofLine } from './fresh.ts'
import type { Doc } from './model'
import { expired, knows, ruleOf, spotted, type Who } from './archive.ts'
import { smsText } from './chase.ts'

export const kinds = [
  '出厂检验报告',
  '第三方检测报告',
  '承诺达标合格证',
  '动物检疫证明',
  '肉品品质检验合格证',
] as const
export type Kind = (typeof kinds)[number]
export const categories = ['蔬菜', '水果', '水产', '鲜肉', '冻品', '原料', '粮油调料'] as const
export type Category = (typeof categories)[number]
// 每类商品必须交哪几份。要求变了只改这里
export const needs: Record<Category, Kind[]> = {
  蔬菜: ['承诺达标合格证'],
  水果: ['承诺达标合格证'],
  水产: ['承诺达标合格证'],
  鲜肉: ['动物检疫证明', '肉品品质检验合格证'],
  冻品: ['出厂检验报告'],
  原料: ['出厂检验报告'],
  粮油调料: ['出厂检验报告', '第三方检测报告'],
}
export const needed = (line: Line): Kind[] => {
  if (line.freshOwner && line.cat === '鲜肉') return []
  const kinds = line.cat ? needs[line.cat] : []
  return line.qualification?.annual ? kinds.filter((kind) => kind !== '第三方检测报告') : kinds
}
// 报告上的一项实测结果，照抄
export type Result = { item: string; value: string; unit: string }
// 识别时从照片上看到的情况，只是事实，合不合标准由下面的规则判断。手工填的没有
export type Seen = { clear: boolean; stamp: boolean; verdict: '合格' | '不合格' | '' }
// items 是报告上的检测项目，只有两种报告有
export type Proof = {
  kind: Kind
  no: string
  name: string
  date: string
  maker?: string // 生产或送检单位
  items?: string
  results?: Result[]
  seen?: Seen
  file?: Doc
}
export type Line = {
  prepacked?: boolean
  separateBatch?: boolean
  freshOwner?: string
  // 关联原图的存储键。移除中间页不会改变其他商品的归属。
  pageKey?: string
  qualification?: { id: string; round: number; at: string; annual?: string }
  id: string
  cat: Category | ''
  name: string
  spec: string
  qty: string
  unit: string
  made: string
  proofs: Proof[]
}
export const proofOf = (line: Line, kind: Kind) => line.proofs.find((p) => p.kind === kind)
// 按品名猜类别，猜不出就让人选
export function guessCategory(name: string): Category | '' {
  if (/蛋/.test(name)) return ''
  if (/冻(?!豆腐)/.test(name)) return '冻品'
  const rules: [Category, RegExp][] = [
    ['粮油调料', /大米|小米|糯米|面条|味精|鸡精|料酒|酱油|(油|酱|醋|盐|糖|粉)$/],
    ['水产', /鱼|虾|蟹|贝|蛤|鱿|海带/],
    ['鲜肉', /肉|猪|牛|羊|鸡|鸭|鹅|排骨|里脊/],
    ['水果', /苹果|香蕉|梨|橙|橘|桃|葡萄|西瓜|草莓|柚|芒果/],
    ['蔬菜', /菜|土豆|西红柿|番茄|萝卜|瓜|椒|茄|豆|葱|蒜|姜|菇|笋|藕/],
  ]
  return rules.find(([, r]) => r.test(name))?.[0] || ''
}
export type Issue = {
  key: string
  line: string
  kind?: Kind
  level: '待补' | '退回' | '疑点' | '提示'
  text: string
  past?: { note: string; proof: Proof }
  remark?: string
}
// 内部标准比对的结果，只给品控看
export type Cite = { doc: string; title: string; text: string }
export type Compared = Result & {
  line: string
  kind: Kind
  limit: string
  verdict: '超过' | '没超过' | '要人看' | '没有标准'
  cite?: Cite
}
export type NoteStatus = '待补材料' | '待供应商修改' | '待人审' | '已通过'
export type ReportCheck = {
  decision: '对应' | '不对应' | '待核对'
  comment: string
  product: string
  number: string
  date: string
}
export type ReportChecks = Record<string, ReportCheck>
export type Note = {
  slipSupplier?: string
  // id 是首次交单时分配的工单号，no 是供应商纸质送货单号。
  createdAt?: string
  checks?: ReportChecks
  extraPages?: Doc[]
  id: string
  no: string
  sid: string
  date: string
  file?: Doc
  source: '供应商上传' | '品控代传'
  entry: '本机识别' | 'AI 识别' | '模拟识别' | '手工填写'
  lines: Line[]
  issues: Issue[]
  status: NoteStatus
  returned?: { by: '机审' | '人审'; reason: string; at: string }
  reviewed?: { at: string; remark: string }
  stocked?: string
  updated: string
  rev: number
  versions: { at: string; lines: Line[]; reason: string; checks?: ReportChecks }[]
  notices: { at: string; text: string; way?: '自动' | '微信群' }[]
  feishu?: { rev: number; at: string; error?: string }
  compared?: { error?: string; docs: number; items: Compared[]; basis: Record<string, Cite> }
  record?: string
}

const plain = (s: string) => s.normalize('NFKC').replace(/\s+/g, '').toUpperCase()
export const dateName = (kind: Kind) =>
  sameBatch(kind) ? '生产日期' : kind === '承诺达标合格证' ? '开具日期' : '签发日期'
// 这两种写着生产日期，要和货是同一天
const sameBatch = (kind: Kind) => kind === '出厂检验报告' || kind === '肉品品质检验合格证'
const isReport = (kind: Kind) => kind === '出厂检验报告' || kind === '第三方检测报告'
export const hasItems = isReport
// 承诺达标合格证可以签名代替盖章，其余都要有章
const sealed = (kind: Kind) => kind !== '承诺达标合格证'
const carcass = (kind: Kind) => kind === '动物检疫证明' || kind === '肉品品质检验合格证'
const animal = (s: string) => s.match(/[猪牛羊鸡鸭鹅]/)?.[0]

// 同一供应商以前交过的全部材料，包括这张单自己被退回之前的版本
function history(note: Note, all: Note[]) {
  const pick = (n: Note, own: boolean, lines: Line[]) =>
    lines.flatMap((l) => l.proofs.map((proof) => ({ note: n, own, proof })))
  return [
    ...all
      .filter((n) => n.id !== note.id && n.sid === note.sid)
      .flatMap((n) => pick(n, false, [n.lines, ...n.versions.map((v) => v.lines)].flat())),
    ...note.versions.flatMap((v) => pick(note, true, v.lines)),
  ]
}

// who 是这家供应商的档案，只在内部核对时有
export function check(note: Note, all: Note[], who?: Who): Issue[] {
  note = { ...note, lines: bindFresh(note.lines) }
  const past = history(note, all)
  return note.lines.flatMap((line, at) => {
    const found: Issue[] = []
    const add = (
      rule: string,
      level: Issue['level'],
      text: string,
      proof?: Proof,
      kind?: Kind,
      ref?: Issue['past'],
    ) => {
      const key = [line.id, rule, kind, proof?.no, proof?.date, ref?.proof.date].join('|')
      const remark = note.issues.find((i) => i.key === key)?.remark
      found.push({ key, line: line.id, kind, level, text, past: ref, remark })
    }
    const blank = [
      !line.name.trim() && '品名',
      !line.qty.trim() && '数量',
      !line.unit.trim() && '单位',
    ].filter(Boolean)
    if (blank.length) add('blank', '退回', '送货单上的' + blank.join('、') + '没填或看不清，请补上')
    if (!line.cat) add('cat', '退回', '没选商品类别，选了才知道要交哪些材料')
    for (const kind of needed(line))
      if (!proofOf(line, kind))
        add(
          'missing',
          '待补',
          '缺' +
            kind +
            '，请补交' +
            (sameBatch(kind) && line.made ? ' ' + line.made + ' 生产的这一批' : ''),
          undefined,
          kind,
        )
    for (const proof of line.proofs) {
      checkProof(line, proof, past, (...v) => add(...v))
      if (carcass(proof.kind)) {
        const other = members(note.lines, line)
          .slice(1)
          .filter(
            (l) => animal(l.name) && animal(proof.name) && animal(l.name) !== animal(proof.name),
          )
        if (other.length)
          add(
            'coverage',
            '疑点',
            proof.kind +
              '上的动物种类与' +
              other.map((l) => l.name).join('、') +
              '不一致，请核实覆盖范围',
            proof,
            proof.kind,
          )
      }
      if (!who) continue
      const { kind, maker = '' } = proof
      if (maker.trim() ? !knows(who, note.sid, maker) : isReport(kind))
        add(
          'maker',
          '疑点',
          maker.trim()
            ? kind + '上的单位是' + maker + '，没有登记为这家供应商的货源，请确认两家的关系'
            : kind + '上没看到生产或送检单位，看不出和这家供应商的关系，请看原件',
          proof,
          kind,
        )
    }
    if (who && !at)
      for (const c of expired(who, note.sid, note.date))
        add(
          'expired',
          '疑点',
          '供应商的' + c.kind + '已在 ' + c.until + ' 到期，请确认有没有换新证',
        )
    return found
  })
}

function checkProof(
  line: Line,
  proof: Proof,
  past: ReturnType<typeof history>,
  report: (
    rule: string,
    level: Issue['level'],
    text: string,
    proof: Proof,
    kind: Kind,
    ref?: Issue['past'],
  ) => void,
) {
  const { kind } = proof
  const add = (rule: string, level: Issue['level'], text: string, ref?: Issue['past']) =>
    report(rule, level, text, proof, kind, ref)
  const label = dateName(kind)
  if (proof.seen) {
    const { clear, stamp, verdict } = proof.seen
    // 微信转过几次的图常常发虚，但内容还读得出来，这种不退，交给人看
    if (!clear && (!proof.name.trim() || !proof.date))
      add('blur', '退回', kind + '拍得不清楚，请对着原件重拍')
    else if (!clear) add('blur', '疑点', kind + '的图不太清楚，请放大核对抄下来的内容')
    // 图再虚，读到"不合格"就不能放过
    if (verdict === '不合格')
      add('verdict', '退回', kind + '上的结论是不合格，这批货不能收，请换合格的货和报告')
    if (clear) {
      if (!verdict && isReport(kind)) add('verdict', '疑点', kind + '上没找到检验结论，请看原件')
      if (!stamp && sealed(kind)) add('stamp', '疑点', kind + '上没看到红章，请看原件')
    }
  }
  // 有的厂检报告本来就不印编号，不能因为这个退回
  const plainReport = kind === '出厂检验报告' && !proof.no.trim() && !!proof.date
  if (plainReport) add('nono', '提示', '报告上没有编号，查不了有没有重复使用')
  else if (!proof.no.trim() || !proof.date)
    add('unread', '退回', kind + '的编号或' + label + '没填，请照着原件补上')
  if (sameBatch(kind)) {
    if (!line.made) add('made', '退回', '没填这批货的生产日期，请照着外包装补上')
    else if (proof.date && proof.date !== line.made)
      add(
        'date',
        '退回',
        '货是 ' + line.made + ' 生产的，' + kind + '是 ' + proof.date + ' 的，请换成同一批的',
      )
  }
  if (kind === '第三方检测报告')
    add('annual', '提示', '第三方检测报告不比生产日期，是否还在有效期请人工看')
  const a = plain(line.name),
    b = plain(proof.name)
  // 检疫和品质检验证写的是"牛-胴体"这类名称，只比是不是同一种动物
  const same1 = carcass(kind) && animal(a) && animal(a) === animal(b)
  if (a && b && !same1 && !a.includes(b) && !b.includes(a))
    add(
      'name',
      '疑点',
      '送货单写的是' + line.name + '，' + kind + '上是' + proof.name + '，请确认是不是同一种',
    )
  if (!proof.no.trim() || !proof.date) return
  const same = past.filter((p) => p.proof.kind === kind && plain(p.proof.no) === plain(proof.no))
  const other = same.find((p) => p.proof.date && p.proof.date !== proof.date)
  const again = same.find((p) => !p.own && p.proof.date === proof.date)
  if (other)
    add(
      'reuse',
      '疑点',
      kind +
        '编号 ' +
        proof.no +
        (other.own ? ' 上次交的' : ' 以前交过，那次的') +
        label +
        '是 ' +
        other.proof.date +
        '，这次是 ' +
        proof.date +
        '，疑似重复使用',
      { note: other.note.no, proof: other.proof },
    )
  else if (again && !isReport(kind))
    add(
      'split',
      '提示',
      '这张' + kind + '在送货单 ' + again.note.no + ' 用过，请确认是不是同一批分次送',
    )
}

// 一种材料的核对结果，供应商页、审核页和表格都用它
export type SlotState = '不需要' | '缺' | '退回' | '疑点' | '已交'
export function slotState(line: Line, kind: Kind, issues: Issue[]): SlotState {
  const proof = proofOf(line, kind)
  if (!proof) return needed(line).includes(kind) ? '缺' : '不需要'
  const mine = issues.filter((i) => i.line === line.id && i.kind === kind && !i.remark?.trim())
  return mine.some((i) => i.level === '退回')
    ? '退回'
    : mine.some((i) => i.level === '疑点')
      ? '疑点'
      : '已交'
}

export const toSupplier = (issues: Issue[]) =>
  issues.filter((i) => (i.level === '退回' || i.level === '待补') && !i.remark)
export const open = (issues: Issue[]) =>
  issues.filter((i) => i.level !== '提示' && !i.remark?.trim())

// 机审：没交齐的待补，有确定问题的退回，其余一律转人审，不自动放行
export function review(note: Note, all: Note[], at: string, who?: Who): Note {
  note = { ...note, lines: bindFresh(note.lines) }
  // 标准比对是另外做的，材料没换就保留结果
  const kept = note.issues.filter(
    (i) =>
      i.key.includes('|limit|') &&
      note.lines.some(
        (l) =>
          l.id === i.line &&
          l.proofs.some((p) => i.key.includes([l.id, 'limit', p.kind, p.no, p.date, ''].join('|'))),
      ),
  )
  const issues = [...check(note, all, who), ...kept]
  const back = toSupplier(issues)
  const status: NoteStatus = !back.length
    ? '待人审'
    : back.some((i) => i.level === '退回')
      ? '待供应商修改'
      : '待补材料'
  return {
    ...note,
    issues,
    status,
    returned: back.length ? { by: '机审', reason: reasonText(note, back), at } : undefined,
    reviewed: undefined,
    notices: back.length
      ? [...note.notices, { at, text: smsText({ ...note, status }) }]
      : note.notices,
    updated: at,
    rev: note.rev + 1,
  }
}

// 把标准比对的结果并进问题清单。超过限量是疑点，由品控决定
// 一张材料逐项对照标准。结论都来自上面的机审规则，这里只是排成一张清单。
// inner 是给品控看的，多两项：有没有重复使用、检测数值超没超内部标准
export type Point = { name: string; state: '符合' | '不符合' | '要人看'; text: string }
export function points(
  line: Line,
  kind: Kind,
  issues: Issue[],
  inner?: { compared?: Note['compared'] },
): Point[] {
  const proof = proofOf(line, kind)
  if (!proof) return []
  const mine = issues.filter((i) => i.line === line.id && i.kind === kind && i.level !== '提示')
  const out: Point[] = []
  const put = (name: string, rules: string[], good: string, known = true) => {
    const hit = mine.filter((i) => rules.includes(i.key.split('|')[1]))
    const bad = hit.find((i) => i.level === '退回')
    const left = hit.find((i) => !i.remark?.trim())
    if (bad) out.push({ name, state: '不符合', text: bad.text })
    else if (left) {
      // 超过内部标准的，写清楚是不符合；收不收仍由品控定
      const over = rules[0] === 'limit' ? hit.find((i) => i.text.endsWith('超过标准')) : undefined
      out.push({ name, state: over ? '不符合' : '要人看', text: (over || left).text })
    } else if (hit.length) out.push({ name, state: '符合', text: '品控已核实：' + hit[0].remark })
    else if (known) out.push({ name, state: '符合', text: good })
    else out.push({ name, state: '要人看', text: '没有自动识别，请看原件' })
  }
  const { seen } = proof
  put('图片清楚', ['blur'], '字都看得清', !!seen)
  put(
    '内容齐全',
    ['unread'],
    proof.no.trim() ? '编号和' + dateName(kind) + '都有' : '日期有，报告本身没印编号',
  )
  if (sealed(kind) && seen?.clear !== false) put('盖章', ['stamp'], '看到红章', !!seen)
  if (isReport(kind) && (seen?.clear !== false || seen.verdict === '不合格'))
    put('检验结论', ['verdict'], '写的是合格', !!seen)
  put('品名', ['name'], '和送货单对得上', !!proof.name.trim() && !!line.name.trim())
  if (sameBatch(kind)) put('生产日期', ['date', 'made'], '和这批货是同一天')
  if (!inner) return out
  if (proof.no.trim()) put('没有重复使用', ['reuse'], '以前没有冲突的记录')
  if (proof.maker?.trim() || isReport(kind))
    put('来源', ['maker'], '是这家供应商自己，或登记过的货源')
  const eyes = spotted.map(([rule]) => rule)
  if (mine.some((i) => eyes.includes(ruleOf(i)))) put('看图检查', eyes, '')
  const tested = inner.compared?.items.some((c) => c.line === line.id && c.kind === kind)
  if (proof.results?.length)
    put('检测数值', ['limit'], '都没超过内部标准', !!tested && !inner.compared?.error)
  return out
}
export const fits = (list: Point[]): Point['state'] =>
  list.some((p) => p.state === '不符合')
    ? '不符合'
    : list.some((p) => p.state === '要人看')
      ? '要人看'
      : '符合'
export function addCompared(note: Note, out: NonNullable<Note['compared']>) {
  note.compared = out
  const issues = out.items.flatMap((c): Issue[] => {
    const line = note.lines.find((l) => l.id === c.line)
    const proof = line && proofOf(line, c.kind)
    if (!proof || c.verdict === '没超过') return []
    const what = c.item + ' 实测 ' + (c.value + ' ' + c.unit).trim()
    return [
      {
        key: [c.line, 'limit', c.kind, proof.no, proof.date, c.item].join('|'),
        line: c.line,
        kind: c.kind,
        level: c.verdict === '没有标准' ? '提示' : '疑点',
        text:
          c.verdict === '超过'
            ? what + '，标准限量 ' + c.limit + '，超过标准'
            : c.verdict === '要人看'
              ? what + (c.limit && '，标准限量 ' + c.limit) + '，程序比不了，请看原件'
              : what + '，标准库里没有这一项的限量',
      },
    ]
  })
  note.issues = [
    ...note.issues.filter((i) => !i.key.includes('|limit|')),
    ...issues.map((i) => ({ ...i, remark: note.issues.find((x) => x.key === i.key)?.remark })),
  ]
}

// 交单前的基本检查，返回要补什么
export const sameSlip = (a: Note, b: Note) => a.sid === b.sid && plain(a.no) === plain(b.no)
export function blocked(d: Note, all: Note[]) {
  const original = d.id && all.find((n) => n.id === d.id)
  if (original && !sameSlip(d, original)) return '补交时不能更换送货单，请另交新单'
  if (!d.no.trim() || !d.date) return '请填写送货单号和送货日期'
  if (!d.lines.length) return '请先上传送货单，或手工添加商品'
  const keys = new Set([d.file?.key, ...(d.extraPages || []).map((p) => p.key)].filter(Boolean))
  if (d.lines.some((l) => l.pageKey && !keys.has(l.pageKey)))
    return '有商品缺少对应的送货单原图，请核对页码'
  if (d.extraPages?.length && d.lines.some((l) => l.pageKey)) {
    if (d.lines.some((l) => !l.pageKey)) return '请先为未分配的商品选择送货单页码'
    if ([...keys].some((k) => !d.lines.some((l) => l.pageKey === k && l.name.trim())))
      return '请核对每页商品，空白续页请先移除'
  }
  const existing = all.find((n) => sameSlip(d, n) && n.id !== d.id)
  if (existing) return '这张送货单已经交过了，请打开工单 ' + existing.id
  return ''
}
// 草稿变成正式的单，并立刻机审。网页和后端用同一套
export function submit(
  d: Note,
  old: Note | undefined,
  all: Note[],
  at: string,
  source: Note['source'],
  who?: Who,
) {
  if (old && !sameSlip(d, old)) throw Error('补交时不能更换送货单')
  const reason = blocked({ ...d, id: old?.id || '' }, all)
  if (reason) throw Error(reason)
  // 各台设备都可离线交单，避免按本机记录数分配相同的流水号。
  const makeId = () =>
    'GD-' +
    at.slice(0, 10).replaceAll('-', '') +
    '-' +
    Array.from(crypto.getRandomValues(new Uint8Array(6)), (x) => x.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  let id = old?.id || makeId()
  while (!old && all.some((x) => x.id === id)) id = makeId()
  return review(
    {
      ...d,
      id,
      no: old?.no ?? d.no.trim(),
      sid: old?.sid ?? d.sid,
      file: old ? old.file : d.file,
      extraPages: old ? old.extraPages : d.extraPages,
      createdAt: old ? old.createdAt || old.versions[0]?.at || old.updated : at,
      checks: undefined,
      source,
      // 这几样以原来的单为准，不听草稿的
      status: '待供应商修改',
      issues: old?.issues || [],
      notices: old?.notices || [],
      stocked: old?.stocked,
      rev: old?.rev || 0,
      versions: old
        ? [
            ...old.versions,
            {
              at: old.updated,
              lines: old.lines,
              checks: old.checks,
              reason: old.returned?.reason || '',
            },
          ]
        : [],
      compared: undefined,
      record: undefined,
    },
    all,
    at,
    who,
  )
}
// 给供应商看的版本：只留要他改的，不带疑点、内部标准和核实记录
export function forSupplier(n: Note): Note {
  const { compared, record, feishu, checks, ...rest } = n
  return {
    ...rest,
    versions: n.versions.map(({ checks, ...version }) => version),
    issues: toSupplier(n.issues),
    reviewed: n.reviewed && { at: n.reviewed.at, remark: '' },
  }
}

export const reasonText = (note: Note, issues: Issue[]) =>
  issues
    .map((i) => {
      const at = note.lines.findIndex((l) => l.id === i.line)
      const rows = at >= 0 ? members(note.lines, note.lines[at]) : []
      if (rows.length > 1 && i.kind && freshKinds.includes(i.kind))
        return labelFor(rows) + '：' + i.text
      return (note.lines[at]?.name || '第 ' + (at + 1) + ' 行') + '：' + i.text
    })
    .join('\n')

export const columns = [
  '送货单号',
  '工单号',
  '行号',
  '供应商',
  '送货日期',
  '类别',
  '品名',
  '规格',
  '数量',
  '生产日期',
  ...kinds,
  '检测项目',
  '机审结果',
  '机审说明',
  '审核状态',
  '退回原因',
  '人审说明',
  '到货时间',
  '还缺什么',
  '催了几次',
  '来源',
  '录入方式',
  '更新时间',
]
// 一个商品一行，每种材料一列。没通过的也写
export function tableRows(note: Note, supplier: string) {
  note = displayNote(note)
  return note.lines.map((l, i) => {
    const mine = note.issues.filter((x) => x.line === l.id)
    const worst = (['退回', '待补', '疑点', '提示'] as const).find((v) =>
      mine.some((x) => x.level === v),
    )
    const papers = kinds.map((k) => {
      const owner = proofLine(note.lines, l, k)
      const p = proofOf(owner, k)
      return (
        (owner !== l ? '同批共用 · ' : '') +
        (p ? p.no + '，' + p.date : needed(owner).includes(k) ? '缺' : '不需要')
      )
    })
    const cells = [
      note.no,
      note.id,
      String(i + 1),
      supplier,
      note.date,
      l.cat,
      l.name,
      l.spec,
      (l.qty + ' ' + l.unit).trim(),
      l.made,
      ...papers,
      l.proofs
        .map((p) => p.items)
        .filter(Boolean)
        .join('；'),
      worst === '提示' ? '通过，有提示' : worst || '通过',
      mine.map((x) => x.text + (x.remark ? '（核实：' + x.remark + '）' : '')).join('；'),
      note.status,
      note.returned?.reason || '',
      note.reviewed?.remark || '',
      note.stocked || '',
      needed(l)
        .filter((k) => !proofOf(l, k))
        .join('、'),
      String(note.notices.length),
      note.source,
      note.entry,
      note.updated,
    ]
    return {
      key: note.id + '#' + l.id,
      fields: Object.fromEntries(columns.map((c, n) => [c, cells[n]])),
    }
  })
}
