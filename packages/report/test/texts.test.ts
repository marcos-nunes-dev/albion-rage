import { EN } from '@ang/i18n'
import { describe, expect, it } from 'vitest'
import { CLIENT_JS } from '../src/client'

describe("the report page's texts", () => {
  // a text the page shows through L() and no dictionary has stays in Portuguese on the English page
  it('all have an English version', () => {
    const keys = [...CLIENT_JS.matchAll(/\bL\('((?:[^'\\]|\\.)*)'/g)].map((m) => (m[1] as string).replace(/\\(.)/g, '$1'))
    expect([...new Set(keys.filter((k) => !Object.hasOwn(EN, k) && /[a-zà-ú]/i.test(k)))]).toEqual([])
  })
})
