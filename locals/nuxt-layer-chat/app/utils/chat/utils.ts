import type { MaybeRefOrGetter } from 'vue'
import { destr } from 'destr'
import { computed, shallowReactive, shallowRef, toValue } from 'vue'

/** The keys that changed since the page opened, as `localStorage` is not reactive. */
const changedLockerKeys = shallowReactive(new Map<string, string>())

export function setLockerKey(kid: string, lockerKey: string) {
  localStorage.setItem(`locker_${kid}`, lockerKey)
  changedLockerKeys.set(kid, lockerKey)
}

/** Removes the key and the mark of a thread that leaves this browser. */
export function forgetLockerKey(kid: string) {
  localStorage.removeItem(`locker_${kid}`)
  localStorage.removeItem(`received_${kid}`)
  changedLockerKeys.delete(kid)
}

const withheldKeys = shallowRef(new Set<string>())

/** Threads whose saved key must not open them for now, as they belong to another account. */
export function withholdLockerKeys(kids: string[]) {
  withheldKeys.value = new Set(kids)
}

/** Remembers that this viewer got a thread through a share link, so it is never claimed. */
export function markThreadReceived(kid: string, viewerId: string | undefined) {
  localStorage.setItem(`received_${kid}`, viewerId ?? '')
}

/** Who opened a thread by its share link here: a user id, `''` for a guest, `undefined` if nobody did. */
export function threadReceiver(kid: string) {
  return localStorage.getItem(`received_${kid}`) ?? undefined
}

export function getLockerKey(kid: string) {
  if (withheldKeys.value.has(kid))
    return undefined

  return localStorage.getItem(`locker_${kid}`) ?? undefined
}

/** A thread's key, also when a new share link replaces it here or in another tab. */
export function useLockerKey(kid: MaybeRefOrGetter<string | undefined>) {
  useEventListener('storage', ({ key, newValue }) => {
    if (!key?.startsWith('locker_'))
      return

    const kid = key.slice('locker_'.length)
    if (newValue)
      changedLockerKeys.set(kid, newValue)
    else
      changedLockerKeys.delete(kid)
  })

  return computed(() => {
    const id = toValue(kid)
    return id && !withheldKeys.value.has(id)
      ? changedLockerKeys.get(id) ?? getLockerKey(id)
      : undefined
  })
}

export function useChatNickname() {
  return useLocalState<string>(`chat/user-nickname`, () => '')
}

export function getChatNickname() {
  const lSNickname = destr<string>(localStorage.getItem('chat/user-nickname') ?? '').trim()

  return lSNickname || getChatFallbackNickname()
}

/** Never the full name: it is sent to the AI provider and shown to everyone in the thread. */
export function getChatFallbackNickname() {
  const { $auth } = useNuxtApp()
  const firstName = $auth?.user?.firstName

  // `N/A` is what the API says for an account without one.
  return firstName && firstName !== 'N/A'
    ? firstName
    : 'Anonymous'
}
