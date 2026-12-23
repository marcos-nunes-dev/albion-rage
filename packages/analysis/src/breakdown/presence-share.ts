// "Presença": how much of the fight a player spent hitting someone, read from the report's own series (the
// slices some recorder saw them in while the sides fought, alive and in sight), and the bar a big fight reads
// it against (the median of our damage dealers). The analysis writes it on each breakdown (`presence`); the
// page's script keeps the same reading per stretch for the Brawl tab (client brawl/numbers.ts presenceOf).

import { median as medianOf } from '@ang/albion'
import type { Span } from '../presence'
import type { BattleSeries } from '../report/types'
import type { StyleReport } from '../styles'
import type { PlayerBreakdown } from './types'

/** A big fight (this many of ours, and this many shares to take it from) is read against our median. */
export const PRESENCE_MEDIAN_PLAYERS = 60
const PRESENCE_MEDIAN_SHARES = 10

/** The fight's slices (seconds), per slice length: worked out once per fight, read for every player. */
export function fightSlices(fight: Span[], sl: number): Set<number> {
  const out = new Set<number>()
  for (const w of fight) for (let s = Math.floor(w[0] / sl); s * sl < w[1]; s++) out.add(s)
  return out
}

/**
 * One player's share of the fight's slices they were seen in (alive, in sight) in which they hit an enemy
 * player; null when they were seen in none.
 */
export function presenceShare(
  series: Pick<BattleSeries, 'sliceSeconds' | 'players' | 'seen'>,
  fight: Span[],
  name: string,
  b: Pick<PlayerBreakdown, 'dead' | 'unseen'> | undefined,
  fs: Set<number> = fightSlices(fight, series.sliceSeconds),
): number | null {
  const sl = series.sliceSeconds
  const rows = new Map((series.players[name] ?? []).map((r) => [r[0] as number, r]))
  // dead or out of sight (the breakdown's spans): those slices do not count
  const off = b ? [...b.dead, ...b.unseen] : []
  const away = (s: number) => off.some((x) => s * sl + sl / 2 >= x[0] && s * sl + sl / 2 <= x[1])
  let seen = 0
  let hit = 0
  for (const s of series.seen[name] ?? []) {
    if (!fs.has(s) || away(s)) continue
    seen++
    if (((rows.get(s)?.[1] as number | undefined) ?? 0) > 0) hit++
  }
  return seen ? hit / seen : null
}

/**
 * Each of our players' presence, and the median of our damage dealers (healers and supports read by role, not
 * by hitting) in a big fight, written on their breakdowns. Without a style (no brawl reading) nothing is written.
 */
export function addPresence(
  all: Record<string, PlayerBreakdown>,
  battle: { series?: Pick<BattleSeries, 'sliceSeconds' | 'players' | 'seen'> | null; fight?: Span[]; style?: StyleReport | null },
  ours: string[],
): void {
  for (const b of Object.values(all)) delete b.presence
  const { series, fight, style } = battle
  if (!series || !fight || !style) return
  const fixedRole = (name: string) => {
    const st = style.players[name]?.style
    return st === 'heal' || st === 'support' || st === 'mount'
  }
  const shares = new Map<string, number>()
  const fs = fightSlices(fight, series.sliceSeconds)
  for (const name of ours) {
    const share = presenceShare(series, fight, name, all[name], fs)
    if (share != null) shares.set(name, share)
  }
  let median: number | null = null
  if (ours.length >= PRESENCE_MEDIAN_PLAYERS) {
    // the one median of the analysis (peers.ts): an even list takes the middle two's mean
    const list = ours.flatMap((n) => (fixedRole(n) ? [] : (shares.get(n) ?? [])))
    if (list.length >= PRESENCE_MEDIAN_SHARES) median = medianOf(list)
  }
  for (const [name, b] of Object.entries(all)) {
    const share = shares.get(name)
    if (share != null) b.presence = { share: Math.round(share * 1000) / 1000, median }
  }
}
