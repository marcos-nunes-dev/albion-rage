import type { AlbionEvent, RecordingSegment } from '@ang/albion'
import { createGameData } from '@ang/game-data'
import { describe, expect, it } from 'vitest'
import {
  armedAt,
  BATTLE_MOUNT,
  battleMountAt,
  battleMountOf,
  battleMountRides,
  battleMountUnsure,
  battleMountWork,
  buildWorld,
  deadAt,
  defenseRolesHeld,
  dropGroup,
  fightingRole,
  healedBy,
  mergeSegments,
  mountSpans,
  type Player,
  parseComp,
  slotHeldElsewhere,
} from '../src'

const gd = createGameData({
  codes: { events: {}, operations: {} },
  spells: { 10: ['FROST_ULTIMATE', 0, ''] },
  items: {},
  weaponSpells: {},
  spellEffects: {},
  itemSpells: {},
  meta: { version: 'test' } as never,
})
const comp = parseComp({ guilds: ['OURS'], attack: { anchorRole: 'x', roles: [] } })

function battle(events: AlbionEvent[]) {
  const segment: RecordingSegment = {
    meta: {
      format: 'ang-segment',
      version: 1,
      recorder: { name: 'Rec', guid: null, objectId: 1 },
      appVersion: 'test',
      gameDataVersion: 'test',
      server: 'srv',
      cluster: '0309',
      start: 1000,
      end: 9000,
      clock: { offset: 1000, samples: 1, jitter: 0 },
      stats: { messages: 0, events: events.length, anomalies: {}, retransmissions: 0, fragmentsDropped: 0, decodeErrors: 0 },
    },
    events,
    raw: [],
  }
  return mergeSegments([segment])[0] as NonNullable<ReturnType<typeof mergeSegments>[number]>
}

const at = (tick: number) => ({ ts: tick + 1000, tick })
const foe = { ...at(100), type: 'character', objectId: 5, guid: null, name: 'Foe', guild: 'THEM', alliance: '', equipment: [], loadout: [] }
const hitOn = (target: number, tick: number) => ({
  ...at(tick),
  type: 'health',
  target,
  causer: 5,
  change: -300,
  newHealth: 100,
  effectType: 1,
  effectOrigin: 2,
  spell: 10,
})
const died = (victim: number, tick: number, name = 'Ally') => ({
  ...at(tick),
  type: 'death',
  victim,
  victimName: name,
  victimGuild: 'OURS',
  killer: 5,
  killerName: 'Foe',
  killerGuild: 'THEM',
})

describe('players already on screen when the recording started', () => {
  it('are named by their Died: the hits on them before the death count', () => {
    const w = buildWorld(battle([foe, hitOn(2, 500), hitOn(2, 600), died(2, 700)] as AlbionEvent[]), gd, comp)
    const onAlly = w.hits.filter((h) => h.targetEntity?.kind === 'player' && h.targetEntity.player.name === 'Ally')
    expect(onAlly).toHaveLength(2)
    expect(w.players.get('Ally')?.friendly).toBe(true)
  })

  it('an id a NewCharacter gave to someone else before the death is not renamed', () => {
    const other = { ...foe, ...at(200), objectId: 2, name: 'Other', guild: 'OURS' }
    const w = buildWorld(battle([foe, other, hitOn(2, 500), died(2, 700)] as AlbionEvent[]), gd, comp)
    expect(w.hits[0]?.targetEntity?.kind === 'player' && w.hits[0].targetEntity.player.name).toBe('Other')
  })
})

