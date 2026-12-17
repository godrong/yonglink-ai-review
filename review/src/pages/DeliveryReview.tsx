import { useEffect, useMemo, useState, useRef } from 'react'
import {
  ArrowLeft,
  Check,
  ChevronRight,
  ClipboardList,
  Download,
  FileText,
  Plus,
  Search,
  TriangleAlert,
} from 'lucide-react'
import { Badge, Empty, Modal, readFile, useApp } from '../ui'
import { site } from '../data/model'
import { samplePath } from '../data/samples'
import {
  forReview,
  localDeliveries,
  reportId,
  type Attachment,
  type Delivery,
  type ReportRow,
} from '../data/deliveryReview'
import { DocumentPreview } from './ReviewPreview'
import Inspect from './Inspect'
import CorrectionBox from './CorrectionBox'
import { readMemory } from '../data/corrections'
import OrderProgress from './OrderProgress'
import type { ReportCheck as Finding, ReportChecks as Findings } from '../data/receiving'
import '../styles/delivery-review.css'

const examples: Delivery[] = JSON.parse(
  document.getElementById('delivery-examples')?.textContent || '[]',
)
const linkedDemo = document.documentElement.hasAttribute('data-work-demo')
const historical = linkedDemo ? [] : examples
// 已找到的同名报告只作对照。没有供应商提交的附件时，缺件状态不变。
function withCandidates(entry: Delivery) {
  const sample = examples.find((s) => s.no === entry.no && s.supplier === entry.supplier)
  if (!sample || !entry.order) return entry
  const rows = entry.rows.map((row) => {
    const candidate = sample.rows.find(
      (c) =>
        c.line === Number(row.lineId) &&
        c.product.replace(/\s/g, '') === row.product.replace(/\s/g, ''),
    )
    if (!candidate || (row.page && row.page !== candidate.page)) return row
    const link = { page: candidate.page, line: candidate.line, lineBox: candidate.lineBox }
    if (!row.missing) return { ...row, ...link }
    return {
      ...row,
      ...link,
      image: candidate.image,
      doc: candidate.doc,
      box: candidate.box,
      note: '候选材料，供应商尚未提交。' + candidate.note,
    }
  })
  return { ...entry, rows, code: sample.code }
}
const storage = 'yl-delivery-pairs-v1'
const rowKey = (n: Delivery, r: ReportRow) => JSON.stringify([n.source, n.id, r.id])
function saved(): Findings {
  try {
    return JSON.parse(localStorage.getItem(storage) || '{}')
  } catch {
    return {}
  }
}
function blank(row: ReportRow): Finding {
  return {
    decision: '待核对',
    comment: '',
    product: row.product,
    number: row.number || '',
    date: row.date || '',
  }
}
function Preview({ attachment: a }: { attachment?: Attachment & { lineZoom?: boolean } }) {
  const [url, set] = useState('')
  const [error, fail] = useState(false)
  const key = a?.doc?.key
  const name = a?.file?.name || a?.doc?.name || ''
  useEffect(() => {
    if (a?.image || (!a?.file && !key)) return
    if (key?.startsWith(samplePath)) {
      set(document.getElementById('sample-' + key)?.textContent || site(key))
      return
    }
    let live = true,
      link = ''
    const data = a?.file ? Promise.resolve(a.file) : readFile(key!)
    data
      .then((f) => {
        if (live) {
          link = URL.createObjectURL(f)
          set(link)
        }
      })
      .catch(() => live && fail(true))
    return () => {
      live = false
      if (link) URL.revokeObjectURL(link)
    }
  }, [a?.file, a?.image, key])
  if (!a?.image && !url)
    return (
      <div className="card drNone">
        <FileText />
        {error ? '文件无法读取' : key || a?.file ? '正在读取材料…' : a?.note || '未附原件'}
      </div>
    )
  return (
    <DocumentPreview
      initialZoom={a?.lineZoom ? 175 : 100}
      pages={[
        {
          page: 1,
          file: name,
          image: a?.image || '',
          url,
          pdf: !a?.image && /\.pdf$/i.test(name),
          box: a?.box,
          note: a?.note || '请对照送货单核对品名、规格和批次。',
        },
      ]}
    />
  )
}

