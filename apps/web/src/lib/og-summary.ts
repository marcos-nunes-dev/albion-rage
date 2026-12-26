// What a battle's link preview (app/batalhas/[id]/imagem) draws from its report, taken out of the
// parsed report: the preview server keeps it per battle, and a whole parsed fight is tens of MB. Pure.
// The numbers are the analysis' own (score, drops: analysis totals.ts), the same the report page shows.

import { type BattleReport, dropsOf, type PlayerReport, type PlayerRole, pressureOf, scoreOf, sideNamesOf } from '@ang/analysis'

type Fight = BattleReport['battles'][number]

/** A player as the preview shows them. */
export interface OgPlayer {
  name: string
  guild: string
  alliance: string
  friendly: boolean
  weapon: string | null
  weaponId: string | null
  weaponRole: PlayerRole | null
  metrics: Pick<PlayerReport['metrics'], 'damageToPlayers' | 'healing' | 'damageFromOpponents' | 'kills' | 'deaths' | 'ccTotalSeconds'>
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
    /**
     * A fight read without a count (brawl): no drop is graded, the page shows "Dano × cura deles" instead
     * (analysis totals.ts pressureOf); null with no healing of theirs seen. Absent in a picture kept before it.
     */
    brawl?: { dealt: number; healedBack: number } | null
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
  t: number
  few?: boolean
  attack: {
    otherGroup?: boolean
    burst?: boolean
    followUp: { kills: number; falls?: { name: string; type: 'death' | 'knockdown'; offsetMs: number }[] }
  } | null
}

/**
 * The enemies killed within 5 s of OUR drops (the ones dropsOf counts: never another group's drop, a burst or a few),
 * each death once: two drops' windows overlap and the same death was counted in both (2026-12-25 review: 52 "abates
 * até 5 s depois" in a fight of 38 kills). Older reports without the falls: their count, never past our kills.
 */
export function dropKills(phases: readonly Phase[], ourKills: number): number {
  const seen = new Set<string>()
  let older = 0
  for (const p of phases) {
    const a = p.attack
    if (!a || p.few || a.otherGroup || a.burst) continue
    if (!a.followUp.falls) {
      older += a.followUp.kills
      continue
    }
    for (const f of a.followUp.falls) if (f.type === 'death') seen.add(`${f.name}|${Math.round((p.t + f.offsetMs) / 1000)}`)
  }
  return Math.min(ourKills, seen.size + older)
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
      damageFromOpponents: p.metrics.damageFromOpponents,
      kills: p.metrics.kills,
      deaths: p.metrics.deaths,
      ccTotalSeconds: p.metrics.ccTotalSeconds,
    },
  }))
  // the side that recorded, by its name (analysis side-names.ts: the report's header and the page title's)
  const side = sideNamesOf(fight).ours[0] ?? null

  const allFalls = fight.falls as Fall[] | undefined
  let falls: OgSummary['falls'] = null
  if (allFalls) {
    const deaths = allFalls.filter((f) => f.type === 'death')
    // the fight's score (analysis totals.ts), the page's
    const score = scoreOf(fight)
    falls = {
      ourDeaths: score.deaths,
      ourKills: score.kills,
      // "ours" is the side that recorded: named, since whoever opens the link may be on the other one
      side,
      first: deaths.slice(0, 5).map(({ offsetMs, ours, victim, victimGuild, by }) => ({ offsetMs, ours, victim, victimGuild, by })),
      any: allFalls.length > 0,
    }
  }

  const engagements = fight.engagements as unknown as { phases: Phase[] }[] | undefined
  let drops: OgSummary['drops'] = null
  if (engagements) {
    const phases = engagements.flatMap((e) => e.phases)
    const count = (kind: Phase['kind']) => phases.filter((p) => p.kind === kind).length
    // our drops and their accuracy as the report's ring, the drops tab and the /ia count them (analysis totals.ts)
    const d = dropsOf(fight)
    drops = {
      side,
      attacks: d.drops,
      good: d.good,
      graded: d.graded,
      kills: dropKills(phases, scoreOf(fight).kills),
      defenses: count('defense'),
      counters: count('counter'),
      trades: count('trade'),
      ...(fight.style?.detected === 'brawl' ? { brawl: pressureOf(fight) } : {}),
    }
  }
  return { players, falls, drops }
}
