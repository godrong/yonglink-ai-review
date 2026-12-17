import { readFileSync, writeFileSync, readdirSync } from 'node:fs'

const dist = new URL('../dist/', import.meta.url)
const read = (name) => readFileSync(new URL(name, dist), 'utf8')
const icon = (name) => 'data:image/svg+xml;base64,' + Buffer.from(read(name)).toString('base64')
const samples = readdirSync(new URL('samples/', dist))
  .filter((name) => /^[a-z0-9-]+\.png$/i.test(name))
  .map(
    (name) =>
      '<script type="text/plain" id="sample-/samples/' +
      name +
      '">data:image/png;base64,' +
      readFileSync(new URL('samples/' + name, dist)).toString('base64') +
      '</script>',
  )
  .join('')
const html = read('index.html')
  .replace('</body>', () => samples + '</body>')
  .replace('<html lang="zh-CN">', '<html lang="zh-CN" data-standalone>')
  .replace(
    /<script type="module" crossorigin src="\/(assets\/[\w-]+\.js)"><\/script>/,
    (_, file) =>
      '<script type="module">' + read(file).replace(/<\/script/gi, '<\\/script') + '</script>',
  )
  .replace(
    /<link rel="stylesheet" crossorigin href="\/(assets\/[\w-]+\.css)">/,
    (_, file) => '<style>' + read(file) + '</style>',
  )
  .replaceAll('/symbol.svg', icon('symbol.svg'))
  .replaceAll('/fleet.svg', icon('fleet.svg'))
if (
  !html.includes('data-standalone') ||
  !html.includes('<style>') ||
  !html.includes('<script type="module">') ||
  html.includes('/assets/')
)
  throw Error('未能完整内联资源，请核对构建文件')
writeFileSync(new URL('../YongLink-Demo.html', import.meta.url), html)
console.log('已生成离线版 YongLink-Demo.html')
