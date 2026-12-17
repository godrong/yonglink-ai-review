// 审核标准库：内部文件只存在本机 server/.data/，按条切开，用本地向量模型加关键词查。
// 只返回原文和出处，不让模型编答案；限量由程序比大小
import { execFile } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Fail, text } from './common.mjs'
import { scan, unit, withFile } from './local.mjs'

const url = process.env.OLLAMA_URL || 'http://127.0.0.1:11434'
const model = process.env.EMBED_MODEL || 'bge-base-zh'
let file = '',
  docs = []
export function load(dir) {
  mkdirSync(dir, { recursive: true })
  file = join(dir, 'standards.json')
  try {
    docs = JSON.parse(readFileSync(file, 'utf8'))
  } catch {}
}
const keep = () => writeFileSync(file, JSON.stringify(docs), { mode: 0o600 })

async function embed(input) {
  try {
    const res = await fetch(url + '/api/embed', {
      method: 'POST',
      body: JSON.stringify({ model, input }),
      signal: AbortSignal.timeout(60000),
    })
    const out = (await res.json()).embeddings
    return res.ok && out?.length === input.length ? out : undefined
  } catch {
    return undefined // 没开本地模型时只用关键词
  }
}
export const embedReady = async () => !!(await embed(['标准']))

// ---------- 读文件 ----------
const run = (cmd, args) =>
  new Promise((resolve, reject) =>
    execFile(cmd, args, { maxBuffer: 5e7, timeout: 60000 }, (e, out) =>
      e ? reject(e) : resolve(out),
    ),
  )
