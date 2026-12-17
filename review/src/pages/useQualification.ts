import { useState, useEffect } from 'react'
import { packets } from '../data/qualifications'
import { matchDelivery, eligibility, policyFor, findings, titleOf } from '../data/admission'
import { day, supplierName } from '../data/model'
import type { Note } from '../data/receiving'
import { readRules, useRules } from '../data/supplierPolicy'

export async function forSubmission(note: Note) {
  const rows = await packets(note.sid).catch(() => [])
  return matchDelivery(note, rows, readRules(), day(), supplierName(note.sid)).note
}
export function useQualification(raw: Note, on: boolean) {
  const [data, set] = useState<Awaited<ReturnType<typeof packets>>>([])
  const book = useRules()
  const [today, date] = useState(day())
  useEffect(() => {
    if (!on) return
    let active = true
    const refresh = () => {
      date(day())
      packets(raw.sid).then(
        (rows) => {
          if (active) set(rows)
        },
        () => {
          if (active) set([])
        },
      )
    }
    refresh()
    const channel =
      typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('yl-docs') : undefined
    if (channel) channel.onmessage = refresh
    window.addEventListener('focus', refresh)
    const timer = window.setInterval(() => date(day()), 60000)
    return () => {
      active = false
      channel?.close()
      window.removeEventListener('focus', refresh)
      window.clearInterval(timer)
    }
  }, [raw.sid, on])
  const profiles = data.filter((x) => x.profile && x.sid === raw.sid)
  const company = supplierName(raw.sid)
  const result = matchDelivery(raw, profiles, book, today, company)
  if (!raw.lines.length)
    for (const p of profiles) {
      const cat = p.profile!.cat
      const reason = eligibility(p, company, policyFor(cat, book), today)
      if (reason) result.warnings.push(cat + ' · ' + reason)
      else {
        const rule = policyFor(cat, book)
        for (const x of findings(p.profile!, rule, today, company))
          if (x.level === '临期') result.warnings.push(cat + ' · ' + titleOf(x.key, rule) + x.text)
      }
    }
  return { ...result, profiles }
}