describe('a death no Died told (the recorder had died: 2026-12-28 audit)', () => {
  const ally = { ...foe, ...at(100), objectId: 2, name: 'Ally', guild: 'OURS', equipment: [7, 0, 0], loadout: [] }
  const lethal = (tick: number) => ({ ...hitOn(2, tick), change: -413, newHealth: null })
  const zeroed = (tick: number) => ({ ...at(tick), type: 'equipment', objectId: 2, equipment: [0, 0, 0], loadout: [] })
  const deaths = (events: unknown[]) => buildWorld(battle(events as AlbionEvent[]), gd, comp).marks.filter((m) => m.type === 'death')

  it('is the hit that left no health with the gear zeroed: its causer killed them', () => {
    const [d, ...rest] = deaths([foe, ally, hitOn(2, 400), lethal(500), zeroed(502)])
    expect(rest).toHaveLength(0)
    expect(d?.victimName).toBe('Ally')
    expect(d?.t).toBe(500)
    expect(d?.by?.kind === 'player' && d.by.player.name).toBe('Foe')
  })

  it('never beside its Died, nor from a lethal hit alone or zeroed gear alone', () => {
    expect(deaths([foe, ally, lethal(500), zeroed(502), died(2, 560)])).toHaveLength(1)
    expect(deaths([foe, ally, lethal(500)])).toHaveLength(0)
    expect(deaths([foe, ally, zeroed(502)])).toHaveLength(0)
    expect(deaths([foe, ally, lethal(500), zeroed(2600)])).toHaveLength(0)
  })
})

