// Which comp a session is read with: the automatic one is always today's, whatever copy the app sent.

import { AUTO_COMP, parseComp } from '@ang/analysis'
import { describe, expect, it } from 'vitest'
import { compFor, loadComps } from '../src/comps'

describe('compFor', () => {
  const comps = loadComps()
  const old = parseComp({
    name: AUTO_COMP,
    attack: { anchorRole: 'x', roles: [{ id: 'x', label: 'X', order: 1, match: { weapons: ['W'] } }] },
  })
  it('the automatic comp: the bundled one, not the copy an older app sent', () =>
    expect(compFor(comps, AUTO_COMP, old)).toBe(comps.get(AUTO_COMP)))
  it("another comp: the session's own config", () => {
    const own = { ...old, name: 'Kite (minha)' }
    expect(compFor(comps, own.name, own)).toBe(own)
  })
  it('a bundled comp named without its config', () => expect(compFor(comps, 'Kite SLICED', null)?.name).toBe('Kite SLICED'))
  it('no name: the automatic one', () => expect(compFor(comps, null, null)).toBe(comps.get(AUTO_COMP)))
})
