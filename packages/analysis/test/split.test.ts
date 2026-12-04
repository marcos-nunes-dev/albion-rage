import type { AlbionEvent, RecordingSegment } from '@ang/albion'
import { createGameData } from '@ang/game-data'
import { describe, expect, it } from 'vitest'
import { analyzeBattles, parseComp } from '../src'

const gd = createGameData({
  codes: { events: {}, operations: {} },
  spells: { 10: ['FIRE_BOLT', 0, ''] },
  items: {},
  weaponSpells: {},
  spellEffects: {} as never,
  itemSpells: {},
  meta: { version: 'test' } as never,
})
const comp = parseComp({ guilds: ['OURS'], attack: { anchorRole: 'x', roles: [] } })
const S = 1000
const at = (tick: number) => ({ ts: tick + 1000, tick })
const char = (tick: number, objectId: number, name: string, guild: string) =>
  ({ ...at(tick), type: 'character', objectId, guid: null, name, guild, alliance: '', equipment: [], loadout: [] }) as AlbionEvent
const hit = (tick: number, causer: number, target: number) =>
  ({ ...at(tick), type: 'health', target, causer, change: -300, newHealth: 1000, effectType: 1, effectOrigin: 2, spell: 10 }) as AlbionEvent
const died = (tick: number, victim: number, victimName: string, victimGuild: string, killer: number, killerName: string) =>
  ({
    ...at(tick),
    tickEstimated: true,
    type: 'death',
    victim,
    victimName,
    victimGuild,
    killer,
    killerName,
    killerGuild: 'OURS',
  }) as AlbionEvent

/** 20 s of both sides trading hits from `t0`, and two of theirs dying at its end. */
const fight = (t0: number, foes: [[number, string], [number, string]]) => {
  const [[id1, name1], [id2, name2]] = foes
  const ids = [id1, id2]
  return [
    ...Array.from({ length: 20 }, (_, i) => hit(t0 + i * S, 1 + (i % 2), ids[i % 2] as number)),
    ...Array.from({ length: 20 }, (_, i) => hit(t0 + i * S + 500, ids[i % 2] as number, 1 + (i % 2))),
    died(t0 + 20 * S, id1, name1, 'THEIRS', 1, 'Rec'),
    died(t0 + 21 * S, id2, name2, 'THEIRS', 2, 'Ally'),
  ]
}

function analyze(events: AlbionEvent[]) {
  const sorted = [...events].sort((a, b) => (a.tick as number) - (b.tick as number))
  const segment: RecordingSegment = {
    meta: {
      format: 'ang-segment',
      version: 1,
      recorder: { name: 'Rec', guid: null, objectId: 1 },
      appVersion: 'test',
      gameDataVersion: 'test',
      server: 'srv',
      cluster: '0309',
      start: 0,
      end: sorted.at(-1)?.tick as number,
      clock: { offset: 1000, samples: 1, jitter: 0 },
      stats: { messages: 0, events: sorted.length, anomalies: {}, retransmissions: 0, fragmentsDropped: 0, decodeErrors: 0 },
    },
    events: sorted,
    raw: [],
  }
  return analyzeBattles([segment], gd, comp).report.battles.filter((b) => b.engagements.length > 0)
}
const people = [
  char(1000, 1, 'Rec', 'OURS'),
  char(1000, 2, 'Ally', 'OURS'),
  char(1000, 11, 'Foe1', 'THEIRS'),
  char(1000, 12, 'Foe2', 'THEIRS'),
]
const deaths = (b: ReturnType<typeof analyze>[number]) => (b.falls ?? []).filter((f) => f.type === 'death').map((f) => f.victim)

describe('several fights in one map stay', () => {
  it('two fights 10 min apart are two battles, each with its own players and deaths', () => {
    const late = [char(600 * S, 13, 'Foe3', 'THEIRS'), char(600 * S, 14, 'Foe4', 'THEIRS')]
    const battles = analyze([
      ...people,
      ...fight(60 * S, [
        [11, 'Foe1'],
        [12, 'Foe2'],
      ]),
      ...late,
      ...fight(660 * S, [
        [13, 'Foe3'],
        [14, 'Foe4'],
      ]),
    ])
    expect(battles).toHaveLength(2)
    const [a, b] = battles as [ReturnType<typeof analyze>[number], ReturnType<typeof analyze>[number]]
    expect([a.key, b.key]).toEqual(['srv|0309#1', 'srv|0309#2'])
    expect(deaths(a)).toEqual(['Foe1', 'Foe2'])
    expect(deaths(b)).toEqual(['Foe3', 'Foe4'])
    // who only came for the second fight is not in the first
    expect(a.players.map((p) => p.name)).not.toContain('Foe3')
    expect(b.players.map((p) => p.name)).toContain('Foe3')
    // the cut is in the quiet stretch: each fight's time holds its own fighting
    expect(Date.parse(a.end)).toBeLessThan(Date.parse(b.engagements[0]?.start ?? ''))
    expect(a.recorders.map((r) => r.name)).toEqual(['Rec'])
  })

  it('a pause shorter than the split (regrouping) keeps one battle', () => {
    const battles = analyze([
      ...people,
      ...fight(60 * S, [
        [11, 'Foe1'],
        [12, 'Foe2'],
      ]),
      ...fight(200 * S, [
        [12, 'Foe2'],
        [11, 'Foe1'],
      ]),
    ])
    expect(battles).toHaveLength(1)
    expect(battles[0]?.key).toBe('srv|0309')
  })

  it('stray blips between two fights fold into them, never fights of their own', () => {
    const late = [char(1300 * S, 13, 'Foe3', 'THEIRS'), char(1300 * S, 14, 'Foe4', 'THEIRS')]
    const battles = analyze([
      ...people,
      ...fight(60 * S, [
        [11, 'Foe1'],
        [12, 'Foe2'],
      ]),
      // two stray hits, 6 and 12 min later: no phase, no deaths
      hit(450 * S, 1, 11),
      hit(800 * S, 11, 2),
      ...late,
      ...fight(1300 * S, [
        [13, 'Foe3'],
        [14, 'Foe4'],
      ]),
    ])
    expect(battles).toHaveLength(2)
    expect(battles.map((b) => b.key)).toEqual(['srv|0309#1', 'srv|0309#2'])
  })

  it('a lone death minutes after the fight is not a fight of its own', () => {
    const battles = analyze([
      ...people,
      ...fight(60 * S, [
        [11, 'Foe1'],
        [12, 'Foe2'],
      ]),
      hit(560 * S, 1, 11),
      died(561 * S, 11, 'Foe1', 'THEIRS', 1, 'Rec'),
    ])
    expect(battles).toHaveLength(1)
    expect(deaths(battles[0] as ReturnType<typeof analyze>[number])).toHaveLength(3)
  })
})
