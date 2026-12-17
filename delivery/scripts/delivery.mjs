import { login } from './supplier-login.mjs'
// 送货单全流程演练。识别走演示样本，飞书用页面内的假接口，不联网
import assert from 'node:assert/strict'
import { base, browser } from './screens.mjs'

const out = process.env.SHOTS
const driver = await browser()
const context = await driver.newContext({ viewport: { width: 1440, height: 1000 } })
const page = await context.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.setDefaultTimeout(6000)
page.setDefaultNavigationTimeout(25000)
const sent = []
let down = false
await context.route('**/api/recognize', (r) =>
  r.fulfill({ status: 503, json: { error: '没有配置识别服务' } }),
)
await context.route('**/api/feishu/acceptance', (r) =>
  r.fulfill({
    json: {
      writable: false,
      links: {
        果蔬: 'https://example.feishu.cn/base/test?table=tblFruit',
        标品: 'https://example.feishu.cn/base/test?table=tblGoods',
      },
    },
  }),
)
await context.route('**/api/feishu', (r) => {
  if (down) return r.fulfill({ status: 502, json: { error: '飞书连不上或超时' } })
  sent.push(...r.request().postDataJSON().rows)
  r.fulfill({ json: { count: 1 } })
})
// 不和手机共用数据，免得动到正在演示的单子
await context.route('**/api/{notes,files}/**', (r) => r.abort())
// 标准比对也用假接口：超过 1 就算超过
const cite = { doc: '示例标准', title: '五、添加剂和残留限量', text: '示例防腐剂A 1 g/kg' }
await context.route('**/api/standards/compare', (r) => {
  const { lines, issues } = r.request().postDataJSON()
  const items = lines.flatMap((l) =>
    (l.results || []).map((x) => ({
      ...x,
      line: l.id,
      kind: l.kind,
      limit: '1 g/kg',
      verdict: +x.value > 1 ? '超过' : '没超过',
      cite,
    })),
  )
  const basis = Object.fromEntries(issues.map((i) => [i.key, cite]))
  r.fulfill({ json: { docs: 1, items, basis } })
})
await context.grantPermissions(['clipboard-read', 'clipboard-write'])
await context.route('**/api/phone', (r) =>
  r.fulfill({ json: { near: '', far: 'https://example.test/u', until: 0, seen: false } }),
)
const click = (name) => page.getByRole('button', { name, exact: true }).first().click()
const see = (text) => page.getByText(text).filter({ visible: true }).first().waitFor()
const state = () => page.evaluate(() => JSON.parse(localStorage.getItem('yonglink-v1')))
const note = async (no) => (await state()).notes.find((n) => n.no === no)
const shot = async (name) =>
  out && page.screenshot({ path: out + '/' + name + '.png', fullPage: true })
