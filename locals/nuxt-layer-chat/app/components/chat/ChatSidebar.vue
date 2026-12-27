<script setup lang="ts">
import type { Doc } from 'backend-convex/convex/_generated/dataModel'
import { api } from 'backend-convex/convex/_generated/api'
import { useConvexQuery } from 'convex-vue'
import { computed, ref } from 'vue'
import { toast } from 'vue-sonner'
import { useChatGlobalsContext } from '#layers/nuxt-layer-chat/app/components/chat/ChatGlobalsProvider.vue'
import { Button } from '#layers/nuxt-layer-common/app/lib/shadcn/components/ui/button'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  useSidebar,
} from '#layers/nuxt-layer-common/app/lib/shadcn/components/ui/sidebar'

const { $auth, $init } = useNuxtApp()
const colorMode = useColorMode()
const convex = useConvexClient()
const chatContext = useChatContext()
const chatGlobalsContext = useChatGlobalsContext()
const sidebarContext = useSidebar()

const threads = chatContext.threads
const visibleThreads = chatContext.visibleThreads
const pinnedThreadIds = chatContext.pinnedThreadIds
const isFetching = ref(false)

// Subscribe to Convex to sync threads
if ($auth.loggedIn) {
  const userId = $auth.user.id
  const { data: threadsFromConvex, isPending: fetchingFromConvex } = useConvexQuery(api.threads.listByUser)
  watch(threadsFromConvex, tFC => tFC && leavingAccount.value !== userId && _mergeToLocalThreads(tFC, userId))
  watch(fetchingFromConvex, (fFC) => {
    isFetching.value = fFC
  })

  // Migrate anonymous threads to user account
  until(fetchingFromConvex).not.toBeTruthy({ timeout: 5000 }).then(() => {
    for (const thread of threads.value) {
      if (!isThreadClaimable(thread, threadReceiver))
        continue

      // eslint-disable-next-line no-console
      console.info(`Migrating thread: ${thread._id} to user account`)
      claimThread(convex, {
        threadId: thread._id,
        lockerKey: getLockerKey(thread._id),
      }).then((isClaimed) => {
        // Not before: a thread that is still the guest's would look deleted from the account.
        if (isClaimed)
          thread.userId = userId
        else
          refreshThread(convex, { threadId: thread._id, chatContext })
      })
    }
  })
}
// For anonymous users, subscribe to threads via sessionId
else {
  const { data: threadsFromConvex, isPending: fetchingFromConvex } = useConvexQuery(api.threads.listBySessionId, { sessionId: $init.sessionId })
  watch(threadsFromConvex, tFC => tFC && _mergeToLocalThreads(tFC))
  watch(fetchingFromConvex, (fFC) => {
    isFetching.value = fFC
  })
}

function _mergeToLocalThreads(tFC: Doc<'threads'>[], userId?: string) {
  const merged = mergeThreads(threads.value, tFC, userId, threadReceiver)
  const mergedIds = new Set(merged.map(thread => thread._id))
  for (const { _id } of threads.value) {
    if (!mergedIds.has(_id))
      writeDraft(keyOwner(userId), _id, '')
  }
  threads.value = JSON.parse(JSON.stringify(merged.map(t => ({
    ...t,
    lockerKey: t.lockerKey || getLockerKey(t._id),
  }))))
}

const pinnedThreads = computed(() => visibleThreads.value.filter(thread => pinnedThreadIds.value.includes(thread._id)))

const searchInput = ref('')
const matchingThreads = computed(() => {
  const search = searchInput.value.toLowerCase()
  return visibleThreads.value.filter(thread => thread.title.toLowerCase().includes(search))
})
/** Pinned ones are always listed, above these. */
const filteredThreads = computed(() => matchingThreads.value.filter(thread => !pinnedThreadIds.value.includes(thread._id)))

function pinThread(thread: Doc<'threads'>) {
  pinnedThreadIds.value.push(thread._id)
  nextTick(() => { document.getElementById(`li_thread_${thread._id}`)?.scrollIntoView({ behavior: 'smooth' }) })
}

function unpinThread(thread: Doc<'threads'>) {
  pinnedThreadIds.value.splice(pinnedThreadIds.value.indexOf(thread._id), 1)
  nextTick(() => { document.getElementById(`li_thread_${thread._id}`)?.scrollIntoView({ behavior: 'smooth' }) })
}

async function toggleFreeze(thread: Doc<'threads'>) {
  const wasFrozen = thread.frozen
  thread.frozen = wasFrozen
    ? undefined
    : true

  const send = wasFrozen
    ? unfreezeThread
    : freezeThread
  await send(convex, {
    threadId: thread._id,
    lockerKey: getLockerKey(thread._id),
  })
    .catch((e) => {
      thread.frozen = wasFrozen
      toast.error(getConvexErrorMessage(e))
    })
}
</script>

