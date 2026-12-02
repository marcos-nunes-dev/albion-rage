// Public battles: the fights of every session's report, grouped across sessions (server + map +
// overlapping time; a part saved mid-map may lack the server). The same fight recorded by several sessions
// (allies, or both sides) is one battle with one report per session. Only real fights become battles (both sides fighting, people dying); the
// site lists them at once as "not confirmed yet" until the game's killboard confirms them (killboard.ts).
// Protected sessions add their report behind a password and nothing to the public summary but counts.

import { type BattleReport, type GuildLine, isRealBattle, type PublicBattleSummary } from '@ang/analysis'

import type { SupabaseClient } from '@supabase/supabase-js'

/** Sessions whose fights start/end this close are the same battle. */
const SAME_BATTLE_MS = 2 * 60_000

/** Re-links a session's fights to battles (after each analysis of the session). */
export async function linkBattles(db: SupabaseClient, sessionId: string, report: BattleReport): Promise<string[]> {
  // battles this session was in before: their line must lose it if the session moved
  const { data: before } = await db.from('battle_sessions').select('battle_id').eq('session_id', sessionId)
  await db.from('battle_sessions').delete().eq('session_id', sessionId)
  const touched: string[] = []
  const mine = new Set((before ?? []).map((r) => r.battle_id as string))
  for (const [index, b] of report.battles.entries()) {
    if (!isRealBattle(b)) continue
    const start = Date.parse(b.start)
    const end = Date.parse(b.end)
    // Same server + map + overlapping time; without a known server or map, never merge (unknown = not the same).
    let found: { id: string; start_at: string; end_at: string } | undefined
    if (b.cluster != null) {
      // Same map, overlapping time, and the same server when both are known (a part saved mid-map may lack
      // it). The battle this session was already in comes first: reanalyzing must never make a new one.
      let query = db
        .from('battles')
        .select('id, start_at, end_at, server')
        .eq('cluster', b.cluster)
        .lte('start_at', new Date(end + SAME_BATTLE_MS).toISOString())
        .gte('end_at', new Date(start - SAME_BATTLE_MS).toISOString())
        .limit(20)
      if (b.server != null) query = query.or(`server.eq.${b.server},server.is.null`)
      const { data: candidates } = await query
      const overlap = (c: { start_at: string; end_at: string }) =>
        Math.min(end, Date.parse(c.end_at)) - Math.max(start, Date.parse(c.start_at))
      found = (candidates ?? []).sort((x, y) => Number(mine.has(y.id)) - Number(mine.has(x.id)) || overlap(y) - overlap(x))[0]
    }
    let battleId = found?.id
    if (found) {
      await db
        .from('battles')
        .update({
          start_at: new Date(Math.min(start, Date.parse(found.start_at))).toISOString(),
          end_at: new Date(Math.max(end, Date.parse(found.end_at))).toISOString(),
        })
        .eq('id', found.id)
    } else {
      const { data, error } = await db
        .from('battles')
        .insert({ server: b.server, cluster: b.cluster, start_at: b.start, end_at: b.end, listed: true })
        .select('id')
        .single()
      if (error) throw new Error(error.message)
      battleId = data.id
    }
    const { error: linkError } = await db
      .from('battle_sessions')
      .upsert({ battle_id: battleId, session_id: sessionId, battle_index: index, fight: fightLine(b) })
    if (linkError) throw new Error(linkError.message)
    touched.push(battleId as string)
  }
  const previous = new Set((before ?? []).map((r) => r.battle_id as string))
  const changed = [...touched.filter((id) => !previous.has(id)), ...[...previous].filter((id) => !touched.includes(id))]
  if (changed.length) await db.from('battles').update({ report_at: null, attempts: 0 }).in('id', changed)
  // new deaths to look up on the killboard: an unconfirmed battle starts its checks over
  if (changed.length)
    await db
      .from('battles')
      .update({ listed: true, verify_tries: 0, verify_at: new Date().toISOString() })
      .in('id', changed)
      .is('verified_at', null)
  for (const id of new Set([...touched, ...previous])) await refreshSummary(db, id)
  return touched
}

/** What the worker needs of a session's fight: who was there, who died, how long, how many phases. */
export interface FightLine {
  durationSeconds: number
  phases: number
  players: { name: string; guild: string; alliance: string; friendly: boolean; kills: number; deaths: number }[]
  deaths: { victim: string; victimGuild?: string; by: string | null; at: string }[]
}

/** The fight line, stored with the session's link (same fields as the database's battle_fight_line). */
export function fightLine(b: BattleReport['battles'][number]): FightLine {
  return {
    durationSeconds: b.durationSeconds,
    phases: b.engagements.reduce((n, e) => n + e.phases.length, 0),
    players: b.players.map((p) => ({
      name: p.name,
      guild: p.guild,
      alliance: p.alliance,
      friendly: p.friendly,
      kills: p.metrics.kills,
      deaths: p.metrics.deaths,
    })),
    deaths: (b.falls ?? []).flatMap((f) =>
      f.type === 'death' ? [{ victim: f.victim, victimGuild: f.victimGuild, by: f.by, at: f.at }] : [],
    ),
  }
}

