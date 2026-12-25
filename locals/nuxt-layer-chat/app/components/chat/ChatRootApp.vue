<script setup lang="ts">
import type { AgentsSettings, HostedProvider } from '@local/common/src/chat'
import type { Doc } from 'backend-convex/convex/_generated/dataModel'
import { getHostedProvider, HOSTED_DEFAULT_MODEL } from '@local/common/src/chat'
import { keyBy } from '@namesmt/utils'
import { useIDBKeyval } from '@vueuse/integrations/useIDBKeyval'
import { SidebarProvider } from '#layers/nuxt-layer-common/app/lib/shadcn/components/ui/sidebar'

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
})

await until(computed(() =>
  threadsLoaded.value && agentsSettingsLoaded.value && pinnedThreadIdsLoaded.value,
)).toBeTruthy({ timeout: 60000, throwOnTimeout: true })

// ## Threads
const threadIdRef = useThreadIdRef()
const threadsKeyed = computed(() => keyBy(threads.value, '_id'))
const activeThread = computed<Doc<'threads'> | undefined>(() => {
  if (!threadIdRef.value)
    return undefined

  return threads.value.find(thread => thread._id === threadIdRef.value)
})
useHead({
  title: computed(() => activeThread.value?.title ?? '> New Chat'),
  // On an http address, browsers look up the hosts of links that nobody clicked. Host names can carry text.
  meta: [
    { 'http-equiv': 'x-dns-prefetch-control', 'content': 'off' },
  ],
})

// ## Agents
// TODO: load from backend
const hostedProvider = computed<HostedProvider>(() => getHostedProvider())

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

  return resolveAgent({ provider, model }, agentsSettings.value, hostedProvider.value)
})

provideChatContext({
  threads,
  threadsKeyed,
  pinnedThreadIds,
  activeThread,

  hostedProvider,
  agentsSettings,
  activeAgent,

  insaneUI: useLocalState('chat/insaneUI', () => false),
  interfaceSRK: ref(0),
})
</script>

<template>
  <SidebarProvider>
    <ChatGlobalsProvider>
      <ChatHotkeysHook />
      <!-- Keyed: it asks for the threads once, as a user or as a guest. -->
      <ChatSidebar :key="`${$auth.loggedIn}`" class="z-5" />
      <ChatInterface class="h-full w-full" />
      <ChatFloatingMenu class="left-2 top-2 absolute z-10" />
    </ChatGlobalsProvider>
  </SidebarProvider>
</template>
