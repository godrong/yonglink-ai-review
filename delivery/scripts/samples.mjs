// 重新生成 public/samples 里的演示样本图
import { mkdirSync } from 'node:fs'
import { papers, slips } from '../src/data/samples.ts'
import { browser } from './screens.mjs'

const names = {
  S002: '示例粮油供应商',
  S003: '示例水产供应商',
  S004: '示例鲜肉供应商',
  S005: '示例蔬菜供应商',
}
const style = `<style>*{box-sizing:border-box}body{margin:0;width:900px;padding:56px 60px;background:#fdfcf7;color:#222;font:26px/1.7 "Songti SC",SimSun,serif}
h1{font-size:42px;text-align:center;letter-spacing:8px;margin:0 0 26px}table{width:100%;border-collapse:collapse;margin:22px 0}td,th{border:2px solid #555;padding:10px 12px;text-align:center}
.f{display:flex;justify-content:space-between}i{font:30px "Kaiti SC",KaiTi,cursive;color:#1b3f8f}.tag{display:inline-block;border:4px solid #c33;color:#c33;padding:4px 18px;transform:rotate(-4deg);font-weight:bold;margin-top:14px}small{color:#777;margin-left:18px}</style>`
const foot = '<div class="tag">演示样本</div><small>内容全部虚构，没有证明效力</small>'
// 材料上的章，写明是演示专用
const seal =
  '<div class="seal"><b>★</b>演示专用章</div><style>.tag{color:#555;border-color:#555}.seal{position:absolute;right:70px;bottom:30px;width:150px;height:150px;border:6px solid #c8322b;border-radius:50%;color:#c8322b;text-align:center;font:bold 21px/1.5 "Songti SC",serif;transform:rotate(-8deg)}.seal b{display:block;font-size:58px;line-height:88px}body{position:relative;padding-bottom:110px}</style>'
const slip = (
  s,
) => `${style}<h1>送货单</h1><div class="f"><span>供货单位：${names[s.sid]}</span><span>单号：No.${s.no}</span></div>
<div>送货日期：<i>${s.date.replace(/(\d+)-(\d+)-(\d+)/, '$1年$2月$3日')}</i></div><table><tr><th>品名</th><th>规格</th><th>数量</th><th>单位</th><th>生产日期</th></tr>
${s.lines.map((l) => `<tr><td>${l.name}</td><td>${l.spec}</td><td><i>${l.qty}</i></td><td>${l.unit}</td><td><i>${l.made || '—'}</i></td></tr>`).join('')}</table>${foot}`
const row = (k, v, hand) => `<tr><td width="34%">${k}</td><td>${hand ? `<i>${v}</i>` : v}</td></tr>`
const titles = {
  出厂检验报告: '产品出厂检验报告',
  第三方检测报告: '检 测 报 告',
  承诺达标合格证: '承诺达标合格证',
  动物检疫证明: '动 物 检 疫 证 明',
  肉品品质检验合格证: '肉品品质检验合格证',
}
const tested = (results) =>
  results
    ? `<table style="margin-top:10px"><tr><th>检测项目</th><th>实测值</th><th>单位</th><th>判定</th></tr>${results
        .map((r) => `<tr><td>${r.item}</td><td>${r.value}</td><td>${r.unit}</td><td>合格</td></tr>`)
        .join('')}</table>`
    : ''
const paper = (p) => {
  const rows = {
    出厂检验报告: () => [
      row('样品名称', p.name),
      row('生产单位', p.maker || names[p.sid]),
      row('生产日期', p.date),
      ...(p.results ? [] : [row('检验项目', p.items)]),
      row('检验结论', '示例项目 ' + (p.seen?.verdict || '合格')),
      row('签发日期', p.issued),
    ],
    第三方检测报告: () => [
      row('检测机构', '示例第三方检测中心'),
      row('委托单位', p.maker || names[p.sid]),
      row('样品名称', p.name),
      ...(p.results ? [] : [row('检测项目', p.items), row('检测结论', '所检项目 合格')]),
      row('签发日期', p.issued),
    ],
    承诺达标合格证: () => [
      row('产品名称', p.name, 1),
      row('生产者', p.maker || names[p.sid]),
      row('承诺依据', '自我检测'),
      row('开具日期', p.date, 1),
    ],
    动物检疫证明: () => [
      row('生产单位名称', p.maker || names[p.sid]),
      row('产品名称', p.name),
      row('数量及单位', '示例数量'),
      row('签发日期', p.date, 1),
    ],
    肉品品质检验合格证: () => [
      row('产品名称', p.name),
      row('数量及单位', '示例数量'),
      row('生产日期', p.date),
      row('生产单位名称', p.maker || names[p.sid]),
    ],
  }[p.kind]()
  const look =
    (p.seen && !p.seen.clear ? '<style>body{filter:blur(3.2px)}</style>' : '') +
    (p.seen && !p.seen.stamp ? '<style>.seal{display:none}</style>' : '')
  return `${style}${look}<h1>${titles[p.kind]}</h1><div style="text-align:right">编号：${p.no}</div><table>${rows.join('')}</table>${tested(p.results)}${foot}${seal}`
}
mkdirSync('public/samples', { recursive: true })
const driver = await browser()
const page = await driver.newPage({ viewport: { width: 900, height: 600 } })
for (const [id, html] of [
  ...Object.entries(slips).map(([id, s]) => [id, slip(s)]),
  ...Object.entries(papers).map(([id, p]) => [id, paper(p)]),
]) {
  await page.setContent(html)
  await page.locator('body').screenshot({ path: 'public/samples/' + id + '.png' })
}
await driver.close()
console.log('已生成', Object.keys(slips).length + Object.keys(papers).length, '张')
