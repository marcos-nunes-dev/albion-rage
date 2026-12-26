// Public battles: the fights of every session's report, grouped across sessions (server + map +
// overlapping time; a part saved mid-map may lack the server). The same fight recorded by several sessions
// (allies, or both sides) is one battle with one report per session. Only real fights become battles (both sides fighting, people dying); the
// site lists them at once as "not confirmed yet" until the game's killboard confirms them (killboard.ts).
// Protected sessions add their report behind a password and nothing to the public summary but counts.

import {
  type BattleReport,
  type BattleScore,
  battleKey,
  fightSpanOf,
  type GuildLine,
  isRealBattle,
  NO_GUILD,
  type PublicBattleSummary,
  recorderDiedAtEnd,
  recorderLeftAt,
  scoreOf,
  sideNamesOf,
} from '@ang/analysis'

/**
 * The list's line of a battle, and each side's name as the battle's report names it (analysis side-names.ts:
 * the title the site gives the battle, lib/links.ts versusOf). Absent in lines saved before it.
 */
export type ListedSummary = PublicBattleSummary & { sideNames?: { ours: string[]; theirs: string[] } }

import { readReportFile } from '@ang/server/reports'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Verification } from './killboard'
import { inOwnFolder } from './storage-paths'

/**
 * A battle takes new sessions this long after it was created (the user's decision, 2026-12-02): time for
 * everyone in the fight to upload. Then it freezes for late uploads (link_fight holds the same 24 h).
 */
export const FREEZE_MS = 24 * 3600_000
/**
 * Recordings stay whole on the server this long after their upload (the user's decision, 2026-12-04; was
 * 24 h): a new analysis version re-analyzes the last week's sessions and rebuilds their battles
 * (claim_session_analysis / claim_battle_rebuild: 7 days, and only while every file is still there). The
 * extra hour: a re-analysis claimed just before 7 days finishes before its files go. Then they go
 * (purgeRecordings). ~12 MB a day in 2026-12.
 */
export const RETAIN_MS = 7 * 24 * 3600_000 + 3600_000

/**
 * A battle already built is built again only when its sessions are quiet this long (no join, upload or
 * analysis pending): 9 recorders sending one fight over 8 minutes is one or two rebuilds, not one each. The
 * first version never waits (claim_battle_rebuild).
 */
export const BATTLE_QUIET_MS = 3 * 60_000
/** ...and never later than this after the first change it has not read: a steady trickle still lands. */
export const BATTLE_MAX_WAIT_MS = 10 * 60_000

/** A span as a Postgres interval, for the queue RPCs. */
export const interval = (ms: number) => `${Math.round(ms / 1000)} seconds`

/**
 * The least time between two counted builds of one battle, by how many it had in its last 24 h
 * (claim_battle_rebuild counts them; the first version never waits): 5 min after the first, 15 after the
 * second, then an hour. The quiet window and its ceiling (BATTLE_QUIET_MS, BATTLE_MAX_WAIT_MS) only say when
 * its sessions settled: one account sending a small file every few minutes kept a big fight rebuilt every 10
 * min for its whole day (2026-12-24 review). Only rebuilds without a new session wait for it (rebuildWaitMs).
 */
export const REBUILD_GAPS_MS = [5 * 60_000, 15 * 60_000, 60 * 60_000]

/** The wait REBUILD_GAPS_MS sets after this many counted builds in 24 h (0: never built, built at once). */
export function rebuildGapMs(rebuilds: number, gaps: readonly number[] = REBUILD_GAPS_MS): number {
  if (rebuilds < 1 || !gaps.length) return 0
  return gaps[Math.min(rebuilds, gaps.length) - 1] as number
}

/** What claim_battle_rebuild knows of a battle it could build (the columns it reads). */
export interface RebuildCase {
  /** No report yet: its first version, or the retry of one. */
  firstVersion: boolean
  /** Built, nothing changed since (dirty_since null), and only the analysis version is new. */
  versionOnly: boolean
  /** A session entered it for the first time since its last counted build (battle_entries, entered_at). */
  newSession: boolean
  /** Its last claim did not save (attempts > 0): the 3 tries bound it, not the budget. */
  retry: boolean
  /** A session deleted after its report: it leaves the report at once. */
  lateDelete: boolean
  /** Its counted builds in the last 24 h (battles.rebuilds). */
  rebuilds: number
}

