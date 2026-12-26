<script setup lang="ts">
import { toast } from 'vue-sonner'
import LiquidGlassDiv from '#layers/nuxt-layer-common/app/components/LiquidGlassDiv.vue'

definePageMeta({
  title: 'pages.showcase.title',
  description: 'pages.showcase.description',
})

const cards = ['alpha', 'beta', 'gamma']
const glass = ref(true)
const tags = ref(['nuxt', 'hono', 'convex'])

function promiseToast() {
  toast.promise(
    new Promise<{ name: string }>(resolve => setTimeout(resolve, 1500, { name: 'Sonner' })),
    {
      loading: 'Creating the event...',
      success: (data: { name: string }) => `${data.name} toast has been added`,
      error: 'Event has not been created',
    },
  )
}

function actionToast() {
  toast('Event has been created', {
    description: 'Sunday, December 03, 2023 at 9:00 AM',
    action: {
      label: 'Undo',
      onClick: () => toast.info('Undo clicked'),
    },
  })
}
</script>

<template>
  <div class="mx-auto px-5 py-16 flex flex-col gap-8 max-w-3xl w-full">
    <div>
      <h1 class="kit-title text-4xl mb-3">
        {{ $t('pages.showcase.title') }}
      </h1>
      <p class="text-lg text-muted-foreground">
        {{ $t('pages.test.intro') }}
      </p>
    </div>

    <section class="kit-plate p-6 flex flex-col gap-6">
      <h2 class="kit-title">
        Parts
      </h2>

      <div class="flex flex-wrap gap-2 items-center">
        <Button>Default</Button>
        <Button variant="secondary">
          Secondary
        </Button>
        <Button variant="outline">
          Outline
        </Button>
        <Button variant="ghost">
          Ghost
        </Button>
        <Button variant="destructive">
          Destructive
        </Button>
        <Button variant="link">
          Link
        </Button>
        <Button disabled>
          Disabled
        </Button>
      </div>

      <div class="gap-5 grid sm:grid-cols-2">
        <div class="gap-2 grid content-start">
          <Label for="showcase-input">Input</Label>
          <Input id="showcase-input" placeholder="Type something" />
        </div>
        <div class="gap-2 grid content-start">
          <Label>Tags</Label>
          <TagsInput v-model="tags">
            <TagsInputItem v-for="tag in tags" :key="tag" :value="tag">
              <TagsInputItemText />
              <TagsInputItemDelete />
            </TagsInputItem>
            <TagsInputInput placeholder="Add a tag" />
          </TagsInput>
        </div>
        <div class="gap-2 grid sm:col-span-2">
          <Label for="showcase-textarea">Text area</Label>
          <Textarea id="showcase-textarea" placeholder="Type some more" />
        </div>
      </div>

      <div class="flex flex-wrap gap-2 items-center">
        <DropdownMenu>
          <DropdownMenuTrigger as-child>
            <Button variant="outline">
              Menu
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuLabel>Project</DropdownMenuLabel>
            <DropdownMenuItem>
              Rename
              <DropdownMenuShortcut>F2</DropdownMenuShortcut>
            </DropdownMenuItem>
            <DropdownMenuItem>Duplicate</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem>Archive</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <Dialog>
          <DialogTrigger as-child>
            <Button variant="outline">
              Dialog
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Rename project</DialogTitle>
              <DialogDescription>Everyone with access sees the new name.</DialogDescription>
            </DialogHeader>
            <Input model-value="starter-monorepo" aria-label="Project name" />
            <DialogFooter>
              <DialogClose as-child>
                <Button variant="outline">
                  Cancel
                </Button>
              </DialogClose>
              <DialogClose as-child>
                <Button>Rename</Button>
              </DialogClose>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Popover>
          <PopoverTrigger as-child>
            <Button variant="outline">
              Popover
            </Button>
          </PopoverTrigger>
          <PopoverContent align="start" class="text-sm">
            For short extra information that would crowd the page.
          </PopoverContent>
        </Popover>

        <Tooltip>
          <TooltipTrigger as-child>
            <Button variant="outline">
              Tooltip
            </Button>
          </TooltipTrigger>
          <TooltipContent>Names a control</TooltipContent>
        </Tooltip>

        <Avatar size="sm" shape="square">
          <AvatarFallback>MT</AvatarFallback>
        </Avatar>
        <Skeleton class="h-10 w-28" />
      </div>
    </section>

    <!-- Glass backdrop: the displacement only reads against sharp detail, not a smooth blur. -->
    <div class="p-6 rounded-2xl bg-surface-950 [--c-radius:0.75rem] relative overflow-hidden">
      <div class="bg-[radial-gradient(circle_at_15%_20%,var(--primary-500),transparent_55%)] inset-0 absolute" />
      <div class="bg-[radial-gradient(circle_at_85%_25%,var(--secondary-500),transparent_55%)] inset-0 absolute" />
      <div class="bg-[radial-gradient(circle_at_50%_110%,var(--primary-400),transparent_60%)] inset-0 absolute" />
      <div class="opacity-30 [background-image:linear-gradient(to_right,white_1px,transparent_1px),linear-gradient(to_bottom,white_1px,transparent_1px)] [background-size:22px_22px] inset-0 absolute" />
      <div class="border-2 border-white/80 rounded-full h-28 w-28 left-6 top-6 absolute" />
      <div class="bg-secondary-400 h-16 w-16 rotate-12 bottom-8 right-8 absolute" />
      <div class="rounded-lg bg-primary-300 h-20 w-20 left-1/2 top-1/3 absolute -rotate-6" />
      <div class="bg-white/80 h-2.5 w-40 bottom-1/4 left-8 absolute" />
      <div class="rounded-full bg-secondary-400 opacity-50 h-32 w-32 absolute blur-xl -left-6 -top-6" />
      <div class="rounded-full bg-primary-300 opacity-50 h-32 w-32 bottom-0 absolute blur-xl -right-4" />

      <div class="gap-4 grid relative sm:grid-cols-3">
        <component
          :is="glass ? LiquidGlassDiv : 'div'"
          v-for="card in cards"
          :key="card"
          class="p-4 flex min-h-28 capitalize items-center justify-center"
          :class="!glass && 'rounded-lg bg-surface-900/70'"
        >
          <span class="text-lg text-white font-semibold drop-shadow">{{ card }}</span>
        </component>
      </div>
    </div>

    <label class="text-sm flex gap-2 items-center">
      <Switch v-model="glass" />
      Liquid glass (layer component)
    </label>

    <div class="kit-plate p-6 flex flex-col gap-4">
      <div>
        <h2 class="kit-title mb-1">
          Toasts
        </h2>
        <p class="text-sm text-muted-foreground">
          The layer shows them on every page; call `toast()` from `vue-sonner`.
        </p>
      </div>

      <div class="flex flex-wrap gap-2">
        <Button variant="outline" @click="toast('Event has been created')">
          Default
        </Button>
        <Button variant="outline" @click="toast.success('Event has been created')">
          Success
        </Button>
        <Button variant="outline" @click="toast.info('Be at the area 10 minutes before the event begins')">
          Info
        </Button>
        <Button variant="outline" @click="toast.warning('Event start time cannot be earlier than 8am')">
          Warning
        </Button>
        <Button variant="outline" @click="toast.error('Event has not been created')">
          Error
        </Button>
        <Button variant="outline" @click="promiseToast">
          Promise
        </Button>
        <Button variant="outline" @click="actionToast">
          With action
        </Button>
      </div>
    </div>

    <NuxtLink to="/" class="text-sm text-primary font-semibold underline underline-offset-4 self-start">
      {{ $t('pages.home.title') }}
    </NuxtLink>
  </div>
</template>
