<script setup lang="ts">
import type { AgentsSettings, HostedProvider } from '@local/common/src/chat'
import type { Doc } from 'backend-convex/convex/_generated/dataModel'
import { getHostedProvider, HOSTED_DEFAULT_MODEL } from '@local/common/src/chat'
import { keyBy } from '@namesmt/utils'
import { useIDBKeyval } from '@vueuse/integrations/useIDBKeyval'
import { api } from 'backend-convex/convex/_generated/api'
import { useConvexQuery } from 'convex-vue'
import { SidebarProvider } from '#layers/nuxt-layer-common/app/lib/shadcn/components/ui/sidebar'

// Before the settings are read, which then have no keys any more.
await separateOldKeys().catch(console.error)
await loadApiKeys().catch(console.error)

// Load all async data
const { data: threads, isFinished: threadsLoaded } = useIDBKeyval<Doc<'threads'>[]>('chat/threads', [])
const { data: pinnedThreadIds, isFinished: pinnedThreadIdsLoaded } = useIDBKeyval<string[]>('chat/pinnedThreadIds', [])
const { data: agentsSettings, isFinished: agentsSettingsLoaded } = useIDBKeyval<AgentsSettings>('chat/agentsSettings', {
  providers: {
  },
  selectedAgent: `hosted/${HOSTED_DEFAULT_MODEL}`,
}, {
  // Choosing a model in one tab must not switch the others.
  listenToStorageChanges: false,
  serializer: {
    read: raw => withoutApiKeys(raw as AgentsSettings),
    write: withoutApiKeys,
  },
})

await until(computed(() =>
  threadsLoaded.value && agentsSettingsLoaded.value && pinnedThreadIdsLoaded.value,
)).toBeTruthy({ timeout: 60000, throwOnTimeout: true })

// ## Threads
const threadIdRef = useThreadIdRef()
const nuxtApp = useNuxtApp()
const visibleThreads = computed(() => threads.value.filter(thread =>
  isThreadVisible(thread, nuxtApp.$auth.user?.id, threadReceiver),
))
watchEffect(() => {
  const visibleIds = new Set(visibleThreads.value.map(thread => thread._id))
  withholdLockerKeys(threads.value.map(thread => thread._id).filter(id => !visibleIds.has(id)))
})

const threadsKeyed = computed(() => keyBy(visibleThreads.value, '_id'))
const activeThread = computed<Doc<'threads'> | undefined>(() => {
  if (!threadIdRef.value)
    return undefined

  return visibleThreads.value.find(thread => thread._id === threadIdRef.value)
})
useHead({
  title: computed(() => activeThread.value?.title ?? '> New Chat'),
  // On an http address, browsers look up the hosts of links that nobody clicked. Host names can carry text.
  meta: [
    { 'http-equiv': 'x-dns-prefetch-control', 'content': 'off' },
  ],
})

/** Changes when an account leaves, so that the messages it had open go too. */
const accountsLeft = ref(0)
function closeAccount() {
  threadIdRef.value = ''
  ++accountsLeft.value
}
watch(() => nuxtApp.$auth.user?.id, (_, accountId) => accountId && closeAccount())
onScopeDispose(nuxtApp.hook('auth:signOut', closeAccount))

// ## Agents
// All of them until the server has answered.
const { data: usableModels } = useConvexQuery(api.messages.hostedModels, {})
const hostedProvider = computed<HostedProvider>(() => getHostedProvider(usableModels.value ?? undefined))

const apiKeyOwner = computed(() => currentKeyOwner(nuxtApp.$auth))
const apiKeys = computed(() => keysOf(apiKeyOwner.value))

const sealApiKey = useSealApiKey()
watch(apiKeyOwner, (owner) => {
  if (owner)
    sealStoredKeys(owner, agentsSettings.value, sealApiKey).catch(console.error)
}, { immediate: true })

const activeAgent = computed(() => {
  let [provider, model]: [string, string] = agentsSettings.value.selectedAgent?.split(/\/(.*)/) as any

  if (
    !provider
    || !model
    || (provider !== 'hosted' && !agentsSettings.value.providers[provider]?.models[model])
    || (provider === 'hosted' && !hostedProvider.value.models[model])
  ) {
    [provider, model] = ['hosted', hostedProvider.value.default!]
  }

  return resolveAgent({ provider, model }, agentsSettings.value, hostedProvider.value, apiKeys.value)
})

function focusComposer() {
  document.getElementById('chat_composer')?.focus()
}

provideChatContext({
  threads,
  visibleThreads,
  threadsKeyed,
  pinnedThreadIds,
  activeThread,

  hostedProvider,
  agentsSettings,
  apiKeyOwner,
  apiKeys,
  activeAgent,

  insaneUI: useLocalState('chat/insaneUI', () => false),
  interfaceSRK: ref(0),
})
</script>

<template>
  <SidebarProvider>
    <!-- Past the threads, of which there can be hundreds. Without its address, which would stay in links. -->
    <a
      href="#chat_composer" class="text-sm kit-plate font-semibold p-3 kit-focus left-5 top-3 fixed z-30 not-focus:sr-only"
      @click.prevent="focusComposer"
    >
      {{ $t('skipToContent') }}
    </a>
    <ChatGlobalsProvider>
      <ChatHotkeysHook />
      <!-- Keyed: it asks for the threads once, as a user or as a guest. -->
      <ChatSidebar :key="$auth.user?.id ?? 'guest'" class="z-5" />
      <ChatInterface :key="accountsLeft" class="h-full w-full" />
      <ChatFloatingMenu class="left-2 top-2 absolute z-10" />
      <UnclaimedKeysDialog v-if="$auth.known" :key="apiKeyOwner" />
    </ChatGlobalsProvider>
  </SidebarProvider>
</template>
