// Lookups over the pre-processed game metadata in data/ (see scripts/update-game-data.js).

import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const DATA = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'data')

function load(name) {
  const file = join(DATA, name)
  if (!existsSync(file)) {
    throw new Error(`data/${name} não encontrado. Rode "npm run setup" primeiro.`)
  }
  return JSON.parse(readFileSync(file, 'utf8'))
}

let cache = null

export function gameData() {
  if (cache) return cache
  const codes = load('codes.json')
  const spells = load('spells.json')
  const items = load('items.json')
  const weaponSpells = load('weapon-spells.json')

  const eventNames = invert(codes.events)
  const operationNames = invert(codes.operations)

  cache = {
    events: codes.events,
    operations: codes.operations,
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
    weaponESpells: (base) => weaponSpells[base] ?? [],
    spellIndex: (name) => spells.findIndex((s) => s[0] === name),
    itemIndex: (uniqueName) => Number(Object.keys(items).find((k) => items[k][0] === uniqueName) ?? -1),
  }
  return cache
}

export function baseItemName(uniqueName) {
  return uniqueName.replace(/^T\d+_/, '').replace(/@\d+$/, '')
}

function invert(map) {
  const out = {}
  for (const [name, code] of Object.entries(map)) out[code] = name
  return out
}
