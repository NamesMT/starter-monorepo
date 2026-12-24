<script setup lang="ts">
import type { CommonProviderAgentsSettings } from '@local/common/src/chat'
import { providerRequestUrl } from '@local/common/src/chat'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '#layers/nuxt-layer-common/app/lib/shadcn/components/ui/alert-dialog'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '#layers/nuxt-layer-common/app/lib/shadcn/components/ui/dialog'
import { Input } from '#layers/nuxt-layer-common/app/lib/shadcn/components/ui/input'
import { Label } from '#layers/nuxt-layer-common/app/lib/shadcn/components/ui/label'
import Switch from '#layers/nuxt-layer-common/app/lib/shadcn/components/ui/switch/Switch.vue'
import {
  TagsInput,
  TagsInputInput,
  TagsInputItem,
  TagsInputItemDelete,
  TagsInputItemText,
} from '#layers/nuxt-layer-common/app/lib/shadcn/components/ui/tags-input'
import { Textarea } from '#layers/nuxt-layer-common/app/lib/shadcn/components/ui/textarea'

type ModelSettings = CommonProviderAgentsSettings['models'][string]

const {
  name,
  settings,
  defaultOpen = false,
} = defineProps<{
  name: string
  settings: CommonProviderAgentsSettings
  defaultOpen?: boolean
}>()

const emit = defineEmits<{
  /** Only for a provider the user added. */
  remove: []
}>()

const { ts } = useI18n()
const label = computed(() => settings.custom
  ? customProviderName(settings.custom, ts('chat.provider.custom'))
  : ts(`chat.provider.${name}`))

const CUSTOM_TYPES = [
  { type: 'openai', key: 'typeOpenai' },
  { type: 'anthropic', key: 'typeAnthropic' },
] as const

const requestUrl = computed(() => settings.custom && providerRequestUrl(settings.custom))
/** Not while the address is typed for the first time. */
const isUrlLeft = ref(!!settings.custom?.baseURL)
const isUrlInvalid = computed(() => isUrlLeft.value && !!settings.custom?.baseURL.trim() && !requestUrl.value)

const isOpen = ref(defaultOpen)
const isRemoving = ref(false)

/**
 * Only now: a dialog removed while it is open leaves the page unclickable. A provider that was added
 * and closed again without entering anything goes too.
 */
function onClosed() {
  const { custom, apiKey, models } = settings
  if (isRemoving.value || (custom && !custom.name?.trim() && !custom.baseURL.trim() && !apiKey?.trim() && !Object.keys(models).length))
    emit('remove')
}

/** Quick toggles that map to an entry in a model's `attachments` accept list. */
const ATTACHMENT_PRESETS = [
  { accept: 'image/*', key: 'image' },
  { accept: 'application/pdf', key: 'pdf' },
  { accept: 'text/*', key: 'text' },
  { accept: 'audio/*', key: 'audio' },
  { accept: 'video/*', key: 'video' },
] as const

// Normalize so the tags input always has an array to bind to.
for (const modelSettings of Object.values(settings.models))
  modelSettings.attachments ??= []

const newModelName = ref('')

function hasAccept(modelSettings: ModelSettings, accept: string) {
  return !!modelSettings.attachments?.includes(accept)
}

function toggleAccept(modelSettings: ModelSettings, accept: string) {
  const attachments = (modelSettings.attachments ??= [])
  const index = attachments.indexOf(accept)

  if (index === -1)
    attachments.push(accept)
  else
    attachments.splice(index, 1)
}

function setAccepts(modelSettings: ModelSettings, accepts: readonly unknown[] | undefined) {
  modelSettings.attachments = (accepts ?? []).map(value => String(value))
}

type GenerationKey = 'temperature' | 'topP' | 'maxOutputTokens'

function setGeneration(modelSettings: ModelSettings, key: GenerationKey, event: Event) {
  const raw = (event.target as HTMLInputElement).value.trim()

  if (!raw) {
    delete modelSettings[key]
    return
  }

  const value = Number(raw)
  if (Number.isFinite(value))
    modelSettings[key] = value
}

function setTraits(modelSettings: ModelSettings, value: string | number) {
  const traits = String(value)
  modelSettings.traits = traits.trim()
    ? traits
    : undefined
}

function toggleTools(modelSettings: ModelSettings) {
  modelSettings.tools = !modelSettings.tools
}

function addModel() {
  const model = newModelName.value.trim()
  if (!model || settings.models[model])
    return

  // eslint-disable-next-line vue/no-mutating-props
  settings.models[model] = { enabled: true, attachments: [] }
  newModelName.value = ''
}

function removeModel(model: string) {
  // eslint-disable-next-line vue/no-mutating-props
  delete settings.models[model]
}

function renameModel(oldModel: string, event: Event) {
  const input = event.target as HTMLInputElement
  const newModel = input.value.trim()

  if (!newModel || newModel === oldModel || settings.models[newModel]) {
    input.value = oldModel
    return
  }

  // eslint-disable-next-line vue/no-mutating-props
  settings.models[newModel] = settings.models[oldModel]!
  // eslint-disable-next-line vue/no-mutating-props
  delete settings.models[oldModel]
}
</script>

