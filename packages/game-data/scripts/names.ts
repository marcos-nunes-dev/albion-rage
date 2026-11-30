// Brazilian Portuguese display names of the spells, from the game's localization dump, into
// names/spells.pt-BR.json (committed: the dump is ~77 MB and the deploys should not download it).
// Display only: not part of the game data version. Run again after a patch: `pnpm --filter @ang/game-data run names`

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  CLUSTER_NAMES_FILE,
  GENERATED_DIR,
  ITEM_NAMES_FILE,
  NAMES_DIR,
  SPELL_AREAS_FILE,
  SPELL_NAMES_FILE,
  SPELL_REACH_FILE,
} from '../src/node'
import { scanTags } from '../src/xml-scan'

const SOURCE = 'https://raw.githubusercontent.com/ao-data/ao-bin-dumps/master/localization.xml'
const WORLD = 'https://raw.githubusercontent.com/ao-data/ao-bin-dumps/master/cluster/world.xml'
const RAW = join(GENERATED_DIR, 'raw', 'localization.xml')
const force = process.argv.includes('--force')

async function main(): Promise<void> {
  if (!existsSync(RAW) || force) {
    mkdirSync(join(GENERATED_DIR, 'raw'), { recursive: true })
    process.stdout.write('  baixando localization.xml... ')
    const res = await fetch(SOURCE)
    if (!res.ok) throw new Error(`localization.xml: HTTP ${res.status}`)
    writeFileSync(RAW, await res.text())
    console.log('ok')
  }
  const xml = readFileSync(RAW, 'utf8')
  // <tu tuid="@SPELLS_NAME"> ... <tuv xml:lang="PT-BR"><seg>Nome</seg></tuv> ... </tu>
  const UNIT = /<tu tuid="@SPELLS_([A-Z0-9_]+)">([\s\S]*?)<\/tu>/g
  const PT = /<tuv xml:lang="PT-BR">\s*<seg>([\s\S]*?)<\/seg>/
  const names: Record<string, string> = {}
  for (let m = UNIT.exec(xml); m; m = UNIT.exec(xml)) {
    const [, key = '', body = ''] = m
    if (key.endsWith('_DESC')) continue
    const name = PT.exec(body)?.[1]?.trim()
    if (name) names[key] = decode(name)
  }
  // A spell whose name is another's (namelocatag="@SPELLS_GROUNDFREEZE" on SHATTER_Q) takes that one
  const spellsXml = join(GENERATED_DIR, 'raw', 'spells.xml')
  if (existsSync(spellsXml)) {
    const TAG = /uniquename="([A-Z0-9_]+)"[^>]*?namelocatag="@SPELLS_([A-Z0-9_]+)"/g
    const xmlText = readFileSync(spellsXml, 'utf8')
    for (let m = TAG.exec(xmlText); m; m = TAG.exec(xmlText)) {
      const [, spell = '', key = ''] = m
      const name = names[key]
      if (!names[spell] && name) names[spell] = name
    }
  }
  mkdirSync(NAMES_DIR, { recursive: true })
  // The area the game draws for each spell (effectarearadius, on a child of the spell element)
  if (existsSync(spellsXml)) {
    const areas: Record<string, number> = {}
    const SPELL_TAGS = new Set(['activespell', 'passivespell', 'togglespell'])
    let current: string | null = null
    for (const tag of scanTags(readFileSync(spellsXml, 'utf8'))) {
      if (tag.type === 'close') {
        if (SPELL_TAGS.has(tag.name)) current = null
        continue
      }
      if (SPELL_TAGS.has(tag.name) && tag.attrs.uniquename) current = tag.attrs.uniquename
      const radius = Number(tag.attrs.effectarearadius)
      if (current && radius > 0 && areas[current] == null) areas[current] = radius
    }
    writeFileSync(join(NAMES_DIR, SPELL_AREAS_FILE), `${JSON.stringify(areas)}\n`)
    console.log(`OK: ${Object.keys(areas).length} áreas de spells.`)

    // How far each active spell reaches and moves its caster: cast range; a movement skill aimed at
    // the ground moves the caster that far (blink, jump, dash); a move speed buff (bonus, seconds).
    const reach: Record<string, [number, number, number, number]> = {}
    let spell: string | null = null
    for (const tag of scanTags(readFileSync(spellsXml, 'utf8'))) {
      if (tag.type === 'close') {
        if (tag.name === 'activespell') spell = null
        continue
      }
      if (tag.name === 'activespell' && tag.attrs.uniquename) {
        spell = tag.attrs.uniquename
        const range = Number(tag.attrs.castrange) || 0
        const dash = tag.attrs.uitype === 'movement' && tag.attrs.target === 'ground' ? range : 0
        if (range > 0) reach[spell] = [range, dash, 0, 0]
        continue
      }
      if (!spell) continue
      const entry = reach[spell]
      // a ground skill that moves its caster (a child with a movespeed: Purifying Dash, Jump) is a dash
      if (entry && !entry[1] && tag.attrs.movespeed) entry[1] = entry[0]
      // a speed buff on the caster (a slow on itself, like Arrow Rain's, does not help reach)
      const bonus = Number(tag.attrs.value) || 0
      if (tag.name === 'buffovertime' && tag.attrs.type === 'movespeedbonus' && bonus > 0 && !entry?.[2])
        reach[spell] = [entry?.[0] ?? 0, entry?.[1] ?? 0, bonus, Number(tag.attrs.time) || 0]
    }
    writeFileSync(join(NAMES_DIR, SPELL_REACH_FILE), `${JSON.stringify(reach)}\n`)
    console.log(`OK: ${Object.keys(reach).length} alcances de spells.`)
  }
  const sorted = Object.fromEntries(Object.entries(names).sort(([a], [b]) => a.localeCompare(b)))
  writeFileSync(join(NAMES_DIR, SPELL_NAMES_FILE), `${JSON.stringify(sorted, null, 1)}\n`)
  console.log(`OK: ${Object.keys(sorted).length} nomes de spells em PT-BR.`)

  // Items by base name (no tier): "Queda Santa do Ancião" (T8) -> "Queda Santa"
  const ITEM = /<tu tuid="@ITEMS_T[1-8]_([A-Z0-9_]+)">([\s\S]*?)<\/tu>/g
  const TIER = / d[oa] (Iniciante|Novato|Aprendiz|Adepto|Perito|Mestre|Grão-mestre|Ancião)$/
  const items: Record<string, string> = {}
  for (let m = ITEM.exec(xml); m; m = ITEM.exec(xml)) {
    const [, base = '', body = ''] = m
    if (items[base] || base.endsWith('_DESC')) continue
    const name = PT.exec(body)?.[1]?.trim()
    if (name) items[base] = decode(name).replace(TIER, '')
  }
  const sortedItems = Object.fromEntries(Object.entries(items).sort(([a], [b]) => a.localeCompare(b)))
  writeFileSync(join(NAMES_DIR, ITEM_NAMES_FILE), `${JSON.stringify(sortedItems, null, 1)}\n`)
  console.log(`OK: ${Object.keys(sortedItems).length} nomes de itens em PT-BR.`)

  // Map names by cluster id (the game shows them in English in every language)
  const worldFile = join(GENERATED_DIR, 'raw', 'world.xml')
  if (!existsSync(worldFile) || force) {
    const res = await fetch(WORLD)
    if (!res.ok) throw new Error(`world.xml: HTTP ${res.status}`)
    writeFileSync(worldFile, await res.text())
  }
  const CLUSTER = /<cluster id="([^"]+)"[^>]*?displayname="([^"]*)"/g
  const world = readFileSync(worldFile, 'utf8')
  const clusters: Record<string, string> = {}
  for (let m = CLUSTER.exec(world); m; m = CLUSTER.exec(world)) if (m[1] && m[2]) clusters[m[1]] = decode(m[2])
  writeFileSync(
    join(NAMES_DIR, CLUSTER_NAMES_FILE),
    `${JSON.stringify(clusters)}
`,
  )
  console.log(`OK: ${Object.keys(clusters).length} nomes de mapas.`)
}

function decode(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