export default function DeliveryReview() {
  const { db, id, go, notify, save: update } = useApp()
  const [selected, pick] = useState(id.startsWith('order:') ? id.slice(6) : '')
  const [reportId, choose] = useState('')
  const [local, setLocal] = useState<Delivery[]>([])
  const [archive, setArchive] = useState(false)
  const [includeDemo, toggleDemo] = useState(!examples.length)
  const scroll = useRef<HTMLDivElement>(null)
  const [query, search] = useState('')
  const [slip, showSlip] = useState(false)
  const [page, setPage] = useState(0)
  const [modal, show] = useState<'import' | 'decision' | ''>('')
  const [records, record] = useState(saved)
  const [focus, open] = useState(false)
  const [draft, edit] = useState<Finding>()
  const editing = useRef('')
  useEffect(() => {
    localDeliveries()
      .then(setLocal)
      .catch(() => notify('无法读取本机导入的送货单'))
  }, [])
  const submitted = useMemo(() => (db.notes || []).map(forReview).map(withCandidates), [db.notes])
  const work = submitted.filter((n) => includeDemo || n.source !== '演示单据' || n.id === selected)
  const all = archive ? [...local, ...historical] : work
  const result = (n: Delivery, r: ReportRow) =>
    n.order ? n.order.checks?.[r.id] : records[rowKey(n, r)]
  const changeList = (showArchive: boolean) => {
    setArchive(showArchive)
    pick('')
    choose('')
    showSlip(false)
    setPage(0)
    search('')
    open(false)
  }
  const list = all.filter((n) =>
    [
      n.id,
      n.no,
      n.code,
      n.supplier,
      ...n.rows.flatMap((r) => [r.product, r.number, r.file?.name, r.doc?.name]),
    ]
      .join(' ')
      .toLowerCase()
      .includes(query.toLowerCase().trim()),
  )
  const note = list.find((n) => n.id === selected) || list[0]
  const matches = note?.rows.filter((r) =>
    [r.product, r.number, r.file?.name, r.doc?.name]
      .join(' ')
      .toLowerCase()
      .includes(query.toLowerCase().trim()),
  )
  const rows = matches?.length ? matches : note?.rows || []
  const row = rows.find((r) => r.id === reportId) || rows[0]
  useEffect(() => {
    if (scroll.current) scroll.current.scrollTop = 0
  }, [query, note?.id])
  const verdict = row && result(note, row)
  const slips = note?.slips || []
  const slipIndex = page || row?.page || 1
  const picture = slips[slipIndex - 1] || slips[0]
  const total = note?.rows.reduce((sum, r) => sum + (r.amount || 0), 0)
  const onPage = slipIndex === row?.page
  const currentSlip = picture && {
    ...picture,
    lineZoom: onPage && !!row.lineBox,
    box: onPage ? row?.lineBox : undefined,
    note: onPage
      ? row.line
        ? '第 ' +
          slipIndex +
          ' 页 · 第 ' +
          row.line +
          ' 行 ' +
          row.product +
          '。手写备注需核对含义。'
        : '第 ' + slipIndex + ' 页 · ' + row.product
      : '送货单第 ' + slipIndex + ' 页。请选择对应的商品行。',
  }
  const visibleRow = note?.source === '本机测试'
  const onlySlip = !!row?.missing && !row.image && !row.doc && !row.file
  const previewSlip = (slip || onlySlip) && !!picture
  const count = (n: Delivery) => n.rows.filter((r) => !r.missing).length
  const finished = (n: Delivery) =>
    n.rows.filter((r) => !r.missing && ['对应', '不对应'].includes(result(n, r)?.decision || ''))
      .length
  const select = (n: Delivery) => {
    pick(n.id)
    choose('')
    setPage(0)
    showSlip(false)
    open(true)
  }
  if (id && !id.startsWith('order:'))
    return (
      <>
        <button
          className="link drReturn"
          onClick={() => go('review-notes', id === 'queue' ? '' : 'order:' + id)}
        >
          <ArrowLeft />
          按单核对报告
        </button>
        <Inspect />
      </>
    )
  const close = () => show('')
  const currentKey = row ? rowKey(note, row) : ''
  const stale = editing.current !== currentKey || note?.order?.status === '已通过'
  const save = () => {
    if (!draft || stale || !row || row.missing) return
    if (note.order) {
      update(
        (d) => {
          const ticket = d.notes?.find((x) => x.id === note.id)
          if (
            !ticket ||
            ticket.status === '已通过' ||
            ticket.versions.length !== note.order!.versions.length
          )
            return
          ticket.checks ||= {}
          ticket.checks[row.id] = draft
        },
        '品控人员核对材料 · ' + row.product + ' · ' + draft.decision,
        note.id,
      )
      close()
      return
    }
    try {
      const next = { ...saved(), [rowKey(note, row)]: draft }
      localStorage.setItem(storage, JSON.stringify(next))
      record(next)
      close()
      notify('本机已保存核对结果')
    } catch {
      notify('保存失败，请检查浏览器存储空间')
    }
  }
  const download = () => {
    let edits
    try {
      edits = readMemory()
    } catch {
      notify('纠错记忆无法读取，请先检查本机存储')
      return
    }
    const pairs = all.flatMap((n) =>
      n.rows.map((r) => ({
        work_order_id: n.order?.id || null,
        status: n.order?.status,
        submission: n.order && n.order.versions.length + 1,
        delivery_id: n.id,
        delivery_no: n.no,
        source: n.source,
        report_id: r.missing ? null : r.id,
        missing: !!r.missing,
        report_file: r.missing ? '' : r.file?.name || r.doc?.name || '',
        slip_files: n.slips?.map((s) => s.file?.name || s.doc?.name),
        line: r.lineId || r.line,
        page: r.page,
        product: r.product,
        amount: r.amount,
        code: n.code,
        kind: r.kind,
        review: result(n, r) || null,
        corrections: edits.filter((x) => x.documentId === rowKey(n, r) && x.owner === n.supplier),
      })),
    )
    const a = document.createElement('a')
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(pairs, null, 2)], { type: 'application/json' }),
    )
    a.download = '送货单与报告核对记录.json'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 3000)
  }
  return (
    <div className={'notePage rvWork drWork' + (focus && note ? ' rvFocused' : '')}>
      <div className="rvHeading flex">
        <div>
          <h1>送货单审核</h1>
          <div className="rvMeta">
            <button className="link" aria-pressed={!archive} onClick={() => changeList(false)}>
              供应商工单 {work.length}
            </button>
            <i />
            <button className="link" aria-pressed={archive} onClick={() => changeList(true)}>
              历史材料 {local.length + historical.length}
            </button>
          </div>
        </div>
        <div className="actions">
          {!archive && note?.order && (
            <button className="primary" onClick={() => go('review-notes', note.id)}>
              <ClipboardList />
              整单处理
            </button>
          )}
          <button onClick={download}>
            <Download />
            导出核对记录
          </button>
          {archive && (
            <button onClick={() => show('import')}>
              <Plus />
              导入送货单
            </button>
          )}
        </div>
      </div>
      <div className="rvColumns">
        <section className="card rvQueue">
          <div className="rvFilters">
            <h2>
              {archive ? '历史材料' : '工单清单'} <small>{list.length}</small>
            </h2>
            <label className="rvSearch">
              <Search />
              <input
                type="search"
                aria-label="搜索送货单"
                value={query}
                placeholder={archive ? '单号、供应商或商品' : '工单号、单号或商品'}
                onChange={(e) => {
                  search(e.target.value)
                  choose('')
                  setPage(0)
                  showSlip(false)
                }}
              />
            </label>
          </div>
          <div className="rvList">
            {list.map((n) => (
              <button key={n.id} aria-current={n === note} onClick={() => select(n)}>
                <div className="flex">
                  <b>{n.no}</b>
                  <Badge
                    tone={
                      n.order?.status === '已通过'
                        ? 'green'
                        : n.order?.status === '待人审'
                          ? 'blue'
                          : 'orange'
                    }
                  >
                    {n.order?.status || n.source}
                  </Badge>
                </div>
                {n.order && <small className="orderId">工单号 {n.id}</small>}
                <span className="rvSubject">{n.supplier}</span>
                <small>
                  {n.date}　·　
                  {n.order
                    ? '已交 ' +
                      count(n) +
                      ' 份' +
                      (n.rows.length > count(n)
                        ? '，待补 ' + (n.rows.length - count(n)) + ' 份'
                        : '')
                    : count(n) + (n.source === '本机测试' ? ' 份候选' : ' 份材料')}
                </small>
              </button>
            ))}
            {!list.length && (
              <Empty
                text={
                  !query && !archive
                    ? '供应商提交送货单后，工单会自动显示在这里。'
                    : '没有匹配的送货单'
                }
              />
            )}
            {!archive && submitted.some((n) => n.source === '演示单据') && (
              <button
                className="link drDemo"
                onClick={() => {
                  toggleDemo(!includeDemo)
                  pick('')
                  search('')
                  showSlip(false)
                  setPage(0)
                  choose('')
                }}
              >
                {includeDemo ? '隐藏演示单据' : '显示演示单据'}
              </button>
            )}
          </div>
        </section>
        {note && (
          <div className="rvReading">
            <section className="card rvDetail">
              <div className="rvBar flex">
                <button className="link rvBack" onClick={() => open(false)}>
                  <ArrowLeft />
                  清单
                </button>
                {note.order && (
                  <button
                    className="link drMobileProcess"
                    onClick={() => go('review-notes', note.id)}
                  >
                    整单处理
                  </button>
                )}
                <b>{note.no}</b>
                <span>
                  {note.order && !count(note)
                    ? '待补 ' + note.rows.length + ' 份材料'
                    : '已核对 ' + finished(note) + ' / ' + count(note)}
                </span>
              </div>
              <div className="rvBody" key={note.id}>
                <div className="flex">
                  <h2>{note.supplier}</h2>
                  {slips.length > 0 && !onlySlip && (
                    <button
                      className="link"
                      onClick={() => {
                        setPage(0)
                        showSlip(!slip)
                      }}
                    >
                      <FileText />
                      {slip ? '查看报告' : '送货单原件'}
                    </button>
                  )}
                </div>
                <div className="rvMeta">
                  {note.date} <i />{' '}
                  {note.code ? '条码 ' + note.code : note.order ? note.source : 'ID　' + note.id}
                  {note.total != null && (
                    <>
                      <i />
                      {slips.length} 页　¥{total.toLocaleString('zh-CN')}
                      {'　'}
                      {total === note.total ? '合计相符' : '合计不符'}
                    </>
                  )}
                </div>
                {note.order && <OrderProgress note={note.order} compact />}
                {visibleRow && <div className="drHint">按品名和规格检索的候选，批次尚未确认。</div>}
                {previewSlip && slips.length > 1 && (
                  <div className="drPages actions">
                    {slips.map((_, i) => (
                      <button
                        className={slipIndex === i + 1 ? 'secondary' : ''}
                        key={i}
                        onClick={() => setPage(i + 1)}
                      >
                        第 {i + 1} 页
                      </button>
                    ))}
                  </div>
                )}
                <div className="drSection flex">
                  <h3>{visibleRow ? '商品与候选材料' : '随货材料'}</h3>
                  <span>
                    {rows.length !== note.rows.length ? '匹配 ' + rows.length + ' 份 / ' : ''}
                    {note.order ? '已交' : '共'} {count(note)} 份
                    {note.rows.length > count(note) &&
                      ' · 缺 ' + (note.rows.length - count(note)) + ' 份'}
                  </span>
                </div>
                <div className="drRows" ref={scroll}>
                  {rows.map((r) => {
                    const v = result(note, r)
                    return (
                      <button
                        className="drRow"
                        key={r.id}
                        aria-pressed={row === r}
                        onClick={() => {
                          choose(r.id)
                          setPage(0)
                          showSlip(false)
                        }}
                      >
                        {r.line ? <strong>{String(r.line).padStart(2, '0')}</strong> : <FileText />}
                        <div>
                          <b>{v?.product || r.product || r.file?.name || '未填品名'}</b>
                          <small>
                            {r.line && !note.order
                              ? '第 ' +
                                r.page +
                                ' 页 · ¥' +
                                r.amount?.toLocaleString('zh-CN') +
                                ' · ' +
                                r.kind
                              : (r.image && r.missing ? '候选 · ' : '') +
                                r.kind +
                                '　' +
                                ((v ? v.number : r.number) || '')}
                          </small>
                        </div>
                        <Badge
                          tone={
                            r.missing || v?.decision === '不对应'
                              ? 'red'
                              : v?.decision === '对应'
                                ? 'green'
                                : 'gray'
                          }
                        >
                          {r.missing ? '缺件' : v?.decision || '待核对'}
                        </Badge>
                        <ChevronRight />
                      </button>
                    )
                  })}
                </div>
                {!row && <Empty text="这张送货单还没有材料" />}
                {row && (
                  <div className="drDetails">
                    <div className="drSection">
                      <h3>
                        {visibleRow ? '第 ' + row.line + ' 行 · 候选材料' : '报告与送货单核对'}
                      </h3>
                    </div>
                    <dl className="rvCompare">
                      {[
                        ['品名', verdict?.product || row.product],
                        ['报告编号', verdict ? verdict.number : row.number],
                        [row.dateLabel || '生产日期', verdict ? verdict.date : row.date],
                        ['报告信息', row.detail],
                        ['核对意见', verdict?.comment],
                      ].map(
                        ([key, value], i) =>
                          (i < 3 || value) && (
                            <div key={key}>
                              <dt>{key}</dt>
                              <dd>{value || '待确认'}</dd>
                            </div>
                          ),
                      )}
                    </dl>
                    {row.note && <p className="drNote">{row.note}</p>}
                    {slips.length > 0 &&
                      note.order?.status !== '已通过' &&
                      (!previewSlip || !row.page || onPage) && (
                        <CorrectionBox
                          key={JSON.stringify([currentKey, slipIndex])}
                          source={{
                            owner: note.supplier,
                            kind: '送货单',
                            documentId: currentKey,
                            itemId: note.no,
                            file: picture?.doc?.name || picture?.file?.name || note.no,
                            page: slipIndex,
                            line: row.line || Number(row.lineId) || undefined,
                          }}
                          fields={{
                            手写备注:
                              row.note?.match(
                                /手写(?:备注)?(?:疑为)?\s*(\d{1,2}[.\/-]\d{1,2})/,
                              )?.[1] || '',
                          }}
                        />
                      )}
                  </div>
                )}
              </div>
              <div className="rvDecision flex">
                {slips.length > 0 && !onlySlip ? (
                  <button
                    className="link"
                    onClick={() => {
                      setPage(0)
                      showSlip(!slip)
                    }}
                  >
                    {previewSlip ? '对照报告' : '对照送货单'}
                  </button>
                ) : (
                  <span>{note.order ? '工单材料复核' : '仅记录对应关系'}</span>
                )}
                <div className="actions">
                  {(['不对应', '对应'] as const).map((d, i) => (
                    <button
                      key={d}
                      disabled={!row || row.missing || note.order?.status === '已通过'}
                      className={i ? 'primary' : 'danger'}
                      onClick={() => {
                        editing.current = currentKey
                        edit({ ...(verdict || blank(row)), decision: d })
                        show('decision')
                      }}
                    >
                      {i ? <Check /> : <TriangleAlert />}
                      {i ? '确认对应' : '不对应'}
                    </button>
                  ))}
                </div>
              </div>
            </section>
            <Preview
              key={JSON.stringify([note.id, previewSlip, slipIndex, row?.id])}
              attachment={previewSlip ? currentSlip : row}
            />
          </div>
        )}
      </div>
      {modal === 'import' && (
        <ImportDelivery
          all={[...local, ...historical, ...submitted]}
          close={close}
          done={(n, all) => {
            changeList(true)
            setLocal(all)
            search('')
            select(n)
            close()
          }}
        />
      )}
      {modal === 'decision' && draft && (
        <Modal title={'核对报告 · ' + (note?.no || '')} close={close}>
          {stale && <div role="alert">工单已变更，请关闭后重新核对。</div>}
          <div>当前选择「{draft.decision}」。请照原件修正下列字段，无法确认的字段留空。</div>
          {(['product', 'number', 'date', 'comment'] as const).map((k, i) => (
            <label className="drField" key={k}>
              {['品名', '报告编号', row?.dateLabel || '生产日期', '核对意见'][i]}
              <input value={draft[k]} onChange={(e) => edit({ ...draft, [k]: e.target.value })} />
            </label>
          ))}
          <button
            className="primary"
            disabled={stale || (draft.decision === '不对应' && !draft.comment.trim())}
            onClick={save}
          >
            保存核对结果
          </button>
          {draft.decision === '不对应' && <small>请在核对意见写明不对应的原因。</small>}
        </Modal>
      )}
    </div>
  )
}

