<script setup lang="ts">
import type {
  AgentObject,
} from '@local/common/src/chat'

const {
  provider,
  model,
  modelSettings,
} = defineProps<Omit<AgentObject, 'apiKey'>>()
</script>

<template>
  <DropdownMenuRadioItem :value="`${provider}/${model}`">
    <span>{{ model }}</span>
    <DropdownMenuShortcut class="text-base pl-4 flex gap-1.5">
      <span v-if="modelSettings?.attachments?.length" class="i-hugeicons:attachment-01" role="img" :aria-label="$ts('chat.attachFiles')" />
      <span v-if="modelSettings?.tools" class="i-hugeicons:wrench-01" role="img" :aria-label="$ts('chat.settings.providerDialog.capability.tools')" />
    </DropdownMenuShortcut>
  </DropdownMenuRadioItem>
</template>
