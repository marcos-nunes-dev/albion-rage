// Builds packages/game-data/fixtures/mini: the sparse subset of game data the synthetic fight
// and the tests need, so they run offline and never skip. Indices are preserved.
// Run after `pnpm run game-data` whenever the simulation changes: `pnpm --filter @ang/cli run fixture`.

import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { RawItem, RawSpell } from '@ang/game-data'
import { GAME_DATA_FILES, loadGameData, MINI_FIXTURE_DIR, readRawGameData } from '@ang/game-data/node'
import { SIM_FALLBACK_SPELL, SIM_ITEM_BASES } from '../src/sim/kite-fight'

const raw = readRawGameData()
const gd = loadGameData()
const spells = raw.spells as Record<string, RawSpell>

const items: Record<string, RawItem> = {}
const spellSubset: Record<string, RawSpell> = {}
const weaponSpells: Record<string, string[]> = {}

const addSpell = (name: string) => {
  const index = gd.spellIndex(name)
  if (index >= 0) spellSubset[index] = spells[index] as RawSpell
}

for (const base of SIM_ITEM_BASES) {
  const index = gd.itemIndex(`T8_${base}`)
  if (index < 0) throw new Error(`item T8_${base} não encontrado`)
  items[index] = raw.items[index] as RawItem
  const e = gd.weaponESpells(base)
  if (e.length) weaponSpells[base] = e
  for (const name of e) {
    addSpell(name)
    addSpell(`${name}_EFFECT`)
  }
}
addSpell(SIM_FALLBACK_SPELL)

mkdirSync(MINI_FIXTURE_DIR, { recursive: true })
writeFileSync(join(MINI_FIXTURE_DIR, GAME_DATA_FILES.codes), JSON.stringify(raw.codes))
writeFileSync(join(MINI_FIXTURE_DIR, GAME_DATA_FILES.spells), JSON.stringify(spellSubset, null, 1))
writeFileSync(join(MINI_FIXTURE_DIR, GAME_DATA_FILES.items), JSON.stringify(items, null, 1))
writeFileSync(join(MINI_FIXTURE_DIR, GAME_DATA_FILES.weaponSpells), JSON.stringify(weaponSpells, null, 1))
console.log(`Fixture: ${Object.keys(items).length} itens, ${Object.keys(spellSubset).length} spells -> ${MINI_FIXTURE_DIR}`)
