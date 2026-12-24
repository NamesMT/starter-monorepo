import { expect, test } from '@playwright/test'

test.describe('toasts', () => {
  test.use({
    viewport: { width: 390, height: 800 },
  })

  // Set `E2E_BASE_URL` to a deployed site to cover the production bundle, where a second copy of
  // `vue-sonner` would leave the toaster empty.
  test('shows the hint when the chat menu is first opened', async ({ page }) => {
    await page.goto('/chat')
    await page.getByRole('button', { name: 'Toggle Sidebar' }).first().click({ timeout: 30_000 })

    await expect(page.locator('[data-sonner-toast]')).toBeVisible()
  })
})
