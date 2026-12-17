import type { Profile } from './admission'
export const categories = [
  { name: '体系文件', hint: '内部审核记录、管理评审报告等。可一次上传多份。' },
  {
    name: '供方三证',
    hint: '营业执照、食品生产或经营许可证及其他适用的资质证明。请一并上传附页。',
  },
  { name: '年检报告', hint: '上传对应产品的第三方检测报告，请保留封面、检测结果页及签章页。' },
  { name: '补充材料', hint: '补充证明、整改说明、签章页或审核人员要求的其他文件。' },
] as const
export type Packet = {
  id: string
  sid: string
  category: string
  files: File[]
  profile?: Profile
  previousApproval?: Profile
  submitted?: { files: File[]; description: string; profile?: Profile }
  state: '草稿' | '待审核' | '需补交' | '已通过'
  revision: number
  round: number
  description: string
  feedback: string
  date: string
}
export const createPacket = (sid: string, category: string): Packet => ({
  id: sid + '-' + category,
  sid,
  category,
  files: [],
  state: '草稿',
  revision: 0,
  round: 0,
  description: '',
  feedback: '',
  date: '',
})
function connect() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const r = indexedDB.open(
      'yl-qualifications-v1' + (location.protocol === 'file:' ? location.pathname : ''),
      1,
    )
    r.onupgradeneeded = () => {
      const store = r.result.createObjectStore('packets', { keyPath: 'id' })
      store.createIndex('sid', 'sid')
    }
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
}
export async function packets(sid?: string, forAlerts = false) {
  const db = await connect()
  try {
    return await new Promise<Packet[]>((resolve, reject) => {
      const store = db.transaction('packets').objectStore('packets')
      const r = sid ? store.index('sid').getAll(sid) : store.getAll()
      r.onsuccess = () =>
        resolve(
          (r.result as Packet[])
            .filter((x) => sid || x.state !== '草稿' || (forAlerts && x.previousApproval))
            .map((x) => (!sid && x.submitted ? { ...x, ...x.submitted } : x))
            .sort((a, b) => b.date.localeCompare(a.date)),
        )
      r.onerror = () => reject(r.error)
    })
  } finally {
    db.close()
  }
}
export async function storePacket(next: Packet) {
  const db = await connect()
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('packets', 'readwrite')
      const store = tx.objectStore('packets')
      const r = store.get(next.id)
      r.onsuccess = () => {
        if ((r.result?.revision || 0) !== next.revision) {
          tx.abort()
          return
        }
        const previous = r.result as Packet | undefined
        const previousApproval =
          next.state === '已通过'
            ? undefined
            : previous?.state === '已通过'
              ? previous.profile
              : previous?.previousApproval
        store.put({ ...next, previousApproval, revision: next.revision + 1 })
      }
      tx.oncomplete = () => resolve()
      tx.onabort = () =>
        reject(
          new Error(tx.error ? '保存失败，请检查浏览器存储空间。' : '材料已更新，请重新核对。'),
        )
    })
  } finally {
    db.close()
  }
}