const synced = async (no) => {
  await page.waitForFunction((no) => {
    const n = JSON.parse(localStorage.getItem('yonglink-v1')).notes.find((n) => n.no === no)
    return n.feishu?.rev === n.rev
  }, no)
  const n = await note(no)
  return sent.filter((r) => r.key.startsWith(n.id + '#'))
}
try {
  // 1 供应商传粮油送货单：大米报告是去年的，酱油没有报告
  await page.goto(base + '/portal')
  await login(page)
  assert.equal(await page.getByText('送货单审核').count(), 0, '供应商端没有内部菜单')
  await shot('1-empty')
  await click('用演示送货单')
  await see('模拟识别')
  assert.equal(await page.getByLabel('送货单号').inputValue(), '0002317')
  await page.reload()
  assert.equal(await page.getByLabel('送货单号').inputValue(), '0002317', '刷新后草稿还在')
  await click('附上演示材料')
  await see('报告是 2025-11-25 的')
  await shot('2-draft')
  await click('提交')
  await see('机审退回')
  await see('酱油：缺出厂检验报告')
  await see('短信预览（模拟，没有真的发送）')
  let n = await note('0002317')
  assert.equal(n.status, '待供应商修改')
  await shot('3-returned')
  assert.equal(sent.filter((r) => r.key.startsWith(n.id + '#')).length, 0, '退回的单据不进入飞书')
  // 2 供应商改好，转人审
  await click('换成正确的演示材料')
  await page.waitForFunction(() => !document.querySelector('.lineIssue'))
  await click('重新提交')
  await see('品控正在审核')
  assert.equal((await note('0002317')).status, '待人审')
  // 3 酱油的第三方报告自己写着合格，数值超过内部标准：品控退回，供应商换了再通过
  const over = '示例防腐剂A 实测 1.3 g/kg，标准限量 1 g/kg，超过标准'
  await page.goto(base + '/inspect?id=' + n.id)
  await see(over)
  assert.equal(await page.getByRole('button', { name: '进入飞书填报' }).count(), 0)
  assert(await page.getByRole('button', { name: '通过', exact: true }).isDisabled())
  await shot('3-over-limit')
  await click('退回')
  const ask = await page.locator('textarea').inputValue()
  assert.match(ask, /酱油：请重新提供这一批的第三方检测报告/)
  assert.doesNotMatch(ask, /标准|超过|1\.3/)
  await click('退回并通知供应商')
  await page.goto(base + '/portal?id=' + n.id)
  await see('人审退回')
  assert.equal(await page.getByText('超过标准').count(), 0, '内部标准不告诉供应商')
  await click('换成正确的演示材料')
  await page.waitForFunction(() =>
    [...document.querySelectorAll('.proofEdit input')].some((i) => i.value === 'DSF-0627'),
  )
  await click('重新提交')
  await page.goto(base + '/inspect?id=' + n.id)
  await see('机审没有未处理的问题')
  await click('货到了')
  await click('通过')
  await click('确认通过')
  await see('通过时间')
  const report = page.getByRole('dialog', { name: '飞书验收填报' })
  await report.waitFor()
  await see('当前飞书账号仅可读取')
  assert.equal(await report.getByRole('button', { name: '确认写入飞书' }).count(), 0)
  assert.equal(await report.getByLabel('飞书验收表').count(), 3)
  assert.equal(await report.getByLabel('飞书验收表').first().inputValue(), '标品')
  await click('复制产品和数量')
  await see('已复制「产品信息、采购数量」')
  const copied = await page.evaluate(() => navigator.clipboard.readText())
  assert.equal(copied.split('\n').length, 3)
  assert.equal(
    await report.getByRole('link', { name: '打开飞书填报' }).getAttribute('href'),
    'https://example.feishu.cn/base/test?table=tblGoods',
  )
  await shot('approved-report')
  await report.getByRole('button', { name: '关闭' }).click()
  await click('进入飞书填报')
  await report.waitFor()
  await report.getByRole('button', { name: '关闭' }).click()
  const rows = await synced('0002317')
  assert.equal(new Set(rows.map((r) => r.key)).size, 3)
  assert.equal(rows.at(-1).fields['审核状态'], '已通过')
  assert(rows.at(-1).fields['到货时间'])
  // 4 合格证重复：机审不告诉供应商，只交给品控
  await page.goto(base + '/portal')
  await login(page, 'S005')
  await click('用演示送货单')
  await click('附上演示材料')
  await page.waitForFunction(
    () =>
      [...document.querySelectorAll('.proofEdit .dateInput')].filter((i) => i.value).length === 2,
  )
  await click('提交')
  await see('品控正在审核')
  assert.equal(await page.getByText('重复').count(), 0)
  n = await note('0004521')
  await page.goto(base + '/inspect?id=' + n.id)
  await see('疑似重复使用')
  assert.equal(await page.locator('.compare .photo').count(), 2)
  assert.equal(await page.locator('.compare .same').count(), 2)
  assert.equal(await page.locator('.compare .differ').count(), 2)
  assert(await page.getByRole('button', { name: '通过', exact: true }).isDisabled())
  await shot('4-suspect')
  await click('退回')
  const reason = await page.locator('textarea').inputValue()
  assert.match(reason, /小青菜：请重新提供/)
  assert.doesNotMatch(reason, /重复|疑/)
  await click('退回并通知供应商')
  await see('人审退回')
  await click('再催一次')
  await see('已提醒 2 次')
  // 5 供应商换新证，通过
  await page.goto(base + '/portal?id=' + n.id)
  await see('人审退回')
  await click('换成正确的演示材料')
  await page.waitForFunction(() =>
    [...document.querySelectorAll('.proofEdit input')].some((i) => i.value === '0000301'),
  )
  await click('重新提交')
  await page.goto(base + '/inspect?id=' + n.id)
  // 土豆的合格证来自没登记过的单位：看旧案例，确认关系，记进档案
  await see('示例蔬菜种植合作社，没有登记为这家供应商的货源')
  assert(await page.getByRole('button', { name: '通过', exact: true }).isDisabled())
  await page.getByText('以前怎么处理的').first().click()
  await see('请供应商补了授权书')
  await page.getByLabel('凭什么确认有关系').fill('看过授权书')
  await shot('5-source')
  await click('有关系，记进档案')
  await see('机审没有未处理的问题')
  // 看图发现的问题也能记成疑点，处理完才能通过
  await page.getByLabel('看图发现问题 小青菜承诺达标合格证').selectOption('altered')
  await see('日期或编号处有涂改痕迹（品控看图发现）')
  assert(await page.getByRole('button', { name: '通过', exact: true }).isDisabled())
  await page.getByLabel('核实结论 小青菜').fill('看过原件，没有改过')
  // 6 飞书断了，审核照常，能重新写入
  down = true
  await click('通过')
  await click('确认通过')
  await page.waitForFunction(
    (id) =>
      JSON.parse(localStorage.getItem('yonglink-v1')).notes.find((n) => n.id === id).feishu?.error,
    n.id,
  )
  await report.waitFor()
  assert.equal(await report.getByLabel('飞书验收表').first().inputValue(), '果蔬')
  await report.getByRole('button', { name: '关闭' }).click()
  await click('审核台账')
  await see('没有写进飞书')
  down = false
  await click('重新写入')
  await synced('0004521')
  await see('一个商品一行')
  await shot('5-sheet')
  await page.goto(base + '/archive')
  await see('示例蔬菜种植合作社')
  await click('审核案例')
  await see('处理：看过原件，没有改过')
  await shot('5-cases')
  await click('证照')
  await see('快到期')
  // 7 别的图片没接通识别时不编结果，可以手填
  await page.goto(base + '/portal')
  await page.locator('input[type=file]').first().setInputFiles('public/samples/note-grain.png')
  await see('没有配置识别服务，图片已保存，请手工填写单号、日期并添加商品。')
  assert.equal(await page.locator('.noteLine').count(), 0)
  await click('手工添加商品')
  assert.equal(await page.locator('.noteLine').count(), 1)
  // 8 鲜肉缺品质检验证，待补；货到了马上催，群消息带上缺什么；冻品只要出厂检验报告。内部窗口不刷新也跟着变
  const inner = await context.newPage()
  inner.setDefaultTimeout(6000)
  inner.setDefaultNavigationTimeout(25000)
  await inner.goto(base + '/inspect')
  await page.goto(base + '/portal')
  await login(page, 'S004')
  await click('用演示送货单')
  await page.waitForFunction(() => document.querySelectorAll('.noteLine').length === 2)
  assert.equal(await page.getByLabel('类别 猪前腿肉').inputValue(), '鲜肉')
  assert.equal(await page.getByLabel('类别 冻鸡腿').inputValue(), '冻品')
  await click('附上演示材料')
  await page.waitForFunction(
    () =>
      [...document.querySelectorAll('.proofEdit .dateInput')].filter((i) => i.value).length === 2,
  )
  await click('提交')
  await see('猪前腿肉：缺肉品品质检验合格证')
  const meat = await note('0006033')
  await inner
    .locator('.batchTabs')
    .getByRole('button', { name: /待补材料/ })
    .click()
  await inner.getByText('0006033').first().click()
  await inner.getByText('缺肉品品质检验合格证').first().waitFor()
  assert.equal(meat.status, '待补材料')
  await inner.goto(base + '/chase')
  await inner.getByText('货还没到，提醒过 1 次').waitFor()
  await inner.getByRole('button', { name: '货到了', exact: true }).click()
  await inner.getByText(/提醒过 2 次，下次/).waitFor()
  await see('货已经到了，请尽快补上')
  await inner.getByRole('button', { name: '生成群消息' }).click()
  await inner.waitForFunction(() =>
    document.querySelector('[aria-label=群消息]')?.value.includes('https://example.test/u'),
  )
  if (out) await inner.screenshot({ path: out + '/7-chase-message.png' })
  const words = await inner.getByLabel('群消息').inputValue()
  assert.match(words, /送货单 0006033（货已到），还差材料：\n猪前腿肉：缺肉品品质检验合格证/)
  await inner.getByRole('button', { name: '复制', exact: true }).click()
  await inner.getByText(/提醒过 3 次/).waitFor()
  assert.equal(await inner.evaluate(() => navigator.clipboard.readText()), words)
  if (out) await inner.screenshot({ path: out + '/7-chase.png' })
  await shot('7-meat-returned')
  await click('换成正确的演示材料')
  await page.waitForFunction(() => !document.querySelector('.lineIssue'))
  await click('重新提交')
  await see('品控正在审核')
  await page.goto(base + '/inspect?id=' + meat.id)
  await see('机审没有未处理的问题')
  const cells = await page.locator('.materials tbody tr').allInnerTexts()
  const states = (name) =>
    cells
      .find((t) => t.includes(name))
      .match(/已交|不需要|疑点|缺|退回/g)
      .join()
  assert.equal(states('猪前腿肉'), '不需要,不需要,不需要,已交,已交')
  assert.equal(states('冻鸡腿'), '已交,不需要,不需要,不需要,不需要')
  await shot('8-meat-inspect')
  await page
    .locator('.kindTabs')
    .getByRole('button', { name: /动物检疫证明/ })
    .click()
  assert.equal(await page.locator('.slot').count(), 1, '只看一种材料')
  await inner.close()
  // 9 手机宽度不横向滚动
  await page.setViewportSize({ width: 375, height: 812 })
  for (const path of [
    '/portal',
    '/portal?id=' + meat.id,
    '/inspect?id=' + meat.id,
    '/chase',
    '/archive',
  ]) {
    await page.goto(base + path)
    await page.locator('h1').waitFor()
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 375, path)
    await shot('6-phone' + path.replace(/\W+/g, '-'))
  }
  // 仅在隔离的测试浏览器里准备虚构手填单。填报请求由页面拦截，不触达后端。
  const submitted = []
  await page.route('**/api/feishu/acceptance', (route) => {
    const request = route.request().postDataJSON()
    if (request.action === 'preview')
      return route.fulfill({
        json: {
          writable: true,
          links: { 标品: 'https://example.feishu.cn/base/test?table=tblGoods' },
        },
      })
    submitted.push(request)
    return route.fulfill({
      json: {
        previous: Object.fromEntries(
          request.rows.map((r) => [r.id, { group: request.group, status: '已填报' }]),
        ),
      },
    })
  })
  const fixture = await page.evaluate(() => {
    const db = JSON.parse(localStorage.getItem('yonglink-v1'))
    const n = db.notes.find((n) => n.no === '0002317')
    n.entry = '本机识别'
    n.slipSupplier = '测试甲'
    localStorage.setItem('yonglink-v1', JSON.stringify(db))
    return n.id
  })
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto(base + '/inspect?id=' + fixture)
  await click('进入飞书填报')
  assert.equal(await report.getByLabel('供应商名称').inputValue(), '测试甲')
  await click('填报到飞书')
  assert.equal(submitted.length, 0)
  await click('取消')
  assert.equal(submitted.length, 0)
  await click('填报到飞书')
  await click('确认写入飞书')
  await see('新增 3 行')
  assert.equal(submitted.length, 1)
  assert.equal(submitted[0].table, 'tblGoods')
  assert.equal(submitted[0].rows.length, 3)
  assert.equal(await report.getByRole('button', { name: '填报到飞书' }).count(), 0)
  assert.deepEqual(errors, [])
  console.log(
    'PASS 传送货单、机审退回、重新提交、人审、合格证对比、按类别查材料、两个窗口同步、超过标准、催办、台账重试、验收填报预填及确认、手填、手机宽度',
  )
} catch (e) {
  await page.screenshot({ path: (out || '.') + '/fail.png' }).catch(() => {})
  console.error(page.url(), errors, (await page.locator('body').innerText()).slice(0, 1500))
  throw e
} finally {
  await driver.close()
}
