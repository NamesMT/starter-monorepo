import { reactive } from 'vue'

/**
 * Addresses of other sites' images that the user chose to load. Not in the component, as a message
 * is rendered anew when its reply ends or gains an element.
 */
export const loadedImages = reactive(new Set<string>())
