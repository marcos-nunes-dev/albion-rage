// Public battles (built by the server's analyzer from every session's report).

import { type GuildLine, MIN_LISTED_KILLS, type PublicBattleSummary } from '@ang/analysis'
import { type Lang, LOCALE, TIME_ZONE, t } from '@ang/i18n'
import { duration } from '@ang/i18n/web'
import { cache } from 'react'
import { must } from './db'
import { battleRefId } from './links'
import { shared } from './memo'
import { type BattleSide, sidesOf } from './sides'
import { publicClient } from './supabase'

export type { GuildLine } from '@ang/analysis'

export interface BattleRow {
  id: string
  cluster: string | null
  startAt: string
  endAt: string
  /** sideNames: each side's name (worker battles.ts ListedSummary), in lines saved since it. */
  summary: PublicBattleSummary & { sideNames?: { ours: string[]; theirs: string[] } }
  /** The game's killboard confirmed it (it lags hours: recent battles show "not confirmed yet"). */
  confirmed: boolean
  /** Changes whenever the battle's numbers or report change (busts the link previews' caches). */
  version?: string
  /** The sides that recorded it, each with its own report (sides.ts); empty: one side only. */
  sides?: BattleSide[]
  /** Searching a player: the weapon (item id) they fought with in it (weaponFor). */
  weapon?: string | null
}

/** What the game's killboard said about a battle (killboard.ts in the worker). */
export interface BattleCheck {
  /** confirmed (and listed); small: confirmed but too small for the list; pending: waiting for the killboard; unconfirmed: it never showed. */
  state: 'confirmed' | 'small' | 'pending' | 'unconfirmed'
  /** Official fame and kills of the fight (all its official battles). */
  fame: number
  kills: number
  /** An official battle bigger than what was recorded that began as the recording ended: it was left out. */
  after: { kills: number; players: number } | null
  /**
   * The recording ended as its recorders died (summary.recorderDied) and the killboard has more kills: the rest of the
   * fight is not in it. Then `after` is that same fight going on, never "a bigger fight" (2026-12-16 audit).
   */
  recorderDied: boolean
  /**
   * The default side's guilds on the killboard beside the recording, when the killboard has more of theirs
   * (verification.ours; oursMissing): the gap the notices speak of. Null: nothing missing, or not known.
   */
  ours: OursMissing | null
  /** The killboard's fight began this many minutes before the recording did, with more kills (startedLate). */
  lateStart: { minutes: number } | null
  /** The recording left the fight this many seconds into it while it went on, the killboard having more kills (summary.recorderLeftAt). */
  left: { seconds: number } | null
  /** A session sent after the confirmation brought deaths the killboard does not have (verification.recheck): the first seal stays. */
  laterUnconfirmed: boolean
}

/** The default side's deaths and kills on the killboard and in the recording (its guilds summed). */
export interface OursMissing {
  guilds: string[]
  kbDeaths: number
  kbKills: number
  deaths: number
  kills: number
}

/**
 * Whether the killboard has more of the default side's deaths or kills than the recording (verification.ours against
 * the summary's guilds): the official battles' total kills count other guilds' fights on the map too (2026-12-28 audit:
 * 25 kills, 20 of them a fight without us, read "the rest of the fight was left out"). Undefined: not known (a check
 * before it, or a side the worker could not tell); null: nothing of ours missing.
 */
export function oursMissing(tally: unknown, recorded: readonly GuildLine[]): OursMissing | null | undefined {
  if (!Array.isArray(tally) || !tally.length) return undefined
  const rows = tally.flatMap((x) => {
    const o = (x ?? {}) as { guild?: unknown; deaths?: unknown; kills?: unknown }
    return typeof o.guild === 'string' && typeof o.deaths === 'number' && typeof o.kills === 'number'
      ? [{ guild: o.guild, deaths: o.deaths, kills: o.kills }]
      : []
  })
  if (!rows.length) return undefined
  const line = (guild: string) => recorded.find((g) => g.name.toLowerCase() === guild.toLowerCase())
  const out: OursMissing = { guilds: rows.map((r) => r.guild), kbDeaths: 0, kbKills: 0, deaths: 0, kills: 0 }
  for (const r of rows) {
    out.kbDeaths += r.deaths
    out.kbKills += r.kills
    out.deaths += line(r.guild)?.deaths ?? 0
    out.kills += line(r.guild)?.kills ?? 0
  }
  return out.kbDeaths > out.deaths || out.kbKills > out.kills ? out : null
}

