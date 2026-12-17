// 供应商在手机上用的页面。扫码进来，后端告诉它是哪一家；数据和电脑共用
import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { DB } from './data/model'
import { useShared, type Link } from './data/share'
import { AppContext } from './ui'
import Phone from './pages/Phone'
import './styles/base.css'
import './styles/phone.css'

const sid = document.documentElement.dataset.supplier || ''
// 手机上只放这一家的送货单，别的数据一概没有
const empty = { sid, role: '供应商', notes: [], noteDrafts: {}, logs: [] } as unknown as DB
const here = () => decodeURIComponent(location.hash.slice(1))

function App() {
  const [db, setDB] = useState(empty)
  const [id, setId] = useState(here)
  const [link, setLink] = useState<Link>('wait')
  const [toast, setToast] = useState('')
  const timer = useRef(0)
  const notify = (msg: string) => {
    setToast(msg)
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setToast(''), 3200)
  }
  const save = (change: (d: DB) => void) =>
    setDB((old) => {
      const next = structuredClone(old)
      change(next)
      return next
    })
  const go = (_: string, to = '') => {
    history.pushState(null, '', '#' + encodeURIComponent(to))
    setId(to)
    window.scrollTo(0, 0)
  }
  useEffect(() => {
    const back = () => setId(here())
    window.addEventListener('popstate', back)
    return () => window.removeEventListener('popstate', back)
  }, [])
  useShared(db, save, { on: !!sid, phone: true, tell: setLink })
  return (
    <AppContext.Provider value={{ db, save, go, notify, id, portal: true }}>
      <Phone link={sid ? link : 'expired'} />
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </AppContext.Provider>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
