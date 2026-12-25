/** Passes `/api/*` on to the backend. */
export default defineEventHandler(async (event) => {
  const { backendUrl, frontendUrl } = useRuntimeConfig(event).public

  try {
    return await proxyRequest(event, new URL(event.path, backendUrl).href, {
      streamRequest: true,
      sendStream: true,
      headers: { origin: frontendUrl },
      fetchOptions: { redirect: 'manual' },
      // They describe the connection to the backend. The one to the browser is HTTP/2, which Node 24 resets
      // when it gets them.
      onResponse: () => ['connection', 'keep-alive', 'transfer-encoding'].forEach(name => removeResponseHeader(event, name)),
    })
  }
  catch (error) {
    console.error('Error when trying to proxy request, is the backend server available?')
    throw error
  }
})
