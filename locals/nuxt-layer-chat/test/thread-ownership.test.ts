import type { Ref } from 'vue'
import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, h, nextTick, onScopeDispose, reactive, ref, shallowRef, Suspense, watch, watchEffect } from 'vue'
import ChatRootApp from '../app/components/chat/ChatRootApp.vue'
import ChatSidebar from '../app/components/chat/ChatSidebar.vue'
import { keyOwner } from '../app/utils/chat/api-keys'
import { allowDrafts, readDraft, removeDrafts, writeDraft } from '../app/utils/chat/drafts'
import { claimThread } from '../app/utils/chat/thread'
import {
  comesFromSomeoneElse,
  forgetAccountThreads,
  isThreadClaimable,
  isThreadForgotten,
  isThreadOwner,
  isThreadRemovable,
  isThreadVisible,
  leavingAccount,
  mergeThreads,
} from '../app/utils/chat/thread-ownership'
import { forgetLockerKey, getLockerKey, markThreadReceived, setLockerKey, threadReceiver, withholdLockerKeys } from '../app/utils/chat/utils'

const db = vi.hoisted(() => ({ threads: [] as any[], fails: false }))
const convexQuery = vi.hoisted(() => ({ current: undefined as any }))

vi.mock('@vueuse/integrations/useIDBKeyval', () => ({
  useIDBKeyval: (_key: string, _initial: unknown, { onError }: { onError?: (error: unknown) => void } = {}) => {
    const data = ref<any[]>(db.fails
      ? []
      : structuredClone(db.threads))
    if (db.fails)
      onError?.(new Error('unreadable'))
    // As the real one: writes on change, and what is stored must be cloneable.
    watch(data, () => { db.threads = JSON.parse(JSON.stringify(data.value)) }, { deep: true, flush: 'sync' })
    return {
      data,
      isFinished: ref(true),
      set: async (value: any[]) => { db.threads = structuredClone(value) },
    }
  },
}))
vi.mock('convex-vue', () => ({
  useConvexQuery: () => convexQuery.current ?? {
    data: ref(),
  },
}))
vi.mock('#layers/nuxt-layer-chat/app/components/chat/ChatGlobalsProvider.vue', () => ({
  useChatGlobalsContext: () => ({}),
}))
vi.mock('#layers/nuxt-layer-common/app/lib/shadcn/components/ui/button', () => ({ Button: {} }))
vi.mock('#layers/nuxt-layer-common/app/lib/shadcn/components/ui/sidebar', () => {
  const Slot = {
    render(this: any) { return this.$slots.default?.() },
  }
  return {
    Sidebar: Slot,
    SidebarContent: Slot,
    SidebarFooter: {},
    SidebarGroup: Slot,
    SidebarHeader: {},
    SidebarProvider: Slot,
    useSidebar: () => ({}),
  }
})

function thread(_id: string, userId?: string, timestamp = 1) {
  return { _id, userId, timestamp, title: _id } as any
}
const ids = (threads: { _id: string }[]) => threads.map(({ _id }) => _id)
/** `received…` was opened by a guest, `ann-received…` by Ann. */
function receiverOf(id: string) {
  if (id.startsWith('ann-received'))
    return 'ann'
  return id.startsWith('received')
    ? ''
    : undefined
}

beforeEach(() => {
  localStorage.clear()
  withholdLockerKeys([])
  leavingAccount.value = undefined
  db.threads = []
  db.fails = false
})
afterEach(() => vi.unstubAllGlobals())

