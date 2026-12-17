import { useEffect, useState, type ReactNode } from 'react'
import {
  Building2,
  ClipboardList,
  KeyRound,
  LogOut,
  ShieldCheck,
  ArrowRight,
  PackageCheck,
  Files,
} from 'lucide-react'
import { AppContext, useApp } from '../ui'
import { supplierName } from '../data/model'
import { ShowSupplier, SlipLibrary } from './SlipLibrary'
import { QualificationPage, OpenProfile } from './QualificationFlow'
import type { Category } from '../data/receiving'
import { SupplierDocuments } from './SupplierDocuments'
import '../styles/supplier-portal.css'

// 只记住标签页正在展示哪家样例，不验证身份，也不保存验证码。
const sessionKey = 'yl-supplier-demo-v1' + (location.protocol === 'file:' ? location.pathname : '')
function displayedSupplier() {
  try {
    const id = sessionStorage.getItem(sessionKey)
    return id?.startsWith('S') ? id : ''
  } catch {
    return ''
  }
}
function Login({ login, initial }: { login: (id: string) => void; initial: string }) {
  const [id, setId] = useState(initial)
  return (
    <div className="spLogin">
      <section className="spAccess card">
        <div className="spIntro">
          <div className="spBrand">
            <img src="/symbol.svg" alt="" />
            供应商服务平台
          </div>
          <div>
            <h2>供应商工作台</h2>
            <p>提交资质材料和送货单，跟进审核进度。</p>
          </div>
          <div className="spServices">
            <span>
              <Files />
              体系与证照
            </span>
            <span>
              <PackageCheck />
              送货单提交
            </span>
          </div>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            // 输入的编号只用于挑选演示数据。未匹配时仍直接进入默认样例。
            const sample = id.trim().toUpperCase()
            login(/^S00[1-5]$/.test(sample) ? sample : initial)
          }}
        >
          <div className="flex">
            <h1>供应商登录</h1>
            <span className="spTag">模拟登录</span>
          </div>
          <label>
            供应商账号
            <div className="spInput">
              <Building2 size={18} />
              <input
                aria-label="供应商账号"
                value={id}
                placeholder="请输入供应商编号"
                autoComplete="off"
                onChange={(e) => setId(e.target.value)}
              />
            </div>
          </label>
          <div>
            <label htmlFor="spCode">验证码</label>
            <div className="spInput">
              <KeyRound size={18} />
              <input id="spCode" inputMode="numeric" autoComplete="off" defaultValue="123456" />
            </div>
          </div>
          <button className="primary spLoginBtn" type="submit">
            登录 <ArrowRight />
          </button>
          {document.getElementById('local-deliveries') && (
            <small style={{ lineHeight: 1.7, color: '#627986' }}>
              演示账号　S001 鲜肉 · S002 原料 · S004 冻品
              <br />
              S003 和 S005 可演练新供应商首次提交。
            </small>
          )}
        </form>
      </section>
    </div>
  )
}
const route = () =>
  document.documentElement.hasAttribute('data-standalone')
    ? new URL(location.hash.slice(1) || '/portal', location.href)
    : new URL(location.href)
const qualifications = () => route().searchParams.get('tab') === 'credentials'
export default function SupplierPortal({ children }: { children: ReactNode }) {
  const app = useApp()
  const [sid, setSupplier] = useState(displayedSupplier)
  const [docs, tab] = useState(qualifications)
  const [initial, select] = useState<Category>()
  const [other, historyMode] = useState(false)
  function display(id: string) {
    select(undefined)
    historyMode(false)
    setSupplier(id)
    try {
      if (id) sessionStorage.setItem(sessionKey, id)
      else sessionStorage.removeItem(sessionKey)
    } catch {
      // 标签页存储不可用时仍可直接演示。
    }
  }
  function logout() {
    display('')
    app.go('portal')
    tab(false)
  }
  useEffect(() => {
    const sync = () => tab(qualifications())
    window.addEventListener('popstate', sync)
    window.addEventListener('pageshow', sync)
    return () => {
      window.removeEventListener('popstate', sync)
      window.removeEventListener('pageshow', sync)
    }
  }, [])
  if (!sid) return <Login initial={app.db.sid || 'S002'} login={display} />
  const change = (value: boolean) => {
    historyMode(false)
    if (!value) select(undefined)
    if (docs === value) return
    const url = route()
    if (value) url.searchParams.set('tab', 'credentials')
    else url.searchParams.delete('tab')
    history.pushState(
      null,
      '',
      (document.documentElement.hasAttribute('data-standalone') ? '#/portal' : url.pathname) +
        url.search,
    )
    tab(value)
    window.scrollTo(0, 0)
  }
  return (
    <AppContext.Provider value={{ ...app, db: { ...app.db, sid } }}>
      <div className="spShell" data-supplier={sid}>
        <div className="spNav">
          <div className="spAccount">
            <Building2 size={18} />
            <b>{supplierName(sid)}</b>
          </div>
          <div className="spTabs" role="group" aria-label="供应商业务">
            <button aria-pressed={docs} onClick={() => change(true)}>
              <ShieldCheck />
              体系与证照
            </button>
            <button aria-pressed={!docs} onClick={() => change(false)}>
              <ClipboardList />
              送货单提交
            </button>
          </div>
          <button className="link spOut" onClick={logout}>
            <LogOut />
            退出登录
          </button>
        </div>
        {docs ? (
          other ? (
            <>
              <button
                className="link"
                style={{ marginBottom: 14 }}
                onClick={() => historyMode(false)}
              >
                返回企业资质初审
              </button>
              <SupplierDocuments key={sid} />
            </>
          ) : (
            <QualificationPage
              key={sid}
              initial={initial}
              back={() => change(false)}
              other={() => historyMode(true)}
            />
          )
        ) : (
          <OpenProfile.Provider
            value={(c) => {
              select(c)
              change(true)
            }}
          >
            <ShowSupplier.Provider value={display}>
              <SlipLibrary />
              {children}
            </ShowSupplier.Provider>
          </OpenProfile.Provider>
        )}
      </div>
    </AppContext.Provider>
  )
}
