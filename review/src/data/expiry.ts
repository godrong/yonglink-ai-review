// 按上海自然日计算，到期当天仍有效。前端和飞书定时任务共用。
export function shanghaiDay(time = Date.now()) {
  return new Date(time + 8 * 3600000).toISOString().slice(0, 10)
}

export function validDate(value: string) {
  return (
    /^\d{4}-\d\d-\d\d$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value
  )
}

export function anniversary(issued: string) {
  if (!validDate(issued)) return ''
  const next = String(Number(issued.slice(0, 4)) + 1) + issued.slice(4)
  return validDate(next) ? next : issued.endsWith('-02-29') ? next.slice(0, 8) + '28' : ''
}

export const stages = ['逾期', '7 天内', '8–30 天', '待核实', '有效'] as const
export type Stage = (typeof stages)[number]
export type Schedule = {
  id: string
  owner: string
  title: string
  deadline: string
  basis: '复检' | '到期'
  long?: boolean
}
export function timing(row: Schedule, today: string) {
  const days = validDate(row.deadline)
    ? (Date.parse(row.deadline) - Date.parse(today)) / 86400000
    : null
  const stage: Stage = row.long
    ? '有效'
    : days === null
      ? '待核实'
      : days < 0
        ? '逾期'
        : days <= 7
          ? '7 天内'
          : days <= 30
            ? '8–30 天'
            : '有效'
  const label = row.long
    ? '长期有效'
    : days === null
      ? '待核实'
      : days < 0
        ? row.basis === '复检'
          ? '复检逾期'
          : '已过期'
        : days === 0
          ? '今日' + row.basis
          : days <= 7
            ? '即将' + row.basis
            : days <= 30
              ? '临期'
              : '有效'
  const left =
    days === null || row.long
      ? ''
      : days === 0
        ? '今天'
        : days < 0
          ? '已超 ' + -days + ' 天'
          : '剩 ' + days + ' 天'
  const level =
    stage === '有效'
      ? ''
      : days === null
        ? '核实'
        : days < 0
          ? '逾期'
          : days === 0
            ? '当天'
            : days <= 7
              ? '7天'
              : '30天'
  const roles = !level
    ? []
    : level === '核实'
      ? ['品控']
      : level === '30天'
        ? ['供应商']
        : level === '逾期'
          ? ['供应商', '品控', '采购负责人']
          : ['供应商', '品控']
  return { days, stage, label, left, level, roles }
}

export function message(row: Schedule, today: string) {
  const { level, left } = timing(row, today)
  return (
    row.title +
    ' · ' +
    (level === '核实'
      ? '日期待核实，请核对原件'
      : row.long
        ? '长期有效'
        : row.basis + '日 ' + row.deadline + '（' + left + '）')
  )
}
