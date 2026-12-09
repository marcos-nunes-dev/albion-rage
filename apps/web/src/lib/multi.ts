// Several battles read as one report (/batalhas/multi?ids=…): the address, and whose reading of each
// battle goes in. Each battle's report is one side's ("ours"); added up, every battle must be read from
// the same side, or one battle's drops would be the other's engages. Pure: the reading is in multi-report.ts.

/** At most this many battles in one report (each one's report is several MB to read). */
export const MULTI_MAX = 20

/** The battles an address asks for: 8 hex digits or full ids, comma separated; repeats and extras dropped. */
export function multiRefs(raw: string | string[] | undefined): string[] {
  const text = Array.isArray(raw) ? raw.join(',') : (raw ?? '')
  const refs: string[] = []
  for (const part of text.split(',')) {
    const ref = part.trim().toLowerCase()
    if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})?$/.test(ref)) continue
    if (!refs.some((r) => r.slice(0, 8) === ref.slice(0, 8))) refs.push(ref)
    if (refs.length >= MULTI_MAX) break
  }
  return refs
}

/** The address of these battles read together (their short ids), at `path` under it. */
export const multiPath = (ids: string[], path = '') => `/batalhas/multi${path}?ids=${ids.map((id) => id.slice(0, 8)).join(',')}`

/** A battle as the choice needs it: its players' guilds, and each side's reading (who is "ours" in it). */
export interface BattleReadings {
  id: string
  /** Every player of the battle (both sides) and their guild. */
  guilds: Record<string, string>
  /** side: the side's key (null: the battle's default reading); friends: the players "ours" in it. */
  readings: { side: string | null; friends: string[] }[]
}

/** The side every battle is read from: the guilds ours in most of them, and each battle's reading of it. */
export interface ReadingChoice {
  /** The guild ours in the most battles (the report's "ours"); null when no battle has one. */
  guild: string | null
  /** Each battle's reading (its side key, null for the default one). */
  sides: Map<string, string | null>
  /** Battles that no reading puts on that side: recorded only by the other side, or without us. */
  left: string[]
}

/**
 * Whose reading: the guild "ours" in the most battles (any of their readings; ties: the one with more
 * players ours) and the guilds beside it, then in each battle the reading with the most of their players ours.
 */
export function chooseReadings(battles: BattleReadings[]): ReadingChoice {
  const battlesOf = new Map<string, number>()
  const playersOf = new Map<string, number>()
  for (const b of battles) {
    const ours = new Set<string>()
    for (const r of b.readings)
      for (const name of r.friends) {
        const g = b.guilds[name]
        if (!g) continue
        ours.add(g)
        playersOf.set(g, (playersOf.get(g) ?? 0) + 1)
      }
    for (const g of ours) battlesOf.set(g, (battlesOf.get(g) ?? 0) + 1)
  }
  const ranked = [...battlesOf].sort((a, b) => b[1] - a[1] || (playersOf.get(b[0]) ?? 0) - (playersOf.get(a[0]) ?? 0))
  const top = ranked[0]?.[0] ?? null
  // the side's guilds: the top one and those ours beside it in some reading (its alliance, its allies)
  const side = new Set<string>()
  for (const b of battles)
    for (const r of b.readings) {
      const ours = r.friends.map((name) => b.guilds[name] ?? '').filter(Boolean)
      if (top && ours.includes(top)) for (const g of ours) side.add(g)
    }
  const sides = new Map<string, string | null>()
  const left: string[] = []
  for (const b of battles) {
    let best: { side: string | null; n: number } | null = null
    for (const r of b.readings) {
      const n = r.friends.filter((name) => side.has(b.guilds[name] ?? '')).length
      if (n > 0 && (!best || n > best.n)) best = { side: r.side, n }
    }
    if (best) sides.set(b.id, best.side)
    else left.push(b.id)
  }
  return { guild: top, sides, left }
}
