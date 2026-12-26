import { beforeEach, expect, it, vi } from 'vitest'
import { effectScope, ref, shallowRef } from 'vue'
import { useComposerDraft } from '../app/composables/useComposerDraft'
import { allowDrafts, claimDrafts, readDraft, removeDrafts, writeDraft } from '../app/utils/chat/drafts'
import { markThreadReceived } from '../app/utils/chat/utils'

const ANN = 'account:ann'

beforeEach(() => {
  localStorage.clear()
})

/** A composer with `threadId` open. Its files are only names here. */
function openComposer({ owner = 'guest', threadId = '' }: { owner?: string | null, threadId?: string } = {}) {
  const scope = effectScope()
  const threadIdRef = ref<string | undefined>(threadId)
  const ownerRef = ref(owner ?? undefined)
  const staged = shallowRef<any[]>([])
  const attachments = {
    takeAll: () => staged.value.splice(0),
    restore: (files: any[]) => {
      staged.value = [
        ...files,
        ...staged.value,
      ]
    },
  }
  const draft = scope.run(() => useComposerDraft({ threadIdRef, owner: ownerRef, attachments }))!
  return {
    ...draft,
    threadIdRef,
    owner: ownerRef,
    staged,
    close: () => scope.stop(),
  }
}

it('removes one owner\'s drafts, and stores no new one, from any tab, until that account signs in again', () => {
  writeDraft(ANN, 'a', 'hers')
  writeDraft('account:ann2', 'a', 'another\'s')
  writeDraft('guest', '', 'a guest\'s')

  removeDrafts(ANN)
  writeDraft(ANN, 'a', 'hers')
  expect(readDraft(ANN, 'a')).toBe('')
  expect(readDraft('account:ann2', 'a')).toBe('another\'s')
  expect(readDraft('guest', '')).toBe('a guest\'s')

  allowDrafts('account:ann2')
  writeDraft(ANN, 'a', 'hers')
  expect(readDraft(ANN, 'a')).toBe('')
  allowDrafts(ANN)
  writeDraft(ANN, 'a', 'hers')
  expect(readDraft(ANN, 'a')).toBe('hers')
})

it('gives a guest\'s drafts to the account that signs in, but none of a received thread', () => {
  writeDraft('guest', '', 'typed as a guest')
  writeDraft(ANN, '', 'older')
  writeDraft('guest', 'received', 'for a friend')
  markThreadReceived('received', undefined)

  claimDrafts(ANN)
  expect(readDraft(ANN, '')).toBe('typed as a guest\nolder')
  expect(readDraft('guest', '')).toBe('')
  expect(readDraft(ANN, 'received')).toBe('')
  expect(readDraft('guest', 'received')).toBe('for a friend')
})

it('works without a storage that takes the text', () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const setItem = vi.fn(() => { throw new Error('full') })
  vi.stubGlobal('localStorage', {
    getItem: () => null,
    setItem,
    removeItem: () => {},
  })
  const composer = openComposer()
  composer.text.value = 'long'
  expect(setItem).toHaveBeenCalled()
  composer.threadIdRef.value = 'b'
  expect(composer.text.value).toBe('')
  composer.threadIdRef.value = ''
  expect(composer.text.value).toBe('long')
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('keeps a text apart until its owner is known, and stores it then', () => {
  writeDraft(ANN, 'a', 'stored')
  const composer = openComposer({ owner: null, threadId: 'a' })
  composer.text.value = 'typed'
  composer.threadIdRef.value = 'b'
  expect(composer.text.value).toBe('')
  expect(localStorage.length).toBe(1)

  composer.threadIdRef.value = 'a'
  expect(composer.text.value).toBe('typed')
  composer.owner.value = ANN
  expect(composer.text.value).toBe('stored\ntyped')
})

it('shows nothing of the account whose session ended', () => {
  const composer = openComposer({ owner: ANN, threadId: 'a' })
  composer.text.value = 'secret'
  composer.owner.value = 'guest'
  expect(composer.text.value).toBe('')
  expect(readDraft('guest', 'a')).toBe('')
  expect(readDraft(ANN, 'a')).toBe('secret')
})

it('puts a message back into its own thread, also when that is closed', () => {
  const composer = openComposer({ threadId: 'a' })
  composer.text.value = 'next'
  composer.add('a', {
    text: 'refused',
    files: ['1' as any],
  })
  composer.threadIdRef.value = 'b'
  composer.add('a', {
    text: 'later',
    files: ['2' as any],
  })
  expect([composer.text.value, composer.staged.value]).toEqual(['', []])

  composer.threadIdRef.value = 'a'
  expect([composer.text.value, composer.staged.value]).toEqual([
    'later\nrefused\nnext',
    ['2', '1'],
  ])

  // The account may be gone by now.
  composer.close()
  composer.add('b', { text: 'too late', files: [] })
  expect(readDraft('guest', 'b')).toBe('')
})

it('moves to another thread only when asked to', () => {
  const composer = openComposer()
  composer.text.value = 'first'
  composer.staged.value = ['1']
  composer.takeAlong('', () => { composer.threadIdRef.value = 'created' })
  expect([composer.text.value, composer.staged.value]).toEqual([
    'first',
    ['1'],
  ])
  expect(readDraft('guest', 'created')).toBe('first')
  expect(readDraft('guest', '')).toBe('')

  // Someone went to another thread while the next one was made.
  composer.threadIdRef.value = 'b'
  composer.text.value = 'for b'
  composer.takeAlong('created', () => { composer.threadIdRef.value = 'branch' })
  expect([composer.text.value, composer.staged.value]).toEqual([
    'first',
    ['1'],
  ])
  expect(readDraft('guest', 'b')).toBe('for b')
})
