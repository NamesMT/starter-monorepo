declare module '#app' {
  interface PageMeta {
    /** The key of a text for search engines and link previews. Without it, a page has the site's. */
    description?: string
  }
}

/** For layouts: sets the page's title and description from the keys in its `definePageMeta`. */
export function usePageHead() {
  const route = useRoute()
  const { ts } = useI18n()

  const text = (key: unknown) => key
    ? ts(key as string)
    : undefined

  useHead({
    htmlAttrs: { class: 'font-sans' },
    title: () => text(route.meta.title),
    // Not `useSeoMeta`: there, a page without a description removes the site's.
    meta: () => {
      const content = text(route.meta.description)
      return content
        ? [
            { name: 'description', content },
            { property: 'og:description', content },
          ]
        : []
    },
  })
}
