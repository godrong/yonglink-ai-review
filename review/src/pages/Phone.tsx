import { PackagingOptions } from './FreshBatch'
import { displayNote, members, labelFor, freshSummary, separateReport } from '../data/fresh'
import { SlipPages, PageField, PageSummary } from './SlipPages'
import { productName } from '../data/productName'
import OrderProgress from './OrderProgress'
import { useState, type ReactNode } from 'react'
import {
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Images,
  LoaderCircle,
  Plus,
  Send,
} from 'lucide-react'
import { Badge, Field, Select, storeFile, useApp } from '../ui'
import { site, supplierName, type Doc } from '../data/model'
import {
  categories,
  dateName,
  hasItems,
  needed,
  proofOf,
  type Category,
  type Kind,
  type Line,
  type Note,
  type Proof,
} from '../data/receiving'
import { call } from '../data/api'
import { owed } from '../data/chase'
import type { Link } from '../data/share'
import { DateInput, Photo, ProofFacts, Standard, waited } from './NoteParts'
import { useNoteEditor } from './useNoteEditor'

const send = (id: string, data: Note) =>
  call<{ note: Note }>('notes/submit', { id, data }).then((r) => r.note)

export default function Phone({ link }: { link: Link }) {
  const { db, id, go } = useApp()
  if (link === 'expired')
    return (
      <main className="over">
        <h1>二维码已失效</h1>
        <p>请让对方重新给你一个二维码，再扫一次。</p>
      </main>
    )
  const note = db.notes?.find((n) => n.id === id)
  return (
    <>
      <header className="bar">
        {id ? (
          <button className="icon" aria-label="返回" onClick={() => go('delivery')}>
            <ChevronLeft />
          </button>
        ) : (
          <img src={site('symbol.svg')} alt="" />
        )}
        <b>{note ? '送货单 ' + note.no : id ? '交送货单' : '永润智链'}</b>
        <span>{supplierName(db.sid)}</span>
      </header>
      {link === 'off' && (
        <p className="offline" role="status">
          {location.protocol === 'https:'
            ? '连不上，请检查手机网络'
            : '连不上电脑，请检查手机和电脑是不是同一个 Wi-Fi'}
        </p>
      )}
      {link === 'wait' && !db.notes?.length && !id ? (
        <p className="reading wide">
          <LoaderCircle className="spin" />
          正在连接
        </p>
      ) : !id ? (
        <Home />
      ) : note && !owed(note) ? (
        <Done note={note} />
      ) : note || id === 'new' ? (
        <Edit key={id} old={note && displayNote(note)} />
      ) : (
        <main>
          <p>没有找到这张送货单</p>
        </main>
      )}
    </>
  )
}

function Home() {
  const { db, go } = useApp()
  const e = useNoteEditor(undefined, false, send)
  const notes = db.notes || []
  const back = notes.filter((n) => owed(n))
  const rest = notes.filter((n) => !owed(n)).sort((a, b) => b.updated.localeCompare(a.updated))
  const started = e.d.lines.length > 0 || !!e.d.file
  return (
    <main>
      {back.map((n) => (
        <button className="fix" key={n.id} onClick={() => go('delivery', n.id)}>
          <span>
            <b>
              送货单 {n.no} {n.status === '待补材料' ? '还差材料' : '要修改'}
            </b>
            {n.status === '待补材料' && n.stocked
              ? '货已经到了，请尽快补上'
              : '已等 ' + waited(n.returned!.at)}
          </span>
          <ChevronRight />
        </button>
      ))}
      {e.reading('slip') ? (
        <section className="box">
          <h2>交送货单</h2>
          <Reading text="正在识别送货单" />
        </section>
      ) : started ? (
        <section className="box">
          <h2>还有一张没交</h2>
          <p>
            {e.d.no && '送货单 ' + e.d.no + '，'}
            {e.d.lines.length} 样商品
          </p>
          {e.trouble.slip && <p className="bad">{e.trouble.slip}</p>}
          <button className="primary big" onClick={() => go('delivery', 'new')}>
            接着填
          </button>
        </section>
      ) : (
        <section className="box">
          <h2>第一步，拍送货单</h2>
          {e.trouble.slip && <p className="bad">{e.trouble.slip}</p>}
          <p>拍清楚整张单，单号、品名、数量都要看得见</p>
          <Shoot
            big
            label="送货单"
            pick={async (f) => (await e.loadSlip(f)) && go('delivery', 'new')}
          />
          <div className="more">
            {e.loadSampleSlip && (
              <button
                className="link"
                onClick={async () => (await e.loadSampleSlip!()) && go('delivery', 'new')}
              >
                用演示送货单
              </button>
            )}
            <button
              className="link"
              onClick={() => {
                go('delivery', 'new')
                e.addLine()
              }}
            >
              不拍照，手工填
            </button>
          </div>
          <small>演示阶段只用自己造的样本，不要传真实单据</small>
        </section>
      )}
      {rest.length > 0 && (
        <section className="box list">
          <h2>交过的</h2>
          {rest.map((n) => (
            <button key={n.id} onClick={() => go('delivery', n.id)}>
              <span>
                <b>{n.no}</b>
                <small className="orderId">工单号 {n.id}</small>
                <small>{n.lines.map(productName).join('、')}</small>
              </span>
              <Badge plain>{n.status}</Badge>
            </button>
          ))}
        </section>
      )}
    </main>
  )
}

