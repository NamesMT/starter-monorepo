import { defineConfig } from 'tsdown'

export default defineConfig({
  entry: ['src/cli.ts'],
  dts: false,
  fixedExtension: true,
  deps: {
    alwaysBundle: ['@namesmt/starter-greeting'],
  },
})
