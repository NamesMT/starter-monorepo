import { defineConfig } from 'tsdown'

export default defineConfig({
  entry: 'src/cli.ts',
  dts: false,
  deps: {
    alwaysBundle: ['@namesmt/starter-greeting'],
  },
  publint: { strict: true },
})
