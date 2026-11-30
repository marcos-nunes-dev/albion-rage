import type { GameData } from '@ang/game-data'
import { describe, expect, it } from 'vitest'
import { applyCorrections, type Battle, findCalls, matchCalls, type Phase, type World } from '../src'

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
      { t: 1000, by: 'Caller', source: 'slot', kind: 'attack' },
      { t: 20_000, by: 'Caller', source: 'key', kind: 'attack' },
    ])
  })

  it('defense callers mark defenses with their skill slot or their defense key', () => {
    const own = [
      { type: 'selfCast', t: 1000, slot: 3 }, // armor slot: Demon Armor
      { type: 'signal', t: 5000, key: 'F2', kind: 'defense' },
      { type: 'signal', t: 9000, key: 'F9' }, // attack key, but this player is not an attack caller
    ]
    expect(findCalls(battle(own), [], [{ name: 'Caller', slot: 'armor', key: 'F2' }])).toEqual([
      { t: 1000, by: 'Caller', source: 'slot', kind: 'defense' },
      { t: 5000, by: 'Caller', source: 'key', kind: 'defense' },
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
      { t: 1000, by: 'Martelo', source: 'seen', kind: 'attack' },
      { t: 9000, by: 'Martelo', source: 'seen', kind: 'attack' },
    ])
    // the same player recording with the app: only their own key presses count
    expect(findCalls(battle([]), [{ name: 'Caller', dropSlot: 'E' }], [], [], { world, gd })).toEqual([])
  })
})

describe('matchCalls', () => {
  it('gives each burst at most one call and leaves feints unmatched', () => {
    const calls = [
      { t: 8_500, by: 'C', source: 'key' as const, kind: 'attack' as const },
      { t: 9_200, by: 'C', source: 'key' as const, kind: 'attack' as const },
      { t: 30_000, by: 'C', source: 'slot' as const, kind: 'attack' as const },
    ]
    const { byStart, unmatched } = matchCalls(calls, [10_000])
    expect(byStart.get(10_000)?.t).toBe(9_200) // closest to ~1 s before the burst
    expect(unmatched.map((c) => c.t)).toEqual([8_500, 30_000])
  })
})

describe('applyCorrections', () => {
  const phase = (start: number, kind: Phase['kind']): Phase => ({
    kind,
    labelSource: 'auto',
    start,
    end: start + 2000,
    ours: null,
    theirs: null,
    call: null,
    references: null,
    wave: null,
  })

  it('relabels, removes "not a drop" and sets split-drop references, only in its battle', () => {
    const phases = [phase(10_000, 'attack'), phase(30_000, 'attack'), phase(50_000, 'defense')]
    const out = applyCorrections(phases, 'srv|0309', [
      { battle: 'srv|0309', t: 10_400, kind: 'counter' },
      { battle: 'srv|0309', t: 30_000, kind: 'none' },
      {
        battle: 'srv|0309',
        t: 50_000,
        references: [
          [1, 2],
          [9, 9],
        ],
      },
      { battle: 'outra|0309', t: 50_000, kind: 'none' },
    ])
    expect(out.map((p) => [p.start, p.kind, p.labelSource])).toEqual([
      [10_000, 'counter', 'manual'],
      [50_000, 'defense', 'auto'],
    ])
    expect(out[1]?.references).toHaveLength(2)
  })
})
