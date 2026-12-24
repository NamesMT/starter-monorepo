import { resolve } from 'pathe'
import {
  defineConfig,
  presetIcons,
  presetTypography,
  presetWebFonts,
  presetWind4,
  transformerDirectives,
  transformerVariantGroup,
} from 'unocss'
import presetAnimations from 'unocss-preset-animations'
import { presetShadcn } from 'unocss-preset-shadcn'
import { parseColor } from 'unocss/preset-mini'
import { codeIconMap } from './app/components/mdc/config'

// Shared UnoCSS design system. `@unocss/nuxt` only loads the app's own config file, so each app
// re-exports this from its `uno.config.ts`.
const layerDir = import.meta.dirname

const colorPalettePresets = ['primary', 'secondary', 'surface']
const colorsPaletteMap: Record<string, string> = {}
for (const color of colorPalettePresets) {
  // length 12 = 0-950
  Array.from({ length: 12 }, (_, i) => i).forEach((num) => {
    const key = `${color}-${colorIndexer(num)}`
    colorsPaletteMap[key] = `var(--${key})`
  })
}
// Generates color index following the pattern: 0 50 100 200..900 950 1000
function colorIndexer(num: number) {
  let res = 0
  while (num > 0) {
    --num
    res += (res < 100 || res >= 900)
      ? 50
      : 100
  }

  return res
}

/**
 * Generates common color variables like `DEFAULT`, `foreground`
 */
function commonColorVarsGen(varName: string, additionalVars?: Array<string>) {
  return {
    [varName]: `var(--${varName})`,
    [`${varName}-foreground`]: `var(--${varName}-foreground)`,
    ...(additionalVars && additionalVars.reduce((acc, cur) => {
      acc[`${varName}-${cur}`] = `var(--${varName}-${cur})`
      return acc
    }, {} as Record<string, string>)),
  }
}

const nthChildMatcher = /^nth-\[(.+?)\]:/

export default defineConfig({
  outputToCssLayers: true,
  theme: {
    ringWidth: {
      DEFAULT: '3px',
    },
    // Small parts are a little rounded, large plates a lot.
    radius: {
      sm: '7px',
      md: '10px',
      lg: '14px',
      xl: '20px',
    },
    colors: {
      ...colorsPaletteMap,
      'mono': 'var(--mono)',
      'mono-i': 'var(--mono-i)',
      'background': 'var(--background)',
      'foreground': 'var(--foreground)',
      'border': 'var(--border)',
      'input': 'var(--input)',
      'ring': 'var(--ring)',
      'success': 'var(--success)',
      'warning': 'var(--warning)',
      ...colorPalettePresets.reduce((acc, cur) => {
        Object.assign(acc, commonColorVarsGen(cur))
        return acc
      }, {} as Record<string, Record<string, string>>),
      ...commonColorVarsGen('destructive'),
      ...commonColorVarsGen('muted'),
      ...commonColorVarsGen('accent'),
      ...commonColorVarsGen('popover'),
      ...commonColorVarsGen('card'),

      ...commonColorVarsGen('sidebar', [
        'primary',
        'primary-foreground',
        'accent',
        'accent-foreground',
        'border',
        'ring',
      ]),
    },
  },
  extendTheme: (theme) => {
    return {
      ...theme,
      breakpoints: {
        ...theme.breakpoints,
        xs: '380px',
        fhd: '1920px',
        qhd: '2560px',
      },
    }
  },
  safelist: [
    ...Object.values(codeIconMap).map(i => `i-${i}`),
  ],
  shortcuts: [
    ['bg-mainGradient', 'bg-gradient-to-b from-primary via-primary to-secondary'],
    // The one focus outline of the kit. Don't add `outline-none` next to it: that would win.
    ['kit-focus', 'focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:outline-offset-2'],
    ['kit-plate', 'border bg-card text-card-foreground rounded-xl elevate-plate'],
    ['kit-output', 'p-3.5 rounded-md bg-surface-900 text-surface-100 text-xs leading-relaxed overflow-x-auto dark:bg-surface-950'],
    ['kit-title', 'font-display font-black text-xl leading-tight tracking-tight text-balance'],
    ['text-mainGradient', 'bg-mainGradient bg-clip-text text-transparent transition-color duration-200'],
  ],
  rules: [
    // Edges that make parts look moulded, values in `shadcn.css`:
    // `part` for what can be pressed, `plate` for panels, `float` for what lies above the page.
    [
      /^elevate-(part|pressed|plate|float)$/,
      ([, v]) => ({ 'box-shadow': `var(--elevate-${v})` }),
    ],
    // Declaring css variable with theme color support: $mainColor=primary-500
    // Tip: you can use [--someVariable:var(--primary)] as native supported syntax for other variables
    [
      /^\$([\w-]+)=(.+)$/,
      ([, name, value], { theme }) => ({
        [`--${name}`]: parseColor(value!, theme)?.color || value,
      }),
    ],
    // bg dimming
    [
      /^bg-dim-(\d+)$/,
      ([, v]) => ({
        'background-image': `linear-gradient(rgba(0, 0, 0, ${+v! / 100}), rgba(0, 0, 0, ${+v! / 100}))`,
      }),
    ],
    // bg lighten
    [
      /^bg-lighten-(\d+)$/,
      ([, v]) => ({
        'background-image': `linear-gradient(rgba(255, 255, 255, ${+v! / 100}), rgba(255, 255, 255, ${+v! / 100}))`,
      }),
    ],
  ],
  variants: [
    {
      // nth-[]:class
      name: ':nth-child()',
      match: (matcher) => {
        const match = matcher.match(nthChildMatcher)
        if (!match)
          return matcher
        return {
          // slice `hover:` prefix and passed to the next variants and rules
          matcher: matcher.substring(match[0].length),
          selector: s => `${s}:nth-child(${match[1]})`,
        }
      },
      multiPass: true,
    },
  ],
  presets: [
    presetWind4({
      preflights: {
        reset: false, // We import the preflight reset ourself in main.scss
      },
    }),
    presetIcons({
      scale: 1.2,
      collections: {
        hugeicons: async () => (await import('@iconify-json/hugeicons')).icons,
      },
    }),
    presetTypography(),
    presetWebFonts({
      fonts: {
        // `sans` and `display` cover every language of `@local/locales` except Chinese, `mono` also lacks
        // Cyrillic. Those fall back to the system's font.
        sans: {
          name: 'Finlandica Text',
          weights: ['400..700'],
        },
        display: {
          name: 'SN Pro',
          weights: ['200..900'],
        },
        mono: {
          name: 'Chivo Mono',
          weights: ['100..900'],
          italic: true,
        },
      },
      timeouts: {
        warning: 3000,
        failure: 10000,
      },
    }),
    presetAnimations(),
    presetShadcn({ color: false, radius: false }, { globals: false }),
  ],
  transformers: [
    transformerDirectives(),
    transformerVariantGroup({
      separators: [':'],
    }),
  ],
  content: {
    pipeline: {
      include: [
        // Default
        /\.(vue|svelte|[jt]sx|mdx?|astro|elm|php|phtml|html)($|\?)/,
        // Layer's shadcn js/ts files. Absolute glob: UnoCSS resolves relative globs
        // against the consuming app, not against this layer.
        `${resolve(layerDir, 'app/lib/shadcn')}/**/*.{js,ts}`,
      ],
    },
  },
})
