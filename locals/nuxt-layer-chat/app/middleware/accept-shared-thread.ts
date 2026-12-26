import type { Doc, Id } from 'backend-convex/convex/_generated/dataModel'
import { isViewKey } from '@local/common/src/chat'
import { useIDBKeyval } from '@vueuse/integrations/useIDBKeyval'
import { api } from 'backend-convex/convex/_generated/api'

export default defineNuxtRouteMiddleware(async (to) => {
  if (import.meta.server)
    return

  // Route middleware runs before the navigation is committed, so `useRoute()` (and
  // therefore `useThreadIdRef()`) can still point at the previous route. Read the
  // target params instead.
  const routeAll = to.params.all
  const threadId = (Array.isArray(routeAll)
    ? routeAll[0]
    : routeAll) as Id<'threads'> | undefined
  const lockerKey = to.query.lockerKey?.toString()

  if (!threadId || !lockerKey || !useRuntimeConfig().public.convexUrl)
    return

  // Vue only gives it out before the first `await`.
  const convex = useConvexClient()
  const { $auth, $authReady } = useNuxtApp()
  // Before it is known who opens the link, it would look like a guest's.
  await $authReady

  const receiver = threadReceiver(threadId)
  if ((receiver === '' || (receiver && receiver === $auth.user?.id)) && getLockerKey(threadId) === lockerKey)
    return

  // A link for reading takes nothing away from who could already write.
  const ownKey = getLockerKey(threadId)
  if (isViewKey(lockerKey) && ownKey && !isViewKey(ownKey)) {
    const thread = await convex.query(api.threads.get, { threadId, lockerKey: ownKey }).catch(() => undefined)
    if (thread && isThreadVisible(thread, $auth.user?.id, threadReceiver))
      return
  }

  const { data: threads, isFinished } = useIDBKeyval<Doc<'threads'>[]>('chat/threads', [])

  try {
    const thread = await convex.query(api.threads.get, { threadId, lockerKey })

    await until(isFinished).toBeTruthy()

    const existingThread = threads.value.find(t => t._id === threadId)
    const isOwnAccounts = !!thread.userId && thread.userId === $auth.user?.id
    const isForReading = isViewKey(lockerKey) && !isOwnAccounts
    if (isForReading || comesFromSomeoneElse(thread, $auth.user?.id, !!existingThread))
      markThreadReceived(threadId, $auth.user?.id)

    if (existingThread)
      Object.assign(existingThread, thread)
    else
      threads.value.unshift(thread)

    // An owner gets the thread whatever the key, so an outdated link must not replace theirs.
    if (isForReading || thread.lockerKey === lockerKey)
      setLockerKey(threadId, lockerKey)
  }
  catch (error) {
    console.error('Failed to accept the shared thread:', error)
  }
})
