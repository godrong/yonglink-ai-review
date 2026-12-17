import './assistant.css'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { policyFor, needsFor, titleOf } from '../data/admission'
import { freshKinds } from '../data/fresh'
import {
  Building2,
  KeyRound,
  ArrowRight,
  Files,
  PackageCheck,
  SquarePen,
  ChevronRight,
  ChevronLeft,
  BadgeCheck,
  Truck,
  FileCheck2,
  ClipboardList,
  Camera,
  Paperclip,
  ArrowUp,
  Plus,
  X,
  LogOut,
  History,
  Check,
  CheckCheck,
  CircleCheck,
  FileText,
  RotateCcw,
  Clock3,
  ShieldCheck,
  PackageOpen,
  CircleAlert,
  RefreshCw,
  FilePlus2,
  FolderOpen,
  FileSearch,
  CheckCircle2,
  ChevronDown,
  MessageCircleMore,
  ArrowLeft,
  CornerDownLeft,
  Sparkles,
  Image,
  ScanLine,
  UploadCloud,
  CircleHelp,
  MoreHorizontal,
  Ellipsis,
  Layers3,
  ListChecks,
  PencilLine,
  ArrowUpRight,
  Eye,
} from 'lucide-react'
const icons = {
  Building2,
  KeyRound,
  ArrowRight,
  Files,
  PackageCheck,
  SquarePen,
  ChevronRight,
  ChevronLeft,
  BadgeCheck,
  Truck,
  FileCheck2,
  ClipboardList,
  Camera,
  Paperclip,
  ArrowUp,
  Plus,
  X,
  LogOut,
  History,
  Check,
  CheckCheck,
  CircleCheck,
  FileText,
  RotateCcw,
  Clock3,
  ShieldCheck,
  PackageOpen,
  CircleAlert,
  RefreshCw,
  FilePlus2,
  FolderOpen,
  FileSearch,
  CheckCircle2,
  ChevronDown,
  MessageCircleMore,
  ArrowLeft,
  CornerDownLeft,
  Sparkles,
  Image,
  ScanLine,
  UploadCloud,
  CircleHelp,
  MoreHorizontal,
  Ellipsis,
  Layers3,
  ListChecks,
  PencilLine,
  ArrowUpRight,
  Eye,
}
const I = Object.fromEntries(
  Object.entries(icons).map(([name, c]) => [
    name,
    renderToStaticMarkup(createElement(c, { size: 20, strokeWidth: 1.8 })),
  ]),
)
// 仅使用虚构示例。每个账号的草稿在本页内存中独立保存。
const orders = {
  S001: {
    company: '示例鲜肉供应商',
    cat: '鲜肉',
    no: 'SH-1217-001',
    products: ['鲜猪前腿肉', '鲜猪后腿肉', '鲜猪里脊', '鲜猪小排', '鲜五花肉', '鲜猪大排'],
  },
  S002: {
    company: '示例原料供应商',
    cat: '原料',
    no: 'SH-1217-002',
    products: [
      '生抽',
      '老抽',
      '香醋',
      '白糖',
      '食盐',
      '玉米淀粉',
      '菜籽油',
      '胡椒粉',
      '番茄酱',
      '蒜蓉酱',
      '芝麻油',
      '豆瓣酱',
      '辣椒粉',
      '鸡精',
      '蚝油',
      '料酒',
      '黄豆酱',
      '蒸鱼豉油',
      '黑胡椒酱',
      '火锅底料',
      '味精',
      '面粉',
      '糯米粉',
    ],
  },
  S004: {
    company: '示例冻品供应商',
    cat: '冻品',
    no: 'SH-1217-004',
    products: [
      '冷冻巴沙鱼片',
      '冷冻青虾仁',
      '冷冻鱼排',
      '冷冻鱼段',
      '原味方腿',
      '低盐方腿',
      '冷冻鸡翅中',
    ],
  },
}

const $ = (s) => document.querySelector(s),
  app = $('#app'),
  overlay = $('#overlay')
const esc = (s) =>
  String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
const face =
  '<div class="face"><svg viewBox="0 0 42 42" fill="none"><path d="M7 16c0-5 5-8 13-8s14 4 14 12c0 8-6 12-14 12l-6-1-5 4 1-7Q6 24 7 16Z" fill="white"/><rect x="14" y="16" rx="2" width="3.5" height="7" fill="#07876e"/><rect x="23" y="16" rx="2" width="3.5" height="7" fill="#07876e"/><path d="m33 1 1.8 5.2L40 8l-5.2 1.8L33 15l-2-5.2L26 8l5-1.8Z" fill="#ffe18e"/></svg></div>'
const button = (action, label, cls = 'secondary', ico = '') =>
  '<button type="button" class="' +
  cls +
  '" data-go="' +
  esc(action) +
  '">' +
  (I[ico] || '') +
  label +
  '</button>'
const icon = (a, i, t) =>
  '<button class="icon" type="button" data-go="' +
  a +
  '" aria-label="' +
  t +
  '">' +
  I[i] +
  '</button>'
const tag = (s, c = '') => '<span class="tag ' + c + '">' + s + '</span>'
const chip = (a, s, i) => button(a, s, 'chip', i)
const opt = (a, t, s, i, c = '') =>
  button(
    a,
    '<span class="box ' +
      c +
      '">' +
      I[i] +
      '</span><span><b>' +
      t +
      '</b><small>' +
      s +
      '</small></span>' +
      I.ChevronRight,
    'option',
  )
const row = (a, t, s = '', r = '', i = 'FileText', c = '') =>
  button(
    a,
    '<span class="box ' +
      c +
      '">' +
      I[i] +
      '</span><span><b>' +
      t +
      '</b>' +
      (s ? '<small>' + s + '</small>' : '') +
      '</span>' +
      (r || ''),
    'paper',
  )
const text = (s) => '<div class="msg user">' + esc(s) + '</div>',
  bot = (s) => '<div class="answer">' + face + '<div class="msg">' + s + '</div></div>',
  card = (s) => '<section class="card">' + s + '</section>'
const pair = (a, b) =>
  '<div class="between summary"><span class="lite">' + a + '</span><b>' + b + '</b></div>'
