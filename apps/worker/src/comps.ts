// The comps the worker knows: the bundled ones (configs/comps), and which one a session gets.

import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { type Comp, parseComp } from '@ang/analysis'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')

export function loadComps(dir = join(root, 'configs', 'comps')): Map<string, Comp> {
  const comps = new Map<string, Comp>()
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.json'))) {
    const comp = parseComp(JSON.parse(readFileSync(join(dir, f), 'utf8')))
    comps.set(comp.name, comp)
  }
  return comps
}

/** The automatic comp (every ZvZ weapon and defensive item mapped): used when a session has none of its own. */
export const AUTO_COMP = 'ZvZ genérica'

/** A session's comp: its own (custom) config, else the bundled one it names, else the automatic one. */
export function compFor(comps: Map<string, Comp>, name: string | null, own: Comp | null): Comp | undefined {
  return own ?? (name ? comps.get(name) : undefined) ?? comps.get(AUTO_COMP) ?? [...comps.values()][0]
}
