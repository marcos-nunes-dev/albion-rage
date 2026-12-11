// Several battles read as one report, on the server: the battles an address names, whose reading of each
// (multi.ts), and their reports combined (@ang/analysis combine.ts). Nothing is stored: built when asked,
// kept in memory for a while (the page, then its tabs, ask for the same report).

import 'server-only'
import { type BattleReport, FightCombiner } from '@ang/analysis'
import { type BattleRow, battle, resolveBattleId } from './battles'
import { type BattleReadings, chooseReadings, knownPrefer, multiRefs } from './multi'
import { rateLimited } from './rate-limit'
import { pickSide } from './sides'
import { battleReport } from './stored-reports'

/**
 * The battles an address names that exist and are in the public list (a battle only reachable by its link
 * is not added up with others), oldest first, and whether each has a report to read.
 */
export function multiBattles(raw: string | string[] | undefined): Promise<{ row: BattleRow; ready: boolean }[]> {
  const refs = multiRefs(raw)
  const key = refs.join(',')
  const now = Date.now()
  const kept = battlesKept.get(key)
  if (kept && now - kept.at < BATTLES_MS) return kept.battles
  const battles = readBattles(refs)
  battlesKept.set(key, { at: now, battles })
  for (const [k, v] of battlesKept) if (battlesKept.size > BATTLES_MAX || now - v.at >= BATTLES_MS) battlesKept.delete(k)
  // a failed read is not kept
  battles.catch(() => {
    if (battlesKept.get(key)?.battles === battles) battlesKept.delete(key)
  })
  return battles
}

async function readBattles(refs: string[]): Promise<{ row: BattleRow; ready: boolean }[]> {
  const ids = [...new Set((await Promise.all(refs.map(resolveBattleId))).filter((id): id is string => !!id))]
  const found = (await Promise.all(ids.map(battle))).filter((b) => b != null).filter((b) => b.listed)
  return found.map((b) => ({ row: b.battle, ready: b.report.ready })).sort((a, b) => Date.parse(a.row.startAt) - Date.parse(b.row.startAt))
}

/**
 * The battles of an address, kept a short while: the page and then each tab, card body and player's page it
 * fetches name the same battles, and reading them is two queries each (up to 40 for 20 battles) on every
 * request. A battle's new version (a new reading) shows within BATTLES_MS. Shared by every route (globalThis).
 */
const BATTLES_MS = 30_000
const BATTLES_MAX = 50
const sharedBattles = globalThis as typeof globalThis & {
  __angMultiBattles?: Map<string, { at: number; battles: Promise<{ row: BattleRow; ready: boolean }[]> }>
}
sharedBattles.__angMultiBattles ??= new Map()
const battlesKept = sharedBattles.__angMultiBattles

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

/**
 * The side an address asks for, as these battles know it (a side's key or one of their guilds, as a key);
 * null for anything else.
 */
export const multiSide = (battles: { row: BattleRow }[], prefer: string | null) =>
  knownPrefer(
    prefer,
    battles.map((b) => ({ sides: b.row.sides, guilds: b.row.summary.guilds })),
  )

/** What a set of battles' report depends on: the battles, their reports' versions and the side asked (multiSide). */
export const multiKey = (battles: { row: BattleRow }[], prefer?: string | null) =>
  battles.map((b) => `${b.row.id}@${b.row.version ?? ''}`).join(',') + (prefer ? `|${prefer}` : '')

/**
 * A new report could not be built now: another one is being built, or too many were built in the last
 * minute. The routes answer 429 with Retry-After.
 */
export class MultiBusy extends Error {
  constructor(readonly retryAfter: number) {
    super('Muitos relatórios de várias lutas sendo montados agora')
  }
}

/** At most this many new reports in a minute, for the whole server (each is up to 20 fights read and combined). */
const BUILDS_PER_MINUTE = 6

/**
 * Shared by every route (Next bundles them apart, each with its own copy of this module): the reports
 * kept and being built, and the builds of the last minute.
 */
const shared = globalThis as typeof globalThis & { __angMulti?: MultiState }
shared.__angMulti ??= { recent: new Map(), building: null, started: [] }
const state = shared.__angMulti
interface MultiState {
  recent: Map<string, Promise<MultiReport | null>>
  /** The key of the build running (one at a time: each holds several parsed reports). */
  building: string | null
  /** When the builds of the last minute started. */
  started: number[]
}
const RECENT_MAX = 2

/**
 * The battles' report: each battle read from the same side (the one `prefer`, a multiSide, names when a
 * reading has it), combined in time order. Kept by `multiKey` (the last few: one is tens of MB), a build in
 * progress shared. A new one while another is built, past BUILDS_PER_MINUTE for the server or past the
 * visitor's own budget (`visitor`: their address, rate-limit.ts) throws MultiBusy: one visitor alone can't
 * spend the server's budget.
 */
export function multiReport(
  battles: { row: BattleRow; ready: boolean }[],
  prefer: string | null,
  visitor: string,
): Promise<MultiReport | null> {
  const key = multiKey(battles, prefer)
  const kept = state.recent.get(key)
  if (kept) {
    state.recent.delete(key)
    state.recent.set(key, kept)
    return kept
  }
  const now = Date.now()
  state.started = state.started.filter((at) => now - at < 60_000)
  if (state.building) return Promise.reject(new MultiBusy(10))
  if (state.started.length >= BUILDS_PER_MINUTE) {
    const oldest = state.started[0] ?? now
    return Promise.reject(new MultiBusy(Math.max(1, Math.ceil((oldest + 60_000 - now) / 1000))))
  }
  const wait = rateLimited(visitor, 'build')
  if (wait) return Promise.reject(new MultiBusy(wait))
  state.started.push(now)
  state.building = key
  const job = build(battles, prefer).finally(() => {
    if (state.building === key) state.building = null
  })
  state.recent.set(key, job)
  for (const k of state.recent.keys()) if (state.recent.size > RECENT_MAX) state.recent.delete(k)
  // a failed build is not kept
  const drop = () => {
    if (state.recent.get(key) === job) state.recent.delete(key)
  }
  job.then((r) => r ?? drop(), drop)
  return job
}

async function build(battles: { row: BattleRow; ready: boolean }[], prefer?: string | null): Promise<MultiReport | null> {
  const ready = battles.filter((b) => b.ready)
  // whose reading: each battle's players and guilds from its default report, each side's players from the
  // list. Only that is kept from each report (20 whole reports held at once were hundreds of MB): the reports
  // are read again below, oldest first (the combiner's order). This pass goes newest first so the reports
  // it leaves in battleReport's short cache (its last RECENT_MAX) are the oldest, the ones read next: in
  // the same order both times, every read of the second pass missed (each evicting the next one it needed).
  const readings: BattleReadings[] = []
  for (const { row } of [...ready].reverse()) {
    const read = await battleReport(row.id)
    const fight = read?.report.battles[0]
    if (!read || !fight) continue
    const guilds = Object.fromEntries(fight.players.map((p) => [p.name, p.guild]))
    const sides = row.sides ?? []
    readings.push({
      id: row.id,
      guilds,
      readings:
        sides.length > 1
          ? sides.map((s, i) => ({ side: i === 0 ? null : s.key, key: s.key, friends: s.players ?? [] }))
          : [{ side: null, friends: fight.players.filter((p) => p.friendly).map((p) => p.name) }],
    })
  }
  // back in time order: whose reading is chosen as before
  readings.reverse()
  const choice = chooseReadings(readings, prefer)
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
