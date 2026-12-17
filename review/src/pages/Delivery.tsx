import { PackagingOptions } from './FreshBatch'
import {
  displayNote,
  members,
  labelFor,
  freshSummary,
  separateReport,
  freshKinds,
  leaders,
} from '../data/fresh'
import { SlipPages, PageField, PageSummary } from './SlipPages'
import { productName } from '../data/productName'
import OrderProgress from './OrderProgress'
import { useEffect, useState } from 'react'
import { Camera, FilePlus2, LoaderCircle, Plus, QrCode, Send, Trash2 } from 'lucide-react'
import {
  useApp,
  Title,
  CardTitle,
  Modal,
  Field,
  Select,
  Note as Tip,
  Upload,
  Badge,
  Empty,
} from '../ui'
import { code, suppliers, type Doc } from '../data/model'
import {
  categories,
  dateName,
  hasItems,
  needed,
  proofOf,
  type Category,
  type Issue,
  type Kind,
  type Line,
  type Note,
  type Point,
  type Proof,
} from '../data/receiving'
import { owed } from '../data/chase'
import { call, type Status } from '../data/api'
import { DateInput, Photo, ProofFacts, Sms, Standard, waited } from './NoteParts'
import { PhoneQr } from './PhoneQr'
import { useNoteEditor } from './useNoteEditor'
import SlipPaste from './SlipPaste'
import { DeliveryNotice } from './QualificationFlow'
import SupplierPortal from './SupplierPortal'

export default function Delivery() {
  const { portal } = useApp()
  return portal ? (
    <SupplierPortal>
      <DeliveryPage />
    </SupplierPortal>
  ) : (
    <DeliveryPage />
  )
}
function DeliveryPage() {
  const { db, save, id, go, portal } = useApp()
  const agent = !portal
  const all = db.notes || []
  const rank = (n: Note) => (owed(n) ? 0 : n.status === '待人审' ? 1 : 2)
  const mine = all
    .filter((n) => n.sid === db.sid)
    .sort((a, b) => rank(a) - rank(b) || b.updated.localeCompare(a.updated))
  const back = mine.filter((n) => owed(n))
  const note = mine.find((n) => n.id === id)
  return (
    <div className="notePage">
      <Title
        title={agent ? '代供应商上传' : '送货单提交'}
        sub={
          agent ? '替不用平台的供应商上传' : '先提交送货单建立工单，检测报告可以随单提交或稍后补交'
        }
      >
        {agent && (
          <>
            <span className="muted">替谁传</span>
            <Select
              label="供应商"
              list={suppliers.slice(0, 5).map((s, i) => [code('S', i + 1), s])}
              value={db.sid}
              onChange={(v) => {
                save((d) => (d.sid = v))
                go('delivery')
              }}
            />
          </>
        )}
      </Title>
      {back.length > 0 && !note && (
        <button className="noteTodo" onClick={() => go('delivery', back[0].id)}>
          <b>有 {back.length} 张送货单要处理</b>
          <span>
            {back[0].no} 已等 {waited(back[0].returned!.at)}，点这里处理
          </span>
        </button>
      )}
      <NoteWorkspace key={note?.id || 'new-' + db.sid} mine={mine} note={note} agent={agent} />
    </div>
  )
}

function NoteWorkspace({ mine, note, agent }: { mine: Note[]; note?: Note; agent: boolean }) {
  const { go } = useApp()
  const editor = useNoteEditor(note, agent)
  return (
    <>
      {' '}
      <DeliveryNotice agent={agent} {...editor.coverage} />{' '}
      <div className="split noteSplit">
        <section className="card noteList">
          <CardTitle title={agent ? '这家的送货单' : '我的送货单'}>
            <button className="link" onClick={() => go('delivery')}>
              <Plus />
              传新的
            </button>
          </CardTitle>
          {!agent && !note && <SlipPaste editor={editor} />}
          <div className="scrollList">
            {mine.map((n) => (
              <button
                className={'item ' + (n === note ? 'chosen' : '')}
                key={n.id}
                onClick={() => go('delivery', n.id)}
              >
                <span>
                  送货单 {n.no}
                  <small className="orderId">工单号 {n.id}</small>
                  <small>
                    {n.date}　{n.lines.map(productName).join('、')}
                  </small>
                </span>
                <Badge plain>{n.status}</Badge>
              </button>
            ))}
            {!mine.length && <Empty text="还没有交过送货单" />}
          </div>
        </section>
        {note && !owed(note) ? (
          <Sent note={displayNote(note)} />
        ) : (
          <Editor old={note && displayNote(note)} e={editor} />
        )}
      </div>
    </>
  )
}

