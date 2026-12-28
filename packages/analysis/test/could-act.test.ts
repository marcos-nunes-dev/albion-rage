// Review 2026-12-25 (albion-expert + uma-verdade): "could not act for CC" was three rules (1,5 s free in a drop's or
// defense's window, 60% of a death's fall held, 50% of an engage held). One now, control.ts couldAct: 1,5 s free from
// when it was owed to the window's end, the short gaps of a CC chain counted as held. 2026-12-24 audit case: a fall of
// 4,4 s with 2,7 s of it under CC read "Morreu sob CC" (61% held) though the player had 1,7 s free to press a defensive.
import { createGameData } from '@ang/game-data'
import { describe, expect, it } from 'vitest'
import {
  CC_CHAIN_GAP_MS,
  type Control,
  ccEnd,
  chainSpans,
  couldAct,
  couldActAcross,
  couldActIn,
  FREE_MIN_MS,
  freeToActMs,
} from '../src/control'

const cc = (t: number, end: number): Control => ({ t, end, spell: 'STUN', kind: 'stun', by: 'Enemy1' })

describe('could the player act (control.ts couldAct)', () => {
  it('a fall of 4,4 s with 2,7 s of it held leaves 1,7 s free: they could act', () => {
    const controls = [cc(1000, 3700)]
    expect(freeToActMs(controls, 0, 4400)).toBe(1700)
    expect(couldAct(controls, 0, 4400)).toBe(true)
  })

  it('under FREE_MIN_MS free in the window: they could not', () => {
    expect(FREE_MIN_MS).toBe(1500)
    expect(couldAct([cc(500, 3000)], 0, 4000)).toBe(true)
    expect(couldAct([cc(500, 3100)], 0, 4000)).toBe(false)
  })

  it('a chained CC: the short gap between two CCs is held, a gap at the window edge is not', () => {
    // 0-1,0 free, held 1,0-2,0, a 0,4 s gap, held 2,4-3,5, then 3,5-4,0 free: 1,5 s free, or 1,9 s without the chain
    const chain = [cc(1000, 2000), cc(2400, 3500)]
    expect(freeToActMs(chain, 0, 4000)).toBe(1500)
    expect(couldAct(chain, 0, 4000)).toBe(true)
    expect(couldAct(chain, 300, 4000)).toBe(false)
    // a gap of CC_CHAIN_GAP_MS or more is time free
    const apart = [cc(1000, 2000), cc(2000 + CC_CHAIN_GAP_MS, 3500)]
    expect(freeToActMs(apart, 0, 4000)).toBe(1000 + CC_CHAIN_GAP_MS + 500)
  })

  it('an empty window is no time to act', () => {
    expect(couldAct([], 1000, 1000)).toBe(false)
    expect(couldAct([], 0, 1500)).toBe(true)
  })

  // albion-expert, 2026-12-26: a defense's window after the engage is 0.2-0.8 s for some jobs: free all of it is the
  // whole chance (the late gate)
  it('a stretch shorter than FREE_MIN_MS: free all of it is enough, held part of it is not', () => {
    const cc = (t: number, end: number) => ({ t, end, spell: 'X', kind: 'stun', by: 'Foe1' }) as Control
    expect(couldActIn([], 0, 300)).toBe(true)
    expect(couldActIn([cc(100, 200)], 0, 300)).toBe(false)
    // a long stretch asks FREE_MIN_MS, as couldAct
    expect(couldActIn([cc(0, 2000)], 0, 3000)).toBe(false)
    expect(couldActIn([cc(0, 1000)], 0, 3000)).toBe(true)
    expect(couldActIn([], 300, 300)).toBe(false)
  })
})

describe('one chain, one free time (control.ts chainSpans, couldActAcross)', () => {
  it('a hold starting under CC_CHAIN_GAP_MS after the last let go joins it; later, a new one', () => {
    expect(
      chainSpans([
        [2000, 2600],
        [0, 1000],
        [1000 + CC_CHAIN_GAP_MS - 1, 1500],
      ]),
    ).toEqual([
      [0, 1500],
      [2000, 2600],
    ])
  })
  it('several stretches: FREE_MIN_MS free of them all, or all of them when shorter', () => {
    expect(couldActAcross([cc(0, 500)], [[0, 800]])).toBe(false)
    expect(couldActAcross([cc(0, 500)], [[600, 1400]])).toBe(true)
    expect(
      couldActAcross(
        [cc(0, 1000)],
        [
          [0, 1000],
          [2000, 3600],
        ],
      ),
    ).toBe(true)
  })
})

describe('a root ends when they moved themselves (control.ts ccEnd)', () => {
  const gd = createGameData({
    codes: { events: {}, operations: {} },
    spells: { 1: ['ROOT_X', 0, ''], 2: ['DASH_X', 0, ''], 3: ['GEYSER_X', 0, ''] },
    items: {},
    weaponSpells: {},
    spellEffects: { ROOT_X: { t: 'unit', cc: [['root', 2.5]] } } as never,
    itemSpells: {},
    // a target circle the reach file reads as an 11 m "dash" (GEYSER): no move of its caster
    spellReach: { DASH_X: [8, 8, 0, 0], GEYSER_X: [11, 11, 0, 0] },
    meta: { version: 'test' } as never,
  })
  const p1 = { kind: 'player', player: { name: 'Player1' } }
  const p2 = { kind: 'player', player: { name: 'Player2' } }
  const root = { t: 1000, kind: 'hit', spellInfo: gd.spell(1), targetEntity: p1 } as never
  const cast = (t: number, s: number) => ({ t, kind: 'spell', seq: 5, spellInfo: gd.spell(s), casterEntity: p1 })
  const push = (t: number, by = p1) => ({ t, movedEntity: p1, casterEntity: by, spellInfo: gd.spell(2) })
  const endWith = (casts: unknown[], pushes: unknown[]) =>
    ccEnd({ casts: [], pushes, spellsByPlayer: new Map([['Player1', casts]]) } as never, gd, root, 2500, 'root')
  // 2026-12-28 review of A-28-6: a root read 2,56 s on a player who dashed 0,9 s in
  it('the game moving them by their own skill 0,9 s in ends it', () => {
    expect(endWith([cast(1900, 2)], [push(1900)])).toBe(1900)
  })
  it('a skill the reach file calls a dash but that moved nobody, a push by another, or one pressed before it landed: no', () => {
    expect(endWith([cast(1900, 3)], [])).toBe(3500)
    expect(endWith([], [push(1900, p2)])).toBe(3500)
    expect(endWith([cast(1050, 2)], [push(1050)])).toBe(3500)
  })
})