function ImportDelivery({
  all,
  close,
  done,
}: {
  all: Delivery[]
  close: () => void
  done: (n: Delivery, list: Delivery[]) => void
}) {
  const [error, fail] = useState('')
  const [busy, wait] = useState(false)
  const accept = '.pdf,.jpg,.jpeg,.png,.webp'
  return (
    <Modal title="导入送货单和检测报告" close={close}>
      <form
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault()
          const form = new FormData(e.currentTarget)
          const text = (k: string) => String(form.get(k) || '').trim()
          const id = text('no')
          if (!id || !text('supplier')) return fail('请填写单号和供应商。')
          if (all.some((n) => n.id === id || n.no === id))
            return fail('该单号已存在，请核对后再导入。')
          const slips = form.getAll('slip') as File[]
          const files = form.getAll('reports') as File[]
          if (
            [...slips, ...files].some((f) => !f.size || !/\.(pdf|jpg|jpeg|png|webp)$/i.test(f.name))
          )
            return fail('请选择有效的 PDF 或图片。')
          wait(true)
          try {
            const seen = new Set<string>()
            for (const file of slips) {
              const hash = await reportId(file)
              if (seen.has(hash)) return fail('送货单照片重复，请移除重复页。')
              seen.add(hash)
            }
            const rows: ReportRow[] = []
            for (const file of files) {
              const key = await reportId(file)
              if (seen.has(key)) return fail('文件重复，请移除重复的送货单或报告。')
              seen.add(key)
              rows.push({
                id: key,
                file,
                product: '',
                kind: '检测报告',
                note: '请打开送货单原件对照，保存时填写核实后的字段。',
              })
            }
            const n: Delivery = {
              id,
              no: id,
              supplier: text('supplier'),
              date: text('date'),
              source: '本机导入',
              slips: slips.map((file) => ({ file })),
              rows,
            }
            done(n, await localDeliveries(n))
          } catch {
            fail('未能保存，请检查单号和浏览器可用空间。')
          } finally {
            wait(false)
          }
        }}
      >
        <p>
          一次导入一张送货单和对应的多份报告，仅保存在当前浏览器。请按实际单号填写，保留前导零。
        </p>
        <label className="drField">
          送货单号
          <input name="no" required />
        </label>
        <label className="drField">
          供应商
          <input name="supplier" required />
        </label>
        <label className="drField">
          送货日期
          <input type="date" name="date" required />
        </label>
        <label className="drField">
          送货单原件（多页可按顺序多选）
          <input type="file" multiple required name="slip" accept={accept} />
        </label>
        <label className="drField">
          检测报告（可多选）
          <input type="file" required multiple name="reports" accept={accept} />
        </label>
        {error && <p role="alert">{error}</p>}
        <button disabled={busy} className="primary">
          {busy ? '正在保存…' : '保存到本机'}
        </button>
      </form>
    </Modal>
  )
}
