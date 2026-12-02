// Public battles (built by the server's analyzer from every session's report).

import type { PublicBattleSummary } from '@ang/analysis'
import { type Lang, LOCALE, TIME_ZONE, t } from '@ang/i18n'
import { battleRefId } from './links'
import { type BattleSide, sidesOf } from './sides'
import { publicClient } from './supabase'

export type { GuildLine } from '@ang/analysis'

export interface BattleRow {
  id: string
  cluster: string | null
  startAt: string
  endAt: string
  summary: PublicBattleSummary
  /** The game's killboard confirmed it (it lags hours: recent battles show "not confirmed yet"). */
  confirmed: boolean
  /** Changes whenever the battle's numbers or report change (busts the link previews' caches). */
  version?: string
  /** The sides that recorded it, each with its own report (sides.ts); empty: one side only. */
  sides?: BattleSide[]
}

/** What the game's killboard said about a battle (killboard.ts in the worker). */
export interface BattleCheck {
  /** confirmed (and listed); small: confirmed but too small for the list; pending: waiting for the killboard; unconfirmed: it never showed. */
  state: 'confirmed' | 'small' | 'pending' | 'unconfirmed'
  /** Official fame and kills of the fight (all its official battles). */
  fame: number
  kills: number
}

export interface BattleSessionRow {
  id: string
  comp: string
  caller: string | null
  openedBy: string
  openedAt: string
  protected: boolean
  hasReport: boolean
  /** The opener's guild, and how many recordings the report used (unknown for protected sessions). */
  guild: string | null
  recordings: number | null
}

const PAGE = 40
const MAX_PAGE = 250

/** A battle is linked a moment before its summary is written: never trust the jsonb shape. */
function summaryOf(raw: unknown): PublicBattleSummary {
  const s = (raw ?? {}) as Partial<PublicBattleSummary>
  return {
    players: s.players ?? 0,
    kills: s.kills ?? 0,
    durationSeconds: s.durationSeconds ?? 0,
    phases: s.phases ?? 0,
    guilds: Array.isArray(s.guilds) ? s.guilds : [],
    sessions: s.sessions ?? 0,
    protectedSessions: s.protectedSessions ?? 0,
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

export type BattleSort = 'recent' | 'players' | 'kills'

export interface BattleQuery {
  q?: string
  page?: number
  sort?: BattleSort
  /** at least this many players */
  min?: number
  /** rows per page (the home shows a few, the listing a full page) */
  size?: number
}

/** A page of public battles, newest (or largest) first, with the total that matches. */
export async function listBattles({ q = '', page: requested = 0, sort = 'recent', min = 0, size = PAGE }: BattleQuery = {}): Promise<{
  battles: BattleRow[]
  more: boolean
  total: number
}> {
  const page = Math.min(Math.max(0, requested), MAX_PAGE)
  // real fights (the worker decides): confirmed by the killboard, or still waiting for it
  let query = publicClient()
    .from('battles')
    .select('id, cluster, start_at, end_at, summary, verified_at', { count: 'exact' })
    .eq('listed', true)
  if (sort === 'players') query = query.order('players', { ascending: false })
  if (sort === 'kills') query = query.order('kills', { ascending: false })
  query = query.order('start_at', { ascending: false }).range(page * size, page * size + size - 1)
  if (min > 0) query = query.gte('players', min)
  const term = searchTerm(q)
  if (term) query = query.ilike('search', `%${term}%`)
  const { data, error, count } = await query
  if (error) throw new Error(`Não foi possível listar as batalhas: ${error.message}`)
  const rows = (data ?? []).map(
    (b): BattleRow => ({
      id: b.id,
      cluster: b.cluster,
      startAt: b.start_at,
      endAt: b.end_at,
      summary: summaryOf(b.summary),
      confirmed: !!b.verified_at,
    }),
  )
  const total = count ?? rows.length
  return { battles: rows, more: (page + 1) * size < total, total }
}

export async function battle(id: string): Promise<{
  battle: BattleRow
  check: BattleCheck
  sessions: BattleSessionRow[]
  report: { ready: boolean; error: string | null }
} | null> {
  const db = publicClient()
  const { data: b } = await db
    .from('battles')
    .select(
      'id, cluster, start_at, end_at, summary, updated_at, report_error, report_at, has_report, report_stored, listed, verified_at, verify_at, verification, sides',
    )
    .eq('id', id)
    .maybeSingle()
  if (!b) return null
  const { data: links } = await db
    .from('battle_sessions')
    .select('sessions(id, comp, caller, opener_character, opened_at, protected, scope_name, reports(generated_at, recordings))')
    .eq('battle_id', id)
  const sessions = (links ?? []).flatMap((l) => {
    const s = l.sessions as unknown as {
      id: string
      comp: string
      caller: string | null
      opener_character: string
      opened_at: string
      protected: boolean
      scope_name: string | null
      reports: { generated_at: string | null; recordings: number | null } | null
    } | null
    return s
      ? [
          {
            id: s.id,
            comp: s.comp,
            caller: s.caller,
            openedBy: s.opener_character,
            openedAt: s.opened_at,
            protected: s.protected,
            // protected reports are not readable here: assume present
            hasReport: s.protected || !!s.reports?.generated_at,
            guild: s.scope_name,
            recordings: s.reports?.recordings ?? null,
          },
        ]
      : []
  })
  const v = (b.verification ?? {}) as { fame?: number; kills?: number }
  const check: BattleCheck = {
    state: b.verified_at ? (b.listed ? 'confirmed' : 'small') : b.verify_at ? 'pending' : 'unconfirmed',
    fame: typeof v.fame === 'number' ? v.fame : 0,
    kills: typeof v.kills === 'number' ? v.kills : 0,
  }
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
    sessions: sessions.sort((x, y) => Number(x.protected) - Number(y.protected) || x.openedAt.localeCompare(y.openedAt)),
    report: { ready: !!b.has_report || !!b.report_stored, error: (b.report_error as string | null) ?? null },
  }
}

/** "28/11, 21:32" (Brazil time); English: "11/28, 12:32 AM UTC" (the game's server time). */
export const fmtDate = (iso: string, lang: Lang = 'pt') =>
  new Date(iso).toLocaleString(LOCALE[lang], {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: TIME_ZONE[lang],
  }) + (lang === 'en' ? ' UTC' : '')

export const fmtDuration = (seconds: number) => {
  const s = Math.max(0, Math.round(seconds))
  return `${Math.floor(s / 60)}m${String(s % 60).padStart(2, '0')}s`
}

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

export interface SiteStats {
  battles: number
  players: number
  kills: number
  hours: number
  lastAt: string | null
}

/** Totals over the public battles, summed by the database (battle_stats). */
export async function siteStats(): Promise<SiteStats> {
  const { data } = await publicClient().rpc('battle_stats').maybeSingle()
  const r = data as { battles: number; players: number; kills: number; seconds: number; last_at: string | null } | null
  return {
    battles: Number(r?.battles ?? 0),
    players: Number(r?.players ?? 0),
    kills: Number(r?.kills ?? 0),
    hours: Number(r?.seconds ?? 0) / 3600,
    lastAt: r?.last_at ?? null,
  }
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
  const { data } = await publicClient()
    .from('battles')
    .select('id')
    .gte('id', `${parsed.short}-0000-0000-0000-000000000000`)
    .lte('id', `${parsed.short}-ffff-ffff-ffff-ffffffffffff`)
    .order('start_at', { ascending: false })
    .limit(1)
  return (data?.[0]?.id as string | undefined) ?? null
}
