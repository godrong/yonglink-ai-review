import { X } from 'lucide-react'
import type { ReactNode } from 'react'
import { needed, proofOf, type Line } from '../data/receiving'
import type { Doc } from '../data/model'
import type { useNoteEditor } from './useNoteEditor'
import { Photo } from './NoteParts'
import '../styles/slip-pages.css'
type Editor = ReturnType<typeof useNoteEditor>
export function PageField({
  pages,
  line,
  move,
}: {
  pages: Doc[]
  line: Line
  move: (pageKey: string) => void
}) {
  if (pages.length < 2) return null
  return (
    <select
      className="lineSource"
      aria-label={'所属页 ' + line.name}
      value={line.pageKey || ''}
      onChange={(ev) => move(ev.target.value)}
    >
      {!line.pageKey && (
        <option value="" disabled>
          待分配
        </option>
      )}
      {pages.map((p, i) => (
        <option key={p.key} value={p.key}>
          第 {i + 1} 页
        </option>
      ))}
    </select>
  )
}
export function SlipPages({
  e,
  locked,
  children,
}: {
  e: Editor
  locked: boolean
  children?: ReactNode
}) {
  const { pages, d, activePage, selectPage } = e
  const unassigned = d.lines.filter((l) => !l.pageKey).length
  return (
    <div className="slipPages">
      <div className="slipTools">
        <b>
          {pages.length} 页 · {d.lines.length} 项商品
        </b>
        {pages.length > 1 && (
          <button className="link" aria-pressed={!activePage} onClick={() => selectPage('')}>
            全部商品
          </button>
        )}
        {pages.length > 1 && unassigned > 0 && (
          <button className="link" onClick={() => selectPage('unassigned')}>
            待分配 {unassigned} 项
          </button>
        )}
        {!locked && children}
      </div>
      <div className="slipTiles">
        {pages.map((p, i) => {
          const rows = d.lines.filter((l) => l.pageKey === p.key)
          const required = rows.flatMap((l) => needed(l).map((k) => proofOf(l, k)))
          const page = '第 ' + (i + 1) + ' 页'
          return (
            <div className="slipTile" key={p.key} data-selected={p.key === activePage}>
              <Photo file={p} label={'送货单' + page} pick={() => selectPage(p.key!)} />
              <button
                className="slipPick"
                aria-pressed={activePage === p.key}
                aria-label={'查看' + page + '商品和材料'}
                onClick={() => selectPage(p.key!)}
              >
                <b>
                  {page} · {rows.length} 项
                </b>
                <span>
                  {required.length
                    ? '材料 ' + required.filter(Boolean).length + ' / ' + required.length
                    : rows.some((l) => l.freshOwner)
                      ? '共用鲜肉两证'
                      : rows.length
                        ? '待选类别'
                        : '待添加商品'}
                </span>
              </button>
              {!locked && i > 0 && (
                <button
                  className="slipDelete"
                  aria-label={'移除' + page}
                  title={'移除' + page}
                  disabled={e.busy}
                  onClick={() => e.removePage(p.key!)}
                >
                  <X size={15} />
                </button>
              )}
            </div>
          )
        })}
      </div>
      {e.detached.length > 0 && (
        <div className="lineIssue">
          缺少原图的 {e.detached.length} 项商品和材料已保留，补回原图后恢复。
          {!locked && (
            <button className="link" onClick={e.clearDetached}>
              移除这几项
            </button>
          )}
        </div>
      )}
    </div>
  )
}
export function PageSummary({ e }: { e: Editor }) {
  const i = e.pages.findIndex((p) => p.key === e.activePage)
  return (
    <div className="pageSummary">
      <b>
        {e.activePage === 'unassigned' ? '待分配' : i >= 0 ? '第 ' + (i + 1) + ' 页' : '全部商品'} ·{' '}
        {e.visible.length} 项
      </b>
      <span>{e.d.no}</span>
      {e.activePage && (
        <button className="link" onClick={() => e.selectPage('')}>
          查看全部 {e.d.lines.length} 项
        </button>
      )}
    </div>
  )
}
