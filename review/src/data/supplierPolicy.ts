import { useState, useEffect } from 'react'
import type { PolicyBook } from './admission'
const key = 'yl-supplier-policy-v1' + (location.protocol === 'file:' ? location.pathname : '')
export function readRules(): PolicyBook {
  try {
    return JSON.parse(localStorage.getItem(key) || '{}') || {}
  } catch {
    return {}
  }
}
export function writeRules(book: PolicyBook) {
  localStorage.setItem(key, JSON.stringify(book))
  window.dispatchEvent(new Event('supplier-policy'))
}
export function useRules() {
  const [book, set] = useState(readRules)
  useEffect(() => {
    const load = () => set(readRules())
    window.addEventListener('supplier-policy', load)
    window.addEventListener('storage', load)
    window.addEventListener('focus', load)
    return () => {
      window.removeEventListener('supplier-policy', load)
      window.removeEventListener('storage', load)
      window.removeEventListener('focus', load)
    }
  }, [])
  return book
}
