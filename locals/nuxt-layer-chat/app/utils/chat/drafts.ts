import type { ChatContext } from './chat'
import { keyOwner } from './api-keys'
import { restoreDraft } from './chat'
import { threadReceiver } from './utils'

/**
 * Unsent messages, by who wrote them (see `keyOwner`) and by thread. Without a thread: of the chat that is not
 * started yet. One entry each, so that tabs do not overwrite each other's.
 */

const GUEST = keyOwner(undefined)
const NEW = 'new'
/** Who signed out last. A session that ends by itself keeps its drafts. */
const SIGNED_OUT = 'chat/signedOut'

function draftKey(owner: string, threadId: string) {
  return `chat/draft/${owner}/${threadId || NEW}`
}

export function readDraft(owner: string, threadId: string) {
  return localStorage.getItem(draftKey(owner, threadId)) ?? ''
}

/** Whether it needs no other place: `false` when the browser did not store it. */
export function writeDraft(owner: string, threadId: string, text: string) {
  // Its drafts were just removed, but its page can still be open, here or in another tab.
  if (localStorage.getItem(SIGNED_OUT) === owner)
    return true

  try {
    if (text)
      localStorage.setItem(draftKey(owner, threadId), text)
    else
      localStorage.removeItem(draftKey(owner, threadId))
    return true
  }
  catch (error) {
    console.warn('Failed to store a draft:', error)
    return false
  }
}

/** The threads that have a draft of this owner. */
function threadsWithDraft(owner: string) {
  const prefix = draftKey(owner, NEW).slice(0, -NEW.length)
  return Object.keys(localStorage)
    .filter(key => key.startsWith(prefix))
    .map(key => key.slice(prefix.length))
}

/** For an account that signs out. No tab stores more of it until {@link allowDrafts}. */
export function removeDrafts(owner: string) {
  for (const threadId of threadsWithDraft(owner))
    localStorage.removeItem(draftKey(owner, threadId))
  localStorage.setItem(SIGNED_OUT, owner)
}

/**
 * Takes a thread that is gone off the list, with the draft of who is here now. The list alone does not say that: it also
 * gets shorter when a session ends, whose drafts stay.
 */
export function dropThread({ threads, apiKeyOwner }: Pick<ChatContext, 'threads' | 'apiKeyOwner'>, threadId: string) {
  const index = threads.value.findIndex(({ _id }) => _id === threadId)
  // In place: a filtered copy has reactive objects in it, which IndexedDB does not store.
  if (index !== -1)
    threads.value.splice(index, 1)
  if (apiKeyOwner.value)
    writeDraft(apiKeyOwner.value, threadId, '')
}

/** To be called when an account is signed in. */
export function allowDrafts(owner: string) {
  if (localStorage.getItem(SIGNED_OUT) === owner)
    localStorage.removeItem(SIGNED_OUT)
}

/** Gives what a guest wrote to the account that signs in, like the guest's own threads. */
export function claimDrafts(owner: string) {
  if (owner === GUEST)
    return

  for (const threadId of threadsWithDraft(GUEST)) {
    if (threadReceiver(threadId) !== undefined)
      continue
    if (writeDraft(owner, threadId, restoreDraft(readDraft(GUEST, threadId), readDraft(owner, threadId))))
      writeDraft(GUEST, threadId, '')
  }
}
