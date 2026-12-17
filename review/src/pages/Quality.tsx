import { useState } from 'react'
import {
  FileSearch,
  ShieldCheck,
  ClipboardCheck,
  History,
  FileText,
  ScanText,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  ArrowRight,
  Maximize2,
  ListFilter,
  RotateCcw,
  Check,
  FlaskConical,
} from 'lucide-react'
import {
  CardTitle,
  useApp,
  Title,
  Empty,
  Select,
  Badge,
  Note,
  Preview,
  Modal,
  Field,
  Tabs,
} from '../ui'
import { now, product, supplierName, type Batch } from '../data/model'
export default function Quality() {
  const { id, db, go } = useApp()
  const batches = db.batches.filter((b) => b.status !== '草稿')
  const [status, filter] = useState(
    batches.find((b) => b.id === id)?.status ||
      (batches.some((b) => b.status === '待审核') ? '待审核' : batches[0]?.status) ||
      '待审核',
  )
  const [queue, show] = useState(false)
  const subset = batches.filter((b) => !status || b.status === status)
  const b = subset.find((b) => b.id === id) || subset[0]
  const options = ['待审核', '待补件', '待复核', '人工通过']
  return (
    <>
      <Title title="品控审核">
        <button onClick={() => show(true)}>
          <ListFilter />
          审核队列
        </button>
        <button className="primary" onClick={() => go('supplier')}>
          供应商申报
          <ArrowRight />
        </button>
      </Title>
      <section className="card flex batchTabs">
        <div className="actions">
          {options.map((v) => (
            <button key={v} className={status === v ? 'on' : ''} onClick={() => filter(v)}>
              {v}
              <b>{batches.filter((b) => b.status === v).length}</b>
            </button>
          ))}
        </div>
        {b && (
          <Select
            label="选择批次"
            value={b.id}
            onChange={(v) => go('quality', v)}
            list={subset.map((v) => [
              v.id,
              product(v.pid)?.name + ' · ' + v.id + ' · ' + supplierName(v.sid),
            ])}
          />
        )}
      </section>
      {b ? (
        <Audit key={b.id} b={b} filter={filter} />
      ) : (
        <section className="card">
          <Empty text={'暂无' + status + '批次'} />
        </section>
      )}
      {queue && (
        <Modal title="审核队列" width={720} close={() => show(false)}>
          {batches.map((v) => (
            <button
              key={v.id}
              className="flex"
              onClick={() => {
                filter(v.status)
                go('quality', v.id)
                show(false)
              }}
            >
              {v.id}　{product(v.pid)?.name}　{supplierName(v.sid)}　{v.no}
              <Badge>{v.status}</Badge>
            </button>
          ))}
        </Modal>
      )}
    </>
  )
}
function Audit({ b, filter }: { b: Batch; filter: (s: string) => void }) {
  const { db, save, go, notify } = useApp()
  const task = db.tasks.find((t) => t.id === b.po)!
  const p = product(b.pid)!
  const [tab, setTab] = useState('检测报告'),
    [modal, show] = useState(''),
    [reason, set] = useState('')
  const report = tab === '检测报告'
  const doc = report ? b.report : b.slip
  const demo = !!b.report && !b.report.key && !!b.no
  const sample = demo && b.pid === 'P005'
  const missing = sample && Boolean(b.no === 'R001' || b.missingX)
  const hold = b.status === '待补件',
    pass = b.status === '人工通过'
  const unknown = '无法自动判定'
  const repeated = demo && db.batches.some((x) => x.no === b.no && x.id !== b.id)
  const mismatch = b.production && b.production > b.date
  const rules = [
    [
      '材料完整性',
      b.slip && b.report ? '齐全' : '缺失',
      '申报清单 · ' +
        (!b.slip ? '缺发货单' : !b.report ? '缺检测报告' : '发货单、检测报告均已提交'),
    ],
    [
      '信息一致性',
      demo && b.slip && !b.slip.key ? '一致' : unknown,
      '发货单与报告 · 核对商品、批次及供应商',
    ],
    [
      '适用范围与时间',
      !demo ? unknown : mismatch ? '待核实' : '匹配',
      '报告适用范围 · ' +
        (mismatch ? '生产晚于发货，需复核' : '核对本批次及发货日期，不按报告新旧判定'),
    ],
    [
      '必要检测项目',
      !sample ? unknown : missing ? '缺失项目 X' : '齐全',
      sample ? 'YL-RICE v1.0 §1 · 大米须含示例内部项目 X' : '项目清单 · 该商品或上传文件未配置',
    ],
    [
      '结果与限值',
      sample ? '符合示例' : unknown,
      sample ? 'YL-RICE v1.0 §2 · Y 为 0.20 ≤ 0.50 mg/kg' : '限值表 · 缺少适用规则或可靠提取值',
    ],
    [
      '真实性核验',
      repeated ? '编号重复' : unknown,
      '编号比对 · ' + (repeated ? '存在同号记录，需人工核实' : '未接入官方核验，请人工查验原件'),
    ],
  ]
  const fields = [
    ['报告编号', b.no],
    ['检测机构', '示例食品检测中心'],
    ['受检样品', p.name],
    ['适用范围', '仅本批次'],
    ['检验日期', b.date],
    ['签发日期', b.date],
    ['检测项目', '示例项目 Y' + (sample && !missing ? '、X' : '')],
    ['结果 / 单位', '0.20 mg/kg' + (sample && !missing ? '、检出记录齐全' : '')],
  ]
  function action(state: string) {
    if (state === '待补件' && !reason.trim()) return notify('请填写补件原因')
    save(
      (d) => {
        const x = d.batches.find((v) => v.id === b.id)!
        x.status = state
        x.reason = reason.trim()
        x.reviewer = '品控人员（模拟）'
        x.reviewed = now()
        d.tasks.find((v) => v.id === b.po)!.status = state === '人工通过' ? '已完成' : '待品控'
      },
      '品控人员 · ' + state + (reason ? ' · ' + reason : ''),
      b.id,
    )
    filter(state)
    show('')
    go('quality', b.id)
  }
  const paper = !doc ? (
    <Empty text="尚未提交此材料" />
  ) : doc.key ? (
    <Preview file={doc} />
  ) : (
    <div className="paper">
      <div className="paperTop">
        <span>Y L　/　{report ? 'TEST REPORT' : 'DELIVERY'}</span>演示样本
      </div>
      <h2>{report ? '示例食品检测中心' : supplierName(b.sid)}</h2>
      <h3>{report ? '检 验 检 测 报 告' : '发 货 单'}</h3>
      <div className="paperNo">编号　{report ? b.no : b.po}</div>
      <table>
        <tbody>
          {[
            ['委托单位', supplierName(b.sid)],
            ['样品名称', p.name],
            ['批次编号', b.id],
            [report ? '检验日期' : '发货日期', b.date],
            [report ? '适用范围' : '发货数量', report ? '本批次样品' : b.qty + ' ' + task.unit],
          ].map(([k, v]) => (
            <tr key={k}>
              <td>{k}</td>
              <td>{v}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {report && (
        <>
          <h4>检测结果</h4>
          <table>
            <thead>
              <tr>
                <th>检测项目</th>
                <th>结果</th>
                <th>单位</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>示例内部项目 Y</td>
                <td>0.20</td>
                <td>mg/kg</td>
              </tr>
              {sample && !missing && (
                <tr>
                  <td>示例内部项目 X</td>
                  <td>已检测</td>
                  <td>—</td>
                </tr>
              )}
            </tbody>
          </table>
          <p>检测依据　{sample ? 'YL-RICE v1.0' : '示例检测记录'}</p>
        </>
      )}
      <div className="seal">
        ★<br />
        演示样本
      </div>
      <div className="sign">
        {report ? '签发日期' : '发货日期'}　{b.date}
      </div>
      <small>仅用于产品演示 · 无实际证明效力</small>
    </div>
  )
  return (
    <>
      <div className="qc">
        <section className="card">
          <CardTitle
            title={
              <>
                <FileSearch />
                材料原文
              </>
            }
          >
            <button className="icon" title="放大预览" onClick={() => show('原文预览')}>
              <Maximize2 />
            </button>
          </CardTitle>
          <div className="fileBar flex">
            <Tabs items={['检测报告', '发货单']} value={tab} set={setTab} />
            <button className="link subtle" onClick={() => show('审核记录')}>
              <History />
              审核记录
            </button>
          </div>
          <div className="paperArea">{paper}</div>
          <div className="filename">
            <FileText size={16} />
            {doc?.name || '缺少文件'}
          </div>
        </section>
        <div className="stack">
          <section className="card">
            <CardTitle
              title={
                <>
                  <ScanText />
                  报告信息
                </>
              }
            >
              <Badge plain tone={demo ? 'purple' : 'gray'}>
                {demo ? '模拟提取' : '人工核对'}
              </Badge>
            </CardTitle>
            <div className="facts">
              {fields.map(([k, v]) => (
                <div key={k}>
                  <span>{k}</span>
                  <b>{demo ? v : '未提取'}</b>
                </div>
              ))}
            </div>
          </section>
          <section className="card grow">
            <CardTitle
              title={
                <>
                  <ShieldCheck />
                  辅助审核结果
                </>
              }
            >
              <span className="ruleLabel">示例内部规则（非真实国标）</span>
            </CardTitle>
            <div className="rules">
              {rules.map(([name, state, info]) => {
                const tone =
                  state === unknown ? 'gray' : /缺失|重复|待/.test(state) ? 'red' : 'green'
                const Icon =
                  tone === 'gray' ? HelpCircle : tone === 'red' ? AlertCircle : CheckCircle2
                return (
                  <div className={'rule ' + (tone === 'red' ? 'warning' : '')} key={name}>
                    <Icon className={'fg-' + tone} />
                    <div>
                      <strong>{name}</strong>
                      <small>{info}</small>
                    </div>
                    <Badge plain tone={tone}>
                      {state}
                    </Badge>
                  </div>
                )
              })}
            </div>
          </section>
        </div>
      </div>
      <section className="card qcActions flex">
        <div className="actions">
          <Badge>{b.status}</Badge>
          <span>
            {b.id}　{b.reason || b.reviewed || '请人工核验原件后审批'}
          </span>
        </div>
        <div className="actions">
          {p.cat === '蔬菜' && (
            <button
              onClick={() => {
                show('快检记录')
                set(b.test || '')
              }}
            >
              <FlaskConical />
              快检记录
            </button>
          )}
          {hold ? (
            <button
              className="primary"
              onClick={() => {
                save((d) => (d.sid = b.sid))
                go('supplier', b.po)
              }}
            >
              前往供应商补件
              <ArrowRight />
            </button>
          ) : pass ? (
            <button className="primary" onClick={() => go('fulfillment', task.oid)}>
              返回履约协同
              <ArrowRight />
            </button>
          ) : (
            <>
              <button
                className="danger"
                onClick={() => {
                  show('要求补件')
                  set(missing ? '请补交包含示例内部项目 X 的同批次报告' : '')
                }}
              >
                <RotateCcw />
                要求补件
              </button>
              <button
                disabled={b.status === '待复核'}
                onClick={() => {
                  show('标记待复核')
                  set('')
                }}
              >
                <ClipboardCheck />
                标记待复核
              </button>
              <button
                className="primary"
                disabled={!!missing || !b.slip || !b.report}
                onClick={() => {
                  show('人工确认通过')
                  set('')
                }}
              >
                <Check />
                人工确认通过
              </button>
            </>
          )}
        </div>
      </section>
      {modal && (
        <Modal title={modal} close={() => show('')} width={modal === '原文预览' ? 760 : 560}>
          {modal === '原文预览' ? (
            paper
          ) : modal === '审核记录' ? (
            <>
              <p>
                当前批次　{b.id} · {b.reviewer || '尚未审核'} {b.reviewed}
              </p>
              {b.versions?.map((v, i) => (
                <div className="stack docBox" key={i}>
                  历史报告 {v.no} · {v.reason}
                  {v.report && <Preview file={v.report} />}
                </div>
              ))}
              {db.logs
                .filter((l) => l.entity === b.id)
                .map((v, i) => (
                  <p key={i}>
                    {v.time}　{v.action}
                  </p>
                ))}
              <button onClick={() => go('fulfillment', task.oid)}>查看关联订单 {task.oid}</button>
            </>
          ) : modal === '快检记录' ? (
            <>
              <p>关联批次 {b.id}</p>
              <textarea value={reason} onChange={(e) => set(e.target.value)} />
              <button
                className="primary"
                onClick={() => {
                  save(
                    (d) => (d.batches.find((x) => x.id === b.id)!.test = reason),
                    '快检记录已保存',
                    b.id,
                  )
                  show('')
                }}
              >
                保存记录
              </button>
            </>
          ) : (
            <>
              <Note warn>
                当前批次 {b.id} · {p.name}
                。示例规则仅辅助判断，未联网核验。请确认已人工查验相关材料。
              </Note>
              <Field label={modal === '要求补件' ? '补件原因（必填）' : '审核备注（选填）'}>
                <textarea value={reason} onChange={(e) => set(e.target.value)} />
              </Field>
              <button
                className="primary"
                onClick={() =>
                  action(
                    modal === '要求补件'
                      ? '待补件'
                      : modal === '标记待复核'
                        ? '待复核'
                        : '人工通过',
                  )
                }
              >
                确认{modal === '人工确认通过' ? '通过' : modal}
              </button>
            </>
          )}
        </Modal>
      )}
    </>
  )
}
