import test from 'node:test'
import assert from 'node:assert/strict'
import { parseBitableLink, acceptanceTables } from '../server/bitable.mjs'

test('只接受飞书 Base 链接并读取 app 与 table', () => {
  assert.deepEqual(
    parseBitableLink('https://example.feishu.cn/base/bascn123?table=tbl123&view=vew123'),
    { app: 'bascn123', table: 'tbl123', view: 'vew123' },
  )
  assert.deepEqual(parseBitableLink('https://tenant.larksuite.com/base/appx/tablex'), {
    app: 'appx',
    table: 'tablex',
  })
  assert.throws(
    () => parseBitableLink('https://feishu.cn.evil.example/base/a?table=b'),
    /飞书多维表格/,
  )
  assert.throws(() => parseBitableLink('https://example.feishu.cn/docx/a'), /数据表信息/)
})

import { destination, prepare, quantity, reportFields } from '../src/data/acceptance.ts'
const source = 'https://example.feishu.cn/base/example?from=from_copylink'
test('只定位配置中的分类验收表，不选汇总表或其他表', async () => {
  const out = await acceptanceTables(async (method, path) => {
    assert.equal(method, 'GET')
    assert.ok(path.startsWith('/bitable/v1/apps/example/tables?'))
    if (path.includes('page_token=two'))
      return { data: { items: [{ table_id: 'tbl2', name: '肉禽验收结果' }] } }
    return {
      data: {
        items: [{ table_id: 'tbl1', name: '验收结果汇总表' }],
        has_more: true,
        page_token: 'two',
      },
    }
  }, source)
  assert.deepEqual(out.links, { 肉禽: 'https://example.feishu.cn/base/example?table=tbl2' })
  await assert.rejects(
    acceptanceTables(() => ({ data: { items: [], has_more: true } }), source),
    /分页/,
  )
  await assert.rejects(
    acceptanceTables(() => ({ data: { items: [] } }), source),
    /未找到/,
  )
})
const line = { id: 'a', name: '苹果', cat: '水果', qty: '13', unit: '斤', made: '2026-12-10' }
const note = { status: '已通过', reviewed: { at: '2026-12-15' }, lines: [line] }
test('必须通过人审再进入填报', () => {
  for (const status of ['待人审', '待补材料', '待供应商修改'])
    assert.throws(() => prepare({ ...note, status }), /人工审核/)
  assert.throws(() => prepare({ ...note, reviewed: null }), /人工审核/)
})
test('按类别分表，水产不猜测去向', () => {
  assert.deepEqual(['水果', '蔬菜', '鲜肉', '冻品', '粮油调料', '水产', ''].map(destination), [
    '果蔬',
    '果蔬',
    '肉禽',
    '冻品',
    '标品',
    '',
    '',
  ])
})
test('果蔬只带已确认的明细，不推断实收和验收结果', () => {
  const [r] = prepare(note)
  assert.deepEqual(reportFields('果蔬', r, '示例', '2026-12-15'), {
    供应商名称: '示例',
    来货日期: '2026-12-15',
    '原料名称-通过电脑粘贴': '苹果',
    '采购数量/公斤': 6.5,
  })
  assert.equal(quantity({ ...line, unit: '克' }, '肉禽'), '0.013')
  assert.equal(quantity({ ...line, unit: '箱' }, '果蔬'), '')
  assert.throws(() => reportFields('肉禽', { ...r, qty: '' }, '示例', '2026-12-15'), /采购数量/)
})
test('冻品和标品不换算重量，按原单带生产日期', () => {
  for (const group of ['冻品', '标品']) {
    const [r] = prepare({
      ...note,
      lines: [{ ...line, cat: group === '冻品' ? '冻品' : '粮油调料', unit: '箱' }],
    })
    assert.deepEqual(reportFields(group, r, '示例', '2026-12-15'), {
      供应商名称: '示例',
      来货日期: '2026-12-15',
      产品信息: '苹果',
      采购数量: 13,
      生产日期: line.made,
    })
  }
})

import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { reporter } from '../server/bitable.mjs'

function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), 'yl-acceptance-'))
  t.after(() => rmSync(dir, { force: true, recursive: true }))
  const n = {
    ...note,
    id: 'A',
    rev: 3,
    no: '001',
    sid: 'S005',
    date: '2026-12-15',
    entry: '手工填写',
  }
  const body = {
    action: 'create',
    confirm: true,
    id: n.id,
    rev: n.rev,
    table: 'tblFruit',
    group: '果蔬',
    supplier: '测试甲',
    arrival: n.date,
    rows: prepare(n),
  }
  const calls = []
  const deps = {
    dir,
    link: source,
    lookup: () => n,
    capable: async () => true,
    api: async (method, path) => {
      assert.equal(method, 'GET')
      return {
        data: {
          items: path.includes('/fields')
            ? [
                ['来货日期', 5],
                ['供应商名称', 1],
                ['原料名称-通过电脑粘贴', 1],
                ['采购数量/公斤', 2],
              ].map(([field_name, type]) => ({ field_name, type }))
            : [{ table_id: 'tblFruit', name: '果蔬验收结果' }],
        },
      }
    },
    create: async (...args) => {
      calls.push(args)
    },
  }
  return { deps, n, body, calls }
}

test('只读预览不写，缺少权限、没确认、错表、演示单或未通过时拦截', async (t) => {
  const { deps, n, body, calls } = setup(t)
  const read = reporter({ ...deps, capable: async () => false })
  assert.equal((await read({ action: 'preview', id: n.id })).writable, false)
  await assert.rejects(read(body), /新增记录权限/)
  const report = reporter(deps)
  await assert.rejects(report({ ...body, confirm: false }), /确认/)
  await assert.rejects(report({ ...body, table: 'tblOther' }), /已变化/)
  await assert.rejects(report({ ...body, rows: [...body.rows, ...body.rows] }), /单据行/)
  await assert.rejects(report({ ...body, arrival: '2026-02-30' }), /日期/)
  await assert.rejects(report({ ...body, supplier: '示例供应商' }), /示例/)
  n.entry = '模拟识别'
  await assert.rejects(report(body), /演示/)
  n.status = '待人审'
  await assert.rejects(report(body), /审核状态/)
  assert.equal(calls.length, 0)
})
test('只发指定列，同一单行并发确认和刷新后再次确认都不重复写', async (t) => {
  const { deps, n, body, calls } = setup(t)
  const report = reporter(deps)
  const results = await Promise.allSettled([report(body), report(body)])
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1)
  assert.deepEqual(calls, [
    [
      'example',
      'tblFruit',
      [
        {
          来货日期: n.date,
          供应商名称: '测试甲',
          '原料名称-通过电脑粘贴': '苹果',
          '采购数量/公斤': 6.5,
        },
      ],
    ],
  ])
  assert.equal((await reporter(deps)({ id: n.id, action: 'preview' })).previous.a.status, '已填报')
  await assert.rejects(reporter(deps)(body), /重复提交/)
})
test('网络异常时留待核对，避免再次新增', async (t) => {
  const { deps, n, body } = setup(t)
  const report = reporter({
    ...deps,
    create: async () => {
      throw Error('timeout')
    },
  })
  await assert.rejects(report(body), /回执/)
  assert.equal((await report({ id: n.id, action: 'preview' })).previous.a.status, '待核对')
  await assert.rejects(report(body), /重复提交/)
})
