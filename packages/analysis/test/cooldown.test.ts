import type { AlbionEvent, RecordingSegment } from '@ang/albion'
import { createGameData, type GameData, type Spell } from '@ang/game-data'
import { describe, expect, it } from 'vitest'
import {
  buildWorld,
  type Cast,
  type CooldownBoost,
  cooldownAt,
  describeCooldown,
  mergeSegments,
  type Player,
  parseComp,
  readyBounds,
  type World,
} from '../src'
import { useSpellTree } from '../src/util'

const E = 3460 // index of the E spell in this fake loadout
const spell = (index: number): Spell => ({
  index,
  name: index === E ? 'DIVINE_JUMP' : `S${index}`,
  recast: index === E ? 30 : 0,
  category: '',
})
const gd = { spell, weaponESpells: () => [], spellIndex: () => -1, spellParents: () => [], formSeconds: () => null } as unknown as GameData
const role = { drop: { slots: ['E' as const], spells: [], any: false } }

function setup(recorder: boolean, updates: { t: number; slot: number; end: number }[] = [], boosts: CooldownBoost[] = []) {
  const player: Player = {
    name: 'Ana',
    guid: null,
    guild: '',
    alliance: '',
    equipment: [],
    loadout: [-1, -1, E],
    attackRole: null,
    defenseRole: null,
    defenseRoles: [],
    answers: [],
    friendly: true,
    recorder: recorder ? 0 : null,
    seen: Array.from({ length: 100 }, (_, i) => i * 1000),
    gearLog: [],
  }
  const cast = { t: 10_000, kind: 'spell', spell: E, seq: 3, spellInfo: spell(E) } as unknown as Cast
  const world = {
    spellsByPlayer: new Map([['Ana', [cast]]]),
    cooldownUpdates: new Map([['Ana', updates]]),
    boosts: new Map([['Ana', boosts]]),
  } as unknown as World
  return { player, world }
}

