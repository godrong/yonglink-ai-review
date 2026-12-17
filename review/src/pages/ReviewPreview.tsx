import { useLayoutEffect, useRef, useState } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  FileSearch,
  Focus,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
  ScanLine,
} from 'lucide-react'
import { reviewTitle, type Check } from '../data/review'

// 坐标以页面宽高的百分比保存，缩放时标注跟随同一个页面。
export type Page = {
  file: string
  page: number
  image: string
  expiry?: { until: string; box: [number, number, number, number] }
  url?: string
  pdf?: boolean
  box?: [number, number, number, number]
  note: string
}
type Bundle = { report: string; items: Record<string, Page[]> }
let bundle: Bundle | undefined
export function pagesFor(key: string, id: string) {
  const data = document.getElementById('review-pages')
  if (!data) return []
  bundle ??= JSON.parse(data.textContent || '{}') as Bundle
  return bundle.report === key ? bundle.items[id] || [] : []
}

function Excerpt({ item, marked }: { item: Check; marked: boolean }) {
  const client = item.finding.match(/委托单位["”]?栏为\s*([^，。]+)/)?.[1]
  const positive = item.level === '初筛通过' || item.level === '人工核验'
  return (
    <div className="rvExcerptPage">
      <small>
        {item.source}　·　{item.id}
      </small>
      <h3>{reviewTitle(item)}</h3>
      <p>{item.evidence}</p>
      <div>{client ? '委托单位' : item.level === '人工核验' ? '复核要点' : '报告摘录'}</div>
      <mark className={marked && !positive ? 'marked' : ''}>{client || item.finding}</mark>
      {item.basis && <p>{item.basis}</p>}
    </div>
  )
}
export default function ReviewPreview({
  item,
  reportKey,
  onPage,
}: {
  item: Check
  reportKey: string
  onPage: (n: number) => void
}) {
  return <DocumentPreview pages={pagesFor(reportKey, item.id)} item={item} onPage={onPage} />
}

export function DocumentPreview({
  pages,
  item,
  onPage,
  initialZoom = 100,
}: {
  pages: Page[]
  item?: Check
  onPage?: (n: number) => void
  initialZoom?: number
}) {
  const [index, setIndex] = useState(0)
  const [zoom, scale] = useState(initialZoom)
  const [marked, mark] = useState(true)
  const [large, expand] = useState(false)
  const area = useRef<HTMLDivElement>(null)
  const surface = useRef<HTMLDivElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const current = pages[index]
  const box = current?.box
  const image =
    current && (current.url || document.getElementById('rv-image-' + current.image)?.textContent)
  const manual = !item || item.level === '人工核验' || item.level === '初筛通过'
  function center() {
    const view = area.current
    const page = surface.current
    if (!view || !page) return
    const x = box ? (box[0] + box[2] / 2) / 100 : 0.5
    const y = box ? (box[1] + box[3] / 2) / 100 : 0
    view.scrollLeft = page.offsetLeft + x * page.offsetWidth - view.clientWidth / 2
    view.scrollTop = page.offsetTop + y * page.offsetHeight - view.clientHeight / 2
  }
  useLayoutEffect(() => {
    if (large) dialog.current?.showModal()
    const observer = new ResizeObserver(center)
    if (surface.current) observer.observe(surface.current)
    if (area.current) observer.observe(area.current)
    center()
    return () => observer.disconnect()
  }, [index, zoom, large])
  function locate() {
    mark(true)
    if (box) scale(Math.min(300, Math.max(125, Math.floor((80 / box[2]) * 4) * 25)))
    requestAnimationFrame(center)
  }
  function flip(delta: number) {
    onPage?.(index + delta)
    setIndex(index + delta)
    scale(100)
    mark(true)
  }
  const label = manual ? '核对位置' : '问题位置'
  const controls = (
    <>
      <div className="rvPreviewTitle flex">
        <h2>
          <FileSearch />
          {image ? '材料预览' : '报告摘录'}
        </h2>
        <div className="actions">
          {(box || (!image && !manual)) && (
            <button className="link" aria-pressed={marked} onClick={() => mark(!marked)}>
              {marked ? <EyeOff /> : <Eye />}
              {marked ? '隐藏标注' : '显示标注'}
            </button>
          )}
          <button
            className="icon"
            aria-label={large ? '退出大图' : '放大预览'}
            title={large ? '退出大图' : '放大预览'}
            onClick={() => expand(!large)}
          >
            {large ? <Minimize2 /> : <Maximize2 />}
          </button>
        </div>
      </div>
      {!current?.pdf && (
        <div className="rvTools">
          <div>
            <button
              className="icon"
              aria-label="缩小"
              disabled={zoom <= 50}
              onClick={() => scale(zoom - 25)}
            >
              <Minus />
            </button>
            <button className="link subtle" title="恢复原始宽度" onClick={() => scale(100)}>
              {zoom}%
            </button>
            <button
              className="icon"
              aria-label="放大"
              disabled={zoom >= 300}
              onClick={() => scale(zoom + 25)}
            >
              <Plus />
            </button>
            {box && (
              <button
                className="icon"
                title={'定位' + label}
                aria-label={'定位' + label}
                onClick={locate}
              >
                <Focus />
              </button>
            )}
          </div>
          {pages.length > 1 ? (
            <div>
              <button
                className="icon"
                aria-label="上一张材料"
                disabled={index === 0}
                onClick={() => flip(-1)}
              >
                <ChevronLeft />
              </button>
              <span>
                {index + 1} / {pages.length}
              </span>
              <button
                className="icon"
                aria-label="下一张材料"
                disabled={index === pages.length - 1}
                onClick={() => flip(1)}
              >
                <ChevronRight />
              </button>
            </div>
          ) : (
            <span>{image ? '相关页' : '仅有文字'}</span>
          )}
        </div>
      )}
      {current?.pdf && image ? (
        <object
          data={image}
          type="application/pdf"
          aria-label={current.file}
          style={{ width: '100%', flex: 1, minHeight: 0 }}
        >
          <a href={image} download={current.file}>
            下载 PDF
          </a>
        </object>
      ) : (
        <div ref={area} className="rvViewport">
          <div
            ref={surface}
            className="rvSurface"
            style={{ width: zoom + '%', fontSize: zoom + '%' }}
          >
            {image ? (
              <>
                <img
                  key={current.image}
                  src={image}
                  alt={current.file + ' 第 ' + current.page + ' 页'}
                  onLoad={center}
                />
                {marked && box && (
                  <button
                    className="rvMark"
                    aria-label={label}
                    title={current.note}
                    onClick={locate}
                    style={{
                      left: box[0] + '%',
                      top: box[1] + '%',
                      width: box[2] + '%',
                      height: box[3] + '%',
                    }}
                  />
                )}
              </>
            ) : (
              item && <Excerpt item={item} marked={marked} />
            )}
          </div>
        </div>
      )}
      <div className="rvCaption">
        {image && (
          <div className="rvPageName">
            <span title={current.file}>{current.file}</span>
            {current.pdf ? (
              <a href={image} download={current.file}>
                下载
              </a>
            ) : (
              /\.(pdf|docx?|xlsx?)$/i.test(current.file) && <small>第 {current.page} 页</small>
            )}
          </div>
        )}
        <div className={'rvExplanation' + (marked && box ? ' highlighted' : '')}>
          <ScanLine size={17} />
          <span>{image ? current.note : '当前仅有评审报告文字，未附对应原件。'}</span>
        </div>
      </div>
    </>
  )
  return (
    <section className="card rvPreview">
      {large ? (
        <dialog
          ref={dialog}
          aria-label="材料大图"
          onCancel={() => expand(false)}
          onClick={(e) => {
            if (e.target === dialog.current) expand(false)
          }}
        >
          {controls}
        </dialog>
      ) : (
        controls
      )}
    </section>
  )
}
