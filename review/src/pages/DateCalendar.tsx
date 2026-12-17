import { useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'

const iso = (d: Date) => d.toISOString().slice(0, 10)
const shift = (date: Date, days: number) => new Date(+date + days * 86400000)

export function DateCalendar({
  anchor,
  value,
  choose,
  close,
}: {
  anchor: HTMLElement
  value: string
  choose: (day: string) => void
  close: () => void
}) {
  // 今天按设备本地时间确定，日历只用年月日做运算。
  const now = new Date()
  const today = iso(new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())))
  const [cursor, move] = useState(() => new Date((value || today) + 'T00:00:00Z'))
  const year = cursor.getUTCFullYear()
  const month = cursor.getUTCMonth()
  const first = new Date(Date.UTC(year, month, 1))
  const start = shift(first, -((first.getUTCDay() + 6) % 7))
  const dialog = useRef<HTMLDialogElement>(null)
  const focused = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    const el = dialog.current!
    el.showModal()
    const place = () => {
      const rect = anchor.getBoundingClientRect()
      const { offsetWidth: w, offsetHeight: h } = el
      const below = rect.bottom + 6
      const top = below + h <= window.innerHeight - 8 ? below : rect.top - h - 6
      el.style.left = Math.max(8, Math.min(rect.right - w, window.innerWidth - w - 8)) + 'px'
      el.style.top = Math.max(8, top >= 8 ? top : (window.innerHeight - h) / 2) + 'px'
    }
    place()
    window.addEventListener('resize', place)
    return () => {
      window.removeEventListener('resize', place)
      el.close()
    }
  }, [anchor])
  useLayoutEffect(() => focused.current?.focus({ preventScroll: true }), [cursor])
  const step = (amount: number) => {
    const end = new Date(Date.UTC(year, month + amount + 1, 0))
    move(new Date(Date.UTC(year, month + amount, Math.min(cursor.getUTCDate(), end.getUTCDate()))))
  }
  return createPortal(
    <dialog
      ref={dialog}
      className="dateCalendar"
      aria-label="选择日期"
      onCancel={close}
      onClick={(e) => {
        e.stopPropagation()
        if (e.target === e.currentTarget) close()
      }}
      onKeyDown={(e) => {
        const days: Record<string, number> = {
          ArrowLeft: -1,
          ArrowRight: 1,
          ArrowUp: -7,
          ArrowDown: 7,
        }
        if (days[e.key]) {
          e.preventDefault()
          move(shift(cursor, days[e.key]))
        }
        if (e.key === 'PageUp' || e.key === 'PageDown') {
          e.preventDefault()
          step(e.key === 'PageUp' ? -1 : 1)
        }
      }}
    >
      <div className="dateSheet">
        <div className="dateControls">
          <button type="button" aria-label="上个月" onClick={() => step(-1)}>
            <ChevronLeft />
          </button>
          <strong aria-live="polite">
            {year} 年 {month + 1} 月
          </strong>
          <button type="button" aria-label="下个月" onClick={() => step(1)}>
            <ChevronRight />
          </button>
          <button type="button" aria-label="关闭日历" onClick={close}>
            <X />
          </button>
        </div>
        <div className="dateGrid">
          {Array.from('一二三四五六日', (d) => (
            <span key={d}>{d}</span>
          ))}
          {Array.from({ length: 42 }, (_, i) => {
            const d = shift(start, i),
              key = iso(d),
              active = key === iso(cursor)
            return (
              <button
                type="button"
                key={key}
                aria-label={key}
                aria-pressed={key === value}
                aria-current={key === today ? 'date' : undefined}
                className={d.getUTCMonth() !== month ? 'otherMonth' : ''}
                tabIndex={active ? 0 : -1}
                ref={active ? focused : null}
                onClick={() => choose(key)}
              >
                {d.getUTCDate()}
              </button>
            )
          })}
        </div>
        <div className="dateTools">
          <button type="button" onClick={() => choose('')}>
            清空
          </button>
          <button type="button" onClick={() => choose(today)}>
            今天
          </button>
        </div>
      </div>
    </dialog>,
    document.body,
  )
}
