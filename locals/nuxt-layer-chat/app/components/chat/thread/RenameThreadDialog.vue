<script setup lang="ts">
import type { Doc } from 'backend-convex/convex/_generated/dataModel'
import { toast } from 'vue-sonner'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#layers/nuxt-layer-common/app/lib/shadcn/components/ui/dialog'

const { thread } = defineProps<{
  thread: Doc<'threads'>
}>()

const emit = defineEmits<{
  closeAutoFocus: [event: Event]
}>()

const open = defineModel<boolean>('open', { required: true })

const convex = useConvexClient()
const { threads } = useChatContext()

const title = ref('')
watch(open, (isOpen) => {
  if (isOpen)
    title.value = thread.title
})

const isSaving = ref(false)
async function save() {
  if (isSaving.value || !title.value.trim())
    return

  const threadId = thread._id
  isSaving.value = true
  try {
    const stored = await renameThread(convex, {
      threadId,
      lockerKey: getLockerKey(threadId),
      title: title.value,
    })
    const listed = threads.value.find(({ _id }) => _id === threadId)
    if (listed)
      listed.title = stored
    open.value = false
  }
  catch (error) {
    console.error('Failed to rename the thread:', error)
    toast.error(getConvexErrorMessage(error as Error))
  }
  finally {
    isSaving.value = false
  }
}
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent @close-auto-focus="emit('closeAutoFocus', $event)">
      <DialogHeader>
        <DialogTitle>{{ $t('chat.thread.rename') }}</DialogTitle>
      </DialogHeader>
      <form class="gap-5 grid" @submit.prevent="save()">
        <Input v-model="title" maxlength="200" :aria-label="$ts('chat.thread.rename')" />
        <DialogFooter>
          <Button type="button" variant="outline" @click="open = false">
            {{ $t('cancel') }}
          </Button>
          <Button type="submit" :disabled="isSaving || !title.trim()">
            {{ $t('confirm') }}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
</template>
