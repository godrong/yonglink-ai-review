import { useState, useEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  LayoutDashboard,
  Network,
  CalendarDays,
  Scale,
  FileScan,
  ContactRound,
  Truck,
  ClipboardList,
  ShieldCheck,
  ChartNoAxesCombined,
  PanelLeft,
  ChevronRight,
  RotateCcw,
  BookOpen,
  Bell,
  UserRound,
  Settings2,
  Check,
  ChevronDown,
  Database,
  ArrowRight,
  ReceiptText,
  ClipboardCheck,
  LibraryBig,
  ExternalLink,
  BellRing,
  Factory,
} from 'lucide-react'
import { seed, upgradeComplaintData } from './data/seed'
import { roles, now, day, type DB } from './data/model'
import { AppContext, Modal, Note } from './ui'
import Dashboard from './pages/Dashboard'
import Orders from './pages/Orders'
import Customers from './pages/Customers'
import Fulfillment from './pages/Fulfillment'
import Supplier from './pages/Supplier'
import Quality from './pages/Quality'
import Complaints from './pages/Complaints'
import Sunshine from './pages/Sunshine'
import Weekly from './pages/Weekly'
import Processing from './pages/Processing'
import Delivery from './pages/Delivery'
import Inspect from './pages/Inspect'
import ReviewPortal from './pages/ReviewPortal'
import Standards from './pages/Standards'
import Chase from './pages/Chase'
import Archive from './pages/Archive'
import { seedFacts } from './data/archive'
import { owed } from './data/chase'
import { seedNotes } from './data/samples'
import { useComparison, useTableSync } from './data/api'
import { resetShared, useShared, type Link } from './data/share'
import { categories, type Note as ReceivingNote } from './data/receiving'
import './styles/base.css'
import './styles/dashboard.css'
import './styles/pages.css'
import './styles/dispatch.css'
import './styles/delivery.css'
import './styles/review.css'
import './styles/review-preview.css'

