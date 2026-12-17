import { displayNote, members, labelFor, proofLine } from '../data/fresh'
import { QualificationInbox } from './SupplierDocuments'
import { useEffect, useState } from 'react'
import { pageHref } from '../routes'
import { Acceptance } from './Acceptance'
import {
  BellRing,
  ExternalLink,
  Check,
  Download,
  FileText,
  PackageCheck,
  RefreshCw,
  ClipboardList,
  RotateCcw,
  Upload,
} from 'lucide-react'
import { useApp, Title, CardTitle, Badge, Empty, Field, Modal, Note as Tip } from '../ui'
import { exportCsv, now, supplierName, type DB } from '../data/model'
import {
  columns,
  kinds,
  needed,
  open,
  points,
  proofOf,
  reasonText,
  slotState,
  tableRows,
  toSupplier,
  type Cite,
  type Issue,
  type Kind,
  type Line,
  type Note,
} from '../data/receiving'
import { knows, learn, ruleOf, similar, spotted, type Case } from '../data/archive'
import { arrive, owed, smsText } from '../data/chase'
import { call, syncState, writeDoc, type Status } from '../data/api'
import {
  Clause,
  CompareTable,
  MaterialGrid,
  Photo,
  ProofFacts,
  slotTone,
  Standard,
  Sms,
  waited,
} from './NoteParts'

const tabs = ['待人审', '待补材料', '待供应商修改', '已通过'] as const
const sheet = '审核台账'
export default function Inspect() {
  const { db, id, go } = useApp()
  const all = db.notes || []
  const [tab, setTab] = useState<string>(all.find((n) => n.id === id)?.status || tabs[0])
  const [report, setReport] = useState('')
  const approved = all.find((n) => n.id === report && n.status === '已通过' && n.reviewed)
  const list = all
    .filter((n) => n.status === tab)
    .sort((a, b) => a.updated.localeCompare(b.updated) * (tab === '已通过' ? -1 : 1))
  const note = approved || list.find((n) => n.id === id) || list[0]
  return (
    <div className="notePage">
      <Title title="送货单审核" sub="核对送货单和随货材料，审核通过后填报飞书验收表。">
        <QualificationInbox />
        <button className="link" onClick={() => go('chase')}>
          催交
        </button>
        <button className="link" onClick={() => go('standards')}>
          审核标准库
        </button>
        <button className="link" onClick={() => go('archive')}>
          供应商档案
        </button>
        <a className="supplierLink" href={pageHref('portal')} target="_blank" rel="noopener">
          供应商端 <ExternalLink size={15} />
        </a>
        <button onClick={() => go('delivery')}>
          <Upload />
          代供应商上传
        </button>
      </Title>
      <section className="card batchTabs">
        <div className="actions">
          {tabs.map((t) => (
            <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>
              {t}
              <b>{all.filter((n) => n.status === t).length}</b>
            </button>
          ))}
          <button className={tab === sheet ? 'on' : ''} onClick={() => setTab(sheet)}>
            {sheet}
          </button>
        </div>
      </section>
      {tab === sheet ? (
        <Sheet notes={all} />
      ) : !note ? (
        <section className="card">
          <Empty text={'没有' + tab + '的送货单'} />
        </section>
      ) : (
        <div className="split noteSplit">
          <section className="card noteList">
            <div className="scrollList">
              {list.map((n) => (
                <button
                  key={n.id}
                  className={'item ' + (n === note ? 'chosen' : '')}
                  onClick={() => go('inspect', n.id)}
                >
                  <span>
                    {supplierName(n.sid)}
                    <small>
                      {n.no}，{n.lines.length} 种商品，
                      {tab === '已通过'
                        ? n.updated.slice(0, 10)
                        : '已等 ' + waited(n.returned?.at || n.updated)}
                    </small>
                  </span>
                  {open(n.issues).length > 0 && (
                    <Badge plain tone="red">
                      {open(n.issues).length + ' 个问题'}
                    </Badge>
                  )}
                </button>
              ))}
            </div>
          </section>
          <Detail
            key={note.id + note.rev}
            note={note}
            moved={setTab}
            report={() => setReport(note.id)}
          />
        </div>
      )}
      {approved && (
        <Acceptance
          key={approved.id + ':' + approved.rev}
          note={approved}
          close={() => {
            setReport('')
            if (id !== approved.id) go('inspect', approved.id)
          }}
        />
      )}
    </div>
  )
}

