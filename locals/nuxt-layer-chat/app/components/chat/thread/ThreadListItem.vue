<script setup lang="ts">
import type { Doc } from 'backend-convex/convex/_generated/dataModel'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from '#layers/nuxt-layer-common/app/lib/shadcn/components/ui/context-menu'
import { useSidebar } from '#layers/nuxt-layer-common/app/lib/shadcn/components/ui/sidebar'

const { thread, pinned } = defineProps<{
  thread: Doc<'threads'>
  pinned?: boolean
}>()

const emit = defineEmits<{
  togglePin: []
  toggleFreeze: []
}>()

const sidebarContext = useSidebar()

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
            class="py-2 pr-3 kit-focus rounded-md block transition-colors [&.router-link-exact-active]:(text-sidebar-accent-foreground font-semibold bg-sidebar-accent) group-hover/thread:bg-sidebar-accent"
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
            <div class="px-2 pr-1 will-change-transform bg-sidebar-accent flex gap-1 h-full pointer-events-auto translate-x-[calc(100%+1rem)] transition-transform items-center right-0 top-0 absolute group-hover/thread:translate-x-0 has-[:focus-visible]:translate-x-0">
              <div class="opacity-0 h-12 w-8 pointer-events-none transition-opacity bottom-0 right-[100%] top-0 absolute from-sidebar-accent to-transparent bg-gradient-to-l [:has(:focus-visible)>&]:opacity-100 group-hover/thread:opacity-100" />
              <Tooltip>
                <TooltipTrigger as-child>
                  <Button
                    variant="ghost" size="icon" class="size-7 transition-none hover:bg-foreground/10!"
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
              <DeleteThreadAlertDialog :thread>
                <Button variant="ghost" size="icon" class="size-7 transition-none" :aria-label="$ts('chat.thread.delete')">
                  <div class="i-hugeicons:cancel-01" />
                </Button>
              </DeleteThreadAlertDialog>
            </div>
          </div>
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem @click="emit('togglePin')">
          {{ pinned ? $t('chat.thread.unpin') : $t('chat.thread.pin') }}
        </ContextMenuItem>
        <ContextMenuItem @select.prevent>
          <DeleteThreadAlertDialog :thread>
            <p>{{ $t('chat.thread.delete') }}</p>
          </DeleteThreadAlertDialog>
        </ContextMenuItem>
        <ContextMenuItem @click="emit('toggleFreeze')">
          {{ thread.frozen ? $t('chat.thread.unfreeze') : $t('chat.thread.freeze') }}
        </ContextMenuItem>
        <ContextMenuItem @select.prevent>
          <ShareThreadAlertDialog :thread :tip-only="true">
            <p>{{ $t('chat.thread.share') }}</p>
          </ShareThreadAlertDialog>
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  </li>
</template>