const plain = (html) =>
  html
    .replace(/<(style|script)[\s\S]*?<\/\1>/gi, '')
    .replace(/\s*\n\s*/g, ' ')
    .replace(/<tr[^>]*>/gi, '\n|')
    .replace(/<\/t[dh]>/gi, '|')
    .replace(/<td[^>]*>\s*(<p[^>]*>)?|<\/p>\s*(?=\|)/gi, '')
    .replace(/<(br|\/p|\/h\d|\/li|\/table|\/title)[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
async function read(name, data) {
  const ext = name.toLowerCase().split('.').at(-1)
  if (['txt', 'md', 'csv'].includes(ext)) return data.toString('utf8')
  if (['docx', 'doc', 'rtf', 'html'].includes(ext))
    return withFile(data, ext, async (f) =>
      plain(await run('textutil', ['-convert', 'html', '-stdout', f])),
    ).catch(() => {
      throw new Fail(422, '这个 Word 文件打不开')
    })
  if (['pdf', 'png', 'jpg', 'jpeg'].includes(ext)) {
    const pages = await scan(data, ext, true)
    return pages.map((p) => p.text ?? p.boxes.map((b) => b.t).join('\n')).join('\n')
  }
  throw new Fail(415, '支持 txt、md、Word、PDF 和图片')
}
const heading =
  /^(#{1,6}\s+|第[一二三四五六七八九十百\d]+[章节条]|[一二三四五六七八九十]+[、.]|\d+(\.\d+)*[、.\s])/
export function split(raw) {
  const out = []
  let title = '',
    lines = []
  const flush = () => {
    const body = lines.join('\n').trim()
    if (body) out.push({ title, text: body })
    lines = []
  }
  for (const s of raw.split(/\r?\n/)) {
    const l = s.trim()
    if (!l || /^\|?[\s:|-]+\|?$/.test(l)) continue
    const isTable = l.startsWith('|')
    if (!isTable && heading.test(l)) {
      flush()
      // 短的是标题；长的是带编号的条文，编号留作标题
      if (l.length < 30) title = l.replace(/^#+\s*/, '')
      else {
        title = l.match(heading)[0].trim().replace(/^#+$/, '')
        lines.push(l)
      }
      continue
    }
    if (!isTable && lines.join('').length + l.length > 400) flush()
    lines.push(l)
  }
  flush()
  return out
}

// ---------- 限量 ----------
const cells = (l) =>
  l
    .replace(/^\||\|$/g, '')
    .split('|')
    .map((c) => c.trim())
export function limitsOf(part) {
  const out = []
  let head
  for (const l of part.text.split('\n')) {
    if (l.startsWith('|')) {
      const c = cells(l)
      if (c.some((x) => /项目|名称/.test(x)) && c.some((x) => /限量|限值|上限/.test(x))) {
        head = {
          item: c.findIndex((x) => /项目|名称/.test(x)),
          max: c.findIndex((x) => /限量|限值|上限/.test(x)),
          unit: c.findIndex((x) => /单位/.test(x)),
          apply: c.findIndex((x) => /适用|范围|食品|产品|类别/.test(x)),
        }
        continue
      }
      if (!head) continue
      const raw = c[head.max] || ''
      const none = /不得检出/.test(raw)
      const m = raw.match(/\d+(\.\d+)?/)
      const u = unit(c[head.unit] || raw.replace(/^[^a-zA-Zμµ%]*/, ''))
      if (c[head.item] && (none || m))
        out.push({
          item: c[head.item],
          apply: c[head.apply] || '',
          max: none ? 0 : +m[0],
          none,
          unit: u,
        })
      continue
    }
    for (const m of l.matchAll(
      /([一-龥A-Za-z]{2,20}?)(?:的?(?:残留量?|含量|限量))?(?:不得超过|不超过|不大于|应?[≤])\s*(\d+(?:\.\d+)?)\s*([a-zA-Zμµ]+\/[a-zA-Z0-9]+|%)/g,
    ))
      out.push({ item: m[1], apply: '', max: +m[2], none: false, unit: unit(m[3]) })
  }
  return out
}
const scale = { 'g/kg': 1e6, 'mg/kg': 1e3, 'μg/kg': 1 }
const same = (a, b) => a.includes(b) || b.includes(a)
const fits = (apply, cat, name) =>
  !apply ||
  /全部|所有|通用/.test(apply) ||
  apply
    .split(/[、,，/和]/)
    .map((x) => x.trim())
    .filter(Boolean)
    .some((x) => same(cat || '\0', x) || name.includes(x.replace(/(?<=.)(肉|类)$/, '')))
// 同样长、只差一个汉字，多半是识别错了一个字
const typo = (a, b) => {
  if (a.length !== b.length || a.length < 3) return false
  const off = [...a].flatMap((c, i) => (c === b[i] ? [] : [c + b[i]]))
  return off.length === 1 && /^[\u4e00-\u9fa5]{2}$/.test(off[0])
}
export function judge(line, r) {
  const all = docs
    .flatMap((d) =>
      d.parts.flatMap((p) =>
        limitsOf(p).map((l) => ({ ...l, cite: { doc: d.name, title: p.title, text: p.text } })),
      ),
    )
    .filter((l) => fits(l.apply, line.cat, line.name))
  const found = all
    .filter((l) => same(l.item, r.item))
    .sort((a, b) => Number(b.item === r.item) - Number(a.item === r.item) || a.max - b.max)[0]
  const out = { line: line.id, kind: line.kind, item: r.item, value: r.value, unit: r.unit }
  if (r.item === '没读到') return { ...out, limit: '', verdict: '要人看' }
  if (!found) {
    // 差一个字也不替人认定，但要拦下来给人看，不能当成没有标准放过去
    const near = all.find((l) => typo(l.item, r.item))
    if (!near) return { ...out, limit: '', verdict: '没有标准' }
    const limit = (near.none ? '不得检出' : near.max + ' ' + near.unit) + '（' + near.item + '）'
    return { ...out, limit, verdict: '要人看', cite: near.cite }
  }
  const limit = found.none ? '不得检出' : found.max + ' ' + found.unit
  const say = (verdict) => ({ ...out, limit, verdict, cite: found.cite })
  if (/未检出|^ND$|^N\.D\.?$/i.test(r.value)) return say('没超过')
  const m = r.value.match(/^([<≤]?)(\d+(?:\.\d+)?)$/)
  if (!m) return say('要人看')
  if (found.none) return say(m[1] ? '要人看' : +m[2] > 0 ? '超过' : '没超过')
  const a = scale[r.unit],
    b = scale[found.unit]
  if (r.unit !== found.unit && !(a && b)) return say('要人看')
  const value = +m[2] * (a && b ? a / b : 1)
  // "<50" 只知道比 50 小，限量比 50 还低就判断不了
  return say(value <= found.max ? '没超过' : m[1] ? '要人看' : '超过')
}

// ---------- 查条文 ----------
const grams = (s) => {
  const t = s.normalize('NFKC').replace(/[^一-龥A-Za-z0-9]/g, '')
  return new Set([...t].slice(1).map((c, i) => t[i] + c))
}
async function rank(queries, count) {
  const parts = docs.flatMap((d) => d.parts.map((p) => ({ ...p, doc: d.name })))
  if (!parts.length) return queries.map(() => [])
  const sets = parts.map((p) => grams(p.title + p.text))
  const vecs = parts.every((p) => p.vec) ? await embed(queries) : undefined
  return queries.map((q, n) => {
    const g = [...grams(q)]
    const rare = g.map((x) =>
      Math.log(1 + parts.length / (1 + sets.filter((s) => s.has(x)).length)),
    )
    const total = rare.reduce((a, b) => a + b, 0) || 1
    return parts
      .map((p, i) => {
        const word = g.reduce((a, x, j) => a + (sets[i].has(x) ? rare[j] : 0), 0) / total
        const near = vecs ? vecs[n].reduce((a, x, j) => a + x * p.vec[j], 0) : 0
        // 两种分数都低就当没找到，不硬凑一条
        const hit = near > 0.5 || word > 0.3
        return { doc: p.doc, title: p.title, text: p.text, score: hit ? near + word : 0 }
      })
      .filter((p) => p.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, count)
      .map(({ score, ...p }) => p)
  })
}
export async function search({ q }) {
  const s = text(q, 200)
  if (!s) throw new Fail(400, '请写要查什么')
  return { hits: (await rank([s], 4))[0] }
}
export async function compare({ lines, issues }) {
  if (!Array.isArray(lines) || !Array.isArray(issues) || lines.length > 300 || issues.length > 300)
    throw new Fail(400, '比对内容不对')
  const items = lines.flatMap((l) =>
    (Array.isArray(l.results) ? l.results : [])
      .slice(0, 80)
      .map((r) =>
        judge(
          { id: text(l.id), kind: text(l.kind), cat: text(l.cat), name: text(l.name) },
          { item: text(r.item), value: text(r.value), unit: unit(r.unit) },
        ),
      ),
  )
  const hits = await rank(
    issues.map((i) => text(i.text, 300)),
    1,
  )
  return {
    docs: docs.length,
    items,
    basis: Object.fromEntries(issues.flatMap((i, n) => (hits[n][0] ? [[i.key, hits[n][0]]] : []))),
  }
}

// ---------- 增删 ----------
export const list = async () => ({
  docs: docs.map(({ id, name, at, source, parts }) => ({
    id,
    name,
    at,
    source,
    parts: parts.length,
    limits: parts.flatMap(limitsOf).length,
  })),
  embed: await embedReady(),
})
export async function add(name, raw, source) {
  const parts = split(raw)
  if (!parts.length) throw new Fail(422, '没有读出文字')
  if (parts.length > 3000) throw new Fail(413, '文件太长，请拆开再放')
  const vecs = []
  for (let i = 0; i < parts.length; i += 64) {
    const v = await embed(parts.slice(i, i + 64).map((p) => p.title + '\n' + p.text))
    if (!v) break
    vecs.push(...v)
  }
  if (vecs.length === parts.length) parts.forEach((p, i) => (p.vec = vecs[i]))
  // 同名文件当作更新
  docs = docs.filter((d) => d.name !== name)
  docs.push({
    id: String(Date.now()) + docs.length,
    name,
    at: new Date().toISOString(),
    source,
    parts,
  })
  keep()
  return list()
}
export async function upload({ name, data }) {
  const n = text(name, 100)
  if (!n || typeof data !== 'string') throw new Fail(400, '文件不对')
  return add(n, await read(n, Buffer.from(data, 'base64')), '上传')
}
export function remove({ id }) {
  docs = docs.filter((d) => d.id !== id)
  keep()
  return list()
}