describe('the rules', () => {
  it('knows whose thread a share link opens', () => {
    expect(comesFromSomeoneElse(thread('t', 'ann'), 'bob', true)).toBe(true)
    expect(comesFromSomeoneElse(thread('t', 'ann'), undefined, true)).toBe(true)
    expect(comesFromSomeoneElse(thread('t', 'ann'), 'ann', false)).toBe(false)
    expect(comesFromSomeoneElse(thread('t'), 'ann', false)).toBe(true)
    // A guest's own link, in the browser that made the thread.
    expect(comesFromSomeoneElse(thread('t'), undefined, true)).toBe(false)
  })

  it('shows guest, received and own threads, not those of another account', () => {
    const stored = [
      thread('guest'),
      thread('received', 'ann'),
      thread('ann-received'),
      thread('ann-received-cid', 'cid'),
      thread('ann', 'ann'),
      thread('bob', 'bob'),
    ]
    const shownTo = (viewerId?: string) => ids(stored.filter(t => isThreadVisible(t, viewerId, receiverOf)))
    expect(shownTo('bob')).toEqual(['guest', 'received', 'bob'])
    expect(shownTo(undefined)).toEqual(['guest', 'received'])
    expect(shownTo('ann')).toEqual([
      'guest',
      'received',
      'ann-received',
      'ann-received-cid',
      'ann',
    ])
  })

  it('claims the guest\'s own threads only', () => {
    const stored = [
      thread('guest'),
      thread('received'),
      thread('ann-received'),
      thread('ann', 'ann'),
    ]
    expect(ids(stored.filter(t => isThreadClaimable(t, receiverOf)))).toEqual(['guest'])
  })

  it('removes received threads only, and none that the server would list again', () => {
    const isRemovable = (t: any, viewerId?: string) => isThreadRemovable({ sessionId: '', ...t }, { viewerId, sessionId: 'here' }, receiverOf)
    expect(isRemovable(thread('received', 'bob'), 'ann')).toBe(true)
    expect(isRemovable(thread('received'))).toBe(true)
    expect(isRemovable(thread('ann-received'), 'ann')).toBe(true)

    expect(isRemovable(thread('guest'))).toBe(false)
    expect(isRemovable(thread('received-ann', 'ann'), 'ann')).toBe(false)
    expect(isRemovable({
      ...thread('received'),
      sessionId: 'here',
    })).toBe(false)
  })

  it('forgets what belongs to an account, also when it was opened by its own link', () => {
    const stored = [
      thread('guest'),
      thread('received'),
      thread('received-bob', 'bob'),
      thread('received-ann', 'ann'),
      thread('ann-received'),
      thread('ann', 'ann'),
      thread('cid', 'cid'),
    ]
    expect(ids(stored.filter(t => isThreadForgotten(t, 'ann', receiverOf)))).toEqual([
      'received-ann',
      'ann-received',
      'ann',
      'cid',
    ])
  })
})

describe('mergeThreads', () => {
  it('drops the viewer\'s threads that the complete list no longer has, and nothing else', () => {
    const stored = [
      thread('guest'),
      thread('received', 'bob'),
      thread('deleted', 'ann'),
      thread('kept', 'ann'),
      thread('bob', 'bob'),
    ]
    expect(ids(mergeThreads(stored, [
      thread('kept', 'ann', 3),
      thread('new', 'ann', 2),
    ], 'ann', receiverOf)))
      .toEqual([
        'kept',
        'new',
        'guest',
        'received',
        'bob',
      ])
    expect(ids(mergeThreads(stored, [], 'ann', receiverOf))).toEqual(['guest', 'received', 'bob'])
  })

  it('drops nothing for a guest, whose list is not complete and who may be a user not known yet', () => {
    const stored = [
      thread('guest'),
      thread('ann', 'ann'),
    ]
    expect(ids(mergeThreads(stored, [], undefined, receiverOf))).toEqual(['guest', 'ann'])
  })

  it('does not bring an account\'s threads back into the list of a guest', () => {
    expect(ids(mergeThreads([], [
      thread('ann', 'ann'),
      thread('guest'),
    ], undefined, receiverOf))).toEqual(['guest'])
  })
})

