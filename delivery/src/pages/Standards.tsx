import { useEffect, useState, type ReactNode } from 'react'
import { BookMarked, FilePlus2, FileText, LoaderCircle, Search, Trash2 } from 'lucide-react'
import { useApp, Title, CardTitle, Badge, Empty, Field, Note as Tip, Select, Upload } from '../ui'
import type { Doc } from '../data/model'
import {
  addCompared,
  categories,
  check,
  dateName,
  guessCategory,
  needed,
  points,
  type Category,
  type Cite,
  type Issue,
  type Line,
  type Note,
  type Proof,
} from '../data/receiving'
import {
  call,
  compare,
  library,
  readProof,
  writeDoc,
  type Comparison,
  type Library,
  type Status,
} from '../data/api'
import { sampleDoc } from '../data/samples'
import { Clause, CompareTable, Photo, ProofFacts, Standard } from './NoteParts'

export default function Standards() {
  const { save } = useApp()
  const [lib, setLib] = useState<Library>()
  const [status, setStatus] = useState<Status>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  useEffect(() => {
    Promise.all([library.list(), call<Status>('status')]).then(
      ([l, s]) => (setLib(l), setStatus(s)),
      (e: Error) => setError(e.message),
    )
  }, [])
  async function work(name: string, run: () => Promise<Library>) {
    setBusy(name)
    setError('')
    try {
      setLib(await run())
      // 标准变了，没审完的送货单重新比一遍
      save((d) => d.notes?.forEach((n) => n.status !== '已通过' && delete n.compared))
    } catch (e) {
      setError((e as Error).message)
    }
    setBusy('')
  }
  return (
    <div className="notePage">
      <Title title="审核标准库" sub="内部标准只存在这台电脑，审核时自动带出依据">
        {status && (
          <span className="muted">
            识别：{status.engine || '没接通'}　查条文：{lib?.embed ? '本地模型' : '关键词'}
          </span>
        )}
      </Title>
      {error && <Tip warn>{error}</Tip>}
      <div className="split noteSplit">
        <div className="stack">
          <section className="card noteList">
            <CardTitle title="标准文件" />
            <div className="pad stack">
              <Upload
                label="放一份标准"
                accept=".txt,.md,.doc,.docx,.pdf,image/*"
                change={(f) => work('add', () => library.add(f))}
              />
              <FromFeishu
                off={!status?.cli}
                load={(url) => work('feishu', () => library.fromFeishu(url))}
              />
              {busy && (
                <p className="reading">
                  <LoaderCircle className="spin" />
                  正在读文件并按条切开
                </p>
              )}
              {lib?.docs.map((d) => (
                <div className="stdDoc" key={d.id}>
                  <BookMarked size={18} />
                  <span>
                    {d.name}
                    <small>
                      {d.parts} 条，其中限量 {d.limits} 项
                    </small>
                  </span>
                  <button
                    className="icon"
                    title={'删除' + d.name}
                    onClick={() => work('remove', () => library.remove(d.id))}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              ))}
              {lib && !lib.docs.length && (
                <>
                  <Empty text="还没有标准文件" />
                  <button className="secondary" onClick={() => work('sample', library.sample)}>
                    <FilePlus2 />
                    放入示例标准
                  </button>
                </>
              )}
            </div>
          </section>
          <Ask />
        </div>
        <TryReport key={lib?.docs.map((d) => d.id).join()} cli={!!status?.cli} />
      </div>
    </div>
  )
}

function FromFeishu({ off, load }: { off: boolean; load: (url: string) => void }) {
  const [url, setUrl] = useState('')
  return (
    <form
      className="noteInline"
      onSubmit={(e) => {
        e.preventDefault()
        if (url.trim()) load(url.trim())
      }}
    >
      <input
        aria-label="飞书文档网址"
        placeholder={off ? '飞书命令行工具没有登录' : '或贴飞书文档网址'}
        disabled={off}
        value={url}
        onChange={(e) => setUrl(e.target.value)}
      />
      <button disabled={off || !url.trim()}>读取</button>
    </form>
  )
}

function Ask() {
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<Cite[]>()
  const [error, setError] = useState('')
  return (
    <section className="card">
      <CardTitle title="查标准" />
      <div className="pad stack">
        <form
          className="noteInline"
          onSubmit={(e) => {
            e.preventDefault()
            setError('')
            library.search(q).then(
              (r) => setHits(r.hits),
              (x: Error) => setError(x.message),
            )
          }}
        >
          <input
            aria-label="要查什么"
            placeholder="比如：猪肉要什么证"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <button className="primary" disabled={!q.trim()}>
            <Search />查
          </button>
        </form>
        {error && <p className="lineIssue">{error}</p>}
        {hits?.map((h, i) => (
          <Clause key={i} cite={h} open />
        ))}
        {hits && !hits.length && <p className="muted">标准库里没有相关条文</p>}
      </div>
    </section>
  )
}

