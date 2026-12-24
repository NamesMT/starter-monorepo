<script setup lang="ts">
import { Check, Copy } from '@lucide/vue'
import { copyTextToClipboard } from '../../utils/clipboard'

const props = defineProps<{
  code: string
}>()

const bus = useEventBus('mdc:copied')
const copied = ref(false)
let resetTimer: ReturnType<typeof setTimeout> | undefined

async function handleCopy() {
  const succeeded = await copyTextToClipboard(props.code)

  // Never claim success (or animate) when the clipboard write actually failed.
  if (!succeeded) {
    console.error('[clipboard] copy failed')
    return
  }

  copied.value = true
  bus.emit(props.code)

  if (resetTimer)
    clearTimeout(resetTimer)
  resetTimer = setTimeout(() => { copied.value = false }, 1500)
}

onScopeDispose(() => {
  if (resetTimer)
    clearTimeout(resetTimer)
})
</script>

<template>
  <div
    class="code-copy"
    role="button"
    tabindex="0"
    :aria-label="$ts('copy')"
    :data-copied="copied"
    @click="handleCopy"
    @keydown.enter.prevent="handleCopy"
    @keydown.space.prevent="handleCopy"
  >
    <Transition name="copy-fade" mode="out-in">
      <Copy v-if="!copied" class="size-4" />
      <Check v-else class="size-4" />
    </Transition>
  </div>
</template>

<style scoped>
.copy-fade-enter-active,
.copy-fade-leave-active {
  transition: opacity 0.2s ease;
}

.copy-fade-enter-from,
.copy-fade-leave-to {
  opacity: 0;
}

.code-copy {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 7px;
  border-radius: 7px;
  height: 30px;
  transition: background-color 0.15s ease;
  cursor: pointer;
}

.code-copy:hover {
  background-color: var(--mdc-secondary);
}

.code-copy .iconify {
  display: block;
  align-self: center;
  cursor: pointer;
  color: var(--mdc-muted-foreground);
}

.code-copy .iconify:hover {
  color: var(--mdc-primary);
}
</style>
