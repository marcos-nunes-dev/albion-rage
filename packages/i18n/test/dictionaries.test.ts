import { describe, expect, it } from 'vitest'
import { EN, t } from '../src'
import { CLIENT } from '../src/dict/client'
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
})
