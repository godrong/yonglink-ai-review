import { useState } from 'react'
import {
  ClipboardList,
  Clock3,
  ShieldCheck,
  FileWarning,
  MessageCircleWarning,
  CalendarDays,
  Plus,
  ArrowRight,
  ChevronRight,
  PackageOpen,
  FileScan,
  Truck,
  ChevronDown,
  ListFilter,
} from 'lucide-react'
import { day, customerName, product, supplierName } from '../data/model'
import { useApp, Title, CardTitle, Modal, Note, Badge, Empty, Tabs } from '../ui'
const colors = ['#099b7d', '#5487ed', '#51c8c2', '#f5aa48']
function curve(data: number[], width: number, height: number, max: number) {
  const pts = data.map((v, i) => [(width * i) / (data.length - 1), height * (1 - v / max)])
  const path = pts
    .map(([x, y], i) => {
      if (!i) return 'M0 ' + y
      const [a, b] = pts[i - 1],
        dx = (x - a) * 0.38
      return 'C' + [a + dx, b, x - dx, y, x, y].join(' ')
    })
    .join(' ')
  return { pts, path }
}
export function Spark({ data, color, index }: { data: number[]; color: string; index: string }) {
  const { path } = curve(data, 100, 31, Math.max(1, ...data))
  return (
    <svg width="100" height="35" viewBox="0 -2 100 35" preserveAspectRatio="none" className="spark">
      <defs>
        <linearGradient id={index} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor={color} stopOpacity=".23" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={path + ' L100 33 H0Z'} fill={'url(#' + index + ')'} />
      <path d={path} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}
export function Trend({
  dates,
  series,
}: {
  dates: string[]
  series: { data: number[]; name: string; color: string }[]
}) {
  const [at, hover] = useState(-1)
  const max = Math.max(4, Math.ceil(Math.max(...series.flatMap((s) => s.data)) / 4) * 4)
  return (
    <div className="trend">
      <div className="keys">
        {series.map((s) => (
          <span key={s.name}>
            <i style={{ background: s.color }} />
            {s.name}
          </span>
        ))}
      </div>
      <div
        className="graph"
        onMouseLeave={() => hover(-1)}
        onMouseMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect()
          hover(
            Math.max(
              0,
              Math.min(
                dates.length - 1,
                Math.round(((e.clientX - box.left) / box.width) * (dates.length - 1)),
              ),
            ),
          )
        }}
      >
        {[0, 1, 2, 3, 4].map((n) => (
          <div className="tick" key={n} style={{ bottom: n * 25 + '%' }}>
            <span>{(n * max) / 4}</span>
          </div>
        ))}
        <svg viewBox="0 0 600 166" preserveAspectRatio="none">
          {series.map(({ data, color, name }, i) => {
            const { path, pts } = curve(data, 600, 166, max)
            return (
              <g key={name}>
                <defs>
                  <linearGradient id={'grad' + i} x1="0" y1="0" x2="0" y2="1">
                    <stop stopColor={color} stopOpacity=".19" />
                    <stop offset="1" stopColor={color} stopOpacity=".01" />
                  </linearGradient>
                </defs>
                <path d={path + ' L600 166 H0Z'} fill={'url(#grad' + i + ')'} />
                <path
                  d={path}
                  fill="none"
                  stroke={color}
                  strokeWidth="2.6"
                  vectorEffect="non-scaling-stroke"
                />
                {pts.map(([x, y], j) => (
                  <circle
                    key={j}
                    cx={x}
                    cy={y}
                    r={at === j ? 5 : 3.4}
                    fill="white"
                    stroke={color}
                    strokeWidth="2"
                  />
                ))}
              </g>
            )
          })}
        </svg>
        {dates.map((v, i) => (
          <span className="x" key={v} style={{ left: (i / (dates.length - 1)) * 100 + '%' }}>
            {v.slice(5).replace('-', '/')}
          </span>
        ))}
        {at >= 0 && (
          <div
            className="tooltip"
            style={{ left: Math.min(75, (at / (dates.length - 1)) * 100) + '%' }}
          >
            {dates[at]}
            {series.map((s) => (
              <div key={s.name}>
                {s.name}　{s.data[at]}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
export function Donut({
  list,
  caption,
}: {
  list: { name: string; count: number; color: string }[]
  caption: string
}) {
  const total = list.reduce((v, t) => v + t.count, 0)
  let offset = 0
  return (
    <div className="donutWrap">
      <div className="donut">
        <svg viewBox="0 0 120 120">
          <circle cx="60" cy="60" r="50" fill="none" stroke="#eff4f5" strokeWidth="15" />
          {list.map(({ count, color, name }) => {
            const len = total ? (100 * count) / total : 0
            const start = offset
            offset += len
            return (
              <circle
                key={name}
                cx="60"
                cy="60"
                r="50"
                pathLength="100"
                fill="none"
                stroke={color}
                strokeWidth="15"
                strokeDasharray={Math.max(0, len - 0.55) + ' 100'}
                strokeDashoffset={-start}
                transform="rotate(-90 60 60)"
              >
                <title>
                  {name} {count}
                </title>
              </circle>
            )
          })}
        </svg>
        <div>
          <b>{total}</b>
          <small>{caption}</small>
        </div>
      </div>
      <div className="legend">
        {list.map(({ count, color, name }) => (
          <div key={name}>
            <i style={{ background: color }} />
            {name}
            <b>{count}</b>
            <span>{total ? ((count / total) * 100).toFixed(1) : 0}%</span>
          </div>
        ))}
      </div>
    </div>
  )
}
export function Rank({ items }: { items: string[] }) {
  const list = [...new Set(items)]
    .map((name) => ({ name, count: items.filter((t) => t === name).length }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5)
  return (
    <div className="rank">
      {!list.length && <Empty />}
      {list.map(({ name, count }, i) => (
        <div key={name}>
          <b>{i + 1}</b>
          <span>{name}</span>
          <div className="track">
            <div style={{ width: (count / list[0].count) * 100 + '%' }} />
          </div>
          <strong>
            {count} <small>次</small>
          </strong>
        </div>
      ))}
    </div>
  )
}
export default function Dashboard() {
  const { db, go, save } = useApp()
  const [range, setRange] = useState(7),
    [modal, show] = useState(''),
    [mode, setMode] = useState('按商品')
  const dates = Array.from({ length: range }, (_, i) => day(1 + i - range))
  const orders = db.orders.filter((o) => dates.includes(o.date))
  const cases = db.cases.filter((c) => dates.includes(c.date))
  const batches = db.batches.filter((b) => dates.includes(b.date) && b.status !== '草稿')
  const pending = orders.filter((o) => o.status === '待确认')
  const reviews = batches.filter((b) => b.status === '待审核')
  const missing = batches.filter((b) => b.status === '待补件')
  const todos = [
    ...pending.map((o) => ({
      name: customerName(o.cid) + ' · 订单确认',
      code: o.id,
      tag: '待确认',
      icon: FileScan,
      tone: 'orange',
      action: () => go('orders', o.id),
    })),
    ...reviews.map((b) => ({
      name: supplierName(b.sid) + ' · ' + product(b.pid)?.name + '检测报告',
      code: b.id,
      tag: b.status,
      icon: ShieldCheck,
      tone: 'blue',
      action: () => go('quality', b.id),
    })),
    ...batches
      .filter((b) => b.status === '待复核')
      .map((b) => ({
        name: supplierName(b.sid) + ' · ' + product(b.pid)?.name + '报告复核',
        code: b.id,
        tag: b.status,
        icon: ShieldCheck,
        tone: 'blue',
        action: () => go('quality', b.id),
      })),
    ...missing.map((b) => ({
      name: supplierName(b.sid) + ' · ' + product(b.pid)?.name + '材料补交',
      code: b.id,
      tag: '待补件',
      icon: PackageOpen,
      tone: 'red',
      action: () => {
        save((d) => (d.sid = b.sid))
        go('supplier', b.po)
      },
    })),
    ...orders
      .filter((o) => o.status === '履约中')
      .map((o) => ({
        name: customerName(o.cid) + ' · 履约跟进',
        code: o.id,
        tag: '履约中',
        icon: Truck,
        tone: 'green',
        action: () => go('fulfillment', o.id),
      })),
  ]
  const series = (list: { date: string }[]) =>
    dates.map((date) => list.filter((o) => o.date === date).length)
  const kpis = [
    ['订单总数', orders, ClipboardList, 'green', '#08a483', () => show('全部订单')],
    ['待确认订单', pending, Clock3, 'orange', '#f39b35', () => show('待确认')],
    ['待审核报告', reviews, ShieldCheck, 'blue', '#5184ee', () => show('待审核')],
    ['待补材料', missing, FileWarning, 'purple', '#9371e6', () => show('待补件')],
    [
      '售后投诉',
      cases,
      MessageCircleWarning,
      'red',
      '#ef6c6c',
      () => go('complaints', String(range)),
    ],
  ] as const
  const list = todos.filter((t) => modal === '全部待办' || t.tag === modal)
  const first = [
    pending[0]?.id,
    reviews[0]?.id,
    missing[0]?.id,
    orders.find((o) => o.status === '履约中')?.id,
  ]
  const priority = [...todos].sort(
    (a, b) => Number(first.includes(b.code)) - Number(first.includes(a.code)),
  )
  function row(t: (typeof todos)[number]) {
    return (
      <button key={t.code} className="todo" onClick={t.action}>
        <span className={'tile ' + t.tone}>
          <t.icon />
        </span>
        <span>{t.name}</span>
        <small>{t.code}</small>
        <Badge tone={t.tone} plain>
          {t.tag}
        </Badge>
        <ChevronRight size={16} />
      </button>
    )
  }
  return (
    <>
      <Title title="运营驾驶舱" sub="团队早期原型，可供智配项目后续接入订单、排产和履约数据。">
        <div className="period">
          <CalendarDays />
          {dates[0].replaceAll('-', '/')}　至　{dates.at(-1)?.replaceAll('-', '/')}
          <ChevronDown />
          <select aria-label="统计周期" value={range} onChange={(e) => setRange(+e.target.value)}>
            <option value="7">近 7 天</option>
            <option value="14">近 14 天</option>
          </select>
        </div>
        <button className="primary" onClick={() => go('orders')}>
          <Plus />
          新建订单
        </button>
      </Title>
      <div className="kpis">
        {kpis.map(([name, data, Icon, tone, color, click], i) => (
          <button className="card kpi" onClick={click} key={name}>
            <span className={'tile ' + tone}>
              <Icon />
            </span>
            <span>{name}</span>
            <div>
              <b>{data.length}</b>
              <small>{['单', '单', '份', '份', '次'][i]}</small>
            </div>
            <Spark data={series(data)} color={color} index={'k' + i} />
          </button>
        ))}
      </div>
      <div className="dashgrid">
        <section className="card">
          <CardTitle title="订单趋势">
            <span className="muted">近 {range} 天 · 单</span>
          </CardTitle>
          <Trend
            dates={dates}
            series={[
              { name: '订单总数', data: series(orders), color: '#059d7f' },
              {
                name: '已完成',
                data: series(orders.filter((o) => o.status === '已完成')),
                color: '#6596f4',
              },
            ]}
          />
        </section>
        <section className="card">
          <CardTitle title="订单状态分布">
            <button className="link subtle" onClick={() => show('全部订单')}>
              订单明细
              <ChevronRight />
            </button>
          </CardTitle>
          <Donut
            caption="订单总数"
            list={['已完成', '履约中', '配送中', '待确认'].map((name, i) => ({
              name,
              count: orders.filter((o) => o.status === name).length,
              color: colors[i],
            }))}
          />
        </section>
        <section className="card">
          <CardTitle
            title={
              <>
                我的待办 <em>{todos.length}</em>
              </>
            }
          >
            <button className="link" onClick={() => show('全部待办')}>
              查看全部
              <ArrowRight />
            </button>
          </CardTitle>
          <div className="todos">
            {!priority.length && <Empty text="所有待办已处理" />}
            {priority.slice(0, 5).map(row)}
          </div>
        </section>
        <section className="card">
          <CardTitle title="投诉排行">
            <Tabs items={['按商品', '按分类']} value={mode} set={setMode} />
          </CardTitle>
          <Rank items={cases.map((c) => (mode === '按商品' ? product(c.pid)!.name : c.cat))} />
        </section>
      </div>
      {modal && (
        <Modal title={modal} close={() => show('')} width={700}>
          {modal === '全部订单' ? (
            <>
              <Note>按创建日期统计，点击已确认订单查看履约详情。</Note>
              {orders.map((o) => (
                <button
                  key={o.id}
                  className="flex"
                  onClick={() => go(o.status === '待确认' ? 'orders' : 'fulfillment', o.id)}
                >
                  {o.id}　{customerName(o.cid)}
                  <Badge>{o.status}</Badge>
                </button>
              ))}
            </>
          ) : (
            <div>
              {!!list.length ? (
                <>
                  <p>
                    <ListFilter size={15} /> 共 {list.length} 项
                  </p>
                  {list.map(row)}
                </>
              ) : (
                <Empty />
              )}
            </div>
          )}
        </Modal>
      )}
    </>
  )
}
