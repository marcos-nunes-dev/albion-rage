// Lookups over the pre-processed game metadata (see scripts/generate.ts).
// This module does no I/O: callers pass the JSON (see `@ang/game-data/node` for disk loading).

export type CodeMap = Record<string, number>

/** [uniqueName, recastSeconds, category] */
export type RawSpell = [string, number, string]
/** [uniqueName, englishName] */
export type RawItem = [string, string]

export interface RawGameData {
  codes: { events: CodeMap; operations: CodeMap }
  /** Dense array (generated) or sparse index -> spell map (test fixtures). */
  spells: RawSpell[] | Record<string, RawSpell>
  items: Record<string, RawItem>
  /** Weapon base name -> E-slot spell unique names. */
  weaponSpells: Record<string, string[]>
}

export interface Spell {
  index: number
  name: string
  recast: number
  category: string
}

export interface Item {
  index: number
  uniqueName: string
  name: string
  /** Unique name without tier and enchantment, e.g. 2H_AXE_AVALON. */
  base: string
}

export interface GameData {
  events: CodeMap
  operations: CodeMap
  eventName(code: number): string
  operationName(code: number): string
  spell(index: number): Spell
  item(index: number): Item | null
  weaponESpells(base: string | undefined): string[]
  spellIndex(name: string): number
  itemIndex(uniqueName: string): number
}

export function createGameData(raw: RawGameData): GameData {
  const eventNames = invert(raw.codes.events)
  const operationNames = invert(raw.codes.operations)
  const spells = raw.spells as Record<string, RawSpell | undefined>
  const items = raw.items as Record<string, RawItem | undefined>

  let spellIndexByName: Map<string, number> | null = null
  let itemIndexByName: Map<string, number> | null = null

  return {
    events: raw.codes.events,
    operations: raw.codes.operations,
    eventName: (code) => eventNames[code] ?? `Event${code}`,
    operationName: (code) => operationNames[code] ?? `Op${code}`,
    spell: (index) => {
      const s = spells[index]
      return s ? { index, name: s[0], recast: s[1], category: s[2] } : { index, name: `SPELL_${index}`, recast: 0, category: '' }
    },
    item: (index) => {
      const it = items[index]
      return it ? { index, uniqueName: it[0], name: it[1], base: baseItemName(it[0]) } : null
    },
    weaponESpells: (base) => (base ? (raw.weaponSpells[base] ?? []) : []),
    spellIndex: (name) => {
      spellIndexByName ??= indexByName(spells)
      return spellIndexByName.get(name) ?? -1
    },
    itemIndex: (uniqueName) => {
      itemIndexByName ??= indexByName(items)
      return itemIndexByName.get(uniqueName) ?? -1
    },
  }
}

export function baseItemName(uniqueName: string): string {
  return uniqueName.replace(/^T\d+_/, '').replace(/@\d+$/, '')
}

function invert(map: CodeMap): Record<number, string> {
  const out: Record<number, string> = {}
  for (const [name, code] of Object.entries(map)) out[code] = name
  return out
}

function indexByName(map: Record<string, [string, ...unknown[]] | undefined>): Map<string, number> {
  const out = new Map<string, number>()
  for (const [index, entry] of Object.entries(map)) {
    if (entry && !out.has(entry[0])) out.set(entry[0], Number(index))
  }
  return out
}
