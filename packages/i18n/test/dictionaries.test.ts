import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { EN, t } from '../src'
import { CLIENT } from '../src/dict/client'
import { GAME } from '../src/dict/game'
import { REPORT } from '../src/dict/report'
import { WEB } from '../src/dict/web'

describe('the dictionaries', () => {
  // the site, the report and its page share one merged dictionary (EN): a text with two translations
  // silently loses one. The analysis' own (localize) may differ: "Cura" is a role there, Healer.
  it('give each text one translation', () => {
    const seen = new Map<string, string>()
    const conflicts: string[] = []
    for (const dict of [CLIENT, REPORT, WEB])
      for (const [pt, en] of Object.entries(dict)) {
        const before = seen.get(pt)
        if (before != null && before !== en) conflicts.push(`${pt}: ${before} / ${en}`)
        seen.set(pt, en)
      }
    expect(conflicts).toEqual([])
  })

  it("never answer with the object's own properties", () => {
    expect(t('en', 'constructor')).toBe('constructor')
    expect(t('en', 'toString')).toBe('toString')
    expect(Object.keys(EN).length).toBeGreaterThan(100)
  })

  // the game's names change with its data: the English report named 1,338 spells and items in Portuguese
  // after the names were updated without this dictionary (2026-12-10 → 2026-12-19)
  it('name every spell and item of the game data in English', () => {
    const names = join(import.meta.dirname, '..', '..', 'game-data', 'names')
    const read = (file: string): Record<string, string> => JSON.parse(readFileSync(join(names, file), 'utf8'))
    const missing: string[] = []
    for (const kind of ['items', 'spells']) {
      const en = read(`${kind}.en-US.json`)
      for (const [key, name] of Object.entries(read(`${kind}.pt-BR.json`)))
        if (en[key] && en[key] !== name && !(name in GAME)) missing.push(name)
    }
    // run `npx tsx packages/i18n/scripts/game-names.ts` after new game names
    expect(missing.slice(0, 5)).toEqual([])
  })
})
