import { useState } from 'react'
import {
  History,
  Save,
  Download,
  Calculator,
  Scale,
  Plus,
  Trash2,
  ChevronRight,
  Clock3,
} from 'lucide-react'
import { Title, CardTitle, Select, Tabs, Note, Empty, Badge, Modal, Field, useApp } from '../ui'
import { customerName, exportCsv, now } from '../data/model'
import {
  calculateWork,
  capacitySamples,
  exampleDemand,
  fromOrder,
  groupNames,
  type WorkPlan,
  type DemandItem,
} from '../data/capacity'

export default function Processing() {
  const { db, id, go, save } = useApp()
  const orders = db.orders.filter((o) => o.status !== '待确认' && o.channel !== '历史导入')
  const [oid, order] = useState(id || orders[0]?.id)
  const source = orders.find((o) => o.id === oid)
  const items = source ? fromOrder(source) : []
  const [mode, tab] = useState(id ? '系统订单' : '需求样表')
  const [plan, set] = useState<WorkPlan>({
    demand: id ? (items[0] ?? { label: '', jin: 0, origin: '请指定加工项' }) : exampleDemand,
    hours: 2,
    teams: [
      { label: '标准组', count: 3, rate: 40 },
      { label: '熟练组', count: 1, rate: 55 },
    ],
  })
  const { demand, hours, teams } = plan
  const result = calculateWork(plan)
  const [history, show] = useState(false)
  const [custom, edit] = useState<DemandItem>()
  function choose(demand: DemandItem) {
    set({ ...plan, demand, saved: undefined })
  }
  const plans = db.workPlans || []
  function download() {
    if (!result) return
    exportCsv('净加工测算-' + demand.label, [
      [
        '来源',
        '品项',
        '需求量（斤）',
        '时限（小时）',
        '计划产能（斤）',
        '预计分钟',
        '需增首组人数',
      ],
      [
        demand.origin,
        demand.label,
        demand.jin,
        hours,
        result.capacity,
        result.minutes ?? '无人',
        result.extra,
      ],
      ['组别', '人数', '每人每小时（斤）', '组产能（斤/时）', '建议加工量（斤）'],
      ...teams.map((g, i) => [g.label, g.count, g.rate, g.count * g.rate, result.shares[i].amount]),
    ])
  }
  return (
    <div className="dispatch">
      <Title title="净加工计划" sub="总仓按品项测算用工与产能，不派工、不扣减库存">
        <button onClick={() => show(true)}>
          <History />
          测算记录
        </button>
        <button onClick={download} disabled={!result}>
          <Download />
          导出测算
        </button>
        <button
          className="primary"
          disabled={!result || !!plan.saved}
          onClick={() => {
            const copy = { ...plan, saved: now() }
            save(
              (d) => {
                d.workPlans = [copy, ...(d.workPlans ?? [])]
              },
              '已保存测算记录',
              demand.label,
            )
            set(copy)
          }}
        >
          <Save />
          {plan.saved ? '已保存' : '保存方案'}
        </button>
      </Title>
      <div className="stack">
        <div className="grid2 capacityGrid">
          <section className="card">
            <CardTitle
              title={
                <>
                  <Calculator />
                  人效参数 <em>示例值可调</em>
                </>
              }
            >
              <button
                className="link"
                onClick={() => edit({ label: demand.label, jin: demand.jin, origin: '手工测算' })}
              >
                自定义品项
              </button>
            </CardTitle>
            <div className="pad stack">
              <div className="workDemand">
                <div>
                  <h2>{demand.label || '请选择加工项'}</h2>
                  <p>{demand.origin}</p>
                </div>
                <Field label="需求量（斤）">
                  <input
                    type="number"
                    min={0.001}
                    value={demand.jin || ''}
                    onChange={(e) =>
                      choose({
                        ...demand,
                        jin: +e.target.value,
                        origin: '手工调整 · ' + demand.origin.replace(/^手工调整 · /, ''),
                      })
                    }
                  />
                </Field>
                <Field label="可用工时（小时）">
                  <input
                    type="number"
                    min="0.01"
                    max={24}
                    step="0.5"
                    value={hours || ''}
                    onChange={(e) => set({ ...plan, hours: +e.target.value, saved: undefined })}
                  />
                </Field>
              </div>
              <div className="table">
                <table aria-label="人效参数" className="teamTable">
                  <thead>
                    <tr>
                      {['组别', '人数', '斤/人/小时', '产能占比', '建议量（斤）', ''].map((h) => (
                        <th key={h}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {teams.map((g, i) => {
                      const patch = (v: Partial<typeof g>) =>
                        set({
                          ...plan,
                          teams: teams.map((x, j) => (j === i ? { ...x, ...v } : x)),
                          saved: undefined,
                        })
                      return (
                        <tr key={i}>
                          <td>
                            <input
                              aria-label={'组别' + (i + 1)}
                              value={g.label}
                              onChange={(e) => patch({ label: e.target.value })}
                            />
                          </td>
                          <td>
                            <input
                              aria-label={'人数' + (i + 1)}
                              type="number"
                              min={0}
                              value={Number.isNaN(g.count) ? '' : g.count}
                              onChange={(e) => patch({ count: e.target.valueAsNumber })}
                            />
                          </td>
                          <td>
                            <input
                              aria-label={'效率' + (i + 1)}
                              type="number"
                              min={0.01}
                              value={g.rate || ''}
                              onChange={(e) => patch({ rate: +e.target.value })}
                            />
                          </td>
                          <td>
                            {result?.rate ? (result.shares[i].ratio * 100).toFixed(1) + '%' : '—'}
                          </td>
                          <td>
                            <b>{result?.rate ? result.shares[i].amount : '—'}</b>
                          </td>
                          <td>
                            <button
                              title="删除组别"
                              className="icon"
                              disabled={teams.length === 1}
                              onClick={() =>
                                set({
                                  ...plan,
                                  teams: teams.filter((_, j) => j !== i),
                                  saved: undefined,
                                })
                              }
                            >
                              <Trash2 />
                            </button>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
              <div className="flex">
                <button
                  className="link"
                  disabled={teams.length >= 6}
                  onClick={() =>
                    set({
                      ...plan,
                      teams: [...teams, { label: '组别' + (teams.length + 1), count: 1, rate: 35 }],
                      saved: undefined,
                    })
                  }
                >
                  <Plus />
                  添加组别
                </button>
                <small>建议量按人数 × 人效占比分摊总需求</small>
              </div>
            </div>
          </section>
          <section className="card outputCard">
            <CardTitle
              title={
                <>
                  <Clock3 />
                  产能测算
                </>
              }
            >
              {result && (
                <Badge tone={result.gap > 0 ? 'orange' : 'green'}>
                  {result.gap > 0 ? '产能不足' : '可按时完成'}
                </Badge>
              )}
            </CardTitle>
            <div className="pad stack">
              {result ? (
                <>
                  <div className="workHero">
                    <div>
                      <p>当前人数</p>
                      <b>{result.people}</b> 人
                    </div>
                    <div>
                      <p>预计用时</p>
                      <b>{result.minutes ?? '—'}</b> 分钟
                    </div>
                    <div>
                      <p>计划产能</p>
                      <b>{result.capacity}</b> 斤
                    </div>
                  </div>
                  <div>
                    <div className="flex">
                      <span>需求覆盖率</span>
                      <strong>{((result.capacity / demand.jin) * 100).toFixed(1)}%</strong>
                    </div>
                    <div className="capacityTrack">
                      {result.shares.map((v, i) => (
                        <span
                          key={i}
                          style={{
                            width: Math.min(1, result.capacity / demand.jin) * 100 * v.ratio + '%',
                          }}
                        />
                      ))}
                    </div>
                    <div className="flex">
                      <small>合计 {result.rate} 斤/小时</small>
                      <b className={result.gap > 0 ? 'amber' : 'accent'}>
                        {result.gap > 0 ? '缺口 ' + result.gap : '富余 ' + -result.gap} 斤
                      </b>
                    </div>
                  </div>
                  <Note warn={result.gap > 0}>
                    {result.gap > 0
                      ? '按现有组合，至少再增加 ' + result.extra + ' 名' + teams[0].label + '人员。'
                      : '按当前组合，预计可在 ' + hours + ' 小时内完成。'}
                    若仅用{teams[0].label}，需 {result.single} 人（{demand.jin} ÷ {hours} ÷{' '}
                    {teams[0].rate}，向上取整）。
                  </Note>
                  <button
                    className="secondary"
                    disabled={result.single > 10000}
                    onClick={() =>
                      set({
                        ...plan,
                        saved: undefined,
                        teams: teams.map((g, i) => ({ ...g, count: i ? 0 : result.single })),
                      })
                    }
                  >
                    按{teams[0].label} {result.single} 人试算
                  </button>
                </>
              ) : (
                <Note warn>
                  请填写品项、需求量、组名、非负整数人数、正数人效和 0.01 至 24 小时的工时。
                </Note>
              )}
            </div>
          </section>
        </div>
        <section className="card">
          <CardTitle
            title={
              <>
                <Scale />
                选择加工需求
              </>
            }
          >
            <Tabs items={['需求样表', '系统订单']} value={mode} set={tab} />
          </CardTitle>
          {mode === '需求样表' ? (
            <>
              <div className="table">
                <table className="stockSamples">
                  <thead>
                    <tr>
                      {['配送日期', '学校猪肉量（斤）', ...groupNames].map((s) => (
                        <th key={s}>{s}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {capacitySamples.map((s) => (
                      <tr key={s.date}>
                        <td>
                          <b>{s.date}</b>
                        </td>
                        <td>{s.expression}</td>
                        {s.cells.map((cell, j) => (
                          <td key={j}>
                            {typeof cell === 'string' ? (
                              <small>{cell}</small>
                            ) : (
                              <div className="actions wrap">
                                {cell.map((x) => (
                                  <button
                                    key={x.label}
                                    className={
                                      x.label === demand.label && x.origin === demand.origin
                                        ? 'picked'
                                        : ''
                                    }
                                    onClick={() => choose(x)}
                                  >
                                    {x.label} {x.jin}斤
                                  </button>
                                ))}
                              </div>
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="sampleFoot">
                按所给样表整理，点选单项试算。汇总与各栏口径待核，不相加。“未出”和空白不视为零。未计停机、换线和损耗。
              </div>
            </>
          ) : (
            <div className="pad stack">
              <div className="flex">
                <Select
                  label="选择需求订单"
                  list={orders.map((o) => [
                    o.id,
                    o.id + ' · ' + customerName(o.cid) + ' · ' + o.delivery,
                  ])}
                  value={source?.id || ''}
                  onChange={(v) => {
                    order(v)
                    choose(
                      fromOrder(orders.find((o) => o.id === v)!)[0] ?? {
                        label: '',
                        jin: 0,
                        origin: '该单没有可用重量',
                      },
                    )
                  }}
                />
                {source && (
                  <button className="link" onClick={() => go('fulfillment', source.id)}>
                    查看履约 <ChevronRight />
                  </button>
                )}
              </div>
              <p>
                只纳入有加工要求且单位为 kg 的明细，1 kg = 2
                斤。周菜单用配方净重，其他按订单重量。点选一项带入上方测算。
              </p>
              {!items.length && <Empty text="此单暂无可测算的加工明细" />}
              {items.map((x, i) => (
                <button key={i} className="flex" onClick={() => choose(x)}>
                  {x.label}
                  <b>{x.jin} 斤</b>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
      {custom && (
        <Modal title="自定义品项" close={() => edit(undefined)}>
          <Field label="品项名称">
            <input
              value={custom.label}
              onChange={(e) => edit({ ...custom, label: e.target.value })}
            />
          </Field>
          <Field label="测算重量（斤）">
            <input
              type="number"
              value={custom.jin || ''}
              onChange={(e) => edit({ ...custom, jin: +e.target.value })}
            />
          </Field>
          <button
            disabled={!custom.label.trim() || custom.jin <= 0}
            className="primary"
            onClick={() => {
              choose(custom)
              edit(undefined)
            }}
          >
            带入测算
          </button>
        </Modal>
      )}
      {history && (
        <Modal title="测算记录" close={() => show(false)} width={710}>
          {!plans.length && <Empty />}
          {plans.map((p, i) => (
            <button
              className="flex"
              key={i}
              onClick={() => {
                set(p)
                show(false)
              }}
            >
              <span>{p.saved}</span>
              <b>
                {p.demand.label} {p.demand.jin} 斤
              </b>
              <small>
                {calculateWork(p)?.people} 人 / {p.hours} 小时
              </small>
              载入
            </button>
          ))}
        </Modal>
      )}
    </div>
  )
}
