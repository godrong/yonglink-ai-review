// 通过飞书官方命令行工具 lark-cli 读写飞书，登录信息由它自己保管，这里拿不到
import { execFile } from 'node:child_process'
import { Fail, text } from './common.mjs'

const cli = process.env.LARK_CLI || 'lark-cli'
function call(args, input) {
  return new Promise((resolve, reject) => {
    const child = execFile(cli, args, { maxBuffer: 5e7, timeout: 60000 }, (e, out, err) => {
      let data
      for (const s of [out, err])
        try {
          data ||= JSON.parse(s.slice(s.indexOf('{')))
        } catch {}
      if (!data)
        return reject(
          new Fail(502, e?.code === 'ENOENT' ? '没有安装飞书命令行工具' : '飞书命令行工具没有响应'),
        )
      const bad = data.error
      if (!bad && data.ok !== false) return resolve(data)
      const miss = bad?.missing_scopes
      const fail = new Fail(
        502,
        miss ? '飞书应用还没开通权限：' + miss.join('、') : '飞书返回错误 ' + (bad?.code ?? ''),
        miss && /^https:\/\/open\.feishu\.cn\//.test(bad.console_url) ? bad.console_url : undefined,
      )
      fail.code = bad?.code
      reject(fail)
    })
    child.stdin.on('error', () => {})
    child.stdin.end(input)
  })
}
export const ready = () =>
  call(['auth', 'status']).then(
    (s) => !!s.identities?.bot?.available,
    () => false,
  )
export const api = async (method, path, body) => {
  const out = await call(
    ['api', method, '/open-apis' + path, '--as', 'bot', ...(body ? ['--data', '-'] : [])],
    body && JSON.stringify(body),
  )
  if (out.code) {
    const e = new Fail(502, '飞书返回错误 ' + out.code)
    e.code = out.code
    throw e
  }
  return out
}
// 正文里的特殊符号会被当成格式，先转义
const escape = (s) => s.replace(/[\\`*_[\]$~<]/g, '\\$&')
export async function writeDoc({ title, blocks }) {
  if (!text(title) || !Array.isArray(blocks) || blocks.length > 500)
    throw new Fail(400, '文档内容不对')
  const md = blocks
    .map((b) => {
      if (Array.isArray(b.table)) {
        const rows = b.table.map(
          (r) =>
            '| ' +
            r
              .map(
                (c) =>
                  escape(text(c, 500))
                    .replace(/\|/g, '\\|')
                    .replace(/\s*\n\s*/g, '；') || ' ',
              )
              .join(' | ') +
            ' |',
        )
        return [rows[0], '|' + b.table[0].map(() => ' --- |').join(''), ...rows.slice(1)].join('\n')
      }
      return (b.head ? '## ' : '') + escape(text(b.text, 2000)).replace(/^([#+>-])/gm, '\\$1')
    })
    .join('\n\n')
  const out = await call(
    [
      'docs',
      '+create',
      '--as',
      'bot',
      '--doc-format',
      'markdown',
      '--title',
      text(title, 100),
      '--content',
      '-',
    ],
    md,
  )
  return {
    url: out.data?.document?.url || '',
    opened: out.data?.permission_grant?.status === 'granted',
  }
}
export async function readDoc(link) {
  const s = text(link, 300)
  if (!/^https:\/\/[\w.-]+\.feishu\.cn\/(docx|wiki)\/\w+/.test(s))
    throw new Fail(400, '请贴飞书文档的网址')
  const out = await call(['docs', '+fetch', '--as', 'bot', '--doc', s, '--doc-format', 'markdown'])
  const body = out.data?.document?.content ?? out.data?.content ?? out.data?.markdown ?? ''
  return {
    name: text(
      out.data?.document?.title || out.data?.title || body.match(/^#\s+(.+)$/m)?.[1] || '飞书文档',
      80,
    ),
    body: body.replace(/\\([\\`*_[\]$~<|#+>-])/g, '$1'),
  }
}
export async function makeTable(names) {
  const { data } = await api('POST', '/bitable/v1/apps', {
    name: '送货单审核（演示数据）',
    time_zone: 'Asia/Shanghai',
  })
  const { app_token: app, url } = data.app
  const made = await api('POST', '/bitable/v1/apps/' + app + '/tables', {
    table: { name: '送货单', fields: names.map((field_name) => ({ field_name, type: 1 })) },
  })
  return { app, table: made.data.table_id, url }
}
