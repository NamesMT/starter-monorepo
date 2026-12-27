import type { Locator, Page } from '@playwright/test'
import { Buffer } from 'node:buffer'
import process from 'node:process'
import { expect, test } from '@playwright/test'
import { expectAccessible } from './axe'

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

/** The parts of Convex and of the chat endpoint that the page needs, with replies that a test writes itself. */
async function openChat(page: Page, path: string, { userId, takesFiles = false, stored = {}, threads = ['a', 'b'], messages = {}, answers: ownAnswers }: {
  userId?: string
  /** Selects a model that takes files. */
  takesFiles?: boolean
  /** What the browser has from before: `database` in IndexedDB, `texts` in `localStorage`. */
  stored?: { database?: Record<string, unknown>, texts?: Record<string, string> }
  threads?: string[]
  /** Stored messages, by thread. */
  messages?: Record<string, object[]>
  /** Of other Convex functions, by path. */
  answers?: Record<string, (args: any) => unknown>
} = {}) {
  const user = { id: userId as string | undefined }
  await page.route('**/api/auth/authState', route => route.fulfill({
    json: {
      configured: true,
      userAuth: user.id
        ? {
            id: user.id,
            fullName: user.id,
            initials: 'A',
            permissions: [],
          }
        : null,
      tokens: user.id
        ? { accessToken: 'a.b.c' }
        : null,
    },
  }))
  await page.route('**/api/auth/logout', route => route.fulfill({ body: 'signed out' }))
  await page.addInitScript(() => {
    const requests: object[] = []
    const chat = { requests, status: 200, streams: [] as ReadableStreamDefaultController[] }
    Object.assign(window, { chat })
    const realFetch = window.fetch
    window.fetch = async (input, init) => {
      if (!String(input).endsWith('/api/chat/stream'))
        return realFetch(input, init)

      requests.push(JSON.parse(init!.body as string))
      if (chat.status !== 200)
        return new Response(JSON.stringify({ message: 'Refused' }), { status: chat.status })
      return new Response(new ReadableStream({
        start: (controller) => {
          chat.streams.push(controller)
          init!.signal!.addEventListener('abort', () => controller.error(new DOMException('Aborted', 'AbortError')))
        },
      }))
    }
  })

  const answers: Record<string, (args: any) => unknown> = {
    'threads:listBySessionId': () => threads.map((id, index) => ({
      _id: id,
      _creationTime: 1,
      title: `Thread ${id}`,
      timestamp: threads.length - index,
      userId: user.id,
    })),
    'threads:create': () => ({ threadId: 'created', lockerKey: 'key' }),
    'messages:listByThread': ({ threadId }) => messages[threadId] ?? [],
    'messages:countByThread': ({ threadId }) => messages[threadId]?.length ?? 0,
    'files:generateUploadUrl': () => 'https://example-animal-123.convex.cloud/upload',
  }
  answers['threads:listByUser'] = answers['threads:listBySessionId']!
  Object.assign(answers, ownAnswers)
  const answer = (udfPath: string, [args]: unknown[]) => answers[udfPath]?.(args) ?? null
  await page.route('**/upload', route => route.fulfill({
    json: { storageId: 'stored' },
    headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' },
  }))
  await page.routeWebSocket(/convex\.cloud/, (socket) => {
    let mutations = 0n
    let version = { querySet: 0, identity: 0, ts: 'AAAAAAAAAAA=' }
    function advance(change: Partial<typeof version>, modifications: object[] = []) {
      const startVersion = version
      version = {
        ...version,
        ...change,
      }
      socket.send(JSON.stringify({
        type: 'Transition',
        startVersion,
        endVersion: version,
        modifications,
      }))
    }
    socket.onMessage((data) => {
      const message = JSON.parse(String(data))
      const { type, requestId, udfPath, args } = message
      if (type === 'Authenticate')
        advance({ identity: message.baseVersion + 1 })
      if (type === 'ModifyQuerySet') {
        advance({ querySet: message.newVersion }, message.modifications.map((query: any) => query.type === 'Add'
          ? {
              type: 'QueryUpdated',
              queryId: query.queryId,
              value: answer(query.udfPath, query.args),
              logLines: [],
              journal: null,
            }
          : { type: 'QueryRemoved', queryId: query.queryId }))
      }
      if (type === 'Mutation' || type === 'Action') {
        const timestamp = Buffer.alloc(8)
        timestamp.writeBigUInt64LE(++mutations)
        const ts = timestamp.toString('base64')
        socket.send(JSON.stringify({
          type: `${type}Response`,
          requestId,
          success: true,
          result: answer(udfPath, args),
          ts,
          logLines: [],
        }))
        // Only then a mutation is done.
        advance({ ts })
      }
    })
  })

  if (takesFiles) {
    stored.database = {
      ...stored.database,
      'chat/agentsSettings': {
        selectedAgent: 'custom:x/a-model-with-a-long-name',
        providers: {
          'custom:x': {
            enabled: true,
            custom: { type: 'openai', baseURL: 'https://api.example.com' },
            models: {
              'a-model-with-a-long-name': {
                enabled: true,
                attachments: ['text/plain'],
              },
            },
          },
        },
      },
    }
  }
  if (stored.database || stored.texts) {
    await page.route('**/blank', route => route.fulfill({ contentType: 'text/html', body: '' }))
    await page.goto('/blank')
    await page.evaluate(({ database = {}, texts }) => new Promise<void>((resolve) => {
      Object.assign(localStorage, texts)
      const open = indexedDB.open('keyval-store')
      open.onupgradeneeded = () => open.result.createObjectStore('keyval')
      open.onsuccess = () => {
        const transaction = open.result.transaction('keyval', 'readwrite')
        for (const [key, value] of Object.entries(database))
          transaction.objectStore('keyval').put(value, key)
        transaction.oncomplete = () => {
          open.result.close()
          resolve()
        }
      }
    }), stored)
  }

  const composer = page.getByRole('textbox', { name: 'Type your message here' })
  await page.goto(path)
  const notConfigured = page.getByText('Chat is not set up on this site yet.')
  await expect(composer.or(notConfigured)).toBeVisible({ timeout: 30_000 })
  test.skip(!process.env.CI && await notConfigured.isVisible(), 'The site runs without Convex')

  return {
    user,
    composer,
    log: page.getByRole('log'),
    sendButton: page.getByRole('button', { name: 'Send message' }),
    stopButton: page.getByRole('button', { name: 'Stop generating' }),
    attach: (name: string) => page.locator('input[type=file]').setInputFiles({
      name,
      mimeType: 'text/plain',
      buffer: Buffer.from(name),
    }),
    link: (id: string) => page.getByRole('link', { name: `Thread ${id}` }),
    openThread: async (id: string) => {
      await page.getByRole('link', { name: `Thread ${id}` }).click()
      await expect(page).toHaveURL(new RegExp(`/chat/${id}$`))
    },
    /** What was sent to the server, in order. */
    sent: () => page.evaluate(() => (window as any).chat.requests.map(({ threadId, content, attachments = [] }: any) =>
      [
        threadId,
        content,
        ...attachments.map((file: any) => file.name),
      ].join(': '))) as Promise<string[]>,
    answerWith: (status: number) => page.evaluate((status) => { (window as any).chat.status = status }, status),
    /** Writes to a reply, and `end` closes it as the server does. */
    reply: (index: number, text: string, { end = false, error = '' } = {}) => page.evaluate(([index, text, end, error]) => {
      const stream = (window as any).chat.streams[index]
      const send = (chunk: object) => stream.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(chunk)}\n\n`))
      send({ type: 'text-delta', delta: text })
      if (error)
        send({ type: 'error', errorText: error })
      if (end) {
        send({ type: 'finish' })
        send({
          type: 'message-metadata',
          messageMetadata: {
            discarded: false,
            ...error && {
              error: { code: 'key', detail: error },
            },
          },
        })
        stream.close()
      }
    }, [index, text, end, error] as const),
  }
}

test.describe('an input method (IME)', () => {
  /** Enter or Escape as an input method gets it, and right after it in Safari, which ends the composition first. */
  async function pressWhileComposing(field: Locator, key: string) {
    await field.evaluate((element, key) => {
      const press = (init: object) => element.dispatchEvent(new KeyboardEvent('keydown', {
        key,
        bubbles: true,
        cancelable: true,
        ...init,
      }))
      element.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }))
      press({ isComposing: true })
      press({ keyCode: 229 })
      element.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }))
      press({ keyCode: 13 })
    }, key)
  }

  test('does not send the message or the search', async ({ page }) => {
    const chat = await openChat(page, '/chat/a')
    await chat.composer.fill('nihao')
    await pressWhileComposing(chat.composer, 'Enter')
    await page.waitForTimeout(300)
    expect(await chat.sent()).toEqual([])
    await expect(chat.composer).toHaveValue('nihao')

    await page.keyboard.press('Control+k')
    for (const text of ['no such thread', 'Thread b']) {
      const search = page.getByRole('dialog').getByRole('textbox')
      await search.fill(text)
      await pressWhileComposing(search, 'Enter')
      await pressWhileComposing(search, 'Escape')
      await page.waitForTimeout(300)
      await expect(search).toHaveValue(text)
    }
    await expect(page).toHaveURL(/\/chat\/a$/)
    await page.getByRole('dialog').getByRole('textbox').press('Enter')
    await expect(page).toHaveURL(/\/chat\/b$/)

    await chat.openThread('a')
    await chat.composer.press('Enter')
    await expect.poll(chat.sent).toEqual(['a: nihao'])
  })

  test('neither saves nor closes an edited message', async ({ page }) => {
    const chat = await openChat(page, '/chat/a', {
      messages: {
        a: [
          {
            _id: 'm1',
            _creationTime: 1,
            threadId: 'a',
            role: 'user',
            parts: [
              { type: 'text', text: 'Question' },
            ],
          },
        ],
      },
    })
    await chat.log.getByRole('article').hover()
    await page.getByRole('button', { name: 'Edit message' }).click()
    const editor = chat.log.getByRole('textbox')
    await editor.fill('Changed')
    await pressWhileComposing(editor, 'Enter')
    await pressWhileComposing(editor, 'Escape')
    await page.waitForTimeout(300)
    await expect(editor).toHaveValue('Changed')
    expect(await chat.sent()).toEqual([])

    await editor.press('Enter')
    await expect.poll(chat.sent).toEqual(['a: Changed'])
  })
})

test('a reply is followed only while the reader is at the bottom', async ({ page }) => {
  // Smooth scrolling takes its time.
  test.slow()
  const chat = await openChat(page, '/chat/a')
  await chat.composer.fill('Tell me a lot')
  await chat.composer.press('Enter')
  await expect(chat.stopButton).toBeVisible()

  const lines = (count: number) => Array.from({ length: count }, (_, index) => `Line ${index}\n\n`).join('')
  const scroller = page.locator('div:has(> div > div > [role=log])').last()
  const position = () => scroller.evaluate(({ scrollTop, scrollHeight, clientHeight }) => ({
    top: Math.round(scrollTop),
    gap: Math.round(scrollHeight - clientHeight - scrollTop),
  }))
  const gap = async () => (await position()).gap
  /** Waits until a smooth scroll is over. */
  async function settle() {
    let last = -1
    await expect.poll(async () => {
      const { top } = await position()
      const isStill = top === last
      last = top
      return isStill
    }, {
      intervals: [500],
    }).toBe(true)
  }
  async function grow(count = 10) {
    const { height } = (await chat.log.boundingBox())!
    await chat.reply(0, lines(count))
    await expect.poll(async () => (await chat.log.boundingBox())!.height).toBeGreaterThan(height + 100)
    await settle()
  }

  await grow(30)
  await expect.poll(gap).toBeLessThan(5)

  await scroller.hover()
  await page.mouse.wheel(0, -700)
  await settle()
  // Down again, but still far from the end.
  await page.mouse.wheel(0, 120)
  await settle()
  const { top } = await position()
  await grow()
  expect((await position()).top).toBe(top)

  await page.getByRole('button', { name: 'Scroll to bottom' }).click()
  await expect.poll(gap).toBeLessThan(5)
  await grow()
  await expect.poll(gap).toBeLessThan(5)

  // Even a little up counts.
  await scroller.hover()
  await page.mouse.wheel(0, -40)
  await settle()
  await grow()
  expect(await gap()).toBeGreaterThan(100)

  // And so does coming back by hand.
  await page.mouse.wheel(0, 5000)
  await settle()
  await grow()
  await expect.poll(gap).toBeLessThan(5)
})

test.describe('an unsent message', () => {
  test('stays with its thread, also after a reload, until it is sent', async ({ page }) => {
    const chat = await openChat(page, '/chat/a', { takesFiles: true })
    await chat.composer.fill('For a')
    await chat.attach('a.txt')
    await chat.openThread('b')
    await expect(chat.composer).toHaveValue('')
    await expect(page.getByText('a.txt')).toBeHidden()
    await chat.composer.fill('For b')

    await chat.openThread('a')
    await expect(chat.composer).toHaveValue('For a')
    await expect(page.getByText('a.txt')).toBeVisible()

    await page.reload()
    await expect(chat.composer).toHaveValue('For a')
    await chat.composer.press('Enter')
    await expect.poll(chat.sent).toEqual(['a: For a'])
    await expect(chat.composer).toHaveValue('')

    await chat.openThread('b')
    await expect(chat.composer).toHaveValue('For b')
    await page.reload()
    await expect(chat.composer).toHaveValue('For b')
    await chat.openThread('a')
    await expect(chat.composer).toHaveValue('')
  })

  test('moves along when it starts a thread, with its files', async ({ page }) => {
    const chat = await openChat(page, '/chat', { takesFiles: true })
    let isBroken = true
    await page.route('**/upload', route => isBroken
      ? route.abort()
      : route.fallback())
    await chat.composer.fill('First')
    await chat.attach('a.txt')
    await chat.composer.press('Enter')
    await expect(page.locator('[data-sonner-toast]')).toBeVisible()
    await expect(page).toHaveURL(/\/chat\/created$/)
    await expect(chat.composer).toHaveValue('First')

    isBroken = false
    await chat.composer.press('Enter')
    await expect.poll(chat.sent).toEqual(['created: First: a.txt'])
    await expect(chat.composer).toHaveValue('')
    await page.getByRole('link', { name: 'New Chat' }).click()
    await expect(page).toHaveURL(/\/chat$/)
    await expect(chat.composer).toHaveValue('')
  })

  test('is not replaced by a link or a search, and a refused one joins it', async ({ page }) => {
    const chat = await openChat(page, '/chat')
    await chat.composer.fill('Mine')
    await page.goto('/chat?sendMessage=From a link')
    await expect(chat.composer).toHaveValue('From a link\nMine')

    await chat.composer.fill('Mine')
    await chat.answerWith(400)
    await page.keyboard.press('Control+k')
    await page.getByRole('dialog').getByRole('textbox').fill('Searched')
    await page.getByRole('dialog').getByRole('textbox').press('Enter')
    await expect.poll(chat.sent).toEqual(['created: Searched'])
    await expect(page).toHaveURL(/\/chat\/created$/)
    await expect(chat.composer).toHaveValue('Searched')
    await page.reload()
    await expect(chat.composer).toHaveValue('Searched')
    await page.getByRole('link', { name: 'New Chat' }).click()
    await expect(chat.composer).toHaveValue('Mine')
  })

  test('is only for the account that wrote it, and goes when that signs out', async ({ page }) => {
    test.slow()
    const chat = await openChat(page, '/chat')
    const stored = () => page.evaluate(() => JSON.stringify(localStorage))
    await chat.composer.fill('Typed before signing in')
    chat.user.id = 'ann'
    await page.reload()
    await expect(chat.composer).toHaveValue('Typed before signing in')
    await chat.openThread('a')
    await chat.composer.fill('Secret of Ann')

    // Her session ends by itself.
    chat.user.id = undefined
    await page.reload()
    await expect(page.getByText('Login to enjoy more!')).toBeVisible()
    await expect(chat.composer).toHaveValue('')
    await chat.composer.fill('Of a guest')

    await page.goto('/chat')
    await expect(chat.composer).toHaveValue('')
    chat.user.id = 'bob'
    await page.goto('/chat/a')
    await expect(chat.composer).toHaveValue('Of a guest')
    expect(await stored()).toContain('Secret of Ann')

    chat.user.id = 'ann'
    await page.goto('/')
    await page.getByRole('button', { name: 'Sign-out' }).click()
    await expect(page.getByText('signed out')).toBeVisible()
    await page.goto('/blank')
    expect(await stored()).not.toContain('Secret of Ann')
    expect(await stored()).not.toContain('Typed before')
    expect(await stored()).toContain('Of a guest')
  })

  test('outlives a session that ends by itself, also with another tab open', async ({ page, context }) => {
    test.slow()
    const chat = await openChat(page, '/chat/a', {
      userId: 'ann',
      // Not yet: its answer could store the list again that both tabs have to drop.
      answers: {
        'threads:listBySessionId': () => null,
      },
    })
    const other = await openChat(await context.newPage(), '/chat/b', { userId: 'ann' })
    await chat.composer.fill('Ann\'s')
    await expect(page.getByRole('link', { name: 'Thread a' })).toBeVisible()

    chat.user.id = undefined
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    await expect(page.getByText('Login to enjoy more!')).toBeVisible()
    await expect(other.link('a')).toBeHidden()
    expect(await page.evaluate(() => ({ ...localStorage }))).toMatchObject({ 'chat/draft/account:ann/a': 'Ann\'s' })
  })

  test('goes when the account has no such thread any more', async ({ page }) => {
    const thread = (id: string) => ({
      _id: id,
      _creationTime: 1,
      title: `Thread ${id}`,
      timestamp: 1,
      userId: 'ann',
    })
    const chat = await openChat(page, '/chat/b', {
      userId: 'ann',
      threads: ['b'],
      stored: {
        database: {
          'chat/threads': ['a', 'b'].map(thread),
        },
        texts: { 'chat/draft/account:ann/a': 'For a', 'chat/draft/account:ann/b': 'For b' },
      },
    })
    await expect(chat.composer).toHaveValue('For b')
    await expect.poll(() => page.evaluate(() => JSON.stringify(localStorage))).not.toContain('For a')
    expect(await page.evaluate(() => JSON.stringify(localStorage))).toContain('For b')
  })

  test('goes with its thread', async ({ page }) => {
    const chat = await openChat(page, '/chat/a')
    await chat.composer.fill('For a')
    await chat.openThread('b')
    await page.getByRole('link', { name: 'Thread a' }).hover()
    await page.getByRole('button', { name: 'Delete Thread' }).first().click({
      modifiers: ['Shift'],
    })
    await expect(page.getByRole('link', { name: 'Thread a' })).toBeHidden()
    expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('For a')
  })
})

test('a removed thread stays removed, also with others in the list', async ({ page }) => {
  const guestThread = (id: string) => ({
    _id: id,
    _creationTime: 1,
    title: `Thread ${id}`,
    timestamp: 1,
    sessionId: 'before',
  })
  const chat = await openChat(page, '/chat', {
    threads: [],
    stored: {
      database: {
        'chat/threads': ['received', 'other'].map(guestThread),
        'chat/pinnedThreadIds': ['received', 'other'],
      },
      texts: { locker_received: 'key', received_received: '', locker_other: 'key' },
    },
  })
  const row = page.getByRole('listitem').filter({ hasText: 'Thread received' })
  await row.hover()
  await row.getByRole('button', { name: 'Thread options' }).click()
  await page.getByRole('menuitem', { name: 'Remove from my list' }).click()
  await page.getByRole('button', { name: 'Confirm' }).press('Enter')
  await expect(row).toBeHidden()
  await expect(chat.composer).toBeFocused()

  // The browser stores it a moment later, and a reload would be faster.
  await expect.poll(() => page.evaluate(() => new Promise((resolve) => {
    const open = indexedDB.open('keyval-store')
    open.onsuccess = () => {
      const all = open.result.transaction('keyval').objectStore('keyval').getAll()
      all.onsuccess = () => {
        open.result.close()
        resolve(JSON.stringify(all.result))
      }
    }
  }))).not.toContain('received')
  await page.reload()
  await expect(page.getByRole('link', { name: 'Thread other' })).toBeVisible()
  await expect(row).toBeHidden()
})

/** Written by `role`, which is also its text and id. */
function storedMessage(threadId: string, role: 'user' | 'assistant', extra = {}) {
  return {
    _id: role,
    _creationTime: 1,
    threadId,
    role,
    provider: 'hosted',
    model: 'any',
    parts: [
      { type: 'text', text: role },
    ],
    ...extra,
  }
}

for (const [saved, extra] of [
  ['was', {}],
  [
    'was not',
    { stoppedStreamId: 's1' },
  ],
] as const) {
  test(`a stopped reply that ${saved} saved does not hold back what waits for the next one`, async ({ page }) => {
    const chat = await openChat(page, '/chat/a', {
      messages: {
        a: [
          storedMessage('a', 'user'),
          storedMessage('a', 'assistant', { stoppedStreamId: 's1' }),
        ],
      },
      answers: {
        'messages:get': () => storedMessage('a', 'assistant', extra),
      },
    })
    await chat.log.getByRole('article').last().hover()
    await page.getByRole('button', { name: 'Regenerate' }).click()
    await expect(chat.stopButton).toBeVisible()
    await chat.composer.fill('Next')
    await chat.composer.press('Enter')
    await expect(chat.composer).toHaveValue('')
    await chat.reply(0, 'Better', { end: true })
    await expect.poll(chat.sent).toEqual(['a: ', 'a: Next'])
  })
}

test('a reply that still starts in another thread is no reason to refuse a regenerate', async ({ page }) => {
  const chat = await openChat(page, '/chat/a', {
    messages: {
      b: [
        storedMessage('b', 'user'),
        storedMessage('b', 'assistant'),
      ],
    },
  })
  await chat.composer.fill('First')
  await chat.composer.press('Enter')
  await expect.poll(chat.sent).toEqual(['a: First'])
  await chat.openThread('b')
  await chat.log.getByRole('article').last().hover()
  await page.getByRole('button', { name: 'Regenerate' }).click()
  await expect.poll(chat.sent).toEqual(['a: First', 'b: '])
  await chat.reply(1, 'Again', { end: true })
  await expect(chat.log).toContainText('Again')
})

test.describe('a message sent while a reply runs', () => {
  async function startReply(page: Page, options?: Parameters<typeof openChat>[2]) {
    const chat = await openChat(page, '/chat/a', options)
    const waiting = page.getByRole('group', { name: 'Sent when the reply ends' })
    await chat.composer.fill('First')
    await chat.sendButton.click()
    await expect(chat.stopButton).toBeVisible()
    await expect.poll(chat.sent).toEqual(['a: First'])
    return {
      ...chat,
      waiting,
      /** Sends one that has to wait. */
      async queue(text: string) {
        await chat.composer.fill(text)
        await chat.sendButton.click()
        await expect(waiting).toContainText(text)
        await expect(chat.composer).toHaveValue('')
      },
    }
  }

  for (const [device, viewport] of Object.entries({
    phone: { width: 360, height: 740 },
    desktop: { width: 1280, height: 720 },
  })) {
    test(`waits for its end, on a ${device}`, async ({ page }) => {
      await page.setViewportSize(viewport)
      const chat = await startReply(page, { takesFiles: true })
      await chat.attach('a.txt')
      await chat.queue('Second')
      await chat.queue('and third')
      await expect(chat.waiting).toContainText('a.txt')
      // Stop and Send both fit.
      const right = async (element: Locator) => {
        const { x, width } = (await element.boundingBox())!
        return x + width
      }
      expect(await right(chat.sendButton)).toBeLessThan(await right(page.locator('form', { has: chat.composer })))
      await chat.composer.fill('Not yet sent')
      await chat.reply(0, 'Answer')
      await expect(chat.log).toContainText('Answer')
      expect(await chat.sent()).toHaveLength(1)

      await chat.reply(0, ' done', { end: true })
      await expect.poll(chat.sent).toEqual(['a: First', 'a: Second\nand third: a.txt'])
      await expect(chat.waiting).toBeHidden()
      await expect(chat.composer).toHaveValue('Not yet sent')
      await expect(chat.log).toContainText('and third')
    })
  }

  test('can be edited, removed or sent at once', async ({ page }) => {
    const chat = await startReply(page)
    await chat.queue('Second')
    await chat.composer.fill('more')
    await chat.waiting.getByRole('button', { name: 'Edit message' }).click()
    await expect(chat.waiting).toBeHidden()
    await expect(chat.composer).toHaveValue('Second\nmore')
    await expect(chat.composer).toBeFocused()

    await chat.queue('Third')
    await chat.waiting.getByRole('button', { name: 'Remove message' }).press('Enter')
    await expect(chat.waiting).toBeHidden()
    await expect(chat.composer).toBeFocused()

    await chat.queue('Fourth')
    await chat.waiting.getByRole('button', { name: 'Send now' }).press('Enter')
    await expect.poll(chat.sent).toEqual(['a: First', 'a: Fourth'])
    await expect(chat.waiting).toBeHidden()
    await expect(chat.composer).toBeFocused()

    // Both have to end.
    await chat.queue('Fifth')
    await chat.reply(0, 'One', { end: true })
    await expect(chat.log).toContainText('One')
    await page.waitForTimeout(300)
    expect(await chat.sent()).toHaveLength(2)
    await chat.reply(1, 'Two', { end: true })
    await expect.poll(chat.sent).toHaveLength(3)
  })

  test('goes back to the composer when the reply is stopped or fails, or it is refused itself', async ({ page }) => {
    const chat = await startReply(page)
    const expectReturned = async (text: string, sent: number) => {
      await expect(chat.composer).toHaveValue(text)
      await expect(chat.waiting).toBeHidden()
      await expect(chat.stopButton).toBeHidden()
      await page.waitForTimeout(300)
      expect(await chat.sent()).toHaveLength(sent)
    }
    await chat.queue('After a stop')
    await chat.stopButton.click()
    await expectReturned('After a stop', 1)

    await chat.sendButton.click()
    await expect.poll(chat.sent).toHaveLength(2)
    await chat.queue('After an error')
    await chat.reply(1, 'Half', { end: true, error: 'Invalid key' })
    await expectReturned('After an error', 2)

    await chat.sendButton.click()
    await expect.poll(chat.sent).toHaveLength(3)
    await chat.queue('Refused')
    await chat.answerWith(400)
    await chat.reply(2, 'Fine', { end: true })
    await expectReturned('Refused', 4)
  })

  test('stays visible while its files upload, and is sent once', async ({ page }) => {
    const chat = await startReply(page, { takesFiles: true })
    const upload = Promise.withResolvers<void>()
    await page.route('**/upload', async (route) => {
      await upload.promise
      await route.fallback()
    })
    await chat.attach('a.txt')
    await chat.queue('Second')
    await chat.reply(0, 'Answer', { end: true })
    await expect(chat.waiting.getByRole('button', { name: 'Remove message' })).toBeDisabled()
    await expect(chat.waiting).toContainText('Second')

    upload.resolve()
    await expect(chat.waiting).toBeHidden()
    await page.waitForTimeout(300)
    expect(await chat.sent()).toEqual(['a: First', 'a: Second: a.txt'])
  })

  test('is kept when the page is left while its files upload', async ({ page }) => {
    const chat = await startReply(page, { takesFiles: true })
    await page.route('**/upload', () => {})
    await chat.attach('a.txt')
    await chat.queue('Second')
    await chat.composer.fill('typed')
    await chat.reply(0, 'Answer', { end: true })
    await expect(chat.waiting.getByRole('button', { name: 'Remove message' })).toBeDisabled()
    // Also when it is not the open thread's any more.
    await chat.openThread('b')
    await page.reload()
    await expect(chat.composer).toHaveValue('')
    await chat.openThread('a')
    await expect(chat.composer).toHaveValue('Second\ntyped')
  })

  test('is kept for the account whose session ends by itself', async ({ page }) => {
    const chat = await startReply(page, { userId: 'ann' })
    await chat.queue('Second')
    await chat.composer.fill('typed')
    chat.user.id = undefined
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    await expect(page.getByText('Login to enjoy more!')).toBeVisible()
    await expect(chat.composer).toHaveValue('')
    await expect(chat.waiting).toBeHidden()
    expect(await page.evaluate(() => ({ ...localStorage }))).toMatchObject({ 'chat/draft/account:ann/a': 'Second\ntyped' })
  })

  test('is never sent to another thread', async ({ page }) => {
    const chat = await startReply(page)
    await chat.queue('For a')
    await chat.openThread('b')
    await expect(chat.waiting).toBeHidden()
    await expect(chat.composer).toHaveValue('')
    // The reply in the other thread is no reason to wait here.
    await expect(chat.stopButton).toBeHidden()
    await chat.composer.fill('For b')
    await chat.composer.press('Enter')
    await expect.poll(chat.sent).toEqual(['a: First', 'b: For b'])

    await chat.queue('Also for b')
    await page.reload()
    await expect(chat.composer).toHaveValue('Also for b')
    await chat.openThread('a')
    await expect(chat.composer).toHaveValue('For a')
  })
})

for (const colorScheme of ['light', 'dark'] as const) {
  test(`the chat is accessible in ${colorScheme} colors, with its dialogs`, async ({ page }) => {
    await page.emulateMedia({ colorScheme })
    const message = (id: string, role: string, text: string) => ({
      _id: id,
      _creationTime: 1,
      threadId: 'a',
      role,
      timestamp: 1,
      provider: 'hosted',
      model: 'auto/free',
      parts: [
        { type: 'reasoning', text: 'Thinking' },
        { type: 'text', text },
      ],
    })
    await openChat(page, '/chat/a', {
      messages: {
        a: [
          message('q', 'user', 'A question?'),
          message('r', 'assistant', '# A title\n\nSome `code` and a [link](https://example.com).\n\n```ts\nconst answer = 42 // yes\n```\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\nSo $x^2$ is\n$$\n\\frac{a}{b}\n$$'),
        ],
      },
    })
    await expect(page.locator('pre .line').first()).toContainText('const answer = 42')
    await expect(page.locator('.katex-display .mfrac')).toBeVisible()
    await expectAccessible(page)

    await page.getByRole('button', { name: 'Thread options' }).first().press('Enter')
    await expect(page.getByRole('menu')).toBeVisible()
    await expectAccessible(page, '[role=menu]')

    await page.getByRole('menuitem', { name: 'Share thread' }).click()
    await expect(page.getByRole('alertdialog')).toBeVisible()
    await expectAccessible(page, '[role=alertdialog]')
    await page.keyboard.press('Escape')

    await page.keyboard.press('Control+g')
    await expect(page.getByRole('dialog', { name: 'General Settings' })).toBeVisible()
    await expectAccessible(page, '[role=dialog]:has(h2)')

    await page.getByRole('button', { name: 'Add custom provider' }).click()
    await expect(page.getByLabel('Base URL')).toBeVisible()
    await expectAccessible(page, '[role=dialog]:has(#provider-settings-dialog_baseURL)')
  })
}

