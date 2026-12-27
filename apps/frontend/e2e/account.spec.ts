import type { Page } from '@playwright/test'
import type { Id } from 'backend-convex/convex/_generated/dataModel'
import type { AddressInfo } from 'node:net'
import { createServer } from 'node:http'
import process from 'node:process'
import { expect, test } from '@playwright/test'
import { api } from 'backend-convex/convex/_generated/api.js'
import { ConvexHttpClient } from 'convex/browser'
import { PROVIDER_PORT } from '../playwright.account.config'

/** Runs with `pnpm -F=frontend test:e2e:account`: real sign-in, API, Convex and storage. Only the AI provider is played. */

const API_KEY = 'sk-account-test-abcd-wxyz'
const ANSWER = 'An answer only for this account.'

/** An OpenAI-compatible provider. Notes the keys it is called with. */
async function startProvider() {
  const keys: (string | undefined)[] = []
  const server = createServer((request, response) => {
    keys.push(request.headers.authorization)
    response.setHeader('Content-Type', 'text/event-stream')
    for (const delta of [
      { role: 'assistant', content: ANSWER },
      {},
    ]) {
      response.write(`data: ${JSON.stringify({
        id: '1',
        object: 'chat.completion.chunk',
        created: 1,
        model: 'm',
        choices: [
          {
            index: 0,
            delta,
            finish_reason: delta.content
              ? null
              : 'stop',
          },
        ],
      })}\n\n`)
    }
    response.end('data: [DONE]\n\n')
  })
  await new Promise<void>((resolve, reject) => server.once('error', reject).listen(PROVIDER_PORT, '127.0.0.1', resolve))
  return {
    keys,
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    [Symbol.dispose]: () => { server.close() },
  }
}

/** Signs in as someone new, so that earlier runs change nothing. */
async function signInAsNew(page: Page, name: string) {
  const email = `${name}-${Date.now()}@example.com`
  const created = await page.request.post(`${process.env.WORKOS_API_URL}/user_management/users`, {
    headers: { Authorization: `Bearer ${process.env.WORKOS_API_KEY}` },
    data: { email, first_name: name },
  })
  expect(created.ok()).toBe(true)

  await page.goto('/')
  await page.getByRole('button', { name: 'Sign-in' }).click()
  await page.waitForURL(/\/user_management\/|workos/)
  expect(page.url(), 'the backend on this address does not use the emulator: stop it, or start it with `pnpm run dev:auth`')
    .toContain(process.env.WORKOS_API_URL)
  await page.getByLabel('Email').fill(email)
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByRole('button', { name: 'Sign-out' })).toBeVisible({ timeout: 30_000 })
}

/** Asks Convex as the person who is signed in. */
async function convexAs(page: Page) {
  const { tokens } = await (await page.request.get('/api/auth/authState')).json()
  const client = new ConvexHttpClient(process.env.CONVEX_URL!)
  client.setAuth(tokens.accessToken)
  return client
}

/** Everything the site keeps in the browser. */
async function storage(page: Page) {
  return await page.evaluate(async () => {
    const entries: unknown[] = [
      Object.entries(localStorage),
      Object.entries(sessionStorage),
    ]
    const settle = <T>(request: IDBRequest<T>) => new Promise<T>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    for (const { name } of await indexedDB.databases()) {
      const database = await settle(indexedDB.open(name!))
      for (const store of database.objectStoreNames) {
        const objects = database.transaction(store).objectStore(store)
        entries.push(await settle(objects.getAllKeys()), await settle(objects.getAll()))
      }
      database.close()
    }
    return JSON.stringify(entries)
  })
}

async function send(page: Page, text: string) {
  await page.getByLabel('Type your message here...').fill(text)
  await page.getByRole('button', { name: 'Send message' }).click()
}

