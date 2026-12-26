// One battle -> one report. Every open session that recorded the fight is analyzed TOGETHER: all
// recordings (more eyes = more coverage), all callers' calls (several callers of the same side all help
// to find the drops), one comp. When the other side also recorded, its recordings still add coverage,
// and its callers' drop calls mark the engages we had to defend. Every side that recorded gets a report
// from its own point of view (battles.sides); the default one is the side with the most people
// recording. A side nobody recorded gets none (only what others saw of it). Protected sessions stay out
// (their data is behind a password); deleted ones too; and so do sessions whose recordings are not in the
// fight the most accounts recorded (corroboration.ts).

import { createHash } from 'node:crypto'
import {
  ANALYSIS_VERSION,
  alliancesOf,
  analyzeBattles,
  type BattleReport,
  type CallerSetup,
  type Comp,
  type DeclaredMark,
  type DefenseCallerSetup,
  declaredMark,
  mergeCallers,
  NO_GUILD,
  ownCallers,
  type PlayerReport,
  sideNameOf,
} from '@ang/analysis'
import type { GameData } from '@ang/game-data'
import { saveReportFile } from '@ang/server/reports'
import type { SupabaseClient } from '@supabase/supabase-js'
import { loadSegments, segmentAccounts, storedSessionReport } from './analyze'
import {
  BATTLE_MAX_WAIT_MS,
  BATTLE_QUIET_MS,
  battleFights,
  type FightLine,
  fightLine,
  fightRange,
  interval,
  REBUILD_GAPS_MS,
  refreshSummary,
} from './battles'
import { compFor } from './comps'
import { corroborated } from './corroboration'
import { isTransient } from './errors'
import { heavy } from './heavy'
import { tracked } from './ops'
import { watchJob } from './watchdog'

interface LinkedSession {
  id: string
  index: number
  comp: string
  compConfig: unknown
  callers: CallerSetup[]
  defenseCallers: DefenseCallerSetup[]
  /** What the sender marked when sending (a style clue for their side). */
  declared: DeclaredMark | null
  openedAt: string
  callerSeenAt: string | null
  recordings: number
  fight: FightLine | null
}

export interface BattleOutcome {
  battleId: string
  sessions: number
  recordings: number
  side: string[]
  /** Sides with their own report (1 when only one side recorded). */
  sides: number
  /** Copied from its only session's report instead of analyzed again. */
  copied: boolean
  /** Open sessions left out: none of their files is in the fight the most accounts recorded. */
  excluded: number
  /** Sides past MAX_SIDES: no report of their own (their recordings still count, their players are enemies). */
  sidesLeft: number
  /** Garbage files removed from storage while reading (purgeRejectedFiles), and why that failed. */
  purgedRejected: number
  purgeError: string | null
  /** A session changed the battle while it was built: saved, but built again once its sessions are quiet. */
  stale: boolean
  error: string | null
}

/** Our side as a session sees it: the alliances (or guilds, when there is no alliance) of its friendly players. */
export function sideOf(fight: FightLine | null): Set<string> {
  const players = fight?.players.filter((p) => p.friendly) ?? []
  return new Set(players.map((p) => (p.alliance ? `a:${p.alliance}` : `g:${p.guild}`)).filter((k) => k.length > 2))
}

/** Sessions that share a side end up in one group (union of overlapping sides); biggest group first. */
export function groupBySide<T>(items: { item: T; side: Set<string> }[]): { items: T[]; side: Set<string> }[] {
  const groups: { items: T[]; side: Set<string> }[] = []
  for (const { item, side } of items) {
    const matching = groups.filter((g) => [...side].some((k) => g.side.has(k)))
    const merged = { items: [item, ...matching.flatMap((g) => g.items)], side: new Set([...side, ...matching.flatMap((g) => [...g.side])]) }
    for (const g of matching) groups.splice(groups.indexOf(g), 1)
    groups.push(merged)
  }
  return groups.sort((a, b) => b.items.length - a.items.length)
}

const byName = <T extends { name: string }>(lists: T[][]) => [...new Map(lists.flat().map((x) => [x.name, x])).values()]

/** A side that recorded the battle, as battles.sides lists it (default first). */
export interface BattleSide {
  /** In links: ?lado=<key>. */
  key: string
  label: string
  /** Distinct accounts that recorded on this side. */
  accounts: number
  /** Its sessions by sessionTag: battles.sides is public, session ids are not (session_battles reads them). */
  sessions: string[]
  /** Its players in its own report (a player's link opens on their side). */
  players: string[]
}

