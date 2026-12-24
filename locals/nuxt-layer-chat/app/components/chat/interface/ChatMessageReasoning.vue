<script setup lang="ts">
import type { ChatReasoningPart } from '@local/common/src/chat'

const { part, streaming = false } = defineProps<{
  part: ChatReasoningPart
  /** Whether the reply is still being written; part state is not persisted. */
  streaming?: boolean
}>()

/**
 * Open while thinking so it is visible, collapsed once settled to keep replies tidy.
 */
const open = ref(streaming)
watch(() => streaming, (value) => { open.value = value })
</script>

<template>
  <details class="text-sm text-card-foreground mb-4 mt-2 border rounded-md bg-card overflow-hidden" :open="open">
    <summary class="px-3 py-2 rounded-md flex gap-2 cursor-pointer transition-colors items-center hover:text-accent-foreground hover:bg-accent">
      <div class="i-hugeicons:brain-01 shrink-0 h-4 w-4" />
      <span>{{ $t('chat.message.thinking') }}</span>
      <div v-if="streaming" class="spinner ml-auto h-4 w-4" />
    </summary>

    <div class="text-muted-foreground leading-relaxed px-3 pb-3 pt-1 whitespace-pre-wrap">
      {{ part.text }}
    </div>
  </details>
</template>
