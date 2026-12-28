// Node-only helpers: locate and load the generated game data from disk.

import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createGameData, type GameData, type Minimap, type RawGameData } from './index'

const PACKAGE_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')

/** Output of `pnpm run game-data` (gitignored). */
export const GENERATED_DIR = join(PACKAGE_ROOT, 'generated')
/** Display names (committed, see scripts/names.ts): used with any data dir, fixtures included. */
export const NAMES_DIR = join(PACKAGE_ROOT, 'names')
export const SPELL_NAMES_FILE = 'spells.pt-BR.json'
export const ITEM_NAMES_FILE = 'items.pt-BR.json'
export const SPELL_NAMES_EN_FILE = 'spells.en-US.json'
export const ITEM_NAMES_EN_FILE = 'items.en-US.json'
export const CLUSTER_NAMES_FILE = 'clusters.json'
/** Radius (m) of the area the game draws for each spell. Display only, like the names. */
export const SPELL_AREAS_FILE = 'spell-areas.json'
/** Cast range and movement of each spell (where a player could reach in a drop): [range, dash, speed bonus, speed seconds]. */
export const SPELL_REACH_FILE = 'spell-reach.json'
/** The shape of each spell's area (circle, cone, line), as the game draws it. Display only. */
export const SPELL_SHAPES_FILE = 'spell-shapes.json'
/** Zones with a top-down image (Albion Rage's own drawings): cluster -> [x, y, width, height]; images in names/minimaps/. */
export const MINIMAPS_FILE = 'minimaps.json'
/** Small sparse subset committed for offline tests and the demo. */
export const MINI_FIXTURE_DIR = join(PACKAGE_ROOT, 'fixtures', 'mini')

const FILES = {
  codes: 'codes.json',
  spells: 'spells.json',
  items: 'items.json',
  weaponSpells: 'weapon-spells.json',
  spellEffects: 'spell-effects.json',
  itemSpells: 'item-spells.json',
  /** Spell → the spells that set it off (scripts/spell-tree.ts); older data dirs have none. */
  spellTree: 'spell-tree.json',
  /** A shapeshifter's E → its form's spells and length (scripts/spell-tree.ts buildForms); older data dirs have none. */
  forms: 'forms.json',
  /** Spell → seconds of the Polymorph's critter CC (scripts/spell-tree.ts buildFormCc); older data dirs have none. */
  formCc: 'form-cc.json',
  /** Spell → its CC on players where spell-effects lists the mobs' too (scripts/spell-effects.ts buildPlayerCc); older data dirs have none. */
  playerCc: 'player-cc.json',
  /** Spell → the damage cut it puts on an enemy and its seconds (scripts/spell-effects.ts buildDamageDown); older data dirs have none. */
  damageDown: 'damage-down.json',
  /** Battle mount → the spells that are its work (scripts/battle-mounts.ts); older data dirs have none. */
  battleMounts: 'battle-mounts.json',
  /** Spell → seconds after its cast its effects can still land (scripts/spell-effects.ts buildLandingSpans); older data dirs have none. */
  landingSpans: 'landing-spans.json',
  /** Spell → its nominal cast time plus hit delay (scripts/spell-effects.ts buildCastDelays); older data dirs have none. */
  castDelays: 'cast-delays.json',
  meta: 'meta.json',
} as const

export function hasGameData(dir: string = GENERATED_DIR): boolean {
  return existsSync(join(dir, FILES.codes))
}

export function readRawGameData(dir: string = GENERATED_DIR): RawGameData {
  if (!hasGameData(dir)) {
    throw new Error(`Dados do jogo não encontrados em ${dir}. Rode "pnpm run game-data" primeiro.`)
  }
  const read = (file: string) => JSON.parse(readFileSync(join(dir, file), 'utf8'))
  return {
    codes: read(FILES.codes),
    spells: read(FILES.spells),
    items: read(FILES.items),
    weaponSpells: read(FILES.weaponSpells),
    spellEffects: read(FILES.spellEffects),
    itemSpells: read(FILES.itemSpells),
    ...(existsSync(join(dir, FILES.spellTree)) ? { spellTree: read(FILES.spellTree) } : {}),
    ...(existsSync(join(dir, FILES.forms)) ? { forms: read(FILES.forms) } : {}),
    ...(existsSync(join(dir, FILES.formCc)) ? { formCc: read(FILES.formCc) } : {}),
    ...(existsSync(join(dir, FILES.playerCc)) ? { playerCc: read(FILES.playerCc) } : {}),
    ...(existsSync(join(dir, FILES.battleMounts)) ? { battleMounts: read(FILES.battleMounts) } : {}),
    ...(existsSync(join(dir, FILES.damageDown)) ? { damageDown: read(FILES.damageDown) } : {}),
    ...(existsSync(join(dir, FILES.landingSpans)) ? { landingSpans: read(FILES.landingSpans) } : {}),
    ...(existsSync(join(dir, FILES.castDelays)) ? { castDelays: read(FILES.castDelays) } : {}),
    meta: read(FILES.meta),
    spellNames: readNames(SPELL_NAMES_FILE),
    itemNames: readNames(ITEM_NAMES_FILE),
    spellNamesEn: readNames(SPELL_NAMES_EN_FILE),
    itemNamesEn: readNames(ITEM_NAMES_EN_FILE),
    clusterNames: readNames(CLUSTER_NAMES_FILE),
    spellAreas: readNames(SPELL_AREAS_FILE) as unknown as Record<string, number>,
    spellReach: readNames(SPELL_REACH_FILE) as unknown as Record<string, [number, number, number, number]>,
    spellShapes: readNames(SPELL_SHAPES_FILE) as unknown as RawGameData['spellShapes'],
    minimap: readMinimap,
  }
}

let minimapBounds: Record<string, Minimap['bounds']> | null = null
const minimaps = new Map<string, Minimap | null>()

function readMinimap(cluster: string): Minimap | null {
  if (!minimaps.has(cluster)) {
    minimapBounds ??= readNames(MINIMAPS_FILE) as unknown as Record<string, Minimap['bounds']>
    const bounds = minimapBounds[cluster]
    const file = join(NAMES_DIR, 'minimaps', `${cluster}.png`)
    minimaps.set(
      cluster,
      bounds && existsSync(file) ? { src: `data:image/png;base64,${readFileSync(file).toString('base64')}`, bounds } : null,
    )
  }
  return minimaps.get(cluster) ?? null
}

function readNames(name: string): Record<string, string> {
  const file = join(NAMES_DIR, name)
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}
}

export function loadGameData(dir: string = GENERATED_DIR): GameData {
  const raw = readRawGameData(dir)
  // without it a spell's CC on players reads the mobs' longer one (an Arcane Orb's silence 3,36 s for 1,68 s): said
  if (!raw.playerCc && dir === GENERATED_DIR)
    console.warn(`game-data: ${FILES.playerCc} ausente em ${dir}; rode "pnpm game-data" (o CC em jogador usa a duração dos mobs)`)
  return createGameData(raw)
}

export { FILES as GAME_DATA_FILES }
