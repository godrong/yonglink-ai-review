import { defineConfig } from 'vite'
export default defineConfig({
  server: { proxy: { '/api': process.env.API_URL || 'http://127.0.0.1:8787' } },
  // 供应商的手机页单独打包，里面没有内部页面
  base: process.env.SUPPLIER_PHONE ? './' : '/',
  build: process.env.SUPPLIER_PHONE ? { rollupOptions: { input: 'phone.html' } } : {},
})
