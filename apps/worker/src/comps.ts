// The comps the worker knows: the bundled ones (configs/comps), and which one a session gets.

import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { AUTO_COMP, type Comp, parseComp } from '@ang/analysis'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')

export function loadComps(dir = join(root, 'configs', 'comps')): Map<string, Comp> {
  const comps = new Map<string, Comp>()
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.json'))) {
    const comp = parseComp(JSON.parse(readFileSync(join(dir, f), 'utf8')))
    comps.set(comp.name, comp)
  }
  return comps
}

/**
 * A session's comp. The automatic one is always today's (the app ships a copy of it with every session,
 * and older apps an older copy: the fights it reads get every fix to it); any other, its own config
 * (custom comps of older apps), else the bundled one it names, else the automatic one.
 */
export function compFor(comps: Map<string, Comp>, name: string | null, own: Comp | null): Comp | undefined {
  const auto = comps.get(AUTO_COMP)
  if (name === AUTO_COMP && auto) return auto
  return own ?? (name ? comps.get(name) : undefined) ?? auto ?? [...comps.values()][0]
}
