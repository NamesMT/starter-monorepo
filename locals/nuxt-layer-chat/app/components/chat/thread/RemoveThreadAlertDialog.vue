<script setup lang="ts">
import type { Doc } from 'backend-convex/convex/_generated/dataModel'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '#layers/nuxt-layer-common/app/lib/shadcn/components/ui/alert-dialog'

const { thread } = defineProps<{
  thread: Doc<'threads'>
}>()

const emit = defineEmits<{
  closeAutoFocus: [event: Event]
  removed: []
}>()

const open = defineModel<boolean>('open', { required: true })

const threadIdRef = useThreadIdRef()
const chatContext = useChatContext()
const { pinnedThreadIds } = chatContext

/** Only this browser forgets the thread. Its link opens it again. */
async function removeThread() {
  const threadId = thread._id
  // Its address can still carry the key.
  if (threadIdRef.value === threadId)
    await navigateTo('/chat')

  forgetLockerKey(threadId)
  pinnedThreadIds.value = pinnedThreadIds.value.filter(id => id !== threadId)
  dropThread(chatContext, threadId)
  emit('removed')
}
</script>

<template>
  <AlertDialog v-model:open="open">
    <AlertDialogContent @close-auto-focus="emit('closeAutoFocus', $event)">
      <AlertDialogHeader>
        <AlertDialogTitle>{{ $t('chat.thread.remove') }}</AlertDialogTitle>
        <AlertDialogDescription class="whitespace-pre-line">
          {{ $t('chat.alert.removeThread.description', { name: thread.title }) }}
        </AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel>{{ $t('cancel') }}</AlertDialogCancel>
        <AlertDialogAction @click="removeThread()">
          {{ $t('confirm') }}
        </AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
</template>
