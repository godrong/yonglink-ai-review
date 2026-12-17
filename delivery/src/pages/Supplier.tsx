import { useState } from 'react'
import { Truck, ClipboardList, FileCheck2, Save, Send, FilePlus2, ArrowRight } from 'lucide-react'
import { useApp, Title, CardTitle, Field, Select, Note, Upload, Preview, Empty, Badge } from '../ui'
import { code, suppliers, supplierName, day, product, type Batch, type Task } from '../data/model'
import { paper } from '../data/seed'
export default function Supplier() {
  const { db, save, id, go } = useApp()
  const pos = db.tasks.filter((t) => t.sid === db.sid && t.type === '采购')
  const task = pos.find((t) => t.id === id) || pos.find((t) => t.status !== '已完成') || pos[0]
  return (
    <>
      <Title title="供应商申报">
        <span className="muted">模拟供应商身份</span>
        <Select
          list={suppliers.map((s, i) => [code('S', i + 1), code('S', i + 1) + ' · ' + s])}
          value={db.sid}
          onChange={(v) => {
            save((d) => (d.sid = v))
            go('supplier')
          }}
        />
      </Title>
      {!task ? (
        <section className="card">
          <Empty text="此供应商暂无采购任务" />
        </section>
      ) : (
        <div className="split">
          <section className="card">
            <CardTitle title="我的采购单">
              <small>{pos.length} 单</small>
            </CardTitle>
            <div className="scrollList">
              {pos.map((t) => (
                <button
                  className={'item ' + (t === task ? 'chosen' : '')}
                  key={t.id}
                  onClick={() => go('supplier', t.id)}
                >
                  <span>
                    {product(t.pid)?.name} · {t.qty} {t.unit}
                    <small>{t.id}</small>
                  </span>
                  <Badge plain>{db.batches.find((b) => b.po === t.id)?.status || t.status}</Badge>
                </button>
              ))}
            </div>
          </section>
          <Declaration key={task.id} task={task} />
        </div>
      )}
    </>
  )
}
function Declaration({ task: t }: { task: Task }) {
  const { db, go, save, notify } = useApp()
  const old = db.batches.find((b) => b.po === t.id)
  const p = product(t.pid)!
  const idx = db.batches.filter((b) => b.pid === t.pid && b.po.startsWith('PO-DEMO-')).length + 1
  const [data, set] = useState<Batch>(
    old || {
      id: code('B-' + (t.pid === 'P004' ? 'APPLE' : t.pid === 'P005' ? 'RICE' : t.pid) + '-', idx),
      po: t.id,
      sid: t.sid,
      pid: t.pid,
      qty: t.qty,
      production: day(-1),
      date: day(),
      no: '',
      reason: '',
      status: '草稿',
    },
  )
  const patch = (v: Partial<Batch>) => set({ ...data, ...v })
  const locked = !!old && !['草稿', '待补件'].includes(old.status)
  const rice = p.id === 'P005'
  const revision = old?.status === '待补件' ? (old.versions?.length || 0) + 2 : 1
  const no = rice ? code('R', revision) : 'R-' + data.id + (revision > 1 ? '-V' + revision : '')
  function submit(draft: boolean) {
    if (
      !data.id.trim() ||
      !data.date ||
      data.qty !== t.qty ||
      db.batches.some((b) => b.id === data.id.trim() && b.po !== t.id)
    )
      return notify('请核对唯一批次号、发货日期及数量，演示仅支持整单发货')
    const missing = [!data.slip ? '发货单' : '', !data.report ? '检测报告' : ''].filter(Boolean)
    const state = draft ? '草稿' : missing.length ? '待补件' : '待审核'
    const b = {
      ...data,
      missingX: data.no === 'R001',
      id: data.id.trim(),
      status: state,
      reason: !draft && missing.length ? '缺少' + missing.join('、') : '',
    }
    if (
      old?.status === '待补件' &&
      old.report &&
      old.slip &&
      old.report.key === data.report?.key &&
      old.report.name === data.report?.name &&
      old.slip.key === data.slip?.key &&
      old.slip.name === data.slip?.name
    )
      return notify('请先补交或替换材料，再提交补件')
    if (old?.status === '待补件')
      b.versions = [
        ...(old.versions || []),
        { no: old.no, report: old.report, slip: old.slip, reason: old.reason },
      ]
    save(
      (d) => {
        d.batches = [b, ...d.batches.filter((v) => v.po !== t.id)]
        if (!draft) d.tasks.find((v) => v.id === t.id)!.status = '待品控'
      },
      draft ? '申报草稿已保存' : '供应商提交材料 · ' + state,
      b.id,
    )
    set(b)
  }
  return (
    <div className="stack">
      <section className="card">
        <CardTitle
          title={
            <>
              <Truck />
              发货信息
            </>
          }
        >
          <Badge>{old?.status || t.status}</Badge>
        </CardTitle>
        <div className="pad stack">
          <Note>
            {supplierName(t.sid)}　·　{p.name}（{p.id}）　·　采购单 {t.id}　·　订单 {t.oid}
          </Note>
          {old?.status === '待补件' && old.reason && <Note warn>补件要求　{old.reason}</Note>}
          <div className="grid2">
            <Field label="发货批次号">
              <input
                disabled={!!old}
                value={data.id}
                onChange={(e) => patch({ id: e.target.value })}
              />
            </Field>
            <Field label={'发货数量（' + t.unit + '）'}>
              <input
                type="number"
                disabled={locked}
                value={data.qty || ''}
                onChange={(e) => patch({ qty: +e.target.value })}
              />
            </Field>
            <Field label="生产日期（如适用）">
              <input
                type="date"
                disabled={locked}
                value={data.production}
                onChange={(e) => patch({ production: e.target.value })}
              />
            </Field>
            <Field label="发货日期">
              <input
                type="date"
                disabled={locked}
                value={data.date}
                onChange={(e) => patch({ date: e.target.value })}
              />
            </Field>
          </div>
        </div>
      </section>
      <section className="card">
        <CardTitle
          title={
            <>
              <ClipboardList />
              材料清单
            </>
          }
        >
          {!locked && (
            <button
              className="secondary"
              onClick={() =>
                patch({ slip: paper('发货单_' + data.id), report: paper('示例报告_' + no), no })
              }
            >
              <FilePlus2 />
              加载演示材料 {no}
            </button>
          )}
        </CardTitle>
        <div className="pad stack">
          <div className="grid2">
            {(['slip', 'report'] as const).map((k, i) => (
              <div className="docBox stack" key={k}>
                <div className="flex">
                  <strong>
                    <FileCheck2 size={17} /> {i ? '检测报告' : '发货单'}
                  </strong>
                  <Badge>{data[k] ? '已添加' : '缺失'}</Badge>
                </div>
                {data[k] && <Preview file={data[k]} />}
                {!locked && (
                  <Upload
                    label={(data[k] ? '替换' : '上传') + (i ? '检测报告' : '发货单')}
                    change={(f) => patch(i ? { report: f, no: '' } : { slip: f })}
                  />
                )}
              </div>
            ))}
          </div>
          <small>
            示例材料可模拟提取字段。自行上传的文件仅保存在浏览器中，交由人工核对。缺件可提交至待补件队列。
          </small>
          {t.status === '待分配' || t.status === '待采购' ? (
            <button className="primary" onClick={() => go('fulfillment', t.oid)}>
              请先分配并确认采购
              <ArrowRight />
            </button>
          ) : locked ? (
            <div className="flex">
              <p>
                {old?.reviewer} {old?.reviewed}
              </p>
              <button className="primary" onClick={() => go('quality', old!.id)}>
                进入品控审核
                <ArrowRight />
              </button>
            </div>
          ) : (
            <div className="actions end">
              {old?.status !== '待补件' && (
                <button onClick={() => submit(true)}>
                  <Save />
                  保存草稿
                </button>
              )}
              <button className="primary" onClick={() => submit(false)}>
                <Send />
                {old?.status === '待补件' ? '提交补件' : '提交申报'}
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  )
}
