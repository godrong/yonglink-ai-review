import { products, product, code, type Row, type DB, type Order, day } from './model'
export const blank = (): Row => ({
  id: crypto.randomUUID(),
  pid: '',
  raw: '',
  qty: '',
  spec: '',
  process: '',
  unit: '',
  source: '人工录入',
})
export function preference(db: DB, cid: string, pid: string) {
  return db.prefs.find((p) => p.ok && p.cid === cid && p.pid === pid)
}
// Peeling and cutting are independent requirements. Explicit instructions win.
export function processingHint(text: string, history = '', instructionOnly = false) {
  const skin = (s: string) =>
    /不(?:要)?去皮|非去皮|不用去皮|无需去皮|不削皮|带皮|留皮|保留皮/.test(s)
      ? '不去皮'
      : /去皮|削皮/.test(s)
        ? '去皮'
        : ''
  const cut = (s: string) =>
    s.match(/切?[细粗]丝|切丝|切片|切丁|切块|去内脏|切段|切条|切末/)?.[0] || ''
  if (/无需加工|不要加工|不加工/.test(text)) return { value: '无需加工', used: false }
  // Structured source columns can carry additional dimensions or instructions.
  if (
    instructionOnly &&
    text.replace(
      /切?[细粗]丝|切丝|切片|切丁|切块|去内脏|切段|切条|切末|不去皮|非去皮|带皮|去皮|\s/g,
      '',
    ).length
  ) {
    return { value: text.trim(), used: false }
  }
  const explicit = skin(text),
    shape = cut(text)
  const noCut = /不(?:要)?切|不用切|无需切|整块/.test(text)
  if (!explicit && !shape && !noCut) {
    if (instructionOnly && text.trim()) return { value: text.trim(), used: false }
    return { value: history, used: !!history }
  }
  const a = explicit || skin(history),
    b = noCut ? '' : shape || cut(history)
  return {
    value: [a, b].filter(Boolean).join(' ') || '无需加工',
    used: !!((!explicit && a) || (!shape && b)),
  }
}
export function parseText(text: string, cid: string, db: DB) {
  const rows: Row[] = []
  const phrases = text
    .split(/[，,；;。\n]/)
    .map((s) => s.trim())
    .filter(Boolean)
  const lines: string[] = []
  for (const s of phrases) {
    if (
      lines.length &&
      /^(这次|改成|改为|要求|偏瘦|偏肥|纯瘦|切|去皮|去筋|无需加工|非去皮|不|带皮|削皮|留皮|保留皮)/.test(
        s,
      ) &&
      !products.some((p) => p.aliases.some((a) => s.includes(a)))
    ) {
      lines[lines.length - 1] += '，' + s
    } else lines.push(s)
  }
  for (const raw of lines) {
    if (/^(和上次一样|明天早上送)$/.test(raw)) continue
    const matches = products.filter((p) => p.aliases.some((a) => raw.includes(a)))
    const exact = matches.filter(
      (p) => raw.includes(p.name) || p.aliases.some((a) => a !== '肉丝' && raw.includes(a)),
    )
    const found = exact.length ? exact : matches
    const alias =
      found
        .flatMap((p) => p.aliases)
        .filter((a) => raw.includes(a))
        .sort((a, b) => b.length - a.length)[0] || ''
    // A packaging expression such as 10kg/箱 describes a spec, not the quantity ordered.
    const amounts = Array.from(
      raw.matchAll(/([+-]?(?:\d+\.?\d*|\.\d+))\s*(斤|kg|公斤|千克|条|箱|袋|件|个)(?!\s*\/)/gi),
    )
    const match = amounts.length === 1 ? amounts[0] : undefined
    const aliasPref = db.prefs.find(
      (r) => r.ok && r.cid === cid && r.alias === alias && found.some((p) => p.id === r.pid),
    )
    const pid = found.length === 1 ? found[0].id : exact.length ? '' : aliasPref?.pid || ''
    const pref = pid ? preference(db, cid, pid) : undefined
    const spec = raw.match(
      /偏瘦|去筋|肥瘦相间|偏肥|纯瘦|散装|\d+(?:\.\d+)?(?:kg|g|公斤)\/[条箱袋]/i,
    )?.[0]
    const process = processingHint(raw, pref?.process)
    rows.push({
      ...blank(),
      raw,
      pid,
      alias,
      spec: spec || pref?.spec || (pid === 'P002' ? '散装' : ''),
      process: process.value,
      qty: match ? String(Number(match[1]) * (match[2] === '斤' ? 0.5 : 1)) : '',
      unit: match ? (/^(斤|公斤|千克|kg)$/i.test(match[2]) ? 'kg' : match[2]) : '',
      source: !pid
        ? '待人工确认'
        : pref && (!spec || process.used || found.length > 1)
          ? '历史建议'
          : '原文明示',
    })
  }
  return rows
}
export const issue = (r: Row) =>
  !product(r.pid)
    ? '选择商品'
    : !Number.isFinite(+r.qty) || +r.qty <= 0
      ? '补充数量'
      : !r.unit
        ? '选择单位'
        : !r.spec.trim()
          ? '确认规格'
          : r.raw.includes('肉丝') && !r.process.trim()
            ? '确认加工'
            : ''
export function confirmOrder(db: DB, order: Order, draft: string) {
  if (draft) db.orders = db.orders.filter((o) => o.id !== draft)
  db.orders.unshift(order)
  for (const r of order.rows) {
    const alias = r.alias || product(r.pid)!.name
    if (
      !db.prefs.some(
        (p) =>
          p.cid === order.cid &&
          p.pid === r.pid &&
          p.alias === alias &&
          p.spec === r.spec &&
          p.process === r.process,
      )
    )
      db.prefs.unshift({
        cid: order.cid,
        pid: r.pid,
        alias,
        spec: r.spec,
        process: r.process,
        source: order.id,
        time: day(),
        ok: false,
      })
  }
}
export function nextId(db: DB) {
  return code('SO-DEMO-', 1 + db.orders.filter((o) => o.id.startsWith('SO-DEMO-')).length)
}
