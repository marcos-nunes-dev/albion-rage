// One battle -> one report. Every open session that recorded the fight is analyzed TOGETHER: all
// recordings (more eyes = more coverage), all callers' calls (several callers of the same side all help
// to find the drops), one comp. When the other side also recorded, its recordings still add coverage,
// and its callers' drop calls mark the engages we had to defend. The report is written from the point
// of view of the side with the most sessions. Protected sessions stay out (their data is behind a
// password); deleted ones too.

import type { RecordingSegment } from '@ang/albion'
import { ANALYSIS_VERSION, analyzeBattles, type BattleReport, type CallerSetup, type Comp, type DefenseCallerSetup } from '@ang/analysis'
import type { GameData } from '@ang/game-data'
import type { SupabaseClient } from '@supabase/supabase-js'
import { loadSegments, sessionComp } from './analyze'
import { battleFights, type FightLine } from './battles'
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

export async function buildBattleReport(
  db: SupabaseClient,
  gd: GameData,
  comps: Map<string, Comp>,
  battleId: string,
): Promise<BattleOutcome> {
  const outcome: BattleOutcome = { battleId, sessions: 0, recordings: 0, side: [], copied: false, error: null }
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
        .update({ report: null, report_error: null, report_version: ANALYSIS_VERSION, report_at: new Date().toISOString(), attempts: 0 })
        .eq('id', battleId)
      return outcome
    }

    // One session recorded it (the usual case): its report already is this fight's, from the same
    // recordings, comp and calls. Copied instead of downloading and analyzing everything again.
    const only = open.length === 1 ? (open[0] as LinkedSession) : null
    if (only && Number.isInteger(only.index)) {
      const { data: own, error: ownError } = await db
        .from('reports')
        .select(
          `analysis_version, format:report->format, version:report->version, gameDataVersion:report->gameDataVersion, comp:report->comp, spellNames:report->spellNames, fight:report->battles->${only.index}`,
        )
        .eq('session_id', only.id)
        .maybeSingle()
      if (ownError) throw new Error(ownError.message)
      const o = own as unknown as
        | (Omit<BattleReport, 'battles'> & { analysis_version: string; fight: BattleReport['battles'][number] | null })
        | null
      if (o?.fight && o.analysis_version === ANALYSIS_VERSION) {
        const { analysis_version: _version, fight, ...head } = o
        await saveReport(db, battleId, { ...head, battles: [fight] })
        outcome.sessions = 1
        outcome.recordings = only.recordings
        outcome.copied = true
        outcome.side = [...sideOf(only.fight)].map((k) => k.slice(2))
        return outcome
      }
    }

    // Our side = the group recorded by the most distinct accounts (one person opening several sessions,
    // even with made-up recordings, counts once); ties: more sessions, then the one that opened first.
    const { data: uploaders } = await db
      .from('recordings')
      .select('session_id, user_id')
      .in(
        'session_id',
        open.map((x) => x.id),
      )
    const accountsOf = (items: LinkedSession[]) =>
      new Set((uploaders ?? []).filter((u) => items.some((i) => i.id === u.session_id)).map((u) => u.user_id as string)).size
    const groups = groupBySide(open.map((s) => ({ item: s, side: sideOf(s.fight) }))).sort(
      (a, b) =>
        accountsOf(b.items) - accountsOf(a.items) ||
        b.items.length - a.items.length ||
        Math.min(...a.items.map((s) => Date.parse(s.openedAt))) - Math.min(...b.items.map((s) => Date.parse(s.openedAt))),
    )
    const ours = groups[0] as { items: LinkedSession[]; side: Set<string> }
    const others = groups.slice(1).flatMap((g) => g.items)

    // The comp of our side's biggest session; its guilds/alliances become our side for the whole fight
    // (the other side's recorders are in the same data now and must stay enemies).
    const main = [...ours.items].sort((a, b) => b.recordings - a.recordings)[0] as LinkedSession
    const base = compFor(comps, main.comp, sessionComp(main.compConfig))
    if (!base) throw new Error('nenhuma comp configurada')
    const keys = [...ours.side]
    const comp: Comp = {
      ...base,
      alliances: keys.filter((k) => k.startsWith('a:')).map((k) => k.slice(2)),
      guilds: keys.filter((k) => k.startsWith('g:')).map((k) => k.slice(2)),
    }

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
    const { report } = analyzeBattles(segments, gd, comp, {
      callers: byName(ours.items.map((s) => s.callers)),
      defenseCallers: byName(ours.items.map((s) => s.defenseCallers)),
      enemyCallers: byName(others.map((s) => s.callers)),
    })

    // Keep the fight of this battle (the recordings may cover other maps or moments too).
    const start = Date.parse(battle?.start_at as string)
    const end = Date.parse(battle?.end_at as string)
    const overlap = (b: BattleReport['battles'][number]) => Math.min(end, Date.parse(b.end)) - Math.max(start, Date.parse(b.start))
    const fight = report.battles
      .filter((b) => (battle?.cluster == null || b.cluster === battle.cluster) && overlap(b) > -120_000)
      .sort((a, b) => overlap(b) - overlap(a))[0]
    const consolidated: BattleReport = { ...report, battles: fight ? [fight] : [] }

    outcome.sessions = open.length
    outcome.recordings = segments.length
    outcome.side = keys.map((k) => k.slice(2))
    await saveReport(db, battleId, consolidated)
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

/** The battle's report, written (a failed write throws: the rebuild is retried, never taken as done). */
async function saveReport(db: SupabaseClient, battleId: string, report: BattleReport): Promise<void> {
  const { error } = await db
    .from('battles')
    .update({ report, report_error: null, report_version: ANALYSIS_VERSION, report_at: new Date().toISOString(), attempts: 0 })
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
          detail: { error: b.error ?? undefined, sessions: b.sessions, recordings: b.recordings, copied: b.copied },
        }),
      ),
    )
  }
}