function Done({ note }: { note: Note }) {
  const { go } = useApp()
  const passed = note.status === '已通过'
  return (
    <main>
      <OrderProgress note={note} compact />
      <section className="box done">
        <CheckCircle2 />
        <h2>{passed ? '审核通过' : '已交，品控正在审核'}</h2>
        <p>{passed ? note.reviewed?.at : '要修改的话，这里会提醒你'}</p>
      </section>
      {note.lines.map((l) => (
        <section className="box" key={l.id}>
          <h2>{productName(l)}</h2>
          <p>{about(l)}</p>
          {l.proofs.map((p) => (
            <div className="sent" key={p.kind}>
              <Photo file={p.file} label={p.kind} />
              <div>
                <b>{p.kind}</b>
                <ProofFacts proof={p} />
              </div>
            </div>
          ))}
        </section>
      ))}
      <button className="big" onClick={() => go('delivery')}>
        回到首页
      </button>
    </main>
  )
}

const about = (l: Line) =>
  [(l.qty + ' ' + l.unit).trim(), l.made && l.made + ' 生产'].filter(Boolean).join('　')

function Edit({ old }: { old?: Note }) {
  const e = useNoteEditor(old, false, send)
  const { d, edit, reading, trouble, flagged, wrong } = e
  const lacking = d.lines.reduce((n, l) => n + needed(l).filter((k) => !proofOf(l, k)).length, 0)
  // 退回的单，要改的排在前面
  const lines = [...e.visible].sort((a, b) => (old ? Number(!flagged(a)) - Number(!flagged(b)) : 0))
  return (
    <main className="editing">
      {old && <OrderProgress note={old} compact />}
      {old && (
        <section className="box warn">
          <h2>
            {old.status === '待补材料'
              ? (old.stocked ? '货已经到了，' : '') + '还差材料'
              : old.returned!.by + '退回，请修改'}
          </h2>
          <p className="reason">{old.returned!.reason}</p>
        </section>
      )}
      <section className="box">
        <div className="head">
          <h2>送货单</h2>
          {d.file && !reading('slip') && !old && (
            <Shoot label="送货单" again pick={(f) => e.loadSlip(f)} />
          )}
        </div>
        {reading('slip') && <Reading text="正在识别送货单" />}
        {trouble.slip && <p className="bad">{trouble.slip}</p>}
        {!d.file && !old && !reading('slip') && (
          <Shoot label="送货单" pick={(f) => e.loadSlip(f)} />
        )}
        {d.file && (
          <SlipPages e={e} locked={!!old}>
            {!e.busy && <Shoot label="同单续页" pick={e.appendPage} />}
          </SlipPages>
        )}
        {!reading('slip') && (
          <div className="two">
            <Field label="送货单号">
              <input
                readOnly={!!old}
                value={old?.no ?? d.no}
                onChange={(x) => edit((n) => (n.no = x.target.value))}
              />
            </Field>
            <Field label="送货日期">
              <DateInput value={d.date} set={(v) => edit((n) => (n.date = v))} />
            </Field>
          </div>
        )}
      </section>
      {!old && !!lines.length && (
        <div className="orderStart">
          <span>提交即建单，报告可稍后补交。</span>
          <button className="primary" disabled={e.busy} onClick={e.submit}>
            提交送货单并建单
          </button>
        </div>
      )}
      {(e.pages.length > 1 || e.activePage) && <PageSummary e={e} />}
      {lines.map((l) => (
        <Item
          key={l.id}
          line={l}
          issues={wrong(l.id)}
          settled={!!old && !flagged(l) && !l.freshOwner && members(d.lines, l).length === 1}
          e={e}
          others={d.lines.filter((x) => x.id !== l.id && x.cat === l.cat)}
        />
      ))}
      {!reading('slip') && (
        <div className="more">
          <button className="link" onClick={e.addLine}>
            <Plus />
            加一样商品
          </button>
          {e.loadSamples && (
            <button className="link" disabled={e.busy} onClick={e.loadSamples}>
              {old ? '换成正确的演示材料' : '附上演示材料'}
            </button>
          )}
        </div>
      )}
      <footer>
        <span>
          {e.busy
            ? '识别完再交'
            : !d.lines.length
              ? '先传送货单'
              : lacking
                ? '还差 ' + lacking + ' 份材料'
                : '材料齐了'}
        </span>
        <button className="primary" disabled={e.busy || !d.lines.length} onClick={e.submit}>
          <Send />
          {old ? '重新提交' : '提交'}
        </button>
      </footer>
    </main>
  )
}

