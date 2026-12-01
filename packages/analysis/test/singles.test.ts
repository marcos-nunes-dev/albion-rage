import type { AlbionEvent, RecordingSegment } from '@ang/albion'
import { createGameData } from '@ang/game-data'
import { describe, expect, it } from 'vitest'
import { buildWorld, mergeSegments, type Phase, parseComp, singleFalls } from '../src'

const gd = createGameData({
  codes: { events: {}, operations: {} },
  spells: { 10: ['HAMMER_SMASH', 0, ''], 11: ['FIRE_BOLT', 0, ''], 12: ['HEAL_SPLASH', 0, ''] },
  items: {},
  weaponSpells: {},
  spellEffects: { HAMMER_SMASH: { targeting: 'enemy', cc: [['stun', 1.5]], pierce: [], reset: [], haste: [] } } as never,
  itemSpells: {},
  meta: { version: 'test' } as never,
})
const comp = parseComp({ guilds: ['OURS'], attack: { anchorRole: 'x', roles: [] } })
const at = (tick: number) => ({ ts: tick + 1000, tick })
const char = (objectId: number, name: string, guild: string) =>
  ({ ...at(10), type: 'character', objectId, guid: null, name, guild, alliance: '', equipment: [], loadout: [] }) as AlbionEvent
const health = (tick: number, causer: number, target: number, change: number, spell: number) =>
  ({ ...at(tick), type: 'health', target, causer, change, newHealth: 100, effectType: 1, effectOrigin: 2, spell }) as AlbionEvent
const castHit = (tick: number, caster: number, target: number, spell: number) =>
  ({ ...at(tick), type: 'cast', kind: 'hit', caster, spell, seq: 1, target: null, targetObject: target }) as AlbionEvent
const died = (tick: number, victim: number, victimName: string, killer: number, killerName: string) =>
  ({
    ...at(tick),
    tickEstimated: true,
    type: 'death',
    victim,
    victimName,
    victimGuild: '',
    killer,
    killerName,
    killerGuild: '',
  }) as AlbionEvent

function world(events: AlbionEvent[]) {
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
      end: 99_000,
      clock: { offset: 1000, samples: 1, jitter: 0 },
      stats: { messages: 0, events: events.length, anomalies: {}, retransmissions: 0, fragmentsDropped: 0, decodeErrors: 0 },
    },
    events,
    raw: [],
  }
  return buildWorld(mergeSegments([segment])[0] as NonNullable<ReturnType<typeof mergeSegments>[number]>, gd, comp)
}

describe('falls outside every drop', () => {
  const events = [
    char(1, 'Rec', 'OURS'),
    char(2, 'Ally', 'OURS'),
    char(5, 'Foe', 'THEM'),
    char(6, 'Foe2', 'THEM'),
    castHit(20_000, 5, 2, 10),
    health(20_000, 5, 2, -400, 10),
    health(21_000, 1, 2, 250, 12),
    health(22_000, 6, 2, -300, 11),
    health(23_000, 5, 2, -500, 10),
    died(23_100, 2, 'Ally', 5, 'Foe'),
  ]

  it('tells who hurt them, in which order, the CC and the help, when no phase covers the fall', () => {
    const [s] = singleFalls(world(events), gd, [], (t) => String(t))
    expect(s).toMatchObject({ victim: 'Ally', by: 'Foe', ours: true, type: 'death', damage: 1200, healing: 250 })
    expect(s?.attackers.map((a) => [a.name, a.damage])).toEqual([
      ['Foe', 900],
      ['Foe2', 300],
    ])
    expect(s?.sequence.map((l) => l.kind)).toEqual(['cc', 'damage', 'heal', 'damage', 'damage'])
    expect(s?.sequence[0]?.cc).toBe('stun')
    expect(s?.help).toEqual([{ name: 'Rec', healing: 250, spells: [{ spell: 'HEAL_SPLASH', amount: 250, count: 1 }] }])
    expect(s?.ttkMs).toBe(3100)
  })

  it('keeps every fall, saying the phase it happened in (or none)', () => {
    const w = world(events)
    const phase = { kind: 'defense', start: 22_000, end: 22_500, ours: null, theirs: null, call: null, wave: null } as Phase
    const far = { kind: 'attack', start: 80_000, end: 81_000, ours: null, theirs: null, call: null, wave: null } as Phase
    expect(singleFalls(w, gd, [far, phase], String).map((s) => s.phase)).toEqual([1])
    expect(singleFalls(w, gd, [far], String).map((s) => s.phase)).toEqual([null])
  })

  it('ignores enemies falling to a third party', () => {
    const w = world([char(5, 'Foe', 'THEM'), char(6, 'Foe2', 'THEM'), health(20_000, 6, 5, -900, 11), died(20_100, 5, 'Foe', 6, 'Foe2')])
    expect(singleFalls(w, gd, [], String)).toEqual([])
  })
})
