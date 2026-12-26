<script setup lang="ts">
import { isCustomProviderId, providerRequestUrl } from '@local/common/src/chat'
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
import { Label } from '#layers/nuxt-layer-common/app/lib/shadcn/components/ui/label'
import Switch from '#layers/nuxt-layer-common/app/lib/shadcn/components/ui/switch/Switch.vue'

const { ts } = useI18n()
const { agentsSettings, apiKeyOwner } = useChatContext()

const sealApiKey = useSealApiKey()

const isPostponed = ref(false)
const mine = ref<Record<string, boolean>>({})

const keys = computed(() => Object.entries(unclaimedKeys.value).map(([provider, { last4, destination }]) => {
  const custom = agentsSettings.value.providers[provider]?.custom
  return {
    provider,
    name: isCustomProviderId(provider)
      ? customProviderName(custom ?? { type: 'openai', baseURL: '' }, ts('chat.provider.custom'))
      : ts(`chat.provider.${provider}`),
    mask: `••••${last4 ?? ''}`,
    // The provider may be gone from the settings.
    url: custom
      ? providerRequestUrl(custom)
      : destination?.split(' ')[1],
  }
}))

async function finish() {
  const owner = apiKeyOwner.value
  if (!owner)
    return
  try {
    await claimApiKeys(owner, Object.keys(mine.value).filter(provider => mine.value[provider]))
    await sealStoredKeys(owner, agentsSettings.value, sealApiKey)
  }
  catch (error) {
    console.error('Failed to sort the API keys:', error)
    toast.error(ts('chat.keys.saveFailed'))
  }
}
</script>

<template>
  <AlertDialog :open="keys.length > 0 && !isPostponed" @update:open="isPostponed = !$event">
    <AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogTitle>{{ $t('chat.keys.unclaimed.title') }}</AlertDialogTitle>
        <AlertDialogDescription>{{ $t('chat.keys.unclaimed.description') }}</AlertDialogDescription>
      </AlertDialogHeader>
      <div class="flex flex-col gap-3 max-h-60 overflow-y-auto">
        <Label v-for="{ provider, name, mask, url } of keys" :key="provider" class="flex gap-3 items-center justify-between">
          <span class="min-w-0">
            {{ name }} <span class="text-muted-foreground font-mono">{{ mask }}</span>
            <span v-if="url" class="text-xs text-muted-foreground block break-all">{{ url }}</span>
          </span>
          <Switch v-model="mine[provider]" />
        </Label>
      </div>
      <AlertDialogFooter>
        <AlertDialogCancel>{{ $t('chat.keys.unclaimed.later') }}</AlertDialogCancel>
        <Button @click="finish()">
          {{ $t('chat.keys.unclaimed.finish') }}
        </Button>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
</template>
