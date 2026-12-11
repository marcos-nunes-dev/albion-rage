// The public line of a battle (what the site lists), written by the server's analyzer from the reports
// of every session that recorded the fight. One definition for the writer (worker) and the reader (site).

import { notesOf } from './breakdown/notes'
import type { BattleReport, BattleSummary } from './report'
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

/**
 * A session's own reading of a fight made public (the battle's report copied from its only session): what one
 * recorder of the player's own side alone saw stops being a fault (presence.ts corroboration, R-01), as a
 * battle's own reading has it. The notes are written again from the breakdowns; the report is changed in place.
 */
export function publicReading(report: BattleReport): BattleReport {
  const spellLabel = (spell: string) => report.spellNames?.[spell] ?? spell
  for (const b of report.battles) {
    const weapons = new Map(b.players.map((p) => [p.name, p.weapon?.replace(/ \d\.\d$/, '') ?? null]))
    for (const [name, x] of Object.entries(b.breakdowns ?? {})) x.notes = notesOf(x, spellLabel, weapons.get(name) ?? null, false)
  }
  return report
}
