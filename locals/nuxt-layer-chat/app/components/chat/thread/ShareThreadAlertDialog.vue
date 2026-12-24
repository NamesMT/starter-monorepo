<script setup lang="ts">
import type { Doc } from 'backend-convex/convex/_generated/dataModel'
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
  AlertDialogTrigger,
} from '#layers/nuxt-layer-common/app/lib/shadcn/components/ui/alert-dialog'
import Button from '#layers/nuxt-layer-common/app/lib/shadcn/components/ui/button/Button.vue'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '#layers/nuxt-layer-common/app/lib/shadcn/components/ui/tooltip'
import { copyTextToClipboard } from '#layers/nuxt-layer-common/app/utils/clipboard'

const {
  thread,
  tipOnly,
} = defineProps<{
  thread: Doc<'threads'>
  tipOnly?: boolean
}>()

const { $auth } = useNuxtApp()
const convex = useConvexClient()
const { ts } = useI18n()

const open = ref(false)
const isLinkShown = ref(false)

const localLockerKey = useLockerKey(() => thread._id)
// The server only lists the key of an account's thread; that of a guest is only in this browser.
const lockerKey = computed(() => thread.userId
  ? thread.lockerKey ?? localLockerKey.value
  : localLockerKey.value ?? thread.lockerKey)
const link = computed(() => isLinkShown.value && lockerKey.value
  ? `${window.location.origin}/chat/${thread._id}?lockerKey=${lockerKey.value}`
  : '')

/** Replaces the thread's key, so earlier links stop working. */
async function createKey() {
  const { lockerKey: newLockerKey } = await threadSetLockerKey(convex, {
    threadId: thread._id,
    // Proves ownership when the caller is a guest, not the signed-in owner.
    currentLockerKey: lockerKey.value,
  })
  setLockerKey(thread._id, newLockerKey)
}

async function showLink() {
  try {
    if (!lockerKey.value)
      await createKey()
    isLinkShown.value = true
  }
  catch (error) {
    console.error('Failed to prepare the share link:', error)
    toast.error(ts('chat.toast.shareLinkFailed'))
  }
}

const isReplacing = ref(false)
async function replaceLink() {
  isReplacing.value = true
  try {
    await createKey()
    toast(ts('chat.toast.shareLinkReplaced'))
  }
  catch (error) {
    console.error('Failed to replace the share link:', error)
    toast.error(ts('chat.toast.shareLinkFailed'))
  }
  finally {
    isReplacing.value = false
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
</script>

<template>
  <AlertDialog v-model:open="open">
    <Tooltip>
      <AlertDialogTrigger v-show="!thread.userId || (thread.userId === $auth?.user?.id)" as-child>
        <TooltipTrigger
          as-child
          @pointerdown.stop.prevent
          @click.shift.stop.prevent="shareAndCopy()"
        >
          <slot />
        </TooltipTrigger>
      </AlertDialogTrigger>
      <TooltipContent side="bottom" :side-offset="6">
        <p class="text-center whitespace-pre-line">
          {{ tipOnly
            ? $t('tip.holdShift')
            : `${$t('chat.thread.share')}\n${$t('tip.holdShift')}` }}
        </p>
      </TooltipContent>
    </Tooltip>
    <AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogTitle>{{ $t('chat.alert.shareThread.title') }}</AlertDialogTitle>
        <AlertDialogDescription class="whitespace-pre-line">
          {{
            !thread.userId
              ? $t('chat.alert.shareThread.descriptionDanger', { name: thread.title })
              : $t('chat.alert.shareThread.description', { name: thread.title })
          }}
        </AlertDialogDescription>
      </AlertDialogHeader>
      <div v-if="link" class="gap-2 grid">
        <div class="relative">
          <Input :model-value="link" disabled />
          <CodeCopy :code="link" class="right-0 top-0 absolute hover:text-accent-foreground rounded-md! size-10! hover:bg-accent!" />
        </div>
        <p class="text-xs text-muted-foreground">
          {{ $t('chat.alert.shareThread.newLinkHint') }}
        </p>
      </div>
      <AlertDialogFooter>
        <template v-if="!link">
          <AlertDialogCancel>{{ $t('cancel') }}</AlertDialogCancel>
          <Button @click.exact="showLink()" @click.shift="shareAndCopy()">
            {{ $t('confirm') }}
          </Button>
        </template>
        <template v-else>
          <Button variant="outline" :disabled="isReplacing" @click="replaceLink()">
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
