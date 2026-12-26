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

test('keys from before get an owner, who is asked about them at sign-out', async ({ page }) => {
  await page.route('**/api/auth/authState', route => route.fulfill({
    json: {
      configured: true,
      userAuth: {
        id: 'ann',
        fullName: 'Ann',
        initials: 'A',
        permissions: [],
      },
      tokens: { accessToken: 'a.b.c' },
    },
  }))
  await page.route('**/api/auth/logout', route => route.fulfill({ body: 'signed out' }))
  const storage = () => page.evaluate(() => new Promise<string>((resolve, reject) => {
    const open = indexedDB.open('keyval-store')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const all = open.result.transaction('keyval').objectStore('keyval').getAll()
      all.onsuccess = () => resolve(JSON.stringify(all.result))
    }
  }))

  await page.goto('/')
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open('keyval-store')
    open.onerror = () => reject(open.error)
    open.onupgradeneeded = () => open.result.createObjectStore('keyval')
    open.onsuccess = () => {
      const transaction = open.result.transaction('keyval', 'readwrite')
      transaction.objectStore('keyval').put({
        selectedAgent: 'openai/m',
        providers: {
          openai: {
            enabled: true,
            apiKey: 'sk-mine-0123456789',
            models: {
              m: { enabled: true },
            },
          },
          groq: { enabled: true, apiKey: 'not-mine-0123456789', models: {} },
        },
      }, 'chat/agentsSettings')
      transaction.oncomplete = () => {
        open.result.close()
        resolve()
      }
    }
  }))

  await page.goto('/chat')
  const unclaimed = page.getByRole('alertdialog', { name: 'Which of these API keys are yours?' })
  const notConfigured = page.getByText('Chat is not set up on this site yet.')
  await expect(unclaimed.or(notConfigured)).toBeVisible({ timeout: 30_000 })
  test.skip(!process.env.CI && await notConfigured.isVisible(), 'The site runs without Convex')
  await unclaimed.getByRole('switch', { name: 'OpenAI' }).click()
  await unclaimed.getByRole('button', { name: 'Keep mine' }).click()
  await expect(unclaimed).toBeHidden()
  await expect.poll(storage).not.toContain('not-mine')
  expect(await storage()).toContain('sk-mine')

  // Also on a page without the chat.
  await page.goto('/')
  const signOut = page.getByRole('button', { name: 'Sign-out' })
  const question = page.getByRole('alertdialog', { name: 'Also remove your API keys?' })
  await signOut.click()
  await question.getByRole('button', { name: 'Cancel' }).click()
  await expect(question).toBeHidden()

  await signOut.click()
  await question.getByRole('button', { name: 'Remove and sign out' }).click()
  await expect(page.getByText('signed out')).toBeVisible()
  await page.goto('/')
  expect(await storage()).not.toContain('sk-mine')
})

test('a custom provider\'s key is confirmed for its address, and asked again for another', async ({ page }) => {
  await page.goto('/chat')
  const menu = page.getByRole('button', { name: 'Toggle Sidebar' }).first()
  const notConfigured = page.getByText('Chat is not set up on this site yet.')
  await expect(menu.or(notConfigured)).toBeVisible({ timeout: 30_000 })
  test.skip(!process.env.CI && await notConfigured.isVisible(), 'The site runs without Convex')
  await page.keyboard.press('Control+g')
  await page.getByRole('button', { name: 'Add custom provider' }).click()

  const key = page.getByLabel('API Key', { exact: true })
  const address = page.getByLabel('Base URL')
  await address.fill('https://api.example.com')
  await key.fill('sk-0123456789abcd')
  await page.getByRole('button', { name: 'Save key' }).click()
  const question = page.getByRole('alertdialog', { name: 'Send your key to this address?' })
  await expect(question).toContainText('https://api.example.com/v1/chat/completions')
  await question.getByRole('button', { name: 'Save key' }).click()
  await expect(page.getByText('••••abcd is kept until you reload this page.')).toBeVisible()
  await expect(key).toBeHidden()

  await address.fill('https://other.example.com')
  await expect(page.getByText('The address changed.')).toBeVisible()
  await expect(key).toHaveValue('')

  await address.fill('https://api.example.com')
  await page.getByRole('button', { name: 'Remove key' }).click()
  await expect(key).toBeVisible()
})

test('a share link asks for its thread and opens the chat', async ({ page }) => {
  const asked = new Promise<string>((resolve) => {
    page.routeWebSocket(/convex\.cloud/, socket => socket.onMessage((message) => {
      if (String(message).includes('threads:get'))
        resolve(String(message))
    }))
    page.route(/convex\.cloud\/api\/query/, async (route) => {
      resolve(route.request().postData()!)
      await route.fulfill({
        json: { status: 'error', errorMessage: 'not found' },
      })
    })
  })
  await page.goto('/chat/shared-thread?lockerKey=its-key')
  const notConfigured = page.getByText('Chat is not set up on this site yet.')
  if (!process.env.CI && await notConfigured.waitFor({ timeout: 3000 }).then(() => true, () => false))
    test.skip(true, 'The site runs without Convex')

  expect(await asked).toContain('its-key')
  await expect(page.getByText('Something went wrong')).toBeHidden()
})
