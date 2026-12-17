import { useState } from 'react'
import {
  ArrowRight,
  BookOpenCheck,
  Check,
  Download,
  FileSpreadsheet,
  History,
  Network,
  Plus,
  Trash2,
} from 'lucide-react'
import { Title, CardTitle, Badge, Field, Modal, Select, Note, Empty, useApp, Tabs } from '../ui'
import {
  day,
  product,
  customerName,
  exportCsv,
  suppliers,
  supplierName,
  type Order,
} from '../data/model'
import { processingHint, preference } from '../data/orders'
import {
  addOrder,
  defaultIndex,
  demandHeader,
  demandKey,
  indexIssue,
  makeRow,
  putMapping,
  sampleDemand,
  schools,
  type IndexEntry,
} from '../data/dispatch'
import { ImportSheet, Stats, productList } from './DispatchUI'
const indexHeader = ['采购平台编码', '商品', '品牌', '规格', '单位', '内部SKU', '进销存编码', '供货方']
const indexRows = (list: IndexEntry[]) =>
  list.map((x) => [x.external, x.name, x.brand, x.spec, x.unit, x.pid, x.star, x.vendor])
type Demand = {
  line: string
  external: string
  name: string
  brand: string
  spec: string
  unit: string
  amount: string
  instruction: string
  manual?: IndexEntry
}
function parseDemand(rows: string[][]): Demand[] {
  return rows.map(([line, external, name, brand, spec, unit, amount, instruction]) => ({
    line,
    external,
    name,
    brand,
    spec,
    unit,
    amount,
    instruction,
  }))
}
function starCsv(o: Order) {
  exportCsv('进销存待导入-' + o.id, [
    [
      '学校',
      '配送日期',
      '来源单号',
      '行号',
      '采购平台编码',
      '商品',
      '品牌',
      '供货方',
      '原规格',
      '原数量',
      '原单位',
      '进销存编码',
      '内部SKU',
      '内部商品',
      '数量',
      '单位',
      '加工要求',
    ],
    ...o.rows.map((r) => {
      const x = r.platform!
      return [
        customerName(o.cid),
        o.delivery,
        o.originKey!.split('/').slice(2).join('/'),
        x.line,
        x.external,
        x.name,
        x.brand,
        x.vendor,
        x.spec,
        x.amount,
        x.unit,
        x.star,
        r.pid,
        product(r.pid)!.name,
        r.qty,
        r.unit,
        r.process,
      ]
    }),
  ])
}
export default function Sunshine() {
  const { db, save, go, id, notify } = useApp()
  const [cid, school] = useState(schools.find((x) => x[0] === id)?.[0] || 'C001')
  const [date, delivery] = useState(day(1)),
    [ref, setRef] = useState('YG-' + day(1).replaceAll('-', '') + '-01')
  const [data, set] = useState(() => parseDemand(sampleDemand))
  const [modal, show] = useState(''),
    [filter, view] = useState('全部明细')
  const [editing, edit] = useState<{ i: number; row: Demand; x: IndexEntry; remember: boolean }>()
  const [sample, demo] = useState(true)
  const [incoming, stage] = useState<IndexEntry[]>([])
  const close = () => {
    show('')
    edit(undefined)
  }
  const index = db.mapping ?? defaultIndex
  const list = index.filter((x) => x.cid === cid)
  const key = 'sun/' + cid + '/' + ref.trim()
  const history = db.orders.filter((o) => o.cid === cid && o.originKey?.startsWith('sun/'))
  const old = history.find((o) => o.originKey === key)
  const display: Demand[] = old
    ? old.rows.map((r) => ({
        ...r.platform!,
        instruction: r.process,
        manual: { ...r.platform!, cid, pid: r.pid },
      }))
    : data
  const results = display.map((row, i) => {
    const input = { ...row, cid, pid: '', vendor: '', star: '' }
    const hit = row.manual || list.find((x) => demandKey(x) === demandKey(input))
    const same = list.some((x) => x.external === row.external)
    const issue =
      !row.line || display.filter((x) => x.line === row.line).length !== 1
        ? '行号无效或重复'
        : !validAmount(row.amount)
          ? '数量无效'
          : !hit
            ? same
              ? '档案有变化'
              : '待匹配'
            : indexIssue(hit)
    const process = old
      ? { value: row.instruction, used: false }
      : processingHint(row.instruction, hit ? preference(db, cid, hit.pid)?.process : '', true)
    return { row, i, hit, issue, process }
  })
  const pending = results.filter((r) => r.issue).length
  const start = (i: number) => {
    const { row, hit } = results[i]
    const candidate = list.find((x) => x.external === row.external)
    const { external, name, brand, spec, unit } = row
    const x = hit || {
      cid,
      external,
      name,
      brand,
      spec,
      unit,
      pid: candidate?.pid || '',
      star: '',
      vendor: '',
    }
    edit({ i, row: { ...row }, x: { ...x }, remember: !hit })
  }
  function confirm() {
    if (pending || old || !date || !ref.trim() || !data.length) return
    const rows = results.map(({ row, hit, process }) => {
      const { line, amount, external, name, spec, brand, unit } = row
      const { pid, vendor, star } = hit!
      const raw = [line, external, brand, name, spec, amount + unit, row.instruction].join(' ')
      return {
        ...makeRow(pid, +amount * (unit === '斤' ? 0.5 : 1), process.value, '采购平台索引', raw),
        spec,
        platform: { line, external, name, spec, brand, unit, amount, star, vendor },
      }
    })
    save(
      (d) =>
        addOrder(d, {
          cid,
          delivery: date,
          originKey: key,
          channel: '采购平台',
          rows,
          raw: ref.trim() + '\n' + rows.map((r) => r.raw).join('\n'),
        }),
      '需求已录入，可导出进销存示例表',
      key,
    )
    close()
  }
  const titles = [
    '来源行',
    '采购平台商品 / 编码',
    '品牌 / 规格',
    '需求量',
    '进销存编码 / 供货方',
    '加工要求',
    '匹配结果',
    '操作',
  ]
  return (
    <div className="dispatch">
      <Title title="采购平台匹配" sub="按学校、采购平台编码、商品、品牌、规格及单位查找进销存档案">
        <button onClick={() => show('历史')}>
          <History />
          已录订单
        </button>
        <button onClick={() => show('索引')}>
          <BookOpenCheck />
          索引库
        </button>
        <button className="primary" onClick={() => show('导入')}>
          <FileSpreadsheet />
          导入需求
        </button>
      </Title>
      <div className="stack">
        <section className="card pad dFilters">
          <Field label="学校点位">
            <Select
              label="学校点位"
              list={schools}
              value={cid}
              onChange={(c) => {
                school(c)
                set(data.map((r) => ({ ...r, manual: undefined })))
                view('全部明细')
              }}
            />
          </Field>
          <Field label="采购平台订单号">
            <input value={ref} onChange={(e) => setRef(e.target.value)} />
          </Field>
          <Field label="配送日期">
            <input
              type="date"
              disabled={!!old}
              value={old?.delivery || date}
              onChange={(e) => delivery(e.target.value)}
            />
          </Field>
          <button
            className="link"
            onClick={() => {
              set(parseDemand(sampleDemand))
              view('全部明细')
              demo(true)
              school('C001')
              setRef('YG-' + day(1).replaceAll('-', '') + '-01')
              delivery(day(1))
            }}
          >
            加载演示样本
          </button>
        </section>
        <Stats
          items={[
            ['需求明细', display.length, '行'],
            ['匹配可用', display.length - pending, '行'],
            ['待核对', <span className="amber">{pending}</span>, '行'],
            [
              '一品多品牌',
              new Set(
                display
                  .filter((r) => display.some((o) => r.name === o.name && o.brand !== r.brand))
                  .map((r) => r.name),
              ).size,
              '种商品',
            ],
          ]}
        />
        <section className="card">
          <CardTitle
            title={
              <>
                <Network />
                编码核对 <em>{old ? '已录快照' : sample ? '演示样本' : '本地预览'}</em>
              </>
            }
          >
            <Tabs items={['全部明细', '只看待核对']} value={filter} set={view} />
            <button
              disabled={!!old}
              onClick={() => {
                set([
                  ...data,
                  ...parseDemand([[String(data.length + 1), '', '', '', '', 'kg', '', '']]),
                ])
                view('全部明细')
                demo(false)
              }}
            >
              <Plus />
              新增行
            </button>
          </CardTitle>
          <div className="table">
            <table aria-label="编码核对">
              <thead>
                <tr>
                  {titles.map((t) => (
                    <th key={t}>{t}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {results
                  .filter((r) => filter === '全部明细' || r.issue)
                  .map(({ i, row, hit, issue, process }) => (
                    <tr key={i} className={issue ? 'unresolved' : ''}>
                      <td>{row.line || '—'}</td>
                      <td>
                        <b>{row.name || '未填写'}</b>
                        <small>{row.external}</small>
                      </td>
                      <td>
                        {row.brand || '—'}
                        <small>{row.spec}</small>
                      </td>
                      <td>
                        {row.amount} {row.unit}
                        {row.unit === '斤' && +row.amount > 0 && (
                          <small>{+row.amount / 2} kg</small>
                        )}
                      </td>
                      <td>
                        {hit ? (
                          <>
                            <strong className="dCode">{hit.star}</strong>
                            <small>
                              {hit.pid} · {hit.vendor}
                            </small>
                          </>
                        ) : (
                          <span className="muted">待指定</span>
                        )}
                      </td>
                      <td>
                        {process.value || '—'}
                        {process.used && <small>含历史建议</small>}
                      </td>
                      <td>
                        <Badge tone={issue ? 'orange' : 'green'}>
                          {old ? '已录入' : issue || (row.manual ? '人工核对' : '命中索引')}
                        </Badge>
                      </td>
                      <td>
                        {old ? (
                          '—'
                        ) : (
                          <div className="actions">
                            <button className="link" onClick={() => start(i)}>
                              {issue ? '核对匹配' : '编辑'}
                            </button>
                            <button
                              className="icon"
                              title={'移除第' + row.line + '行'}
                              onClick={() => set(data.filter((_, j) => j !== i))}
                            >
                              <Trash2 />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
            {(!display.length || (!pending && filter !== '全部明细')) && <Empty />}
          </div>
          <div className="dFooter">
            <div>
              <strong>
                {old
                  ? '该校此单号已录入'
                  : pending
                    ? '还有 ' + pending + ' 行需要核对'
                    : '明细核对完成'}
              </strong>
              <p>同品不同品牌保留独立明细。进销存字段为暂定格式，仅下载 CSV，无外部写入。</p>
            </div>
            {old ? (
              <div className="actions">
                <button onClick={() => go('fulfillment', old.id)}>查看 {old.id}</button>
                <button className="primary" onClick={() => starCsv(old)}>
                  <Download />
                  导出进销存 CSV
                </button>
              </div>
            ) : (
              <button
                className="primary"
                disabled={!data.length || !!pending || !date || !ref.trim()}
                onClick={() => show('确认')}
              >
                确认录入 <ArrowRight />
              </button>
            )}
          </div>
        </section>
        {old ? (
          <Note>
            此单号已存在，当前展示原订单记录，导出按录入时的明细。导入新需求或更换订单号可返回待录预览。
          </Note>
        ) : (
          <Note>
            {sample
              ? '匹配示例　同为大米，品牌不同，进销存编码分别保留。'
              : '预览未保存，离开前请核对并录入。'}
            未命中时点击「核对匹配」，可手填进销存编码或批量导入索引。更换学校会清除本单人工选择。
          </Note>
        )}
      </div>
      {modal === '导入' && (
        <ImportSheet
          title="导入采购平台需求"
          columns={demandHeader}
          sample={sampleDemand}
          close={close}
          apply={(rows) => {
            set(parseDemand(rows))
            setRef('')
            view('全部明细')
            demo(false)
            notify('请填写采购平台订单号并核对学校及日期')
          }}
        >
          <p>将替换当前预览。加工要求可留空，仍需保留末列。订单号与配送日期在页面填写。</p>
        </ImportSheet>
      )}
      {modal === '导入索引' && (
        <ImportSheet
          title="导入编码索引"
          columns={indexHeader}
          sample={indexRows(defaultIndex)}
          close={close}
          apply={(rows) => {
            const keys = new Set<string>()
            const entries = rows.map(
              ([external, name, brand, spec, unit, pid, star, vendor], i) => {
                const x = { cid, external, name, brand, spec, unit, pid, star, vendor }
                const error = indexIssue(x)
                if (error || keys.has(demandKey(x)))
                  throw Error('第 ' + (i + 1) + ' 行 · ' + (error || '索引重复'))
                keys.add(demandKey(x))
                return x
              },
            )
            stage(entries)
          }}
        >
          <p>仅写入 {customerName(cid)}。内部 SKU 与供货方必须来自示例档案。</p>
        </ImportSheet>
      )}
      {incoming.length > 0 && (
        <Modal title="核对索引变更" close={() => stage([])} width={800}>
          <Note warn>确认后替换本校同键索引并重新匹配预览，已录入的订单保持不变。</Note>
          <div className="table">
            <table>
              <thead>
                <tr>
                  {['编码', '商品 / 品牌', '规格', '进销存编码', '供货方', '变更'].map((t) => (
                    <th key={t}>{t}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {incoming.map((x) => (
                  <tr key={demandKey(x)}>
                    <td>{x.external}</td>
                    <td>
                      {x.name} · {x.brand}
                    </td>
                    <td>{x.spec}</td>
                    <td>{x.star}</td>
                    <td>{x.vendor}</td>
                    <td>{list.some((v) => demandKey(v) === demandKey(x)) ? '替换' : '新增'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button
            className="primary"
            onClick={() => {
              const keys = new Set(incoming.map(demandKey))
              save(
                (d) => {
                  d.mapping = [...incoming, ...index.filter((x) => !keys.has(demandKey(x)))]
                },
                '已更新本校索引',
                cid,
              )
              set(
                data.map((r) =>
                  r.manual && keys.has(demandKey(r.manual)) ? { ...r, manual: undefined } : r,
                ),
              )
              stage([])
            }}
          >
            确认写入 {incoming.length} 条索引
          </button>
        </Modal>
      )}
      {modal === '索引' && (
        <Modal title={customerName(cid) + ' · 编码索引库'} close={close} width={850}>
          <Note>在订单行中核对匹配，勾选记入索引即可复用。取消映射不影响已录订单。</Note>
          <div className="actions end">
            <button
              disabled={!list.length}
              onClick={() =>
                exportCsv(customerName(cid) + '-编码索引', [indexHeader, ...indexRows(list)])
              }
            >
              <Download />
              导出索引
            </button>
            <button className="primary" onClick={() => show('导入索引')}>
              批量导入索引
            </button>
          </div>
          <div className="table">
            <table>
              <thead>
                <tr>
                  {[
                    '采购平台编码',
                    '商品 / 品牌',
                    '规格 / 单位',
                    '内部 SKU',
                    '进销存编码',
                    '供货方',
                    '操作',
                  ].map((t) => (
                    <th key={t}>{t}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {list.map((x) => (
                  <tr key={demandKey(x)}>
                    <td>{x.external}</td>
                    <td>
                      {x.name} · {x.brand}
                    </td>
                    <td>
                      {x.spec} / {x.unit}
                    </td>
                    <td>{x.pid}</td>
                    <td>{x.star}</td>
                    <td>{x.vendor}</td>
                    <td>
                      <button
                        className="link"
                        onClick={() =>
                          save(
                            (d) => {
                              d.mapping = index.filter((v) => demandKey(v) !== demandKey(x))
                            },
                            '索引已移除',
                            cid,
                          )
                        }
                      >
                        移除
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!list.length && <Empty />}
          </div>
        </Modal>
      )}
      {modal === '历史' && (
        <Modal title={customerName(cid) + ' · 已录订单'} close={close} width={720}>
          {!history.length && <Empty />}
          {history.map((o) => (
            <div className="flex" key={o.id}>
              <button className="link" onClick={() => go('fulfillment', o.id)}>
                {o.id}
              </button>
              <span>
                {o.originKey!.slice(9)}　{o.delivery}　{o.rows.length} 行
              </span>
              <button onClick={() => starCsv(o)}>
                <Download />
                导出进销存 CSV
              </button>
            </div>
          ))}
        </Modal>
      )}
      {modal === '确认' && (
        <Modal title="确认学校需求" close={close}>
          <Note>
            {customerName(cid)}　{date}　共 {data.length}{' '}
            行。将录入订单并生成待分配记录，不执行人员分配。请确认品牌、编码及数量。
          </Note>
          <button className="primary" onClick={confirm}>
            确认写入系统
          </button>
        </Modal>
      )}
      {editing && (
        <MatchEdit
          key={editing.i}
          initial={editing}
          data={data}
          close={close}
          onOk={(row, x, remember) => {
            if (remember)
              save(
                (d) => {
                  d.mapping = putMapping(d.mapping ?? defaultIndex, x)
                },
                '已保存学校编码索引',
                cid,
              )
            set(data.map((v, i) => (i === editing.i ? { ...row, manual: x } : v)))
            close()
          }}
        />
      )}
    </div>
  )
}
type Selection = { row: Demand; x: IndexEntry; remember: boolean; i: number }
const validAmount = (s: string) => /^(?:\d+\.?\d*|\.\d+)$/.test(s) && +s >= 0.001 && +s <= 1e7
function MatchEdit({
  initial,
  data,
  close,
  onOk,
}: {
  initial: Selection
  data: Demand[]
  close: () => void
  onOk: (row: Demand, x: IndexEntry, remember: boolean) => void
}) {
  const [r, update] = useState(initial.row),
    [selection, change] = useState(initial.x),
    [remember, keep] = useState(initial.remember)
  const { external, name, brand, spec, unit } = r
  const x = { ...selection, external, name, brand, spec, unit }
  const error =
    !r.line || data.some((o, i) => i !== initial.i && o.line === r.line)
      ? '请填写唯一行号'
      : !validAmount(r.amount)
        ? '请输入有效需求量（0.001 至 10000000）'
        : indexIssue(x)
  const fields = [
    'line',
    'external',
    'name',
    'brand',
    'spec',
    'unit',
    'amount',
    'instruction',
  ] as const
  return (
    <Modal title="核对匹配" close={close} width={700}>
      <h3>采购平台需求</h3>
      <div className="dForm">
        {fields.map((k, i) => (
          <Field key={k} label={demandHeader[i]}>
            <input
              value={r[k]}
              onChange={(e) => {
                update({ ...r, [k]: e.target.value.trim() })
                if (!['amount', 'instruction', 'line'].includes(k))
                  change({ ...selection, pid: '', star: '', vendor: '' })
              }}
            />
          </Field>
        ))}
      </div>
      <div className="flex">
        <h3>进销存商品档案</h3>
        <button
          className="link"
          onClick={() => {
            const p = productList.find(([, s]) => s.includes(' · ' + name + ' /'))
            if (p)
              change({
                ...selection,
                pid: p[0],
                star: 'XK-' + external,
                vendor: p[0] === 'P005' ? '示例粮油三厂' : supplierName(product(p[0])!.sid),
              })
          }}
          disabled={!name || !productList.some(([, s]) => s.includes(' · ' + name + ' /'))}
        >
          填入同名示例档案
        </button>
      </div>
      <Field label="内部商品">
        <Select
          list={[['', '请选择商品'], ...productList]}
          value={selection.pid}
          onChange={(v) => change({ ...selection, pid: v, star: '', vendor: '' })}
        />
      </Field>
      <div className="grid2">
        <Field label="进销存编码">
          <input
            value={selection.star}
            onChange={(e) => change({ ...selection, star: e.target.value.trim() })}
          />
        </Field>
        <Field label="供货方">
          <Select
            list={[['', '请选择供货方'], ...suppliers]}
            value={selection.vendor}
            onChange={(vendor) => change({ ...selection, vendor })}
          />
        </Field>
      </div>
      <label>
        <input type="checkbox" checked={remember} onChange={(e) => keep(e.target.checked)} />{' '}
        记入本学校索引，下次相同编码、商品、品牌、规格和单位时复用
      </label>
      <Note warn={!!error}>
        {error || '请人工核实对应关系。如需外采，采购记录将保留所选供货方。'}
      </Note>
      <button className="primary" disabled={!!error} onClick={() => onOk(r, x, remember)}>
        <Check />
        确认匹配
      </button>
    </Modal>
  )
}
