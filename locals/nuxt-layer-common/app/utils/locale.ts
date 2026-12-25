/**
 * The language for a visitor: the saved one, else the first of the browser's languages that we have,
 * in any variant. `undefined` if there is none.
 *
 * Pages also contain it as text, see `plugins/locale.ts`, so it can't use anything from outside.
 */
export function pickLocale(codes: string[], saved: string | null | undefined, languages: readonly string[]) {
  if (saved && codes.includes(saved))
    return saved

  const base = (tag: string) => tag.split('-')[0]
  for (const language of languages.map(tag => tag.toLowerCase())) {
    const code = codes.find(code => code.toLowerCase() === language)
      ?? codes.find(code => base(code) === base(language))
    if (code)
      return code
  }
}
