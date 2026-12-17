import ReviewPitch from './ReviewPitch'
import ExpiryPage from './ExpiryPage'
import { QualificationInbox } from './SupplierDocuments'
import { useState, useEffect, useRef } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  CircleCheck,
  BookOpen,
  CalendarDays,
  BellRing,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  ClipboardCheck,
  ClipboardList,
  Database,
  Download,
  FileBadge,
  FileText,
  FolderOpen,
  Info,
  ListChecks,
  MessageSquareText,
  RotateCcw,
  Search,
  ShieldCheck,
  Upload,
  UserRound,
  UserRoundCheck,
} from 'lucide-react'
import { Badge, Empty, Modal, Select, useApp } from '../ui'
import { now } from '../data/model'
import {
  groups,
  tones,
  parseReports,
  reviewScope,
  recordKey,
  reviewTitle,
  matchesReview,
  summary,
  type Check as Item,
  type Group,
  type Decision,
  type Decisions,
  type Review,
} from '../data/review'
import { example } from '../data/reviewSample'
import DeliveryReview from './DeliveryReview'
import ReviewPreview, { pagesFor } from './ReviewPreview'
import CorrectionBox from './CorrectionBox'
import { readMemory } from '../data/corrections'

const sessionKey = 'yl-review-files-v1'
function initial() {
  try {
    const raw =
      sessionStorage.getItem(sessionKey) || document.getElementById('review-data')?.textContent
    if (raw) {
      const data = JSON.parse(raw)
      // 兼容旧版保存的两份 Markdown。新版只缓存本次复核需要的条目。
      return Array.isArray(data) ? parseReports(data) : reviewScope(data as Review)
    }
  } catch {}
  return example
}
function readRecords(key: string, previous?: Review['previous']): Decisions {
  try {
    const raw = localStorage.getItem(key)
    if (raw) return JSON.parse(raw) || {}
    if (!previous) return {}
    const old = readRecords(previous.key, previous.previous)
    return Object.fromEntries(Object.entries(old).filter(([id]) => previous.unchanged.includes(id)))
  } catch {
    return {}
  }
}
export default function ReviewPortal({ notes, alerts }: { notes: boolean; alerts: boolean }) {
  const { go, id, notify } = useApp()
  const [report, load] = useState(initial)
  const [upload, show] = useState(false)
  const [error, fail] = useState('')
  const local = report !== example
  async function read(files: File[]) {
    try {
      if (files.length !== 2 || files.some((x) => !x.name.endsWith('.md') || x.size > 1024 * 1024))
        throw Error('请选择两份不超过 1 MB 的 .md 报告。')
      const texts = await Promise.all(files.map((x) => x.text()))
      const next = parseReports(texts)
      sessionStorage.setItem(sessionKey, JSON.stringify(next))
      load(next)
      show(false)
      notify('已在本机读取两份报告')
    } catch (e) {
      fail((e as Error).message)
    }
  }
  return (
    <div className="portal review">
      <header>
        <button className="brand" onClick={() => go('review')}>
          <img src="/symbol.svg" alt="" />
          <b>永润智链</b>
          <span>审核端</span>
        </button>
        <div className="rvNav">
          <button aria-pressed={!notes && !alerts} onClick={() => go('review')}>
            <ShieldCheck />
            体系与证照
          </button>
          <button aria-pressed={notes} onClick={() => go('review-notes')}>
            <ClipboardList />
            送货单审核
          </button>
          <button aria-pressed={alerts} onClick={() => go('review-alerts')}>
            <BellRing />
            时效预警
          </button>
        </div>
        <div className="actions">
          <span className="demo">
            <Database size={14} />
            {notes ? '按单审核' : local ? '本地报告' : '演示数据'}
          </span>
          <span className="rvUser">
            <UserRound size={16} />
          </span>
          品控员
          <ReviewPitch topic={alerts ? '时效预警' : notes ? '送货单审核' : '体系与证照'} />
        </div>
      </header>
      <main>
        {alerts ? (
          <ExpiryPage report={report} local={local} />
        ) : notes ? (
          <DeliveryReview key={id} />
        ) : (
          <Workspace
            key={recordKey(report)}
            report={report}
            upload={() => {
              fail('')
              show(true)
            }}
          />
        )}
      </main>
      {upload && (
        <Modal title="导入审核报告" close={() => show(false)}>
          <div>
            同时选择同一家企业、同一审核周期的体系评审报告和证照 AI 初筛报告。支持本项目的 Markdown
            表格与条目格式。
          </div>
          <label className="upload">
            <FolderOpen size={19} />
            选择两份 .md 文件
            <input
              hidden
              type="file"
              multiple
              accept=".md"
              onChange={(e) => {
                if (e.target.files?.length) read(Array.from(e.target.files))
                e.target.value = ''
              }}
            />
          </label>
          {error && (
            <p role="alert" className="rvError">
              {error}
            </p>
          )}
          <p>文件仅在当前标签页读取。复核意见保存在本机浏览器，重新导入相同文件可以继续处理。</p>
          {local && (
            <button
              onClick={() => {
                sessionStorage.removeItem(sessionKey)
                load(example)
                show(false)
              }}
            >
              切换到演示数据
            </button>
          )}
        </Modal>
      )}
    </div>
  )
}

