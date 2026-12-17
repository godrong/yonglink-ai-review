// 用离线页在独立浏览器内测试，只操作临时数据。
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { browser } from './screens.mjs'
import { suggestions } from '../src/data/corrections.ts'
const source = { owner: '示例甲', kind: '送货单', file: '1.jpg', documentId: 'a', itemId: 'a' }
const record = { ...source, field: '手写备注', original: '8.13', corrected: '8.18' }
const next = { ...source, documentId: 'b' }
assert.deepEqual(suggestions([record], next, record.field, ' 8.13 '), ['8.18'])
assert.deepEqual(suggestions([record], source, record.field, '8.13'), [])
assert.deepEqual(suggestions([record], next, '品名', '8.13'), [])
assert.deepEqual(suggestions([record], next, record.field, '8.1'), [])
for (const other of [{ owner: '示例乙' }, { kind: '营业执照' }])
  assert.deepEqual(suggestions([record], { ...next, ...other }, record.field, '8.13'), [])
assert.equal(
  suggestions(
    [record, { ...record, documentId: 'c', corrected: '8.19' }],
    next,
    record.field,
    '8.13',
  ).length,
  2,
)

const driver = await browser()
const page = await driver.newPage({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })
page.setDefaultTimeout(60000)
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
await page.route('**/api/**', (r) => r.abort())
const button = (name) => page.getByRole('button', { name, exact: true })
const raw = page.getByLabel('原识别值', { exact: true })
const correct = page.getByLabel('人工修正值', { exact: true })
const save = () => button('保存纠错').click()
const memory = () => page.getByRole('button', { name: /^纠错记忆/ }).click()
const snapshot = async (name) => {
  if (process.env.CORRECTION_SHOTS)
    await page.screenshot({ path: process.env.CORRECTION_SHOTS + '/' + name + '.png' })
}
try {
  await page.goto(pathToFileURL(process.argv[2]).href)
  await raw.waitFor()
  const first = await raw.inputValue()
  await snapshot('before')
  assert(await button('保存纠错').isDisabled())
  if (!first) await raw.fill('8.13')
  await correct.fill(await raw.inputValue())
  assert(await button('保存纠错').isDisabled())
  await correct.fill('测试修正')
  await save()
  await button('已记住').waitFor()
  await page.reload()
  await page.locator('.ocrSaved').waitFor()
  if (first) assert.equal(await correct.inputValue(), '测试修正')
  assert.equal(await page.locator('.rvProgress strong').innerText(), '0')
  for (const width of [1024, 820, 375, 320]) {
    await page.setViewportSize({ width, height: 860 })
    if (width === 820) await page.locator('.rvList button[aria-current]').first().click()
    await correct.scrollIntoViewIfNeeded()
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width)
    assert(await page.locator('.ocrBox form').evaluate((f) => f.scrollWidth <= f.clientWidth + 1))
    if (width === 1024 || width === 375) await snapshot('corrected-' + width)
  }
  await page.setViewportSize({ width: 1440, height: 900 })
  await memory()
  const download = page.waitForEvent('download')
  await button('导出纠错记录').click()
  const data = JSON.parse(readFileSync(await (await download).path(), 'utf8'))
  assert.equal(data.length, 1)
  assert.equal(data[0].corrected, '测试修正')
  assert.equal(data[0].itemId, 'NC-08')
  await button('关闭').click()
  await button('审核汇总').click()
  const report = page.waitForEvent('download')
  await button('导出复核记录').click()
  assert.match(readFileSync(await (await report).path(), 'utf8'), /→ 测试修正/)
  await button('关闭').click()
  await memory()
  await button('移除记忆').click()
  await button('确认移除').click()
  await button('关闭').click()
  assert.equal(await page.locator('.ocrSaved').count(), 0)
  console.log('PASS direct save, reload, layout, exports, remove, independent review status')
  if (await page.locator('#delivery-examples').count()) {
    await button('送货单审核').click()
    await page.getByRole('button', { name: /^历史材料/ }).click()
    await raw.waitFor()
    const old = await raw.inputValue()
    assert(old)
    await correct.fill('测试值')
    await save()
    await page.locator('.drRow').nth(1).click()
    await raw.fill(old)
    await button('填入建议').waitFor()
    assert.equal(await correct.inputValue(), '')
    await button('填入建议').click()
    assert.equal(await correct.inputValue(), '测试值')
    await snapshot('reuse')
    assert.equal(await page.locator('.ocrSaved').count(), 0)
    await save()
    await memory()
    assert.equal(await page.locator('.ocrEntry').count(), 2)
    await button('关闭').click()
    console.log('PASS handwritten suggestion across two delivery lines, explicit confirmation')
  }
  assert.deepEqual(errors, [])
} finally {
  await driver.close()
}
