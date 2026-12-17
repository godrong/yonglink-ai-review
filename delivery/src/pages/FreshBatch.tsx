import type { Line } from '../data/receiving'
import { isPackaged } from '../data/fresh'
import '../styles/fresh.css'

export function PackagingOptions({
  line: l,
  set,
  shared,
}: {
  line: Line
  set: (v: Partial<Line>) => void
  shared?: boolean
}) {
  const packed = isPackaged(l)
  return (
    <div className="packOptions">
      <label>
        <input
          type="checkbox"
          aria-label={'预包装 ' + l.name}
          checked={packed}
          onChange={(ev) => set({ prepacked: ev.target.checked })}
        />
        预包装食品
      </label>
      {l.cat === '鲜肉' && !packed && (
        <label>
          <input
            type="checkbox"
            aria-label={'单独批次 ' + l.name}
            checked={!!l.separateBatch}
            onChange={(ev) => set({ separateBatch: ev.target.checked })}
          />
          单独批次
        </label>
      )}
      <span>
        {packed
          ? '按商品、批次单独上传'
          : shared
            ? '共用本批鲜肉两证'
            : l.cat === '鲜肉'
              ? '本项单独上传两证'
              : ''}
      </span>
    </div>
  )
}
