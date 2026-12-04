// One battle -> one report. Every open session that recorded the fight is analyzed TOGETHER: all
// recordings (more eyes = more coverage), all callers' calls (several callers of the same side all help
// to find the drops), one comp. When the other side also recorded, its recordings still add coverage,
// and its callers' drop calls mark the engages we had to defend. Every side that recorded gets a report
// from its own point of view (battles.sides); the default one is the side with the most people
// recording. A side nobody recorded gets none (only what others saw of it). Protected sessions stay out
// (their data is behind a password); deleted ones too.

import type { RecordingSegment } from '@ang/albion'
import { ANALYSIS_VERSION, analyzeBattles, type BattleReport, type CallerSetup, type Comp, type DefenseCallerSetup } from '@ang/analysis'
import type { GameData } from '@ang/game-data'
import { saveReportFile } from '@ang/server/reports'
import type { SupabaseClient } from '@supabase/supabase-js'
import { loadSegments, sessionComp, storedSessionReport } from './analyze'
import { battleFights, type FightLine, fightLine, refreshSummary } from './battles'
import { compFor } from './comps'
import { tracked } from './ops'

interface LinkedSession {
  id: string
  index: number
  comp: string
  compConfig: unknown
  callers: CallerSetup[]
  defenseCallers: DefenseCallerSetup[]
  openedAt: string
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

/**
 * The same player's recording of the same moment can come through two sessions (joined both): keep one
 * copy per recorder and stretch of time (the longest), or every hit they saw would count twice.
 */
export function onePerRecorder(segments: RecordingSegment[]): RecordingSegment[] {
  const kept: RecordingSegment[] = []
  for (const s of [...segments].sort((a, b) => b.events.length - a.events.length)) {
    const name = s.meta.recorder?.name ?? null
    const overlaps = kept.some(
      (k) =>
        name != null &&
        k.meta.recorder?.name === name &&
        k.meta.cluster === s.meta.cluster &&
        k.meta.start <= s.meta.end &&
        s.meta.start <= k.meta.end,
    )
    if (!overlaps) kept.push(s)
  }
  return kept
}

const byName = <T extends { name: string }>(lists: T[][]) => [...new Map(lists.flat().map((x) => [x.name, x])).values()]

/** A side that recorded the battle, as battles.sides lists it (default first). */
export interface BattleSide {
  /** In links: ?lado=<key>. */
  key: string
  label: string
  /** Distinct accounts that recorded on this side. */
  accounts: number
  sessions: string[]
  /** Its players in its own report (a player's link opens on their side). */
  players: string[]
}

type Tagged = { name: string; guild: string; alliance: string }
/** Sessions of one side; `players`: its players as a reading of all the recordings had them (a merged side). */
type Group = { items: LinkedSession[]; side: Set<string>; players?: Tagged[] }

/** Another side's players are mostly friends in this side's reading: they are the same side. */
export function sameSide(players: { name: string }[], friends: Set<string>): boolean {
  if (!players.length) return false
  return players.filter((p) => friends.has(p.name.toLowerCase())).length * 2 >= players.length
}

/** The friendly players of a side's sessions, once each. */
function friendlyOf(items: LinkedSession[]): Tagged[] {
  return [...new Map(items.flatMap((s) => s.fight?.players.filter((p) => p.friendly) ?? []).map((p) => [p.name, p])).values()]
}

/**
 * A side's name: the alliance (else guild) most of its players are in, and the second one when it is a
 * real part of the side too ("CURE + TIMBA"). "Sem guilda" when nobody has one.
 */
export function sideLabel(players: Tagged[]): string {
  const counts = new Map<string, number>()
  for (const p of players) {
    const tag = p.alliance || p.guild
    if (tag) counts.set(tag, (counts.get(tag) ?? 0) + 1)
  }
  const [first, second] = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  if (!first) return 'Sem guilda'
  return second && second[1] * 3 >= first[1] ? `${first[0]} + ${second[0]}` : first[0]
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
  const outcome: BattleOutcome = { battleId, sessions: 0, recordings: 0, side: [], sides: 0, copied: false, error: null }
  /** The default side's fight, once read: the list's line comes from it (refreshSummary). */
  let mainFight: BattleReport['battles'][number] | null = null
  // claimed (and counted) by claim_battle_rebuild: a battle that crashes the worker is not retried forever
  try {
    const { data: battle } = await db.from('battles').select('cluster, start_at, end_at').eq('id', battleId).single()
    const { data: links, error } = await db
      .from('battle_sessions')
      .select(
        'battle_index, sessions!inner(id, comp, comp_config, callers, defense_callers, opened_at, protected, deleted_at, reports(recordings))',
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
        opened_at: string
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
          openedAt: s.opened_at,
          recordings: s.reports?.recordings ?? 0,
          fight: fights.get(s.id) ?? null,
        },
      ]
    })
    if (!open.length) {
      // only protected/deleted sessions: no public report
      await db
        .from('battles')
        .update({
          report: null,
          report_stored: false,
          sides: [],
          report_error: null,
          report_version: ANALYSIS_VERSION,
          report_at: new Date().toISOString(),
          attempts: 0,
        })
        .eq('id', battleId)
      return outcome
    }

    // One session recorded it (the usual case): its report already is this fight's, from the same
    // recordings, comp and calls. Copied instead of downloading and analyzing everything again.
    const only = open.length === 1 ? (open[0] as LinkedSession) : null
    if (only && Number.isInteger(only.index)) {
      const own = await storedSessionReport(db, only.id)
      const fight = own?.report?.battles[only.index]
      if (own?.report && fight && own.analysis_version === ANALYSIS_VERSION) {
        await saveReportFile(db, 'battles', battleId, { ...own.report, battles: [fight] })
        await markSaved(db, battleId, [])
        outcome.sessions = 1
        outcome.recordings = only.recordings
        outcome.copied = true
        outcome.sides = 1
        outcome.side = [...sideOf(only.fight)].map((k) => k.slice(2))
        return outcome
      }
    }

    // Every side that recorded gets its own report from ALL the recordings (more eyes, the other sides'
    // calls mark the engages to defend), "ours" being that side. Sides = sessions grouped by the
    // alliances/guilds they fought for. The default side is the one recorded by the most distinct accounts
    // (one person opening several sessions counts once); ties: more sessions, then the one that opened first.
    const { data: uploaders } = await db
      .from('recordings')
      .select('session_id, user_id')
      .in(
        'session_id',
        open.map((x) => x.id),
      )
    const accountsOf = (items: LinkedSession[]) =>
      new Set((uploaders ?? []).filter((u) => items.some((i) => i.id === u.session_id)).map((u) => u.user_id as string)).size
    const byWeight = (a: Group, b: Group) =>
      accountsOf(b.items) - accountsOf(a.items) ||
      b.items.length - a.items.length ||
      Math.min(...a.items.map((s) => Date.parse(s.openedAt))) - Math.min(...b.items.map((s) => Date.parse(s.openedAt)))
    let groups: Group[] = groupBySide(open.map((s) => ({ item: s, side: sideOf(s.fight) }))).sort(byWeight)

    const margin = 5 * 60_000
    const { segments } = await loadSegments(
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
    if (!segments.length) throw new Error('nenhuma gravação legível')
    const start = Date.parse(battle?.start_at as string)
    const end = Date.parse(battle?.end_at as string)
    const overlap = (b: BattleReport['battles'][number]) => Math.min(end, Date.parse(b.end)) - Math.max(start, Date.parse(b.start))

    // One side's reading of the fight, from all the recordings.
    const read = (group: Group) => {
      const others = groups.filter((g) => g !== group).flatMap((g) => g.items)
      // The comp of this side's biggest session; its guilds/alliances become "ours" for the whole fight
      // (the other sides' recorders are in the same data and must stay enemies).
      const main = [...group.items].sort((a, b) => b.recordings - a.recordings)[0] as LinkedSession
      const base = compFor(comps, main.comp, sessionComp(main.compConfig))
      if (!base) throw new Error('nenhuma comp configurada')
      const keys = [...group.side]
      const comp: Comp = {
        ...base,
        alliances: keys.filter((k) => k.startsWith('a:')).map((k) => k.slice(2)),
        guilds: keys.filter((k) => k.startsWith('g:')).map((k) => k.slice(2)),
      }
      const { report } = analyzeBattles(segments, gd, comp, {
        callers: byName(group.items.map((s) => s.callers)),
        defenseCallers: byName(group.items.map((s) => s.defenseCallers)),
        enemyCallers: byName(others.map((s) => s.callers)),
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
    // Each merge leaves one side fewer: it ends.
    let sides: BattleSide[] = []
    for (let settled = false; !settled; ) {
      settled = true
      // names and link keys first: every side's report lists all of them
      const labels = uniqueLabels(groups.map((g) => sideLabel(g.players ?? friendlyOf(g.items))))
      const taken = new Set<string>()
      sides = groups.map((g, i) => ({
        key: sideKey(labels[i] as string, taken),
        label: labels[i] as string,
        accounts: accountsOf(g.items),
        sessions: g.items.map((s) => s.id),
        players: [],
      }))
      const multi = groups.length > 1
      for (const [i, group] of groups.entries()) {
        const side = sides[i] as BattleSide
        const { report, fight, keys } = read(group)
        const friends = new Set(fight?.players.filter((p) => p.friendly).map((p) => p.name.toLowerCase()) ?? [])
        const allies = groups.filter((g) => g !== group && sameSide(friendlyOf(g.items), friends))
        if (allies.length) {
          const merged: Group = {
            items: [group, ...allies].flatMap((g) => g.items),
            side: new Set([group, ...allies].flatMap((g) => [...g.side])),
            // named by this reading (the sessions' own lines may tag the same people differently)
            players: fight?.players.filter((p) => p.friendly) ?? [],
          }
          groups = [merged, ...groups.filter((g) => g !== group && !allies.includes(g))].sort(byWeight)
          settled = false
          break
        }
        side.players = fight?.players.filter((p) => p.friendly).map((p) => p.name) ?? []
        const consolidated: BattleReport = { ...report, battles: fight ? [fight] : [] }
        if (multi)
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
      }
    }
    outcome.sessions = open.length
    outcome.sides = sides.length
    await markSaved(db, battleId, sides.length > 1 ? sides : [])
    // the list's line from the battle's own report (the sessions together), as its page shows it
    if (mainFight) await refreshSummary(db, battleId, fightLine(mainFight))
  } catch (error) {
    outcome.error = (error as Error).message
    const transient = /^download |fetch failed|network|timeout|ECONN/i.test(outcome.error)
    if (!transient)
      await db
        .from('battles')
        .update({ report_error: outcome.error, report_version: ANALYSIS_VERSION, report_at: new Date().toISOString(), attempts: 0 })
        .eq('id', battleId)
  } finally {
    await db.from('battles').update({ claimed_until: null }).eq('id', battleId)
  }
  return outcome
}

/** A side's report beside the battle's (reports/battles/<id>.side-<key>.json.gz). */
export const sideFile = (battleId: string, key: string) => `${battleId}.side-${key}`

/** The battle row once its reports are written (a failed write throws: retried, never taken as done). */
async function markSaved(db: SupabaseClient, battleId: string, sides: BattleSide[]): Promise<void> {
  // the reports are in storage, gzipped; the row keeps what the site and the queues check
  const { error } = await db
    .from('battles')
    .update({
      report: null,
      report_stored: true,
      sides,
      report_error: null,
      report_version: ANALYSIS_VERSION,
      report_at: new Date().toISOString(),
      attempts: 0,
    })
    .eq('id', battleId)
  if (error) throw new Error(error.message)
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
    const { data: id, error } = await db.rpc('claim_battle_rebuild', { p_version: ANALYSIS_VERSION, p_only: only ?? null })
    if (error) throw new Error(error.message)
    if (!id) return out
    out.push(
      await tracked(
        db,
        'battle_rebuild',
        id as string,
        () => buildBattleReport(db, gd, comps, id as string),
        (b) => ({
          ok: !b.error,
          detail: { error: b.error ?? undefined, sessions: b.sessions, recordings: b.recordings, sides: b.sides, copied: b.copied },
        }),
      ),
    )
  }
}
