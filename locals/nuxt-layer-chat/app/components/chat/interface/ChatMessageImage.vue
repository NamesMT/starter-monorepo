<script setup lang="ts">
import { loadedImages } from '#layers/nuxt-layer-chat/app/utils/chat/images'
import { resolveAddress } from '#layers/nuxt-layer-chat/app/utils/chat/message-body'
import ProseImg from '../../mdc/prose/ProseImg.global.vue'

defineOptions({ inheritAttrs: false })

const { src } = defineProps<{
  src?: unknown
  alt?: string
  title?: string
  width?: string | number
  height?: string | number
}>()

const address = computed(() => resolveAddress(src, location.href))

const descriptionId = useId()
const image = useTemplateRef('image')

async function load() {
  loadedImages.add(address.value!.href)
  // The button that had the focus is gone.
  await nextTick()
  image.value?.$el.focus()
}
</script>

<template>
  <ProseImg
    v-if="address && loadedImages.has(address.href)"
    ref="image"
    :src="address.href"
    :alt
    :title
    :width
    :height
    tabindex="-1"
  />

  <span
    v-else-if="address"
    class="text-sm text-card-foreground my-2 px-3 py-2 border rounded-md bg-card flex flex-wrap gap-2 items-center"
  >
    <span class="i-hugeicons:image-01 shrink-0 h-4 w-4" />
    <span :id="descriptionId" class="flex flex-1 flex-wrap gap-x-2 min-w-0 items-center">
      <span class="shrink-0">{{ $t('chat.message.image') }}</span>
      <span v-if="alt" class="text-muted-foreground min-w-0 break-words">{{ alt }}</span>
      <!-- Never truncated: the end of the host is what tells whose site it is. -->
      <span class="font-mono ml-auto opacity-70 break-all">{{ address.host }}</span>
    </span>
    <!-- Kept from a link around the image. -->
    <Button type="button" variant="outline" size="sm" :aria-describedby="descriptionId" @click.prevent.stop="load">
      {{ $t('chat.message.loadImage') }}
    </Button>
  </span>

  <span v-else>{{ alt }}</span>
</template>
