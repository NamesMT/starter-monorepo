/**
 * When a token is due for refresh, in epoch milliseconds: 20 minutes before it expires, or at two
 * thirds of its life when that is shorter. A fixed lead longer than the token's whole life would
 * make it due on every request.
 *
 * Shared so the client polls when the server is actually willing to refresh.
 */
export function tokenRefreshAt({ iat, exp }: { iat?: number, exp: number }): number {
  const lifetime = iat === undefined
    ? 0
    : exp - iat
  const lead = lifetime > 0
    ? Math.min(20 * 60, lifetime / 3)
    : 60

  return (exp - lead) * 1000
}
