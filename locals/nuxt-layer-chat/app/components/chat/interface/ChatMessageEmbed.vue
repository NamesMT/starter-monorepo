<script setup lang="ts">
import { resolveEmbed } from '#layers/nuxt-layer-chat/app/utils/chat/message-body'

// Everything else a message sets on it is dropped, such as styles that would cover the app.
defineOptions({ inheritAttrs: false })

const { src } = defineProps<{
  src?: unknown
}>()

const embed = computed(() => resolveEmbed(src, location.href))

/** From the message's card, as this component is made anew when the reply ends. */
const openEmbeds = inject('openEmbeds', () => reactive(new Set<string>()), true)

const isOpen = computed(() => !!embed.value && openEmbeds.has(embed.value.href))

function onToggle(event: Event) {
  if ((event.target as HTMLDetailsElement).open)
    openEmbeds.add(embed.value!.href)
  else
    openEmbeds.delete(embed.value!.href)
}
</script>

<template>
  <details
    v-if="embed"
    class="text-sm text-card-foreground my-2 border rounded-md bg-card overflow-hidden"
    :open="isOpen"
    @toggle="onToggle"
  >
    <summary class="px-3 py-2 rounded-md flex gap-2 cursor-pointer transition-colors items-center hover:text-accent-foreground hover:bg-accent">
      <div class="i-hugeicons:browser shrink-0 h-4 w-4" />
      <span class="shrink-0">{{ $t('chat.message.embed') }}</span>
      <!-- Never truncated: the end of the host is what tells whose page it is. -->
      <span class="font-mono ml-auto opacity-70 break-all">{{ embed.host }}</span>
    </summary>

    <!-- Loaded only while open, so nothing is requested before the click. -->
    <iframe
      v-if="isOpen"
      :key="embed.href"
      :src="embed.href"
      :title="embed.host"
      :sandbox="embed.sandbox"
      referrerpolicy="strict-origin-when-cross-origin"
      allow="fullscreen"
      class="border-0 max-w-full w-560px aspect-video block"
    />
  </details>
</template>
