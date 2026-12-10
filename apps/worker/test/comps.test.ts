// Which comp a session is read with: the automatic one is always today's, whatever copy the app sent;
// a session's own config only for sessions made while comps could still be chosen (before 2026-12-04).

import { AUTO_COMP, parseComp } from '@ang/analysis'
import { describe, expect, it } from 'vitest'
import { compFor, loadComps, madeWithComps } from '../src/comps'

describe('compFor', () => {
  const comps = loadComps()
  const old = parseComp({
    name: AUTO_COMP,
    attack: { anchorRole: 'x', roles: [{ id: 'x', label: 'X', order: 1, match: { weapons: ['W'] } }] },
  })
  const before = { opened_at: '2026-12-02T20:00:00Z', caller_seen_at: '2026-12-02T20:00:00Z' }
  const after = { opened_at: '2026-12-09T20:00:00Z', caller_seen_at: '2026-12-09T20:00:00Z' }
  const own = { ...old, name: 'Kite (minha)' }

  it('the automatic comp: the bundled one, not the copy an older app sent', () =>
    expect(compFor(comps, { comp: AUTO_COMP, comp_config: old, ...before })).toBe(comps.get(AUTO_COMP)))
  it("an old session's own comp: its config", () =>
    expect(compFor(comps, { comp: own.name, comp_config: own, ...before })?.name).toBe('Kite (minha)'))
  it('an old session naming a bundled comp without its config', () =>
    expect(compFor(comps, { comp: 'Kite SLICED', comp_config: null, ...before })?.name).toBe('Kite SLICED'))
  it('no name: the automatic one', () => expect(compFor(comps, { comp: null, comp_config: null, ...before })).toBe(comps.get(AUTO_COMP)))

  it('a session made after comps left: the automatic comp, whatever config it carries', () => {
    expect(compFor(comps, { comp: own.name, comp_config: own, ...after })).toBe(comps.get(AUTO_COMP))
    expect(compFor(comps, { comp: 'Kite SLICED', comp_config: null, ...after })).toBe(comps.get(AUTO_COMP))
  })
  it("a past session dated before the cutoff but made after it (its window is the client's): automatic", () =>
    expect(
      compFor(comps, { comp: own.name, comp_config: own, opened_at: '2026-12-03T12:00:00Z', caller_seen_at: '2026-12-10T09:00:00Z' }),
    ).toBe(comps.get(AUTO_COMP)))
  it('an invalid config of an old session falls back to the bundled one it names', () =>
    expect(compFor(comps, { comp: 'Kite SLICED', comp_config: { nope: 1 }, ...before })?.name).toBe('Kite SLICED'))

  it('made with comps: both times before 2026-12-04', () => {
    expect(madeWithComps({ opened_at: '2026-12-03T23:59:59Z', caller_seen_at: null })).toBe(true)
    expect(madeWithComps({ opened_at: '2026-12-04T00:00:00Z', caller_seen_at: null })).toBe(false)
    expect(madeWithComps({ opened_at: 'garbage', caller_seen_at: null })).toBe(false)
  })
})