describe('cooldownAt', () => {
  it('estimates from the last cast and the recast (no app)', () => {
    const { player, world } = setup(false)
    expect(cooldownAt(player, role, 30_000, world, gd, 3000)).toMatchObject({ state: 'cooldown', source: 'estimate', lastUseAgoMs: 20_000 })
    // 28 s after a 30 s recast: could be ready with cooldown reduction -> maybe
    expect(cooldownAt(player, role, 38_000, world, gd, 3000).state).toBe('maybe')
    expect(cooldownAt(player, role, 41_000, world, gd, 3000).state).toBe('ready')
  })

  it('uses the server recalculation for players with the app', () => {
    // food with cooldown reduction: the server moved the E (slot 2) end from 40.0 s to 36.8 s
    const { player, world } = setup(true, [{ t: 15_000, slot: 2, end: 36_800 }])
    expect(cooldownAt(player, role, 37_000, world, gd, 3000)).toMatchObject({ state: 'ready', source: 'app' })
    expect(cooldownAt(player, role, 35_000, world, gd, 3000)).toMatchObject({ state: 'cooldown', source: 'app', readyInMs: 1800 })
  })

  it('says ready only when the player was watched for the whole recast window', () => {
    const { player, world } = setup(false)
    world.spellsByPlayer.set('Ana', [])
    expect(cooldownAt(player, role, 60_000, world, gd, 3000).state).toBe('ready')
    player.seen = [59_000]
    expect(cooldownAt(player, role, 60_000, world, gd, 3000).state).toBe('unknown')
  })

  // Assassin Hood: 80% cooldown rate for 3 s -> between 2.4 s and 12 s off the remaining cooldown
  const hood: CooldownBoost = {
    t: 20_000,
    spell: 'SUMMONER_CD_REDUCTION',
    via: 'cast',
    reset: [],
    haste: [{ value: 0.8, spans: [[20_000, 23_000, 23_000]] }],
  }

  it('pulls the ready time earlier after an Assassin Hood', () => {
    const { player, world } = setup(false, [], [hood])
    // 22 s after the cast: without the hood it would surely be on cooldown (< 25.5 s); now it may be ready
    const at = cooldownAt(player, role, 32_000, world, gd, 3000)
    expect(at.state).toBe('maybe')
    expect(at.boosts).toEqual([{ spell: 'SUMMONER_CD_REDUCTION', via: 'cast', agoMs: 12_000 }])
    expect(describeCooldown(at)).toContain('Capuz de Assassino há 12s')
    // even the smallest gain (2.4 s) makes it back by 37.6 s instead of 40 s: ready a second after (READY_SLACK_MS)
    expect(cooldownAt(player, role, 38_000, world, gd, 3000)).toMatchObject({ state: 'maybe', backAgoMs: 400 })
    // an estimate: surely back only now, but it may have been back long before (never "voltou há <1s": 2026-12-28 audit)
    expect(describeCooldown(cooldownAt(player, role, 38_000, world, gd, 3000))).toContain(
      'pode ter voltado há até 15s, com certeza só há <1s (usou há 28s)',
    )
    expect(cooldownAt(player, role, 38_700, world, gd, 3000).state).toBe('ready')
  })

  it('a buff never seen running on the player only makes "maybe" likelier, never "ready" sooner', () => {
    // the hood cast, its channel never shown (broken by a CC, out of the snapshots): sure 0 s, maybe 3 s
    const { player, world } = setup(false, [], [{ ...hood, haste: [{ value: 0.8, spans: [[20_000, 20_000, 23_000]] }] }])
    expect(cooldownAt(player, role, 32_000, world, gd, 3000).state).toBe('maybe')
    expect(cooldownAt(player, role, 40_500, world, gd, 3000).state).toBe('maybe')
    expect(cooldownAt(player, role, 41_000, world, gd, 3000).state).toBe('ready')
  })

  it("an enemy's slow pushes it back, never forward", () => {
    // the Dragon hood's Flare: -66% for 5 s from 20 s: 3.3 s later at most
    const flare: CooldownBoost = {
      t: 20_000,
      spell: 'FLARE_EFFECT',
      via: 'received',
      reset: [],
      haste: [{ value: -0.66, spans: [[20_000, 20_000, 25_000]] }],
    }
    const { player, world } = setup(false, [], [flare])
    expect(cooldownAt(player, role, 41_000, world, gd, 3000).state).toBe('maybe')
    expect(cooldownAt(player, role, 44_400, world, gd, 3000).state).toBe('ready')
    // the soonest it may be back does not move: 85% of the recast
    expect(cooldownAt(player, role, 36_000, world, gd, 3000).state).toBe('maybe')
  })

  it('a full reset of the slot makes the skill ready at once', () => {
    const reset: CooldownBoost = { t: 15_000, spell: 'X', via: 'cast', reset: [['E', 1, true]], haste: [] }
    const { player, world } = setup(false, [], [reset])
    expect(cooldownAt(player, role, 16_000, world, gd, 3000).state).toBe('ready')
    const other: CooldownBoost = { ...reset, reset: [['Q', 1, true]] }
    world.boosts.set('Ana', [other])
    expect(cooldownAt(player, role, 16_000, world, gd, 3000).state).toBe('cooldown')
  })

  it('a buff counts only the time it ran up to then', () => {
    // the hood 1 s before: 0.8-4 s off, never the whole 2.4-12 s of its 3 s
    const { player, world } = setup(false, [], [{ ...hood, t: 36_000, haste: [{ value: 0.8, spans: [[36_000, 39_000, 39_000]] }] }])
    expect(cooldownAt(player, role, 37_000, world, gd, 3000).state).toBe('maybe')
    expect(cooldownAt(player, role, 34_000, world, gd, 3000).state).toBe('cooldown')
  })

  it('the server recalculation after a boost is exact for players with the app', () => {
    const { player, world } = setup(true, [{ t: 20_100, slot: 2, end: 29_000 }], [hood])
    expect(cooldownAt(player, role, 29_500, world, gd, 3000)).toMatchObject({ state: 'ready', source: 'app' })
    // surely back at the server's 29 s (the hood running across its recalculation is in it); the rest of the hood may
    // still have run on top of it, so 1 s before is a maybe, never a sure "em recarga"
    expect(cooldownAt(player, role, 28_000, world, gd, 3000)).toMatchObject({ state: 'maybe', readyInMs: 1000 })
    // a recalculation with nothing running after it: exact
    world.boosts.set('Ana', [])
    expect(cooldownAt(player, role, 28_000, world, gd, 3000)).toMatchObject({ state: 'cooldown', readyInMs: 1000 })
  })

  // 2026-12-24 audit: Holy Fall's own cooldown reset comes in the same packet as the server's recalculation of the E
  // (the update's tick read 51 ms before the cast's); the server's end already has it, it is never cut again
  it('a reset that came with the server recalculation is in it', () => {
    const reset: CooldownBoost = { t: 10_600, spell: 'DIVINE_JUMP_COOLDOWN_REDUCTION', via: 'cast', reset: [['E', 0.25, true]], haste: [] }
    const { player, world } = setup(true, [{ t: 10_549, slot: 2, end: 28_100 }], [reset])
    expect(cooldownAt(player, role, 26_000, world, gd, 3000)).toMatchObject({ state: 'cooldown', readyInMs: 2100 })
    // a reset of its own, later: it cuts what is left
    world.boosts.set('Ana', [{ ...reset, t: 14_000 }])
    expect(cooldownAt(player, role, 26_000, world, gd, 3000).state).toBe('ready')
  })
})

