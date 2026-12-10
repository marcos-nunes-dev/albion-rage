import { EN } from '@ang/i18n'
import { describe, expect, it } from 'vitest'
import { CLIENT_JS } from '../src/client'

/** The page script's keys the server ships in English (html.ts clientTexts reads them the same way). */
const KEYS = [...CLIENT_JS.matchAll(/\bL\('((?:[^'\\]|\\.)*)'/g)].map((m) => (m[1] as string).replace(/\\(.)/g, '$1'))

/**
 * L() calls whose argument is not a literal, each with why it still reaches English: a role label, whose
 * every value is written as L('…') in ROLE_PT (client.ts), so its key is shipped.
 */
const NOT_LITERAL = ['L(role)', 'L(ptRole(']

describe("the report page's texts", () => {
  // a text the page shows through L() and no dictionary has stays in Portuguese on the English page
  it('all have an English version', () => {
    expect([...new Set(KEYS.filter((k) => !Object.hasOwn(EN, k) && /[a-zà-ú]/i.test(k)))]).toEqual([])
  })

  // only L('…') keys are shipped in English: L(cond ? 'a' : 'b') or L(variable) stays Portuguese there
  it("are literals: L('…'), never an expression", () => {
    const calls = [...CLIENT_JS.matchAll(/\bL\((?!')[^)]*\)?/g)].map((m) => m[0])
    expect(calls.filter((c) => !NOT_LITERAL.some((x) => c.startsWith(x)))).toEqual([])
  })

  it("the exceptions' keys are shipped: every role label is an L('…') of its own", () => {
    for (const role of ['Tanque / engage', 'Suporte', 'Cura', 'Dano', 'Arma não vista']) expect(KEYS).toContain(role)
  })
})
