import { displayNote, members, labelFor, freshSummary, freshKinds } from './fresh'
import { productName } from './productName'
import { supplierName, type Doc } from './model'
import { dateName, needed, type Note } from './receiving'

export type Attachment = {
  doc?: Doc
  image?: string
  file?: File
  box?: [number, number, number, number]
  note?: string
}
export type ReportRow = Attachment & {
  id: string
  product: string
  kind: string
  number?: string
  date?: string
  dateLabel?: string
  detail?: string
  lineId?: string
  line?: number
  page?: number
  lineBox?: [number, number, number, number]
  amount?: number
  missing?: boolean
}
export type Delivery = {
  id: string
  no: string
  order?: Note
  source: '本机测试' | '供应商提交' | '本机导入' | '演示单据' | '品控代传'
  supplier: string
  date: string
  code?: string
  total?: number
  slips?: Attachment[]
  rows: ReportRow[]
}

// 以系统分配的送货单 ID 归集。不同供应商可以有同名的纸质单号。
export function forReview(note: Note): Delivery {
  note = displayNote(note)
  const rows: ReportRow[] = []
  const docs = note.file ? [note.file, ...(note.extraPages || [])] : []
  for (const l of note.lines) {
    const group = members(note.lines, l)
    const title = group.length > 1 ? labelFor(group) + ' · ' + freshSummary(group) : productName(l)
    const page = l.pageKey ? docs.findIndex((f) => f.key === l.pageKey) + 1 || undefined : undefined
    for (const [index, p] of l.proofs.entries()) {
      const issues = note.issues.filter((i) => i.line === l.id && (!i.kind || i.kind === p.kind))
      rows.push({
        id: JSON.stringify([l.id, index, p.kind, p.file?.key, p.no, p.date, note.versions.length]),
        lineId: l.id,
        page,
        product: freshKinds.includes(p.kind) ? title : productName(l),
        kind: p.kind,
        number: p.no,
        doc: p.file,
        detail: [l.made && l.made + ' 生产', p.name, p.maker, p.seen?.verdict]
          .filter(Boolean)
          .join(' · '),
        dateLabel: dateName(p.kind),
        date: p.date,
        note: issues.map((i) => i.text).join(' ') || '请核对报告品名、批次和送货单明细。',
      })
    }
    for (const kind of needed(l)) {
      if (!l.proofs.some((p) => p.kind === kind))
        rows.push({
          id: JSON.stringify([l.id, kind, 'missing']),
          lineId: l.id,
          page,
          product: freshKinds.includes(kind) ? title : productName(l),
          detail: [l.made && l.made + ' 生产'].filter(Boolean).join(' · '),
          kind,
          missing: true,
          note: '这项材料还未提交。',
        })
    }
  }
  return {
    id: note.id,
    order: note,
    no: note.no,
    source:
      note.entry === '模拟识别' && !note.createdAt
        ? '演示单据'
        : note.source === '供应商上传'
          ? '供应商提交'
          : '品控代传',
    supplier: supplierName(note.sid),
    date: note.date,
    slips: docs.length ? docs.map((doc) => ({ doc })) : undefined,
    rows,
  }
}

// 导入历史单据只用于本机核对，不走供应商上传、催办或飞书同步。
function database() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('yl-delivery-reviews', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('local', { keyPath: 'id' })
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}
export async function localDeliveries(add?: Delivery) {
  const db = await database()
  try {
    return await new Promise<Delivery[]>((resolve, reject) => {
      const tx = db.transaction('local', add ? 'readwrite' : 'readonly')
      const store = tx.objectStore('local')
      if (add) store.add(add)
      const query = store.getAll()
      tx.oncomplete = () => resolve(query.result)
      tx.onabort = () => reject(tx.error)
    })
  } finally {
    db.close()
  }
}
export async function reportId(file: File) {
  const bytes = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
  return [...new Uint8Array(bytes)].map((x) => x.toString(16).padStart(2, '0')).join('')
}