function Sent({ note }: { note: Note }) {
  return (
    <section className="card">
      <CardTitle title={'送货单 ' + note.no}>
        <Badge>{note.status}</Badge>
      </CardTitle>
      <div className="pad stack">
        <Tip>
          {note.status === '待人审'
            ? '已提交，品控正在审核。需要修改时这里会有提醒，也会发短信。'
            : '审核通过，' + note.reviewed?.at}
        </Tip>
        <OrderProgress note={note} />
        <div className="orderShots">
          <Photo file={note.file} label="送货单" />
          {note.extraPages?.map((f, i) => (
            <Photo key={f.key} file={f} label={'送货单第 ' + (i + 2) + ' 页'} />
          ))}
        </div>
        {note.lines.map((l) => (
          <div className="noteLine" key={l.id}>
            <div className="lineHead">
              <b>{productName(l)}</b>
              <span>
                {l.qty} {l.unit}
                {l.made && '　' + l.made + ' 生产'}
              </span>
            </div>
            {members(note.lines, l).length > 1 && (
              <span className="freshDescription">
                {labelFor(members(note.lines, l))}共用以下两证
              </span>
            )}
            {l.freshOwner && (
              <span className="freshDescription">
                与{note.lines.find((x) => x.id === l.freshOwner)?.name}共用本批鲜肉两证
              </span>
            )}
            {l.proofs.map((proof) => (
              <div className="proofRow" key={proof.kind}>
                <Photo file={proof.file} label={proof.kind} />
                <div>
                  <b>{proof.kind}</b>
                  <ProofFacts proof={proof} />
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>
    </section>
  )
}

function Editor({ old, e }: { old?: Note; e: ReturnType<typeof useNoteEditor> }) {
  const { d, edit, reading, trouble, flagged, wrong } = e
  const [scan, qr] = useState(false)
  const [split, setSplit] = useState<Line>()
  const [qty, setQty] = useState('')
  const count = e.visible.filter((l) => l.cat === '原料' || l.cat === '冻品')
  const missing = count.filter((l) => !proofOf(l, '出厂检验报告')).length
  const canSplit = !!split && /^\d+(?:\.\d{1,6})?$/.test(qty) && +qty > 0 && +qty < +split.qty
  const factoryOnly = count.length > 0 && count.length === e.visible.length
  const [model, setModel] = useState('')
  useEffect(() => {
    call<Status>('status').then(
      (s) => setModel(s.model || ''),
      () => {},
    )
  }, [])
  return (
    <div className="stack">
      {split && (
        <Modal title={'拆分批次 · ' + split.name} close={() => setSplit(undefined)}>
          <p>
            当前共 {split.qty} {split.unit}
            。请输入另一批的数量，确认后分别填写生产日期并上传各批的出厂检验报告。
          </p>
          <Field label={'另一批数量（' + split.unit + '）'}>
            <input
              inputMode="decimal"
              value={qty}
              onChange={(event) => setQty(event.target.value)}
            />
          </Field>
          {canSplit && (
            <p>
              原批次保留 {Number((+split.qty - +qty).toFixed(6))} {split.unit}，另一批 {qty}{' '}
              {split.unit}。
            </p>
          )}
          <button
            className="primary"
            disabled={!canSplit || e.busy}
            onClick={() => {
              e.splitLine(split.id, qty)
              setSplit(undefined)
            }}
          >
            确认拆分
          </button>
        </Modal>
      )}
      {scan && <PhoneQr sid={d.sid} close={() => qr(false)} />}
      {old && <OrderProgress note={old} />}
      {old && (
        <section className="card returned">
          <CardTitle
            title={'送货单 ' + old.no + (old.status === '待补材料' ? ' 还差材料' : ' 需要修改')}
          >
            <span className="muted">已等 {waited(old.returned!.at)}</span>
          </CardTitle>
          <div className="pad stack">
            <Tip warn>
              <b>
                {old.status === '待补材料'
                  ? old.stocked
                    ? '货已经到了，请尽快补上'
                    : '还差这些材料'
                  : old.returned!.by + '退回'}
              </b>
              <p className="reason">{old.returned!.reason}</p>
            </Tip>
            <Sms note={old} />
            <div>
              <button className="secondary" onClick={() => qr(true)}>
                <QrCode />
                手机扫码修改
              </button>
            </div>
          </div>
        </section>
      )}
      <section className="card">
        <CardTitle title={old ? '送货单' : '第 1 步　传送货单'}>
          {d.lines.length > 0 && (
            <Badge plain tone={/^(AI|本机)/.test(d.entry) ? 'green' : 'gray'}>
              {d.entry}
            </Badge>
          )}
        </CardTitle>
        <div className="pad stack">
          {!old && (
            <div className="actions">
              {!e.busy && (
                <Upload label="上传送货单" accept="image/*" change={(f) => e.loadSlip(f)} />
              )}
              <button className="secondary" onClick={() => qr(true)}>
                <QrCode />
                手机扫码上传
              </button>
              {e.loadSampleSlip && (
                <button className="secondary" disabled={e.busy} onClick={e.loadSampleSlip}>
                  <FilePlus2 />
                  用演示送货单
                </button>
              )}
              <button
                disabled={e.busy}
                onClick={e.addLine}
                title={e.activePage ? '添加到所选页' : '默认添加到首页'}
              >
                <Plus />
                手工添加商品
              </button>
            </div>
          )}
          {reading('slip') && (
            <p className="reading">
              <LoaderCircle className="spin" />
              正在识别送货单，通常几秒钟
            </p>
          )}
          {trouble.slip && <Tip warn>{trouble.slip}</Tip>}
          {e.unread && !old && (
            <div className="actions">
              <Photo file={e.unread} label="待录入的新送货单" />
              <button
                className="secondary"
                disabled={e.busy}
                onClick={() => {
                  if (
                    e.unread &&
                    window.confirm(
                      '用新图片替换当前草稿？原草稿中的单号、商品和附件将清空，已提交工单不受影响。',
                    )
                  )
                    e.manualSlip(e.unread)
                }}
              >
                用新图片手工录入
              </button>
            </div>
          )}
          {(d.file || d.lines.length > 0) && (
            <div className="slipRow">
              <div className="grid2">
                <Field label="送货单号">
                  <input
                    readOnly={!!old}
                    value={old?.no ?? d.no}
                    onChange={(e) => edit((n) => (n.no = e.target.value))}
                  />
                </Field>
                <Field label="送货日期">
                  <DateInput value={d.date} set={(v) => edit((n) => (n.date = v))} />
                </Field>
              </div>
            </div>
          )}
          {d.file && (
            <SlipPages e={e} locked={!!old}>
              {!e.busy && <Upload label="添加同单续页" accept="image/*" change={e.appendPage} />}
            </SlipPages>
          )}
          {e.existing && (
            <div className="pageSummary">
              <b>此单已建单 · {e.existing.status}</b>
              <span>当前草稿已保留</span>
              <button className="link" onClick={e.openExisting}>
                打开已有工单
              </button>
            </div>
          )}
          {!old && !e.existing && !!d.lines.length && (
            <div className="orderStart">
              <span>本单共 {d.lines.length} 项。提交后生成唯一工单号，后续补交沿用此号。</span>
              <button className="primary" disabled={e.busy} onClick={e.submit}>
                <Send />
                提交送货单并建单
              </button>
            </div>
          )}
          {!old && model && d.file && !reading('slip') && (
            <p className="muted">
              认得不对？
              <button className="link" onClick={() => e.loadSlip(d.file!, true)}>
                换外挂模型重认
              </button>
              图片会发到外部的 {model}，只能用演示样本。重认会重填商品
            </p>
          )}
          {!d.file && !d.lines.length && !reading('slip') && (
            <div className="dropHint">
              <Camera size={30} />
              拍清楚整张送货单，单号、品名、数量都要看得见
              <small>演示阶段只用自己造的样本，不要传真实单据</small>
            </div>
          )}
        </div>
      </section>
      {d.lines.length > 0 && (
        <section className="card">
          <CardTitle title={old ? '改有问题的商品' : '第 2 步　核对商品，附上材料'}>
            {e.loadSamples && !factoryOnly && (
              <button className="secondary" disabled={e.busy} onClick={e.loadSamples}>
                <FilePlus2 />
                {old ? '换成正确的演示材料' : '附上演示材料'}
              </button>
            )}
          </CardTitle>
          <div className="pad stack">
            {(e.pages.length > 1 || e.activePage) && <PageSummary e={e} />}
            {(!old || d.lines.some((l) => !l.cat)) && (
              <div className="wholeSlip">
                <b>整单共 {d.lines.length} 项</b>
                {(['原料', '冻品'] as const).map((cat) => (
                  <button
                    key={cat}
                    disabled={e.busy || d.lines.every((l) => l.cat === cat)}
                    onClick={() =>
                      edit((n) =>
                        n.lines.forEach((l) => {
                          l.cat = cat
                        }),
                      )
                    }
                  >
                    {d.lines.every((l) => l.cat === cat) ? '全部为' + cat : '整单设为' + cat}
                  </button>
                ))}
              </div>
            )}
            {count.length > 0 && (
              <div className="factoryNotice">
                <b>
                  出厂检验报告 ·{' '}
                  {missing ? '待补 ' + missing + ' 项' : '已上传 ' + count.length + ' 项'}
                </b>
                <span>
                  原料、冻品和预包装食品按商品分别上传。同一商品有多个批次时，先拆分批次。
                </span>
              </div>
            )}
            {leaders(d.lines).map((l) => {
              const group = members(d.lines, l)
              if (!group.some((x) => e.visible.some((y) => x.id === y.id))) return null
              return (
                <section className="freshBatch deliveryProduct" key={'batch-' + l.id}>
                  <div className="freshHeader">
                    <b>{labelFor(group)}</b>
                    <span>两证各传一次</span>
                    <strong>已上传 {freshKinds.filter((k) => proofOf(l, k)).length} / 2</strong>
                  </div>
                  <div className="freshDescription">{freshSummary(group)}</div>
                  <div className="freshDate">
                    本批生产日期
                    <DateInput
                      value={l.made}
                      set={(v) =>
                        edit((n) =>
                          n.lines.forEach((x) => {
                            if (group.some((y) => y.id === x.id)) x.made = v
                          }),
                        )
                      }
                    />
                    <span className="freshDescription">冻肉和预包装食品单独上传</span>
                  </div>
                  <ProofSlots
                    slots={freshKinds}
                    p={{
                      line: l,
                      pages: e.pages,
                      issues: wrong(l.id),
                      settled: false,
                      reading: (k) => reading(l.id + k),
                      trouble: (k) => trouble[l.id + k],
                      standard: (k) => e.standard(l, k),
                      set: (v) => e.setLine(l.id, v),
                      load: (k, f) => e.loadProof(l, k, f),
                      others: [],
                    }}
                  />
                </section>
              )
            })}
            {[...e.visible]
              .sort((a, b) => (old ? Number(!flagged(a)) - Number(!flagged(b)) : 0))
              .map((l) => (
                <LineCard
                  key={l.id}
                  pages={e.pages}
                  line={l}
                  issues={wrong(l.id).filter(
                    (i) =>
                      !i.kind || !freshKinds.includes(i.kind) || members(d.lines, l).length === 1,
                  )}
                  shared={!!l.freshOwner || members(d.lines, l).length > 1}
                  settled={
                    !!old && !flagged(l) && !l.freshOwner && members(d.lines, l).length === 1
                  }
                  reading={(k) => reading(l.id + k)}
                  trouble={(k) => trouble[l.id + k]}
                  standard={(k) => e.standard(l, k)}
                  set={(v) => e.setLine(l.id, v)}
                  load={(k, f) => e.loadProof(l, k, f)}
                  split={
                    (l.cat === '原料' || l.cat === '冻品') && Number(l.qty) > 0 && !e.busy
                      ? () => {
                          setQty('')
                          setSplit(l)
                        }
                      : undefined
                  }
                  others={
                    separateReport(l)
                      ? []
                      : d.lines.filter(
                          (x) => !separateReport(x) && x.id !== l.id && x.cat === l.cat,
                        )
                  }
                  remove={!e.busy && d.lines.length > 1 ? () => e.dropLine(l.id) : undefined}
                />
              ))}
            <div className="actions end">
              {e.existing ? (
                <button className="primary" onClick={e.openExisting}>
                  打开已有工单补材料
                </button>
              ) : (
                <button className="primary" disabled={e.busy} onClick={e.submit}>
                  <Send />
                  {old ? '重新提交' : '提交'}
                </button>
              )}
            </div>
          </div>
        </section>
      )}
    </div>
  )
}

type LineProps = {
  shared?: boolean
  pages: Doc[]
  line: Line
  issues: Issue[]
  settled: boolean
  reading: (k: Kind) => boolean
  trouble: (k: Kind) => string | undefined
  standard: (k: Kind) => Point[]
  set: (v: Partial<Line>) => void
  load: (k: Kind, f: Doc) => void
  split?: () => void
  others: Line[]
  remove?: () => void
}
function LineCard(p: LineProps) {
  const { line: l } = p
  // 该交的排前面，多交的也留着
  const slots = [...new Set([...needed(l), ...l.proofs.map((x) => x.kind)])].filter(
    (k) => !p.shared || !freshKinds.includes(k),
  )
  const general = p.issues.filter((i) => !i.kind)
  // 退回的单只展开要改的商品
  const [unfolded, unfold] = useState(false)
  if (p.settled && !unfolded)
    return (
      <div className="noteLine">
        <div className="lineHead">
          <b>{productName(l)}</b>
          <span>
            {l.qty} {l.unit}
          </span>
          <Badge plain tone="green">
            这次不用改
          </Badge>
          <button className="link" onClick={() => unfold(true)}>
            查看或修改
          </button>
        </div>
      </div>
    )
  return (
    <div className={'noteLine deliveryProduct ' + (p.issues.length ? 'bad' : '')}>
      <div className="lineHead">
        <PageField pages={p.pages} line={l} move={(pageKey) => p.set({ pageKey })} />
        <b>{productName(l) || '未填品名'}</b>
        {p.settled && (
          <Badge plain tone="green">
            这次不用改
          </Badge>
        )}
        {p.split && (
          <button className="link" onClick={p.split}>
            拆分批次
          </button>
        )}
        {p.remove && (
          <button className="icon" title={'删除' + l.name} onClick={p.remove}>
            <Trash2 size={16} />
          </button>
        )}
      </div>
      {general.map((i) => (
        <p className="lineIssue" key={i.key}>
          {i.text}
        </p>
      ))}
      <div className="lineFields productFields">
        <Field label="类别">
          <Select
            label={'类别 ' + l.name}
            list={[['', '请选择'], ...categories.map((c) => [c, c] as [string, string])]}
            value={l.cat}
            onChange={(v) => p.set({ cat: v as Category | '' })}
          />
        </Field>
        <label className="field fullProductName">
          <span>品名</span>
          <input
            value={productName(l)}
            onChange={(e) => p.set({ name: e.target.value, spec: '' })}
          />
        </label>
        {(
          [
            ['数量', 'qty'],
            ['单位', 'unit'],
          ] as const
        ).map(([label, k]) => (
          <Field label={label} key={k}>
            <input value={l[k]} onChange={(e) => p.set({ [k]: e.target.value })} />
          </Field>
        ))}
        <Field label="这批货的生产日期">
          <DateInput value={l.made} set={(v) => p.set({ made: v })} />
        </Field>
      </div>
      <PackagingOptions line={l} set={p.set} shared={p.shared} />
      {!p.shared && !slots.length && <p className="muted">选了类别，就会列出要交哪些材料</p>}
      {l.qualification && (
        <small style={{ color: 'var(--main)' }}>
          已复用企业资质{l.qualification.annual && ' · 年检报告 ' + l.qualification.annual}
          ，本批次材料另交
        </small>
      )}
      <ProofSlots p={p} slots={slots} />
    </div>
  )
}

function ProofSlots({ p, slots }: { p: LineProps; slots: Kind[] }) {
  const { line: l } = p
  const setProof = (kind: Kind, v: Partial<Proof>) =>
    p.set({ proofs: l.proofs.map((x) => (x.kind === kind ? { ...x, ...v } : x)) })
  return (
    <>
      {' '}
      {slots.map((k) => {
        const proof = proofOf(l, k)
        const issues = p.issues.filter((i) => i.kind === k)
        const listed = p.standard(k)
        return (
          <div className={'slot ' + (issues.length ? 'bad' : '')} key={k}>
            <div className="lineHead">
              <b>{k}</b>
              {!needed(l).includes(k) && <span>这一类不用交，多交的</span>}
              {proof && !needed(l).includes(k) && (
                <button
                  className="link"
                  onClick={() => p.set({ proofs: l.proofs.filter((x) => x.kind !== k) })}
                >
                  去掉
                </button>
              )}
            </div>
            {issues
              .filter((i) => !listed.some((x) => x.text === i.text))
              .map((i) => (
                <p className="lineIssue" key={i.key}>
                  {i.text}
                </p>
              ))}
            {proof && !p.reading(k) && !p.trouble(k) && <Standard list={listed} supplier />}
            <div className="proofRow">
              {proof && <Photo file={proof.file} label={k} />}
              <div className="proofEdit">
                {proof && (
                  <div className="lineFields">
                    <Field label="编号">
                      <input
                        value={proof.no}
                        onChange={(e) => setProof(k, { no: e.target.value })}
                      />
                    </Field>
                    <Field label="材料上的品名">
                      <input
                        value={proof.name}
                        onChange={(e) => setProof(k, { name: e.target.value })}
                      />
                    </Field>
                    <Field label={'材料上的' + dateName(k)}>
                      <DateInput value={proof.date} set={(v) => setProof(k, { date: v })} />
                    </Field>
                    <Field label="生产单位">
                      <input
                        value={proof.maker || ''}
                        onChange={(e) => setProof(k, { maker: e.target.value })}
                      />
                    </Field>
                    {hasItems(k) && (
                      <Field label="检测项目">
                        <input
                          value={proof.items || ''}
                          onChange={(e) => setProof(k, { items: e.target.value })}
                        />
                      </Field>
                    )}
                  </div>
                )}
                {p.reading(k) ? (
                  <p className="reading">
                    <LoaderCircle className="spin" />
                    正在识别材料
                  </p>
                ) : (
                  <Upload
                    label={(proof ? '换一张' : '上传') + k}
                    accept="image/*,.pdf"
                    change={(f) => p.load(k, f)}
                  />
                )}
                {/* 仅保留其他允许共用材料的类别 */}
                {!proof &&
                  k !== '出厂检验报告' &&
                  !p.reading(k) &&
                  p.others
                    .filter((o) => proofOf(o, k))
                    .slice(0, 1)
                    .map((o) => (
                      <button
                        className="link"
                        key={o.id}
                        onClick={() => p.set({ proofs: [...l.proofs, proofOf(o, k)!] })}
                      >
                        和{o.name}用同一张
                      </button>
                    ))}
                {p.trouble(k) && <p className="lineIssue">{p.trouble(k)}</p>}
              </div>
            </div>
          </div>
        )
      })}
    </>
  )
}
