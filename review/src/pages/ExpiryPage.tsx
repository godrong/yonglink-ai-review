import { useEffect, useMemo, useState } from 'react'
import {
  AlarmClock,
  BellRing,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  CircleAlert,
  CircleHelp,
  Download,
  FileBadge,
  FileCheck2,
  Search,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react'
import { Empty, Modal, useApp } from '../ui'
import { recordKey, type Review } from '../data/review'
import { readMemory } from '../data/corrections'
import {
  anniversary,
  shanghaiDay,
  stages,
  timing,
  message,
  validDate,
  type Stage,
} from '../data/expiry'
import { collect, entries, type Entry, type Dates, type Overrides } from '../data/expirySources'
import { call } from '../data/api'
import { FileList, usePackets } from './PacketTools'
import { DocumentPreview, pagesFor } from './ReviewPreview'
import '../styles/expiry.css'

const storage = 'yl-expiry-dates-v1'
const clientKey = 'yl-expiry-client-v1'
const offline =
  location.protocol === 'file:' || document.documentElement.hasAttribute('data-standalone')
const icons = [CircleAlert, AlarmClock, CalendarClock, CircleHelp, CheckCircle2]
const labels = ['已过期 / 逾期', '7 天内到期', '8–30 天到期', '日期待核实', '有效期内']
type Row = Entry & ReturnType<typeof timing>
type State = {
  scope: string
  enabled: boolean
  active: boolean
  occupied: boolean
  records: { id: string; events: { at?: number; status: string }[] }[]
}
type Group = '全部材料' | '资质证照' | '年检报告'
const groups: Group[] = ['全部材料', '资质证照', '年检报告']
const order = (d: Row) => stages.indexOf(d.stage)
const routeKey = async (s: string) =>
  Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))),
    (n) => n.toString(16).padStart(2, '0'),
  ).join('')
function exportRows(rows: Row[]) {
  const csv = [
    [
      '材料',
      '供应商或受审企业',
      '来源',
      '签发日',
      '日期类型',
      '目标日期',
      '时效状态',
      '剩余天数',
      '关联送货单',
    ],
    ...rows.map((r) => [
      r.title,
      r.owner,
      r.source,
      r.issued,
      r.basis,
      r.deadline,
      r.label,
      String(r.days ?? ''),
      r.orders?.join('、') || '',
    ]),
  ]
  const file = csv
    .map((line) =>
      line.map((v) => '"' + v.replace(/^[\s]*[=+@-]/, "'$&").replaceAll('"', '""') + '"').join(','),
    )
    .join('\r\n')
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob(['\ufeff', file], { type: 'text/csv;charset=utf-8' }))
  link.download = '时效预警-' + shanghaiDay() + '.csv'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
function readDates(): Overrides {
  const data = JSON.parse(localStorage.getItem(storage) || '{}')
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error()
  return data
}

