import type { AddressInfo } from 'node:net'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { expect, it, vi } from 'vitest'

it('fails to start when its port is in use', async () => {
  const other = createServer().listen(0)
  await once(other, 'listening')
  vi.stubEnv('PORT', String((other.address() as AddressInfo).port))

  await expect(import('../src/node')).rejects.toThrow('EADDRINUSE')

  vi.unstubAllEnvs()
  other.close()
})