/**
 * How long a battle waits since its last counted build (battles.rebuilt_at) before claim_battle_rebuild takes
 * it; the SQL decides it the same way. Marcos's decision (2026-12-23, confirmed 2026-12-25): a session that
 * enters the battle for the first time gets only the quiet window (BATTLE_QUIET_MS, at most BATTLE_MAX_WAIT_MS),
 * as everything else here that waits 0; the growing gap is for rebuilds with no new session (the same session
 * re-analyzed over and over). link_fight holds a battle to its first 30 sessions, so forged sessions cannot
 * buy quick rebuilds without end.
 */
export function rebuildWaitMs(c: RebuildCase, gaps: readonly number[] = REBUILD_GAPS_MS): number {
  if (c.firstVersion || c.versionOnly || c.newSession || c.retry || c.lateDelete) return 0
  return rebuildGapMs(c.rebuilds, gaps)
}

/**
 * Whether the claim counts in the budget (battles.rebuilds, rebuilt_at): every build but a rebuild for a new
 * analysis version alone (one per deploy) and the retry of a build that did not save (it counted already).
 */
export function rebuildCounts(c: RebuildCase): boolean {
  return !c.versionOnly && !c.retry
}

/**
 * A session's analysis links at most this many of its fights (the biggest first): each link takes the lock
 * every map shares and marks its battle changed, and a real session holds one fight or a few.
 */
export const MAX_LINKED_FIGHTS = 10

/** The fights of a report linked to battles: the real ones, the most players first, MAX_LINKED_FIGHTS at most (by index). */
export function fightsToLink(battles: BattleReport['battles']): number[] {
  return [...battles.entries()]
    .filter(([, b]) => isRealBattle(b))
    .sort(([i, a], [j, b]) => b.players.length - a.players.length || i - j)
    .slice(0, MAX_LINKED_FIGHTS)
    .map(([i]) => i)
    .sort((i, j) => i - j)
}

/** Each battle's fight lines of one session, as the database keeps them (the md5 of each line, sorted). */
export type LinkLines = Map<string, string>

/** A session's links, by battle: what its lines are now (battle_link_hashes: no line's text is read). */
async function linkLines(db: SupabaseClient, sessionId: string): Promise<LinkLines> {
  const { data, error } = await db.rpc('battle_link_hashes', { p_session: sessionId })
  if (error) throw new Error(error.message)
  const byBattle = new Map<string, string[]>()
  for (const r of (data ?? []) as { battle_id: string; fight_md5: string | null }[]) {
    const list = byBattle.get(r.battle_id) ?? []
    list.push(r.fight_md5 ?? '')
    byBattle.set(r.battle_id, list)
  }
  return new Map([...byBattle].map(([id, list]) => [id, list.sort().join(',')]))
}

/**
 * The battles a session's new links changed: one it joined or left, or one whose lines of it are not the ones
 * it had. A re-analysis that left a battle's line as it was marks nothing: every re-analysis marked every
 * battle of the session, and one account kept the big fights of its day rebuilt (2026-12-24 review).
 */
export function changedLinks(before: LinkLines, after: LinkLines): { changed: string[]; joinedOrLeft: string[] } {
  const joinedOrLeft = [...[...after.keys()].filter((id) => !before.has(id)), ...[...before.keys()].filter((id) => !after.has(id))]
  const changed = [...after.keys()].filter((id) => before.has(id) && before.get(id) !== after.get(id))
  return { changed: [...changed, ...joinedOrLeft], joinedOrLeft }
}

/**
 * Re-links a session's fights to battles (after each analysis of the session). Returns the battles it is
 * in, and which battle each of the report's fights went to (by index).
 */
