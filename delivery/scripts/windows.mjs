import { login } from './supplier-login.mjs'
// 同一个浏览器开着供应商、催交、审核三个窗口，反复退回重交，材料不能被别的窗口盖掉。
// 自己起一套后端和网页，不碰正在用的数据。用法：node scripts/windows.mjs 轮数
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { browser } from './screens.mjs'

const rounds = Number(process.argv[2] || 8)
const dir = mkdtempSync(join(tmpdir(), 'yl-windows-'))
if (existsSync('server/.data/reader'))
  cpSync('server/.data/reader', join(dir, 'reader'), { preserveTimestamps: true })
const env = {
  PATH: process.env.PATH,
  HOME: process.env.HOME,
  DATA_DIR: dir,
  LARK_CLI: 'off',
  OLLAMA_URL: 'http://127.0.0.1:9',
  API_PORT: '8887',
  PHONE_PORT: '8889',
  API_URL: 'http://127.0.0.1:8887',
}
const base = 'http://127.0.0.1:5187'
const run = (...args) => spawn(process.execPath, args, { env, stdio: 'ignore' })
const vite = ['--host', '127.0.0.1', '--port', '5187', '--strictPort']
const kids = [run('server/index.mjs'), run('node_modules/vite/bin/vite.js', ...vite)]
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const up = async (url) => {
  for (let i = 0; i < 120; i++) {
    const ok = await fetch(url).then(
      (r) => r.ok,
      () => false,
    )
    if (ok) return
    await wait(500)
  }
  throw Error('没起来：' + url)
}
let driver
try {
  await up(env.API_URL + '/api/status')
  await up(base)
  driver = await browser()
  const context = await driver.newContext({ viewport: { width: 1280, height: 900 } })
  const open = async (path) => {
    const p = await context.newPage()
    p.setDefaultTimeout(20000)
    await p.goto(base + path)
    return p
  }
  const page = await open('/portal')
  await open('/chase')
  await open('/inspect')
  await login(page, 'S002')
  const click = (name) => page.getByRole('button', { name, exact: true }).first().click()
  const load = async (name) => {
    await click(name)
    await wait(300)
    await page.waitForFunction(() => !document.querySelector('.reading'))
  }
  for (let i = 1; i <= rounds; i++) {
    await click('传新的')
    await click('用演示送货单')
    await page
      .getByText(/本机识别|模拟识别/)
      .first()
      .waitFor()
    await page.getByLabel('送货单号').fill('T' + i)
    await wait(Math.random() * 900) // 错开和同步的先后
    await load('附上演示材料')
    await click('提交')
    await page.getByText('机审退回').first().waitFor()
    await wait(Math.random() * 900)
    await load('换成正确的演示材料')
    if (i % 2) await wait(Math.random() * 2500)
    await click('重新提交')
    await wait(3000)
    const { notes } = JSON.parse(readFileSync(join(dir, 'shared.json'), 'utf8'))
    const note = Object.values(notes).find((x) => x.data?.no === 'T' + i)?.data
    const lost = note?.lines.flatMap((l) =>
      l.proofs.filter((p) => !p.no || !p.date).map((p) => l.name + p.kind),
    )
    assert.deepEqual(lost, [], '第 ' + i + ' 轮材料内容丢了')
    assert.equal(note.status, '待人审', '第 ' + i + ' 轮')
  }
  console.log('PASS 三个窗口同时开着，退回重交 ' + rounds + ' 轮，材料没有丢')
} finally {
  await driver?.close()
  kids.forEach((k) => k.kill())
  rmSync(dir, { recursive: true, force: true })
}
