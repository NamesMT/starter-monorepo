export default defineAppConfig({
  /**
   * Enable `/api/*` proxy to the backendUrl.
   *
   * `'auto'`: when both have the same hostname. See `frontend` in the root README.
   */
  enableProxy: 'auto' as 'auto' | true | false,
})
