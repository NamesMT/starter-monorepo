<script setup lang="ts">
import GridMaker from '@local/common-vue/src/components/GridMaker.vue'

definePageMeta({
  title: 'pages.home.metaTitle',
})

const { locale } = useI18nLocale()
const { getLocales, switchLocale } = useI18n()
const locales = getLocales()
const runtimeConfig = useRuntimeConfig()
const colorMode = useColorMode()
const { $apiClient, $auth, $authReady } = useNuxtApp()

const isAuthReady = ref(false)
$authReady.then(() => { isAuthReady.value = true })

const computedNextLocale = computed(() => {
  const currentLocaleIndex = locales.findIndex(lO => lO.code === locale.value)
  return locales[(currentLocaleIndex + 1) % locales.length]!.code
})

/** "Hi", drawn as blocks. */
const hi = [
  ['* *', '* *', '***', '* *', '* *'],
  ['*', ' ', '*', '*', '*'],
]

// API
const { data: apiResult, error: apiError } = await useLazyAsyncData(
  'apiResult',
  () => hcParse($apiClient.api.dummy.hello.$get()),
  {
    server: false,
    default: () => 'Loading...' as const,
  },
)

// Tanstack Query
const queryClient = useQueryClient()
const { isPending, isError, data, error } = useQuery({
  queryKey: ['hello_test'],
  queryFn: () => hcParse($apiClient.api.dummy.hello.$get()),
})
</script>

<template>
  <div class="pb-6 flex flex-col gap-14 w-full lg:gap-20">
    <section class="pt-4 gap-10 grid items-center lg:pt-10 lg:gap-16 lg:grid-cols-[auto_1fr]">
      <!-- "Hi", built with the shared `@local/common-vue` package -->
      <div class="hi-blocks text-primary flex gap-[--block] [--block:clamp(2.5rem,13vw,5.5rem)] items-end lg:[--block:clamp(3.5rem,6.6vw,5.5rem)]" role="img" :aria-label="$ts('hello')">
        <GridMaker
          v-for="(letter, index) of hi" :key="index"
          :value="letter" size="var(--block)" :gap-x="3" :gap-y="3"
          element-class="hi-block bg-current rounded-[18%] elevate-part"
        />
      </div>

      <div class="flex flex-col gap-6 items-start">
        <h1 class="kit-title text-4xl leading-none sm:text-5xl xl:text-7xl">
          {{ $t('pages.home.hero.title') }}
        </h1>
        <p class="text-lg text-muted-foreground leading-relaxed max-w-xl text-pretty">
          {{ $t('pages.home.hero.description') }}
        </p>
        <Button as="a" size="lg" href="https://github.com/NamesMT/starter-monorepo" target="_blank" rel="noopener">
          {{ $t('pages.home.hero.repoButton') }}
        </Button>
      </div>
    </section>

    <div class="gap-5 grid lg:grid-cols-12">
      <!-- Controls Section -->
      <section class="kit-plate p-6 lg:col-span-5">
        <h2 class="kit-title mb-5">
          {{ $t('pages.home.section.controls.title') }}
        </h2>
        <dl class="flex flex-col gap-3 [&_dt]:text-muted-foreground [&>div]:(flex gap-4 min-h-10 items-center justify-between)">
          <div>
            <dt>{{ $t('pages.home.themeSwitcher.label') }}</dt>
            <dd>
              <ClientOnly>
                <template #fallback>
                  <Button variant="outline">
                    ...
                  </Button>
                </template>
                <Button variant="outline" class="capitalize" @click="colorMode.preference = (colorMode.value !== 'dark') ? 'dark' : 'light'">
                  {{ colorMode.preference }}
                </Button>
              </ClientOnly>
            </dd>
          </div>
          <div>
            <dt>{{ $t('language') }}</dt>
            <dd>
              <Button variant="outline" class="uppercase" @click="switchLocale(computedNextLocale)">
                {{ locale?.substring(0, 2) }}
              </Button>
            </dd>
          </div>
          <div>
            <dt>{{ $t('pages.home.dateDisplay.label') }}</dt>
            <dd class="font-semibold">
              <!-- Client only: a prerendered page would show the day of the build. -->
              <ClientOnly>
                <NuxtTime :datetime="Date.now()" weekday="long" :locale="locale ?? undefined" />
              </ClientOnly>
            </dd>
          </div>
        </dl>
      </section>

      <!-- API and Config Info Section -->
      <section class="kit-plate p-6 min-w-0 lg:col-span-7">
        <h2 class="kit-title mb-5">
          {{ $t('pages.home.section.apiInfo.title') }}
        </h2>
        <dl class="text-sm flex flex-col gap-3 [&_dt]:text-muted-foreground [&_dd]:(font-mono break-all)">
          <div>
            <dt>{{ $t('pages.home.runtimeConfig.frontendUrl') }}</dt>
            <dd>{{ runtimeConfig.public.frontendUrl }}</dd>
          </div>
          <div>
            <dt>{{ $t('pages.home.runtimeConfig.backendUrl') }}</dt>
            <dd>{{ runtimeConfig.public.backendUrl }}</dd>
          </div>
          <div>
            <dt>{{ $t('pages.home.apiResponse.label') }} <span class="font-mono break-all">{{ $apiClient.api.dummy.hello.$url().pathname }}</span></dt>
            <dd class="mt-2">
              <pre class="kit-output">{{ apiError || apiResult || $t('pages.home.apiResponse.empty') }}</pre>
            </dd>
          </div>
        </dl>
      </section>

      <!-- Tanstack Query Section -->
      <section class="kit-plate p-6 flex flex-col gap-4 min-w-0 items-start lg:col-span-7">
        <div>
          <h2 class="kit-title mb-1">
            {{ $t('pages.home.section.tanstackQuery.title') }}
          </h2>
          <p class="text-sm text-muted-foreground">
            {{ $t('pages.home.section.tanstackQuery.description') }}
          </p>
        </div>
        <pre class="kit-output w-full">{{ isPending ? $t('pages.home.tanstackQuery.loading') : isError ? error : data }}</pre>
        <Button variant="secondary" class="mt-auto" @click="queryClient.invalidateQueries({ queryKey: ['hello_test'] })">
          {{ $t('pages.home.tanstackQuery.staleButton') }}
        </Button>
      </section>

      <!-- Auth Section -->
      <section class="kit-plate p-6 flex flex-col gap-4 min-w-0 items-start lg:col-span-5">
        <h2 class="kit-title">
          {{ $t('pages.home.section.auth.title') }}
        </h2>
        <ClientOnly>
          <template #fallback>
            <p class="text-muted-foreground">
              {{ $t('pages.home.auth.status.loading') }}
            </p>
          </template>
          <p v-if="!isAuthReady" class="text-muted-foreground">
            {{ $t('pages.home.auth.status.loading') }}
          </p>
          <p v-else class="text-muted-foreground">
            {{ $t('pages.home.auth.status.label') }}: <span class="text-foreground font-semibold">{{
              $auth.loggedIn ? $t('pages.home.auth.status.loggedIn') : $t('pages.home.auth.status.notLoggedIn') }}</span>
          </p>
          <div v-if="$auth.loggedIn" class="w-full">
            <p class="text-sm text-muted-foreground mb-2">
              {{ $t('pages.home.auth.userInfo.title') }}
            </p>
            <pre class="kit-output">{{ $auth }}</pre>
          </div>
          <Button v-if="$auth.loggedIn" variant="outline" class="mt-auto" @click="navigateTo(getSignOutUrl(), { external: true })">
            {{ $t('pages.home.auth.signOutButton') }}
          </Button>
          <Button v-else-if="isAuthReady" class="mt-auto" :disabled="!$auth.configured" @click="navigateTo(getSignInUrl(), { external: true })">
            {{ $t($auth.configured ? 'pages.home.auth.signInButton' : 'signInNotConfigured') }}
          </Button>
        </ClientOnly>
      </section>

      <!-- Carousel Section -->
      <section class="kit-plate p-6 min-w-0 lg:col-span-12">
        <Carousel :opts="{ align: 'start' }">
          <div class="mb-5 flex gap-4 items-center justify-between">
            <h2 class="kit-title">
              {{ $t('pages.home.section.carousel.title') }}
            </h2>
            <div class="flex shrink-0 gap-2">
              <CarouselPrevious class="translate-y-0 static" />
              <CarouselNext class="translate-y-0 static" />
            </div>
          </div>
          <CarouselContent>
            <CarouselItem v-for="index in 5" :key="index" class="lg:basis-1/3 sm:basis-1/2">
              <div
                class="p-6 rounded-lg flex flex-col gap-3 h-full"
                :class="index % 2 ? 'bg-accent text-accent-foreground' : 'bg-secondary text-secondary-foreground'"
              >
                <h3 class="kit-title text-2xl">
                  {{ $t('pages.home.carousel.cardTitle', { index }) }}
                </h3>
                <p class="text-sm leading-relaxed line-clamp-5">
                  {{ $t('pages.home.carousel.cardContent') }}
                </p>
              </div>
            </CarouselItem>
          </CarouselContent>
        </Carousel>
      </section>
    </div>
  </div>
