// 供应商档案和审核案例，只给内部用
import type { Issue, Kind, Note } from './receiving'

type Base = { id: string; at: string }
// 这家供应商的货来自哪个厂家，凭什么这么说
export type Maker = Base & { type: '货源'; sid: string; name: string; basis: string }
export type Licence = Base & {
  type: '证照'
  sid: string
  kind: string
  no: string
  name: string
  until: string // 空的是长期有效
}
export type Case = Base & {
  type: '案例'
  rule: string
  kind?: Kind
  text: string
  end: '退回' | '核实没问题'
  say: string
  sid?: string
}
export type Fact = Maker | Licence | Case
export type Who = { name: string; facts: Fact[] }

// 只忽略空格、括号和全角半角；少一个字都不算同一家
const same = (s: string) =>
  s
    .normalize('NFKC')
    .replace(/[\s()]/g, '')
    .toUpperCase()
export const knows = (who: Who, sid: string, maker: string) =>
  [
    who.name,
    ...who.facts.flatMap((f) => (f.type === '货源' && f.sid === sid ? [f.name] : [])),
  ].some((n) => same(n) === same(maker))
export const expired = (who: Who, sid: string, day: string) =>
  who.facts.filter(
    (f): f is Licence => f.type === '证照' && f.sid === sid && !!f.until && f.until < day,
  )

export const ruleOf = (i: { key: string }) => i.key.split('|')[1]
// 人看出来、程序查不出的问题
export const spotted: [string, string][] = [
  ['altered', '日期或编号处有涂改痕迹'],
  ['fake', '疑似生成或拼接的图片'],
  ['goods', '和实物或包装上的不一致'],
  ['self', '材料自己前后对不上'],
]
export const ruleName: Record<string, string> = {
  ...Object.fromEntries(spotted),
  maker: '来源对不上',
  expired: '证照过期',
  reuse: '编号重复使用',
  name: '品名不一致',
  limit: '超过标准',
}
export const similar = (facts: Fact[], i: Issue) =>
  facts
    .filter((f): f is Case => f.type === '案例' && f.rule === ruleOf(i))
    .sort(
      (a, b) => Number(b.kind === i.kind) - Number(a.kind === i.kind) || b.at.localeCompare(a.at),
    )
    .slice(0, 3)
// 每次人审的结论都留成案例，下次遇到同类问题能看到
export function learn(n: Note, pass: boolean, at: string, facts: Fact[]): Case[] {
  return n.issues
    .filter((i) => i.level === '疑点' && (i.remark?.trim() || !pass))
    .map((i) => ({
      id: 'case-' + n.id + '-' + n.versions.length + '-' + i.key,
      type: '案例' as const,
      at,
      rule: ruleOf(i),
      kind: i.kind,
      text: i.text,
      end: i.remark?.trim() ? ('核实没问题' as const) : ('退回' as const),
      say: i.remark?.trim() || '请供应商重新提供原件照片',
      sid: n.sid,
    }))
    .filter((c) => !facts.some((f) => f.id === c.id))
}
// 自己编的演示案例，错误类型来自常见情况
export const seedFacts = (): Fact[] => [
  {
    id: 'demo-licence',
    type: '证照',
    at: '2026-12-01',
    sid: 'S005',
    kind: '食品经营许可证',
    no: 'JY-DEMO-0005',
    name: '示例蔬菜供应商',
    until: '2027-01-08',
  },
  ...(
    [
      ['maker', '退回', '生产单位没登记', '请供应商补了授权书，确认后登记为货源'],
      ['altered', '退回', '开具日期的数字粗细不一样，像是改过', '要来原件，按原件日期重新提交'],
      ['fake', '退回', '印章和文字边缘模糊，表格线对不齐', '请供应商当面出示原件，没有原件不收'],
      ['goods', '退回', '报告上的生产日期和外包装不是同一天', '换成同一批次的报告'],
      ['reuse', '核实没问题', '同一张证用在两天的送货单上', '问过供应商，是一批货分两次送'],
    ] as const
  ).map(
    ([rule, end, text, say]): Case => ({
      id: 'demo-' + rule,
      type: '案例',
      at: '2026-12-01',
      rule,
      end,
      text,
      say,
    }),
  ),
]
