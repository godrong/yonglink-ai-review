// 离线单文件用哈希地址，线上和本机服务用普通路径。
export const standalone = document.documentElement.hasAttribute('data-standalone')
export function pageHref(page: string, id = '') {
  return (standalone ? '#/' : '/') + page + (id ? '?id=' + encodeURIComponent(id) : '')
}
