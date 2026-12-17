import { useState } from 'react'
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Leaf,
  Plus,
  Trash2,
} from 'lucide-react'
import { Badge, CardTitle, Empty, Field, Modal, Note, Select, Tabs, Title, useApp } from '../ui'
import { customerName, exportCsv, product } from '../data/model'
import { kitchens, offset, round, weights } from '../data/dispatch'
import {
  calculate,
  dishes,
  exampleMeals,
  fromWeek,
  meals,
  nextMonday,
  submitWeek,
  validIngredient,
  weekDays,
  weekKey,
  type Meal,
  type Need,
  type Recipe,
  type WeekPlan,
} from '../data/recipes'
import { ImportSheet, Stats } from './DispatchUI'

function RecipeBook({ close }: { close: () => void }) {
  const { db, save } = useApp()
  const list = db.recipes ?? dishes
  const [selected, select] = useState(list[0].dish)
  const [draft, set] = useState<Recipe>(list[0])
  const fresh = () => ({ pid: 'P002', grams: 100, yieldPct: 90, process: '' })
  const duplicate = !selected && list.some((r) => r.dish === draft.dish.trim())
  return (
    <Modal title="菜品配方库" close={close} width={860}>
      <Note>
        配方为演示值，各食堂共用。每份净用量按可加工食材计，出成率为净重 ÷
        备料重量。加工留空时沿用该点位的已确认偏好。
      </Note>
      <div className="actions wrap">
        {list.map((r) => (
          <button
            className={r.dish === selected ? 'secondary' : ''}
            key={r.dish}
            onClick={() => {
              set(r)
              select(r.dish)
            }}
          >
            {r.dish}
          </button>
        ))}
        <button
          onClick={() => {
            set({ dish: '', items: [fresh()] })
            select('')
          }}
        >
          <Plus />
          新建菜品
        </button>
      </div>
      <Field label="菜品名称">
        <input
          value={draft.dish}
          disabled={!!selected}
          onChange={(e) => set({ ...draft, dish: e.target.value })}
        />
      </Field>
      {draft.items.map((item, i) => {
        const update = (patch: Partial<typeof item>) =>
          set({ ...draft, items: draft.items.map((v, j) => (j === i ? { ...v, ...patch } : v)) })
        return (
          <div className="recipeLine" key={i}>
            <Field label="原料">
              <Select
                value={item.pid}
                list={weights.map((p) => [p.id, p.name])}
                onChange={(pid) => update({ pid })}
              />
            </Field>
            <Field label="每份净量 (g)">
              <input
                min={1}
                type="number"
                value={item.grams || ''}
                onChange={(e) => update({ grams: +e.target.value })}
              />
            </Field>
            <Field label="出成率 (%)">
              <input
                type="number"
                min={1}
                max={100}
                value={item.yieldPct || ''}
                onChange={(e) => update({ yieldPct: +e.target.value })}
              />
            </Field>
            <Field label="加工要求">
              <input
                value={item.process}
                placeholder="按点位偏好"
                onChange={(e) => update({ process: e.target.value })}
              />
            </Field>
            <button
              title="删除原料"
              className="icon"
              disabled={draft.items.length === 1}
              onClick={() => set({ ...draft, items: draft.items.filter((_, j) => i !== j) })}
            >
              <Trash2 />
            </button>
          </div>
        )
      })}
      {duplicate && <Note warn>已有同名菜品，请切换到现有配方。</Note>}
      {!draft.items.every(validIngredient) && (
        <Note warn>每份净量须大于 0 且不超过 10000 g，出成率在 1% 至 100% 之间。</Note>
      )}
      <div className="flex">
        <button onClick={() => set({ ...draft, items: [...draft.items, fresh()] })}>
          <Plus />
          添加原料
        </button>
        <button
          className="primary"
          disabled={!draft.dish.trim() || duplicate || !draft.items.every(validIngredient)}
          onClick={() => {
            const value = { ...draft, dish: draft.dish.trim() }
            save(
              (d) => {
                d.recipes = selected
                  ? list.map((r) => (r.dish === selected ? value : r))
                  : [...list, value]
              },
              '配方已保存，未录入的菜单已重算',
              value.dish,
            )
            close()
          }}
        >
          保存配方
        </button>
      </div>
    </Modal>
  )
}
const total = (rows: Need[], field: 'net' | 'gross') =>
  round(rows.reduce((n, r) => n + r[field], 0))