// 2026-12-14: "não usou … Batida Tectônica · recarga 12s" for a 25 s Golem; the eagle's 30 s Judgment over its 15 s transform
describe("a transform E's cooldown", () => {
  const GOLEM = 5000
  const SHIFT = 5001
  const named = (index: number): Spell =>
    index === GOLEM
      ? { index, name: 'SHAPESHIFT_ROCK_ELEMENTAL', recast: 25, category: '' }
      : index === SHIFT
        ? { index, name: 'ROCK_ELEMENTAL_SPLITTING_EARTH', recast: 15, category: '' }
        : spell(index)
  const formGd = {
    spell: named,
    weaponESpells: () => [],
    spellIndex: () => -1,
    spellParents: () => [],
    formSeconds: (n: string) => (n === 'SHAPESHIFT_ROCK_ELEMENTAL' ? 18 : null),
    formOf: (n: string) => (n === 'ROCK_ELEMENTAL_SPLITTING_EARTH' ? 'SHAPESHIFT_ROCK_ELEMENTAL' : null),
  } as unknown as GameData
  const golemRole = { drop: { slots: ['E' as const], spells: ['SHAPESHIFT', 'ROCK_ELEMENTAL_SPLITTING_EARTH'], any: false } }

  it('is ready when the later of the transform and the form skill is', () => {
    useSpellTree(formGd)
    try {
      const { player, world } = setup(false)
      player.loadout = [-1, -1, GOLEM]
      const casts = [
        { t: 10_000, kind: 'spell', spell: GOLEM, seq: 3, spellInfo: named(GOLEM) },
        { t: 12_000, kind: 'spell', spell: SHIFT, seq: 4, spellInfo: named(SHIFT) },
      ] as unknown as Cast[]
      world.spellsByPlayer.set('Ana', casts)
      // the Tectonic Shift alone would be back at 27 s (15 s × 0.85 margin: 24.75 s); the Golem only at ~31-35 s
      const at = cooldownAt(player, golemRole, 30_000, world, formGd, 3000)
      expect(at.state).not.toBe('ready')
      expect(at.spell).toBe('SHAPESHIFT_ROCK_ELEMENTAL')
      expect(at.recastMs).toBe(25_000)
    } finally {
      useSpellTree({ spellParents: () => [] })
    }
  })
})

