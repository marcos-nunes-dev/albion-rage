import { describe, expect, it } from 'vitest'
import { type Burst, landingOf, type MajorAction } from '../src'

// When their engage landed (decision 18, 2026-12-21): a poke opens the burst seconds before the dive.

const act = (name: string, castT: number, effectT: number | null, engage = false): MajorAction =>
  ({ player: { name }, side: 'theirs', castT, effectT, spell: 'X', cast: null, targets: new Set(), engage }) as unknown as MajorAction
const burst = (actions: MajorAction[]): Burst => ({
  side: 'theirs',
  start: Math.min(...actions.map((a) => a.castT)),
  end: Math.max(...actions.map((a) => a.castT)),
  actions,
})

describe('their engage landing', () => {
  it('lands with the first effect of their engage skills', () => {
    const b = burst([act('p1', 10_000, 10_200), act('p2', 12_500, 13_100, true), act('p3', 12_600, 12_900, true)])
    expect(landingOf(b)).toBe(12_900)
  })

  it('without an engage skill: the first moment 3+ of them hit within 2 s', () => {
    const b = burst([
      act('p1', 10_000, 10_100),
      act('p2', 12_000, 12_300),
      act('p3', 12_500, 13_000),
      act('p4', 12_700, 13_900),
      act('p1', 15_000, 15_100),
    ])
    expect(landingOf(b)).toBe(12_300)
  })

  it('no landing seen: the burst opened it', () => {
    const b = burst([act('p1', 10_000, null), act('p2', 10_500, 10_700)])
    expect(landingOf(b)).toBe(10_000)
  })
})
