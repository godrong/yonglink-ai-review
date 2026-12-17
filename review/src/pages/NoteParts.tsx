import { proofLine } from '../data/fresh'
import { useEffect, useState } from 'react'
import {
  ZoomIn,
  CalendarDays,
  CheckCircle2,
  CircleAlert,
  FileText,
  MessageSquareText,
  XCircle,
} from 'lucide-react'
import { DateCalendar } from './DateCalendar'
import '../styles/date-input.css'
import { Modal, readFile } from '../ui'
import { site, type Doc } from '../data/model'
import { samplePath } from '../data/samples'
import {
  dateName,
  fits,
  hasItems,
  kinds,
  slotState,
  type Cite,
  type Compared,
  type Kind,
  type Note,
  type Point,
  type Proof,
  type SlotState,
} from '../data/receiving'

export function Photo({ file, label, pick }: { file?: Doc; label: string; pick?: () => void }) {
  const [src, setSrc] = useState('')
  const [error, setError] = useState(false)
  const [big, show] = useState(false)
  const key = file?.key || ''
  useEffect(() => {
    let live = true,
      link = ''
    setError(false)
    setSrc(
      key.startsWith(samplePath)
        ? document.getElementById('sample-' + key)?.textContent || site(key)
        : '',
    )
    if (key && !key.startsWith(samplePath))
      readFile(key)
        .then((f) => {
          link = URL.createObjectURL(f)
          if (live) setSrc(link)
          else URL.revokeObjectURL(link)
        })
        .catch(() => live && setError(true))
    return () => {
      live = false
      if (link) URL.revokeObjectURL(link)
    }
  }, [key])
  if (!file) return <span className="noPhoto">没有图片</span>
  if (error) return <span className="noPhoto">图片不在这个浏览器里</span>
  if (!/\.(jpe?g|png|webp|gif|bmp)$/i.test(file.name))
    return (
      <a className="noPhoto" download={file.name} href={src || undefined}>
        <FileText size={16} /> {file.name}
      </a>
    )
  return (
    <>
      <button
        className="photo"
        title={(pick ? '查看此页商品 · ' : '放大') + label}
        onClick={pick || (() => show(true))}
      >
        {src && <img src={src} alt={label} onError={() => setError(true)} />}
      </button>
      {pick && (
        <button
          className="slipZoom"
          aria-label={'放大' + label}
          title={'放大' + label}
          onClick={() => show(true)}
        >
          <ZoomIn size={16} />
        </button>
      )}
      {big && (
        <Modal title={label} width={860} close={() => show(false)}>
          <img className="bigPhoto" src={src} alt={label} />
        </Modal>
      )}
    </>
  )
}

export function ProofFacts({ proof, other }: { proof: Proof; other?: Proof }) {
  const facts: [string, string, boolean?][] = [
    ['编号', proof.no, other && proof.no === other.no],
    ['品名', proof.name],
    [dateName(proof.kind), proof.date, other && proof.date === other.date],
    ...(proof.maker ? [['单位', proof.maker] as [string, string]] : []),
  ]
  if (hasItems(proof.kind))
    facts.push([
      '检测项目',
      proof.results?.length
        ? proof.results
            .map((r) => r.item + ' ' + r.value + (/检出/.test(r.value) ? '' : ' ' + r.unit))
            .join('，')
        : proof.items || '',
    ])
  return (
    <dl className="proofFacts">
      {facts.map(([k, v, same]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd className={same === undefined ? '' : same ? 'same' : 'differ'}>{v || '没填'}</dd>
        </div>
      ))}
    </dl>
  )
}

// 这张材料符不符合标准。有问题的直接列出来，全部检查项点开看
const look = {
  符合: ['good', CheckCircle2],
  不符合: ['bad', XCircle],
  要人看: ['ask', CircleAlert],
} as const
export function Standard({ list, supplier }: { list: Point[]; supplier?: boolean }) {
  if (!list.length) return null
  const all = fits(list)
  const left = list.filter((p) => p.state !== '符合').length
  const [tone, Icon] = look[all]
  return (
    <details className={'standard ' + tone} open={all !== '符合'}>
      <summary>
        <Icon size={18} />
        {all === '不符合'
          ? '不符合标准，' + left + ' 项有问题'
          : all === '要人看'
            ? left + ' 项拿不准，要人看'
            : supplier
              ? '查了 ' + list.length + ' 项，没有要改的'
              : '符合标准，' + list.length + ' 项都对'}
      </summary>
      <ul>
        {list.map((p) => {
          const [t, I] = look[p.state]
          return (
            <li key={p.name} className={t}>
              <I size={15} />
              <span>
                <b>{p.name}</b>
                {p.text}
              </span>
            </li>
          )
        })}
      </ul>
    </details>
  )
}

export function Sms({ note }: { note: Note }) {
  const last = note.notices.filter((n) => n.way !== '微信群').at(-1)
  if (!last) return null
  return (
    <div className="sms">
      <MessageSquareText size={18} />
      <div>
        <b>短信预览（模拟，没有真的发送）</b>
        <p>{last.text}</p>
        <small>
          {last.at}
          {note.notices.length > 1 && '　已提醒 ' + note.notices.length + ' 次'}
        </small>
      </div>
    </div>
  )
}

