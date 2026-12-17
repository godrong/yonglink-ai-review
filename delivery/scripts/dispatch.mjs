import { browser, base as local, shot } from './screens.mjs'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
const standalone = process.argv.includes('--standalone')
const base = standalone ? new URL('../YongLink-Demo.html', import.meta.url).href + '#' : local
const driver = await browser()
const page = await driver.newPage({
  viewport: { width: 1600, height: 1000 },
  acceptDownloads: true,
})
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.setDefaultTimeout(5500)
const state = () => page.evaluate(() => JSON.parse(localStorage.getItem('yonglink-v1')))
const dialog = page.getByRole('dialog')
const btn = (name) => page.getByRole('button', { name, exact: true })
const click = (name) => btn(name).click()
const field = (name) => page.getByLabel(name, { exact: true })
const see = (text) => page.getByText(text, { exact: false }).first().waitFor()
const download = async (name) => {
  const event = page.waitForEvent('download')
  await click(name)
  return readFile(await (await event).path(), 'utf8')
}
const go = async (path) => {
  await page.goto(base + '/' + path)
  if (standalone) await page.reload()
  await page.locator('h1').waitFor()
}
try {
  for (const route of ['sunshine', 'weekly', 'processing']) {
    await go(route)
    for (const width of [1100, 1280, 1440, 1600]) {
      await page.setViewportSize({ width, height: 1000 })
      assert(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth === innerWidth &&
            [...document.querySelectorAll('main .table')].every(
              (x) => x.scrollWidth === x.clientWidth,
            ),
        ),
      )
    }
    if (!standalone) await shot(page, route)
  }
  await page.locator('.workHero').getByText('114', { exact: true }).waitFor()
  await see('富余 20 斤')
  await field('人数2').fill('0')
  await see('缺口 90 斤')
  await click('按标准组 5 人试算')
  assert.equal(await field('人数1').inputValue(), '5')
  await click('保存方案')
  await page.reload()
  await click('测算记录')
  await dialog.getByRole('button', { name: /载入/ }).click()
  assert.equal(await field('人数1').inputValue(), '5')
  await field('人数1').fill('0')
  await see('缺口 330 斤')
  await field('效率1').fill('0')
  assert(await btn('保存方案').isDisabled())
  await field('效率1').fill('40')
  await click('肉丁 340斤')
  assert.equal(await field('需求量（斤）').inputValue(), '340')
  console.log('PASS 330 jin, mixed productivity, capacity gap, persistence and zero inputs')
  await go('sunshine')
  assert(await btn('确认录入').isDisabled())
  await click('核对匹配')
  await click('填入同名示例档案')
  await click('确认匹配')
  await page.reload()
  assert(await btn('确认录入').isEnabled())
  await click('确认录入')
  await click('确认写入系统')
  const csv = await download('导出进销存 CSV')
  for (const entry of ['XK-101-A', 'XK-101-B', 'XK-YG-1103', '330', '165'])
    assert(csv.includes(entry))
  let db = await state()
  const sun = db.orders[0]
  assert.equal(sun.rows.length, 5)
  assert.equal(sun.rows[2].qty, '165')
  assert.deepEqual(
    db.tasks.filter((t) => t.oid === sun.id && t.pid === 'P005').map((t) => t.sid),
    ['S006', 'S007', 'S008'],
  )
  assert(db.tasks.filter((t) => t.oid === sun.id).every((t) => t.status === '待分配'))
  await page.reload()
  await see('该校此单号已录入')
  await field('学校点位').selectOption('C008')
  assert.equal(await btn('核对匹配').count(), 5)
  await click('索引库')
  await click('批量导入索引')
  await click('填入示例')
  await click('导入预览')
  await click('确认写入 4 条索引')
  assert.equal(await btn('核对匹配').count(), 1)
  await click('导入需求')
  await dialog
    .locator('input[type=file]')
    .setInputFiles({
      name: 'test.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('01,YG-1101,大米,禾田,5kg/袋,袋,2,\n'),
    })
  await click('导入预览')
  await see('档案有变化')
  await click('核对匹配')
  await click('填入同名示例档案')
  assert(await btn('确认匹配').isDisabled())
  await click('关闭')
  await go('processing?id=' + sun.id)
  assert.equal(await field('需求量（斤）').inputValue(), '330')
  console.log(
    'PASS school-specific index, vendor split, import, spec mismatch, export and order reuse',
  )
  await go('weekly')
  await click('编辑周一')
  await dialog.getByLabel('供应份数').first().fill('0')
  assert(await btn('保存当天菜单').isDisabled())
  await dialog.getByLabel('供应份数').first().fill('100')
  await click('保存当天菜单')
  await click('按日明细')
  await click('菜品配方库')
  await dialog.getByLabel('出成率 (%)').first().fill('0')
  assert(await btn('保存配方').isDisabled())
  await dialog.getByLabel('出成率 (%)').first().fill('80')
  await click('保存配方')
  await page.reload()
  await click('按日明细')
  const daily = await download('导出按日明细')
  assert(daily.includes('11.25') && daily.includes('不去皮 切丝'))
  await click('按日录入订单')
  await click('确认生成 5 张订单')
  await page.reload()
  await see('已录入的配送订单')
  assert(await btn('按日录入订单').isDisabled())
  db = await state()
  const weeks = db.orders.filter((o) => o.channel === '食堂周菜单').reverse()
  assert.equal(weeks.length, 5)
  const potato = weeks[0].rows.find((r) => r.pid === 'P002')
  assert.equal(potato.qty, '11.25')
  assert.equal(potato.netKg, 9)
  assert.equal(db.tasks.find((t) => t.rid === potato.id && t.type === '加工').qty, 9)
  await click('净加工测算')
  assert.equal(await field('需求量（斤）').inputValue(), '18')
  await go('weekly')
  await field('食堂点位').selectOption('C002')
  await click('导入周菜单')
  await dialog.locator('textarea').fill('周二,午餐,试验菜,100')
  await click('导入预览')
  await see('请先添加同名配方')
  assert(await btn('按日录入订单').isDisabled())
  await click('菜品配方库')
  await click('新建菜品')
  await field('菜品名称').fill('试验菜')
  await click('保存配方')
  assert(await btn('按日录入订单').isEnabled())
  console.log(
    'PASS weekly edits, yield, daily orders, net work, deduplication, unconfigured dish and recipe creation',
  )
  await go('orders')
  const input = async (text) => {
    await field('订单原文').fill(text)
    await click('模拟识别订单')
  }
  await input('土豆20斤')
  assert.equal(await field('加工1').inputValue(), '不去皮')
  await page.locator('.orderLayout select').first().selectOption('C002')
  assert.equal(await field('加工1').inputValue(), '去皮')
  await input('土豆20斤，这次不去皮切块')
  assert.equal(await field('加工1').inputValue(), '不去皮 切块')
  await input('肉丝20斤，这次不要切丝')
  assert.equal(await field('加工1').inputValue(), '无需加工')
  await input('肉丝20斤，改成10斤')
  assert(await btn('确认订单并生成任务').isDisabled())
  await go('customers?id=C007')
  await click('设置加工记忆')
  await click('去皮 切块')
  await click('确认并记住')
  await click('为客户录单')
  await input('土豆5斤')
  assert.equal(await field('加工1').inputValue(), '去皮 切块')
  await click('客户档案')
  await click('导入历史订单')
  await dialog.locator('textarea').fill('T01,P002,10,kg,散装,不去皮')
  await click('导入有效记录（1）')
  await click('确认候选')
  await click('为客户录单')
  await input('土豆5斤')
  assert.equal(await field('加工1').inputValue(), '不去皮')
  await click('重置演示数据')
  await click('确认重置')
  db = await state()
  assert(!db.workPlans && !db.weeks && !db.mapping)
  assert.deepEqual(errors, [])
  console.log(
    'PASS peeling, explicit negation, customer separation, manual and imported history, reset',
  )
} catch (e) {
  console.error(page.url(), (await page.locator('body').innerText()).slice(-850), errors)
  throw e
} finally {
  await driver.close()
}
