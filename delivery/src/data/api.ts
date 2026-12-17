import { useEffect, useRef } from 'react'
import { ruleOf } from './archive'
import { readFile } from '../ui'
import { site, supplierName, now, type DB, type Doc } from './model'
import {
  addCompared,
  tableRows,
  type Cite,
  type Compared,
  type Kind,
  type Note,
  type Result,
  type Seen,
} from './receiving'
import { looksFine, makerOf, papers, sampleId, samplePath, slips, type SlipId } from './samples'

export async function call<T>(path: string, data?: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch(site('api/') + path, {
      method: data ? 'POST' : 'GET',
      headers: data ? { 'content-type': 'application/json' } : undefined,
      body: data ? JSON.stringify(data) : undefined,
    })
  } catch {
    throw Error('没有连上后端服务')
  }
  // 没开后端时，静态网站会返回网页而不是 JSON
  const out = await res.json().catch(() => null)
  if (!out) throw Error('没有连上后端服务')
  if (!res.ok)
    throw Object.assign(Error(out.error || '服务出错'), { link: out.link, status: res.status })
  return out
}

async function picture(doc: Doc) {
  const blob = doc.key!.startsWith(samplePath)
    ? await fetch(site(doc.key!)).then((r) => r.blob())
    : await readFile(doc.key!)
  if (!/\.(jpe?g|png|webp|bmp|gif)$/i.test(doc.name) && !blob.type.startsWith('image/'))
    throw Error('只能识别图片，请手工填写')
  const bitmap = await createImageBitmap(blob).catch(() => {
    throw Error('图片打不开，请换一张或手工填写')
  })
  const scale = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.88)
}

export type ReadSlip = {
  other?: Kind | ''
  clear?: boolean
  no: string
  supplier: string
  date: string
  lines: { name: string; spec: string; qty: string; unit: string; made: string }[]
}
export type ReadProof = {
  kind: Kind | ''
  no: string
  name: string
  date: string
  maker?: string
  items: string
  results?: Result[]
  seen?: Seen
}
type Done<T> = { data: T; mode: '本机识别' | 'AI 识别' | '模拟识别' }

// 识别服务没接通时，只有自带的演示样本能给出结果，并标明是模拟；别的图片一律报错，让人手填
const phone = import.meta.env.BASE_URL === './'
async function read<T>(
  type: 'note' | 'proof',
  doc: Doc,
  sample?: T,
  model = false,
): Promise<Done<T>> {
  try {
    const { engine, ...data } = await call<T & { engine?: string }>('recognize', {
      type,
      model,
      ...(phone && !doc.key!.startsWith(samplePath)
        ? { file: doc.key }
        : { image: await picture(doc) }),
    })
    return { data: data as T, mode: engine === '本机' ? '本机识别' : 'AI 识别' }
  } catch (e) {
    if (sample && !model) return { data: sample, mode: '模拟识别' }
    throw e
  }
}
// model 为真时把图片发给外挂模型，只在人点了按钮后用
export function readSlip(doc: Doc, model = false) {
  const s = slips[sampleId(doc) as SlipId]
  return read<ReadSlip>('note', doc, s && { ...s, supplier: supplierName(s.sid) }, model)
}
export function readProof(doc: Doc) {
  const p = papers[sampleId(doc)]
  return read<ReadProof>(
    'proof',
    doc,
    p && {
      kind: p.kind,
      no: p.no,
      name: p.name,
      date: p.date,
      maker: makerOf(sampleId(doc)),
      items: p.items || '',
      results: p.results,
      seen: p.seen || looksFine,
    },
  )
}

