// 本机识别：系统自带的文字识别负责抄字，这里按位置取值。图片不离开这台电脑
import { execFile } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Fail, date, text } from './common.mjs'

const source = fileURLToPath(new URL('./reader.swift', import.meta.url))
const exec = (file, args, options) =>
  new Promise((resolve, reject) =>
    execFile(file, args, { maxBuffer: 5e7, ...options }, (e, out) =>
      e ? reject(e) : resolve(out),
    ),
  )
let reader = ''
// 第一次用时编译，之后直接用
export async function prepare(dir) {
  if (process.platform !== 'darwin') return false
  const bin = join(dir, 'reader')
  if (!existsSync(bin) || statSync(bin).mtimeMs < statSync(source).mtimeMs)
    await exec('xcrun', ['swiftc', '-O', source, '-o', bin], { timeout: 120000 })
  reader = bin
  return true
}
export async function withFile(data, ext, run) {
  const dir = mkdtempSync(join(tmpdir(), 'yl-read-'))
  try {
    const file = join(dir, 'file.' + ext)
    writeFileSync(file, data, { mode: 0o600 })
    return await run(file)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
export function scan(data, ext, textFirst) {
  if (!reader) throw new Fail(503, '这台电脑不能本机识别')
  return withFile(data, ext, async (file) =>
    JSON.parse(await exec(reader, [file, ...(textFirst ? ['text'] : [])], { timeout: 120000 })),
  ).catch((e) => {
    throw e.status ? e : new Fail(422, '文件打不开')
  })
}

// ---------- 按位置取值 ----------
// 大写日期中间有空隙，多半是被印章盖掉了字，"十二月"会变成"十月"。留个记号，让日期读不出来
const clean = (s) => {
  const t = s.normalize('NFKC').trim()
  return t.replace(/\s+/g, /[一二三四五六七八九十]\s*[年月日]/.test(t) ? '?' : '')
}
const tidy = (boxes) =>
  straighten(
    boxes
      .map((b) => ({ ...b, t: clean(b.t), cx: b.x + b.w / 2, cy: b.y + b.h / 2 }))
      .filter((b) => b.t),
  )
// 手机拍的多少有点歪，同一行的格子会错开。试几个倾斜角，取能让最多格子左右对齐的那个
function straighten(boxes) {
  const score = (k) => {
    let n = 0
    for (const a of boxes)
      for (const b of boxes)
        if (
          b.cx - a.cx > 0.08 &&
          Math.abs(b.cy - a.cy - k * (b.cx - a.cx)) < Math.min(a.h, b.h) * 0.2
        )
          n++
    return n
  }
  let best = 0,
    top = score(0)
  for (let i = 1; i <= 30; i++)
    for (const k of [i * 0.005, i * -0.005]) {
      const n = score(k)
      if (n > top * 1.05) [best, top] = [k, n]
    }
  return best ? boxes.map((b) => ({ ...b, cy: b.cy - best * (b.cx - 0.5) })) : boxes
}
const sameRow = (a, b) => Math.abs(a.cy - b.cy) < Math.max(a.h, b.h) * 0.6
function rows(boxes) {
  const out = []
  for (const b of [...boxes].sort((a, b) => a.cy - b.cy)) {
    const row = out.at(-1)
    if (row && sameRow(row[0], b)) row.push(b)
    else out.push([b])
  }
  return out.map((r) => r.sort((a, b) => a.x - b.x))
}
// 找"标签：值"，或标签右边那一格
function value(boxes, ...labels) {
  for (const label of labels)
    for (const b of boxes) {
      const m = b.t.match(new RegExp('^' + label + '(:(.*))?$'))
      if (!m) continue
      if (m.at(-1)) return m.at(-1)
      const right = boxes
        .filter((x) => x !== b && sameRow(x, b) && x.x > b.x + b.w * 0.8)
        .sort((x, y) => x.x - y.x)[0]
      if (right) return right.t
    }
  return ''
}
// 表头下面逐行取，每个字归到最近的一列
function tableOf(boxes, heads, must, real) {
  const all = rows(boxes)
  const at = all.findIndex((r) => must.every((k) => r.some((b) => heads[k].test(b.t))))
  if (at < 0) return []
  const cols = Object.entries(heads).flatMap(([k, re]) => {
    const b = all[at].find((x) => re.test(x.t))
    return b ? [{ k, cx: b.cx }] : []
  })
  const others = all[at].filter((b) => !Object.values(heads).some((re) => re.test(b.t)))
  const places = [...cols, ...others.map((b) => ({ k: '', cx: b.cx }))]
  const out = []
  let last = all[at][0],
    gap = 0
  for (const r of all.slice(at + 1)) {
    const step = r[0].cy - last.cy
    if (gap && step > gap * 1.8) break
    const line = {}
    for (const b of r) {
      const c = places.reduce((p, q) => (Math.abs(q.cx - b.cx) < Math.abs(p.cx - b.cx) ? q : p))
      if (c.k) line[c.k] = (line[c.k] || '') + b.t
    }
    if (!real(line)) break
    out.push(line)
    gap = Math.max(gap, step)
    last = r[0]
  }
  return out
}
// 真实报告常常一格占好几行，按行读会乱。改成以结果列为准：每个结果归到左边离它最近的项目
function resultsOf(boxes) {
  const item = boxes.find((b) => /^(检[验测])?项目(名称)?$/.test(b.t))
  const head = boxes.find(
    (b) =>
      item &&
      b.cx > item.cx &&
      Math.abs(b.cy - item.cy) < item.h * 2 &&
      /^(检[验测])?(结果|实测值?|实测结果)$/.test(b.t),
  )
  if (!head) return []
  const top = Math.max(item.cy, head.cy)
  const end = Math.min(
    ...boxes
      .filter((b) => b.cy > top + head.h * 1.5)
      .filter((b) => /判定依据|(综合|检[验测])结论|^(?!单项).{1,3}判定/.test(b.t))
      .map((b) => b.y),
    1,
  )
  const under = (h, wide) =>
    boxes
      .filter((b) => b.cy > top + h.h * 0.8 && b.cy < end && Math.abs(b.cx - h.cx) < wide)
      .sort((a, b) => a.cy - b.cy)
  // 名称折成两行的并成一项
  const items = []
  for (const b of under(item, 0.09).filter((x) => /[\u4e00-\u9fff]|^[A-Z]/i.test(x.t))) {
    const last = items.at(-1)
    if (last && b.cy - last.end < b.h * 1.4) {
      last.t += b.t
      last.cy = (last.start + b.cy) / 2
      last.end = b.cy
    } else items.push({ t: b.t, cy: b.cy, start: b.cy, end: b.cy, got: [] })
  }
  if (!items.length) return []
  for (const b of under(head, 0.07))
    items
      .reduce((p, q) => (Math.abs(q.cy - b.cy) < Math.abs(p.cy - b.cy) ? q : p))
      .got.push(b.t.replace(/[,，、]$/, ''))
  const units = boxes.find(
    (b) => /^(计量)?单位$/.test(b.t) && Math.abs(b.cy - item.cy) < item.h * 2,
  )
  return items.map((i) => ({
    item: i.t,
    value: i.got.join('、'),
    unit:
      (units &&
        under(units, 0.05)
          .find((b) => Math.abs(b.cy - i.cy) < b.h)
          ?.t.replace(/^\/$/, '')) ||
      '',
  }))
}
export const unit = (s) =>
  text(s, 12)
    .replace(/^[uµμpw]g/i, 'μg')
    .replace(/^mg/i, 'mg')
// "45μg/kg" 拆成数值和单位
export function measure(v, u = '') {
  // "未"常被认成"末"，而"末检出"不成词，可以放心改
  if (text(v) === '末检出') v = '未检出'
  const m = text(v).match(/^([<≤]?\d+(?:\.\d+)?)([a-zA-Zμµ%/0-9]*)$/)
  return m ? { value: m[1], unit: unit(u || m[2]) } : { value: text(v), unit: unit(u) }
}
function kindOf(all) {
  if (/肉品品质检验/.test(all)) return '肉品品质检验合格证'
  if (/动物检疫/.test(all)) return '动物检疫证明'
  // 截图常常截不到标题，看正文也能认出来
  if (/承诺达标|达标合格证|承诺依据/.test(all)) return '承诺达标合格证'
  if (/出厂.{0,4}检[验测]/.test(all)) return '出厂检验报告'
  if (/检[验测]报告/.test(all))
    return /检[验测](机构|中心)|委托单位/.test(all) ? '第三方检测报告' : '出厂检验报告'
  return ''
}
const number = (boxes) => {
  for (const re of [
    /^No[.:]*([A-Z0-9$-]{5,})$/i,
    /^(?:报告|证书|证明|合格证)?编号:?([A-Z0-9$-]{4,})$/i,
  ])
    for (const b of boxes) {
      const m = b.t.match(re)
      if (m) return m[1].replace(/\$/g, 'S') // 编号里没有 $，是 S 看错了
    }
  return value(boxes, '(报告|证书)?编号').match(/^[A-Z0-9-]{4,}$/i)?.[0] || ''
}
// 合格证的编号印在右上角，前面没有"编号"两个字
const corner = (boxes) =>
  boxes.find((b) => b.cx > 0.5 && b.cy < 0.55 && /^[A-Z]{0,3}\d{6,}$/i.test(b.t))?.t || ''
// 写着生产单位的照抄；没写的，看页眉上有没有单位全称
const makerOf = (boxes, kind) =>
  text(
    value(
      boxes,
      ...(kind === '第三方检测报告'
        ? ['(委托|受检|送检)单位(名称)?']
        : kind === '承诺达标合格证'
          ? ['生产者.{0,8}']
          : []),
      '(生产|加工|生产加工)(单位|企业|厂|厂家|者|商)(名称)?',
    ) ||
      (kind === '出厂检验报告' &&
        boxes.find((b) => b.cy < 0.1 && /^.{4,}(公司|厂|合作社|基地)$/.test(b.t))?.t) ||
      '',
  )
// 只说看到了什么：字清不清楚、有没有红章、结论怎么写。合不合标准由规则判断
export function look(page) {
  const boxes = tidy(page.boxes)
  const size = boxes.reduce((n, b) => n + b.t.length, 0)
  const sure = boxes.reduce((n, b) => n + b.c * b.t.length, 0) / (size || 1)
  const said = value(boxes, '(检[验测]|综合)?(结论|判定)')
  return {
    // 样本实测：清楚的都在 0.75 以上，拍糊或太小的都在 0.5 以下
    clear: size >= 15 && sure >= 0.6,
    // 章占整张图的千分之四以上；黑白复印件认不出，交给人看
    stamp: page.red >= 0.004,
    verdict: verdictOf(
      said,
      boxes.map((b) => b.t),
    ),
  }
}
export function verdictOf(said, cells = []) {
  const bad = /不合格|不符合|未达标/
  if (bad.test(said) || cells.some((t) => /^(不合格|不符合)$/.test(t))) return '不合格'
  return /合格|符合/.test(said) || cells.some((t) => /^(合格|符合)$/.test(t)) ? '合格' : ''
}
export function parseProof(raw) {
  const boxes = tidy(raw).map((b) => ({
    ...b,
    t: b.t.replace(/^生产(日.|.期)(?=$|:)/, '生产日期'),
  }))
  const kind = kindOf(boxes.map((b) => b.t).join(''))
  const simple = tableOf(
    boxes,
    { item: /^(检[验测])?项目(名称)?$/, value: /结果|实测/, unit: /^(计量)?单位$/ },
    ['item', 'value'],
    // 一行里有一格没读到，留着标出来，不能连带整张表都丢掉
    (l) => (l.value ? /\d|检出|阴性|阳性|ND|合格/.test(l.value) : !!(l.item && l.unit)),
  )
  const results = (simple.length ? simple : resultsOf(boxes)).map((r) => ({
    item: r.item || '没读到',
    ...measure(r.value || '没读到', r.unit),
  }))
  const listed = value(boxes, '检[验测]项目')
  const day = ['出厂检验报告', '肉品品质检验合格证', ''].includes(kind)
    ? value(boxes, '(样品)?生产日期')
    : value(boxes, '签发日期', '开具日期', '(报告)?日期')
  return {
    kind,
    no: number(boxes) || (kind === '承诺达标合格证' ? corner(boxes) : ''),
    maker: makerOf(boxes, kind),
    // 检疫证上的"分割"常被认成"分制"
    name: text(value(boxes, '(产品|样品|食品|商品)名称', '品名')).replace('分制', '分割'),
    date: date(day.replace(/(\d日|日)\D*时$/, '$1').replace(/([年月])[/.]/g, '$1')),
    items: results.length
      ? results.map((r) => r.item).join('、')
      : /结果|实测/.test(listed)
        ? ''
        : text(listed, 200),
    results,
  }
}
// 针式销售单的表头有时无法识别。只在有销售列或多行条码时，用包装规格定位品名。
// 不用左右相邻的单价、金额或手写日期补数量。看不清的格子留给供应商核实。
function packedLines(raw) {
  const boxes = raw.map((b) => ({
    ...b,
    t: b.t.normalize('NFKC').trim(),
    cx: b.x + b.w / 2,
    cy: b.y + b.h / 2,
  }))
  const unit = boxes.find((b) => clean(b.t) === '单位')
  const qty = boxes.find((b) => clean(b.t) === '数量')
  const columns =
    unit &&
    qty &&
    sameRow(unit, qty) &&
    unit.cx < qty.cx &&
    boxes.some((b) => /销售单$|^单价$/.test(clean(b.t)))
  if (!columns && boxes.filter((b) => /\d{13}/.test(clean(b.t))).length < 2) return []
  const products = boxes
    .flatMap((b) => {
      const m = b.t.match(
        /^(.+?)\s*(\d+(?:\.\d+)?\s*(?:kg|hg|g|ml|L)(?:\s*[*×xw料#]\s*\d+)?(?:\/箱)?)\/?$/i,
      )
      if (
        !m ||
        !/[\u4e00-\u9fff]{2}/.test(m[1]) ||
        (columns && (b.cy <= qty.cy || b.cx >= unit.cx))
      )
        return []
      return [{ ...b, name: clean(m[1]), spec: clean(m[2]) }]
    })
    .sort((a, b) => a.cy - b.cy)
  if (products.length < 2) return []
  return products.map(({ name, spec, cx, cy }, i) => {
    const adjacent = Math.min(cy - (products[i - 1]?.cy ?? -1), (products[i + 1]?.cy ?? 2) - cy)
    const near = boxes.filter(
      (b) => b.cx > cx && Math.abs(b.cy - cy) < Math.min(0.026, adjacent * 0.5),
    )
    const cell = (head, re) => {
      const list = near.filter(
        (b) => (!head || Math.abs(b.cx - head.cx) < 0.032) && re.test(clean(b.t)),
      )
      return list.length === 1 ? clean(list[0].t) : ''
    }
    if (!columns) return { name, spec, qty: cell(null, /^[1-9]\d*(箱|件|盒|桶|袋)$/) }
    return {
      name,
      spec,
      qty: cell(qty, /^\d+(\.\d+)?$/),
      unit: cell(unit, /^(kg|g|斤|块|件|箱|桶|袋|盒|包|瓶|个)$/i),
    }
  })
}
export function parseSlip(raw) {
  const boxes = tidy(raw)
  let lines = tableOf(
    boxes,
    {
      name: /^(品名|商品|名称|(商品|货品|产品|物料)名称)$/,
      spec: /^规格/,
      qty: /^(送货|实收)?数量$/,
      unit: /^单位$/,
      made: /^生产日期$/,
    },
    ['name', 'qty'],
    (l) => !!l.name && (/\d/.test(l.qty) || (!l.qty && !!l.unit)),
  )
  if (!lines.length) lines = packedLines(raw)
  const no = boxes
    .map((b) => b.t.match(/^(?:送货)?单号:?(?:No[.:]*)?([A-Z0-9-]{4,})$/i)?.[1])
    .find(Boolean)
  return {
    // 第一步传成了报告或证书，说出它是什么
    other: lines.length ? '' : kindOf(boxes.map((b) => b.t).join('')),
    no: no || value(boxes, '单据编号') || number(boxes),
    supplier: text(
      value(boxes, '(供货|送货|供应)(单位|商)(名称)?') ||
        boxes.find((b) => /公司销售单$/.test(b.t))?.t.slice(0, -3),
    ),
    date: date(value(boxes, '发单日期', '开单日期', '(送货)?日期')),
    lines: lines.map((l) => {
      const m = (l.qty || '').match(/^(\d+(?:\.\d+)?)(\D*)$/)
      return {
        name: text(l.name),
        spec: text(l.spec),
        qty: m ? m[1] : text(l.qty, 12),
        unit: text(l.unit || m?.[2], 8),
        made: date(l.made),
      }
    }),
  }
}
