import { bindFresh, editFresh, isPackaged } from '../data/fresh'
import { linkOriginals, localSlip, repeatedPage, useOpenSlip } from './SlipLibrary'
// 填送货单的全部步骤，电脑页和手机页共用，只有界面不同
import { forSubmission, useQualification } from './useQualification'
import { useRef, useState } from 'react'
import { useApp } from '../ui'
import { day, now, supplierName, type DB, type Doc } from '../data/model'
import {
  blocked,
  check,
  guessCategory,
  points,
  proofOf,
  submit,
  toSupplier,
  type Issue,
  type Kind,
  type Line,
  type Note,
  type Proof,
} from '../data/receiving'
import {
  afterReview,
  corrected,
  firstTry,
  papers,
  sampleDoc,
  slips,
  type SlipId,
} from '../data/samples'
import { readProof, readSlip } from '../data/api'

const emptyLine = (id: string): Line => ({
  id,
  cat: '',
  name: '',
  spec: '',
  qty: '',
  unit: '',
  made: '',
  proofs: [],
})
const nextId = (lines: Line[]) => String(Math.max(0, ...lines.map((l) => +l.id)) + 1)
const blank = (sid: string): Note => ({
  id: '',
  no: '',
  sid,
  date: day(),
  source: '供应商上传',
  entry: '手工填写',
  lines: [],
  issues: [],
  status: '待供应商修改',
  updated: '',
  rev: 0,
  versions: [],
  notices: [],
})

