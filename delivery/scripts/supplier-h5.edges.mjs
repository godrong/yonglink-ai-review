// 直接操作演示页。只读当前卡片和弹层，避免历史消息误命中。
import { browser, base } from './screens.mjs'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
const offline = process.argv[2]
const url = offline ? pathToFileURL(offline).href : base + '/supplier-h5.html'
const driver = await browser()
const errors = []
const p = await driver.newPage({
  viewport: { width: 375, height: 740 },
  isMobile: true,
  hasTouch: true,
})
p.setDefaultTimeout(14000)
p.on('pageerror', (e) => errors.push(e.message))
await p.route('**/*', (r) => {
  const u = r.request().url()
  if (/^https?:/.test(u) && (offline || !u.startsWith(base + '/') || u.includes('/api/'))) {
    errors.push('非预期请求 ' + u)
    return r.abort()
  }
  return r.continue()
})
const $ = (s) => p.locator(s)
const tap = async (...actions) => {
  for (const a of actions)
    await $('#app:not([inert]), #overlay')
      .locator('[data-go="' + a + '"]:visible')
      .first()
      .tap()
}
const ask = async (q) => {
  await p.getByLabel('输入消息').fill(q)
  await p.getByLabel('发送').tap()
}
const current = async () =>
  (await $('#overlay .sheet').count())
    ? $('.sheet').innerText()
    : (await $('#active').count())
      ? $('#active').innerText()
      : $('#app').innerText()
const expect = async (pattern) => assert.match(await current(), pattern)
const absent = async (pattern) => assert.doesNotMatch(await current(), pattern)
const login = async (id) => {
  await $('#sid').fill(id)
  await $('#login .primary').tap()
}
const select = async (i, type) => $('[data-line="' + i + '"]').selectOption(String(type))
let total = 0,
  failed = 0