<template>
  <Dialog v-model:open="isOpen">
    <DialogTrigger as-child>
      <slot />
    </DialogTrigger>
    <DialogContent class="max-h-[85dvh] overflow-y-auto sm:max-w-[560px]" @close-auto-focus="onClosed">
      <DialogHeader>
        <DialogTitle>{{ label }}</DialogTitle>
        <DialogDescription>
          {{ $t('chat.settings.providerDialog.description') }}
        </DialogDescription>
      </DialogHeader>

      <div class="py-4 gap-5 grid">
        <!-- eslint-disable vue/no-mutating-props -->
        <template v-if="settings.custom">
          <div class="gap-1.5 grid items-center">
            <Label for="provider-settings-dialog_name">{{ $t('chat.settings.providerDialog.custom.name') }}</Label>
            <Input
              id="provider-settings-dialog_name" v-model="settings.custom.name"
              :placeholder="$ts('chat.settings.providerDialog.custom.namePlaceholder')"
            />
          </div>

          <div class="gap-1.5 grid">
            <Label id="provider-settings-dialog_type">{{ $t('chat.settings.providerDialog.custom.type') }}</Label>
            <div class="flex flex-wrap gap-1.5" role="group" aria-labelledby="provider-settings-dialog_type">
              <button
                v-for="{ type, key } of CUSTOM_TYPES" :key="type"
                type="button"
                class="text-xs px-2 py-0.5 kit-focus border rounded-full transition-colors"
                :class="settings.custom.type === type
                  ? 'bg-primary text-primary-foreground border-transparent'
                  : 'border-input text-muted-foreground hover:(bg-accent text-accent-foreground)'"
                :aria-pressed="settings.custom.type === type"
                @click="settings.custom.type = type"
              >
                {{ $t(`chat.settings.providerDialog.custom.${key}`) }}
              </button>
            </div>
          </div>

          <div class="gap-1.5 grid items-center">
            <Label for="provider-settings-dialog_baseURL">{{ $t('chat.settings.providerDialog.custom.baseURL') }}</Label>
            <Input
              id="provider-settings-dialog_baseURL" v-model="settings.custom.baseURL"
              type="url" maxlength="500" placeholder="https://api.example.com/v1"
              autocomplete="off" autocapitalize="off" spellcheck="false"
              :class="isUrlInvalid && 'border-destructive'"
              :aria-invalid="isUrlInvalid" aria-describedby="provider-settings-dialog_baseURL-hint"
              @change="isUrlLeft = true"
            />
            <p
              id="provider-settings-dialog_baseURL-hint" aria-live="polite"
              class="text-xs break-all empty:hidden"
              :class="isUrlInvalid ? 'text-destructive' : 'text-muted-foreground'"
            >
              <template v-if="requestUrl">
                {{ $t('chat.settings.providerDialog.custom.requestUrl', { url: requestUrl }) }}
              </template>
              <template v-else-if="isUrlInvalid">
                {{ $t('chat.settings.providerDialog.custom.invalidUrl') }}
              </template>
            </p>
          </div>
        </template>
        <!-- eslint-enable vue/no-mutating-props -->

        <div class="gap-1.5 grid items-center">
          <Label for="provider-settings-dialog_apiKey">{{ $t('chat.settings.providerDialog.form.apiKey') }}</Label>
          <!-- eslint-disable-next-line vue/no-mutating-props -->
          <Input id="provider-settings-dialog_apiKey" v-model="settings.apiKey" type="password" autocomplete="off" />
          <p v-if="settings.custom" class="text-xs text-muted-foreground">
            {{ $t('chat.settings.providerDialog.custom.apiKeyHint') }}
          </p>
        </div>

        <div class="gap-3 grid">
          <div class="gap-1 grid">
            <Label>{{ $t('chat.settings.providerDialog.form.models') }}</Label>
            <p class="text-xs text-muted-foreground">
              {{ $t('chat.settings.providerDialog.models.hint') }}
            </p>
          </div>

          <div
            v-for="(modelSettings, model) in settings.models"
            :key="model"
            class="p-3 border rounded-md flex flex-col gap-3"
          >
            <div class="flex gap-2 items-center">
              <Switch v-model="modelSettings.enabled" />

              <Input
                :model-value="model" class="text-xs font-mono flex-1 h-8"
                @change="renameModel(model, $event)"
              />

              <Button
                variant="ghost" size="icon" class="shrink-0 size-8 hover:text-destructive"
                :title="$t('chat.settings.providerDialog.model.remove')"
                @click="removeModel(model)"
              >
                <div class="i-hugeicons:delete-02 size-4" />
              </Button>
            </div>

            <div class="gap-2 grid">
              <Label class="text-xs">{{ $t('chat.settings.providerDialog.model.capabilities') }}</Label>

              <div class="flex flex-wrap gap-1.5">
                <button
                  v-for="preset of ATTACHMENT_PRESETS" :key="preset.accept"
                  type="button"
                  class="text-xs px-2 py-0.5 kit-focus border rounded-full transition-colors"
                  :class="hasAccept(modelSettings, preset.accept)
                    ? 'bg-primary text-primary-foreground border-transparent'
                    : 'border-input text-muted-foreground hover:(bg-accent text-accent-foreground)'"
                  @click="toggleAccept(modelSettings, preset.accept)"
                >
                  {{ $t(`chat.settings.providerDialog.capability.${preset.key}`) }}
                </button>
              </div>

              <TagsInput
                :model-value="modelSettings.attachments ?? []"
                @update:model-value="setAccepts(modelSettings, $event)"
              >
                <TagsInputItem v-for="accept in modelSettings.attachments ?? []" :key="accept" :value="accept">
                  <TagsInputItemText />
                  <TagsInputItemDelete />
                </TagsInputItem>

                <TagsInputInput :placeholder="$ts('chat.settings.providerDialog.model.acceptsPlaceholder')" />
              </TagsInput>

              <button
                type="button"
                class="text-xs px-2 py-0.5 kit-focus border rounded-full w-fit transition-colors"
                :class="modelSettings.tools
                  ? 'bg-primary text-primary-foreground border-transparent'
                  : 'border-input text-muted-foreground hover:(bg-accent text-accent-foreground)'"
                @click="toggleTools(modelSettings)"
              >
                {{ $t('chat.settings.providerDialog.capability.tools') }}
              </button>
            </div>

            <div class="gap-2 grid">
              <Label class="text-xs">{{ $t('chat.settings.providerDialog.model.generation') }}</Label>
              <div class="gap-2 grid grid-cols-3">
                <div class="gap-1 grid">
                  <Label class="text-xs text-muted-foreground" :for="`temperature-${model}`">
                    {{ $t('chat.settings.providerDialog.model.temperature') }}
                  </Label>
                  <Input
                    :id="`temperature-${model}`" type="number" step="0.1" min="0" max="2" class="h-8"
                    :model-value="modelSettings.temperature ?? ''"
                    @change="setGeneration(modelSettings, 'temperature', $event)"
                  />
                </div>

                <div class="gap-1 grid">
                  <Label class="text-xs text-muted-foreground" :for="`topP-${model}`">
                    {{ $t('chat.settings.providerDialog.model.topP') }}
                  </Label>
                  <Input
                    :id="`topP-${model}`" type="number" step="0.05" min="0" max="1" class="h-8"
                    :model-value="modelSettings.topP ?? ''"
                    @change="setGeneration(modelSettings, 'topP', $event)"
                  />
                </div>

                <div class="gap-1 grid">
                  <Label class="text-xs text-muted-foreground" :for="`maxOutputTokens-${model}`">
                    {{ $t('chat.settings.providerDialog.model.maxOutputTokens') }}
                  </Label>
                  <Input
                    :id="`maxOutputTokens-${model}`" type="number" step="1" min="1" class="h-8"
                    :model-value="modelSettings.maxOutputTokens ?? ''"
                    @change="setGeneration(modelSettings, 'maxOutputTokens', $event)"
                  />
                </div>
              </div>
            </div>

            <div class="gap-2 grid">
              <Label class="text-xs" :for="`traits-${model}`">
                {{ $t('chat.settings.providerDialog.model.traits') }}
              </Label>
              <Textarea
                :id="`traits-${model}`" class="text-xs min-h-16"
                :model-value="modelSettings.traits ?? ''"
                :placeholder="$ts('chat.settings.providerDialog.model.traitsPlaceholder')"
                @update:model-value="setTraits(modelSettings, $event)"
              />
            </div>
          </div>

          <div class="flex gap-2">
            <Input
              v-model="newModelName" class="flex-1 h-8"
              :placeholder="$ts('chat.settings.providerDialog.addModel.placeholder')"
              @keydown.enter.prevent="addModel"
            />
            <Button class="h-8" variant="outline" @click="addModel">
              {{ $t('chat.settings.providerDialog.addModel.button') }}
            </Button>
          </div>
        </div>

        <AlertDialog v-if="settings.custom">
          <AlertDialogTrigger as-child>
            <Button variant="outline" class="w-fit hover:text-destructive">
              <div class="i-hugeicons:delete-02 size-4" />
              {{ $t('chat.settings.providerDialog.custom.remove') }}
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{{ $t('chat.settings.providerDialog.custom.remove') }}</AlertDialogTitle>
              <AlertDialogDescription class="whitespace-pre-line">
                {{ $t('chat.settings.providerDialog.custom.removeDescription', { name: label }) }}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{{ $t('cancel') }}</AlertDialogCancel>
              <AlertDialogAction class="text-destructive-foreground bg-destructive" @click="isRemoving = true; isOpen = false">
                {{ $t('confirm') }}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </DialogContent>
  </Dialog>
</template>
