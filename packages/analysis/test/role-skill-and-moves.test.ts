// 2026-12-22 audit: a role chosen by its skill (the cleansing cowl, Guard Rune) had no recast to measure, so a recorder
// watched all fight read "fora de vista antes" (A-22-8); a blink's landing was no position, so a player 4-7 m from the
// drop read "posição não vista" (A-22-9).
import type { GameData, Spell } from '@ang/game-data'
import { describe, expect, it } from 'vitest'
import { type Cast, cooldownAt, describeCooldown, dropSpells, type Player, type World } from '../src'
import { positions, trackPositionAt } from '../src/enemy-attack'
import { ownMoves } from '../src/world'

const COWL = 501
const BLINK = 502
const BLINK2 = 503
const names: Record<number, string> = { [COWL]: 'SELF_CLEANSE', [BLINK]: 'DMG_BLINK', [BLINK2]: 'DMG_BLINK_MULTI2' }
const spell = (index: number): Spell => ({ index, name: names[index] ?? `S${index}`, recast: index === COWL ? 15 : 0, category: '' })
const gd = {
  spell,
  weaponESpells: () => [],
  spellIndex: () => -1,
  spellParents: () => [],
  formSeconds: () => null,
  spellReach: (n: string) => (n === 'DMG_BLINK' ? { range: 7, dash: 7, speedBonus: 0, speedSeconds: 0 } : null),
} as unknown as GameData
const cowl = { drop: { slots: [], spells: ['SELF_CLEANSE'], any: false } }

const player = (loadout: number[]): Player =>
  ({
    name: 'Player1',
    guid: null,
    guild: '',
    alliance: '',
    equipment: [],
    loadout,
    attackRole: null,
    defenseRole: null,
    defenseRoles: [],
    answers: [],
    friendly: true,
    recorder: 0,
    seen: Array.from({ length: 100 }, (_, i) => i * 1000),
    gearLog: [],
  }) as Player

describe('a role chosen by its skill', () => {
  it('has the skill of the loadout as its drop skill', () => {
    expect([...dropSpells(player([-1, -1, -1, -1, COWL]), cowl, gd).indices]).toEqual([COWL])
  })

  it('reads ready when never used and the player was watched through its recast', () => {
    const world = {
      battle: { recorders: [] },
      hits: [],
      casts: [],
      spellsByPlayer: new Map(),
      cooldownUpdates: new Map(),
      boosts: new Map(),
    } as unknown as World
    const c = cooldownAt(player([-1, -1, -1, -1, COWL]), cowl, 60_000, world, gd, 3000)
    expect(c.state).toBe('ready')
    expect(describeCooldown(c)).toContain('nenhum uso')
  })

  it('says the skill never showed in the kit, not "out of view", when there is no recast to measure', () => {
    const world = {
      battle: { recorders: [] },
      hits: [],
      casts: [],
      spellsByPlayer: new Map(),
      cooldownUpdates: new Map(),
      boosts: new Map(),
    } as unknown as World
    const c = cooldownAt(player([-1, -1, -1, -1, -1]), cowl, 60_000, world, gd, 3000)
    expect(describeCooldown(c)).toBe('não dá para saber se estava em recarga (a skill não apareceu no equipamento dele)')
  })
})

describe('own movement destinations', () => {
  const me = { kind: 'player', player: { name: 'Player1' } }
  const cast = (t: number, index: number, seq: number, target: [number, number] | null) =>
    ({ t, kind: 'spell', spell: index, seq, target, spellInfo: spell(index), casterEntity: me }) as unknown as Cast

  it('puts the caster at a blink aim once it lands (a later stage of the blink too, never a sub-effect)', () => {
    const moves = ownMoves([cast(1000, BLINK, 4, [130, 220]), cast(5000, BLINK2, 5, [80, 232]), cast(6000, BLINK, 0, [0, 0])], gd)
    expect(moves.map((m) => [m.t, m.position])).toEqual([
      [1400, [130, 220]],
      [5400, [80, 232]],
    ])
  })

  it('a short-range skill aimed on the ground, a direction or themselves places its caster as cast (A-23-17)', () => {
    const MACES = 504
    const THROW = 505
    const AURA = 506
    const reach: Record<string, [number, string]> = { S504: [2, 'direction'], S505: [26, 'direction'], S506: [2, 'unit'] }
    const short = {
      ...gd,
      spellReach: (n: string) => (reach[n] ? { range: reach[n][0], dash: 0, speedBonus: 0, speedSeconds: 0 } : gd.spellReach(n)),
      spellEffects: (n: string) => ({ targeting: reach[n]?.[1] ?? 'unit' }),
    } as unknown as GameData
    // a 2 m swing places them; a 26 m throw and a skill aimed at someone else do not
    const moves = ownMoves([cast(1000, MACES, 3, [10, 10]), cast(2000, THROW, 4, [40, 0]), cast(3000, AURA, 5, [5, 5])], short)
    expect(moves.map((m) => [m.t, m.position])).toEqual([[1000, [10, 10]]])
  })

  it('is a position of the player for everything that reads positions', () => {
    const world = {
      casts: [],
      pushes: [],
      positions: new Map(),
      moves: [{ name: 'Player1', t: 1400, position: [130, 220] }],
    } as unknown as World
    expect(trackPositionAt(positions(world).get('Player1'), 2000, 3000, 3000)).toEqual([130, 220])
  })
})