const tagLine = (t, sub, status = '') =>
  '<div class="between part"><div><h3>' +
  t +
  '</h3><small>' +
  sub +
  '</small></div>' +
  status +
  '</div>'
const info = (s, warn = false) => '<div class="info ' + (warn ? 'hint' : '') + '">' + s + '</div>'
const progress = (n, m) => '<div class="track"><i style="width:' + (100 * n) / m + '%"></i></div>'
const accounts = [
  ['S004', '冻品补交'],
  ['S003', '首次体验'],
  ['S002', '资质退回'],
  ['S001', '同批鲜肉'],
]
let sid = 'S004',
  view = 0,
  state,
  details = '',
  slot = -1
const scenarios = {}
const proofNames = freshKinds
function seed(id) {
  const s = orders[id] || {
    cat: '',
    company: id === 'S003' ? '示例水产供应商' : '示例蔬菜供应商',
    products: [],
  }
  const o = {
    ...s,
    products: [...s.products],
    attachments: {},
    kind: s.cat || '',
    profile: {},
    profileStatus: '',
    status: '',
    task: s.no ? 3 : 0,
    log: { 2: [], 3: [] },
    round: 0,
  }
  if (s.no) {
    o.profile = { 0: '已审核', 1: '已审核' }
    if (s.cat !== '鲜肉') o.profile[2] = '已审核'
    o.profileStatus = 'valid'
    if (id === 'S004') {
      o.attachments = { 4: '原味 · 品名待核实', 5: '低盐 · 批次待核实' }
    }
    if (id === 'S002') {
      o.task = 2
      o.profileStatus = 'return'
      delete o.profile[2]
    }
    if (id === 'S001') o.attachments = { 0: '检疫证明 · 示例件' }
  }
  return o
}
const load = (id) => {
  sid = id
  state = scenarios[id] ??= seed(id)
  details = ''

  slot = -1
}
const same = () =>
  (state.cat === state.kind ? state.profileStatus : state.records?.[state.cat]?.[1]) === 'valid'
function fields() {
  const rule = policyFor(state.kind, {})
  return needsFor(rule).map((key) => titleOf(key, rule))
}
const expected = () => (state.cat === '鲜肉' ? freshPapers() : state.products)
const files = () => (view === 2 ? state.profile : state.attachments)
const items = () => (view === 2 ? fields() : expected())
const missing = () =>
  items()
    .map((t, i) => (files()[i] ? '' : t))
    .filter(Boolean)
const flagged = () =>
  Object.keys(state.attachments).filter((i) => state.attachments[i].includes('待核实'))
