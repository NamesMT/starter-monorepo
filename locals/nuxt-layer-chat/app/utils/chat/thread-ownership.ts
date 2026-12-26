import type { Doc } from 'backend-convex/convex/_generated/dataModel'
import { isViewKey } from '@local/common/src/chat'
import { until } from '@vueuse/core'
import { useIDBKeyval } from '@vueuse/integrations/useIDBKeyval'
import { effectScope, shallowRef, toRaw } from 'vue'
import { settledClaims } from './thread'
import { forgetLockerKey, threadReceiver } from './utils'

type Thread = Pick<Doc<'threads'>, '_id' | 'userId'>
type ReceiverOf = typeof threadReceiver

/** Whether a thread opened by its share link is someone else's. `isKnown`: this browser already lists it. */
export function comesFromSomeoneElse(thread: Thread, viewerId: string | undefined, isKnown: boolean) {
  return thread.userId
    ? thread.userId !== viewerId
    : !isKnown
}

/** Whether a stored thread is shown to the viewer (`undefined`: a guest, or not known yet). */
export function isThreadVisible(thread: Thread, viewerId: string | undefined, receiverOf: ReceiverOf) {
  if (viewerId && thread.userId === viewerId)
    return true

  const receiver = receiverOf(thread._id)
  return receiver
    ? receiver === viewerId
    : !thread.userId || receiver === ''
}

/** Whether the thread is the viewer's to change: their account's, or a guest's whose key they hold. */
export function isThreadOwner(thread: Pick<Thread, 'userId'>, viewerId: string | undefined, lockerKey: string | undefined) {
  return thread.userId
    ? thread.userId === viewerId
    : !isViewKey(lockerKey)
}

/** Whether signing in makes the thread the user's. A received one stays with whoever shared it. */
export function isThreadClaimable(thread: Thread, receiverOf: ReceiverOf) {
  return !thread.userId && receiverOf(thread._id) === undefined
}

/** Whether the viewer can take a received thread off the list. One that the server lists for them would come back. */
export function isThreadRemovable(
  thread: Thread & Pick<Doc<'threads'>, 'sessionId'>,
  { viewerId, sessionId }: { viewerId: string | undefined, sessionId: string },
  receiverOf: ReceiverOf,
) {
  return receiverOf(thread._id) !== undefined
    && thread.sessionId !== sessionId
    && !(thread.userId && thread.userId === viewerId)
}

/** Whether a stored thread leaves the browser when this account signs out. What a guest received stays. */
export function isThreadForgotten(thread: Thread, accountId: string | undefined, receiverOf: ReceiverOf) {
  return !!(receiverOf(thread._id) ?? thread.userId) || (!!thread.userId && thread.userId === accountId)
}

/**
 * The stored threads, updated with the ones the server listed.
 *
 * Only an account's list is complete, so only the viewer's own threads can be missing from it because
 * they were deleted. Threads of other accounts are kept, as the viewer may just not be known yet.
 */
export function mergeThreads<T extends Thread & { timestamp: number }>(
  stored: T[],
  listed: T[],
  viewerId: string | undefined,
  receiverOf: ReceiverOf,
) {
  const storedIds = new Set(stored.map(thread => thread._id))
  const listedIds = new Set(listed.map(thread => thread._id))

  return [
    // A guest's list can have what an account wrote in this tab before its session ended.
    ...listed.filter(thread => storedIds.has(thread._id) || isThreadVisible(thread, viewerId, receiverOf)),
    ...stored.filter(thread => !listedIds.has(thread._id) && !(viewerId && thread.userId === viewerId)),
  ].sort((a, b) => b.timestamp - a.timestamp)
}

/** The account being signed out: its list still arrives until the page is left, and must not be stored again. */
export const leavingAccount = shallowRef<string>()

/** Removes an account's threads and their keys from this browser, also from other open tabs. */
export async function forgetAccountThreads(accountId: string | undefined) {
  // Its stored copy can still look like a guest's.
  const claimedIds = await settledClaims()

  const scope = effectScope()
  try {
    let failure: unknown
    const { data, isFinished, set } = scope.run(() => useIDBKeyval<Doc<'threads'>[]>('chat/threads', [], {
      onError: (error) => { failure = error },
    }))!
    await until(isFinished).toBe(true)
    // Not read is not empty: writing now would remove the guest's threads too.
    if (failure)
      throw failure

    const threads = toRaw(data.value)
    const forgotten = new Set(threads.filter(thread =>
      claimedIds.has(thread._id) || isThreadForgotten(thread, accountId, threadReceiver),
    ))
    for (const { _id } of forgotten)
      forgetLockerKey(_id)
    await set(threads.filter(thread => !forgotten.has(thread)))
    if (failure)
      throw failure
  }
  finally {
    scope.stop()
  }
}
