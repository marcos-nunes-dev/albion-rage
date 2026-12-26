// Review 2026-12-25 (albion-expert + uma-verdade): "could not act for CC" was three rules (1,5 s free in a drop's or
// defense's window, 60% of a death's fall held, 50% of an engage held). One now, control.ts couldAct: 1,5 s free from
// when it was owed to the window's end, the short gaps of a CC chain counted as held. 2026-12-24 audit case: a fall of
// 4,4 s with 2,7 s of it under CC read "Morreu sob CC" (61% held) though the player had 1,7 s free to press a defensive.
import { describe, expect, it } from 'vitest'
import { CC_CHAIN_GAP_MS, type Control, couldAct, couldActIn, FREE_MIN_MS, freeToActMs } from '../src/control'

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
