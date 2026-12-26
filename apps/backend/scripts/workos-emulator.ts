import { generateKeyPairSync } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createEmulator } from '@workos/emulate'
import { env } from 'std-env'

/** WorkOS's emulator. The `users` below are who can sign in. */

// Convex remembers the public key for a while, so a new one at each start would lock everybody out.
const keyFile = resolve(import.meta.dirname, '../workos-emulator.local.pem')
if (!existsSync(keyFile)) {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  writeFileSync(keyFile, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 })
}

const emulator = await createEmulator({
  port: Number(new URL(env.WORKOS_API_URL!).port),
  signingKey: {
    privateKey: readFileSync(keyFile, 'utf8'),
  },
  interactiveAuth: true,
  seed: {
    apiKeys: {
      [env.WORKOS_API_KEY!]: { environment: 'test' },
    },
    // Fixed ids, so that what they saved in Convex is still theirs after a restart.
    users: [
      {
        id: 'user_local_ann',
        email: 'ann@example.com',
        first_name: 'Ann',
        last_name: 'Example',
      },
      {
        id: 'user_local_bob',
        email: 'bob@example.com',
        first_name: 'Bob',
        last_name: 'Example',
      },
    ],
    // Convex checks it, as in production.
    jwtTemplate: {
      content: JSON.stringify({ aud: env.WORKOS_CLIENT_ID }),
    },
  },
})
console.log(`WorkOS's emulator runs on ${emulator.url}`)