// 保留报告中的分组值，改名后仍能找到原有的本机复核意见。
const groupLabel: Record<Group, string> = {
  体系问题: '体系问题',
  证照初筛: '供方三证',
  人工核验: '人工复核',
}
const levelLabel = (level: Item['level']) => (level === '人工核验' ? groupLabel.人工核验 : level)
const icons = [ClipboardList, FileBadge, UserRoundCheck]
const states: Decision[] = ['待复核', '需整改', '已核实']
function Workspace({ report, upload }: { report: Review; upload: () => void }) {
  const { notify } = useApp()
  const [key] = useState(() => recordKey(report))
  const [records, setRecords] = useState(() => readRecords(key, report.previous))
  const [group, choose] = useState<Group>(groups[0])
  const [query, search] = useState('')
  const [level, filter] = useState('')
  const [status, setStatus] = useState('')
  const [selected, pick] = useState('')
  const [popup, show] = useState('')
  const [mobile, open] = useState(false)
  const list = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const { company, items, date, warning } = report
  const state = (x: Item) => records[x.id]?.decision || '待复核'
  const reviewed = items.filter((x) => state(x) !== '待复核')
  const fixes = items.filter((x) => state(x) === '需整改')
  const inGroup = items.filter((x) => x.group === group)
  const levels = Array.from(new Set(inGroup.map((x) => x.level)))
  const visible = inGroup.filter(
    (x) =>
      (!level || x.level === level) && (!status || state(x) === status) && matchesReview(x, query),
  )
  const item = visible.find((x) => x.id === selected) || visible[0]
  const index = visible.indexOf(item)
  const [pageIndex, turn] = useState(0)
  useEffect(() => turn(0), [item?.id])
  const page = item && pagesFor(key, item.id)[pageIndex]
  const dateText = page?.note.match(/签发日期(?:为|是|：)?\s*(\d{4}-\d{2}-\d{2})/)?.[1]
  useEffect(() => {
    const change = (e: StorageEvent) => {
      if (e.key === key) setRecords(readRecords(key, report.previous))
    }
    window.addEventListener('storage', change)
    return () => window.removeEventListener('storage', change)
  }, [key, report.previous])
  useEffect(() => {
    if (panel.current) panel.current.scrollTop = 0
    const el = list.current?.querySelector<HTMLElement>('[aria-current=true]')
    if (el && list.current) {
      const wrap = list.current
      if (
        el.offsetTop < wrap.scrollTop ||
        el.offsetTop + el.offsetHeight > wrap.scrollTop + wrap.clientHeight
      )
        wrap.scrollTop = el.offsetTop
    }
  }, [item?.id, mobile])
  function reset(g: Group) {
    choose(g)
    pick('')
    filter('')
    search('')
    setStatus('')
    open(false)
    if (list.current) list.current.scrollTop = 0
  }
  function select(x: Item) {
    pick(x.id)
    open(true)
    if (window.matchMedia('(max-width: 820px)').matches) window.scrollTo(0, 0)
  }
  function update(decision: Decision, comment: string) {
    const next = {
      ...readRecords(key, report.previous),
      [item.id]: { decision, comment, time: now() },
    }
    try {
      localStorage.setItem(key, JSON.stringify(next))
    } catch {
      notify('本机存储不可用，未保存')
      return false
    }
    setRecords(next)
    notify(item.id + ' · ' + (decision === '待复核' ? '已保存为待复核' : decision))
    if (status && status !== decision) pick(visible[index + 1]?.id || '')
    return true
  }
  function download() {
    let text = summary(report, records)
    try {
      const edits = readMemory().filter(
        (x) =>
          x.documentId === key && x.owner === company && items.some((item) => item.id === x.itemId),
      )
      if (edits.length)
        text +=
          '\n\n## 人工纠错记录\n' +
          edits
            .map((x) =>
              [
                x.itemId,
                x.file,
                x.page ? '第 ' + x.page + ' 页' : '',
                x.field,
                x.original + ' → ' + x.corrected,
                x.time,
              ]
                .filter(Boolean)
                .join(' · '),
            )
            .join('\n')
    } catch {
      notify('纠错记忆无法读取，请先检查本机存储')
      return
    }
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = company + '-复核记录.txt'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return (
    <div className={'rvWork' + (mobile && item ? ' rvFocused' : '')}>
      <div className="rvHeading flex">
        <div>
          <div className="rvCompany">
            <h1>{company}</h1>
            <span className="rvStage">
              <CircleCheck size={15} />
              AI 初筛已完成 <ArrowRight size={14} />
              <b>人工复核</b>
            </span>
          </div>
          <div className="rvMeta">
            <CalendarDays size={15} /> {date}
            <i />
            <span>五体系认证审核</span>
            {warning && (
              <button className="link" onClick={() => show('数量差异')}>
                <CircleAlert />
                数量差异
              </button>
            )}
          </div>
        </div>
        <div className="actions">
          <QualificationInbox />
          <button onClick={upload}>
            <Upload />
            导入报告
          </button>
          <button className="primary" onClick={() => show('审核汇总')}>
            <ListChecks />
            审核汇总
          </button>
        </div>
      </div>
      <div className="rvCards">
        {groups.map((g, i) => {
          const part = items.filter((x) => x.group === g)
          const Icon = icons[i]
          const count = (l: string) => part.filter((x) => x.level === l).length
          const info = [
            count('严重') + ' 严重 · ' + count('一般') + ' 一般',
            count('不符') + ' 不符 · ' + count('存疑') + ' 存疑',
            '签章、原件与二维码',
          ][i]
          return (
            <button
              className="card rvStat"
              key={g}
              aria-pressed={group === g}
              onClick={() => reset(g)}
            >
              <span className={'rvTile ' + ['green', 'orange', 'blue'][i]}>
                <Icon />
              </span>
              <span>
                <span className="rvMetric">
                  {groupLabel[g]} <strong>{part.length}</strong>
                </span>
                <small>{info}</small>
              </span>
            </button>
          )
        })}
        <button className="card rvProgress" onClick={() => show('审核汇总')}>
          <span className="flex">
            复核进度{' '}
            <span>
              <strong>{reviewed.length}</strong> / {items.length}
            </span>
          </span>
          <progress max={items.length} value={reviewed.length} />
          <small>
            待复核 {items.length - reviewed.length} 项 · 需整改 {fixes.length} 项
          </small>
        </button>
      </div>
      <div className="rvColumns">
        <section className="card rvQueue">
          <div className="rvFilters">
            <div className="flex">
              <h2>
                审核清单 <small>{visible.length}</small>
              </h2>
              <Select
                label="复核状态"
                value={status}
                list={[['', '全部状态'], ...states]}
                onChange={(v) => {
                  setStatus(v)
                  pick('')
                }}
              />
            </div>
            <label className="rvSearch">
              <Search size={16} />
              <input
                type="search"
                placeholder="搜索编号、问题或文件"
                aria-label="搜索审核清单"
                value={query}
                onChange={(e) => {
                  search(e.target.value)
                  pick('')
                }}
              />
            </label>
            {levels.length > 1 && (
              <div className="rvLevels">
                {['', ...levels].map((l) => (
                  <button
                    key={l}
                    aria-pressed={level === l}
                    onClick={() => {
                      filter(l)
                      pick('')
                    }}
                  >
                    {l || '全部'}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="rvList" ref={list}>
            {visible.map((x) => (
              <button key={x.id} aria-current={item === x} onClick={() => select(x)}>
                <span>
                  <span className="rvTags">
                    <Badge plain tone={tones[x.level]}>
                      {levelLabel(x.level)}
                    </Badge>
                    <span>{x.id}</span>
                    {state(x) !== '待复核' && (
                      <b className={state(x) === '需整改' ? 'rvError' : ''}>{state(x)}</b>
                    )}
                  </span>
                  <span className="rvSubject">{reviewTitle(x)}</span>
                </span>
                <ChevronRight />
              </button>
            ))}
            {!item && (
              <div className="rvNone">
                <Empty text="没有匹配的条目" />
                <button onClick={() => reset(group)}>清除筛选</button>
              </div>
            )}
          </div>
        </section>
        {item ? (
          <div className="rvReading">
            <section className="card rvDetail">
              <div className="rvBar flex">
                <button className="link rvBack" onClick={() => open(false)}>
                  <ArrowLeft />
                  清单
                </button>
                <div className="rvTags">
                  <Badge plain tone={tones[item.level]}>
                    {levelLabel(item.level)}
                  </Badge>
                  <b>{item.id}</b>
                  <i />
                  {item.source}
                </div>
                <div className="actions">
                  <button
                    className="icon"
                    aria-label="上一项"
                    disabled={!index}
                    onClick={() => select(visible[index - 1])}
                  >
                    <ChevronLeft />
                  </button>
                  <span>
                    {index + 1} / {visible.length}
                  </span>
                  <button
                    className="icon"
                    aria-label="下一项"
                    disabled={index === visible.length - 1}
                    onClick={() => select(visible[index + 1])}
                  >
                    <ChevronRight />
                  </button>
                </div>
              </div>
              <div className="rvBody" ref={panel}>
                <Evidence item={item} company={company} show={show} />
              </div>
              <div className="rvDecision">
                <CorrectionBox
                  key={JSON.stringify([item.id, pageIndex])}
                  source={{
                    owner: company,
                    documentId: key,
                    itemId: item.id,
                    kind:
                      page?.file.match(
                        /营业执照|食品经营许可证|食品生产许可证|第三方检测报告|检疫证明/,
                      )?.[0] || item.group,
                    file: page?.file || item.evidence,
                    page: page?.page,
                  }}
                  fields={{
                    ...(dateText ? { 签发日期: dateText } : {}),
                    手写备注: '',
                    有效截止日: page?.expiry?.until || '',
                    名称: '',
                    编号: '',
                    日期: '',
                    其他: '',
                  }}
                />
                <DecisionForm
                  key={item.id + records[item.id]?.time}
                  data={records[item.id]}
                  id={item.id}
                  update={update}
                />
              </div>
            </section>
            <ReviewPreview key={item.id} item={item} reportKey={key} onPage={turn} />
          </div>
        ) : (
          <section className="card rvBlank">
            <Empty text="请调整搜索词或筛选条件" />
          </section>
        )}
      </div>
      {popup && (
        <Modal title={popup} width={640} close={() => show('')}>
          {popup === '数量差异' ? (
            <div>{warning}</div>
          ) : popup === '审核汇总' ? (
            <>
              <h3>{company}</h3>
              {report.opinion && <div>体系报告原结论　{report.opinion}</div>}
              <div className="rvTotals">
                {states.map((d) => (
                  <span key={d}>
                    {d} <b>{items.filter((x) => state(x) === d).length}</b>
                  </span>
                ))}
              </div>
              {warning && (
                <div className="rvWarn">
                  <Info size={17} />
                  {warning}
                </div>
              )}
              <h3>整改清单</h3>
              {!fixes.length && <p>还没有标记需整改的条目。</p>}
              {fixes.map((x) => (
                <button
                  className="rvFix"
                  key={x.id}
                  onClick={() => {
                    reset(x.group)
                    select(x)
                    show('')
                  }}
                >
                  <b>
                    {x.id}　{reviewTitle(x)}
                  </b>
                  <span>{records[x.id].comment}</span>
                </button>
              ))}
              <p>
                导出包含本次审核范围内的条目、评审意见和人工复核记录。仅保存到本机，不会通知供应商。
              </p>
              <button className="primary" onClick={download}>
                <Download />
                导出复核记录
              </button>
            </>
          ) : (
            <div className="rvExcerpt">
              {item.original ||
                [item.title, item.evidence, item.finding, item.basis, item.advice]
                  .filter(Boolean)
                  .join('\n\n')}
            </div>
          )}
        </Modal>
      )}
    </div>
  )
}
function Evidence({
  item: x,
  company,
  show,
}: {
  item: Item
  company: string
  show: (s: string) => void
}) {
  const client =
    x.finding.includes('非受审方') && x.finding.match(/委托单位["”]?栏为\s*([^，。]+)/)?.[1]
  const file = x.evidence.split('，报告编号')[0].split('/').pop()
  const manual = x.level === '人工核验'
  return (
    <>
      <h2>{reviewTitle(x)}</h2>
      <div className="rvEvidence">
        <FileText size={19} />
        <span title={x.evidence}>{client ? file : x.evidence}</span>
        <button className="link" onClick={() => show(x.source + ' · ' + x.id)}>
          <BookOpen />
          {x.original ? '报告原文' : '查看摘录'}
        </button>
      </div>
      <div className="rvSection">
        <h3>
          <Search />
          {manual ? '人工复核要求' : x.group === '证照初筛' ? 'AI 初筛意见' : '评审发现'}
        </h3>
        {client ? (
          <dl className="rvCompare">
            <div>
              <dt>受审企业</dt>
              <dd>{company}</dd>
            </div>
            <div>
              <dt>报告委托单位</dt>
              <dd>
                {client}
                <Badge tone="red" plain>
                  主体不一致
                </Badge>
              </dd>
            </div>
          </dl>
        ) : (
          <div className="rvText">{x.finding}</div>
        )}
        {manual && <p>请逐份查看原件后记录结果，初筛不判断签章真伪。</p>}
      </div>
      {x.basis && (
        <div className="rvSection">
          <h3>
            <BookOpen />
            报告引用依据
          </h3>
          <div className="rvText">{x.basis}</div>
        </div>
      )}
      {x.advice && (
        <div className="rvSection">
          <h3>
            <ClipboardCheck />
            整改建议
          </h3>
          <div className="rvText">{x.advice}</div>
        </div>
      )}
    </>
  )
}
function DecisionForm({
  data,
  id,
  update,
}: {
  data?: Decisions[string]
  id: string
  update: (v: Decision, c: string) => boolean
}) {
  const [open, show] = useState<Decision | ''>('')
  const [value, set] = useState(data?.comment || '')
  return (
    <>
      <div className="flex">
        <div className="rvStatus">
          <MessageSquareText size={17} />
          <b>{data?.decision || '待复核'}</b>
          <button className="link" onClick={() => show(data?.decision || '待复核')}>
            {data ? '查看意见' : '添加意见'}
          </button>
        </div>
        <div className="actions">
          <button className="danger" onClick={() => show('需整改')}>
            <RotateCcw />
            需整改
          </button>
          <button className="primary" onClick={() => show('已核实')}>
            <Check />
            确认核实
          </button>
        </div>
      </div>
      {open && (
        <Modal
          title={id + ' · 人工复核'}
          close={() => {
            show('')
            set(data?.comment || '')
          }}
        >
          <div className="rvChoices">
            {states.map((d) => (
              <button
                key={d}
                className={open === d ? 'secondary' : ''}
                aria-pressed={open === d}
                onClick={() => show(d)}
              >
                {d}
              </button>
            ))}
          </div>
          <label className="field">
            复核意见{open === '需整改' ? '（必填）' : '（选填）'}
            <textarea
              autoFocus
              value={value}
              placeholder={
                open === '需整改' ? '写清要补交或修改的材料' : '记录核对结果或待确认事项'
              }
              onChange={(e) => set(e.target.value)}
            />
          </label>
          {data && <p>上次保存于 {data.time}</p>}
          <p>记录仅保存在本机。核实当前条目不会自动通过整份审核或发送通知。</p>
          <button
            className="primary"
            disabled={open === '需整改' && !value.trim()}
            onClick={() => {
              if (update(open, value.trim())) show('')
            }}
          >
            保存复核意见
          </button>
        </Modal>
      )}
    </>
  )
}
