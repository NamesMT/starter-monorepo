import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { scanConvert } from 'spreadsheet-i18n'
import { expect, it } from 'vitest'
import { defaultLocaleCode, localeCodes } from '../src/index'

const sheetsDir = path.resolve(import.meta.dirname, '../src/sheets')

function placeholdersOf(text: string) {
  return [
    ...new Set(text.match(/\{[^{}]*\}/g)),
  ].sort()
}

it('translations have the placeholders of the English text', async () => {
  const outDir = await mkdtemp(path.join(tmpdir(), 'locales-'))
  try {
    await scanConvert({
      outDir,
      include: '**/*.csv',
      preserveStructure: true,
      failOnError: true,
    }, sheetsDir)
    const read = async (file: string): Promise<Record<string, string>> => JSON.parse(await readFile(path.join(outDir, file), 'utf8'))

    const files = await readdir(outDir, { recursive: true })
    const sheets = new Set((await readdir(sheetsDir, { recursive: true })).filter(file => file.endsWith('.csv')).map(file => path.dirname(file)))
    expect(sheets.size).toBeGreaterThan(0)

    const wrong: string[] = []
    for (const sheet of sheets) {
      // Each directory produces one merged catalog per language.
      const english = await read(path.join(sheet, `${defaultLocaleCode}.json`))
      for (const code of localeCodes) {
        const translated = path.join(sheet, `${code}.json`)
        // A language without any text in a sheet has no file.
        if (!files.includes(translated))
          continue
        for (const [key, text] of Object.entries(await read(translated))) {
          // An empty cell shows English.
          if (text && String(placeholdersOf(text)) !== String(placeholdersOf(english[key] ?? '')))
            wrong.push(`${sheet} ${key} (${code}): ${text}`)
        }
      }
    }
    expect(wrong).toEqual([])
  }
  finally {
    await rm(outDir, { recursive: true })
  }
})
