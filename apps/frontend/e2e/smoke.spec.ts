import { expect, test } from '@playwright/test'

/**
 * End-to-end checks against the real frontend and the backend behind its `/api` proxy.
 *
 * These assert what a browser sees — SSR/hydrated DOM and live API responses — which the
 * unit tests in `test/` cannot: they have no Nuxt instance and no server.
 */

test.describe('home page', () => {
  test('is readable without JavaScript', async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false })
    const page = await context.newPage()
    await page.goto('/')

    await expect(page).toHaveTitle(/starter-monorepo/)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    // The site's own, as this page has none.
    await expect(page.locator('meta[name=description]')).toHaveAttribute('content', /\w+/)
    await context.close()
  })

  test('hydrates without a mismatch, then switches to the saved language', async ({ page, context, baseURL }) => {
    const mismatches: string[] = []
    page.on('console', message => /hydration/i.test(message.text()) && mismatches.push(message.text()))
    await context.addCookies([
      { name: 'user-locale', value: 'fr', url: baseURL! },
    ])
    await page.goto('/')

    await expect(page.locator('html')).toHaveAttribute('lang', 'fr-FR', { timeout: 30_000 })
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    expect(mismatches).toEqual([])
  })

  test('reaches the backend through the same-origin /api proxy', async ({ page }) => {
    // The proxy is the production shape (static frontend + backend on one origin), so a
    // failure here means the frontend cannot talk to the API the way it will when deployed.
    const response = await page.request.get('/api/dummy/hello')

    expect(response.status()).toBe(200)
    expect(await response.text()).toContain('Hello from')
  })

  test('serves the OpenAPI docs the backend publishes under the public prefix', async ({ page }) => {
    const spec = await page.request.get('/api/openapi/spec.json')

    expect(spec.status()).toBe(200)
    const body = await spec.json() as { paths?: Record<string, unknown> }
    expect(body.paths).toHaveProperty('/api')

    await page.goto('/api/openapi/ui')
    await expect(page).toHaveTitle(/starter-monorepo/)
  })
})

test.describe('language', () => {
  test.use({ locale: 'vi-VN' })

  test('is the browser\'s for a first visit, and is not saved', async ({ page, context }) => {
    await page.goto('/')

    await expect(page.locator('html')).toHaveAttribute('lang', 'vi-VN', { timeout: 30_000 })
    await expect(page.locator('html')).not.toHaveClass(/locale-pending/)
    await expect(page.getByRole('link', { name: 'Kiểm tra' })).toBeVisible()
    expect((await context.cookies()).map(cookie => cookie.name)).not.toContain('user-locale')
  })

  test('stays the chosen one when the browser\'s loads slowly', async ({ page, context }) => {
    // Longer than the page stays hidden for it.
    await page.route('**/_locales/**/vi/**', async (route) => {
      await new Promise(resolve => setTimeout(resolve, 8000))
      await route.continue()
    })
    const loaded = page.waitForResponse(/_locales\/.*\/vi\//, { timeout: 60_000 })
    await page.goto('/')
    await expect(page.locator('html')).not.toHaveClass(/locale-pending/, { timeout: 30_000 })
    await page.getByRole('button', { name: 'Language' }).click()
    await page.getByRole('menuitem', { name: 'Español' }).click()
    await expect(page.locator('html')).toHaveAttribute('lang', 'es-ES')

    await loaded
    await page.waitForTimeout(1000)
    await expect(page.locator('html')).toHaveAttribute('lang', 'es-ES')
    expect(await context.cookies()).toContainEqual(expect.objectContaining({ name: 'user-locale', value: 'es' }))
  })

  test('is the chosen one from then on', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('html')).toHaveAttribute('lang', 'vi-VN', { timeout: 30_000 })
    await page.getByRole('button', { name: 'Ngôn ngữ' }).click()
    await page.getByRole('menuitem', { name: 'English' }).click()
    await expect(page.locator('html')).toHaveAttribute('lang', 'en-US')

    await page.reload()
    // Only the browser shows it, so the page is past the point where it would switch.
    await expect(page.getByRole('button', { name: 'system' })).toBeVisible({ timeout: 30_000 })
    await expect(page.locator('html')).toHaveAttribute('lang', 'en-US')
    await expect(page.getByRole('link', { name: 'Test', exact: true })).toBeVisible()
  })
})

test('the header comes back when the keyboard reaches it', async ({ page }) => {
  await page.goto('/')
  const home = page.getByRole('link', { name: 'Home', exact: true })
  await page.getByRole('button', { name: 'system' }).waitFor({ timeout: 30_000 })
  await page.evaluate(() => window.scrollTo(0, 600))
  await expect(home).not.toBeInViewport()

  // "Skip to content", the logo, "Home"
  for (let presses = 0; presses < 3; presses++)
    await page.keyboard.press('Tab')
  await expect(home).toBeFocused()
  await expect(home).toBeInViewport({ ratio: 1 })
})

test.describe('routing', () => {
  test('answers a missing page with a 404 page, in the saved language', async ({ page, context, baseURL }) => {
    await context.addCookies([
      { name: 'user-locale', value: 'fr', url: baseURL! },
    ])
    const response = await page.goto('/definitely-not-a-real-page')

    expect(response?.status()).toBe(404)
    await expect(page.getByRole('heading', { name: 'Page introuvable' })).toBeVisible({ timeout: 30_000 })
    await expect(page).toHaveTitle(/^Page introuvable .+ starter-monorepo$/)

    await page.getByRole('link', { name: 'Retour à l\'accueil' }).click()
    await expect(page).toHaveURL(`${baseURL}/`)
    await expect(page.getByRole('link', { name: 'Accueil', exact: true })).toBeVisible()
  })

  test('shows a missing page in the browser\'s language', async ({ browser, baseURL }) => {
    const context = await browser.newContext({ locale: 'fr-CA', baseURL, ignoreHTTPSErrors: true })
    const page = await context.newPage()
    await page.goto('/definitely-not-a-real-page')

    await expect(page.getByRole('heading', { name: 'Page introuvable' })).toBeVisible({ timeout: 30_000 })
    await expect(page).toHaveTitle(/^Page introuvable .+ starter-monorepo$/)
    await context.close()
  })

  test('keeps the API 404 plain text, so a missing endpoint is distinguishable from a page', async ({ page }) => {
    const response = await page.request.get('/api/definitely-not-a-real-endpoint')

    expect(response.status()).toBe(404)
    expect(await response.text()).toBe('four-o-four')
  })
})
