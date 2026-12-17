import assert from 'node:assert/strict'
import { base, browser } from './screens.mjs'

const driver = await browser()
const page = await driver.newPage({ viewport: { width: 1613, height: 905 } })
const errors = []
page.on('pageerror', (err) => errors.push(err.message))
page.setDefaultTimeout(5000)
const button = (name) => page.getByRole('button', { name, exact: true })
const click = (name) => button(name).click()
const dialog = page.getByRole('dialog')
const panel = page.getByRole('table', { name: '供应商投诉预警' })
const row = (name) => panel.locator('tbody tr').filter({ hasText: name })
const state = () => page.evaluate(() => JSON.parse(localStorage.getItem('yonglink-v1')))
const grain = '示例粮油供应商',
  fruit = '示例鲜果供应商'
async function score(name, count, n, status) {
  const cells = row(name).getByRole('cell')
  assert.equal(await cells.nth(1).innerText(), count + ' 次')
  assert.equal(await cells.nth(3).innerText(), String(n))
  assert.equal(await cells.nth(4).innerText(), status)
}
async function add(reason, sid) {
  await click('录入投诉')
  await dialog.locator('textarea').fill(reason)
  if (sid) await page.getByLabel('关联供应商', { exact: true }).selectOption(sid)
  await click('提交投诉')
  await dialog.getByRole('heading', { name: '供货来源' }).waitFor()
}
try {
  await page.goto(base + '/complaints')
  await score(grain, 4, 10, '待上报')
  await score(fruit, 9, 9, '未超阈值')
  for (const width of [1100, 1280, 1440, 1613]) {
    await page.setViewportSize({ width, height: 905 })
    assert(
      await page
        .locator('.table')
        .evaluateAll((ns) => ns.every((n) => n.scrollWidth === n.clientWidth)),
    )
  }
  await click('商品排行')
  await page.locator('.riskCharts .rank').waitFor()
  await click('投诉分类')
  await page.getByLabel('统计周期').selectOption('1')
  await score(grain, 1, 3, '未超阈值')
  await page.getByLabel('统计周期').selectOption('7')
  await click('评级规则')
  const threshold = page.getByLabel('上报阈值')
  await threshold.fill('-1')
  assert(await button('保存规则').isDisabled())
  await threshold.fill('10')
  await click('保存规则')
  await score(grain, 4, 10, '未超阈值')
  await click('评级规则')
  await page.getByLabel('B 级分值').fill('4')
  await click('保存规则')
  await score(grain, 4, 13, '待上报')
  await click('上报')
  await dialog.locator('textarea').fill('复核历史异物投诉')
  await click('确认模拟上报')
  await score(grain, 4, 13, '已上报')
  await page.reload()
  await score(grain, 4, 13, '已上报')
  await click('上报记录')
  await dialog.getByText('复核历史异物投诉').waitFor()
  await click('关闭')
  assert.equal((await state()).riskReports.length, 1)
  await add('包装内发现异物', 'S002')
  await click('关闭')
  await score(grain, 5, 17, '待上报')
  await click(grain)
  await click('TS001')
  await page.getByLabel('人工等级（模拟）').selectOption('A')
  await click('保存调查记录')
  await score(grain, 5, 18, '待上报')
  await page.getByLabel('投诉等级').selectOption('A')
  await page.getByText('人工 A 级').waitFor()
  await click('查看追溯')
  await page.getByLabel('调查结果').selectOption('已核实 · 内部')
  await dialog.locator('textarea').fill('模拟内部原因')
  await click('保存调查记录')
  await score(grain, 4, 13, '已上报')
  await add('未具体描述问题', 'S001')
  await click('关闭')
  await score(fruit, 10, 9, '未超阈值')
  await add('苹果坏了')
  await click('关闭')
  await score(fruit, 10, 9, '未超阈值')
  await click('重置演示数据')
  await click('确认重置')
  await click('售后风险')
  await score(grain, 4, 10, '待上报')
  // Load a pre-feature dataset with a manual decision. Only untouched seed records receive example links.
  await page.evaluate(() => {
    const db = JSON.parse(localStorage.getItem('yonglink-v1'))
    delete db.riskReports
    db.cases.forEach((c) => {
      delete c.sid
      if (c.cat === '延迟') c.level = '待确认'
    })
    db.cases[0].confirmed = 'A'
    localStorage.setItem('yonglink-v1', JSON.stringify(db))
  })
  await page.reload()
  await score(grain, 4, 10, '待上报')
  await score(fruit, 8, 8, '未超阈值')
  await score('示例水产供应商', 3, 3, '未超阈值')
  assert.equal((await state()).cases[0].confirmed, 'A')
  assert.deepEqual(errors, [])
  console.log(
    'PASS supplier scoring, filters, thresholds, report history, manual grading, exclusions, reset and legacy data',
  )
} finally {
  await driver.close()
}
