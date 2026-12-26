import { afterEach, expect, it, vi } from 'vitest'
import { getChatFallbackNickname, getChatNickname } from '../app/utils/chat/utils'

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

/** The name goes into the prompt, so also to the provider, and is shown to everyone in the thread. */
it.each([
  [
    'the first name, never the full one',
    { firstName: 'Ann', fullName: 'Ann Lee' },
    'Ann',
  ],
  [
    // What the API says for an account without one.
    'nobody for an account without a name',
    { firstName: 'N/A', fullName: 'N/A N/A' },
    'Anonymous',
  ],
  ['nobody for a guest', undefined, 'Anonymous'],
])('without a nickname it is %s', (_name, user, expected) => {
  vi.stubGlobal('useNuxtApp', () => ({
    $auth: { user },
  }))

  expect(getChatNickname()).toBe(expected)
  expect(getChatFallbackNickname()).toBe(expected)
  localStorage.setItem('chat/user-nickname', 'Nick')
  expect(getChatNickname()).toBe('Nick')
})