async function run(name, id, fn) {
  total++
  try {
    await p.goto(url)
    await $('#login').waitFor()
    if (id) await login(id)
    await fn()
    assert(
      await p.evaluate(() =>
        [document.documentElement, ...document.querySelectorAll('.scroll,.sheet')].every(
          (el) => el.scrollWidth <= el.clientWidth + 1,
        ),
      ),
      '页面横向溢出',
    )
    console.log('PASS', name)
  } catch (e) {
    failed++
    console.log(
      'FAIL',
      name,
      e.message.split('\n')[0],
      (await current().catch(() => '')).slice(0, 90).replaceAll('\n', ' '),
    )
  }
}
try {
  await run('错误验证码、未知账号与空白消息', '', async () => {
    await $('#code').fill('111111')
    await login('S004')
    await expect(/请用演示账号/)
    await $('#code').fill('123456')
    await login('S099')
    await expect(/请用演示账号/)
    await login(' s003 ')
    await p.getByLabel('输入消息').fill('  ')
    assert(await p.getByLabel('发送').isDisabled())
  })
  await run('缺件提交后重复请求不能再次提交', 'S004', async () => {
    await tap('continue', 'review', 'send', 'close')
    await ask('确认提交')
    assert.equal(await $('.sheet [data-go="send"]').count(), 0, '材料无变化仍可提交')
    await expect(/已提交|已保存|已交过/)
    await tap('close', 'next', 'pickfile', 'review', 'send')
    await expect(/还需补 4 份/)
  })
  await run('负向表达不应唤起确认提交', 'S004', async () => {
    await tap('continue')
    await ask('我先不提交')
    assert.equal(await $('.sheet [data-go="send"]').count(), 0, '不提交被理解成提交')
  })
  await run('切换资质后按单号查缺件', 'S004', async () => {
    await tap('history', 'profile')
    await ask('SH-1217-004 还缺什么')
    await expect(/还差 5 份/)
  })
  await run('按上张单单号恢复原单', 'S004', async () => {
    await tap('delivery', 'tryNew', 'manualDate')
    await ask('继续补 SH-1217-004')
    await expect(/SH-1217-004/)
    await expect(/还差 5 份/)
  })
  await run('别的账号的单号不能指向本账号送货单', 'S004', async () => {
    await ask('查送货单 SH-1217-002')
    await absent(/SH-1217-004|23 项商品/)
    await expect(/未找到|没有找到/)
  })
  await run('日期核实与原单附件往返两轮', 'S004', async () => {
    await tap(
      'continue',
      'next',
      'camera',
      'home',
      'delivery',
      'tryNew',
      'manualDate',
      'next',
      'camera',
    )
    for (let i = 0; i < 2; i++) {
      await tap('history', 'prior', 'restore')
      await expect(/还差 4 份/)
      await absent(/第 2 行 ·/)
      await tap('history', 'prior', 'restore')
      await expect(/还差 6 份/)
      await expect(/第 2 行 · .*待品控核实/)
    }
  })
  await run('按账号隔离附件和聊天', 'S004', async () => {
    await tap('continue', 'next', 'camera', 'menu', 'logout')
    await login('S005')
    await tap('profile')
    assert.doesNotMatch(await $('#app').innerText(), /SH-1217-004|原味方腿|冻品供应商/)
    await tap('menu', 'logout')
    await login('S004')
    await expect(/还差 4 份/)
  })
  await run('已附齐未提交须显示待确认', 'S001', async () => {
    await tap('continue', 'next', 'camera', 'history')
    await expect(/待确认/)
    await absent(/待补材料/)
  })
  await run('六项全改冻肉只要六份出厂报告', 'S001', async () => {
    await tap('delivery', 'tryNew')
    for (let i = 0; i < 6; i++) await select(i, 3)
    await tap('shared', 'all')
    assert.equal(await $('.sheet .paper').count(), 6)
    assert.equal((await current()).match(/出厂检验报告/g)?.length, 6)
    await absent(/动物检疫|肉品品质/)
  })
  await run('六项全改预包装须分别交十二份', 'S001', async () => {
    await tap('delivery', 'tryNew')
    for (let i = 0; i < 6; i++) await select(i, 2)
    await tap('shared', 'all')
    assert.equal(await $('.sheet .paper').count(), 12)
    for (const kind of ['动物检疫证明', '肉品品质检验合格证'])
      assert.equal((await current()).split(kind).length - 1, 6)
  })
  await run('原料整单二十三份缺一不可漏算', 'S002', async () => {
    await tap('history', 'continue')
    for (let i = 0; i < 23; i++) {
      await expect(new RegExp('还差 ' + (23 - i) + ' 份'))
      await tap('next', 'camera')
    }
    await tap('review')
    await expect(/23 \/ 23/)
    await tap('send', 'close')
    await expect(/正在等品控/)
  })
  await run('资质少交两项时只允许退回', 'S003', async () => {
    await tap('profile', 'cat:原料', 'item:0', 'camera')
    await ask('确认提交')
    await tap('send', 'close', 'simulate')
    await absent(/演示审核通过/)
    await tap('return')
    await expect(/退回了2 项/)
    await tap('remaining', 'review', 'send', 'close', 'simulate', 'pass')
    await expect(/已通过/)
  })
  await run('多次更换供货类别保留各自材料', 'S003', async () => {
    await tap('profile', 'cat:鲜肉', 'item:0', 'camera', 'category', 'cat:冻品')
    await expect(/0 \/ 3/)
    await tap('remaining', 'category', 'cat:鲜肉')
    await expect(/1 \/ 2/)
    await tap('category', 'cat:冻品')
    await expect(/3 \/ 3/)
  })
  await run('上张单按口语查询，日期不当成单号', 'S004', async () => {
    await tap('delivery', 'tryNew', 'manualDate')
    await ask('上一张单还差什么')
    await expect(/SH-1217-004/)
    await ask('2026-12-17 的资质还缺什么')
    await expect(/企业资质/)
  })
  await run('部分提交后切换原单仍需防重复', 'S004', async () => {
    await tap('continue', 'review', 'send', 'close', 'home', 'delivery', 'tryNew', 'manualDate')
    await ask('sh-1217-004')
    await expect(/现有材料已提交/)
    assert.equal(await $('#active [data-go="review"]').count(), 0)
    await ask('提交')
    await expect(/现有材料已提交/)
    await tap('close', 'conflict', 'item:4', 'pickfile', 'review')
    await expect(/2 \/ 7/)
    await tap('send', 'close')
    await expect(/有 1 份报告需核实/)
  })
  await run('两张单的对话内容分开保存', 'S004', async () => {
    await tap('delivery', 'tryNew', 'manualDate', 'next', 'camera', 'history', 'prior', 'restore')
    assert.doesNotMatch(await $('#chat').innerText(), /还差 6 份出厂检验报告/)
    await ask('h5-s004-02')
    await expect(/还差 6 份/)
    assert.doesNotMatch(await $('#chat').innerText(), /还差 5 份出厂检验报告/)
  })
  console.log(
    '合计',
    total,
    '通过',
    total - failed,
    '失败',
    failed,
    '页面错误或意外请求',
    errors.length,
  )
  assert.deepEqual(errors, [])
  if (failed) process.exitCode = 1
} finally {
  await driver.close()
}