/** A session as battles.sides names it: the sha256 of its id (session_battles matches it, SQL sha256). */
export function sessionTag(id: string): string {
  return createHash('sha256').update(id).digest('hex')
}

type Tagged = { name: string; guild: string; alliance: string; metrics?: Partial<PlayerReport['metrics']> }
/** Sessions of one side; `players`: its players as a reading of all the recordings had them (a merged side). */
type Group = { items: LinkedSession[]; side: Set<string>; players?: Tagged[] }

/** Another side's players are mostly friends in this side's reading: they are the same side. */
export function sameSide(players: { name: string }[], friends: Set<string>): boolean {
  if (!players.length) return false
  return players.filter((p) => friends.has(p.name.toLowerCase())).length * 2 >= players.length
}

/** The friendly players of a side's sessions, once each. */
function friendlyOf(items: { fight: FightLine | null }[]): Tagged[] {
  return [...new Map(items.flatMap((s) => s.fight?.players.filter((p) => p.friendly) ?? []).map((p) => [p.name, p])).values()]
}

/** How many of a side's names its title joins, and with what ("CURE + TIMBA"). */
export const SIDE_TITLE_NAMES = 2
export const SIDE_TITLE_SEPARATOR = ' + '

/**
 * A side's title (?lado=, the OG "Visão de", the page title and the /ia) from its names as the report
 * names the side (analysis side-names.ts sideNameOf, its words most in the fight first). "Sem guilda" when
 * nobody has one.
 * TODO(one truth): the site's heading (web links.ts versusSides) shows the first name and "+N" joined by
 * " × "; this separator and count belong next to sideNameOf in packages/analysis, read by both.
 */
export function sideTitle(names: readonly string[], n = SIDE_TITLE_NAMES): string {
  const words = names.filter((w) => w && w !== NO_GUILD)
  return words.length ? words.slice(0, n).join(SIDE_TITLE_SEPARATOR) : 'Sem guilda'
}

/**
 * A side's title from its players (analysis sideNameOf: the alliances that fought, a third party passing by
 * left out, else the biggest group's guilds). Their metrics weigh who fought: without them every alliance
 * of the side is named.
 */
export function sideLabel(players: Tagged[]): string {
  const alliances = alliancesOf(
    players.map((p) => ({ alliance: p.alliance, guild: p.guild, metrics: (p.metrics ?? {}) as PlayerReport['metrics'] })),
  )
  return sideTitle(sideNameOf(alliances))
}

/**
 * A group's title: a merged side, from its own reading's players (with their metrics); else as its
 * sessions' reports named their side (FightLine.sideNames.ours, measured: the header's names), the
 * biggest session's first (the one whose comp reads the side); a line from before sideNames, from its
 * players (no metrics there: every alliance of the side).
 */
export function groupLabel(group: { items: { recordings: number; fight: FightLine | null }[]; players?: Tagged[] }): string {
  if (group.players) return sideLabel(group.players)
  const named = [...group.items].sort((a, b) => b.recordings - a.recordings).find((s) => s.fight?.sideNames?.ours.length)
  return named?.fight?.sideNames ? sideTitle(named.fight.sideNames.ours) : sideLabel(friendlyOf(group.items))
}

/** Sides read (each its own report): the heaviest ones; the others' recordings still count. */
export const MAX_SIDES = 4

/**
 * Reads the sides of a battle, the heaviest MAX_SIDES (order) only, merging a side with the others its
 * reading takes as allies (merge) and starting over, while merging has spent at most MAX_SIDES readings;
 * past that the sides stay as they are and the last round is read and saved whole. So at most
 * 2 * MAX_SIDES readings whatever the sessions (each is a whole analysis, 30-60 s on a big fight). A side
 * past MAX_SIDES gets no report: its sessions' links open the default side, its recordings still add
 * coverage and its players are read as the enemy (or as friends where a kept side's reading has them so).
 */
