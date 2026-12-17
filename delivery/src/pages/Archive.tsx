import { useState } from 'react'
import { LoaderCircle, Plus, Trash2, UploadCloud } from 'lucide-react'
import { useApp, Title, CardTitle, Badge, Empty, Field, Note as Tip, Select, Tabs } from '../ui'
import { code, day, now, suppliers, supplierName } from '../data/model'
import { ruleName, type Case, type Fact, type Licence, type Maker } from '../data/archive'
import { readLicence } from '../data/api'
import { DateInput } from './NoteParts'

const views = ['货源关系', '证照', '审核案例']
const newId = () => 'f-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
export default function Archive() {
  const { db, save } = useApp()
  const [view, see] = useState(views[0])
  const facts = db.archive || []
  const add = (f: Fact) => save((d) => (d.archive = [f, ...(d.archive || [])]), '已记进档案')
  const drop = (id: string) =>
    save((d) => (d.archive = d.archive!.filter((f) => f.id !== id)), '已删除')
  const bin = (f: Fact) => (
    <button className="icon" title="删除" onClick={() => drop(f.id)}>
      <Trash2 size={16} />
    </button>
  )
  const makers = facts.filter((f): f is Maker => f.type === '货源')
  const licences = facts.filter((f): f is Licence => f.type === '证照')
  const cases = facts.filter((f): f is Case => f.type === '案例')
  return (
    <div className="notePage">
      <Title title="供应商档案" sub="机审用它核对来源和证照，只有内部能看" />
      <Tabs items={views} value={view} set={see} />
      {view === views[0] && (
        <section className="card">
          <CardTitle title="货源关系" />
          <div className="pad stack">
            <Tip>
              材料上的单位不是供应商自己时，先在这里找。登记过的直接通过这一项，没登记的列为疑点。
            </Tip>
            <AddMaker add={add} />
            {!makers.length && <Empty text="还没有登记" />}
            {makers.length > 0 && (
              <div className="table">
                <table>
                  <thead>
                    <tr>
                      <th>供应商</th>
                      <th>货来自</th>
                      <th>凭什么</th>
                      <th>登记时间</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {makers.map((f) => (
                      <tr key={f.id}>
                        <td>{supplierName(f.sid)}</td>
                        <td>{f.name}</td>
                        <td>{f.basis}</td>
                        <td>{f.at.slice(0, 10)}</td>
                        <td>{bin(f)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      )}
      {view === views[1] && (
        <section className="card">
          <CardTitle title="证照" />
          <div className="pad stack">
            <AddLicence add={add} />
            {!licences.length && <Empty text="还没有证照" />}
            {licences.length > 0 && (
              <div className="table">
                <table>
                  <thead>
                    <tr>
                      <th>供应商</th>
                      <th>证照</th>
                      <th>证上的单位</th>
                      <th>证号</th>
                      <th>有效期到</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {[...licences]
                      .sort((a, b) => (a.until || '9').localeCompare(b.until || '9'))
                      .map((f) => (
                        <tr key={f.id}>
                          <td>{supplierName(f.sid)}</td>
                          <td>{f.kind}</td>
                          <td>{f.name}</td>
                          <td>{f.no}</td>
                          <td>
                            {f.until || '长期'}{' '}
                            {f.until && f.until < day(30) && (
                              <Badge plain tone={f.until < day() ? 'red' : 'orange'}>
                                {f.until < day() ? '已过期' : '快到期'}
                              </Badge>
                            )}
                          </td>
                          <td>{bin(f)}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      )}
      {view === views[2] && (
        <section className="card">
          <CardTitle title="审核案例" />
          <div className="pad stack">
            <Tip>每次人审的结论会自动留在这里，下次遇到同类问题，审核页旁边会显示。</Tip>
            {cases.map((f) => (
              <div className="noteLine" key={f.id}>
                <div className="lineHead">
                  <b>{ruleName[f.rule] || f.rule}</b>
                  <Badge plain tone={f.end === '退回' ? 'red' : 'green'}>
                    {f.end}
                  </Badge>
                  <span>{f.sid ? supplierName(f.sid) : '示例'}</span>
                  {bin(f)}
                </div>
                <p>{f.text}</p>
                <p className="muted">处理：{f.say}</p>
              </div>
            ))}
            {!cases.length && <Empty text="还没有案例" />}
          </div>
        </section>
      )}
    </div>
  )
}

const names = suppliers.slice(0, 5).map((s, i) => [code('S', i + 1), s] as [string, string])
function AddMaker({ add }: { add: (f: Fact) => void }) {
  const { db } = useApp()
  const [f, set] = useState({ sid: db.sid, name: '', basis: '' })
  const ready = f.name.trim() && f.basis.trim()
  return (
    <div className="lineFields archiveForm">
      <Field label="供应商">
        <Select label="供应商" list={names} value={f.sid} onChange={(sid) => set({ ...f, sid })} />
      </Field>
      <Field label="材料上的单位全称">
        <input value={f.name} onChange={(e) => set({ ...f, name: e.target.value })} />
      </Field>
      <Field label="凭什么">
        <input
          placeholder="授权书、供货合同等"
          value={f.basis}
          onChange={(e) => set({ ...f, basis: e.target.value })}
        />
      </Field>
      <button
        className="primary"
        disabled={!ready}
        onClick={() => {
          add({ id: newId(), type: '货源', at: now(), ...f, name: f.name.trim() })
          set({ ...f, name: '', basis: '' })
        }}
      >
        <Plus />
        登记
      </button>
    </div>
  )
}

function AddLicence({ add }: { add: (f: Fact) => void }) {
  const { db } = useApp()
  const blank = { sid: db.sid, kind: '', name: '', no: '', until: '' }
  const [f, set] = useState(blank)
  const [state, setState] = useState('')
  // 证照上有法人姓名和住址，图片只读一遍，不保存
  async function load(file: File) {
    setState('正在识别，只取单位名称、证号和到期日')
    try {
      const got = await readLicence(file)
      set((x) => ({ ...x, ...got }))
      setState(got.kind ? '请对照原件核对，没读到的补上' : '没认出是什么证，请手工填写')
    } catch (e) {
      setState((e as Error).message + '，请手工填写')
    }
  }
  return (
    <>
      <div className="actions">
        <label className="upload">
          <UploadCloud size={18} />
          读一张证照，自动填写
          <input
            hidden
            type="file"
            accept="image/*,.pdf"
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file) load(file)
            }}
          />
        </label>
        {state && (
          <p className={state.startsWith('正在') ? 'reading' : ''}>
            {state.startsWith('正在') && <LoaderCircle className="spin" />}
            {state}
          </p>
        )}
      </div>
      <div className="lineFields archiveForm">
        <Field label="供应商">
          <Select
            label="供应商"
            list={names}
            value={f.sid}
            onChange={(sid) => set({ ...f, sid })}
          />
        </Field>
        {(
          [
            ['证照种类', 'kind'],
            ['证上的单位', 'name'],
            ['证号', 'no'],
          ] as const
        ).map(([label, k]) => (
          <Field label={label} key={k}>
            <input value={f[k]} onChange={(e) => set({ ...f, [k]: e.target.value })} />
          </Field>
        ))}
        <Field label="有效期到（长期的不填）">
          <DateInput value={f.until} set={(until) => set((x) => ({ ...x, until }))} />
        </Field>
        <button
          className="primary"
          disabled={!f.kind.trim() || !f.name.trim()}
          onClick={() => {
            add({ id: newId(), type: '证照', at: now(), ...f })
            set({ ...blank, sid: f.sid })
            setState('')
          }}
        >
          <Plus />
          核对无误，登记
        </button>
      </div>
    </>
  )
}
