import { afterEach, describe, expect, it, vi } from 'vitest'
import { startApp } from './signedIn.helper'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

const cookieOf = (res: Response) => res.headers.getSetCookie().map(cookie => cookie.split(';')[0]).join('; ')

/** Signs in as a browser does, and returns what the page is then told. */
async function signIn(claims?: Record<string, unknown>) {
  const { app } = await startApp({}, undefined, claims)

  const login = await app.request('/api/auth/login?path=/test')
  const state = new URL(login.headers.get('location')!).searchParams.get('state')
  const callback = await app.request(`/api/auth/callback?code=user_1&state=${state}`, {
    headers: {
      cookie: cookieOf(login),
    },
  })
  expect(callback.headers.get('location')).toBe('https://127.0.0.1:3300/test')

  const authState = await app.request('/api/auth/authState', {
    headers: {
      cookie: cookieOf(callback),
    },
  })
  return await authState.json()
}

describe('a whole sign-in', () => {
  // Which one WorkOS uses is a setting of the environment.
  it.each([
    ['the client', 'https://api.workos.com/user_management/client_test'],
    ['another application of the environment', 'https://api.workos.com/user_management/client_environment'],
    ['only WorkOS', 'https://api.workos.com'],
    ['a custom domain', 'https://auth.example.com'],
  ])('works when the token issuer names %s', async (_name, iss) => {
    expect(await signIn({ iss, client_id: 'client_test' })).toMatchObject({
      userAuth: { id: 'user_1' },
      tokens: {
        accessToken: expect.any(String),
      },
    })
  })

  it('works with a token that names no client', async () => {
    expect(await signIn({ iss: 'https://api.workos.com' })).toMatchObject({
      userAuth: { id: 'user_1' },
    })
  })

  it('is refused with a token for another client', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})

    expect(await signIn({ iss: 'https://api.workos.com', client_id: 'client_other' })).toMatchObject({ userAuth: null })
  })
})
