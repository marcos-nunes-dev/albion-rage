// 2026-12-25 review (albion-expert): the player's page charged what the player could not have done.
//  - J1: "Em perigo em N engages... usou defensiva, poção ou bota em M" counted engages with every defensive on
//    cooldown, or held in a stun through it (beside a death note saying "defensivas em recarga");
//  - J2: "Chegou a X% de vida... com a poção pronta e não tomou" at the very moment of the death (the Died event comes
//    a few ms before the hit that kills);
//  - J3: a battle mount's rider read "longe da ação... a pé" and "Sem nenhuma skill" for the phases they fought on it.

import type { AlbionEvent, RecordingSegment } from '@ang/albion'
import type { GameData } from '@ang/game-data'
import { createGameData } from '@ang/game-data'
import { describe, expect, it } from 'vitest'
import { buildWorld, mergeSegments, parseComp, playerBreakdowns } from '../src'
import type { PhaseEvaluation } from '../src/evaluate/types'
import type { World } from '../src/world'

const gd = createGameData({
  codes: { events: {}, operations: {} },
  spells: {
    10: ['FIRE_BOLT', 2, ''],
    11: ['HEAL_WAVE', 10, ''],
    12: ['BIG_HEAL', 30, ''],
    20: ['ARMOR_SHIELD', 30, ''],
    30: ['STUN_BOLT', 2, ''],
  },
  items: { 7: ['T8_MAIN_HOLYSTAFF', 'Holy Staff'] },
  weaponSpells: {},
  spellEffects: { STUN_BOLT: { t: 'unit', cc: [['stun', 5]] } } as never,
  itemSpells: {},
  meta: { version: 'test' } as never,
})
const comp = parseComp({ guilds: ['OURS'], attack: { anchorRole: 'x', roles: [] } })
const at = (tick: number) => ({ ts: tick + 1000, tick })
// Q 10, W 11, E 12, chest (R) 20; no helmet, boots nor potion
const char = (objectId: number, name: string, guild: string) =>
  ({
    ...at(10),
    type: 'character',
    objectId,
    guid: null,
    name,
    guild,
    alliance: '',
    equipment: [7],
    loadout: [10, 11, 12, 20],
  }) as AlbionEvent
const health = (tick: number, causer: number, target: number, change: number, spell: number) =>
  ({ ...at(tick), type: 'health', target, causer, change, newHealth: null, effectType: 1, effectOrigin: 2, spell }) as AlbionEvent
const cast = (tick: number, caster: number, spell: number, seq: number, kind = 'spell', targetObject: number | null = null) =>
  ({ ...at(tick), type: 'cast', kind, caster, spell, seq, target: null, targetObject }) as AlbionEvent

function world(events: AlbionEvent[], data: GameData = gd): World {
  // the recorder seen moving from the segment's start: the stay starts there (Battle.start skips the state events)
  events = [{ ...at(10), type: 'presence', objectId: 1 } as AlbionEvent, ...events]
  events.sort((a, b) => (a as { tick: number }).tick - (b as { tick: number }).tick)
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
      end: 90_000,
      clock: { offset: 1000, samples: 1, jitter: 0 },
      stats: { messages: 0, events: events.length, anomalies: {}, retransmissions: 0, fragmentsDropped: 0, decodeErrors: 0 },
    },
    events,
    raw: [],
  }
  return buildWorld(mergeSegments([segment])[0] as NonNullable<ReturnType<typeof mergeSegments>[number]>, data, comp)
}

/** The two sides trade hits from 10 s to 80 s. */
function trading(): AlbionEvent[] {
  const events: AlbionEvent[] = [char(1, 'Rec', 'OURS'), char(2, 'Foe', 'THEIRS')]
  for (let t = 10_000; t <= 80_000; t += 250) events.push(health(t, 2, 1, -50, 10), health(t + 100, 1, 2, -40, 10))
  return events
}

