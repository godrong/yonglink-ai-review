import { useState } from 'react'
import {
  Download,
  ClipboardCheck,
  Truck,
  History,
  Send,
  Boxes,
  ArrowRight,
  FileText,
} from 'lucide-react'
import { useApp, CardTitle, Title, Modal, Select, Badge, Note, Empty, Preview } from '../ui'
import {
  progress,
  customerName,
  product,
  download,
  supplierName,
  procurementSupplier,
  type Task,
  code,
} from '../data/model'
export default function Fulfillment() {
  const { db, save, id, go } = useApp()
  const [modal, show] = useState(''),
    [filter, set] = useState(false)
  const orders = db.orders.filter((o) => o.status !== '待确认')
  const o = orders.find((t) => t.id === id) || orders[0]
  const { list, done, ready } = progress(db, o.id)
  const shipped = o.status === '已完成'
  const selected = list.find((t) => t.id === modal)
  const [stock, change] = useState('0')
  const assign = (t: Task) => (t.status = '待' + (t.type === '核库' ? '确认' : t.type))
  function move(t: Task, status: string) {
    save(
      (d) => {
        d.tasks.find((x) => x.id === t.id)!.status = status
      },
      t.type + '任务 · ' + t.status + ' → ' + status,
      t.id,
    )
  }
  function resolve(t: Task) {
    const n = Math.min(+stock, t.qty)
    save(
      (d) => {
        d.tasks = d.tasks.filter((x) => x.id !== t.id)
        if (n) d.tasks.unshift({ ...t, type: '备货', qty: n, status: '待备货' })
        if (t.qty > n)
          d.tasks.unshift({
            ...t,
            id: code('PO-DEMO-', 1 + d.tasks.filter((x) => x.id.startsWith('PO-DEMO-')).length),
            type: '采购',
            qty: +(t.qty - n).toFixed(6),
            sid: procurementSupplier(o.rows.find((r) => r.id === t.rid)!),
            status: '待采购',
          })
      },
      '已人工核对库存并拆分任务',
      o.id,
    )
    show('')
  }
  function action(t: Task) {
    const batch = db.batches.find((b) => b.po === t.id)
    if (t.status === '待分配')
      return (
        <button
          className="link"
          onClick={() => move(t, '待' + (t.type === '核库' ? '确认' : t.type))}
        >
          分配任务
        </button>
      )
    if (t.type === '核库')
      return (
        <button className="link" onClick={() => show(t.id)}>
          核对库存
        </button>
      )
    if (batch && batch.status !== '草稿' && batch.status !== '待补件')
      return (
        <button className="link" onClick={() => go('quality', batch.id)}>
          查看品控
        </button>
      )
    if (t.status === '已完成') return '—'
    if (t.status === '待采购')
      return (
        <button className="link" onClick={() => move(t, '待收货')}>
          确认采购
        </button>
      )
    if (t.type === '采购')
      return (
        <button
          className="link"
          onClick={() => {
            save((d) => (d.sid = t.sid))
            go('supplier', t.id)
          }}
        >
          {batch?.status === '待补件' ? '供应商补件' : '供应商申报'}
        </button>
      )
    return (
      <button className="link" onClick={() => move(t, '已完成')}>
        完成{t.type}
      </button>
    )
  }
  return (
    <>
      <Title title="履约协同">
        <button onClick={() => go('processing', o.id)}>净加工测算</button>
        <button onClick={() => show('log')}>
          <History />
          操作日志
        </button>
        <button onClick={() => download(o)}>
          <Download />
          导出通用 CSV
        </button>
      </Title>
      <div className="stack">
        <section className="card pad stack">
          <div className="flex">
            <div className="actions">
              <Select
                label="切换订单"
                list={orders.map((t) => [t.id, t.id + ' · ' + customerName(t.cid)])}
                value={o.id}
                onChange={(v) => go('fulfillment', v)}
              />
              <Badge>{o.status}</Badge>
              <button className="link" onClick={() => show('raw')}>
                <FileText />
                订单原文
              </button>
            </div>
            <div className="actions">
              配送日期　{o.delivery}
              {shipped ? (
                <button className="secondary" onClick={() => go('complaints', o.id)}>
                  录入售后
                  <ArrowRight />
                </button>
              ) : (
                <button
                  className="primary"
                  disabled={!ready}
                  onClick={() =>
                    save(
                      (d) => {
                        d.orders.find((x) => x.id === o.id)!.status =
                          o.status === '配送中' ? '已完成' : '配送中'
                      },
                      o.status === '配送中' ? '已确认送达' : '已开始配送',
                      o.id,
                    )
                  }
                >
                  <Truck />
                  {o.status === '配送中' ? '确认送达' : '开始配送'}
                </button>
              )}
            </div>
          </div>
          <div className="actions">
            <ClipboardCheck size={18} color="var(--main)" />
            任务进度{' '}
            <strong>
              {done} / {list.length}
            </strong>
            <div className="track grow">
              <div style={{ width: (list.length ? (100 * done) / list.length : 100) + '%' }} />
            </div>
            <button className="link" onClick={() => set(!filter)}>
              {filter ? '显示全部' : '仅看未完成'}
            </button>
          </div>
          {!shipped && !ready && (
            <Note warn>
              待处置 · 请完成备货、加工和采购任务，所有外采批次须人工审核通过后才可配送。
            </Note>
          )}
        </section>
        <section className="card">
          <CardTitle
            title={
              <>
                <Boxes />
                库存拆分
              </>
            }
          >
            <small>模拟库存快照 · 同单位按需分配，每单独立计算</small>
          </CardTitle>
          <div className="table">
            <table>
              <thead>
                <tr>
                  {[
                    '商品 / SKU',
                    '规格',
                    '需求量',
                    '可用库存',
                    '内部备货',
                    '外部采购',
                    '加工要求',
                  ].map((s) => (
                    <th key={s}>{s}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {o.rows.map((r) => {
                  const p = product(r.pid)!
                  const tasks = list.filter((t) => t.rid === r.id)
                  const val = (type: string) =>
                    tasks.some((t) => t.type === '核库')
                      ? '待确认'
                      : (tasks.find((t) => t.type === type)?.qty || 0) + ' ' + r.unit
                  return (
                    <tr key={r.id}>
                      <td>
                        {p.name} <small className="inline">{p.id}</small>
                        {r.platform && (
                          <small>
                            {r.platform.brand} · {r.platform.external} → {r.platform.star}
                          </small>
                        )}
                      </td>
                      <td>{r.spec}</td>
                      <td>
                        {r.qty} {r.unit}
                      </td>
                      <td>
                        {p.stock == null || p.unit !== r.unit ? '待确认' : p.stock + ' ' + r.unit}
                      </td>
                      <td className="accent">{val('备货')}</td>
                      <td className="amber">{val('采购')}</td>
                      <td>
                        {r.process || '—'}
                        {r.netKg !== undefined && <small>净重 {r.netKg} kg</small>}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </section>
        <section className="card">
          <CardTitle title="履约任务">
            <button
              disabled={!list.some((t) => t.status === '待分配')}
              className="primary"
              onClick={() =>
                save(
                  (d) => {
                    d.tasks.filter((t) => t.oid === o.id && t.status === '待分配').forEach(assign)
                  },
                  '已分配备货、采购和加工任务',
                  o.id,
                )
              }
            >
              <Send />
              一键分配任务
            </button>
          </CardTitle>
          <div className="table">
            <table>
              <thead>
                <tr>
                  {[
                    '任务编号',
                    '类型',
                    '商品',
                    '任务数量',
                    '执行方',
                    '关联批次',
                    '状态',
                    '操作',
                  ].map((s) => (
                    <th key={s}>{s}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {list
                  .filter((t) => !filter || t.status !== '已完成')
                  .map((t) => {
                    const b = db.batches.find((b) => b.po === t.id)
                    return (
                      <tr key={t.id}>
                        <td>{t.id}</td>
                        <td>
                          <Badge plain tone={t.type === '采购' ? 'blue' : 'green'}>
                            {t.type}
                          </Badge>
                        </td>
                        <td>
                          {product(t.pid)?.name}
                          {o.rows.find((r) => r.id === t.rid)?.platform?.brand &&
                            ' · ' + o.rows.find((r) => r.id === t.rid)?.platform?.brand}
                          {t.type === '加工' && ' · ' + o.rows.find((r) => r.id === t.rid)?.process}
                        </td>
                        <td>
                          {t.qty} {t.unit}
                        </td>
                        <td>
                          {t.sid
                            ? supplierName(t.sid)
                            : '内部' + (t.type === '加工' ? '加工' : '仓库')}
                        </td>
                        <td>{b?.id || '—'}</td>
                        <td>
                          <Badge>{b?.status === '待补件' ? b.status : t.status}</Badge>
                        </td>
                        <td>{action(t)}</td>
                      </tr>
                    )
                  })}
              </tbody>
            </table>
            {(!list.length || (filter && ready)) && <Empty />}
          </div>
        </section>
      </div>
      {modal === 'raw' && (
        <Modal title={o.id + ' · 订单原文'} close={() => show('')}>
          <p>{o.raw}</p>
          {o.file && <Preview file={o.file} />}
          <h3>人工修正记录</h3>
          {o.edits?.length ? o.edits.map((v, i) => <p key={i}>{v}</p>) : <Empty />}
        </Modal>
      )}
      {modal === 'log' && (
        <Modal title="订单操作日志" close={() => show('')}>
          <small>仅记录本地演示操作</small>
          {db.logs
            .filter(
              (l) =>
                l.entity === o.id ||
                list.some(
                  (t) =>
                    t.id === l.entity || db.batches.some((b) => b.po === t.id && b.id === l.entity),
                ),
            )
            .map((l, i) => (
              <div key={i}>
                <b>
                  {l.entity} · {l.action}
                </b>
                <p>
                  {l.actor}　{l.time}
                </p>
              </div>
            ))}
        </Modal>
      )}
      {selected && (
        <Modal title="人工核对可用库存" close={() => show('')}>
          <p>
            {product(selected.pid)?.name} · {selected.unit}
          </p>
          <input type="number" min="0" value={stock} onChange={(e) => change(e.target.value)} />
          <button
            disabled={!stock || +stock < 0}
            className="primary"
            onClick={() => resolve(selected)}
          >
            确认拆分
          </button>
        </Modal>
      )}
    </>
  )
}