describe('the other side recording the same fight', () => {
  const segmentOf = (recorder: string, objectId: number, events: AlbionEvent[]): RecordingSegment => ({
    meta: {
      format: 'ang-segment',
      version: 1,
      recorder: { name: recorder, guid: null, objectId },
      appVersion: 'test',
      gameDataVersion: 'test',
      server: 'srv',
      cluster: '0309',
      start: 1000,
      end: 9000,
      clock: { offset: 1000, samples: 1, jitter: 0 },
      stats: { messages: 0, events: events.length, anomalies: {}, retransmissions: 0, fragmentsDropped: 0, decodeErrors: 0 },
    },
    events,
    raw: [],
  })
  const join = (objectId: number, name: string, guild: string) =>
    ({ ...at(50), type: 'join', objectId, guid: null, name, guild, alliance: '', cluster: '0309', position: null }) as AlbionEvent
  const char = (objectId: number, name: string) =>
    ({ ...at(70), type: 'character', objectId, guid: null, name, guild: '', alliance: '', equipment: [], loadout: [] }) as AlbionEvent
  const party = (names: string[]) =>
    ({ ...at(60), type: 'party', kind: 'joined', names, guids: names.map(() => '') }) as unknown as AlbionEvent

  it("their recorder and its party stay on their side (no comp side given: ours is the recorders' majority)", () => {
    const noSide = parseComp({ attack: { anchorRole: 'x', roles: [] } })
    const segments = [
      // Mate and FoeMate are guildless: only their party says which side they are on
      segmentOf('Rec', 1, [join(1, 'Rec', 'OURS'), party(['Rec', 'Mate']), char(8, 'Mate')]),
      segmentOf('Rec2', 2, [join(2, 'Rec2', 'OURS'), char(8, 'Mate')]),
      segmentOf('Foe', 5, [join(5, 'Foe', 'THEM'), party(['Foe', 'FoeMate']), char(9, 'FoeMate')]),
    ]
    const w = buildWorld(mergeSegments(segments)[0] as NonNullable<ReturnType<typeof mergeSegments>[number]>, gd, noSide)
    expect(['Rec', 'Rec2', 'Mate'].map((n) => w.players.get(n)?.friendly)).toEqual([true, true, true])
    expect(['Foe', 'FoeMate'].map((n) => w.players.get(n)?.friendly ?? false)).toEqual([false, false])
  })

  it('an allied guild recording with us (heals us, never hurts us) is ours; an enemy recorder is not', () => {
    const noSide = parseComp({ attack: { anchorRole: 'x', roles: [] } })
    const heal = (causer: number, target: number, tick: number, change = 200) =>
      ({ ...at(tick), type: 'health', target, causer, change, newHealth: 900, effectType: 1, effectOrigin: 2, spell: 10 }) as AlbionEvent
    const shared = (n: number) => [heal(3, 1, 300 + n), heal(3, 1, 400 + n), heal(3, 2, 500 + n), heal(1, 3, 600 + n)]
    const member = (objectId: number, name: string, guild: string) => ({ ...char(objectId, name), guild }) as AlbionEvent
    const foeChars = [member(5, 'Foe', 'THEM'), heal(5, 1, 700, -300)]
    const segments = [
      segmentOf('Rec', 1, [join(1, 'Rec', 'OURS'), member(2, 'Rec2', 'OURS'), member(3, 'Ally', 'FRIENDS'), ...shared(0), ...foeChars]),
      segmentOf('Rec2', 2, [join(2, 'Rec2', 'OURS'), member(1, 'Rec', 'OURS'), member(3, 'Ally', 'FRIENDS'), ...shared(0)]),
      segmentOf('Ally', 3, [join(3, 'Ally', 'FRIENDS'), member(1, 'Rec', 'OURS'), member(2, 'Rec2', 'OURS'), ...shared(0)]),
      segmentOf('Foe', 5, [join(5, 'Foe', 'THEM'), member(1, 'Rec', 'OURS'), heal(5, 1, 700, -300)]),
    ]
    const w = buildWorld(mergeSegments(segments)[0] as NonNullable<ReturnType<typeof mergeSegments>[number]>, gd, noSide)
    expect(['Rec', 'Rec2', 'Ally'].map((n) => w.players.get(n)?.friendly)).toEqual([true, true, true])
    expect(w.players.get('Foe')?.friendly ?? false).toBe(false)
  })

  it('one seen only in a kill message (guild, no alliance) is ours when that guild is in our alliance', () => {
    const noSide = parseComp({ attack: { anchorRole: 'x', roles: [] } })
    const inAlliance = (objectId: number, name: string, guild: string, alliance: string) =>
      ({ ...char(objectId, name), guild, alliance }) as AlbionEvent
    const kill = (tick: number, killerName: string, killerGuild: string, victimName: string, victimGuild: string) =>
      ({ ...at(tick), type: 'death', victim: 40, victimName, victimGuild, killer: 41, killerName, killerGuild }) as AlbionEvent
    const segments = [
      segmentOf('Rec', 1, [
        { ...join(1, 'Rec', 'BIG'), alliance: 'TIMBA' } as AlbionEvent,
        inAlliance(2, 'Mate', 'SMALL', 'TIMBA'),
        inAlliance(5, 'Foe', 'THEM', 'ENEMY'),
        // Late and Other only in kill messages: guild known, alliance not
        kill(300, 'Late', 'SMALL', 'Foe', 'THEM'),
        kill(400, 'Other', 'THEM', 'Mate', 'SMALL'),
      ]),
    ]
    const w = buildWorld(mergeSegments(segments)[0] as NonNullable<ReturnType<typeof mergeSegments>[number]>, gd, noSide)
    expect(['Rec', 'Mate', 'Late'].map((n) => w.players.get(n)?.friendly)).toEqual([true, true, true])
    expect(['Foe', 'Other'].map((n) => w.players.get(n)?.friendly ?? false)).toEqual([false, false])
  })
})

describe('healing that really gave health back', () => {
  it('the game reports the full heal even at full health: only the rise counts', () => {
    expect(healedBy(80, 3539, 3539, 3751)).toBe(0) // at full health (its known max went up later)
    expect(healedBy(80, 3539, 3500, 3539)).toBe(39) // topped up: the rest is overheal
    expect(healedBy(80, 3000, 2900, 3539)).toBe(80)
  })
  it('first seen: all of it, unless it already sits at its known max', () => {
    expect(healedBy(80, 3539, undefined, 3539)).toBe(0)
    expect(healedBy(80, 3000, undefined, 3539)).toBe(80)
    expect(healedBy(80, null, 3000, 3539)).toBe(80)
  })
})

