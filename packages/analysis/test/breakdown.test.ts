import type { AlbionEvent, RecordingSegment } from '@ang/albion'
import { createGameData } from '@ang/game-data'
import { describe, expect, it } from 'vitest'
import { buildWorld, fightWindows, mergeSegments, parseComp, playerBreakdowns } from '../src'

const gd = createGameData({
  codes: { events: {}, operations: {} },
  spells: { 10: ['FIRE_BOLT', 2, ''], 11: ['HEAL_WAVE', 10, ''], 12: ['BIG_HEAL', 30, ''] },
  items: {},
  weaponSpells: {},
  spellEffects: {} as never,
  itemSpells: {},
  meta: { version: 'test' } as never,
})
const comp = parseComp({ guilds: ['OURS'], attack: { anchorRole: 'x', roles: [] } })
const at = (tick: number) => ({ ts: tick + 1000, tick })
// loadout by slot: Q 10, W 11, E 12
const char = (objectId: number, name: string, guild: string) =>
  ({ ...at(10), type: 'character', objectId, guid: null, name, guild, alliance: '', equipment: [], loadout: [10, 11, 12] }) as AlbionEvent
const health = (tick: number, causer: number, target: number, change: number, spell: number) =>
  ({ ...at(tick), type: 'health', target, causer, change, newHealth: 100, effectType: 1, effectOrigin: 2, spell }) as AlbionEvent
const cast = (tick: number, caster: number, spell: number, seq: number) =>
  ({ ...at(tick), type: 'cast', kind: 'spell', caster, spell, seq, target: null, targetObject: null }) as AlbionEvent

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
      end: 60_000,
      clock: { offset: 1000, samples: 1, jitter: 0 },
      stats: { messages: 0, events: events.length, anomalies: {}, retransmissions: 0, fragmentsDropped: 0, decodeErrors: 0 },
    },
    events,
    raw: [],
  }
  return buildWorld(mergeSegments([segment])[0] as NonNullable<ReturnType<typeof mergeSegments>[number]>, gd, comp)
}

describe('a player over the fight', () => {
  // the two sides trade damage from 10 s to 40 s (several hits a second); Rec heals once with W at 12 s
  const events: AlbionEvent[] = [char(1, 'Rec', 'OURS'), char(2, 'Foe', 'THEIRS')]
  for (let t = 10_000; t <= 40_000; t += 250) events.push(health(t, 2, 1, -50, 10), health(t + 100, 1, 2, -40, 10))
  events.push(cast(12_000, 1, 11, 1), health(12_200, 1, 1, 300, 11))
  events.sort((a, b) => (a as { tick: number }).tick - (b as { tick: number }).tick)
  const w = world(events)

  it('finds when the sides were fighting', () => {
    const [win] = fightWindows(w)
    expect(win?.[0]).toBeLessThanOrEqual(w.battle.start + 10_000)
    expect(win?.[1]).toBeGreaterThanOrEqual(w.battle.start + 40_000)
  })

  it('breaks down only our players, with the time a skill sat ready and unused', () => {
    const all = playerBreakdowns(w, gd, 3000)
    expect(Object.keys(all)).toEqual(['Rec'])
    const b = all.Rec
    expect(b?.source).toBe('app')
    const heal = b?.slots.find((s) => s.key === 'W')
    expect(heal?.uses).toHaveLength(1)
    expect(heal?.healing).toBeGreaterThan(0)
    // back at 22 s, the fight goes on to ~42 s: about 20 s ready and unused, two uses that fit
    expect(heal?.idleS).toBeGreaterThanOrEqual(18)
    expect(heal?.missed).toBe(2)
    // the Q is a filler: idle time, never "uses that fit"
    expect(b?.slots.find((s) => s.key === 'Q')?.missed).toBe(0)
    expect(b?.totals.taken).toBeGreaterThan(0)
    expect(b?.notes.some((n) => n.includes('pronta sem uso'))).toBe(true)
  })
})
