import { login } from './supplier-login.mjs'
// 只验证独立入口和页面跳转，单据流转、飞书确认写入由 delivery.mjs 用模拟接口验证。
import assert from 'node:assert/strict'
import { browser, base as localBase } from './screens.mjs'

const standalone = process.argv.includes('--standalone')
const base = standalone ? new URL('../YongLink-Demo.html', import.meta.url).href + '#' : localBase
const driver = await browser()
try {
  const context = await driver.newContext({ viewport: { width: 1440, height: 960 } })
  context.setDefaultTimeout(20000)
  const errors = []
  context.on('page', (p) => p.on('pageerror', (e) => errors.push(e.message)))
  // 不连接业务服务，也不重置演示人员正在使用的本地数据。
  await context.route('**/api/**', (route) => route.abort())
  const page = await context.newPage()
  const check = async (p, path, title) => {
    await p.waitForURL(base + path)
    await p.getByRole('heading', { level: 1, name: title, exact: true }).waitFor()
    assert.equal(await p.locator('aside, .workspace, .brand, .crumb, .demo').count(), 0)
    assert.doesNotMatch(
      await p.locator('body').innerText(),
      /永润智链|运营驾驶舱|智能订单|演示指引/,
    )
    assert.equal(
      await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      true,
      path,
    )
  }
  const shot = async (p, name) => {
    if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/' + name + '.png' })
  }
  await page.goto(base + '/')
  await check(page, '/inspect', '送货单审核')
  await shot(page, 'review')
  for (const [path, name] of [
    ['/chase', '催交'],
    ['/standards', '审核标准库'],
    ['/archive', '供应商档案'],
    ['/delivery', '代供应商上传'],
  ]) {
    await page.locator('.title').getByRole('button', { name, exact: true }).click()
    await check(page, path, name)
    await page.getByRole('button', { name: '返回送货单审核' }).click()
    await check(page, '/inspect', '送货单审核')
  }
  const supplier = context.waitForEvent('page')
  await page.getByRole('link', { name: '供应商端' }).click()
  const portal = await supplier
  await login(portal)
  await check(portal, '/portal', '送货单提交')
  assert.doesNotMatch(
    await portal.locator('body').innerText(),
    /送货单审核|供应商档案|审核标准库|代供应商上传/,
  )
  await shot(portal, 'supplier')
  await portal.close()
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto(base + '/dashboard')
  await check(page, '/inspect', '送货单审核')
  await shot(page, 'review-mobile')
  await page.goto(base + '/supplier?id=test')
  await login(page)
  await check(page, '/portal?id=test', '送货单提交')
  await shot(page, 'supplier-mobile')
  await page.goBack()
  await check(page, '/inspect', '送货单审核')
  assert.deepEqual(errors, [])
  console.log('PASS 独立审核和供应商入口、辅助页返回、旧链接兼容、手机宽度、浏览器后退')
} finally {
  await driver.close()
}
