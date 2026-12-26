import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { scanConvert } from 'spreadsheet-i18n'
import { expect, it } from 'vitest'
import { defaultLocaleCode, localeCodes } from '../src/index'

function placeholdersOf(text: string) {
  return [
    ...new Set(text.match(/\{[^{}]*\}/g)),
  ].sort()
}

it('translations have the placeholders of the English text', async () => {
  const outDir = await mkdtemp(path.join(tmpdir(), 'locales-'))
  try {
    await scanConvert({ outDir, preserveStructure: true, failOnError: true }, path.resolve(import.meta.dirname, '../src/sheets'))
    const read = async (file: string): Promise<Record<string, string>> => JSON.parse(await readFile(path.join(outDir, file), 'utf8'))

    const files = await readdir(outDir, { recursive: true })
    const englishFiles = files.filter(file => path.basename(file) === `${defaultLocaleCode}.json`)
    expect(englishFiles).not.toEqual([])

    const wrong: string[] = []
    for (const file of englishFiles) {
      const english = await read(file)
      for (const code of localeCodes) {
        const translated = path.join(path.dirname(file), `${code}.json`)
        // A language without any text in a sheet has no file.
        if (!files.includes(translated))
          continue
        for (const [key, text] of Object.entries(await read(translated))) {
          // An empty cell shows English.
          if (text && String(placeholdersOf(text)) !== String(placeholdersOf(english[key] ?? '')))
            wrong.push(`${path.dirname(file)} ${key} (${code}): ${text}`)
        }
      }
    }
    expect(wrong).toEqual([])
  }
  finally {
    await rm(outDir, { recursive: true })
  }
})
