import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createGameData } from '@ang/game-data'
import { describe, expect, it } from 'vitest'
import { parseComp } from '../src/comp'
import { armedAt, type Player } from '../src/world'

const comp = parseComp(JSON.parse(readFileSync(join(__dirname, '../../../configs/comps/zvz-generica.json'), 'utf8')))
const gd = createGameData({
  codes: { events: {}, operations: {} },
  spells: [],
  items: { 1: ['T8_2H_HAMMER', 'Hammer'], 2: ['T8_ARMOR_PLATE_SET2', 'Knight Armor'], 3: ['T8_ARMOR_PLATE_HELL', 'Demon Armor'] },
  weaponSpells: {},
  spellEffects: {},
  itemSpells: {},
  meta: { version: 'test', generatedAt: '', spellCount: 0 },
})
const at = (i: number) => gd.item(i)

// 2026-12-14 audit: a Knight Armor worn until 18:52 read eight "não usou Armadura Demoníaca" (the armor put on after)
describe('the gear worn at the time', () => {
  const p = {
    name: 'Player1',
    friendly: true,
    equipment: [at(1), null, null, at(3)],
    loadout: [],
    attackRole: comp.attack.roles.find((r) => r.id === 'cc') ?? null,
    defenseRoles: comp.defense.roles.filter((r) => r.id === 'demon'),
    defenseRole: comp.defense.roles.find((r) => r.id === 'demon') ?? null,
    gearLog: [
      { t: 0, equipment: [1, 0, 0, 2] },
      { t: 100_000, equipment: [1, 0, 0, 3] },
    ],
  } as unknown as Player

  it('an armor swapped in the fight: the armor worn then gives the defense, the weapon its job', () => {
    const before = armedAt(p, 50_000, comp, gd)
    expect(before.defenseRoles.map((r) => r.id)).toEqual(['knightarmor'])
    expect(before.attackRole?.id).toBe('cc')
    expect(armedAt(p, 150_000, comp, gd)).toBe(p)
  })
})