export function waited(from: string) {
  const min = Math.max(
    0,
    Math.floor((Date.now() - new Date(from.replace(' ', 'T')).getTime()) / 6e4),
  )
  if (min < 1) return '不到 1 分钟'
  return min < 60
    ? min + ' 分钟'
    : min < 2880
      ? Math.floor(min / 60) + ' 小时'
      : Math.floor(min / 1440) + ' 天'
}

// 浏览器自带的日期框会按系统地区显示成日/月/年，容易看反，所以统一写成年-月-日
export function toDate(v: string) {
  const m =
    v.trim().match(/^(\d{4})[-./年](\d{1,2})[-./月](\d{1,2})日?$/) ||
    v.trim().match(/^(\d{4})(\d{2})(\d{2})$/)
  if (!m) return ''
  const s = m[1] + '-' + m[2].padStart(2, '0') + '-' + m[3].padStart(2, '0')
  const d = new Date(s + 'T00:00:00Z')
  return !isNaN(+d) && d.toISOString().slice(0, 10) === s ? s : ''
}
export function DateInput({ value, set }: { value: string; set: (v: string) => void }) {
  const [text, setText] = useState(value)
  const [anchor, show] = useState<HTMLElement | null>(null)
  const [editing, edit] = useState(false)
  useEffect(() => setText((t) => (toDate(t) === value && t ? t : value)), [value])
  const bad = !!text.trim() && !toDate(text) && !editing
  const choose = (day: string) => {
    setText(day)
    set(day)
    show(null)
  }
  return (
    <>
      <span className="dateEntry">
        <input
          className="dateInput"
          inputMode="numeric"
          placeholder="年-月-日"
          aria-invalid={bad}
          value={text}
          onFocus={() => edit(true)}
          onChange={(e) => {
            setText(e.target.value)
            set(toDate(e.target.value))
          }}
          onKeyDown={(e) => {
            if (e.altKey && e.key === 'ArrowDown') {
              e.preventDefault()
              show(e.currentTarget.parentElement)
            }
          }}
          onBlur={() => {
            edit(false)
            if (toDate(text) || !text.trim()) setText(toDate(text))
          }}
        />
        <button
          type="button"
          className="openCalendar"
          title="选择日期"
          aria-label="选择日期"
          aria-haspopup="dialog"
          aria-expanded={!!anchor}
          onClick={(e) => show(e.currentTarget.parentElement)}
        >
          <CalendarDays />
        </button>
      </span>
      {bad && <small className="dateBad">请输入有效日期，如 2026-12-01</small>}
      {anchor && (
        <DateCalendar
          anchor={anchor}
          value={toDate(text)}
          choose={choose}
          close={() => show(null)}
        />
      )}
    </>
  )
}

export const slotTone: Record<SlotState, string> = {
  已交: 'green',
  疑点: 'orange',
  退回: 'red',
  缺: 'red',
  不需要: 'gray',
}
// 商品和材料类型的对照表：一眼看出哪个商品缺哪一份
export function MaterialGrid({
  note,
  kind,
  pick,
}: {
  note: Note
  kind: Kind | ''
  pick: (k: Kind | '') => void
}) {
  return (
    <div className="table">
      <table className="materials">
        <thead>
          <tr>
            <th>商品</th>
            {kinds.map((k) => (
              <th key={k} className={kind === k ? 'picked' : ''}>
                <button className="link" onClick={() => pick(kind === k ? '' : k)}>
                  {k}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {note.lines.map((l) => (
            <tr key={l.id}>
              <td>
                <b>{l.name || '未填品名'}</b>
                <small>{l.cat || '没选类别'}</small>
              </td>
              {kinds.map((k) => {
                const owner = proofLine(note.lines, l, k)
                const state = slotState(owner, k, note.issues)
                return (
                  <td key={k} className={kind === k ? 'picked' : ''}>
                    {state === '不需要' ? (
                      <span className="muted">不需要</span>
                    ) : (
                      <span className={'badge ' + slotTone[state]}>
                        {owner !== l ? '共用 · ' : ''}
                        {state}
                      </span>
                    )}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

// 标准原文，默认只显示出处，点开看全文
export function Clause({ cite, open }: { cite: Cite; open?: boolean }) {
  return (
    <details className="clause" open={open}>
      <summary>
        依据：{cite.doc}　{cite.title}
      </summary>
      <p>{cite.text.replace(/^\||\|$/gm, '').replace(/ ?\| ?/g, '　')}</p>
    </details>
  )
}
const verdictTone: Record<Compared['verdict'], string> = {
  超过: 'red',
  没超过: 'green',
  要人看: 'orange',
  没有标准: 'gray',
}
export function CompareTable({ items }: { items: Compared[] }) {
  return (
    <div className="table">
      <table className="compared">
        <thead>
          <tr>
            <th>检测项目</th>
            <th>报告实测</th>
            <th>标准限量</th>
            <th>比对</th>
            <th>出处</th>
          </tr>
        </thead>
        <tbody>
          {items.map((i, n) => (
            <tr key={n}>
              <td>{i.item}</td>
              <td>
                {i.value} {/检出/.test(i.value) ? '' : i.unit}
              </td>
              <td>{i.limit || '没找到'}</td>
              <td>
                <span className={'badge ' + verdictTone[i.verdict]}>{i.verdict}</span>
              </td>
              <td>{i.cite ? i.cite.title : ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
