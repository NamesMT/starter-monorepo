import { defineConfig } from 'tsdown'

export default defineConfig({
  entry: 'src/cli.ts',
  dts: false,
  // `sample-rust` is bundled, and loads this file from beside itself.
  copy: '../sample-rust/dist/index_bg.wasm',
  publint: { strict: true },
})
