// Brazilian Portuguese display names of the spells, from the game's localization dump, into
// names/spells.pt-BR.json (committed: the dump is ~77 MB and the deploys should not download it).
// Display only: not part of the game data version. Run again after a patch: `pnpm --filter @ang/game-data run names`

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  CLUSTER_NAMES_FILE,
  GENERATED_DIR,
  ITEM_NAMES_EN_FILE,
  ITEM_NAMES_FILE,
  NAMES_DIR,
  SPELL_AREAS_FILE,
  SPELL_NAMES_EN_FILE,
  SPELL_NAMES_FILE,
  SPELL_REACH_FILE,
  SPELL_SHAPES_FILE,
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
  const EN = /<tuv xml:lang="EN-US">\s*<seg>([\s\S]*?)<\/seg>/
  const names: Record<string, string> = {}
  const namesEn: Record<string, string> = {}
  for (let m = UNIT.exec(xml); m; m = UNIT.exec(xml)) {
    const [, key = '', body = ''] = m
    if (key.endsWith('_DESC')) continue
    const name = PT.exec(body)?.[1]?.trim()
    if (name) names[key] = decode(name)
    const en = EN.exec(body)?.[1]?.trim()
    if (en) namesEn[key] = decode(en)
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
      const en = namesEn[key]
      if (!namesEn[spell] && en) namesEn[spell] = en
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

    const shapes = spellShapes(readFileSync(spellsXml, 'utf8'))
    writeFileSync(join(NAMES_DIR, SPELL_SHAPES_FILE), `${JSON.stringify(shapes)}\n`)
    console.log(`OK: ${Object.keys(shapes).length} formas de área de spells.`)
  }
  const sorted = Object.fromEntries(Object.entries(names).sort(([a], [b]) => a.localeCompare(b)))
  writeFileSync(join(NAMES_DIR, SPELL_NAMES_FILE), `${JSON.stringify(sorted, null, 1)}\n`)
  console.log(`OK: ${Object.keys(sorted).length} nomes de spells em PT-BR.`)
  const sortedEn = Object.fromEntries(Object.entries(namesEn).sort(([a], [b]) => a.localeCompare(b)))
  writeFileSync(
    join(NAMES_DIR, SPELL_NAMES_EN_FILE),
    `${JSON.stringify(sortedEn, null, 1)}
`,
  )
  console.log(`OK: ${Object.keys(sortedEn).length} nomes de spells em EN-US.`)

  // Items by base name (no tier): "Queda Santa do Ancião" (T8) -> "Queda Santa"
  const ITEM = /<tu tuid="@ITEMS_T[1-8]_([A-Z0-9_]+)">([\s\S]*?)<\/tu>/g
  const TIER = / d[oa] (Iniciante|Novato|Aprendiz|Adepto|Perito|Mestre|Grão-mestre|Ancião)$/
  // English: "Elder's Holy Staff" -> "Holy Staff"
  const TIER_EN = /^(Beginner's|Novice's|Journeyman's|Adept's|Expert's|Master's|Grandmaster's|Elder's) /
  const items: Record<string, string> = {}
  const itemsEn: Record<string, string> = {}
  for (let m = ITEM.exec(xml); m; m = ITEM.exec(xml)) {
    const [, base = '', body = ''] = m
    if (base.endsWith('_DESC')) continue
    const name = PT.exec(body)?.[1]?.trim()
    if (name && !items[base]) items[base] = decode(name).replace(TIER, '')
    const en = EN.exec(body)?.[1]?.trim()
    if (en && !itemsEn[base]) itemsEn[base] = decode(en).replace(TIER_EN, '')
  }
  const sortedItems = Object.fromEntries(Object.entries(items).sort(([a], [b]) => a.localeCompare(b)))
  writeFileSync(join(NAMES_DIR, ITEM_NAMES_FILE), `${JSON.stringify(sortedItems, null, 1)}\n`)
  console.log(`OK: ${Object.keys(sortedItems).length} nomes de itens em PT-BR.`)
  const sortedItemsEn = Object.fromEntries(Object.entries(itemsEn).sort(([a], [b]) => a.localeCompare(b)))
  writeFileSync(
    join(NAMES_DIR, ITEM_NAMES_EN_FILE),
    `${JSON.stringify(sortedItemsEn, null, 1)}
`,
  )
  console.log(`OK: ${Object.keys(sortedItemsEn).length} nomes de itens em EN-US.`)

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