/**
 * The fight of each open (not deleted) session of a battle. A session's whole report is megabytes;
 * reading them all through the API hit the 8 s statement timeout on big fights (2026-12-02), so each
 * link keeps its fight line (a few kB). A failed read throws: it must never look like "no session".
 */
export async function battleFights(
  db: SupabaseClient,
  battleId: string,
): Promise<{ sessionId: string; protected: boolean; fight: FightLine | null }[]> {
  const { data, error } = await db.rpc('battle_fights', { p_battle: battleId })
  if (error) throw new Error(error.message)
  return ((data ?? []) as { session_id: string; protected: boolean; fight: FightLine | null }[]).map((r) => ({
    sessionId: r.session_id,
    protected: r.protected,
    fight: r.fight,
  }))
}

/** The public line of a battle, from the reports of its open sessions (protected ones count only). */
export async function refreshSummary(db: SupabaseClient, battleId: string): Promise<void> {
  const guilds = new Map<string, GuildLine>()
  const players = new Set<string>()
  let kills = 0
  let duration = 0
  let phases = 0
  let sessions = 0
  let protectedSessions = 0
  for (const s of await battleFights(db, battleId)) {
    sessions++
    const b = s.fight
    if (!b) continue
    duration = Math.max(duration, b.durationSeconds ?? 0)
    phases = Math.max(phases, b.phases ?? 0)
    if (s.protected) {
      protectedSessions++
      continue
    }
    let sessionKills = 0
    for (const p of b.players) {
      players.add(p.name)
      sessionKills += p.friendly ? (p.kills ?? 0) : 0
      const key = p.guild || '(sem guilda)'
      const g = guilds.get(key) ?? { name: key, alliance: p.alliance, players: 0, kills: 0, deaths: 0 }
      guilds.set(key, g)
    }
    // per guild: the largest view among the sessions (they may see different parts of the fight)
    const perGuild = new Map<string, GuildLine>()
    for (const p of b.players) {
      const key = p.guild || '(sem guilda)'
      const g = perGuild.get(key) ?? { name: key, alliance: p.alliance, players: 0, kills: 0, deaths: 0 }
      g.players++
      g.kills += p.kills ?? 0
      g.deaths += p.deaths ?? 0
      perGuild.set(key, g)
    }
    for (const [key, g] of perGuild) {
      const total = guilds.get(key) as GuildLine
      total.players = Math.max(total.players, g.players)
      total.kills = Math.max(total.kills, g.kills)
      total.deaths = Math.max(total.deaths, g.deaths)
    }
    kills = Math.max(kills, sessionKills)
  }
  const summary: PublicBattleSummary = {
    players: players.size,
    kills,
    durationSeconds: duration,
    phases,
    guilds: [...guilds.values()].sort((a, b) => b.players - a.players),
    sessions,
    protectedSessions,
  }
  const search = [...summary.guilds.flatMap((g) => [g.name, g.alliance]), ...players].join(' ').toLowerCase()
  // a battle no session points at any more (its session moved, or was deleted) leaves the list
  await db
    .from('battles')
    .update({ summary, search, updated_at: new Date().toISOString(), ...(sessions === 0 ? { listed: false } : {}) })
    .eq('id', battleId)
}

/** Listed battles that no session points at (left behind by older analyses): out of the list. */
export async function unlistOrphans(db: SupabaseClient): Promise<number> {
  const since = new Date(Date.now() - 30 * 24 * 3600_000).toISOString()
  const { data: listed } = await db.from('battles').select('id').eq('listed', true).gte('start_at', since).limit(1000)
  const ids = (listed ?? []).map((b) => b.id as string)
  if (!ids.length) return 0
  const { data: links } = await db.from('battle_sessions').select('battle_id').in('battle_id', ids)
  const linked = new Set((links ?? []).map((l) => l.battle_id as string))
  const orphans = ids.filter((id) => !linked.has(id))
  if (orphans.length) await db.from('battles').update({ listed: false }).in('id', orphans)
  return orphans.length
}

/** Battles that still show a session deleted (on the site) since their last refresh: refresh them. */
export async function refreshAfterDeletes(db: SupabaseClient): Promise<number> {
  const since = new Date(Date.now() - 7 * 24 * 3600_000).toISOString()
  const { data } = await db
    .from('battle_sessions')
    .select('battle_id, battles(updated_at), sessions!inner(deleted_at)')
    .gte('sessions.deleted_at', since)
  const stale = new Set(
    (data ?? [])
      .filter((r) => {
        const b = r.battles as unknown as { updated_at: string } | null
        const s = r.sessions as unknown as { deleted_at: string }
        return b && Date.parse(s.deleted_at) > Date.parse(b.updated_at)
      })
      .map((r) => r.battle_id as string),
  )
  for (const id of stale) await refreshSummary(db, id)
  return stale.size
}