export async function settleSides<G, R>(
  groups: G[],
  o: {
    order: (a: G, b: G) => number
    /** Each round, before its readings: the sides it reads, and all of them. */
    start: (kept: G[], all: G[]) => void
    /** A side's reading, and the other sides (any of `all`) it takes as allies. */
    read: (group: G, all: G[]) => { reading: R; allies: G[] }
    merge: (group: G, allies: G[], reading: R) => G
    save: (reading: R, index: number, kept: G[]) => Promise<void>
  },
): Promise<{ kept: G[]; left: number; reads: number }> {
  let all = [...groups].sort(o.order)
  let reads = 0
  for (;;) {
    const kept = all.slice(0, MAX_SIDES)
    o.start(kept, all)
    let merged = false
    for (const [i, group] of kept.entries()) {
      const { reading, allies } = o.read(group, all)
      reads++
      if (allies.length && reads <= MAX_SIDES) {
        all = [o.merge(group, allies, reading), ...all.filter((g) => g !== group && !allies.includes(g))].sort(o.order)
        merged = true
        break
      }
      await o.save(reading, i, kept)
    }
    if (!merged) return { kept, left: all.length - kept.length, reads }
  }
}

/** Two sides never share a name (two sides without guild: "Sem guilda" and "Sem guilda (2)"). */
export function uniqueLabels(labels: string[]): string[] {
  const seen = new Map<string, number>()
  return labels.map((label) => {
    const n = (seen.get(label.toLowerCase()) ?? 0) + 1
    seen.set(label.toLowerCase(), n)
    return n > 1 ? `${label} (${n})` : label
  })
}

/** The side's key in links and file names: its name in [a-z0-9-], unique in the battle. */
export function sideKey(label: string, taken: Set<string>): string {
  const slug = label
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    // "S L I C E D" is SLICED (guild names spelled out letter by letter)
    .replace(/(?<=^|\s)(\p{L}) (?=\p{L}(?:\s|$))/gu, '$1')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 30)
  // a name without latin letters ("天下") still makes a readable key
  const base = /[a-z]/.test(slug) ? slug : ['lado', slug].filter(Boolean).join('-')
  let key = base
  for (let n = 2; taken.has(key); n++) key = `${base}-${n}`
  taken.add(key)
  return key
}

