import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import * as vue from 'vue'

beforeEach(() => {
  for (const name of [
    'computed',
    'provide',
    'reactive',
    'ref',
    'useId',
  ] as const)
    vi.stubGlobal(name, vue[name])
  vi.stubGlobal('useChatContext', () => ({
    insaneUI: vue.ref(false),
  }))
  vi.stubGlobal('useI18n', () => ({
    ts: (key: string) => key,
  }))
})
afterEach(() => vi.unstubAllGlobals())

async function mountCard(message: object, canRewrite = true) {
  const { default: ChatMessageCard } = await import('../app/components/chat/interface/ChatMessageCard.vue')
  return mount(ChatMessageCard as any, {
    props: {
      canRewrite,
      message: {
        _id: 'm',
        role: 'assistant',
        parts: [],
        ...message,
      },
    },
    global: {
      stubs: {
        Button: { template: '<button><slot /></button>' },
        CardBranchOffButton: true,
        CardCopyButton: true,
        CardRegenerateButton: true,
        ChatMessageTokens: {
          props: ['usage'],
          template: '<i>{{ usage.input }}/{{ usage.output }}</i>',
        },
        ChatMessageAttachments: true,
        Skeleton: true,
      },
      mocks: {
        $t: (key: string) => key,
      },
    },
  })
}

it('says what went wrong, then what the provider said as plain text, and offers to try again', async () => {
  const card = await mountCard({
    error: { code: 'rateLimited', detail: '<img src="https://evil.test/x">' },
  })

  expect(card.text()).toMatch(/chat\.error\.rateLimited.*<img src/s)
  expect(card.find('img').exists()).toBe(false)
  await card.get('button').trigger('click')
  expect(card.emitted('regenerateClicked')).toHaveLength(1)
})

it('has words for an error of a newer version, and for a reply that was cut off', async () => {
  const unknown = await mountCard({
    error: { code: 'invented' },
  })
  expect(unknown.text()).toContain('chat.error.unknown')
  expect((await mountCard({ cutOff: true })).text()).toContain('chat.message.cutOff')
})

it('offers a new try only to those who may rewrite the thread, and shows nothing while one runs', async () => {
  const failed = {
    error: { code: 'unknown' },
  }
  expect((await mountCard(failed, false)).find('button').exists()).toBe(false)
  expect((await mountCard({ ...failed, isStreaming: true })).text()).not.toContain('chat.error')
})

it('shows the tokens of a complete reply, if they are known', async () => {
  const usage = { input: 12, output: 3 }
  expect((await mountCard({ usage })).get('i').text()).toBe('12/3')
  expect((await mountCard({ usage, isStreaming: true })).find('i').exists()).toBe(false)
  expect((await mountCard({})).find('i').exists()).toBe(false)
})

it('is named by a heading, so that screen readers can jump to it', async () => {
  const card = await mountCard({
    role: 'user',
    context: { from: 'Ann' },
  })
  const heading = card.get('h2')
  expect(heading.text()).toBe('Ann')
  expect(card.get('[role=article]').attributes('aria-labelledby')).toBe(heading.attributes('id'))
})
