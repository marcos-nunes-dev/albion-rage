// Minimal cases for rule modules that had none of their own: what cleanses and purges (cleanse.ts), which
// defenses hold an engage for the others (defense-scope.ts), the players' numbers (metrics.ts) and who is
// in the report at all (report.ts inFight / FIGHTING_GUILD).

import type { AlbionEvent, RecordingSegment } from '@ang/albion'
import { createGameData } from '@ang/game-data'
import { describe, expect, it } from 'vitest'
import { analyzeBattles, buildWorld, computeMetrics, inFight, mergeSegments, parseComp, protectsTeam } from '../src'
import { cleansedSomething, isCleanse, isPurge, purgedSomething } from '../src/cleanse'

const gd = createGameData({
  codes: { events: {}, operations: {} },
  spells: { 10: ['FIRE_BOLT', 2, ''], 11: ['HEAL_WAVE', 10, ''] },
  items: { 7: ['T8_MAIN_FIRESTAFF', 'Fire Staff'] },
  weaponSpells: {},
  spellEffects: {} as never,
  itemSpells: {},
  meta: { version: 'test' } as never,
})
const comp = parseComp({ guilds: ['OURS'], attack: { anchorRole: 'x', roles: [] } })
const at = (tick: number) => ({ ts: tick + 1000, tick })
const char = (objectId: number, name: string, guild: string) =>
  ({ ...at(10), type: 'character', objectId, guid: null, name, guild, alliance: '', equipment: [7], loadout: [10, 11] }) as AlbionEvent
const health = (tick: number, causer: number, target: number, change: number, opts: { newHealth?: number; origin?: number } = {}) =>
  ({
    ...at(tick),
    type: 'health',
    target,
    causer,
    change,
    newHealth: opts.newHealth ?? null,
    effectType: 1,
    effectOrigin: opts.origin ?? 2,
    spell: change > 0 ? 11 : 10,
  }) as AlbionEvent
const died = (tick: number, victim: number, victimName: string, killer: number, killerName: string) =>
  ({ ...at(tick), type: 'death', victim, victimName, victimGuild: 'THEIRS', killer, killerName, killerGuild: 'OURS' }) as AlbionEvent
const killed = (tick: number, killer: number, victim: number, victimName: string) =>
  ({ ...at(tick), type: 'kill', killer, victim, victimName }) as AlbionEvent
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
    end: 120_000,
    clock: { offset: 1000, samples: 1, jitter: 0 },
    stats: { messages: 0, events: events.length, anomalies: {}, retransmissions: 0, fragmentsDropped: 0, decodeErrors: 0 },
  },
  events: [...events].sort((a, b) => (a as { tick: number }).tick - (b as { tick: number }).tick),
  raw: [],
})

describe('cleanses and purges (cleanse.ts)', () => {
  it('a cleanse puts the game CLEANSE on allies, or takes damage effects off them; a purge takes buffs off enemies', () => {
    expect(['CLEANSESPEED2', 'SELF_CLEANSE', 'CLEANSEHEAL', 'EMERGENCY_SHIELD', 'HOLY_ULTIMATE'].map(isCleanse)).toEqual([
      true,
      true,
      true,
      true,
      true,
    ])
    expect(['FIRE_BOLT', 'REFLECTAREA'].map(isCleanse)).toEqual([false, false])
    expect(['PURGE', 'PURGE_BUFFS', 'PURGE_DAMAGESHIELD_AREA', 'PURIFYING_SMOKE_PURGE'].map(isPurge)).toEqual([true, true, true, true])
    // Sanctify removes ground areas and heals: it takes no buff off anyone
    expect(isPurge('HOLY_DISPEL')).toBe(false)
  })

  it('one that served: the game put its effect on someone (something was there to take off)', () => {
    expect(cleansedSomething('CLEANSE_EFFECT')).toBe(true)
    expect(cleansedSomething('CLEANSE')).toBe(false)
    expect(['PURGE_EFFECT', 'PURGE_BUFFS_EFFECT', 'PURGE_MOVEMENTBUFFS_EFFECT'].map(purgedSomething)).toEqual([true, true, true])
    expect(['PURGE', 'PURGE_BUFFS', 'PURGE_EFFECT_AREA'].map(purgedSomething)).toEqual([false, false, false])
  })
})

