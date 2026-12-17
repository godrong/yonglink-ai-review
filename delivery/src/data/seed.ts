import {
  code,
  day,
  channels,
  products,
  sample,
  classify,
  suggestedGrade,
  roles,
  type DB,
  type Order,
  type Batch,
  type Task,
  type Row,
} from './model'
export const paper = (name: string, date = day()) => ({ name: name + '.pdf', at: date })
// Explicit source references from the simulated historical ledger, keyed by TS-H number.
// No product-based attribution for imported or newly entered complaints.
const exampleSources: Record<string, number[]> = {
  S001: [100, 96, 95, 94, 90, 88, 87, 85, 82, 79, 77, 76, 74, 73, 70],
  S002: [99, 93, 86, 83, 78, 72, 69],
  S003: [98, 91, 84, 71],
}
export function upgradeComplaintData(db: DB) {
  if (db.riskReports) return db
  for (const c of db.cases) {
    if (c.level === '待确认') c.level = suggestedGrade(c.pid, c.cat)
    if (c.bid || c.sid || c.confirmed || c.result || c.responsibility !== '待调查') continue
    const match = Object.entries(exampleSources).find(([, ids]) =>
      ids.some((n) => code('TS-H-', n) === c.id),
    )
    if (match) c.sid = match[0]
  }
  db.riskReports = []
  return db
}
export function seed(): DB {
  const db: DB = {
    orders: [],
    prefs: [],
    tasks: [],
    batches: [],
    cases: [],
    logs: [],
    role: roles[0],
    sid: 'S002',
  }
  const counts = [12, 18, 13, 20, 16, 24, 18, 12, 19, 16, 25, 19, 28, 24]
  const waiting = [1, 2, 1, 3, 1, 4, 2, 0, 1, 0, 2, 1, 1, 3]
  let n = 0,
    q = 0
  for (let i = 13; i >= 0; i--) {
    const date = day(i - 13)
    for (let j = 0; j < counts[i]; j++) {
      n++
      const draft = j < waiting[i]
      const status: Order['status'] = draft
        ? '待确认'
        : i >= 7 && j <= waiting[i] + (i === 13 ? 7 : 3)
          ? '履约中'
          : i >= 10 && j <= waiting[i] + 8
            ? '配送中'
            : '已完成'
      const p = products[n === 6 ? 4 : [4, 3, 2, 1, 0, 6, 8, 9][n % 8]]
      const cid = code('C', (n % 6) + 1)
      const id = code('SO-' + date.slice(5).replace('-', '') + '-', counts[i] - j)
      const raw = p.name + ((n % 9) + 2) + p.unit
      const row: Row = {
        id: '1',
        pid: p.id,
        raw,
        spec: p.spec,
        process: '',
        qty: String((n % 9) + 2),
        unit: p.unit,
        source: '原文明示',
      }
      db.orders.push({
        id,
        cid: n === 1 ? 'C001' : cid,
        date,
        delivery: day(i - 12),
        channel: n === 1 ? '微信' : channels[n % 4],
        raw: n === 1 ? sample : raw,
        rows: draft ? [] : [row],
        status,
      })
      if (draft) continue
      const buy = p.stock === 0
      const t: Task = {
        id: buy ? code('PO-H-', n) : id + '-1',
        rid: '1',
        oid: id,
        pid: p.id,
        sid: buy ? p.sid : '',
        qty: +row.qty,
        unit: p.unit,
        type: buy ? '采购' : '备货',
        status: status === '履约中' ? (buy ? '待品控' : '待备货') : '已完成',
      }
      db.tasks.push(t)
      if (!buy) continue
      const state =
        status !== '履约中'
          ? '人工通过'
          : ['待审核', '待补件', '待复核', '待审核', '待审核'][q++ % 5]
      const no = code('YL-' + date.replaceAll('-', '') + '-', n)
      const pass = state === '人工通过'
      const b: Batch = {
        missingX: p.id === 'P005' && !pass,
        id: code('B-' + p.id.slice(-2) + '-', n),
        po: t.id,
        sid: p.sid,
        pid: p.id,
        qty: t.qty,
        date,
        production: day(i - 15),
        slip: paper('发货单_' + t.id, date),
        report: paper('检测报告_' + no, date),
        no,
        status: state,
        reason: state === '待补件' ? '请补交同批次的完整检测附件' : '',
        ...(pass ? { reviewer: '品控人员', reviewed: date + ' 15:20' } : {}),
      }
      db.batches.push(b)
    }
  }
  db.batches.sort(
    (a, b) =>
      Number(b.status === '待审核' && b.pid === 'P005') -
      Number(a.status === '待审核' && a.pid === 'P005'),
  )
  for (const [i, cid] of ['C001', 'C002'].entries()) {
    const o = db.orders.find((o) => o.cid === cid && o.date === day(-1) && o.status === '已完成')!
    const p = products[i ? 5 : 0]
    const process = i ? '切粗丝' : '切细丝'
    db.prefs.push({
      cid,
      pid: p.id,
      spec: p.spec,
      process,
      alias: '肉丝',
      source: o.id,
      time: o.date + ' 08:30',
      ok: true,
    })
    o.rows.push({
      id: '2',
      raw: '肉丝10斤',
      pid: p.id,
      spec: p.spec,
      process,
      qty: '5',
      unit: 'kg',
      source: '人工确认',
      alias: '肉丝',
    })
    o.raw += '，肉丝10斤，' + p.spec + process
    db.tasks.push({
      id: o.id + '-2',
      rid: '2',
      oid: o.id,
      pid: p.id,
      type: '加工',
      qty: 5,
      unit: 'kg',
      sid: '',
      status: '已完成',
    })
  }
  const risk = [
    '苹果部分果肉腐烂',
    '包装中发现异物',
    '配送数量少了两份',
    '肉品加工规格错误',
    '配送延迟半小时',
    '果皮有霉斑',
  ]
  ;[
    3, 4, 2, 0, 3, 8, 3, 4, 1, 2, 3, 0, 3, 8, 4, 3, 2, 4, 3, 1, 0, 3, 4, 8, 3, 0, 3, 3, 4, 2, 3, 4,
  ].forEach((idx, i) => {
    const pid = products[idx].id
    const reason =
      risk[
        idx === 3
          ? i % 3
            ? 5
            : 0
          : idx === 4
            ? i % 2
              ? 1
              : 2
            : idx === 0
              ? 3
              : idx === 8
                ? 5
                : i % 2
                  ? 2
                  : 4
      ]
    db.cases.push({
      id: code('TS-H-', 100 - i),
      pid,
      reason,
      date: day(-[3, 8, 10, 14, 17, 19, 21, 25, 28, 31, 32].findIndex((v) => i < v)),
      ...classify(pid, reason),
      oid: '',
      bid: '',
      responsibility: '待调查',
      result: '',
    })
  })
  return upgradeComplaintData(db)
}
