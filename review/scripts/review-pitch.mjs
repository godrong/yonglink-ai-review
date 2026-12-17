import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { base, browser } from './screens.mjs'
const file = process.argv[2]
const app = await browser()
try {
  const p = await app.newPage({ viewport: { width: 844, height: 800 } })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.setDefaultTimeout(10000)
  const click = (name) => p.getByRole('button', { name, exact: true }).click()
  const panel = p.getByRole('region', { name: '路演提示' })
  const take = async (name) => {
    if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/tip-' + name + '.png' })
  }
  await p.goto((file ? pathToFileURL(file).href + '#' : base) + '/review-alerts')
  await p.locator('.exRow').first().waitFor()
  await p.locator('.exCard').nth(3).click()
  const state = () =>
    p.evaluate(() => ({
      rows: document.querySelectorAll('.exRow').length,
      active: document.querySelector('.exCard[aria-pressed="true"]')?.innerText,
      bounds: [...document.querySelectorAll('main,.exCards,.exTable,.exRow')].map((el) =>
        el.getBoundingClientRect().toJSON(),
      ),
      scroll: window.scrollY,
      url: location.href,
    }))
  const original = await state()
  console.log('待核实', original.rows)
  assert.equal(await panel.count(), 0)
  await take('closed')
  await click('路演版本')
  await panel.waitFor()
  assert.deepEqual(await state(), original)
  await p.mouse.move(0, 0)
  await p
    .getByRole('button', { name: '路演版本' })
    .evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))
  await take('844')
  const ask = async (q, expected) => {
    await panel.getByText(q, { exact: true }).click()
    const answer = panel.locator('details[open]')
    assert.equal(await answer.count(), 1)
    assert.match(await answer.innerText(), expected)
  }
  await ask('飞书会提醒谁？', /30 天/)
  await ask('用 AI 要花多少钱？', /3,464/)
  await ask('一年能省多少时间？', /2,000/)
  await ask('换了模型，经验还在吗？', /7,519/)
  await ask('AI 会漏看吗？', /22 行/)
  assert.deepEqual(await state(), original)
  await click('关闭路演提示')
  assert.deepEqual(await state(), original)
  await click('路演版本')
  for (const width of [1440, 1280, 1024, 901, 880, 844, 821, 820, 600, 430, 390, 360, 320]) {
    await p.setViewportSize({ width, height: 800 })
    const dims = await p.evaluate(() => {
      const get = (s) => document.querySelector(s).getBoundingClientRect()
      const card = get('.rvPitch'),
        btn = get('.rvPitchButton'),
        nav = get('.rvNav')
      return [
        document.documentElement.scrollWidth,
        card.width,
        card.right,
        btn.right,
        nav.bottom,
        card.top,
      ]
    })
    console.log(width, dims.map(Math.round))
    if ([1440, 390, 821].includes(width)) await take(width)
    if (dims[0] !== width || dims[2] > width || dims[3] > width || dims[4] > dims[5])
      errors.push('overflow ' + width)
  }
  await p.setViewportSize({ width: 1366, height: 810 })
  await ask('飞书会提醒谁？', /30 天/)
  await click('体系与证照')
  await p.locator('.rvStat').first().waitFor()
  assert.match(await panel.innerText(), /粮油供应商/)
  assert.equal(await panel.locator('details[open]').count(), 0)
  await ask('同一张证能用两次吗？', /分两天/)
  await ask('品控改过的内容怎么用？', /规格栏/)
  await take('cert')
  await click('送货单审核')
  await p.locator('.notePage').waitFor()
  assert.match(await panel.innerText(), /酱油/)
  await take('order')
  await ask('微信收到的报告怎么办？', /粘贴/)
  await ask('抽查时怎么还原经过？', /导出/)
  await p.keyboard.press('Escape')
  assert.equal(await panel.count(), 0)
  assert.deepEqual(errors, [])
  console.log('PASS 原页位置、筛选、展开问答、窄屏、三个页签和关闭')
} finally {
  await app.close()
}
