import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as vue from 'vue'
import { Button } from '#layers/nuxt-layer-common/app/lib/shadcn/components/ui/button'
import { Input } from '#layers/nuxt-layer-common/app/lib/shadcn/components/ui/input'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '#layers/nuxt-layer-common/app/lib/shadcn/components/ui/tooltip'
import { dropThread, readDraft, writeDraft } from '../app/utils/chat/drafts'
import { isThreadOwner, isThreadRemovable } from '../app/utils/chat/thread-ownership'
import { forgetLockerKey, getLockerKey, markThreadReceived, setLockerKey, threadReceiver } from '../app/utils/chat/utils'

vi.mock('#layers/nuxt-layer-common/app/lib/shadcn/components/ui/sidebar', () => ({
  useSidebar: () => ({
    isMobile: { value: false },
  }),
}))

enableAutoUnmount(afterEach)
afterEach(() => vi.unstubAllGlobals())

const threads = vue.ref<any[]>([])
const pinnedThreadIds = vue.ref<string[]>([])
const calls = {
  deleteThread: vi.fn(async () => {}),
  renameThread: vi.fn(async (_convex: unknown, { title }: { title: string }) => title.trim()),
  navigateTo: vi.fn(async () => {}),
  threadSetLockerKey: vi.fn(async () => ({ lockerKey: 'new' })),
  threadGetViewKey: vi.fn(async (_convex: unknown, { isNew }: { isNew: boolean }) => ({
    viewKey: isNew ? 'view_2' : 'view_1',
  })),
  downloadThread: vi.fn(async () => {}),
}

beforeEach(() => {
  localStorage.clear()
  pinnedThreadIds.value = ['t', 'other']
  vi.clearAllMocks()
})

/** The row of a thread in the sidebar, seen by Ann. */
async function mountRow(thread: Record<string, unknown>, lockerKey = 'key') {
  threads.value = [
    {
      _id: 't',
      title: 'T',
      sessionId: '',
      ...thread,
    },
  ]
  for (const name of [
    'computed',
    'nextTick',
    'ref',
    'useTemplateRef',
    'watch',
  ] as const)
    vi.stubGlobal(name, vue[name])
  Object.entries({
    ...calls,
    useNuxtApp: () => ({
      $auth: {
        user: { id: 'ann' },
      },
      $init: { sessionId: 'here' },
    }),
    useConvexClient: () => ({}),
    useThreadIdRef: () => vue.ref('t'),
    useChatContext: () => ({
      threads,
      pinnedThreadIds,
      apiKeyOwner: vue.ref('account:ann'),
    }),
    dropThread,
    useI18n: () => ({
      ts: (key: string) => key,
    }),
    useLockerKey: () => vue.ref(lockerKey),
    getLockerKey,
    setLockerKey,
    forgetLockerKey,
    isThreadOwner,
    isThreadRemovable,
    getConvexErrorMessage: (error: Error) => error.message,
    threadReceiver,
  }).forEach(([name, value]) => vi.stubGlobal(name, value))

  const load = async (name: string) => (await import(`../app/components/chat/thread/${name}.vue`)).default
  const ThreadListItem = await load('ThreadListItem')
  return mount({
    render: () => vue.h(TooltipProvider, () => threads.value.map(t => vue.h(ThreadListItem, { key: t._id, thread: t }))),
  }, {
    attachTo: document.body,
    global: {
      components: {
        Button,
        Input,
        Tooltip,
        TooltipContent,
        TooltipTrigger,
        DeleteThreadAlertDialog: await load('DeleteThreadAlertDialog'),
        ShareThreadAlertDialog: await load('ShareThreadAlertDialog'),
        RenameThreadDialog: await load('RenameThreadDialog'),
        RemoveThreadAlertDialog: await load('RemoveThreadAlertDialog'),
      },
      stubs: {
        BranchIconButton: true,
        CodeCopy: true,
        FrozenIconButton: true,
        NuxtLink: { template: '<a href="#"><slot /></a>' },
      },
      mocks: {
        $t: (key: string) => key,
        $ts: (key: string) => key,
      },
    },
  })
}

