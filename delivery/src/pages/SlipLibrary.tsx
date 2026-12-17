import { createContext, useContext } from 'react'
import { readFile, useApp } from '../ui'
import type { Doc } from '../data/model'
import type { Line, Note } from '../data/receiving'
import '../styles/slip-library.css'

// 仅在嵌入本机演练单据的离线文件中启用。不能按文件名、尺寸或相似度认单。
type Example = {
  sid: string
  no: string
  label: string
  summary: string
  keys: string[]
  pages?: Line[][]
  date?: string
}
const samples: Example[] = JSON.parse(
  document.getElementById('local-deliveries')?.textContent || '[]',
)
const sampleKey = (n: { sid: string; no: string }) =>
  n.sid + '/' + n.no.normalize('NFKC').replace(/\s+/g, '').toUpperCase()
export const ShowSupplier = createContext<(id: string) => void>(() => {})
export function useOpenSlip() {
  const { db, go, notify } = useApp()
  const display = useContext(ShowSupplier)
  const find = (s: Pick<Note, 'sid' | 'no'>) =>
    db.notes?.find((n) => n.sid === db.sid && sampleKey(n) === sampleKey(s))
  const open = (n: Note) => {
    display(n.sid)
    go('delivery', n.id)
    notify('已打开送货单 ' + n.no)
  }
  return { find, open }
}
export function SlipLibrary() {
  const { find, open } = useOpenSlip()
  const { id } = useApp()
  if (!samples.length) return null
  return (
    <section className="localSlips" aria-label="已导入送货单">
      {samples.map((s) => {
        const n = find(s)
        if (!n) return null
        return (
          <button key={s.no} type="button" aria-pressed={id === n.id} onClick={() => open(n)}>
            <span>
              <b>{s.label}</b>
              <small>{s.no}</small>
            </span>
            <span>{s.summary}</span>
          </button>
        )
      })}
    </section>
  )
}
export function SlipSummary({ note }: { note: Note }) {
  const s = samples.find((x) => sampleKey(x) === sampleKey(note))
  return s ? <p className="localSlipSummary">原单明细　{s.summary}</p> : null
}
async function pixels(blob: Blob) {
  const image = await createImageBitmap(blob)
  try {
    const canvas = document.createElement('canvas')
    if (image.width * image.height > 12000000) return ''
    canvas.width = image.width
    canvas.height = image.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(image, 0, 0)
    const rgba = ctx.getImageData(0, 0, canvas.width, canvas.height).data
    const digest = await crypto.subtle.digest('SHA-256', rgba)
    return image.width + 'x' + image.height + ':' + Array.from(new Uint8Array(digest)).join('.')
  } finally {
    image.close()
  }
}
const cache = new Map<string, Promise<string>>()
export async function localSlip(doc: Doc) {
  if (!samples.length || !doc.key || doc.key.startsWith('/samples/') || !crypto.subtle) return
  const hash = await pixels(await readFile(doc.key))
  if (!hash) return
  for (const sample of samples) {
    for (const key of sample.keys) {
      const raw = document.getElementById('sample-' + key)?.textContent
      if (!raw) continue
      if (!cache.has(key))
        cache.set(
          key,
          fetch(raw)
            .then((r) => r.blob())
            .then(pixels),
        )
      if (hash === (await cache.get(key)))
        return { ...sample, pageKey: key, items: sample.pages?.[sample.keys.indexOf(key)] }
    }
  }
}

// 已发布的离线样单没有逐行存页码。只对原图键和供应商均相符的样单按原始行编号补齐。
export function linkOriginals(note: Note): Note {
  const first = note.file?.key
  if (!first) return note
  const example = samples.find((x) => x.sid === note.sid && x.keys[0] === first && x.pages)
  const lines = note.lines.map((l) => {
    if (l.pageKey) return l
    const index = example?.pages?.findIndex((page) => page.some((row) => row.id === l.id)) ?? -1
    const pageKey = index >= 0 ? example!.keys[index] : note.extraPages?.length ? undefined : first
    return pageKey ? { ...l, pageKey } : l
  })
  return { ...note, lines }
}
export async function repeatedPage(file: Doc, pages: Doc[]) {
  if (!file.key || !crypto.subtle) return false
  const hash = await pixels(await readFile(file.key))
  if (!hash) return false
  for (const p of pages) {
    if (!p.key || p.key.startsWith('/samples/')) continue
    const other = await readFile(p.key)
      .then(pixels)
      .catch(() => '')
    if (other === hash) return true
  }
  return false
}
