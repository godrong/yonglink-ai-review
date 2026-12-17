import { useState } from 'react'
import {
  Plus,
  Upload,
  Search,
  ArrowRight,
  ClipboardList,
  ShieldAlert,
  UserRoundSearch,
  PackageSearch,
  Route,
  Check,
  CalendarDays,
} from 'lucide-react'
import { useApp, CardTitle, Title, Field, Select, Empty, Badge, Modal, Note, Tabs } from '../ui'
import {
  products,
  product,
  supplierName,
  suppliers,
  categories,
  day,
  code,
  classify,
  type Complaint,
} from '../data/model'
import { Rank, Donut } from './Dashboard'
import Import from '../Import'
import { currentGrade, defaultRules, supplierFor, supplierRisks } from '../data/risk'
import { SupplierRiskPanel } from './SupplierRiskPanel'

const supplierOptions: [string, string][] = [
  ['', '未知'],
  ...suppliers.map((s, i): [string, string] => [code('S', i + 1), s]),
]

function ComplaintGrade({ complaint }: { complaint: Complaint }) {
  const grade = currentGrade(complaint)
  if (!grade)
    return (
      <Badge plain tone="gray">
        待确认
      </Badge>
    )
  return (
    <Badge plain tone={{ A: 'red', B: 'orange', C: 'blue' }[grade]}>
      {(complaint.confirmed ? '人工 ' : '建议 ') + grade + ' 级'}
    </Badge>
  )
}

