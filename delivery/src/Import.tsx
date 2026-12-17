import { useState } from 'react'
import { Modal, Note, useApp } from './ui'
import { day, code, product, classify, exportCsv, type DB, type Order } from './data/model'
import { readTable } from './data/dispatch'

const historyFields = ['历史行编号', 'SKU', '数量', '基础单位', '规格', '加工']
export default function Import({ close, cid }: { close: () => void; cid?: string }) {
  const { db, save, notify } = useApp()
  const [input, set] = useState(
    cid
      ? 'H001,P002,20,kg,散装,去皮\nH002,P003,0,条,\nH001,P002,20,kg,散装,去皮'
      : 'H001,P004,苹果表面腐烂\nH002,P005,袋中有异物\nH003,P099,质量问题\nH001,P004,苹果表面腐烂',
  )
  const seen = new Set<string>()
  const rows = input
    .split(/\r?\n/)
    .filter((s) => s.trim())
    .map((line) => {
      const [key, pid, ...rest] = line.split(/[,，\t]/).map((s) => s.trim())
      const id = (cid ? 'HIS-' + cid + '-' : 'TS-IMP-') + key
      const p = product(pid)
      const err =
        !key || !p
          ? '编号或商品无效'
          : seen.has(id) || (cid ? db.orders : db.cases).some((o) => o.id === id)
            ? '重复，跳过'
            : cid
              ? !(+rest[0] > 0 && Number.isFinite(+rest[0])) || rest[1] !== p.unit || !rest[2]
                ? '数量、单位或规格错误'
                : ''
              : !rest.join('').trim()
                ? '缺少原因'
                : ''
      if (!err) seen.add(id)
      return { line, id, pid, rest, err }
    })
  function commit() {
    const valid = rows.filter((r) => !r.err)
    if (!valid.length) return notify('没有可导入的记录')
    save(
      (d: DB) => {
        for (const { id, pid, rest } of valid) {
          if (cid) {
            const [qty, unit, spec, process = ''] = rest
            const raw = product(pid)!.name + qty + unit
            const o: Order = {
              id,
              cid,
              raw,
              date: day(),
              delivery: day(),
              status: '已完成',
              channel: '历史导入',
              rows: [{ id: code('I', 1), raw, pid, spec, qty, unit, process, source: '历史导入' }],
            }
            d.orders.unshift(o)
            d.prefs.unshift({
              cid,
              pid,
              spec,
              process,
              alias: product(pid)!.name,
              source: id,
              time: day(),
              ok: false,
            })
          } else {
            const reason = rest.join(',')
            d.cases.unshift({
              id,
              pid,
              date: day(),
              reason,
              ...classify(pid, reason),
              bid: '',
              oid: '',
              responsibility: '待调查',
              result: '',
            })
          }
        }
      },
      '已导入 ' + valid.length + ' 条记录',
      cid || '售后',
    )
    close()
  }
  return (
    <Modal title={cid ? '导入历史订单' : '导入历史投诉'} close={close} width={640}>
      <Note>
        模拟 Excel / CSV
        导入，可粘贴逗号或制表符分隔的数据。以导入日记账，重复编号和错误行自动跳过。
      </Note>
      <p>
        {cid ? '历史编号，SKU，数量，基础单位，规格，加工（选填）' : '历史编号，SKU，原始投诉原因'}
      </p>
      {cid && (
        <>
          <div className="flex">
            <small>每行独立编号，导入后需在客户记忆确认候选。</small>
            <button
              className="link"
              onClick={() =>
                exportCsv('历史订单示例', [
                  historyFields,
                  ['T001', 'P002', 30, 'kg', '散装', '去皮 切块'],
                  ['T002', 'P001', 20, 'kg', '偏瘦', '带皮 切丝'],
                ])
              }
            >
              下载历史模板
            </button>
          </div>
          <label className="upload">
            选择历史 CSV / TSV（六列，可保留模板表头）
            <input
              hidden
              type="file"
              accept=".csv,.tsv,.txt"
              onChange={async (e) => {
                const f = e.target.files?.[0]
                e.target.value = ''
                if (!f) return
                try {
                  const rows = readTable(await f.text(), historyFields)
                  if (rows.some((r) => r.some((s) => /[,，\t]/.test(s))))
                    throw Error('历史字段中请勿包含逗号或制表符')
                  set(rows.map((r) => r.join('\t')).join('\n'))
                } catch (error) {
                  set('')
                  notify((error as Error).message)
                }
              }}
            />
          </label>
        </>
      )}
      <textarea rows={4} value={input} onChange={(e) => set(e.target.value)} />
      <h3>导入预览</h3>
      {rows.map((r, i) => (
        <div key={i} className="flex">
          <span>{r.line}</span>
          <span className={r.err ? 'amber' : 'accent'}>{r.err || '可导入'}</span>
        </div>
      ))}
      <button className="primary" onClick={commit}>
        导入有效记录（{seen.size}）
      </button>
    </Modal>
  )
}