/** An enemy engage at `t` (seconds from the segment's start) in which Rec was in danger and pressed nothing. */
function engage(w: World, t: number): PhaseEvaluation {
  const start = w.battle.start + t * 1000
  return {
    phase: { start, end: start + 4000 },
    attack: null,
    defense: {
      enemyStart: start,
      // the reactions' window (defense.ts survivalEnd), the one 'could act in it' reads
      survivalUntil: start + 4000,
      survival: [{ player: w.players.get('Rec'), hit: true, pressed: true, actions: [], died: false, knockedDown: false, fall: null }],
      help: { helpers: [], aided: new Map() },
      results: [],
      ourPlayersHit: 1,
      stoppers: { did: [], could: [] },
    },
  } as unknown as PhaseEvaluation
}

describe('engages in danger count only when something could answer them (J1)', () => {
  it('an engage with every defensive on cooldown is not one they could have reacted in', () => {
    // the chest skill pressed at 22 s: on cooldown (30 s) through the engage at 30 s, ready again for the one at 70 s
    const w = world([...trading(), cast(22_000 - 1000, 1, 20, 1)])
    const b = playerBreakdowns(w, gd, 3000, [engage(w, 30 - 1), engage(w, 70 - 1)]).Rec
    expect(b?.engages.pressed).toBe(1)
    expect(b?.engages.pressedReacted).toBe(0)
  })

  it('an engage spent stunned is not one either', () => {
    // a 5 s stun from 69.9 s: the whole engage at 70 s held, the chest ready but nothing could be cast
    const w = world([...trading(), cast(69_900 - 1000, 2, 30, 1, 'hit', 1)])
    const b = playerBreakdowns(w, gd, 3000, [engage(w, 70 - 1), engage(w, 50 - 1)]).Rec
    expect(b?.engages.pressed).toBe(1)
  })
})

describe('low health with the potion ready, at the very death (J2)', () => {
  const potionGd = createGameData({
    codes: { events: {}, operations: {} },
    spells: { 10: ['FIRE_BOLT', 2, ''], 40: ['POTION_HEAL_P5', 60, ''] },
    items: { 7: ['T8_MAIN_HOLYSTAFF', 'Holy Staff'] },
    weaponSpells: {},
    spellEffects: {} as never,
    itemSpells: {},
    meta: { version: 'test' } as never,
  })
  // Q 10 and a healing potion (slot 12)
  const withPotion = (objectId: number, name: string, guild: string) =>
    ({ ...char(objectId, name, guild), loadout: [10, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 40] }) as AlbionEvent
  const low = (tick: number, newHealth: number) =>
    ({
      ...at(tick),
      type: 'health',
      target: 1,
      causer: 2,
      change: -300,
      newHealth,
      effectType: 1,
      effectOrigin: 2,
      spell: 10,
    }) as AlbionEvent
  const died = (tick: number) =>
    ({
      ...at(tick),
      type: 'death',
      victim: 1,
      victimName: 'Rec',
      victimGuild: 'OURS',
      killer: 2,
      killerName: 'Foe',
      killerGuild: 'THEIRS',
    }) as AlbionEvent
  const lowHealth = (events: AlbionEvent[]) => {
    const all: AlbionEvent[] = [
      withPotion(1, 'Rec', 'OURS'),
      withPotion(2, 'Foe', 'THEIRS'),
      { ...at(10), type: 'hitPoints', objectId: 1, current: 1000, max: 1000 } as AlbionEvent,
      ...events,
    ]
    for (let t = 10_000; t <= 85_000; t += 250) all.push(health(t + 100, 1, 2, -40, 10))
    return playerBreakdowns(world(all, potionGd), potionGd, 3000).Rec?.lowHealth
  }

  it('the hit that kills, arriving just after the Died event, is no "poção pronta e não tomou"', () => {
    expect(lowHealth([died(75_000), low(75_040, 150)])).toEqual([])
  })

  it('low health well before the death still is', () => {
    expect(lowHealth([low(68_000, 150), died(75_000)])).toHaveLength(1)
  })

  // 2026-12-25 review: one rule for "could act" (control.ts couldAct) asks 1,5 s free in the fall; a fall shorter than
  // that is a burst with no CC on them, never "Morreu sob CC"
  it('a fall under FREE_MIN_MS with no CC on them is a burst, not "sob CC"', () => {
    const all: AlbionEvent[] = [
      withPotion(1, 'Rec', 'OURS'),
      withPotion(2, 'Foe', 'THEIRS'),
      { ...at(10), type: 'hitPoints', objectId: 1, current: 1000, max: 1000 } as AlbionEvent,
      low(74_000, 800),
      died(75_000),
    ]
    for (let t = 10_000; t <= 85_000; t += 250) all.push(health(t + 100, 1, 2, -40, 10))
    const deaths = playerBreakdowns(world(all, potionGd), potionGd, 3000).Rec?.deaths
    expect(deaths?.map((d) => [d.fallS, d.controlled])).toEqual([[1, false]])
  })
})