function Item({
  line: l,
  issues,
  settled,
  e,
  others,
}: {
  line: Line
  issues: ReturnType<ReturnType<typeof useNoteEditor>['wrong']>
  settled: boolean
  e: ReturnType<typeof useNoteEditor>
  others: Line[]
}) {
  const [open, setOpen] = useState<string>('')
  const [unfolded, unfold] = useState(false)
  const set = (v: Partial<Line>) => e.setLine(l.id, v)
  const setProof = (k: Kind, v: Partial<Proof>) =>
    set({ proofs: l.proofs.map((x) => (x.kind === k ? { ...x, ...v } : x)) })
  const toggle = (k: string) => setOpen(open === k ? '' : k)
  const general = issues.filter((i) => !i.kind)
  // 缺了品名、数量这些，直接展开让人填
  const blank = !l.name || !l.cat || !l.qty || !l.unit
  const [started] = useState(blank)
  const editing = open === 'line' || started || general.length > 0
  if (settled && !unfolded)
    return (
      <section className="box settled">
        <span>
          <b>{productName(l)}</b>
          <small>这次不用改</small>
        </span>
        <button className="link" onClick={() => unfold(true)}>
          查看
        </button>
      </section>
    )
  const group = members(e.d.lines, l)
  const slots = [...new Set([...needed(l), ...l.proofs.map((p) => p.kind)])]
  return (
    <section className={'box item' + (issues.length ? ' wrong' : '')} aria-label={l.name}>
      <div className="head">
        <span>
          <h2>{productName(l) || '未填品名'}</h2>
          <p>{about(l)}</p>
        </span>
        {!started && !general.length && (
          <button className="link" onClick={() => toggle('line')}>
            {open === 'line' ? '收起' : '改商品'}
          </button>
        )}
      </div>
      <PageField pages={e.pages} line={l} move={(pageKey) => set({ pageKey })} />
      {general.map((i) => (
        <p className="bad" key={i.key}>
          {i.text}
        </p>
      ))}
      {editing && (
        <div className="two">
          <Field label="类别">
            <Select
              label={'类别 ' + l.name}
              list={[['', '请选择'], ...categories.map((c) => [c, c] as [string, string])]}
              value={l.cat}
              onChange={(v) => set({ cat: v as Category | '' })}
            />
          </Field>
          <label className="field fullProductName">
            <span>品名</span>
            <input
              value={productName(l)}
              onChange={(e) => set({ name: e.target.value, spec: '' })}
            />
          </label>
          {(
            [
              ['数量', 'qty'],
              ['单位', 'unit'],
            ] as const
          ).map(([label, k]) => (
            <Field label={label} key={k}>
              <input value={l[k]} onChange={(x) => set({ [k]: x.target.value })} />
            </Field>
          ))}
          <Field label="生产日期">
            <DateInput value={l.made} set={(v) => set({ made: v })} />
          </Field>
          {e.d.lines.length > 1 && (
            <button className="link drop" onClick={() => e.dropLine(l.id)}>
              删掉这样商品
            </button>
          )}
        </div>
      )}
      <PackagingOptions line={l} set={set} shared={!!l.freshOwner || group.length > 1} />
      {group.length > 1 && (
        <>
          <p>
            {labelFor(group)}，两证各传一次。覆盖{freshSummary(group)}
          </p>
          <div className="freshDate">
            本批生产日期
            <DateInput
              value={l.made}
              set={(v) =>
                e.edit((n) =>
                  n.lines.forEach((x) => {
                    if (group.some((y) => y.id === x.id)) x.made = v
                  }),
                )
              }
            />
          </div>
        </>
      )}
      {!l.freshOwner && !slots.length && <p>选了类别，就会列出要拍哪些材料</p>}
      {slots.map((k) => {
        const p = proofOf(l, k)
        const bad = issues.filter((i) => i.kind === k)
        const listed = e.standard(l, k).map((x) => x.text)
        const same =
          !p && !separateReport(l) && others.find((o) => !separateReport(o) && proofOf(o, k))
        const trouble = e.trouble[l.id + k]
        // 没认全的直接展开，让人补上
        const fill = p && (open === k || !!trouble || !p.no || !p.name || !p.date)
        return (
          <div className={'paper' + (bad.length ? ' wrong' : p ? ' got' : '')} key={k}>
            <div className="head">
              <span>
                <b>{k}</b>
                {p && !fill && (
                  <small>
                    {p.no}
                    <br />
                    {dateName(k)} {p.date}
                  </small>
                )}
              </span>
              {p && !e.reading(l.id + k) && !trouble && p.no && p.name && p.date && (
                <button className="link" onClick={() => toggle(k)}>
                  {open === k ? '收起' : '核对'}
                </button>
              )}
            </div>
            {bad
              .filter((i) => !listed.includes(i.text))
              .map((i) => (
                <p className="bad" key={i.key}>
                  {i.text}
                </p>
              ))}
            {e.reading(l.id + k) ? (
              <Reading text="正在识别" />
            ) : (
              <>
                {trouble && <p className="bad">{trouble}</p>}
                {p && <Standard list={e.standard(l, k)} supplier />}
                {fill && (
                  <>
                    {p.file && <Photo file={p.file} label={k} />}
                    <div className="two">
                      <Field label="编号">
                        <input value={p.no} onChange={(x) => setProof(k, { no: x.target.value })} />
                      </Field>
                      <Field label="材料上的品名">
                        <input
                          value={p.name}
                          onChange={(x) => setProof(k, { name: x.target.value })}
                        />
                      </Field>
                      <Field label={dateName(k)}>
                        <DateInput value={p.date} set={(v) => setProof(k, { date: v })} />
                      </Field>
                      <Field label="生产单位">
                        <input
                          value={p.maker || ''}
                          onChange={(x) => setProof(k, { maker: x.target.value })}
                        />
                      </Field>
                      {hasItems(k) && (
                        <Field label="检测项目">
                          <input
                            value={p.items || ''}
                            onChange={(x) => setProof(k, { items: x.target.value })}
                          />
                        </Field>
                      )}
                    </div>
                  </>
                )}
                <Shoot label={l.name + k} again={!!p} pick={(f) => e.loadProof(l, k, f)} />
                {same && (
                  <button
                    className="link"
                    onClick={() => set({ proofs: [...l.proofs, proofOf(same, k)!] })}
                  >
                    和{same.name}用同一张
                  </button>
                )}
              </>
            )}
          </div>
        )
      })}
    </section>
  )
}

