<script setup lang="ts">
import { chatErrorKey } from '@local/common/src/chat'
import { FORMULA_TAG, markFormulas } from '#layers/nuxt-layer-chat/app/utils/chat/formulas'
import { EMBED_TAG, IMAGE_TAG, safeMessageBody, safeMessageData } from '#layers/nuxt-layer-chat/app/utils/chat/message-body'
import LiquidGlassDiv from '#layers/nuxt-layer-common/app/components/LiquidGlassDiv.vue'
import ChatMessageEmbed from './ChatMessageEmbed.vue'
import ChatMessageFormula from './ChatMessageFormula.vue'
import ChatMessageImage from './ChatMessageImage.vue'

const {
  message,
  canRewrite = true,
} = defineProps<{
  message: CustomMessage
  /** Edit and regenerate destroy content, so only the thread owner is offered them. */
  canRewrite?: boolean
}>()

const emit = defineEmits<{
  branchOffClicked: []
  regenerateClicked: []
  /** `setEditing` closes the editor, or opens it again with the text when that was refused. */
  editSubmit: [content: string, setEditing: (isEditing: boolean) => void]
}>()

const chatContext = useChatContext()
const { ts } = useI18n()
const headingId = useId()

const author = computed(() => message.role === 'user'
  ? message.context?.from || ts('pages.chat.userLabel')
  : `${ts('pages.chat.aiLabel')} ${message.model ?? ''}`)

const messageComponents = {
  [EMBED_TAG]: ChatMessageEmbed,
  [FORMULA_TAG]: ChatMessageFormula,
  [IMAGE_TAG]: ChatMessageImage,
}

const pageUrl = location.href

/** Addresses of the embedded pages that the user opened in this message. */
provide('openEmbeds', reactive(new Set<string>()))

/** The inline editor for this card, started by the edit button. */
const isEditing = ref(false)
const refusedEdit = ref<string>()

function submitEdit(content: string) {
  emit('editSubmit', content, (isOpen) => {
    refusedEdit.value = isOpen
      ? content
      : undefined
    isEditing.value = isOpen
  })
}

/** Streaming with nothing to show yet. */
const isGenerating = computed(() =>
  !!message.isStreaming && !(message.parts ?? []).some(part => part.type !== 'step-start'),
)
</script>