/**
 * The notices of a part of the fight left out of the recording (recorder died, left, a bigger fight after, started
 * late). Each needs the killboard to have more than the recording, of our side when the worker told it (oursMissing),
 * else of any kill (checks before it): other guilds' fights on the same map are no part of ours (2026-12-28 audit).
 */
export function leftOut(
  v: { battles?: unknown; ours?: unknown },
  summary: Pick<BattleRow['summary'], 'kills' | 'recorderDied' | 'recorderLeftAt' | 'guilds'>,
  startAt: string,
  endAt: string,
  officialKills: number,
): Pick<BattleCheck, 'ours' | 'recorderDied' | 'after' | 'lateStart' | 'left'> {
  const { kills, recorderDied, recorderLeftAt, guilds } = summary
  const ours = oursMissing(v.ours, guilds)
  const more = ours === undefined ? officialKills > kills : ours !== null
  const out: ReturnType<typeof leftOut> = { ours: ours ?? null, recorderDied: false, after: null, lateStart: null, left: null }
  if (!more) return out
  if (recorderDied) out.recorderDied = true
  else out.after = bigFightAfter(v.battles, endAt, kills)
  out.lateStart = startedLate(v.battles, startAt, kills)
  // the recording rode away while the fight went on: from when, in the fight's clock
  if (recorderLeftAt && !out.recorderDied) {
    const seconds = Math.round((Date.parse(recorderLeftAt) - Date.parse(startAt)) / 1000)
    if (seconds > 0) out.left = { seconds }
  }
  return out
}

/** An official battle starting from this long before the recording's end to AFTER_END_LATEST_MS after it began as it ended. */
const AFTER_END_MS = 30_000
const AFTER_END_LATEST_MS = 120_000

/**
 * The biggest official battle (verification.battles) that began from AFTER_END_MS before the recording ended on, with
 * more kills than were recorded: the recording stopped as it began (2026-12-15 audit: 4 kills recorded, 66 on the
 * killboard, 62 of them in a fight starting 1 s before the recording ended).
 */
export function bigFightAfter(battles: unknown, endAt: string, recordedKills: number): BattleCheck['after'] {
  const end = Date.parse(endAt)
  if (!Array.isArray(battles) || !Number.isFinite(end)) return null
  const later = battles.flatMap((x) => {
    const o = (x ?? {}) as { start?: unknown; kills?: unknown; players?: unknown }
    const start = typeof o.start === 'string' ? Date.parse(o.start) : Number.NaN
    const kills = typeof o.kills === 'number' ? o.kills : 0
    return start >= end - AFTER_END_MS && start <= end + AFTER_END_LATEST_MS && kills > recordedKills
      ? [{ kills, players: typeof o.players === 'number' ? o.players : 0 }]
      : []
  })
  return later.sort((a, b) => b.kills - a.kills)[0] ?? null
}

/** An official battle beginning at least this long before the recording did. */
const BEFORE_START_MS = 60_000

/**
 * The biggest official battle (verification.battles) that began BEFORE_START_MS or more before the recording did, with
 * more kills than were recorded: the recording joined it late (2026-12-22 audit: 26 recorded × 113 on the killboard,
 * the official battle 13 min older than the recording). Its lead in whole minutes, at least 1.
 */
export function startedLate(battles: unknown, startAt: string, recordedKills: number): BattleCheck['lateStart'] {
  const start = Date.parse(startAt)
  if (!Array.isArray(battles) || !Number.isFinite(start)) return null
  const earlier = battles.flatMap((x) => {
    const o = (x ?? {}) as { start?: unknown; kills?: unknown }
    const at = typeof o.start === 'string' ? Date.parse(o.start) : Number.NaN
    const kills = typeof o.kills === 'number' ? o.kills : 0
    return at <= start - BEFORE_START_MS && kills > recordedKills
      ? [{ kills, minutes: Math.max(1, Math.round((start - at) / 60_000)) }]
      : []
  })
  const top = earlier.sort((a, b) => b.kills - a.kills)[0]
  return top ? { minutes: top.minutes } : null
}

