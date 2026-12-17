import { type DB, product, type Order } from './model'
import { preference, processingHint } from './orders'
import { addOrder, makeRow, offset, round } from './dispatch'
export type Ingredient = { pid: string; grams: number; yieldPct: number; process: string }
export type Recipe = { dish: string; items: Ingredient[] }
export type Meal = { day: number; meal: string; dish: string; servings: number }
export type WeekPlan = { cid: string; start: string; meals: Meal[] }
const item = (pid: string, grams: number, yieldPct: number, process = ''): Ingredient => ({
  pid,
  grams,
  yieldPct,
  process,
})
export const dishes: Recipe[] = [
  { dish: '土豆肉丝', items: [item('P002', 90, 90, '切丝'), item('P001', 60, 96, '切细丝')] },
  { dish: '番茄鸡丁', items: [item('P007', 80, 95, '切块'), item('P008', 75, 95, '切丁')] },
  { dish: '清炒小青菜', items: [item('P010', 130, 88, '切段')] },
  { dish: '土豆烧鸡', items: [item('P002', 110, 90, '切块'), item('P008', 85, 95, '切块')] },
  { dish: '番茄肉片', items: [item('P007', 95, 95, '切片'), item('P006', 60, 96, '切片')] },
  { dish: '清炒土豆丝', items: [item('P002', 120, 90, '去皮 切丝')] },
]
export const weekDays = ['周一', '周二', '周三', '周四', '周五', '周六', '周日']
export const meals = ['早餐', '午餐', '晚餐']
export const exampleMeals: Meal[] = [0, 1, 3, 4, 0].flatMap((i, d) =>
  [i, d === 1 || d === 3 ? 5 : 2].map((j) => ({
    day: d,
    meal: '午餐',
    dish: dishes[j].dish,
    servings: [300, 320, 310, 300, 280][d],
  })),
)
export function nextMonday() {
  const date = new Date()
  date.setDate(date.getDate() + ((8 - date.getDay()) % 7 || 7))
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-')
}
export function validIngredient(i: Ingredient) {
  return (
    product(i.pid)?.unit === 'kg' &&
    i.grams > 0 &&
    i.grams <= 10000 &&
    i.yieldPct >= 1 &&
    i.yieldPct <= 100
  )
}
export type Need = {
  date: string
  pid: string
  net: number
  gross: number
  process: string
  memory: boolean
  evidence: string[]
}
export function calculate(db: DB, week: WeekPlan) {
  const recipes = db.recipes ?? dishes
  const amounts = new Map<string, Need>()
  const errors: string[] = []
  week.meals.forEach((m, i) => {
    const recipe = recipes.find((r) => r.dish === m.dish)
    const fail = (reason: string) => errors.push('第 ' + (i + 1) + ' 行 ' + m.dish + ' · ' + reason)
    if (!recipe) return fail('请先添加同名配方')
    if (!Number.isInteger(m.servings) || m.servings < 1 || m.servings > 100000)
      return fail('份数应为 1 至 100000 的整数')
    if (
      week.meals.some((b, j) => j < i && b.day === m.day && b.meal === m.meal && b.dish === m.dish)
    )
      return fail('同餐菜品重复，请合并份数')
    const date = offset(week.start, m.day)
    for (const item of recipe.items) {
      const { pid, grams, yieldPct } = item
      const hint = processingHint(item.process, preference(db, week.cid, pid)?.process, true)
      const key = JSON.stringify([date, pid, hint.value])
      const cell: Need = amounts.get(key) ?? {
        pid,
        process: hint.value,
        net: 0,
        gross: 0,
        date,
        memory: false,
        evidence: [],
      }
      cell.net += (grams * m.servings) / 1000
      cell.gross += (grams * m.servings) / 1000 / (yieldPct / 100)
      cell.memory ||= hint.used
      cell.evidence.push(
        m.meal + ' ' + m.dish + ' ' + m.servings + ' 份 × ' + grams + ' g ÷ ' + yieldPct + '%',
      )
      amounts.set(key, cell)
    }
  })
  const daily = [...amounts.values()]
    .map((n) => ({
      ...n,
      net: round(n.net),
      gross: Math.ceil(n.gross * 1000 - 1e-8) / 1000,
    }))
    .sort((a, b) => a.date.localeCompare(b.date))
  const totals = new Map<string, Need>()
  for (const r of daily) {
    const k = JSON.stringify([r.pid, r.process])
    const v = totals.get(k)
    if (v) {
      v.net = round(v.net + r.net)
      v.gross = round(v.gross + r.gross)
      v.memory ||= r.memory
      v.evidence.push(...r.evidence.map((e) => r.date + ' ' + e))
    } else totals.set(k, { ...r, evidence: r.evidence.map((e) => r.date + ' ' + e) })
  }
  return { daily, totals: [...totals.values()], errors }
}
export const weekKey = (w: WeekPlan) => 'menu/' + w.cid + '/' + w.start + '/'
export const fromWeek = (o: Order, w: WeekPlan) => o.originKey?.startsWith(weekKey(w))
export function submitWeek(db: DB, week: WeekPlan, needs: Need[]) {
  if (db.orders.some((o) => fromWeek(o, week))) return
  for (const date of new Set(needs.map((r) => r.date))) {
    const rows = needs
      .filter((r) => r.date === date)
      .map((n) => ({
        ...makeRow(n.pid, n.gross, n.process, '食堂配方', n.evidence.join('；')),
        netKg: n.net,
      }))
    addOrder(db, {
      cid: week.cid,
      delivery: date,
      channel: '食堂周菜单',
      originKey: weekKey(week) + date,
      rows,
      raw: date + ' 原料备货\n' + rows.map((r) => product(r.pid)!.name + ' ' + r.raw).join('\n'),
    })
  }
}
