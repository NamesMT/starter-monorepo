import { localeCodes } from '@local/locales/src/index'
import { expect, it } from 'vitest'
import { pickLocale } from '../app/utils/locale'

it('picks the first of the browser\'s languages that we have, in any variant', () => {
  for (const [languages, code] of Object.entries({
    'vi-VN, en-US': 'vi',
    'fr-CA': 'fr',
    'ZH-cn': 'zh-CN',
    'zh-TW': 'zh-CN',
    'zh': 'zh-CN',
    'de-DE, es': 'es',
    'en-GB, fr': 'en',
    'fil, de': undefined,
  }))
    expect(pickLocale(localeCodes, undefined, languages.split(', ')), languages).toBe(code)
})

it('prefers the exact variant', () => {
  expect(pickLocale(['zh-CN', 'zh-TW'], undefined, ['zh-TW'])).toBe('zh-TW')
})

it('lets the saved language win, unless we no longer have it', () => {
  expect(pickLocale(localeCodes, 'en', ['vi'])).toBe('en')
  expect(pickLocale(localeCodes, 'xx', ['vi'])).toBe('vi')
})

it('works as text in a page, where nothing from outside exists', () => {
  // eslint-disable-next-line no-new-func
  const pick = new Function(`return (${pickLocale})`)() as typeof pickLocale
  expect(pick(localeCodes, null, ['fr-CA'])).toBe('fr')
})
