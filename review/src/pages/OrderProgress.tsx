import { displayNote } from '../data/fresh'
import { SlipSummary } from './SlipLibrary'
import { Check, ClipboardList } from 'lucide-react'
import { needed, type Note } from '../data/receiving'
import '../styles/order-progress.css'

export default function OrderProgress({
  note,
  compact = false,
}: {
  note: Note
  compact?: boolean
}) {
  note = displayNote(note)
  const missing = note.lines.reduce(
    (n, l) => n + needed(l).filter((k) => !l.proofs.some((p) => p.kind === k)).length,
    0,
  )
  const received = note.lines.reduce((n, l) => n + l.proofs.length, 0)
  const stage = note.status === '已通过' ? 3 : note.status === '待人审' ? 2 : 1
  const steps = [
    '已建工单',
    note.status === '待供应商修改' ? '退回修改' : missing ? '待补材料' : '材料齐全',
    '人工复核',
    '已通过',
  ]
  return (
    <div className={'orderProgress' + (compact ? ' compact' : '')}>
      <div className="orderTop">
        <b>
          <ClipboardList size={16} />
          工单号 {note.id}
        </b>
        <span>第 {note.versions.length + 1} 次提交</span>
      </div>
      <SlipSummary note={note} />
      {note.lines.some((l) => l.qualification) && (
        <div className="localSlipSummary">
          提交时复用企业资质 · {note.lines.filter((l) => l.qualification).length} 项商品 ·{' '}
          {[...new Set(note.lines.map((l) => l.qualification?.annual).filter(Boolean))].join(
            '、',
          ) || '品控已审核'}
        </div>
      )}
      <ol>
        {steps.map((label, index) => (
          <li
            key={index}
            aria-current={index === stage ? 'step' : undefined}
            className={index <= stage ? 'reached' : ''}
          >
            <i>{index < stage || stage === 3 ? <Check size={12} /> : index + 1}</i>
            {label}
          </li>
        ))}
      </ol>
      {!compact && (
        <div className="orderInfo">
          <span>送货单 {note.no}</span>
          <span>
            已交 {received} 份材料{missing ? '，待补 ' + missing + ' 份' : ''}
          </span>
          {note.createdAt && <span>建单时间 {note.createdAt}</span>}
        </div>
      )}
    </div>
  )
}
