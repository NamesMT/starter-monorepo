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
  const description = () => text(route.meta.description)

  useHead({
    htmlAttrs: { class: 'font-sans' },
    title: () => text(route.meta.title),
  })
  useSeoMeta({
    description,
    ogDescription: description,
  })
}
