// 读营业执照、许可证：只要单位名称、证号、到期日。法人、住址这些个人信息一律不取
import { Fail, date, text } from './common.mjs'
import { scan } from './local.mjs'

const types = [
  ['食品生产许可证', /食品生产许可/],
  ['食品经营许可证', /食品经营许可/],
  ['动物防疫条件合格证', /防疫条件/],
  ['生猪定点屠宰证', /定点屠宰/],
  ['营业执照', /营业执照/],
]
export function parseLicence(boxes) {
  const lines = [...boxes].sort((a, b) => a.y - b.y || a.x - b.x)
  const all = lines.map((b) => b.t.replace(/\s/g, ''))
  const joined = all.join('\n')
  // 值可能和栏目名在同一格，也可能在右边那一格
  const after = (label) => {
    for (const b of lines) {
      const m = b.t.replace(/\s/g, '').match(new RegExp('^' + label + '[:：]?(.*)$'))
      if (!m) continue
      if (m.at(-1)) return m.at(-1)
      const mid = b.y + b.h / 2
      const right = lines
        .filter((o) => o.x > b.x + b.w * 0.8 && Math.abs(o.y + o.h / 2 - mid) < b.h)
        .sort((x, y) => x.x - y.x)[0]
      if (right) return right.t.replace(/\s/g, '')
    }
    return ''
  }
  // 年月日常被拆成几块，把同一行右边的拼起来。有起止两个日期的取后一个
  const row = lines.find((b) => /有效.{0,2}期.{0,2}至|营业期限/.test(b.t.replace(/\s/g, '')))
  const mid = row && row.y + row.h / 2
  const until = !row
    ? ''
    : lines
        .filter((b) => b === row || (b.x > row.x && Math.abs(b.y + b.h / 2 - mid) < row.h * 0.8))
        .sort((a, b) => a.x - b.x)
        .map((b) => b.t)
        .join('')
        .replace(/\s/g, '')
        .match(/\d{4}年\d{1,2}月\d{1,2}日|\d{4}[-./]\d{1,2}[-./]\d{1,2}/g)
        ?.at(-1)
  return {
    kind: types.find(([, r]) => r.test(joined))?.[0] || '',
    name: text(after('(?:经营者名称|生产者名称|单位名称|企业名称|名称|称)')),
    no:
      joined.match(/(?:SC|JY|JYB)\d{12,14}/)?.[0] ||
      joined.match(/(?<![0-9A-Z])9[0-9A-Z]{17}(?![0-9A-Z])/)?.[0] ||
      '',
    until: until ? date(until) : '',
  }
}
export async function licence({ image }) {
  const m = /^data:(?:image\/(jpeg|png|webp)|application\/(pdf));base64,([A-Za-z0-9+/=]+)$/.exec(
    image || '',
  )
  if (!m) throw new Fail(400, '只能读图片或 PDF')
  const pages = await scan(Buffer.from(m[3], 'base64'), m[1] || m[2])
  return parseLicence(pages[0].boxes)
}
