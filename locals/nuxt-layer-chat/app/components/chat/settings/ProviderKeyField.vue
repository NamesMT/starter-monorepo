<script setup lang="ts">
import type { CommonProviderAgentsSettings } from '@local/common/src/chat'
import { isApiKeyText, MAX_API_KEY_LENGTH, providerRequestUrl } from '@local/common/src/chat'
import { toast } from 'vue-sonner'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '#layers/nuxt-layer-common/app/lib/shadcn/components/ui/alert-dialog'
import { Input } from '#layers/nuxt-layer-common/app/lib/shadcn/components/ui/input'
import { Label } from '#layers/nuxt-layer-common/app/lib/shadcn/components/ui/label'
import Switch from '#layers/nuxt-layer-common/app/lib/shadcn/components/ui/switch/Switch.vue'

const { provider, label, settings } = defineProps<{
  provider: string
  /** The provider's name, to show. */
  label: string
  settings: CommonProviderAgentsSettings
}>()

const { $auth } = useNuxtApp()
const { ts } = useI18n()
const { apiKeyOwner, apiKeys } = useChatContext()
const sealApiKey = useSealApiKey()

const saved = computed(() => apiKeys.value[provider])
const usable = computed(() => usableKey(apiKeys.value, provider, settings.custom))
const requestUrl = computed(() => settings.custom && providerRequestUrl(settings.custom))

const isReplacing = ref(false)
const draft = ref('')
const remember = ref($auth.loggedIn)
const isSaving = ref(false)
const isInvalid = computed(() => !isApiKeyText(draft.value.trim()))
const canSave = computed(() => !!draft.value.trim() && !isInvalid.value && !isSaving.value && (!settings.custom || !!requestUrl.value))

const isAskingAddress = ref(false)
function requestSave() {
  if (!canSave.value)
    return
  // The first key for this address.
  if (settings.custom && !usable.value)
    isAskingAddress.value = true
  else
    save()
}

async function save() {
  isAskingAddress.value = false
  const owner = apiKeyOwner.value
  if (!owner)
    return
  isSaving.value = true
  try {
    const kept = await saveApiKey(owner, provider, {
      apiKey: draft.value.trim(),
      custom: settings.custom && { ...settings.custom },
      remember: remember.value,
    }, sealApiKey)
    if (!kept)
      return
    if (remember.value && kept === 'page')
      toast.warning(ts('chat.keys.notRemembered'))
    setNeedsKey(true)
    draft.value = ''
    isReplacing.value = false
  }
  catch (error) {
    console.error('Failed to save an API key:', error)
    toast.error(ts('chat.keys.saveFailed'), { description: (error as Error).message })
  }
  finally {
    isSaving.value = false
  }
}

async function remove() {
  const owner = apiKeyOwner.value
  if (!owner)
    return
  try {
    await removeApiKeys(owner, provider)
    setNeedsKey(false)
  }
  catch (error) {
    console.error('Failed to remove an API key:', error)
    toast.error(ts('chat.keys.removeFailed'))
  }
}

function setNeedsKey(needsKey: boolean) {
  if (settings.custom)
    // eslint-disable-next-line vue/no-mutating-props
    settings.needsKey = needsKey
}

function savedText({ last4, expiresAt }: SavedKey) {
  const key = `••••${last4 ?? ''}`
  return expiresAt
    ? ts('chat.keys.savedUntil', {
        key,
        date: new Date(expiresAt).toLocaleDateString(document.documentElement.lang || undefined, { dateStyle: 'medium' }),
      })
    : ts('chat.keys.savedForPage', { key })
}
</script>

<template>
  <div class="gap-1.5 grid items-center">
    <Label for="provider-settings-dialog_apiKey">{{ $t('chat.settings.providerDialog.form.apiKey') }}</Label>

    <p v-if="!apiKeyOwner" class="text-xs text-destructive">
      {{ $t('chat.keys.unknownAccount') }}
    </p>

    <template v-else-if="usable && !isReplacing">
      <p class="text-sm">
        {{ savedText(usable) }}
      </p>
      <div class="flex gap-2">
        <Button variant="outline" size="sm" @click="isReplacing = true">
          {{ $t('chat.keys.replace') }}
        </Button>
        <Button variant="outline" size="sm" class="hover:text-destructive" @click="remove()">
          {{ $t('chat.keys.remove') }}
        </Button>
      </div>
      <p class="text-xs text-muted-foreground">
        {{ $t('chat.keys.removeHint') }}
      </p>
    </template>

    <form v-else class="gap-2 grid" @submit.prevent="requestSave()">
      <p v-if="saved && !usable" class="text-xs text-destructive">
        {{ $t('chat.keys.addressChanged') }}
      </p>
      <p v-else-if="settings.needsKey && !usable" class="text-xs text-destructive">
        {{ $t('chat.keys.gone') }}
      </p>
      <Input
        id="provider-settings-dialog_apiKey" v-model="draft"
        type="password" autocomplete="off" :maxlength="MAX_API_KEY_LENGTH"
        :aria-invalid="isInvalid" aria-describedby="provider-settings-dialog_apiKey-hint"
      />
      <div class="flex flex-wrap gap-2 items-center">
        <Label class="text-xs flex gap-2 items-center">
          <Switch v-model="remember" />
          {{ $t('chat.keys.remember') }}
        </Label>
        <Button v-if="isReplacing" type="button" variant="ghost" size="sm" class="ml-auto" @click="isReplacing = false; draft = ''">
          {{ $t('cancel') }}
        </Button>
        <Button v-else-if="settings.needsKey" type="button" variant="ghost" size="sm" class="ml-auto" :disabled="isSaving" @click="remove()">
          {{ $t('chat.keys.useWithout') }}
        </Button>
        <Button type="submit" size="sm" :class="!isReplacing && !settings.needsKey && 'ml-auto'" :disabled="!canSave">
          {{ $t('chat.keys.save') }}
        </Button>
      </div>
      <p id="provider-settings-dialog_apiKey-hint" class="text-xs" :class="isInvalid ? 'text-destructive' : 'text-muted-foreground'">
        <template v-if="isInvalid">
          {{ $t('chat.keys.invalid') }}
        </template>
        <template v-else>
          {{ $t('chat.keys.hint', { provider: label }) }}
          <template v-if="settings.custom">
            {{ $t('chat.settings.providerDialog.custom.apiKeyHint') }}
          </template>
        </template>
      </p>
    </form>

    <AlertDialog v-model:open="isAskingAddress">
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{{ $t('chat.keys.address.title') }}</AlertDialogTitle>
          <AlertDialogDescription class="break-words">
            {{ $t('chat.keys.address.description', { url: requestUrl ?? '' }) }}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{{ $t('cancel') }}</AlertDialogCancel>
          <Button @click="save()">
            {{ $t('chat.keys.save') }}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </div>
</template>
