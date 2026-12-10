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
  /** Its guilds, the biggest first. */
  guilds: { name: string; players: number }[]
}

/** One side's alliances, each with its guilds, the ones most in the fight first (guilds without an alliance last). */
export function alliancesOf(list: readonly Pick<PlayerReport, 'alliance' | 'guild' | 'metrics'>[]): AllianceGroup[] {
  const groups = new Map<string, { weight: number; guilds: Map<string, number> }>()
  for (const p of list) {
    const alliance = p.alliance || ''
    const guild = p.guild || NO_GUILD
    const g = groups.get(alliance) ?? { weight: 0, guilds: new Map<string, number>() }
    g.guilds.set(guild, (g.guilds.get(guild) ?? 0) + 1)
    g.weight += involvement(p.metrics)
    groups.set(alliance, g)
  }
  return [...groups]
    .map(([alliance, g]) => ({
      alliance,
      players: [...g.guilds.values()].reduce((a, b) => a + b, 0),
      weight: g.weight,
      guilds: [...g.guilds].map(([name, players]) => ({ name, players })).sort((a, b) => b.players - a.players),
    }))
    .sort((a, b) => Number(a.alliance === '') - Number(b.alliance === '') || b.weight - a.weight || b.players - a.players)
}

/** The alliances that fought (a third party passing by stays out), else the biggest group's guilds: a side's name. */
export function sideNameOf(alliances: AllianceGroup[]): string[] {
  const total = alliances.reduce((n, a) => n + a.weight, 0)
  const named = alliances.filter((a) => a.alliance && (a === alliances[0] || !total || a.weight >= total * NAME_SHARE))
  return named.length ? named.map((a) => a.alliance) : (alliances[0]?.guilds ?? []).map((g) => g.name)
}

/** Each side's name (its words, most in the fight first): the header's and the page title's. */
export const battleSideNames = (b: Pick<BattleSummary, 'players'>): { ours: string[]; theirs: string[] } => ({
  ours: sideNameOf(alliancesOf(b.players.filter((p) => p.friendly))),
  theirs: sideNameOf(alliancesOf(b.players.filter((p) => !p.friendly))),
})

/** The sides' names: as recorded, or the same from the players (a report from before it was recorded). */
export const sideNamesOf = (b: Pick<BattleSummary, 'players' | 'sideNames'>): { ours: string[]; theirs: string[] } =>
  b.sideNames ?? battleSideNames(b)