export async function buildBattleReport(
  db: SupabaseClient,
  gd: GameData,
  comps: Map<string, Comp>,
  battleId: string,
): Promise<BattleOutcome> {
  const outcome: BattleOutcome = {
    battleId,
    sessions: 0,
    recordings: 0,
    side: [],
    sides: 0,
    copied: false,
    excluded: 0,
    sidesLeft: 0,
    purgedRejected: 0,
    purgeError: null,
    stale: false,
    error: null,
  }
  // a battle whose analysis holds the worker is parked by the watchdog (claim_battle_rebuild counts its attempts)
  watchJob({ table: 'battles', key: 'id', id: battleId })
  /** The default side's fight, once read: the list's line comes from it (refreshSummary). */
  let mainFight: BattleReport['battles'][number] | null = null
  // Which analysis of each linked session this report read (reports.analyzed_at), read BEFORE the links and
  // the fights and saved on each link (battle_sessions.seen_at) with the report: claim_battle_rebuild takes
  // the battle again when a link's session has an analysis it did not read, or a link was made after the
  // read. One watermark compared across sessions lost a session uploaded first but analyzed last (battle
  // 14e80354, 2026-12-19).
  const seen = new Map<string, string | null>()
  /** changed_at as read: the save clears the battle's change mark only if no session changed it meanwhile. */
  let readChanged: string | null = null
  // claimed (and counted) by claim_battle_rebuild: a battle that crashes the worker is not retried forever
  try {
    const { data: battle, error: battleError } = await db
      .from('battles')
      .select('cluster, start_at, end_at, report_at, changed_at')
      .eq('id', battleId)
      .single()
    // without it, every fight would fall outside the battle's span and an empty report would be saved
    if (battleError || !battle) throw new Error(battleError?.message ?? 'batalha não encontrada')
    readChanged = (battle.changed_at as string | null) ?? null
    // what each linked session's analysis was, before anything of it is read: content read below is that
    // analysis or a newer one (then stamped again, and this battle is rebuilt once more), never older
    const { data: seenLinks, error: seenLinksError } = await db.from('battle_sessions').select('session_id').eq('battle_id', battleId)
    if (seenLinksError) throw new Error(seenLinksError.message)
    const { data: analyzed, error: analyzedError } = await db
      .from('reports')
      .select('session_id, analyzed_at')
      .in('session_id', [...new Set((seenLinks ?? []).map((l) => l.session_id as string))])
    if (analyzedError) throw new Error(analyzedError.message)
    for (const l of seenLinks ?? []) seen.set(l.session_id as string, null)
    for (const r of analyzed ?? []) seen.set(r.session_id as string, (r.analyzed_at as string | null) ?? null)
    const { data: links, error } = await db
      .from('battle_sessions')
      .select(
        'battle_index, sessions!inner(id, comp, comp_config, callers, defense_callers, declared_style, scope_name, opened_at, caller_seen_at, protected, deleted_at, reports(recordings))',
      )
      .eq('battle_id', battleId)
    if (error) throw new Error(error.message)
    // each session's fight, cut down by the database (whole reports of big fights timed out)
    const fights = new Map((await battleFights(db, battleId)).map((f) => [f.sessionId, f.fight]))
    const open: LinkedSession[] = (links ?? []).flatMap((l) => {
      const s = l.sessions as unknown as {
        id: string
        comp: string
        comp_config: unknown
        callers: CallerSetup[] | null
        defense_callers: DefenseCallerSetup[] | null
        declared_style: string | null
        scope_name: string | null
        opened_at: string
        caller_seen_at: string | null
        protected: boolean
        deleted_at: string | null
        reports: { recordings: number } | null
      }
      if (s.deleted_at || s.protected) return []
      return [
        {
          id: s.id,
          index: l.battle_index as number,
          comp: s.comp,
          compConfig: s.comp_config,
          callers: s.callers ?? [],
          defenseCallers: s.defense_callers ?? [],
          declared: declaredMark(s.declared_style, s.scope_name),
          openedAt: s.opened_at,
          callerSeenAt: s.caller_seen_at,
          recordings: s.reports?.recordings ?? 0,
          fight: fights.get(s.id) ?? null,
        },
      ]
    })
    // every session linked to it (protected and deleted too: claim_battle_rebuild looks at them all)
    const linked = (links ?? []).map((l) => l.sessions as unknown as { id: string; deleted_at: string | null })
    const hideReport = async () => {
      outcome.stale = !(await markSaved(db, battleId, readChanged, seen, { report_stored: false, sides: [] }))
    }
    if (!open.length) {
      // only protected/deleted sessions: no public report
      await hideReport()
      return outcome
    }

    // One session's own report already is this fight's (from its own recordings, comp and calls): copied
    // instead of downloading and analyzing everything again. `anyVersion`: the fallback below, when the
    // recordings are gone (purged after 7 days), takes it even from an older analysis.
    const copyOwn = async (session: LinkedSession, anyVersion = false): Promise<boolean> => {
      if (!Number.isInteger(session.index)) return false
      const own = await storedSessionReport(db, session.id)
      const fight = own?.report?.battles[session.index]
      // the session analyzed again after this battle was linked: its fights may be in another order,
      // so the copy takes the fight only when it is this battle's (its map, inside its span)
      if (!own?.report || !fight || (!anyVersion && own.analysis_version !== ANALYSIS_VERSION) || !sameFight(fight, battle)) return false
      await saveReportFile(db, 'battles', battleId, { ...own.report, battles: [fight] })
      outcome.stale = !(await markSaved(db, battleId, readChanged, seen, { report_stored: true, sides: [] }))
      // the list's line from the copied fight, kept with the battle (as a built one keeps its own)
      await refreshSummary(db, battleId, fightLine(fight))
      outcome.sessions = 1
      outcome.recordings = session.recordings
      outcome.copied = true
      outcome.sides = 1
      outcome.side = [...sideOf(session.fight)].map((k) => k.slice(2))
      return true
    }
    // One session recorded it (the usual case).
    if (open.length === 1 && (await copyOwn(open[0] as LinkedSession))) return outcome

    // Every side that recorded gets its own report from ALL the recordings (more eyes, the other sides'
    // calls mark the engages to defend), "ours" being that side. Sides = sessions grouped by the
    // alliances/guilds they fought for. The default side is the one recorded by the most distinct accounts
    // (one person opening several sessions counts once); ties: more sessions, then the one that opened first.
    // who recorded: the accounts of each side (only the columns needed; the read checked, never "nobody")
    const { data: uploaders, error: uploadersError } = await db
      .from('recordings')
      .select('session_id, user_id')
      .in(
        'session_id',
        open.map((x) => x.id),
      )
      .limit(10_000)
    if (uploadersError) throw new Error(uploadersError.message)
    const accountsOf = (items: LinkedSession[]) =>
      new Set((uploaders ?? []).filter((u) => items.some((i) => i.id === u.session_id)).map((u) => u.user_id as string)).size
    const byWeight = (a: Group, b: Group) =>
      accountsOf(b.items) - accountsOf(a.items) ||
      b.items.length - a.items.length ||
      Math.min(...a.items.map((s) => Date.parse(s.openedAt))) - Math.min(...b.items.map((s) => Date.parse(s.openedAt)))
    // the sides, once the sessions in the fight are known (below)
    let groups: Group[] = []

    const margin = 5 * 60_000
    const loaded = await loadSegments(
      db,
      gd,
      open.map((s) => s.id),
      battle
        ? {
            cluster: battle.cluster ?? null,
            from: new Date(Date.parse(battle.start_at) - margin).toISOString(),
            to: new Date(Date.parse(battle.end_at) + margin).toISOString(),
          }
        : undefined,
    )
    outcome.purgedRejected = loaded.purgedRejected
    outcome.purgeError = loaded.purgeError
    if (!loaded.segments.length) {
      // the recordings are gone (purged after 7 days) and the battle is rebuilt anyway: a session linked
      // to it was deleted after its report (claim_battle_rebuild). The old file has that session's data,
      // so it is replaced by the biggest remaining session's own report of the fight, which never had it.
      const biggest = [...open].sort((a, b) => b.recordings - a.recordings)
      for (const s of biggest) if (await copyOwn(s, true)) return outcome
      // no copy fits either: a deletion still wins, the battle keeps no public report
      const deletedSince = linked.some(
        (x) => x.deleted_at && (!battle.report_at || Date.parse(x.deleted_at) > Date.parse(battle.report_at as string)),
      )
      if (deletedSince) {
        await hideReport()
        return outcome
      }
      throw new Error('nenhuma gravação legível')
    }
    // The fight is the instance the most accounts recorded (corroboration.ts): a session none of whose
    // files are in it stays out of the report (its files may be another visit to the map, or no fight at all)
    const main = corroborated(loaded.segments, loaded.sources, battle)
    const segments = main.segments
    const accountOf = segmentAccounts(loaded.segments, loaded.sources)
    const inFight = open.filter((s) => main.sessions.has(s.id))
    outcome.excluded = open.length - inFight.length
    if (!inFight.length) throw new Error('nenhuma gravação legível')
    if (inFight.length === 1 && (await copyOwn(inFight[0] as LinkedSession))) return outcome
    groups = groupBySide(inFight.map((s) => ({ item: s, side: sideOf(s.fight) }))).sort(byWeight)
    const start = Date.parse(battle?.start_at as string)
    const end = Date.parse(battle?.end_at as string)
    const overlap = (b: BattleReport['battles'][number]) => Math.min(end, Date.parse(b.end)) - Math.max(start, Date.parse(b.start))

    // who recorded each session's files: a caller among them declared their own setup (ownCallers)
    const recordersOf = (sessionId: string) =>
      loaded.segments.flatMap((s, i) => (loaded.sources[i]?.session_id === sessionId ? [s.meta.recorder?.name] : []))
    // One side's reading of the fight, from all the recordings.
    const read = (group: Group) => {
      const others = groups.filter((g) => g !== group).flatMap((g) => g.items)
      // The comp of this side's biggest session; its guilds/alliances become "ours" for the whole fight
      // (the other sides' recorders are in the same data and must stay enemies).
      const main = [...group.items].sort((a, b) => b.recordings - a.recordings)[0] as LinkedSession
      const base = compFor(comps, {
        comp: main.comp,
        comp_config: main.compConfig,
        opened_at: main.openedAt,
        caller_seen_at: main.callerSeenAt,
      })
      if (!base) throw new Error('nenhuma comp configurada')
      const keys = [...group.side]
      const comp: Comp = {
        ...base,
        alliances: keys.filter((k) => k.startsWith('a:')).map((k) => k.slice(2)),
        guilds: keys.filter((k) => k.startsWith('g:')).map((k) => k.slice(2)),
      }
      const { report } = analyzeBattles(segments, gd, comp, {
        // a caller's own setup (a session they recorded) wins over another sender's word on them (mergeCallers)
        callers: mergeCallers(group.items.map((s) => ownCallers(s.callers, recordersOf(s.id)))),
        defenseCallers: byName(group.items.map((s) => s.defenseCallers)),
        enemyCallers: mergeCallers(others.map((s) => ownCallers(s.callers, recordersOf(s.id)))),
        // what this side's senders marked: never the other sides' (a sender only speaks for their own side)
        declared: group.items.flatMap((s) => (s.declared ? [s.declared] : [])),
        // each recorder is its character under the account that uploaded it (merge.ts)
        accountOf,
      })
      // Keep the fight of this battle (the recordings may cover other maps or moments too).
      const fight = report.battles
        .filter((b) => (battle?.cluster == null || b.cluster === battle.cluster) && overlap(b) > -120_000)
        .sort((a, b) => overlap(b) - overlap(a))[0]
      return { report, fight, keys }
    }

    // Two "sides" that are one (allied guilds that each recorded, a recorder without a guild): a side's
    // reading of all the recordings takes the other's players as friends (they heal each other, never
    // hurt each other). They become one side and are read again: never a report calling an ally the enemy.
    // Only the MAX_SIDES heaviest sides are read, and merging stops once MAX_SIDES readings are spent
    // (settleSides): each reading is a whole analysis.
    let sides: BattleSide[] = []
    const settled = await settleSides(groups, {
      order: byWeight,
      start: (kept, all) => {
        groups = all
        // names and link keys first: every side's report lists all of them
        const labels = uniqueLabels(kept.map(groupLabel))
        const taken = new Set<string>()
        sides = kept.map((g, i) => ({
          key: sideKey(labels[i] as string, taken),
          label: labels[i] as string,
          accounts: accountsOf(g.items),
          sessions: g.items.map((s) => sessionTag(s.id)),
          players: [],
        }))
      },
      read: (group, all) => {
        const reading = read(group)
        const friends = new Set(reading.fight?.players.filter((p) => p.friendly).map((p) => p.name.toLowerCase()) ?? [])
        return { reading, allies: all.filter((g) => g !== group && sameSide(friendlyOf(g.items), friends)) }
      },
      merge: (group, allies, { fight }) => ({
        items: [group, ...allies].flatMap((g) => g.items),
        side: new Set([group, ...allies].flatMap((g) => [...g.side])),
        // named by this reading (the sessions' own lines may tag the same people differently)
        players: fight?.players.filter((p) => p.friendly) ?? [],
      }),
      save: async ({ report, fight, keys }, i, kept) => {
        const side = sides[i] as BattleSide
        side.players = fight?.players.filter((p) => p.friendly).map((p) => p.name) ?? []
        const consolidated: BattleReport = { ...report, battles: fight ? [fight] : [] }
        if (kept.length > 1)
          consolidated.perspective = {
            key: side.key,
            label: side.label,
            sides: sides.map((s) => ({ key: s.key, label: s.label, accounts: s.accounts })),
          }
        // the default side's report at the battle's own file (what older links and the previews read)
        await saveReportFile(db, 'battles', i === 0 ? battleId : sideFile(battleId, side.key), consolidated)
        if (i === 0) {
          outcome.side = keys.map((k) => k.slice(2))
          outcome.recordings = segments.length
          mainFight = fight ?? null
        }
      },
    })
    outcome.sidesLeft = settled.left
    outcome.sessions = inFight.length
    outcome.sides = sides.length
    outcome.stale = !(await markSaved(db, battleId, readChanged, seen, { report_stored: true, sides: sides.length > 1 ? sides : [] }))
    // the list's line from the battle's own report (the sessions together), as its page shows it
    if (mainFight) await refreshSummary(db, battleId, fightLine(mainFight))
  } catch (error) {
    outcome.error = (error as Error).message
    const transient = isTransient(outcome.error)
    // a broken battle is not retried until one of its sessions changes (its links keep what it read); if
    // the links cannot be marked, its attempts stay counted (claim_battle_rebuild stops at 3)
    if (!transient)
      await markSaved(db, battleId, readChanged, seen, { report_error: outcome.error }).catch((e) =>
        console.warn(`batalha ${battleId}: ${(e as Error).message}`),
      )
  } finally {
    await db.from('battles').update({ claimed_until: null }).eq('id', battleId)
  }
  return outcome
}

