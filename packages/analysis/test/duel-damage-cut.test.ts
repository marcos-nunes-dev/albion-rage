// 2026-12-25 review (D1, Marcos: "calcular o corte dos dois lados"): the role duel's "Dano por min na luta" left out
// the time under an enemy's damage cut only for our players (the breakdown is ours only), so theirs were divided by
// their whole time and the duel leaned our way. The series carries both sides' cut, and combining fights places it.

import type { AlbionEvent, RecordingSegment } from '@ang/albion'
import { createGameData } from '@ang/game-data'
import { describe, expect, it } from 'vitest'
import { analyzeBattles, combineFights, parseComp } from '../src'

const gd = createGameData({
  codes: { events: {}, operations: {} },
  spells: { 10: ['FIRE_BOLT', 2, ''], 11: ['HEAL_WAVE', 10, ''], 12: ['CHARIOT_BARREL_EFFECT', 0, ''] },
  items: { 7: ['T8_MAIN_FIRESTAFF', 'Fire Staff'] },
  weaponSpells: {},
  spellEffects: {} as never,
  itemSpells: {},
  damageDown: { CHARIOT_BARREL_EFFECT: [0.4, 6] },
  meta: { version: 'test' } as never,
})
const comp = parseComp({ guilds: ['OURS'], attack: { anchorRole: 'x', roles: [] } })
const at = (tick: number) => ({ ts: tick + 1000, tick })
const char = (objectId: number, name: string, guild: string) =>
  ({ ...at(10), type: 'character', objectId, guid: null, name, guild, alliance: '', equipment: [7], loadout: [10, 11] }) as AlbionEvent
const hit = (tick: number, causer: number, target: number) =>
  ({ ...at(tick), type: 'health', target, causer, change: -100, newHealth: 1000, effectType: 1, effectOrigin: 2, spell: 10 }) as AlbionEvent
const effects = (tick: number, objectId: number, spells: number[]) => ({ ...at(tick), type: 'effects', objectId, spells }) as AlbionEvent
const segment = (events: AlbionEvent[]): RecordingSegment => ({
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
  events: [...events].sort((a, b) => (a as { tick: number }).tick - (b as { tick: number }).tick),
  raw: [],
})

function fight() {
  const events: AlbionEvent[] = [char(1, 'Rec', 'OURS'), char(2, 'Mate', 'OURS'), char(3, 'Foe', 'THEIRS'), char(4, 'Foe2', 'THEIRS')]
  // both sides trade hits for 20 s
  for (let t = 1000; t <= 21_000; t += 1000) events.push(hit(t, 1, 3), hit(t + 100, 3, 1), hit(t + 200, 2, 4), hit(t + 300, 4, 2))
  // a Tower Chariot's barrel on one of theirs and on one of ours, 6 s each (-40%: 2.4 s lost)
  events.push(effects(5000, 3, [12]), effects(11_500, 3, []), effects(5000, 1, [12]), effects(11_500, 1, []))
  return analyzeBattles([segment(events)], gd, comp).report
}

describe('the damage cut of both sides (role duel)', () => {
  it('the series has the time an enemy cut took from players of either side', () => {
    const battle = fight().battles[0]
    const cut = battle?.series?.damageCut
    expect(cut?.Foe?.lostS).toBe(2)
    expect(cut?.Foe?.lost).toHaveLength(1)
    expect(cut?.Foe?.lost[0]?.[2]).toBe(0.4)
    // ours: the same reading as the breakdown's
    expect(cut?.Rec?.lostS).toBe(battle?.breakdowns?.Rec?.damageCut?.lostS)
    expect(cut?.Rec?.lost).toEqual(battle?.breakdowns?.Rec?.damageCut?.lost)
    // no cut, no entry
    expect(cut?.Foe2).toBeUndefined()
  })

  it('several fights read as one keep each fight’s cut, its stretches on the combined clock', () => {
    const one = fight()
    const both = combineFights([
      { id: 'a', report: one },
      { id: 'b', report: fight() },
    ])
    const cut = both?.battles[0]?.series?.damageCut?.Foe
    const single = one.battles[0]?.series?.damageCut?.Foe
    expect(cut?.lostS).toBe(2 * (single?.lostS ?? 0))
    expect(cut?.lost).toHaveLength(2)
    const part = both?.battles[0]?.parts?.[1]
    // the second fight's stretch moved by where that fight sits
    expect(cut?.lost[1]?.[0]).toBeGreaterThan(cut?.lost[0]?.[0] ?? 0)
    expect(part?.offsetS).toBeGreaterThan(0)
  })
})
