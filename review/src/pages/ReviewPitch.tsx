import { useEffect, useRef, useState } from 'react'
import { ChevronDown, MessageSquareText, X } from 'lucide-react'
import '../styles/review-pitch.css'

const topics = {
  体系与证照: {
    title: '供应商只补缺的那两份',
    intro:
      '品控先看谁在供货，再看这批货的报告。比如粮油供应商交了营业执照，还缺食品生产或经营许可证和第三方年检报告。',
    takeaway: '下次送货，适用且有效的资质可以沿用。出厂检测报告还得逐批核对。',
    questions: [
      [
        '同一张证能用两次吗？',
        '比如同一批货分两天送到，两次用的就是同一张证。品控问清原因，记在单上。新人接手时能查到上次为什么通过，再对照这次的原件判断。',
      ],
      [
        '品控改过的内容怎么用？',
        '试读面粉报告时，AI 把生产单位填进了规格栏。原件没写规格，就应该留空。把原件、改动和理由一起留下，换模型时再拿这道题和新样本一起测试。',
      ],
    ],
  },
  送货单审核: {
    title: '报告收到了，批次对吗？',
    intro:
      '拿一张粮油送货单举例。大米的生产日期是 2026 年 11 月 25 日，报告上却早了一年。酱油的报告还没交。',
    takeaway:
      '面粉的报告可以保留。供应商只需更换大米报告，补交酱油报告。品控逐份核对后，再决定整单能不能过。',
    questions: [
      [
        '微信收到的报告怎么办？',
        '供应商可以用手机上传，员工也能把微信图片粘贴进系统。一个送货单号能关联多份报告，换班后查单号，就知道哪批货还缺材料。',
      ],
      [
        '抽查时怎么还原经过？',
        '按单号查第一次交了什么、后来补了什么、品控何时核对通过。核对记录可以导出，省得再翻聊天记录。',
      ],
    ],
  },
  时效预警: {
    title: '今天该提醒哪家换证？',
    intro: '过去靠人翻台账。现在系统按证照到期日提醒，年检报告则从签发日起算 12 个月。',
    takeaway: '日期看不清的，先列在“日期待核实”里，等品控核对原件，避免催错人。提醒不影响收货。',
    questions: [
      [
        '飞书会提醒谁？',
        '提前 30 天提醒供应商。提前 7 天和到期当天，品控也会收到提醒。逾期还没更新，再通知采购负责人。日期待核实的只交给品控。',
        '离线演示只预览提醒，实际发送需连接并开启飞书服务。',
      ],
    ],
  },
}

const commonQuestions = [
  [
    'AI 会漏看吗？',
    '会。试读一张三页送货单时，总金额读对了，23 行商品却只读出 22 行，还有一笔金额串了行。品控仍要对照原图查明细，最后由人决定。',
  ],
  [
    '一年能省多少时间？',
    '假设每天 100 单，一年收货 300 天，每单从 8 分钟缩到 4 分钟，一年就能腾出 2,000 小时来复核异常。',
    '这是试点目标。要让同一组人用两种方式处理难度相近的单子，比较用时、漏审和错配。',
  ],
  [
    '用 AI 要花多少钱？',
    '一次本机试读中，送货单和补交前后的报告共 5 张图，提取信息用了 27.5 秒。',
    '按每年 3 万单估算，复用设备约多付 55 元电费。几种云服务约 87 至 2,500 元。新购专用设备按三年分摊，含电费年均约 3,464 元。',
    '这里只估算 AI 读图费用。先在收货高峰试跑，看现有设备能否及时处理。',
  ],
  [
    '换了模型，经验还在吗？',
    '品控把原件、改了什么和为什么改一起留下。内部资料去重后有 7,519 份，只有核实了商品、批次和处理理由，才能用作审核样本。',
    '建议先挑 50 张核对过的送货单，留一部分专门测试。换模型后看漏审和错配有没有减少，品控能不能更快核完。',
  ],
]

export default function ReviewPitch({ topic }: { topic: keyof typeof topics }) {
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const { title, intro, takeaway, questions } = topics[topic]

  function close() {
    setOpen(false)
    trigger.current?.focus({ preventScroll: true })
  }

  useEffect(() => {
    if (!open) return
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape' && !document.querySelector('[aria-modal="true"]')) close()
    }
    document.addEventListener('keydown', escape)
    return () => document.removeEventListener('keydown', escape)
  }, [open])

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className="rvPitchButton"
        aria-expanded={open}
        aria-controls={open ? 'review-pitch' : undefined}
        onClick={() => setOpen(!open)}
      >
        <MessageSquareText />
        路演版本
      </button>
      {open && (
        <section className="rvPitch" id="review-pitch" aria-label="路演提示" key={topic}>
          <div className="rvPitchBar">
            <MessageSquareText size={17} />
            路演提示 · {topic}
            <button type="button" aria-label="关闭路演提示" onClick={close}>
              <X />
            </button>
          </div>
          <div className="rvPitchCopy">
            <h2>{title}</h2>
            <p>{intro}</p>
            <p>{takeaway}</p>
            {[...questions, ...commonQuestions].map(([question, ...answer]) => (
              <details key={question} name="pitch-question">
                <summary>
                  {question}
                  <ChevronDown size={16} />
                </summary>
                {answer.map((line) => (
                  <p key={line}>{line}</p>
                ))}
              </details>
            ))}
          </div>
        </section>
      )}
    </>
  )
}
