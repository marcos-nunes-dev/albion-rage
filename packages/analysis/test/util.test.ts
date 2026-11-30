import { describe, expect, it } from 'vitest'
import { between, inFamily } from '../src/util'

describe('spell families', () => {
  it('children are named with _ or #', () => {
    expect(inFamily('ARROWRAIN#CHANNEL', 'ARROWRAIN')).toBe(true)
    expect(inFamily('FROST_ULTIMATE_EFFECT', 'FROST_ULTIMATE')).toBe(true)
    expect(inFamily('ARROWRAIN', 'ARROWRAIN')).toBe(true)
  })
  it('a longer name is not a child', () => {
    expect(inFamily('ARROWRAINX', 'ARROWRAIN')).toBe(false)
    expect(inFamily('METEOR', 'METEOR_SHOWER')).toBe(false)
  })
})

describe('between', () => {
  it('slices the events of a window, inclusive', () => {
    const events = [1, 2, 3, 5, 8].map((t) => ({ t }))
    expect(between(events, 2, 5).map((e) => e.t)).toEqual([2, 3, 5])
    expect(between(events, 6, 7)).toEqual([])
  })
})
