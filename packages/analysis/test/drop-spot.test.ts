// "On the drop's spot" (spotGap) and "the same pack" (targetsShared): one reading each, by what it is for. 2026-12-28
// review: half a line's length in every direction made a sideways miss "on the spot"; an overlap of 1 of 1 shared read
// as the whole pack.

import { createGameData } from '@ang/game-data'
import { describe, expect, it } from 'vitest'
import { spotGap, targetsShared } from '../src/evaluate/attack'

const gd = createGameData({
  codes: { events: {}, operations: {} },
  spells: { 1: ['ORB_LINE', 15, ''], 2: ['BLADE_CIRCLE', 15, ''], 3: ['CURSE_FAN', 15, ''] },
  items: {},
  weaponSpells: {},
  spellEffects: {},
  itemSpells: {},
  spellTree: {},
  // the circle's area as skillReach reads it (gd.spellArea) wins over its drawn shape
  spellAreas: { BLADE_CIRCLE: 8.5 },
  spellShapes: { ORB_LINE: ['line', 4, 27, 0], BLADE_CIRCLE: ['circle', 15, 0], CURSE_FAN: ['cone', 60, 10, 0, 0] },
  meta: { version: 'test' } as never,
})

// a line cast from the origin toward +x: its middle at 13,5 m
const line = { spell: 'ORB_LINE', from: [0, 0] as [number, number], aim: [27, 0] as [number, number], at: [13.5, 0] as [number, number] }

describe('spotGap', () => {
  it('a line: the distance to the line itself, never half its length in every direction', () => {
    // on its path, 13 m from its middle: inside it
    expect(spotGap(line, [1, 1], gd, 'credit')).toBe(0)
    // beside its middle, 9 m off its axis: 7 m from its edge (half its length would have said 0)
    expect(spotGap(line, [13.5, 9], gd, 'credit')).toBeCloseTo(7)
    // its direction unknown: around its middle by its largest half, the generous reading
    expect(spotGap({ ...line, from: null }, [13.5, 9], gd, 'credit')).toBe(0)
    // blaming: from its middle only
    expect(spotGap(line, [1, 1], gd, 'blame')).toBeCloseTo(Math.hypot(12.5, 1))
  })

  it("a circle: its radius from the game's area (as skillReach), a cone: its ring sector", () => {
    expect(spotGap({ spell: 'BLADE_CIRCLE', from: null, aim: [0, 0], at: [0, 0] }, [10, 0], gd, 'credit')).toBeCloseTo(1.5)
    const cone = { spell: 'CURSE_FAN', from: [0, 0] as [number, number], aim: [10, 0] as [number, number], at: [5, 0] as [number, number] }
    expect(spotGap(cone, [8, 1], gd, 'credit')).toBeCloseTo(0)
    // behind the caster
    expect(spotGap(cone, [-4, 0], gd, 'credit')).toBeCloseTo(4)
  })
})

describe('targetsShared', () => {
  it('cover is over the smaller set once 2 are shared; else over its own; mostly is always over its own', () => {
    expect(targetsShared(['a', 'b', 'c', 'd', 'e'], new Set(['a', 'b', 'x']))).toEqual({ shared: 2, cover: 2 / 3, mostly: 0.4 })
    // 1 shared with a rest of 1: no pack said by it
    expect(targetsShared(['a', 'b', 'c'], new Set(['a']))).toEqual({ shared: 1, cover: 1 / 3, mostly: 1 / 3 })
    expect(targetsShared([], new Set(['a']))).toEqual({ shared: 0, cover: null, mostly: null })
  })
})
