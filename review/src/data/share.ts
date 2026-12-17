// 手机和电脑共用送货单：每隔两秒把自己改过的交给后端，取回别人改过的。
// 没开后端时什么都不做，数据仍然只在这个浏览器里
import { useEffect, useRef } from 'react'
import { call } from './api'
import { merge, mergeNote } from './merge'
import type { Fact } from './archive'
import type { DB } from './model'
import type { Note } from './receiving'

type Box = 'notes' | 'drafts' | 'archive'
type Got<T = Note> = { id: string; v: number; data: T | null }
type Reply = {
  epoch: string
  v: number
  full: boolean
  duplicates?: { id: string; existing: string }[]
  taken: { box: Box; id: string; v: number }[]
  notes: Got[]
  drafts: Got[]
  archive: Got<Fact>[]
}
const boxes = ['notes', 'drafts'] as const
const local = (db: DB, box: Box): [string, Note | Fact][] =>
  box === 'drafts'
    ? Object.entries(db.noteDrafts || {})
    : ((box === 'notes' ? db.notes : db.archive) || []).map((n) => [n.id, n])
const everything = (db: DB, box: Box) => local(db, box).map(([id, data]) => ({ id, data }))

type Save = (change: (d: DB) => void) => void
export type Link = 'wait' | 'on' | 'off' | 'expired'
export function useShared(
  db: DB,
  save: Save,
  {
    on = true,
    phone = false,
    tell,
    duplicate,
  }: {
    on?: boolean
    phone?: boolean
    tell?: (s: Link) => void
    duplicate?: (id: string, existing: string) => void
  },
) {
  const now = useRef(db)
  now.current = db
  // 打开页面时的样子：还没和后端对齐就动手改的，靠它认出来，第一次对齐时不丢
  const opened = useRef<Map<string, string>>(null)
  opened.current ||= new Map(
    boxes.flatMap((box) =>
      local(db, box).map(([id, data]): [string, string] => [box + '/' + id, JSON.stringify(data)]),
    ),
  )
  // base 记着每条记录上次和后端对齐时的样子，用来看出自己改了什么
  const m = useRef({ epoch: '', since: 0, busy: false, base: new Map<string, [number, string]>() })
  async function run() {
    const s = m.current
    if (s.busy) return
    s.busy = true
    try {
      const pushed = new Map<string, string>()
      const changes = (box: Box) => {
        const have = local(now.current, box)
        const out: { id: string; base: number; data: Note | Fact | null }[] = []
        const add = (id: string, data: Note | Fact | null) => {
          const key = box + '/' + id
          const [base, before] = s.base.get(key) || [0, 'null']
          const json = JSON.stringify(data)
          if (json === before) return
          pushed.set(key, json)
          out.push({ id, base, data })
        }
        have.forEach(([id, data]) => add(id, data))
        const ids = new Set(have.map(([id]) => id))
        for (const key of s.base.keys()) {
          const id = key.slice(box.length + 1)
          if (key.startsWith(box + '/') && !ids.has(id)) add(id, null)
        }
        return out
      }
      const first = !s.epoch
      const r = await call<Reply>('notes/sync', {
        epoch: s.epoch,
        since: s.since,
        notes: first || phone ? [] : changes('notes'),
        drafts: first ? [] : changes('drafts'),
        archive: first || phone ? [] : changes('archive'),
      })
      if (!r.epoch) {
        // 后端还没有数据：用这台电脑上的开个头。手机不能开头，等电脑
        if (phone) return tell?.('wait')
        const d = now.current
        await call('notes/reset', {
          first: true,
          notes: everything(d, 'notes'),
          drafts: everything(d, 'drafts'),
          archive: everything(d, 'archive'),
        })
        return
      }
      s.epoch = r.epoch
      s.since = r.v
      if (r.full) s.base.clear()
      const taken = new Set<string>()
      for (const t of r.taken) {
        const key = t.box + '/' + t.id
        taken.add(key)
        s.base.set(key, [t.v, pushed.get(key)!])
      }
      // 自己刚交的不用再拿回来，免得盖掉正在打的字
      const fresh = boxes.flatMap((box) =>
        r[box]
          .filter((x) => !taken.has(box + '/' + x.id))
          .map((x) => {
            const key = box + '/' + x.id
            return { ...x, box, before: first ? opened.current!.get(key) : s.base.get(key)?.[1] }
          }),
      )
      const facts = (r.archive || []).filter((x) => !taken.has('archive/' + x.id))
      for (const x of [...fresh, ...facts.map((x) => ({ ...x, box: 'archive' }))])
        s.base.set(x.box + '/' + x.id, [x.v, JSON.stringify(x.data)])
      for (const { id, existing } of r.duplicates || []) {
        s.base.delete('notes/' + id)
        duplicate?.(id, existing)
      }
      if (fresh.length || facts.length || r.full || r.duplicates?.length)
        save((d) => {
          const had = { notes: d.notes || [], drafts: d.noteDrafts || {} }
          if (r.full) {
            d.notes = []
            d.noteDrafts = {}
            // 后端还没存过档案的，留着这边的，下一轮交上去
            if (facts.length) d.archive = []
          }
          d.notes ||= []
          d.noteDrafts ||= {}
          for (const { box, id, data, before } of fresh) {
            if (box === 'drafts') {
              const mine = first ? had.drafts[id] : d.noteDrafts[id]
              if (data)
                d.noteDrafts[id] = mine && before ? merge(JSON.parse(before), mine, data) : data
              else delete d.noteDrafts[id]
              continue
            }
            const i = d.notes.findIndex((n) => n.id === id)
            const mine = first ? had.notes.find((n) => n.id === id) : d.notes[i]
            const next = mine && data && before ? mergeNote(JSON.parse(before), mine, data) : data
            if (i >= 0) d.notes.splice(i, 1, ...(next ? [next] : []))
            else if (next) d.notes.unshift(next)
          }
          for (const conflict of r.duplicates || []) {
            const duplicate = d.notes.find((n) => n.id === conflict.id)
            if (!duplicate) continue
            d.notes = d.notes.filter((n) => n.id !== conflict.id)
            // 另一台设备已先交单，本机填入的材料仍留在草稿里。
            d.noteDrafts['new-' + duplicate.sid] ??= { ...duplicate, id: '', checks: undefined }
          }
          for (const { id, data } of facts)
            d.archive = [...(data ? [data] : []), ...(d.archive || []).filter((f) => f.id !== id)]
        })
      tell?.('on')
    } catch (e) {
      tell?.((e as { status?: number }).status === 401 ? 'expired' : 'off')
    } finally {
      s.busy = false
    }
  }
  const go = useRef(run)
  go.current = run
  useEffect(() => {
    if (!on) return
    let live = true
    let t = 0
    const loop = async () => {
      await go.current()
      // 没有后端就慢慢试，不刷屏
      if (live) t = window.setTimeout(loop, m.current.epoch || phone ? 2000 : 20000)
    }
    loop().then(() => {
      if (live && !m.current.epoch) go.current()
    })
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [on])
  // 改完马上交，手机锁屏或切走也不丢
  useEffect(() => {
    if (!on || !m.current.epoch) return
    const t = window.setTimeout(() => go.current(), 300)
    return () => clearTimeout(t)
  }, [db.notes, db.noteDrafts, db.archive])
}
export const resetShared = (db: DB) =>
  call('notes/reset', {
    notes: everything(db, 'notes'),
    drafts: everything(db, 'drafts'),
    archive: everything(db, 'archive'),
  })
