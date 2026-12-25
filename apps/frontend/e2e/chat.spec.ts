import process from 'node:process'
import { expect, test } from '@playwright/test'

test.describe('toasts', () => {
  test.use({
    viewport: { width: 390, height: 800 },
  })

  // Set `E2E_BASE_URL` to a deployed site to cover the production bundle, where a second copy of
  // `vue-sonner` would leave the toaster empty.
  test('shows the hint when the chat menu is first opened', async ({ page }) => {
    await page.goto('/chat')
    const menu = page.getByRole('button', { name: 'Toggle Sidebar' }).first()
    const notConfigured = page.getByText('Chat is not set up on this site yet.')
    await expect(menu.or(notConfigured)).toBeVisible({ timeout: 30_000 })
    test.skip(!process.env.CI && await notConfigured.isVisible(), 'The site runs without Convex')
    await menu.click()

    await expect(page.locator('[data-sonner-toast]')).toBeVisible()
  })
})

test('a page without prerendered content has the browser\'s language, without saving it', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ locale: 'vi-VN', baseURL, ignoreHTTPSErrors: true })
  const page = await context.newPage()
  await page.goto('/chat')

  await expect(page.locator('html')).toHaveAttribute('lang', 'vi-VN', { timeout: 30_000 })
  expect((await context.cookies()).map(cookie => cookie.name)).not.toContain('user-locale')
  await context.close()
})