describe('forgetAccountThreads', () => {
  it('removes the account\'s threads and keys, and keeps the rest', async () => {
    db.threads = [
      thread('guest'),
      thread('shared', 'bob'),
      thread('ann', 'ann'),
    ]
    for (const id of ['guest', 'shared', 'ann'])
      setLockerKey(id, `key-${id}`)
    markThreadReceived('shared', undefined)

    await forgetAccountThreads('ann')

    expect(ids(db.threads)).toEqual(['guest', 'shared'])
    expect(['guest', 'shared', 'ann'].map(getLockerKey)).toEqual(['key-guest', 'key-shared', undefined])
    expect(threadReceiver('shared')).toBe('')
  })

  it('removes a thread whose claim is still on its way, but not one whose claim fails', async () => {
    db.threads = [
      thread('claimed'),
      thread('refused'),
    ]
    const claim = Promise.withResolvers<void>()
    claimThread({
      mutation: () => claim.promise,
    } as any, { threadId: 'claimed' as any })
    claimThread({
      mutation: () => Promise.reject(new Error('offline')),
    } as any, { threadId: 'refused' as any })

    const forgotten = forgetAccountThreads('ann')
    claim.resolve()
    await forgotten
    expect(ids(db.threads)).toEqual(['refused'])
  })

  it('writes nothing when the threads could not be read', async () => {
    db.threads = [
      thread('guest'),
    ]
    db.fails = true
    await expect(forgetAccountThreads('ann')).rejects.toThrow('unreadable')
    expect(ids(db.threads)).toEqual(['guest'])
  })
})

it('does not hand out the key of a thread that is hidden, until it is shown again', () => {
  setLockerKey('ann', 'key')
  withholdLockerKeys(['ann'])
  expect(getLockerKey('ann')).toBeUndefined()
  withholdLockerKeys([])
  expect(getLockerKey('ann')).toBe('key')
})

describe('opening a share link', () => {
  /** `keys`: what each key gives access to, as the server says. */
  async function open(opened: any, viewerId?: string, key = 'key', keys: Record<string, object> = {
    [key]: { lockerKey: 'key' },
  }) {
    vi.stubGlobal('defineNuxtRouteMiddleware', (run: unknown) => run)
    vi.stubGlobal('useRuntimeConfig', () => ({
      public: { convexUrl: 'x' },
    }))
    vi.stubGlobal('useNuxtApp', () => ({
      $auth: { user: viewerId && { id: viewerId } },
    }))
    vi.stubGlobal('useConvexClient', () => ({
      query: async (_query: unknown, { lockerKey }: { lockerKey: string }) => {
        if (!keys[lockerKey])
          throw new Error('not authorized')
        return {
          ...opened,
          ...keys[lockerKey],
        }
      },
    }))
    vi.stubGlobal('until', () => ({
      toBeTruthy: async () => {},
    }))
    Object.entries({
      comesFromSomeoneElse,
      isThreadVisible,
      getLockerKey,
      threadReceiver,
      markThreadReceived,
      setLockerKey,
    })
      .forEach(([name, value]) => vi.stubGlobal(name, value))
    const { default: accept } = await import('../app/middleware/accept-shared-thread')
    await (accept as any)({
      params: {
        all: [opened._id],
      },
      query: { lockerKey: key },
    })
  }

  it('saves the key of a link for reading, and never makes its thread the viewer\'s', async () => {
    await open(thread('theirs'), undefined, 'view_1', { view_1: {} })
    expect(getLockerKey('theirs')).toBe('view_1')
    expect(threadReceiver('theirs')).toBe('')
    expect(isThreadOwner(thread('theirs'), undefined, 'view_1')).toBe(false)

    // Later with one for writing
    await open(thread('theirs'), undefined, 'key', {
      key: { lockerKey: 'key' },
    })
    expect(getLockerKey('theirs')).toBe('key')
  })

  it('keeps the key for writing when a link for reading is opened, as long as it works', async () => {
    db.threads = [
      thread('mine'),
    ]
    setLockerKey('mine', 'key')
    const keys = {
      view_1: {},
      key: { lockerKey: 'key' },
    }
    await open(thread('mine'), undefined, 'view_1', keys)
    expect([
      getLockerKey('mine'),
      threadReceiver('mine'),
    ]).toEqual(['key', undefined])

    await open(thread('mine'), undefined, 'view_1', { view_1: {} })
    expect([
      getLockerKey('mine'),
      threadReceiver('mine'),
    ]).toEqual(['view_1', ''])
  })

  it('leaves an account\'s own thread as it is when its link for reading is opened', async () => {
    await open(thread('account', 'ann'), 'ann', 'view_1', { view_1: {} })
    expect([
      getLockerKey('account'),
      threadReceiver('account'),
    ]).toEqual([undefined, undefined])
  })

  it('marks a guest\'s thread as received and saves its key', async () => {
    await open(thread('theirs'), 'ann')
    expect(threadReceiver('theirs')).toBe('ann')
    expect(getLockerKey('theirs')).toBe('key')
    expect(ids(db.threads)).toEqual(['theirs'])
  })

  it('opens a thread again that was removed from the list', async () => {
    await open(thread('theirs', 'bob'), 'ann')
    forgetLockerKey('theirs')
    db.threads = []
    await open(thread('theirs', 'bob'), 'ann')
    expect(threadReceiver('theirs')).toBe('ann')
    expect(getLockerKey('theirs')).toBe('key')
    expect(ids(db.threads)).toEqual(['theirs'])
  })

  it('leaves the visitor\'s own threads unmarked', async () => {
    db.threads = [
      thread('mine'),
    ]
    setLockerKey('mine', 'key')
    await open(thread('mine'))
    await open(thread('account', 'ann'), 'ann')
    expect(['mine', 'account'].map(threadReceiver)).toEqual([undefined, undefined])
  })

  it('marks a thread whose key was saved before there were marks', async () => {
    db.threads = [
      thread('theirs', 'bob'),
    ]
    setLockerKey('theirs', 'key')
    await open(thread('theirs', 'bob'))
    expect(threadReceiver('theirs')).toBe('')
  })
})

