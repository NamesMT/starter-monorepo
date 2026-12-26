<script setup lang="ts">
import { createCustomProviderId, isCustomProviderId } from '@local/common/src/chat'
import { toast } from 'vue-sonner'
import { useChatGlobalsContext } from '#layers/nuxt-layer-chat/app/components/chat/ChatGlobalsProvider.vue'
import Input from '#layers/nuxt-layer-common/app/lib/shadcn/components/ui/input/Input.vue'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '#layers/nuxt-layer-common/app/lib/shadcn/components/ui/sheet'
import { useSidebar } from '#layers/nuxt-layer-common/app/lib/shadcn/components/ui/sidebar'
import Switch from '#layers/nuxt-layer-common/app/lib/shadcn/components/ui/switch/Switch.vue'
import { Textarea } from '#layers/nuxt-layer-common/app/lib/shadcn/components/ui/textarea'

const { $auth } = useNuxtApp()
const sidebarContext = useSidebar()
const convex = useConvexClient()
const { agentsSettings, apiKeyOwner, visibleThreads } = useChatContext()
const { generalSettingsOpen } = useChatGlobalsContext()
const { locale } = useI18nLocale()
const { getLocales, switchLocale, ts } = useI18n()
const locales = getLocales()
const computedNextLocale = computed(() => {
  const currentLocaleIndex = locales.findIndex(lO => lO.code === locale.value)
  return locales[(currentLocaleIndex + 1) % locales.length]!.code
})

// Providers that are supported through `Common` interface
const supportedProvidersCommon = [
  'openrouter',
  'openai',
  'google',
  'anthropic',
  'groq',
] as const

// Bootstraping object data for the supported providers
for (const provider of supportedProvidersCommon) {
  if (!agentsSettings.value.providers[provider]) {
    agentsSettings.value.providers[provider] = {
      enabled: false,
      models: {
      },
    }
  }
}

const providers = computed(() => [
  ...supportedProvidersCommon,
  ...Object.keys(agentsSettings.value.providers).filter(isCustomProviderId),
].map((id) => {
  const setting = agentsSettings.value.providers[id]!
  return {
    id,
    setting,
    name: setting.custom
      ? customProviderName(setting.custom, ts('chat.provider.custom'))
      : ts(`chat.provider.${id}`),
  }
}))

/** Its dialog opens by itself. */
const addedProviderId = ref<string>()

async function addCustomProvider() {
  const id = createCustomProviderId()
  addedProviderId.value = id
  agentsSettings.value.providers[id] = {
    enabled: true,
    models: {},
    custom: { name: '', type: 'openai', baseURL: '' },
  }

  // Only this once, not every time the settings are opened.
  await nextTick()
  addedProviderId.value = undefined
}

function removeProvider(id: string) {
  delete agentsSettings.value.providers[id]
  for (const agent of Object.keys(agentsSettings.value.thinking ?? {})) {
    if (agent.startsWith(`${id}/`))
      delete agentsSettings.value.thinking![agent]
  }
  Promise.all([
    apiKeyOwner.value && removeApiKeys(apiKeyOwner.value, id),
    removeUnclaimedKeys(id),
  ]).catch(console.error)
}

const nicknameRef = useChatNickname()

// Personal context is persisted alongside the rest of the agents settings (issue #44).
agentsSettings.value.personalContext ??= {}
const personalContext = computed(() => agentsSettings.value.personalContext!)

const isDownloading = ref(false)
async function downloadAll() {
  isDownloading.value = true
  try {
    const missing = await downloadThreads(convex, visibleThreads.value)
    if (missing)
      toast.error(ts('chat.toast.downloadIncomplete', { count: missing }))
  }
  finally {
    isDownloading.value = false
  }
}

const [DefineKbd, ReuseKbd] = createReusableTemplate()
const [DefineShortcutLi, ReuseShortcutLi] = createReusableTemplate<{ title: string, keys: string[] }>()
</script>

