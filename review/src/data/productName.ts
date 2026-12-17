import type { Line } from './receiving'

// 旧单仍能读出分开保存的规格。编辑品名后，整段文字只保存一次。
export function productName(line: Pick<Line, 'name' | 'spec'>) {
  const spec = line.spec?.trim()
  if (!spec || !line.name.trim()) return line.name
  const range = spec.match(/^(\d+)\s*[-–—]\s*(\d+)$/)
  const suffix = range ? '（' + range[1] + '-' + range[2] + '）' : spec
  const compact = (s: string) => s.normalize('NFKC').replace(/\s+/g, '').replace(/[–—]/g, '-')
  if (compact(line.name).endsWith(compact(suffix))) return line.name
  return line.name.trimEnd() + (/^[（(]/.test(suffix) ? '' : ' ') + suffix
}
