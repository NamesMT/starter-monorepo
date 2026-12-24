import { precompile } from '@ark/aot/unplugin'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  // As in the build, so the tests cover the Types that ship.
  plugins: [
    precompile.vite(),
  ],
})