export async function linkBattles(
  db: SupabaseClient,
  sessionId: string,
  report: BattleReport,
): Promise<{ touched: string[]; joined: string[]; byIndex: Map<number, string> }> {
  // battles this session was in before, and its lines in each: their line must lose it if the session moved,
  // and only a battle whose lines changed is marked changed
  const before = await linkLines(db, sessionId)
  const toLink = fightsToLink(report.battles)
  // only the lines of fights it no longer links go first; the others are replaced in place by link_fight (an
  // upsert): clearing them all left the session out of its battles while it linked, so another session's
  // link_fight did not see it (a second battle of the same fight) and unlistOrphans took its battles off the list
  const stale = db.from('battle_sessions').delete().eq('session_id', sessionId)
  const { error: clearError } = await (toLink.length ? stale.not('battle_index', 'in', `(${toLink.join(',')})`) : stale)
  if (clearError) throw new Error(clearError.message)
  const touched: string[] = []
  const byIndex = new Map<number, string>()
  const unlinked: number[] = []
  const mine = [...before.keys()]
  for (const index of toLink) {
    const b = report.battles[index] as BattleReport['battles'][number]
    // Overlapping fighting (2 min apart at most), the same server when both are known (a part saved
    // mid-map may lack it), and the same map, or 5+ of the same players when one side does not know its
    // map (an app opened inside the map never learns it); the battle this session was already in comes
    // first, so reanalyzing never makes a new one. Found or created in the database under a lock per map: two workers linking
    // two sessions of the same fight at once still make one battle.
    // the fighting, not the whole stay in the map: two fights in one map (an hour apart, or 10 min) are two battles
    const range = fightRange(b)
    const { data: battleId, error } = await db.rpc('link_fight', {
      p_session: sessionId,
      p_index: index,
      p_server: b.server,
      p_cluster: b.cluster,
      p_start: range.start,
      p_end: range.end,
      p_fight: fightLine(b),
      p_prefer: mine,
    })
    if (error) throw new Error(error.message)
    // null: its battle froze (24 h after it was created) without this session, a late upload; or it took its
    // first 30 sessions already (link_fight): ignored, the session keeps its own report
    if (battleId) {
      if (!touched.includes(battleId as string)) touched.push(battleId as string)
      byIndex.set(index, battleId as string)
    } else unlinked.push(index)
  }
  // a fight link_fight gave no battle keeps no line: its old one (in the battle it was in) goes now
  if (unlinked.length) {
    const { error: pruneError } = await db.from('battle_sessions').delete().eq('session_id', sessionId).in('battle_index', unlinked)
    if (pruneError) throw new Error(pruneError.message)
  }
  const previous = new Set(before.keys())
  // what the links are now, as the database keeps them (a line compared as stored, never as sent)
  const { changed: lineChanged, joinedOrLeft: changed } = changedLinks(before, await linkLines(db, sessionId))
  // a frozen battle (FREEZE_MS after it was created) keeps its report and checks: it is never rebuilt
  const live = new Date(Date.now() - FREEZE_MS).toISOString()
  // every write checked: a lost one left a battle unbuilt or unchecked with nothing to retry it
  const ok = ({ error: e }: { error: { message: string } | null }) => {
    if (e) throw new Error(e.message)
  }
  // a session joined, left or brought another line of the fight: those battles are marked changed (the
  // database's clock), and rebuilt once their sessions are quiet (claim_battle_rebuild). report_at stays the
  // last save's stamp: nulling it put the battle back at the front as a first build on every join and dropped
  // the site's caches (a 326-player fight recorded by 9 accounts, rebuilt 6 times in 8 minutes, 2026-12-23)
  if (lineChanged.length) {
    const { error: markError } = await db.rpc('mark_battles_changed', {
      p_ids: lineChanged,
      // tries start over only where a session joined or left, never for one the watchdog parked (parked_at)
      p_reset: changed,
      p_freeze: interval(FREEZE_MS),
    })
    if (markError) throw new Error(markError.message)
  }
  // new deaths to look up on the killboard: an unconfirmed battle starts its checks over. One whose checks
  // gave up (a round ran out: verify_at cleared, its start kept) stays as it is: a session coming and going
  // put it back on the list and started its ~32 h of tries again
  if (changed.length)
    ok(
      await db
        .from('battles')
        // a new round of checks: the last one's numbers (and its start) are for the old deaths
        .update({ listed: true, verify_tries: 0, verify_at: new Date().toISOString(), verification: {} })
        .in('id', changed)
        .is('verified_at', null)
        .gt('created_at', live)
        .or('verify_at.not.is.null,verification->>since.is.null'),
    )
  // a confirmed battle a session joined: its new deaths are checked again on the killboard when they are enough
  // (killboard.ts recheckBattles); the seal and the list stay meanwhile
  if (changed.length) {
    const { data: confirmed, error: confirmedError } = await db
      .from('battles')
      .select('id, verification, verify_at')
      .in('id', changed)
      .not('verified_at', 'is', null)
      .gt('created_at', live)
    if (confirmedError) throw new Error(confirmedError.message)
    for (const c of confirmed ?? []) await markRecheck(db, c as { id: string; verification: Verification | null; verify_at: string | null })
  }
  // a second guard: the lines are replaced in place now (link_fight's upsert; its scoring skips this session's
  // own lines, so the old one never matches itself), but the orphan sweep (another loop, unlistOrphans) may
  // still have unlisted a battle this session just came into or came back to, and nothing lists it again (a
  // 107-player fight stayed off the list after a re-analysis, 2026-12-05). Back on it: a confirmed one the
  // killboard found relevant, and an unconfirmed one whose checks still run (verify_at set; the killboard
  // unlists only when it gives up, and clears verify_at then).
  if (touched.length) {
    ok(
      await db
        .from('battles')
        .update({ listed: true })
        .in('id', touched)
        .eq('listed', false)
        .not('verified_at', 'is', null)
        .eq('verification->>relevant', 'true'),
    )
    ok(
      await db
        .from('battles')
        .update({ listed: true })
        .in('id', touched)
        .eq('listed', false)
        .is('verified_at', null)
        .not('verify_at', 'is', null),
    )
  }
  // the list's line reads the sessions' lines: only where this one's changed (or came or went)
  for (const id of lineChanged) await refreshSummary(db, id)
  // the battles this session came into in this analysis (not the ones it was already in)
  return { touched, joined: touched.filter((id) => !previous.has(id)), byIndex }
}

