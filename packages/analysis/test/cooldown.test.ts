import type { GameData, Spell } from '@ang/game-data'
import { describe, expect, it } from 'vitest'
import { type Cast, type CooldownBoost, cooldownAt, describeCooldown, type Player, type World } from '../src'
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
  const hood: CooldownBoost = { t: 20_000, spell: 'SUMMONER_CD_REDUCTION', via: 'cast', reset: [], haste: [[0.8, 3]] }

  it('pulls the ready time earlier after an Assassin Hood', () => {
    const { player, world } = setup(false, [], [hood])
    // 22 s after the cast: without the hood it would surely be on cooldown (< 25.5 s); now it may be ready
    const at = cooldownAt(player, role, 32_000, world, gd, 3000)
    expect(at.state).toBe('maybe')
    expect(at.boosts).toEqual([{ spell: 'SUMMONER_CD_REDUCTION', via: 'cast', agoMs: 12_000 }])
    expect(describeCooldown(at)).toContain('Capuz de Assassino há 12s')
    // even the smallest gain (2.4 s) makes it ready by 37.6 s instead of 40 s
    expect(cooldownAt(player, role, 38_000, world, gd, 3000).state).toBe('ready')
  })

  it('a full reset of the slot makes the skill ready at once', () => {
    const reset: CooldownBoost = { t: 15_000, spell: 'X', via: 'cast', reset: [['E', 1, true]], haste: [] }
    const { player, world } = setup(false, [], [reset])
    expect(cooldownAt(player, role, 16_000, world, gd, 3000).state).toBe('ready')
    const other: CooldownBoost = { ...reset, reset: [['Q', 1, true]] }
    world.boosts.set('Ana', [other])
    expect(cooldownAt(player, role, 16_000, world, gd, 3000).state).toBe('cooldown')
  })

  it('the server recalculation after a boost is exact for players with the app', () => {
    const { player, world } = setup(true, [{ t: 20_100, slot: 2, end: 29_000 }], [hood])
    expect(cooldownAt(player, role, 29_500, world, gd, 3000)).toMatchObject({ state: 'ready', source: 'app' })
    expect(cooldownAt(player, role, 28_000, world, gd, 3000)).toMatchObject({ state: 'cooldown', readyInMs: 1000 })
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
})
