// The site in English: every text it shows through t('…') has its English. Server code translates with
// every dictionary (@ang/i18n); browser components only with the site's (@ang/i18n/web, dict/web.ts).

import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { EN } from '@ang/i18n'
import { describe, expect, it } from 'vitest'
import { WEB } from '../../../packages/i18n/src/dict/web'

const src = join(import.meta.dirname, '..', 'src')
const files = readdirSync(src, { recursive: true, encoding: 'utf8' })
  .filter((f) => /\.tsx?$/.test(f))
  .map((f) => ({ name: f.replace(/\\/g, '/'), text: readFileSync(join(src, f), 'utf8') }))

/** The literal texts given to t() in a file (its first argument, single or double quoted). */
const keysOf = (text: string) =>
  [...text.matchAll(/\bt\(\s*(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")/g)]
    .map((m) => (m[1] ?? m[2] ?? '').replace(/\\(.)/g, '$1'))
    // only texts with words (not '·', ids or numbers)
    .filter((k) => /[a-zà-ú]/i.test(k))

describe("the site's English", () => {
  it('has every t() text of the site', () => {
    const missing: string[] = []
    let total = 0
    for (const f of files) {
      // a browser component sees the site's dictionary only
      const dict = /from '@ang\/i18n\/web'/.test(f.text) ? WEB : EN
      for (const k of keysOf(f.text)) {
        total++
        if (!Object.hasOwn(dict, k)) missing.push(`${f.name}: ${k}`)
      }
    }
    expect(total).toBeGreaterThan(200)
    expect([...new Set(missing)]).toEqual([])
  })

  it('keeps every {placeholder} of the Portuguese', () => {
    const names = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()
    expect(Object.entries(WEB).filter(([pt, en]) => names(pt).join() !== names(en).join())).toEqual([])
  })
})
