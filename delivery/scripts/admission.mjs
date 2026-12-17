import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { base, browser } from './screens.mjs'
import { login } from './supplier-login.mjs'
const file = process.argv[2]
const url = file ? pathToFileURL(file).href + '#' : base
const integrated = process.argv.includes('--integrated')
const browserApp = await browser()
const ctx = await browserApp.newContext({ viewport: { width: 1380, height: 950 } })
ctx.setDefaultTimeout(45000)
const errors = []
ctx.on('page', (p) => p.on('pageerror', (e) => errors.push(e.message)))
let reads = 0
await ctx.route('**/api/**', (r) => {
  if (r.request().url().endsWith('/archive/read')) {
    reads++
    return r.fulfill({
      json: { kind: '营业执照', no: 'DEMO-101', name: '演练生产单位', until: '2031-12-30' },
    })
  }
  return r.abort()
})
const p = await ctx.newPage(),
  r = await ctx.newPage()
const btn = (name, page = p) => page.getByRole('button', { name, exact: true })
const click = (name, page = p) => btn(name, page).click()
const inbox = async () => {
  await r.goto(url + (integrated ? '/review' : '/inspect'))
  await r.getByRole('button', { name: /^供应商材料/ }).click()
}
const visible = (text, page = p) => page.getByText(text).first().waitFor()
const shot = async (name, page = p) => {
  if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/' + name + '.png' })
}
const submit = async (name) => {
  await click(name)
  await click('确认提交')
  await visible('已提交，等待品控')
}
const mobile = async () => {
  await p.setViewportSize({ width: 375, height: 850 })
  assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await p.setViewportSize({ width: 1380, height: 950 })
}
try {
  await p.goto(url + '/portal')
  await login(p, 'S002')
  await p.locator('.qaNotice select').selectOption('粮油调料')
  await click('去完善资质')
  await visible('已交 0 / 必交 3 项')
  await mobile()
  await click('使用演示件')
  await visible('已交 1 / 必交 3 项')
  await shot('资质-首次申报')
  await submit('提交初审')
  await inbox()
  await visible('请上传食品生产或经营许可证', r)
  assert(await btn('审核通过', r).isDisabled())
  await shot('资质-品控退回', r)
  await click('退回补交', r)
  await visible('品控退回')
  await p.reload()
  await visible('品控退回')
  await p.locator('.spMenu button').first().click()
  assert.equal(await p.getByLabel('上传资质文件').count(), 0)
  await click('填入缺项演示数据')
  await visible('已交 3 / 必交 3 项')
  await submit('重新提交')
  await r.locator('.qaReview').getByText('演示-食品经营许可证.txt', { exact: true }).waitFor()
  await click('审核通过', r)
  await visible('已通过品控审核')
  await p.reload()
  await visible('已通过品控审核')
  await mobile()
  await click('退出登录')
  await login(p, 'S003')
  await visible('首次供货')
  assert.equal(await p.locator('.localSlips button').count(), 0)
  await click('体系与证照')
  await click('原料')
  await visible('已交 0 / 必交 3 项')
  await p.getByLabel('上传资质文件').setInputFiles('public/samples/note-green.png')
  await visible('已交 1 / 必交 3 项')
  await click('填入缺项演示数据')
  await visible('已交 3 / 必交 3 项')
  if (file) {
    assert.equal(reads, 0)
    await visible('未能自动读取')
  } else {
    assert.equal(reads, 1)
    await visible('证照主体与供货企业不同')
  }
  await submit('提交初审')
  await r.locator('.spInbox>div:first-child button').filter({ hasText: '原料' }).first().click()
  await r.getByText('已人工核实原件', { exact: false }).waitFor()
  assert(await btn('审核通过', r).isDisabled())
  await click('退出登录')
  await login(p, 'S002')
  await visible('已审核企业资质')
  await click('用演示送货单')
  await visible('已复用企业资质 · 3 项商品')
  await p.locator('.noteLine').first().waitFor()
  assert.equal(await p.locator('.slot').count(), 3)
  await shot('资质-再次送货')
  await mobile()
  await p.reload()
  await visible('已复用企业资质 · 3 项商品')
  await p.getByLabel('类别 大米', { exact: true }).selectOption({ label: '原料' })
  await visible('原料尚未提交企业资质')
  await visible('已复用企业资质 · 2 项商品')
  await click('企业规则', r)
  await r.getByLabel('供货类别', { exact: true }).selectOption('粮油调料')
  await r.getByLabel('许可要求').selectOption('生产')
  await click('保存规则', r)
  await visible('必交材料有变化')
  assert.deepEqual(errors, [])
  console.log(
    'PASS 初次缺件、品控退回、仅补问题项、审核通过、第二次登录复用、规则变化、范围、账号、刷新、窄屏、模拟接口与人工核实',
  )
} catch (e) {
  console.log(
    errors,
    (await p.locator('body').innerText()).slice(0, 580),
    (await r.locator('body').innerText()).slice(-410),
  )
  throw e
} finally {
  await browserApp.close()
}
