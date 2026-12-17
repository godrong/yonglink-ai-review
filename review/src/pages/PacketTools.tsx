import { useState, useEffect, useCallback } from 'react'
import { Download, FileText, Trash2 } from 'lucide-react'
import { Modal, useApp } from '../ui'
import { now } from '../data/model'
import { packets, storePacket, type Packet } from '../data/qualifications'
export function usePackets(sid?: string, forAlerts = false) {
  const { notify } = useApp()
  const [items, list] = useState<Packet[]>([])
  const [loaded, ready] = useState(false)
  const [busy, saving] = useState(false)
  const refresh = useCallback(async () => {
    try {
      list(await packets(sid, forAlerts))
      ready(true)
    } catch {
      notify('无法读取本机材料，请检查浏览器存储设置')
    }
  }, [sid, forAlerts])
  useEffect(() => {
    refresh()
    const channel =
      typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('yl-docs') : undefined
    if (channel) channel.onmessage = refresh
    window.addEventListener('focus', refresh)
    return () => {
      channel?.close()
      window.removeEventListener('focus', refresh)
    }
  }, [refresh])
  async function save(next: Packet, message = '') {
    saving(true)
    try {
      await storePacket({
        ...next,
        date: next.state === '待审核' || next.state === '草稿' ? now() : next.date,
      })
      await refresh()
      if (typeof BroadcastChannel !== 'undefined') {
        const channel = new BroadcastChannel('yl-docs')
        channel.postMessage('saved')
        channel.close()
      }
      if (message) notify(message)
      return true
    } catch (e) {
      notify((e as Error).message)
      await refresh()
      return false
    } finally {
      saving(false)
    }
  }
  return { items, save, busy, loaded, refresh }
}
export function FileList({ files, remove }: { files: File[]; remove?: (index: number) => void }) {
  const [file, view] = useState<File>()
  const [text, write] = useState('')
  const [url, link] = useState('')
  useEffect(() => {
    if (!file) return
    if (file.type === 'text/plain') file.text().then(write)
    const src = URL.createObjectURL(file)
    link(src)
    return () => URL.revokeObjectURL(src)
  }, [file])
  return (
    <>
      {files.map((f, i) => (
        <div className="spFile" key={i}>
          <FileText size={18} />
          <button className="link" title={f.name} onClick={() => view(f)}>
            {f.name}
          </button>
          <small>{Math.max(1, Math.round(f.size / 1024))} KB</small>
          {remove && (
            <button className="icon" aria-label={'移除' + f.name} onClick={() => remove(i)}>
              <Trash2 />
            </button>
          )}
        </div>
      ))}
      {file && (
        <Modal
          title="查看材料"
          width={860}
          close={() => {
            view(undefined)
            link('')
          }}
        >
          <div className="spFile">
            <b>{file.name}</b>
            <a href={url} download={file.name}>
              <Download size={16} /> 下载原件
            </a>
          </div>
          {url &&
            (/\.(png|jpe?g|webp)$/i.test(file.name) ? (
              <img className="spImage" src={url} alt={file.name} />
            ) : file.type === 'application/pdf' ? (
              <object data={url} type="application/pdf" className="spPdf">
                请下载后查看 PDF。
              </object>
            ) : file.type === 'text/plain' ? (
              <pre style={{ whiteSpace: 'pre-wrap' }}>{text}</pre>
            ) : (
              <p>请下载后使用办公软件查看原件。</p>
            ))}
        </Modal>
      )}
    </>
  )
}
