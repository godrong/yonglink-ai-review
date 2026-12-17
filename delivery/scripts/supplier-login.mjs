// 从用户可见的模拟登录入口进入，不再依赖送货单里的身份切换。
export async function login(page, id = 'S002') {
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  await page.locator('.spShell, .spLogin').first().waitFor()
  if (await page.locator('.spShell').count()) {
    if ((await page.locator('.spShell').getAttribute('data-supplier')) === id) return
    await click('退出登录')
  }
  await page.getByLabel('供应商账号').fill(id)
  await click('登录')
  await page.locator('.spShell[data-supplier="' + id + '"]').waitFor()
}