const issue = () => flagged().length
const num = () => expected().filter((t, i) => state.attachments[i]).length
const profNum = () => fields().filter((t, i) => state.profile[i]).length
const close = () => {
  app.inert = false
  overlay.innerHTML = ''
}
function sheet(title, html) {
  app.inert = true
  overlay.innerHTML =
    '<div class="sheetMask"><div class="sheet" role="dialog" aria-modal="true" aria-label="' +
    esc(title) +
    '"><div class="between"><h2>' +
    title +
    '</h2>' +
    icon('close', 'X', '关闭') +
    '</div>' +
    html +
    '</div></div>'
}
function login() {
  return (
    '<div class="login scroll"><div class="intro"><div class="brand">' +
    $('#brand').innerHTML +
    '供应商服务平台</div><div><h2>供应商工作台</h2><p>提交资质材料和送货单，跟进审核进度。</p></div><div class="services"><span>' +
    I.Files +
    '体系与证照</span><span>' +
    I.PackageCheck +
    '送货单提交</span></div></div><form class="auth" id="login"><div class="between"><h1>供应商登录</h1>' +
    tag('模拟登录') +
    '</div><label>供应商账号<span class="field">' +
    I.Building2 +
    '<input name="sid" id="sid" value="' +
    sid +
    '" placeholder="请输入供应商编号" autocomplete="off" maxlength="12"></span></label><label>验证码<span class="field">' +
    I.KeyRound +
    '<input id="code" name="code" value="123456" inputmode="numeric" maxlength="6" autocomplete="off"></span></label><button class="primary">登录</button><div><div role="alert" id="error" class="error"></div><small>选择演示账号</small><div class="accounts">' +
    accounts
      .map(([id, name]) =>
        button(
          'id:' + id,
          name + '<small>' + id + '</small>',
          'choice' + (sid === id ? ' chosen' : ''),
        ),
      )
      .join('') +
    '</div></div></form></div>'
  )
}
load(sid)
function guide() {
  $('#guide').innerHTML = [
    ['MessageCircleMore', '首次办理', '按供货类别获取材料清单'],
    ['ListChecks', '我的待办', '查看进度，继续补交原单'],
    ['Camera', '拍照上传', '核对材料和商品后再提交'],
  ]
    .map(
      ([icon, title, detail], i) =>
        '<div class="step ' +
        (i === (captureOpen() ? 2 : !view ? -1 : state.task ? 1 : 0) ? 'here' : '') +
        '"><span class="box">' +
        I[icon] +
        '</span><div><b>' +
        title +
        '</b><small>' +
        detail +
        '</small></div></div>',
    )
    .join('')
  $('#note').innerHTML =
    I.ShieldCheck +
    '<span>仅供试用。登录、拍照和品控使用示例数据。<br>刷新会重置进度，请勿输入真实资料。</span>'
}
function orderStatus() {
  if (state.checkDate) return '待核日期'
  if (state.needsRange) return '待确认批次'
  return state.status || (num() < expected().length ? '待补资料' : '待确认')
}
function home() {
  const a = !state.no || (state.task === 2 && state.kind && state.profileStatus !== 'valid')
  const n = a ? profNum() : num(),
    m = a ? fields().length : expected().length
  const status = a
    ? { sent: '待品控审核', valid: '已通过', return: '需补交' }[state.profileStatus] || '草稿'
    : orderStatus()
  const action = a
    ? '查看资质'
    : state.needsRange || state.checkDate
      ? '核对商品'
      : n < m
        ? '继续补交'
        : '查看工单'
  const missingNow =
    n < m && (a ? state.profileStatus !== 'sent' : !state.checkDate && !state.needsRange)
  const target = missingNow ? 'resume' : a ? 'profile' : 'continue',
    title = a ? state.kind + ' · 企业资质' : state.cat + ' · ' + state.no
  const resume = state.task && (a ? state.kind : state.no)
  const company = '<div class="company">' + I.Building2 + state.company + '</div>'
  const question = '今天想上传或更新企业资质，<br>还是提交送货单资料？'
  const smallIntro = company + '<div class="lead">' + face + '<h2>' + question + '</h2></div>'
  const summary =
    state.checkDate && !a
      ? '请核对第 2 行手写日期'
      : state.needsRange && !a
        ? '请先确认每项鲜肉的包装和批次'
        : '已附 ' + n + ' 份' + (m > n ? '，还差 ' + (m - n) + ' 份' : '，材料已齐')
  if (state.task && (state.kind || state.no)) {
    const tiles =
      '<div class="tiles">' +
      button(
        'credentials',
        I.BadgeCheck +
          '<b>维护资质</b><small>' +
          ({ valid: '已通过', return: '待补交', sent: '待品控审核' }[state.profileStatus] ||
            '上传企业材料') +
          '</small>',
        'tile',
      ) +
      button('delivery', I.Truck + '<b>送货单资料</b><small>传新单或补报告</small>', 'tile') +
      '</div>'
    const focus = resume
      ? '<div class="between"><h3>上次办理</h3>' +
        button('history', '全部记录', 'mini flex micro') +
        '</div><div class="focus">' +
        '<div class="between"><div><h3>' +
        title +
        '</h3><small>' +
        status +
        '</small></div><div class="ring" style="--percent:' +
        Math.round((n / m) * 100) +
        '%"><b>' +
        n +
        ' / ' +
        m +
        '</b></div></div>' +
        '<div class="between focusSummary"><p>' +
        summary +
        '</p>' +
        (missingNow ? button(a ? 'profile' : 'continue', '查看清单', 'mini') : '') +
        '</div>' +
        (!a && issue()
          ? button('showIssues', I.CircleAlert + issue() + ' 份报告需核实品名', 'warn flex micro')
          : '') +
        button(target, missingNow ? '继续补交' : action, 'primary', missingNow ? 'Camera' : '') +
        '</div>'
      : bot('选好供货类别，我就能帮你列出首次要交的材料。') +
        button('profile', '选择供货类别', 'primary')
    return '<div class="alternate">' + smallIntro + tiles + focus + '</div>'
  }
  return (
    company +
    '<div class="hello flex">' +
    face +
    '供应商助手</div><h2 class="hero">' +
    question +
    '</h2>' +
    opt('profile', '上传或维护资质', '首次提交、到期换证、补交材料', 'BadgeCheck') +
    opt('delivery', '提交送货单资料', '拍送货单，按商品和批次补报告', 'Truck', 'blue') +
    '<div class="hold">也可以在下方输入“我要上传资质”</div>'
  )
}
function dock() {
  const actions =
    view === 1
      ? [
          ['ask', '还差什么？', 'CircleHelp'],
          ['history', '查进度', 'History'],
          ['photo', '拍照上传', 'Camera'],
        ]
      : [
          ['ask', '还差什么？', 'CircleHelp'],
          ['history', '查进度', 'History'],
          ['home', '换个任务', 'RefreshCw'],
        ]
  return (
    '<footer class="dock"><div class="chips">' +
    actions.map((x) => chip(...x)).join('') +
    '</div><form class="compose" id="compose">' +
    '<button type="button" class="icon plus" data-go="plus" aria-label="添加材料">' +
    I.Plus +
    '</button>' +
    '<input aria-label="输入消息" name="message" maxlength="200" autocomplete="off" placeholder="说说你想办的事…">' +
    icon('photo', 'Camera', '拍照') +
    '<button class="send icon" aria-label="发送" disabled>' +
    I.ArrowUp +
    '</button></form><div class="helper">模拟体验 · 仅用示例材料 · 刷新会重置进度</div></footer>'
  )
}
function listRows(arr, store, indexes) {
  return indexes
    .map((i) => {
      const val = store[i],
        bad = val?.includes('待核实')
      return row(
        'item:' + i,
        esc(arr[i]),
        val
          ? esc(val)
          : view === 3 && state.cat !== '鲜肉'
            ? '出厂检验报告'
            : view === 2
              ? '请提供清晰完整的原件'
              : '按本单确认的分组上传',
        val
          ? tag(bad ? '核实' : val === '已审核' ? '有效' : '已附', bad ? 'amber' : '')
          : '<strong>上传</strong>',
        val && !bad ? 'FileCheck2' : 'FilePlus2',
        val && !bad ? '' : 'subtle',
      )
    })
    .join('')
}
function profile() {
  if (!state.kind)
    return bot('先选你供应的商品类别，我会列出这次需要的材料。') + card(categoryBtns())
  const arr = fields(),
    n = profNum(),
    valid = state.profileStatus === 'valid',
    review = state.profileStatus === 'sent',
    returned = state.profileStatus === 'return'
  let head = valid
    ? '这组资质已通过。范围内的商品再次送货时可以直接复用。'
    : review
      ? '资质已送品控审核。你可以先去准备送货单。'
      : returned
        ? '之前交的资料已保留。品控退回了<b>' + (arr.length - n) + ' 项</b>，只补缺少的材料就好。'
        : n === arr.length
          ? '材料已备齐，请核对后确认提交。'
          : '按' +
            state.kind +
            '类的演示规则，还需补 <b>' +
            (arr.length - n) +
            ' 份</b>材料。点对应的项目就能上传。'
  return (
    bot(head) +
    card(
      '<div class="between"><h3>' +
        state.kind +
        ' · 企业资质</h3>' +
        (review ? tag('待审核') : button('category', '更换类别', 'mini')) +
        '</div><div class="tiny">已交 ' +
        n +
        ' / ' +
        arr.length +
        ' 份 · 企业演示规则</div>' +
        progress(n, arr.length) +
        (returned
          ? info('退回意见　请补交本次供货范围内的' + missing().join('、') + '。', true)
          : '') +
        listRows(
          arr,
          state.profile,
          arr.map((_, i) => i),
        ) +
        (valid
          ? button('delivery', '去提交送货单资料', 'primary')
          : review
            ? button('simulate', '演示品控处理', 'secondary')
            : button(
                n === arr.length ? 'review' : 'remaining',
                n === arr.length ? '核对并提交' : '用示例件补齐 ' + (arr.length - n) + ' 项',
                'primary',
              )),
    )
  )
}
function categoryBtns() {
  return (
    '<div class="choices flex" style="flex-wrap:wrap">' +
    ['鲜肉', '原料', '冻品', '水产', '蔬菜', '水果', '粮油调料']
      .map((c) => chip('cat:' + c, c))
      .join('') +
    '</div>'
  )
}
function verifyDate() {
  const index = 1
  const lines = state.products
    .slice(0, 3)
    .map(
      (name, i) =>
        '<div><span>' +
        (i + 1) +
        '　' +
        esc(name) +
        '</span><span>' +
        [10, 15, 20][i] +
        ' 箱</span><span>' +
        (i === index ? '<em>11.1?</em>' : '11.0' + (i + 2)) +
        '</span></div>',
    )
    .join('')
  return (
    bot(
      '已读到 <b>' +
        state.products.length +
        ' 项商品</b>。第 2 行的手写日期看不清，请对照原单确认。',
    ) +
    card(
      tagLine('核对送货单', state.no, tag('1 处待核对', 'amber')) +
        '<div class="slip"><div class="fragment"><b>送 货 单　·　示 例</b><div><span>序号　品名</span><span>数量</span><span>备注</span></div>' +
        lines +
        '</div></div>' +
        '<div class="between"><h3>' +
        esc(state.products[index]) +
        '</h3>' +
        tag('第 2 行') +
        '</div>' +
        '<div class="info hint">备注没有写明日期用途。确认是生产日期后再填写。</div>' +
        button('editDate', '填写生产日期', 'primary', 'PencilLine') +
        button('manualDate', '暂不确定，交品控核实', 'secondary'),
    ) +
    '<div class="hold">示例截取前 3 行，未调用识别服务。</div>'
  )
}
function freshPicker() {
  const modes = ['同批鲜肉', '另批鲜肉', '预包装鲜肉', '冻肉']
  const lines = state.products
    .map(
      (x, i) =>
        '<label class="pickline">' +
        esc(x) +
        '<select aria-label="' +
        esc(x) +
        '" data-line="' +
        i +
        '">' +
        modes
          .map(
            (m, j) =>
              '<option value="' +
              j +
              '" ' +
              (state.types[i] === j ? 'selected' : '') +
              '>' +
              m +
              '</option>',
          )
          .join('') +
        '</select></label>',
    )
    .join('')
  return (
    bot('请核对这 <b>6 项鲜肉</b>。只有同批、非预包装且证明覆盖的商品才能共用两证。') +
    card(
      tagLine('确认批次与包装', state.no, tag('示例单')) +
        lines +
        info('冻肉单独交出厂检验报告。预包装和不同批次分别交材料。') +
        button(
          'shared',
          state.types.some(Boolean) ? '确认分组，查看所需材料' : '确认同批，共用两证',
          'primary',
        ),
    )
  )
}
function freshPapers() {
  if (!state.types?.some(Boolean)) return proofNames
  const rows = []
  const size = state.types.filter((x) => !x).length
  if (size) rows.push(...proofNames.map((x) => '同批 ' + size + ' 项 · ' + x))
  state.types.forEach((type, i) => {
    if (type === 3) rows.push(state.products[i] + '（冻肉） · 出厂检验报告')
    if (type === 2 || type === 1)
      rows.push(
        ...proofNames.map(
          (x) => state.products[i] + (type === 2 ? '（预包装）' : '（另批）') + ' · ' + x,
        ),
      )
  })
  return rows
}

