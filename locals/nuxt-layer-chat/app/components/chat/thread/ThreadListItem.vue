<script setup lang="ts">
import type { Doc } from 'backend-convex/convex/_generated/dataModel'
import { toast } from 'vue-sonner'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from '#layers/nuxt-layer-common/app/lib/shadcn/components/ui/context-menu'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '#layers/nuxt-layer-common/app/lib/shadcn/components/ui/dropdown-menu'
import { useSidebar } from '#layers/nuxt-layer-common/app/lib/shadcn/components/ui/sidebar'

const { thread, pinned } = defineProps<{
  thread: Doc<'threads'>
  pinned?: boolean
}>()

const emit = defineEmits<{
  togglePin: []
  toggleFreeze: []
}>()

const { $auth, $init } = useNuxtApp()
const convex = useConvexClient()
const { ts } = useI18n()
const sidebarContext = useSidebar()

const lockerKey = useLockerKey(() => thread._id)
const isOwner = computed(() => isThreadOwner(thread, $auth.user?.id, lockerKey.value))
const isRemovable = computed(() => isThreadRemovable(thread, { viewerId: $auth.user?.id, sessionId: $init.sessionId }, threadReceiver))

const isRenameOpen = ref(false)
const isShareOpen = ref(false)
const isDeleteOpen = ref(false)
const isRemoveOpen = ref(false)
const shareDialog = useTemplateRef('shareDialog')
const deleteDialog = useTemplateRef('deleteDialog')

function share({ shiftKey }: MouseEvent) {
  if (shiftKey)
    shareDialog.value?.skipDialog()
  else
    isShareOpen.value = true
}

function del({ shiftKey }: MouseEvent) {
  if (shiftKey)
    deleteDialog.value?.skipDialog()
  else
    isDeleteOpen.value = true
}

async function download() {
  try {
    await downloadThread(convex, thread, ts)
  }
  catch (error) {
    console.error('Failed to download the thread:', error)
    toast.error(ts('chat.toast.downloadFailed'))
  }
}

/** The same for the button and the context menu. */
const menuItems = computed<{ label: string, run: (event: MouseEvent) => void, canSkipDialog?: boolean }[]>(() => [
  {
    label: pinned ? 'chat.thread.unpin' : 'chat.thread.pin',
    run: () => emit('togglePin'),
  },
  { label: 'chat.thread.download', run: download },
  ...isOwner.value
    ? [
        {
          label: 'chat.thread.rename',
          run: () => { isRenameOpen.value = true },
        },
        { label: 'chat.thread.share', run: share, canSkipDialog: true },
        {
          label: thread.frozen ? 'chat.thread.unfreeze' : 'chat.thread.freeze',
          run: () => emit('toggleFreeze'),
        },
        { label: 'chat.thread.delete', run: del, canSkipDialog: true },
      ]
    : [],
  ...isRemovable.value
    ? [
        {
          label: 'chat.thread.remove',
          run: () => { isRemoveOpen.value = true },
        },
      ]
    : [],
])

const menuButton = useTemplateRef('menuButton')
/** The menu item that opened the dialog is gone, so the dialog would leave the focus nowhere. */
function returnFocus(event: Event) {
  event.preventDefault()
  menuButton.value?.$el.focus({ preventScroll: true })
}

/** The row is gone too. Not on a phone, where this would open the keyboard. */
async function focusComposer() {
  await nextTick()
  if (!sidebarContext.isMobile.value)
    document.getElementById('chat_composer')?.focus({ preventScroll: true })
}

/** Room for the icons, which cannot be inside the link as they are links and buttons themselves. */
const titleIndent = computed(() => {
  const icons = [thread.parentThread, thread.frozen].filter(Boolean).length
  return ['pl-5', 'pl-9', 'pl-14'][icons]
})
</script>