// 2026-12-13 audit: 47 casts unseen, only a Deadly Shot's hits in sight, read "não usou · pronta há 453 s"
describe('a cast nobody saw', () => {
  it('a hit from a cast never seen: the drop skill may have been it, "ready" is not known', () => {
    const { player, world } = setup(false)
    world.spellsByPlayer.set('Ana', [])
    const hit = { t: 50_000, kind: 'hit', spell: 7, seq: 99, casterEntity: { kind: 'player', player } } as unknown as Cast
    ;(world as unknown as { casts: Cast[] }).casts = [hit]
    expect(cooldownAt(player, role, 60_000, world, gd, 3000).state).toBe('maybe')
    ;(world as unknown as { casts: Cast[] }).casts = []
    expect(cooldownAt(player, role, 60_000, world, gd, 3000).state).toBe('ready')
  })
})

// 2026-12-18 audit: "talvez em recarga: usou há 127s, pronta em até -114s" (18 verdicts)
describe('a cast nobody saw after the last use', () => {
  const unseen = (t: number, player: unknown) =>
    ({ t, kind: 'hit', spell: 7, seq: 99, casterEntity: { kind: 'player', player } }) as unknown as Cast
  it('back by the clock with a cast unseen since: maybe, said as such, never "pronta em até -N"', () => {
    const { player, world } = setup(false)
    // last use at 10 s, recast 30 s: back long before 95 s
    ;(world as unknown as { casts: Cast[] }).casts = [unseen(85_000, player)]
    const at = cooldownAt(player, role, 95_000, world, gd, 3000)
    expect([at.state, at.readyInMs, at.unseenAgoMs]).toEqual(['maybe', null, 10_000])
    expect(describeCooldown(at)).toBe('talvez em recarga: usou há 85s; depois disso, um cast dele há 10s não foi visto')
  })

  // 2026-12-21 (albion-expert): one unseen before the last recast would be back anyway
  it('an unseen cast older than a recast leaves it ready', () => {
    const { player, world } = setup(false)
    ;(world as unknown as { casts: Cast[] }).casts = [unseen(50_000, player)]
    expect(cooldownAt(player, role, 95_000, world, gd, 3000).state).toBe('ready')
  })
})