describe('the sidebar of a signed-in user', () => {
  function mountSidebar(threads: Ref<any[]>, listed: Ref<any>, mutation: (...args: any[]) => Promise<unknown>) {
    convexQuery.current = {
      data: listed,
      isPending: computed(() => listed.value === undefined),
    }
    const claim = vi.fn((_convex, { threadId }) => mutation(threadId).then(() => true, () => false))
    const refresh = vi.fn()
    Object.entries({
      useNuxtApp: () => ({
        $auth: {
          loggedIn: true,
          user: { id: 'ann' },
        },
        $init: {},
      }),
      useColorMode: () => ({}),
      useConvexClient: () => ({}),
      useChatContext: () => ({
        threads,
        visibleThreads: computed(() => threads.value.filter(t => isThreadVisible(t, 'ann', threadReceiver))),
        pinnedThreadIds: ref([]),
      }),
      watch,
      nextTick,
      until: (source: Ref) => ({
        not: {
          toBeTruthy: () => new Promise<void>(resolve => watch(source, value => !value && resolve(), { immediate: true })),
        },
      }),
      claimThread: claim,
      refreshThread: refresh,
      isThreadClaimable,
      threadReceiver,
      leavingAccount,
      mergeThreads,
      getLockerKey,
      keyOwner,
      writeDraft,
    }).forEach(([name, value]) => vi.stubGlobal(name, value))

    const ThreadListItem = defineComponent({
      props: ['thread'],
      setup: props => () => h('li', props.thread.title),
    })
    const wrapper = mount(ChatSidebar, {
      global: {
        components: { ThreadListItem },
        mocks: {
          $t: (key: string) => key,
          $ts: (key: string) => key,
        },
      },
    })
    return {
      wrapper,
      claim,
      refresh,
      listed: () => wrapper.findAll('li').map(li => li.text()),
    }
  }
  const settle = () => new Promise(resolve => setTimeout(resolve))

  it('claims the guest\'s own threads, never a received one', async () => {
    markThreadReceived('theirs', 'ann')
    const threads = ref([
      thread('mine'),
      thread('theirs'),
    ])
    const { claim } = mountSidebar(threads, shallowRef([]), async () => {})
    await settle()
    expect(claim.mock.calls.map(([, { threadId }]) => threadId)).toEqual(['mine'])
    expect(threads.value.map(t => t.userId)).toEqual(['ann', undefined])
  })

  it('keeps a guest thread as the guest\'s until its claim worked', async () => {
    const threads = ref([
      thread('mine'),
    ])
    const listed = shallowRef<any>()
    const { refresh } = mountSidebar(threads, listed, () => Promise.reject(new Error('offline')))
    listed.value = []
    await settle()
    expect(threads.value).toMatchObject([
      { _id: 'mine' },
    ])
    expect(threads.value[0].userId).toBeUndefined()
    expect(refresh).toHaveBeenCalled()
  })

  it('does not store the account\'s threads again while signing out', async () => {
    const threads = ref<any[]>([])
    const listed = shallowRef<any>([])
    mountSidebar(threads, listed, async () => {})
    leavingAccount.value = 'ann'
    listed.value = [
      thread('ann', 'ann'),
    ]
    await settle()
    expect(threads.value).toEqual([])
  })

  it('lists no thread of another account, and drops own ones only once the list is there', async () => {
    const threads = ref([
      thread('deleted', 'ann'),
      thread('bob', 'bob'),
    ])
    writeDraft('account:ann', 'deleted', 'unsent')
    writeDraft('account:ann', 'bob', 'unsent')
    const listed = shallowRef<any>()
    const sidebar = mountSidebar(threads, listed, async () => {})
    expect(sidebar.listed()).toEqual(['deleted'])

    // A query that failed.
    listed.value = null
    await settle()
    expect(sidebar.listed()).toEqual(['deleted'])
    expect(readDraft('account:ann', 'deleted')).toBe('unsent')

    listed.value = []
    await settle()
    expect(sidebar.listed()).toEqual([])
    expect(ids(threads.value)).toEqual(['bob'])
    expect(['deleted', 'bob'].map(id => readDraft('account:ann', id))).toEqual(['', 'unsent'])
  })
})