/**
 * The area each active spell hits, as the game draws it (the indication area, else the first effect
 * area): a circle at the target or around the caster, a cone from the caster (arc), or a line from
 * the caster (a rectangle, or a circle moving along the cast direction). Animated sizes ("A 0:1;0.3:18",
 * "0-16") take their largest value. Several pieces around the caster (blades in a ring) = a circle.
 */
function spellShapes(xml: string): Record<string, SpellShapeRaw> {
  const out: Record<string, SpellShapeRaw> = {}
  const max = (v: string | undefined) => {
    const nums = (v ?? '').match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? []
    return nums.length ? Math.max(...nums) : 0
  }
  let spell: string | null = null
  let area: { indication: boolean; atCaster: boolean; along: boolean; enemy: boolean } | null = null
  let nodes: { angle: number; distance: number; animated: boolean }[] = []
  let pieces: { tag: string; attrs: Record<string, string>; node: (typeof nodes)[number] | null }[] = []
  let node: (typeof nodes)[number] | null = null
  let best: { indication: boolean; shape: SpellShapeRaw } | null = null
  const finishArea = () => {
    if (!spell || !area || !pieces.length || !area.enemy) return
    const first = pieces[0] as (typeof pieces)[number]
    const offset = first.node?.distance && !first.node.animated ? first.node.distance : 0
    let shape: SpellShapeRaw | null = null
    const angles = new Set(pieces.map((p) => p.node?.angle ?? 0))
    if (pieces.length > 2 && angles.size > 2) {
      // a ring of pieces around the caster: the circle they cover
      const reach = Math.max(...pieces.map((p) => (p.node?.distance ?? 0) + max(p.attrs.height ?? p.attrs.radius ?? p.attrs.outerradius)))
      shape = ['circle', reach, 1]
    } else if (first.tag === 'arc') {
      shape = ['cone', max(first.attrs.angle), max(first.attrs.outerradius), max(first.attrs.innerradius), offset]
    } else if (first.tag === 'rectangle') {
      shape = ['line', max(first.attrs.width), max(first.attrs.height), offset]
    } else if (first.tag === 'circle') {
      const r = max(first.attrs.radius)
      // a circle travelling along the cast direction (Groundbreaker) sweeps a line
      if (first.node?.animated && area.along) shape = ['line', 2 * r, first.node.distance + r, 0]
      else shape = ['circle', r, area.atCaster ? 1 : 0]
    }
    if (!shape || shape[1] <= 0) return
    // the indication area (what the game draws) wins over effect areas
    if (!best || (area.indication && !best.indication)) best = { indication: area.indication, shape }
  }
  for (const tag of scanTags(xml)) {
    if (tag.type === 'close') {
      if (tag.name === 'node') node = null
      else if ((tag.name === 'spellindicationarea' || tag.name === 'spelleffectarea') && area) {
        finishArea()
        area = null
      } else if (tag.name === 'activespell' && spell) {
        if (best) out[spell] = (best as { shape: SpellShapeRaw }).shape
        spell = null
        best = null
      }
      continue
    }
    if (tag.name === 'activespell') {
      spell = tag.attrs.uniquename ?? null
      continue
    }
    if (!spell) continue
    if (tag.name === 'spellindicationarea' || tag.name === 'spelleffectarea') {
      area = {
        indication: tag.name === 'spellindicationarea',
        atCaster: tag.attrs.position === 'atcaster',
        along: tag.attrs.rotation === 'castdirection',
        enemy: !tag.attrs.target || tag.attrs.target === 'enemy',
      }
      nodes = []
      pieces = []
      continue
    }
    if (!area) continue
    if (tag.name === 'node') {
      node = { angle: max(tag.attrs.angle), distance: max(tag.attrs.distance), animated: /:/.test(tag.attrs.distance ?? '') }
      nodes.push(node)
    } else if (tag.name === 'arc' || tag.name === 'rectangle' || tag.name === 'circle') {
      // an animated radius starting at 0 is the fill animation of the same circle: one piece
      if (tag.name === 'circle' && pieces.some((p) => p.tag === 'circle' && p.node === node)) continue
      pieces.push({ tag: tag.name, attrs: tag.attrs, node })
    }
  }
  return out
}

/** [kind, …]: circle [r, atCaster 0|1] · cone [angle°, outer r, inner r, offset] · line [width, length, offset]. */
type SpellShapeRaw = ['circle', number, number] | ['cone', number, number, number, number] | ['line', number, number, number]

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
