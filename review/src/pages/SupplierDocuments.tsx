import { FileList, usePackets } from './PacketTools'
import { ProfileReview, RuleEditor } from './QualificationFlow'
import { useState } from 'react'
import {
  FolderOpen,
  FileCheck2,
  FileText,
  CloudUpload,
  Send,
  Check,
  FileBadge,
  ChevronRight,
  Inbox,
  RefreshCw,
} from 'lucide-react'
import { Badge, Modal, useApp, Empty } from '../ui'
import { supplierName } from '../data/model'
import { categories, createPacket, type Packet } from '../data/qualifications'
import '../styles/supplier-portal.css'

const formats = '.pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.xls,.xlsx'
const icons = [FolderOpen, FileBadge, FileCheck2, FileText]
function Status({ item }: { item?: Packet }) {
  return (
    <Badge
      plain
      tone={
        !item || item.state === '草稿'
          ? 'gray'
          : item.state === '已通过'
            ? 'green'
            : item.state === '需补交'
              ? 'red'
              : 'orange'
      }
    >
      {item?.state || '未上传'}
    </Badge>
  )
}
export function SupplierDocuments() {
  const { db, notify } = useApp()
  const { items, save, busy, loaded } = usePackets(db.sid)
  const [index, pick] = useState(0)
  const [drag, hover] = useState(false)
  const [confirm, ask] = useState(false)
  const category = categories[index]
  const existing = items.find((x) => x.category === category.name)
  const item = existing || createPacket(db.sid, category.name)
  const editable = item.state === '草稿' || item.state === '需补交'
  const ready = loaded && !busy && editable
  const [notes, write] = useState<Record<string, string>>({})
  const description = notes[item.id] ?? item.description
  const update = (files: File[]) => save({ ...item, description, files })
  function add(files: File[]) {
    if (!ready || !files.length) return
    const unique = [...item.files]
    for (const f of files) {
      if (!f.size || !formats.split(',').some((ext) => f.name.toLowerCase().endsWith(ext)))
        return notify('请选择非空的 PDF、图片、Word 或 Excel 文件。')
      if (
        unique.some(
          (x) => x.name === f.name && x.size === f.size && x.lastModified === f.lastModified,
        )
      )
        continue
      unique.push(f)
    }
    if (unique.length === item.files.length) return notify('文件已在清单中')
    update(unique)
  }
  const count = items.filter((x) => x.state === '待审核' || x.state === '已通过').length
  return (
    <div className="spDocs">
      <div className="title flex">
        <div>
          <h1>体系与证照</h1>
          <p>按类别提交企业资质和体系文件，查看审核结果与补交要求。</p>
        </div>
        <span className="spTag">已提交 {count} 类</span>
      </div>
      <div className="spGrid">
        <section className="card spMenu">
          <h2>材料清单</h2>
          {categories.map(({ name }, i) => {
            const Icon = icons[i]
            const data = items.find((x) => x.category === name)
            return (
              <button key={name} disabled={busy} aria-pressed={i === index} onClick={() => pick(i)}>
                <Icon />
                <b>{name}</b>
                <Status item={data} />
                <ChevronRight />
              </button>
            )
          })}
        </section>
        <section className="card spPane">
          <div className="flex">
            <h2>{category.name}</h2>
            <Status item={existing} />
          </div>
          <p>{category.hint}</p>
          {item.feedback && (
            <div className="spReturn">
              <b>补交要求</b>
              <div>{item.feedback}</div>
            </div>
          )}
          {editable && (
            <label
              className={'spDrop' + (drag ? ' over' : '')}
              onDragOver={(e) => {
                e.preventDefault()
                hover(true)
              }}
              onDragLeave={() => hover(false)}
              onDrop={(e) => {
                e.preventDefault()
                hover(false)
                add(Array.from(e.dataTransfer.files))
              }}
            >
              <CloudUpload size={34} />
              <b>点击上传或拖入文件</b>
              <small>支持 PDF、图片、Word、Excel，可多选</small>
              <input
                type="file"
                accept={formats}
                hidden
                multiple
                disabled={!ready}
                aria-label={'上传' + category.name}
                onChange={(e) => {
                  add(Array.from(e.target.files || []))
                  e.target.value = ''
                }}
              />
            </label>
          )}
          {item.files.length > 0 && (
            <div className="spFiles">
              <h3>材料文件 · {item.files.length} 份</h3>
              <FileList
                files={item.files}
                remove={ready ? (i) => update(item.files.filter((_, j) => j !== i)) : undefined}
              />
            </div>
          )}
          {editable ? (
            <label className="spField">
              提交说明 <small>选填</small>
              <textarea
                rows={2}
                placeholder="可填写材料范围、版本或补交说明"
                value={description}
                onChange={(e) => write({ ...notes, [item.id]: e.target.value })}
              />
            </label>
          ) : (
            <>
              <p>
                第 {item.round} 次提交 · {item.date}
              </p>
              {item.description && <p>{item.description}</p>}
            </>
          )}
          <div className="spFoot flex">
            <small>仅在本机演示，同一浏览器的审核端可查看提交件。</small>
            {editable ? (
              <div className="actions">
                <button
                  disabled={!ready || (!item.files.length && !description.trim())}
                  onClick={() => save({ ...item, description }, '草稿已保存')}
                >
                  保存草稿
                </button>
                <button
                  className="primary"
                  disabled={!ready || !item.files.length}
                  onClick={() => ask(true)}
                >
                  <Send />
                  {item.round ? '重新提交' : '提交审核'}
                </button>
              </div>
            ) : (
              <b>{item.state === '已通过' ? '审核已通过' : '已提交，等待审核'}</b>
            )}
          </div>
        </section>
      </div>
      {confirm && (
        <Modal title="确认提交材料" close={() => ask(false)}>
          <div>
            将「{category.name}」的 {item.files.length} 份文件提交到本机审核端。审核期间无法修改。
          </div>
          <button
            className="primary"
            disabled={!ready || !item.files.length}
            onClick={async () => {
              await save(
                {
                  ...item,
                  description,
                  submitted: undefined,
                  feedback: '',
                  round: item.round + 1,
                  state: '待审核',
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
    </div>
  )
}
export function QualificationInbox() {
  const { items, save, busy, refresh } = usePackets()
  const [opened, show] = useState(false)
  const [selected, pick] = useState('')
  const [remarks, write] = useState<Record<string, string>>({})
  const active =
    items.find((i) => i.id === selected) || items.find((i) => i.state === '待审核') || items[0]
  const waiting = items.filter((i) => i.state === '待审核').length
  const key = active?.id + '-' + active?.revision
  const comment = remarks[key] || ''
  return (
    <>
      <button
        onClick={() => {
          refresh()
          show(true)
        }}
      >
        <Inbox />
        供应商材料{waiting ? ' (' + waiting + ')' : ''}
      </button>
      {opened && (
        <Modal title="供应商提交的体系与证照" width={930} close={() => show(false)}>
          <div className="flex">
            <span>本机收件 · 待审核 {waiting} 份</span>
            <RuleEditor />
          </div>
          {!active ? (
            <Empty text="本机还没有收到供应商提交的材料" />
          ) : (
            <div className="spInbox">
              <div>
                {items.map((x) => (
                  <button key={x.id} aria-pressed={x === active} onClick={() => pick(x.id)}>
                    <div>
                      <b>{supplierName(x.sid)}</b>
                      <p>{x.category}</p>
                    </div>
                    <Status item={x} />
                  </button>
                ))}
              </div>
              <div className="stack" key={key}>
                <div className="flex">
                  <h2>{active.category}</h2>
                  <Status item={active} />
                </div>
                <p>
                  {supplierName(active.sid)} · 第 {active.round} 次提交
                </p>
                {active.description && <div>{active.description}</div>}
                {active.profile ? (
                  <ProfileReview item={active} save={save} busy={busy} />
                ) : (
                  <>
                    <FileList files={active.files} />
                    {active.feedback && <p>补交要求　{active.feedback}</p>}
                    {active.state === '待审核' && (
                      <>
                        <textarea
                          placeholder="退回时请写明需要补交什么"
                          aria-label="补交要求"
                          value={comment}
                          onChange={(e) => write({ ...remarks, [key]: e.target.value })}
                        />
                        <div className="actions">
                          <button
                            className="danger"
                            disabled={!comment.trim() || busy}
                            onClick={() =>
                              save(
                                {
                                  ...active,
                                  submitted: {
                                    files: active.files,
                                    description: active.description,
                                  },
                                  feedback: comment.trim(),
                                  state: '需补交',
                                },
                                '已退回补交',
                              )
                            }
                          >
                            退回补交
                          </button>
                          <button
                            className="primary"
                            disabled={busy}
                            onClick={() => save({ ...active, state: '已通过' }, '材料已通过')}
                          >
                            <Check />
                            审核通过
                          </button>
                        </div>
                      </>
                    )}
                  </>
                )}
              </div>
            </div>
          )}
        </Modal>
      )}
    </>
  )
}
