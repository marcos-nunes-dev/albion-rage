// Public battles (built by the server's analyzer from every session's report).

import { publicClient } from './supabase'

export interface GuildLine {
  name: string
  alliance: string
  players: number
  kills: number
  deaths: number
}

export interface BattleRow {
  id: string
  cluster: string | null
  startAt: string
  endAt: string
  summary: {
    players: number
    kills: number
    durationSeconds: number
    phases: number
    guilds: GuildLine[]
    sessions: number
    protectedSessions: number
  }
}

export interface BattleSessionRow {
  id: string
  comp: string
  caller: string | null
  openedBy: string
  openedAt: string
  protected: boolean
  hasReport: boolean
}

const PAGE = 40

export async function recentBattles(query: string, page: number): Promise<{ battles: BattleRow[]; more: boolean }> {
  let q = publicClient()
    .from('battles')
    .select('id, cluster, start_at, end_at, summary')
    .order('start_at', { ascending: false })
    .range(page * PAGE, page * PAGE + PAGE)
  const term = query.trim().toLowerCase()
  if (term) q = q.ilike('search', `%${term.replace(/[%_]/g, '')}%`)
  const { data } = await q
  const rows = (data ?? []).map(
    (b): BattleRow => ({ id: b.id, cluster: b.cluster, startAt: b.start_at, endAt: b.end_at, summary: b.summary as BattleRow['summary'] }),
  )
  return { battles: rows.slice(0, PAGE), more: rows.length > PAGE }
}

export async function battle(id: string): Promise<{ battle: BattleRow; sessions: BattleSessionRow[] } | null> {
  const db = publicClient()
  const { data: b } = await db.from('battles').select('id, cluster, start_at, end_at, summary').eq('id', id).maybeSingle()
  if (!b) return null
  const { data: links } = await db
    .from('battle_sessions')
    .select('sessions(id, comp, caller, opener_character, opened_at, protected, reports(generated_at))')
    .eq('battle_id', id)
  const sessions = (links ?? []).flatMap((l) => {
    const s = l.sessions as unknown as {
      id: string
      comp: string
      caller: string | null
      opener_character: string
      opened_at: string
      protected: boolean
      reports: { generated_at: string | null } | null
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
          },
        ]
      : []
  })
  return {
    battle: { id: b.id, cluster: b.cluster, startAt: b.start_at, endAt: b.end_at, summary: b.summary as BattleRow['summary'] },
    sessions: sessions.sort((x, y) => Number(x.protected) - Number(y.protected) || x.openedAt.localeCompare(y.openedAt)),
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

export const fmtDuration = (s: number) => `${Math.floor(s / 60)}m${String(Math.round(s % 60)).padStart(2, '0')}s`

export const fmtNumber = (n: number | null | undefined) => (n ? n.toLocaleString('pt-BR') : '—')