<template>
  <li :id="`li_thread_${thread._id}`">
    <ContextMenu>
      <ContextMenuTrigger as-child>
        <div class="group/thread text-sm relative">
          <!-- Using [&.active] instead of :active-class because of reactivity bug -->
          <NuxtLink
            :to="`/chat/${thread._id}`"
            class="py-2 pr-3 kit-focus rounded-md block transition-colors [&.router-link-exact-active]:(text-sidebar-accent-foreground font-semibold bg-sidebar-accent) [@media(hover:none)]:pr-10 group-hover/thread:bg-sidebar-accent"
            :class="titleIndent"
            @click="sidebarContext.setOpenMobile(false)"
          >
            <Tooltip>
              <TooltipTrigger as-child>
                <div class="truncate">
                  {{ thread.title }}
                </div>
              </TooltipTrigger>
              <TooltipContent side="bottom" :side-offset="6">
                <p>{{ thread.title }}</p>
              </TooltipContent>
            </Tooltip>
          </NuxtLink>

          <div class="flex gap-1 h-4 items-center left-3 top-1/2 absolute -translate-y-1/2">
            <BranchIconButton v-if="thread.parentThread" :thread />
            <FrozenIconButton v-if="thread.frozen" :thread />
          </div>

          <!-- Clipped rather than hidden, so that focusing a button before it slid in cannot scroll this. -->
          <div class="rounded-md pointer-events-none inset-0 absolute overflow-clip">
            <div class="px-2 pr-1 will-change-transform bg-sidebar-accent flex gap-1 h-full pointer-events-auto translate-x-[calc(100%+1rem)] transition-transform items-center right-0 top-0 absolute [@media(hover:none)]:bg-transparent [@media(hover:none)]:translate-x-0 group-hover/thread:translate-x-0 has-[:focus-visible]:translate-x-0 has-[[aria-expanded=true]]:translate-x-0">
              <div class="opacity-0 h-12 w-8 pointer-events-none transition-opacity bottom-0 right-[100%] top-0 absolute from-sidebar-accent to-transparent bg-gradient-to-l [:has(:focus-visible)>&]:opacity-100 group-hover/thread:opacity-100" />
              <Tooltip>
                <TooltipTrigger as-child>
                  <Button
                    variant="ghost" size="icon" class="size-7 transition-none [@media(hover:none)]:hidden hover:bg-foreground/10!"
                    :aria-label="pinned ? $ts('chat.thread.unpin') : $ts('chat.thread.pin')"
                    @click="emit('togglePin')"
                  >
                    <div :class="[pinned ? 'i-hugeicons:pin-off' : 'i-hugeicons:pin']" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom" :side-offset="6">
                  <p>{{ pinned ? $t('chat.thread.unpin') : $t('chat.thread.pin') }}</p>
                </TooltipContent>
              </Tooltip>
              <Tooltip v-if="isOwner">
                <TooltipTrigger as-child>
                  <Button
                    variant="ghost" size="icon" class="size-7 transition-none [@media(hover:none)]:hidden"
                    :aria-label="$ts('chat.thread.delete')"
                    @click="del"
                  >
                    <div class="i-hugeicons:cancel-01" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom" :side-offset="6">
                  <p class="text-center whitespace-pre-line">
                    {{ `${$t('chat.thread.delete')}\n${$t('tip.holdShift')}` }}
                  </p>
                </TooltipContent>
              </Tooltip>
              <DropdownMenu>
                <DropdownMenuTrigger as-child>
                  <Button
                    ref="menuButton"
                    variant="ghost" size="icon" class="size-7 transition-none hover:bg-foreground/10!"
                    :aria-label="$ts('chat.thread.menu')"
                  >
                    <div class="i-hugeicons:more-horizontal" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem
                    v-for="item in menuItems" :key="item.label"
                    :title="item.canSkipDialog ? $ts('tip.holdShift') : undefined"
                    @click="item.run"
                  >
                    {{ $t(item.label) }}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem
          v-for="item in menuItems" :key="item.label"
          :title="item.canSkipDialog ? $ts('tip.holdShift') : undefined"
          @click="item.run"
        >
          {{ $t(item.label) }}
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>

    <!-- Not inside a menu, which takes its content away when it closes. -->
    <template v-if="isOwner">
      <RenameThreadDialog v-model:open="isRenameOpen" :thread @close-auto-focus="returnFocus" />
      <ShareThreadAlertDialog ref="shareDialog" v-model:open="isShareOpen" :thread @close-auto-focus="returnFocus" />
      <DeleteThreadAlertDialog ref="deleteDialog" v-model:open="isDeleteOpen" :thread @close-auto-focus="returnFocus" @removed="focusComposer" />
    </template>
    <RemoveThreadAlertDialog v-if="isRemovable" v-model:open="isRemoveOpen" :thread @close-auto-focus="returnFocus" @removed="focusComposer" />
  </li>
</template>
