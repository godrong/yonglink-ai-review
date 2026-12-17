import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const root = fileURLToPath(new URL('../', import.meta.url))
const dir = join(root, 'docs', 'changes')
const title = process.argv.slice(2).join(' ').replace(/\s+/g, ' ').trim()
const slug = Array.from(title.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, ''))
  .slice(0, 48)
  .join('')
if (!slug) {
  console.error('请提供简短主题，例如 node scripts/change.mjs "优化订单校验"')
  process.exit(1)
}
const time = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Shanghai',
  dateStyle: 'short',
  timeStyle: 'medium',
}).format(new Date())
const date = time.slice(0, 10)
const stamp = time.slice(11).replaceAll(':', '')
function git(...args) {
  try {
    return (
      execFileSync('git', args, {
        cwd: root,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim() || '待填写'
    )
  } catch {
    return '待填写'
  }
}
const fields = {
  title,
  date,
  time,
  base: git('rev-parse', '--short', 'HEAD'),
  branch: git('branch', '--show-current'),
}
const content = readFileSync(join(dir, 'TEMPLATE.md'), 'utf8').replace(
  /\{\{(\w+)\}\}/g,
  (_, name) => fields[name],
)
for (let i = 1; ; i++) {
  const file = join(dir, date + '-' + stamp + '-' + slug + (i === 1 ? '' : '-' + i) + '.md')
  try {
    writeFileSync(file, content, { flag: 'wx' })
    console.log('已创建 ' + file + '，请先填写计划再动手修改。')
    break
  } catch (error) {
    if (error.code !== 'EEXIST') throw error
  }
}
