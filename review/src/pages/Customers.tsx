import { useState } from 'react'
import {
  BrainCircuit,
  History,
  Upload,
  Building2,
  Plus,
  Check,
  ChevronRight,
  ShoppingBasket,
} from 'lucide-react'
import { Title, CardTitle, useApp, Badge, Empty } from '../ui'
import { customers, customerName, code, product, now, type Pref } from '../data/model'
import Import from '../Import'
import { MemoryEditor } from './DispatchUI'
import { preference } from '../data/orders'
export default function Customers() {
  const { db, save, go, id } = useApp()
  const cid = customerName(id) ? id : 'C001'
  const [dialog, show] = useState(false)
  const [memory, setMemory] = useState(false)
  const [page, turn] = useState(1)

  const orders = db.orders.filter((o) => o.cid === cid && o.status !== '待确认')
  const items = orders.flatMap((o) => o.rows)
  const prefs = db.prefs.filter((p) => p.cid === cid)
  function approve(p: Pref) {
    const idx = db.prefs.indexOf(p)
    save(
      (d) => {
        const item = d.prefs.splice(idx, 1)[0]
        item.ok = true
        item.time = now()
        d.prefs.unshift(item)
      },
      '已确认偏好，将用于后续订单',
      cid,
    )
  }
  return (
    <>
      <Title title="客户记忆">
        <button className="secondary" onClick={() => setMemory(true)}>
          设置加工记忆
        </button>
        <button onClick={() => show(true)}>
          <Upload />
          导入历史订单
        </button>
        <button className="primary" onClick={() => go('orders', cid)}>
          <Plus />
          为客户录单
        </button>
      </Title>
      <div className="split">
        <section className="card">
          <CardTitle title="客户档案" />
          {customers.map((name, i) => {
            const k = code('C', i + 1)
            return (
              <button
                key={k}
                className={'item ' + (cid === k ? 'chosen' : '')}
                onClick={() => go('customers', k)}
              >
                <span className="tile green">
                  <Building2 />
                </span>
                <span>
                  {name}
                  <small>{k}</small>
                </span>
                <ChevronRight />
              </button>
            )
          })}
        </section>
        <div className="stack">
          <section className="card">
            <CardTitle
              title={
                <>
                  <ShoppingBasket />
                  {customerName(cid)} · 常购商品
                </>
              }
            >
              <span className="muted">已确认 {orders.length} 单</span>
            </CardTitle>
            <div className="pad actions wrap">
              {[...new Set(items.map((r) => r.pid))]
                .map((k) => ({ k, n: items.filter((r) => r.pid === k).length }))
                .sort((a, b) => b.n - a.n)
                .map(({ k, n }) => (
                  <span className="chip" key={k}>
                    {product(k)?.name} <b>{n}</b> 次
                  </span>
                ))}
            </div>
          </section>
          <section className="card">
            <CardTitle
              title={
                <>
                  <BrainCircuit />
                  偏好与别名映射
                </>
              }
            >
              <small>仅检索该客户最近确认的偏好</small>
            </CardTitle>
            {prefs.length ? (
              <div className="table">
                <table>
                  <thead>
                    <tr>
                      {['客户别名', '商品', '规格 / 加工', '来源订单', '最后确认', '状态'].map(
                        (k) => (
                          <th key={k}>{k}</th>
                        ),
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {prefs.map((p, i) => (
                      <tr key={i}>
                        <td>{p.alias}</td>
                        <td>
                          {product(p.pid)?.name} · {p.pid}
                        </td>
                        <td>
                          {p.spec} {p.process}
                        </td>
                        <td>
                          {p.manual ? (
                            p.source
                          ) : (
                            <button className="link" onClick={() => go('fulfillment', p.source)}>
                              {p.source}
                            </button>
                          )}
                        </td>
                        <td>{p.ok ? p.time : '—'}</td>
                        <td>
                          {p.ok ? (
                            <Badge tone={preference(db, cid, p.pid) === p ? 'green' : 'gray'}>
                              {preference(db, cid, p.pid) === p ? '已确认' : '历史版本'}
                            </Badge>
                          ) : (
                            <button className="link" onClick={() => approve(p)}>
                              <Check />
                              确认候选
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty text="暂无偏好记录" />
            )}
          </section>
          <section className="card">
            <CardTitle
              title={
                <>
                  <History />
                  历史订单
                </>
              }
            />
            <div className="table">
              <table>
                <thead>
                  <tr>
                    {['订单编号', '下单日期', '渠道', '商品明细', '状态', '操作'].map((k) => (
                      <th key={k}>{k}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {orders.slice((page - 1) * 8, page * 8).map((o) => (
                    <tr key={o.id}>
                      <td>{o.id}</td>
                      <td>{o.date}</td>
                      <td>{o.channel}</td>
                      <td className="ell">{o.rows.map((r) => product(r.pid)?.name).join('、')}</td>
                      <td>
                        <Badge>{o.status}</Badge>
                      </td>
                      <td>
                        <button className="link" onClick={() => go('fulfillment', o.id)}>
                          查看详情
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="pager">
              <small>共 {orders.length} 条</small>
              <button disabled={page === 1} onClick={() => turn(page - 1)}>
                上一页
              </button>
              {page} / {Math.ceil(orders.length / 8)}
              <button disabled={page * 8 >= orders.length} onClick={() => turn(page + 1)}>
                下一页
              </button>
            </div>
          </section>
        </div>
      </div>
      {dialog && <Import close={() => show(false)} cid={cid} />}
      {memory && <MemoryEditor cid={cid} close={() => setMemory(false)} />}
    </>
  )
}
