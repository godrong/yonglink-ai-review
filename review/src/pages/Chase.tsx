import { useEffect, useState } from 'react'
import { Copy, PackageCheck } from 'lucide-react'
import { useApp, Title, CardTitle, Badge, Empty, Modal, Note as Tip } from '../ui'
import { now, supplierName } from '../data/model'
import { invite } from '../data/api'
import { arrive, chase, groupText, owed } from '../data/chase'
import type { Note } from '../data/receiving'
import { waited } from './NoteParts'

const when = (t: number) =>
  new Date(t).toLocaleString('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
export default function Chase() {
  const { db, go, save } = useApp()
  const [time, setTime] = useState(Date.now())
  const [sid, open] = useState('')
  useEffect(() => {
    const t = window.setInterval(() => setTime(Date.now()), 20000)
    return () => clearInterval(t)
  }, [])
  const all = (db.notes || []).filter(owed)
  const of = (s: string) => all.filter((n) => n.sid === s)
  // 该打电话的、货到了还缺的排前面
  const rank = (n: Note) => (chase(n, time)?.call ? 0 : n.stocked ? 1 : 2)
  const groups = [...new Set(all.map((n) => n.sid))].sort(
    (a, b) => Math.min(...of(a).map(rank)) - Math.min(...of(b).map(rank)),
  )
  const come = (id: string) =>
    save(
      (d) => {
        const n = d.notes!.find((x) => x.id === id)!
        const at = now()
        arrive(n, at)
        n.updated = at
        n.rev++
      },
      '品控人员 · 货到了，已提醒供应商补材料',
      id,
    )
  return (
    <div className="notePage">
      <Title title="催交" sub="还没交齐材料、或退回没改的送货单" />
      <Tip>
        货到了还缺材料，马上提醒；两小时后、当天 17 点各自动提醒一次；第二天 9
        点还没交，提醒你打电话。晚上八点到早上七点不发。短信是模拟的，没有真的发送。
      </Tip>
      {!groups.length && (
        <section className="card">
          <Empty text="都交齐了" />
        </section>
      )}
      {groups.map((s) => (
        <section className="card" key={s}>
          <CardTitle title={supplierName(s)}>
            <button className="primary" onClick={() => open(s)}>
              <Copy />
              生成群消息
            </button>
          </CardTitle>
          <div className="pad stack">
            {of(s).map((n) => {
              const c = chase(n, time)
              return (
                <div className={'noteLine' + (c?.call ? ' bad' : '')} key={n.id}>
                  <div className="lineHead">
                    <b>送货单 {n.no}</b>
                    <Badge plain tone={n.status === '待补材料' ? 'orange' : 'red'}>
                      {n.status}
                    </Badge>
                    {c?.call && (
                      <Badge plain tone="red">
                        该打电话了
                      </Badge>
                    )}
                    <button className="link" onClick={() => go('inspect', n.id)}>
                      看这张单
                    </button>
                  </div>
                  <p className="reason">{n.returned?.reason}</p>
                  <div className="chaseFoot">
                    <span>
                      {n.stocked ? '货到了 ' + waited(n.stocked) : '货还没到'}，提醒过{' '}
                      {n.notices.length} 次{c?.next ? '，下次 ' + when(c.next) : ''}
                    </span>
                    {!n.stocked && (
                      <button className="secondary" onClick={() => come(n.id)}>
                        <PackageCheck />
                        货到了
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      ))}
      {sid && of(sid).length > 0 && (
        <GroupMessage notes={of(sid)} close={() => open('')} key={sid} />
      )}
    </div>
  )
}

function GroupMessage({ notes, close }: { notes: Note[]; close: () => void }) {
  const { save, notify } = useApp()
  const [link, setLink] = useState<{ far: string; near: string }>()
  const [error, setError] = useState('')
  const url = link ? link.far || link.near : ''
  const [own, edit] = useState<string>()
  const text = own ?? groupText(notes, url)
  useEffect(() => {
    invite(notes[0].sid).then(setLink, (e: Error) => setError(e.message))
  }, [])
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      return notify('没有复制成功，请选中文字自己复制')
    }
    save((d) => {
      const at = now()
      for (const n of d.notes!.filter((x) => notes.some((y) => y.id === x.id))) {
        n.notices.push({ at, text, way: '微信群' })
        n.rev++
      }
    })
    notify('已复制，粘贴到原来的微信群')
    close()
  }
  return (
    <Modal title={'发给' + supplierName(notes[0].sid)} close={close}>
      <textarea rows={13} aria-label="群消息" value={text} onChange={(e) => edit(e.target.value)} />
      {error && <Tip warn>没有拿到上传链接：{error}</Tip>}
      {link && !link.far && <Tip warn>链接只能在同一个 Wi-Fi 或热点下打开，供应商在外面打不开</Tip>}
      {!link && !error && <p className="muted">正在准备上传链接</p>}
      <p className="muted">链接是这家专用的，只发给他们，别贴到有别家的群</p>
      <button className="primary" disabled={!link && !error} onClick={copy}>
        <Copy />
        复制
      </button>
    </Modal>
  )
}
