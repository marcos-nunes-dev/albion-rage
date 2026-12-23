import type { AlbionEvent, RecordingSegment } from '@ang/albion'
import { createGameData } from '@ang/game-data'
import { describe, expect, it } from 'vitest'
import { buildWorld, mergeSegments, onlyBoostsCooldowns, parseComp, playerBreakdowns, stageRecast } from '../src'

// 2026-12-23 audit: a multi-stage E read with its first stage's recast (0: "pronta e parada" while on cooldown), an
// Assassin Hood counted as a defensive left at a death, and a support's area on the allies the dive did not reach
// counted as no help ("ajudou em 0 de 1" beside their own defense "ok").

const gd = createGameData({
  codes: { events: {}, operations: {} },
  spells: {
    10: ['FIRE_BOLT', 2, ''],
    11: ['FROST_NOVA', 15, ''],
    20: ['BLOOD_BLADE', 0, ''],
    21: ['BLOOD_BLADE_MULTI', 0, ''],
    22: ['BLOOD_BLADE_MULTI2', 20, ''],
    23: ['HOLYSHIELD', 0, ''],
    24: ['HOLYSHIELD_MULTI', 25, ''],
    25: ['HAMSTRINGSWORD', 6, ''],
    26: ['HAMSTRINGSWORD_MULTI', 0, ''],
    30: ['SUMMONER_CD_REDUCTION', 40, ''],
    31: ['BLOCK', 40, ''],
    40: ['OATH_AREA', 30, ''],
    41: ['OATH_AREA_EFFECT', 0, ''],
  },
  items: { 7: ['T8_MAIN_DAGGER', 'Dagger'], 8: ['T8_MAIN_ARCANESTAFF', 'Arcane Staff'] },
  weaponSpells: {},
  spellEffects: {
    SUMMONER_CD_REDUCTION: { t: 'self', haste: [[0.8, 3, 'self']] },
    BLOCK: { t: 'self' },
    OATH_AREA: { t: 'ground', a: true },
  } as never,
  itemSpells: {},
  meta: { version: 'test' } as never,
})
const comp = parseComp({ guilds: ['Guild1'], attack: { anchorRole: 'x', roles: [] } })
const at = (tick: number) => ({ ts: tick + 1000, tick })
const loadoutOf = (slots: Record<number, number>) => Array.from({ length: 14 }, (_, i) => slots[i] ?? -1)
const char = (objectId: number, name: string, guild: string, loadout: number[] = loadoutOf({ 0: 10, 1: 11 }), item = 7) =>
  ({ ...at(10), type: 'character', objectId, guid: null, name, guild, alliance: '', equipment: [item], loadout }) as AlbionEvent
const health = (tick: number, causer: number, target: number, change: number, spell: number) =>
  ({ ...at(tick), type: 'health', target, causer, change, newHealth: null, effectType: 1, effectOrigin: 2, spell }) as AlbionEvent
const cast = (tick: number, caster: number, spell: number, seq: number) =>
  ({ ...at(tick), type: 'cast', kind: 'spell', caster, spell, seq, target: null, targetObject: null }) as AlbionEvent

function world(events: AlbionEvent[]) {
  events.sort((a, b) => (a as { tick: number }).tick - (b as { tick: number }).tick)
  const segment: RecordingSegment = {
    meta: {
      format: 'ang-segment',
      version: 1,
      recorder: { name: 'Player1', guid: null, objectId: 1 },
      appVersion: 'test',
      gameDataVersion: 'test',
      server: 'srv',
      cluster: '0309',
      start: 0,
      end: 80_000,
      clock: { offset: 1000, samples: 1, jitter: 0 },
      stats: { messages: 0, events: events.length, anomalies: {}, retransmissions: 0, fragmentsDropped: 0, decodeErrors: 0 },
    },
    events,
    raw: [],
  }
  return buildWorld(mergeSegments([segment])[0] as NonNullable<ReturnType<typeof mergeSegments>[number]>, gd, comp)
}

describe("a multi-stage skill's recast", () => {
  const s = (name: string) => gd.spell(gd.spellIndex(name))
  it('is its stages’ from any stage, the unnumbered _MULTI included', () => {
    expect(stageRecast(gd, s('BLOOD_BLADE'))).toEqual({ recast: 20, more: true })
    expect(stageRecast(gd, s('BLOOD_BLADE_MULTI'))).toEqual({ recast: 20, more: true })
    expect(stageRecast(gd, s('BLOOD_BLADE_MULTI2'))).toEqual({ recast: 20, more: false })
    expect(stageRecast(gd, s('HOLYSHIELD'))).toEqual({ recast: 25, more: true })
    // the first stage's recast when the last's is 0
    expect(stageRecast(gd, s('HAMSTRINGSWORD_MULTI'))).toEqual({ recast: 6, more: false })
    expect(stageRecast(gd, s('FIRE_BOLT'))).toEqual({ recast: 2, more: false })
  })

  it('keeps the E busy between its uses: used at each recast in contact, never "pronta e parada"', () => {
    // Player1's E (BLOOD_BLADE, then _MULTI and _MULTI2) every 20 s while trading hits with Player2 from 10 s to 70 s
    const events: AlbionEvent[] = [char(1, 'Player1', 'Guild1', loadoutOf({ 0: 10, 1: 11, 2: 20 })), char(2, 'Player2', 'Guild2')]
    for (let t = 10_000; t <= 70_000; t += 250) events.push(health(t, 2, 1, -20, 10), health(t + 100, 1, 2, -40, 20))
    let seq = 1
    for (const t of [10_000, 30_000, 50_000, 70_000])
      events.push(cast(t, 1, 20, seq++), cast(t + 1_300, 1, 21, seq++), cast(t + 1_900, 1, 22, seq++))
    const b = playerBreakdowns(world(events), gd, 3000).Player1
    const e = b?.slots.find((x) => x.key === 'E')
    expect(e?.recastS).toBe(20)
    expect(e?.damage).toBeGreaterThan(0)
    expect(e?.idleS).toBe(0)
    expect(b?.notes.some((n) => n.text.includes('pronta e parada'))).toBe(false)
  })
})

describe('a death with only a cooldown boost ready', () => {
  const dies = (head: number) => {
    const events: AlbionEvent[] = [char(1, 'Player1', 'Guild1', loadoutOf({ 0: 10, 1: 11, 4: head })), char(2, 'Player2', 'Guild2')]
    for (let t = 10_000; t <= 45_000; t += 250) events.push(health(t, 2, 1, -20, 10), health(t + 100, 1, 2, -40, 10))
    events.push({
      ...at(45_100),
      tickEstimated: true,
      type: 'death',
      victim: 1,
      victimName: 'Player1',
      victimGuild: 'Guild1',
      killer: 2,
      killerName: 'Player2',
      killerGuild: 'Guild2',
    } as AlbionEvent)
    return playerBreakdowns(world(events), gd, 3000).Player1
  }

  it('the Assassin Hood only speeds cooldowns: never "disponível"', () => {
    expect(onlyBoostsCooldowns(gd, 'SUMMONER_CD_REDUCTION')).toBe(true)
    expect(onlyBoostsCooldowns(gd, 'BLOCK')).toBe(false)
    const b = dies(30)
    expect(b?.deaths[0]?.ready).toEqual([])
    expect(b?.notes.some((n) => n.tone === 'bad' && n.text.includes('disponível'))).toBe(false)
  })

  it('a head that protects, ready and unused, still is', () => {
    expect(dies(31)?.deaths[0]?.ready).toEqual(['D'])
  })
})