// 没有送货单，品名、生产日期、来源、有没有重复使用没法核对，只看材料本身
function verdict(proof: Proof, cat: Category | '', out: Comparison) {
  const line = { id: '1', cat, name: proof.name, made: proof.date, proofs: [proof] } as Line
  Object.assign(line, { spec: '', qty: '1', unit: '份' })
  const note = { lines: [line], issues: [] as Issue[], versions: [] } as unknown as Note
  note.issues = check(note, [])
  addCompared(note, out)
  return points(line, proof.kind, note.issues, { compared: out }).filter(
    (p) => !['品名', '生产日期', '没有重复使用', '来源'].includes(p.name),
  )
}
// 不经过送货单，单独放一份报告进来比对
function TryReport({ cli }: { cli: boolean }) {
  const [proof, setProof] = useState<Proof>()
  const [cat, setCat] = useState<Category | ''>('')
  const [out, setOut] = useState<Comparison>()
  const [mode, setMode] = useState('')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState<ReactNode>('')
  const [link, setLink] = useState('')
  const name = proof?.name || ''
  async function work(text: string, run: () => Promise<void>) {
    setBusy(text)
    setError('')
    try {
      await run()
    } catch (e) {
      const x = e as Error & { link?: string }
      setError(
        <>
          {x.message}
          {x.link && (
            <a href={x.link} target="_blank" rel="noreferrer">
              　去飞书后台开通
            </a>
          )}
        </>,
      )
    }
    setBusy('')
  }
  const judge = async (p: Proof, c: Category | '') =>
    setOut(
      await compare(
        [{ id: '1', kind: p.kind, cat: c, name: p.name, results: p.results }],
        [{ key: 'need', text: (c || p.name) + '每批要有哪些材料' }],
      ),
    )
  const load = (file: Doc) =>
    work('正在识别和比对', async () => {
      setProof(undefined)
      setOut(undefined)
      setLink('')
      const { data, mode } = await readProof(file)
      const next: Proof = { ...data, kind: data.kind || '出厂检验报告', file }
      const guess = guessCategory(data.name)
      setMode(mode)
      setProof(next)
      setCat(guess)
      await judge(next, guess)
    })
  const toFeishu = () =>
    work('正在写飞书文档', async () => {
      const p = proof!
      const r = await writeDoc('报告比对 ' + p.name + ' ' + p.no, [
        { text: p.kind + '，编号 ' + p.no + '，' + dateName(p.kind) + ' ' + p.date },
        {
          table: [
            ['检测项目', '实测', '标准限量', '结论', '出处'],
            ...out!.items.map((i) => [
              i.item,
              i.value + ' ' + i.unit,
              i.limit || '无',
              i.verdict,
              i.cite ? i.cite.doc + ' ' + i.cite.title : '',
            ]),
          ],
        },
        { text: '由程序比对得出，供品控参考。' },
      ])
      setLink(r.url)
    })
  return (
    <section className="card">
      <CardTitle title="单独比对一份报告">
        {proof && (
          <Badge plain tone={mode === '模拟识别' ? 'gray' : 'green'}>
            {mode}
          </Badge>
        )}
      </CardTitle>
      <div className="pad stack">
        <div className="actions">
          <Upload label="放一份新报告" accept="image/*" change={load} />
          <button className="secondary" onClick={() => load(sampleDoc('soy-lab'))}>
            <FilePlus2 />
            用演示报告
          </button>
        </div>
        {busy && (
          <p className="reading">
            <LoaderCircle className="spin" />
            {busy}
          </p>
        )}
        {error && <p className="lineIssue">{error}</p>}
        {proof && (
          <>
            <div className="proofRow">
              <Photo file={proof.file} label={proof.kind} />
              <div>
                <b>{proof.kind}</b>
                <ProofFacts proof={proof} />
              </div>
            </div>
            <div className="lineFields">
              <Field label="按哪一类的标准比">
                <Select
                  label="类别"
                  list={[['', '请选择'], ...categories.map((c) => [c, c] as [string, string])]}
                  value={cat}
                  onChange={(v) => {
                    setCat(v as Category | '')
                    work('正在比对', () => judge(proof, v as Category | ''))
                  }}
                />
              </Field>
            </div>
            {cat && (
              <p className="muted">
                {cat}要交：
                {needed({ cat } as Parameters<typeof needed>[0]).join('、')}
              </p>
            )}
          </>
        )}
        {out && (
          <>
            {out.docs === 0 && <Tip warn>标准库是空的，先在左边放一份标准</Tip>}
            <Standard list={verdict(proof!, cat, out)} />
            {out.items.length ? (
              <CompareTable items={out.items} />
            ) : (
              <p className="muted">{name}的材料上没有读到实测结果，没有可以比的数值</p>
            )}
            {out.basis.need && <Clause cite={out.basis.need} open />}
            <div className="actions end">
              {link && (
                <a href={link} target="_blank" rel="noreferrer">
                  打开飞书文档
                </a>
              )}
              <button disabled={!cli || !!busy} onClick={toFeishu}>
                <FileText />
                写成飞书文档
              </button>
            </div>
          </>
        )}
      </div>
    </section>
  )
}
