// Queries of the site, always as the signed-in player (the server's policies filter by guild).

import type { SupabaseClient } from '@supabase/supabase-js'

export interface GuildMembership {
  slug: string
  name: string
  allianceName: string | null
  role: 'admin' | 'officer' | 'member'
  status: 'active' | 'blocked'
}

export interface SessionListItem {
  id: string
  scopeKind: 'guild' | 'alliance'
  scopeName: string
  comp: string
  opener: string
  openedAt: string
  closedAt: string | null
  recordings: number
  report: { ready: boolean; error: string | null; generatedAt: string | null; phases: number; fights: number } | null
}

export async function myGuilds(db: SupabaseClient, userId: string): Promise<GuildMembership[]> {
  const { data } = await db
    .from('guild_members')
    .select('role, status, guilds(slug, name, alliance_name)')
    .eq('user_id', userId)
    .order('joined_at')
  return (data ?? []).flatMap((m) => {
    const g = m.guilds as unknown as { slug: string; name: string; alliance_name: string | null } | null
    return g ? [{ slug: g.slug, name: g.name, allianceName: g.alliance_name, role: m.role, status: m.status }] : []
  })
}

export async function recentSessions(db: SupabaseClient, limit = 60): Promise<SessionListItem[]> {
  const { data } = await db
    .from('sessions')
    .select(
      'id, scope_kind, scope_name, comp, opener_character, opened_at, closed_at, recordings(count), reports(report, error, generated_at)',
    )
    .order('opened_at', { ascending: false })
    .limit(limit)
  return (data ?? []).map((s) => {
    const r = (s.reports as unknown as { report: ReportShape | null; error: string | null; generated_at: string | null } | null) ?? null
    const battles = r?.report?.battles ?? []
    return {
      id: s.id,
      scopeKind: s.scope_kind,
      scopeName: s.scope_name,
      comp: s.comp,
      opener: s.opener_character,
      openedAt: s.opened_at,
      closedAt: s.closed_at,
      recordings: (s.recordings as unknown as { count: number }[])[0]?.count ?? 0,
      report: r
        ? {
            ready: !!r.report,
            error: r.error,
            generatedAt: r.generated_at,
            fights: battles.filter((b) => b.engagements.length).length,
            phases: battles.reduce((n, b) => n + b.engagements.reduce((m, e) => m + e.phases.length, 0), 0),
          }
        : null,
    }
  })
}

interface ReportShape {
  battles: { engagements: { phases: unknown[] }[] }[]
}

export interface MemberRow {
  userId: string
  name: string
  avatarUrl: string | null
  role: GuildMembership['role']
  status: GuildMembership['status']
  joinedAt: string
  characters: string[]
}

export async function guildMembers(db: SupabaseClient, slug: string): Promise<MemberRow[]> {
  const { data } = await db
    .from('guild_members')
    .select('user_id, role, status, joined_at, profiles(discord_name, avatar_url, characters(name, guild_slug))')
    .eq('guild_slug', slug)
    .order('joined_at')
  return (data ?? []).map((m) => {
    const p = m.profiles as unknown as {
      discord_name: string | null
      avatar_url: string | null
      characters: { name: string; guild_slug: string | null }[]
    } | null
    return {
      userId: m.user_id,
      name: p?.discord_name ?? 'Jogador',
      avatarUrl: p?.avatar_url ?? null,
      role: m.role,
      status: m.status,
      joinedAt: m.joined_at,
      characters: (p?.characters ?? []).filter((c) => c.guild_slug === slug).map((c) => c.name),
    }
  })
}

export const ROLE_PT: Record<string, string> = { admin: 'Admin', officer: 'Oficial', member: 'Membro' }

export const fmtDate = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'America/Sao_Paulo',
  })
