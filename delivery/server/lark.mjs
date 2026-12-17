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
        bad?.type === 'authentication' || bad?.subtype === 'user_not_logged_in'
          ? '飞书个人账号未登录或已过期，请重新登录后读取'
          : miss
            ? '飞书应用还没开通权限：' + miss.join('、')
            : '飞书返回错误 ' + (bad?.code ?? ''),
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
const profile = process.env.FEISHU_IMPORT_PROFILE
const userArgs = profile ? ['--profile', profile] : []
export async function readAsUser(method, path) {
  if (method !== 'GET' || !path.startsWith('/bitable/v1/apps/'))
    throw new Fail(400, '仅允许读取多维表格')
  return request(method, path, undefined, 'user')
}
export const api = (method, path, body) => request(method, path, body, 'bot')
async function request(method, path, body, identity) {
  // CLI 忽略路径内的查询串，分页游标和视图必须用 --params 传入。
  const [route, query] = path.split('?')
  const params = query
    ? ['--params', JSON.stringify(Object.fromEntries(new URLSearchParams(query)))]
    : []
  const out = await call(
    [
      ...(identity === 'user' ? userArgs : []),
      'api',
      method,
      '/open-apis' + route,
      '--as',
      identity,
      ...params,
      ...(body ? ['--data', '-'] : []),
    ],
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

// 验收只用指定的个人配置，不向原审核台账借用写入权限。
export async function canReport() {
  if (!profile) return false
  const auth = await call([...userArgs, 'auth', 'status'])
  const user = auth.identities?.user
  return !!user?.available && String(user.scope).split(/\s+/).includes('base:record:create')
}
export async function addAcceptance(app, table, records) {
  const { data } = await call([
    ...userArgs,
    'base',
    '+record-batch-create',
    '--as',
    'user',
    '--base-token',
    app,
    '--table-id',
    table,
    '--json',
    JSON.stringify({ create_records: records }),
  ])
  const ids = data?.record_id_list ?? data?.record_ids ?? data?.records?.map((r) => r.record_id)
  if (!Array.isArray(ids) || ids.length !== records.length || ids.some((id) => !id))
    throw new Fail(502, '没有取得完整回执，请到飞书核对')
}
