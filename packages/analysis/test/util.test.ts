import { describe, expect, it } from 'vitest'
import { areaCenter, between, inFamily, isHealthPotion, useSpellTree } from '../src/util'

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
  it("follows the game's tree when the damage has another name (the Cursed staff)", () => {
    const tree: Record<string, string[]> = {
      CURSE_SKELETON_BARF_EFFECT_FDHR: ['CURSE_SKELETON_BARF_FDHR'],
      CURSE_SKELETON_BARF_DAMAGE_FDHR: ['CURSE_SKELETON_BARF_EFFECT_FDHR'],
      CURSED_SPLAT_EFFECT: ['CURSED_SPLAT'],
      CURSEDOT_EFFECT: ['CURSEDOT', 'CURSED_SPLAT_EFFECT'],
    }
    useSpellTree({ spellParents: (name) => tree[name] ?? [] })
    try {
      expect(inFamily('CURSE_SKELETON_BARF_DAMAGE_FDHR', 'CURSE_SKELETON_BARF_FDHR')).toBe(true)
      // a shared damage spell belongs to each skill that sets it off, not to the others
      expect(inFamily('CURSEDOT_EFFECT', 'CURSED_SPLAT')).toBe(true)
      expect(inFamily('CURSEDOT_EFFECT', 'CURSEDOT')).toBe(true)
      expect(inFamily('CURSEDOT_EFFECT', 'ARMORPIERCER')).toBe(false)
      expect(inFamily('CURSE_SKELETON_BARF_FDHR', 'CURSE_SKELETON_BARF_DAMAGE_FDHR')).toBe(false)
    } finally {
      useSpellTree({ spellParents: () => [] })
    }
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
    // the cowls' Purification cleanses allies in 4 m (spells.xml: CLEANSE on friendall), the Guard Rune and
    // the arcane staffs' Motivating Cleanse reach allies too
    const group = [
      'REFLECTAREA',
      'REFLECTAREA_EFFECT',
      'DISRUPTIONIMMUNITY',
      'DIVINE_JUMP',
      'EMERGENCY_SHIELD',
      'SELF_CLEANSE',
      'GUARDRUNE',
      'CLEANSESPEED2',
    ]
    expect(group.map(protectsTeam)).toEqual(group.map(() => true))
    expect(['CASTBUBBLE', 'IMMUNEAREA', 'LIFESAVIOR'].map(protectsTeam)).toEqual([false, false, false])
  })
})

describe('a potion for low health', () => {
  // "Poção pronta e não tomou" was said of players carrying a Cleanse or Resistance potion (2026-12-10 audit)
  it('is one that gives health back', () => {
    expect(isHealthPotion('POTION_HEAL_P6')).toBe(true)
    expect(isHealthPotion('POTION_MAXHP_P5')).toBe(true)
    expect(isHealthPotion('POTION_CLEANSE2')).toBe(false)
    expect(isHealthPotion('POTION_RESISTANCE')).toBe(false)
    expect(isHealthPotion(null)).toBe(false)
  })
})

describe('where a skill area lands', () => {
  const ring = { kind: 'circle' as const, radius: 4, atCaster: true }
  it('an area around the caster after a leap is where the caster landed, not where it started', () => {
    // Aftershock: a 10 m leap toward the aim, then 4 m around the caster
    expect(areaCenter(ring, [10, 0], [0, 0], 10)).toEqual([10, 0])
    // aimed farther than the leap: it lands at the leap's length
    expect(areaCenter(ring, [30, 0], [0, 0], 10)).toEqual([10, 0])
    // no movement: around where the caster stood
    expect(areaCenter(ring, [10, 0], [0, 0])).toEqual([0, 0])
    // a circle at the target stays on the aim
    expect(areaCenter({ ...ring, atCaster: false }, [10, 0], [0, 0], 10)).toEqual([10, 0])
  })
})