const PAGE = 40
const MAX_PAGE = 250

/** A battle is linked a moment before its summary is written: never trust the jsonb shape. */
function summaryOf(raw: unknown): BattleRow['summary'] {
  const s = (raw ?? {}) as Partial<BattleRow['summary']>
  const names = s.sideNames
  return {
    ...(names && Array.isArray(names.ours) && Array.isArray(names.theirs) ? { sideNames: { ours: names.ours, theirs: names.theirs } } : {}),
    players: s.players ?? 0,
    kills: s.kills ?? 0,
    durationSeconds: s.durationSeconds ?? 0,
    phases: s.phases ?? 0,
    guilds: Array.isArray(s.guilds) ? s.guilds : [],
    sessions: s.sessions ?? 0,
    protectedSessions: s.protectedSessions ?? 0,
    ...(s.recorderDied === true ? { recorderDied: true as const } : {}),
    ...(typeof s.recorderLeftAt === 'string' && Number.isFinite(Date.parse(s.recorderLeftAt)) ? { recorderLeftAt: s.recorderLeftAt } : {}),
  }
}

/** Search text without ilike wildcards (% and * removed, _ matched literally), at most 60 characters. */
export const searchTerm = (query: string) =>
  query
    .trim()
    .toLowerCase()
    .replace(/[%*\\]/g, '')
    .replace(/_/g, '\\_')
    .slice(0, 60)

export type BattleSort = 'recent' | 'players' | 'kills' | 'duration'

interface BattleListRow {
  id: string
  cluster: string | null
  start_at: string
  end_at: string
  summary: unknown
  verified_at: string | null
  weapons?: unknown
}

export interface BattleQuery {
  q?: string
  page?: number
  sort?: BattleSort
  /** at least this many players */
  min?: number
  /** rows per page (the home shows a few, the listing a full page) */
  size?: number
}

/**
 * The weapon of the player a search names, in one battle: the player called exactly that, or the only one
 * whose name has it. A search that also names one of its guilds or alliances is for the guild: none.
 */
export function weaponFor(raw: unknown, guilds: GuildLine[], query: string): string | null {
  const term = query.trim().toLowerCase()
  if (!term || !raw || typeof raw !== 'object') return null
  const weapons = raw as Record<string, unknown>
  const exact = weapons[term]
  if (typeof exact === 'string') return exact
  if (guilds.some((g) => g.name.toLowerCase().includes(term) || (g.alliance ?? '').toLowerCase().includes(term))) return null
  const names = Object.keys(weapons).filter((name) => name.includes(term))
  const only = names.length === 1 ? weapons[names[0] as string] : null
  return typeof only === 'string' ? only : null
}

/**
 * When the newest battle of a list began (the home's "última luta há X"): its first card, so the line and the list
 * agree on what a listed battle is (MIN_LISTED_KILLS and all). Null when the list is not the newest first (another
 * sort, a later page) or empty.
 */
export function lastListedAt(rows: readonly Pick<BattleRow, 'startAt'>[], sort: BattleSort, page: number): string | null {
  return sort === 'recent' && page === 0 ? (rows[0]?.startAt ?? null) : null
}