</template>

<style scoped>
.hi-blocks :deep(.hi-block) {
  transition: transform 0.15s;
}

.hi-blocks :deep(.hi-block:hover) {
  transform: translateY(3px);
}

/* The dot of the "i" */
.hi-blocks > :last-child :deep(.GridMaker__row:first-child .hi-block) {
  border-radius: 50%;
  color: var(--secondary);
}

/* The blocks snap in from the bottom up, the dot last. */
@media (prefers-reduced-motion: no-preference) {
  .hi-blocks :deep(.hi-block) {
    animation: snap-in 0.45s cubic-bezier(0.3, 1.4, 0.5, 1) backwards;
    animation-delay: 0.32s;
  }
  .hi-blocks :deep(.GridMaker__row:nth-child(2) .hi-block) {
    animation-delay: 0.24s;
  }
  .hi-blocks :deep(.GridMaker__row:nth-child(3) .hi-block) {
    animation-delay: 0.16s;
  }
  .hi-blocks :deep(.GridMaker__row:nth-child(4) .hi-block) {
    animation-delay: 0.08s;
  }
  .hi-blocks :deep(.GridMaker__row:nth-child(5) .hi-block) {
    animation-delay: 0s;
  }
  .hi-blocks > :last-child :deep(.GridMaker__row:first-child .hi-block) {
    animation-delay: 0.6s;
  }
}

@keyframes snap-in {
  from {
    opacity: 0;
    transform: translateY(-60%);
  }
}
</style>
