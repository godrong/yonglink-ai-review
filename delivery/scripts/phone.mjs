import { login } from './supplier-login.mjs'
// 手机扫码上传全流程。自己起一套后端和网页（数据放临时目录），不碰正在用的数据。
// 手机用局域网地址打开，和真手机一样；识别用本机的，只能在 Mac 上跑
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { browser } from './screens.mjs'

const out = process.env.SHOTS
const dir = mkdtempSync(join(tmpdir(), 'yl-phone-'))
if (existsSync('server/.data/reader'))
  cpSync('server/.data/reader', join(dir, 'reader'), { preserveTimestamps: true }) // 旧的会重新编译
const env = {
  PATH: process.env.PATH,
  HOME: process.env.HOME,
  DATA_DIR: dir,
  API_PORT: '8797',
  PHONE_PORT: '8791',
  API_URL: 'http://127.0.0.1:8797',
}
const base = 'http://127.0.0.1:5183'
const run = (...args) =>
  spawn(process.execPath, args, { env, stdio: ['ignore', 'ignore', 'inherit'] })
let api = run('server/index.mjs')
const web = run(
  'node_modules/vite/bin/vite.js',
  '--host',
  '127.0.0.1',
  '--port',
  '5183',
  '--strictPort',
)
const up = async (url) => {
  for (let i = 0; i < 120; i++) {
    if (
      await fetch(url).then(
        (r) => r.ok,
        () => false,
      )
    )
      return
    await new Promise((r) => setTimeout(r, 500))
  }
  throw Error('没起来：' + url)
}
let driver
try {
  await up(env.API_URL + '/api/status')
  await up(base)
  driver = await browser()
  const errors = []
  const watch = (c, who) =>
    c.on('page', (p) => {
      p.setDefaultTimeout(15000)
      p.on('pageerror', (e) => errors.push(who + e.message))
    })
  const desk = await driver.newContext({ viewport: { width: 1440, height: 1000 } })
  watch(desk, '电脑 ')
  await desk.route('**/api/feishu', (r) => r.fulfill({ json: { count: 1 } }))
  const open = async (path) => {
    const p = await desk.newPage()
    await p.goto(base + path)
    return p
  }
  const click = (p, name) => p.getByRole('button', { name, exact: true }).first().click()
  const see = (p, text) => p.getByText(text).filter({ visible: true }).first().waitFor()
  const shot = (p, name) => out && p.screenshot({ path: out + '/' + name + '.png', fullPage: true })

  // 1 电脑上出二维码
  const pc = await open('/portal')
  await login(pc, 'S004')
  const answer = pc.waitForResponse((r) => r.url().endsWith('/api/phone'), { timeout: 90000 })
  await click(pc, '手机扫码上传')
  const { near: url, far } = await (await answer).json()
  await pc.getByRole('img', { name: '手机上传二维码' }).waitFor()
  await shot(pc, 'p1-qr')
  assert(!far, '没填外网地址就只有局域网')
  if (out) await pc.locator('.phoneQr > svg').screenshot({ path: out + '/qr.png' })

  // 2 没有码进不来，也碰不到内部接口
  const root = new URL(url).origin
  for (const path of ['/portal', '/', '/assets/x.js', '/inspect', '/api/../inspect'])
    assert.equal((await fetch(root + path, { redirect: 'manual' })).status, 410, path)
  assert.equal((await fetch(root + '/portal?k=wrong', { redirect: 'manual' })).status, 410)
  const token = new URL(url).searchParams.get('k')
  const ask = (path, body, cookie = 'yl=' + token, more = {}) =>
    fetch(root + '/api/' + path, {
      method: body ? 'POST' : 'GET',
      headers: { cookie, 'content-type': 'application/json', ...more },
      body: body && JSON.stringify(body),
    })
  assert.equal((await ask('notes/sync', {}, '')).status, 401)
  assert.equal((await ask('notes/sync', {}, undefined, { origin: 'http://evil.test' })).status, 401)
  for (const path of [
    'standards',
    'status',
    'phone',
    'notes/reset',
    'feishu',
    'standards/compare',
    'archive/read',
  ])
    for (const body of [undefined, { sid: 'S002' }])
      assert.equal((await ask(path, body)).status, 404, path)

  // 3 手机扫开，拍送货单
  const mobile = await driver.newContext({
    viewport: { width: 375, height: 760 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  })
  watch(mobile, '手机 ')
  const ph = await mobile.newPage()
  await ph.goto(url)
  await see(ph, '第一步，拍送货单')
  assert(!ph.url().includes('k='), '地址栏里不留随机码')
  await shot(ph, 'p2-home')
  await see(pc, '手机已经连上')
  const photo = (p, name, file) =>
    p.getByLabel(name, { exact: true }).setInputFiles('public/samples/' + file + '.png')
  await photo(ph, '拍照送货单', 'pork-quar')
  await see(ph, '这张是动物检疫证明，不是送货单')
  await shot(ph, 'p2-wrong')
  await photo(ph, '拍照送货单', 'note-meat')
  await see(ph, '冻鸡腿')
  assert.equal(await ph.getByLabel('送货单号').inputValue(), '0006033')
  await see(ph, '还差 3 份材料')
  await shot(ph, 'p3-slip')

  // 4 电脑上同时看到，手机刷新也不丢
  await click(pc, '关闭')
  await pc.locator('button[title=放大送货单] img').waitFor()
  // 照片和识别结果可能分两次同步，等电脑收到商品后再核对单号。
  await see(pc, '冻鸡腿')
  assert.equal(await pc.getByLabel('送货单号').inputValue(), '0006033')
  await ph.reload()
  await see(ph, '还差 3 份材料')

  // 5 拍一张检疫证；电脑改数量，手机跟着变
  await photo(ph, '拍照猪前腿肉动物检疫证明', 'bad-blur')
  await see(ph, '不符合标准')
  await see(ph, '动物检疫证明拍得不清楚，请对着原件重拍')
  await shot(ph, 'p4-blur')
  await photo(ph, '重拍猪前腿肉动物检疫证明', 'pork-quar')
  await see(ph, '项，没有要改的')
  // 手机不能让后端把图片发给外部模型
  const asked = { type: 'note', image: 'data:image/png;base64,AAAA', model: true }
  assert.equal((await ask('recognize', asked)).status, 503)
  await see(ph, '还差 2 份材料')
  await pc.getByLabel('数量').first().fill('55')
  await see(ph, '55 公斤')

  // 6 少一份先交：机审在后端算，马上告诉他缺什么
  await photo(ph, '拍照冻鸡腿出厂检验报告', 'chicken-factory')
  await see(ph, '还差 1 份材料')
  await shot(ph, 'p4-papers')
  await click(ph, '提交')
  await see(ph, '还差材料')
  await shot(ph, 'p5-returned')
  // 电脑上登记货到了，手机上马上看到
  const chase = await open('/chase')
  await click(chase, '货到了')
  await see(ph, '货已经到了，还差材料')
  const inner = await open('/inspect')
  await inner.locator('h1').waitFor()
  await photo(ph, '拍照猪前腿肉肉品品质检验合格证', 'pork-quality')
  await see(ph, '材料齐了')
  await click(ph, '重新提交')
  await see(ph, '已交，品控正在审核')
  await shot(ph, 'p6-done')

  // 7 内部端看到手机拍的图，通过后手机上变成已通过
  await inner
    .getByRole('button', { name: /0006033/ })
    .first()
    .click()
  await see(inner, '机审没有未处理的问题')
  await inner.locator('button[title=放大动物检疫证明] img').first().waitFor()
  await shot(inner, 'p7-inner')
  await click(inner, '通过')
  await click(inner, '确认通过')
  await see(ph, '审核通过')

  // 8 手机只有自己这一家，改不了别家，也不能自己改状态
  const all = JSON.parse(readFileSync(join(dir, 'shared.json'), 'utf8'))
  const got = await (await ask('notes/sync', {})).json()
  assert(Object.values(all.notes).some((x) => x.data.sid !== 'S004'))
  assert(got.notes.length && got.notes.every((x) => x.data.sid === 'S004'))
  assert.doesNotMatch(JSON.stringify(got), /compared|疑点|feishu|archive/)
  const mine = got.notes.find((x) => x.data.no === '0006033')
  await ask('notes/sync', {
    epoch: got.epoch,
    since: 0,
    notes: [{ id: mine.id, base: mine.v, data: { ...mine.data, status: '待人审' } }],
    drafts: [{ id: 'new-S002', base: 0, data: mine.data }],
  })
  const after = JSON.parse(readFileSync(join(dir, 'shared.json'), 'utf8'))
  assert.equal(after.notes[mine.id].data.status, '已通过')
  assert(!after.drafts['new-S002']?.data)
  assert.equal((await ask('notes/submit', { id: 'new-S002', data: mine.data })).status, 403)
  assert.equal((await ask('notes/submit', { id: mine.id, data: mine.data })).status, 409)
  const bad = await fetch(root + '/api/files/' + '0'.repeat(32), {
    method: 'POST',
    headers: { cookie: 'yl=' + token, 'content-type': 'application/octet-stream' },
    body: '<script>alert(1)</script>',
  })
  assert.equal(bad.status, 415)

  // 9 窄屏不横向滚动
  await ph.setViewportSize({ width: 320, height: 640 })
  for (const at of ['#', '#new', '#' + mine.id]) {
    await ph.goto(root + '/portal' + at)
    await ph.locator('main').waitFor()
    assert.equal(await ph.evaluate(() => document.documentElement.scrollWidth), 320, at)
  }

  // 10 后端重启后，码还能用；换了新码，旧的马上作废
  api.kill()
  await see(ph, '连不上电脑')
  api = run('server/index.mjs')
  await up(env.API_URL + '/api/status')
  await ph.getByText('连不上电脑').waitFor({ state: 'detached' })
  await pc.goto(base + '/portal')
  await click(pc, '手机扫码上传')
  await pc.getByRole('img', { name: '手机上传二维码' }).waitFor()
  await click(pc, '换一个，旧的作废')
  await see(ph, '二维码已失效')
  assert.deepEqual(errors, [])
  console.log('PASS 出码、权限、拍照识别、两边同步、退回重交、人审、只看自己、重启、作废')
} catch (e) {
  if (out && driver)
    for (const [i, c] of driver.contexts().entries())
      for (const [j, p] of c.pages().entries())
        await p.screenshot({ path: `${out}/fail-${i}-${j}.png` }).catch(() => {})
  throw e
} finally {
  await driver?.close()
  api.kill()
  web.kill()
  rmSync(dir, { recursive: true, force: true })
}
