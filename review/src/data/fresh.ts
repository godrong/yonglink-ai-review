import type { Kind, Line, Note, Proof } from './receiving'

export const freshKinds: Kind[] = ['动物检疫证明', '肉品品质检验合格证']
export const isFreshProof = (p: Proof) => freshKinds.includes(p.kind)
export const isPackaged = (l: Line) => l.prepacked ?? /预包装/.test(l.name + ' ' + l.spec)
export const separateReport = (l: Line) =>
  isPackaged(l) || l.cat === '原料' || l.cat === '冻品' || l.cat === '鲜肉'
const frozen = (l: Line) => /冻(?!豆腐)/.test(l.name + ' ' + l.spec)
const eligible = (l: Line) => l.cat === '鲜肉' && !frozen(l) && !isPackaged(l) && !l.separateBatch
const signature = (p: Proof) => JSON.stringify([p.file?.key, p.no, p.date, p.name, p.maker, p.seen])
// 每次只处理一张单。不同生产日期、预包装、单独批次、已有不同证明的商品不能合并。
export function bindFresh(lines: Line[]) {
  const rows = lines.map(
    ({ freshOwner: _, ...l }): Line => ({
      ...l,
      cat: l.cat === '鲜肉' && frozen(l) ? '冻品' : l.cat,
    }),
  )
  const buckets = new Map<string, Line[]>()
  for (const l of rows) {
    if (!eligible(l)) continue
    const key = l.made || ''
    if (!buckets.has(key)) buckets.set(key, [])
    buckets.get(key)!.push(l)
  }
  for (const batch of buckets.values()) {
    if (batch.length < 2) continue
    const proofs = batch.flatMap((l) => l.proofs.filter(isFreshProof))
    if (freshKinds.some((k) => new Set(proofs.filter((p) => p.kind === k).map(signature)).size > 1))
      continue
    const first = batch[0]
    for (const l of batch) {
      l.proofs = l.proofs.filter((p) => !isFreshProof(p))
      if (l !== first) l.freshOwner = first.id
    }
    for (const kind of freshKinds) {
      const p = proofs.find((p) => p.kind === kind)
      if (p) first.proofs.push(p)
    }
  }
  return rows
}
export const members = (lines: Line[], leader: Line) =>
  lines.filter((l) => l.id === leader.id || l.freshOwner === leader.id)
export const leaders = (lines: Line[]) =>
  lines.filter((l) => !l.freshOwner && lines.some((x) => x.freshOwner === l.id))
export const labelFor = (rows: Line[]) => '同批鲜肉 ' + rows.length + ' 项'
export const freshSummary = (rows: Line[]) => rows.map((l) => l.name || '未填品名').join('、')

// 改类、拆组、勾选预包装或删除首项时，原来的两证留给仍在该批的商品。
export function editFresh(note: Note, change: (draft: Note) => void) {
  note.lines = bindFresh(note.lines)
  const before = leaders(note.lines).map((l) => ({
    id: l.id,
    date: l.made,
    ids: members(note.lines, l).map((x) => x.id),
    proofs: l.proofs.filter(isFreshProof),
  }))
  const file = note.file?.key
  change(note)
  if (file === note.file?.key)
    for (const batch of before) {
      const rest = note.lines.filter(
        (l) => batch.ids.includes(l.id) && eligible(l) && l.made === batch.date,
      )
      if (!rest.length || rest.some((l) => l.id === batch.id)) continue
      const owner = note.lines.find((l) => l.id === batch.id)
      if (owner) owner.proofs = owner.proofs.filter((p) => !isFreshProof(p))
      for (const p of batch.proofs)
        if (!rest[0].proofs.some((x) => x.kind === p.kind)) rest[0].proofs.push(p)
    }
  note.lines = bindFresh(note.lines)
}
export function displayNote(n: Note) {
  const lines = bindFresh(n.lines)
  const issues = n.issues.filter(
    (i) =>
      !i.kind ||
      !freshKinds.includes(i.kind) ||
      !i.key.includes('|missing|') ||
      !lines.find((l) => l.id === i.line)?.freshOwner,
  )
  if (!n.returned || n.returned.by !== '机审' || issues.length === n.issues.length)
    return { ...n, lines, issues }
  const reason = issues
    .filter((i) => !i.remark && (i.level === '退回' || i.level === '待补'))
    .map((i) => {
      const l = lines.find((x) => x.id === i.line)
      const group = l && members(lines, l)
      return (
        (i.kind && freshKinds.includes(i.kind) && group && group.length > 1
          ? labelFor(group)
          : l?.name || '商品') +
        '：' +
        i.text
      )
    })
    .join('\n')
  return { ...n, lines, issues, returned: { ...n.returned, reason } }
}

export function proofLine(lines: Line[], l: Line, k: Kind) {
  return l.freshOwner && freshKinds.includes(k) ? lines.find((x) => x.id === l.freshOwner) || l : l
}
