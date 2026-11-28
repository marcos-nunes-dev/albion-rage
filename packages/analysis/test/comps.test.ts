// Every shipped comp template must parse, pass the editor checks and only name items that exist in the game data.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { checkComp, parseComp } from '../src'

const root = join(import.meta.dirname, '..', '..', '..')
const compsDir = join(root, 'configs', 'comps')
const files = readdirSync(compsDir).filter((f) => f.endsWith('.json'))

// Base names (no tier/enchant) of every item in the generated game data.
const items = JSON.parse(readFileSync(join(root, 'packages', 'game-data', 'generated', 'items.json'), 'utf8')) as Record<
  string,
  [string, string]
>
const bases = new Set(Object.values(items).map(([unique]) => unique.replace(/^T\d_/, '').replace(/@\d+$/, '')))

describe('configs/comps', () => {
  it('has templates', () => expect(files.length).toBeGreaterThan(0))

  for (const file of files) {
    it(`${file} is a valid comp with real item names`, () => {
      const raw = JSON.parse(readFileSync(join(compsDir, file), 'utf8'))
      const comp = parseComp(raw)
      expect(checkComp(raw).problems).toEqual([])

      const roles = [...comp.attack.roles, ...comp.defense.roles]
      expect(new Set(comp.attack.roles.map((r) => r.id)).size).toBe(comp.attack.roles.length)
      expect(new Set(comp.defense.roles.map((r) => r.id)).size).toBe(comp.defense.roles.length)

      const unknown = roles.flatMap((r) => [...r.match.weapons, ...r.match.items]).filter((name) => !bases.has(name))
      expect(unknown).toEqual([])

      // A weapon in two attack roles would silently go to the first one.
      const weapons = comp.attack.roles.flatMap((r) => r.match.weapons)
      expect(weapons.filter((w, i) => weapons.indexOf(w) !== i)).toEqual([])
    })
  }
})

describe('enemy defense catalog', () => {
  it('matches the generic comp defense roles (items, slots, protection time)', async () => {
    const { ENEMY_DEFENSES } = await import('../src/defense-catalog')
    const { readFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const generic = JSON.parse(readFileSync(join(__dirname, '../../../configs/comps/zvz-generica.json'), 'utf8'))
    const key = (r: { id: string; match: { weapons?: string[]; items?: string[] }; drop: { slots: string[] }; activeMs?: number }) =>
      JSON.stringify([r.id, r.match.weapons ?? [], r.match.items ?? [], r.drop.slots, r.activeMs])
    expect(ENEMY_DEFENSES.map(key).sort()).toEqual(generic.defense.roles.map(key).sort())
  })
})