/** A page of public battles, newest (or largest) first, with the total that matches and when the newest began. */
export async function listBattles({ q = '', page: requested = 0, sort = 'recent', min = 0, size = PAGE }: BattleQuery = {}): Promise<{
  battles: BattleRow[]
  more: boolean
  total: number
  lastAt: string | null
}> {
  const page = Math.min(Math.max(0, requested), MAX_PAGE)
  const term = searchTerm(q)
  // the total of a filtered list is counted with it; unfiltered it is the same for everyone (listedTotal)
  const filtered = !!term || min > 0
  // real fights (the worker decides): confirmed by the killboard, or still waiting for it
  let query = publicClient()
    .from('battles')
    // a search may name a player: their weapon replaces the map (weapons only then, it is the largest column)
    .select(`id, cluster, start_at, end_at, summary, verified_at${term ? ', weapons' : ''}`, filtered ? { count: 'exact' } : undefined)
    .eq('listed', true)
    .gte('kills', MIN_LISTED_KILLS)
  if (sort === 'players') query = query.order('players', { ascending: false })
  if (sort === 'kills') query = query.order('kills', { ascending: false })
  if (sort === 'duration') query = query.order('duration_s', { ascending: false })
  query = query.order('start_at', { ascending: false }).range(page * size, page * size + size - 1)
  if (min > 0) query = query.gte('players', min)
  if (term) query = query.ilike('search', `%${term}%`)
  const [{ data, error, count }, listed] = await Promise.all([query, filtered ? null : listedTotal()])
  if (error) throw new Error(`Não foi possível listar as batalhas: ${error.message}`)
  const rows = ((data ?? []) as unknown as BattleListRow[]).map((b): BattleRow => {
    const summary = summaryOf(b.summary)
    return {
      id: b.id,
      cluster: b.cluster,
      startAt: b.start_at,
      endAt: b.end_at,
      summary,
      confirmed: !!b.verified_at,
      weapon: weaponFor(b.weapons, summary.guilds, q),
    }
  })
  const total = (filtered ? count : listed) ?? rows.length
  return { battles: rows, more: page < MAX_PAGE && (page + 1) * size < total, total, lastAt: lastListedAt(rows, sort, page) }
}

/**
 * How many battles are listed, unfiltered: the home and the list's first pages asked the database to count
 * every listed battle on each visit. Shared for 30 s (a battle listed meanwhile shows up in the count late).
 */
export const listedTotal = shared(30_000, async () => {
  const { count, error } = await publicClient()
    .from('battles')
    .select('id', { count: 'exact', head: true })
    .eq('listed', true)
    .gte('kills', MIN_LISTED_KILLS)
  if (error) throw new Error(`Não foi possível contar as batalhas: ${error.message}`)
  return count ?? 0
})

/**
 * A battle's page data: its row, the killboard check, the report's state. Once per request (cache): the
 * page's title and the page itself both ask for it.
 */
export const battle = cache(async function battle(id: string): Promise<{
  battle: BattleRow
  check: BattleCheck
  report: { ready: boolean; error: string | null }
  /** In the public list (listBattles' rule): the killboard's relevance and enough kills. */
  listed: boolean
} | null> {
  const db = publicClient()
  const b = must(
    await db
      .from('battles')
      .select(
        'id, cluster, start_at, end_at, summary, updated_at, report_error, report_at, has_report, report_stored, listed, verified_at, verify_at, verification, sides',
      )
      .eq('id', id)
      .maybeSingle(),
    'Não foi possível ler a batalha',
  )
  if (!b) return null
  const v = (b.verification ?? {}) as {
    fame?: number
    kills?: number
    battles?: unknown
    ours?: unknown
    recheck?: { pending?: boolean; result?: string; unconfirmed?: boolean }
  }
  const check: BattleCheck = {
    // listed: the killboard's relevance (worker) and enough kills for the site's list (listBattles)
    state: b.verified_at
      ? b.listed && summaryOf(b.summary).kills >= MIN_LISTED_KILLS
        ? 'confirmed'
        : 'small'
      : b.verify_at
        ? 'pending'
        : 'unconfirmed',
    fame: typeof v.fame === 'number' ? v.fame : 0,
    kills: typeof v.kills === 'number' ? v.kills : 0,
    after: null,
    recorderDied: false,
    ours: null,
    lateStart: null,
    left: null,
    laterUnconfirmed: false,
  }
  if (b.verified_at) Object.assign(check, leftOut(v, summaryOf(b.summary), b.start_at, b.end_at, check.kills))
  check.laterUnconfirmed = !!b.verified_at && v.recheck?.unconfirmed === true
  return {
    battle: {
      id: b.id,
      cluster: b.cluster,
      startAt: b.start_at,
      endAt: b.end_at,
      summary: summaryOf(b.summary),
      confirmed: !!b.verified_at,
      version: String(Date.parse(b.report_at ?? b.updated_at ?? b.start_at) || 0),
      sides: sidesOf(b.sides),
    },
    check,
    report: { ready: !!b.has_report || !!b.report_stored, error: (b.report_error as string | null) ?? null },
    listed: !!b.listed && summaryOf(b.summary).kills >= MIN_LISTED_KILLS,
  }
})