export default function ExpiryPage({ report, local }: { report: Review; local: boolean }) {
  const { db, notify } = useApp()
  const { items, loaded } = usePackets(undefined, true)
  const [clock, tick] = useState(() => Date.now())
  const today = shanghaiDay(clock)
  const [stage, filter] = useState<Stage | ''>('')
  const [group, choose] = useState<Group>('全部材料')
  const [query, search] = useState('')
  const [selected, select] = useState('')
  const [show, open] = useState(false)
  const [state, setState] = useState<State>()
  const [problem, error] = useState('')
  const [busy, wait] = useState(false)
  const [client, setClient] = useState(() => {
    try {
      return localStorage.getItem(clientKey) || ''
    } catch {
      return ''
    }
  })
  const [rev, changed] = useState(0)
  useEffect(() => {
    const refresh = () => {
      tick(Date.now())
      changed((n) => n + 1)
    }
    const timer = setInterval(() => tick(Date.now()), 60000)
    window.addEventListener('focus', refresh)
    window.addEventListener('storage', refresh)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', refresh)
      window.removeEventListener('storage', refresh)
    }
  }, [])
  const data = useMemo(() => {
    try {
      const materials = collect(report, db, items, readMemory(), pagesFor)
      return {
        materials,
        rows: entries(materials, readDates())
          .map((x) => ({ ...x, ...timing(x, today) }))
          .sort(
            (a, b) =>
              order(a) - order(b) ||
              (a.days ?? 0) - (b.days ?? 0) ||
              a.title.localeCompare(b.title, 'zh-CN'),
          ),
      }
    } catch {
      return { materials: [], rows: [], failed: true }
    }
  }, [report, db, items, rev, today])
  const rows = data.rows
  const current = rows.find((r) => r.id === selected)
  const matches = rows.filter(
    (r) =>
      (group === '全部材料' || (group === '年检报告') === r.annual) &&
      [
        r.title,
        r.owner,
        r.source,
        r.description,
        r.deadline,
        r.issued,
        ...(r.orders || []),
        ...(r.pages || []).map((p) => p.file),
      ]
        .join(' ')
        .toLowerCase()
        .includes(query.toLowerCase().trim()),
  )
  const visible = matches.filter((x) => !stage || x.stage === stage)
  const scope = local ? recordKey(report) : 'archive'
  const mismatch = state?.active && state.scope !== scope
  const channel = offline
    ? '离线预览'
    : !state
      ? '未连接'
      : !state.enabled
        ? '未配置'
        : mismatch
          ? '原清单提醒中'
          : state.active
            ? '已开启'
            : state.occupied
              ? '其他设备管理'
              : '未开启'
  const eligible = rows.filter(
    (r) => !r.long && !r.demo && (local || !r.source.startsWith('审核报告')),
  )
  const payload = JSON.stringify(
    eligible.map(({ id, owner, title, basis, deadline }) => ({
      id,
      owner,
      title,
      basis,
      deadline,
    })),
  )
  const ready = loaded && !data.failed
  const [keys, index] = useState<Record<string, string>>({})
  async function sync(stop = false) {
    wait(true)
    try {
      const id = client || crypto.randomUUID()
      if (!client) {
        localStorage.setItem(clientKey, id)
        setClient(id)
      }
      const mapping: Record<string, string> = {}
      const list = await Promise.all(
        eligible.map(async (r) => {
          const hash = await routeKey(r.id)
          mapping[r.id] = hash
          return {
            id: hash,
            owner: r.owner,
            title: r.title,
            basis: r.basis,
            deadline: validDate(r.deadline) ? r.deadline : '',
          }
        }),
      )
      const s = await call<State>('expiry/sync', { client: id, rows: list, stop, scope })
      index(mapping)
      setState(s)
      error('')
    } catch (e) {
      error((e as Error).message + '，请核对服务端之前的提醒计划。')
    } finally {
      wait(false)
    }
  }
  useEffect(() => {
    if (offline) return
    let active = true
    call<State>('expiry/status', { client })
      .then((s) => {
        if (active) setState(s)
      })
      .catch(() => {
        if (active) setState(undefined)
      })
    return () => {
      active = false
    }
  }, [clock, client])
  useEffect(() => {
    if (state?.enabled && state.active && !mismatch && ready && !busy && !problem) void sync()
  }, [state?.active, state?.enabled, mismatch, ready, payload])
  const events = (r: Row) =>
    mismatch ? [] : state?.records.find((x) => x.id === keys[r.id])?.events || []
  function save(item: Row, dates?: Dates) {
    try {
      const edits = readDates()
      if (dates) edits[item.key] = { ...dates, at: new Date().toISOString() }
      else delete edits[item.key]
      localStorage.setItem(storage, JSON.stringify(edits))
      changed((n) => n + 1)
      select('')
      tick(Date.now())
      notify(dates ? '日期已核实，预警已更新' : '已恢复材料原始日期')
    } catch {
      notify('保存失败，请检查本机存储空间')
    }
  }
  return (
    <div className="exPage">
      <div className="exHeading">
        <div>
          <h1>时效预警</h1>
          <div className="exMeta">
            <CalendarDays size={15} />
            {today}
            <i />共 {data.materials.length} 份材料<span>仅提醒，不影响收货</span>
          </div>
        </div>
        <div>
          <button onClick={() => exportRows(visible)} disabled={!visible.length}>
            <Download />
            导出台账
          </button>
          <button className="primary" onClick={() => open(true)}>
            <Send />
            飞书提醒
          </button>
        </div>
      </div>
      {mismatch && (
        <p role="alert">
          当前报告与飞书提醒清单不同，原清单仍在运行。请重新载入原报告，或在「飞书提醒」里停止原清单后开启当前清单。
        </p>
      )}
      <div className="exCards">
        {stages.map((s, i) => {
          const Icon = icons[i]
          return (
            <button
              key={s}
              className={'card exCard ex' + i}
              aria-pressed={stage === s}
              onClick={() => filter(stage === s ? '' : s)}
            >
              <span>
                <Icon />
              </span>
              <div>
                {labels[i]}
                <strong>{matches.filter((x) => x.stage === s).length}</strong>
              </div>
            </button>
          )
        })}
      </div>
      <section className="card exTable">
        <div className="exFilters">
          <div>
            {groups.map((g) => (
              <button key={g} aria-pressed={g === group} onClick={() => choose(g)}>
                {g}
              </button>
            ))}
          </div>
          <label>
            <Search size={16} />
            <input
              type="search"
              aria-label="搜索预警"
              placeholder="搜索供应商、材料或单号"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </label>
        </div>
        {(!!stage || !!query || group !== groups[0]) && (
          <div className="exFilterNote">
            {stage ? labels[stages.indexOf(stage)] + ' · ' : ''}筛选出 {visible.length} 条
            <button
              className="link"
              onClick={() => {
                filter('')
                choose(groups[0])
                search('')
              }}
            >
              <X />
              清除筛选
            </button>
          </div>
        )}
        {(!ready || problem) && (
          <p className="exNotice">
            {problem ||
              (data.failed
                ? '本机数据读取异常，请检查纠错记录和存储权限。'
                : '正在读取供应商提交的材料…')}
          </p>
        )}
        <div className="exLine exHead">
          <span>材料 / 来源</span>
          <span>供应商或受审企业</span>
          <span>到期日 / 复检日</span>
          <span>时效状态</span>
          <span>提醒对象</span>
          <span>操作</span>
        </div>
        {visible.map((r) => {
          const Icon = r.annual ? FileCheck2 : FileBadge
          return (
            <button
              key={r.id}
              className={'exLine exRow ex' + order(r)}
              onClick={() => select(r.id)}
            >
              <span className="exName">
                <i className={r.annual ? 'reportIcon' : ''}>
                  <Icon size={19} />
                </i>
                <span>
                  <b>{r.title}</b>
                  <small>
                    {r.source}
                    {r.demo ? ' · 演示' : ''}
                  </small>
                </span>
              </span>
              <span className="exOwner">{r.owner}</span>
              <span className="exDate">
                {r.long ? '长期' : r.deadline || '日期待核实'}
                <small>
                  {r.deadline ? r.basis + '日' : r.long ? '原件注明长期' : '需核对原件'}
                </small>
              </span>
              <span className="exStatus">
                <b>{r.label}</b>
                <small>{r.left}</small>
              </span>
              <span className="exTo">
                {r.roles.join('、') || '无需提醒'}
                {events(r).length > 0 && (
                  <small>{[...new Set(events(r).map((x) => x.status))].join(' / ')}</small>
                )}
              </span>
              <span className="exLink">
                查看
                <ChevronRight size={15} />
              </span>
            </button>
          )
        })}
        {!visible.length && <Empty text="没有符合条件的材料" />}
        <footer>
          共 {visible.length} 条时效记录{' '}
          <button className="link" onClick={() => open(true)}>
            <BellRing />
            飞书提醒 · {channel}
          </button>
        </footer>
      </section>
      {current && (
        <Detail
          key={current.id}
          row={current}
          today={today}
          close={() => select('')}
          save={save}
          channel={channel}
          canReset={!!readDates()[current.key]}
          events={events(current)}
        />
      )}
      {show && (
        <Modal title="飞书分级提醒" close={() => open(false)} width={600}>
          <div className="exIntro">
            <Send size={18} />
            <b>{channel}</b>{' '}
            {offline
              ? '本地报告版只预览消息，不会发送。'
              : state?.active
                ? mismatch
                  ? '飞书仍在提醒原清单。停止后可开启当前清单。'
                  : '服务端按最后同步的清单定时检查。'
                : '需连接已配置飞书接收群的本地服务。'}
          </div>
          {problem && <p role="alert">{problem}</p>}
          {['提前 30 天', '提前 7 天', '到期当天', '逾期后', '日期待核实'].map((v, i) => (
            <div key={v} className="exRoute">
              <b>{v}</b>
              <span>
                {['供应商', '供应商、品控', '供应商、品控', '供应商、品控、采购负责人', '品控'][i]}
              </span>
            </div>
          ))}
          <p>
            按北京时间检查，同一材料在同一阶段只提醒同一接收群一次。未配置接收群时请由品控跟进。演示材料不发送。
          </p>
          {state?.enabled && !state.occupied && (
            <>
              <p>
                开启后会将本页非演示材料的企业、材料名称和目标日期同步到服务端。关闭页面后按最后一次同步的清单提醒，材料变更后请打开此页同步。
              </p>
              <button
                disabled={busy || (!state.active && (!ready || !eligible.length))}
                className={state.active ? 'danger' : 'primary'}
                onClick={() => sync(state.active)}
              >
                {mismatch ? '停止原清单提醒' : state.active ? '停止飞书提醒' : '确认开启飞书提醒'}
              </button>
              {state.active && !mismatch && (
                <button disabled={!ready || busy} onClick={() => sync()}>
                  同步当前清单
                </button>
              )}
            </>
          )}
        </Modal>
      )}
    </div>
  )
}

