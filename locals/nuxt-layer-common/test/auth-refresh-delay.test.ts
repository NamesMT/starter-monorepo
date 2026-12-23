import { Buffer } from 'node:buffer'
import { describe, expect, it } from 'vitest'
import { authRefreshDelay } from '../app/utils/auth'

const NOW = 1_800_000_000_000
const MINUTE = 60_000

function token(ageMs: number, lifetimeMs: number) {
  const iat = (NOW - ageMs) / 1000
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url')
  return `${encode({ alg: 'RS256', typ: 'JWT' })}.${encode({ iat, exp: iat + lifetimeMs / 1000 })}.sig`
}

describe('authRefreshDelay', () => {
  it('asks again before a 5-minute token expires', () => {
    expect(authRefreshDelay(token(0, 5 * MINUTE), NOW)).toBe(200_000)
  })

  it('keeps the 15-minute rhythm for long tokens and signed-out visitors', () => {
    expect(authRefreshDelay(token(0, 60 * MINUTE), NOW)).toBe(15 * MINUTE)
    expect(authRefreshDelay(null, NOW)).toBe(15 * MINUTE)
  })

  it('backs off when the backend returned a token it could not refresh', () => {
    expect(authRefreshDelay(token(5 * MINUTE, 5 * MINUTE), NOW)).toBe(30_000)
  })
})