const nav = [
  ['dashboard', '运营驾驶舱', LayoutDashboard, Dashboard, '查看订单与待办'],
  ['orders', '智能订单', FileScan, Orders, '加载演示样本，补齐三项规格，再确认订单'],
  ['sunshine', '采购平台匹配', Network, Sunshine, '导入学校需求，按品牌核对进销存编码'],
  ['weekly', '食堂周菜单', CalendarDays, Weekly, '调整菜品份数和配方，按配送日录单'],
  ['customers', '客户记忆', ContactRound, Customers, '确认候选偏好，或查看历史记录'],
  ['processing', '净加工计划', Scale, Processing, '选取订单，按人数与人效测算工时'],
  ['fulfillment', '履约协同', Truck, Fulfillment, '分配任务，查看库存拆分和采购单'],
  ['inspect', '送货单审核', ClipboardCheck, Inspect, '品控人审，退回通知供应商，结果写进飞书表格'],
  ['chase', '催交', BellRing, Chase, '登记货到了，提醒没交齐材料的供应商'],
  ['delivery', '代供应商上传', ReceiptText, Delivery, '供应商不用平台时，由品控代传送货单'],
  ['standards', '审核标准库', LibraryBig, Standards, '放内部标准，查条文，单独比对一份报告'],
  ['archive', '供应商档案', Factory, Archive, '货源关系、证照和以前的审核案例'],
  ['supplier', '供应商申报', ClipboardList, Supplier, '切换至 S002，提交大米示例报告 R001'],
  ['quality', '品控审核', ShieldCheck, Quality, '要求补件，再由 S002 提交 R002，人工审核通过'],
  [
    'complaints',
    '售后风险',
    ChartNoAxesCombined,
    Complaints,
    '各采购批次通过且订单送达后，录入苹果反馈并追溯',
  ],
] as const
const key = 'yonglink-v1'
const standalone = document.documentElement.hasAttribute('data-standalone')
function withExamples(db: DB) {
  if (!db.dispatchReady) {
    for (const cid of ['C001', 'C002']) {
      if (!db.prefs.some((p) => p.cid === cid && p.pid === 'P002')) {
        db.prefs.push({
          cid,
          pid: 'P002',
          alias: '土豆',
          spec: '散装',
          process: cid === 'C001' ? '不去皮' : '去皮',
          time: day(-1),
          source: '示例历史表',
          manual: true,
          ok: true,
        })
      }
    }
    db.dispatchReady = true
  }
  // 早先几版的材料和类别不同，换成新的演示数据
  const fits = (n: ReceivingNote) =>
    n.lines.every((l) => l.proofs && (!l.cat || categories.includes(l.cat)))
  if (!db.notes?.every(fits)) {
    db.notes = seedNotes()
    delete db.noteDrafts
  }
  db.archive ||= seedFacts()
  return db
}
function load(): DB {
  try {
    const s = localStorage.getItem(key)
    if (s) return withExamples(upgradeComplaintData(JSON.parse(s)))
  } catch {}
  return withExamples(seed())
}
function App() {
  const [db, setDB] = useState(load)
  const [url, setUrl] = useState(location.href)
  const [small, collapse] = useState(false)
  const [popup, setPopup] = useState('')
  const [toast, setToast] = useState('')
  const timer = useRef<number>(0)
  const link = useRef<Link>('wait')
  const address = new URL(url)
  const route = standalone
    ? new URL(address.hash.slice(1) || '/review', 'https://local.invalid')
    : address
  const pathname =
    route.pathname === '/' || route.pathname === '/index.html'
      ? '/review'
      : route.pathname.replace(/(?:\.html|\/)$/, '')
  // 供应商端单独一个入口，没有内部菜单
  const portal = pathname === '/portal'
  const alerts = pathname === '/review-alerts'
  const review = pathname === '/review' || alerts
  const reviewNotes = pathname === '/review-notes'
  // 单独打开报告时不连接送货单服务。已审核过送货单时，切回报告仍要同步上次的修改。
  const sync = useRef(!review)
  if (!review) sync.current = true
  const [path, label, , Page] = nav.find(([slug]) => pathname === '/' + slug) || nav[0]
  const id = route.searchParams.get('id') || ''
  function notify(msg: string) {
    setToast(msg)
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setToast(''), 2600)
  }
  function go(page: string, rid = '') {
    const dest = reviewNotes && page === 'inspect' ? 'review-notes' : page
    const target = '/' + (portal ? 'portal' : dest) + (rid ? '?id=' + encodeURIComponent(rid) : '')
    history.pushState(null, '', standalone ? '#' + target : target)
    setUrl(location.href)
    setPopup('')
    window.scrollTo(0, 0)
  }
  useEffect(() => {
    if (!standalone && (location.pathname === '/' || location.pathname === '/index.html')) {
      history.replaceState(null, '', '/review' + location.search + location.hash)
      setUrl(location.href)
    }
    function back() {
      setUrl(location.href)
      setPopup('')
    }
    window.addEventListener('popstate', back)
    return () => window.removeEventListener('popstate', back)
  }, [])
  useEffect(() => {
    document.title =
      (portal ? '供应商端' : review || reviewNotes ? '审核端' : label) + ' · 永润智链'
  }, [label, portal, review, reviewNotes])
  useEffect(() => {
    if (!sync.current) return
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
      if (!sync.current || standalone || link.current === 'off') return setDB(load())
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
            : msg.startsWith('供应商') || msg.includes('申报草稿')
              ? '供应商'
              : next.role,
          entity,
        })
      return next
    })
    if (msg) notify(msg)
  }
  useShared(db, save, {
    on: !standalone && sync.current,
    tell: (s) => (link.current = s),
    duplicate: (rejected, existing) => {
      notify('这张送货单已建工单 ' + existing + '，请在原工单补交')
      if (id === rejected) go(portal ? 'delivery' : 'review-notes', existing)
    },
  })
  useTableSync(db, save, sync.current)
  useComparison(db, !portal && sync.current, save)
  const pending = db.batches.filter((b) => b.status === '待审核')
  const waiting = (db.notes || []).filter((n) => n.status === '待人审')
  const lacking = (db.notes || []).filter(owed)
  const todo = db.orders.filter((o) => o.status === '待确认')
  const close = () => setPopup('')
  if (review || reviewNotes)
    return (
      <AppContext.Provider value={{ db, save, go, notify, id }}>
        <ReviewPortal notes={reviewNotes} alerts={alerts} />
        {toast && (
          <div className="toast" role="status">
            {toast}
          </div>
        )}
      </AppContext.Provider>
    )
  if (portal)
    return (
      <AppContext.Provider value={{ db, save, go, notify, id, portal }}>
        <div className="portal">
          <header>
            <button className="brand" onClick={() => go('portal')}>
              <img src="/symbol.svg" alt="" />
              <b>永润智链</b>
              <span>供应商端</span>
            </button>
            <span className="demo">
              <Database size={14} />
              演示数据
            </span>
          </header>
          <main>
            <Delivery key={url} />
          </main>
          {toast && (
            <div className="toast" role="status">
              {toast}
            </div>
          )}
        </div>
      </AppContext.Provider>
    )
  return (
    <AppContext.Provider value={{ db, save, go, notify, id }}>
      <div className={small ? 'app collapsed' : 'app'}>
        <aside>
          <button className="brand" onClick={() => go('dashboard')}>
            <img src="/symbol.svg" />
            <div>
              永润智链<small>YongLink AI</small>
            </div>
          </button>
          <nav>
            {nav.map(([slug, name, Icon]) => (
              <div key={slug}>
                {['dashboard', 'orders', 'inspect'].includes(slug) && (
                  <div className="group">
                    {slug === 'dashboard'
                      ? '工作空间'
                      : slug === 'orders'
                        ? '计调配送'
                        : '供应与品控'}
                  </div>
                )}
                <button
                  title={name}
                  onClick={() => go(slug)}
                  className={path === slug ? 'current' : ''}
                >
                  <Icon />
                  <span>{name}</span>
                  {slug === 'quality' && pending.length > 0 && <b>{pending.length}</b>}
                  {slug === 'inspect' && waiting.length > 0 && <b>{waiting.length}</b>}
                  {slug === 'chase' && lacking.length > 0 && <b>{lacking.length}</b>}
                </button>
              </div>
            ))}
          </nav>
          <div className="sideBottom">
            <img className="truck" src="/fleet.svg" alt="" />
            <button onClick={() => setPopup('reset')} title="重置演示">
              <RotateCcw />
              <span>重置演示数据</span>
            </button>
          </div>
        </aside>
        <div className="workspace">
          <header>
            <button className="icon" title="收起或展开侧栏" onClick={() => collapse(!small)}>
              <PanelLeft />
            </button>
            <i />
            <span className="crumb">智配扩展预览</span>
            <ChevronRight size={14} />
            <strong>{label}</strong>
            <div className="right">
              <span className="demo">
                <Database size={14} />
                演示数据
              </span>
              <a
                className="guide"
                href={standalone ? '#/portal' : '/portal'}
                target="_blank"
                rel="noreferrer"
              >
                <ExternalLink size={17} />
                供应商端
              </a>
              <a
                className="guide"
                href={standalone ? '#/review' : '/review'}
                target="_blank"
                rel="noreferrer"
              >
                <ClipboardCheck size={17} />
                审核端
              </a>
              <button className="guide" onClick={() => setPopup('guide')}>
                <BookOpen size={17} />
                演示指引
              </button>
              <button title="待办提醒" className="icon bell" onClick={() => setPopup('bell')}>
                <Bell />
                {!!(todo.length + pending.length + waiting.length) && <em />}
              </button>
              <i />
              <button className="role" onClick={() => setPopup('role')}>
                <b>
                  <UserRound size={18} />
                </b>
                {db.role}
                <ChevronDown size={15} />
              </button>
            </div>
          </header>
          <main>
            <Page key={url} />
          </main>
        </div>
        {popup === 'role' && (
          <>
            <div className="shield" onClick={close} />
            <div className="menu">
              <small>
                <Settings2 size={15} />
                切换模拟角色
              </small>
              {roles.map((r) => (
                <button
                  key={r}
                  onClick={() => {
                    save((d) => {
                      d.role = r
                    }, '已切换至' + r)
                    close()
                    if (r === '供应商') go('supplier')
                    if (r === '品控人员') go('quality')
                  }}
                >
                  {r}
                  {db.role === r && <Check size={15} />}
                </button>
              ))}
            </div>
          </>
        )}
        {popup === 'guide' && (
          <Modal title="演示指引" close={close} width={600}>
            <Note>
              请使用虚构数据，勿上传真实业务资料。每位访客的操作只保存在自己的浏览器中。
              角色切换仅供演示，未连接 ERP 或官方核验服务。送货单识别只在接通本机后端时调用大模型。
            </Note>
            {nav.map(([slug, name, Icon, , text]) => (
              <button className="guideRow" key={slug} onClick={() => go(slug)}>
                <Icon />
                <b>{name}</b>
                <span>{text}</span>
                <ChevronRight />
              </button>
            ))}
          </Modal>
        )}
        {popup === 'bell' && (
          <Modal title="待办提醒" close={close}>
            <button className="guideRow" onClick={() => go('orders', todo[0]?.id)}>
              待确认订单 · {todo.length} 单<ArrowRight />
            </button>
            <button className="guideRow" onClick={() => go('inspect', waiting[0]?.id)}>
              待人审送货单 · {waiting.length} 张<ArrowRight />
            </button>
            <button className="guideRow" onClick={() => go('chase')}>
              等供应商处理的送货单 · {lacking.length} 张<ArrowRight />
            </button>
            <button className="guideRow" onClick={() => go('quality', pending[0]?.id)}>
              待审核报告 · {pending.length} 份<ArrowRight />
            </button>
            <button className="guideRow" onClick={() => go('fulfillment')}>
              查看履约进度
              <ArrowRight />
            </button>
          </Modal>
        )}
        {popup === 'reset' && (
          <Modal title="重置演示数据" close={close}>
            <p>将清除当前浏览器内的演示操作和已上传文件，并恢复初始样本。</p>
            <div className="actions end">
              <button onClick={close}>取消</button>
              <button
                className="primary"
                onClick={() => {
                  const fresh = withExamples(seed())
                  setDB(fresh)
                  resetShared(fresh).catch(() => {}) // 没开后端就不用管
                  indexedDB.deleteDatabase('yl-documents')
                  go('dashboard')
                  notify('已恢复初始演示数据')
                }}
              >
                确认重置
              </button>
            </div>
          </Modal>
        )}
        {toast && (
          <div className="toast" role="status">
            {toast}
          </div>
        )}
      </div>
    </AppContext.Provider>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
