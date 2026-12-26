import { mount } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import App from '#layers/nuxt-layer-common/app/app.vue'
import ChatPage from '../app/pages/chat/[...all].vue'
// Nuxt does not export it, and this has to be the function that the site runs.
// eslint-disable-next-line antfu/no-import-dist, antfu/no-import-node-modules-by-path
import { generateRouteKey } from '../node_modules/nuxt/dist/pages/runtime/utils.js'

afterEach(() => vi.unstubAllGlobals())

const Slot = defineComponent({
  setup: (_, { slots }) => () => slots.default?.(),
})
const Page = defineComponent({
  render: () => h('div'),
})

/** The key Nuxt gives a page in our `app.vue`: another key means a new component. */
function keyOf(path: string, params: Record<string, string>, key?: string) {
  vi.stubGlobal('useSiteConfig', () => ({}))
  let pageKey: unknown
  const NuxtPage = defineComponent({
    inheritAttrs: false,
    props: {
      pageKey: { type: null, default: null },
    },
    setup(props) {
      pageKey = props.pageKey
      return () => null
    },
  })
  mount(App, {
    global: {
      stubs: { GlobalProvider: Slot, NuxtLayout: Slot, NuxtPage },
    },
  }).unmount()

  const route = {
    name: 'page',
    params,
    matched: [
      {
        path,
        components: { default: Page },
        meta: { key },
      },
    ],
  }
  return generateRouteKey({
    route,
    Component: h(Page),
  } as never, pageKey as never)
}

it('starts a page over for another record, unless the page sets its own key', () => {
  expect(keyOf('/orders/:id()', { id: '1' })).not.toBe(keyOf('/orders/:id()', { id: '2' }))
  expect(keyOf('/orders/:id()', { id: '1' }, 'orders')).toBe('orders')
})

it('keeps the chat page while its address changes to the new thread', () => {
  const definePageMeta = vi.fn()
  vi.stubGlobal('definePageMeta', definePageMeta)
  vi.stubGlobal('useRuntimeConfig', () => ({
    public: { convexUrl: '' },
  }))
  mount(ChatPage, {
    global: {
      mocks: {
        $t: (key: string) => key,
      },
      stubs: { ChatRootApp: true },
    },
  }).unmount()
  const { key } = definePageMeta.mock.calls[0]![0]

  expect(keyOf('/chat/:all(.*)*', { all: '' }, key)).toBe(keyOf('/chat/:all(.*)*', { all: 'thread' }, key))
})
