import type { GameData } from '@ang/game-data'
import { describe, expect, it } from 'vitest'
import { loadoutRoot } from '../src/util'
import type { Player } from '../src/world'

const names = ['', 'FLAMEPILLAR', 'CURSE_SKELETON_BARF_FDHR']
const gd = { spell: (i: number) => ({ name: names[i] }) } as unknown as GameData
const p = { loadout: [0, 1, 2] } as unknown as Player

describe('the loadout skill a spell belongs to', () => {
  it('a child spell by its family, or by its parent named inside it; anything else as it is', () => {
    expect(loadoutRoot(gd, p, 'FLAMEPILLAR_EFFECT')).toBe('FLAMEPILLAR')
    // the child named with a part inside its parent's name (only the enemy attack knew this one)
    expect(loadoutRoot(gd, p, 'CURSE_SKELETON_BARF_DAMAGE_FDHR')).toBe('CURSE_SKELETON_BARF_FDHR')
    expect(loadoutRoot(gd, p, 'SOMETHING_ELSE')).toBe('SOMETHING_ELSE')
    expect(loadoutRoot(gd, null, 'FLAMEPILLAR_EFFECT')).toBe('FLAMEPILLAR_EFFECT')
  })
})