/** A session's fight is this battle's: same map (or one unknown) and overlapping its span, 2 min of margin. */
export function sameFight(
  fight: BattleReport['battles'][number],
  battle: { cluster: string | null; start_at: string; end_at: string },
): boolean {
  if (fight.cluster != null && battle.cluster != null && fight.cluster !== battle.cluster) return false
  const { start, end } = fightRange(fight)
  const margin = 120_000
  return Date.parse(start) <= Date.parse(battle.end_at) + margin && Date.parse(end) >= Date.parse(battle.start_at) - margin
}

/** A side's report beside the battle's (reports/battles/<id>.side-<key>.json.gz). */
export const sideFile = (battleId: string, key: string) => `${battleId}.side-${key}`

/**
 * The battle row once its reports are written (a failed write throws: retried, never taken as done). Each
 * link first keeps the analysis it was read at; then the row is saved, always: what was built is newer than
 * what was there. report_at is the save's time and is never null again, so the site's caches (keyed on it)
 * see every rebuild and nothing else. The change mark (mark_battles_changed) is cleared only if no session
 * changed the battle while it was built: one that did gets it built again once its sessions are quiet.
 */
async function markSaved(
  db: SupabaseClient,
  battleId: string,
  readChanged: string | null,
  seen: Map<string, string | null>,
  fields: { report_stored?: boolean; sides?: BattleSide[]; report_error?: string },
): Promise<boolean> {
  await markSeen(db, battleId, seen)
  // the reports are in storage, gzipped; the row keeps what the site and the queues check
  const { error } = await db
    .from('battles')
    .update({
      report: null,
      report_error: null,
      ...fields,
      report_version: ANALYSIS_VERSION,
      report_at: new Date().toISOString(),
      attempts: 0,
    })
    .eq('id', battleId)
  if (error) throw new Error(error.message)
  const clear = db.from('battles').update({ dirty_since: null }).eq('id', battleId)
  const { data, error: clearError } = await (readChanged == null
    ? clear.is('changed_at', null)
    : clear.eq('changed_at', readChanged)
  ).select('id')
  if (clearError) throw new Error(clearError.message)
  // false: a session changed the battle meanwhile (outcome.stale, in ops_runs): built again once they are quiet
  return !!data?.length
}

