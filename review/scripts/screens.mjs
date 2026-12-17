import { chromium } from 'playwright'
import { mkdir } from 'node:fs/promises'
export const base = process.env.BASE_URL || 'http://127.0.0.1:5173'
export async function browser() {
  for (const channel of ['msedge', 'chrome', undefined]) {
    try {
      return await chromium.launch({ channel })
    } catch {}
  }
  throw Error('需要 Edge、Chrome 或 Playwright Chromium')
}
export async function shot(page, name) {
  await mkdir('screenshots', { recursive: true })
  await page.locator('main h1').waitFor({ timeout: 7000 })
  await page.evaluate(() => document.fonts.ready)
  await page.mouse.move(0, 0)
  await page.waitForTimeout(180)
  console.log(
    name,
    await page.evaluate(() => [
      document.body.scrollHeight,
      document.body.scrollWidth,
      ...Array.from(document.querySelectorAll('.table')).map((n) => n.scrollWidth - n.clientWidth),
    ]),
  )
  await page.screenshot({ path: 'screenshots/' + name + '.png', fullPage: false })
}
if (process.argv.includes('--all')) {
  const driver = await browser()
  try {
    const page = await driver.newPage({ viewport: { width: 1600, height: 1000 } })
    page.on('pageerror', (e) => console.error(e))
    for (const route of [
      'dashboard',
      'orders',
      'quality',
      'complaints',
      'customers',
      'fulfillment',
      'supplier',
    ]) {
      await page.goto(base + '/' + route)
      await shot(page, route)
    }
  } finally {
    await driver.close()
  }
}
