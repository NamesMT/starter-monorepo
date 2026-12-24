import type { MaybeRefOrGetter } from 'vue'
import { destr } from 'destr'
import { computed, shallowReactive, toValue } from 'vue'

/** The keys that changed since the page opened, as `localStorage` is not reactive. */
const changedLockerKeys = shallowReactive(new Map<string, string>())

export function setLockerKey(kid: string, lockerKey: string) {
  localStorage.setItem(`locker_${kid}`, lockerKey)
  changedLockerKeys.set(kid, lockerKey)
}

export function getLockerKey(kid: string) {
  return localStorage.getItem(`locker_${kid}`) ?? undefined
}

/** A thread's key, also when a new share link replaces it here or in another tab. */
export function useLockerKey(kid: MaybeRefOrGetter<string | undefined>) {
  useEventListener('storage', ({ key, newValue }) => {
    if (key?.startsWith('locker_') && newValue)
      changedLockerKeys.set(key.slice('locker_'.length), newValue)
  })

  return computed(() => {
    const id = toValue(kid)
    return id
      ? changedLockerKeys.get(id) ?? getLockerKey(id)
      : undefined
  })
}

export function useChatNickname() {
  return useLocalState<string>(`chat/user-nickname`, () => '')
}

export function getChatNickname() {
  const { $auth } = useNuxtApp()

  const lSNickname = destr<string>(localStorage.getItem('chat/user-nickname') ?? '').trim()

  return lSNickname || $auth?.user?.fullName || 'Anonymous'
}

export function getChatFallbackNickname() {
  const { $auth } = useNuxtApp()
  return $auth?.user?.fullName || 'Anonymous'
}
