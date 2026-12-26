// A side's name and its alliances, one rule for every surface: the report's header (html.ts and its page
// script, which redraws it per stretch with the same constants), the page's title, the /ia. A third party
// that barely fought never heads a side's name.

import type { BattleSummary, PlayerReport } from './report'
import { NO_GUILD } from './totals'

/** An alliance with less than this share of its side's fighting is a third party: not in the side's name. */
export const NAME_SHARE = 0.05
/** Guild chips shown per alliance; the rest is counted ("+3"). */
export const GUILDS_SHOWN = 4

/** How much a player was in the fight: damage dealt and taken against the other side, and healing. */
export const involvement = (m: Pick<PlayerReport['metrics'], 'damageToPlayers' | 'damageFromOpponents' | 'healing'>): number =>
  (m.damageToPlayers ?? 0) + (m.damageFromOpponents ?? 0) + (m.healing ?? 0)

export interface AllianceGroup {
  /** '' = the guilds without an alliance, together. */
  alliance: string
  players: number
  weight: number
  /** Its guilds, the biggest first, each with its own involvement. */
  guilds: { name: string; players: number; weight: number }[]
}

/** One side's alliances, each with its guilds, the ones most in the fight first (guilds without an alliance last). */
export const alliancesOf = (list: readonly Pick<PlayerReport, 'alliance' | 'guild' | 'metrics'>[]): AllianceGroup[] =>
  alliancesIn(list, NO_GUILD, (p) => involvement(p.metrics))

/**
 * alliancesOf with what it reads passed in: the guildless' name and each player's involvement. Self-contained (no
 * name from outside it): the report's page script carries its source to regroup a stretch (client/overview/matchup.ts).
 */
export function alliancesIn<P extends { alliance?: string; guild?: string }>(
  list: readonly P[],
  noGuild: string,
  weightOf: (p: P) => number,
): AllianceGroup[] {
  const groups = new Map<string, { weight: number; guilds: Map<string, { players: number; weight: number }> }>()
  for (const p of list) {
    const alliance = p.alliance || ''
    const guild = p.guild || noGuild
    const g = groups.get(alliance) ?? { weight: 0, guilds: new Map<string, { players: number; weight: number }>() }
    const w = weightOf(p)
    const gg = g.guilds.get(guild) ?? { players: 0, weight: 0 }
    gg.players++
    gg.weight += w
    g.guilds.set(guild, gg)
    g.weight += w
    groups.set(alliance, g)
  }
  return [...groups]
    .map(([alliance, g]) => ({
      alliance,
      players: [...g.guilds.values()].reduce((a, b) => a + b.players, 0),
      weight: g.weight,
      guilds: [...g.guilds].map(([name, x]) => ({ name, players: x.players, weight: x.weight })).sort((a, b) => b.players - a.players),
    }))
    .sort((a, b) => Number(a.alliance === '') - Number(b.alliance === '') || b.weight - a.weight || b.players - a.players)
}

/**
 * A side's name: the alliances, and the guilds without one, that fought (each its own share of the side's
 * fighting; a third party passing by stays out), the one most in it first. Players without a guild name a side
 * only when nobody else could. Nothing measured (no metrics): its alliances, else the biggest group's guilds.
 */
export const sideNameOf = (alliances: AllianceGroup[]): string[] => sideNameIn(alliances, NO_GUILD, NAME_SHARE)

/** sideNameOf with the guildless' name and the third party's share passed in: self-contained, like alliancesIn. */
export function sideNameIn(alliances: AllianceGroup[], noGuild: string, nameShare: number): string[] {
  const total = alliances.reduce((n, a) => n + a.weight, 0)
  if (!total) {
    const named = alliances.filter((a) => a.alliance)
    return named.length ? named.map((a) => a.alliance) : (alliances[0]?.guilds ?? []).map((g) => g.name)
  }
  const units = alliances
    .flatMap((a) => (a.alliance ? [{ name: a.alliance, players: a.players, weight: a.weight }] : a.guilds))
    .sort((a, b) => b.weight - a.weight || b.players - a.players)
  const guilded = units.filter((u) => u.name !== noGuild)
  return (guilded.length ? guilded : units).filter((u, i) => i === 0 || u.weight >= total * nameShare).map((u) => u.name)
}

/** Each side's name (its words, most in the fight first): the header's and the page title's. */
export const battleSideNames = (b: Pick<BattleSummary, 'players'>): { ours: string[]; theirs: string[] } => ({
  ours: sideNameOf(alliancesOf(b.players.filter((p) => p.friendly))),
  theirs: sideNameOf(alliancesOf(b.players.filter((p) => !p.friendly))),
})

/** The sides' names: as recorded, or the same from the players (a report from before it was recorded). */
export const sideNamesOf = (b: Pick<BattleSummary, 'players' | 'sideNames'>): { ours: string[]; theirs: string[] } =>
  b.sideNames ?? battleSideNames(b)
