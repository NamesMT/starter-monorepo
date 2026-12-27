export default defineAppConfig({
  /**
   * Enable `/api/*` proxy to the backendUrl.
   *
   * `'auto'`: when both have the same hostname. See "Frontend" in docs/ARCHITECTURE.md.
   */
  enableProxy: 'auto' as 'auto' | true | false,

  /** Send errors that nothing caught to the API, which logs them. See "Frontend" in docs/ARCHITECTURE.md. */
  reportErrors: !import.meta.dev as boolean,
})
