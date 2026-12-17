import { useState } from 'react'
import {
  AlarmClockCheck,
  AlertTriangle,
  History,
  Send,
  SlidersHorizontal,
  ShieldAlert,
} from 'lucide-react'
import { Badge, CardTitle, Empty, Field, Modal, Note, useApp } from '../ui'
import {
  gradeExamples,
  now,
  product,
  supplierName,
  type Complaint,
  type RiskRules,
} from '../data/model'
import { currentGrade, defaultRules, grades, points, type SupplierRisk } from '../data/risk'
import '../styles/supplier-risk.css'

function Rules({ close }: { close: () => void }) {
  const { db, save } = useApp()
  const initial = db.riskRules ?? defaultRules
  const [rules, edit] = useState<RiskRules>(initial)
  const valid =
    Object.values(rules).every((n) => Number.isSafeInteger(n) && n >= 0 && n <= 9999) &&
    rules.A > rules.B &&
    rules.B > rules.C &&
    rules.C > 0
  function input(key: keyof RiskRules) {
    return (
      <input
        aria-label={key === 'threshold' ? '上报阈值' : key + ' 级分值'}
        type="number"
        min={key === 'threshold' ? 0 : 1}
        max={9999}
        step="1"
        value={Number.isNaN(rules[key]) ? '' : rules[key]}
        onChange={(e) => edit({ ...rules, [key]: e.target.valueAsNumber })}
      />
    )
  }
  return (
    <Modal title="投诉评级与预警规则" close={close} width={630}>
      <Note warn>以下为演示示例，企业评级标准待确定。人工评级优先，其他未定级投诉只计次数。</Note>
      <table className="grading">
        <thead>
          <tr>
            <th>等级</th>
            <th>示例情形</th>
            <th>每次分值</th>
          </tr>
        </thead>
        <tbody>
          {grades.map((g) => (
            <tr key={g}>
              <td>
                <Badge plain tone={g === 'A' ? 'red' : g === 'B' ? 'orange' : 'blue'}>
                  {g + ' 级'}
                </Badge>
              </td>
              <td>{gradeExamples[g]}</td>
              <td>{input(g)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex">
        <strong>上报阈值</strong>
        <div className="actions grading">累计分数超过 {input('threshold')} 分时提醒</div>
      </div>
      <div className="docBox">
        <strong>示例　3 次 B 级 + 1 次 C 级</strong>
        <p>
          {valid
            ? '3 × ' +
              rules.B +
              ' + 1 × ' +
              rules.C +
              ' = ' +
              (3 * rules.B + rules.C) +
              ' 分，' +
              (3 * rules.B + rules.C > rules.threshold ? '需要上报' : '未超阈值')
            : '请输入 0 至 9999 的整数，等级分值需满足 A > B > C > 0。'}
        </p>
      </div>
      <p>
        按所选周期内各等级投诉次数乘以对应分值后求和。保存后立即重算，已保存的上报记录保留当时的规则。
      </p>
      <div className="flex">
        <button className="link" onClick={() => edit(defaultRules)}>
          恢复示例值
        </button>
        <div className="actions">
          <button onClick={close}>取消</button>
          <button
            className="primary"
            disabled={!valid}
            onClick={() => {
              save(
                (d) => {
                  d.riskRules = rules
                },
                '评分规则已更新，已重新计算预警',
                '售后风险',
              )
              close()
            }}
          >
            保存规则
          </button>
        </div>
      </div>
    </Modal>
  )
}

export function SupplierRiskPanel({
  rows,
  onOpen,
  unlinked,
}: {
  rows: SupplierRisk[]
  onOpen: (c: Complaint) => void
  unlinked: number
}) {
  const { db, save } = useApp()
  const [mode, setMode] = useState<'rules' | 'history' | 'detail' | 'report' | 'closed'>('closed')
  const [sid, select] = useState('')
  const [note, setNote] = useState('')
  const row = rows.find((r) => r.sid === sid)
  const rules = db.riskRules ?? defaultRules
  const close = () => setMode('closed')
  function inspect(r: SupplierRisk, report = false) {
    select(r.sid)
    setMode(report ? 'report' : 'detail')
    setNote('')
  }
  function submit(r: SupplierRisk) {
    if (!r.exceeded || r.prior) return
    const { sid, from, to, score, items, rules } = r
    const snapshot = {
      sid,
      from,
      to,
      score,
      items,
      rules,
      time: now(),
      actor: db.role,
      note: note.trim(),
    }
    save(
      (d) => {
        d.riskReports = [snapshot, ...(d.riskReports ?? [])]
      },
      '已模拟上报 · ' + supplierName(sid) + ' ' + score + ' 分',
      sid,
    )
    close()
  }
  return (
    <section className="card supplierRisk">
      <CardTitle
        title={
          <>
            供应商投诉预警<em>示例</em>
          </>
        }
      >
        <button className="link subtle" onClick={() => setMode('history')}>
          <History />
          上报记录
        </button>
        <button onClick={() => setMode('rules')}>
          <SlidersHorizontal />
          评级规则
        </button>
      </CardTitle>
      <div className="riskFormula">
        <span>每次计分</span>
        {grades.map((g) => (
          <b key={g}>
            {g} 级 {rules[g]} 分
          </b>
        ))}
        <span className="limit">
          <ShieldAlert size={15} />
          超过 {rules.threshold} 分提醒上报
        </span>
      </div>
      {rows.length ? (
        <div className="table">
          <table aria-label="供应商投诉预警">
            <thead>
              <tr>
                {['供应商', '投诉次数', 'A / B / C 次数', '风险积分', '预警状态', '操作'].map(
                  (k) => (
                    <th key={k}>{k}</th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.sid} className={r.exceeded ? 'exceeded' : ''}>
                  <td>
                    <button className="link supplierName" onClick={() => inspect(r)}>
                      {supplierName(r.sid)}
                    </button>
                  </td>
                  <td>{r.records.length} 次</td>
                  <td>
                    <span className="gradeCounts">
                      {grades.map((g) => (
                        <span key={g}>{r.counts[g]}</span>
                      ))}
                    </span>
                  </td>
                  <td title={points(r.counts, r.rules)}>
                    <div className="scoreCell">
                      <strong>{r.score}</strong>
                      <span>
                        <i
                          style={{
                            width:
                              Math.min(100, (r.score / Math.max(1, rules.threshold)) * 100) + '%',
                          }}
                        />
                      </span>
                    </div>
                  </td>
                  <td>
                    {!r.exceeded ? (
                      <Badge plain tone="green">
                        未超阈值
                      </Badge>
                    ) : r.prior ? (
                      <Badge tone="blue" plain>
                        已上报
                      </Badge>
                    ) : (
                      <span className="pendingRisk">
                        <AlertTriangle size={14} />
                        待上报
                      </span>
                    )}
                  </td>
                  <td>
                    {r.exceeded && !r.prior ? (
                      <button className="reportAction" onClick={() => inspect(r, true)}>
                        <Send />
                        上报
                      </button>
                    ) : (
                      <button className="link" onClick={() => inspect(r)}>
                        查看明细
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty text="本期暂无可计入的供应商投诉" />
      )}
      <div className="riskFoot">
        按供货来源预警，含待调查投诉，不代表责任认定。
        {unlinked > 0 && '另有 ' + unlinked + ' 次来源未知。'}
      </div>
      {mode === 'rules' && <Rules close={close} />}
      {mode === 'history' && (
        <Modal title="模拟上报记录" close={close} width={660}>
          <Note>全部统计周期的上报快照，仅在当前浏览器留存，未向外部发送。</Note>
          {!db.riskReports?.length && <Empty text="暂无上报记录" />}
          {db.riskReports?.map((report, i) => (
            <div key={i} className="docBox riskReceipt">
              <div className="flex">
                <strong>
                  {supplierName(report.sid)} · {report.score} 分
                </strong>
                <Badge>已模拟上报</Badge>
              </div>
              <p>
                {report.from} 至 {report.to}　阈值 {report.rules.threshold} 分
              </p>
              <p>
                {grades
                  .map(
                    (g) =>
                      g +
                      ' 级 ' +
                      report.items.filter((x) => x.grade === g).length +
                      ' 次 × ' +
                      report.rules[g] +
                      ' 分',
                  )
                  .join('　')}
              </p>
              <p>计分投诉　{report.items.map((x) => x.id + ' (' + x.grade + ')').join('、')}</p>
              {report.note && <div>{report.note}</div>}
              <small>
                {report.actor} · {report.time}
              </small>
            </div>
          ))}
        </Modal>
      )}
      {row && (mode === 'detail' || mode === 'report') && (
        <Modal
          title={mode === 'report' ? '模拟上报供应商风险' : '供应商投诉明细'}
          close={close}
          width={730}
        >
          <div className="flex">
            <h3>
              {row.sid} · {supplierName(row.sid)}
            </h3>
            <small>
              {row.from} 至 {row.to}
            </small>
          </div>
          <div className="docBox riskReceipt">
            <div className="flex">
              <strong>
                {points(row.counts, rules)} = {row.score} 分
              </strong>
              <Badge plain tone={row.exceeded ? 'red' : 'green'}>
                {row.exceeded ? '超过阈值 ' + (row.score - rules.threshold) + ' 分' : '未超阈值'}
              </Badge>
            </div>
            <p>
              共 {row.records.length} 次投诉，
              {row.records.filter((c) => c.responsibility === '待调查').length} 次责任待调查，
              {row.records.length - row.items.length} 次待评级。已核实为内部或其他责任的记录不计入。
            </p>
          </div>
          <div className="table breakdown">
            <table>
              <thead>
                <tr>
                  {['投诉编号', '日期', '商品', '分类', '计分等级', '积分'].map((k) => (
                    <th key={k}>{k}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {row.records.map((c) => {
                  const g = currentGrade(c)
                  return (
                    <tr key={c.id}>
                      <td>
                        {mode === 'detail' ? (
                          <button
                            className="link"
                            onClick={() => {
                              close()
                              onOpen(c)
                            }}
                          >
                            {c.id}
                          </button>
                        ) : (
                          c.id
                        )}
                      </td>
                      <td>{c.date}</td>
                      <td>{product(c.pid)?.name}</td>
                      <td>{c.cat}</td>
                      <td>{g ? g + ' 级 · ' + (c.confirmed ? '人工' : '建议') : '待确认'}</td>
                      <td>{g ? rules[g] : '—'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          {mode === 'report' ? (
            <>
              <Field label="上报备注（选填）">
                <textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="填写需要复核的批次或建议处理方式"
                />
              </Field>
              <Note warn>本次上报只记录在演示系统，不会通知外部人员或认定供应商责任。</Note>
              <div className="actions end">
                <button onClick={close}>取消</button>
                <button className="reportAction" onClick={() => submit(row)}>
                  <Send />
                  确认模拟上报
                </button>
              </div>
            </>
          ) : row.prior ? (
            <Note>
              <AlarmClockCheck size={15} /> 已于 {row.prior.time} 模拟上报
            </Note>
          ) : row.exceeded ? (
            <button className="reportAction" onClick={() => inspect(row, true)}>
              模拟上报
            </button>
          ) : null}
        </Modal>
      )}
    </section>
  )
}