describe('the chat page', () => {
  async function mountChat(user: { id: string } | null) {
    const $auth = reactive({ user })
    const threadIdRef = ref('ann')
    const hooks: Record<string, () => void> = {}
    let context: any
    const started = vi.fn()
    Object.entries({
      until: () => ({
        toBeTruthy: async () => {},
      }),
      computed,
      ref,
      watch,
      watchEffect,
      onScopeDispose,
      useNuxtApp: () => ({
        $auth,
        hook: (name: string, run: () => void) => { hooks[name] = run },
      }),
      useThreadIdRef: () => threadIdRef,
      useHead: () => {},
      useLocalState: () => ref(false),
      resolveAgent: () => ({}),
      useSealApiKey: () => async () => undefined,
      sealStoredKeys: async () => {},
      separateOldKeys: async () => {},
      loadApiKeys: async () => {},
      withoutApiKeys: (settings: unknown) => settings,
      currentKeyOwner: () => 'guest',
      keysOf: () => ({}),
      provideChatContext: (value: unknown) => { context = value },
      isThreadVisible,
      threadReceiver,
      withholdLockerKeys,
    }).forEach(([name, value]) => vi.stubGlobal(name, value))

    const Slot = defineComponent({
      setup: (_, { slots }) => () => slots.default?.(),
    })
    const Nothing = {
      render: () => null,
    }
    const ChatInterface = defineComponent({
      setup() {
        started()
        return () => null
      },
    })
    mount({
      render: () => h(Suspense, null, {
        default: () => h(ChatRootApp),
      }),
    }, {
      global: {
        mocks: {
          $auth,
          $t: (key: string) => key,
        },
        components: {
          ChatGlobalsProvider: Slot,
          ChatHotkeysHook: Nothing,
          ChatSidebar: Nothing,
          ChatInterface,
          ChatFloatingMenu: Nothing,
          UnclaimedKeysDialog: Nothing,
        },
      },
    })
    await vi.waitFor(() => expect(started).toHaveBeenCalled())
    return {
      $auth,
      hooks,
      threadIdRef,
      started,
      context,
    }
  }

  beforeEach(() => {
    db.threads = [
      thread('guest'),
      thread('ann', 'ann'),
    ]
    setLockerKey('ann', 'key')
  })

  it('neither lists nor opens a thread of an account that is not signed in, and keeps it', async () => {
    const { $auth, context } = await mountChat(null)
    expect(ids(context.visibleThreads.value)).toEqual(['guest'])
    expect(context.activeThread.value).toBeUndefined()
    expect(getLockerKey('ann')).toBeUndefined()

    // The API answered late.
    $auth.user = { id: 'ann' }
    await nextTick()
    expect(ids(context.visibleThreads.value)).toEqual(['guest', 'ann'])
    expect(getLockerKey('ann')).toBe('key')
  })

  it('closes the open thread when the account leaves', async () => {
    const { $auth, hooks, threadIdRef, started } = await mountChat({ id: 'ann' })
    $auth.user = null
    await nextTick()
    expect(threadIdRef.value).toBe('')
    expect(started).toHaveBeenCalledTimes(2)

    threadIdRef.value = 'ann'
    hooks['auth:signOut']!()
    expect(threadIdRef.value).toBe('')
  })
})

