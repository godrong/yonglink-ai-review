// 手机和电脑共用的送货单数据和图片，只存在这台电脑 server/.data/
import { randomBytes } from 'node:crypto'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { chase, owed, smsText } from '../src/data/chase.ts'
import { supplierName } from '../src/data/model.ts'
import { blocked, categories, forSupplier, kinds, sameSlip, submit } from '../src/data/receiving.ts'
import { Fail, date, text } from './common.mjs'

let file = '',
  files = ''
// 每条记录带一个版本号，谁基于旧版本改就以先到的为准
let state = { epoch: '', v: 0, notes: {}, drafts: {}, archive: {} }
export function load(dir) {
  file = join(dir, 'shared.json')
  files = join(dir, 'files')
  mkdirSync(files, { recursive: true, mode: 0o700 })
  try {
    state = { archive: {}, ...JSON.parse(readFileSync(file, 'utf8')) }
  } catch {}
}
function keep() {
  writeFileSync(file + '.new', JSON.stringify(state), { mode: 0o600 })
  renameSync(file + '.new', file)
}
const put = (box, id, data) => {
  const cur = state[box][id]
  if (cur && JSON.stringify(cur.data) === JSON.stringify(data)) return
  state[box][id] = { v: ++state.v, data }
}
const notes = () =>
  Object.values(state.notes)
    .map((x) => x.data)
    .filter(Boolean)
const who = (sid) => ({
  name: supplierName(sid),
  facts: Object.values(state.archive)
    .map((x) => x.data)
    .filter(Boolean),
})
const mine = (sid) => ({
  notes: (id, data) => data?.sid === sid,
  drafts: (id) => id === 'new-' + sid || state.notes[id]?.data?.sid === sid,
})
const list = (v) => {
  if (!Array.isArray(v) || v.length > 2000) throw new Fail(400, '数据不对')
  return v
}

// 交来自己改过的，取走别人改过的。sid 有值时是供应商的手机，只能碰自己的草稿
export function sync(body, sid) {
  const known = !!state.epoch && body.epoch === state.epoch
  const taken = []
  const duplicates = []
  if (known) {
    const before = state.v
    for (const box of sid ? ['drafts'] : ['notes', 'drafts', 'archive'])
      for (const { id, base, data } of list(body[box] || [])) {
        if (typeof id !== 'string' || id.length > 160 || id in {}) throw new Fail(400, '数据不对')
        const cur = state[box][id]
        if ((cur?.v || 0) !== (base || 0)) continue
        if (sid && !mine(sid).drafts(id)) continue
        if (box === 'notes' && data) {
          if (data.id !== id || !data.no?.trim() || (cur?.data && !sameSlip(data, cur.data)))
            throw new Fail(409, '工单与送货单不匹配')
          if (!cur?.data) {
            const existing = notes().find((n) => sameSlip(n, data))
            if (existing) {
              duplicates.push({ id, existing: existing.id })
              continue
            }
          }
        }
        put(box, id, sid && data ? tidy(data, sid, state.notes[id]?.data) : data)
        taken.push({ box, id, v: state[box][id].v })
      }
    if (state.v !== before) keep()
  }
  const since = known ? Number(body.since) || 0 : 0
  const pick = (box) =>
    Object.entries(state[box]).flatMap(([id, x]) => {
      if (x.v <= since || (sid && !mine(sid)[box](id, x.data))) return []
      return [{ id, v: x.v, data: sid && x.data ? forSupplier(x.data) : x.data }]
    })
  return {
    epoch: state.epoch,
    v: state.v,
    full: !known,
    taken,
    notes: pick('notes'),
    duplicates,
    drafts: pick('drafts'),
    ...(sid ? {} : { archive: pick('archive') }),
  }
}
// 第一次用，或点了重置：用这份数据重新开始，别的窗口会跟着换掉
export function reset({ notes: all, drafts, archive = [], first }) {
  if (first && state.epoch) return { epoch: state.epoch }
  state = { epoch: randomBytes(8).toString('hex'), v: 0, notes: {}, drafts: {}, archive: {} }
  for (const { id, data } of list(all)) put('notes', id, data)
  for (const { id, data } of list(drafts)) put('drafts', id, data)
  for (const { id, data } of list(archive)) put('archive', id, data)
  if (!first) for (const f of readdirSync(files)) rmSync(join(files, f))
  keep()
  return { epoch: state.epoch }
}

// 识别时从照片上看到的情况，按照片编号记着
export function remember(file, seen) {
  state.seen = { ...state.seen, [file]: seen }
  keep()
}
const seenOf = (p) => {
  const key = p.file?.key || ''
  if (!key.startsWith('/samples/')) return state.seen?.[key]
  const s = p.seen // 自带的演示样本没有照片编号
  return s && { clear: !!s.clear, stamp: !!s.stamp, verdict: text(s.verdict, 4) }
}
// ---------- 供应商从手机交来的内容，只收认识的字段 ----------
const fileKey = /^(\/samples\/[\w-]+\.png|[0-9a-f-]{32,36})$/
const doc = (f) =>
  f && fileKey.test(f.key)
    ? { name: text(f.name, 80) || '照片.jpg', key: f.key, at: text(f.at, 20) }
    : undefined
