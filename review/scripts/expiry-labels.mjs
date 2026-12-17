// 离线打包时只将明确的截止日期和原件位置带入页面，不携带整页识别文字。
import { validDate } from '../src/data/expiry.ts'
export function expiryLabel(boxes) {
  const hits = []
  for (const label of boxes) {
    if (!/^(?:有效(?:日)?期至|有效期限至|许可证有效期至|营业期限)/.test(label.t.replace(/\s/g, '')))
      continue
    const mid = label.y + label.h / 2
    const parts = boxes
      .filter(
        (b) =>
          b === label ||
          (b.x > label.x && Math.abs(b.y + b.h / 2 - mid) < Math.max(label.h, b.h) * 0.65),
      )
      .sort((a, b) => a.x - b.x)
    const text = parts
      .map((b) => b.t)
      .join('')
      .replace(/\s/g, '')
    if (/长期|无固定/.test(text)) continue
    const dates = [...text.matchAll(/(20\d{2})[年./-](\d{1,2})[月./-](\d{1,2})(?:日|(?=\D|$))/g)]
    if (!dates.length || (text.startsWith('营业期限') && dates.length !== 2)) continue
    const [, y, m, d] = dates.at(-1)
    const until = y + '-' + m.padStart(2, '0') + '-' + d.padStart(2, '0')
    if (!validDate(until)) continue
    const line = parts.filter((b) => b === label || /[0-9年月日]/.test(b.t))
    const x = Math.max(0, label.x - 0.013),
      top = Math.max(0, Math.min(...line.map((b) => b.y)) - 0.012)
    const end = Math.min(1, Math.max(...line.map((b) => b.x + b.w)) + 0.012),
      bottom = Math.min(1, Math.max(...line.map((b) => b.y + b.h)) + 0.012)
    hits.push({ until, box: [x, top, end - x, bottom - top].map((v) => Math.round(v * 1000) / 10) })
  }
  return hits.length === 1 ? hits[0] : undefined
}
