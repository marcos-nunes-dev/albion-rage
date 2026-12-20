// How long a CC holds on a hit: one definition (ccOfHit), each reader asking its own question of it.

import { createGameData } from '@ang/game-data'
import { describe, expect, it } from 'vitest'
import { ccOfHit, HOLDS_POSITION_CC } from '../src/control'
import { ccHolds } from '../src/metrics'
import type { Cast, Player } from '../src/world'

const gd = createGameData({
  codes: { events: {}, operations: {} },
  spells: [],
  items: {},
  weaponSpells: {},
  spellEffects: {
    // a short knockback listed before the stun of the same hit (spells.xml order): the stun is its CC
    SLAM: {
      t: 'ground',
      cc: [
        ['knockback', 0.5],
        ['stun', 2],
      ],
    },
    ORB: { t: 'unit', cc: [['silence', 1.68]] },
    SHOUT: {
      t: 'self',
      cc: [
        ['silence', 2],
        ['root', 1],
      ],
    },
  },
  itemSpells: {},
  meta: { version: 'test', generatedAt: '', spellCount: 0 },
})

describe('ccOfHit', () => {
  it('the longest variant, never the first listed', () => {
    expect(ccOfHit(gd, 'SLAM')).toEqual({ kind: 'stun', ms: 2000 })
    expect(ccOfHit(gd, 'NOTHING')).toBeNull()
  })

  it('of the kinds the reader asks for', () => {
    expect(ccOfHit(gd, 'ORB', HOLDS_POSITION_CC)).toBeNull()
    expect(ccOfHit(gd, 'SHOUT', HOLDS_POSITION_CC)).toEqual({ kind: 'root', ms: 1000 })
    expect(ccOfHit(gd, 'SHOUT')).toEqual({ kind: 'silence', ms: 2000 })
  })

  it('the CC seconds put on players read it: the stun of a knockback-and-stun hit', () => {
    const caster = { name: 'Player1', loadout: [] } as unknown as Player
    const hit = (t: number) => ({ t, kind: 'hit', targetObject: 7, spellInfo: { name: 'SLAM' } }) as unknown as Cast
    expect(ccHolds(gd)(hit(0), caster)).toEqual({ type: 'stun', seconds: 2 })
  })
})