test('a link for reading shows the thread, and a new message continues in a copy', async ({ page }) => {
  const question = {
    _id: 'q',
    _creationTime: 1,
    threadId: 'theirs',
    role: 'user',
    timestamp: 1,
    provider: 'hosted',
    model: 'auto/free',
    parts: [
      { type: 'text', text: 'Their question' },
    ],
  }
  const thread = {
    _id: 'theirs',
    _creationTime: 1,
    title: 'Their thread',
    timestamp: 9,
    sessionId: '',
  }
  let branched: unknown
  await page.route(/convex\.cloud\/api\/query/, route => route.fulfill({
    json: { status: 'success', value: thread },
  }))
  const { composer, sent } = await openChat(page, '/chat/theirs?lockerKey=view_1', {
    messages: {
      theirs: [question],
      copy: [
        { ...question, threadId: 'copy' },
      ],
    },
    answers: {
      'threads:get': () => thread,
      'threads:branchThreadFromMessage': (args) => {
        branched = args
        return { threadId: 'copy', lockerKey: 'mine' }
      },
    },
  })

  await expect(page.getByText('Their question')).toBeVisible()
  await expect(page.getByText('You can only read this thread.')).toBeVisible()
  await page.getByText('Their question').hover()
  await expect(page.getByRole('button', { name: 'Edit message' })).toBeHidden()

  await composer.fill('My answer')
  await composer.press('Enter')
  await expect(page).toHaveURL(/\/chat\/copy$/)
  await expect.poll(sent).toEqual(['copy: My answer'])
  expect(branched).toMatchObject({ messageId: 'q', lockerKey: 'view_1' })
  await expect(page.getByText('You can only read this thread.')).toBeHidden()
})

