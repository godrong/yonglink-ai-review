export class Fail extends Error {
  constructor(status, message, link) {
    super(message)
    this.status = status
    this.link = link
  }
}
export const kinds = [
  '出厂检验报告',
  '第三方检测报告',
  '承诺达标合格证',
  '动物检疫证明',
  '肉品品质检验合格证',
]
export const text = (v, max = 60) =>
  typeof v === 'string' || typeof v === 'number' ? String(v).trim().slice(0, max) : ''

// 二〇二六年十二月十六日 这样的大写日期先换成数字
const digits = '〇一二三四五六七八九'
const month = (s) => {
  const [a, b] = s.split('十')
  if (b === undefined) return digits.indexOf(s)
  return (a ? digits.indexOf(a) : 1) * 10 + (b ? digits.indexOf(b) : 0)
}
function chinese(s) {
  const m = s
    .replace(/[零○OoＯ0]/g, '〇')
    .match(
      /([〇一二三四五六七八九]{4})年([一二三四五六七八九十]{1,3})月([一二三四五六七八九十]{1,3})日/,
    )
  if (!m) return ''
  return [...m[1]].map((c) => digits.indexOf(c)).join('') + '-' + month(m[2]) + '-' + month(m[3])
}
// 读不全或不存在的日期一律留空，让人填
export function date(v) {
  const raw = text(v).replace(/\s/g, '')
  const s0 = chinese(raw) || raw
  const m =
    s0.match(/^(\d{4})[年./-](\d{1,2})[月./-](\d{1,2})日?$/) || s0.match(/^(\d{4})(\d{2})(\d{2})$/)
  if (!m) return ''
  const s = m[1] + '-' + m[2].padStart(2, '0') + '-' + m[3].padStart(2, '0')
  const d = new Date(s + 'T00:00:00Z')
  return !isNaN(d) && d.toISOString().slice(0, 10) === s ? s : ''
}
