// The public line of a battle (what the site lists), written by the server's analyzer from the reports
// of every session that recorded the fight. One definition for the writer (worker) and the reader (site).

import type { BattleSummary } from './report'

/** A fight smaller than this is not listed (training dummies, small skirmishes). */
export const MIN_PLAYERS = 10

export interface GuildLine {
  name: string
  alliance: string
  players: number
  kills: number
  deaths: number
}

export interface PublicBattleSummary {
  players: number
  kills: number
  durationSeconds: number
  phases: number
  guilds: GuildLine[]
  sessions: number
  /** Sessions that hide their report behind a password. */
  protectedSessions: number
}

/** Listed only when it is a real fight: enough players and at least one drop/defense phase. */
export function isRealBattle(b: BattleSummary): boolean {
  const phases = b.engagements.reduce((n, e) => n + e.phases.length, 0)
  return b.players.length >= MIN_PLAYERS && phases > 0
}
