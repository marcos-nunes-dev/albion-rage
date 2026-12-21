// 2026-12-20 audit follow-up: their second dive somewhere else is an engage of its own (a defender who answered it was
// no late answer to the first), and a player who cast a skill during an enemy CC was free of it (the CC was cut short).
import { createGameData } from '@ang/game-data'
import { describe, expect, it } from 'vitest'
import { controlOn } from '../src/control'
import { heldForBigger } from '../src/evaluate'
import { setLateGate } from '../src/evaluate/defense'
import type { PhaseEvaluation } from '../src/evaluate/types'
import { apartDives, type Burst, type MajorAction } from '../src/phases'
import type { Cast, Player, World } from '../src/world'

const gd = createGameData({
  codes: { events: {}, operations: {} },
  spells: { 1: ['GROUNDBREAKER_EFFECT', 0, ''], 2: ['BLINK', 0, ''], 3: ['POTION_HEAL', 0, ''] },
  items: {},
  weaponSpells: {},
  spellEffects: { GROUNDBREAKER_EFFECT: { t: 'unit', cc: [['stun', 2.7]] } },
  spellTree: {},
  itemSpells: {},
  meta: { version: 'test' } as never,
})
const player = (name: string, friendly: boolean) => ({ name, friendly }) as Player
const ours = player('Player1', true)
const enemy = player('Enemy1', false)

describe('an enemy CC on our player ends when they cast a skill', () => {
  const stun = {
    t: 1000,
    kind: 'hit',
    spellInfo: gd.spell(1),
    casterEntity: { kind: 'player', player: enemy },
    targetEntity: { kind: 'player', player: ours },
  } as unknown as Cast
  const own = (t: number, spell: number, seq: number | null = 5) =>
    ({ t, kind: 'spell', seq, spellInfo: gd.spell(spell), casterEntity: { kind: 'player', player: ours } }) as unknown as Cast
  const world = (casts: Cast[]) => ({ casts: [stun], spellsByPlayer: new Map([[ours.name, casts]]) }) as unknown as World

  it('a skill cast 0,8 s into a 2,7 s stun: the stun was over by then', () => {
    expect(controlOn(world([own(1800, 2)]), ours, 1000, 5000, gd).map((c) => c.end)).toEqual([1800])
  })

  it('a potion, a passive (seq 0) or a press landing with the hit prove nothing: the stun runs its time', () => {
    for (const c of [own(1800, 3), own(1800, 2, 0), own(1100, 2)])
      expect(controlOn(world([c]), ours, 1000, 5000, gd).map((x) => x.end)).toEqual([3700])
  })
})

describe('a CC held only while standing in an area ends with the area', () => {
  const gdZone = createGameData({
    codes: { events: {}, operations: {} },
    spells: { 1: ['SACRED_GROUND_EFFECT', 0, ''], 2: ['SACRED_GROUND', 30, ''] },
    items: {},
    weaponSpells: {},
    spellEffects: { SACRED_GROUND_EFFECT: { t: 'unit', cc: [['silence', 5]], z: [['SACRED_GROUND', 3]] } },
    spellTree: {},
    itemSpells: {},
    meta: { version: 'test' } as never,
  })
  const hitAt = (t: number, target: Player) =>
    ({
      t,
      kind: 'hit',
      spellInfo: gdZone.spell(1),
      casterEntity: { kind: 'player', player: enemy },
      targetEntity: { kind: 'player', player: target },
    }) as unknown as Cast

  // 2026-12-21: a Sacred Ground's 5 s silence on players, its area 3 s from its first hit (players cast right through it)
  it('from the first hit of the area: its seconds, not the silence', () => {
    const first = hitAt(1000, player('Player2', true))
    const later = hitAt(2500, ours)
    const world = { casts: [first, later], spellsByPlayer: new Map() } as unknown as World
    expect(controlOn(world, ours, 2500, 9000, gdZone).map((c) => c.end)).toEqual([4000])
  })
})

describe('their dives', () => {
  const action = (t: number, aim: [number, number], targets: number[]) =>
    ({
      castT: t,
      effectT: t,
      side: 'theirs',
      targets: new Set(targets),
      cast: { target: aim },
      player: enemy,
    }) as unknown as MajorAction
  const burst = (start: number, end: number, actions: MajorAction[]) => ({ side: 'theirs', start, end, actions }) as Burst

  it('after 3,5 s without a skill of theirs, somewhere else (15 m+) or on others of ours: two engages', () => {
    const first = burst(0, 2000, [action(0, [0, 0], [1, 2, 3])])
    expect(apartDives(first, burst(5600, 7000, [action(5600, [20, 0], [1, 2, 3])]))).toBe(true)
    expect(apartDives(first, burst(5600, 7000, [action(5600, [2, 0], [7, 8, 9])]))).toBe(true)
    // the same point and the same players: its stragglers
    expect(apartDives(first, burst(5600, 7000, [action(5600, [2, 0], [1, 2, 9])]))).toBe(false)
    // too soon after it: the same dive
    expect(apartDives(first, burst(4000, 7000, [action(4000, [30, 0], [7, 8])]))).toBe(false)
  })

  const freeze = { id: 'freeze', windowMs: [0, 3500] }
  const row = (status: string, castT: number | null) => ({
    player: ours,
    role: freeze,
    status,
    castT,
    offsetMs: null as number | null,
    spell: null,
    issues: ['não reagiu'],
    cooldown: { recastMs: 20_000 },
  })
  const dive = (start: number, damageTaken: number, r: ReturnType<typeof row>, afterDive?: PhaseEvaluation) =>
    ({
      phase: { theirs: { start, end: start + 2000, afterDive: afterDive?.phase.theirs } },
      attack: null,
      defense: { enemyStart: start, damageTaken, results: [r], survival: [] },
    }) as unknown as PhaseEvaluation

  it('answered on time on the next dive: held for it when the first was small, never late on the first', () => {
    const first = dive(0, 2_000, row('notUsed', null))
    heldForBigger([first, dive(5_600, 30_000, row('ok', 6_000), first)])
    expect(first.defense?.results[0]?.status).toBe('calm')
    expect(first.defense?.results[0]?.issues[0]).toBe('segurou para a investida seguinte deles: usou 6.00s depois')
  })

  it('used in the seconds both dives once shared, the next one not judging it: what the late gate says of that use', () => {
    // the late gate (evaluateDefense sets one on every not-used row) reads the use: late when it holds, never by itself
    const gated = (status: string) => {
      const first = dive(0, 30_000, row('notUsed', null))
      setLateGate(first.defense?.results[0] as never, (t, spell) => ({ ...row(status, t), spell, issues: [status] }) as never)
      heldForBigger([first, dive(5_600, 30_000, row('ok', null), first)], () => ({ t: 9_000, inOurDrop: false, spell: 'X' }))
      return first.defense?.results[0]
    }
    expect(gated('late')).toMatchObject({ status: 'late', castT: 9_000 })
    expect(gated('usedLater')?.status).toBe('usedLater')
  })
})
