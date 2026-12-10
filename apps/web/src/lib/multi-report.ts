// Several battles read as one report, on the server: the battles an address names, whose reading of each
// (multi.ts), and their reports combined (@ang/analysis combine.ts). Nothing is stored: built when asked,
// kept in memory for a while (the page, then its tabs, ask for the same report).

import 'server-only'
import { type BattleReport, FightCombiner } from '@ang/analysis'
import { type BattleRow, battle, resolveBattleId } from './battles'
import { type BattleReadings, chooseReadings, multiRefs } from './multi'
import { pickSide } from './sides'
import { battleReport } from './stored-reports'

/** The battles an address names that exist, oldest first, and whether each has a report to read. */
export async function multiBattles(raw: string | string[] | undefined): Promise<{ row: BattleRow; ready: boolean }[]> {
  const ids = [...new Set((await Promise.all(multiRefs(raw).map(resolveBattleId))).filter((id): id is string => !!id))]
  const found = (await Promise.all(ids.map(battle))).filter((b) => b != null)
  return found.map((b) => ({ row: b.battle, ready: b.report.ready })).sort((a, b) => Date.parse(a.row.startAt) - Date.parse(b.row.startAt))
}

export interface MultiReport {
  report: BattleReport
  /** The guild whose side the battles are read from. */
  guild: string | null
  /** Battles in it, and those left out: no report yet, or recorded only by the other side. */
  used: string[]
  pending: string[]
  otherSide: string[]
  /** The side each battle in it is read from (its key; null: the battle's default reading). */
  sides: Record<string, string | null>
}

/** What a set of battles' report depends on: the battles and their reports' versions. */
export const multiKey = (battles: { row: BattleRow }[]) => battles.map((b) => `${b.row.id}@${b.row.version ?? ''}`).join(',')

/**
 * The battles' report: each battle read from the same side, combined in time order. Kept by `multiKey` (the
 * last few: one is tens of MB), reads in progress shared.
 */
export function multiReport(battles: { row: BattleRow; ready: boolean }[]): Promise<MultiReport | null> {
  const key = multiKey(battles)
  const kept = recent.get(key)
  if (kept) {
    recent.delete(key)
    recent.set(key, kept)
    return kept
  }
  const job = build(battles)
  recent.set(key, job)
  for (const k of recent.keys()) if (recent.size > RECENT_MAX) recent.delete(k)
  // a failed build is not kept
  job.then((r) => r ?? recent.delete(key)).catch(() => recent.delete(key))
  return job
}
const RECENT_MAX = 2
const recent = new Map<string, Promise<MultiReport | null>>()

async function build(battles: { row: BattleRow; ready: boolean }[]): Promise<MultiReport | null> {
  const ready = battles.filter((b) => b.ready)
  // whose reading: each battle's players and guilds from its default report, each side's players from the list
  const readings: BattleReadings[] = []
  for (const { row } of ready) {
    const report = (await battleReport(row.id))?.report
    const fight = report?.battles[0]
    if (!fight) continue
    const guilds = Object.fromEntries(fight.players.map((p) => [p.name, p.guild]))
    const sides = row.sides ?? []
    readings.push({
      id: row.id,
      guilds,
      readings:
        sides.length > 1
          ? sides.map((s, i) => ({ side: i === 0 ? null : s.key, friends: s.players ?? [] }))
          : [{ side: null, friends: fight.players.filter((p) => p.friendly).map((p) => p.name) }],
    })
  }
  const choice = chooseReadings(readings)
  const combiner = new FightCombiner()
  const used: string[] = []
  const sides: Record<string, string | null> = {}
  for (const { row } of ready) {
    if (!choice.sides.has(row.id)) continue
    const side = pickSide(row.sides ?? [], choice.sides.get(row.id) ?? null)
    const report = (await battleReport(row.id, side?.key))?.report
    if (report && combiner.add(row.id, report)) {
      used.push(row.id)
      sides[row.id] = side?.key ?? null
    }
  }
  const report = combiner.finish()
  if (!report) return null
  return {
    report,
    guild: choice.guild,
    used,
    pending: battles.filter((b) => !b.ready).map((b) => b.row.id),
    otherSide: ready.map((b) => b.row.id).filter((id) => !used.includes(id)),
    sides,
  }
}
