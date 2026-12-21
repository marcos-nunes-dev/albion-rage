// A spell's area as the game data has it: often only on its _EFFECT or a sub-spell (2026-12-20 audit: a Mace's W pull,
// PBAOE_PULL, read no area while PBAOE_PULL_EFFECT has 7 m), on its parent for an effect, or drawn as a line.

import { describe, expect, it } from 'vitest'
import { createGameData, shapeExtent } from '../src'

const gd = createGameData({
  codes: { events: {}, operations: {} },
  spells: {},
  items: {},
  weaponSpells: {},
  spellEffects: {},
  itemSpells: {},
  spellTree: { PBAOE_PULL_EFFECT: ['PBAOE_PULL'], SUBSPELL_SPLASH: ['BIG_CAST'] },
  spellAreas: { PBAOE_PULL_EFFECT: 7, FROST_ULTIMATE: 5, BIG_CAST_AREA: 6, SUBSPELL_SPLASH: 2, MID: 9, MID_INNER: 3 },
  spellShapes: {
    SHAPE_W_AREA_PULL: ['line', 4.5, 12, 6],
    LASER: ['line', 4, 18, 10],
    BOLT: ['line', 4, 22, 0],
    MID_INNER_CONE: ['cone', 60, 4, 0, 0],
  },
  meta: { version: 'test' } as never,
})

describe("a spell's footprint", () => {
  it("a cast's area on its effect only is the cast's", () => {
    expect(gd.spellArea('PBAOE_PULL')).toBe(7)
    expect(gd.spellShape('PBAOE_PULL')).toEqual({ kind: 'circle', radius: 7, atCaster: false })
  })

  it("an effect takes its cast's (the parent's by name)", () => {
    expect(gd.spellArea('FROST_ULTIMATE_EFFECT')).toBe(5)
  })

  it('of several children, the largest at the nearest level', () => {
    expect(gd.spellArea('BIG_CAST')).toBe(6)
  })

  it('a line drawn is a footprint, not a radius', () => {
    expect(gd.spellArea('SHAPE_W_AREA_PULL')).toBeNull()
    expect(gd.spellShape('SHAPE_W_AREA_PULL')?.kind).toBe('line')
    expect(shapeExtent(gd.spellShape('SHAPE_W_AREA_PULL'))).toBeCloseTo(Math.hypot(12, 2.25))
  })

  // 2026-12-20 review: the area and the shape were resolved in two orders and could name two spells for one drawing
  it('own, else a child, else a parent: the area and the shape from the same spell', () => {
    // MID_INNER has its own 3 m: never its parent's 9 m nor its child's cone
    expect(gd.spellArea('MID_INNER')).toBe(3)
    expect(gd.spellShape('MID_INNER')).toEqual({ kind: 'circle', radius: 3, atCaster: false })
  })

  // the data's line offset is the rectangle's center ahead of the caster; 0 a missile's path from the caster
  it('a line starts where the data centers it', () => {
    expect(gd.spellShape('SHAPE_W_AREA_PULL')).toMatchObject({ kind: 'line', length: 12, offset: 0 })
    expect(gd.spellShape('LASER')).toMatchObject({ kind: 'line', length: 18, offset: 1 })
    expect(gd.spellShape('BOLT')).toMatchObject({ kind: 'line', length: 22, offset: 0 })
  })

  it('none anywhere: none', () => {
    expect(gd.spellArea('SINGLE_TARGET')).toBeNull()
    expect(gd.spellShape('SINGLE_TARGET')).toBeNull()
  })
})
