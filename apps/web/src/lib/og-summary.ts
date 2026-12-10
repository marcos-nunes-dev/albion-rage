// What a battle's link preview (app/batalhas/[id]/imagem) draws from its report, taken out of the
// parsed report: the preview server keeps it per battle, and a whole parsed fight is tens of MB. Pure.
// The numbers are the preview's own (same formulas as before this file); the analysis' canonical tally
// will replace them (review backlog A2/A3).

import type { BattleReport, PlayerReport, WeaponRole } from '@ang/analysis'

type Fight = BattleReport['battles'][number]

/** A player as the preview shows them. */
export interface OgPlayer {
  name: string
  guild: string
  alliance: string
  friendly: boolean
  weapon: string | null
  weaponId: string | null
  weaponRole: WeaponRole | null
  metrics: Pick<PlayerReport['metrics'], 'damageToPlayers' | 'healing' | 'damageTaken' | 'kills' | 'deaths' | 'ccTotalSeconds'>
}

export interface OgDeath {
  offsetMs: number
  ours: boolean
  victim: string
  victimGuild: string
  by: string | null
}

export interface OgSummary {
  players: OgPlayer[]
  /** The deaths: ours and theirs, the side that recorded (its guild), the first five. Null: no deaths list. */
  falls: { ourKills: number; ourDeaths: number; side: string | null; first: OgDeath[]; any: boolean } | null
  /** The drops of the side that recorded. Null: the report has no engagements. */
  drops: {
    side: string | null
    attacks: number
    good: number
    graded: number
    kills: number
    defenses: number
    counters: number
    trades: number
  } | null
}

type Fall = {
  offsetMs: number
  type: 'death' | 'knockdown'
  ours: boolean
  victim: string
  victimGuild: string
  by: string | null
  byGuild: string
}
type Phase = {
  kind: 'attack' | 'defense' | 'counter' | 'trade'
  attack: { good: number; graded: number; followUp: { kills: number } } | null
}

/** The most frequent non-empty value. */
export function mostCommon(values: string[]): string | null {
  const n = new Map<string, number>()
  for (const v of values) if (v) n.set(v, (n.get(v) ?? 0) + 1)
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
}

/** What the preview needs of a fight's report. */
export function ogSummary(fight: Fight): OgSummary {
  const players: OgPlayer[] = (fight.players ?? []).map((p) => ({
    name: p.name,
    guild: p.guild,
    alliance: p.alliance,
    friendly: p.friendly,
    weapon: p.weapon,
    weaponId: p.weaponId ?? null,
    weaponRole: p.weaponRole ?? null,
    metrics: {
      damageToPlayers: p.metrics.damageToPlayers,
      healing: p.metrics.healing,
      damageTaken: p.metrics.damageTaken,
      kills: p.metrics.kills,
      deaths: p.metrics.deaths,
      ccTotalSeconds: p.metrics.ccTotalSeconds,
    },
  }))
  // the guild of the side that recorded (its friendly players' most common guild)
  const side = mostCommon(players.filter((p) => p.friendly).map((p) => p.guild))

  const allFalls = fight.falls as Fall[] | undefined
  let falls: OgSummary['falls'] = null
  if (allFalls) {
    const deaths = allFalls.filter((f) => f.type === 'death')
    const ourDeaths = deaths.filter((f) => f.ours).length
    falls = {
      ourDeaths,
      ourKills: deaths.length - ourDeaths,
      // "ours" is the side that recorded: named, since whoever opens the link may be on the other one
      side: mostCommon(deaths.map((f) => (f.ours ? f.victimGuild : f.byGuild))),
      first: deaths.slice(0, 5).map(({ offsetMs, ours, victim, victimGuild, by }) => ({ offsetMs, ours, victim, victimGuild, by })),
      any: allFalls.length > 0,
    }
  }

  const engagements = fight.engagements as unknown as { phases: Phase[] }[] | undefined
  let drops: OgSummary['drops'] = null
  if (engagements) {
    const phases = engagements.flatMap((e) => e.phases)
    const attacks = phases.filter((p) => p.kind === 'attack' && p.attack)
    const count = (kind: Phase['kind']) => phases.filter((p) => p.kind === kind).length
    drops = {
      side,
      attacks: attacks.length,
      good: attacks.reduce((n, p) => n + (p.attack?.good ?? 0), 0),
      graded: attacks.reduce((n, p) => n + (p.attack?.graded ?? 0), 0),
      kills: attacks.reduce((n, p) => n + (p.attack?.followUp.kills ?? 0), 0),
      defenses: count('defense'),
      counters: count('counter'),
      trades: count('trade'),
    }
  }
  return { players, falls, drops }
}
