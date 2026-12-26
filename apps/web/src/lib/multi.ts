// Several battles read as one report (/batalhas/multi?ids=…): the address, and whose reading of each
// battle goes in. Each battle's report is one side's ("ours"); added up, every battle must be read from
// the same side, or one battle's drops would be the other's engages. Pure: the reading is in multi-report.ts.

import { addedFightSeconds } from '@ang/analysis'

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

/** A battle as the totals of several need it: its line in the list (no report read). */
export interface TotalsRow {
  startAt: string
  cluster: string | null
  summary: {
    kills: number
    durationSeconds: number
    guilds: { name: string; alliance?: string; players: number; kills: number; deaths: number }[]
    /** Each side's name (the analysis' sideNamesOf, kept on the line by the worker): absent on older lines. */
    sideNames?: { ours?: readonly string[]; theirs?: readonly string[] }
  }
}

/**
 * A guild across the battles: in how many it fought, its kills and deaths added (events: they add up), its
 * biggest group in one fight (players never add up: the same players fight every one of them), and whether
 * it is on the side asked for.
 */
export interface MultiGuild {
  name: string
  fights: number
  kills: number
  deaths: number
  maxPlayers: number
  ours: boolean
}

/**
 * Several battles' numbers from their lines: what the "several fights" page, its link's preview and its
 * picture all show. Deaths are each fight's (both sides) added; the length is the fighting spans added
 * (addedFightSeconds), not the evening's. Players are never added.
 * `side` (multiSide): the guild asked for; ours are it and the guilds of its alliance in any of the fights.
 * `guilds`: ours first, then by their weight in the fights (kills + deaths), the fights they were in breaking
 * ties; `main`: ours and those with MAIN_GUILD_EVENTS kills + deaths, the others are only counted.
 */
export function multiTotals(rows: TotalsRow[], side?: string | null) {
  const sorted = [...rows].sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt))
  const named = side ? multiSideName(rows, side) : null
  // the alliances the side's guild fought in (an alliance is a side; its guilds are ours)
  const alliances = new Set<string>()
  for (const r of sorted) for (const g of r.summary.guilds) if (g.name === named && g.alliance) alliances.add(g.alliance)
  const byName = new Map<string, MultiGuild>()
  for (const r of sorted)
    for (const g of r.summary.guilds) {
      const sum = byName.get(g.name) ?? { name: g.name, fights: 0, kills: 0, deaths: 0, maxPlayers: 0, ours: false }
      sum.fights++
      sum.kills += g.kills
      sum.deaths += g.deaths
      sum.maxPlayers = Math.max(sum.maxPlayers, g.players)
      sum.ours ||= g.name === named || (!!g.alliance && alliances.has(g.alliance))
      byName.set(g.name, sum)
    }
  const weight = (g: MultiGuild) => g.kills + g.deaths
  const guilds = [...byName.values()].sort(
    (a, b) =>
      Number(b.ours) - Number(a.ours) ||
      Number(b.name === named) - Number(a.name === named) ||
      weight(b) - weight(a) ||
      b.fights - a.fights,
  )
  const main = guilds.filter((g) => g.ours || weight(g) >= MAIN_GUILD_EVENTS)
  const clusters: string[] = []
  for (const r of sorted) if (r.cluster && !clusters.includes(r.cluster)) clusters.push(r.cluster)
  return {
    count: sorted.length,
    kills: sorted.reduce((n, r) => n + r.summary.kills, 0),
    seconds: addedFightSeconds(sorted.map((r) => r.summary.durationSeconds)),
    first: sorted[0]?.startAt ?? null,
    last: sorted.at(-1)?.startAt ?? null,
    clusters,
    guilds,
    main: main.length ? main : guilds.slice(0, 1),
    /** The guild asked for, as the battles spell it (null: none asked, or a side that is no guild). */
    side: named,
    versus: multiVersus(sorted),
  }
}

/**
 * The sides several battles were fought between, by each battle's own side names (as one battle's title
 * reads them: links.ts versusOf): each side's names by how many of the battles they led it in, at most two.
 * Null when a battle has no names (a line from before them): its guilds are not a side.
 */
function multiVersus(rows: TotalsRow[]): { ours: string[]; theirs: string[] } | null {
  const ours = new Map<string, number>()
  const theirs = new Map<string, number>()
  for (const r of rows) {
    const a = r.summary.sideNames?.ours?.[0]
    const b = r.summary.sideNames?.theirs?.[0]
    if (!a || !b) return null
    ours.set(a, (ours.get(a) ?? 0) + 1)
    theirs.set(b, (theirs.get(b) ?? 0) + 1)
  }
  const top = (m: Map<string, number>, skip: string[] = []) =>
    [...m]
      .filter(([name]) => !skip.includes(name))
      .sort((x, y) => y[1] - x[1])
      .slice(0, 2)
      .map(([name]) => name)
  const first = top(ours)
  const second = top(theirs, first)
  return first.length && second.length ? { ours: first, theirs: second } : null
}

/** A guild among the main ones of several fights has at least this many kills + deaths in them. */
const MAIN_GUILD_EVENTS = 5

/**
 * The guild a (known: multiSide) preference names, as these battles spell it. Only a guild: a side's own key
 * is read by the report (chooseReadings) from its players, which a battle's line does not have, so the
 * preview names nothing rather than a name the report would not repeat. Never the address's own text.
 */
export function multiSideName(rows: Pick<TotalsRow, 'summary'>[], side: string): string | null {
  for (const r of rows) for (const g of r.summary.guilds) if (multiSlug(g.name) === side) return g.name
  return null
}
