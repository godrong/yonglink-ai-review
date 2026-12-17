import { copyFileSync, cpSync, existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const release = join(root, '.publish', 'yonglink')
const output = join(release, 'dist')
const allowed = new Set(['.git', '.openai', 'dist'])
const manifest = join(release, '.openai', 'hosting.json')
if (
  !existsSync(manifest) ||
  JSON.parse(readFileSync(manifest, 'utf8')).static?.directory !== 'dist'
)
  throw new Error('请先用 Sites 打开对应站点并检查静态发布目录。')
if (readdirSync(release).some((name) => !allowed.has(name)))
  throw new Error('发布目录存在额外文件，请先检查，避免意外发布。')
const build = join(root, 'dist')
const files = readdirSync(build, { recursive: true, withFileTypes: true })
for (const f of files) {
  if (
    f.isSymbolicLink() ||
    (f.isFile() &&
      !(f.parentPath === join(build, 'samples') && /^[\w-]+\.png$/.test(f.name)) &&
      !/^(index\.html|fleet\.svg|symbol\.svg|index-[\w-]+\.(js|css))$/.test(f.name))
  )
    throw new Error('非预期构建文件，请先核对 ' + f.name)
}
cpSync(build, output, { recursive: true })
// Provide explicit HTML entry points on static hosts without SPA fallback.
for (const page of ['inspect', 'portal', 'supplier', 'delivery', 'chase', 'standards', 'archive'])
  copyFileSync(join(build, 'index.html'), join(output, page + '.html'))
console.log('静态页面已准备好，发布前检查 .publish/yonglink/dist 的文件清单。')
