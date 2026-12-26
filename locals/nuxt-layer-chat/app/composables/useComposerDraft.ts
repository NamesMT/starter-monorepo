import type { Ref } from 'vue'
import type { ChatAttachmentItem, ChatAttachmentManager } from '../utils/chat/attachments'
import { onScopeDispose, ref, watch } from 'vue'
import { restoreDraft } from '../utils/chat/chat'
import { claimDrafts, readDraft, writeDraft } from '../utils/chat/drafts'

export interface UseComposerDraftArgs {
  threadIdRef: Readonly<Ref<string | undefined>>
  /** Whose drafts these are, `undefined` while that is not known. */
  owner: Readonly<Ref<string | undefined>>
  /** The files in the composer. */
  attachments: Pick<ChatAttachmentManager, 'takeAll' | 'restore'>
}

/** What is in the composer: the unsent message of the open thread. Its text is stored, its files stay in the page. */
export function useComposerDraft({ threadIdRef, owner, attachments }: UseComposerDraftArgs) {
  const text = ref('')
  /** Of the threads that are not open. */
  const files = new Map<string, ChatAttachmentItem[]>()
  /** Texts whose owner is not known yet, or that the browser did not store. */
  const unstored = new Map<string, string>()
  let isDisposed = false

  const openThreadId = () => threadIdRef.value || ''
  function read(threadId: string) {
    return unstored.get(threadId) ?? (owner.value
      ? readDraft(owner.value, threadId)
      : '')
  }
  function write(threadId: string, draft: string) {
    if (owner.value && writeDraft(owner.value, threadId, draft))
      unstored.delete(threadId)
    else
      unstored.set(threadId, draft)
  }

  // All of this at once: a text must never be stored for the next thread or person.
  watch(owner, (owner, oldOwner) => {
    const typed = [...unstored]
    unstored.clear()
    if (owner) {
      claimDrafts(owner)
      for (const [threadId, draft] of oldOwner
        ? []
        : typed)
        write(threadId, restoreDraft(read(threadId), draft))
    }
    text.value = read(openThreadId())
  }, { flush: 'sync', immediate: true })
  watch(openThreadId, (threadId, oldThreadId) => {
    files.set(oldThreadId, attachments.takeAll())
    attachments.restore(files.get(threadId) ?? [])
    files.delete(threadId)
    text.value = read(threadId)
  }, { flush: 'sync' })
  watch(text, draft => write(openThreadId(), draft), { flush: 'sync' })

  /** Puts a message back that was not sent, ahead of what its thread has by now. */
  function add(threadId: string, message: { text: string, files: ChatAttachmentItem[] }) {
    // The account may have left since.
    if (isDisposed)
      return

    if (threadId === openThreadId()) {
      text.value = restoreDraft(message.text, text.value)
      attachments.restore(message.files)
    }
    else {
      write(threadId, restoreDraft(message.text, read(threadId)))
      files.set(threadId, [
        ...message.files,
        ...files.get(threadId) ?? [],
      ])
    }
  }

  /** Opens another thread for the draft of this one, which may not be the open one any more. */
  function takeAlong<T>(threadId: string, openThread: () => T) {
    const opened = openThread()
    if (threadId !== openThreadId()) {
      const message = {
        text: read(threadId),
        files: files.get(threadId) ?? [],
      }
      write(threadId, '')
      files.delete(threadId)
      add(openThreadId(), message)
    }
    return opened
  }

  /** For a thread that is gone. */
  function forget(threadId: string) {
    write(threadId, '')
    release(files.get(threadId))
    files.delete(threadId)
  }

  function release(items: ChatAttachmentItem[] = []) {
    for (const { previewUrl } of items) {
      if (previewUrl)
        URL.revokeObjectURL(previewUrl)
    }
  }
  onScopeDispose(() => {
    isDisposed = true
    files.forEach(release)
  })

  return {
    text,
    add,
    takeAlong,
    forget,
  }
}