// 原有审核台账只同步已通过的单据，独立于个人账号的验收填报。
export function useTableSync(db: DB, on: boolean, save: (change: (d: DB) => void) => void) {
  const sent = useRef(new Map<string, number>())
  useEffect(() => {
    if (!on) return
    for (const n of db.notes || []) {
      if (n.status !== '已通过' || !n.reviewed) continue
      if (n.feishu?.rev === n.rev || sent.current.get(n.id) === n.rev) continue
      sent.current.set(n.id, n.rev)
      const done = (error?: string) => {
        sent.current.delete(n.id)
        save((d) => {
          const x = d.notes?.find((v) => v.id === n.id)
          if (x) x.feishu = { rev: n.rev, at: now(), error }
        })
      }
      call('feishu', { rows: tableRows(n, supplierName(n.sid)) }).then(
        () => done(),
        (e: Error) => done(e.message),
      )
    }
  }, [on, db.notes])
}
export const syncState = (n: Note) =>
  n.feishu?.rev !== n.rev ? '写入中' : n.feishu.error ? '未写入' : '已写入'

// ---------- 审核标准库，只在内部端用 ----------
export type Library = {
  docs: { id: string; name: string; at: string; source: string; parts: number; limits: number }[]
  embed: boolean
}
export type Comparison = { docs: number; items: Compared[]; basis: Record<string, Cite> }
type ToCompare = { id: string; kind: Kind; cat: string; name: string; results?: Result[] }
export const compare = (lines: ToCompare[], issues: { key: string; text: string }[]) =>
  call<Comparison>('standards/compare', { lines, issues })

// 送货单一到内部端就对照标准库比一遍，材料换了会重新比
export function useComparison(db: DB, on: boolean, save: (change: (d: DB) => void) => void) {
  const sent = useRef(new Set<string>())
  useEffect(() => {
    if (!on) return
    for (const n of db.notes || []) {
      const turn = n.id + '|' + n.versions.length
      if (n.compared || n.status === '已通过' || sent.current.has(turn)) continue
      sent.current.add(turn)
      const put = (out: NonNullable<Note['compared']>) => {
        sent.current.delete(turn)
        save((d) => {
          const x = d.notes?.find((v) => v.id === n.id)
          if (!x || x.versions.length !== n.versions.length) return
          const before = x.issues.length
          addCompared(x, out)
          if (x.issues.length !== before) x.rev++ // 有新发现，飞书表格跟着更新
        })
      }
      compare(
        n.lines.flatMap((l) =>
          l.proofs.map((p) => ({
            id: l.id,
            kind: p.kind,
            cat: l.cat,
            name: l.name,
            results: p.results,
          })),
        ),
        // 来源和证照看档案，不用查标准
        n.issues
          .filter((i) => !['maker', 'expired'].includes(ruleOf(i)))
          .map(({ key, text }) => ({ key, text })),
      ).then(put, (e: Error) => put({ error: e.message, docs: 0, items: [], basis: {} }))
    }
  }, [db.notes, on])
}

const base64 = (f: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result).split(',')[1])
    r.onerror = reject
    r.readAsDataURL(f)
  })
export const readLicence = async (f: File) =>
  call<{ kind: string; name: string; no: string; until: string }>('archive/read', {
    image: 'data:' + f.type + ';base64,' + (await base64(f)),
  })
export const library = {
  list: () => call<Library>('standards'),
  add: async (doc: Doc) =>
    call<Library>('standards', { name: doc.name, data: await base64(await readFile(doc.key!)) }),
  sample: () => call<Library>('standards/sample', {}),
  remove: (id: string) => call<Library>('standards/remove', { id }),
  fromFeishu: (url: string) => call<Library>('standards/feishu', { url }),
  search: (q: string) => call<{ hits: Cite[] }>('standards/search', { q }),
}
// 给这家供应商一个二维码，手机扫开就是他的页面
export const invite = (sid: string, fresh = false) =>
  call<{ near: string; far: string; until: number; seen: boolean }>('phone', { sid, fresh })
export type Block = { text?: string; head?: boolean; table?: string[][] }
export const writeDoc = (title: string, blocks: Block[]) =>
  call<{ url: string; opened: boolean }>('feishu/doc', { title, blocks })
export type Status = {
  recognize: boolean
  engine: string
  model?: string
  feishu: boolean
  cli: boolean
  table: string
}