describe('who the drops judge when our side is several guilds', () => {
  const player = (name: string, guild: string, opts: { recorder?: number; friendly?: boolean } = {}) =>
    [name, { name, guild, friendly: opts.friendly ?? true, recorder: opts.recorder ?? null }] as const
  const world = (players: (readonly [string, object])[], squad: string[] = []) =>
    ({ players: new Map(players), squad: new Set(squad) }) as unknown as Parameters<typeof dropGroup>[0]

  it("the recorders' and callers' guilds and the recorders' parties, not the whole alliance", () => {
    const w = world(
      [
        player('Rec', 'A', { recorder: 0 }),
        player('Mate', 'A'),
        player('Ally', 'B'),
        player('PartyAlly', 'B'),
        player('Call', 'C'),
        player('Foe', 'X', { friendly: false }),
      ],
      ['Rec', 'PartyAlly'],
    )
    expect([...(dropGroup(w, ['Call']) ?? [])].sort()).toEqual(['Call', 'Mate', 'PartyAlly', 'Rec'])
  })
  it('one guild, or nothing to tell apart: everyone', () => {
    expect(dropGroup(world([player('Rec', 'A', { recorder: 0 }), player('Mate', 'A')]), [])).toBeNull()
    expect(dropGroup(world([player('Rec', '', { recorder: 0 }), player('Mate', 'B')]), [])).toBeNull()
  })
})

describe('everyone’s loot', () => {
  it('keeps who took what from whom', () => {
    const w = buildWorld(
      battle([foe as AlbionEvent, { ...at(500), type: 'loot', looter: 'Foe', from: 'Ally', item: 0, quantity: 18_039_645, silver: true }]),
      gd,
      comp,
    )
    expect(w.loots).toEqual([{ t: 500, looter: 'Foe', from: 'Ally', item: 0, quantity: 18_039_645, silver: true, seenBy: [0] }])
  })
})

// 2026-12-13/14 audits: an Arcane's Mimic of a mace (a Guard Rune for one use) read "não usou Runa Guarda · estava pronta"
describe('a skill copied by the Mimic', () => {
  const spells = { 30: ['MIMIC', 15, ''], 31: ['GUARDRUNE', 30, ''] }
  const g = createGameData({
    codes: { events: {}, operations: {} },
    spells,
    items: {},
    weaponSpells: {},
    spellEffects: {},
    itemSpells: {},
    meta: { version: 'test' } as never,
  } as never)
  const runeComp = parseComp({
    guilds: ['OURS'],
    attack: { anchorRole: 'x', roles: [] },
    defense: {
      roles: [
        {
          id: 'guardrune',
          label: 'Runa Guarda',
          match: { spells: ['GUARDRUNE'] },
          drop: { slots: [], spells: ['GUARDRUNE'] },
          windowMs: [-2000, 1000],
        },
      ],
    },
  })
  const char = (objectId: number, name: string, loadout: number[]) =>
    ({ ...at(100), type: 'character', objectId, guid: null, name, guild: 'OURS', alliance: '', equipment: [], loadout }) as AlbionEvent
  const cast = (tick: number, caster: number, spell: number) =>
    ({ ...at(tick), type: 'cast', kind: 'spell', caster, spell, seq: tick, target: null, targetObject: null }) as AlbionEvent

  it('is no job of theirs; a Guard Rune they bring is', () => {
    const w = buildWorld(
      battle([char(2, 'Arcane', [-1, 30]), char(3, 'Mace', [-1, 31]), cast(1000, 2, 30), cast(3000, 2, 31), cast(3500, 3, 31)]),
      g,
      runeComp,
    )
    expect(w.players.get('Arcane')?.defenseRoles.map((r) => r.id)).toEqual([])
    expect(w.players.get('Mace')?.defenseRoles.map((r) => r.id)).toEqual(['guardrune'])
  })

  // 2026-12-28 audit: a Guard Rune 20.6 s after the Mimic (past MIMIC_MS) read as a job of the Arcane's
  it('a skill the Mimic gives stays a copy past its first seconds', () => {
    const tree = createGameData({
      codes: { events: {}, operations: {} },
      spells,
      spellTree: { MIMIC_COOLDOWN: ['GUARDRUNE'] },
      items: {},
      weaponSpells: {},
      spellEffects: {},
      itemSpells: {},
      meta: { version: 'test' } as never,
    } as never)
    const w = buildWorld(battle([char(2, 'Arcane', [-1, 30]), cast(1000, 2, 30), cast(21_600, 2, 31)]), tree, runeComp)
    expect(w.players.get('Arcane')?.defenseRoles.map((r) => r.id)).toEqual([])
  })

  it('with the whole loadout known, a skill cast outside it is no job (a copy, or a skill swapped out)', () => {
    // every skill slot known, no Mimic seen: the Guard Rune is still none of theirs
    const w = buildWorld(battle([char(2, 'Player1', [40, 30, 41, 42, 43, 44]), cast(3000, 2, 31)]), g, runeComp)
    expect(w.players.get('Player1')?.defenseRoles.map((r) => r.id)).toEqual([])
  })
})