/**
 * Marks a confirmed battle for a check again, keeping what the last one found (its count, and whether deaths stay
 * unconfirmed). Saved only if nothing changed it since the read (another worker, a check saving): read again then.
 */
export async function markRecheck(db: SupabaseClient, first: { id: string; verification: Verification | null; verify_at: string | null }) {
  let c = first
  for (let i = 0; i < 3; i++) {
    const v = (c.verification ?? {}) as Verification
    const since = new Date().toISOString()
    const update = db
      .from('battles')
      .update({ verification: { ...v, recheck: { ...v.recheck, pending: true, since, count: v.recheck?.count ?? 0 } }, verify_at: since })
      .eq('id', c.id)
    const { data, error } = await (c.verify_at == null ? update.is('verify_at', null) : update.eq('verify_at', c.verify_at)).select('id')
    if (error) throw new Error(error.message)
    if (data?.length) return
    const { data: again, error: againError } = await db.from('battles').select('id, verification, verify_at').eq('id', c.id).maybeSingle()
    if (againError) throw new Error(againError.message)
    if (!again) return
    c = again as typeof first
  }
  throw new Error(`batalha ${first.id}: verificação mudou durante a marcação`)
}

/**
 * A recorder that opened the app inside the map never learns the map: its fights have none, and its
 * session report said "Mapa ?". A fight of it linked to a battle another recorder placed takes that map
 * (the link already needs the same people fighting at the same moment). A known map is never changed.
 * Returns whether anything changed.
 */
export function fillMaps(
  report: BattleReport,
  byIndex: Map<number, string>,
  places: Map<string, { cluster: string | null; server: string | null }>,
  clusterName: (cluster: string | null) => string | null,
  minimap: (cluster: string | null) => BattleReport['battles'][number]['minimap'],
): boolean {
  let changed = false
  for (const [index, battleId] of byIndex) {
    const b = report.battles[index]
    const place = places.get(battleId)
    if (!b || b.cluster != null || !place?.cluster) continue
    b.cluster = place.cluster
    b.server ??= place.server
    b.clusterName = clusterName(place.cluster)
    b.minimap = minimap(place.cluster)
    // the fight's id follows its place (a fight cut from a longer stay keeps its #n)
    const part = /#\d+$/.exec(b.key)?.[0] ?? ''
    b.key = battleKey(b.server, b.cluster) + part
    changed = true
  }
  return changed
}

/**
 * When the fight was: from its first engagement to its last (deaths are inside them). A battle's start
 * and end are the recorders' whole stay in the map, which may hold a fight 10 min before this one:
 * linking by the stay put a fight of 00:48 into the battle of 00:34 (2026-12-04).
 */
export function fightRange(b: BattleReport['battles'][number]): { start: string; end: string } {
  // the report's own span (analysis totals.ts), the header's and the /ia's
  const { start, end } = fightSpanOf(b)
  return { start, end }
}

/** What the worker needs of a session's fight: who was there, who died, how long, how many phases. */
export interface FightLine {
  /** The fighting (fightRange): the battle's span is rebuilt from its sessions' lines. */
  start?: string
  end?: string
  durationSeconds: number
  phases: number
  players: {
    name: string
    guild: string
    alliance: string
    friendly: boolean
    kills: number
    deaths: number
    /** The weapon's item id (absent in lines saved before 2026-12-08). */
    weapon?: string | null
  }[]
  deaths: { victim: string; victimGuild?: string; by: string | null; byGuild?: string; at: string }[]
  /**
   * The fight's score as its report reads it (analysis totals.ts): the list's deaths and each guild's kills
   * and deaths. Absent in lines saved before it (and in the database's battle_fight_line): the players' counts.
   */
  score?: BattleScore
  /** Each side's name (analysis sideNamesOf). Absent in lines saved before it. */
  sideNames?: { ours: string[]; theirs: string[] }
  /** The recording ended as its recorders died (analysis recorderDiedAtEnd). Absent in lines saved before it. */
  recorderDiedAt?: string
  /** The recording left the fight while it went on (analysis recorderLeftAt). Absent in lines saved before it. */
  recorderLeftAt?: string
}