test('a thread can be downloaded', async ({ page }) => {
  await openChat(page, '/chat/a')
  await page.getByRole('button', { name: 'Thread options' }).first().press('Enter')
  const download = page.waitForEvent('download')
  await page.getByRole('menuitem', { name: 'Download thread' }).click()
  expect((await download).suggestedFilename()).toBe('Thread a.md')
})

test('a thinking level is sent with each message, and kept for its model', async ({ page }) => {
  const { composer } = await openChat(page, '/chat/a', {
    answers: {
      'messages:hostedModels': () => ['auto/free', 'pollinations/openai'],
    },
  })
  const level = page.getByRole('button', { name: 'Thinking level' })
  const sentLevels = () => page.evaluate(() => (window as any).chat.requests.map(({ modelOptions }: any) => modelOptions.thinking))
  await level.click()
  await expect(page.getByRole('menuitemradio', { name: 'Default' })).toBeChecked()
  await expectAccessible(page, '[role=menu]')
  await page.getByRole('menuitemradio', { name: 'High' }).click()
  await expect(level).toHaveAccessibleName('Thinking level: High')

  await composer.fill('Hello')
  await composer.press('Enter')
  await expect.poll(sentLevels).toEqual(['high'])

  await page.reload()
  await expect(level).toHaveAccessibleName('Thinking level: High')

  await page.getByRole('button', { name: 'auto/free' }).click()
  // Without its key, the server does not offer it.
  await expect(page.getByRole('menuitemradio', { name: 'groq' })).toHaveCount(0)
  await page.getByRole('menuitemradio', { name: 'pollinations' }).click()
  await expect(level).toBeHidden()
})

