import type { Page } from '@playwright/test'
import { AxeBuilder } from '@axe-core/playwright'
import { expect } from '@playwright/test'

/**
 * Checks the page as it is now against WCAG 2.2 AA, as far as a program can. It cannot tell whether the texts
 * of labels make sense, or whether everything works by keyboard.
 *
 * `within`: an open menu or dialog, which hides the rest of the page from screen readers and keeps the focus.
 */
export async function expectAccessible(page: Page, within = 'body') {
  // Colors that still change would be measured half-way.
  await page.waitForFunction(() => document.getAnimations().every(animation =>
    animation.playState !== 'running' || animation.effect?.getComputedTiming().iterations === Infinity))

  const { violations } = await new AxeBuilder({ page })
    .include(within)
    // Only there in development
    .exclude('nuxt-devtools-frame, devframes-onboard')
    .withTags([
      'wcag2a',
      'wcag2aa',
      'wcag21a',
      'wcag21aa',
      'wcag22aa',
    ])
    .analyze()
  expect(violations.map(({ id, help, nodes }) => ({
    id,
    help,
    elements: nodes.map(({ target, failureSummary }) => `${target.join(' ')}: ${failureSummary}`),
  }))).toEqual([])
}
