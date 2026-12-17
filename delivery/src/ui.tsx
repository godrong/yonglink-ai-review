import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import {
  CheckCircle2,
  Clock3,
  AlertCircle,
  ChevronDown,
  X,
  FileText,
  UploadCloud,
  Info,
  ArrowUpRight,
} from 'lucide-react'
import { type DB, type Doc, now, site } from './data/model'

type Context = {
  db: DB
  save: (change: (d: DB) => void, msg?: string, entity?: string) => void
  go: (page: string, id?: string) => void
  notify: (msg: string) => void
  id: string
  portal?: boolean
}
export const AppContext = createContext<Context>(null!)
export const useApp = () => useContext(AppContext)
export function Title({
  title,
  sub,
  children,
}: {
  title: string
  sub?: string
  children?: ReactNode
}) {
  return (
    <div className="title flex">
      <div>
        <h1>{title}</h1>
        {sub && <p>{sub}</p>}
      </div>
      <div className="actions">{children}</div>
    </div>
  )
}
export function CardTitle({ title, children }: { title: ReactNode; children?: ReactNode }) {
  return (
    <div className="cardTitle flex">
      <h2>{title}</h2>
      <div className="actions">{children}</div>
    </div>
  )
}
export function Badge({
  children,
  tone,
  plain = false,
}: {
  children: string
  tone?: string
  plain?: boolean
}) {
  const c =
    tone ||
    (/缺失|异物|高风险|B 级|待补/.test(children)
      ? 'red'
      : /待|疑|调查/.test(children)
        ? 'orange'
        : /配送中|履约中|历史|复核/.test(children)
          ? 'blue'
          : /完成|通过|确认|已|明示/.test(children)
            ? 'green'
            : 'gray')
  const Icon = c === 'green' ? CheckCircle2 : c === 'red' ? AlertCircle : Clock3
  return (
    <span className={'badge ' + c}>
      {!plain && <Icon size={13} />}
      {children}
    </span>
  )
}
export function Note({ children, warn = false }: { children: ReactNode; warn?: boolean }) {
  return (
    <div className={'note ' + (warn ? 'orange' : 'mint')}>
      <Info size={16} />
      <div>{children}</div>
    </div>
  )
}
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  )
}
export function Select({
  list,
  value,
  onChange,
  label,
  disabled,
}: {
  list: (string | [string, string])[]
  value: string
  onChange: (v: string) => void
  label?: string
  disabled?: boolean
}) {
  return (
    <span className="select">
      <select
        aria-label={label}
        disabled={disabled}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {list.map((v) =>
          typeof v === 'string' ? (
            <option key={v}>{v}</option>
          ) : (
            <option key={v[0]} value={v[0]}>
              {v[1]}
            </option>
          ),
        )}
      </select>
      <ChevronDown size={14} />
    </span>
  )
}
export function Tabs({
  items,
  value,
  set,
}: {
  items: string[]
  value: string
  set: (v: string) => void
}) {
  return (
    <div className="tabs">
      {items.map((t) => (
        <button key={t} className={t === value ? 'active' : ''} onClick={() => set(t)}>
          {t}
        </button>
      ))}
    </div>
  )
}
export function Empty({ text = '暂无符合条件的记录' }: { text?: string }) {
  return (
    <div className="empty">
      <FileText size={28} />
      {text}
    </div>
  )
}
export function Modal({
  title,
  close,
  children,
  width = 540,
}: {
  title: string
  close: () => void
  children: ReactNode
  width?: number
}) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [close])
  return (
    <div
      className="overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <section className="modal" role="dialog" aria-label={title} style={{ width }}>
        <CardTitle title={title}>
          <button className="icon" aria-label="关闭" onClick={close}>
            <X />
          </button>
        </CardTitle>
        <div className="stack pad">{children}</div>
      </section>
    </div>
  )
}
function openFiles() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const r = indexedDB.open('yl-documents', 1)
    r.onupgradeneeded = () => r.result.createObjectStore('documents')
    r.onsuccess = () => {
      r.result.onversionchange = () => r.result.close()
      resolve(r.result)
    }
    r.onerror = () => reject(r.error)
  })
}
export async function readFile(key: string) {
  const db = await openFiles()
  const own = await new Promise<File | undefined>((resolve, reject) => {
    const r = db.transaction('documents').objectStore('documents').get(key)
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
  if (own) return own
  // 别的设备拍的，向后端要
  const res = await fetch(site('api/files/') + key)
  if (!res.ok || !/^(image|application\/pdf)/.test(res.headers.get('content-type') || ''))
    throw Error('没有这个文件')
  const b = await res.blob()
  return new File([b], key, { type: b.type })
}
// 手机用局域网地址打开时，浏览器不提供 randomUUID
const fileKey = () =>
  [...crypto.getRandomValues(new Uint8Array(16))]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
export async function storeFile(f: File, mustShare = false): Promise<Doc> {
  const db = await openFiles()
  const key = fileKey()
  // 也存到后端，手机和电脑都能看到。没开后端就只在这个浏览器里
  const sent = await fetch(site('api/files/') + key, {
    method: 'POST',
    headers: { 'content-type': 'application/octet-stream' },
    body: f,
  }).catch(() => undefined)
  if (mustShare && !sent?.ok) throw Error('照片没有传上去，请检查网络后重拍')
  return new Promise((resolve, reject) => {
    const tx = db.transaction('documents', 'readwrite')
    tx.objectStore('documents').put(f, key)
    tx.oncomplete = () => resolve({ name: f.name, key, at: now() })
    tx.onabort = () => reject(tx.error)
  })
}
export function Upload({
  label,
  change,
  accept = 'image/*,.pdf,.xls,.xlsx,.csv',
}: {
  label: string
  change: (d: Doc) => void
  accept?: string
}) {
  const { notify } = useApp()
  return (
    <label className="upload">
      <UploadCloud size={18} />
      {label}
      <input
        hidden
        type="file"
        accept={accept}
        onChange={async (e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (!f) return
          try {
            change(await storeFile(f))
          } catch {
            notify('文件保存失败，请检查浏览器存储空间')
          }
        }}
      />
    </label>
  )
}
export function Preview({ file }: { file: Doc }) {
  const [src, setSrc] = useState('')
  const [err, setErr] = useState(false)
  const [content, setContent] = useState('')
  useEffect(() => {
    let link = '',
      live = true
    setSrc('')
    setErr(false)
    setContent('')
    if (file.key)
      readFile(file.key)
        .then((f) => {
          if (live) {
            link = URL.createObjectURL(f)
            setSrc(link)
            if (/\.csv$/i.test(f.name))
              f.slice(0, 4096)
                .text()
                .then((s) => {
                  if (live) setContent(s.split(/\r?\n/).slice(0, 6).join('\n'))
                })
          }
        })
        .catch(() => setErr(true))
    return () => {
      live = false
      URL.revokeObjectURL(link)
    }
  }, [file.key])
  return (
    <div className="doc">
      {err ? (
        '无法读取本地文件'
      ) : (
        <a download={file.name} href={src || undefined}>
          <FileText size={15} />
          {file.name}
          {src && <ArrowUpRight size={14} />}
        </a>
      )}
      {src &&
        (/\.(jpg|png|jpeg|webp|gif|bmp)$/i.test(file.name) ? (
          <img src={src} />
        ) : /\.pdf$/i.test(file.name) ? (
          <iframe title={file.name} src={src} />
        ) : content ? (
          <pre>{content}</pre>
        ) : (
          <small>仅保存原件，点击文件名下载查看</small>
        ))}
    </div>
  )
}