function Detail({
  note,
  moved,
  report,
}: {
  note: Note
  moved: (tab: string) => void
  report: () => void
}) {
  const { db, save, go, notify } = useApp()
  const [modal, show] = useState('')
  const [text, setText] = useState('')
  const [kind, pick] = useState<Kind | ''>('')
  note = displayNote(note)
  const left = open(note.issues)
  const done = note.status === '已通过'
  const change = (v: (n: Note, at: string, d: DB) => void, msg: string) =>
    save(
      (d) => {
        const n = d.notes!.find((x) => x.id === note.id)!
        const at = now()
        v(n, at, d)
        n.updated = at
        n.rev++
      },
      '品控人员 · ' + msg,
      note.id,
    )
  const remark = (issue: Issue, value: string) =>
    save((d) => {
      const n = d.notes!.find((x) => x.id === note.id)!
      n.issues.find((i) => i.key === issue.key)!.remark = value
    })
  // 人看出来的问题也记成疑点，和机审的一起处理
  const spot = (l: Line, k: Kind, rule: string) =>
    save((d) => {
      const n = d.notes!.find((x) => x.id === note.id)!
      const p = proofOf(l, k)
      const key = [l.id, rule, k, p?.no, p?.date].join('|')
      if (n.issues.some((i) => i.key === key)) return
      const text = k + '：' + spotted.find(([r]) => r === rule)![1] + '（品控看图发现）'
      n.issues.push({ key, line: l.id, kind: k, level: '疑点', text })
    })
  // 退回原因发给供应商看。疑点只说要重交什么，不写怀疑什么
  const suggestion = () =>
    [
      reasonText(note, toSupplier(note.issues)),
      ...left
        .filter((i) => i.level === '疑点')
        .map((i) => {
          const l = note.lines.find((x) => x.id === i.line)!
          const name = (l.name || '商品') + '：'
          if (ruleOf(i) === 'maker')
            return name + '请补一份' + (i.kind || '材料') + '上的单位和你们的供货证明，比如授权书'
          if (ruleOf(i) === 'expired') return name + '请提供在有效期内的证照'
          return name + '请重新提供这一批的' + (i.kind || '材料') + '原件照片'
        }),
    ]
      .filter(Boolean)
      .join('\n')
  function finish(pass: boolean) {
    change(
      (n, at, d) => {
        d.archive = [...learn(n, pass, at, d.archive || []), ...(d.archive || [])]
        if (pass) {
          n.status = '已通过'
          n.returned = undefined
          n.reviewed = { at, remark: text.trim() }
        } else {
          n.status = '待供应商修改'
          n.returned = { by: '人审', reason: text.trim(), at }
          n.notices.push({ at, text: smsText(n) })
        }
      },
      pass ? '送货单审核通过' : '送货单退回给供应商',
    )
    moved(pass ? '已通过' : '待供应商修改')
    if (pass) report()
    else go('inspect', note.id)
  }
  const record = () =>
    writeDoc('送货单审核记录 ' + note.no, [
      {
        text:
          supplierName(note.sid) + '，送货日期 ' + note.date + '，当前状态：' + note.status + '。',
      },
      { head: true, text: '商品和材料' },
      {
        table: [
          ['商品', '类别', ...kinds],
          ...note.lines.map((l) => [
            l.name + ' ' + l.qty + l.unit,
            l.cat,
            ...kinds.map((k) => {
              const owner = proofLine(note.lines, l, k)
              const p = proofOf(owner, k)
              const state = (owner !== l ? '共用 · ' : '') + slotState(owner, k, note.issues)
              return p ? state + '，' + p.no + '，' + p.date : state
            }),
          ]),
        ],
      },
      { head: true, text: '发现的问题和处理' },
      ...(note.issues.length
        ? [
            {
              table: [
                ['商品', '结果', '问题', '核实', '依据'],
                ...note.issues.map((i) => {
                  const cite = citeOf(note, i)
                  return [
                    note.lines.find((l) => l.id === i.line)?.name || '',
                    i.level,
                    i.text,
                    i.remark || '',
                    cite ? cite.doc + ' ' + cite.title : '',
                  ]
                }),
              ],
            },
          ]
        : [{ text: '没有发现问题。' }]),
    ]).then(
      (r) => {
        save((d) => (d.notes!.find((x) => x.id === note.id)!.record = r.url), '已写成飞书文档')
      },
      (e: Error) => notify('没有写成：' + e.message),
    )
  const sorted = [...note.lines].sort(
    (a, b) => Number(left.some((i) => i.line === b.id)) - Number(left.some((i) => i.line === a.id)),
  )
  return (
    <div className="stack">
      <section className="card">
        <CardTitle title={supplierName(note.sid) + '　' + note.no}>
          {done && note.reviewed && (
            <button className="primary" onClick={report}>
              <ClipboardList />
              进入飞书填报
            </button>
          )}
          <Badge>{note.status}</Badge>
        </CardTitle>
        <div className="pad slipRow">
          <Photo file={note.file} label="送货单" />
          <dl className="noteFacts">
            {[
              ['送货日期', note.date],
              ['来源', note.source + '，' + note.entry],
              ['到货时间', note.stocked || '还没到'],
              ...(done && note.feishu && !note.feishu.error ? [['审核台账', syncState(note)]] : []),
              ['提交次数', note.versions.length + 1 + ' 次'],
            ].map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>
      {note.returned && (
        <section className="card returned">
          <div className="pad stack">
            <Tip warn>
              <b>
                {note.status === '待补材料' ? '还差材料' : note.returned.by + '退回'}，已等{' '}
                {waited(note.returned.at)}
              </b>
              <p className="reason">{note.returned.reason}</p>
            </Tip>
            <Sms note={note} />
          </div>
        </section>
      )}
      <section className="card">
        <CardTitle title={left.length ? left.length + ' 个问题没有处理' : '机审没有未处理的问题'} />
        <div className="pad stack">
          <MaterialGrid note={note} kind={kind} pick={pick} />
          {note.compared?.error ? (
            <Tip warn>
              没有和内部标准比对：{note.compared.error}
              <button
                className="link"
                onClick={() => save((d) => delete d.notes!.find((x) => x.id === note.id)!.compared)}
              >
                重新比对
              </button>
            </Tip>
          ) : (
            note.compared?.docs === 0 && (
              <Tip warn>
                标准库是空的，没有和内部标准比对
                <button className="link" onClick={() => go('standards')}>
                  去放标准
                </button>
              </Tip>
            )
          )}
          <div className="actions kindTabs">
            {(['', ...kinds] as const).map((k) => (
              <button key={k} className={kind === k ? 'secondary' : ''} onClick={() => pick(k)}>
                {k || '全部材料'}
                {k && left.some((i) => i.kind === k) && (
                  <b className="count">{left.filter((i) => i.kind === k).length}</b>
                )}
              </button>
            ))}
          </div>
          {sorted.map((l) => (
            <LineReview
              key={l.id}
              note={note}
              line={l}
              only={kind}
              remark={done ? undefined : remark}
              spot={note.status === '待人审' ? spot : undefined}
            />
          ))}
          {kind && !note.lines.some((l) => needed(l).includes(kind) || proofOf(l, kind)) && (
            <p className="muted">这张单的商品都不用交{kind}</p>
          )}
        </div>
      </section>
      <section className="card inspectActions">
        <span className="muted">
          {done
            ? '通过时间 ' +
              note.reviewed?.at +
              (note.reviewed?.remark && '，' + note.reviewed.remark)
            : left.length
              ? '每个问题要么写核实依据，要么退回，才能结束'
              : '请看过图片再通过'}
        </span>
        <div className="actions">
          <button className="link" onClick={() => show('处理记录')}>
            处理记录
          </button>
          {note.record ? (
            <a href={note.record} target="_blank" rel="noreferrer">
              飞书文档
            </a>
          ) : (
            <button onClick={record}>
              <FileText />
              写成飞书文档
            </button>
          )}
          {!note.stocked && (
            <button
              onClick={() => change(arrive, '货到了' + (owed(note) ? '，已提醒供应商补材料' : ''))}
            >
              <PackageCheck />
              货到了
            </button>
          )}
          {owed(note) && (
            <button
              onClick={() =>
                change(
                  (n, at) => n.notices.push({ at, text: smsText(n) }),
                  '再次提醒供应商（模拟短信）',
                )
              }
            >
              <BellRing />
              再催一次
            </button>
          )}
          {!done && (
            <>
              {note.status === '待人审' && (
                <button
                  className="danger"
                  onClick={() => {
                    setText(suggestion())
                    show('退回给供应商')
                  }}
                >
                  <RotateCcw />
                  退回
                </button>
              )}
              <button
                className="primary"
                disabled={left.length > 0}
                onClick={() => {
                  setText('')
                  show('审核通过')
                }}
              >
                <Check />
                通过
              </button>
            </>
          )}
        </div>
      </section>
      {modal === '处理记录' ? (
        <Modal title={modal} close={() => show('')}>
          {db.logs
            .filter((l) => l.entity === note.id)
            .map((l, i) => (
              <p key={i}>
                {l.time}　{l.actor}　{l.action}
              </p>
            ))}
          {note.versions.map((v, i) => (
            <div className="docBox" key={i}>
              <b>第 {i + 1} 次提交的材料</b>
              <p className="reason">
                {v.lines
                  .map(
                    (l) =>
                      l.name +
                      '：' +
                      (l.proofs.map((p) => p.kind + ' ' + p.no + '，' + p.date).join('；') ||
                        '没有材料'),
                  )
                  .join('\n')}
              </p>
            </div>
          ))}
        </Modal>
      ) : (
        modal && (
          <Modal title={modal} close={() => show('')}>
            <Field
              label={modal === '审核通过' ? '说明（可不填）' : '要供应商改什么（供应商会看到）'}
            >
              <textarea rows={5} value={text} onChange={(e) => setText(e.target.value)} />
            </Field>
            {modal === '审核通过' && <Tip>通过后进入飞书验收填报，核对明细后再提交。</Tip>}
            <button
              className="primary"
              disabled={modal !== '审核通过' && !text.trim()}
              onClick={() => finish(modal === '审核通过')}
            >
              {modal === '审核通过' ? '确认通过' : '退回并通知供应商'}
            </button>
          </Modal>
        )
      )}
    </div>
  )
}

// 问题对应的标准条文：超限的取限量出处，其余取查到的相关条文
const citeOf = (note: Note, i: Issue): Cite | undefined =>
  i.key.includes('|limit|')
    ? note.compared?.items.find(
        (c) => c.line === i.line && c.kind === i.kind && i.key.endsWith('|' + c.item),
      )?.cite
    : note.compared?.basis[i.key]

function LineReview({
  note,
  line: l,
  only,
  remark,
  spot,
}: {
  note: Note
  line: Line
  only: Kind | ''
  remark?: (i: Issue, v: string) => void
  spot?: (l: Line, k: Kind, rule: string) => void
}) {
  const group = members(note.lines, l)
  const issues = note.issues.filter((i) => i.line === l.id)
  const slots = [...new Set([...needed(l), ...l.proofs.map((p) => p.kind)])].filter(
    (k) => !only || k === only,
  )
  const general = only ? [] : issues.filter((i) => !i.kind)
  if (!slots.length && !general.length) return null
  const show = (i: Issue) => (
    <IssueRow
      key={i.key}
      issue={i}
      name={l.name}
      remark={remark}
      cite={citeOf(note, i)}
      sid={note.sid}
      maker={i.kind && proofOf(l, i.kind)?.maker}
    />
  )
  return (
    <div className={'noteLine ' + (open(issues).length ? 'bad' : '')}>
      <div className="lineHead">
        <b>{group.length > 1 ? labelFor(group) + ' · 共用两证' : l.name || '未填品名'}</b>
        <span>
          {l.cat && l.cat + '　'}
          {group.length > 1
            ? group.map((r) => r.name + ' ' + r.qty + r.unit).join('、')
            : l.spec + '　' + l.qty + ' ' + l.unit}
          {l.made && '　' + l.made + ' 生产'}
        </span>
      </div>
      {general.map(show)}
      {slots.map((k) => {
        const proof = proofOf(l, k)
        const state = slotState(l, k, note.issues)
        const mine = issues.filter((i) => i.kind === k)
        const past = mine.find((i) => i.past)?.past
        const compared = note.compared?.items.filter((i) => i.line === l.id && i.kind === k)
        return (
          <div className={'slot ' + (open(mine).length ? 'bad' : '')} key={k}>
            <div className="lineHead">
              <b>{k}</b>
              <Badge plain tone={slotTone[state]}>
                {state}
              </Badge>
            </div>
            <Standard list={points(l, k, note.issues, { compared: note.compared })} />
            {mine.map(show)}
            {proof && past ? (
              <div className="compare">
                {(
                  [
                    ['以前交的，送货单 ' + past.note, past.proof, proof],
                    ['这次交的', proof, past.proof],
                  ] as const
                ).map(([title, a, b]) => (
                  <div key={title}>
                    <b>{title}</b>
                    <Photo file={a.file} label={title} />
                    <ProofFacts proof={a} other={b} />
                  </div>
                ))}
              </div>
            ) : (
              proof && (
                <div className="proofRow">
                  <Photo file={proof.file} label={k} />
                  <ProofFacts proof={proof} />
                </div>
              )
            )}
            {!!compared?.length && <CompareTable items={compared} />}
            {proof && spot && (
              <select
                className="spot"
                aria-label={'看图发现问题 ' + l.name + k}
                value=""
                onChange={(e) => spot(l, k, e.target.value)}
              >
                <option value="">看图发现别的问题…</option>
                {spotted.map(([r, text]) => (
                  <option key={r} value={r}>
                    {text}
                  </option>
                ))}
              </select>
            )}
          </div>
        )
      })}
    </div>
  )
}

// 以前同类问题怎么处理的
function Before({ cases }: { cases: Case[] }) {
  return (
    <details className="cases">
      <summary>以前怎么处理的（{cases.length}）</summary>
      {cases.map((c) => (
        <p key={c.id}>
          {c.end}：{c.text}。{c.say}
        </p>
      ))}
    </details>
  )
}
// 确认过一次就记进档案，下次这家再交同一个厂的材料直接通过这一项
function KnowMaker(p: { sid: string; maker: string; done: (basis: string) => void }) {
  const { db, save } = useApp()
  const [basis, set] = useState('')
  const who = { name: supplierName(p.sid), facts: db.archive || [] }
  const known = knows(who, p.sid, p.maker)
  return (
    <div className="knowForm">
      <input
        aria-label="凭什么确认有关系"
        placeholder="有关系的话写凭什么，比如：看过授权书"
        value={basis}
        onChange={(e) => set(e.target.value)}
      />
      <button
        className="secondary"
        disabled={!basis.trim()}
        onClick={() => {
          if (!known)
            save((d) => {
              const at = now()
              const id = 'f-' + Date.now().toString(36)
              const { sid, maker: name } = p
              d.archive = [{ id, type: '货源', at, sid, name, basis }, ...(d.archive || [])]
            })
          p.done(basis.trim())
        }}
      >
        有关系，记进档案
      </button>
    </div>
  )
}
function IssueRow({
  issue: i,
  name,
  remark,
  cite,
  sid,
  maker,
}: {
  issue: Issue
  name: string
  cite?: Cite
  remark?: (i: Issue, v: string) => void
  sid: string
  maker?: string
}) {
  const { db } = useApp()
  const before = i.level === '疑点' ? similar(db.archive || [], i) : []
  return (
    <div className="issue">
      <p>
        <Badge plain tone={{ 提示: 'blue', 疑点: 'orange', 待补: 'orange', 退回: 'red' }[i.level]}>
          {i.level}
        </Badge>
        {i.text}
      </p>
      {cite && <Clause cite={cite} />}
      {before.length > 0 && <Before cases={before} />}
      {remark && ruleOf(i) === 'maker' && maker && !i.remark && (
        <KnowMaker sid={sid} maker={maker} done={(basis) => remark(i, '已登记货源：' + basis)} />
      )}
      {i.level !== '提示' &&
        (remark ? (
          <input
            aria-label={'核实结论 ' + name}
            placeholder="核实后没有问题，写下依据，比如：已看过原件"
            value={i.remark || ''}
            onChange={(e) => remark(i, e.target.value)}
          />
        ) : (
          i.remark && <p className="muted">核实：{i.remark}</p>
        ))}
    </div>
  )
}

function Sheet({ notes }: { notes: Note[] }) {
  const { save } = useApp()
  notes = notes.filter((n) => n.status === '已通过' && n.reviewed)
  const rows = notes.flatMap((n) =>
    tableRows(n, supplierName(n.sid)).map((r) => ({ ...r, note: n })),
  )
  const failed = notes.filter((n) => syncState(n) === '未写入')
  const [status, setStatus] = useState<Status>()
  const [problem, setProblem] = useState<{ message: string; link?: string }>()
  const refresh = () => call<Status>('status').then(setStatus, () => {})
  useEffect(() => {
    refresh()
  }, [])
  const retry = () => save((d) => d.notes!.forEach((n) => n.feishu?.error && delete n.feishu))
  // 用已登录的飞书命令行工具新建一张自己的表，不碰正在用的表
  const build = () =>
    call('feishu/table', { columns }).then(
      () => {
        setProblem(undefined)
        refresh()
        retry()
      },
      (e: Error & { link?: string }) => setProblem(e),
    )
  return (
    <section className="card">
      <CardTitle title="审核台账 · 独立于验收填报">
        {status?.table && (
          <a href={status.table} target="_blank" rel="noreferrer">
            打开飞书表格
          </a>
        )}
        {status?.cli && !status.feishu && (
          <button className="secondary" onClick={build}>
            新建飞书表格
          </button>
        )}
        <button
          onClick={() =>
            exportCsv('送货单明细', [columns, ...rows.map((r) => columns.map((c) => r.fields[c]))])
          }
        >
          <Download />
          导出 CSV
        </button>
        {failed.length > 0 && (
          <button className="primary" onClick={retry}>
            <RefreshCw />
            重新写入
          </button>
        )}
      </CardTitle>
      <div className="pad stack">
        {problem && (
          <Tip warn>
            {problem.message}
            {problem.link && (
              <a href={problem.link} target="_blank" rel="noreferrer">
                　去飞书后台开通
              </a>
            )}
          </Tip>
        )}
        {failed.length > 0 ? (
          <Tip warn>
            有 {failed.length} 张送货单没有写进飞书：{failed[0].feishu!.error}。审核不受影响。
          </Tip>
        ) : (
          <Tip>一个商品一行，只记录已通过的送货单。要填报验收结果，请到「已通过」选择送货单。</Tip>
        )}
        <div className="table sheet">
          <table>
            <thead>
              <tr>
                <th>写入状态</th>
                {columns.map((c) => (
                  <th key={c}>{c}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key}>
                  <td>
                    <Badge
                      plain
                      tone={{ 已写入: 'green', 未写入: 'red', 写入中: 'gray' }[syncState(r.note)]}
                    >
                      {syncState(r.note)}
                    </Badge>
                  </td>
                  {columns.map((c) => (
                    <td key={c} title={r.fields[c]}>
                      {r.fields[c]}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  )
}
