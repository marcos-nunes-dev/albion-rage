// Zone names and top-down maps from @ang/game-data (committed files, read from disk on the server).

import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const NAMES = join(process.cwd(), 'node_modules', '@ang', 'game-data', 'names')

let names: Record<string, string> | null = null
let maps: Record<string, unknown> | null = null

const read = (file: string): Record<string, unknown> => {
  try {
    return JSON.parse(readFileSync(join(NAMES, file), 'utf8'))
  } catch {
    return {}
  }
}

/** "2340" -> "Skysand Ridge"; null when unknown. */
export function zoneName(cluster: string | null): string | null {
  if (!cluster) return null
  names ??= read('clusters.json') as Record<string, string>
  return names[cluster] ?? null
}

/** Is there a top-down map of this zone (game-data names/minimaps)? */
export function hasMinimap(cluster: string | null): boolean {
  if (!cluster) return false
  maps ??= read('minimaps.json')
  return cluster in maps
}

/** The zone's map as PNG bytes, null when none. */
export function minimapPng(cluster: string): Buffer | null {
  if (!/^[\w-]{1,40}$/.test(cluster) || !hasMinimap(cluster)) return null
  const file = join(NAMES, 'minimaps', `${cluster}.png`)
  return existsSync(file) ? readFileSync(file) : null
}
