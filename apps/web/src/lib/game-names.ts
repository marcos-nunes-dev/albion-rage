// The game's English names (spells by unique name, items by base name), for reports read in English:
// committed files of @ang/game-data, read from disk once on the server (like zones.ts).

import 'server-only'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const NAMES = join(process.cwd(), 'node_modules', '@ang', 'game-data', 'names')

let english: { spells: Record<string, string>; items: Record<string, string> } | null = null

const read = (file: string): Record<string, string> => {
  try {
    return JSON.parse(readFileSync(join(NAMES, file), 'utf8'))
  } catch {
    return {}
  }
}

/** English spell and item names (empty maps when the files are missing: names stay as stored). */
export function englishNames(): { spells: Record<string, string>; items: Record<string, string> } {
  english ??= { spells: read('spells.en-US.json'), items: read('items.en-US.json') }
  return english
}
