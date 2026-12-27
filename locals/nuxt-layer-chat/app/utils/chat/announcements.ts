/** In characters, about half a minute of speech. The rest of a long reply is one heading away. */
const MAX_SPOKEN_LENGTH = 500

/** Markdown as a screen reader should say it: its text without the signs, and without code. `code` is the word for it. */
export function toSpokenText(markdown: string, code: string) {
  // Long enough for the spoken part, whatever is left out.
  const text = markdown.slice(0, 10 * MAX_SPOKEN_LENGTH)
    .replace(/^[ \t]*(?:(?:[-*+]|\d+[.)])[ \t]+)?(`{3,}(?!`)|~{3,}(?!~)).*\n(?:(?![ \t]*\1).*(?:\n|$))*(?:[ \t]*\1.*)?/gm, `${code}.\n`)
    .replace(/!?\[([^[\]\n]*)\]\((?:[^()\n]|\([^()\n]*\))*\)/g, '$1')
    // HTML tags, but not in inline code
    .replace(/(`[^`\n]*`)|<\/?[a-z][a-z0-9-]*(?:\s+[a-z-]+=(?:"[^"]*"|'[^']*'))*\s*\/?>/gi, '$1')
    // Rules and the lines below table heads
    .replace(/^[ |:*_-]{3,}$/gm, '')
    .replace(/^ {0,3}(?:#{1,6}|[>*+\-]) +/gm, '')
    .replace(/\*\*|__|~~|`|\|/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  if (text.length <= MAX_SPOKEN_LENGTH)
    return text
  return `${text.slice(0, MAX_SPOKEN_LENGTH).replace(/\s\S*$/, '')}…`
}
