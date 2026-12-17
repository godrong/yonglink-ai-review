import { browser, base as localBase, shot } from './screens.mjs'
import assert from 'node:assert/strict'
const standalone = process.argv.includes('--standalone')
const base = standalone ? new URL('../YongLink-Demo.html', import.meta.url).href + '#' : localBase
const driver = await browser()
const page = await driver.newPage({
  viewport: { width: 1600, height: 1000 },
  acceptDownloads: true,
})
const errors = []
page.on('pageerror', (e) => {
  console.error(e)
  errors.push(e.message)
})
page.setDefaultTimeout(4500)
const btn = (name) => page.getByRole('button', { name, exact: true })
const click = async (name) => {
  console.log(name)
  await btn(name).first().click()
}
const see = async (text) =>
  page.getByText(text, { exact: false }).filter({ visible: true }).first().waitFor()
const row = (id) => page.locator('tr').filter({ hasText: id })
const task = async (id, label) => row(id).getByRole('button', { name: label, exact: true }).click()
const state = () => page.evaluate(() => JSON.parse(localStorage.getItem('yonglink-v1')))
const capture = async (name) => {
  if (standalone) return
  await page.locator('.toast').waitFor({ state: 'hidden' })
  await page.evaluate(() => window.scrollTo(0, 0))
  await shot(page, name)
}
try {
  await page.goto(base)
  await page.locator('.rvStat').first().waitFor()
  await page.goto(base + '/dashboard')
  await see('智配扩展预览')
  await see('订单趋势')
  const initial = await state()
  await capture('dashboard')
  await click('新建订单')
  await click('加载演示样本')
  await page.locator('.orderLayout select').first().selectOption('C002')
  await see('猪里脊肉')
  await page.locator('.orderLayout select').first().selectOption('C001')
  await see('猪前腿肉')
  assert(await btn('确认订单并生成任务').isDisabled())
  await capture('orders')
  await page.getByLabel('数量2').fill('-2')
  await click('填写参考规格')
  await click('已核实，填入上述规格')
  assert(await btn('确认订单并生成任务').isDisabled())
  await page.getByLabel('数量2').fill('15')
  await click('确认订单并生成任务')
  const download = page.waitForEvent('download')
  await click('导出通用 CSV')
  assert.equal((await download).suggestedFilename(), 'SO-DEMO-001.csv')
  await click('进入履约协同')
  await see('库存拆分')
  let db = await state()
  const mine = db.tasks.filter((t) => t.oid === 'SO-DEMO-001')
  assert.deepEqual(
    mine.filter((t) => t.pid === 'P001').map((t) => t.qty),
    [6, 4, 10],
  )
  assert.deepEqual(
    mine.filter((t) => t.pid === 'P002').map((t) => t.qty),
    [15],
  )
  assert.equal(mine.find((t) => t.id === 'PO-DEMO-001').pid, 'P004')
  assert.equal(mine.find((t) => t.id === 'PO-DEMO-002').pid, 'P005')
  await click('一键分配任务')
  for (const t of mine.filter((t) => t.type !== '采购')) await task(t.id, '完成' + t.type)
  for (const t of mine.filter((t) => t.type === '采购')) await task(t.id, '确认采购')
  assert(await btn('开始配送').isDisabled())
  await capture('fulfillment')
  for (const [i, pid] of [
    [2, 'R001'],
    [1, 'R-B-APPLE-001'],
    [3, 'R-B-P003-001'],
    [4, 'R-B-P001-001'],
  ]) {
    const id = 'PO-DEMO-00' + i
    await task(id, '供应商申报')
    if (i === 2) await click('保存草稿')
    await click('加载演示材料 ' + pid)
    if (i === 2) await capture('supplier')
    await click('提交申报')
    await click('进入品控审核')
    if (i === 2) {
      await see('缺失项目 X')
      assert(await btn('人工确认通过').isDisabled())
      await capture('quality')
      await click('要求补件')
      await click('确认要求补件')
      await click('前往供应商补件')
      await click('加载演示材料 R002')
      await click('提交补件')
      await click('进入品控审核')
      await see('R002')
      await click('标记待复核')
      await click('确认标记待复核')
    }
    await click('人工确认通过')
    await click('确认通过')
    await click('返回履约协同')
    await see('库存拆分')
    if (i !== 4) assert(await btn('开始配送').isDisabled())
  }
  await click('开始配送')
  await click('确认送达')
  await click('录入售后')
  await click('加载苹果投诉样本')
  await click('提交投诉')
  await see('投诉追溯 · TS001')
  await see('S001 · 示例鲜果供应商')
  await click('查看报告及审核记录')
  await see('B-APPLE-001')
  await page.reload()
  await see('审核记录')
  db = await state()
  assert.equal(db.orders[0].status, '已完成')
  assert.equal(db.cases[0].level, 'C')
  assert.equal(db.cases[0].responsibility, '待调查')
  assert.equal(db.cases[0].bid, 'B-APPLE-001')
  assert.equal(db.cases.length, initial.cases.length + 1)
  assert.equal(db.batches.find((b) => b.id === 'B-RICE-001').versions[0].no, 'R001')
  await click('售后风险')
  await capture('complaints')
  await click('导入投诉')
  await click('导入有效记录（2）')
  await click('客户记忆')
  await see('SO-DEMO-001')
  await capture('customers')
  await click('确认候选')
  await click('为客户录单')
  await page.getByLabel('订单原文').fill('肉丝，和上次一样')
  await click('模拟识别订单')
  await see('猪前腿肉')
  assert.equal(await page.getByLabel('加工1').inputValue(), '切细丝')
  assert(await btn('确认订单并生成任务').isDisabled())
  await page.getByLabel('订单原文').fill('肉丝12斤，这次切粗丝，偏肥')
  await click('模拟识别订单')
  assert.equal(await page.getByLabel('加工1').inputValue(), '切粗丝')
  assert.equal(await page.getByLabel('规格1').inputValue(), '偏肥')
  assert.equal(await page.getByLabel('数量1').inputValue(), '6')
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'sample.csv', mimeType: 'text/csv', buffer: Buffer.from('abc') })
  await see('sample.csv')
  assert.equal(await page.locator('.lines tbody tr').count(), 0)
  await see('abc')
  await click('运营驾驶舱')
  await see('订单趋势')
  assert.equal((await state()).cases.length, initial.cases.length + 3)
  await click('重置演示数据')
  await click('确认重置')
  assert.equal((await state()).cases.length, initial.cases.length)
  assert.equal((await state()).orders.length, initial.orders.length)
  for (const route of [
    'dashboard',
    'orders',
    'customers',
    'quality',
    'fulfillment',
    'supplier',
    'complaints',
  ]) {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(base + '/' + route)
    if (standalone) await page.reload()
    await page.locator('main h1').waitFor()
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 1440)
  }
  await page.goto(base + '/orders')
  if (standalone) await page.reload()
  await click('填写参考规格')
  await click('已核实，填入上述规格')
  await click('确认订单并生成任务')
  await click('进入履约协同')
  await click('一键分配任务')
  await task('PO-DEMO-002', '确认采购')
  await task('PO-DEMO-002', '供应商申报')
  await click('提交申报')
  assert.equal((await state()).batches[0].status, '待补件')
  await click('加载演示材料 R002')
  await page
    .locator('input[type=file]')
    .nth(1)
    .setInputFiles({ name: 'real.csv', mimeType: 'text/csv', buffer: Buffer.from('file-test') })
  await see('file-test')
  await click('提交补件')
  await click('进入品控审核')
  await see('未提取')
  assert.equal(await page.locator('.paper').count(), 0)
  assert.deepEqual(errors, [])
  console.log(
    'PASS: seven routes, customer isolation, validation, CSV, split, QA hold, resubmission, dispatch, trace, import, persistence and reset',
  )
} catch (e) {
  console.error(page.url(), (await page.locator('body').innerText()).slice(0, 1700))
  throw e
} finally {
  await driver.close()
}
