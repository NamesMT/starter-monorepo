import { keyOwner } from './api-keys'
import { restoreDraft } from './chat'
import { leavingAccount } from './thread-ownership'
import { threadReceiver } from './utils'

/**
 * Unsent messages, by who wrote them (see `keyOwner`) and by thread. Without a thread: of the chat that is not
 * started yet. One entry each, so that tabs do not overwrite each other's.
 */

const GUEST = keyOwner(undefined)
const NEW = 'new'

function draftKey(owner: string, threadId: string) {
  return `chat/draft/${owner}/${threadId || NEW}`
}

export function readDraft(owner: string, threadId: string) {
  return localStorage.getItem(draftKey(owner, threadId)) ?? ''
}

/** Whether it needs no other place: `false` when the browser did not store it. */
export function writeDraft(owner: string, threadId: string, text: string) {
  // Its drafts were just removed, and the page is still open for a moment.
  if (leavingAccount.value && owner === keyOwner(leavingAccount.value))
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

export function removeDrafts(owner: string) {
  for (const threadId of threadsWithDraft(owner))
    localStorage.removeItem(draftKey(owner, threadId))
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