describe('defenses for the group or for oneself (defense-scope.ts)', () => {
  it('a group defense (and its follow-ups) holds an engage for the others; a personal one does not', () => {
    expect(['REFLECTAREA', 'REFLECTAREA_EFFECT', 'GUARDRUNE', 'HOLY_ULTIMATE', 'SELF_CLEANSE'].map(protectsTeam)).toEqual([
      true,
      true,
      true,
      true,
      true,
    ])
    // Purity's knockback around its user, Dragonslayer's CC immunity: the user only
    expect(['PURITY', 'DRAGONSLAYER_CC_IMMUNITY', 'FIRE_BOLT'].map(protectsTeam)).toEqual([false, false, false])
    // a name that only starts like a group one is not it
    expect(protectsTeam('VOIDWALKER')).toBe(false)
  })
})

describe("the players' numbers (metrics.ts)", () => {
  // Rec and Mate (OURS) against Foe and Foe2 (THEIRS)
  const people = [char(1, 'Rec', 'OURS'), char(2, 'Mate', 'OURS'), char(3, 'Foe', 'THEIRS'), char(4, 'Foe2', 'THEIRS')]
  const metricsOf = (events: AlbionEvent[]) => {
    const battle = mergeSegments([segment([...people, ...events])])[0]
    if (!battle) throw new Error('no battle')
    return computeMetrics(buildWorld(battle, gd, comp), gd, 3000)
  }

  it('damage dealt counts only the other side; friendly fire and reflected damage are taken, not dealt', () => {
    const m = metricsOf([
      health(1000, 1, 3, -100),
      // Rec hits Mate (a splash on an ally)
      health(1100, 1, 2, -50),
      // Foe's Demon Armor reflects on Rec: Foe is not its dealer
      health(1200, 3, 1, -70, { origin: 6 }),
    ])
    expect(m.get('Rec')).toMatchObject({ damageToPlayers: 100, damageTaken: 70, reflectTaken: 70, damageFromOpponents: 70 })
    expect(m.get('Mate')).toMatchObject({ damageTaken: 50, damageFromOpponents: 0 })
    expect(m.get('Foe')).toMatchObject({ damageToPlayers: 0, damageTaken: 100, damageFromOpponents: 100 })
  })

  it('healing counts what really came back; the rest is overheal', () => {
    // Rec's health is known (900 after the hit); Mate heals 300 and Rec ends at 1000: 100 healed, 200 over
    const m = metricsOf([health(1000, 3, 1, -100, { newHealth: 900 }), health(2000, 2, 1, 300, { newHealth: 1000 })])
    expect(m.get('Mate')).toMatchObject({ healing: 100, overhealing: 200 })
  })

  it('a kill is counted once, whether the game sent its kill, its death or both', () => {
    const m = metricsOf([
      health(1000, 1, 3, -100),
      // Foe: both messages; Foe2: only the kill
      killed(5000, 1, 3, 'Foe'),
      died(5000, 3, 'Foe', 1, 'Rec'),
      killed(9000, 2, 4, 'Foe2'),
    ])
    expect(m.get('Rec')?.kills).toBe(1)
    expect(m.get('Mate')?.kills).toBe(1)
    expect(m.get('Foe')?.deaths).toBe(1)
  })
})

describe('who is in the report (report.ts inFight, FIGHTING_GUILD)', () => {
  it('who fought stays; an idle player of a guild that fought stays, marked idle; who only passed by leaves', () => {
    const events = [
      ...people(),
      char(5, 'Afk', 'OURS'),
      char(6, 'Gatherer', 'LONERS'),
      char(7, 'Nobody', ''),
      // OURS fights THEIRS: two of OURS active (FIGHTING_GUILD), Afk does nothing
      health(1000, 1, 3, -100),
      health(1500, 2, 4, -100),
      health(2000, 3, 1, -80),
    ]
    const { report } = analyzeBattles([segment(events)], gd, comp)
    const players = report.battles.flatMap((b) => b.players)
    expect(players.map((p) => p.name).sort()).toEqual(['Afk', 'Foe', 'Foe2', 'Mate', 'Rec'])
    expect(players.find((p) => p.name === 'Afk')?.fought).toBe(false)
    expect(players.find((p) => p.name === 'Mate')?.fought).toBe(true)
  })

  it('taking part is any exchange with the other side, healing, CC, a fall', () => {
    expect(inFight(undefined)).toBe(false)
    expect(inFight({})).toBe(false)
    expect(inFight({ damageFromOpponents: 1 })).toBe(true)
    expect(inFight({ overhealing: 5 })).toBe(true)
    expect(inFight({ ccReceivedSeconds: 1 })).toBe(true)
    expect(inFight({ knockedDown: 1 })).toBe(true)
    // damage to mobs is not the fight
    expect(inFight({ damageToMobs: 500 })).toBe(false)
  })

  function people(): AlbionEvent[] {
    return [char(1, 'Rec', 'OURS'), char(2, 'Mate', 'OURS'), char(3, 'Foe', 'THEIRS'), char(4, 'Foe2', 'THEIRS')]
  }
})
