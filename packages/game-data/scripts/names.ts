// Brazilian Portuguese display names of the spells, from the game's localization dump, into
// names/spells.pt-BR.json (committed: the dump is ~77 MB and the deploys should not download it).
// Display only: not part of the game data version. Run again after a patch: `pnpm --filter @ang/game-data run names`

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { GENERATED_DIR, NAMES_DIR, SPELL_NAMES_FILE } from '../src/node'

const SOURCE = 'https://raw.githubusercontent.com/ao-data/ao-bin-dumps/master/localization.xml'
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
  mkdirSync(NAMES_DIR, { recursive: true })
  const sorted = Object.fromEntries(Object.entries(names).sort(([a], [b]) => a.localeCompare(b)))
  writeFileSync(join(NAMES_DIR, SPELL_NAMES_FILE), `${JSON.stringify(sorted, null, 1)}\n`)
  console.log(`OK: ${Object.keys(sorted).length} nomes de spells em PT-BR.`)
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
