import {
  supplierName,
  type Complaint,
  type DB,
  type Grade,
  type RiskReport,
  type RiskRules,
} from './model'

export const grades: Grade[] = ['A', 'B', 'C']
export const defaultRules: RiskRules = { A: 5, B: 3, C: 1, threshold: 9 }

export function currentGrade(c: Complaint): Grade | undefined {
  const level = c.confirmed || c.level
  return grades.find((g) => g === level)
}

export function supplierFor(c: Complaint, db: DB) {
  // A batch is authoritative. Never infer a supplier from the product catalog.
  const sid = c.bid ? db.batches.find((b) => b.id === c.bid && b.pid === c.pid)?.sid : c.sid
  return sid && supplierName(sid) ? sid : ''
}

export function eligible(c: Complaint) {
  return c.responsibility === '待调查' || c.responsibility === '已核实 · 供应商'
}

export function points(counts: Record<Grade, number>, rules: RiskRules) {
  return grades.map((g) => counts[g] + ' × ' + rules[g]).join(' + ')
}

export function supplierRisks(db: DB, cases: Complaint[], from: string, to: string) {
  const rules = db.riskRules ?? defaultRules
  const grouped = new Map<string, Complaint[]>()
  for (const c of cases) {
    const sid = supplierFor(c, db)
    if (!sid || !eligible(c)) continue
    if (!grouped.has(sid)) grouped.set(sid, [])
    grouped.get(sid)!.push(c)
  }
  return Array.from(grouped, ([sid, records]) => {
    const counts = { A: 0, B: 0, C: 0 }
    const items: RiskReport['items'] = []
    for (const c of records) {
      const grade = currentGrade(c)
      if (!grade) continue
      counts[grade]++
      items.push({ id: c.id, grade })
    }
    items.sort((a, b) => a.id.localeCompare(b.id))
    const score = grades.reduce((sum, g) => sum + counts[g] * rules[g], 0)
    const exceeded = score > rules.threshold
    const prior = db.riskReports?.find(
      (r) =>
        r.sid === sid &&
        r.from === from &&
        r.to === to &&
        r.score === score &&
        r.rules.threshold === rules.threshold &&
        grades.every((g) => rules[g] === r.rules[g]) &&
        r.items.length === items.length &&
        r.items.every((item, i) => item.id === items[i].id && item.grade === items[i].grade),
    )
    return { sid, records, counts, items, score, exceeded, prior, rules, from, to }
  }).sort(
    (a, b) =>
      b.score - a.score || b.records.length - a.records.length || a.sid.localeCompare(b.sid),
  )
}
export type SupplierRisk = ReturnType<typeof supplierRisks>[number]
