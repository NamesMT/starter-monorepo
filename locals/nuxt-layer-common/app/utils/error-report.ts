/** In characters, as the API accepts them. */
const MAX_LENGTH = 4000

/** Of the network, or of files that a new version replaced, for which the page reloads. */
const expectedMessages = /failed to fetch|load failed|networkerror|importing a module script failed|error loading dynamically imported module|unable to preload css|resizeobserver loop/i

/** What to report of an error: its message and stack. `undefined` for those that say nothing about the site. */
export function describeUncaughtError(error: unknown): string | undefined {
  // Also `Script error.`, all that a browser tells about scripts of other sites.
  if (!(error instanceof Error) || error.name === 'AbortError' || expectedMessages.test(error.message))
    return undefined

  // Made by `createError` for the visitor: a page that does not exist, or an API that cannot answer now.
  const { status, statusCode = status } = error as { status?: number, statusCode?: number }
  if (statusCode && (statusCode < 500 || statusCode === 503))
    return undefined

  const { name, message, stack = '' } = error
  if (/\b[a-z-]+-extension:\/\//.test(stack))
    return undefined

  // Chrome's stack begins with both, those of Firefox and Safari have neither.
  const title = `${name}: ${message}`
  return (stack.includes(message)
    ? stack
    : `${title}\n${stack}`).trim().slice(0, MAX_LENGTH)
}
