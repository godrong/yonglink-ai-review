// 用隔离浏览器和自带图片测试离线版。续页无识别服务，必须能手填，不得沿用上一页。
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { browser } from './screens.mjs'
import { login } from './supplier-login.mjs'
const driver = await browser()
const page = await driver.newPage()
const errors = []
page.on('pageerror', (err) => errors.push(err.message))
const click = (name) => page.getByRole('button', { name, exact: true }).click()
const tile = (i) => page.locator('.slipTile').nth(i - 1)
const pick = (i) => tile(i).locator('.slipPick').click()
const sample = (name) =>
  fileURLToPath(new URL('../public/samples/' + name + '.png', import.meta.url))
const count = async (n) =>
  page.waitForFunction((n) => document.querySelectorAll('.deliveryProduct').length === n, n)
const rows = page.locator('.deliveryProduct')
const field = (label) => rows.first().getByLabel(label, { exact: true })
const add = async (name) => page.locator('.slipTools input[type=file]').setInputFiles(sample(name))
try {
  await page.goto(process.argv[2] || new URL('../YongLink-Demo.html#/portal', import.meta.url).href)
  await login(page)
  await click('用演示送货单')
  await count(3)
  await page.getByLabel('送货单号', { exact: true }).fill('PAGES-TEST')
  await click('整单设为原料')
  await add('note-green')
  await page.getByText(/未识别出续页商品/).waitFor()
  await count(1)
  assert.equal(await field('品名').inputValue(), '')
  await field('品名').fill('续页测试面粉')
  await rows.first().locator('.productFields select').selectOption('原料')
  await field('数量').fill('10')
  await field('单位').fill('袋')
  await rows.first().locator('.slot input[type=file]').setInputFiles(sample('flour-ok'))
  await field('编号').fill('PAGE-2')
  await pick(1)
  await count(3)
  assert.equal(await page.locator('.slot .photo').count(), 0)
  await pick(2)
  await count(1)
  assert.equal(await field('编号').inputValue(), 'PAGE-2')
  await add('note-green')
  await page.getByText(/没有重复添加/).waitFor()
  await add('note-meat')
  await tile(3).waitFor()
  await count(1)
  assert.equal(await field('品名').inputValue(), '')
  page.once('dialog', (dialog) => dialog.accept())
  await click('移除第 3 页')
  await count(4)
  await click('提交')
  await page.waitForURL(/portal\?id=/)
  const url = page.url()
  await page.reload()
  await pick(2)
  await count(1)
  assert.equal(await field('品名').inputValue(), '续页测试面粉')
  assert.equal(await field('编号').inputValue(), 'PAGE-2')
  await field('编号').fill('PAGE-2-REV')
  await click('重新提交')
  await page.waitForFunction(() => {
    const id = new URLSearchParams(location.hash.split('?')[1]).get('id')
    const db = JSON.parse(
      localStorage.getItem('yonglink-v1') ||
        localStorage.getItem('yl-orders-pilot-v1') ||
        localStorage.getItem('yl-login-demo-v1'),
    )
    const note = db.notes.find((n) => n.id === id)
    return (
      note?.versions.length === 1 &&
      note.lines.some((l) => l.proofs[0]?.no === 'PAGE-2-REV') &&
      !db.noteDrafts?.[id]
    )
  })
  assert.equal(page.url(), url)
  await page.reload()
  await pick(2)
  await count(1)
  assert.equal(await field('编号').inputValue(), 'PAGE-2-REV')
  await click('传新的')
  await page.getByText('手工添加商品', { exact: true }).waitFor()
  assert.equal(await rows.count(), 0)
  assert.equal(await page.locator('.slipTile').count(), 0)
  assert.deepEqual(errors, [])
  console.log('PASS 续页手填、按页核对、重复图片、移除、保存、提交补交保留原工单、传新单')
} finally {
  await driver.close()
}
