import type { DispatchData, PlatformLine } from './dispatch'
import type { Note } from './receiving'
import type { Fact } from './archive'
export const customers = [
  '示例学校食堂',
  '示例企业食堂',
  '示例园区餐厅',
  '示例机关食堂',
  '示例社区超市',
  '示例中心厨房',
  '示例直营门店',
  '示例实验学校',
]
export const suppliers = [
  '示例鲜果供应商',
  '示例粮油供应商',
  '示例水产供应商',
  '示例鲜肉供应商',
  '示例蔬菜供应商',
  '示例粮油一厂',
  '示例粮油二厂',
  '示例粮油三厂',
]
export function procurementSupplier(row: Row) {
  const vendor = row.platform?.vendor
  const index = vendor ? suppliers.indexOf(vendor) : -1
  return index >= 0 ? code('S', index + 1) : product(row.pid)!.sid
}
export const customerName = (id: string) => customers[Number(id.slice(1)) - 1]
export const supplierName = (id: string) => suppliers[Number(id.slice(1)) - 1]
export const code = (prefix: string, n: number) => prefix + String(n).padStart(3, '0')
export function day(offset = 0) {
  const d = new Date()
  d.setDate(d.getDate() + offset)
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-')
}
// 手机页可能放在网站的某个子路径下，地址都从这里拼
export const site = (path: string) => import.meta.env.BASE_URL + path.replace(/^\//, '')
export const now = () => day() + ' ' + new Date().toTimeString().slice(0, 8)
export const sample = '明天早上送，肉丝20斤，和上次一样；土豆30斤；鲈鱼10条；苹果2箱；大米1袋。'
export const roles = ['管理人员', '业务员', '仓库人员', '采购人员', '供应商', '品控人员']
export const products = [
  ['P001', '猪前腿肉', '肉类', 'kg', 6, '偏瘦', 'S004', '肉丝|前腿肉|猪前腿肉'],
  ['P002', '土豆', '蔬菜', 'kg', 20, '散装', 'S005', '马铃薯|土豆'],
  ['P003', '鲈鱼', '水产', '条', 0, '500g/条', 'S003', '鲈鱼'],
  ['P004', '苹果', '水果', '箱', 0, '10kg/箱', 'S001', '红富士|苹果'],
  ['P005', '大米', '粮油', '袋', 0, '25kg/袋', 'S002', '大米'],
  ['P006', '猪里脊肉', '肉类', 'kg', 8, '去筋', 'S004', '肉丝|里脊|猪里脊肉'],
  ['P007', '西红柿', '蔬菜', 'kg', 30, '中果', 'S005', '番茄|西红柿'],
  ['P008', '鸡胸肉', '家禽', 'kg', null, '冷鲜', 'S004', '鸡胸肉'],
  ['P009', '香蕉', '水果', '箱', 0, '8kg/箱', 'S001', '香蕉'],
  ['P010', '小青菜', '蔬菜', 'kg', 20, '净菜', 'S005', '青菜|小青菜'],
].map(([id, name, cat, unit, stock, spec, sid, aliases]) => ({
  id: String(id),
  name: String(name),
  cat: String(cat),
  unit: String(unit),
  stock: stock as number | null,
  spec: String(spec),
  sid: String(sid),
  aliases: String(aliases).split('|'),
}))
export const product = (id: string) => products.find((p) => p.id === id)
export const categories = ['腐败', '异物', '数量错误', '加工错误', '延迟', '其他']
export const channels = ['微信', '电话', '采购平台', '零售渠道', '其他']
export type Doc = { name: string; key?: string; at: string }
export type Row = {
  netKg?: number
  platform?: PlatformLine
  id: string
  raw: string
  pid: string
  spec: string
  process: string
  qty: string
  unit: string
  source: string
  alias?: string
}
export type Order = {
  originKey?: string
  id: string
  cid: string
  date: string
  delivery: string
  channel: string
  raw: string
  rows: Row[]
  file?: Doc
  edits?: string[]
  status: '待确认' | '履约中' | '配送中' | '已完成'
}
export type Pref = {
  manual?: boolean
  cid: string
  pid: string
  spec: string
  process: string
  alias: string
  source: string
  time: string
  ok: boolean
}
export type Task = {
  id: string
  oid: string
  rid: string
  pid: string
  type: '采购' | '备货' | '加工' | '核库'
  qty: number
  unit: string
  sid: string
  status: string
}
export type Batch = {
  id: string
  po: string
  sid: string
  pid: string
  qty: number
  production: string
  date: string
  slip?: Doc
  report?: Doc
  no: string
  status: string
  reason: string
  reviewer?: string
  reviewed?: string
  test?: string
  missingX?: boolean
  versions?: { no: string; report?: Doc; slip?: Doc; reason: string }[]
}
export type Complaint = {
  id: string
  date: string
  pid: string
  reason: string
  cat: string
  level: string
  bid: string
  sid?: string
  oid: string
  responsibility: string
  result: string
  confirmed?: string
}
export type Grade = 'A' | 'B' | 'C'
export type RiskRules = Record<Grade, number> & { threshold: number }
export type RiskReport = {
  sid: string
  from: string
  to: string
  items: { id: string; grade: Grade }[]
  rules: RiskRules
  score: number
  actor: string
  time: string
  note: string
}
export type Log = { entity: string; action: string; actor: string; time: string }
export type DB = DispatchData & {
  orders: Order[]
  prefs: Pref[]
  tasks: Task[]
  batches: Batch[]
  cases: Complaint[]
  riskRules?: RiskRules
  riskReports?: RiskReport[]
  notes?: Note[]
  noteDrafts?: Record<string, Note>
  archive?: Fact[]
  logs: Log[]
  role: string
  sid: string
}
// Demonstration only. A is reserved for a manual decision.
export const gradeExamples: Record<Grade, string> = {
  A: '人工复核后指定，暂不自动判定',
  B: '异物、加工错误、非水果腐败',
  C: '水果腐败、数量错误、延迟',
}
export function suggestedGrade(pid: string, cat: string) {
  if (cat === '腐败') return product(pid)?.cat === '水果' ? 'C' : 'B'
  if (cat === '异物' || cat === '加工错误') return 'B'
  if (cat === '数量错误' || cat === '延迟') return 'C'
  return '待确认'
}
export function classify(
  pid: string,
  reason: string,
  category?: string,
): { cat: string; level: Grade | '待确认' } {
  const cat =
    category ||
    (/异物|杂物|头发/.test(reason)
      ? '异物'
      : /腐|烂|坏|霉/.test(reason)
        ? '腐败'
        : /少|数量|漏/.test(reason)
          ? '数量错误'
          : /加工|切/.test(reason)
            ? '加工错误'
            : /延迟|迟到|晚/.test(reason)
              ? '延迟'
              : '其他')
  return {
    cat,
    level: suggestedGrade(pid, cat),
  }
}
export function splitOrder(order: Order, start: number) {
  const tasks: Task[] = []
  const stock = new Map(products.map((p) => [p.id, p.stock]))
  for (const row of order.rows) {
    const p = product(row.pid)!
    const qty = Number(row.qty),
      left = stock.get(p.id)
    function add(type: Task['type'], count: number) {
      if (count > 0)
        tasks.push({
          id: '',
          oid: order.id,
          rid: row.id,
          pid: row.pid,
          qty: count,
          unit: row.unit,
          sid: type === '采购' ? procurementSupplier(row) : '',
          type,
          status: '待分配',
        })
    }
    if (left == null || row.unit !== p.unit) add('核库', qty)
    else {
      const internal = Math.min(left, qty)
      stock.set(p.id, +(left - internal).toFixed(6))
      add('备货', internal)
      add('采购', +(qty - internal).toFixed(6))
    }
    if (needsWork(row.process)) add('加工', row.netKg ?? qty)
  }
  const pos = tasks.filter((t) => t.type === '采购').sort((a, b) => a.sid.localeCompare(b.sid))
  tasks.forEach(
    (t, i) =>
      (t.id =
        t.type === '采购' ? code('PO-DEMO-', start + pos.indexOf(t)) : order.id + '-' + (i + 1)),
  )
  return tasks
}
export function progress(db: DB, oid: string) {
  const list = db.tasks.filter((t) => t.oid === oid)
  const done = list.filter((t) => t.status === '已完成').length
  return { list, done, ready: !!list.length && done === list.length }
}
export const needsWork = (value: string) =>
  !!value.trim() && !/^(无需加工|不去皮|带皮|保留皮|不加工|非去皮)$/.test(value.trim())
export function download(o: Order) {
  const csv = [
    ['订单编号', '客户', '配送日期', '原始表达', '商品', 'SKU', '规格', '加工', '数量', '单位'],
    ...o.rows.map((r) => [
      o.id,
      customerName(o.cid),
      o.delivery,
      r.raw,
      product(r.pid)?.name || '',
      r.pid,
      r.spec,
      r.process,
      r.qty,
      r.unit,
    ]),
  ]
  exportCsv(o.id, csv)
}
export function exportCsv(name: string, csv: (string | number)[][]) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(
    new Blob(
      [
        '\ufeff' +
          csv
            .map((line) =>
              line
                .map(
                  (s) =>
                    '"' +
                    (/^\s*[=+@\-\t\r]/.test(String(s)) ? "'" : '') +
                    String(s).replaceAll('"', '""') +
                    '"',
                )
                .join(','),
            )
            .join('\r\n'),
      ],
      { type: 'text/csv;charset=utf-8' },
    ),
  )
  a.download = name + '.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}
