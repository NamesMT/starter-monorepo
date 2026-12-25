import { defineConfig } from 'tsdown'

export default defineConfig({
  entry: 'src/cli.ts',
  dts: false,
  publint: { strict: true },
})
