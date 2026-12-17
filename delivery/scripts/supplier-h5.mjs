import { build } from 'vite'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
// 单独生成离线评审稿，避免覆盖日常 build 的产物。
const page = 'supplier-h5.html'
const built = await build({
  configFile: false,
  publicDir: false,
  build: {
    write: false,
    rollupOptions: { input: page, output: { inlineDynamicImports: true } },
    modulePreload: false,
  },
})
const find = (ext) => built.output.find((v) => v.fileName.endsWith(ext))
const logo = await readFile('public/symbol.svg', 'base64')
const html = find('.html')
  .source.replace(/<script [^>]*src="[^"]+\.js"[^>]*><\/script>/, '')
  .replace(/<link [^>]*href="[^"]+\.css"[^>]*>/, '')
  .replaceAll('/symbol.svg', 'data:image/svg+xml;base64,' + logo)
  .replace(
    '<head>',
    () =>
      `<head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; form-action 'none'"><style>${find('.css').source}</style>`,
  )
  .replace(
    '</body>',
    () => '<script>' + find('.js').code.replaceAll('</script', '<\\/script') + '</script></body>',
  )
const path = resolve(process.argv[2] || 'dist/supplier-h5.html')
await mkdir(dirname(path), { recursive: true })
await writeFile(path, html)
console.log(path)
