import {
  code,
  customers,
  day,
  product,
  products,
  suppliers,
  splitOrder,
  type DB,
  type Order,
  type Row,
} from './model'
import { confirmOrder, nextId } from './orders'
import type { WeekPlan, Recipe } from './recipes'
import type { WorkPlan } from './capacity'

export type PlatformLine = {
  line: string
  external: string
  name: string
  brand: string
  spec: string
  unit: string
  amount: string
  star: string
  vendor: string
}
export type IndexEntry = {
  cid: string
  external: string
  name: string
  brand: string
  spec: string
  unit: string
  pid: string
  star: string
  vendor: string
}
export type DispatchData = {
  dispatchReady?: boolean
  mapping?: IndexEntry[]
  weeks?: WeekPlan[]
  recipes?: Recipe[]
  workPlans?: WorkPlan[]
}
export const points = customers.map((name, i): [string, string] => [code('C', i + 1), name])
export const schools = points.filter(([, name]) => name.includes('学校'))
export const kitchens = points.filter(([, name]) => /学校|食堂|厨房/.test(name))
export const weights = products.filter((p) => p.unit === 'kg')
export const round = (n: number) => Number(n.toFixed(6))
export function offset(date: string, n: number) {
  const d = new Date(date + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
export function addOrder(
  d: DB,
  data: Pick<Order, 'cid' | 'delivery' | 'channel' | 'rows' | 'raw'> & { originKey: string },
) {
  if (d.orders.some((o) => o.originKey === data.originKey)) return
  const order: Order = { ...data, status: '履约中', id: nextId(d), date: day() }
  confirmOrder(d, order, '')
  d.tasks.unshift(
    ...splitOrder(order, 1 + d.tasks.filter((t) => t.id.startsWith('PO-DEMO-')).length),
  )
}
export function makeRow(
  pid: string,
  qty: number,
  process: string,
  source: string,
  raw: string,
): Row {
  const p = product(pid)!
  return {
    id: crypto.randomUUID(),
    pid,
    qty: String(round(qty)),
    unit: p.unit,
    spec: p.spec,
    raw,
    process,
    source,
  }
}
// Each input record stays on one line. Excel copy/paste uses tabs, exported CSV may quote cells.
export function readTable(text: string, header: string[]) {
  const lines = text
    .replace(/^\ufeff/, '')
    .split(/\r?\n/)
    .filter((s) => s.trim())
  if (!lines.length) throw Error('请先输入数据')
  const tab = lines[0].includes('\t')
  const rows = lines.map((line, i) => {
    const cells: string[] = []
    let quoted = false,
      cell = ''
    for (let j = 0; j < line.length; j++) {
      const ch = line[j]
      if (ch === '"') {
        if (quoted && line[j + 1] === '"') {
          cell += '"'
          j++
        } else quoted = !quoted
      } else if (!quoted && (tab ? ch === '\t' : ch === ',' || ch === '，')) {
        cells.push(cell.trim())
        cell = ''
      } else cell += ch
    }
    cells.push(cell.trim())
    if (quoted || cells.length !== header.length)
      throw Error('第 ' + (i + 1) + ' 行格式有误，应为 ' + header.length + ' 列')
    return cells
  })
  if (header.every((h, i) => h === rows[0][i])) rows.shift()
  if (!rows.length || rows.length > 500) throw Error('请一次提供 1 至 500 行数据')
  return rows
}
export const demandHeader = [
  '行号',
  '采购平台编码',
  '商品',
  '品牌',
  '规格',
  '单位',
  '需求量',
  '加工要求',
]
export const sampleDemand = [
  ['01', 'YG-1101', '大米', '禾田', '25kg/袋', '袋', '12', ''],
  ['02', 'YG-1102', '大米', '丰谷', '25kg/袋', '袋', '8', ''],
  ['03', 'YG-2110', '猪前腿肉', '鲜源', '偏瘦', '斤', '330', '去皮 切细丝'],
  ['04', 'YG-3201', '土豆', '田园', '散装', '斤', '150', ''],
  ['05', 'YG-1103', '大米', '稻香', '25kg/袋', '袋', '6', ''],
]
export const defaultIndex: IndexEntry[] = sampleDemand
  .slice(0, 4)
  .map(([, external, name, brand, spec, unit], i) => ({
    cid: 'C001',
    external,
    name,
    brand,
    spec,
    unit,
    pid: ['P005', 'P005', 'P001', 'P002'][i],
    star: ['XK-101-A', 'XK-101-B', 'XK-302', 'XK-401'][i],
    vendor: ['示例粮油一厂', '示例粮油二厂', '示例鲜肉供应商', '示例蔬菜供应商'][i],
  }))
export function demandKey(x: IndexEntry) {
  return JSON.stringify(
    [x.cid, x.external, x.name, x.brand, x.spec, x.unit].map((s) => s.trim().toLowerCase()),
  )
}
export const normUnit = (s: string) => (/^(斤|公斤|千克|kg)$/i.test(s) ? 'kg' : s)
export function indexIssue(x: IndexEntry) {
  const p = product(x.pid)
  if (!p) return '请选择内部商品'
  if (![x.external, x.brand, x.name, x.spec, x.star, x.vendor].every((s) => s.trim()))
    return '请补全编码、商品、品牌、规格和供货方'
  if (!suppliers.includes(x.vendor)) return '供货方不在示例供应商档案'
  if (normUnit(x.unit) !== p.unit) return '单位不一致，请先核实原始数据'
  if (/[袋箱条]/.test(p.unit) && p.spec.toLowerCase() !== x.spec.toLowerCase())
    return '包装规格与内部档案不符'
  return ''
}
export function putMapping(list: IndexEntry[], item: IndexEntry) {
  return [item, ...list.filter((x) => demandKey(x) !== demandKey(item))]
}
