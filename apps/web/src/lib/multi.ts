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

/**
 * The address of these battles read together (their short ids), at `path` under it; `prefer`: the side
 * asked for (?lado=, multiPrefer).
 */
export const multiPath = (ids: string[], path = '', prefer?: string | null) =>
  `/batalhas/multi${path}?ids=${ids.map((id) => id.slice(0, 8)).join(',')}${prefer ? `&lado=${encodeURIComponent(prefer)}` : ''}`

/**
 * The side an address asks the battles to be read from: ?lado= (a side's key, as a battle's link has it)
 * or ?guilda= (a guild's name). Free text, only compared (multiSlug): at most 40 characters.
 */
export function multiPrefer(raw: string | string[] | null | undefined): string | null {
  const text = (Array.isArray(raw) ? raw[0] : raw)?.trim().slice(0, 40)
  return text ? text : null
}

/**
 * The preference as a key, only when some of the battles can be read from it (a side's key, or the name of
 * one of their guilds): anything else is no preference, so made-up values all read (and are kept) as one.
 */
export function knownPrefer(prefer: string | null, battles: { sides?: { key: string }[]; guilds: { name: string }[] }[]): string | null {
  const want = prefer ? multiSlug(prefer) : ''
  if (!want) return null
  const known = battles.some((b) => (b.sides ?? []).some((s) => s.key === want) || b.guilds.some((g) => multiSlug(g.name) === want))
  return known ? want : null
}

/** A name as a side's key spells it (the worker's sideKey): "Os Brabos" and "os-brabos" are the same. */
export const multiSlug = (name: string) =>
  name
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

/** A battle as the choice needs it: its players' guilds, and each side's reading (who is "ours" in it). */
export interface BattleReadings {
  id: string
  /** Every player of the battle (both sides) and their guild. */
  guilds: Record<string, string>
  /**
   * side: the side's key (null: the battle's default reading); key: the side's own key, the default's too
   * (what a link's ?lado= names); friends: the players "ours" in it.
   */
  readings: { side: string | null; key?: string; friends: string[] }[]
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
 * `prefer` (multiPrefer): the side the address asks for, a guild's name or a side's key; when some reading
 * has it, its guild is the one read from, else the choice above.
 */
export function chooseReadings(battles: BattleReadings[], prefer?: string | null): ReadingChoice {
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
  const top = (prefer ? preferred(battles, ranked, prefer) : null) ?? ranked[0]?.[0] ?? null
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

/**
 * The guild a preference names, among the guilds ours in some reading (best ranked first): by its name,
 * else the most common guild of the readings whose side key it is. null: no reading has it.
 */
function preferred(battles: BattleReadings[], ranked: [string, number][], prefer: string): string | null {
  const want = multiSlug(prefer)
  if (!want) return null
  const named = ranked.find(([g]) => multiSlug(g) === want)
  if (named) return named[0]
  const count = new Map<string, number>()
  for (const b of battles)
    for (const r of b.readings) {
      if ((r.key ?? r.side) !== want) continue
      for (const name of r.friends) {
        const g = b.guilds[name]
        if (g) count.set(g, (count.get(g) ?? 0) + 1)
      }
    }
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
}
