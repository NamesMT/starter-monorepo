<script setup lang="ts">
import { api } from 'backend-convex/convex/_generated/api'
import { toast } from 'vue-sonner'

const { $apiClient } = useNuxtApp()
const { ts } = useI18n()
const convexClient = useConvexClient()

const { data: tasks, isPending, error } = useConvexQuery(api.tasks.get)
const { data: authInfo } = useConvexQuery(api.authInfo.get)
const { mutate: mutateAddTask, isPending: isAdding } = useConvexMutation(api.tasks.add)

const newTask = ref('')
async function addTask() {
  const text = newTask.value
  await mutateAddTask({ text })
    .then(() => {
      // Unless the next one is being typed already.
      if (newTask.value === text)
        newTask.value = ''
    })
    .catch((e) => { toast.error(getConvexErrorMessage(e)) })
}

const isFetchingTasks = ref(false)
async function testConvexViaBackendTasksCTA() {
  isFetchingTasks.value = true

  await hcParse($apiClient.api.dummy.convexTasks.$get())
    .then(r => r.length
      ? toast(r.map(t => t.text).join('\n'), { class: 'whitespace-pre-line' })
      : toast(ts('components.convexIntegrationTest.tasksList.empty'), { class: 'italic' }))
    .catch(e => toast.error(e.message))

  isFetchingTasks.value = false
}
</script>

<template>
  <div class="flex flex-col gap-6">
    <dl class="text-sm flex flex-col gap-3 [&_dt]:text-muted-foreground [&_dd]:(font-mono break-all)">
      <div>
        <dt>{{ $t('components.convexIntegrationTest.configuredUrl') }}</dt>
        <dd>{{ convexClient.client.url }}</dd>
      </div>
      <div>
        <dt>{{ $t('components.convexIntegrationTest.authenticated') }}</dt>
        <dd>{{ Boolean(authInfo) }}</dd>
      </div>
    </dl>

    <div>
      <h3 class="text-sm font-semibold mb-3">
        {{ $t('components.convexIntegrationTest.tasksList.title') }}
      </h3>
      <form class="mb-3 flex gap-2" @submit.prevent="addTask()">
        <Input v-model="newTask" required :aria-label="$ts('components.convexIntegrationTest.tasksList.add')" />
        <Button type="submit" :loading="isAdding">
          {{ $t('components.convexIntegrationTest.tasksList.add') }}
        </Button>
      </form>
      <p v-if="error" class="text-sm text-destructive" role="alert">
        {{ $t('components.convexIntegrationTest.tasksList.failed') }}
      </p>
      <p v-else-if="isPending" class="text-sm text-muted-foreground">
        {{ $t('components.convexIntegrationTest.tasksList.loading') }}
      </p>
      <ul v-else-if="tasks?.length" class="text-sm border rounded-md divide-border divide-y">
        <li v-for="task in tasks" :key="task._id" class="px-4 py-2.5 break-words">
          {{ task.text }}
        </li>
      </ul>
      <p v-else class="text-sm text-muted-foreground">
        {{ $t('components.convexIntegrationTest.tasksList.empty') }}
      </p>
    </div>

    <Button class="text-left h-auto min-h-10 whitespace-normal self-start" variant="secondary" :loading="isFetchingTasks" @click="testConvexViaBackendTasksCTA()">
      {{ $t('components.convexIntegrationTest.testBackendButton.fetchTasks') }}
    </Button>
  </div>
</template>
