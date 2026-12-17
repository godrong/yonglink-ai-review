// 把演示样本图真的认一遍，看本机识别说的和图上画的是不是一样。只在 Mac 上跑
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { look, parseProof, prepare, scan } from '../server/local.mjs'
import { looksFine, papers } from '../src/data/samples.ts'

const mac = process.platform === 'darwin'
test('每张材料样本：清不清楚、有没有章、结论怎么写，都认对', { skip: !mac }, async () => {
  await prepare(mkdtempSync(join(tmpdir(), 'yl-look-')))
  for (const [id, p] of Object.entries(papers)) {
    const [page] = await scan(readFileSync('public/samples/' + id + '.png'), 'png')
    const got = look(page)
    const want = p.seen || looksFine
    assert.equal(got.clear, want.clear, id + ' 清晰')
    if (!want.clear) continue
    assert.equal(got.stamp, want.stamp, id + ' 盖章')
    if (/报告/.test(p.kind)) assert.equal(got.verdict, want.verdict, id + ' 结论')
    const { kind, no, date } = parseProof(page.boxes)
    assert.deepEqual([kind, no, date], [p.kind, p.no, p.date], id)
  }
})
