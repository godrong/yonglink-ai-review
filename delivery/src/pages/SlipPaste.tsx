import { useEffect, useRef, useState } from 'react'
import { ClipboardPaste, LoaderCircle } from 'lucide-react'
import { Modal, storeFile, useApp } from '../ui'
import type { useNoteEditor } from './useNoteEditor'
import '../styles/slip-paste.css'

const shortcut = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘V' : 'Ctrl+V'
const formats = new Map([
  ['image/png', 'png'],
  ['image/jpeg', 'jpg'],
  ['image/webp', 'webp'],
  ['image/bmp', 'bmp'],
  ['image/gif', 'gif'],
])

// 一张截图常同时带有 HTML 和多种图片格式，每个条目只读一份。
async function readImages() {
  const items = await navigator.clipboard.read()
  return Promise.all(
    items.flatMap((item) => {
      const type = item.types.find((t) => formats.has(t))
      return type ? [item.getType(type)] : []
    }),
  )
}

export default function SlipPaste({ editor }: { editor: ReturnType<typeof useNoteEditor> }) {
  const { notify } = useApp()
  const [reading, setReading] = useState(false)
  const [message, hint] = useState('')
  const [pending, confirm] = useState<File>()
  const current = useRef(editor)
  const active = useRef(false)
  const importing = useRef(false)
  current.current = editor
  useEffect(() => {
    active.current = true
    return () => {
      active.current = false
    }
  }, [])

  async function receive(get: () => Promise<Blob[]>, replacement?: File) {
    if (importing.current || current.current.busy) return
    importing.current = true
    setReading(true)
    hint('')
    try {
      const images = await get()
      if (!active.current) return
      if (images.length > 1) return hint('一次只能导入一张送货单图片，请分别复制。')
      const blob = images[0]
      const ext = formats.get(blob?.type)
      if (!blob?.size || !ext) return hint('没有找到可用图片，请复制送货单照片或截图。')
      if (!replacement) {
        const image = await createImageBitmap(blob).catch(() => null)
        if (!image) return hint('图片打不开，请重新截图或上传文件。')
        image.close()
      }
      if (!active.current || current.current.busy) return
      const file =
        replacement || new File([blob], '送货单-' + Date.now() + '.' + ext, { type: blob.type })
      const { d } = current.current
      const hasDraft = !!(d.file || d.lines.length || d.no)
      if (hasDraft && !replacement) return confirm(file)
      const doc = await storeFile(file).catch(() => null)
      if (!active.current) return
      if (!doc) return hint('保存图片失败，请检查浏览器存储空间。')
      const latest = current.current
      if (
        latest.busy ||
        latest.d.file?.key !== d.file?.key ||
        latest.d.lines.length !== d.lines.length ||
        latest.d.no !== d.no
      )
        return hint('草稿已变化，请核对后重新粘贴。')
      confirm(undefined)
      await latest.loadSlip(doc, false, hasDraft)
    } catch {
      hint('浏览器无法读取剪贴板，请在本页按 ' + shortcut + ' 粘贴图片，或选择「上传送货单」。')
    } finally {
      importing.current = false
      if (active.current) setReading(false)
    }
  }

  useEffect(() => {
    function paste(event: ClipboardEvent) {
      if (event.defaultPrevented || document.querySelector('[role="dialog"], dialog[open]')) return
      const target = event.target
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable || target.closest('input, textarea, select, [role="textbox"]'))
      )
        return
      const data = event.clipboardData
      if (!data) return
      const images = Array.from(data.files).filter((f) => f.type.startsWith('image/'))
      if (!images.length) return
      event.preventDefault()
      if (importing.current || current.current.busy) return notify('正在处理送货单，请完成后再粘贴')
      void receive(async () => images)
    }
    window.addEventListener('paste', paste)
    return () => window.removeEventListener('paste', paste)
  }, [notify])
  return (
    <div className="slipPaste">
      <button
        className="secondary"
        onClick={() => receive(readImages)}
        disabled={reading || editor.busy}
      >
        {reading ? <LoaderCircle className="spin" /> : <ClipboardPaste />}
        {reading ? '正在导入图片' : '从剪贴板导入'}
        <kbd aria-hidden="true">{shortcut}</kbd>
      </button>
      <small role="status" className={message ? 'pasteWarning' : ''}>
        {message || '复制送货单照片或截图，直接粘贴即可'}
      </small>
      {pending && (
        <Modal
          title="替换当前送货单草稿？"
          close={() => {
            if (!reading) confirm(undefined)
          }}
        >
          <p>识别成功后替换草稿。已导入的原图会打开对应工单，识别失败会保留原草稿。</p>
          <div className="actions end">
            <button disabled={reading} onClick={() => confirm(undefined)}>
              取消
            </button>
            <button
              className="primary"
              disabled={reading}
              onClick={() => receive(async () => [pending], pending)}
            >
              替换草稿
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}
