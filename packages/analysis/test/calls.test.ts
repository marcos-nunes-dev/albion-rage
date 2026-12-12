import type { GameData } from '@ang/game-data'
import { describe, expect, it } from 'vitest'
import { type Battle, callConfirmsDrop, findCalls, matchCalls, type World } from '../src'

const battle = (own: Record<string, unknown>[]) =>
  ({ recorders: [{ name: 'Caller' }, { name: 'Outro' }], own: new Map([[0, own]]) }) as unknown as Battle

describe('findCalls', () => {
  it('takes the configured slot and the drop key, merging double presses', () => {
    const own = [
      { type: 'selfCast', t: 1000, slot: 1 },
      { type: 'signal', t: 1400, key: 'F9' }, // same call (slot + key)
      { type: 'selfCast', t: 9000, slot: 2 }, // another slot: not a call
      { type: 'signal', t: 20_000, key: 'F9' }, // key only (e.g. silenced)
    ]
    expect(findCalls(battle(own), [{ name: 'Caller', dropSlot: 'W' }])).toEqual([
      { t: 1000, by: 'Caller', source: 'slot', kind: 'attack', confirms: true },
      { t: 20_000, by: 'Caller', source: 'key', kind: 'attack', confirms: true },
    ])
  })

  it('defense callers mark defenses with their skill slot or their defense key', () => {
    const own = [
      { type: 'selfCast', t: 1000, slot: 3 }, // armor slot: Demon Armor
      { type: 'signal', t: 5000, key: 'F2', kind: 'defense' },
      { type: 'signal', t: 9000, key: 'F9' }, // attack key, but this player is not an attack caller
    ]
    expect(findCalls(battle(own), [], [{ name: 'Caller', slot: 'armor', key: 'F2' }])).toEqual([
      { t: 1000, by: 'Caller', source: 'slot', kind: 'defense', confirms: true },
      { t: 5000, by: 'Caller', source: 'key', kind: 'defense', confirms: true },
    ])
  })

  it('ignores players that are not callers and callers without a recording', () => {
    const own = [{ type: 'signal', t: 1000, key: 'F9' }]
    expect(findCalls(battle(own), [{ name: 'Outro' }])).toEqual([])
  })

  it('a caller without the app: their skill in the slot, as recorders saw it (double casts merged)', () => {
    const spell = (index: number, name: string) => ({ index, name, recast: 0, category: '' })
    const cast = (t: number, index: number, name: string) => ({ t, kind: 'spell', spellInfo: spell(index, name) })
    const casts = [
      cast(1000, 77, 'HAMMER_E'),
      cast(1800, 77, 'HAMMER_E'), // same call
      cast(5000, 12, 'HAMMER_Q'), // not the E
      cast(9000, 77, 'HAMMER_E'),
    ]
    const world = {
      players: new Map([['Martelo', { name: 'Martelo', loadout: [12, 13, 77], equipment: [] }]]),
      spellsByPlayer: new Map([['Martelo', casts]]),
    } as unknown as World
    const gd = { spell: (i: number) => spell(i, i === 77 ? 'HAMMER_E' : 'HAMMER_Q'), weaponESpells: () => [] } as unknown as GameData
    const calls = findCalls(battle([]), [{ name: 'Martelo', dropSlot: 'E' }], [], [], { world, gd })
    expect(calls).toEqual([
      { t: 1000, by: 'Martelo', source: 'seen', kind: 'attack', confirms: false },
      { t: 9000, by: 'Martelo', source: 'seen', kind: 'attack', confirms: false },
    ])
    // the same player recording with the app: only their own key presses count
    expect(findCalls(battle([]), [{ name: 'Caller', dropSlot: 'E' }], [], [], { world, gd })).toEqual([])
  })

  it("the caller's E marks when they went in, not a count: it never confirms a drop on its own", () => {
    // 2026-12-12: the app preset the sender as caller on E; every E of theirs with 3 of ours around was a synced drop
    const own = [
      { type: 'selfCast', t: 1000, slot: 2 },
      { type: 'signal', t: 9000, key: 'F9' },
    ]
    const calls = findCalls(battle(own), [{ name: 'Caller', dropSlot: 'E' }])
    expect(calls.map((c) => [c.source, callConfirmsDrop(c)])).toEqual([
      ['slot', false],
      ['key', true],
    ])
    expect(callConfirmsDrop(null)).toBe(false)
  })
})

describe('matchCalls', () => {
  it('gives each burst at most one call and leaves feints unmatched', () => {
    const calls = [
      { t: 8_500, by: 'C', source: 'key' as const, kind: 'attack' as const, confirms: true },
      { t: 9_200, by: 'C', source: 'key' as const, kind: 'attack' as const, confirms: true },
      { t: 30_000, by: 'C', source: 'slot' as const, kind: 'attack' as const, confirms: true },
    ]
    const { byStart, unmatched } = matchCalls(calls, [10_000])
    expect(byStart.get(10_000)?.t).toBe(9_200) // closest to ~1 s before the burst
    expect(unmatched.map((c) => c.t)).toEqual([8_500, 30_000])
  })
})
