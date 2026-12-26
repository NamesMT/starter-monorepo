import type { Id } from 'backend-convex/convex/_generated/dataModel'
import type { ConvexClient, ConvexHttpClient } from 'convex/browser'
import { api } from 'backend-convex/convex/_generated/api'

export interface refreshThreadArgs {
  threadId: Id<'threads'>
  chatContext: ChatContext
}
export async function refreshThread(convex: ConvexClient | ConvexHttpClient, { threadId, chatContext }: refreshThreadArgs) {
  await convex.query(api.threads.get, {
    threadId,
    lockerKey: getLockerKey(threadId),
  })
    .then((res) => {
      const foundLocallyAt = chatContext.threads.value.findIndex(t => t._id === threadId)
      if (foundLocallyAt !== -1)
        Object.assign(chatContext.threads.value[foundLocallyAt]!, res)
      else
        chatContext.threads.value.push(res)
    })
    .catch((e) => {
      if (getConvexErrorMessage(e) === 'Thread not found')
        dropThread(chatContext, threadId)
    })
}

export interface BranchThreadFromMessageArgs {
  messageId: Id<'messages'>
  sessionId?: string
  lockerKey?: string
}
export async function branchThreadFromMessage(convex: ConvexClient | ConvexHttpClient, {
  messageId,
  sessionId,
  lockerKey,
}: BranchThreadFromMessageArgs) {
  const { $init } = useNuxtApp()

  return await convex.mutation(api.threads.branchThreadFromMessage, {
    messageId,
    sessionId: sessionId ?? $init.sessionId,
    lockerKey,
  })
}

export interface CreateNewThreadArgs {
  title: string
}
export async function createNewThread(convex: ConvexClient | ConvexHttpClient, {
  title,
}: CreateNewThreadArgs) {
  const { $init } = useNuxtApp()

  // A guest's key is minted by the server (CSPRNG) and returned; a signed-in thread has none
  // until it is shared.
  return await convex.mutation(api.threads.create, {
    title,
    sessionId: $init.sessionId,
  })
}

export interface DeleteThreadArgs {
  threadId: Id<'threads'>
  lockerKey?: string
}
export async function deleteThread(convex: ConvexClient | ConvexHttpClient, {
  threadId,
  lockerKey,
}: DeleteThreadArgs) {
  await convex.mutation(api.threads.del, {
    threadId,
    lockerKey,
  })
}

export interface RenameThreadArgs {
  threadId: Id<'threads'>
  lockerKey?: string
  title: string
}
/** Returns the title as the server stored it. */
export async function renameThread(convex: ConvexClient | ConvexHttpClient, { threadId, lockerKey, title }: RenameThreadArgs) {
  return await convex.mutation(api.threads.rename, {
    threadId,
    lockerKey,
    title,
  })
}

export interface FreezeThreadArgs {
  threadId: Id<'threads'>
  lockerKey?: string
}
export async function freezeThread(convex: ConvexClient | ConvexHttpClient, { threadId, lockerKey }: FreezeThreadArgs) {
  return await convex.mutation(api.threads.freeze, {
    threadId,
    lockerKey,
  })
}

export interface UnfreezeThreadArgs {
  threadId: Id<'threads'>
  lockerKey?: string
}
export async function unfreezeThread(convex: ConvexClient | ConvexHttpClient, { threadId, lockerKey }: UnfreezeThreadArgs) {
  return await convex.mutation(api.threads.unfreeze, {
    threadId,
    lockerKey,
  })
}

export interface MigrateThreadToUserArgs {
  threadId: Id<'threads'>
  lockerKey?: string
}
export async function migrateThreadToUser(convex: ConvexClient | ConvexHttpClient, { threadId, lockerKey }: MigrateThreadToUserArgs) {
  return await convex.mutation(api.threads.migrateToUser, {
    threadId,
    lockerKey,
  })
}

/** Whether each claim made in this tab succeeded, by thread id. */
const claims = new Map<string, Promise<boolean>>()

/** Gives a guest's thread to the signed-in user. Whether it worked. */
export function claimThread(convex: ConvexClient | ConvexHttpClient, args: MigrateThreadToUserArgs) {
  const claim = migrateThreadToUser(convex, args).then(() => true, () => false)
  claims.set(args.threadId, claim)
  return claim
}

/** The threads claimed in this tab. Waits a second at most for claims that are on their way. */
export async function settledClaims() {
  const claimedIds = new Set<string>()
  await Promise.race([
    Promise.all([...claims].map(async ([id, claim]) => {
      if (await claim)
        claimedIds.add(id)
    })),
    new Promise(resolve => setTimeout(resolve, 1000)),
  ])
  return claimedIds
}

export interface GenerateThreadTitleArgs {
  threadId: Id<'threads'>
  lockerKey?: string
}
export async function generateThreadTitle(convex: ConvexClient | ConvexHttpClient, {
  threadId,
  lockerKey,
}: GenerateThreadTitleArgs) {
  await convex.action(api.threads.generateTitle, {
    threadId,
    lockerKey,
  })
}

export interface ThreadSetLockerKeyArgs {
  threadId: Id<'threads'>
  /** The key the caller already holds; proves ownership of an anonymous thread. */
  currentLockerKey?: string
}
export async function threadSetLockerKey(convex: ConvexClient | ConvexHttpClient, {
  threadId,
  currentLockerKey,
}: ThreadSetLockerKeyArgs) {
  return await convex.mutation(api.threads.setLockerKey, {
    threadId,
    currentLockerKey,
  })
}

/** The key of the link that only lets others read. `isNew` replaces it, so the earlier link stops working. */
export async function threadGetViewKey(convex: ConvexClient | ConvexHttpClient, args: ThreadSetLockerKeyArgs & { isNew?: boolean }) {
  return await convex.mutation(api.threads.getViewKey, args)
}
