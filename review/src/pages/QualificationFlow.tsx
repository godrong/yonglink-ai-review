import { useState, useContext, createContext } from 'react'
import {
  ArrowRight,
  BadgeCheck,
  Camera,
  Check,
  ChevronRight,
  ClipboardCheck,
  CloudUpload,
  FileBadge,
  FileText,
  Settings2,
  ShieldCheck,
  TriangleAlert,
} from 'lucide-react'
import { Modal, useApp } from '../ui'
import { day, now, supplierName } from '../data/model'
import { categories, type Category, type Note } from '../data/receiving'
import { call, readLicence, type ReadProof, type Status } from '../data/api'
import { createPacket, type Packet } from '../data/qualifications'
import {
  eligibility,
  complete,
  findings,
  needsFor,
  policyFor,
  stops,
  titleOf,
  type FieldKey,
  type Policy,
  type Profile,
  type Evidence,
  type Finding,
} from '../data/admission'
import { readRules, useRules, writeRules } from '../data/supplierPolicy'
import { FileList, usePackets } from './PacketTools'
import '../styles/admission.css'

type Save = ReturnType<typeof usePackets>['save']
const icons = { business: FileBadge, permit: ShieldCheck, annual: ClipboardCheck }
const sampleProduct: Record<Category, string> = {
  原料: '白砂糖',
  冻品: '冻巴沙鱼切片',
  粮油调料: '面粉、大米、酱油',
  蔬菜: '土豆',
  鲜肉: '猪前腿肉',
  水果: '苹果',
  水产: '鲈鱼',
}
export const OpenProfile = createContext<(cat?: Category) => void>(() => {})
function fresh(cat: Category, company: string): Profile {
  return { cat, company, docs: {} }
}
function demoEvidence(
  k: FieldKey,
  cat: Category,
  rule: Policy,
  company: string,
  products: string,
): Evidence {
  const kind =
    k === 'permit'
      ? rule.permit === '生产'
        ? '食品生产许可证'
        : '食品经营许可证'
      : titleOf(k, rule)
  const no = 'DEMO-' + { business: '01', permit: '02', annual: '03' }[k]
  const scope = k === 'business' ? '' : k === 'permit' ? cat : products
  const until = day(180)
  const data = ['仅用于演示，不具有证明效力', kind, no, company, scope, until].join('\n')
  return {
    kind,
    name: company,
    no,
    scope,
    until,
    issued: k === 'annual' ? day(-185) : undefined,
    files: [new File([data], '演示-' + kind + '.txt', { type: 'text/plain' })],
    source: '演示数据',
  }
}
async function recognize(k: FieldKey, files: File[]): Promise<Evidence> {
  const first = files[0]
  const empty: Evidence = {
    files,
    kind: '',
    name: '',
    no: '',
    until: '',
    scope: '',
    source: '未识别',
  }
  // 只连接本地服务，本地证照接口读取首页。离线附件、外部模型配置均不转发。
  if (
    !['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) ||
    location.protocol === 'file:' ||
    document.documentElement.hasAttribute('data-standalone')
  )
    return empty
  try {
    if (k !== 'annual') {
      const r = await readLicence(first)
      return {
        ...empty,
        ...r,
        source: r.kind || r.name || r.no ? '本机识别' : '未识别',
        warning:
          k === 'business' && r.kind !== '营业执照'
            ? '未识别为营业执照，请核对文件类型'
            : undefined,
      }
    }
    if (
      !/^image\/(png|webp|jpeg)$/.test(first.type) ||
      (await call<Status>('status')).engine !== '本机'
    )
      return empty
    const image = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onerror = reject
      reader.onload = () => resolve(String(reader.result))
      reader.readAsDataURL(first)
    })
    const r = await call<ReadProof & { engine: string }>('recognize', {
      type: 'proof',
      image,
      localOnly: true,
    })
    if (r.engine !== '本机') return empty
    return {
      ...empty,
      source: r.no || r.name ? '本机识别' : '未识别',
      no: r.no || '',
      issued: r.kind === '第三方检测报告' ? r.date : '',
      kind: r.kind,
      name: r.maker || '',
      scope: r.name || '',
      warning:
        r.kind !== '第三方检测报告' || !r.seen?.clear || r.seen?.verdict !== '合格'
          ? '请核实报告类型、清晰度和检测结论'
          : undefined,
    }
  } catch {
    return empty
  }
}
function Findings({ list }: { list: Finding[] }) {
  return (
    <>
      {list.map((x, i) => (
        <p className={'qaReason ' + (stops(x) ? 'bad' : '')} key={i}>
          <b>{x.level}</b>
          {x.text}
        </p>
      ))}
    </>
  )
}
export function QualificationPage({
  back,
  other,
  initial,
}: {
  back: () => void
  other: () => void
  initial?: Category
}) {
  const { db } = useApp()
  const { items, loaded, save, busy } = usePackets(db.sid)
  const [focus, focusOn] = useState<FieldKey>()
  const [choice, choose] = useState<Category | undefined>(initial)
  const profiles = items.filter((x) => x.profile)
  const cat =
    choice || profiles.find((x) => x.state === '需补交')?.profile?.cat || profiles[0]?.profile?.cat
  const book = useRules()
  const active = cat && profiles.find((x) => x.profile?.cat === cat)
  return (
    <div className="qaPage">
      <div className="title flex">
        <div>
          <h1>体系与证照</h1>
          <p>按供货类别提交企业资质。品控通过后，下次送货自动核对有效期和适用范围。</p>
        </div>
        <button onClick={other}>
          <FileText />
          其他材料与历史记录
        </button>
      </div>
      <section className="card qaPick">
        <div className="flex">
          <h2>选择供货类别</h2>
          <span className="spTag">企业演示规则</span>
        </div>
        <div className="qaChoices">
          {categories.map((c) => {
            const x = profiles.find((a) => a.profile?.cat === c)
            return (
              <button
                disabled={busy}
                aria-pressed={c === cat}
                onClick={() => {
                  focusOn(undefined)
                  choose(c)
                }}
                key={c}
              >
                {c}
                {x && (
                  <small>
                    {x.state === '已通过' &&
                    eligibility(x, supplierName(db.sid), policyFor(c, book), day())
                      ? '需更新'
                      : x.state}
                  </small>
                )}
              </button>
            )
          })}
        </div>
        {!cat && <p>选择本次供应的商品类别，查看必交材料。多种类别可分别提交。</p>}
      </section>
      {loaded && cat && (
        <ProfileForm
          key={cat + '-' + (active?.revision || 0)}
          item={active || createPacket(db.sid, '企业资质 · ' + cat)}
          focus={focus}
          focusOn={focusOn}
          cat={cat}
          rule={policyFor(cat, book)}
          save={save}
          busy={busy}
          back={back}
        />
      )}
    </div>
  )
}
function ProfileForm({
  item,
  cat,
  rule,
  save,
  busy,
  back,
  focus,
  focusOn,
}: {
  focus?: FieldKey
  focusOn: (k?: FieldKey) => void
  item: Packet
  cat: Category
  rule: Policy
  save: Save
  busy: boolean
  back: () => void
}) {
  const { db, notify } = useApp()
  const company = supplierName(item.sid)
  const [p, set] = useState<Profile>(() => item.profile || fresh(cat, company))
  const [text, describe] = useState(item.description)
  const [reading, read] = useState(false)
  const [confirm, ask] = useState(false)
  const required = needsFor(rule)
  const all = findings(p, rule, day(), company)
  const waiting = item.state === '待审核'
  const passed = item.state === '已通过'
  const error = eligibility(item, company, rule, day())
  const canEdit = (k: FieldKey) =>
    !passed &&
    !waiting &&
    (item.state !== '需补交' ||
      !p.returned?.length ||
      p.returned.includes(k) ||
      !p.docs[k] ||
      all.some((f) => f.key === k && stops(f)))
  const [selected, pick] = useState<FieldKey>(
    () =>
      required.find((k) => canEdit(k) && (!p.docs[k] || p.returned?.includes(k))) || required[0],
  )
  const k =
    focus && required.includes(focus) ? focus : required.includes(selected) ? selected : 'business'
  const e = p.docs[k]
  const editable = canEdit(k)
  const locked = busy || reading
  const missing = required.filter((key) => !p.docs[key]?.files.length)
  const total = required.length,
    done = total - missing.length
  const names =
    [
      ...new Set(
        (db.notes || [])
          .filter((n) => n.sid === item.sid)
          .flatMap((n) => n.lines.filter((l) => l.cat === cat).map((l) => l.name))
          .filter(Boolean),
      ),
    ].join('、') || sampleProduct[cat]
  const update = (v: Partial<Evidence>) =>
    set({
      ...p,
      docs: {
        ...p.docs,
        [k]: { ...e!, ...v, source: e!.source === '未识别' ? '手工填写' : e!.source, edited: true },
      },
    })
  function patch(doc: Evidence | undefined) {
    return { ...p, docs: { ...p.docs, [k]: doc } }
  }
  async function draft(profile: Profile, message = '') {
    return save({ ...item, profile, description: text }, message)
  }
  async function upload(files: File[]) {
    if (!editable || !files.length || locked) return
    if (
      files.some(
        (f) =>
          !f.size || !(/\.(jpe?g|png|webp|pdf|heic)$/i.test(f.name) || f.type.startsWith('image/')),
      )
    )
      return notify('请选择非空的图片或 PDF')
    read(true)
    try {
      const doc = await recognize(k, files)
      focusOn(k)
      await draft(
        patch(doc),
        doc.source === '本机识别' ? '请核对识别结果' : '原件已保存，请手填并由品控核实',
      )
    } finally {
      read(false)
    }
  }
  const feed = (keys: FieldKey[]) => {
    const next = { ...p, docs: { ...p.docs } }
    for (const key of keys)
      if (!next.docs[key] && canEdit(key))
        next.docs[key] = demoEvidence(key, cat, rule, company, names)
    focusOn(undefined)
    return draft(next, '已填入演示数据，请核对后提交')
  }
  const step = waiting
    ? '等待品控审核'
    : passed
      ? error || '已通过品控审核，下次送货按范围复用'
      : item.state === '需补交'
        ? '按退回意见补交，其他材料已保留'
        : missing.length
          ? '还缺 ' + missing.length + ' 项，下一步上传' + titleOf(missing[0], rule)
          : all.some(stops)
            ? '请更新有问题的材料'
            : '核对材料后提交品控'
  return (
    <>
      <div className="qaHead">
        <div>
          <b>
            {cat} · {item.state === '草稿' ? '资质初审' : item.state}
          </b>
          <span>
            已交 {done} / 必交 {total} 项
          </span>
        </div>
        <progress value={done} max={total} />
        <strong>{step}</strong>
      </div>
      {item.feedback && (
        <div className="spReturn">
          <b>品控退回 · {p.returned?.map((x) => titleOf(x, rule)).join('、')}</b>
          <div>{item.feedback}</div>
        </div>
      )}
      <div className="spGrid">
        <section className="card spMenu">
          <h2>
            必交材料 <small>· {total} 项</small>
          </h2>
          {required.map((key) => {
            const Icon = icons[key]
            const issues = all.filter((f) => f.key === key)
            const status = issues.some(stops)
              ? issues.find(stops)!.level
              : passed
                ? '已通过'
                : issues[0]?.level || '已上传'
            return (
              <button
                key={key}
                disabled={locked}
                aria-pressed={key === k}
                onClick={() => {
                  focusOn(key)
                  pick(key)
                }}
              >
                <Icon />
                <b>{titleOf(key, rule)}</b>
                <small
                  className={
                    'qaTag ' + (issues.some(stops) ? 'bad' : issues.length && !passed ? 'warn' : '')
                  }
                >
                  {status}
                </small>
                <ChevronRight />
              </button>
            )
          })}
          {!waiting && !passed && missing.length > 0 && (
            <div className="qaSample">
              <button className="link" disabled={locked} onClick={() => feed(missing)}>
                填入缺项演示数据
              </button>
              <small>仅演练流程，不用于正式审核</small>
            </div>
          )}
        </section>
        <section className="card spPane qaDetail">
          <div className="flex">
            <h2>{titleOf(k, rule)}</h2>
            <span className="spTag">
              {reading ? '本机读取中' : e ? e.source + (e.edited ? ' · 已编辑' : '') : '待上传'}
            </span>
          </div>
          <p>
            {k === 'annual'
              ? '按报告填写覆盖的具体产品。年检报告与随货的出厂检验报告分开。'
              : k === 'permit'
                ? '请上传许可范围附页，核对是否覆盖「' + cat + '」。'
                : '请核对单位全称与「' + company + '」是否一致。'}
          </p>
          {editable && (
            <div
              className="qaUpload"
              onDragOver={(ev) => ev.preventDefault()}
              onDrop={(ev) => {
                ev.preventDefault()
                upload(Array.from(ev.dataTransfer.files))
              }}
            >
              <label>
                <CloudUpload />
                {e ? '更换文件' : '上传文件'}
                <input
                  hidden
                  multiple
                  disabled={locked}
                  type="file"
                  accept="image/*,.pdf"
                  aria-label="上传资质文件"
                  onChange={(ev) => {
                    upload(Array.from(ev.target.files || []))
                    ev.target.value = ''
                  }}
                />
              </label>
              <label>
                <Camera />
                拍照
                <input
                  hidden
                  disabled={locked}
                  type="file"
                  aria-label="拍摄资质"
                  capture="environment"
                  accept="image/*"
                  onChange={(ev) => {
                    upload(Array.from(ev.target.files || []))
                    ev.target.value = ''
                  }}
                />
              </label>
              {!e && (
                <button className="link" disabled={locked} onClick={() => feed([k])}>
                  使用演示件
                </button>
              )}
              <small>图片或 PDF，可多选。更换会替换本项全部文件。</small>
            </div>
          )}
          {e && (
            <>
              <FileList
                files={e.files}
                remove={
                  editable && !locked
                    ? (i) => {
                        const files = e.files.filter((_, j) => j !== i)
                        if (!i && files.length) upload(files)
                        else draft(patch(files.length ? { ...e, files } : undefined))
                      }
                    : undefined
                }
              />
              <fieldset disabled={!editable || locked} className="qaFields">
                <label>
                  {k === 'annual' ? '生产或送检单位' : '证照主体'}
                  <input value={e.name} onChange={(ev) => update({ name: ev.target.value })} />
                </label>
                <label>
                  {k === 'annual' ? '报告编号' : '证照编号'}
                  <input value={e.no} onChange={(ev) => update({ no: ev.target.value })} />
                </label>
                {k === 'permit' && (
                  <label>
                    许可类型
                    <select value={e.kind} onChange={(ev) => update({ kind: ev.target.value })}>
                      <option value="">请选择</option>
                      <option>食品生产许可证</option>
                      <option>食品经营许可证</option>
                    </select>
                  </label>
                )}
                {k !== 'business' && (
                  <label>
                    {k === 'permit' ? '许可范围（供货类别）' : '报告覆盖产品'}
                    <input
                      placeholder={k === 'annual' ? '多个具体品名用顿号隔开' : cat}
                      value={e.scope}
                      onChange={(ev) => update({ scope: ev.target.value })}
                    />
                  </label>
                )}
                {k === 'annual' && (
                  <label>
                    签发日期（计算复检日）
                    <input
                      type="date"
                      value={e.issued || ''}
                      onChange={(ev) => update({ issued: ev.target.value })}
                    />
                  </label>
                )}
                <label>
                  有效截止日
                  <input
                    type="date"
                    disabled={!!e.long}
                    value={e.until}
                    onChange={(ev) => update({ until: ev.target.value })}
                  />
                </label>
                {k === 'business' && (
                  <label className="qaCheck">
                    <input
                      type="checkbox"
                      checked={!!e.long}
                      onChange={(ev) => update({ long: ev.target.checked, until: '' })}
                    />
                    原件注明长期有效
                  </label>
                )}
              </fieldset>
            </>
          )}
          <div className="qaChecks">
            <b>规则初筛</b>
            {!all.length && <p>{passed ? '已由品控核实' : '暂未发现缺项，仍需品控核实原件。'}</p>}
            {required.map(
              (key) =>
                all.some((i) => i.key === key) && (
                  <div key={key}>
                    <small>{titleOf(key, rule)}</small>
                    <Findings list={all.filter((i) => i.key === key)} />
                  </div>
                ),
            )}
          </div>
          {(text || (!waiting && !passed)) && (
            <label className="spField">
              提交说明
              <textarea
                value={text}
                disabled={waiting || passed || locked}
                placeholder="可说明经销关系、补交内容等"
                onChange={(ev) => describe(ev.target.value)}
              />
            </label>
          )}
          <div className="flex spFoot">
            <small>
              {item.round ? '第 ' + item.round + ' 次提交 · ' + item.date : '材料保存在当前浏览器'}
            </small>
            <div className="actions">
              {passed ? (
                <>
                  <button
                    disabled={locked}
                    onClick={() =>
                      save(
                        {
                          ...item,
                          state: '草稿',
                          profile: { ...p, company, approved: undefined, returned: undefined },
                        },
                        '已开始更新，重新审核前暂停复用',
                      )
                    }
                  >
                    更新资质
                  </button>
                  <button className="primary" onClick={back}>
                    去送货
                    <ArrowRight />
                  </button>
                </>
              ) : waiting ? (
                <b>已提交，等待品控</b>
              ) : (
                <>
                  <button disabled={locked} onClick={() => draft(p, '草稿已保存')}>
                    保存草稿
                  </button>
                  <button className="primary" disabled={locked || !done} onClick={() => ask(true)}>
                    {item.round ? '重新提交' : '提交初审'}
                  </button>
                </>
              )}
            </div>
          </div>
        </section>
      </div>
      {confirm && (
        <Modal title="确认提交企业资质" close={() => ask(false)}>
          <b>
            {company} · {cat}
          </b>
          <p>
            已上传 {done} / {total} 项。
            {missing.length
              ? '缺少' +
                missing.map((key) => titleOf(key, rule)).join('、') +
                '，可先提交已有材料供品控复核。'
              : '提交后等待品控审核。'}
          </p>
          <button
            className="primary"
            disabled={locked}
            onClick={async () => {
              focusOn(undefined)
              await save(
                {
                  ...item,
                  description: text,
                  profile: { ...p, company, approved: undefined, returned: undefined },
                  state: '待审核',
                  submitted: undefined,
                  feedback: '',
                  round: item.round + 1,
                },
                '已提交到本机审核端',
              )
              ask(false)
            }}
          >
            确认提交
          </button>
        </Modal>
      )}
    </>
  )
}

