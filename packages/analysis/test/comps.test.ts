// Every shipped comp template must parse, pass the editor checks and only name items that exist in the game data.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { checkComp, ENGAGE_SPELLS, parseComp } from '../src'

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
    const key = (r: {
      id: string
      match: { weapons?: string[]; items?: string[]; spells?: string[] }
      drop: { slots: string[]; spells?: string[] }
      activeMs?: number
    }) =>
      JSON.stringify([
        r.id,
        r.match.weapons ?? [],
        r.match.items ?? [],
        r.match.spells ?? [],
        r.drop.slots,
        r.drop.spells ?? [],
        r.activeMs,
      ])
    expect(ENEMY_DEFENSES.map(key).sort()).toEqual(generic.defense.roles.map(key).sort())
  })
})

describe('the automatic comp (zvz-generica)', () => {
  const generic = parseComp(JSON.parse(readFileSync(join(__dirname, '../../../configs/comps/zvz-generica.json'), 'utf8')))
  const mapped = new Set(generic.attack.roles.flatMap((r) => r.match.weapons))
  // a weapon whose E answers their engage (the Bedrock Mace's knockback) has its defense role instead
  const defends = new Set(generic.defense.roles.flatMap((r) => r.match.weapons))
  it('gives every engage weapon an attack role (nobody who opens fights is left out)', async () => {
    const { weaponRole } = await import('../src/weapon-roles')
    const src = readFileSync(join(__dirname, '../src/weapon-roles.ts'), 'utf8')
    const curated = [...src.matchAll(/^\s+'?([A-Z0-9_]+)'?: 'Tanque \/ engage'/gm)].map((m) => m[1] as string)
    expect(curated.length).toBeGreaterThan(10)
    expect(curated.filter((w) => weaponRole(w) === 'Tanque / engage' && !mapped.has(w) && !defends.has(w))).toEqual([])
  })
  it('gives every weapon of the game an attack role, except healers and supports (no drop)', async () => {
    const { weaponRole } = await import('../src/weapon-roles')
    const names = JSON.parse(readFileSync(join(root, 'packages', 'game-data', 'names', 'items.en-US.json'), 'utf8')) as Record<
      string,
      string
    >
    const spells = JSON.parse(readFileSync(join(root, 'packages', 'game-data', 'generated', 'weapon-spells.json'), 'utf8')) as Record<
      string,
      string[]
    >
    // the weapons in play: every one with skills, and the shapeshifter staffs (their E is a transform)
    const weapons = Object.keys(names).filter((k) => /^(MAIN|2H)_/.test(k) && (spells[k] || k.startsWith('2H_SHAPESHIFTER_')))
    expect(weapons.length).toBeGreaterThan(130)
    const loose = weapons.filter((w) => !mapped.has(w) && !defends.has(w) && weaponRole(w) !== 'Cura' && weaponRole(w) !== 'Suporte')
    expect(loose).toEqual([])
  })
  it('grades a drop with no CC that the Perma closes as a kite', () => {
    expect(generic.attack.kiteAnchor).toBe('perma')
    expect(generic.attack.roles.some((r) => r.id === 'perma')).toBe(true)
  })

  // the caller's review of 2026-12-10: what each of these weapons does in a drop
  const attackRoleOf = (weapon: string) => generic.attack.roles.find((r) => r.match.weapons.includes(weapon))?.id ?? null
  it("the Great Arcane's Time Freeze is a defense (it makes its targets invulnerable), never our drop's CC nor an engage", () => {
    expect(attackRoleOf('2H_ARCANESTAFF')).toBeNull()
    expect(generic.defense.roles.find((r) => r.match.weapons.includes('2H_ARCANESTAFF'))?.id).toBe('timefreeze')
    expect(ENGAGE_SPELLS).not.toContain('TIME_FREEZE')
  })
  it("the Kingmaker's short knockback is a burst, not a CC opening the drop", () => {
    expect(attackRoleOf('2H_CLAYMORE_AVALON')).toBe('burst')
    expect(ENGAGE_SPELLS).not.toContain('MAJESTIC_SMASH')
  })
  // Marcos, 2026-12-14: its Force of Nature throws the enemies 18 m away, out of our drop: a peel on their engage
  it("the Bedrock Mace's knockback is a defense, never our drop's CC nor an engage", () => {
    expect(attackRoleOf('MAIN_ROCKMACE_KEEPER')).toBeNull()
    expect(generic.defense.roles.find((r) => r.match.weapons.includes('MAIN_ROCKMACE_KEEPER'))?.id).toBe('forceofnature')
    expect(ENGAGE_SPELLS).not.toContain('PRIMALSLAM')
  })
  // Marcos, 2026-12-14: the eagle's dive is the fight's top AoE damage (a 262k Lightcaller judged as a support)
  it("the Lightcaller is a burst damage dealer, its drop the eagle's Judgment", async () => {
    const { weaponRole } = await import('../src/weapon-roles')
    expect(weaponRole('2H_SHAPESHIFTER_AVALON')).toBe('Dano')
    expect(attackRoleOf('2H_SHAPESHIFTER_AVALON')).toBe('burst')
    expect(generic.attack.roles.find((r) => r.id === 'burst')?.drop.spells).toContain('AVALON_EAGLE_AIR_STRIKE')
  })
  // Marcos, 2026-12-14: the cobra's Serpent's Gaze stuns 3 s in a cone: a CC of the drop, not damage
  it('the Stillgaze is a CC of the drop', async () => {
    const { weaponRole } = await import('../src/weapon-roles')
    expect(attackRoleOf('2H_SHAPESHIFTER_CRYSTAL')).toBe('cc')
    expect(weaponRole('2H_SHAPESHIFTER_CRYSTAL')).not.toBe('Dano')
    expect(generic.attack.roles.find((r) => r.id === 'cc')?.drop.spells).toContain('CRYSTAL_COBRA_PETRIFY')
  })
  it('the Earthrune is a tank (its Golem opens the drop): no support excuse', async () => {
    const { weaponRole } = await import('../src/weapon-roles')
    expect(attackRoleOf('2H_SHAPESHIFTER_KEEPER')).toBe('cc')
    expect(weaponRole('2H_SHAPESHIFTER_KEEPER')).toBe('Tanque / engage')
  })
})

describe('the role of a weapon', () => {
  it('the doubtful supports read as support (a ZvZ caller call), Staff of Balance too', async () => {
    const { weaponRole } = await import('../src/weapon-roles')
    // Rootbound, Icicle, Occult, Shadowcaller, Staff of Balance
    for (const w of [
      '2H_SHAPESHIFTER_SET2',
      '2H_ICEGAUNTLETS_HELL',
      '2H_ARCANESTAFF_HELL',
      'MAIN_CURSEDSTAFF_AVALON',
      '2H_ROCKSTAFF_KEEPER',
    ])
      expect([w, weaponRole(w)]).toEqual([w, 'Suporte'])
    // damage that reads like support stays damage; healers by family
    expect(weaponRole('2H_ARCANE_RINGPAIR_AVALON')).toBe('Dano')
    expect(weaponRole('2H_HOLYSTAFF_HELL')).toBe('Cura')
  })
})
