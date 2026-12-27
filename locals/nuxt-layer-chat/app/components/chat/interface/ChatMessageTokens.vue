<script setup lang="ts">
import type { ChatTokenUsage } from '@local/common/src/chat'

const { usage } = defineProps<{
  usage: ChatTokenUsage
}>()

const { tn } = useI18n()

const rows = computed(() => [
  { label: 'chat.tokens.input', count: usage.input },
  { label: 'chat.tokens.cached', count: usage.cached, isPart: true },
  { label: 'chat.tokens.output', count: usage.output },
  { label: 'chat.tokens.thinking', count: usage.thinking, isPart: true },
].filter(({ count }) => count))
</script>

<template>
  <Popover>
    <PopoverTrigger as-child>
      <Button variant="ghost" size="sm" class="text-xs text-muted-foreground font-normal px-1.5 h-7">
        {{ $t('chat.tokens.count', { count: tn(usage.input + usage.output) }) }}
      </Button>
    </PopoverTrigger>
    <PopoverContent side="top" class="text-sm p-3 w-64">
      <p class="font-medium mb-2">
        {{ $t('chat.tokens.title') }}
      </p>
      <dl class="gap-x-4 gap-y-1 grid grid-cols-[1fr_auto]">
        <template v-for="{ label, count, isPart } of rows" :key="label">
          <dt :class="isPart && 'text-muted-foreground pl-3'">
            {{ $t(label) }}
          </dt>
          <dd class="text-right tabular-nums" :class="isPart && 'text-muted-foreground'">
            {{ tn(count!) }}
          </dd>
        </template>
      </dl>
      <p class="text-xs text-muted-foreground mt-2">
        {{ $t('chat.tokens.hint') }}
      </p>
    </PopoverContent>
  </Popover>
</template>
