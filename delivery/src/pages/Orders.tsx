import { useState } from 'react'
import {
  Sparkles,
  FileText,
  BrainCircuit,
  Plus,
  Trash2,
  Check,
  ArrowRight,
  Download,
  History,
  PenLine,
  SquareDashedMousePointer,
  ScanLine,
} from 'lucide-react'
import {
  useApp,
  Title,
  Field,
  CardTitle,
  Select,
  Modal,
  Preview,
  Upload,
  Empty,
  Badge,
  Note,
} from '../ui'
import {
  customers,
  channels,
  product,
  products,
  day,
  code,
  sample,
  splitOrder,
  download,
  type Doc,
  type Row,
  type Order,
} from '../data/model'
import { blank, parseText, issue, confirmOrder, nextId } from '../data/orders'
export default function Orders() {
  const { db, save, id, go, notify } = useApp()
  const draft = db.orders.find((o) => o.id === id && o.status === '待确认')
  const [cid, customer] = useState(draft?.cid || (/^C00[1-8]$/.test(id) ? id : 'C001')),
    [channel, setChannel] = useState(draft?.channel || '微信')
  const [raw, text] = useState(draft?.raw ?? (id === 'new' ? '' : sample)),
    [file, upload] = useState<Doc | undefined>()
  const [delivery, setDate] = useState(draft?.delivery || day(1))
  const [rows, setRows] = useState<Row[]>(() => parseText(raw, cid, db))
  const [edits, record] = useState<string[]>([])
  const [modal, show] = useState(''),
    [result, success] = useState<Order>()
  const [editor, edit] = useState<Row>()
  const prefs = db.prefs.filter((p) => p.cid === cid && p.ok)
  const matches = prefs.filter(
    (p, i) => prefs.findIndex((v) => v.pid === p.pid) === i && rows.some((r) => r.pid === p.pid),
  )
  const shown = matches.length ? matches : prefs.slice(0, 1)
  const count = rows.filter(issue).length
  function reset(value: string, client = cid) {
    setRows(parseText(value, client, db))
    record([])
  }
  function load() {
    text(sample)
    setDate(day(1))
    customer('C001')
    setChannel('微信')
    upload(undefined)
    reset(sample, 'C001')
    notify('演示样本已加载，已完成模拟识别')
  }
  function update(id: string, patch: Partial<Row>) {
    const before = rows.find((r) => r.id === id)!
    record((prev) => [
      ...prev,
      before.raw +
        ' ' +
        Object.entries(patch)
          .filter(([k, v]) => v !== before[k as keyof Row])
          .map(([k, v]) => {
            const fields: Record<string, string> = {
              qty: '数量',
              unit: '单位',
              raw: '原文',
              spec: '规格',
              process: '加工',
              pid: '商品',
              alias: '别名',
            }
            return (fields[k] || k) + ' ' + (before[k as keyof Row] || '空') + ' → ' + (v || '空')
          })
          .join('，'),
    ])
    setRows(rows.map((r) => (r.id === id ? { ...r, ...patch, source: '人工修正' } : r)))
  }
  function submit() {
    if (!rows.length || count || !delivery || (!raw.trim() && !file)) {
      notify('请填写原始订单、配送日期并解决全部待确认项')
      return
    }
    const order: Order = {
      id: nextId(db),
      cid,
      raw,
      channel,
      date: day(),
      delivery,
      rows,
      file,
      edits,
      status: '履约中',
    }
    save(
      (d) => {
        confirmOrder(d, order, draft?.id || '')
        const start = 1 + d.tasks.filter((t) => t.id.startsWith('PO-DEMO-')).length
        d.tasks.unshift(...splitOrder(order, start))
      },
      '人工确认订单并生成履约任务',
      order.id,
    )
    success(order)
    show('')
  }
  const clients = customers.map((c, i): [string, string] => [code('C', i + 1), c])
  const units = ['', 'kg', '条', '箱', '袋', '件', '个']
  const changeProduct = (pid: string): Partial<Row> => ({
    pid,
    spec: '',
    process: '',
    unit: product(pid)?.unit || '',
    alias: editor?.raw.includes('肉丝') ? '肉丝' : product(pid)?.name,
  })
  return (
    <>
      <Title title="智能订单工作台">
        <button onClick={() => go('sunshine', cid)}>采购平台匹配</button>
        <button onClick={() => go('weekly', cid)}>食堂周菜单</button>
        <button onClick={() => show('history')}>
          <History />
          待确认订单
        </button>
        <button
          onClick={() => {
            customer('C001')
            upload(undefined)
            text('')
            setRows([])
            record([])
            go('orders', 'new')
          }}
        >
          <Plus />
          新建订单
        </button>
      </Title>
      <div className="orderLayout">
        <div className="stack">
          <section className="card">
            <CardTitle
              title={
                <>
                  <FileText />
                  原始订单
                </>
              }
            >
              <button className="link" onClick={load}>
                <SquareDashedMousePointer />
                加载演示样本
              </button>
            </CardTitle>
            <div className="pad stack">
              <div className="grid2">
                <Field label="下单客户">
                  <Select
                    value={cid}
                    onChange={(v) => {
                      customer(v)
                      reset(raw, v)
                    }}
                    list={clients}
                  />
                </Field>
                <Field label="订单渠道">
                  <Select value={channel} onChange={setChannel} list={channels} />
                </Field>
              </div>
              {channel === '采购平台' && (
                <button className="secondary" onClick={() => go('sunshine', cid)}>
                  导入采购平台需求并匹配进销存编码 <ArrowRight />
                </button>
              )}
              <Field label="配送日期">
                <input type="date" value={delivery} onChange={(e) => setDate(e.target.value)} />
              </Field>
              <div>
                <div className="flex mini">
                  订单原文{' '}
                  {raw === sample && !file && (
                    <Badge plain tone="green">
                      演示样本
                    </Badge>
                  )}
                </div>
                <textarea
                  aria-label="订单原文"
                  rows={4}
                  placeholder="粘贴客户留言，使用逗号或分号分隔商品"
                  value={raw}
                  onChange={(e) => {
                    text(e.target.value)
                    setRows([])
                    record([])
                  }}
                />
              </div>
              {file && (
                <>
                  <Preview file={file} />
                  <button className="link" onClick={() => upload(undefined)}>
                    移除附件
                  </button>
                </>
              )}
              <Upload
                label="上传图片 / Excel / PDF"
                change={(doc) => {
                  upload(doc)
                  text('')
                  setRows([])
                  record([])
                  notify('附件仅本地保存，请人工录入内容')
                }}
              />
              <button
                className="primary wide"
                disabled={!raw.trim()}
                onClick={() => {
                  reset(raw)
                  notify('已按本地规则模拟识别文字，请逐项核对')
                }}
              >
                <Sparkles />
                模拟识别订单
              </button>
              <small>仅匹配已录入文字，上传文件不进行 OCR 或 AI 解析。</small>
            </div>
          </section>
          <section className="card memory">
            <CardTitle
              title={
                <>
                  <BrainCircuit />
                  客户历史记忆
                </>
              }
            >
              <button className="link" onClick={() => go('customers', cid)}>
                客户档案
                <ArrowRight />
              </button>
            </CardTitle>
            {shown.length ? (
              <div className="pad stack">
                {shown.map((pref) => (
                  <div className="memoryText" key={pref.pid}>
                    <strong>“{pref.alias}”</strong> → {product(pref.pid)?.name} · {pref.spec}{' '}
                    {pref.process}
                    <p>
                      上次确认　{pref.time.slice(0, 10)} · {pref.source}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <Empty text="当前客户暂无确认偏好" />
            )}
          </section>
        </div>
        <section className="card details">
          <CardTitle
            title={
              <>
                <ScanLine />
                结构化订单明细 <em>{rows.length}</em>
              </>
            }
          >
            <Badge plain tone="purple">
              模拟识别
            </Badge>
            <button
              onClick={() => {
                setRows([...rows, blank()])
                record([...edits, '手工新增行'])
              }}
            >
              <Plus />
              添加商品
            </button>
          </CardTitle>
          <div className="pad">
            {rows.length > 0 && (
              <Note warn={!!count}>
                {count
                  ? '有 ' + count + ' 项商品需要人工确认，请补全标记字段后提交。'
                  : '所有必填字段已补齐，请核对商品和历史建议。'}
              </Note>
            )}
          </div>
          {rows.length ? (
            <div className="table">
              <table className="lines">
                <thead>
                  <tr>
                    {[
                      '原始表达',
                      '匹配商品 / SKU',
                      '部位规格',
                      '加工要求',
                      '数量',
                      '单位',
                      '匹配来源',
                      '操作',
                    ].map((k) => (
                      <th key={k}>{k}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => {
                    const p = product(r.pid)
                    const hint =
                      r.pid === 'P003'
                        ? '单条重量'
                        : r.pid === 'P004'
                          ? '箱规'
                          : r.pid === 'P005'
                            ? '袋规'
                            : '规格'
                    return (
                      <tr key={r.id}>
                        <td>
                          <button className="rawText link" onClick={() => edit(r)}>
                            {r.raw || '手工录入'}
                          </button>
                          <small>{p?.cat}</small>
                        </td>
                        <td>
                          <button className="sku" onClick={() => edit(r)}>
                            {p?.name || '选择商品'}
                            <PenLine size={13} />
                          </button>
                          <small>{r.pid || '待人工选择'}</small>
                        </td>
                        <td>
                          <input
                            aria-label={hint + (i + 1)}
                            className={!r.spec ? 'invalid' : ''}
                            value={r.spec}
                            onChange={(e) => update(r.id, { spec: e.target.value })}
                            placeholder={hint + '待确认'}
                          />
                        </td>
                        <td>
                          <input
                            aria-label={'加工' + (i + 1)}
                            value={r.process}
                            placeholder="—"
                            onChange={(e) => update(r.id, { process: e.target.value })}
                          />
                        </td>
                        <td>
                          <input
                            aria-label={'数量' + (i + 1)}
                            className={+r.qty > 0 ? '' : 'invalid'}
                            type="number"
                            value={r.qty}
                            onChange={(e) => update(r.id, { qty: e.target.value })}
                          />
                        </td>
                        <td>
                          <Select
                            label={'单位' + (i + 1)}
                            list={units}
                            value={r.unit}
                            onChange={(unit) => update(r.id, { unit })}
                          />
                        </td>
                        <td>
                          <Badge
                            plain
                            tone={
                              r.source === '历史建议'
                                ? 'purple'
                                : r.source.includes('人工')
                                  ? 'blue'
                                  : 'green'
                            }
                          >
                            {r.source}
                          </Badge>
                          {issue(r) && <small className="amber">● {issue(r)}</small>}
                        </td>
                        <td>
                          <button
                            className="icon"
                            title="删除商品"
                            onClick={() => {
                              setRows(rows.filter((t) => t !== r))
                              record([...edits, '删除 ' + r.raw])
                            }}
                          >
                            <Trash2 />
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty text="请模拟识别文字或手动添加商品" />
          )}
          <div className="detailFoot">
            <small>单位规则　1 斤 = 0.5 kg，条、箱、袋按原单位保留。</small>
            {count > 0 && rows.some((r) => !r.spec && product(r.pid)) && (
              <button className="link" onClick={() => show('spec')}>
                填写参考规格
                <ArrowRight />
              </button>
            )}
          </div>
          <div className="confirmBar flex">
            <div>
              共 <strong>{rows.length}</strong> 项商品　
              <span className="amber">{count} 项待确认</span>
            </div>
            <button
              className="primary"
              onClick={submit}
              disabled={!!count || !rows.length || !!result}
            >
              <Check />
              确认订单并生成任务
            </button>
          </div>
        </section>
      </div>
      {editor && (
        <Modal title="编辑商品明细" close={() => edit(undefined)}>
          <Field label="原始表达">
            <input value={editor.raw} onChange={(e) => edit({ ...editor, raw: e.target.value })} />
          </Field>
          <Field label="商品 / SKU">
            <Select
              list={[
                ['', '请选择商品'],
                ...products.map((p): [string, string] => [
                  p.id,
                  p.id + ' · ' + p.name + ' / ' + p.cat,
                ]),
              ]}
              value={editor.pid}
              onChange={(pid) => edit({ ...editor, ...changeProduct(pid) })}
            />
          </Field>
          <div className="grid2">
            {(['spec', 'process', 'qty'] as const).map((k, i) => (
              <Field label={['部位规格', '加工要求', '数量'][i]} key={k}>
                <input
                  value={editor[k]}
                  onChange={(e) => edit({ ...editor, [k]: e.target.value })}
                />
              </Field>
            ))}
            <Field label="单位">
              <Select
                list={units}
                value={editor.unit}
                onChange={(unit) => edit({ ...editor, unit })}
              />
            </Field>
          </div>
          <button
            className="primary"
            onClick={() => {
              update(editor.id, editor)
              edit(undefined)
            }}
          >
            保存修改
          </button>
        </Modal>
      )}
      {modal === 'spec' && (
        <Modal title="人工确认参考规格" close={() => show('')}>
          <Note warn>以下为演示商品档案中的规格，请模拟向客户核实。不会根据包装规格换算库存。</Note>
          {rows
            .filter((r) => !r.spec && product(r.pid))
            .map((r) => (
              <div key={r.id} className="flex">
                {product(r.pid)?.name}
                <strong>{product(r.pid)?.spec}</strong>
              </div>
            ))}
          <button
            className="primary"
            onClick={() => {
              setRows(
                rows.map((r) =>
                  r.spec || !product(r.pid)
                    ? r
                    : { ...r, spec: product(r.pid)!.spec, source: '人工修正' },
                ),
              )
              record([
                ...edits,
                '人工核实参考规格 ' +
                  rows
                    .filter((r) => !r.spec)
                    .map((r) => r.raw + product(r.pid)?.spec)
                    .join('，'),
              ])
              show('')
            }}
          >
            已核实，填入上述规格
          </button>
        </Modal>
      )}
      {modal === 'history' && (
        <Modal title="待确认订单" close={() => show('')}>
          {db.orders
            .filter((o) => o.status === '待确认')
            .map((o) => (
              <button
                className="flex"
                key={o.id}
                onClick={() => {
                  show('')
                  go('orders', o.id)
                }}
              >
                {o.id}　{clients.find((c) => c[0] === o.cid)?.[1]}
                <ArrowRight />
              </button>
            ))}
        </Modal>
      )}
      {result && (
        <Modal title="订单已确认" close={() => go('fulfillment', result.id)}>
          <Note>{result.id} 已生成履约任务，新偏好已列为候选。</Note>
          <div className="actions end">
            <button onClick={() => download(result)}>
              <Download />
              导出通用 CSV
            </button>
            <button className="primary" onClick={() => go('fulfillment', result.id)}>
              进入履约协同
              <ArrowRight />
            </button>
          </div>
        </Modal>
      )}
    </>
  )
}