function delivery() {
  if (details === 'pick' || !state.no)
    return (
      bot(
        state.no
          ? '要给原单补材料，还是上传新的送货单？'
          : '请先上传送货单。多页可以一起选，我会把同一单号的商品放在一起。',
      ) +
      card(
        (state.no
          ? row(
              'continue',
              state.no,
              state.cat + ' · ' + state.products.length + ' 项商品',
              tag(orderStatus()),
              'ClipboardList',
            )
          : '') +
          button('new', '上传新送货单', 'primary', 'UploadCloud') +
          button('tryNew', '体验新单示例', 'link'),
      )
    )
  const arr = expected(),
    n = num(),
    left = arr.length - n,
    fresh = state.cat === '鲜肉',
    done = state.status === '待品控审核'
  if (state.needsRange) return freshPicker()
  if (state.checkDate) return verifyDate()
  const split = fresh && state.types?.some(Boolean)
  const callout = done
    ? '已提交，正在等品控核对。提交记录里可以看到最新进度。'
    : split
      ? '按你确认的分组，共需 ' + arr.length + ' 份材料，已附 ' + n + ' 份。'
      : fresh
        ? '同批的 <b>6 项鲜肉</b>共用两证。' +
          (left === 1
            ? '已有一份，只差<b>' + missing()[0] + '</b>。'
            : left
              ? '两证各交一次即可。'
              : '两份都已附上。')
        : left
          ? '这张单共 ' +
            state.products.length +
            ' 项，已附 ' +
            n +
            ' 份，还差 <b>' +
            left +
            ' 份出厂检验报告</b>。' +
            (issue() ? '有 ' + issue() + ' 份还需要核实。' : '')
          : '报告已附齐，提交前请核对商品和批次。'
  const indices = arr
    .map((_, i) => i)
    .sort((a, b) => Number(!!state.attachments[a]) - Number(!!state.attachments[b]))
  const shown = indices.slice(0, fresh && !split ? 2 : 3)
  return (
    bot(callout) +
    card(
      tagLine(
        state.cat + ' · ' + state.products.length + ' 项商品',
        state.no,
        tag(done ? '待审核' : left ? '待补 ' + left + ' 份' : '待确认', left ? 'amber' : ''),
      ) +
        (state.date
          ? info('第 2 行 · ' + state.products[1] + ' · ' + state.date, state.date === '待品控核实')
          : '') +
        (same() && !state.types?.includes(3)
          ? '<div class="inline">' + I.CircleCheck + '已复用有效企业资质</div>'
          : button('profile', '企业资质需核对，去查看', 'link')) +
        (split
          ? info('分组已确认。预包装、冻肉和不同批次单独交件。')
          : fresh
            ? info('示例已确认同批、非预包装。冻肉单独交报告。')
            : progress(n, arr.length)) +
        listRows(arr, state.attachments, shown) +
        (fresh && !split
          ? button('products', '查看两证覆盖的 6 项商品', 'link')
          : button('all', '查看全部 ' + arr.length + ' 项材料', 'link')) +
        (issue()
          ? button('conflict', '有 ' + issue() + ' 份报告需核实', 'secondary', 'CircleAlert')
          : '') +
        (done
          ? button('history', '查看处理进度', 'secondary')
          : button(
              left ? 'next' : 'review',
              left ? '补交' + (fresh ? '缺少的证明' : '下一份报告') : '核对并提交',
              'primary',
            ) +
            (left && n
              ? state.status === '待补资料'
                ? info('现有材料已提交，补交或更换后可再次提交。')
                : button('review', '先提交现有资料', 'link')
              : '')),
    ) +
    '<div class="hold">' +
    (fresh ? '本单两证不自动带到下一张送货单。' : '原料、冻品和预包装食品按商品及批次分别交。') +
    '</div>'
  )
}
let visibleLog
function render(bottom = false) {
  close()
  guide()
  if (!view) {
    visibleLog = undefined
    app.innerHTML = login()
    return
  }
  const log = view > 1 ? state.log[view] : []
  visibleLog = log
  const body =
    view === 1
      ? home()
      : log
          .map(([q, a]) => text(q) + (a ? '<div class="bubble">' + esc(a) + '</div>' : ''))
          .join('') +
        '<div id="active" data-task="' +
        view +
        '">' +
        (view === 2 ? profile() : delivery()) +
        '</div>'
  app.innerHTML =
    '<div class="navbar">' +
    (view === 1 ? icon('history', 'History', '办理记录') : icon('home', 'ArrowLeft', '回到首页')) +
    '<div class="topic">' +
    ['', '永润助手', '企业资质', '送货单资料'][view] +
    '</div>' +
    icon('menu', 'Ellipsis', '更多') +
    '</div><div class="chat scroll" id="chat">' +
    body +
    '</div>' +
    dock()
  if (view > 1) {
    let h = $('#active').offsetTop - $('#chat').offsetTop
    $('#chat').scrollTop = Math.max(0, h - 82)
  }
  if (bottom) $('#chat').scrollTop = $('#chat').scrollHeight
}
function say(q, answer = '') {
  let history = state.log[view]
  const last = $('#active .answer .msg')
  if (last && history === visibleLog && history.length && !history.at(-1)[1])
    history.at(-1)[1] = last.textContent
  if (q) history.push([q, answer])
  if (history.length > 9) history.splice(0, history.length - 9)
}
function go(v, msg = '') {
  view = v
  details = ''
  if (view > 1) {
    state.task = view
    say(msg || (view === 2 ? '我要维护企业资质' : '我要提交送货单资料'))
  }
  render()
}
function menu() {
  sheet(
    '我的工作台',
    '<p>' +
      state.company +
      ' · ' +
      sid +
      '</p>' +
      row('home', '回到首页', '', '', 'MessageCircleMore') +
      row('history', '办理进度', '', '', 'History') +
      row('profile', '上传或维护资质', '', '', 'BadgeCheck') +
      row('delivery', '提交送货单资料', '', '', 'Truck') +
      row('reset', '重置本账号演示', '', '', 'RotateCcw') +
      row('logout', '退出登录', '', '', 'LogOut'),
  )
}
function historySheet() {
  sheet(
    '办理进度',
    '<p>' +
      state.company +
      '</p>' +
      row(
        'profile',
        '企业资质',
        state.kind || '尚未选择供货类别',
        tag(
          { return: '退回补交', valid: '已通过', sent: '待审核' }[state.profileStatus] || '未提交',
        ),
        'BadgeCheck',
      ) +
      (state.no
        ? row(
            'continue',
            state.no,
            state.cat + ' · 已附 ' + num() + ' / ' + expected().length,
            tag(orderStatus(), 'amber'),
            'Truck',
          )
        : '') +
      (state.prior
        ? row('prior', state.prior.no, '上张单 · 演示记录', tag('查看'), 'ClipboardList')
        : ''),
  )
}
function captureOpen() {
  return !!overlay.querySelector('.capturePanel')
}
function attach(i) {
  if (i < 0 || i >= items().length) return
  slot = i
  if (
    (view === 2 && state.profileStatus === 'sent') ||
    (view === 3 && state.status === '待品控审核')
  ) {
    return sheet(
      esc(items()[i]),
      info('当前材料　' + esc(files()[i])) +
        '<p>已提交，等待品控审核。</p>' +
        (files()[i]?.includes('待核实') ? button('conflict', '查看需核实的原因', 'secondary') : ''),
    )
  }
  capture(false)
}
function capture(newOrder) {
  app.inert = true
  const docs = view === 2
  const title = newOrder ? '上传送货单' : docs ? '上传企业资质' : '补交随货材料'
  const file = newOrder ? null : files()[slot]
  const target = newOrder ? '完整送货单' : esc(items()[slot])
  const caption = newOrder
    ? '请拍全单号、商品明细和数量。'
    : docs
      ? '请拍全企业名称、编号和有效期。'
      : state.cat === '鲜肉'
        ? '请拍全材料编号、品名和日期。'
        : '请拍全报告品名、生产日期和检验结论。'
  const heading = newOrder
    ? '拍下新的送货单'
    : docs
      ? target
      : state.cat === '鲜肉'
        ? target
        : '出厂检验报告'
  const details = newOrder
    ? '多页可一起选择，按单号整理商品。'
    : docs
      ? state.kind + ' · 企业资质'
      : state.no + ' · ' + (state.cat === '鲜肉' ? '鲜肉材料' : target)
  const action = newOrder ? 'tryNew' : 'camera'
  let extra = ''
  if (newOrder && state.no) {
    extra =
      '<div class="recent">' +
      row('original', state.no, '原单 · ' + orderStatus(), '<strong>查看原单</strong>', 'History') +
      '</div>'
  } else if (!newOrder) {
    extra =
      '<div class="recent">' +
      row(
        'chooseItem',
        docs ? '查看资质清单' : '换一项材料',
        '已附 ' + (items().length - missing().length) + ' / ' + items().length + ' 份',
        '<strong>选择</strong>',
        'ListChecks',
      ) +
      '</div>'
  }
  overlay.innerHTML =
    '<section class="capturePanel" role="dialog" aria-modal="true" aria-label="' +
    title +
    '"><header class="navbar">' +
    icon('captureBack', 'ArrowLeft', '返回清单') +
    '<div class="topic">' +
    title +
    '</div>' +
    icon('home', 'X', '回到首页') +
    '</header>' +
    '<div class="scroll chat"><div class="company">' +
    I.Building2 +
    state.company +
    '</div>' +
    bot(
      newOrder
        ? '上传后先核对商品和批次，再按清单补交报告。'
        : docs
          ? file
            ? '更换后将重新送审，其他材料会保留。'
            : missing().length > 1
              ? '先拍这一份，完成后可以继续上传剩余材料。'
              : '这次只需补下方这份材料，其他资质不用重复交。'
          : '这份材料会附到原单 <b>' + state.no + '</b>，不会另建送货单。',
    ) +
    '<section class="scanBox">' +
    tag(details) +
    '<div class="scanner"><div class="scanpage">' +
    (docs ? I.BadgeCheck : I.ClipboardList) +
    '<i></i><i></i><i></i></div><div class="beam"></div></div>' +
    '<h3>' +
    heading +
    '</h3><small>' +
    caption +
    '</small>' +
    (file ? info('当前材料　' + esc(file), file.includes('待核实')) : '') +
    (file?.includes('待核实') ? button('conflict', '查看需要核实的原因', 'link') : '') +
    '<div class="capture">' +
    button(action, file ? '拍照更换' : '拍照上传', 'primary', 'Camera') +
    button(newOrder ? 'album' : 'pickfile', '相册 / 文件', 'secondary', 'Image') +
    '</div>' +
    '<small class="demoNote">模拟拍照和选件，不会读取相册或打开相机</small></section>' +
    extra +
    button('captureBack', newOrder ? '返回送货单资料' : '返回材料清单', 'link') +
    '</div></section>'
  guide()
}
function next() {
  if (view === 1)
    return sheet(
      '这份材料用在哪儿？',
      row('profile', '企业资质', '营业执照、许可或年检报告', '', 'BadgeCheck') +
        row('delivery', '送货单资料', '送货单照片或随货报告', '', 'Truck'),
    )
  if (view === 2 && !state.kind) return act('category')
  if (view === 3 && (!state.no || details === 'pick')) return act('new')
  if (view === 3 && (state.needsRange || state.checkDate)) {
    details = ''
    return render()
  }
  const i = items().findIndex((_, i) => !files()[i])
  if (
    (view === 2 && state.profileStatus === 'sent') ||
    (view === 3 && state.status === '待品控审核')
  )
    return historySheet()
  if (i >= 0) return attach(i)
  if (view === 2 && state.profileStatus === 'valid') return act('all')
  act('review')
}
function alreadySubmitted() {
  return sheet(
    '现有材料已提交',
    pair('送货单号', state.no) +
      info('还差 ' + missing().length + ' 份。补交或更换材料后可再次提交。') +
      button('next', '继续补交', 'primary'),
  )
}
function submitSheet() {
  const left = missing().length,
    profile = view === 2
  if (
    (profile && !state.kind) ||
    (!profile && (!state.no || state.needsRange || state.checkDate || details === 'pick'))
  )
    return next()
  if (left === items().length) return next()
  if (profile && state.profileStatus === 'valid') return act('all')
  if ((profile && state.profileStatus === 'sent') || (!profile && state.status === '待品控审核'))
    return historySheet()
  if (!profile && state.status === '待补资料') return alreadySubmitted()
  const count = items().length - left
  sheet(
    '确认本次提交',
    pair('供应商', esc(state.company)) +
      pair(profile ? '资质类别' : '送货单号', profile ? state.kind : state.no) +
      pair('已附材料', count + ' / ' + items().length + ' 份') +
      (left ? info('还差 ' + left + ' 份。提交后保留原记录，可继续补交。', true) : '') +
      (!profile && state.date ? pair('第 2 行生产日期', state.date) : '') +
      (!profile && issue() ? info('品名或批次有疑问，提交后由品控人工核对。', true) : '') +
      '<p>只模拟本次操作，不会向品控发送资料。</p>' +
      button('send', '确认提交（演示）', 'primary') +
      button('close', '返回检查', 'secondary'),
  )
}
function ask(q) {
  let v = view === 1 ? state.task : view
  if (!v) return next()
  view = v
  state.task = v

  details = ''
  say(q)
  render()
}
function reply(q) {
  if (!q) return
  if (/退出登录/.test(q)) return menu()
  if (
    /(不|别|取消|暂缓|稍后|晚点|等会|先等等|停止|明天).{0,5}(提交|确认|交单)|^(暂不|先不|不交|取消)/.test(
      q,
    )
  )
    return sheet(
      '暂不提交',
      '<p>这次没有提交。当前页面内的材料会保留，可以继续核对。</p>' +
        button('close', '继续核对', 'primary'),
    )
  // 点名的单号优先于“继续”“还缺什么”等依赖上下文的问法。
  const ids = [...new Set(q.toUpperCase().match(/[A-Z][A-Z0-9]*(?:[-_][A-Z0-9]+)+|\d{6,}/g) || [])]
  if (ids.length > 1) return historySheet()
  if (ids.length) {
    if (ids[0] === state.no) return go(3, q)
    if (ids[0] === state.prior?.no) return act('restore')
    return sheet(
      '未找到这张送货单',
      '<p>请核对单号，或从本账号的办理记录中选择。</p>' +
        button('history', '查看办理记录', 'primary'),
    )
  }
  if (/上(?:一张?|张)单/.test(q)) {
    if (state.prior) return act('restore')
    if (state.no) return go(3, q)
    return historySheet()
  }
  if (/(退回|进度|状态|提交了吗|审核结果)/.test(q)) return historySheet()
  if (/新单|新送货|新供货/.test(q)) {
    go(3, q)
    return act('new')
  }
  if (/资质|年检|执照|换证|证照|许可/.test(q)) return go(2, q)
  if (/补交|补报告/.test(q) && state.no) {
    go(3, q)
    return next()
  }
  if (/拍|上传|提交/.test(q) && /送货单|供货单/.test(q)) return act('delivery')
  if (/送货|供货单|出厂|报告|随货|交单|检疫|品质检验/.test(q)) return go(3, q)
  if (/(还差|还缺|缺什么|少什么|还要|继续|上次|刚才|这张|补一下)/.test(q)) return ask(q)
  if (
    view > 1 &&
    /^(请|帮我|现在|我要)?(确认提交|提交|确认|提交材料|提交资料)[吧了。！!]*$/.test(q)
  )
    return submitSheet()
  if (/上传|拍照|补交|换一张/.test(q)) return next()
  sheet(
    '你想办理哪一项？',
    '<p>我可以帮你处理企业资质和送货单。选下面一项，就能接着办理。</p>' +
      row('profile', '上传或维护资质', '', '', 'BadgeCheck') +
      row('delivery', '提交送货单资料', '', '', 'Truck') +
      row('history', '查看进度', '', '', 'History'),
  )
}
function act(a) {
  const [k, v] = a.split(':')
  if (k === 'resume') {
    const docs = !state.no || (state.task === 2 && state.kind && state.profileStatus !== 'valid')
    go(docs ? 2 : 3, docs ? '继续补交资质' : '补交送货单 ' + state.no + ' 的材料')
    return next()
  }
  if (k === 'credentials') {
    go(2)
    if (!state.kind || state.profileStatus === 'sent') return
    const index = items().findIndex((_, i) => !files()[i])
    return attach(Math.max(index, 0))
  }
  if (k === 'captureBack') {
    close()
    guide()
    return
  }
  if (k === 'chooseItem') return act('all')
  if (k === 'original') return go(3, '查看送货单 ' + state.no)
  if (k === 'showIssues') {
    go(3)
    return act('conflict')
  }
  if (k === 'close') {
    close()
    guide()
    return
  }
  if (k === 'id') {
    $('#sid').value = v
    document
      .querySelectorAll('.choice')
      .forEach((b) => b.classList.toggle('chosen', b.dataset.go === 'id:' + v))
    return
  }
  if (k === 'home') return go(1)
  if (k === 'menu') return menu()
  if (k === 'history') return historySheet()
  if (k === 'logout') {
    view = 0
    return render()
  }
  if (k === 'reset') {
    delete scenarios[sid]
    load(sid)
    return go(1)
  }
  if (k === 'prior')
    return sheet(
      '上张单的进度',
      pair('送货单号', state.prior.no) +
        pair('状态', state.prior.status) +
        pair('已附材料', state.prior.count + ' 份') +
        button('restore', '继续办理这张单', 'primary'),
    )
  if (k === 'restore') {
    const old = state.prior.data
    old.prior = snapshot()
    Object.assign(state, old)
    return go(3, '继续办理 ' + state.no)
  }
  if (k === 'profile') {
    return go(2)
  }
  if (k === 'delivery') {
    go(3)
    details = 'pick'
    render()
    return capture(true)
  }
  if (k === 'continue') return go(3, '继续办理 ' + state.no)
  if (k === 'category')
    return sheet(
      '选择供货类别',
      '<p>企业按类别设置必交材料。以下使用演示规则。</p>' + categoryBtns(),
    )
  if (k === 'cat') {
    if (state.kind !== v) {
      state.records ??= {}
      if (state.kind) state.records[state.kind] = [state.profile, state.profileStatus]
      state.kind = v
      ;[state.profile, state.profileStatus] = state.records[v] || [{}, '']
    }
    say('供应' + v)
    return render()
  }
  if (k === 'new') return capture(true)
  if (k === 'album') return act('tryNew')
  if (k === 'tryNew') {
    if (!state.cat && !v && !['原料', '鲜肉', '冻品'].includes(state.kind))
      return sheet(
        '选择送货单示例',
        '<p>草图提供三种样单。选择后可以体验核对和提交。</p>' +
          ['鲜肉', '原料', '冻品'].map((c) => row('tryNew:' + c, c + '示例单')).join(''),
      )
    const c = state.cat || v || state.kind
    if (state.no && state.no.startsWith('H5-')) {
      details = ''
      say('再看这张示例单', '已找到相同单号，继续办理原单。')
      return render()
    }
    if (state.prior?.no.startsWith('H5-')) return act('restore')
    if (state.no) state.prior = snapshot()
    const demo = c === '鲜肉' ? orders.S001 : c === '原料' ? orders.S002 : orders.S004
    Object.assign(state, {
      no: 'H5-' + sid + '-02',
      products: demo.products,
      cat: c,
      needsRange: c === '鲜肉',
      types: c === '鲜肉' ? Array(6).fill(0) : null,
      checkDate: c !== '鲜肉',
      date: '',
      attachments: {},
      status: '',
      round: 0,
    })
    state.log[3] = []
    view = 3
    state.task = 3
    say('上传新送货单（示例）')
    details = c === '鲜肉' ? 'range' : ''
    return render()
  }
  if (k === 'editDate')
    return sheet(
      '确认生产日期',
      '<p>第 2 行 · ' +
        esc(state.products[1]) +
        '。只填写已核实的日期。</p><form id="dateForm"><input aria-label="生产日期" type="date" required><button class="primary">保存日期</button></form>' +
        button('manualDate', '交品控核实', 'secondary'),
    )
  if (k === 'manualDate') {
    state.date = '待品控核实'
    state.checkDate = false
    say('第 2 行日期请品控核实')
    return render()
  }
  if (k === 'shared') {
    state.needsRange = false
    details = ''
    say(state.types.some(Boolean) ? '确认分组，分别交材料' : '确认是同批、非预包装鲜肉')
    return render()
  }
  if (k === 'products')
    return sheet(
      '共用两证的商品',
      '<p>当前示例已确认同批、非预包装，合计 6 项。</p>' +
        state.products.map((t, i) => pair('第 ' + (i + 1) + ' 项', esc(t))).join('') +
        button('close', '知道了', 'primary'),
    )
  if (k === 'item') return attach(+v)
  if (k === 'all')
    return sheet(
      '全部材料',
      listRows(
        items(),
        files(),
        items().map((_, i) => i),
      ),
    )
  if (k === 'conflict')
    return sheet(
      issue() + ' 份材料需人工核对',
      '<p>送货单上的名称与报告不同，需要核对包装和生产批次。</p>' +
        flagged()
          .map((i) =>
            i === '4'
              ? pair('第 5 项 · 原味方腿', '三文治香肠')
              : pair('第 6 项 · 低盐方腿', '配餐三文治'),
          )
          .join('') +
        info('仅凭规格相同不能确定是同一商品。保留报告原名，不自动判定通过。', true) +
        flagged()
          .map((i) => button('item:' + i, '查看第 ' + (+i + 1) + ' 项', 'secondary'))
          .join('') +
        button('close', '保留疑点，返回原单', 'primary'),
    )
  if (view === 1 && k === 'photo') {
    if (state.task === 2 && state.profileStatus !== 'valid') return act('credentials')
    if (state.no && num() < expected().length && !state.needsRange && !state.checkDate)
      return act('resume')
    return act('delivery')
  }
  if (['photo', 'plus', 'next'].includes(k)) return next()
  if (k === 'ask') return ask('还差什么？')
  if (['camera', 'pickfile'].includes(k)) {
    let title = items()[slot]
    files()[slot] = k === 'camera' ? '照片 · 示例件' : '文件 · 示例件'
    if (view === 2) state.profileStatus = 'draft'
    else state.status = ''
    say('已附上' + title + (view === 3 && state.cat !== '鲜肉' ? '的报告' : ''))
    return render()
  }
  if (k === 'remaining') {
    items().forEach((t, i) => {
      files()[i] ||= '文件 · 示例件'
    })
    state.profileStatus = 'draft'
    say('已补齐示例材料')
    return render()
  }
  if (k === 'review') return submitSheet()
  if (k === 'send') {
    const profile = view === 2,
      left = missing().length
    if (profile ? state.profileStatus === 'sent' : state.status) return submitSheet()
    if (profile) state.profileStatus = 'sent'
    else {
      state.status = left ? '待补资料' : '待品控审核'
      state.round++
    }
    say(
      '确认提交',
      profile
        ? '资质资料已提交。'
        : '已保存到工单 ' + state.no + '，第 ' + state.round + ' 次演示提交。',
    )
    render()
    return sheet(
      '模拟提交成功',
      '<div class="center"><div class="success">' +
        I.Check +
        '</div><h3>' +
        (profile ? '等待品控审核' : state.status) +
        '</h3><p>' +
        (profile ? state.kind + ' · 企业资质' : state.no) +
        '<br>已附 ' +
        (items().length - left) +
        ' 份' +
        (left ? ' · 还需补 ' + left + ' 份' : '') +
        '</p></div>' +
        button('close', '查看当前任务', 'primary') +
        button('home', '回到首页', 'secondary'),
    )
  }
  if (k === 'simulate' && missing().length)
    return sheet(
      '模拟品控反馈',
      info('缺少' + missing().join('、') + '，需退回补交。', true) +
        button('return', '演示退回缺失项', 'primary'),
    )
  if (k === 'simulate')
    return sheet(
      '模拟品控反馈',
      '<p>仅用来演练审核结果。实际流程由品控人员复核。</p>' +
        button('return', '演示退回一项', 'secondary') +
        button('pass', '演示审核通过', 'primary'),
    )
  if (k === 'return') {
    if (!missing().length) delete state.profile[fields().length - 1]
    state.profileStatus = 'return'
    say('查看品控反馈')
    return render()
  }
  if (k === 'pass' && missing().length) return act('return')
  if (k === 'pass') {
    state.profileStatus = 'valid'
    fields().forEach((_, i) => (state.profile[i] = '已审核'))
    say('查看品控反馈')
    return render()
  }
}
function snapshot() {
  let { no, cat, products, attachments, status, round, needsRange, types, checkDate, date } = state
  return {
    no,
    count: num(),
    status: orderStatus(),
    data: {
      no,
      cat,
      products,
      attachments,
      status,
      round,
      needsRange,
      types,
      checkDate,
      date,
      log: { 2: state.log[2], 3: state.log[3] },
    },
  }
}
document.addEventListener('click', (e) => {
  if (e.target.classList.contains('sheetMask')) return act('close')
  const b = e.target.closest('[data-go]')
  if (b) act(b.dataset.go)
})
document.addEventListener('change', (e) => {
  const i = e.target.dataset.line
  if (i !== undefined && state.needsRange) {
    state.types[+i] = Number(e.target.value)
    const scroll = $('#chat').scrollTop
    render()
    $('#chat').scrollTop = scroll
  }
})
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') act('close')
})
document.addEventListener('input', (e) => {
  if (e.target.id === 'sid')
    document
      .querySelectorAll('.choice')
      .forEach((b) =>
        b.classList.toggle('chosen', b.dataset.go === 'id:' + e.target.value.trim().toUpperCase()),
      )
  if (e.target.name === 'message') $('.send').disabled = !e.target.value.trim()
})
document.addEventListener('submit', (e) => {
  e.preventDefault()
  if (e.target.id === 'dateForm') {
    state.date = e.target.querySelector('input').value
    state.checkDate = false
    say('第 2 行生产日期是 ' + state.date)
    return render()
  }
  if (e.target.id === 'login') {
    const id = $('#sid').value.trim().toUpperCase()
    if (!/^S00[1-5]$/.test(id) || $('#code').value !== '123456') {
      $('#error').textContent = '请用演示账号 S001 至 S005，验证码 123456。'
      return
    }
    load(id)
    go(1)
  } else {
    const q = e.target.elements.message.value.trim()
    e.target.reset()
    $('.send').disabled = true
    reply(q)
  }
})
render()