export default function Complaints() {
  const { id, db, save, go, notify } = useApp()
  const [modal, show] = useState(id.startsWith('SO-') || id.startsWith('HIS-') ? 'new' : ''),
    [days, range] = useState(id === '14' ? '14' : '7'),
    [cat, filter] = useState('全部分类'),
    [search, query] = useState('')
  const source = db.orders.find((o) => o.id === id && o.status === '已完成')
  const [pid, setProduct] = useState(
      source && !source.rows.some((r) => r.pid === 'P004') ? source.rows[0].pid : 'P004',
    ),
    [oid, order] = useState(source?.id || ''),
    [bid, batch] = useState(''),
    [reason, text] = useState(''),
    [kind, category] = useState('自动建议')
  const [result, resolve] = useState(''),
    [responsibility, assign] = useState('待调查'),
    [level, confirm] = useState('待确认')
  const [sid, selectSupplier] = useState('')
  const [chart, selectChart] = useState('投诉分类')
  const [gradeFilter, filterGrade] = useState('全部等级')
  const dates = Array.from({ length: +days }, (_, i) => day(1 + i - Number(days)))
  const cases = db.cases.filter((c) => dates.includes(c.date))
  const risks = supplierRisks(db, cases, dates[0], dates[dates.length - 1])
  const rules = db.riskRules ?? defaultRules
  const list = cases.filter(
    (c) =>
      (cat === '全部分类' || cat === c.cat) &&
      (gradeFilter === '全部等级' || (currentGrade(c) || '待确认') === gradeFilter) &&
      [
        c.reason,
        c.id,
        c.bid,
        c.oid,
        product(c.pid)?.name,
        supplierFor(c, db),
        supplierName(supplierFor(c, db)),
      ]
        .join(' ')
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  )
  const [page, turn] = useState(1)
  const pages = Math.max(1, Math.ceil(list.length / 5)),
    active = Math.min(page, pages)
  const detail = db.cases.find((c) => c.id === modal)
  const b = db.batches.find((b) => b.id === detail?.bid)
  const orders = db.orders.filter((o) => o.status === '已完成' && o.rows.some((r) => r.pid === pid))
  const batches = db.batches.filter(
    (b) =>
      b.pid === pid &&
      b.status === '人工通过' &&
      db.tasks.some((t) => t.oid === oid && b.po === t.id),
  )
  const suggest = classify(pid, reason, kind === '自动建议' ? undefined : kind)
  const metrics = [
    ['投诉次数', cases.length, '次', ClipboardList, 'blue'],
    ['涉及商品', new Set(cases.map((c) => c.pid)).size, '种', PackageSearch, 'green'],
    ['待上报供应商', risks.filter((r) => r.exceeded && !r.prior).length, '家', ShieldAlert, 'red'],
    [
      '责任待调查',
      cases.filter((c) => c.responsibility === '待调查').length,
      '次',
      UserRoundSearch,
      'orange',
    ],
  ] as const
  function open(c: Complaint) {
    show(c.id)
    selectSupplier(supplierFor(c, db))
    assign(c.responsibility)
    resolve(c.result)
    confirm(c.confirmed || '待确认')
  }
  function add() {
    if (!reason.trim()) return notify('请输入原始投诉原因')
    if (oid && !orders.some((o) => o.id === oid)) return notify('请选择已送达且包含该商品的订单')
    const c: Complaint = {
      id: code('TS', 1 + db.cases.filter((c) => /^TS\d+$/.test(c.id)).length),
      date: day(),
      pid,
      reason,
      ...suggest,
      oid,
      bid,
      sid: bid ? undefined : sid,
      responsibility: '待调查',
      result: '',
    }
    save((d) => d.cases.unshift(c), '投诉已录入，统计已更新', c.id)
    query('')
    filter('全部分类')
    filterGrade('全部等级')
    turn(1)
    open(c)
  }
  function apple() {
    const match = db.batches.find(
      (b) =>
        (!source || db.tasks.some((t) => t.id === b.po && t.oid === source.id)) &&
        b.pid === 'P004' &&
        b.status === '人工通过' &&
        b.po.startsWith('PO-DEMO-') &&
        db.tasks.some(
          (t) => t.id === b.po && db.orders.some((o) => o.id === t.oid && o.status === '已完成'),
        ),
    )
    setProduct('P004')
    selectSupplier('')
    text('收到的苹果部分果肉腐烂，已影响食堂使用，请协助处理。')
    category('自动建议')
    batch(match?.id || '')
    order(db.tasks.find((t) => t.id === match?.po)?.oid || '')
    if (!match) notify('尚无已送达的演示苹果批次，保留未知来源')
  }
  return (
    <>
      <Title title="售后风险">
        <div className="actions">
          <CalendarDays size={17} />
          <Select
            label="统计周期"
            value={days}
            onChange={(v) => {
              range(v)
              turn(1)
            }}
            list={['1', '7', '14', '30'].map((n) => [n, '近 ' + n + ' 天'])}
          />
        </div>
        <button onClick={() => show('import')}>
          <Upload />
          导入投诉
        </button>
        <button
          className="primary"
          onClick={() => {
            text('')
            selectSupplier('')
            batch('')
            order('')
            category('自动建议')
            show('new')
          }}
        >
          <Plus />
          录入投诉
        </button>
      </Title>
      <div className="stack">
        <div className="metrics">
          {metrics.map(([label, count, unit, Icon, tone]) => (
            <section className="card" key={label}>
              <span className={'tile ' + tone}>
                <Icon />
              </span>
              <div>
                <p>{label}</p>
                <b className="metric">{count}</b> <small>{unit}</small>
              </div>
            </section>
          ))}
        </div>
        <div className="grid2 riskCharts">
          <SupplierRiskPanel
            rows={risks}
            onOpen={open}
            unlinked={cases.filter((c) => !supplierFor(c, db)).length}
          />
          <section className="card">
            <CardTitle title="投诉分析">
              <Tabs items={['投诉分类', '商品排行']} value={chart} set={selectChart} />
            </CardTitle>
            {chart === '商品排行' ? (
              <Rank items={cases.map((c) => product(c.pid)!.name)} />
            ) : (
              <Donut
                caption="投诉次数"
                list={categories
                  .map((name, i) => ({
                    name,
                    count: cases.filter((c) => c.cat === name).length,
                    color: ['#119b80', '#ee7671', '#6292ed', '#f4b754', '#9f86e4', '#8ea6b1'][i],
                  }))
                  .filter((v) => v.count)}
              />
            )}
          </section>
        </div>
        <section className="card">
          <CardTitle
            title={
              <>
                投诉记录 <em>{list.length}</em>
              </>
            }
          >
            <div className="search">
              <Search size={16} />
              <input
                placeholder="搜索供应商、商品、原因或单号"
                value={search}
                onChange={(e) => {
                  query(e.target.value)
                  turn(1)
                }}
              />
            </div>
            <Select
              label="投诉等级"
              list={['全部等级', ['A', 'A 级'], ['B', 'B 级'], ['C', 'C 级'], '待确认']}
              value={gradeFilter}
              onChange={(v) => {
                filterGrade(v)
                turn(1)
              }}
            />
            <Select
              label="投诉分类"
              value={cat}
              onChange={(v) => {
                filter(v)
                turn(1)
              }}
              list={['全部分类', ...categories]}
            />
          </CardTitle>
          <div className="notice">
            示例评级 · A 级由人工指定，B 级如异物、加工错误，C
            级如水果腐败、延迟。人工评级优先，标准待企业确认。
          </div>
          <div className="table">
            <table>
              <thead>
                <tr>
                  {[
                    '投诉编号',
                    '日期',
                    '商品',
                    '原始原因',
                    '分类',
                    '投诉等级',
                    '供应商 / 批次',
                    '责任状态',
                    '操作',
                  ].map((v) => (
                    <th key={v}>{v}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {list.slice((active - 1) * 5, active * 5).map((c) => (
                  <tr key={c.id}>
                    <td>{c.id}</td>
                    <td>{c.date}</td>
                    <td>{product(c.pid)?.name}</td>
                    <td className="ell" title={c.reason}>
                      {c.reason}
                    </td>
                    <td>{c.cat}</td>
                    <td>
                      <ComplaintGrade complaint={c} />
                    </td>
                    <td>
                      {supplierName(supplierFor(c, db)) || '未知'}
                      {c.bid && <small>{c.bid}</small>}
                    </td>
                    <td>
                      <Badge>{c.responsibility}</Badge>
                    </td>
                    <td>
                      <button className="link" onClick={() => open(c)}>
                        查看追溯
                        <ArrowRight />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!list.length && <Empty />}
          </div>
          <div className="pager">
            <small>共 {list.length} 条</small>
            <button disabled={active <= 1} onClick={() => turn(active - 1)}>
              上一页
            </button>
            {active} / {pages}
            <button disabled={active >= pages} onClick={() => turn(active + 1)}>
              下一页
            </button>
          </div>
        </section>
      </div>
      {modal === 'import' && <Import close={() => show('')} />}
      {modal === 'new' && (
        <Modal title="录入投诉" close={() => show('')}>
          <div className="flex">
            <small>保留客户原始反馈，不自动认定责任</small>
            <button className="link" onClick={apple}>
              加载苹果投诉样本
            </button>
          </div>
          <div className="grid2">
            <Field label="投诉商品">
              <Select
                value={pid}
                list={products.map((p) => [p.id, p.name])}
                onChange={(v) => {
                  setProduct(v)
                  selectSupplier('')
                  order('')
                  batch('')
                }}
              />
            </Field>
            <Field label="投诉分类">
              <Select value={kind} list={['自动建议', ...categories]} onChange={category} />
            </Field>
          </div>
          <Field label="原始原因">
            <textarea value={reason} onChange={(e) => text(e.target.value)} />
          </Field>
          <div className="grid2">
            <Field label="关联订单">
              <Select
                list={[['', '未知'], ...orders.map((o) => o.id)]}
                onChange={(v) => {
                  order(v)
                  batch('')
                  selectSupplier('')
                }}
                value={oid}
              />
            </Field>
            <Field label="关联批次">
              <Select
                list={[['', '未知'], ...batches.map((b) => b.id)]}
                value={bid}
                onChange={(v) => {
                  batch(v)
                  selectSupplier('')
                }}
              />
            </Field>
          </div>
          <Field
            label={bid ? '供货供应商（按批次关联）' : '关联供应商（选填，来源不明时保留未知）'}
          >
            <Select
              label="关联供应商"
              disabled={!!bid}
              list={supplierOptions}
              value={bid ? batches.find((v) => v.id === bid)?.sid || '' : sid}
              onChange={selectSupplier}
            />
          </Field>
          <Note warn>
            本地规则建议　{suggest.cat} ·{' '}
            {suggest.level === '待确认'
              ? '待确认'
              : suggest.level + ' 级，' + rules[suggest.level] + ' 分'}
            （待制度核实）
          </Note>
          <button className="primary" onClick={add}>
            提交投诉
          </button>
        </Modal>
      )}
      {detail && (
        <Modal title={'投诉追溯 · ' + detail.id} close={() => show('')} width={630}>
          <div className="flex">
            <h3>
              {product(detail.pid)?.name} · {detail.cat}
            </h3>
            <Badge>{'建议 ' + detail.level + '（待制度核实）'}</Badge>
          </div>
          <p>{detail.reason}</p>
          <div className="docBox stack">
            <h3>
              <Route size={18} /> 供货来源
            </h3>
            <div className="flex">
              关联订单 {detail.oid || '未知'}
              {detail.oid && (
                <button className="link" onClick={() => go('fulfillment', detail.oid)}>
                  查看订单
                  <ArrowRight />
                </button>
              )}
            </div>
            <div className="flex">
              关联批次 {detail.bid || '未知'}
              {b && (
                <button className="link" onClick={() => go('quality', b.id)}>
                  查看报告及审核记录
                  <ArrowRight />
                </button>
              )}
            </div>
            {b ? (
              <div>
                供应商　{b.sid} · {supplierName(b.sid)}
              </div>
            ) : (
              <Field label="关联供应商（人工关联）">
                <Select
                  label="关联供应商"
                  list={supplierOptions}
                  value={sid}
                  onChange={(v) => {
                    if (v !== sid && responsibility === '已核实 · 供应商') assign('待调查')
                    selectSupplier(v)
                  }}
                />
              </Field>
            )}
          </div>
          <Note>有供货来源的待调查投诉会计入预警，未核实前不归责。人工等级优先于建议等级。</Note>
          <div className="grid2">
            <Field label="调查结果">
              <Select
                value={responsibility}
                onChange={assign}
                list={[
                  '待调查',
                  '已核实 · 内部',
                  ...(sid ? ['已核实 · 供应商'] : []),
                  '已核实 · 其他',
                ]}
              />
            </Field>
            <Field label="人工等级（模拟）">
              <Select value={level} onChange={confirm} list={['待确认', 'A', 'B', 'C']} />
            </Field>
          </div>
          <Field label="调查依据与整改结果">
            <textarea value={result} onChange={(e) => resolve(e.target.value)} />
          </Field>
          <button
            className="primary"
            onClick={() => {
              if (responsibility !== '待调查' && !result.trim())
                return notify('请填写核实依据与整改结果')
              save(
                (d) =>
                  Object.assign(d.cases.find((c) => c.id === modal)!, {
                    responsibility,
                    sid: detail.bid ? undefined : sid,
                    result,
                    confirmed: level === '待确认' ? undefined : level,
                  }),
                '调查记录已保存',
                detail.id,
              )
              show('')
            }}
          >
            <Check />
            保存调查记录
          </button>
        </Modal>
      )}
    </>
  )
}
