// pnpm build 后运行。只加载本地构建产物和虚拟数据，网络请求全部截获。
import assert from 'node:assert/strict'
import { browser } from './screens.mjs'
import { alertsService } from '../server/expiry.mjs'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
const report = {
  company: '演练企业',
  date: '2026-12-01',
  items: [
    {
      id: 'NC-08',
      group: '体系问题',
      title: '第三方检测报告',
      level: '一般',
      source: '年检',
      evidence: '样本',
      finding: '示例产品报告 2026-02-28。',
    },
  ],
}
const app = await browser()
const dir = mkdtempSync(join(tmpdir(), 'yl-expiry-ui-'))
try {
  const service = alertsService(dir, {}, null)
  const mock = alertsService(dir, { 品控: 'mock' }, async () => assert.fail('不发送'))
  assert.equal(service.status().enabled, false)
  const page = await app.newPage({ viewport: { width: 1366, height: 900 } })
  page.setDefaultTimeout(12000)
  const errors = [],
    requests = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route('**/*', async (route) => {
    const req = route.request()
    const { pathname, origin } = new URL(req.url())
    if (origin !== 'http://127.0.0.1:4173') return route.abort()
    if (pathname === '/api/expiry/status')
      return route.fulfill({ json: mock.status(req.postDataJSON().client) })
    if (pathname === '/api/expiry/sync') {
      const data = req.postDataJSON()
      requests.push(data)
      return route.fulfill({ json: mock.sync(data) })
    }
    if (pathname.startsWith('/api/')) return route.abort()
    const file = ['/review', '/review-alerts', '/review-notes'].includes(pathname)
      ? '/index.html'
      : pathname
    return route.fulfill({ path: join('dist', file) })
  })
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  await page.goto('http://127.0.0.1:4173/review')
  await page.evaluate(
    (r) => sessionStorage.setItem('yl-review-files-v1', JSON.stringify(r)),
    report,
  )
  await page.reload()
  await click('时效预警')
  await page.locator('.exDate').filter({ hasText: '2027-02-28' }).first().waitFor()
  await click('飞书提醒')
  assert.equal(requests.length, 0)
  await click('确认开启飞书提醒')
  await page.getByRole('button', { name: '停止飞书提醒' }).waitFor()
  assert.equal(requests[0].rows.length, 1)
  assert.equal(requests[0].rows[0].deadline, '2027-02-28')
  await page.evaluate(() => sessionStorage.clear())
  await page.reload()
  await page.getByText(/当前报告与飞书提醒清单不同/).waitFor()
  assert.ok(requests.every((x) => x.scope === requests[0].scope && x.rows.length === 1))
  await click('飞书提醒')
  await click('停止原清单提醒')
  await page.getByRole('button', { name: '确认开启飞书提醒' }).waitFor()
  assert.equal(mock.status().occupied, false)
  assert.deepEqual(errors, [])
  console.log('PASS 审核第三页、年检日期、开启与停止、报告切换保护')
} finally {
  await app.close()
  rmSync(dir, { recursive: true, force: true })
}
