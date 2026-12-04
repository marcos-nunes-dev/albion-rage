// The comp every session is read with: the automatic one (configs/comps/zvz-generica.json), shipped
// with the app. Nobody picks or makes a comp (2026-12-04): the site reads every session with its own
// copy of it, today's; the one sent with a session is the record of what the app had.

import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { AUTO_COMP, type Comp, parseComp } from '@ang/analysis'

/** The automatic comp from the app's comps folder; null when missing or broken (the site has its own). */
export function loadAutoComp(dir: string | null): Comp | null {
  const file = dir ? join(dir, 'zvz-generica.json') : null
  if (!file || !existsSync(file)) return null
  try {
    const comp = parseComp(JSON.parse(readFileSync(file, 'utf8')))
    return comp.name === AUTO_COMP ? comp : null
  } catch {
    return null
  }
}
