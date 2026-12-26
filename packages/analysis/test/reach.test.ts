import { createGameData } from '@ang/game-data'
import { describe, expect, it } from 'vitest'
import { BASE_SPEED_MPS, dropReach } from '../src/reach'
import type { Player, World } from '../src/world'

// spell 1: the drop skill (15 m, area 5 m); 2: dash boots (7 m); 3: speed boots (+50% for 2 s)
const gd = createGameData({
  codes: { events: {}, operations: {} },
  spells: { 1: ['METEOR', 30, ''], 2: ['DMG_BLINK', 25, ''], 3: ['SPRINT', 30, ''], 4: ['ROOT_TEST', 0, ''] },
  items: {},
  weaponSpells: {},
  spellEffects: { ROOT_TEST: { t: 'unit', cc: [['root', 2]] } } as never,
  itemSpells: {},
  meta: { version: 'test' } as never,
  spellAreas: { METEOR: 5 },
  spellReach: { METEOR: [15, 0, 0, 0], DMG_BLINK: [7, 7, 0, 0], SPRINT: [0, 0, 0.5, 2] },
})
const role = { drop: { slots: ['E' as const], spells: [], any: false } }
const player = (shoes: number) =>
  ({ name: 'P', loadout: [0, 0, 1, 0, 0, shoes], equipment: [], recorder: null, seen: [], friendly: true }) as unknown as Player
const foe = { name: 'Foe1', friendly: false }
const world = (casts: { t: number; spell: number }[] = [], roots: number[] = []) =>
  ({
    casts: roots.map((t) => ({
      t,
      kind: 'hit',
      spellInfo: gd.spell(4),
      casterEntity: { kind: 'player', player: foe },
      targetEntity: { kind: 'player', player: { name: 'P', friendly: true } },
    })),
    hits: [],
    marks: [],
    spellsByPlayer: new Map([['P', casts.map((c) => ({ t: c.t, kind: 'spell', spellInfo: gd.spell(c.spell) }))]]),
    cooldownUpdates: new Map(),
    boosts: new Map(),
    players: new Map(),
  }) as unknown as World

describe('how far a player could come to drop', () => {
  it('skill range + area + on foot + a ready dash', () => {
    const r = dropReach(player(2), role, 100_000, 3, world(), gd, 3000, 'credit')
    expect(r).toMatchObject({ skill: 15, area: 5, boots: 7 })
    expect(r.total).toBeCloseTo(15 + 5 + 3 * BASE_SPEED_MPS + 7)
  })
  it('speed boots add their bonus for the time they last', () => {
    expect(dropReach(player(3), role, 100_000, 3, world(), gd, 3000, 'credit').boots).toBeCloseTo(BASE_SPEED_MPS * 0.5 * 2)
  })
  it('boots used a moment ago add nothing', () => {
    const r = dropReach(player(2), role, 100_000, 3, world([{ t: 99_000, spell: 2 }]), gd, 3000, 'credit')
    expect(r.bootsState).toBe('cooldown')
    expect(r.boots).toBe(0)
  })

  // albion-expert, 2026-12-24: frozen or rooted, they neither walked nor dashed to the drop
  it('held in place part of the time: only the rest is walked; held all of it, no boots', () => {
    const rooted = dropReach(player(2), role, 100_000, 3, world([], [100_000]), gd, 3000, 'credit')
    expect(rooted.walk).toBeCloseTo(BASE_SPEED_MPS)
    expect(rooted.boots).toBe(7)
    const held = dropReach(player(2), role, 100_000, 3, world([], [100_000, 101_900]), gd, 3000, 'credit')
    expect([held.walk, held.boots, held.heldS]).toEqual([0, 0, 3])
  })

  // albion-expert, 2026-12-25: nobody is blamed for not using the boots to reach a drop; crediting, boots not seen on
  // cooldown count (a 'maybe' or 'unknown' was counted when blaming too)
  it('blaming never counts the boots, and says they were left out', () => {
    const r = dropReach(player(2), role, 100_000, 3, world(), gd, 3000, 'blame')
    expect(r).toMatchObject({ skill: 15, area: 5, boots: 0, bootsLeftOut: true })
    expect(r.total).toBeCloseTo(15 + 5 + 3 * BASE_SPEED_MPS)
    const used = dropReach(player(2), role, 100_000, 3, world([{ t: 99_000, spell: 2 }]), gd, 3000, 'blame')
    expect(used.bootsLeftOut).toBeUndefined()
  })
  it('crediting counts boots whose state is not known; blaming does not', () => {
    // never watched through the boots' recast: their state is not known
    const unsure = world()
    const credit = dropReach(player(2), role, 100_000, 3, unsure, gd, 3000, 'credit')
    expect(credit.bootsState).toBe('unknown')
    expect(credit.boots).toBe(7)
    expect(dropReach(player(2), role, 100_000, 3, unsure, gd, 3000, 'blame').boots).toBe(0)
  })
})
