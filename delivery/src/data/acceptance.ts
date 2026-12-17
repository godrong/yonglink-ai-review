import type { Line, Note } from './receiving.ts'

export const destinations = {
  果蔬: '果蔬验收结果',
  肉禽: '肉禽验收结果',
  冻品: '冻品验收结果',
  标品: '标品验收结果',
} as const
export type Group = keyof typeof destinations
export const groups = Object.keys(destinations) as Group[]
export const byWeight = (g: Group) => g === '肉禽' || g === '果蔬'
export const itemField = (g: Group) =>
  g === '果蔬' ? '原料名称-通过电脑粘贴' : g === '肉禽' ? '原料名称' : '产品信息'
export const qtyField = (g: Group) => (byWeight(g) ? '采购数量/公斤' : '采购数量')

export function destination(cat: Line['cat']): Group | '' {
  switch (cat) {
    case '蔬菜':
    case '水果':
      return '果蔬'
    case '鲜肉':
      return '肉禽'
    case '冻品':
      return '冻品'
    case '粮油调料':
      return '标品'
    default:
      return ''
  }
}
export function quantity(line: Line, group: Group | '') {
  const q = line.qty.trim()
  if (!group || !/^\d+(\.\d+)?$/.test(q) || !Number.isFinite(+q) || +q <= 0) return ''
  if (!byWeight(group)) return q
  const unit = line.unit.trim().toLowerCase()
  if (unit === '斤') return String(+q / 2)
  if (/^(g|克)$/.test(unit)) return String(+q / 1000)
  return /^(公斤|千克|kg)$/.test(unit) ? q : ''
}
export function prepare(note: Note) {
  if (note.status !== '已通过' || !note.reviewed) throw Error('请先完成人工审核')
  return note.lines.map((line) => {
    const group = destination(line.cat)
    return {
      id: line.id,
      group,
      name: line.name,
      qty: quantity(line, group),
      made: line.made,
    }
  })
}
export type ReportLine = ReturnType<typeof prepare>[number]

export function reportFields(group: Group, row: ReportLine, supplier: string, arrival: string) {
  if (!row.name.trim() || !supplier.trim() || !arrival)
    throw Error('请核对来货日期、供应商和商品名称')
  if (!/^\d+(\.\d+)?$/.test(row.qty) || !Number.isFinite(+row.qty) || +row.qty <= 0)
    throw Error('请核对采购数量，按公斤填报时需要实际重量')
  return {
    来货日期: arrival,
    供应商名称: supplier.trim(),
    [itemField(group)]: row.name.trim(),
    [qtyField(group)]: Number(row.qty),
    ...(!byWeight(group) && row.made ? { 生产日期: row.made } : {}),
  }
}