// 2026-12-28 audit: a W swapped from the cleanse (Motivating Cleanse) to the Mimic read "não usou Purificação · estava
// pronta" three times after the swap, from the cleanse cast before it
describe('a skill swapped out of the bar', () => {
  const g = createGameData({
    codes: { events: {}, operations: {} },
    spells: {
      30: ['MIMIC', 15, ''],
      32: ['CLEANSESPEED2', 18, ''],
      40: ['Q', 1, ''],
      41: ['E', 1, ''],
      42: ['R', 1, ''],
      43: ['D', 1, ''],
      44: ['F', 1, ''],
    },
    items: { 1: ['T8_MAIN_ARCANESTAFF', 'Arcane'] },
    weaponSpells: {},
    spellEffects: {},
    itemSpells: {},
    meta: { version: 'test' } as never,
  } as never)
  const cleanseComp = parseComp({
    guilds: ['OURS'],
    attack: { anchorRole: 'x', roles: [] },
    defense: {
      roles: [
        {
          id: 'cleanse_arcane',
          label: 'Purificação Motivadora (limpeza)',
          match: { spells: ['CLEANSESPEED2'] },
          drop: { slots: [], spells: ['CLEANSESPEED2'] },
          windowMs: [0, 3500],
          answersCc: true,
        },
      ],
    },
  })
  const kit = (w: number) => [40, w, 41, 42, 43, 44]
  const me = {
    ...at(100),
    type: 'character',
    objectId: 2,
    guid: null,
    name: 'Player1',
    guild: 'OURS',
    alliance: '',
    equipment: [1],
    loadout: kit(32),
  }
  const swap = { ...at(20_000), type: 'equipment', objectId: 2, equipment: [1], loadout: kit(30) }
  const cast = (tick: number, spell: number) => ({
    ...at(tick),
    type: 'cast',
    kind: 'spell',
    caster: 2,
    spell,
    seq: tick,
    target: null,
    targetObject: null,
  })

  it('the cleanse is a job before the swap, none after it', () => {
    const w = buildWorld(battle([me, cast(5000, 32), swap, cast(30_000, 30)] as AlbionEvent[]), g, cleanseComp)
    const p = w.players.get('Player1') as Player
    expect(armedAt(p, 10_000, cleanseComp, g).defenseRoles.map((r) => r.id)).toEqual(['cleanse_arcane'])
    expect(armedAt(p, 40_000, cleanseComp, g).defenseRoles.map((r) => r.id)).toEqual([])
    // the jobs shown: the cleanse was one while it was in the bar
    expect(defenseRolesHeld(p, 0, 50_000, cleanseComp, g).map((r) => r.id)).toEqual(['cleanse_arcane'])
    expect(defenseRolesHeld(p, 25_000, 50_000, cleanseComp, g).map((r) => r.id)).toEqual([])
  })

  // 2026-12-28 review: the game never sends a recorder its own loadout; its first press per key set it for good, so a
  // recorder who pressed W as the cleanse and later as the Mimic stayed a cleanser for the whole fight
  it("a recorder's key pressed as another skill: its loadout changes from that press", () => {
    const join = {
      ...at(50),
      type: 'join',
      objectId: 1,
      guid: null,
      name: 'Rec',
      guild: 'OURS',
      alliance: '',
      cluster: '0309',
      position: null,
    }
    const rec = { ...at(100), type: 'equipment', objectId: 1, equipment: [1], loadout: null }
    const press = (tick: number, slot: number, spell: number) => ({
      ...at(tick),
      type: 'selfCast',
      slot,
      spell,
      aim: null,
      targetObject: null,
    })
    const w = buildWorld(battle([join, rec, press(5000, 1, 32), press(20_000, 1, 30)] as AlbionEvent[]), g, cleanseComp)
    const p = w.players.get('Rec') as Player
    expect(armedAt(p, 10_000, cleanseComp, g).defenseRoles.map((r) => r.id)).toEqual(['cleanse_arcane'])
    expect(armedAt(p, 30_000, cleanseComp, g).defenseRoles.map((r) => r.id)).toEqual([])
    expect(p.defenseRoles.map((r) => r.id)).toEqual([])
  })

  it('an own cast outside a loadout the game did not renew: the slot holds it from then', () => {
    // Player1's snapshot keeps the cleanse in W; Player2's loadout shows the Mimic is a W skill
    const other = { ...me, objectId: 3, name: 'Player2', loadout: kit(30) }
    const w = buildWorld(battle([me, other, cast(5000, 32), cast(20_000, 30)] as AlbionEvent[]), g, cleanseComp)
    const p = w.players.get('Player1') as Player
    expect(armedAt(p, 10_000, cleanseComp, g).defenseRoles.map((r) => r.id)).toEqual(['cleanse_arcane'])
    expect(armedAt(p, 30_000, cleanseComp, g).defenseRoles.map((r) => r.id)).toEqual([])
    // the slot's cleanse is no skill of theirs from the Mimic on (the player page's "ready" reads this)
    expect(slotHeldElsewhere(p, 1, 32, 0, 50_000, g)).toEqual([[20_000, 50_000]])
  })
})