/**
 * A line keeps at most this many players and deaths: link_fight reads no more of a stored line (its matching
 * runs under one lock for every map), and the biggest real fight had 363 players and 205 deaths.
 */
export const LINE_MAX_PLAYERS = 1000
export const LINE_MAX_DEATHS = 2000

/** The fight line, stored with the session's link: the only implementation (the database's battle_fight_line returns null since 2026-12-10). */
export function fightLine(b: BattleReport['battles'][number]): FightLine {
  const span = fightSpanOf(b)
  const recorderDiedAt = recorderDiedAtEnd(b)
  const leftAt = recorderLeftAt(b)
  return {
    start: span.start,
    end: span.end,
    // the fighting's length (the list's "how long"), not the recorders' stay in the map
    durationSeconds: span.seconds,
    phases: b.engagements.reduce((n, e) => n + e.phases.length, 0),
    players: b.players.slice(0, LINE_MAX_PLAYERS).map((p) => ({
      name: p.name,
      guild: p.guild,
      alliance: p.alliance,
      friendly: p.friendly,
      kills: p.metrics.kills,
      deaths: p.metrics.deaths,
      weapon: p.weaponId ?? null,
    })),
    deaths: (b.falls ?? [])
      .flatMap((f) =>
        f.type === 'death' ? [{ victim: f.victim, victimGuild: f.victimGuild, by: f.by, byGuild: f.byGuild, at: f.at }] : [],
      )
      .slice(0, LINE_MAX_DEATHS),
    score: scoreOf(b),
    sideNames: sideNamesOf(b),
    ...(recorderDiedAt ? { recorderDiedAt } : {}),
    ...(leftAt ? { recorderLeftAt: leftAt } : {}),
  }
}

/**
 * A line's guilds: players from its players, kills and deaths from its score (the report's, the same the
 * page shows); a line saved before the score, from its players' counts.
 */
function guildsOfLine(b: FightLine): Map<string, GuildLine> {
  const out = new Map<string, GuildLine>()
  for (const p of b.players) {
    const key = p.guild || NO_GUILD
    const g = out.get(key) ?? { name: key, alliance: p.alliance, players: 0, kills: 0, deaths: 0 }
    g.players++
    if (!b.score) {
      g.kills += p.kills ?? 0
      g.deaths += p.deaths ?? 0
    }
    out.set(key, g)
  }
  for (const x of b.score?.byGuild ?? []) {
    const g = out.get(x.guild) ?? { name: x.guild, alliance: '', players: 0, kills: 0, deaths: 0 }
    g.kills += x.kills
    g.deaths += x.deaths
    out.set(x.guild, g)
  }
  return out
}

/** Every death of the line's fight, either side (each one somebody's kill). */
const deathsOfLine = (b: FightLine) => b.score?.allDeaths ?? b.players.reduce((n, p) => n + (p.deaths ?? 0), 0)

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

/**
 * The guilds, the two the battle is named after first: the one most in the fight (kills + deaths, then
 * players), then the one most in it on the other side; the rest the same way. The biggest guild may have
 * barely fought (seen far off, on another flank): "TU MAMMA × Smogg" for a fight Smogg watched.
 */
export function titleOrder(list: GuildLine[], ours: Map<string, boolean>): GuildLine[] {
  const sorted = [...list].sort((a, b) => b.kills + b.deaths - (a.kills + a.deaths) || b.players - a.players)
  const [first] = sorted
  if (!first) return sorted
  const other = sorted.find((g) => ours.has(g.name) && ours.get(g.name) !== ours.get(first.name))
  return other ? [first, other, ...sorted.filter((g) => g !== first && g !== other)] : sorted
}

/**
 * The public line of a battle, from the reports of its open sessions (protected ones count only).
 * `merged`: the battle's own report once built (all its open sessions read together, what its page
 * shows): its counts replace the sessions' ones. Each session sees part of a big fight, and the largest
 * of their views showed 13 kills on the list for a battle whose page had 23 (2026-12-04).
 */