export default function Weekly() {
  const { db, save, go, id } = useApp()
  const [cid, point] = useState(kitchens.find((x) => x[0] === id)?.[0] || 'C001')
  const [start, move] = useState(nextMonday)
  const [modal, show] = useState(''),
    [mode, tab] = useState('周汇总')
  const [detail, inspect] = useState<Need>()
  const [dateIndex, choose] = useState(0),
    [draft, set] = useState<Meal[]>([])
  const close = () => {
    show('')
    inspect(undefined)
  }
  const sheet = db.weeks?.find((w) => w.start === start && w.cid === cid)
  const week: WeekPlan = sheet ?? {
    start,
    cid,
    meals: cid === 'C001' && start === nextMonday() ? exampleMeals : [],
  }
  const recipes = db.recipes ?? dishes
  const orders = db.orders
    .filter((o) => fromWeek(o, week))
    .sort((a, b) => a.delivery.localeCompare(b.delivery))
  const locked = orders.length > 0
  const { daily, totals, errors } = calculate(db, week)
  const dates = new Set(daily.map((n) => n.date))
  const ready = !locked && !errors.length && !!daily.length
  const view = mode === '周汇总' ? totals : daily
  const period = start + ' 至 ' + offset(start, 6)
  const store = (d: typeof db, plan: WeekPlan) => {
    d.weeks = [plan, ...(d.weeks || []).filter((w) => weekKey(w) !== weekKey(plan))]
  }
  function update(rows: Meal[]) {
    save((d) => store(d, { ...week, meals: rows }), '菜单已保存', weekKey(week))
  }
  const add = (idx: number) => ({ day: idx, dish: recipes[0].dish, meal: '午餐', servings: 300 })
  const edit = (idx: number) => {
    const rows = week.meals.filter((m) => m.day === idx)
    choose(idx)
    set(rows.length ? rows : [add(idx)])
    show('编辑')
  }
  const changeWeek = (n: number) => {
    const value = offset(start, n)
    if (value >= '2000-01-03' && value <= '2099-12-21') move(value)
  }
  const bad = draft.some(
    (v, i) =>
      !Number.isInteger(v.servings) ||
      v.servings < 1 ||
      v.servings > 100000 ||
      draft.some((r, j) => j < i && r.dish === v.dish && r.meal === v.meal),
  )
  return (
    <div className="dispatch">
      <Title title="食堂周菜单" sub="总仓按点位核算原料，按用餐日期生成配送需求">
        <button onClick={() => show('配方')}>
          <BookOpen />
          菜品配方库
        </button>
        <button disabled={locked} onClick={() => show('导入')}>
          <FileSpreadsheet />
          导入周菜单
        </button>
        <button className="primary" disabled={!ready} onClick={() => show('确认')}>
          按日录入订单 <ArrowRight />
        </button>
      </Title>
      <div className="stack">
        <section className="card pad flex weekTop">
          <div className="actions">
            <strong>食堂点位</strong>
            <Select label="食堂点位" value={cid} list={kitchens} onChange={point} />
            <button className="icon" title="上一周" onClick={() => changeWeek(-7)}>
              <ChevronLeft />
            </button>
            <input
              aria-label="选择周内日期"
              type="date"
              min="2000-01-03"
              max="2099-12-27"
              value={start}
              onChange={(e) => {
                const s = e.target.value
                if (!s || !e.target.validity.valid) return
                move(offset(s, -((new Date(s).getUTCDay() + 6) % 7)))
              }}
            />{' '}
            至 {offset(start, 6)}
            <button className="icon" title="下一周" onClick={() => changeWeek(7)}>
              <ChevronRight />
            </button>
          </div>
          {locked ? (
            <Badge>已按日录入</Badge>
          ) : (
            <button className="link" onClick={() => show('样本')}>
              载入一周样本
            </button>
          )}
        </section>
        {locked ? (
          <section className="card">
            <CardTitle title="已录入的配送订单">
              <button onClick={() => go('processing', orders[0].id)}>净加工测算</button>
            </CardTitle>
            <div className="pad stack">
              <Note>
                {period} 已录入 {orders.length}{' '}
                张订单。以下为录单快照，后续调整配方不改变历史数据。更换周次或食堂可继续录入。
              </Note>
              {orders.map((o) => (
                <div className="flex dReceipt" key={o.id}>
                  <b>{o.delivery}</b>
                  <span>{o.id}</span>
                  <span>{o.rows.length} 项原料</span>
                  <strong>{round(o.rows.reduce((n, r) => n + Number(r.qty), 0))} kg</strong>
                  <button onClick={() => go('fulfillment', o.id)}>
                    查看订单 <ArrowRight />
                  </button>
                </div>
              ))}
              <button
                onClick={() =>
                  exportCsv('菜单备料-' + start, [
                    ['订单', '日期', '原料', '加工', '净重kg', '备料kg', '依据'],
                    ...orders.flatMap((o) =>
                      o.rows.map((r) => [
                        o.id,
                        o.delivery,
                        product(r.pid)!.name,
                        r.process,
                        r.netKg ?? '',
                        r.qty,
                        r.raw,
                      ]),
                    ),
                  ])
                }
              >
                <Download />
                导出备料快照
              </button>
            </div>
          </section>
        ) : (
          <>
            <Stats
              items={[
                ['供餐天数', new Set(week.meals.map((m) => m.day)).size, '天'],
                ['菜品份数', week.meals.reduce((n, m) => n + m.servings, 0), '份'],
                ['原料品种', new Set(daily.map((n) => n.pid)).size, '种'],
                ['预计备料', errors.length ? '—' : total(daily, 'gross'), 'kg'],
              ]}
            />
            {!!errors.length && (
              <Note warn>{errors.join('。')}。请修正后再录入，当前汇总仅包含可计算项。</Note>
            )}
            <div className="grid2 weekGrid">
              <section className="card">
                <CardTitle
                  title={
                    <>
                      <CalendarDays />
                      每周菜谱 <em>{!sheet && week.meals.length ? '示例菜单' : '按日编辑'}</em>
                    </>
                  }
                >
                  <button
                    className="link"
                    disabled={!week.meals.length}
                    onClick={() => show('清空')}
                  >
                    清空本周
                  </button>
                </CardTitle>
                {weekDays.map((name, i) => {
                  const rows = week.meals.filter((m) => m.day === i)
                  return (
                    <div className="mealDay" key={name}>
                      <div>
                        <b>{name}</b>
                        <small>{offset(start, i).slice(5)}</small>
                      </div>
                      <div>
                        {meals.map((s) => {
                          const group = rows.filter((m) => m.meal === s)
                          return group.length ? (
                            <div className="mealGroup" key={s}>
                              <span>{s}</span>
                              {group.map((m, j) => (
                                <span className="mealDish" key={j}>
                                  {m.dish} <b>{m.servings}</b>
                                </span>
                              ))}
                            </div>
                          ) : null
                        })}
                        {!rows.length && <small>未安排</small>}
                      </div>
                      <button className="link" aria-label={'编辑' + name} onClick={() => edit(i)}>
                        {rows.length ? '编辑' : '+ 添加'}
                      </button>
                    </div>
                  )
                })}
              </section>
              <section className="card">
                <CardTitle
                  title={
                    <>
                      <Leaf />
                      原料需求
                    </>
                  }
                >
                  <Tabs items={['周汇总', '按日明细']} value={mode} set={tab} />
                </CardTitle>
                <div className="table needTable">
                  <table aria-label="原料需求">
                    <thead>
                      <tr>
                        {['原料', '加工', '净重 (kg)', '备料 (kg)', '明细'].map((h) => (
                          <th key={h}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {view.map((n, i) => (
                        <tr key={i}>
                          <td>
                            {product(n.pid)!.name}
                            {mode === '按日明细' && <small>{n.date}</small>}
                          </td>
                          <td>
                            {n.process || '—'}
                            {n.memory && <small>含点位记忆</small>}
                          </td>
                          <td>{n.net}</td>
                          <td>
                            <strong className="accent">{n.gross}</strong>
                          </td>
                          <td>
                            <button className="link" onClick={() => inspect(n)}>
                              依据
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {!view.length && <Empty text="添加菜品后自动计算用量" />}
                </div>
                <div className="dFooter">
                  <span>
                    净重合计 <b>{total(daily, 'net')} kg</b>
                  </span>
                  <button
                    disabled={!ready}
                    onClick={() =>
                      exportCsv(customerName(cid) + '-' + start + '-' + mode, [
                        ['日期', '编码', '原料', '加工', '净重kg', '备料kg', '计算依据'],
                        ...view.map((n) => [
                          mode === '周汇总' ? period : n.date,
                          n.pid,
                          product(n.pid)!.name,
                          n.process,
                          n.net,
                          n.gross,
                          n.evidence.join('；'),
                        ]),
                      ])
                    }
                  >
                    <Download />
                    导出{mode}
                  </button>
                </div>
                <div className="pad">
                  <Note>
                    菜名后数字为份数。净重 = 每份净量 × 份数，备料量 = 净重 ÷
                    出成率。按日、原料和加工要求合并后向上取整至克。暂按用餐日配送。
                  </Note>
                </div>
              </section>
            </div>
          </>
        )}
      </div>
      {modal === '配方' && <RecipeBook close={close} />}
      {modal === '导入' && (
        <ImportSheet
          title="导入周菜单"
          columns={['星期', '餐次', '菜品', '份数']}
          sample={exampleMeals.map((m) => [weekDays[m.day], m.meal, m.dish, String(m.servings)])}
          close={close}
          apply={(rows) => {
            const next = rows.map(([day, meal, dish, qty], i) => {
              if (
                !weekDays.includes(day) ||
                !meals.includes(meal) ||
                !dish ||
                !Number.isInteger(+qty) ||
                +qty <= 0 ||
                +qty > 100000
              )
                throw Error('第 ' + (i + 1) + ' 行无效，请检查星期、餐次、菜品及份数')
              return { day: weekDays.indexOf(day), meal, dish, servings: +qty }
            })
            update(next)
          }}
        >
          <p>
            将替换所选周的菜单草稿。用周一至周日，餐次为早餐、午餐或晚餐。陌生菜名可稍后补配方。
          </p>
        </ImportSheet>
      )}
      {modal === '编辑' && (
        <Modal
          title={weekDays[dateIndex] + '　' + offset(start, dateIndex)}
          close={close}
          width={680}
        >
          {draft.map((m, i) => {
            const patch = (v: Partial<Meal>) =>
              set(draft.map((x, j) => (j === i ? { ...m, ...v } : x)))
            return (
              <div className="mealEdit" key={i}>
                <Field label="餐次">
                  <Select list={meals} value={m.meal} onChange={(meal) => patch({ meal })} />
                </Field>
                <Field label="菜品">
                  <Select
                    list={[...new Set([m.dish, ...recipes.map((r) => r.dish)])]}
                    value={m.dish}
                    onChange={(dish) => patch({ dish })}
                  />
                </Field>
                <Field label="供应份数">
                  <input
                    type="number"
                    value={m.servings || ''}
                    onChange={(e) => patch({ servings: +e.target.value })}
                  />
                </Field>
                <button
                  title="删除菜品"
                  className="icon"
                  onClick={() => set(draft.filter((_, j) => i !== j))}
                >
                  <Trash2 />
                </button>
              </div>
            )
          })}
          {bad && <Note warn>请检查份数（1 至 100000 的整数），同餐次相同菜品请合并。</Note>}
          <div className="flex">
            <button onClick={() => set([...draft, add(dateIndex)])}>
              <Plus />
              增加菜品
            </button>
            <button
              disabled={bad}
              className="primary"
              onClick={() => {
                update(
                  [...week.meals.filter((m) => m.day !== dateIndex), ...draft].sort(
                    (a, b) => a.day - b.day,
                  ),
                )
                close()
              }}
            >
              保存当天菜单
            </button>
          </div>
        </Modal>
      )}
      {detail && (
        <Modal title={product(detail.pid)!.name + ' · 用量依据'} close={close}>
          <Note>单项以份数乘净克重，再除以出成率计算备料克重。同一原料按加工要求分开。</Note>
          {detail.evidence.map((s, i) => (
            <p key={i}>{s}</p>
          ))}
          <strong>
            净重 {detail.net} kg　需备 {detail.gross} kg
          </strong>
        </Modal>
      )}
      {['清空', '样本'].includes(modal) && (
        <Modal title="替换本周菜单" close={close}>
          <p>
            {customerName(cid)}　{period} 的草稿将被{modal === '清空' ? '清空' : '覆盖为示例菜单'}。
          </p>
          <button
            className="primary"
            onClick={() => {
              update(modal === '清空' ? [] : exampleMeals)
              close()
            }}
          >
            确认替换
          </button>
        </Modal>
      )}
      {modal === '确认' && (
        <Modal title="确认按日录入" close={close}>
          <Note>
            {customerName(cid)}　将生成 {dates.size}{' '}
            张订单，按备料量录入，保留净重用于加工测算。此周录入后不能重复生成。
          </Note>
          {Array.from(dates).map((s) => (
            <div className="flex" key={s}>
              <b>{s}</b>
              <span>
                {total(
                  daily.filter((r) => r.date === s),
                  'gross',
                )}{' '}
                kg
              </span>
            </div>
          ))}
          <button
            disabled={!ready}
            className="primary"
            onClick={() => {
              save(
                (d) => {
                  store(d, week)
                  submitWeek(d, week, daily)
                },
                '按日订单已生成，未分配人员',
                weekKey(week),
              )
              close()
            }}
          >
            确认生成 {dates.size} 张订单
          </button>
        </Modal>
      )}
    </div>
  )
}