export function useNoteEditor(
  old: Note | undefined,
  agent: boolean,
  // 手机上交单由后端机审，不在手机上算
  send?: (key: string, d: Note) => Promise<Note>,
) {
  const { db, save, notify, go } = useApp()
  const catalog = useOpenSlip()
  const [unread, setUnread] = useState<Doc>()
  const key = old?.id || 'new-' + db.sid
  const all = db.notes || []
  const linked = linkOriginals(db.noteDrafts?.[key] || old || blank(db.sid))
  const pages = linked.file ? [linked.file, ...(linked.extraPages || [])] : []
  // 旧草稿可能删过图片，但商品和已传的证明还留着。保留原数据，待补回原图或明确移除。
  const detached = linked.lines.filter((l) => l.pageKey && !pages.some((p) => p.key === l.pageKey))
  const raw = detached.length
    ? { ...linked, lines: linked.lines.filter((l) => !detached.includes(l)) }
    : linked
  const [selected, selectPage] = useState('')
  const activePage =
    (selected === 'unassigned' && raw.lines.some((l) => !l.pageKey)) ||
    pages.some((f) => f.key === selected)
      ? selected
      : ''
  const existing = !old && raw.no.trim() ? catalog.find(raw) : undefined
  const coverage = useQualification(raw, !send)
  const base = send ? raw : coverage.note
  const d = { ...base, lines: bindFresh(base.lines) }
  const [busy, setBusy] = useState<string[]>([])
  const [trouble, setTrouble] = useState<Record<string, string>>({})
  const reading = (k: string) => busy.includes(k)
  const edit = (change: (n: Note) => void) =>
    save((s: DB) => {
      s.noteDrafts ||= {}
      const draft = linkOriginals(s.noteDrafts[key] || structuredClone(old || blank(db.sid)))
      s.noteDrafts[key] = draft
      editFresh(draft, change)
    })
  const setLine = (id: string, v: Partial<Line>) =>
    edit((n) => {
      const line = n.lines.find((l) => l.id === id)
      if (line) Object.assign(line, v)
    })
  async function work(k: string, run: () => Promise<void>) {
    setBusy((b) => [...b, k])
    setTrouble((t) => ({ ...t, [k]: '' }))
    let ok = true
    try {
      await run()
    } catch (e) {
      ok = false
      const { message, name } = e as Error
      setTrouble((t) => ({ ...t, [k]: message + (name === '传错' ? '' : '，请手工填写') }))
    }
    setBusy((b) => b.filter((x) => x !== k))
    return ok
  }
  const manualSlip = (file: Doc) => {
    selectPage('')
    edit((n) =>
      Object.assign(n, blank(db.sid), {
        file,
        date: '',
        lines: [emptyLine('1')],
        extraPages: undefined,
        slipSupplier: undefined,
      }),
    )
    setUnread(undefined)
    setTrouble({})
  }
  const pageLock = useRef(false)
  async function updatePages(task: () => Promise<void>) {
    if (old || pageLock.current || busy.length) return false
    pageLock.current = true
    try {
      return await work('slip', task)
    } finally {
      pageLock.current = false
    }
  }
  const loadSlip = (file: Doc, model = false, replaceDraft = false) =>
    updatePages(async () => {
      setUnread(undefined)
      const sample = !model && !agent && !send && (await localSlip(file).catch(() => undefined))
      const existing = sample && catalog.find(sample)
      if (sample && sample.sid !== db.sid)
        throw Object.assign(Error('该演示单属于其他供应商，请核对登录账号。'), { name: '传错' })
      if (existing) {
        catalog.open(existing)
        return
      }
      const keep = replaceDraft || !!(d.file || d.no || d.lines.length)
      const offline =
        document.documentElement.hasAttribute('data-standalone') &&
        !file.key?.startsWith('/samples/')
      const result: ReturnType<typeof readSlip> = offline
        ? Promise.reject(new Error('离线版未识别出这张图片'))
        : readSlip(file, model)
      const { data, mode } = await result.catch((e: Error) => {
        if (!model) {
          if (keep) setUnread(file)
          else
            edit((n) => {
              n.file = file
              n.date = ''
            })
        }
        const text = e.message === '没有连上后端服务' ? '当前未连接文字识别服务' : e.message
        throw Object.assign(
          Error(
            text + (keep ? '，已保留原草稿。' : '，图片已保存，请手工填写单号、日期并添加商品。'),
          ),
          { name: '传错' },
        )
      })
      if (!data.lines.length && data.other) {
        const text = `这张是${data.other}，不是送货单。请先传送货单，${data.other}在下一步按商品上传`
        throw Object.assign(Error(text), { name: '传错' })
      }
      if (!data.lines.length) {
        if (keep) setUnread(file)
        else
          edit((n) => {
            n.file = file
            n.date = ''
          })
        throw Object.assign(
          Error(
            keep ? '没有识别出商品，已保留原草稿。' : '图片已保存，没有识别出商品，请手工添加。',
          ),
          { name: '传错' },
        )
      }
      if (data.supplier && data.supplier !== supplierName(d.sid))
        notify('送货单上写的是' + data.supplier + '，和当前供应商不一样，请核对')
      selectPage('')
      edit((n) => {
        n.file = file
        n.slipSupplier = data.supplier?.trim() || undefined
        n.extraPages = undefined
        n.no = data.no
        n.date = data.date
        n.entry = mode
        n.lines = data.lines.map((l, i) => ({
          id: String(i + 1),
          cat: guessCategory(l.name),
          ...l,
          pageKey: file.key,
          proofs: [],
        }))
      })
    })
  const appendPage = (file: Doc) =>
    updatePages(async () => {
      const stop = (message: string): never => {
        throw Object.assign(Error(message), { name: '传错' })
      }
      const first = d.file?.key
      if (!first || !file.key) return stop('请先上传送货单首页')
      const sample = send ? undefined : await localSlip(file).catch(() => undefined)
      const pageKey = sample?.pageKey || file.key
      if (
        pages.some((p) => p.key === pageKey) ||
        (!send && (await repeatedPage(file, pages).catch(() => false)))
      )
        return stop('这页已在当前送货单中，没有重复添加')
      const norm = (v: string) => v.normalize('NFKC').replace(/\s/g, '').toUpperCase()
      let items: Partial<Line>[] = []
      let no = '',
        date = '',
        supplier = ''
      if (sample) {
        if (sample.sid !== d.sid) return stop('续页来自另一家供应商，请核对后再上传')
        no = sample.no
        date = sample.date || ''
        items = sample.items || []
      } else if (!document.documentElement.hasAttribute('data-standalone')) {
        const read = await readSlip(file).catch(() => undefined)
        if (read) {
          const data = read.data
          if (data.other && !data.lines.length) return stop('这是材料，请在对应商品下上传')
          no = data.no || ''
          date = data.date || ''
          supplier = data.supplier || ''
          items = data.lines.map((l) => ({ ...l, cat: guessCategory(l.name) }))
        }
      }
      if (no && d.no && norm(no) !== norm(d.no)) return stop('续页单号与当前送货单不一致，未添加')
      if (date && d.date && date !== d.date) return stop('续页日期与当前送货单不一致，未添加')
      if (supplier && d.slipSupplier && norm(supplier) !== norm(d.slipSupplier))
        return stop('续页供货单位不一致，未添加')
      const restore = detached.some((l) => l.pageKey === pageKey)
      const manual = !items.length && !restore
      const doc = sample ? { ...file, key: pageKey } : file
      edit((n) => {
        if (n.file?.key !== first || n.extraPages?.some((p) => p.key === pageKey)) return
        n.no ||= no
        n.date ||= date
        const extra = (n.extraPages ||= [])
        // 补回已知原图时按原顺序插入，避免第 2 页排到第 3 页之后。
        const next =
          sample && extra.find((p) => sample.keys.indexOf(p.key!) > sample.keys.indexOf(pageKey))
        extra.splice(next ? extra.indexOf(next) : extra.length, 0, doc)
        if (restore) return
        const before = next ? n.lines.findIndex((l) => l.pageKey === next.key) : -1
        let at = before < 0 ? n.lines.length : before
        for (const item of manual ? [{}] : items) {
          const id = item.id && !n.lines.some((l) => l.id === item.id) ? item.id : nextId(n.lines)
          n.lines.splice(at++, 0, { ...emptyLine(id), ...item, id, pageKey, proofs: [] })
        }
      })
      selectPage(pageKey)
      if (manual)
        setTrouble((t) => ({ ...t, slip: '未识别出续页商品，已为这页添加一行，请对照原图填写。' }))
      else if (!no || !d.no) notify('请核对续页是否属于同一张送货单')
    })
  function removePage(pageKey: string) {
    if (old || busy.length || pageLock.current || !d.extraPages?.some((f) => f.key === pageKey))
      return
    const rows = d.lines.filter((l) => l.pageKey === pageKey)
    const proofs = rows.reduce((sum, l) => sum + l.proofs.length, 0)
    if (
      rows.length &&
      !window.confirm(
        '移除这页会同时移除该页的 ' +
          rows.length +
          ' 项商品和 ' +
          proofs +
          ' 份已附材料，其他页不变。确认移除？',
      )
    )
      return
    edit((n) => {
      n.extraPages = n.extraPages?.filter((f) => f.key !== pageKey)
      n.lines = n.lines.filter((l) => l.pageKey !== pageKey)
    })
    selectPage('')
    setTrouble({})
  }
  function clearDetached() {
    if (
      old ||
      busy.length ||
      !window.confirm('确认移除缺少原图的 ' + detached.length + ' 项商品及其材料？')
    )
      return
    edit((n) => {
      n.lines = n.lines.filter((l) => !detached.some((row) => row.id === l.id))
    })
  }
  // 传到哪一格就先放哪一格；认出来是别的类型，就挪到对应的那一格
  const loadProof = (line: Line, slot: Kind, file: Doc) =>
    work(line.id + slot, async () => {
      if (pageLock.current) throw Error('请等待送货单识别完成')
      const put = (proof: Proof, drop?: Kind) =>
        edit((n) => {
          const l = n.lines.find((x) => x.id === line.id)
          if (!l || l.pageKey !== line.pageKey || n.file?.key !== d.file?.key) return
          if (drop && proofOf(l, drop)?.file?.key !== file.key) return
          l.proofs = [...l.proofs.filter((p) => p.kind !== proof.kind && p.kind !== drop), proof]
        })
      const start: Proof = { kind: slot, no: '', name: '', date: '', items: '', file }
      put(start)
      const { data } = await readProof(file)
      const kind = data.kind || slot
      put({ ...start, ...data, kind }, slot)
      if (kind !== slot) notify('这张是' + kind + '，已经放到对应的位置')
      if (!data.kind) throw Error('没有认出材料类型')
    })
  const samples: Record<string, string[]> = !old
    ? firstTry
    : old.returned?.by === '人审'
      ? afterReview
      : corrected
  const sampleFor = (l: Line) =>
    // 退回后只换有问题的商品
    (l.freshOwner || isPackaged(l) || (old && !flagged(l)) ? [] : samples[l.name] || []).filter(
      (id) =>
        !(
          papers[id].kind === '第三方检测报告' &&
          (l.qualification?.annual || l.cat === '原料' || l.cat === '冻品')
        ) && proofOf(l, papers[id].kind)?.no !== papers[id].no,
    )
  async function loadSamples() {
    await Promise.all(
      d.lines.flatMap((l) =>
        sampleFor(l).map((id) => loadProof(l, papers[id].kind, sampleDoc(id))),
      ),
    )
  }
  // 交之前就核对；新单只提示日期对不上，没传材料的等提交时再说
  const found = check(d, all)
  const live = toSupplier(found)
  function wrong(id: string): Issue[] {
    return live.filter(
      (i) =>
        i.line === id &&
        (old ||
          ['date', 'blur', 'verdict'].includes(i.key.split('|')[1]) ||
          (i.key.split('|')[1] === 'blank' && !!d.file)),
    )
  }
  // 人审退回的原因是品控写的，按品名找到对应的商品
  function flagged(l: Line) {
    return (
      wrong(l.id).length > 0 ||
      (old?.returned?.by === '人审' && !!l.name && old.returned.reason.includes(l.name))
    )
  }
  const anySample = d.lines.some((l) => sampleFor(l).length > 0)
  const submitting = useRef(false)
  async function hand() {
    if (submitting.current || busy.length) return
    if (detached.length) return notify('请先补回缺失的送货单原图，或移除对应商品')
    const at = now()
    const wrong = blocked(d, all)
    if (wrong) return notify(wrong)
    let next: Note
    submitting.current = true
    setBusy((b) => [...b, 'submit'])
    try {
      next = send
        ? await send(key, d)
        : submit(await forSubmission(d), old, all, at, agent ? '品控代传' : '供应商上传', {
            name: supplierName(d.sid),
            facts: db.archive || [],
          })
    } catch (e) {
      return notify((e as Error).message)
    } finally {
      submitting.current = false
      setBusy((b) => b.filter((x) => x !== 'submit'))
    }
    save(
      (s) => {
        s.notes = [next, ...(s.notes || []).filter((x) => x.id !== next.id)]
        delete s.noteDrafts?.[key]
      },
      (agent ? '品控人员代传' : old ? '供应商重新提交' : '供应商提交') +
        (old ? ' · 更新工单 ' : ' · 建立工单 ') +
        next.id +
        ' · ' +
        next.status,
      next.id,
    )
    go('delivery', next.id)
  }
  const slip = old
    ? undefined
    : (Object.keys(slips) as SlipId[]).find((k) => slips[k].sid === d.sid)
  return {
    coverage,
    d,
    edit,
    setLine,
    pages,
    activePage,
    selectPage,
    appendPage,
    removePage,
    detached,
    clearDetached,
    existing,
    openExisting: () => existing && catalog.open(existing),
    visible: d.lines.filter(
      (l) => !activePage || (activePage === 'unassigned' ? !l.pageKey : l.pageKey === activePage),
    ),
    addLine: () =>
      edit((n) =>
        n.lines.push({
          ...emptyLine(nextId(n.lines)),
          pageKey: activePage && activePage !== 'unassigned' ? activePage : n.file?.key,
        }),
      ),
    splitLine: (id: string, qty: string) =>
      edit((n) => {
        const index = n.lines.findIndex((l) => l.id === id)
        const line = n.lines[index]
        if (!line || !(+qty > 0 && +qty < +line.qty)) return
        const remaining = Number((+line.qty - +qty).toFixed(6))
        if (!remaining) return
        line.qty = String(remaining)
        n.lines.splice(index + 1, 0, { ...line, id: nextId(n.lines), qty, made: '', proofs: [] })
      }),
    dropLine: (id: string) => edit((n) => (n.lines = n.lines.filter((x) => x.id !== id))),
    busy: busy.length > 0,
    reading,
    trouble,
    loadSlip,
    unread,
    manualSlip,
    loadSampleSlip: slip && (() => loadSlip(sampleDoc(slip))),
    loadProof,
    loadSamples: anySample ? loadSamples : undefined,
    wrong,
    // 一张材料逐项对照标准。拿不准的只给品控看，这里只列确定的
    standard: (l: Line, k: Kind) => points(l, k, found).filter((p) => p.state !== '要人看'),
    flagged,
    submit: hand,
  }
}
