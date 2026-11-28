// Public battles (built by the server's analyzer from every session's report).

import type { PublicBattleSummary } from '@ang/analysis'
import { publicClient } from './supabase'

export type { GuildLine } from '@ang/analysis'

export interface BattleRow {
  id: string
  cluster: string | null
  startAt: string
  endAt: string
  summary: PublicBattleSummary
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

export async function recentBattles(query: string, requested: number): Promise<{ battles: BattleRow[]; more: boolean }> {
  const page = Math.min(Math.max(0, requested), MAX_PAGE)
  let q = publicClient()
    .from('battles')
    .select('id, cluster, start_at, end_at, summary')
    .order('start_at', { ascending: false })
    .range(page * PAGE, page * PAGE + PAGE)
  const term = searchTerm(query)
  if (term) q = q.ilike('search', `%${term}%`)
  const { data, error } = await q
  if (error) throw new Error(`Não foi possível listar as batalhas: ${error.message}`)
  const rows = (data ?? []).map(
    (b): BattleRow => ({ id: b.id, cluster: b.cluster, startAt: b.start_at, endAt: b.end_at, summary: summaryOf(b.summary) }),
  )
  return { battles: rows.slice(0, PAGE), more: rows.length > PAGE }
}

export async function battle(
  id: string,
): Promise<{ battle: BattleRow; sessions: BattleSessionRow[]; report: { ready: boolean; error: string | null } } | null> {
  const db = publicClient()
  const { data: b } = await db
    .from('battles')
    .select('id, cluster, start_at, end_at, summary, report_error, report_at, has_report:report->>format')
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
  return {
    battle: { id: b.id, cluster: b.cluster, startAt: b.start_at, endAt: b.end_at, summary: summaryOf(b.summary) },
    sessions: sessions.sort((x, y) => Number(x.protected) - Number(y.protected) || x.openedAt.localeCompare(y.openedAt)),
    report: { ready: !!b.has_report, error: (b.report_error as string | null) ?? null },
  }
}

export const fmtDate = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'America/Sao_Paulo',
  })

export const fmtDuration = (seconds: number) => {
  const s = Math.max(0, Math.round(seconds))
  return `${Math.floor(s / 60)}m${String(s % 60).padStart(2, '0')}s`
}

export const fmtNumber = (n: number | null | undefined) => (n ? n.toLocaleString('pt-BR') : '—')