/** Lets menus and dialogs mount, unmount and move the focus, which they do in timeouts. */
async function settle() {
  await new Promise(resolve => setTimeout(resolve, 20))
  await flushPromises()
}
async function press(element: Element, key: string) {
  element.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
  await settle()
}
function menuItems() {
  return [
    ...document.querySelectorAll<HTMLElement>('[role=menuitem]'),
  ]
}
const menuTexts = () => menuItems().map(item => item.textContent!.trim())
const menuItem = (name: string) => menuItems().find(item => item.textContent!.trim() === `chat.thread.${name}`)!
const dialog = () => document.querySelector<HTMLElement>('[role=alertdialog], [role=dialog]')

type Row = Awaited<ReturnType<typeof mountRow>>
const menuButton = (row: Row) => row.find<HTMLElement>('[aria-label="chat.thread.menu"]').element

const openers = {
  context: async (row: Row) => {
    await row.find('a').trigger('contextmenu')
    await settle()
  },
  button: async (row: Row) => {
    menuButton(row).focus()
    await press(menuButton(row), 'Enter')
  },
}
async function clickButton(text: string, init?: MouseEventInit) {
  const button = [
    ...dialog()!.querySelectorAll('button'),
  ].find(found => found.textContent!.trim() === text)!
  button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...init }))
  await settle()
}

describe.each(['context', 'button'] as const)('the menu opened from the %s', (from) => {
  it.each([
    ['rename', 'chat.thread.rename'],
    ['share', 'chat.alert.shareThread.title'],
    ['delete', 'chat.alert.deleteThread.title'],
  ])('opens the %s dialog by keyboard, which gives the focus back', async (name, title) => {
    const row = await mountRow({ userId: 'ann' })
    await openers[from](row)
    await press(menuItem(name), 'Enter')
    expect(menuItems()).toEqual([])
    expect(dialog()?.textContent).toContain(title)
    expect(dialog()!.contains(document.activeElement)).toBe(true)

    await press(document.activeElement!, 'Escape')
    expect(dialog()).toBeNull()
    expect(document.activeElement).toBe(menuButton(row))
    // Left behind by a menu, this would make the page dead to the mouse.
    expect(document.body.style.pointerEvents).not.toBe('none')
  })

  it('offers only what the viewer may do', async () => {
    const own = [
      'chat.thread.pin',
      'chat.thread.download',
      'chat.thread.rename',
      'chat.thread.share',
      'chat.thread.freeze',
      'chat.thread.delete',
    ]
    const row = await mountRow({ userId: 'ann' })
    await openers[from](row)
    expect(menuTexts()).toEqual(own)
    row.unmount()

    markThreadReceived('t', 'ann')
    const received = await mountRow({ userId: 'bob' })
    await openers[from](received)
    expect(menuTexts()).toEqual(['chat.thread.pin', 'chat.thread.download', 'chat.thread.remove'])
    expect(received.find('[aria-label="chat.thread.delete"]').exists()).toBe(false)
  })

  it('deletes at once on Shift-click', async () => {
    const row = await mountRow({ userId: 'ann' })
    await openers[from](row)
    menuItem('delete').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, shiftKey: true }))
    await settle()
    expect(calls.deleteThread).toHaveBeenCalledOnce()
    expect(threads.value).toEqual([])
    expect(dialog()).toBeNull()
  })
})

it('asks again before it shows the link a second time', async () => {
  const row = await mountRow({ userId: 'ann' })
  for (const _ of [1, 2]) {
    await openers.button(row)
    await press(menuItem('share'), 'Enter')
    expect(dialog()!.querySelector('input:not([type=radio])')).toBeNull()
    await clickButton('confirm')
    expect(dialog()!.querySelector('input:not([type=radio])')).not.toBeNull()
    await press(document.activeElement!, 'Escape')
  }
})

it('offers who only reads a guest\'s thread nothing that changes it', async () => {
  markThreadReceived('t', '')
  await openers.button(await mountRow({}, 'view_1'))
  expect(menuTexts()).toEqual(['chat.thread.pin', 'chat.thread.download', 'chat.thread.remove'])
})

