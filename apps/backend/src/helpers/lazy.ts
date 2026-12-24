/** Creates a value on first use and keeps it. Only for clients that hold no request state. */
export function lazy<T>(create: () => T): () => T {
  let value: { current: T } | undefined
  return () => (value ??= {
    current: create(),
  }).current
}
