import type { GameData, Spell } from '@ang/game-data'
import { describe, expect, it } from 'vitest'
import { type Cast, cooldownAt, type Player, type World } from '../src'

const E = 3460 // index of the E spell in this fake loadout
const spell = (index: number): Spell => ({
  index,
  name: index === E ? 'DIVINE_JUMP' : `S${index}`,
  recast: index === E ? 30 : 0,
  category: '',
})
const gd = { spell, weaponESpells: () => [] } as unknown as GameData
const role = { drop: { slots: ['E' as const], spells: [], any: false } }

function setup(recorder: boolean, updates: { t: number; slot: number; end: number }[] = []) {
  const player: Player = {
    name: 'Ana',
    guid: null,
    guild: '',
    alliance: '',
    equipment: [],
    loadout: [-1, -1, E],
    attackRole: null,
    defenseRole: null,
    friendly: true,
    recorder: recorder ? 0 : null,
    seen: Array.from({ length: 100 }, (_, i) => i * 1000),
  }
  const cast = { t: 10_000, kind: 'spell', spell: E, seq: 3, spellInfo: spell(E) } as unknown as Cast
  const world = { spellsByPlayer: new Map([['Ana', [cast]]]), cooldownUpdates: new Map([['Ana', updates]]) } as unknown as World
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
})
