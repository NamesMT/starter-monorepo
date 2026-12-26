<script setup lang="ts">
import type Lenis from 'lenis'
import type { ChatAttachmentManager } from '#layers/nuxt-layer-chat/app/utils/chat/attachments'
import { toast } from 'vue-sonner'
import LiquidGlassDiv from '#layers/nuxt-layer-common/app/components/LiquidGlassDiv.vue'
import { useSidebar } from '#layers/nuxt-layer-common/app/lib/shadcn/components/ui/sidebar'

const props = defineProps<{
  nearTopBottom: Array<null | boolean | number>
  lenisRef: undefined | { $el: HTMLElement, lenis: Lenis }
  /** True while the thread's reply is still streaming, which swaps send for stop. */
  isStreaming: boolean
  attachments: ChatAttachmentManager
}>()

const emit = defineEmits<{
  submit: [payload: { input: string }]
  stop: []
  scrollToBottom: []
}>()

const chatInput = defineModel<string>('chatInput', { required: true })

const isDev = import.meta.dev
const sidebarContext = useSidebar()
const chatContext = useChatContext()
const { ts } = useI18n()
const isImeKey = useImeGuard()

const multiStreamConfirmDialogOpen = ref(false)
const { textarea: chatTextarea, input: chatInputTA } = useTextareaAutosize()
const chatPlaceholder = computedWithControl(chatContext.interfaceSRK, () =>
  `${ts('chat.typeYourMessageHere')}\n${getRandomThoughtPlaceholder()}`)
syncRef(chatInput, chatInputTA)

// Derived state from the attachment manager (nested refs are not unwrapped through props).
const attachmentItems = computed(() => props.attachments.items.value)
const hasAttachments = computed(() => props.attachments.hasAttachments.value)
const isUploading = computed(() => props.attachments.isUploading.value)
const hasErrors = computed(() => props.attachments.hasErrors.value)

const attachmentAccept = computed(() => chatContext.activeAgent.value.modelSettings?.attachments ?? [])
const canAttach = computed(() => attachmentAccept.value.length > 0)

const fileInput = useTemplateRef<HTMLInputElement>('fileInput')
const isDragging = ref(false)

function stageFiles(files: Iterable<File>) {
  if (!canAttach.value)
    return

  const { errors } = props.attachments.addFiles(files, attachmentAccept.value)
  for (const description of errors)
    toast.error(description)
}

function onFileInputChange(event: Event) {
  const input = event.target as HTMLInputElement
  stageFiles(Array.from(input.files ?? []))
  input.value = ''
}

function onDrop(event: DragEvent) {
  isDragging.value = false
  stageFiles(Array.from(event.dataTransfer?.files ?? []))
}

function onPaste(event: ClipboardEvent) {
  const files = Array.from(event.clipboardData?.files ?? [])
  if (!files.length)
    return

  event.preventDefault()
  stageFiles(files)
}

function handleSubmit({ confirmMultiStream = false } = {}) {
  const userInput = chatInputTA.value.trim()
  if (!userInput && !hasAttachments.value)
    return

  if (isUploading.value)
    return

  if (!confirmMultiStream && props.isStreaming) {
    multiStreamConfirmDialogOpen.value = true
    return
  }

  emit('submit', { input: chatInputTA.value })
}
</script>

<template>
  <div class="px-3 pb-3 pointer-events-none inset-x-0 bottom-0 absolute z-3 from-background to-transparent from-35% bg-gradient-to-t sm:pb-5 [&>*]:pointer-events-auto">
    <div v-if="isDev" class="bottom-100% absolute">
      <!-- {{ props.nearTopBottom }} -->
    </div>

    <div class="mb-2 flex flex-col gap-2 bottom-100% right-6 absolute">
      <Button
        variant="outline" size="icon" class="opacity-100 size-9"
        :class="props.nearTopBottom[0] ? 'invisible opacity-0' : ''" :aria-label="$ts('chat.scrollToTop')" @click="props.lenisRef!.lenis.scrollTo('top')"
      >
        <div class="i-hugeicons:arrow-up-02 size-5" />
      </Button>
      <Button
        variant="outline" size="icon" class="opacity-100 size-9"
        :class="props.nearTopBottom[1] ? 'invisible opacity-0' : ''" :aria-label="$ts('chat.scrollToBottom')" @click="emit('scrollToBottom')"
      >
        <div class="i-hugeicons:arrow-down-02 size-5" />
      </Button>
    </div>

    <component :is="chatContext.insaneUI.value ? LiquidGlassDiv : 'div'" class="mx-auto max-w-3xl [--c-radius:20px]">
      <form
        class="p-3 rounded-xl flex flex-col gap-2 transition-colors"
        :class="[
          chatContext.insaneUI.value ? 'bg-secondary/20' : 'bg-card text-card-foreground border focus-within:border-ring elevate-float',
          isDragging && 'outline-2 outline-dashed outline-primary',
        ]"
        @submit.prevent
        @dragover.prevent="canAttach && (isDragging = true)"
        @dragleave="isDragging = false"
        @drop.prevent="onDrop"
      >
        <textarea
          ref="chatTextarea"
          :key="chatContext.interfaceSRK.value"
          v-model="chatInputTA"
          :placeholder="chatPlaceholder"
          :aria-label="$ts('chat.typeYourMessageHere')"
          class="px-1.5 pt-1 outline-none bg-transparent min-h-12 resize-none placeholder:text-muted-foreground"
          @keydown.enter.exact="(e) => {
            if (!sidebarContext.isMobile.value && !isImeKey(e)) {
              e.preventDefault()
              handleSubmit({})
            }
          }"
          @keydown.enter.ctrl.exact="(e) => isImeKey(e) || handleSubmit({})"
          @paste="onPaste"
        />

        <ChatComposerAttachments
          :items="attachmentItems"
          @remove="(id) => props.attachments.remove(id)"
        />

        <div class="flex items-center justify-between">
          <div class="flex gap-2 items-center">
            <AgentSelector />

            <Button
              v-if="canAttach"
              variant="ghost" size="icon" class="size-9"
              :disabled="!props.attachments.canAddMore.value"
              :aria-label="$ts('chat.attachFiles')"
              @click="() => fileInput?.click()"
            >
              <div class="i-hugeicons:attachment-01 h-5 w-5" />
            </Button>
            <input
              ref="fileInput" type="file" multiple class="hidden"
              :accept="attachmentAccept.join(', ')"
              @change="onFileInputChange"
            >
          </div>
          <Button
            v-if="isStreaming"
            variant="destructive"
            size="icon"
            :title="$t('chat.stopGenerating')"
            :aria-label="$ts('chat.stopGenerating')"
            @click="emit('stop')"
          >
            <div class="i-hugeicons:stop size-5" />
          </Button>
          <Button
            v-else
            variant="default"
            size="icon"
            :class="chatContext.insaneUI.value && 'motion-safe:enabled:animate-spin'"
            :disabled="(!chatInputTA && !hasAttachments) || isUploading || hasErrors"
            :aria-label="$ts('chat.send')"
            @click="handleSubmit({})"
          >
            <div class="i-hugeicons:arrow-up-02 size-5" />
          </Button>
        </div>
      </form>
    </component>
  </div>

  <MultiStreamConfirmDialog
    v-model:open="multiStreamConfirmDialogOpen"
    @confirm="handleSubmit({ confirmMultiStream: true })"
  />
</template>