const Reading = ({ text }: { text: string }) => (
  <p className="reading">
    <LoaderCircle className="spin" />
    {text}
  </p>
)

// 手机照片动辄好几兆，压到 2200 像素再传：字还清楚，传得也快
async function shrink(f: File) {
  if (f.type === 'application/pdf') return f
  const bitmap = await createImageBitmap(f).catch(() => {
    throw Error('这张照片打不开，请重拍')
  })
  const k = Math.min(1, 2200 / Math.max(bitmap.width, bitmap.height))
  const c = document.createElement('canvas')
  c.width = Math.round(bitmap.width * k)
  c.height = Math.round(bitmap.height * k)
  const g = c.getContext('2d')!
  g.fillStyle = '#fff'
  g.fillRect(0, 0, c.width, c.height)
  g.drawImage(bitmap, 0, 0, c.width, c.height)
  const b = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.9))
  if (!b) throw Error('这张照片打不开，请重拍')
  return new File([b], '照片.jpg', { type: 'image/jpeg' })
}
function Shoot({
  label,
  pick,
  big,
  again,
}: {
  label: string
  pick: (d: Doc) => void
  big?: boolean
  again?: boolean
}) {
  const { notify } = useApp()
  const [sending, setSending] = useState(false)
  async function take(list: FileList | null) {
    const f = list?.[0]
    if (!f) return
    setSending(true)
    try {
      pick(await storeFile(await shrink(f), true))
    } catch (e) {
      notify((e as Error).message)
    }
    setSending(false)
  }
  const button = (name: string, icon: ReactNode, camera: boolean) => (
    <label className={camera ? 'main' : ''}>
      {icon}
      {name}
      <input
        type="file"
        aria-label={name + label}
        accept={camera ? 'image/*' : 'image/*,.pdf'}
        capture={camera ? 'environment' : undefined}
        onChange={(e) => {
          take(e.target.files)
          e.target.value = ''
        }}
      />
    </label>
  )
  if (sending) return <Reading text="正在上传照片" />
  return (
    <div className={'shoot' + (big ? ' large' : '') + (again ? ' again' : '')}>
      {button(again ? '重拍' : '拍照', <Camera />, true)}
      {button('相册', <Images />, false)}
    </div>
  )
}