<template>
  <Sheet v-model:open="generalSettingsOpen">
    <SheetContent :side="sidebarContext.isMobile.value ? 'top' : 'right'" class="flex flex-col overflow-y-auto max-h-dvh">
      <SheetHeader>
        <SheetTitle>{{ $t('chat.settings.general.title') }}</SheetTitle>
      </SheetHeader>

      <div class="flex grow flex-col gap-4">
        <div class="flex flex-col gap-3">
          <div class="flex items-center justify-between">
            <div class="flex gap-2 items-center">
              <Button class="w-fit uppercase" variant="outline" @click="switchLocale(computedNextLocale)">
                <div class="i-hugeicons:translate size-4" />
                {{ locale?.substring(0, 2) }}
              </Button>
            </div>
            <div>
              <Button v-if="$auth.loggedIn" @click="signOut()">
                {{
                  $t('pages.home.auth.signOutButton') }}
              </Button>
              <Button v-else :disabled="!$auth.configured" @click="navigateTo(getSignInUrl(), { external: true })">
                {{ $t($auth.configured ? 'pages.home.auth.signInButton' : 'signInNotConfigured') }}
              </Button>
            </div>
          </div>

          <div class="flex gap-2 items-center">
            <Label for="chat_nickname" class="shrink-0">{{ $t('nickname') }}</Label>
            <Input
              id="chat_nickname"
              v-model="nicknameRef"
              :placeholder="$auth.loggedIn ? $auth.user.fullName : 'Anonymous'"
              type="text"
              class="h-9"
              @update:model-value="nicknameRef = nicknameRef.trim()"
            />
          </div>

          <div class="gap-2 grid">
            <div class="font-medium">
              {{ $t('chat.settings.general.personalContext.title') }}
            </div>
            <p class="text-xs text-muted-foreground">
              {{ $t('chat.settings.general.personalContext.description') }}
            </p>

            <div class="gap-1 grid">
              <Label for="chat_aboutYou" class="text-xs">{{ $t('chat.settings.general.personalContext.aboutYou') }}</Label>
              <Textarea
                id="chat_aboutYou"
                v-model="personalContext.aboutYou" class="text-xs min-h-16"
                :placeholder="$ts('chat.settings.general.personalContext.aboutYouPlaceholder')"
              />
            </div>

            <div class="gap-1 grid">
              <Label for="chat_customInstructions" class="text-xs">{{ $t('chat.settings.general.personalContext.customInstructions') }}</Label>
              <Textarea
                id="chat_customInstructions"
                v-model="personalContext.customInstructions" class="text-xs min-h-16"
                :placeholder="$ts('chat.settings.general.personalContext.customInstructionsPlaceholder')"
              />
            </div>
          </div>
        </div>

        <hr>

        <div>
          <SheetHeader class="mb-4">
            <SheetTitle class="text-base">
              {{ $t('chat.settings.providers.title') }}
            </SheetTitle>
          </SheetHeader>

          <div
            v-for="{ id, setting, name } of providers"
            :key="id"
            class="flex gap-2 items-center justify-between"
          >
            <div class="min-w-0 truncate">
              {{ name }}
            </div>

            <div class="flex shrink-0 gap-2 items-center">
              <Switch v-model="setting.enabled" :aria-label="name" :disabled="!setting.enabled && !isProviderUsable(setting)">
                <template #thumb>
                  <div class="i-hugeicons:zap" />
                </template>
              </Switch>
              <ProviderSettingsDialog
                :name="id" :settings="setting" :default-open="id === addedProviderId"
                @remove="removeProvider(id)"
              >
                <Button variant="ghost" size="icon" :aria-label="`${$ts('settings')}: ${name}`">
                  <div class="i-hugeicons:configuration-01 size-5" />
                </Button>
              </ProviderSettingsDialog>
            </div>
          </div>

          <Button variant="outline" size="sm" class="mt-3 w-full" @click="addCustomProvider">
            <div class="i-hugeicons:plus-sign size-4" />
            {{ $t('chat.settings.providers.addCustom') }}
          </Button>
        </div>

        <hr>

        <Button variant="outline" size="sm" :disabled="isDownloading || !visibleThreads.length" @click="downloadAll">
          <div :class="isDownloading ? 'spinner' : 'i-hugeicons:download-01'" class="size-4" />
          {{ $t('chat.settings.general.downloadAll') }}
        </Button>
      </div>

      <SheetFooter>
        <div class="text-sm p-4 rounded-lg bg-muted flex flex-col gap-3 w-full">
          <!-- Define locally reusable components -->
          <div class="hidden">
            <DefineKbd v-slot="{ k }">
              <kbd class="text-xs font-medium font-sans px-2 py-1 border rounded-sm bg-card elevate-plate">{{ k }}</kbd>
            </DefineKbd>

            <DefineShortcutLi v-slot="{ title, keys }">
              <li class="flex items-center justify-between">
                <div>{{ title }}</div>
                <div class="flex gap-1">
                  <ReuseKbd v-for="k, index of keys" :key="index" :k />
                </div>
              </li>
            </DefineShortcutLi>
          </div>

          <h4 class="font-semibold">
            {{ $t('keyboard-shortcuts') }}
          </h4>

          <ul class="flex flex-col gap-3">
            <ReuseShortcutLi
              v-bind="{
                title: $ts('chat.settings.general.shortcuts.search'),
                keys: ['Ctrl', 'K'],
              }"
            />
            <ReuseShortcutLi
              v-bind="{
                title: $ts('chat.settings.general.shortcuts.newChat'),
                keys: ['Ctrl', 'Shift', 'O'],
              }"
            />
            <ReuseShortcutLi
              v-bind="{
                title: $ts('chat.settings.general.shortcuts.toggleSidebar'),
                keys: ['Ctrl', 'B'],
              }"
            />
            <ReuseShortcutLi
              v-bind="{
                title: $ts('chat.settings.general.shortcuts.toggleSettings'),
                keys: ['Ctrl', 'G'],
              }"
            />
          </ul>
        </div>
      </SheetFooter>
    </SheetContent>
  </Sheet>
</template>
