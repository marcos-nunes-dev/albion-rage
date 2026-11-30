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

describe('defenses that protect the group', () => {
  it('group skills (and their children) vs personal ones', async () => {
    const { protectsTeam } = await import('../src/defense-scope')
    expect(['REFLECTAREA', 'REFLECTAREA_EFFECT', 'DISRUPTIONIMMUNITY', 'DIVINE_JUMP', 'EMERGENCY_SHIELD'].map(protectsTeam)).toEqual([
      true,
      true,
      true,
      true,
      true,
    ])
    expect(['CASTBUBBLE', 'IMMUNEAREA', 'LIFESAVIOR', 'SELF_CLEANSE'].map(protectsTeam)).toEqual([false, false, false, false])
  })
})