export function RuleEditor() {
  const [show, set] = useState(false)
  const [cat, pick] = useState<Category>('原料')
  const rules = useRules()
  const [edit, change] = useState<Policy>()
  const r = edit || policyFor(cat, rules)
  const { notify } = useApp()
  return (
    <>
      <button
        onClick={() => {
          change(undefined)
          set(true)
        }}
      >
        <Settings2 />
        企业规则
      </button>
      {show && (
        <Modal title="企业资质规则 · 演示" close={() => set(false)}>
          <p>对本机所有供应商生效。必交项变化后，请重新送审。随单批次材料沿用现有要求。</p>
          <div className="qaFields">
            <label>
              供货类别
              <select
                aria-label="供货类别"
                value={cat}
                onChange={(e) => {
                  pick(e.target.value as Category)
                  change(undefined)
                }}
              >
                {categories.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <label>
              许可要求
              <select
                aria-label="许可要求"
                value={r.permit}
                onChange={(e) => change({ ...r, permit: e.target.value as Policy['permit'] })}
              >
                {['生产或经营', '生产', '经营', '不要求'].map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <label>
              临期提醒（天）
              <input
                type="number"
                min={0}
                max={365}
                value={r.warn}
                onChange={(e) => change({ ...r, warn: Number(e.target.value) })}
              />
            </label>
            <label className="qaCheck">
              <input
                type="checkbox"
                checked={r.annual}
                onChange={(e) => change({ ...r, annual: e.target.checked })}
              />
              要求产品年检报告
            </label>
          </div>
          <p>营业执照为基础材料。新设置仅用于本机演示。</p>
          <button
            className="primary"
            disabled={!Number.isInteger(r.warn) || r.warn < 0 || r.warn > 365}
            onClick={() => {
              try {
                writeRules({ ...readRules(), [cat]: r })
                set(false)
                notify('企业演示规则已更新')
              } catch {
                notify('保存失败，请检查浏览器存储')
              }
            }}
          >
            保存规则
          </button>
        </Modal>
      )}
    </>
  )
}
export function ProfileReview({ item, save, busy }: { item: Packet; save: Save; busy: boolean }) {
  const p = item.profile!
  const rule = policyFor(p.cat, useRules())
  const required = needsFor(rule)
  const all = findings(p, rule, day(), supplierName(item.sid))
  const [note, write] = useState('')
  const [verified, verify] = useState(false)
  const [extra, choose] = useState<FieldKey[]>([])
  const hard = all.filter(stops)
  const requiredFix = required.filter((k) => hard.some((f) => f.key === k))
  const selected = required.filter((k) => requiredFix.includes(k) || extra.includes(k))
  const unclear = all.some((f) => f.level === '人工核实')
  const waiting = item.state === '待审核'
  const canPass =
    !hard.length && complete(p, rule) && (!unclear || (verified && note.trim())) && !selected.length
  const sendBack = () =>
    save(
      {
        ...item,
        state: '需补交',
        feedback: note.trim() || hard.map((f) => f.text).join('。'),
        profile: { ...p, returned: selected },
        submitted: {
          files: item.files,
          description: item.description,
          profile: { ...p, returned: selected },
        },
      },
      '已退回指定材料',
    )
  const pass = () =>
    save(
      {
        ...item,
        state: '已通过',
        profile: { ...p, approved: { rule, at: now(), basis: note.trim() } },
      },
      '资质已通过，送货时将按范围和有效期复用',
    )
  return (
    <div className="qaReview">
      {required.map((k) => {
        const e = p.docs[k]
        return (
          <section key={k}>
            <div className="flex">
              <b>{titleOf(k, rule)}</b>
              {waiting && (
                <label className="qaCheck">
                  <input
                    type="checkbox"
                    disabled={requiredFix.includes(k) || busy}
                    checked={selected.includes(k)}
                    onChange={(ev) =>
                      choose(ev.target.checked ? [...extra, k] : extra.filter((i) => i !== k))
                    }
                  />
                  退回此项
                </label>
              )}
            </div>
            {e && (
              <>
                <small>
                  {e.source}
                  {e.edited ? ' · 已编辑' : ''} · {e.kind || '类型待核实'}
                </small>
                <p>
                  {k === 'annual' && e.issued && e.issued + ' 签发 · '}
                  {e.name || '主体未填'} · {e.no || '编号未填'} ·{' '}
                  {e.long ? '长期有效' : e.until ? e.until + ' 到期' : '期限待核实'}
                </p>
                {k !== 'business' && (
                  <p>
                    {k === 'annual' ? '产品' : '范围'}　{e.scope || '未填'}
                  </p>
                )}
                <FileList files={e.files} />
              </>
            )}
            <Findings list={all.filter((x) => x.key === k)} />
          </section>
        )
      })}
      {item.feedback && <p>退回意见　{item.feedback}</p>}
      {p.approved && (
        <p>
          品控确认于 {p.approved.at}　{p.approved.basis}
        </p>
      )}
      {waiting && (
        <>
          {unclear && (
            <label className="qaCheck">
              <input
                type="checkbox"
                checked={verified}
                onChange={(ev) => verify(ev.target.checked)}
              />
              已人工核实原件、主体关系及适用范围
            </label>
          )}
          {!complete(p, rule) && <p>编号、主体、适用范围或有效期不完整，请退回补充。</p>}
          <textarea
            aria-label="品控意见"
            placeholder={
              hard.length
                ? '已列出必须补交的内容，可补充说明'
                : '退回时勾选问题项并说明原因。人工核实时填写依据。'
            }
            value={note}
            onChange={(ev) => write(ev.target.value)}
          />
          <div className="actions">
            <button
              className="danger"
              disabled={
                busy || !selected.length || (!note.trim() && (!hard.length || extra.length > 0))
              }
              onClick={sendBack}
            >
              退回补交
            </button>
            <button className="primary" disabled={busy || !canPass} onClick={pass}>
              <Check />
              审核通过
            </button>
          </div>
        </>
      )}
    </div>
  )
}

export function DeliveryNotice({
  note,
  agent,
  count,
  warnings,
  profiles,
}: {
  note: Note
  agent: boolean
  count: number
  warnings: string[]
  profiles: Packet[]
}) {
  const open = useContext(OpenProfile)
  const [selected, set] = useState<Category | ''>('')
  const cat =
    note.lines.find((l) => !l.qualification && l.cat)?.cat ||
    note.lines[0]?.cat ||
    profiles.find((x) => x.state === '需补交')?.profile?.cat
  const approved = profiles.filter((x) => x.state === '已通过')
  const info = warnings.length
    ? warnings.join('；')
    : count
      ? '按品控已通过的范围复用，批次材料仍需随单提交。'
      : profiles.length
        ? profiles.map((x) => x.profile!.cat + ' · ' + x.state).join('　')
        : '选择供货类别，按清单提交。品控通过后，下次送货可直接复用。'
  const [expand, more] = useState(false)
  const label =
    warnings.length && !count
      ? '资质待核对'
      : count
        ? '已复用企业资质 · ' + count + ' 项商品'
        : approved.length
          ? '已审核企业资质 · ' + approved.length + ' 类'
          : profiles.length
            ? '企业资质进度'
            : '首次供货 · 完善企业资质'
  return (
    <section className={'qaNotice ' + (warnings.length ? 'warn' : '')}>
      {warnings.length ? <TriangleAlert /> : <BadgeCheck />}
      <div>
        <b>{label}</b>
        <p>
          {expand || warnings.length < 3 ? info : warnings.slice(0, 2).join('；') + '…'}
          {warnings.length >= 3 && (
            <button className="link" onClick={() => more(!expand)}>
              {expand ? '收起' : '查看全部'}
            </button>
          )}
        </p>
        {count > 0 && (
          <small>
            {[
              ...new Set(
                note.lines
                  .filter((l) => l.qualification)
                  .map(
                    (l) =>
                      l.cat +
                      ' · 第 ' +
                      l.qualification!.round +
                      ' 次审核' +
                      (l.qualification!.annual ? ' · 年检 ' + l.qualification!.annual : ''),
                  ),
              ),
            ].join('　')}
          </small>
        )}
      </div>
      {!agent && (
        <div className="actions">
          {!cat && !profiles.length && (
            <select
              aria-label="供货类别"
              value={selected}
              onChange={(ev) => set(ev.target.value as Category)}
            >
              <option value="">选择供货类别</option>
              {categories.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          )}
          <button onClick={() => open(selected || cat || undefined)}>
            {profiles.length ? '查看资质' : '去完善资质'}
            <ArrowRight />
          </button>
        </div>
      )}
    </section>
  )
}
