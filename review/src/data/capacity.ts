import { product, customerName, needsWork, type Order } from './model'
import { round } from './dispatch'

export type DemandItem = { label: string; jin: number; origin: string }
export type Team = { label: string; count: number; rate: number }
export type WorkPlan = { demand: DemandItem; hours: number; teams: Team[]; saved?: string }
export const groupNames = ['主要大量商品', '央厨学校的大量商品', '实验学校需求']
type Cell = [string, number][]
function sample(date: string, expression: string, ...cells: (Cell | string)[]) {
  return {
    date,
    expression,
    cells: cells.map((c, i) =>
      typeof c === 'string'
        ? c
        : c.map(([label, jin]) => ({ label, jin, origin: date + ' · ' + groupNames[i] })),
    ),
  }
}
export const capacitySamples = [
  sample(
    '12月7日',
    '1225+1350',
    [
      ['扇子骨', 400],
      ['大排', 300],
    ],
    [
      ['小排', 730],
      ['腿精肉块', 300],
      ['精肉片', 320],
    ],
    '—',
  ),
  sample(
    '12月8日',
    '1266−120+330',
    [
      ['大排', 650],
      ['五花肉', 145],
      ['小排', 200],
    ],
    [['精肉丝', 330]],
    [
      ['去皮腿肉切块', 80],
      ['去皮五花肉切块', 40],
    ],
  ),
  sample(
    '12月9日',
    '1141−522+340',
    [
      ['五花肉', 340],
      ['大排', 220],
      ['前夹', 340],
    ],
    [['肉丁', 340]],
    [
      ['带皮前夹肉块', 207],
      ['五花肉块', 315],
    ],
  ),
  sample(
    '12月10日',
    '1101−390',
    [
      ['五花肉', 280],
      ['仔排', 180],
      ['小排', 152],
    ],
    '未出',
    [
      ['五花大肉块', 270],
      ['去皮后腿肉块', 120],
    ],
  ),
  sample(
    '12月11日',
    '704',
    [
      ['精肉片', 200],
      ['五花肉', 134],
    ],
    '未出',
    '—',
  ),
]
export const exampleDemand = (capacitySamples[1].cells[1] as DemandItem[])[0]
export function fromOrder(o: Order): DemandItem[] {
  return o.rows
    .filter((r) => needsWork(r.process) && r.unit === 'kg')
    .map((r) => ({
      label: product(r.pid)!.name + ' · ' + r.process,
      jin: round(2 * (r.netKg ?? +r.qty)),
      origin:
        o.delivery +
        ' · ' +
        customerName(o.cid) +
        ' · ' +
        o.id +
        ' · ' +
        (r.netKg !== undefined ? '配方净重' : '订单重量'),
    }))
}
export function calculateWork({ demand, hours, teams }: WorkPlan) {
  const valid =
    demand.label.trim() &&
    demand.jin >= 0.001 &&
    demand.jin <= 1e7 &&
    hours >= 0.01 &&
    hours <= 24 &&
    teams.length > 0 &&
    teams.every(
      (g) =>
        g.label.trim() &&
        Number.isInteger(g.count) &&
        g.count >= 0 &&
        g.count <= 10000 &&
        g.rate >= 0.01 &&
        g.rate <= 1e5,
    )
  if (!valid) return
  const qty = demand.jin
  const hourly = teams.map((g) => g.count * g.rate)
  const rate = hourly.reduce((a, b) => a + b, 0)
  const capacity = round(rate * hours)
  const gap = round(qty - capacity)
  const people = teams.reduce((sum, g) => sum + g.count, 0)
  const extra = Math.ceil(Math.max(gap, 0) / (teams[0].rate * hours) - 1e-10)
  const single = Math.ceil(qty / (hours * teams[0].rate) - 1e-10)
  let cumulative = 0,
    previous = 0
  const shares = hourly.map((v) => {
    cumulative += v
    const current = rate ? Math.round(qty * 1000 * (cumulative / rate)) : 0
    const amount = (current - previous) / 1000
    previous = current
    return { amount, ratio: rate ? v / rate : 0 }
  })
  return {
    capacity,
    gap,
    people,
    extra,
    single,
    shares,
    rate: round(rate),
    minutes: rate ? Math.ceil((qty / rate) * 60 - 1e-8) : null,
  }
}