function tidy(raw, sid, old) {
  const lines = (Array.isArray(raw.lines) ? raw.lines : []).slice(0, 60).map((l, i) => ({
    id: text(l?.id, 6).replace(/\D/g, '') || String(i + 1),
    ...(fileKey.test(l?.pageKey) && typeof l.pageKey === 'string' ? { pageKey: l.pageKey } : {}),
    cat: categories.includes(l?.cat) ? l.cat : '',
    name: text(l?.name),
    spec: text(l?.spec),
    qty: text(l?.qty, 12),
    unit: text(l?.unit, 8),
    made: date(l?.made),
    ...(typeof l?.prepacked === 'boolean' ? { prepacked: l.prepacked } : {}),
    ...(l?.separateBatch === true ? { separateBatch: true } : {}),
    proofs: (Array.isArray(l?.proofs) ? l.proofs : [])
      .filter(
        (p, n, all) => kinds.includes(p?.kind) && all.findIndex((x) => x?.kind === p.kind) === n,
      )
      .map((p) => ({
        kind: p.kind,
        no: text(p.no),
        name: text(p.name),
        date: date(p.date),
        maker: text(p.maker),
        items: text(p.items, 300),
        results: (Array.isArray(p.results) ? p.results : [])
          .slice(0, 80)
          .map((r) => ({ item: text(r?.item), value: text(r?.value), unit: text(r?.unit, 12) })),
        file: doc(p.file),
        seen: seenOf(p),
      })),
  }))
  const entries = ['本机识别', 'AI 识别', '模拟识别', '手工填写']
  return {
    ...(old || {
      id: '',
      issues: [],
      status: '待供应商修改',
      updated: '',
      rev: 0,
      versions: [],
      notices: [],
    }),
    sid,
    no: text(raw.no),
    date: date(raw.date),
    file: old ? old.file : doc(raw.file),
    extraPages: old
      ? old.extraPages
      : Array.isArray(raw.extraPages)
        ? raw.extraPages.slice(0, 59).map(doc).filter(Boolean)
        : undefined,
    source: '供应商上传',
    entry: entries.includes(raw.entry) ? raw.entry : '手工填写',
    lines: lines.filter((l, i) => lines.findIndex((x) => x.id === l.id) === i),
  }
}
// 本地时间，和网页上的写法一致
const now = (at = Date.now()) => {
  const d = new Date(at)
  return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 19).replace('T', ' ')
}
// 手机交单：机审在这里重新算，不听手机报的结果
export function handIn({ id, data }, sid) {
  if (!state.epoch) throw new Fail(503, '电脑端还没准备好，请稍后再试')
  if (typeof id !== 'string' || !mine(sid).drafts(id) || !data)
    throw new Fail(403, '不能提交这张单')
  const old = id === 'new-' + sid ? undefined : state.notes[id].data
  if (old && !owed(old)) throw new Fail(409, '这张单已经交过了')
  const draft = tidy(data, sid, old)
  const wrong = blocked(draft, notes())
  if (wrong) throw new Fail(400, wrong)
  const next = submit(draft, old, notes(), now(), '供应商上传', who(sid))
  put('notes', next.id, JSON.parse(JSON.stringify(next)))
  put('drafts', id, null)
  keep()
  return { note: forSupplier(next) }
}

// 到点还没交的自动催一次。同一家的几张单一起催
export function remind(at = Date.now()) {
  const late = new Set(
    notes()
      .filter((n) => chase(n, at)?.due)
      .map((n) => n.sid),
  )
  for (const n of notes()) {
    const c = late.has(n.sid) && chase(n, at)
    if (!c || c.call || !(n.stocked || n.status === '待供应商修改')) continue
    const time = now(at)
    put('notes', n.id, {
      ...n,
      rev: n.rev + 1,
      notices: [...n.notices, { at: time, text: smsText(n), way: '自动' }],
    })
  }
  if (late.size) keep()
  return late.size
}

// ---------- 图片 ----------
const types = [
  ['image/jpeg', (b) => b[0] === 0xff && b[1] === 0xd8],
  ['image/png', (b) => b.subarray(0, 4).toString('latin1') === '\x89PNG'],
  ['image/webp', (b) => b.subarray(8, 12).toString() === 'WEBP'],
  ['application/pdf', (b) => b.subarray(0, 5).toString() === '%PDF-'],
]
const typeOf = (b) => types.find(([, is]) => is(b))?.[0]
const place = (key) => {
  if (!/^[0-9a-f-]{32,36}$/.test(key)) throw new Fail(400, '文件编号不对')
  return join(files, key)
}
export function putFile(key, data) {
  const to = place(key)
  if (!typeOf(data)) throw new Fail(415, '只能传照片或 PDF')
  if (existsSync(to)) return { ok: true } // 同一个编号不覆盖
  if (readdirSync(files).length > 3000) throw new Fail(507, '图片太多了')
  writeFileSync(to, data, { mode: 0o600 })
  return { ok: true }
}
export function getFile(key) {
  const from = place(key)
  if (!existsSync(from)) throw new Fail(404, '没有这张图片')
  const data = readFileSync(from)
  return { data, type: typeOf(data) }
}