export async function refreshSummary(db: SupabaseClient, battleId: string, merged?: FightLine): Promise<void> {
  // without a new reading of the battle, its last one: a session analyzed again after the battle was built
  // has only its part of the fight (its line listed 39 kills of the 51 the page showed, 2026-12-09)
  const own = merged ?? (await ownFight(db, battleId))
  const { summary, players, weapons } = battleSummary(await battleFights(db, battleId), own ?? undefined)
  // kept when it is the battle's open reading (a battle only protected sessions recorded names nobody)
  const keep = merged && summary.sessions > summary.protectedSessions
  const search = [...summary.guilds.flatMap((g) => [g.name, g.alliance]), ...players].join(' ').toLowerCase()
  // a battle no session points at any more (its session moved, or was deleted) leaves the list; the
  // weapons only when known (lines saved before them have none: the ones already stored stay)
  const { error } = await db
    .from('battles')
    .update({
      summary,
      search,
      ...(Object.keys(weapons).length ? { weapons } : {}),
      ...(keep ? { fight: merged } : {}),
      // only protected sessions left: nothing with the players' names stays readable on the battle
      ...(summary.sessions <= summary.protectedSessions ? { fight: {}, weapons: {} } : {}),
      updated_at: new Date().toISOString(),
      ...(summary.sessions === 0 ? { listed: false } : {}),
    })
    .eq('id', battleId)
  if (error) throw new Error(error.message)
}

/** The battle's own fight line, as its last build kept it (null: never kept, or nobody to name). */
async function ownFight(db: SupabaseClient, battleId: string): Promise<FightLine | null> {
  const { data, error } = await db.from('battles').select('fight').eq('id', battleId).maybeSingle()
  if (error) throw new Error(error.message)
  const line = data?.fight as FightLine | null | undefined
  return line && Array.isArray(line.players) ? line : null
}

/**
 * Battles built before their own line and their players' weapons were kept (2026-12-08/09), from each
 * battle's own report: a few per call, and the list's line read again from it. A battle only protected
 * sessions recorded gets an empty mark (its line names nobody). Every build keeps its line now (a copied
 * fight too): the worker runs this once at start (fillAllBattleLines), not on every pass.
 */
export async function fillBattleLines(db: SupabaseClient, limit = 5): Promise<number> {
  const { data, error } = await db
    .from('battles')
    .select('id, summary, weapons')
    .eq('report_stored', true)
    .or('weapons.is.null,fight.is.null')
    .limit(limit)
  if (error) throw new Error(error.message)
  for (const row of data ?? []) {
    const s = (row.summary ?? {}) as Partial<PublicBattleSummary>
    const open = (s.sessions ?? 0) > (s.protectedSessions ?? 0)
    const fight = open ? (await readReportFile<BattleReport>(db, 'battles', row.id as string))?.battles[0] : undefined
    if (!fight) {
      const { error: saveError } = await db
        .from('battles')
        .update({ weapons: row.weapons ?? {}, fight: {} })
        .eq('id', row.id)
      if (saveError) throw new Error(saveError.message)
      continue
    }
    const line = fightLine(fight)
    if (!row.weapons) {
      const weapons: Record<string, string> = {}
      for (const p of line.players) if (p.weapon && !weapons[p.name.toLowerCase()]) weapons[p.name.toLowerCase()] = p.weapon
      const { error: saveError } = await db.from('battles').update({ weapons }).eq('id', row.id)
      if (saveError) throw new Error(saveError.message)
    }
    await refreshSummary(db, row.id as string, line)
  }
  return data?.length ?? 0
}

/** fillBattleLines until none is left (at most `max` battles: a backfill, never a loop). */
export async function fillAllBattleLines(db: SupabaseClient, max = 2000): Promise<number> {
  let filled = 0
  for (let n = -1; n !== 0 && filled < max; filled += n) n = await fillBattleLines(db, 50)
  return filled
}

