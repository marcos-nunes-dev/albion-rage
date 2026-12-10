// The fight's headline numbers, one definition each. The analysis records them in the report
// (BattleSummary.score, …) and every surface reads them from there: the report page, the player's page,
// the /ia document, the share picture, the worker's list line. Each function also works on a report
// saved before its field existed (the frozen ones), from what that report already had: a reader does
// `b.score ?? battleScore(b)` through the `*Of` helpers and never computes it its own way.

import { tally } from './evaluate'
import type { BattleSummary } from './report'

/** A player without a guild, in every per-guild count. */
export const NO_GUILD = '(sem guilda)'

/** One guild's part of the score (the same falls as the score: kills and deaths between the two sides). */
export interface GuildScore {
  guild: string
  friendly: boolean
  /** Players of the other side who died with one of this guild as the killer. */
  kills: number
  /** This guild's players who died. */
  deaths: number
}

export interface BattleScore {
  /** Enemies who died by our side's hands (falls: a death, not ours). */
  kills: number
  /** Ours who died (falls: a death of ours). */
  deaths: number
  /**
   * Every death of the fight, either side, third parties too (an enemy killed by another enemy guild): "N
   * mortes na luta" on the list and the header. The site's list counts it (MIN_LISTED_KILLS).
   */
  allDeaths: number
  /** Per guild and side, from the same falls as kills/deaths (most in the fight first). */
  byGuild: GuildScore[]
}

/**
 * The score from the fight's falls (analysis/report.ts fallsOf: deaths between the two sides; an enemy
 * killed by a third party is not our fight) and its deaths of either side.
 */
export function battleScore(b: Pick<BattleSummary, 'falls' | 'players'>): BattleScore {
  const guilds = new Map<string, GuildScore>()
  const guildOf = (guild: string, friendly: boolean) => {
    const name = guild || NO_GUILD
    const key = `${friendly ? 'o' : 't'}|${name}`
    let g = guilds.get(key)
    if (!g) {
      g = { guild: name, friendly, kills: 0, deaths: 0 }
      guilds.set(key, g)
    }
    return g
  }
  let kills = 0
  let deaths = 0
  for (const f of b.falls ?? []) {
    if (f.type !== 'death') continue
    if (f.ours) deaths++
    else kills++
    guildOf(f.victimGuild, f.ours).deaths++
    // the killer is on the other side of the victim (an unknown killer: no guild credited)
    if (f.by) guildOf(f.byGuild, !f.ours).kills++
  }
  return {
    kills,
    deaths,
    // every death the recordings saw, either side: each victim's deaths (metrics.ts counts every Died)
    allDeaths: b.players.reduce((n, p) => n + (p.metrics?.deaths ?? 0), 0),
    byGuild: [...guilds.values()].sort((a, b) => b.kills + b.deaths - (a.kills + a.deaths) || a.guild.localeCompare(b.guild)),
  }
}

/** The fight's score: as recorded, or from the report's falls (a report from before it was recorded). */
export const scoreOf = (b: Pick<BattleSummary, 'falls' | 'players' | 'score'>): BattleScore => b.score ?? battleScore(b)

/** Our drops and how they went: the drop accuracy every surface shows (evaluate.ts tally). */
export interface DropTally {
  /** Our drops: every phase where we dropped (an attack, a counter-drop or a trade). */
  drops: number
  /** The ones judged: our call's group's (a drop of another group of our side, another caller, judges nobody). */
  judged: number
  /** Over the judged drops' players: right (on time, on the point), graded, and not counted (cooldown, far…). */
  good: number
  graded: number
  excused: number
}

/**
 * The drop accuracy: each judged drop's grade (tally) summed. In a mixed fight whoever played without a count
 * (styles.ts: brawl) is out of the drops, as on the page; the page script does the same for a stretch or a
 * reader's own setup of who played which way.
 */
export function battleDrops(b: Pick<BattleSummary, 'engagements' | 'style'>): DropTally {
  const out: DropTally = { drops: 0, judged: 0, good: 0, graded: 0, excused: 0 }
  const brawler = (name: string) => b.style?.detected === 'mixed' && b.style.players[name]?.style === 'brawl'
  for (const e of b.engagements)
    for (const p of e.phases) {
      const a = p.attack
      if (!a) continue
      out.drops++
      if (a.otherGroup) continue
      out.judged++
      const t = tally(a.players.filter((x) => !brawler(x.name)))
      out.good += t.good
      out.graded += t.graded
      out.excused += t.excused
    }
  return out
}

/** The drops' accuracy: as recorded, or the same from the report's phases (a report from before it was recorded). */
export const dropsOf = (b: Pick<BattleSummary, 'engagements' | 'style' | 'drops'>): DropTally => b.drops ?? battleDrops(b)

/** good / graded, null when nothing was graded. */
export const dropAccuracy = (d: Pick<DropTally, 'good' | 'graded'>): number | null => (d.graded ? d.good / d.graded : null)
