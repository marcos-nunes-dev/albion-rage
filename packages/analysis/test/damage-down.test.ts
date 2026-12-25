// 2026-12-19 review of the battle mounts: a Behemoth's barrel silences 6.7 s (a fixed 6 s look-back read the player as
// free at the window); a Tower Chariot's barrel cuts the damage of the enemy it is on by 40% for 6 s (their drop's
// damage is not compared with the others').
import { createGameData } from '@ang/game-data'
import { describe, expect, it } from 'vitest'
import { damageSeconds } from '../src/breakdown/types'
import { controlOn } from '../src/control'
import { damageCutTime, damageDownAt, damageLostIn, MAX_LOST_SHARE } from '../src/damage-down'
import type { Cast, Player, World } from '../src/world'

const gd = createGameData({
  codes: { events: {}, operations: {} },
  spells: { 1: ['STICKY_BARREL_EFFECT', 0, ''], 2: ['CHARIOT_BARREL_EFFECT', 0, ''], 3: ['SWORD_PASSIVE', 0, ''] },
  items: {},
  weaponSpells: { BEHEMOTH: ['STICKY_BARREL'] },
  spellEffects: { STICKY_BARREL: { t: 'ground' }, STICKY_BARREL_EFFECT: { t: 'unit', cc: [['silence', 6.7]] } },
  spellTree: { STICKY_BARREL_EFFECT: ['STICKY_BARREL'] },
  itemSpells: {},
  damageDown: { CHARIOT_BARREL_EFFECT: [0.4, 6], SWORD_PASSIVE: [0.02, 2] },
  meta: { version: 'test' } as never,
})
const player = (name: string, friendly: boolean) => ({ name, friendly }) as Player
const ours = player('Player1', true)
const theirs = player('Enemy1', false)
const spell = (index: number) => gd.spell(index)

describe('enemy CC and damage cuts, from the game data', () => {
  it('a silence longer than 6 s still holds the player at the window', () => {
    const hit = {
      t: 1000,
      kind: 'hit',
      spellInfo: spell(1),
      casterEntity: { kind: 'player', player: theirs },
      targetEntity: { kind: 'player', player: ours },
    } as unknown as Cast
    const world = { casts: [hit] } as unknown as World
    // the window opens 6.5 s after the silence: still silenced (until 7.7 s)
    expect(controlOn(world, ours, 7500, 9000, gd).map((c) => c.kind)).toEqual(['silence'])
    expect(controlOn(world, ours, 7800, 9000, gd)).toEqual([])
  })

  it('a damage cut counts its game seconds from when it showed up, small ones never', () => {
    const world = {
      gains: [
        { t: 1000, target: ours, spell: spell(3) },
        { t: 2000, target: ours, spell: spell(2) },
        { t: 2000, target: theirs, spell: spell(2) },
      ],
    } as unknown as World
    expect(damageDownAt(world, ours, 1500, gd)).toBeNull()
    expect(damageDownAt(world, ours, 7900, gd)).toEqual({ spell: 'CHARIOT_BARREL_EFFECT', cut: 0.4 })
    expect(damageDownAt(world, ours, 8100, gd)).toBeNull()
  })

  // 2026-12-21 (Marcos): damage per minute leaves out what a cut took, counted at its cut, never more than half the time
  it('time under a damage cut is counted at its cut, inside the fighting only, half of it at most', () => {
    const world = {
      gains: [
        // a barrel showing twice inside its 6 s (one stretch, 2-9 s) and a passive too small to count
        { t: 2000, target: ours, spell: spell(2) },
        { t: 3000, target: ours, spell: spell(2) },
        { t: 2000, target: ours, spell: spell(3) },
      ],
    } as unknown as World
    // fighting 0-20 s: 7 s under -40% = 2.8 s lost
    expect(damageCutTime(world, ours, gd, [[0, 20_000]])).toEqual({ s: 7, lostS: 3, lost: [[2000, 9000, 0.4]] })
    // fighting only 5-20 s: 4 s of it under the cut
    expect(damageCutTime(world, ours, gd, [[5000, 20_000]])).toEqual({ s: 4, lostS: 2, lost: [[5000, 9000, 0.4]] })
    // fighting only inside the cut: half of it at most
    expect(damageCutTime(world, ours, gd, [[2000, 9000]]).lostS).toBe(3)
    expect(damageCutTime(world, theirs, gd, [[0, 20_000]])).toEqual({ s: 0, lostS: 0, lost: [] })
    // the seconds damage per minute divides by only ever shrink
    expect(damageSeconds({ activeS: 60, damageCut: { s: 7, lostS: 3 } })).toBe(57)
    expect(damageSeconds({ activeS: 60 })).toBe(60)
  })

  // review 2026-12-25 (uma-verdade U2): the Função × função divided a stretch's damage by its whole time in combat;
  // a stretch leaves out the cut's own stretches inside it, by the same rule
  it('a stretch of the fight leaves out the cut inside it, at its cut, half of its time at most', () => {
    const lost: [number, number, number][] = [[2, 9, 0.4]]
    expect(damageLostIn(lost, [5, 20], 15, MAX_LOST_SHARE)).toBeCloseTo(1.6)
    expect(damageLostIn(lost, [10, 20], 10, MAX_LOST_SHARE)).toBe(0)
    expect(damageLostIn([[0, 10, 0.8]], [0, 10], 10, MAX_LOST_SHARE)).toBe(5)
  })
})
