import type { Component } from 'vue'
import { createApp, nextTick } from 'vue'

/** Shows a component, with texts as their keys. */
export async function mount(component: Component, props: object = {}, components: Record<string, Component> = {}) {
  const root = document.body.appendChild(document.createElement('div'))
  const app = createApp(component, { ...props })
  app.config.globalProperties.$t = ((key: string) => key) as any
  for (const [name, value] of Object.entries(components))
    app.component(name, value)
  app.mount(root)
  await nextTick()
  return root
}
