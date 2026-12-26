import { describe, expect, it } from 'vitest'
import { markFormulas, readFormula, unmarkFormulas } from '../app/utils/chat/formulas'

/** The marked text with `[tex]` for a formula in a line and `[[tex]]` for one on its own. */
function marked(markdown: string) {
  return markFormulas(markdown).replace(/<span data-formula="[^"]*"><\/span>/g, (mark) => {
    const { tex, display } = readFormula(unmarkFormulas(mark))
    return display
      ? `[[${tex}]]`
      : `[${tex}]`
  })
}

it.each([
  ['Let $x_1$ and $y$.', 'Let [x_1] and [y].'],
  ['函数$f(x)$的值', '函数[f(x)]的值'],
  ['Let \\(x_1\\), or \\(f(\\text{a})\\).', 'Let [x_1], or [f(\\text{a})].'],
  ['So\n$$\nE = mc^2\n$$\nholds', 'So\n[[E = mc^2]]\nholds'],
  ['$$\\begin{aligned}\na &= b \\\\\n- c\n\\end{aligned}$$', '[[\\begin{aligned}\na &= b \\\\\n- c\n\\end{aligned}]]'],
  ['\\[\na \\\\[4pt] b\n\\]', '[[a \\\\[4pt] b]]'],
  ['$$\\text{for $x$}$$', '[[\\text{for $x$}]]'],
  ['> \\[\n> a\n> \\]', '> [[a]]'],
  ['$$\na\n> b\n$$', '[[a\n> b]]'],
  ['| $|x|$ | $5 |', '| [|x|] | $5 |'],
  ['the $n$th term, all $k$s', 'the [n]th term, all [k]s'],
  ['Cost ($): $x$', 'Cost ($): [x]'],
  ['[$x$](/a)', '[[x]](/a)'],
])('finds the formulas in %j', (markdown, expected) => {
  expect(marked(markdown)).toBe(expected)
})

describe('leaves alone', () => {
  it.each([
    ['prices', 'From $5 to $10, or ($5) vs ($6), US$5/A$6 and $1,000-$2,000'],
    ['variables', 'echo $HOME and $PATH, $HOME/bin:$PATH'],
    // eslint-disable-next-line no-template-curly-in-string
    ['variables in brackets', 'cp "${SRC}/${NAME}" "$(a)-$(b)" "$1" "$@"'],
    ['currency columns', '| Item | Price ($) | Cost ($) |'],
    ['code between dollars', 'Use $$ for the PID:\n```sh\necho $$\n```\nor `$$`'],
    ['the address of a link', '[a](/p/$x$ "cost $x$") www.a.test/$x$'],
    ['escaped dollars', '\\$x\\$'],
    ['an escaped backslash before a bracket', '\\\\(x\\\\)'],
    ['inline code', '`$x$` and ``a ` $y$ \\(z\\)``'],
    ['fenced code', '```sh\n$x$\n```'],
    ['fenced code in a list', '- ```sh\n  $x$\n  ```'],
    ['fenced code in tildes with a fence inside', '~~~md\n```\n$x$\n```\n~~~'],
    ['a longer fence around a shorter one', '````md\n```\n$x$\n```\n````'],
    ['fenced code that is still being written', '```sh\necho $x$'],
    ['the attributes of a tag', '<img alt="$x$">'],
    ['addresses', 'https://a.test/?a=$x$ <https://a.test/$y$>'],
    ['a formula that is still being written', 'So\n$$\nE = mc'],
    ['an escaped link', '\\[a\\](https://a.test)'],
    ['nothing between dollars', '$$ $$ $$$$'],
    ['dollars in different paragraphs', '$$ a\n\nb $$'],
  ])('%s', (_, markdown) => {
    expect(markFormulas(markdown)).toBe(markdown)
  })
})

it('finds formulas after code', () => {
  expect(marked('```sh\n$x$\n```\n$y$ `$z$` $w$')).toBe('```sh\n$x$\n```\n[y] `$z$` [w]')
  expect(marked('an unpaired ` tick\n\n$y$ ` $z$')).toBe('an unpaired ` tick\n\n[y] ` [z]')
})

it('leaves nothing of a formula for the markdown parser, and gives it back', () => {
  const source = '$a_b*"<c>"$'
  const mark = markFormulas(source)
  expect(mark).toBe('<span data-formula="&#36;a&#95;b&#42;&#34;&#60;c&#62;&#34;&#36;"></span>')
  expect(unmarkFormulas(mark)).toBe(source)
  expect(unmarkFormulas('<span data-formula="&#9999999;"></span>')).toBe('&#9999999;')
})

it.each([
  '$'.repeat(50_000),
  '$$ a '.repeat(20_000),
  '\\['.repeat(50_000),
  '\\( a '.repeat(20_000),
  '$a '.repeat(30_000),
  '`` a ` '.repeat(15_000),
  '- '.repeat(50_000),
  '> '.repeat(50_000),
  '<a'.repeat(50_000),
  '```\n'.repeat(20_000),
])('takes no longer for a message made to slow it down (%#)', (markdown) => {
  const start = performance.now()
  markFormulas(`$x$${markdown}`)
  expect(performance.now() - start).toBeLessThan(1000)
})