// 2026-12-16 audit: an Enigmatic Staff put away 4 min before the fight, a Great Arcane fought with (same Q and W, no E
// cast) read as the Enigmatic Staff in the list and the notes
describe('the weapon they fought with', () => {
  const gd2 = createGameData({
    codes: { events: {}, operations: {} },
    spells: { 11: ['SHIELDFRIENDLY', 10, ''], 12: ['CLEANSESPEED2', 10, ''], 13: ['ENIGMATIC_E', 30, ''], 14: ['TIME_FREEZE', 60, ''] },
    items: { 1: ['T8_2H_ENIGMATICSTAFF', 'Enigmatic'], 2: ['T6_2H_ARCANESTAFF@2', 'Great Arcane'] },
    weaponSpells: {},
    spellEffects: {},
    itemSpells: {},
    meta: { version: 'test' } as never,
  })
  it('two weapons with the same skills cast: the one in hand for them', () => {
    const me = {
      ...at(100),
      type: 'character',
      objectId: 2,
      guid: null,
      name: 'Player1',
      guild: 'OURS',
      alliance: '',
      equipment: [1],
      loadout: [11, 12, 13],
    }
    const swap = { ...at(500), type: 'equipment', objectId: 2, equipment: [2], loadout: [11, 12, 14] }
    const cast = (tick: number, spell: number) => ({
      ...at(tick),
      type: 'cast',
      kind: 'spell',
      caster: 2,
      spell,
      seq: 1,
      target: null,
      targetObject: null,
    })
    const w = buildWorld(battle([me, swap, cast(3000, 11), cast(4000, 12), cast(5000, 11)] as AlbionEvent[]), gd2, comp)
    expect(w.players.get('Player1')?.equipment[0]?.base).toBe('2H_ARCANESTAFF')
  })
})

