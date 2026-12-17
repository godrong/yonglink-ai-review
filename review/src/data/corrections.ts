// 只记录复核人点过保存的纠错。原始报告、客户订货偏好和审核结论互不改写。
export type Source = {
  owner: string
  kind: string
  documentId: string
  itemId: string
  file: string
  page?: number
  line?: number
}

export type Correction = Source & {
  field: string
  original: string
  corrected: string
  time: string
}

export const memoryKey = 'yl-recognition-corrections-v1'

export function readMemory(): Correction[] {
  const data = JSON.parse(localStorage.getItem(memoryKey) || '[]')
  if (
    !Array.isArray(data) ||
    !data.every(
      (x) =>
        x &&
        [
          'owner',
          'kind',
          'documentId',
          'itemId',
          'file',
          'field',
          'original',
          'corrected',
          'time',
        ].every((k) => typeof x[k] === 'string'),
    )
  )
    throw Error('无法读取纠错记忆')
  return data
}

export function sameSource(a: Source, b: Source) {
  return (
    a.owner === b.owner &&
    a.documentId === b.documentId &&
    a.itemId === b.itemId &&
    a.file === b.file &&
    a.page === b.page &&
    a.line === b.line &&
    a.kind === b.kind
  )
}

export function suggestions(rows: Correction[], source: Source, field: string, original: string) {
  // 不对日期、批次做模糊匹配。同一原值有多种修正时，留给人查看记录。
  const hits = rows.filter(
    (x) =>
      x.owner === source.owner &&
      x.kind === source.kind &&
      x.field === field &&
      x.original === original.trim() &&
      !sameSource(x, source),
  )
  return Array.from(new Set(hits.map((x) => x.corrected)))
}

export function writeCorrection(entry: Correction, remove = false) {
  const rows = readMemory()
  const kept = rows.filter(
    (x) =>
      !(
        sameSource(x, entry) &&
        x.field === entry.field &&
        x.original === entry.original &&
        (!remove || x.time === entry.time)
      ),
  )
  if (!remove) {
    if (
      !entry.original.trim() ||
      !entry.corrected.trim() ||
      entry.original.trim() === entry.corrected.trim()
    )
      throw Error('请检查原值和修正值')
    kept.unshift(entry)
  }
  localStorage.setItem(memoryKey, JSON.stringify(kept))
  return kept
}