<template>
  <Sidebar>
    <SidebarHeader class="p-4 pb-2 gap-3">
      <div class="right-3 top-3 absolute">
        <Button
          variant="ghost" size="icon" class="size-7" :aria-label="$ts('pages.home.themeSwitcher.label')"
          @click="colorMode.preference = (colorMode.value === 'dark') ? 'light' : 'dark'"
        >
          <div :class="colorMode.value === 'dark' ? 'i-hugeicons:moon-02' : 'i-hugeicons:sun-03'" class="size-4.5" />
        </Button>
      </div>

      <div class="flex justify-center">
        <NuxtLink to="/" :aria-label="$ts('pages.home.title')">
          <Logo class="h-10" />
        </NuxtLink>
      </div>

      <div>
        <NuxtLink
          :to="{ name: 'chat-all' }"
          class="kit-focus rounded-md block"
          @click.exact="++chatContext.interfaceSRK.value; sidebarContext.setOpenMobile(false)"
        >
          <Button as="span" class="w-full">
            <div class="i-hugeicons:pencil-edit-02 size-4" />
            {{ $t('chat.sidebar.newChat') }}
          </Button>
        </NuxtLink>
      </div>

      <ChatSidebarHeaderSearch v-model="searchInput" />
    </SidebarHeader>
    <SidebarContent class="p-2" role="navigation" :aria-label="$ts('chat.sidebar.threads.title')">
      <p
        role="status" class="text-sm text-muted-foreground text-center"
        :class="matchingThreads.length || !visibleThreads.length ? 'sr-only' : searchInput && 'py-4'"
      >
        <template v-if="searchInput && visibleThreads.length">
          {{ matchingThreads.length
            ? $t('chat.sidebar.search.found', { count: matchingThreads.length })
            : $t('chat.sidebar.search.notFound') }}
        </template>
      </p>
      <SidebarGroup v-if="!visibleThreads.length">
        <div class="text-sm text-muted-foreground py-4 text-center">
          {{ isFetching
            ? $t('chat.sidebar.threads.loading')
            : $t('chat.sidebar.threads.empty') }}
        </div>
      </SidebarGroup>
      <template v-else>
        <SidebarGroup v-show="pinnedThreads.length" class="flex flex-col gap-2">
          <h2 class="text-xs text-muted-foreground font-medium mx-3 flex gap-1 items-center">
            <div class="i-hugeicons:pin" /><div>{{ $t('pinned') }}</div>
          </h2>
          <ul :aria-label="$ts('pinned')" class="space-y-1">
            <ThreadListItem
              v-for="thread in pinnedThreads" :key="thread._id"
              :thread pinned
              @toggle-pin="unpinThread(thread)"
              @toggle-freeze="toggleFreeze(thread)"
            />
          </ul>
        </SidebarGroup>

        <SidebarGroup v-show="filteredThreads.length" class="flex flex-col gap-2">
          <h2 class="text-xs text-muted-foreground font-medium mx-3 flex gap-1 items-center">
            <div>{{ $t('recent') }}</div>
          </h2>
          <ul :aria-label="$ts('recent')" class="space-y-1">
            <ThreadListItem
              v-for="thread in filteredThreads" :key="thread._id"
              :thread
              @toggle-pin="pinThread(thread)"
              @toggle-freeze="toggleFreeze(thread)"
            />
          </ul>
        </SidebarGroup>
      </template>
    </SidebarContent>
    <SidebarFooter>
      <SidebarMenu>
        <SidebarMenuItem>
          <DropdownMenu>
            <DropdownMenuTrigger as-child>
              <ChatSidebarUserMenuButton />
            </DropdownMenuTrigger>
            <DropdownMenuContent
              side="top"
              class="w-[--reka-popper-anchor-width]"
            >
              <DropdownMenuItem class="justify-between" @click="chatContext.insaneUI.value = !chatContext.insaneUI.value">
                <div>InsaneUI</div>
                <div :class="chatContext.insaneUI.value ? ' i-hugeicons:crazy bg-mainGradient' : ' i-hugeicons:confused'" />
              </DropdownMenuItem>
              <DropdownMenuItem class="justify-between" @click="chatGlobalsContext.generalSettingsOpen.value = true">
                <div>{{ $t('settings') }}</div>
                <div class="i-hugeicons:settings-01" />
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </SidebarMenuItem>
      </SidebarMenu>
    </SidebarFooter>
  </Sidebar>
</template>
