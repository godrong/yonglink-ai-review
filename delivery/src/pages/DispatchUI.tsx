import { useState, type ReactNode } from 'react'
import { Download, FileSpreadsheet, Upload } from 'lucide-react'
import { Field, Modal, Note, Select } from '../ui'
import { exportCsv, product, products, now } from '../data/model'
import { readTable } from '../data/dispatch'
import { useApp } from '../ui'
import { preference } from '../data/orders'

export function Stats({ items }: { items: [string, ReactNode, string][] }) {
  return (
    <div className="dStats card">
      {items.map(([label, value, unit]) => (
        <div key={label}>
          <span>{label}</span>
          <div>
            <strong>{value}</strong> {unit}
          </div>
        </div>
      ))}
    </div>
  )
}
export function ImportSheet({
  title,
  columns,
  sample,
  close,
  apply,
  children,
}: {
  title: string
  columns: string[]
  sample: string[][]
  close: () => void
  apply: (rows: string[][]) => void
  children?: ReactNode
}) {
  const [raw, set] = useState(''),
    [error, fail] = useState('')
  return (
    <Modal title={title} width={740} close={close}>
      <Note>
        字段为暂定模板。请用 UTF-8 CSV 或从表格复制粘贴，首行可保留模板标题。每条记录占一行，最多
        500 行。仅使用脱敏数据。
      </Note>
      {children}
      <div className="flex">
        <button onClick={() => exportCsv(title + '-示例', [columns, ...sample])}>
          <Download />
          下载示例 CSV
        </button>
        <button
          className="link"
          onClick={() => {
            set(sample.map((r) => r.join('\t')).join('\n'))
            fail('')
          }}
        >
          填入示例
        </button>
      </div>
      <label className="upload">
        <FileSpreadsheet size={18} />
        选择 CSV 或 TSV 文件
        <input
          type="file"
          hidden
          accept=".csv,.tsv,.txt"
          onChange={async (e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (!file) return
            try {
              set(await file.text())
              fail('')
            } catch {
              fail('文件读取失败，请改用粘贴')
            }
          }}
        />
      </label>
      <Field label={columns.join('　')}>
        <textarea
          rows={7}
          value={raw}
          placeholder="粘贴表格内容"
          onChange={(e) => {
            set(e.target.value)
            fail('')
          }}
        />
      </Field>
      {error && <Note warn>{error}</Note>}
      <div className="actions end">
        <button onClick={close}>取消</button>
        <button
          className="primary"
          onClick={() => {
            try {
              apply(readTable(raw, columns))
              close()
            } catch (e) {
              fail((e as Error).message)
            }
          }}
        >
          <Upload />
          导入预览
        </button>
      </div>
    </Modal>
  )
}
export const productList = products.map((p): [string, string] => [
  p.id,
  p.id + ' · ' + p.name + ' / ' + p.spec,
])
export function MemoryEditor({ cid, close }: { cid: string; close: () => void }) {
  const { db, save } = useApp()
  const [pid, choose] = useState('P002')
  const item = product(pid)!,
    prior = preference(db, cid, pid)
  const [value, set] = useState<string | null>(null)
  const proc = value ?? prior?.process ?? ''
  return (
    <Modal title="设置加工记忆" close={close}>
      <Note>只影响该点位之后的建议。订单明示优先，已保存的历史订单不会改变。</Note>
      <Field label="记忆商品">
        <Select
          value={pid}
          list={productList}
          onChange={(v) => {
            choose(v)
            set(null)
          }}
        />
      </Field>
      <p>
        当前记录　
        {prior ? prior.process + '　' + prior.source + '　' + prior.time : '暂无已确认加工要求'}
      </p>
      <Field label="默认加工">
        <input value={proc} onChange={(e) => set(e.target.value)} placeholder="例如 去皮 切块" />
      </Field>
      <div className="actions wrap">
        {['去皮', '不去皮', '去皮 切块', '带皮 切块', '切细丝', '无需加工'].map((s) => (
          <button key={s} onClick={() => set(s)}>
            {s}
          </button>
        ))}
      </div>
      <button
        className="primary"
        disabled={!proc.trim()}
        onClick={() => {
          save(
            (d) =>
              d.prefs.unshift({
                cid,
                pid,
                alias: prior?.alias || item.name,
                spec: prior?.spec || item.spec,
                process: proc.trim(),
                source: '人工设置',
                time: now(),
                manual: true,
                ok: true,
              }),
            '已确认该点位的加工记忆',
            cid,
          )
          close()
        }}
      >
        确认并记住
      </button>
    </Modal>
  )
}
