// 催交：什么时候该催、催什么。只算时间和文字，发不发由后端和品控决定
import type { Note } from './receiving'

// 等供应商处理的两种：没交齐、交错了
export const owed = (n: { status: string }) =>
  n.status === '待补材料' || n.status === '待供应商修改'

const at = (s: string) => new Date(s.replace(' ', 'T')).getTime()
const clock = (t: number, hour: number, days = 0) => {
  const d = new Date(t)
  d.setDate(d.getDate() + days)
  return d.setHours(hour, 0, 0, 0)
}
const hour = 36e5
// 晚上八点到早上七点不打扰
export const quiet = (t: number) => {
  const h = new Date(t).getHours()
  return h >= 20 || h < 7
}
const awake = (t: number) => (!quiet(t) ? t : clock(t, 7, new Date(t).getHours() >= 20 ? 1 : 0))

// 从退回或到货算起，哪个晚按哪个：两小时后、当天 17 点各催一次，第二天 9 点转人工打电话。
// 货没到、只是没交齐的，提交时提醒过一次就够了，等货到再催
export function chase(n: Note, now: number) {
  if (!owed(n) || !n.returned) return
  const start = Math.max(at(n.returned.at), n.stocked ? at(n.stocked) : 0)
  const last = Math.max(0, ...n.notices.map((x) => at(x.at)))
  if (n.status === '待补材料' && !n.stocked) return { start, due: false, next: 0, call: false }
  const later = awake(start + 2 * hour)
  const five = clock(start, 17)
  const times = [later, ...(Math.abs(five - later) >= hour ? [five] : [])]
    .filter((t) => t > start)
    .sort((a, b) => a - b)
  const call = now >= clock(start, 9, 1)
  return {
    start,
    // 到点以后还没催过才催；品控刚手动催过的不重复
    due: !call && !quiet(now) && times.some((t) => t <= now && t > last),
    next: call ? 0 : times.find((t) => t > now) || 0,
    call,
  }
}
export const smsText = (n: Note) =>
  n.status === '待补材料'
    ? (n.stocked ? '货已经到了，' : '') + '您的送货单 ' + n.no + ' 还差材料，请打开平台补上。'
    : '您的送货单 ' + n.no + ' 有材料需要修改，请打开平台查看并重新提交。'

// 品控登记到货。还缺材料的，立刻催
export function arrive(n: Note, time: string) {
  n.stocked = time
  if (owed(n)) n.notices.push({ at: time, text: smsText(n) })
}
// 同一家的几张单合成一条，贴到原来的微信群
export const groupText = (notes: Note[], url: string) =>
  [
    '您好，' + (notes.length > 1 ? '有 ' + notes.length + ' 张送货单' : '有张送货单') + '要处理：',
    ...notes.map(
      (n) =>
        '\n送货单 ' +
        n.no +
        (n.stocked ? '（货已到）' : '') +
        (n.status === '待补材料' ? '，还差材料：' : '，材料要改：') +
        '\n' +
        n.returned!.reason,
    ),
    ...(url ? ['\n点这里拍照上传：\n' + url] : []),
  ].join('\n')
