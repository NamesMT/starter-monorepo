import { defaultLocaleCode, localeCodes, locales } from '@local/locales/src/index'

/** Shows pages in the visitor's language. A plugin, because the error page does not use `app.vue`. */
export default defineNuxtPlugin({
  name: 'local-locale',
  enforce: 'pre',
  setup(nuxtApp) {
    const { locale, localeCookie } = useI18nLocale()

    // Nuxt SEO sets the first language with a low priority and never updates it. Of merged attributes,
    // the lowest priority wins.
    useHead({
      htmlAttrs: {
        lang: () => locales.find(({ code }) => code === locale.value)?.languageISO,
      },
    }, { tagPriority: 1000 })

    // Pages are prerendered in the default language. Visitors with another one would see it for a moment,
    // so for them the page stays hidden until the switch below, at most 3 seconds. Only by its opacity:
    // `visibility` would keep a field from taking the focus.
    if (import.meta.server) {
      useHead({
        script: [
          {
            tagPriority: 'critical',
            innerHTML: () => `{const wanted=(${pickLocale})(${JSON.stringify(localeCodes)},/(?:^|; )user-locale=([^;]*)/.exec(document.cookie)?.[1],navigator.languages);if(wanted&&wanted!=='${locale.value}'){const c=document.documentElement.classList;c.add('locale-pending');setTimeout(()=>c.remove('locale-pending'),3000)}}`,
          },
        ],
        style: ['.locale-pending #__nuxt{opacity:0}'],
      })
      return
    }

    const saved = localeCookie.value
    const wanted = pickLocale(localeCodes, saved, navigator.languages) ?? defaultLocaleCode

    // Nothing to hydrate. Set before the i18n plugin starts, which else saves the default language.
    if (!nuxtApp.payload.serverRendered) {
      locale.value = wanted
      return
    }

    async function switchToWanted() {
      const initial = locale.value
      if (wanted !== initial) {
        // A navigation cancels the switch, such as Nuxt's own one to an address with a query or a hash.
        // Any other language means that the visitor chose one while this was loading.
        for (let tries = 0; tries < 3 && locale.value === initial; tries++)
          await nuxtApp.$switchLocale(wanted).catch(console.error)
      }

      // It also saved the language, but only a visitor's own choice should be: the browser's may change.
      if (saved !== wanted && locale.value === wanted && localeCookie.value === wanted)
        localeCookie.value = null

      document.documentElement.classList.remove('locale-pending')
    }

    // Not earlier: parts of the page may still be hydrating, and must find the same texts.
    nuxtApp.hooks.hookOnce('app:beforeMount', () => {
      nuxtApp.hooks.hookOnce('app:suspense:resolve', () => void switchToWanted())
    })
  },
})
