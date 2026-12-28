// Downloads the game metadata the analyzer needs and pre-processes it into generated/*.json:
//  - Photon event/operation codes (from StatisticsAnalysisTool, kept up to date after patches)
//  - spells.xml  -> spell index -> unique name (index = document order, like the game client)
//  - items.txt   -> item index -> unique name (equipment ids in NewCharacter events)
//  - items.xml   -> weapon -> E-slot spells (the "drop" skill of each weapon), item -> active spells
//  - spells.xml  -> spell -> CC / pierce / targeting (spell-effects.json)
//  - spells.xml  -> which spell sets off which (spell-tree.json)
//  - spells.xml + transformations.xml -> a shapeshifter's E -> its form's spells and length (forms.json)
//  - spells.xml  -> the Polymorph's critter CC, which spell-effects does not read (form-cc.json)
//  - spells.xml  -> each spell's CC on players where spell-effects lists the mobs' too (player-cc.json)
//  - items.xml   -> battle mounts and the spells that are their work (battle-mounts.json)
//  - spells.xml  -> how long after its cast a spell's effects can still land (landing-spans.json)
//  - meta.json   -> version hash of the generated data (recorded in every segment)
// Run again after every Albion patch: `pnpm run game-data -- --force`

import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { CodeMap, RawItem, RawSpell } from '../src/index'
import { baseItemName } from '../src/index'
import { GAME_DATA_FILES, GENERATED_DIR } from '../src/node'
import { scanTags } from '../src/xml-scan'
import { buildBattleMounts } from './battle-mounts'
import { buildCastDelays, buildDamageDown, buildLandingSpans, buildPlayerCc, buildSpellEffects } from './spell-effects'
import { buildFormCc, buildForms, buildSpellTree } from './spell-tree'

const RAW = join(GENERATED_DIR, 'raw')
const force = process.argv.includes('--force')

const SOURCES = {
  'EventCodes.cs':
    'https://raw.githubusercontent.com/Triky313/AlbionOnline-StatisticsAnalysis/main/src/StatisticsAnalysisTool/Network/EventCodes.cs',
  'OperationCodes.cs':
    'https://raw.githubusercontent.com/Triky313/AlbionOnline-StatisticsAnalysis/main/src/StatisticsAnalysisTool/Network/OperationCodes.cs',
  'spells.xml': 'https://raw.githubusercontent.com/ao-data/ao-bin-dumps/master/spells.xml',
  'items.xml': 'https://raw.githubusercontent.com/ao-data/ao-bin-dumps/master/items.xml',
  'items.txt': 'https://raw.githubusercontent.com/ao-data/ao-bin-dumps/master/formatted/items.txt',
  'transformations.xml': 'https://raw.githubusercontent.com/ao-data/ao-bin-dumps/master/transformations.xml',
} as const

type SourceName = keyof typeof SOURCES

async function download(name: SourceName): Promise<string> {
  const file = join(RAW, name)
  if (existsSync(file) && !force) return readFileSync(file, 'utf8')
  process.stdout.write(`  baixando ${name}... `)
  const res = await fetch(SOURCES[name])
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`)
  const text = await res.text()
  writeFileSync(file, text)
  console.log(`${(text.length / 1e6).toFixed(1)} MB`)
  return text
}

function parseEnum(cs: string): CodeMap {
  const body =
    cs
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/.*$/gm, '')
      .split('{')[1]
      ?.split('}')[0] ?? ''
  const out: CodeMap = {}
  let next = 0
  for (const raw of body.split(',')) {
    const entry = raw.trim()
    if (!entry) continue
    const [name = '', value] = entry.split('=').map((s) => s.trim())
    next = value !== undefined ? Number(value) : next
    out[name] = next++
  }
  return out
}

// Same indexing as the client / StatisticsAnalysisTool SpellData.BuildSpells:
// every top-level passive/active/toggle spell gets an index, and an activespell with a
// <channelingspell> child consumes one extra index.
function buildSpells(xml: string): RawSpell[] {
  const spells: RawSpell[] = []
  let depth = 0
  let current: { name: string; kind: string; recast: number; category: string; channeling: boolean } | null = null
  for (const tag of scanTags(xml)) {
    if (tag.type === 'open') {
      depth++
      if (depth === 2 && tag.name !== 'colortag') {
        current = {
          name: tag.attrs.uniquename ?? '',
          kind: tag.name,
          recast: Number(tag.attrs.recastdelay ?? 0),
          category: tag.attrs.category ?? '',
          channeling: false,
        }
      } else if (depth === 3 && current && tag.name === 'channelingspell') {
        current.channeling = true
      }
    } else {
      if (depth === 2 && current && tag.name === current.kind) {
        if (['passivespell', 'activespell', 'togglespell'].includes(current.kind)) {
          spells.push([current.name, current.recast, current.category])
          if (current.kind === 'activespell' && current.channeling) {
            spells.push([`${current.name}#CHANNEL`, current.recast, current.category])
          }
        }
        current = null
      }
      depth--
    }
  }
  return spells
}

