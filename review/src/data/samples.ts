// 全部是自己编的演示样本。图片由 scripts/samples.mjs 按这里的内容画出来
import type { Kind, Note, Proof, Result, Seen } from './receiving'
import { supplierName, type Doc } from './model.ts'

export const samplePath = '/samples/'
export const sampleDoc = (id: string): Doc => ({
  name: id + '.png',
  key: samplePath + id + '.png',
  at: '2026-12-17',
})
type Paper = {
  kind: Kind
  no: string
  name: string
  date: string
  issued: string
  sid: string
  maker?: string // 不写就是供应商自己
  items?: string
  results?: Result[]
  seen?: Seen
}
export const looksFine: Seen = { clear: true, stamp: true, verdict: '合格' }
const factory = (
  sid: string,
  name: string,
  no: string,
  date: string,
  issued: string,
  items = '水分、感官',
): Paper => ({ kind: '出厂检验报告', sid, name, no, date, issued, items })
const lab = (sid: string, name: string, no: string, date: string, items: string): Paper => ({
  kind: '第三方检测报告',
  sid,
  name,
  no,
  date,
  issued: date,
  items,
})
const cert = (
  sid: string,
  name: string,
  no: string,
  date: string,
  kind: Kind = '承诺达标合格证',
): Paper => ({ kind, sid, name, no, date, issued: date })
// 报告自己写的是合格，但数值超过示例标准，机审看不出来，要靠标准比对
function tested(no: string, value: string): Paper {
  const results = [
    { item: '示例防腐剂A', value, unit: 'g/kg' },
    { item: '示例防腐剂B', value: '未检出', unit: 'g/kg' },
  ]
  const items = results.map((r) => r.item).join('、')
  return { ...lab('S002', '酱油', no, '2026-06-13', items), results }
}
export const papers: Record<string, Paper> = {
  'flour-ok': factory('S002', '面粉', 'MF-20261120', '2026-11-20', '2026-11-21'),
  'flour-lab': lab('S002', '面粉', 'DSF-0611', '2026-06-11', '示例重金属、示例毒素'),
  'rice-old': factory('S002', '大米', 'DM-20251125', '2025-11-25', '2025-11-26'),
  'rice-ok': factory('S002', '大米', 'DM-20261125', '2026-11-25', '2026-11-26'),
  'rice-lab': lab('S002', '大米', 'DSF-0612', '2026-06-12', '示例重金属、示例毒素'),
  'soy-ok': factory('S002', '酱油', 'JY-20261201', '2026-12-01', '2026-12-02', '氨基酸态氮、感官'),
  'soy-lab': tested('DSF-0613', '1.3'),
  'soy-lab-ok': tested('DSF-0627', '0.6'),
  'green-past': cert('S005', '小青菜', '0000123', '2026-12-09'),
  'green-reused': cert('S005', '小青菜', '0000123', '2026-12-16'),
  'green-new': cert('S005', '小青菜', '0000301', '2026-12-16'),
  // 来源没登记过，要品控确认两家的关系
  'potato-ok': {
    ...cert('S005', '土豆', '0000208', '2026-12-16'),
    maker: '示例蔬菜种植合作社',
  },
  'fish-ok': cert('S003', '鲈鱼', '0000415', '2026-12-16'),
  'pork-quar': cert('S004', '猪-胴体', '9900012345', '2026-12-16', '动物检疫证明'),
  'pork-quality': cert('S004', '猪-胴体', 'SL99000012345', '2026-12-16', '肉品品质检验合格证'),
  // 不符合标准的三种样子，演示和测试用
  'bad-verdict': {
    ...factory('S002', '酱油', 'JY-20261201B', '2026-12-01', '2026-12-02'),
    seen: { clear: true, stamp: true, verdict: '不合格' },
  },
  'bad-stamp': {
    ...cert('S004', '猪-胴体', 'SL99000012346', '2026-12-16', '肉品品质检验合格证'),
    seen: { clear: true, stamp: false, verdict: '' },
  },
  'bad-blur': {
    ...cert('S004', '猪-胴体', '9900012346', '2026-12-16', '动物检疫证明'),
    seen: { clear: false, stamp: true, verdict: '' },
  },
  'chicken-factory': factory('S004', '冻鸡腿', 'F-1210', '2026-12-10', '2026-12-10'),
  'chicken-quar': cert('S004', '鸡-分割', '9900012388', '2026-12-10', '动物检疫证明'),
}
const line = (name: string, spec: string, qty: string, unit: string, made = '') => ({
  name,
  spec,
  qty,
  unit,
  made,
})
export const slips = {
  'note-grain': {
    sid: 'S002',
    no: '0002317',
    date: '2026-12-17',
    lines: [
      line('面粉', '25kg/袋', '30', '袋', '2026-11-20'),
      line('大米', '25kg/袋', '10', '袋', '2026-11-25'),
      line('酱油', '5L/桶', '12', '桶', '2026-12-01'),
    ],
  },
  'note-green': {
    sid: 'S005',
    no: '0004521',
    date: '2026-12-17',
    lines: [line('小青菜', '散装', '50', '公斤'), line('土豆', '散装', '80', '公斤')],
  },
  'note-meat': {
    sid: 'S004',
    no: '0006033',
    date: '2026-12-17',
    lines: [
      line('猪前腿肉', '冷鲜', '50', '公斤', '2026-12-16'),
      line('冻鸡腿', '10kg/箱', '8', '箱', '2026-12-10'),
    ],
  },
}
export type SlipId = keyof typeof slips
// 第一次交的材料里故意有问题；改的时候换成对的
export const firstTry: Record<string, string[]> = {
  面粉: ['flour-ok', 'flour-lab'],
  大米: ['rice-old', 'rice-lab'],
  酱油: ['soy-lab'],
  小青菜: ['green-reused'],
  土豆: ['potato-ok'],
  猪前腿肉: ['pork-quar'],
  冻鸡腿: ['chicken-factory'],
}
export const corrected: Record<string, string[]> = {
  面粉: ['flour-ok', 'flour-lab'],
  大米: ['rice-ok', 'rice-lab'],
  酱油: ['soy-ok', 'soy-lab'],
  小青菜: ['green-new'],
  土豆: ['potato-ok'],
  猪前腿肉: ['pork-quar', 'pork-quality'],
  冻鸡腿: ['chicken-factory'],
}
// 品控看出超过标准退回后，再换的那份
export const afterReview = { ...corrected, 酱油: ['soy-ok', 'soy-lab-ok'] }
export const makerOf = (id: string) => papers[id].maker || supplierName(papers[id].sid)
export const sampleProof = (id: string): Proof => {
  const { kind, no, name, date, items, results, seen = looksFine } = papers[id]
  const maker = makerOf(id)
  return { kind, no, name, date, maker, items, results, seen, file: sampleDoc(id) }
}
export const sampleId = (doc?: Doc) =>
  doc?.key?.startsWith(samplePath) ? doc.key.slice(samplePath.length, -4) : ''

export function seedNotes(): Note[] {
  const base = {
    source: '供应商上传',
    entry: '模拟识别',
    issues: [],
    rev: 1,
    versions: [],
    notices: [],
  }
  return [
    {
      ...base,
      id: 'SH-20261217-001',
      no: '0001188',
      sid: 'S003',
      date: '2026-12-17',
      lines: [
        {
          id: '1',
          cat: '水产',
          ...line('鲈鱼', '500g/条', '40', '条'),
          proofs: [sampleProof('fish-ok')],
        },
      ],
      status: '待人审',
      updated: '2026-12-17 08:12:00',
    },
    {
      ...base,
      id: 'SH-20261210-001',
      no: '0004390',
      sid: 'S005',
      date: '2026-12-10',
      lines: [
        {
          id: '1',
          cat: '蔬菜',
          ...line('小青菜', '散装', '45', 'kg'),
          proofs: [sampleProof('green-past')],
        },
      ],
      status: '已通过',
      stocked: '2026-12-10 09:05:00',
      reviewed: { at: '2026-12-10 09:30:00', remark: '' },
      updated: '2026-12-10 09:30:00',
    },
  ] as Note[]
}
