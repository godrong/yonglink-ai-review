import { Fail } from './common.mjs'
import { groups, destinations } from '../src/data/acceptance.ts'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { date } from './common.mjs'
import { byWeight, itemField, qtyField, reportFields } from '../src/data/acceptance.ts'

const valid = (v) => typeof v === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(v)
export function parseBitableLink(value) {
  let url
  try {
    url = new URL(value)
  } catch {
    throw new Fail(400, '请粘贴飞书多维表格网址')
  }
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.port ||
    !/(^|\.)(feishu\.cn|larksuite\.com)$/.test(url.hostname)
  )
    throw new Fail(400, '请粘贴飞书多维表格网址')
  const [, app, sub] = url.pathname.match(/^\/base\/([\w-]+)(?:\/([\w-]+))?\/?$/) || []
  const table = url.searchParams.get('table') ?? sub
  const view = url.searchParams.get('view')
  if (
    !valid(app) ||
    (table !== undefined && !valid(table)) ||
    (view !== null && (!table || !valid(view)))
  )
    throw new Fail(400, '请检查网址中的多维表格、数据表信息和视图')
  return { app, table, ...(view ? { view } : {}) }
}

async function list(api, path, cap, params = {}) {
  const rows = []
  const seen = new Set()
  const query = new URLSearchParams({ page_size: '100', ...params })
  for (;;) {
    const { data } = await api('GET', path + '?' + query)
    if (!Array.isArray(data?.items)) throw new Fail(502, '飞书返回的数据不完整')
    rows.push(...data.items)
    if (rows.length > cap || (rows.length === cap && data.has_more))
      throw new Fail(413, '读取超过 ' + cap + ' 项，请缩小范围或使用筛选后的视图链接')
    if (!data.has_more) return rows
    if (!data.page_token || seen.has(data.page_token) || seen.size > cap)
      throw new Fail(502, '飞书分页异常，请重新读取')
    seen.add(data.page_token)
    query.set('page_token', data.page_token)
  }
}

// 仅使用本机配置的原表。禁止把客户端发来的链接或字段当作填报目标。
export async function acceptanceTables(api, link) {
  const { app } = parseBitableLink(link)
  const root = '/bitable/v1/apps/' + app + '/tables'
  const tables = await list(api, root, 300)
  const links = {}
  for (const group of groups) {
    const found = tables.filter((t) => t.name === destinations[group])
    if (found.length !== 1 || !valid(found[0].table_id)) continue
    links[group] = new URL('/base/' + app + '?table=' + found[0].table_id, link).href
  }
  if (!Object.keys(links).length) throw new Fail(422, '未找到对应的验收子表，请检查配置')
  return { links }
}

// 提交前重新查列，拒绝重名、类型改变或被改为公式的列。
async function verifyFields(api, app, table, group) {
  const fields = await list(api, '/bitable/v1/apps/' + app + '/tables/' + table + '/fields', 300)
  const expected = {
    来货日期: 5,
    供应商名称: 1,
    [itemField(group)]: 1,
    [qtyField(group)]: 2,
    ...(!byWeight(group) ? { 生产日期: 5 } : {}),
  }
  for (const [name, type] of Object.entries(expected)) {
    const found = fields.filter((f) => f.field_name === name)
    if (found.length !== 1 || found[0].type !== type)
      throw new Fail(422, '飞书「' + name + '」列缺失或类型有变，请检查验收表')
  }
}

export function reporter({ dir, link, api, capable, create, lookup }) {
  const file = join(dir, 'acceptance.json')
  let ledger
  const key = (app, n, line) =>
    createHash('sha256')
      .update(JSON.stringify([app, n.sid, n.no, n.date, line]))
      .digest('hex')
  function save(changes) {
    const next = { ...ledger, ...changes }
    writeFileSync(file + '.new', JSON.stringify(next), { mode: 0o600 })
    renameSync(file + '.new', file)
    Object.assign(ledger, changes)
  }
  return async function report(body) {
    if (!link || !valid(body.id)) throw new Fail(400, '请检查送货单和验收表配置')
    if (!ledger) ledger = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}
    const { app } = parseBitableLink(link)
    const { links } = await acceptanceTables(api, link)
    const writable = await capable()
    const note = lookup(body.id)
    const previous = () =>
      Object.fromEntries(
        (note?.lines || []).flatMap((l) => {
          const found = ledger[key(app, note, l.id)]
          return found ? [[l.id, found]] : []
        }),
      )
    if (body.action === 'preview') return { links, writable, previous: previous() }
    if (body.action !== 'create' || body.confirm !== true || !writable)
      throw new Fail(403, '需要确认填报且个人账号需具备新增记录权限')
    const { group, rows, arrival, supplier } = body
    if (
      !groups.includes(group) ||
      !links[group] ||
      !Array.isArray(rows) ||
      !rows.length ||
      rows.length > 60
    )
      throw new Fail(400, '请核对验收表和商品行')
    if (!note || note.status !== '已通过' || !note.reviewed?.at || note.rev !== body.rev)
      throw new Fail(409, '审核状态还没有同步或已变化，请稍后重新打开')
    if (note.entry === '模拟识别' || typeof supplier !== 'string' || supplier.includes('示例'))
      throw new Fail(400, '演示单据和示例供应商不能提交到正式验收表')
    const table = parseBitableLink(links[group]).table
    if (table !== body.table) throw new Fail(409, '验收表已变化，请重新打开')
    const ids = new Set()
    const records = rows.map((row) => {
      if (
        !row ||
        ids.has(row.id) ||
        !note.lines.some((l) => l.id === row.id) ||
        row.group !== group
      )
        throw new Fail(400, '单据行不匹配，请重新核对')
      ids.add(row.id)
      if (
        !arrival ||
        date(arrival) !== arrival ||
        (row.made && date(row.made) !== row.made) ||
        typeof row.name !== 'string' ||
        typeof row.qty !== 'string' ||
        row.name.length > 250 ||
        supplier.length > 250
      )
        throw new Fail(400, '请检查日期、供应商和商品')
      try {
        return reportFields(group, row, supplier, arrival)
      } catch (e) {
        throw new Fail(400, e.message)
      }
    })
    await verifyFields(api, app, table, group)
    if (lookup(body.id) !== note) throw new Fail(409, '审核单已更新，请重新打开')
    const keys = [...ids].map((id) => key(app, note, id))
    if (keys.some((k) => ledger[k])) throw new Fail(409, '有商品已提交或正在核对回执，请勿重复提交')
    // 先落盘再调用。连接中断时无法判断飞书是否已收，不自动重发。
    const mark = (status) => save(Object.fromEntries(keys.map((k) => [k, { group, status }])))
    mark('待核对')
    try {
      await create(app, table, records)
      mark('已填报')
    } catch {
      throw new Fail(502, '没有取得完整回执，请在飞书核对这些商品，暂不重复提交')
    }
    return { previous: previous() }
  }
}