/** The public line (refreshSummary) from the sessions' fight lines, and the battle's own one when built. */
export function battleSummary(
  fights: { protected: boolean; fight: FightLine | null }[],
  merged?: FightLine,
): { summary: ListedSummary; players: Set<string>; weapons: Record<string, string> } {
  const guilds = new Map<string, GuildLine>()
  // each guild's side, as the first session that saw it read it (for the title: one guild of each side)
  const ours = new Map<string, boolean>()
  const players = new Set<string>()
  // each player's weapon (lowercase name, as the list's search): the first line that knew it
  const weapons: Record<string, string> = {}
  const weaponOf = (p: FightLine['players'][number]) => {
    const key = p.name.toLowerCase()
    if (p.weapon && !weapons[key]) weapons[key] = p.weapon
  }
  let kills = 0
  let duration = 0
  let phases = 0
  let sessions = 0
  let protectedSessions = 0
  // every open session's recording ended as its recorders died: the battle's did
  let lines = 0
  let died = 0
  // every open session's recording left the fight while it went on: the latest of them (one that stayed sees it all)
  let left = 0
  let leftAt: string | null = null
  for (const s of fights) {
    sessions++
    const b = s.fight
    if (!b) continue
    duration = Math.max(duration, b.durationSeconds ?? 0)
    phases = Math.max(phases, b.phases ?? 0)
    if (s.protected) {
      protectedSessions++
      continue
    }
    lines++
    if (b.recorderDiedAt) died++
    if (b.recorderLeftAt) {
      left++
      if (!leftAt || Date.parse(b.recorderLeftAt) > Date.parse(leftAt)) leftAt = b.recorderLeftAt
    }
    for (const p of b.players) {
      players.add(p.name)
      weaponOf(p)
      const key = p.guild || NO_GUILD
      if (!guilds.has(key)) guilds.set(key, { name: key, alliance: p.alliance, players: 0, kills: 0, deaths: 0 })
      if (!ours.has(key)) ours.set(key, p.friendly)
    }
    // per guild: the largest view among the sessions (they may see different parts of the fight)
    for (const [key, g] of guildsOfLine(b)) {
      const total = guilds.get(key) ?? { ...g, players: 0, kills: 0, deaths: 0 }
      guilds.set(key, total)
      total.players = Math.max(total.players, g.players)
      total.kills = Math.max(total.kills, g.kills)
      total.deaths = Math.max(total.deaths, g.deaths)
    }
    // every death of the fight, either side (a public list has no "our" side)
    kills = Math.max(kills, deathsOfLine(b))
  }
  // the battle read as a whole (only its open sessions, as the sessions' lines above): its own counts
  if (merged && sessions > protectedSessions) {
    guilds.clear()
    ours.clear()
    players.clear()
    for (const k of Object.keys(weapons)) delete weapons[k]
    for (const p of merged.players) {
      players.add(p.name)
      weaponOf(p)
      const key = p.guild || NO_GUILD
      if (!ours.has(key)) ours.set(key, p.friendly)
    }
    for (const [key, g] of guildsOfLine(merged)) guilds.set(key, g)
    kills = deathsOfLine(merged)
    duration = merged.durationSeconds
    phases = merged.phases
  }
  return {
    summary: {
      players: players.size,
      kills,
      durationSeconds: duration,
      phases,
      guilds: titleOrder([...guilds.values()], ours),
      sessions,
      protectedSessions,
      // the battle's own reading names its sides (its report's header); none before it was built
      ...(merged?.sideNames && sessions > protectedSessions ? { sideNames: merged.sideNames } : {}),
      ...((merged && sessions > protectedSessions ? !!merged.recorderDiedAt : lines > 0 && died === lines)
        ? { recorderDied: true as const }
        : {}),
      ...(merged && sessions > protectedSessions
        ? merged.recorderLeftAt
          ? { recorderLeftAt: merged.recorderLeftAt }
          : {}
        : lines > 0 && left === lines && leftAt
          ? { recorderLeftAt: leftAt }
          : {}),
    },
    players,
    weapons,
  }
}

/**
 * Listed battles that no session points at (left behind by older analyses): out of the list. In
 * chunks: a read capped at 1000 links once took the battles past the cap for orphans and unlisted
 * them. A failed read unlists nothing.
 */
export async function unlistOrphans(db: SupabaseClient, chunk = 50): Promise<string[]> {
  const since = new Date(Date.now() - 30 * 24 * 3600_000).toISOString()
  const orphaned: string[] = []
  for (let from = 0; ; from += chunk) {
    const { data: listed, error } = await db
      .from('battles')
      .select('id')
      .eq('listed', true)
      .gte('start_at', since)
      .order('id')
      .range(from, from + chunk - 1)
    if (error) throw new Error(error.message)
    const ids = (listed ?? []).map((b) => b.id as string)
    if (!ids.length) break
    const { data: links, error: linkError } = await db.from('battle_sessions').select('battle_id').in('battle_id', ids)
    if (linkError) throw new Error(linkError.message)
    const linked = new Set((links ?? []).map((l) => l.battle_id as string))
    const orphans = ids.filter((id) => !linked.has(id))
    if (orphans.length) {
      const { error: updateError } = await db.from('battles').update({ listed: false }).in('id', orphans)
      if (updateError) throw new Error(updateError.message)
      orphaned.push(...orphans)
      // the next page shifts by those taken out of the list
      from -= orphans.length
    }
    if (ids.length < chunk) break
  }
  return orphaned
}

