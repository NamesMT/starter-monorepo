<script setup lang="ts">
import type { Doc } from 'backend-convex/convex/_generated/dataModel'
import { isViewKey } from '@local/common/src/chat'
import { toast } from 'vue-sonner'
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
import Button from '#layers/nuxt-layer-common/app/lib/shadcn/components/ui/button/Button.vue'

const { thread } = defineProps<{
  thread: Doc<'threads'>
}>()

const emit = defineEmits<{
  closeAutoFocus: [event: Event]
}>()

const open = defineModel<boolean>('open', { required: true })

const convex = useConvexClient()
const { ts } = useI18n()

const access = ref<'read' | 'write'>('read')
const accessOptions = computed(() => [
  { value: 'read', hint: 'readHint' },
  // Whoever has a guest's key is that guest.
  {
    value: 'write',
    hint: thread.userId ? 'writeHint' : 'writeHintGuest',
  },
] as const)
const isLinkShown = ref(false)
watch(access, () => { isLinkShown.value = false })
watch(open, (isOpen) => {
  if (isOpen)
    startOver()
})

function startOver() {
  access.value = 'read'
  isLinkShown.value = false
}

const localLockerKey = useLockerKey(() => thread._id)
// The server only lists the key of an account's thread; that of a guest is only in this browser.
const lockerKey = computed(() => (thread.userId
  ? [thread.lockerKey, localLockerKey.value]
  : [localLockerKey.value, thread.lockerKey]
).find(key => key && !isViewKey(key)))
const viewKey = ref<string>()
const link = computed(() => {
  const key = access.value === 'read'
    ? viewKey.value
    : lockerKey.value
  return isLinkShown.value && key
    ? `${window.location.origin}/chat/${thread._id}?lockerKey=${key}`
    : ''
})

/** Makes sure that there is a key. `isNew` replaces it, so earlier links stop working. */
async function prepareKey({ isNew = false } = {}) {
  // Proves ownership when the caller is a guest, not the signed-in owner.
  const args = { threadId: thread._id, currentLockerKey: lockerKey.value }
  if (access.value === 'read') {
    viewKey.value = (await threadGetViewKey(convex, { ...args, isNew })).viewKey
  }
  else if (isNew || !lockerKey.value) {
    const { lockerKey: newLockerKey } = await threadSetLockerKey(convex, args)
    setLockerKey(thread._id, newLockerKey)
  }
}

const isPending = ref(false)
async function showLink() {
  isPending.value = true
  try {
    await prepareKey()
    isLinkShown.value = true
  }
  catch (error) {
    console.error('Failed to prepare the share link:', error)
    toast.error(ts('chat.toast.shareLinkFailed'))
  }
  finally {
    isPending.value = false
  }
}

async function replaceLink() {
  isPending.value = true
  try {
    await prepareKey({ isNew: true })
    toast(ts('chat.toast.shareLinkReplaced'))
  }
  catch (error) {
    console.error('Failed to replace the share link:', error)
    toast.error(ts('chat.toast.shareLinkFailed'))
  }
  finally {
    isPending.value = false
  }
}

async function shareAndCopy() {
  open.value = false
  await showLink()
  if (!link.value)
    return

  if (await copyTextToClipboard(link.value))
    toast(ts('chat.toast.threadShareLinkCopied'))
  else
    toast.error(ts('chat.toast.copyFailed'))
}

// Shift-click skips the dialog.
defineExpose({
  skipDialog: () => {
    startOver()
    return shareAndCopy()
  },
})
</script>

<template>
  <AlertDialog v-model:open="open">
    <AlertDialogContent @close-auto-focus="emit('closeAutoFocus', $event)">
      <AlertDialogHeader>
        <AlertDialogTitle>{{ $t('chat.alert.shareThread.title') }}</AlertDialogTitle>
        <AlertDialogDescription>
          {{ $t('chat.alert.shareThread.description', { name: thread.title }) }}
        </AlertDialogDescription>
      </AlertDialogHeader>
      <fieldset class="gap-2 grid" :disabled="isPending">
        <legend class="sr-only">
          {{ $t('chat.alert.shareThread.access') }}
        </legend>
        <label
          v-for="{ value, hint } of accessOptions" :key="value"
          class="text-sm p-3 border rounded-lg flex gap-3 cursor-pointer transition-colors has-[:checked]:border-primary hover:bg-accent/50 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring"
        >
          <input v-model="access" type="radio" name="access" :value class="mt-0.5 outline-none accent-primary shrink-0 size-4">
          <span class="gap-1 grid">
            <span class="font-medium">{{ $t(`chat.alert.shareThread.${value}`) }}</span>
            <span class="text-xs text-muted-foreground whitespace-pre-line">{{ $t(`chat.alert.shareThread.${hint}`) }}</span>
          </span>
        </label>
      </fieldset>
      <div v-if="link" class="gap-2 grid">
        <div class="relative">
          <Input :model-value="link" disabled />
          <CodeCopy :code="link" class="right-0 top-0 absolute hover:text-accent-foreground rounded-md! size-10! hover:bg-accent!" />
        </div>
        <p class="text-xs text-muted-foreground">
          {{ $t(access === 'read' ? 'chat.alert.shareThread.newLinkHint' : 'chat.alert.shareThread.newWriteLinkHint') }}
        </p>
      </div>
      <AlertDialogFooter>
        <template v-if="!link">
          <AlertDialogCancel>{{ $t('cancel') }}</AlertDialogCancel>
          <Button :disabled="isPending" @click.exact="showLink()" @click.shift="shareAndCopy()">
            {{ $t('confirm') }}
          </Button>
        </template>
        <template v-else>
          <Button variant="outline" :disabled="isPending" @click="replaceLink()">
            {{ $t('chat.alert.shareThread.newLink') }}
          </Button>
          <AlertDialogAction>
            {{ $t('close') }}
          </AlertDialogAction>
        </template>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
</template>
