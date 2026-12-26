/** The element that a formula is shown with, `ChatMessageFormula`. */
export const FORMULA_TAG = 'chat-formula'

const NO_BLANK_LINE = String.raw`(?!\n[ \t>]*\n)`

const FENCE_END = String.raw`[ \t>]*\k<fence>[~\x60]*[ \t]*(?:\n|$)`

/** What a formula cannot start in. It comes first, as whatever is found first wins. */
const skipped = [
  // Fenced code, also in lists and quotes. Without its end, which may still be on its way, it goes to the last line.
  String.raw`(?<=^|\n)(?:[ \t>]|[-*+][ \t]|\d+[.)][ \t])*(?<fence>~{3,}(?!~)|\x60{3,}(?![^\n]*\x60))[^\n]*(?:\n(?!${FENCE_END})[^\n]*)*(?:\n[ \t>]*\k<fence>[~\x60]*)?`,
  // Inline code
  String.raw`(?<!\x60)(?<ticks>\x60+)(?!\x60)(?:${NO_BLANK_LINE}.)+?(?<!\x60)\k<ticks>(?!\x60)`,
  // HTML tags and addresses
  String.raw`<[a-z/!][^<>]*>`,
  String.raw`\b(?:https?:\/\/|www\.)[^\s<>)]+`,
  String.raw`\]\([^()\n]*\)`,
  // The unit in "Price ($)"
  String.raw`\(\$\)`,
]

/** A backslash and what follows it are always one piece. No code inside: that is prose about `$$`. */
const formulas = [
  String.raw`\$\$(?!\$)(?:${NO_BLANK_LINE}(?:\\.|[^\\$\x60]|\$(?!\$)))+\$\$(?!\$)`,
  String.raw`\\\[(?:${NO_BLANK_LINE}(?:\\(?![[\]]).|[^\\\x60]))+\\\](?!\()`,
  String.raw`\\\((?:${NO_BLANK_LINE}(?:\\(?![()]).|[^\\\x60]))+\\\)`,
  // Not the prices in "$5 or $6" or the variables in "${A}/${B}": no space inside the dollars, and around them no
  // letter, digit or bracket. "$n$th" is fine.
  String.raw`(?<![\w$])\$(?![\s$)}])(?:\\[^\n]|[^\\$\n\x60])+(?<!\s)\$(?:(?![\w({@$])|(?=(?:st|nd|rd|th|s)\b))`,
]

const pattern = new RegExp([
  ...skipped,
  `(?<formula>${formulas.join('|')})`,
  // Any other escaped character, such as `\$`
  String.raw`\\.`,
].join('|'), 'gis')

/**
 * Wraps the formulas in a message: `$x$` and `\(x\)` in a line, `$$x$$` and `\[x\]` on lines of their own.
 *
 * Before the markdown is parsed, which would take `\(` for an escaped parenthesis and `_` for emphasis. A `span`, as
 * the parser drops the text after an element it does not know.
 */
export function markFormulas(markdown: string) {
  if (!/\$|\\[([]/.test(markdown))
    return markdown

  return markdown.replace(pattern, (match, ...args) => {
    const { formula } = args.at(-1) as { formula?: string }
    if (!formula || !readFormula(formula).tex)
      return match

    const source = formula.includes('\n') && isQuoted(markdown, args.at(-3) as number)
      ? formula.replace(/\n[ \t]*(?:>[ \t]?)+/g, '\n')
      : formula
    // All but letters, digits and spaces, so that nothing is left for the parser.
    return `<span data-formula="${source.replace(/[^a-z\d ]/giu, character => `&#${character.codePointAt(0)};`)}"></span>`
  })
}

function isQuoted(markdown: string, index: number) {
  const lineStart = markdown.lastIndexOf('\n', index) + 1
  return /^[ \t]*>/.test(markdown.slice(lineStart, lineStart + 20))
}

/** Text that the parser took as it is, such as indented code, with its formulas as they were written. */
export function unmarkFormulas(text: string) {
  return text.replace(/<span data-formula="([^"<>]*)"><\/span>/g, (_, source: string) =>
    source.replace(/&#(\d{1,7});/g, (reference, code) => Number(code) <= 0x10FFFF
      ? String.fromCodePoint(Number(code))
      : reference))
}

export function readFormula(source: string) {
  const isShort = /^\$(?!\$)/.test(source)
  return {
    tex: (isShort
      ? source.slice(1, -1)
      : source.slice(2, -2)).trim(),
    /** On lines of its own. */
    display: /^(?:\$\$|\\\[)/.test(source),
  }
}
