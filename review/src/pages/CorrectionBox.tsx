import { createPortal } from 'react-dom'
import { useEffect, useState } from 'react'
import { ArrowRight, History, PencilLine, Download } from 'lucide-react'
import { Modal, useApp } from '../ui'
import {
  memoryKey,
  readMemory,
  sameSource,
  suggestions,
  writeCorrection,
  type Correction,
  type Source,
} from '../data/corrections'
import '../styles/corrections.css'

export default function CorrectionBox({
  source,
  fields,
}: {
  source: Source
  fields: Record<string, string>
}) {
  const { notify } = useApp()
  const [rows, setRows] = useState<Correction[]>([])
  const [error, fail] = useState('')
  const [open, show] = useState(false)
  const [removing, remove] = useState<Correction>()
  const first = Object.keys(fields)[0]
  const [field, choose] = useState(first)
  const [original, read] = useState(fields[first])
  const [value, edit] = useState('')
  const [dirty, mark] = useState(false)
  const own = rows.filter((x) => x.owner === source.owner)
  const current = own.filter((x) => sameSource(x, source))
  const saved = current.find((x) => x.field === field && x.original === original.trim())
  const options = suggestions(own, source, field, original)
  const result = dirty ? value : saved?.corrected || ''
  const valid =
    original.trim() &&
    result.trim() &&
    original.trim() !== result.trim() &&
    result.trim() !== saved?.corrected
  function reset(f: string, raw: string) {
    choose(f)
    read(raw)
    mark(false)
    edit('')
  }
  useEffect(() => {
    function refresh() {
      try {
        setRows(readMemory())
        fail('')
      } catch {
        fail('本机纠错记忆无法读取，未覆盖原记录。')
      }
    }
    function sync(e: StorageEvent) {
      if (!e.key || e.key === memoryKey) refresh()
    }
    refresh()
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])
  function commit(entry: Correction, deleting = false) {
    try {
      setRows(writeCorrection(entry, deleting))
      remove(undefined)
      fail('')
      if (!deleting) reset(entry.field, entry.original)
      notify(deleting ? '已从本机移除这条纠错' : '纠错已记到本机，审核状态不变')
    } catch {
      fail('保存失败，请检查浏览器的本机存储权限和空间。')
    }
  }
  function download() {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(own, null, 2)], { type: 'application/json' }),
    )
    const link = document.createElement('a')
    link.href = url
    link.download = '识别纠错记录.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return (
    <section className="ocrBox" aria-label="识别纠错">
      <div className="ocrHeader">
        <PencilLine size={15} />
        <b>识别纠错</b>
        {Object.keys(fields).length > 1 && (
          <select
            aria-label="纠错字段"
            value={field}
            onChange={(e) => reset(e.target.value, fields[e.target.value])}
          >
            {Object.keys(fields).map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
        )}
        {Object.keys(fields).length === 1 && <small>{field}</small>}
        <button className="link" onClick={() => show(true)}>
          <History size={14} />
          纠错记忆{own.length ? ' ' + own.length : ''}
        </button>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (valid)
            commit({
              ...source,
              field,
              original: original.trim(),
              corrected: result.trim(),
              time: new Date().toISOString(),
            })
        }}
      >
        <input
          aria-label="原识别值"
          maxLength={240}
          placeholder="原识别值"
          value={original}
          onChange={(e) => {
            if (dirty && options.includes(value)) {
              edit('')
              mark(false)
            }
            read(e.target.value)
          }}
        />
        <ArrowRight size={15} />
        <input
          aria-label="人工修正值"
          maxLength={240}
          placeholder="输入正确内容"
          value={result}
          onChange={(e) => {
            edit(e.target.value)
            mark(true)
          }}
        />
        <button className="secondary" disabled={!valid}>
          {saved && !dirty ? '已记住' : '保存纠错'}
        </button>
      </form>
      {error && <small role="alert">{error}</small>}
      {!saved && options.length === 1 && (
        <div className="ocrHint">
          <span>
            上次改为 <b>{options[0]}</b>
          </span>
          <button
            className="link"
            onClick={() => {
              edit(options[0])
              mark(true)
            }}
          >
            填入建议
          </button>
        </div>
      )}
      {!saved && options.length > 1 && <small>历史修正不一致，请对照原件确认。</small>}
      {current.length > 0 && (
        <div className="ocrSaved">
          {current.map((x) => (
            <button
              type="button"
              key={JSON.stringify([x.field, x.original])}
              onClick={() => reset(x.field, x.original)}
              title="点击查看或重新修正"
            >
              {x.field}　<del>{x.original}</del> → <strong>{x.corrected}</strong>
            </button>
          ))}
        </div>
      )}
      {open &&
        createPortal(
          <Modal
            title="纠错记忆"
            width={580}
            close={() => {
              show(false)
              remove(undefined)
            }}
          >
            <b>{source.owner}</b>
            <p>仅在本浏览器保存。再次遇到同类材料、相同字段和原值时会提示修正建议，需人工确认。</p>
            {!own.length && <p>还没有纠错记录。填写原识别值和正确内容，点「保存纠错」即可记住。</p>}
            {error && <small role="alert">{error}</small>}
            {own.map((x) => (
              <div
                className="ocrEntry"
                key={JSON.stringify([
                  x.documentId,
                  x.itemId,
                  x.kind,
                  x.file,
                  x.page,
                  x.line,
                  x.field,
                  x.original,
                ])}
              >
                <b>
                  {x.kind} · {x.field}
                </b>
                <div>
                  <del>{x.original}</del> → <strong>{x.corrected}</strong>
                </div>
                <small>
                  {x.file}
                  {x.page ? ' · 第 ' + x.page + ' 页' : ''}
                  {x.line ? ' · 第 ' + x.line + ' 行' : ''} ·{' '}
                  {new Date(x.time).toLocaleString('zh-CN')}
                </small>
                <div>
                  {sameSource(x, source) && (
                    <button
                      className="link"
                      onClick={() => {
                        reset(x.field, x.original)
                        show(false)
                        remove(undefined)
                      }}
                    >
                      修改
                    </button>
                  )}
                  {removing === x ? (
                    <>
                      <button className="link" onClick={() => remove(undefined)}>
                        取消
                      </button>
                      <button className="link" onClick={() => commit(x, true)}>
                        确认移除
                      </button>
                    </>
                  ) : (
                    <button className="link" onClick={() => remove(x)}>
                      移除记忆
                    </button>
                  )}
                </div>
              </div>
            ))}
            {!!own.length && (
              <button onClick={download}>
                <Download />
                导出纠错记录
              </button>
            )}
          </Modal>,
          document.body,
        )}
    </section>
  )
}