describe('the end of a session', () => {
  async function startPlugin(user: { id: string } | null) {
    const $auth = reactive({ user })
    const hooks: Record<string, () => Promise<void>> = {}
    vi.stubGlobal('defineNuxtPlugin', (plugin: unknown) => plugin)
    vi.stubGlobal('useNuxtApp', () => ({ $auth }))
    vi.stubGlobal('watch', watch)
    vi.stubGlobal('watchEffect', watchEffect)
    vi.stubGlobal('forgetAccountThreads', forgetAccountThreads)
    vi.stubGlobal('leavingAccount', leavingAccount)
    vi.stubGlobal('keyOwner', keyOwner)
    vi.stubGlobal('removeDrafts', removeDrafts)
    vi.stubGlobal('allowDrafts', allowDrafts)
    const { default: plugin } = await import('../app/plugins/init')
    ;(plugin as any).setup({
      vueApp: { _context: null },
      hook: (name: string, run: () => Promise<void>) => { hooks[name] = run },
    })
    db.threads = [
      thread('guest'),
      thread('ann', 'ann'),
    ]
    return { $auth, hooks }
  }

  it('forgets the account\'s threads on sign-out', async () => {
    const { hooks } = await startPlugin({ id: 'ann' })
    const signingOut = hooks['auth:signOut']!()
    expect(leavingAccount.value).toBe('ann')
    await signingOut
    expect(ids(db.threads)).toEqual(['guest'])
  })

  it('forgets them when the API says that the session ended', async () => {
    const { $auth } = await startPlugin({ id: 'ann' })
    $auth.user = null
    await vi.waitFor(() => expect(ids(db.threads)).toEqual(['guest']))
  })

  it('forgets nothing while it is not known who is signed in, nor on sign-in', async () => {
    const { $auth } = await startPlugin(null)
    $auth.user = { id: 'bob' }
    await new Promise(resolve => setTimeout(resolve, 20))
    expect(ids(db.threads)).toEqual(['guest', 'ann'])
  })

  it('removes the keys and drafts of the account that was asked, also when its session ended meanwhile', async () => {
    const removeApiKeys = vi.fn()
    vi.stubGlobal('removeApiKeys', removeApiKeys)
    vi.stubGlobal('removeUnclaimedKeys', vi.fn())
    vi.stubGlobal('hasApiKeys', async () => true)
    vi.doMock('../app/components/chat/settings/SignOutKeysDialog.vue', () => ({
      default: defineComponent({
        emits: ['answer'],
        setup: (_, { emit }) => () => h('button', {
          id: 'remove',
          onClick: () => emit('answer', 'remove'),
        }),
      }),
    }))
    const render = vi.spyOn(document, 'createElement')
    const { $auth, hooks } = await startPlugin({ id: 'ann' })
    writeDraft('account:ann', 'a', 'unsent')
    const asking = (hooks['auth:beforeSignOut'] as any)({ isCancelled: false })
    const button = await vi.waitFor(() => {
      const found = render.mock.results.map(result => result.value as HTMLElement).find(element => element.id === 'remove')
      expect(found).toBeDefined()
      return found!
    })
    $auth.user = null
    button.click()
    await asking
    await hooks['auth:signOut']!()
    expect(removeApiKeys).toHaveBeenCalledWith('account:ann')
    expect(readDraft('account:ann', 'a')).toBe('')
  })
})
