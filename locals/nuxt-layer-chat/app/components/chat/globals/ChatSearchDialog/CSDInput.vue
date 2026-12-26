<script setup lang="ts">
import type { ListboxFilterProps } from 'reka-ui'
import type { HTMLAttributes } from 'vue'
import { Slash } from '@lucide/vue'
import { reactiveOmit } from '@vueuse/core'
import { ListboxFilter, useForwardProps } from 'reka-ui'
import { useCommand } from '#layers/nuxt-layer-common/app/lib/shadcn/components/ui/command'
import { cn } from '#layers/nuxt-layer-common/app/lib/shadcn/utils'
import { useCSDContext } from '../ChatSearchDialog.vue'

defineOptions({
  inheritAttrs: false,
})

const props = defineProps<ListboxFilterProps & {
  class?: HTMLAttributes['class']
}>()

const delegatedProps = reactiveOmit(props, 'class')

const forwardedProps = useForwardProps(delegatedProps)

const { filterState } = useCommand()
const { open } = useCSDContext()
const isImeKey = useImeGuard()

function _newChat() {
  newThreadAndSubmit(filterState.search)
  open.value = false
}
</script>

<template>
  <!-- Captured, as the list and the dialog handle keys too. -->
  <div
    class="px-3 border-b flex items-center relative" cmdk-input-wrapper
    @keydown.capture="(e: KeyboardEvent) => isImeKey(e) && e.stopPropagation()"
  >
    <div class="mr-3 flex items-center">
      <div class="i-hugeicons:search-01 opacity-50 shrink-0 h-4 w-4" />
      <Slash class="opacity-20 shrink-0 skew-x-[30deg] size-3!" />
      <div class="i-hugeicons:comment-add-02 opacity-50 shrink-0 h-4 w-4" />
    </div>
    <ListboxFilter
      v-bind="{ ...forwardedProps, ...$attrs }"
      v-model="filterState.search"
      auto-focus
      :class="cn('flex h-10 w-full rounded-md bg-transparent py-3 text-sm outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50', props.class)"
      @keydown.enter="(e: KeyboardEvent) => {
        if (filterState.search && (!filterState.filtered.count || e.ctrlKey))
          _newChat()
      }"
    />
    <div class="right-3 absolute -bottom-6">
      <div v-show="filterState.search" class="text-xs text-muted-foreground flex gap-1 items-center">
        <kbd v-if="filterState.filtered.count" class="text-xs font-sans px-1.5 border rounded-sm bg-card">Ctrl</kbd>
        <kbd class="text-xs font-sans px-1.5 border rounded-sm bg-card">↵</kbd>
        <div>{{ $t('chat.components.chatSearchDialog.enterToSend.p2') }}</div>
      </div>
    </div>
  </div>
</template>