describe("a battle mount's rider (J3)", () => {
  const mountGd = createGameData({
    codes: { events: {}, operations: {} },
    spells: { 10: ['FIRE_BOLT', 2, ''], 20: ['MOUNTSPELL_CHARIOT_CONSTANTBUFF', 3, ''] },
    items: { 1: ['T7_MAIN_FIRESTAFF', 'Fire Staff'], 2: ['UNIQUE_MOUNT_TOWER_CHARIOT_SILVER', 'Chariot'] },
    weaponSpells: {},
    spellEffects: {} as never,
    itemSpells: {},
    battleMounts: { UNIQUE_MOUNT_TOWER_CHARIOT_SILVER: ['MOUNTSPELL_CHARIOT_CONSTANTBUFF'] },
    meta: { version: 'test' } as never,
  })
  const rider = (objectId: number, name: string, guild: string, mount: number) =>
    ({ ...char(objectId, name, guild), equipment: [1, 0, 0, 0, 0, 0, 0, mount, 0, 0], loadout: [10] }) as AlbionEvent
  const mounted = (tick: number, on: boolean) => ({ ...at(tick), type: 'mounted', objectId: 1, mounted: on }) as AlbionEvent

  // Mate and Foe trade from 10 s to 80 s; Rec (the recorder) pilots a chariot from 5 s to 78 s, casting its buff at
  // 12-20 s and 70-74 s and nothing between
  function ride(): World {
    const events: AlbionEvent[] = [rider(1, 'Rec', 'OURS', 2), rider(3, 'Mate', 'OURS', 0), rider(2, 'Foe', 'THEIRS', 0)]
    events.push(mounted(5000, true), mounted(78_000, false))
    for (let t = 10_000; t <= 80_000; t += 250) events.push(health(t, 2, 3, -50, 10), health(t + 100, 3, 2, -40, 10))
    for (const t of [12_000, 14_000, 16_000, 18_000, 20_000, 70_000, 72_000, 74_000]) events.push(cast(t, 1, 20, t))
    return world(events, mountGd)
  }

  it('the time on the battle mount is no "longe da ação... a pé"', () => {
    expect(playerBreakdowns(ride(), mountGd, 3000).Rec?.away).toEqual([])
  })

  it('a phase their verdict read "Montaria de batalha" is no "Sem nenhuma skill"', () => {
    const w = ride()
    const start = w.battle.start + 40_000
    const ev = {
      phase: { start, end: start + 4000 },
      attack: { results: [{ player: w.players.get('Rec'), status: 'battleMount' }] },
      defense: null,
    } as unknown as PhaseEvaluation
    expect(playerBreakdowns(w, mountGd, 3000, [ev]).Rec?.quietPhases).toEqual({ quiet: 0, of: 0 })
  })
})
