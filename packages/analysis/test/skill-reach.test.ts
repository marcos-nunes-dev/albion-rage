// How far a skill reaches when the game data draws it instead of giving a radius (albion-expert, 2026-12-20): a line its
// far end, a wall its offset and a step (never its tips), a cone its offset and radius; none, unknown.

import { createGameData } from '@ang/game-data'
import { describe, expect, it } from 'vitest'
import { skillReach } from '../src/reach'

const gd = createGameData({
  codes: { events: {}, operations: {} },
  spells: {},
  items: {},
  weaponSpells: {},
  spellEffects: {},
  itemSpells: {},
  spellAreas: { ROUND_EFFECT: 5 },
  spellShapes: {
    LINE_PULL: ['line', 4.5, 12, 6],
    WALL: ['line', 12, 1.5, 0],
    CONE: ['cone', 60, 11, 3, 2],
    DASH_CONE: ['cone', 45, 18, 6, -5.8],
  },
  spellReach: { WALL: [3, 0, 0, 0], DASH_CONE: [13, 13, 0, 0] },
  meta: { version: 'test' } as never,
})

describe("a skill's reach", () => {
  it("a child's radius", () => expect(skillReach(gd, 'ROUND', 'blame')).toEqual({ range: 0, area: 5, known: true }))
  // the data's line offset is the rectangle's center (12 m centered 6 m ahead: from the caster to 12 m; game-data drawn)
  it('a line: its far end', () => expect(skillReach(gd, 'LINE_PULL', 'credit')).toEqual({ range: 0, area: 12, known: true }))
  it('a wall: its cast range and a step, not its 12 m width', () =>
    expect(skillReach(gd, 'WALL', 'credit')).toEqual({ range: 3, area: 1.5, known: true }))
  it('a cone: offset and radius', () => expect(skillReach(gd, 'CONE', 'credit')).toEqual({ range: 0, area: 13, known: true }))
  it('nothing drawn: unknown', () => expect(skillReach(gd, 'SELF_BUFF', 'blame').known).toBe(false))
  it('a shape after a dash: the sum to credit, the farther of the two to blame', () => {
    expect(skillReach(gd, 'DASH_CONE', 'credit')).toEqual({ range: 13, area: 12.2, known: true })
    const blame = skillReach(gd, 'DASH_CONE', 'blame')
    expect(blame.range + blame.area).toBeCloseTo(13)
  })
})
