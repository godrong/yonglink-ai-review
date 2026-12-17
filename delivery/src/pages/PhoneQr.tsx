import { useEffect, useMemo, useState } from 'react'
import qrcode from 'qrcode-generator'
import { CheckCircle2, LoaderCircle, RefreshCw } from 'lucide-react'
import { Modal, Note as Tip, Tabs } from '../ui'
import { supplierName } from '../data/model'
import { invite } from '../data/api'

export function PhoneQr({ sid, close }: { sid: string; close: () => void }) {
  const [got, set] = useState<Awaited<ReturnType<typeof invite>>>()
  const [error, setError] = useState('')
  const [far, setFar] = useState(false)
  const url = got && ((far && got.far) || got.near || got.far)
  const ask = (fresh = false) =>
    invite(sid, fresh).then(
      (x) => {
        set(x)
        setError('')
      },
      (e: Error) => setError(e.message),
    )
  useEffect(() => {
    let t = 0
    let live = true
    // 每三秒看一次手机连上没有
    const loop = () => ask().then(() => live && (t = window.setTimeout(loop, 3000)))
    loop()
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [sid])
  // 一格一格拼成一条路径，手机扫得清
  const { size, path } = useMemo(() => {
    if (!url) return { size: 0, path: '' }
    const q = qrcode(0, 'M')
    q.addData(url)
    q.make()
    const size = q.getModuleCount()
    let path = ''
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) if (q.isDark(y, x)) path += `M${x} ${y}h1v1h-1z`
    return { size, path }
  }, [url])
  return (
    <Modal title="手机扫码上传" width={440} close={close}>
      {error && <Tip warn>{error}</Tip>}
      {!got && !error && (
        <p className="reading">
          <LoaderCircle className="spin" />
          正在准备手机页面，第一次要十几秒
        </p>
      )}
      {got && !error && (
        <div className="phoneQr">
          {got.near && got.far && (
            <Tabs
              items={['同一个 Wi-Fi', '外网']}
              value={far ? '外网' : '同一个 Wi-Fi'}
              set={(v) => setFar(v === '外网')}
            />
          )}
          <svg viewBox={`-4 -4 ${size + 8} ${size + 8}`} role="img" aria-label="手机上传二维码">
            <rect x="-4" y="-4" width={size + 8} height={size + 8} fill="#fff" />
            <path d={path} shapeRendering="crispEdges" />
          </svg>
          <b>{supplierName(sid)}</b>
          {got.seen ? (
            <p className="linked">
              <CheckCircle2 />
              手机已经连上，拍的内容会自动出现在这里
            </p>
          ) : (
            <p>用手机相机或微信扫一扫，直接拍照上传</p>
          )}
          <small>
            {url === got.far
              ? '用流量或任何 Wi-Fi 都能打开，比同一个 Wi-Fi 慢'
              : '手机要和这台电脑连同一个 Wi-Fi 或热点'}
          </small>
          <small>
            {new Date(got.until).toLocaleString('zh-CN', {
              dateStyle: 'short',
              timeStyle: 'short',
            })}{' '}
            前有效，拿到码的人都能替这家上传
          </small>
          <button className="link" onClick={() => ask(true)}>
            <RefreshCw />
            换一个，旧的作废
          </button>
        </div>
      )}
    </Modal>
  )
}
