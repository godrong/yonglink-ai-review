// 仅审核端可登记。接收群只从服务端配置读取，浏览器不能指定聊天 ID 或任意消息。
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { message, shanghaiDay, timing, validDate } from '../src/data/expiry.ts'
import { Fail } from './common.mjs'

const digest = (text) => createHash('sha256').update(text).digest('hex')
export function alertsService(dir, routes, send) {
  const file = join(dir, 'expiry-reminders.json')
  const enabled = !!routes && !!send
  const state = existsSync(file)
    ? JSON.parse(readFileSync(file, 'utf8'))
    : { owner: '', rows: [], log: {} }
  const save = () => {
    writeFileSync(file + '.new', JSON.stringify(state), { mode: 0o600 })
    renameSync(file + '.new', file)
  }
  const targets = (row, today) => {
    const roles = timing(row, today).roles
    return [
      ...new Set(
        roles.map((role) => (role === '供应商' ? routes?.供应商?.[row.owner] : routes?.[role])),
      ),
    ]
  }
  const key = (row, today, chat) =>
    digest(JSON.stringify([row.id, row.deadline, timing(row, today).level, chat]))
  const status = (client = '', today = shanghaiDay()) => {
    const mine = !!state.owner && state.owner === digest(client)
    const records = mine
      ? state.rows.map((row) => ({
          id: row.id,
          events: targets(row, today).map((chat) =>
            chat
              ? state.log[key(row, today, chat)] || { status: '待发送' }
              : { status: '缺接收群' },
          ),
        }))
      : []
    return {
      enabled,
      scope: mine ? state.scope : '',
      active: mine,
      occupied: !!state.owner && !mine,
      records,
    }
  }
  function sync({ client, rows, stop, scope = 'archive' }) {
    if (!enabled) throw new Fail(503, '飞书时效提醒未配置')
    if (typeof client !== 'string' || !/^[-a-f0-9]{36}$/.test(client))
      throw new Fail(400, '请刷新预警页')
    if (state.owner && state.owner !== digest(client))
      throw new Fail(409, '另一台审核设备正在维护提醒')
    if (stop) {
      state.owner = ''
      state.scope = ''
      state.rows = []
      save()
      return status(client)
    }
    if (typeof scope !== 'string' || !/^(archive|yl-review-v1--?\d+)$/.test(scope))
      throw new Fail(400, '报告标识无效')
    if (state.owner && state.scope !== scope)
      throw new Fail(409, '其他报告的提醒正在运行，请先停止原清单再开启当前清单')
    if (!Array.isArray(rows) || rows.length > 5000) throw new Fail(400, '提醒清单无效')
    const unique = new Map()
    for (const r of rows) {
      if (
        !r ||
        ![r.id, r.owner, r.title].every(
          (s) => typeof s === 'string' && s.trim() && s.length <= 260 && !/[\r\n<>]/.test(s),
        ) ||
        !['到期', '复检'].includes(r.basis) ||
        (r.deadline !== '' && !validDate(r.deadline))
      )
        throw new Fail(400, '材料名称或日期无效')
      const { id, owner, title, basis, deadline } = r
      unique.set(id, { id, owner, title, basis, deadline })
    }
    state.rows = [...unique.values()]
    state.scope = scope
    state.owner = digest(client)
    save()
    return status(client)
  }
  let running = false
  async function tick(at = Date.now()) {
    if (running || !enabled || !state.owner) return
    running = true
    try {
      const today = shanghaiDay(at)
      const batches = new Map()
      for (const row of state.rows)
        for (const chat of targets(row, today)) {
          if (!chat) continue
          const id = key(row, today, chat)
          const last = state.log[id]
          if (last && (last.status !== '失败' || last.tries >= 3 || at - last.at < 3600000))
            continue
          const group = JSON.stringify([chat, row.owner])
          if (!batches.has(group)) batches.set(group, [])
          batches.get(group).push({ chat, id, row })
        }
      for (const batch of batches.values())
        for (let i = 0; i < batch.length; i += 12) {
          const current = batch.slice(i, i + 12).filter((x) => state.rows.includes(x.row))
          if (!current.length) continue
          const { chat, row } = current[0]
          const text = [
            '永润智链 · 时效预警',
            row.owner,
            ...current.map((x) => message(x.row, today)),
            '请核对原件并及时更新。此消息仅作提醒。',
          ].join('\n')
          // 先落盘，服务中止或网络结果未知时不盲目重发。
          for (const x of current)
            state.log[x.id] = { at, status: '结果未知', tries: (state.log[x.id]?.tries || 0) + 1 }
          save()
          try {
            const result = await send(
              chat,
              text,
              digest(current.map((x) => x.id).join()).slice(0, 36),
            )
            if (result?.data?.message_id) for (const x of current) state.log[x.id].status = '已发送'
          } catch (e) {
            if (typeof e?.code === 'number' && e.code !== 0)
              for (const x of current) state.log[x.id].status = '失败'
          }
          save()
        }
    } finally {
      running = false
    }
  }
  return { status, sync, tick }
}