function buildItems(txt: string): Record<string, RawItem> {
  const items: Record<string, RawItem> = {}
  for (const line of txt.split(/\r?\n/)) {
    const m = line.match(/^\s*(\d+):\s*(\S+)\s*(?::\s*(.*))?$/)
    if (m) items[m[1] as string] = [m[2] as string, (m[3] ?? '').trim()]
  }
  return items
}

// weapon base name (no tier/enchant) -> E-slot spells. Items can reference a shared list
// (Q/W of the weapon line) and add their own unique E in their own <craftingspelllist>.
function buildWeaponSpells(xml: string): Record<string, string[]> {
  const ITEM_TAGS = new Set(['weapon', 'equipmentitem'])
  const result: Record<string, string[]> = {}
  let item: { name: string; e: Set<string> } | null = null
  let inList = false
  for (const tag of scanTags(xml)) {
    if (tag.type === 'open') {
      if (ITEM_TAGS.has(tag.name) && !item) {
        item = { name: tag.attrs.uniquename ?? '', e: new Set() }
      } else if (item && tag.name === 'craftingspelllist') {
        inList = true
      } else if (item && inList && tag.name === 'craftspell' && /(^|,)3(,|$)/.test(tag.attrs.slots ?? '')) {
        item.e.add(tag.attrs.uniquename ?? '')
      }
    } else if (tag.name === 'craftingspelllist') {
      inList = false
    } else if (item && ITEM_TAGS.has(tag.name)) {
      const base = baseItemName(item.name)
      if (item.e.size && !result[base]) result[base] = [...item.e]
      item = null
    }
  }
  return result
}

// item base name -> selectable active spells (no `slots` attribute, or slot 3) of its own list.
// Covers armor/helmet/shoes/offhand skills such as Demon Armor's.
function buildItemSpells(xml: string): Record<string, string[]> {
  const ITEM_TAGS = new Set(['weapon', 'equipmentitem'])
  const result: Record<string, string[]> = {}
  let item: { name: string; spells: Set<string> } | null = null
  let inList = false
  for (const tag of scanTags(xml)) {
    if (tag.type === 'open') {
      if (ITEM_TAGS.has(tag.name) && !item) {
        item = { name: tag.attrs.uniquename ?? '', spells: new Set() }
      } else if (item && tag.name === 'craftingspelllist') {
        inList = true
      } else if (item && inList && tag.name === 'craftspell' && tag.attrs.uniquename) {
        const slots = tag.attrs.slots
        const active = !tag.attrs.uniquename.startsWith('PASSIVE_')
        if (active && (slots === undefined || /(^|,)3(,|$)/.test(slots))) item.spells.add(tag.attrs.uniquename)
      }
    } else if (tag.name === 'craftingspelllist') {
      inList = false
    } else if (item && ITEM_TAGS.has(tag.name)) {
      const base = baseItemName(item.name)
      if (item.spells.size && !result[base]) result[base] = [...item.spells]
      item = null
    }
  }
  return result
}

