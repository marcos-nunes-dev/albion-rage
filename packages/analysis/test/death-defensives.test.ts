import { describe, expect, it } from 'vitest'
import { type CooldownEnd, defensivesAtDeath } from '../src/breakdown/slots'

// 2026-12-28 audit: "morreu com peito disponível" with the chest back 0.92 s before the death (a 500 ms rule of the
// death's own). Back the reaction time of the one "could act" rule (FREE_MIN_MS) before it, else just back; "sem tempo"
// only with the server's time (albion-expert).
describe('the defensives at a death', () => {
  const busy = new Map([['R', [[50_000, 99_100] as [number, number]]]])

  it('back 0.9 s before: just back, with the server fixing it', () => {
    const ends = new Map([['R', new Map<number, CooldownEnd>([[99_100, { pinned: true, earliest: 99_000 }]])]])
    expect(defensivesAtDeath(['R'], busy, 100_000, ends)).toEqual({ ready: [], justBack: [{ key: 'R', agoS: 0.9, pinned: true }] })
  })

  it('an estimate: surely back 0.9 s before, maybe since its earliest', () => {
    const ends = new Map([['R', new Map<number, CooldownEnd>([[99_100, { pinned: false, earliest: 96_600 }]])]])
    expect(defensivesAtDeath(['R'], busy, 100_000, ends).justBack).toEqual([{ key: 'R', agoS: 0.9, pinned: false, mayAgoS: 3.4 }])
  })

  it('a stretch ended out of sight: when it came back is not known', () => {
    expect(defensivesAtDeath(['R'], busy, 100_000).justBack).toEqual([{ key: 'R', agoS: 0.9, pinned: false, mayAgoS: null }])
  })

  it('back the reaction time before: ready; used right before the death: neither', () => {
    expect(defensivesAtDeath(['R'], busy, 101_000)).toEqual({ ready: ['R'], justBack: [] })
    const used = new Map([['R', [[99_700, 140_000] as [number, number]]]])
    expect(defensivesAtDeath(['R'], used, 100_000)).toEqual({ ready: [], justBack: [] })
  })
})
