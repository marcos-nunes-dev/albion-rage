// 2026-12-19 review of the battle mounts: a Behemoth's barrel silences 6.7 s (a fixed 6 s look-back read the player as
// free at the window); a Tower Chariot's barrel cuts the damage of the enemy it is on by 40% for 6 s (their drop's
// damage is not compared with the others').
import { createGameData } from '@ang/game-data'
import { describe, expect, it } from 'vitest'
import { controlOn } from '../src/control'
import { damageDownAt } from '../src/damage-down'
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
})