// 2026-12-19 audit: an ally's Royal Jacket (an aura of 5 m: +50% cooldown rate for 7 s) showed three times in 4 s as
// Player1 stepped in and out; each showing cut 3.5-7 s off a 20 s cooldown, and 10.8 s after the cast read "estava pronta"
describe("an ally's Royal Jacket that comes and goes", () => {
  const gdBanner = createGameData({
    codes: { events: {}, operations: {} },
    spells: { 10: ['ICEROCK_EXPLODE', 20, ''], 11: ['ROYAL_BANNER_EFFECT', 0, ''], 12: ['ROYAL_BANNER', 30, ''] },
    items: {},
    weaponSpells: {},
    spellEffects: {
      ROYAL_BANNER_EFFECT: { t: 'ally', haste: [[0.5, 7, 'ally']] },
      ROYAL_BANNER: { t: 'self', haste: [[0.3, 7, 'self']] },
    } as never,
    itemSpells: {},
    meta: { version: 'test' } as never,
  })
  const at = (tick: number) => ({ ts: tick + 1000, tick })
  const effects = (tick: number, spells: number[]) => ({ ...at(tick), type: 'effects', objectId: 1, spells }) as AlbionEvent
  const world = (shows: [number, boolean][]) => {
    const events: AlbionEvent[] = [
      {
        ...at(10),
        type: 'character',
        objectId: 1,
        guid: null,
        name: 'Player1',
        guild: 'Guild1',
        alliance: '',
        equipment: [],
        loadout: [-1, -1, 10],
      },
      { ...at(1_000), type: 'cast', kind: 'spell', caster: 1, spell: 10, seq: 5, target: null, targetObject: null },
      ...shows.map(([t, on]) => effects(t, on ? [11] : [])),
    ] as AlbionEvent[]
    const segment = {
      meta: {
        format: 'ang-segment',
        version: 1,
        recorder: { name: 'Other', guid: null, objectId: 99 },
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
    } as RecordingSegment
    const comp = parseComp({ guilds: ['Guild1'], attack: { anchorRole: 'x', roles: [] } })
    return buildWorld(mergeSegments([segment])[0] as NonNullable<ReturnType<typeof mergeSegments>[number]>, gdBanner, comp)
  }
  const dropRole = { drop: { slots: ['E' as const], spells: [], any: false } }
  // cast at 1 s; the aura on them 0.2 s at 3 s, 0.2 s at 5.6 s, 1.4 s from 7 s (1.8 s in all); the drop at 11.8 s
  const comesAndGoes: [number, boolean][] = [
    [2_600, false],
    [3_000, true],
    [3_200, false],
    [5_600, true],
    [5_800, false],
    [7_000, true],
    [7_600, true],
    [8_400, true],
    [8_600, false],
  ]

  it('is one buff that ran while it showed, never one whole buff per showing', () => {
    const w = world(comesAndGoes)
    expect(w.boosts.get('Player1')).toHaveLength(1)
    const p = w.players.get('Player1') as Player
    p.seen = Array.from({ length: 60 }, (_, i) => i * 1000)
    // 1.8 s at +50%: 0.9-1.8 s off; 20 s recast from 1 s (17 s at most with 15% reduction): on cooldown at 11.8 s
    const at11 = cooldownAt(p, dropRole, 11_800, w, gdBanner, 3000)
    expect(at11.state).toBe('cooldown')
    expect(at11.boosts).toEqual([{ spell: 'ROYAL_BANNER_EFFECT', via: 'received', agoMs: 4_800 }])
    expect(describeCooldown(at11)).not.toContain('×')
  })

  it('a buff shown once and never seen again only may have run: a maybe, never ready sooner', () => {
    const w = world([[3_000, true]])
    const p = w.players.get('Player1') as Player
    p.seen = Array.from({ length: 60 }, (_, i) => i * 1000)
    // 7 s at +50% may have run (back as soon as ~11.5 s), none surely: surely back at 21 s, ready from 22 s
    expect(cooldownAt(p, dropRole, 18_000, w, gdBanner, 3000).state).toBe('maybe')
    expect(cooldownAt(p, dropRole, 22_000, w, gdBanner, 3000).state).toBe('ready')
  })
})

// 2026-12-28 audit: a Holy Fall (30 s, a quarter of what is left back by its own reset right after) recast every 18 s by
// a player without the app (cooldown reduction), read "talvez em recarga: voltou da recarga há <1s" 23 s after a use,
// against the game data's ~22 s. Their own recasts seen say it was back, but a help we do not know of in a stretch
// seen would be a ceiling for a use without it: never a charge on its own, only what a maybe was (albion-expert).
describe("the player's own recasts seen", () => {
  const ownReset = (t: number): CooldownBoost => ({
    t,
    spell: 'DIVINE_JUMP_COOLDOWN_REDUCTION',
    via: 'cast',
    reset: [['E', 0.25, true]],
    haste: [],
  })
  const use = (t: number, seq: number) => ({ t, kind: 'spell', spell: E, seq, spellInfo: spell(E) }) as unknown as Cast
  // uses at 10 s and, later in the fight, 50 s and 68.1 s: each with its own reset 0.6 s after
  function seenSetup(boosts: CooldownBoost[] = [ownReset(10_600), ownReset(50_600), ownReset(68_700)], uses = [10_000, 50_000, 68_100]) {
    const { player, world } = setup(false, [], boosts)
    world.spellsByPlayer.set(
      'Ana',
      uses.map((t, i) => use(t, i + 1)),
    )
    return { player, world }
  }

  it('a recast seen in 18.1 s: back by their recasts 23 s after a use, still a maybe (never "pronta")', () => {
    const { player, world } = seenSetup()
    const at = cooldownAt(player, role, 33_000, world, gd, 3000)
    expect(at).toMatchObject({ state: 'maybe', seenBack: { recastMs: 18_100 } })
    expect(describeCooldown(at)).toContain(
      'pelas recargas dele vistas na luta (18s) já tinha voltado, mas o jogo não confirma (usou há 23s)',
    )
    // the charge's reading is the game data's
    expect(readyBounds(player, use(10_000, 1), 2, 33_000, world, gd, { coverageMs: 3000 })).toMatchObject({
      latest: 32_650,
      seen: { at: 28_100 },
    })
  })

  it('a stretch in other gear says nothing of this use (its cooldown reduction)', () => {
    const { player, world } = seenSetup()
    player.gearLog = [
      { t: 0, equipment: [1, 0, 0, 2] },
      { t: 60_000, equipment: [1, 0, 0, 3] },
    ]
    expect(cooldownAt(player, role, 33_000, world, gd, 3000).seenBack).toBeUndefined()
  })

  it('without one, the estimate knows only when it was surely back: never "voltou há <1s"', () => {
    // the game data's bound: 10.6 s + 29.4 s × 0.75 = 32.65 s; the soonest, with 15% reduction: 28 s
    const { player, world } = seenSetup([ownReset(10_600)], [10_000])
    const at = cooldownAt(player, role, 33_000, world, gd, 3000)
    expect(at).toMatchObject({ state: 'maybe', mayBackAgoMs: 5000 })
    expect(describeCooldown(at)).toContain('pode ter voltado há até 5s, com certeza só há <1s (usou há 23s)')
  })

  it('a stretch with a reset this use did not get says nothing of it', () => {
    // the first use's reset never came: the seen recasts all had one
    const { player, world } = seenSetup([ownReset(50_600), ownReset(68_700)])
    expect(cooldownAt(player, role, 33_000, world, gd, 3000).seenBack).toBeUndefined()
  })

  it('a stretch with a cooldown-rate buff in it says nothing (its gain hangs on how long it ran)', () => {
    const hood: CooldownBoost = {
      t: 51_000,
      spell: 'SUMMONER_CD_REDUCTION',
      via: 'cast',
      reset: [],
      haste: [{ value: 0.8, spans: [[51_000, 54_000, 54_000]] }],
    }
    const { player, world } = seenSetup([ownReset(10_600), ownReset(50_600), hood, ownReset(68_700)])
    expect(cooldownAt(player, role, 33_000, world, gd, 3000).seenBack).toBeUndefined()
  })

  it('a stretch out of sight, or sooner than the game data allows, is no recast', () => {
    // out of sight from 55 s to 65 s: an ally's buff there would be missed
    const unseen = seenSetup()
    unseen.player.seen = unseen.player.seen.filter((t) => t < 55_000 || t > 65_000)
    expect(cooldownAt(unseen.player, role, 33_000, unseen.world, gd, 3000).seenBack).toBeUndefined()
    // two uses 5 s apart (a doubled or cut cast): under the soonest (25.5 s − 7.5 s = 18 s)
    const doubled = seenSetup([ownReset(10_600), ownReset(50_600), ownReset(55_600)], [10_000, 50_000, 55_000])
    expect(cooldownAt(doubled.player, role, 33_000, doubled.world, gd, 3000).seenBack).toBeUndefined()
  })

  it('a player with the app: the server says when it was back (voltou há <1s is a fact)', () => {
    const { player, world } = setup(true, [{ t: 10_700, slot: 2, end: 32_600 }], [ownReset(10_600)])
    // the server's end, a tick's jitter ago (EDGE_SLACK_MS)
    const at = cooldownAt(player, role, 32_650, world, gd, 3000)
    expect(at).toMatchObject({ state: 'maybe', backAgoMs: 50 })
    expect(at.mayBackAgoMs).toBeUndefined()
    expect(describeCooldown(at)).toContain('voltou da recarga há <1s')
  })
})
