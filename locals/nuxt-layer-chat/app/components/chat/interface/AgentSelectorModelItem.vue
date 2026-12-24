<script setup lang="ts">
import type {
  AgentObject,
} from '@local/common/src/chat'

const {
  provider,
  model,
  modelSettings,
} = defineProps<Omit<AgentObject, 'apiKey'>>()

const chatContext = useChatContext()
</script>

<template>
  <DropdownMenuItem @select="chatContext.agentsSettings.value.selectedAgent = `${provider}/${model}`">
    <span>{{ model }}</span>
    <DropdownMenuShortcut class="text-base pl-4 flex gap-1.5">
      <span v-if="modelSettings?.attachments?.length" class="i-hugeicons:attachment-01" />
      <span v-if="modelSettings?.tools" class="i-hugeicons:wrench-01" />
    </DropdownMenuShortcut>
  </DropdownMenuItem>
</template>