/** Saves on each link the analysis of its session this report read (a link made after the read stays unread). */
async function markSeen(db: SupabaseClient, battleId: string, seen: Map<string, string | null>): Promise<void> {
  for (const [sessionId, at] of seen) {
    const { error } = await db.from('battle_sessions').update({ seen_at: at }).eq('battle_id', battleId).eq('session_id', sessionId)
    if (error) throw new Error(error.message)
  }
}

/**
 * Rebuilds the consolidated report of every battle that changed (new session report, deletion, new
 * analysis), one claimed at a time (claim_battle_rebuild): several workers can run side by side.
 */
/** `only`: these battles alone (tests share the local database with real battles). */
export async function rebuildBattles(
  db: SupabaseClient,
  gd: GameData,
  comps: Map<string, Comp>,
  only?: string[],
): Promise<BattleOutcome[]> {
  const out: BattleOutcome[] = []
  for (;;) {
    const done = await heavy(async () => {
      // a battle already built waits for its sessions to be quiet (BATTLE_QUIET_MS) and for its least time
      // between builds (REBUILD_GAPS_MS); `only` (tests) at once
      const { data: id, error } = await db.rpc('claim_battle_rebuild', {
        p_version: ANALYSIS_VERSION,
        p_only: only ?? null,
        p_quiet: interval(only ? 0 : BATTLE_QUIET_MS),
        p_max_wait: interval(only ? 0 : BATTLE_MAX_WAIT_MS),
        p_gaps: only ? [] : REBUILD_GAPS_MS.map(interval),
      })
      if (error) throw new Error(error.message)
      if (!id) return null
      return await tracked(
        db,
        'battle_rebuild',
        id as string,
        () => buildBattleReport(db, gd, comps, id as string),
        (b) => ({
          ok: !b.error,
          detail: {
            error: b.error ?? undefined,
            sessions: b.sessions,
            recordings: b.recordings,
            sides: b.sides,
            copied: b.copied,
            excluded: b.excluded,
            sides_left: b.sidesLeft || undefined,
            purged_rejected: b.purgedRejected || undefined,
            purge_error: b.purgeError ?? undefined,
            stale: b.stale || undefined,
          },
        }),
      )
    })
    if (!done) return out
    out.push(done)
  }
}