// 2026-12-18 audit: an enemy's update zeroed but for the mount read "Manoplas → nada" and lost the weapon; a dead
// player's character coming back into view zeroed read as back alive
describe('a zeroed update is no gear and no one back', () => {
  const gdItems = createGameData({
    codes: { events: {}, operations: {} },
    spells: {},
    items: { 1: ['T8_2H_KNUCKLES_SET2', 'Gauntlets'], 2: ['T3_MOUNT_HORSE', 'Horse'] },
    weaponSpells: {},
    spellEffects: {},
    itemSpells: {},
    meta: { version: 'test' } as never,
  })
  const gear = (weapon: number) => [weapon, 0, 0, 0, 0, 0, 0, 2, 0, 0]

  it('the mount alone keeps the weapon, and no swap', () => {
    const armed = { ...foe, equipment: gear(1) }
    const zeroed = { ...at(500), type: 'equipment', objectId: 5, equipment: gear(0), loadout: null }
    const w = buildWorld(battle([armed, zeroed] as AlbionEvent[]), gdItems, comp)
    const p = w.players.get('Foe')
    expect(p?.equipment[0]?.base).toBe('2H_KNUCKLES_SET2')
    expect(p?.gearLog).toHaveLength(1)
  })

  it('a dead player seen again zeroed is still dead', () => {
    const ally = { ...foe, objectId: 2, name: 'Ally', guild: 'OURS', equipment: gear(1) }
    const ghost = { ...ally, ...at(800), objectId: 9, equipment: gear(0).map(() => 0) }
    const w = buildWorld(battle([foe, ally, died(2, 700), ghost, { ...foe, ...at(1000) }] as AlbionEvent[]), gdItems, comp)
    expect(deadAt(w, w.players.get('Ally') as Player, 850)).toBe(700)
  })
})

