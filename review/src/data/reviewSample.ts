import { system, licence, type Check, type Review, type Level } from './review'

const company = '示例食品配送有限公司'
const certs: [string, Level, string, string, string][] = [
  ['S03', '存疑', '冻鸡检疫证明', '冻鸡检疫证明.jpg', '截图中未能看清出证日期，请查验电子原件。'],
  ['S04', '存疑', '食用油生产许可证', '生产许可.pdf', '请核对经销商与生产商的供货关系。'],
  ['S05', '存疑', '乳制品生产许可明细', '乳制品生产许可.pdf', '品类明细不全，请核对附页。'],
  ['S06', '初筛通过', '受审企业营业执照', '营业执照.jpg', '两证名称一致，仍需查验原件。'],
  ['S07', '初筛通过', '食品经营许可证', '食品经营许可证.pdf', '主体一致，仍需核对发证机关印章。'],
]
const manual = [
  ['M01', '营业执照及食品经营许可证', '查看原件，核对登记机关和印章。'],
  ['M02', '内审签到表', '核对签到人员与审核计划。'],
  ['M04', '检疫合格证明', '逐张扫码核对货主、批次和品名。'],
  ['M05', '外检报告', '核对签章和报告编号。'],
]
export const example: Review = {
  company,
  date: '2026-07-23 至 2026-07-26',
  items: [
    {
      id: 'NC-08',
      group: '体系问题',
      level: '严重',
      title: '外检报告缺少对应批次',
      evidence: '第三方检测报告.pdf',
      finding: '只有产品名称，未找到本次到货批号。',
      advice: '补充进货凭证及对应检测记录。',
      source: system,
    },
    ...certs.map(
      ([id, level, title, evidence, finding]): Check => ({
        id,
        group: '证照初筛',
        level,
        title,
        evidence,
        finding,
        source: licence,
      }),
    ),
    ...manual.map(
      ([id, title, finding]): Check => ({
        id,
        group: '人工核验',
        level: '人工核验',
        title,
        evidence: title,
        finding,
        source: system,
      }),
    ),
  ],
}