async function main(): Promise<void> {
  mkdirSync(RAW, { recursive: true })
  console.log(`Atualizando dados do jogo em ${GENERATED_DIR} ...`)

  const [eventsCs, opsCs, spellsXml, itemsXml, itemsTxt, transformationsXml] = await Promise.all(
    (Object.keys(SOURCES) as SourceName[]).map((name) => download(name)),
  )

  const codes = { events: parseEnum(eventsCs as string), operations: parseEnum(opsCs as string) }
  const spells = buildSpells(spellsXml as string)
  const items = buildItems(itemsTxt as string)
  const weaponSpells = buildWeaponSpells(itemsXml as string)
  const itemSpells = buildItemSpells(itemsXml as string)
  const spellEffects = buildSpellEffects(spellsXml as string)
  // which skill each hit belongs to (not what the app decodes: outside the version)
  const spellTree = buildSpellTree(spellsXml as string)
  // a shapeshifter's E -> its form's spells (outside the version too)
  const forms = buildForms(spellsXml as string, transformationsXml as string)
  // the Polymorph's critter CC (outside the version too)
  const formCc = buildFormCc(spellsXml as string)
  // the CC on players, apart from the mobs' (outside the version too)
  const playerCc = buildPlayerCc(spellsXml as string)
  // debuffs that cut the damage an enemy deals (outside the version too)
  const damageDown = buildDamageDown(spellsXml as string)
  // how long after its cast a spell's effects can still land (outside the version too)
  const landingSpans = buildLandingSpans(spellsXml as string)
  // a spell's nominal cast time and hit delay (outside the version too)
  const castDelays = buildCastDelays(spellsXml as string)
  // battle mounts and their work spells (outside the version too)
  const battleMounts = buildBattleMounts(itemsXml as string)
  // The version is the data the app decodes with (not the raw dumps): a patch that changes nothing we
  // read keeps the version, and the app, the server and every recorder agree on it.
  const hash = createHash('sha1')
  for (const data of [codes, spells, items, weaponSpells, itemSpells, spellEffects]) hash.update(JSON.stringify(data))
  const meta = { version: hash.digest('hex').slice(0, 12), generatedAt: new Date().toISOString(), spellCount: spells.length }

  writeFileSync(join(GENERATED_DIR, GAME_DATA_FILES.codes), JSON.stringify(codes))
  writeFileSync(join(GENERATED_DIR, GAME_DATA_FILES.spells), JSON.stringify(spells))
  writeFileSync(join(GENERATED_DIR, GAME_DATA_FILES.items), JSON.stringify(items))
  writeFileSync(join(GENERATED_DIR, GAME_DATA_FILES.weaponSpells), JSON.stringify(weaponSpells, null, 1))
  writeFileSync(join(GENERATED_DIR, GAME_DATA_FILES.itemSpells), JSON.stringify(itemSpells))
  writeFileSync(join(GENERATED_DIR, GAME_DATA_FILES.spellEffects), JSON.stringify(spellEffects))
  writeFileSync(join(GENERATED_DIR, GAME_DATA_FILES.spellTree), JSON.stringify(spellTree))
  writeFileSync(join(GENERATED_DIR, GAME_DATA_FILES.forms), JSON.stringify(forms))
  writeFileSync(join(GENERATED_DIR, GAME_DATA_FILES.formCc), JSON.stringify(formCc))
  writeFileSync(join(GENERATED_DIR, GAME_DATA_FILES.playerCc), JSON.stringify(playerCc))
  writeFileSync(join(GENERATED_DIR, GAME_DATA_FILES.damageDown), JSON.stringify(damageDown))
  writeFileSync(join(GENERATED_DIR, GAME_DATA_FILES.battleMounts), JSON.stringify(battleMounts))
  writeFileSync(join(GENERATED_DIR, GAME_DATA_FILES.landingSpans), JSON.stringify(landingSpans))
  writeFileSync(join(GENERATED_DIR, GAME_DATA_FILES.castDelays), JSON.stringify(castDelays))
  writeFileSync(join(GENERATED_DIR, GAME_DATA_FILES.meta), JSON.stringify(meta, null, 1))

  console.log(
    `OK: ${Object.keys(codes.events).length} eventos, ${Object.keys(codes.operations).length} operações, ` +
      `${spells.length} spells, ${Object.keys(items).length} itens, ${Object.keys(weaponSpells).length} armas com E, ` +
      `${Object.values(spellEffects).filter((e) => e.cc || e.pierce).length} spells com CC/pierce (versão ${meta.version}).`,
  )
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