// 2026-12-19 audit: a Tower Chariot's rider (177 casts of it, 2 of the weapon's E) read as the Rapier's burst, "estava
// montado (chegando na luta)" in 11 drops and "ficou montado 261 s em 10 drops"
describe('a battle mount', () => {
  const g = createGameData({
    codes: { events: {}, operations: {} },
    spells: {
      20: ['MOUNTSPELL_CHARIOT_CONSTANTBUFF', 3, ''],
      21: ['MOUNTSPELL_CHARIOT_DEFENSESTATION', 30, ''],
      22: ['MOUNTSPELL_SPRINT_RHINO_T6', 30, ''],
      23: ['RAPIERSTAB', 20, ''],
      24: ['MOUNTSPELL_GIANTSTAG_LEAP', 10, ''],
    },
    items: {
      1: ['T7_MAIN_RAPIER_MORGANA@1', 'Rapier'],
      2: ['UNIQUE_MOUNT_TOWER_CHARIOT_SILVER', 'Chariot'],
      3: ['T5_MOUNT_GIANTSTAG', 'Stag'],
    },
    weaponSpells: { MAIN_RAPIER_MORGANA: ['RAPIERSTAB'] },
    spellEffects: {},
    itemSpells: {},
    battleMounts: {
      UNIQUE_MOUNT_TOWER_CHARIOT_GOLD: ['MOUNTSPELL_CHARIOT_CONSTANTBUFF', 'MOUNTSPELL_CHARIOT_DEFENSESTATION'],
      UNIQUE_MOUNT_TOWER_CHARIOT_SILVER: ['MOUNTSPELL_CHARIOT_CONSTANTBUFF', 'MOUNTSPELL_CHARIOT_DEFENSESTATION'],
    },
    meta: { version: 'test' } as never,
  })
  const gear = (mount: number) => [1, 0, 0, 0, 0, 0, 0, mount, 0, 0]
  const char = (objectId: number, name: string, mount: number) =>
    ({
      ...at(100),
      type: 'character',
      objectId,
      guid: null,
      name,
      guild: 'OURS',
      alliance: '',
      equipment: gear(mount),
      loadout: [],
    }) as AlbionEvent
  const cast = (tick: number, caster: number, spell: number) =>
    ({ ...at(tick), type: 'cast', kind: 'spell', caster, spell, seq: tick, target: null, targetObject: null }) as AlbionEvent
  const mounted = (tick: number, objectId: number, on: boolean) => ({ ...at(tick), type: 'mounted', objectId, mounted: on }) as AlbionEvent

  it('is fighting with its spells: never "montado", its job the mount, what it did counted (the sprint left out)', () => {
    const chariot = [
      char(2, 'Player1', 2),
      mounted(200, 2, true),
      cast(1000, 2, 20),
      cast(1500, 2, 22),
      cast(2000, 2, 21),
      cast(3000, 2, 20),
      cast(3500, 2, 20),
      cast(4000, 2, 20),
      cast(4200, 2, 23),
    ]
    const stag = [char(3, 'Player2', 3), mounted(200, 3, true), cast(1000, 3, 24)]
    const w = buildWorld(battle([...chariot, ...stag]), g, comp)
    expect(mountSpans(w, 'Player1')).toEqual([])
    expect(battleMountAt(w, 'Player1', 2500)?.mount).toBe('UNIQUE_MOUNT_TOWER_CHARIOT_SILVER')
    expect(battleMountOf(w, 'Player1')).toBe('UNIQUE_MOUNT_TOWER_CHARIOT_SILVER')
    expect(fightingRole(w, w.players.get('Player1') as Player)).toBe(BATTLE_MOUNT)
    // the longest recharge first: the Tower Shield before the buff cast every 3 s
    expect(battleMountWork(w, 'Player1')).toEqual({
      mount: 'UNIQUE_MOUNT_TOWER_CHARIOT_SILVER',
      uses: [
        { spell: 'MOUNTSPELL_CHARIOT_DEFENSESTATION', count: 1 },
        { spell: 'MOUNTSPELL_CHARIOT_CONSTANTBUFF', count: 4 },
      ],
    })
    // an ordinary mount's jump is riding
    expect(mountSpans(w, 'Player2')).toEqual([[200, w.battle.end]])
    expect(battleMountRides(w, 'Player2')).toEqual([])
    expect(fightingRole(w, w.players.get('Player2') as Player)).toBe('Dano')
  })

  it('a few casts of it among the weapon’s keep the weapon’s job; the stretch on it is still no "montado"', () => {
    const w = buildWorld(
      battle([
        char(2, 'Player1', 2),
        mounted(200, 2, true),
        cast(1000, 2, 20),
        mounted(1500, 2, false),
        cast(2000, 2, 23),
        cast(2500, 2, 23),
      ]),
      g,
      comp,
    )
    expect(battleMountOf(w, 'Player1')).toBeNull()
    expect(fightingRole(w, w.players.get('Player1') as Player)).toBe('Dano')
    expect(battleMountRides(w, 'Player1')).toEqual([{ from: 200, to: 1500, mount: 'UNIQUE_MOUNT_TOWER_CHARIOT_SILVER' }])
    expect(mountSpans(w, 'Player1')).toEqual([])
  })

  it('its work seen with no mount change (on it before anyone saw them get on) is a stretch on it, its edges unknown', () => {
    const w = buildWorld(battle([char(2, 'Player1', 0), cast(1000, 2, 20), cast(4000, 2, 21)]), g, comp)
    // no mount worn seen: the game data's first that has the spell
    expect(battleMountRides(w, 'Player1')).toEqual([{ from: 1000, to: 4000, mount: 'UNIQUE_MOUNT_TOWER_CHARIOT_GOLD', guessed: true }])
    // just before its first cast in view: on it or not is unknown (whyAbsent: not seen), never "não usou"
    expect(battleMountUnsure(w, 'Player1', 500)).toBe(true)
    expect(battleMountUnsure(w, 'Player1', 40_000)).toBe(false)
  })

  it('one cast of its work beside one of the weapon is no job (5 casts at least)', () => {
    const w = buildWorld(battle([char(2, 'Player1', 2), mounted(200, 2, true), cast(1000, 2, 20), cast(2000, 2, 23)]), g, comp)
    expect(battleMountOf(w, 'Player1')).toBeNull()
  })
})
