import { useState, useEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowLeft } from 'lucide-react'
import { now, type DB } from './data/model'
import { AppContext } from './ui'
import { pageHref, standalone } from './routes'
import Delivery from './pages/Delivery'
import Inspect from './pages/Inspect'
import Standards from './pages/Standards'
import Chase from './pages/Chase'
import Archive from './pages/Archive'
import { seedFacts } from './data/archive'
import { seedNotes } from './data/samples'
import { useComparison, useTableSync } from './data/api'
import { useShared, type Link } from './data/share'
import './styles/base.css'
import './styles/pages.css'
import './styles/delivery.css'

const pages = [
  ['inspect', '送货单审核', Inspect],
  ['portal', '供应商送货单', Delivery],
  ['delivery', '代供应商上传', Delivery],
  ['chase', '催交', Chase],
  ['standards', '审核标准库', Standards],
  ['archive', '供应商档案', Archive],
] as const

// 沿用已有单据和草稿。只给新浏览器补送货单样本，不再初始化旧平台业务。
const key = 'yonglink-v1'
function load(): DB {
  let saved: Partial<DB> = {}
  try {
    saved = JSON.parse(localStorage.getItem(key) || '{}') || {}
  } catch {}
  return {
    orders: [],
    prefs: [],
    tasks: [],
    batches: [],
    cases: [],
    role: '品控人员',
    sid: 'S002',
    logs: [],
    ...saved,
    notes: saved.notes ?? seedNotes(),
    archive: saved.archive ?? seedFacts(),
  }
}

function App() {
  const [db, setDB] = useState(load)
  const [url, setUrl] = useState(location.href)
  const [toast, setToast] = useState('')
  const timer = useRef<number>(0)
  const link = useRef<Link>(standalone ? 'off' : 'wait')
  const address = new URL(url)
  const route = standalone ? new URL(address.hash.slice(1), 'https://local.invalid') : address
  const pathname = route.pathname.replace(/(?:\.html|\/)$/, '')
  const target = pathname === '/supplier' ? '/portal' : pathname
  const [path, label, Page] = pages.find(([name]) => target === '/' + name) ?? pages[0]
  const portal = path === 'portal'
  const id = route.searchParams.get('id') || ''

  function notify(msg: string) {
    setToast(msg)
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setToast(''), 2600)
  }
  function go(page: string, rid = '') {
    history.pushState(null, '', pageHref(portal ? 'portal' : page, rid))
    setUrl(location.href)
    window.scrollTo(0, 0)
  }
  useEffect(() => {
    function back() {
      setUrl(location.href)
    }
    window.addEventListener('popstate', back)
    window.addEventListener('hashchange', back)
    return () => {
      window.removeEventListener('popstate', back)
      window.removeEventListener('hashchange', back)
    }
  }, [])
  useEffect(() => {
    document.title = label
    if (pathname !== '/' + path) {
      history.replaceState(null, '', pageHref(path) + route.search)
      setUrl(location.href)
    }
  }, [url])
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(db))
    } catch {
      notify('浏览器存储不足，刷新后无法保留最新操作')
    }
  }, [db])
  // 供应商端和内部端开在两个窗口时，一边改了另一边跟着变
  useEffect(() => {
    const other = (e: StorageEvent) => {
      if (e.key !== key || !e.newValue) return
      if (link.current === 'off') return setDB(load())
      // 开着后端时，送货单和档案由后端对齐。这里整份照搬，会把刚点的盖掉
      setDB((old) => {
        const { notes, noteDrafts, archive } = old
        const next = { ...load(), notes, noteDrafts, archive }
        const same = [...new Set([...Object.keys(old), ...Object.keys(next)])].every(
          (k) => JSON.stringify(old[k as keyof DB]) === JSON.stringify(next[k as keyof DB]),
        )
        return same ? old : next
      })
    }
    window.addEventListener('storage', other)
    return () => window.removeEventListener('storage', other)
  }, [])
  function save(change: (d: DB) => void, msg?: string, entity?: string) {
    setDB((old) => {
      const next = structuredClone(old)
      change(next)
      if (msg && entity)
        next.logs.unshift({
          action: msg,
          time: now(),
          actor: msg.startsWith('品控人员')
            ? '品控人员'
            : portal || msg.startsWith('供应商')
              ? '供应商'
              : '品控人员',
          entity,
        })
      return next
    })
    if (msg) notify(msg)
  }
  useShared(db, save, { on: !standalone, tell: (s) => (link.current = s) })
  const internal = !portal && !standalone
  useTableSync(db, internal, save)
  useComparison(db, internal, save)
  return (
    <AppContext.Provider value={{ db, save, go, notify, id, portal }}>
      <main className={portal ? 'supplierPage' : 'reviewPage'}>
        {!portal && path !== 'inspect' && (
          <button className="link backToReview" onClick={() => go('inspect')}>
            <ArrowLeft /> 返回送货单审核
          </button>
        )}
        <Page key={path + ':' + id} />
      </main>
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </AppContext.Provider>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
