// The overview's silences and Demon Armor reflect (2026-12-16): who silenced the other side (each enemy once per use, only
// when the silence showed on them) and what the Demon Armor sent back, credited to the Demon, not to who reflected it.
import { createGameData } from '@ang/game-data'
import { describe, expect, it } from 'vitest'
import { type Cast, type FeatEvent, featEvents, type Hit, type Player, phaseFeats, playerFeats, sideFeatsOf, type World } from '../src'
import { silenceLands } from '../src/control'
import { demonReflects } from '../src/reflect'

const gd = createGameData({
  codes: { events: {}, operations: {} },
  spells: {
    1: ['ARCANEORB2_EFFECT', 0, ''],
    2: ['ARCANEORB2_SILENCE_PLAYERS', 0, ''],
    3: ['REFLECTAREA', 40, ''],
    4: ['REFLECTAREA_EFFECT', 0, ''],
    5: ['REFLECTAREA#CHANNEL', 0, ''],
  },
  items: {},
  weaponSpells: {},
  spellEffects: {
    ARCANEORB2_EFFECT: { t: 'unit', cc: [['silence', 1.68]] },
    ARCANEORB2_SILENCE_PLAYERS: { t: 'unit', cc: [['silence', 1.68]] },
  },
  itemSpells: {},
  meta: { version: 'test' } as never,
})
const player = (name: string, friendly: boolean) => ({ name, friendly }) as Player
const us = player('Player1', true)
const tank = player('Player2', true)
const demon2 = player('Player3', true)
const foe = player('Foe1', false)
const ent = (p: Player) => ({ kind: 'player', player: p })
const hitCast = (by: Player, on: Player, t: number, spell: number) =>
  ({ t, kind: 'hit', spell, spellInfo: gd.spell(spell), casterEntity: ent(by), targetEntity: ent(on), targetObject: 7 }) as unknown as Cast
const cast = (by: Player, t: number, spell: number) =>
  ({ t, kind: 'spell', spell, spellInfo: gd.spell(spell), casterEntity: ent(by) }) as unknown as Cast
const reflect = (by: Player, on: Player, t: number, spell: number, damage = 100) =>
  ({ t, change: -damage, origin: 'reflect', spellInfo: gd.spell(spell), causerEntity: ent(by), targetEntity: ent(on) }) as unknown as Hit
const world = (extra: Partial<World>) => ({ casts: [], hits: [], spellsByPlayer: new Map(), ...extra }) as unknown as World

describe('silences that took', () => {
  it('each enemy once per use (the skill and its effect), only when the silence showed on them', () => {
    const shown = { t: 1100, target: foe, spell: gd.spell(2) }
    const lands = silenceLands(world({ gains: [shown] }), gd)
    expect(lands(hitCast(us, foe, 1000, 1), us, foe)).toBe(true)
    expect(lands(hitCast(us, foe, 1100, 2), us, foe)).toBe(false)
    // later, no silence shown on them (immune): not one
    expect(lands(hitCast(us, foe, 9000, 1), us, foe)).toBe(false)
    // on an ally: never
    expect(lands(hitCast(us, tank, 1000, 1), us, tank)).toBe(false)
  })

  it('a recording with no effects sent: the hit counts', () => {
    const lands = silenceLands(world({}), gd)
    expect(lands(hitCast(us, foe, 1000, 1), us, foe)).toBe(true)
  })
})

describe('Demon Armor reflect', () => {
  it('credited to the Demon channeling then, never to the tank who reflected it', () => {
    const of = demonReflects(world({ spellsByPlayer: new Map([['Player1', [cast(us, 1000, 3)]]]) }))
    expect(of(reflect(tank, foe, 5000, 4))).toMatchObject({ damage: 100, reflector: tank, demon: [us] })
    // its own channel's reflect is its own
    expect(of(reflect(us, foe, 5000, 5))).toMatchObject({ demon: [us] })
    // long after the channel: no Demon seen
    expect(of(reflect(tank, foe, 30_000, 4))?.demon).toBe('unseen')
    // not a reflect, or on an ally: nothing
    expect(of({ ...reflect(tank, foe, 5000, 4), origin: 'spell' })).toBeNull()
    expect(of(reflect(tank, us, 5000, 4))).toBeNull()
  })

  // Marcos, 2026-12-16: split evenly among the Demons channeling together
  it('two Demons of the side channeling together: both, for an even share', () => {
    const of = demonReflects(
      world({
        spellsByPlayer: new Map([
          ['Player1', [cast(us, 1000, 3)]],
          ['Player3', [cast(demon2, 2000, 3)]],
        ]),
      }),
    )
    expect(of(reflect(tank, foe, 5000, 4))?.demon).toEqual([us, demon2])
    const w = world({
      hits: [reflect(tank, foe, 5000, 4, 300)],
      spellsByPlayer: new Map([
        ['Player1', [cast(us, 1000, 3)]],
        ['Player3', [cast(demon2, 2000, 3)]],
      ]),
    })
    expect(featEvents(w, gd).map((e) => [e.who === 'unseen' ? e.who : e.who.name, e.n])).toEqual([
      ['Player1', 150],
      ['Player3', 150],
    ])
  })
})

