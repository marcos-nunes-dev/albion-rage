// The public line of a battle (what the site lists), written by the server's analyzer from the reports
// of every session that recorded the fight. One definition for the writer (worker) and the reader (site).

import type { BattleSummary } from './report'
import { scoreOf } from './totals'

/**
 * A fight is listed only when both sides really fought: at least this many players on EACH side dealt
 * or took player damage (a gank of 1-2 victims, mist duos, PvE and gathering never qualify; a 5x5 does).
 */
export const MIN_FIGHTERS_PER_SIDE = 4
/** Deaths (either side) the recording saw: a fight with no one dying is a skirmish. */
export const MIN_DEATHS = 2
/**
 * Kills (deaths of both sides) for the site's list: a 2-death brush is a fight the app can still send and
 * read, but not a battle anyone browses for. Its page stays reachable by its link.
 */
export const MIN_LISTED_KILLS = 5

/**
 * A recorder's death this close to the recording's end ended it: what came after is not in the report. A
 * dead recorder keeps recording as a ghost until it releases (a death is never revived), seeing a tenth of
 * what it saw alive (2026-12-21 audit: the only recorder died 30.6 s before the end, 39 kills × 90 on the
 * killboard, and the 30 s this was then said nothing); 2 minutes covers the wait before releasing.
 */
const RECORDER_DEATH_END_MS = 120_000

/**
 * When the recording ended because whoever recorded it died: every recorder died in its last RECORDER_DEATH_END_MS
 * (wall clock of the last such death), else null (2026-12-16 audit: 4 kills recorded and 15 on the killboard, the only
 * recorder dead 3 s before the end; "a bigger fight began as the recording stopped" was the same fight going on).
 */
export function recorderDiedAtEnd(b: Pick<BattleSummary, 'recorders' | 'falls' | 'startT' | 'endT'>): string | null {
  const end = b.endT - b.startT
  let last: { offsetMs: number; at: string } | null = null
  // (a report without its recorders, an old one: nothing said)
  for (const r of b.recorders ?? []) {
    const died = (b.falls ?? []).filter((f) => f.type === 'death' && f.victim === r.name && end - f.offsetMs <= RECORDER_DEATH_END_MS)
    const at = died[died.length - 1]
    if (!at) return null
    if (!last || at.offsetMs > last.offsetMs) last = at
  }
  return last?.at ?? null
}

/** Deaths after the last fighting the recording saw, this long after it, that tell it went on without the recording. */
const LEFT_AFTER_MS = 30_000
const LEFT_MIN_DEATHS = 3

/**
 * When the recording left the fight while it went on: the end of the last stretch the two sides were seen
 * fighting (`fight`), with LEFT_MIN_DEATHS or more deaths of the fight coming LEFT_AFTER_MS or more after it (seen
 * only in the kill feed: the recorder rode away, 2026-12-22 audit, 183767e0: mounted at 6:38, 300+ m away, 18 deaths
 * by the feed after). Null when it never left, or when its recorders died at the end (recorderDiedAtEnd says that).
 */
export function recorderLeftAt(b: Pick<BattleSummary, 'recorders' | 'falls' | 'startT' | 'endT' | 'start' | 'fight'>): string | null {
  const last = b.fight?.at(-1)
  if (!last || recorderDiedAtEnd(b)) return null
  const leftMs = last[1] * 1000
  const later = (b.falls ?? []).filter((f) => f.type === 'death' && f.offsetMs >= leftMs + LEFT_AFTER_MS)
  if (later.length < LEFT_MIN_DEATHS) return null
  const start = Date.parse(b.start)
  return Number.isFinite(start) ? new Date(start + leftMs).toISOString() : null
}

export interface GuildLine {
  name: string
  alliance: string
  players: number
  kills: number
  deaths: number
}

export interface PublicBattleSummary {
  players: number
  /** Deaths of the fight, both sides (each one somebody's kill), as its killboard counts them. */
  kills: number
  durationSeconds: number
  phases: number
  guilds: GuildLine[]
  sessions: number
  /** Sessions that hide their report behind a password. */
  protectedSessions: number
  /** The recording ended as its recorders died (recorderDiedAtEnd, in every public session's fight): the rest is not in it. */
  recorderDied?: true
  /** When the recording left the fight while it went on (recorderLeftAt; the battle's reading, else the latest of its sessions'). */
  recorderLeftAt?: string
}

/**
 * Players of each side that dealt or took player damage in the fight: a battle needs players exchanging
 * blows (a healer behind them is in the fight, report.ts inFight, but makes no fight on their own).
 */
export function fightersOf(b: BattleSummary): { ours: number; theirs: number } {
  let ours = 0
  let theirs = 0
  for (const p of b.players) {
    if (p.metrics.damageToPlayers <= 0 && p.metrics.damageFromOpponents <= 0) continue
    if (p.friendly) ours++
    else theirs++
  }
  return { ours, theirs }
}

/**
 * A real fight, small or large: both sides with enough fighters and people dying. The killboard check
 * (worker) still has to confirm it before the site lists it.
 */
export function isRealBattle(b: BattleSummary): boolean {
  const { ours, theirs } = fightersOf(b)
  // the deaths the list and the header count (totals.ts battleScore allDeaths), not a sum of its own
  return ours >= MIN_FIGHTERS_PER_SIDE && theirs >= MIN_FIGHTERS_PER_SIDE && scoreOf(b).allDeaths >= MIN_DEATHS
}