/**
 * Whether a name is one of the battle's players (its weapons' keys: every player's name, lowercased): a
 * player's name in a link's preview must be one, never just what the address says. Once per request.
 */
export const knownPlayer = cache(async function knownPlayer(id: string, name: string): Promise<boolean> {
  const key = name.trim().toLowerCase()
  // a game name is letters and digits: anything else is no player, and never reaches the query
  if (!PLAYER_NAME.test(key)) return false
  const { data } = await publicClient().from('battles').select(`hit:weapons->>${key}`).eq('id', id).maybeSingle()
  return (data as { hit?: unknown } | null)?.hit != null
})
const PLAYER_NAME = /^[a-z0-9]{1,24}$/

/** "28/11, 21:32" (Brazil time); English: "11/28, 12:32 AM UTC" (the game's server time). */
export const fmtDate = (iso: string, lang: Lang = 'pt') =>
  new Date(iso).toLocaleString(LOCALE[lang], {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: TIME_ZONE[lang],
  }) + (lang === 'en' ? ' UTC' : '')

/** The day of fmtDate ("28/11"), to tell whether two moments fall on the same one. */
export const fmtDay = (iso: string, lang: Lang = 'pt') =>
  new Date(iso).toLocaleDateString(LOCALE[lang], { day: '2-digit', month: '2-digit', timeZone: TIME_ZONE[lang] })

/** "12m03s", as the report writes it (@ang/i18n/web duration). */
export const fmtDuration = duration

export const fmtNumber = (n: number | null | undefined, lang: Lang = 'pt') => (n ? n.toLocaleString(LOCALE[lang]) : '—')

/** "há 3 min", "há 2 h", "há 4 dias" (server time; a battle page is never cached). */
export function fmtAgo(iso: string, lang: Lang = 'pt'): string {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000)
  if (s < 90) return t(lang, 'agora há pouco')
  if (s < 3600) return t(lang, 'há {n} min', { n: Math.round(s / 60) })
  if (s < 86_400) return t(lang, 'há {n} h', { n: Math.round(s / 3600) })
  const d = Math.round(s / 86_400)
  return d === 1 ? t(lang, 'ontem') : t(lang, 'há {n} dias', { n: d })
}

/** "Hoje", "Ontem", "sáb., 28 de nov." — the listing's day headers (Brazil time; English: UTC). */
export function dayLabel(iso: string, lang: Lang = 'pt'): string {
  const zone = TIME_ZONE[lang]
  const day = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: zone })
  const d = new Date(iso)
  const today = day(new Date())
  const yesterday = day(new Date(Date.now() - 86_400_000))
  if (day(d) === today) return t(lang, 'Hoje')
  if (day(d) === yesterday) return t(lang, 'Ontem')
  return d.toLocaleDateString(LOCALE[lang], { weekday: 'short', day: 'numeric', month: 'short', timeZone: zone })
}

/** "21:32" (Brazil time); English: "12:32 AM UTC". */
export const fmtTime = (iso: string, lang: Lang = 'pt') =>
  new Date(iso).toLocaleTimeString(LOCALE[lang], { hour: '2-digit', minute: '2-digit', timeZone: TIME_ZONE[lang] }) +
  (lang === 'en' ? ' UTC' : '')

/** The battle's full id from an address: the full id, or its first 8 hex digits (the latest such battle). */
export async function resolveBattleId(ref: string): Promise<string | null> {
  const parsed = battleRefId(ref)
  if (!parsed) return null
  if ('full' in parsed) return parsed.full
  const data = must(
    await publicClient()
      .from('battles')
      .select('id')
      .gte('id', `${parsed.short}-0000-0000-0000-000000000000`)
      .lte('id', `${parsed.short}-ffff-ffff-ffff-ffffffffffff`)
      .order('start_at', { ascending: false })
      .limit(1),
    'Não foi possível procurar a batalha',
  )
  return (data?.[0]?.id as string | undefined) ?? null
}
