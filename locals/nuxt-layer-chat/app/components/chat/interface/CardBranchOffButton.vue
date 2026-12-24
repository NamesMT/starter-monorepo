<script setup lang="ts">
import { Split } from '@lucide/vue'

const {
  message,
} = defineProps<{
  message: CustomMessage
}>()

const emit = defineEmits<{
  click: []
}>()
</script>

<template>
  <Tooltip>
    <TooltipTrigger as-child>
      <Button v-show="message._id && message.isStreaming === false" variant="ghost" size="icon" class="size-7" :aria-label="$ts('chat.message.branch')" @click="emit('click')">
        <Split />
      </Button>
    </TooltipTrigger>
    <TooltipContent side="bottom" :side-offset="6">
      <p>{{ $t('chat.message.branch') }}</p>
    </TooltipContent>
  </Tooltip>
</template>