/** Battles that still show a session deleted (on the site) since their last refresh: refresh them. */
export async function refreshAfterDeletes(db: SupabaseClient): Promise<number> {
  const since = new Date(Date.now() - 7 * 24 * 3600_000).toISOString()
  const { data, error } = await db
    .from('battle_sessions')
    .select('battle_id, battles(updated_at), sessions!inner(deleted_at)')
    .gte('sessions.deleted_at', since)
  if (error) throw new Error(error.message)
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

/**
 * Removes from storage the recordings uploaded more than RETAIN_MS ago, 100 at
 * a time (their ids go in the request's address); the row stays, marked purged_at. The reports keep
 * everything the site shows, and each player keeps the full recording on their PC.
 */
export async function purgeRecordings(db: SupabaseClient, batch = 100): Promise<number> {
  const before = new Date(Date.now() - RETAIN_MS).toISOString()
  const { data, error } = await db
    .from('recordings')
    .select('id, storage_path, session_id, user_id')
    .is('purged_at', null)
    .lt('uploaded_at', before)
    .limit(batch)
  if (error) throw new Error(error.message)
  const rows = (data ?? []) as { id: string; storage_path: string; session_id: string; user_id: string }[]
  if (!rows.length) return 0
  // marked first, and only the rows still past the retention and not purged: a file uploaded again since
  // the read (a new uploaded_at) is a new file, neither marked nor removed
  const { data: marked, error: markError } = await db
    .from('recordings')
    .update({ purged_at: new Date().toISOString() })
    .in(
      'id',
      rows.map((r) => r.id),
    )
    .lt('uploaded_at', before)
    .is('purged_at', null)
    .select('id, storage_path, session_id, user_id')
  if (markError) throw new Error(markError.message)
  const gone = (marked ?? []) as typeof rows
  // only files in the row's own folder (a row never names another user's file)
  const paths = gone.filter(inOwnFolder).map((r) => r.storage_path)
  if (paths.length) {
    const { error: removeError } = await db.storage.from('recordings').remove(paths)
    if (removeError) {
      // the files stayed: their rows are unmarked, purged again on the next pass (best effort)
      await db
        .from('recordings')
        .update({ purged_at: null })
        .in(
          'id',
          gone.map((r) => r.id),
        )
      throw new Error(removeError.message)
    }
  }
  return gone.length
}

/**
 * Removes at once the files the analysis refused (not a recording, past the size or line limits): they
 * never go into a report, and kept RETAIN_MS they would hold the storage budget (recording_upload_quota_ok
 * counts the files kept). The row stays, marked purged_at; a file written again after the row's upload
 * that was read is a new file and stays (recording_mark_rejected). How many went.
 */
export async function purgeRejectedFiles(
  db: SupabaseClient,
  rows: { storage_path: string; session_id: string; user_id: string; uploaded_at: string }[],
): Promise<number> {
  const paths: string[] = []
  for (const r of rows.filter(inOwnFolder)) {
    const { data, error } = await db.rpc('recording_mark_rejected', { p_path: r.storage_path, p_uploaded_at: r.uploaded_at })
    if (error) throw new Error(error.message)
    if (data === true) paths.push(r.storage_path)
  }
  if (!paths.length) return 0
  const { error: removeError } = await db.storage.from('recordings').remove(paths)
  if (removeError) throw new Error(removeError.message)
  return paths.length
}

/**
 * Removes the files of the recordings bucket that no recording row points at (uploaded without one, or
 * left behind by a purge), an hour after their last write (recording_orphan_files): the purge above walks
 * the rows, so such files stayed for good. How many went.
 */
export async function purgeOrphanFiles(db: SupabaseClient, batch = 100): Promise<number> {
  const { data, error } = await db.rpc('recording_orphan_files', { p_limit: batch })
  if (error) throw new Error(error.message)
  const paths = ((data ?? []) as { name: string }[])
    .map((r) => r.name)
    .filter((p) => p.split('/').every((s) => s !== '' && s !== '.' && s !== '..'))
  if (!paths.length) return 0
  const { error: removeError } = await db.storage.from('recordings').remove(paths)
  if (removeError) throw new Error(removeError.message)
  return paths.length
}
