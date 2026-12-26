import { expect, test } from '@playwright/test'

test('a failed sign-in is said in the saved language, once, and can be tried again', async ({ page, context, baseURL }) => {
  await context.addCookies([
    { name: 'user-locale', value: 'fr', url: baseURL! },
  ])
  await page.route(/\/api\/auth\/login/, route => route.fulfill({ body: 'WorkOS' }))
  await page.goto('/test?a=1&signIn=failed#app-body')

  const notice = page.locator('[data-sonner-toast]')
  await expect(notice).toContainText('La connexion n\'a pas abouti', { timeout: 30_000 })
  await expect(page).toHaveURL(`${baseURL}/test?a=1#app-body`)

  const request = page.waitForRequest(/\/api\/auth\/login/)
  await notice.getByRole('button', { name: 'Réessayer' }).click()
  expect(new URL((await request).url()).searchParams.get('path')).toBe('/test?a=1#app-body')
})