function Detail({
  row: r,
  today,
  close,
  save,
  canReset,
  channel,
  events,
}: {
  row: Row
  today: string
  close: () => void
  save: (r: Row, d?: Dates) => void
  canReset: boolean
  channel: string
  events: State['records'][number]['events']
}) {
  const [issued, issue] = useState(r.issued)
  const [until, end] = useState(r.until)
  const [long, forever] = useState(r.long)
  const [edit, set] = useState(false)
  const valid =
    long ||
    ((!issued || (validDate(issued) && issued <= today)) &&
      (!until || validDate(until)) &&
      !!(issued || until) &&
      (!until || !issued || until >= issued))
  return (
    <Modal title="时效详情" close={close} width={r.pages?.length ? 980 : 540}>
      <div className={'exDetail ex' + order(r)}>
        <div>
          <div className="exStatus">
            <b>{r.label}</b> {r.left}
          </div>
          <h2>{r.title}</h2>
          <p>{r.owner}</p>
          <div className="exFacts">
            <div>
              <span>材料来源</span>
              {r.source}
            </div>
            {r.annual && (
              <div>
                <span>签发日期</span>
                {r.issued || '待核实'}
              </div>
            )}
            {r.annual && (
              <div>
                <span>下次复检</span>
                {anniversary(r.issued) || '待核实'}
                {anniversary(r.issued) && '（签发日起 12 个月）'}
              </div>
            )}
            {(!r.annual || r.until) && (
              <div>
                <span>有效截止</span>
                {r.long ? '长期有效' : r.until || '待核实'}
              </div>
            )}
            {r.orders && (
              <div>
                <span>送货单号</span>
                {r.orders.join('、')}
              </div>
            )}
            {r.updated && (
              <div>
                <span>最近核实</span>
                {new Date(r.updated).toLocaleString('zh-CN')}
              </div>
            )}
          </div>
          {!edit ? (
            <button className="secondary" onClick={() => set(true)}>
              <CalendarClock />
              核实日期
            </button>
          ) : (
            <div className="exEdit">
              {r.annual && (
                <label>
                  签发日期
                  <input
                    type="date"
                    value={issued}
                    max={today}
                    onChange={(e) => issue(e.target.value)}
                  />
                </label>
              )}
              {r.annual && issued && <small>下次复检日　{anniversary(issued) || '待核实'}</small>}
              <label>
                有效截止日{r.annual ? '（原件另有注明时填写）' : ''}
                <input
                  type="date"
                  disabled={long}
                  value={until}
                  onChange={(e) => end(e.target.value)}
                />
              </label>
              {!r.annual && (
                <label>
                  <input
                    type="checkbox"
                    checked={long}
                    onChange={(e) => {
                      forever(e.target.checked)
                      end('')
                    }}
                  />{' '}
                  原件明确注明长期有效
                </label>
              )}
              <small>仅修正本机预警日期，保留原件和原审核结论。</small>
              <div>
                <button
                  className="primary"
                  disabled={!valid}
                  onClick={() => save(r, { issued, until, long })}
                >
                  保存日期
                </button>{' '}
                <button
                  onClick={() => {
                    set(false)
                    issue(r.issued)
                    end(r.until)
                    forever(r.long)
                  }}
                >
                  取消
                </button>
              </div>
              {canReset && (
                <button className="link" onClick={() => save(r)}>
                  恢复原始日期
                </button>
              )}
            </div>
          )}
          <h3>判断依据</h3>
          <p>{r.description || '未读取到明确期限，请核实原件。'}</p>
          {!!r.files?.length && <FileList files={r.files} />}
          <h3>飞书提醒 · {r.demo ? '演示材料' : channel}</h3>
          {r.roles.length ? (
            <div className="exMessage">
              <b>{r.roles.join('、')}</b>
              <p>
                {r.owner}
                <br />
                {message(r, today)}
              </p>
              {events.map((e, i) => (
                <small key={i}>
                  {e.status} {e.at && new Date(e.at).toLocaleString('zh-CN')}
                </small>
              ))}
            </div>
          ) : (
            <p>{r.long ? '长期有效，无需提醒。' : '进入到期前 30 天后提醒。'}</p>
          )}
        </div>
        {!!r.pages?.length && <DocumentPreview pages={r.pages} />}
      </div>
    </Modal>
  )
}
