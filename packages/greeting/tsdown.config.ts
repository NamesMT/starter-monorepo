import { defineConfig } from 'tsdown'

export default defineConfig({
  entry: 'src/index.ts',
  // `.js` and `.d.ts`, as `exports` in package.json names them
  fixedExtension: false,
  publint: { strict: true },
})
