export * from 'vue'

export function useRuntimeConfig() {
  return {
    app: { baseURL: '/' },
  }
}