it('shares for reading unless writing is chosen, and replaces only the link that is shown', async () => {
  const shownLink = () => dialog()!.querySelector<HTMLInputElement>('input:not([type=radio])')?.value
  await openers.button(await mountRow({}))
  await press(menuItem('share'), 'Enter')
  await clickButton('confirm')
  expect(shownLink()).toContain('/chat/t?lockerKey=view_1')
  await clickButton('chat.alert.shareThread.newLink')
  expect(shownLink()).toContain('lockerKey=view_2')
  expect(calls.threadSetLockerKey).not.toHaveBeenCalled()

  dialog()!.querySelector<HTMLInputElement>('input[value=write]')!.click()
  await settle()
  expect(shownLink()).toBeUndefined()
  await clickButton('confirm')
  expect(shownLink()).toContain('lockerKey=key')
  await clickButton('chat.alert.shareThread.newLink')
  expect(calls.threadSetLockerKey).toHaveBeenCalledOnce()
})

it('offers the link for reading first every time, also on Shift-click', async () => {
  const copy = vi.fn(async (_text: string) => true)
  vi.stubGlobal('copyTextToClipboard', copy)
  const row = await mountRow({})
  await openers.button(row)
  await press(menuItem('share'), 'Enter')
  dialog()!.querySelector<HTMLInputElement>('input[value=write]')!.click()
  await press(document.activeElement!, 'Escape')

  await openers.button(row)
  menuItem('share').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, shiftKey: true }))
  await settle()
  expect(copy.mock.calls).toEqual([
    [
      expect.stringContaining('lockerKey=view_1'),
    ],
  ])

  await openers.button(row)
  await press(menuItem('share'), 'Enter')
  expect(dialog()!.querySelector<HTMLInputElement>('input[value=read]')!.checked).toBe(true)
})

it('does not let the choice change while its link is made', async () => {
  let finish!: (key: { viewKey: string }) => void
  calls.threadGetViewKey.mockImplementationOnce(() => new Promise(resolve => finish = resolve))
  await openers.button(await mountRow({}))
  await press(menuItem('share'), 'Enter')
  await clickButton('confirm')
  expect(dialog()!.querySelector('fieldset')!.disabled).toBe(true)
  finish({ viewKey: 'view_1' })
  await settle()
  expect(dialog()!.querySelector('fieldset')!.disabled).toBe(false)
})

describe('renaming', () => {
  async function rename(title: string) {
    await openers.button(await mountRow({ userId: 'ann' }))
    await press(menuItem('rename'), 'Enter')
    const input = dialog()!.querySelector('input')!
    expect(input.value).toBe('T')
    input.value = title
    input.dispatchEvent(new Event('input'))
    await settle()
    dialog()!.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
    await settle()
  }

  it('shows the title as the server stored it', async () => {
    await rename(' Mine ')
    expect(threads.value[0].title).toBe('Mine')
    expect(dialog()).toBeNull()
  })

  it('sends no empty title', async () => {
    await rename('  ')
    expect(calls.renameThread).not.toHaveBeenCalled()
    expect(dialog()).not.toBeNull()
  })

  it('stays open when it failed', async () => {
    vi.spyOn(console, 'error').mockImplementationOnce(() => {})
    calls.renameThread.mockRejectedValueOnce(new Error('offline'))
    await rename('Mine')
    expect(dialog()!.querySelector('input')!.value).toBe('Mine')
    expect(threads.value[0].title).toBe('T')
  })
})

it('forgets a received thread with its key, mark and pin, and closes it', async () => {
  markThreadReceived('t', 'ann')
  setLockerKey('t', 'key')
  writeDraft('account:ann', 't', 'hers')
  writeDraft('account:bob', 't', 'his')
  await openers.button(await mountRow({ userId: 'bob' }))
  await press(menuItem('remove'), 'Enter')
  expect(threads.value).toHaveLength(1)

  await clickButton('confirm')
  expect(threads.value).toEqual([])
  expect(getLockerKey('t')).toBeUndefined()
  expect(threadReceiver('t')).toBeUndefined()
  expect(pinnedThreadIds.value).toEqual(['other'])
  expect(['account:ann', 'account:bob'].map(owner => readDraft(owner, 't'))).toEqual(['', 'his'])
  expect(calls.navigateTo).toHaveBeenCalledWith('/chat')
  expect(calls.deleteThread).not.toHaveBeenCalled()
})
