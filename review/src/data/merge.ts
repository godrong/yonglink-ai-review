import type { Note } from './receiving'

// 两边同时改同一张草稿：各改各的就都留下，改到同一格时听自己这边的。
// before 是上次对齐时的样子，商品按 id、材料按 kind 一一对应
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
type Item = { id?: string; key?: string; kind?: string }
const name = (x: Item) => x.id ?? x.key ?? x.kind
const named = (v: unknown): v is Item[] =>
  Array.isArray(v) &&
  v.every((x) => x && typeof x === 'object' && name(x) !== undefined) &&
  new Set(v.map(name)).size === v.length
const plain = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v)

export function merge<T>(before: unknown, mine: T, theirs: T): T {
  if (same(mine, before)) return theirs
  if (same(theirs, before) || same(theirs, mine)) return mine
  if (named(mine) && named(theirs)) {
    const old = named(before) ? before : []
    const find = (list: Item[], x: Item) => list.find((y) => name(y) === name(x))
    const kept = theirs
      .filter((t) => find(mine, t) || !find(old, t)) // 我删掉的不要回来
      .map((t) => (find(mine, t) ? merge(find(old, t), find(mine, t), t) : t))
    const added = mine.filter((m) => !find(theirs, m) && !find(old, m))
    return [...kept, ...added] as T
  }
  if (plain(mine) && plain(theirs)) {
    const old = plain(before) ? before : {}
    const keys = new Set([...Object.keys(theirs), ...Object.keys(mine)])
    return Object.fromEntries([...keys].map((k) => [k, merge(old[k], mine[k], theirs[k])])) as T
  }
  return mine
}

// 已经交了的送货单：别的窗口只是顺手更新了写入状态这些，自己刚做的审核不能丢。
// 但供应商刚重交，或别人已经先审了，就以那边的为准，不能把旧的结论套到新材料上
export function mergeNote(before: Note, mine: Note, theirs: Note): Note {
  if (same(mine, before)) return theirs
  const judged = (n: Note) => n.status !== before.status || !same(n.lines, before.lines)
  if (theirs.versions.length !== before.versions.length || judged(theirs)) return theirs
  const out = merge<Note>(before, mine, theirs)
  // 两边都有新内容，再进一版，飞书表格才会跟着更新
  if (mine.rev !== before.rev && theirs.rev !== before.rev)
    out.rev = Math.max(mine.rev, theirs.rev) + 1
  return out
}
