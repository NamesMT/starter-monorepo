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

const convex = useConvexClient()
const threadIdRef = useThreadIdRef()
const chatContext = useChatContext()

async function _deleteThread() {
  if (threadIdRef.value === thread._id)
    threadIdRef.value = ''

  dropThread(chatContext, thread._id)
  emit('removed')
  await deleteThread(convex, {
    threadId: thread._id,
    lockerKey: thread.userId
      ? undefined
      : getLockerKey(thread._id),
  })
}

// Shift-click skips the dialog.
defineExpose({ skipDialog: _deleteThread })
</script>

<template>
  <AlertDialog v-model:open="open">
    <AlertDialogContent @close-auto-focus="emit('closeAutoFocus', $event)">
      <AlertDialogHeader>
        <AlertDialogTitle>{{ $t('chat.alert.deleteThread.title') }}</AlertDialogTitle>
        <AlertDialogDescription class="whitespace-pre-line">
          {{ $t('chat.alert.deleteThread.description', { name: thread.title }) }}
        </AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel>{{ $t('cancel') }}</AlertDialogCancel>
        <AlertDialogAction class="text-destructive-foreground bg-destructive" @click="_deleteThread()">
          {{ $t('confirm') }}
        </AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
</template>
