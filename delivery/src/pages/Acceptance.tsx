import { useEffect, useState } from 'react'
import { Copy, ExternalLink } from 'lucide-react'
import { Badge, Field, Modal, Note as Tip } from '../ui'
import { call } from '../data/api'
import { supplierName } from '../data/model'
import type { Note } from '../data/receiving'
import {
  byWeight,
  destinations,
  groups,
  itemField,
  prepare,
  qtyField,
  quantity,
  reportFields,
  type Group,
  type ReportLine,
} from '../data/acceptance'

type Previous = Record<string, { group: Group; status: '待核对' | '已填报' }>
type Catalog = { links: Partial<Record<Group, string>>; writable: boolean; previous?: Previous }

export function Acceptance({ note, close }: { note: Note; close: () => void }) {
  const [supplier, setSupplier] = useState(note.slipSupplier || supplierName(note.sid) || '')
  const [arrival, setArrival] = useState(note.stocked?.slice(0, 10) || note.date)
  const [rows, setRows] = useState(() => prepare(note))
  const [catalog, setCatalog] = useState<Catalog>()
  const [error, setError] = useState('')
  const [feedback, tell] = useState('')
  const [sending, setSending] = useState(false)
  const [confirm, ask] = useState<Group>()
  const previous = catalog?.previous || {}
  const demo = note.entry === '模拟识别' || supplier.includes('示例')
  function refresh() {
    setError('')
    call<Catalog>('feishu/acceptance', { action: 'preview', id: note.id }).then(setCatalog, (e) =>
      setError(e.message),
    )
  }
  useEffect(refresh, [])
  function update(index: number, patch: Partial<ReportLine>) {
    ask(undefined)
    tell('')
    setRows(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)))
  }
  async function submit(group: Group, link: string, selected: ReportLine[]) {
    tell('')
    try {
      for (const r of selected) reportFields(group, r, supplier, arrival)
      if (confirm !== group) {
        ask(group)
        return
      }
      setSending(true)
      const result = await call<{ previous: Previous }>('feishu/acceptance', {
        action: 'create',
        confirm: true,
        id: note.id,
        rev: note.rev,
        table: new URL(link).searchParams.get('table'),
        group,
        supplier,
        arrival,
        rows: selected,
      })
      setCatalog((c) => c && { ...c, previous: result.previous })
      tell(
        '已在「' +
          destinations[group] +
          '」新增 ' +
          selected.length +
          ' 行，请打开飞书补充现场验收信息。',
      )
    } catch (e) {
      tell((e as Error).message)
      if (sending || confirm === group) refresh()
    } finally {
      if (confirm === group) ask(undefined)
      setSending(false)
    }
  }
  async function copy(group: Group, columns: string[]) {
    try {
      ask(undefined)
      const text = rows
        .filter((r) => r.group === group && !previous[r.id])
        .map((row) => {
          const fields: Record<string, string | number | undefined> = reportFields(
            group,
            row,
            supplier,
            arrival,
          )
          return columns.map((k) => String(fields[k] ?? '').replace(/[\t\r\n]/g, ' ')).join('\t')
        })
        .join('\n')
      await navigator.clipboard.writeText(text)
      tell(
        '已复制「' +
          columns.join('、') +
          '」。请在飞书「' +
          destinations[group] +
          '」新行的「' +
          columns[0] +
          '」列粘贴。',
      )
    } catch (e) {
      tell(e instanceof DOMException ? '复制失败，请允许访问剪贴板后重试' : (e as Error).message)
    }
  }
  return (
    <Modal
      title="飞书验收填报"
      close={() => {
        if (!sending) close()
      }}
      width={820}
    >
      <div className="lineHead">
        <Badge>审核已通过</Badge>
        <b>送货单 {note.no}</b>
        <span>{rows.length} 项商品</span>
      </div>
      <div className="grid2">
        <Field label={note.slipSupplier ? '供应商名称（请核对单据识别结果）' : '供应商名称'}>
          <input
            disabled={sending}
            value={supplier}
            onChange={(e) => {
              ask(undefined)
              tell('')
              setSupplier(e.target.value)
            }}
          />
        </Field>
        <Field label={note.stocked ? '来货日期' : '来货日期（暂用送货日期）'}>
          <input
            type="date"
            disabled={sending}
            value={arrival}
            onChange={(e) => {
              ask(undefined)
              tell('')
              setArrival(e.target.value)
            }}
          />
        </Field>
      </div>
      <small>
        采购数量暂按送货单填写，请核对供应商、日期和数量。材料审核通过不代表实物验收合格。
      </small>
      <div className="acceptanceRows" inert={sending}>
        {rows.map((r, i) => {
          const line = note.lines[i]
          const done = previous[r.id]
          if (done)
            return (
              <div className="lineHead noteLine" key={r.id}>
                <b>
                  {line.name} · {destinations[done.group]}
                </b>
                <Badge>{done.status}</Badge>
                {catalog?.links[done.group] && (
                  <a href={catalog.links[done.group]} target="_blank" rel="noreferrer">
                    去飞书核对
                  </a>
                )}
              </div>
            )
          return (
            <div className="noteLine" key={r.id}>
              <div className="lineHead">
                <b>
                  {i + 1}. {line.name}
                </b>
                <span>
                  {line.cat} · {line.spec}　{line.qty}
                  {line.unit}
                </span>
              </div>
              <div className="lineFields">
                <Field label="飞书验收表">
                  <select
                    value={r.group}
                    onChange={(e) => {
                      const group = e.target.value as Group | ''
                      update(i, { group, qty: quantity(line, group) })
                    }}
                  >
                    <option value="">请选择对应表</option>
                    {groups.map((g) => (
                      <option key={g} value={g}>
                        {destinations[g]}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label={r.group && !byWeight(r.group) ? '产品信息' : '原料名称'}>
                  <input value={r.name} onChange={(e) => update(i, { name: e.target.value })} />
                </Field>
                <Field label={r.group ? qtyField(r.group) : '采购数量'}>
                  <input
                    inputMode="decimal"
                    disabled={!r.group}
                    value={r.qty}
                    placeholder="请核对后填写"
                    onChange={(e) => update(i, { qty: e.target.value })}
                  />
                </Field>
                {r.group && !byWeight(r.group) && (
                  <Field label="生产日期">
                    <input
                      type="date"
                      value={r.made}
                      onChange={(e) => update(i, { made: e.target.value })}
                    />
                  </Field>
                )}
              </div>
              {!r.group ? (
                <small className="lineIssue">没有明确对应的子表，请选择。</small>
              ) : (
                byWeight(r.group) &&
                !r.qty && (
                  <small className="lineIssue">请补充公斤数，不能根据包装件数推算重量。</small>
                )
              )}
            </div>
          )
        })}
      </div>
      {error ? (
        <Tip warn>
          {error}　
          <button className="link" onClick={refresh}>
            重试连接
          </button>
        </Tip>
      ) : (
        !catalog && <small>正在核对飞书验收表…</small>
      )}
      {catalog && (
        <small>
          {!catalog.writable
            ? '当前飞书账号仅可读取。请复制明细，在对应验收表的新行粘贴。'
            : demo
              ? '演示单据或示例供应商只可预览，不会写入正式表。'
              : '请先核对原表是否已有记录。确认后只新增明细，不修改已有行。'}
        </small>
      )}
      {groups.map((group) => {
        const selected = rows.filter((r) => r.group === group && !previous[r.id])
        if (!selected.length) return null
        const link = catalog?.links[group]
        return (
          <div className="reportTarget" key={group}>
            <div className="lineHead">
              <b>
                {destinations[group]} · {selected.length} 行
              </b>
              {link ? (
                <a target="_blank" rel="noreferrer" href={link}>
                  打开飞书填报 <ExternalLink size={14} />
                </a>
              ) : (
                catalog && <small className="lineIssue">未找到对应验收表</small>
              )}
            </div>
            {link && catalog?.writable && !demo && (
              <div className="actions">
                {confirm === group && (
                  <span>
                    确认在「{destinations[group]}」新增 {selected.length} 行？
                  </span>
                )}
                <button
                  className="primary"
                  disabled={sending}
                  onClick={() => submit(group, link, selected)}
                >
                  {confirm === group ? (sending ? '正在填报…' : '确认写入飞书') : '填报到飞书'}
                </button>
                {confirm === group && (
                  <button disabled={sending} onClick={() => ask(undefined)}>
                    取消
                  </button>
                )}
              </div>
            )}
            <div className="actions" inert={sending}>
              <button onClick={() => copy(group, ['来货日期'])}>复制来货日期</button>
              {!byWeight(group) && (
                <button onClick={() => copy(group, ['供应商名称'])}>复制供应商</button>
              )}
              <button
                className="secondary"
                onClick={() =>
                  copy(group, [
                    ...(byWeight(group) ? ['供应商名称'] : []),
                    itemField(group),
                    qtyField(group),
                  ])
                }
              >
                <Copy />
                {byWeight(group) ? '复制供应商、品名和数量' : '复制产品和数量'}
              </button>
              {!byWeight(group) && (
                <button onClick={() => copy(group, ['生产日期'])}>复制生产日期</button>
              )}
            </div>
          </div>
        )
      })}
      {feedback && <Tip>{feedback}</Tip>}
      <small>请在飞书补充验收结果、照片和验收人员。打开表格不会自动提交。</small>
    </Modal>
  )
}