test('an account keeps its thread and API key, takes both along at sign-out, and shows neither to the next person', async ({ page, browser, baseURL }) => {
  test.setTimeout(180_000)
  using provider = await startProvider()
  const question = 'A question only for this account?'

  await signInAsNew(page, 'ann')
  await page.goto('/chat')

  await test.step('save an API key', async () => {
    await page.getByLabel('Type your message here...').waitFor({ timeout: 30_000 })
    await page.keyboard.press('Control+g')
    await page.getByRole('button', { name: 'Add custom provider' }).click()
    await page.getByLabel('Name', { exact: true }).fill('Local')
    await page.getByLabel('Base URL').fill(provider.url)
    await page.getByLabel('API Key', { exact: true }).fill(API_KEY)
    await page.getByRole('button', { name: 'Save key' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Save key' }).click()
    await expect(page.getByText('••••wxyz is saved until')).toBeVisible()
    await page.getByPlaceholder('Add a model id').fill('test-model')
    await page.getByRole('button', { name: 'Add', exact: true }).click()
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
  })

  let streamUrl: string
  await test.step('make a thread', async () => {
    await page.getByRole('button', { name: 'auto/free' }).click()
    await page.getByRole('menuitemradio', { name: 'test-model' }).click()
    const request = page.waitForRequest('**/api/chat/stream')
    await send(page, question)
    streamUrl = (await request).url()
    await expect(page.getByRole('log').getByText(ANSWER)).toBeVisible({ timeout: 30_000 })
  })
  await expect(page).toHaveURL(/\/chat\/\w+/)
  const threadId = page.url().split('/').at(-1) as Id<'threads'>

  await test.step('both are there after a reload', async () => {
    await page.reload()
    await expect(page.getByRole('log').getByText(ANSWER)).toBeVisible({ timeout: 30_000 })
    await send(page, 'Once more')
    await expect(page.getByRole('log').getByText(ANSWER)).toHaveCount(2, { timeout: 30_000 })
    expect(provider.keys).toEqual([`Bearer ${API_KEY}`, `Bearer ${API_KEY}`])
  })

  await test.step('a link for reading shows it to a guest, who cannot change it', async () => {
    await page.getByRole('button', { name: 'Thread options' }).first().press('Enter')
    await page.getByRole('menuitem', { name: 'Share thread' }).click()
    await page.getByRole('button', { name: 'Confirm' }).click()
    const link = await page.getByRole('alertdialog').getByRole('textbox').inputValue()
    const lockerKey = new URL(link).searchParams.get('lockerKey')!
    expect(lockerKey).toMatch(/^view_/)
    await page.keyboard.press('Escape')

    const context = await browser.newContext({ baseURL, ignoreHTTPSErrors: true })
    const guestPage = await context.newPage()
    await guestPage.goto(link)
    await expect(guestPage.getByRole('log').getByText(ANSWER)).toHaveCount(2, { timeout: 30_000 })
    await expect(guestPage.getByText('You can only read this thread.')).toBeVisible()
    await expect(guestPage.getByRole('button', { name: 'Regenerate' })).toHaveCount(0)
    await context.close()

    const guest = new ConvexHttpClient(process.env.CONVEX_URL!)
    const access = { threadId, lockerKey }
    await expect(guest.mutation(api.threads.rename, { ...access, title: 'Mine' })).rejects.toThrow('not authorized')
    const refused = await page.request.post(streamUrl, {
      data: {
        ...access,
        provider: 'hosted',
        model: 'auto/free',
        content: 'Hello',
      },
    })
    expect(await refused.text()).toContain('not authorized')
    expect(await guest.query(api.messages.countByThread, access)).toBe(4)
  })

  // Shows that the checks below look for the right things.
  expect(await (await convexAs(page)).query(api.threads.get, { threadId })).toMatchObject({ _id: threadId })
  const before = await storage(page)
  for (const kept of [threadId, question, 'sealedKey'])
    expect(before).toContain(kept)
  expect(before).not.toContain(API_KEY)

  await test.step('sign out', async () => {
    await page.goto('/')
    await page.getByRole('button', { name: 'Sign-out' }).click()
    await page.getByRole('button', { name: 'Remove and sign out' }).click()
    // WorkOS sends people back to the site, the emulator does not.
    await page.waitForURL(`${process.env.WORKOS_API_URL}/**`)
    await page.goto('/chat')
    await expect(page.getByText('No chats yet.')).toBeVisible({ timeout: 30_000 })
    const after = await storage(page)
    for (const gone of [
      threadId,
      question,
      'sealedKey',
      'wxyz',
    ])
      expect(after).not.toContain(gone)
  })

  await test.step('the next person sees nothing of it', async () => {
    await signInAsNew(page, 'bob')
    await page.goto('/chat')
    await expect(page.getByText('No chats yet.')).toBeVisible({ timeout: 30_000 })
    const bob = await convexAs(page)
    expect(await bob.query(api.threads.listByUser, {})).toEqual([])
    await expect(bob.query(api.threads.get, { threadId })).rejects.toThrow('not authorized')
    await expect(bob.query(api.messages.listByThread, { threadId })).rejects.toThrow('not authorized')

    await page.goto(`/chat/${threadId}`)
    await page.waitForLoadState('networkidle')
    await expect(page.getByText(ANSWER)).toHaveCount(0)
    expect(await storage(page)).not.toContain(question)
  })
})
