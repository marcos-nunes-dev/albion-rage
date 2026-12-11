// Friendly battle addresses, to share a precise view: /batalhas/f0a2fef7-steelbound-x-final-ascent, and
// under it each tab of the report (/jogadores, /eventos…) and each player (/jogadores/Nome). The first 8
// hex digits of the battle's id find it; the names after them are only there to read. The report keeps
// the address bar on these paths as the reader moves around (@ang/report, client.ts).

import { REPORT_TABS, type ReportTabId, type ReportTabSlug } from '@ang/report/tabs'

export type AreaSlug = ReportTabSlug

/** The report's tabs by their address (@ang/report's REPORT_TABS: its own tab id and its name). */
export const AREAS = Object.fromEntries(REPORT_TABS.flatMap((t) => (t.slug ? [[t.slug, { tab: t.id, label: t.label }]] : []))) as Record<
  AreaSlug,
  { tab: ReportTabId; label: string }
>

/** What an address points at inside a battle: the overview, a tab, or a player. */
export type Area = { tab: AreaSlug | null; player: string | null }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/**
 * "STEELBOUND × FINAL ASCENT": each side's name as the battle's report names it (analysis side-names.ts,
 * kept on the list's line by the worker); a line from before it, the two guilds the list puts first. Null
 * when none is known.
 */
export function versusOf(
  guilds: readonly { name: string }[] | null | undefined,
  sideNames?: { ours?: readonly string[]; theirs?: readonly string[] } | null,
): string | null {
  const { names } = versusSides(guilds, sideNames)
  return names.length ? names.join(' × ') : null
}

/**
 * The two names versusOf joins, apart (the battle page's heading draws each in its colour), and how many more
 * the sides have beyond them (the other alliances of each side; on a line from before it, the other guilds).
 */
export function versusSides(
  guilds: readonly { name: string }[] | null | undefined,
  sideNames?: { ours?: readonly string[]; theirs?: readonly string[] } | null,
): { names: string[]; more: number } {
  const sides = [sideNames?.ours?.[0], sideNames?.theirs?.[0]].filter((x): x is string => !!x)
  if (sides.length) {
    const all = (sideNames?.ours?.length ?? 0) + (sideNames?.theirs?.length ?? 0)
    return { names: sides, more: Math.max(0, all - sides.length) }
  }
  const list = guilds ?? []
  return { names: list.slice(0, 2).map((g) => g.name), more: Math.max(0, list.length - 2) }
}

/** A database id (sessions, battles): anything else never reaches a query nor a cookie's name. */
export const isUuid = (value: string): boolean => UUID.test(value)
const SHORT = /^([0-9a-f]{8})(?:-|$)/i

/** What an address's battle part says: the full id, or the 8 hex digits it starts with. */
export function battleRefId(ref: string): { full: string } | { short: string } | null {
  if (UUID.test(ref)) return { full: ref.toLowerCase() }
  const short = SHORT.exec(ref)?.[1]
  return short ? { short: short.toLowerCase() } : null
}

/** Lower-case words joined by dashes, accents dropped; spaced-out letters joined ("S L I C E D" → "sliced"). */
export function slugify(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/(?<=^|\s)(\p{L}) (?=\p{L}(?:\s|$))/gu, '$1')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
}

/** The battle's address: its short id and the two biggest guilds ("f0a2fef7-steelbound-x-final-ascent"). */
export function battleRef(id: string, guilds: { name: string }[]): string {
  const names = guilds
    .slice(0, 2)
    .map((g) => slugify(g.name))
    .filter(Boolean)
  return [id.slice(0, 8), names.join('-x-')].filter(Boolean).join('-')
}

export const battlePath = (id: string, guilds: { name: string }[]) => `/batalhas/${battleRef(id, guilds)}`

/** The path of an area under a battle's address. */
export function areaPath(area: Area): string {
  if (area.player) return `/jogadores/${encodeURIComponent(area.player)}`
  return area.tab ? `/${area.tab}` : ''
}

/** A path segment as text (it may come still percent-encoded, or already decoded with a literal %). */
function decode(segment: string): string {
  try {
    return decodeURIComponent(segment)
  } catch {
    return segment
  }
}

/** A tab's slug the report has (its own keys only: "toString" is no tab). */
export const isAreaSlug = (slug: string | null | undefined): slug is AreaSlug => !!slug && Object.hasOwn(AREAS, slug)

/** A battle whose every recording is password-protected: its line has no guild (nor player) to show, anywhere. */
export const isProtected = (guilds: readonly unknown[]) => guilds.length === 0

/** The area an address's segments point at; null when they point at nothing the report has. */
export function parseArea(segments: string[] | undefined): Area | null {
  const [first, second, ...rest] = (segments ?? []).map(decode)
  if (!first) return { tab: null, player: null }
  if (!isAreaSlug(first) || rest.length) return null
  if (second == null) return { tab: first as AreaSlug, player: null }
  if (first !== 'jogadores' || !second.trim()) return null
  return { tab: 'jogadores', player: second.trim().slice(0, 40) }
}
