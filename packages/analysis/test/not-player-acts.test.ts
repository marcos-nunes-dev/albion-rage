// What the game does on its own is no act of the player (2026-12-28 audit): the spawn casts landing 1 ms after
// mounting at a respawn point never end the ride, and the state a recording opens with (who is who, gear, mounts,
// ticks minutes before anything happened) never starts the battle's clock.

import type { AlbionEvent, RecordingSegment } from '@ang/albion'
import { createGameData } from '@ang/game-data'
import { describe, expect, it } from 'vitest'
import { buildWorld, fightWindows, inFightOf, isPlayerCast, mergeSegments, mountSpans, type Player, parseComp } from '../src'

const gd = createGameData({
  codes: { events: {}, operations: {} },
  spells: {
    20: ['SPAWN_SPEED', 0, ''],
    21: ['SPAWN_INVULNERABILITY', 0, ''],
    22: ['FIRESTAFFBOLT_AOE', 3, ''],
    23: ['DISMOUNTED_HOSTILE', 0, ''],
  },
  items: {},
  weaponSpells: {},
  spellEffects: {},
  itemSpells: {},
  meta: { version: 'test' } as never,
})
const comp = parseComp({ guilds: ['Guild1'], attack: { anchorRole: 'x', roles: [] } })

function battle(events: AlbionEvent[]) {
  const segment: RecordingSegment = {
    meta: {
      format: 'ang-segment',
      version: 1,
      recorder: { name: 'Player9', guid: null, objectId: 1 },
      appVersion: 'test',
      gameDataVersion: 'test',
      server: 'srv',
      cluster: '0309',
      start: 0,
      end: 1_000_000,
      clock: { offset: 1000, samples: 1, jitter: 0 },
      stats: { messages: 0, events: events.length, anomalies: {}, retransmissions: 0, fragmentsDropped: 0, decodeErrors: 0 },
    },
    events,
    raw: [],
  }
  return mergeSegments([segment])[0] as NonNullable<ReturnType<typeof mergeSegments>[number]>
}

const at = (tick: number) => ({ ts: tick + 1000, tick })
const char = (tick: number, objectId: number, name: string, guild: string) =>
  ({ ...at(tick), type: 'character', objectId, guid: null, name, guild, alliance: '', equipment: [], loadout: [] }) as AlbionEvent
const cast = (tick: number, caster: number, spell: number, seq: number) =>
  ({ ...at(tick), type: 'cast', kind: 'spell', caster, spell, seq, target: null, targetObject: null }) as AlbionEvent
const mounted = (tick: number, objectId: number, on: boolean) => ({ ...at(tick), type: 'mounted', objectId, mounted: on }) as AlbionEvent
const hit = (tick: number, from: number, to: number) =>
  ({
    ...at(tick),
    type: 'health',
    target: to,
    causer: from,
    change: -100,
    newHealth: 1000,
    effectType: 2,
    effectOrigin: 2,
    spell: 22,
  }) as AlbionEvent

describe('the game’s own casts are no act of the player', () => {
  it('spawn casts 1 ms after mounting never end the ride: on it until the dismount', () => {
    const w = buildWorld(
      battle([
        char(100, 2, 'Player1', 'Guild1'),
        mounted(1000, 2, true),
        cast(1001, 2, 20, 0),
        cast(1001, 2, 21, 0),
        cast(46_000, 2, 23, 0),
        mounted(46_000, 2, false),
        cast(50_000, 2, 22, 7),
      ]),
      gd,
      comp,
    )
    expect(mountSpans(w, 'Player1')).toEqual([[1000, 46_000]])
  })

  it('isPlayerCast: a pressed skill only (not a repeat, nor a respawn’s cast)', () => {
    const w = buildWorld(
      battle([char(100, 2, 'Player1', 'Guild1'), cast(1001, 2, 20, 4), cast(2000, 2, 22, 0), cast(3000, 2, 22, 5)]),
      gd,
      comp,
    )
    const casts = w.spellsByPlayer.get('Player1') ?? []
    expect(casts.map(isPlayerCast)).toEqual([false, false, true])
    // a respawn's cast is no action of theirs in the fight either
    const { actions } = inFightOf(w, w.players.get('Player1') as Player, [[0, 10_000]], 0)
    expect(actions).toEqual([3000])
  })
})

describe('the battle’s clock starts at its first happening, never at a state sent before it', () => {
  // a recording sent from the app's file opens with the map's state as it stood ~10 min earlier
  const events = [
    {
      ...at(1000),
      type: 'join',
      objectId: 1,
      guid: null,
      name: 'Player9',
      guild: 'Guild1',
      alliance: '',
      cluster: null,
      position: null,
    } as AlbionEvent,
    char(1000, 2, 'Player1', 'Guild1'),
    char(1000, 3, 'Player2', 'Guild2'),
    mounted(300_000, 2, true),
    mounted(590_000, 2, false),
    cast(600_000, 2, 22, 1),
    hit(600_500, 2, 3),
  ]

  it('Battle.start is the first event that is not state; its end and events stay', () => {
    const b = battle(events)
    expect(b.start).toBe(600_000)
    expect(b.events[0]?.t).toBe(1000)
  })

  it('a state-only recording keeps its first event', () => {
    expect(battle(events.slice(0, 3)).start).toBe(1000)
  })

  it('the fight windows are whole seconds of the server clock, the same however early the recording began', () => {
    const fight = (from: number) => {
      const list: AlbionEvent[] = [char(from, 2, 'Player1', 'Guild1'), char(from, 3, 'Player2', 'Guild2'), cast(from + 1, 2, 22, 1)]
      for (let t = 600_000; t < 610_000; t += 200) list.push(hit(t, 2, 3))
      return fightWindows(buildWorld(battle(list), gd, comp))
    }
    expect(fight(1000)).toEqual(fight(1450))
  })
})
