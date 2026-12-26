<script setup lang="ts">
import type { ThinkingLevel } from '@local/common/src/chat'
import { canSetThinking, THINKING_LEVELS } from '@local/common/src/chat'

const { activeAgent, agentsSettings } = useChatContext()

/** Remembered for each model, as not every model takes the same. */
const level = computed({
  get: () => activeAgent.value.modelSettings?.thinking ?? 'default',
  set: (value) => {
    const { provider, model } = activeAgent.value
    const { [`${provider}/${model}`]: _, ...others } = agentsSettings.value.thinking ?? {}
    agentsSettings.value.thinking = value === 'default'
      ? others
      : { ...others, [`${provider}/${model}`]: value as ThinkingLevel }
  },
})
</script>

<template>
  <DropdownMenu v-if="canSetThinking(activeAgent)">
    <DropdownMenuTrigger as-child>
      <Button
        variant="ghost" size="sm" class="px-2.5 shrink-0"
        :title="$t('chat.thinking.title')"
        :aria-label="`${$ts('chat.thinking.title')}: ${$ts(`chat.thinking.${level}`)}`"
      >
        <div class="i-hugeicons:brain-01 size-5" />
        <span v-if="level !== 'default'">{{ $t(`chat.thinking.${level}`) }}</span>
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent side="top" class="max-h-[--reka-dropdown-menu-content-available-height] max-w-72 overflow-y-auto">
      <DropdownMenuLabel>{{ $t('chat.thinking.title') }}</DropdownMenuLabel>
      <p class="text-xs text-muted-foreground px-2 pb-1.5">
        {{ $t('chat.thinking.hint') }}
      </p>
      <DropdownMenuSeparator />
      <DropdownMenuRadioGroup v-model="level">
        <DropdownMenuRadioItem v-for="option of ['default', ...THINKING_LEVELS]" :key="option" :value="option">
          {{ $t(`chat.thinking.${option}`) }}
        </DropdownMenuRadioItem>
      </DropdownMenuRadioGroup>
    </DropdownMenuContent>
  </DropdownMenu>
</template>
