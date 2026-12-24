<script setup lang="ts">
import type { Doc } from 'backend-convex/convex/_generated/dataModel'
import { Split } from '@lucide/vue'

const {
  thread,
} = defineProps<{
  thread: Doc<'threads'>
}>()

const { threadsKeyed } = useChatContext()
const { ts } = useI18n()
const label = computed(() => ts('chat.thread.branchedFrom', { title: threadsKeyed.value[thread.parentThread!]?.title ?? '' }))

if (!thread.parentThread)
  console.error('`parentThread` requried')
</script>

<template>
  <Tooltip>
    <TooltipTrigger as-child>
      <NuxtLink
        :to="`/chat/${thread.parentThread}`"
        class="kit-focus rounded-sm size-4"
        :aria-label="label"
      >
        <Button as="span" variant="link" size="icon" class="text-current opacity-40 size-4 transition-opacity hover:(text-primary opacity-100)">
          <Split />
        </Button>
      </NuxtLink>
    </TooltipTrigger>
    <TooltipContent side="bottom" :side-offset="6">
      <p>{{ label }}</p>
    </TooltipContent>
  </Tooltip>
</template>
