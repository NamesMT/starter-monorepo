import { scanConvert } from 'spreadsheet-i18n'

// Merge each directory into its own set of locale files.
await scanConvert(
  {
    outDir: 'dist',
    include: '**/*.csv',
    preserveStructure: true,
  },
  'src/sheets',
)

// Fold the shared (global) and chat buckets into the frontend bucket: the frontend has a single
// `translationDir`, and with `preserveStructure: false` all sheets land on
// `dist/frontend/<locale>.json` (unioned by the default `mergeOutput`). Pages stay page-scoped.
await scanConvert(
  {
    outDir: 'dist/frontend',
    include: ['*.csv', 'frontend/*.csv', 'chat/*.csv'],
    preserveStructure: false,
  },
  'src/sheets',
)
