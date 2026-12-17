import { login } from './supplier-login.mjs'
// 演练两种粘贴方式。剪贴板、识别和共享记录都用测试数据。
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { base, browser } from './screens.mjs'
const driver = await browser()
const page = await driver.newPage({ viewport: { width: 390, height: 844 } })
page.setDefaultTimeout(10000)
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
const image = readFileSync(
  new URL('../public/samples/chicken-factory.png', import.meta.url),
).toString('base64')
let count = 0
await page.route('**/api/**', (r) => {
  if (!r.request().url().endsWith('/recognize'))
    return r.fulfill({ status: 503, json: { error: '离线' } })
  count++
  if (count === 2) return r.fulfill({ status: 422, json: { error: '测试识别失败' } })
  const lines = [{ name: '冻鱼片', qty: '100', unit: 'kg', spec: '10kg/箱', made: '2026-12-10' }]
  return r.fulfill({
    json: { no: 'TEST-' + count, supplier: '', date: '2026-12-13', lines, engine: '本机' },
  })
})
const click = (name) => page.getByRole('button', { name, exact: true }).first().click()
const paste = (n = 1) =>
  page.evaluate(
    ({ image, n }) => {
      const dt = new DataTransfer()
      for (let i = 0; i < n; i++)
        dt.items.add(
          new File([Uint8Array.from(atob(image), (c) => c.charCodeAt(0))], i + '.png', {
            type: 'image/png',
          }),
        )
      document.body.dispatchEvent(
        new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }),
      )
    },
    { image, n },
  )
const fit = async () =>
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
try {
  await page.goto(base + '/portal')
  await login(page)
  const button = page.locator('.slipPaste button')
  await button.waitFor()
  await fit()
  await page.evaluate(() =>
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        read: async () => {
          throw Error('拒绝')
        },
      },
      configurable: true,
    }),
  )
  await button.click()
  await page.getByText(/浏览器无法读取/).waitFor()
  await paste(2)
  await page.getByText(/一次只能/).waitFor()
  await paste()
  const no = page.getByLabel('送货单号')
  await page.locator('.noteLine').first().waitFor()
  assert.equal(await no.inputValue(), 'TEST-1')
  assert(
    await no.evaluate((input) => {
      const data = new DataTransfer()
      data.setData('text/plain', 'TEXT')
      return input.dispatchEvent(
        new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
      )
    }),
  )
  await paste()
  await click('取消')
  assert.equal(count, 1)
  await paste()
  await click('替换草稿')
  await page.getByText(/测试识别失败/).waitFor()
  assert.equal(await no.inputValue(), 'TEST-1')
  await page.evaluate((image) => {
    const file = new Blob([Uint8Array.from(atob(image), (c) => c.charCodeAt(0))], {
      type: 'image/png',
    })
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        read: async () => [{ types: ['text/html', 'image/png'], getType: async () => file }],
      },
    })
  }, image)
  await button.click()
  await click('替换草稿')
  await page.waitForFunction(() => document.querySelector('.slipRow input')?.value === 'TEST-3')
  await click('整单设为原料')
  await click('整单设为冻品')
  await click('拆分批次')
  const amount = page.locator('[role=dialog] input')
  await amount.fill('100')
  assert(await page.getByRole('button', { name: '确认拆分' }).isDisabled())
  await amount.fill('30')
  await click('确认拆分')
  assert.deepEqual(
    await page.getByLabel('数量', { exact: true }).evaluateAll((xs) => xs.map((x) => x.value)),
    ['70', '30'],
  )
  assert.deepEqual(
    await page.locator('.noteLine .dateInput').evaluateAll((xs) => xs.map((x) => x.value)),
    ['2026-12-10', ''],
  )
  assert.deepEqual(await page.locator('.slot .lineHead b').allTextContents(), [
    '出厂检验报告',
    '出厂检验报告',
  ])
  await fit()
  await click('提交')
  await page.locator('.returned').waitFor()
  await fit()
  assert.deepEqual(errors, [])
  console.log('剪贴板、草稿保护、窄屏、拆分数量与出厂报告检查通过')
} finally {
  await driver.close()
}
