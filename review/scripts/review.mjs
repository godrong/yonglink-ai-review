// BASE_URL 指向测试服务。可另外传入两份本地报告，或用 --html 测试预装报告的离线文件。
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { base, browser } from './screens.mjs'
import { parseReports, reviewScope } from '../src/data/review.ts'
const [first, second] = process.argv.slice(2)
const offline = first === '--html'
const driver = await browser()
const page = await driver.newPage({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })
const errors = []
const requests = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('request', (req) => {
  if (req.url().includes('/api/')) requests.push(req.url())
})
await page.route('**/api/**', (r) => r.abort())
page.setDefaultTimeout(9000)
const button = (name) => page.getByRole('button', { name, exact: true })
const click = (name) => button(name).click()
const close = () => click('关闭')
const count = async () => page.locator('.rvList button[aria-current]').count()
const width = async (w) => {
  await page.setViewportSize({ width: w, height: 860 })
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), w)
}
try {
  await page.goto(offline ? pathToFileURL(second).href : base + '/review')
  await page.locator('.rvStat').first().waitFor()
  if (first && !offline) {
    const docs = [first, second].map((f) => readFileSync(f, 'utf8'))
    const review = parseReports(docs)
    assert.throws(() => parseReports([docs[0], docs[1].replaceAll(review.company, '另一家企业')]))
    assert.throws(() => parseReports([docs[0]]))
    await click('导入报告')
    await page.locator('input[type=file]').setInputFiles([first, second])
    await page.getByText('本地报告').waitFor()
  }
  assert.deepEqual(
    await page
      .locator('.rvMetric')
      .evaluateAll((els) => els.map((el) => el.firstChild.textContent.trim())),
    ['体系问题', '供方三证', '人工复核'],
  )
  assert.match(await page.locator('.rvStage').innerText(), /AI 初筛已完成\s*人工复核/)
  const [queue, detail, preview] = await page
    .locator('.rvQueue, .rvDetail, .rvPreview')
    .evaluateAll((els) => els.map((el) => el.clientWidth))
  assert.ok(queue < preview * 0.55 && Math.abs(detail - preview) < 3)
  const hasPages = offline && (await page.locator('#review-pages').count()) > 0
  const hasReport = offline ? (await page.locator('#review-data').count()) > 0 : Boolean(first)
  if (hasPages) {
    await page.locator('.rvMark').waitFor()
    await click('隐藏标注')
    assert.equal(await page.locator('.rvMark').count(), 0)
    await click('显示标注')
    await click('定位问题位置')
    assert.notEqual(await page.locator('.rvTools .link').innerText(), '100%')
    assert.match(await page.locator('.rvPageName small').innerText(), /第 2 页/)
    await click('放大预览')
    await page.locator('dialog[open] img').waitFor()
    await page.keyboard.press('Escape')
  } else {
    await page.locator('.rvExcerptPage').waitFor()
  }
  assert.equal(await count(), 1)
  assert.match(await page.locator('.rvBar').innerText(), /NC-08/)
  assert(await button('上一项').isDisabled())
  assert(await button('下一项').isDisabled())
  const search = page.getByLabel('搜索审核清单')
  const excluded = /合同|协议|签约方|代签|管理手册/
  await search.fill('NC-07')
  assert.equal(await count(), 0)
  await search.fill('管理手册')
  assert.equal(await count(), 0)
  await search.fill('')
  for (const term of ['第三方检测报告', '年检报告', '外检报告']) {
    await search.fill(term)
    assert.match(await page.locator('.rvBar').innerText(), /NC-08/)
    assert.match(await page.locator('.rvBody h2').innerText(), /第三方检测报告（年检报告）/)
    assert.match(await page.locator('.rvSubject').first().innerText(), /第三方检测报告（年检报告）/)
    await page.locator(hasPages ? '.rvMark' : '.rvExcerptPage mark.marked').waitFor()
  }
  await search.fill('')
  if (hasReport) {
    const raw = await page.evaluate(
      () =>
        sessionStorage.getItem('yl-review-files-v1') ||
        document.getElementById('review-data')?.textContent,
    )
    assert.doesNotMatch(raw, excluded)
    const data = JSON.parse(raw)
    assert.deepEqual(
      data.items.filter((x) => ['NC-03', 'S15', 'S18', 'A05'].includes(x.id)),
      [],
    )
    assert.equal(data.items.find((x) => x.id === 'M02').title, '程序文件、危害控制计划、前提方案')
    const others = ['NC-07', 'OB-01'].map((id) => ({ ...data.items[0], id, title: '其他问题' }))
    const previous = { ...data, items: [...others, ...data.items] }
    const current = reviewScope(previous)
    assert.deepEqual(
      current.items.map((x) => x.id),
      data.items.map((x) => x.id),
    )
    assert.equal(reviewScope(current), current)
    assert.equal(reviewScope({ ...data, items: others }).items.length, 2)
    const titles = ['', '   ', '无标题', ' 无标题 ', '无标题材料', '未命名', 'Untitled', '年检报告']
    const testItems = titles.map((title, i) => ({ ...data.items[0], title, id: String(i) }))
    const scoped = reviewScope({ ...data, items: testItems })
    assert.deepEqual(
      scoped.items.map((x) => x.title),
      titles.slice(4),
    )
    assert.equal(data.items.find((x) => x.id === 'M12').title, '虫控服务报告')
    if (hasPages) {
      const pages = JSON.parse(await page.locator('#review-pages').textContent())
      assert.doesNotMatch(JSON.stringify(pages), excluded)
      assert.deepEqual(Object.keys(pages.items).sort(), data.items.map((x) => x.id).sort())
      assert.match(pages.items['NC-08'][0].file, /第三方检测报告/)
      for (const id of ['S16', 'S17']) assert.match(pages.items[id][0].file, /营业执照/)
    }
  }
  if (hasReport) {
    await click('报告原文')
    assert.match(await page.locator('.rvExcerpt').innerText(), /外检报告|年检报告/)
    await close()
    await click('数量差异')
    assert.match(await page.locator('.modal').innerText(), /31 项.*33 项/)
    await close()
  }
  await click('需整改')
  assert(await button('保存复核意见').isDisabled())
  await page.locator('textarea').fill('请补交本批次检测报告')
  await click('保存复核意见')
  await page.reload()
  await page.getByText('查看意见', { exact: true }).waitFor()
  await page.getByLabel('复核状态').selectOption('需整改')
  assert.equal(await count(), 1)
  await page.locator('.rvStat').nth(1).click()
  assert.equal(await count(), hasReport ? 33 : 5)
  await search.fill('合同')
  assert.equal(await count(), 0)
  await search.fill('无匹配测试')
  await click('清除筛选')
  if (hasReport) {
    await search.fill('年检报告')
    assert.match(await page.locator('.rvBar').innerText(), /S04/)
    await search.fill('S22')
    assert.match(await page.locator('.rvBody').innerText(), /干辣椒段/)
    if (hasPages) {
      assert.match(await page.locator('.rvPageName').innerText(), /食品经营许可证/)
      await page.locator('.rvMark').waitFor()
      await click('下一张材料')
      assert.match(await page.locator('.rvPageName').innerText(), /营业执照/)
      await page.locator('.rvMark').waitFor()
    }
    await search.fill('Q09')
    assert.equal(await count(), 1)
    assert.match(await page.locator('.rvBody h2').innerText(), /检疫证3/)
  }
  await page.locator('.rvStat').last().click()
  assert.equal(await count(), hasReport ? 21 : 4)
  assert.equal(await page.locator('.rvBar .badge').innerText(), '人工复核')
  for (const w of [1280, 1024, 821, 768, 375, 320, 390]) await width(w)
  await page.locator('.rvList button').first().click()
  await width(375)
  await click('确认核实')
  await click('保存复核意见')
  await click('清单')
  await click('审核汇总')
  const file = page.waitForEvent('download')
  await click('导出复核记录')
  const text = readFileSync(await (await file).path(), 'utf8')
  assert.doesNotMatch(text, excluded)
  assert.equal(text.match(/^### (?:NC|OB)-/gm).length, 1)
  assert.match(text, /### NC-08 第三方检测报告（年检报告）/)
  assert.match(text, /请补交本批次检测报告/)
  assert.match(text, /已核实（1）/)
  assert.match(text, /需整改（1）/)
  assert.equal(text.match(/^### /gm).length, hasReport ? 55 : 10)
  await page.locator('.rvFix').click()
  await click('查看意见')
  assert.equal(await page.locator('textarea').inputValue(), '请补交本批次检测报告')
  await close()
  assert.deepEqual(requests, [])
  await click('送货单审核')
  await page.locator('.notePage').waitFor()
  await width(1440)
  await page.getByRole('button', { name: /^历史材料/ }).click()
  await click('导入送货单')
  const form = page.getByRole('dialog')
  await form.locator('input[name=no]').fill('000-test')
  await form.locator('input[name=supplier]').fill('示例供方')
  await form.locator('input[name=date]').fill('2026-12-01')
  await form
    .locator('input[name=slip]')
    .setInputFiles(['public/samples/note-grain.png', 'public/samples/note-green.png'])
  await form
    .locator('input[name=reports]')
    .setInputFiles(['public/samples/rice-ok.png', 'public/samples/rice-lab.png'])
  await click('保存到本机')
  await page.locator('.rvBar').getByText('000-test').waitFor()
  assert.equal(await page.locator('.drRow').count(), 2)
  await click('对照送货单')
  await click('第 2 页')
  await page.locator('img[alt^="note-green"]').waitFor()
  await page.locator('.drRow').last().click()
  await page.locator('img[alt^="rice-lab"]').waitFor()
  await click('不对应')
  assert(await button('保存核对结果').isDisabled())
  await form.getByLabel('核对意见').fill('示例批次不一致')
  await click('保存核对结果')
  await page.reload()
  await page.getByRole('button', { name: /^历史材料/ }).click()
  await page.locator('.rvBar').getByText('已核对 1 / 2').waitFor()
  await width(320)
  await page.locator('.rvQueue button[aria-current]').first().click()
  await width(375)
  await click('体系与证照')
  await page.locator('.rvStat').first().waitFor()
  assert.equal(await page.locator('.rvProgress strong').innerText(), '2')
  assert.deepEqual(errors, [])
  console.log('PASS 审核清单、意见保存、数量、导出、手机布局、独立送货单入口')
} finally {
  await driver.close()
}
