<script setup lang="ts">
const {
  messages,
  isFetching,
} = defineProps<{
  messages: Array<CustomMessage>
  isFetching: boolean
}>()

const threadIdRef = useThreadIdRef()
const chatContext = useChatContext()
const colorMode = useColorMode()
</script>

<template>
  <div class="z-0">
    <FlickeringGrid
      v-if="chatContext.insaneUI.value" :key="colorMode.value" class="text-primary pointer-events-none inset-0 place-content-center absolute z-0"
      :square-size="10" :grid-gap="5" :max-opacity="0.5" :flicker-chance="0.1"
    />

    <div
      v-show="!messages.length && !isFetching"
      class="w-full transition-height left-0 place-content-center absolute z-0 overflow-hidden h-dvh"
    >
      <IUIMaybeGlassCard
        v-if="!messages.length"
        :key="chatContext.interfaceSRK.value"
        class="kit-title text-3xl mx-auto mb-30 px-8 py-6 text-center max-w-xl w-fit whitespace-pre-wrap relative z-2 sm:text-4xl"
      >
        <p>
          {{ threadIdRef ? $t('chat.interface.sendToStart') : $t('chat.interface.selectOrStart') }}
        </p>
      </IUIMaybeGlassCard>
    </div>
  </div>
</template>