test('a finished reply is announced once to screen readers, and tells its tokens', async ({ page }) => {
  const chat = await openChat(page, '/chat/a', {
    messages: {
      a: [
        storedMessage('a', 'user'),
        storedMessage('a', 'assistant', {
          usage: { input: 1200, cached: 1000, output: 34 },
        }),
      ],
    },
  })
  const announcer = page.locator('[aria-live=polite].sr-only').first()
  await expect(page.getByRole('heading', { name: 'Thread a', level: 1 })).toBeAttached()
  await expect(chat.log.getByRole('heading', { level: 2 })).toHaveCount(2)

  await chat.log.getByRole('article').last().hover()
  await page.getByRole('button', { name: '1,234 tokens' }).click()
  const details = page.getByRole('dialog', { name: '1,234 tokens' })
  await expect(details).toContainText(/Prompt\s*1,200\s*from the cache\s*1,000\s*Reply\s*34/)
  await expectAccessible(page, '[role=dialog]:has(dl)')
  await page.keyboard.press('Escape')
  await expect(announcer).toBeEmpty()

  await chat.composer.fill('Hello')
  await chat.composer.press('Enter')
  await expect(announcer).toHaveText('Generating')
  await expect.poll(chat.sent).toEqual(['a: Hello'])
  await chat.reply(0, '**Hi** ')
  await expect(chat.log).toContainText('Hi')
  await expect(announcer).not.toContainText('Hi')
  await chat.reply(0, 'there', { end: true })
  await expect(announcer).toContainText('AI: Hi there')
})

test('the keyboard can go past the threads to the composer', async ({ page }) => {
  const { composer } = await openChat(page, '/chat/a')
  await page.evaluate(() => { document.querySelector<HTMLElement>('a[href="#chat_composer"]')!.focus() })
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeInViewport()
  await page.keyboard.press('Enter')
  await expect(composer).toBeFocused()
  await expect(page).toHaveURL(/\/chat\/a$/)

  await page.getByRole('textbox', { name: 'Search chats' }).fill('nothing like this')
  await expect(page.getByText('No chats found.')).toBeVisible()
})
