import { createGameData } from '@ang/game-data'
import { describe, expect, it } from 'vitest'
import { BASE_SPEED_MPS, dropReach } from '../src/reach'
import type { Player, World } from '../src/world'

// spell 1: the drop skill (15 m, area 5 m); 2: dash boots (7 m); 3: speed boots (+50% for 2 s)
const gd = createGameData({
  codes: { events: {}, operations: {} },
  spells: { 1: ['METEOR', 30, ''], 2: ['DMG_BLINK', 25, ''], 3: ['SPRINT', 30, ''] },
  items: {},
  weaponSpells: {},
  spellEffects: {},
  itemSpells: {},
  meta: { version: 'test' } as never,
  spellAreas: { METEOR: 5 },
  spellReach: { METEOR: [15, 0, 0, 0], DMG_BLINK: [7, 7, 0, 0], SPRINT: [0, 0, 0.5, 2] },
})
const role = { drop: { slots: ['E' as const], spells: [], any: false } }
const player = (shoes: number) =>
  ({ name: 'P', loadout: [0, 0, 1, 0, 0, shoes], equipment: [], recorder: null, seen: [] }) as unknown as Player
const world = (casts: { t: number; spell: number }[] = []) =>
  ({
    spellsByPlayer: new Map([['P', casts.map((c) => ({ t: c.t, kind: 'spell', spellInfo: gd.spell(c.spell) }))]]),
    cooldownUpdates: new Map(),
    boosts: new Map(),
    players: new Map(),
  }) as unknown as World

describe('how far a player could come to drop', () => {
  it('skill range + area + on foot + a ready dash', () => {
    const r = dropReach(player(2), role, 100_000, 3, world(), gd, 3000)
    expect(r).toMatchObject({ skill: 15, area: 5, boots: 7 })
    expect(r.total).toBeCloseTo(15 + 5 + 3 * BASE_SPEED_MPS + 7)
  })
  it('speed boots add their bonus for the time they last', () => {
    expect(dropReach(player(3), role, 100_000, 3, world(), gd, 3000).boots).toBeCloseTo(BASE_SPEED_MPS * 0.5 * 2)
  })
  it('boots used a moment ago add nothing', () => {
    const r = dropReach(player(2), role, 100_000, 3, world([{ t: 99_000, spell: 2 }]), gd, 3000)
    expect(r.bootsState).toBe('cooldown')
    expect(r.boots).toBe(0)
  })
})
