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
 * Comps left the app on 2026-12-04 (one automatic comp for everyone): only a session made before then can
 * still be read with its own config or a bundled comp it names. A newer one always gets the automatic
 * comp, whatever config it carries (a session row's comp_config is whatever its client sent).
 */
export const CUSTOM_COMPS_UNTIL = Date.parse('2026-12-04T00:00:00Z')

/** What the worker reads of a session to pick its comp. */
export interface SessionCompRow {
  comp: string | null
  comp_config: unknown
  /** A past session's opened_at is the window its client chose: caller_seen_at (server clock, set at creation) bounds it. */
  opened_at: string
  caller_seen_at?: string | null
}

/** The session was made while comps could still be chosen (both its times, on the database clock, before the cutoff). */
export function madeWithComps(s: Pick<SessionCompRow, 'opened_at' | 'caller_seen_at'>): boolean {
  const times = [s.opened_at, s.caller_seen_at].filter((t): t is string => !!t).map(Date.parse)
  return times.length > 0 && times.every((t) => Number.isFinite(t) && t < CUSTOM_COMPS_UNTIL)
}

/**
 * A session's comp. The automatic one is always today's (the app ships a copy of it with every session,
 * and older apps an older copy: the fights it reads get every fix to it). A session made before comps
 * left (madeWithComps): its own config (custom comps of older apps), else the bundled one it names.
 */
export function compFor(comps: Map<string, Comp>, session: SessionCompRow): Comp | undefined {
  const auto = comps.get(AUTO_COMP) ?? [...comps.values()][0]
  if (session.comp === AUTO_COMP || !madeWithComps(session)) return auto
  return parseOwn(session.comp_config) ?? (session.comp ? comps.get(session.comp) : undefined) ?? auto
}

/** A session's own comp config, when it is a valid comp. */
function parseOwn(value: unknown): Comp | null {
  if (!value) return null
  try {
    return parseComp(value)
  } catch {
    return null
  }
}
