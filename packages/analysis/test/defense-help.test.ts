import type { AlbionEvent, RecordingSegment } from '@ang/albion'
import { createGameData } from '@ang/game-data'
import { describe, expect, it } from 'vitest'
import { type Burst, buildWorld, defenseHelp, mergeSegments, parseComp } from '../src'

// Characterization of who helped whom in an enemy engage (defense-help.ts): its speed was reworked
// (2026-12-10, a 213-player fight spent 55% of its analysis here), its output must not move.
const gd = createGameData({
  codes: { events: {}, operations: {} },
  spells: { 10: ['FIRE_BOLT', 2, ''], 11: ['HEAL_WAVE', 10, ''], 12: ['BIG_HEAL', 30, ''] },
  items: { 7: ['T8_MAIN_HOLYSTAFF', 'Holy Staff'] },
  weaponSpells: {},
  spellEffects: {} as never,
  itemSpells: {},
  meta: { version: 'test' } as never,
})
const comp = parseComp({ guilds: ['OURS'], attack: { anchorRole: 'x', roles: [] } })
const at = (tick: number) => ({ ts: tick + 1000, tick })
const char = (objectId: number, name: string, guild: string) =>
  ({ ...at(10), type: 'character', objectId, guid: null, name, guild, alliance: '', equipment: [7], loadout: [10, 11, 12] }) as AlbionEvent
const health = (tick: number, causer: number, target: number, change: number, spell: number) =>
  ({ ...at(tick), type: 'health', target, causer, change, newHealth: null, effectType: 1, effectOrigin: 2, spell }) as AlbionEvent
const cast = (tick: number, caster: number, spell: number, seq: number) =>
  ({ ...at(tick), type: 'cast', kind: 'spell', caster, spell, seq, target: null, targetObject: null }) as AlbionEvent

describe("an engage's help", () => {
  // Foe dives Mate and Mate2 from 18 s; Healer heals both with W (used at 2 s, again at 20 s and 31 s)
  const events: AlbionEvent[] = [char(1, 'Healer', 'OURS'), char(2, 'Mate', 'OURS'), char(3, 'Mate2', 'OURS'), char(9, 'Foe', 'THEIRS')]
  for (let t = 18_000; t <= 34_000; t += 250) events.push(health(t, 9, 2, -60, 10), health(t + 50, 9, 3, -40, 10))
  for (const t of [2_000, 20_000, 31_000]) events.push(cast(t, 1, 11, t), health(t + 300, 1, 2, 400, 11), health(t + 400, 1, 3, 250, 11))
  events.sort((a, b) => (a as { tick: number }).tick - (b as { tick: number }).tick)
  const segment: RecordingSegment = {
    meta: {
      format: 'ang-segment',
      version: 1,
      recorder: { name: 'Healer', guid: null, objectId: 1 },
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
  const world = buildWorld(mergeSegments([segment])[0] as NonNullable<ReturnType<typeof mergeSegments>[number]>, gd, comp)
  const burst = { side: 'theirs', start: 18_000, end: 22_000, actions: [] } as unknown as Burst

  it('says who healed whom, when, and when the skill was ready', () => {
    const help = defenseHelp(burst, world, gd, 34_000, new Map(), new Set(['Mate', 'Mate2']))
    expect(help.helpers.map((h) => ({ name: h.player.name, healing: h.healing, overheal: h.overheal }))).toMatchSnapshot()
    expect(Object.fromEntries(help.received)).toMatchSnapshot()
    expect(Object.fromEntries(help.timeline)).toMatchSnapshot()
  })
})