describe('sideFeatsOf', () => {
  it('sums each side and names who; a Demon not seen apart', () => {
    const style = {
      brawl: {
        allies: ['Player1'],
        foes: ['Foe1'],
        silenced: [
          [0, 0, 0, 2],
          [1, 1, 0, 1],
        ],
        reflected: [
          [0, 0, 0, 500],
          [0, 0, -2, 300],
        ],
      },
    }
    const f = sideFeatsOf({ style } as never)
    expect(f?.ours).toEqual({ silenced: 2, reflected: 800 })
    expect(f?.theirs).toEqual({ silenced: 1, reflected: 0 })
    expect(f?.unseen).toEqual({ ours: 300, theirs: 0 })
    expect(f?.players[0]).toEqual({ name: 'Player1', friendly: true, silenced: 2, reflected: 500 })
    expect(sideFeatsOf({ style: { brawl: {} } } as never)).toBeNull()
  })
})

describe('phaseFeats', () => {
  it("a drop's or a defense's share: each side, and who (a Demon not seen named apart)", () => {
    const events = [
      { t: 900, kind: 'silenced', friendly: true, who: us, n: 1 },
      { t: 1000, kind: 'silenced', friendly: true, who: us, n: 1, target: foe },
      { t: 1200, kind: 'reflected', friendly: true, who: 'unseen', n: 300.4 },
      { t: 1500, kind: 'reflected', friendly: false, who: foe, n: 100, demons: 2 },
      { t: 1600, kind: 'reflected', friendly: false, who: foe, n: 100 },
      { t: 9000, kind: 'silenced', friendly: false, who: foe, n: 1 },
    ] as FeatEvent[]
    const f = phaseFeats(events, 1000, 2000)
    expect(f?.ours).toEqual({ silenced: 1, reflected: 300 })
    expect(f?.theirs).toEqual({ silenced: 0, reflected: 200 })
    // who silenced whom, and when in the phase
    expect(f?.silences).toEqual([[0, 'Player1', 'Foe1', 0]])
    // each Demon: damage, of it split with another Demon, hits
    expect(f?.reflects).toEqual([
      [0, '?', 300, 0, 1],
      [1, 'Foe1', 200, 100, 2],
    ])
    expect(phaseFeats(events, 3000, 4000)).toBeNull()
  })
})

// review (2026-12-16): a Demon reflecting through the aura has it from the other Demon, never half its own
describe("a Demon in another Demon's aura", () => {
  it("the aura reflect is all the other Demon's", () => {
    const of = demonReflects(
      world({
        spellsByPlayer: new Map([
          ['Player1', [cast(us, 1000, 3)]],
          ['Player3', [cast(demon2, 2000, 3)]],
        ]),
      }),
    )
    expect(of(reflect(us, foe, 5000, 4))?.demon).toEqual([demon2])
  })
})

describe('playerFeats', () => {
  it("a player's silences (and how many enemies) and their Demon's reflect, the part split with another Demon apart", () => {
    const foe2 = player('Foe2', false)
    const f = playerFeats([
      { t: 1, kind: 'silenced', friendly: true, who: us, n: 1, target: foe },
      { t: 2, kind: 'silenced', friendly: true, who: us, n: 1, target: foe },
      { t: 3, kind: 'silenced', friendly: true, who: us, n: 1, target: foe2 },
      { t: 4, kind: 'reflected', friendly: true, who: us, n: 150, demons: 2 },
      { t: 5, kind: 'reflected', friendly: true, who: us, n: 300.4 },
      { t: 6, kind: 'reflected', friendly: true, who: 'unseen', n: 50 },
    ] as FeatEvent[])
    expect(f.get('Player1')).toEqual({ silenced: 3, silencedEnemies: 2, reflected: 450, reflectedShared: 150 })
    expect(f.size).toBe(1)
  })
})

// review 2026-12-16 (security): a forged recording with a flood of silences shown on one target held the worker
describe('silenceLands at scale', () => {
  it('200k silences shown and 50k hits: by binary search, fast', () => {
    const gains = Array.from({ length: 200_000 }, (_, i) => ({ t: i, target: foe, spell: gd.spell(2) }))
    const lands = silenceLands(world({ gains }), gd)
    const started = Date.now()
    for (let i = 0; i < 50_000; i++) lands(hitCast(player(`P${i}`, true), foe, 1_000_000 + i * 2000, 1), player(`P${i}`, true), foe)
    expect(Date.now() - started).toBeLessThan(2000)
  })
})