<template>
  <div
    class="group/message flex relative"
    :class="message.role === 'user' ? 'justify-end [@media(hover:none)]:pb-4' : 'justify-start pb-10'"
  >
    <!-- Screen readers can jump from message to message by their headings. -->
    <h2 :id="headingId" class="sr-only">
      {{ author }}
    </h2>
    <component
      :is="chatContext.insaneUI.value ? LiquidGlassDiv : 'div'"
      class="kit-focus rounded-xl [--c-radius:20px]" :class="[
        message.role === 'user'
          ? 'px-4 py-3 max-w-85% lg:max-w-xl'
          : 'px-4 max-w-full',
        chatContext.insaneUI.value
          ? (message.role === 'user' ? 'bg-secondary/40' : 'bg-primary/10 py-3')
          : message.role === 'user' && 'bg-accent text-accent-foreground rounded-br-sm',
        isEditing && 'w-full',
      ]" tabindex="0" role="article" :aria-labelledby="headingId"
    >
      <!-- Editing replaces the rendered text in place, so the thread keeps its shape. -->
      <CardEditMessage
        v-if="isEditing"
        v-model:editing="isEditing"
        :message
        :text="refusedEdit"
        @submit="submitEdit"
        @cancel="isEditing = false; refusedEdit = undefined"
      />

      <template v-else>
        <div v-if="isGenerating" class="text-muted-foreground mb-3 flex gap-2 items-center">
          <div>{{ $t('generating') }}</div>
          <div class="spinner h-5 w-5" />
        </div>

        <!-- Parts render in order, so text, thinking and tool calls appear where they happened. -->
        <template v-for="(part, index) of message.parts ?? []" :key="index">
          <MDC
            v-if="part.type === 'text' && part.text"
            :key="`t-${index}-${message.isStreaming}`"
            v-slot="{ body, data }"
            :value="markFormulas(part.text)"
          >
            <!-- Confined to the card's full width, as list numbers and focus outlines sit left of the text. -->
            <MDCRenderer
              v-if="body"
              tag="div"
              :body="safeMessageBody(body, pageUrl)"
              :data="safeMessageData(data)"
              :components="messageComponents"
              class="px-4 [contain:paint] overflow-x-auto -mx-4 [&_svg]:(max-h-150 max-w-full) [&>:first-child]:mt-0! [&>:last-child]:mb-0!"
            />
          </MDC>
          <ChatMessageReasoning
            v-else-if="part.type === 'reasoning' && part.text"
            :part="part"
            :streaming="!!message.isStreaming"
          />
          <ChatMessageToolInvocations
            v-else-if="part.type === 'dynamic-tool'"
            :invocations="[part]"
          />
        </template>

        <!-- Not while a new reply is on its way. The detail is what the provider said, so it is only text. -->
        <div v-if="!message.isStreaming && (message.error || message.cutOff)" class="text-sm mt-3 flex flex-col gap-2 items-start first:mt-0">
          <p v-if="message.error" class="text-destructive">
            {{ $t(chatErrorKey(message.error)) }}
          </p>
          <p v-else class="text-muted-foreground">
            {{ $t('chat.message.cutOff') }}
          </p>
          <p v-if="message.error?.detail" class="text-xs text-muted-foreground max-w-full whitespace-pre-wrap [overflow-wrap:anywhere]">
            {{ message.error.detail }}
          </p>
          <Button v-if="canRewrite && message._id" variant="outline" size="sm" @click="emit('regenerateClicked')">
            <div class="i-hugeicons:refresh" />
            {{ $t('chat.message.regenerate') }}
          </Button>
        </div>

        <ChatMessageAttachments :attachments="message.attachments ?? []" />

        <!-- Placeholder while a reply has nothing to show yet. Explicit rather than
                 positional (`hidden first:block`), which showed it forever whenever the parts
                 rendered nothing — e.g. a user message still stored as legacy `content`. -->
        <div v-if="isGenerating">
          <Skeleton
            class="rounded-full h-5 max-w-full w-$c-W" :style="{
              '--c-W': `${(Math.floor(Math.random() * (300 - 100 + 1)) + 100) * (message.role === 'user' ? 1 : 2)}px`,
            }"
          />
        </div>
      </template>
    </component>

    <div
      v-if="message.role === 'user'"
      class="opacity-0 flex gap-1 transition-opacity top-100% absolute [@media(hover:none)]:opacity-100 group-focus-within/message:opacity-100 group-hover/message:opacity-100"
    >
      <div v-if="message.context?.from" class="text-xs text-muted-foreground mr-2 self-center">
        {{ message.context.from }}
      </div>
      <CardEditButton v-if="canRewrite" :message @edit="isEditing = true" />
    </div>

    <div
      v-else
      class="opacity-0 flex gap-1 transition-opacity bottom-2 left-2 absolute [@media(hover:none)]:opacity-100 group-focus-within/message:opacity-100 group-hover/message:opacity-100 has-[[aria-expanded=true]]:opacity-100"
    >
      <CardCopyButton :message />
      <CardBranchOffButton :message @click="emit('branchOffClicked')" />
      <CardRegenerateButton v-if="canRewrite" :message @regenerate="emit('regenerateClicked')" />
      <div class="text-xs text-muted-foreground ml-2 self-center">
        {{ message.model }}
      </div>
      <ChatMessageTokens v-if="message.usage && !message.isStreaming" :usage="message.usage" />
    </div>
  </div>
</template>
