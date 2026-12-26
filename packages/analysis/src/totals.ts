// The fight's headline numbers, one definition each. The analysis records them in the report
// (BattleSummary.score, …) and every surface reads them from there: the report page, the player's page,
// the /ia document, the share picture, the worker's list line. Each function also works on a report
// saved before its field existed (the frozen ones), from what that report already had: a reader does
// `b.score ?? battleScore(b)` through the `*Of` helpers and never computes it its own way.

import { NO_DATA, NOT_GRADED, VIEW_METERS } from './evaluate'
import { SEEN_PARTIAL } from './presence'
import type { BattleSummary } from './report'
import { maxOf, minOf } from './util'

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
  /** The ones judged: synced drops of our call's group, or called (another group's drop, a burst that was no drop: nobody). */
  judged: number
  /** Over the judged drops' players: right (on time, on the point), graded, and not counted (cooldown, far…). */
  good: number
  graded: number
  excused: number
}

/**
 * The drop accuracy: each judged drop's grade (tally) summed. In a mixed fight whoever played without a count
 * (styles.ts: brawl) is out of the drops, as on the page; the page script does the same for a stretch or a
 * reader's own setup of who played which way, with dropTallyOf itself.
 */
export function battleDrops(b: Pick<BattleSummary, 'engagements' | 'style'>): DropTally {
  return dropTallyOf(
    b.engagements.flatMap((e) => e.phases),
    (name) => fightLens(b, name) === 'brawl',
    [...NOT_GRADED],
  )
}

/** A drop's player as dropTallyOf reads it. */
interface DropTallyRow {
  name: string
  status: string
  outlier?: unknown
  wrongDirection?: unknown
}
/** A phase as dropTallyOf reads it: the report's PhaseReport, or the page script's phase data. */
export interface DropTallyPhase {
  few?: boolean
  attack?: { otherGroup?: unknown; burst?: unknown; players: readonly DropTallyRow[] } | null
}

/**
 * The drop tally of some phases (battleDrops: the whole fight; the page: a stretch, a reader's own lens), the one
 * count of drops, judged drops and their players (evaluate tally: right = ok, no outlier, the right way; the
 * NOT_GRADED statuses left out, the anchor not even as excused). `brawler`: read without a count (fightLens). Its source
 * is put in the page script (report client/overview/numbers.ts), so it names nothing outside itself.
 */
export function dropTallyOf(
  phases: readonly DropTallyPhase[],
  brawler: (name: string) => boolean,
  notGraded: readonly string[],
): DropTally {
  const out = { drops: 0, judged: 0, good: 0, graded: 0, excused: 0 }
  for (let i = 0; i < phases.length; i++) {
    const p = phases[i] as DropTallyPhase
    const a = p.attack
    // a few's own damage (a solo bomb next to another guild's drop) is no drop of ours
    if (!a || p.few) continue
    out.drops++
    // another group's drop, or a burst that was no drop (judgeDrops): nobody judged
    if (a.otherGroup || a.burst) continue
    // a fight read without a count judges no drop: a synced core of a brawl is only shown (albion-expert, 2026-12-21:
    // a brawl gaining a "drop julgado" with a "não usou"); a mixed fight's drop counts when one of its counters is in it
    const counted = a.players.filter((x) => !brawler(x.name))
    if (!counted.length) continue
    out.judged++
    for (let j = 0; j < counted.length; j++) {
      const r = counted[j] as DropTallyRow
      if (notGraded.indexOf(r.status) >= 0) {
        if (r.status !== 'anchor') out.excused++
        continue
      }
      out.graded++
      if (r.status === 'ok' && !r.outlier && !r.wrongDirection) out.good++
    }
  }
  return out
}

/**
 * How one of ours is read in the fight's detected style, as the page reads them before a reader picks their own
 * (client.ts lensOf): by the drops ('count') or by the brawl numbers ('brawl'). A fight without a count reads
 * everyone by the brawl; a mixed one, whoever brawled.
 */
export function fightLens(b: Pick<BattleSummary, 'style'>, name: string): 'count' | 'brawl' {
  const st = b.style
  if (st?.detected === 'brawl') return 'brawl'
  return st?.detected === 'mixed' && st.players[name]?.style === 'brawl' ? 'brawl' : 'count'
}

/** How much of the fight had no data on our side: shown with a nudge to get more people recording. */
export interface Unseen {
  /** Our players seen in less than SEEN_PARTIAL of the fight, of how many. */
  players: number
  of: number
  /** Verdicts (drops and defenses) with no data (NO_DATA), and the judged drops with one or more. */
  verdicts: number
  drops: number
  /** What one recorder sees around it (meters): the nudge says it. */
  viewM: number
}

/** Rows of a phase with no data behind them (NO_DATA): "N dos nossos sem dado neste drop". */
export const noDataIn = (rows: readonly { status: string }[]): number => rows.filter((r) => NO_DATA.has(r.status)).length

/**
 * Our players barely seen, and the verdicts and drops with no data, over the fight: every row of a judged drop (no
 * burst nor another group's drop), as each drop's card counts it, and of the engages.
 */
export function battleUnseen(b: Pick<BattleSummary, 'engagements' | 'style' | 'players'>): Unseen {
  const ours = b.players.filter((p) => p.friendly)
  const out: Unseen = {
    players: ours.filter((p) => (p.metrics.coverage ?? 1) < SEEN_PARTIAL).length,
    of: ours.length,
    verdicts: 0,
    drops: 0,
    viewM: VIEW_METERS,
  }
  for (const e of b.engagements)
    for (const p of e.phases) {
      const a = p.attack
      // a fight without a count shows no drop verdicts (the page, the /ia): none counted either
      if (a && !a.otherGroup && !a.burst && b.style?.detected !== 'brawl') {
        const n = noDataIn(a.players)
        out.verdicts += n
        if (n) out.drops++
      }
      if (p.defense) out.verdicts += noDataIn(p.defense.players)
    }
  return out
}

/** The fight's "sem dado": as recorded, or the same from the report (a report from before it was recorded). */
export const unseenOf = (b: Pick<BattleSummary, 'engagements' | 'style' | 'players' | 'unseen'>): Unseen => b.unseen ?? battleUnseen(b)

/** The drops' accuracy: as recorded, or the same from the report's phases (a report from before it was recorded). */
export const dropsOf = (b: Pick<BattleSummary, 'engagements' | 'style' | 'drops'>): DropTally => b.drops ?? battleDrops(b)

/** good / graded, null when nothing was graded. */
export const dropAccuracy = (d: Pick<DropTally, 'good' | 'graded'>): number | null => (d.graded ? d.good / d.graded : null)

/** Our damage on them against their healing that undid it: "Dano × cura deles". */
export interface Pressure {
  /** Our damage on their players inside the fight windows. */
  dealt: number
  /** The effective healing the enemies we hit got back, in the same window. */
  healedBack: number
}

/**
 * The pressure, window by window of fighting (BattleSummary.fight): our damage on them (style.brawl.hits)
 * against the healing that the enemies hit in that window got back in it (style.brawl.healed). A healer on
 * another flank healing someone we never touched does not undo our damage. `members`: only these of ours
 * (a group of the Brawl tab); `range`: only this stretch (seconds from the start). The page script's
 * brawlOf counts its windows exactly this way (a stretch, a group); null without the brawl data.
 */
export function brawlPressure(
  b: Pick<BattleSummary, 'style' | 'fight'>,
  members: ReadonlySet<string> | null = null,
  range: [number, number] | null = null,
): Pressure | null {
  const B = b.style?.brawl
  if (!B) return null
  const sl = B.sliceSeconds
  const inRange = (from: number, to: number) => !range || (to >= range[0] && from <= range[1])
  const inR = (s: number) => inRange(s * sl, s * sl + sl)
  const mine = new Set<number>()
  B.allies.forEach((n, i) => {
    if (!members || members.has(n)) mine.add(i)
  })
  // per slice: our damage (on each target, and the small hits summed on nobody), and the healing per target
  const bySlice = new Map<number, { damage: number; targets: Set<number> }>()
  for (const [s, a, t, d] of B.hits as [number, number, number, number][]) {
    if (!mine.has(a) || !inR(s)) continue
    const x = bySlice.get(s) ?? { damage: 0, targets: new Set<number>() }
    x.damage += d
    if (t >= 0) x.targets.add(t)
    bySlice.set(s, x)
  }
  let dealt = 0
  let healedBack = 0
  for (const [from, to] of b.fight ?? []) {
    if (!inRange(from, to)) continue
    const first = Math.floor(from / sl)
    const inW = (s: number) => s >= first && s * sl < to && inR(s)
    const hit = new Set<number>()
    for (let s = first; s * sl < to; s++) {
      if (!inR(s)) continue
      const x = bySlice.get(s)
      if (!x) continue
      dealt += x.damage
      for (const t of x.targets) hit.add(t)
    }
    for (const [s, t, heal] of B.healed as [number, number, number][]) if (inW(s) && hit.has(t)) healedBack += heal
  }
  return { dealt, healedBack }
}

/** The whole fight's pressure (our whole side): as recorded, or the same from the brawl data of an older report. */
export const pressureOf = (b: Pick<BattleSummary, 'style' | 'fight' | 'pressure'>): Pressure | null =>
  b.pressure !== undefined ? b.pressure : brawlPressure(b)

/** One player's effective purges and cleanses (allies or enemies it took something off). */
export interface CleanserCount {
  name: string
  friendly: boolean
  purges: number
  cleanses: number
}

/** The effective purges and cleanses: per side and who made them, most first. */
export interface CleansDone {
  ours: { purges: number; cleanses: number }
  theirs: { purges: number; cleanses: number }
  players: CleanserCount[]
}

/**
 * Purges and cleanses that took something off (styles.ts cleansDone: an enemy's buff or shield, an ally's CC or
 * debuff), as the page's overview, role duel and Brawl tab count them: each one is the players it served on. A
 * purge that found nothing is not one. Null in a report from before they were kept (its sides count every use).
 */
export function cleansDoneOf(b: Pick<BattleSummary, 'style'>): CleansDone | null {
  const B = b.style?.brawl
  if (!B?.cleansDone) return null
  const out: CleansDone = { ours: { purges: 0, cleanses: 0 }, theirs: { purges: 0, cleanses: 0 }, players: [] }
  const byName = new Map<string, CleanserCount>()
  for (const [, side, who, what, n] of B.cleansDone as [number, number, number, number, number][]) {
    const friendly = side === 0
    const name = (friendly ? B.allies : B.foes)[who]
    if (!name) continue
    const key = what === 0 ? 'purges' : 'cleanses'
    out[friendly ? 'ours' : 'theirs'][key] += n
    const id = `${friendly ? 'o' : 't'}|${name}`
    const p = byName.get(id) ?? { name, friendly, purges: 0, cleanses: 0 }
    p[key] += n
    byName.set(id, p)
  }
  out.players = [...byName.values()].sort((x, y) => y.purges + y.cleanses - (x.purges + x.cleanses))
  return out
}

/** One side's silences that took and what its Demon Armors sent back, and who did them (a Demon not seen apart). */
export interface SideFeats {
  ours: { silenced: number; reflected: number }
  theirs: { silenced: number; reflected: number }
  /** Per player, most first. */
  players: { name: string; friendly: boolean; silenced: number; reflected: number }[]
  /** Reflect with no Demon's cast seen (-2), per side. */
  unseen: { ours: number; theirs: number }
}

/**
 * Silences that took (styles.ts silenced: each enemy once per use) and the Demon Armors' reflect (styles.ts reflected,
 * credited to the Demon), as the page's overview counts them. Null when the report has neither (older reports).
 */
export function sideFeatsOf(b: Pick<BattleSummary, 'style'>): SideFeats | null {
  const B = b.style?.brawl
  if (!B?.silenced && !B?.reflected) return null
  const out: SideFeats = {
    ours: { silenced: 0, reflected: 0 },
    theirs: { silenced: 0, reflected: 0 },
    players: [],
    unseen: { ours: 0, theirs: 0 },
  }
  const byName = new Map<string, SideFeats['players'][number]>()
  const add = (rows: number[][] | undefined, key: 'silenced' | 'reflected') => {
    for (const [, side, who, n] of (rows ?? []) as [number, number, number, number][]) {
      const friendly = side === 0
      const sideKey = friendly ? 'ours' : 'theirs'
      out[sideKey][key] += n
      if (who < 0) {
        out.unseen[sideKey] += n
        continue
      }
      const name = (friendly ? B.allies : B.foes)[who]
      if (!name) continue
      const id = `${friendly ? 'o' : 't'}|${name}`
      const p = byName.get(id) ?? { name, friendly, silenced: 0, reflected: 0 }
      p[key] += n
      byName.set(id, p)
    }
  }
  add(B.silenced, 'silenced')
  add(B.reflected, 'reflected')
  out.players = [...byName.values()].sort((x, y) => y.reflected - x.reflected || y.silenced - x.silenced)
  return out
}

/**
 * How many of ours recorded the whole fight: "N gravadores" and the warnings that hang on it. A light copy
 * (merge.ts) sees nobody else, and the other side's recorders (several sides recorded) see us from there.
 */
export function recordersOf(b: Pick<BattleSummary, 'recorders' | 'players'>): number {
  const theirs = new Set(b.players.filter((p) => !p.friendly).map((p) => p.name))
  return b.recorders.filter((r) => !r.light && r.segments > 0 && !theirs.has(r.name)).length
}

/** When the fighting was and how long: the header's, the list's and the /ia's "duração". */
export interface FightSpan {
  start: string
  end: string
  seconds: number
}

/**
 * The fighting: its first engagement to its last (deaths are inside them), not the recordings' whole stay
 * in the map (a recording may begin 20 min before its fight: the header said 33 min for 10, 2026-12-04).
 * Several fights read as one: the first's start to the last's end, their fighting summed. A stay with no
 * engagement: the stay.
 */
export function battleFightSpan(b: Pick<BattleSummary, 'engagements' | 'start' | 'end' | 'durationSeconds' | 'parts'>): FightSpan {
  const parts = b.parts ?? []
  const first = parts[0]
  const last = parts.at(-1)
  if (parts.length > 1 && first && last)
    return { start: first.start, end: last.end, seconds: addedFightSeconds(parts.map((p) => p.fightSeconds ?? p.seconds)) }
  const times = b.engagements.flatMap((e) => [Date.parse(e.start), Date.parse(e.end)]).filter(Number.isFinite)
  if (!times.length) return { start: b.start, end: b.end, seconds: b.durationSeconds }
  const start = minOf(times)
  const end = maxOf(times)
  return { start: new Date(start).toISOString(), end: new Date(end).toISOString(), seconds: Math.max(1, Math.round((end - start) / 1000)) }
}

/**
 * Several fights' length: their fighting spans added (never the stretches kept around them, nor the gaps): the
 * combined report's and the site's "several fights" page alike.
 */
export const addedFightSeconds = (seconds: readonly number[]): number => seconds.reduce((n, s) => n + s, 0)

/** The fighting's span: as recorded, or the same from the report's engagements (a report from before it was recorded). */
export const fightSpanOf = (
  b: Pick<BattleSummary, 'engagements' | 'start' | 'end' | 'durationSeconds' | 'parts' | 'fightSpan'>,
): FightSpan => b.fightSpan ?? battleFightSpan(b)

/** "Visto" on average over these players (each one's metrics.coverage, presence.ts), 0 with nobody. */
export const averageSeen = (players: readonly Pick<BattleSummary['players'][number], 'metrics'>[]): number =>
  players.length ? Math.round((players.reduce((n, p) => n + (p.metrics.coverage ?? 0), 0) / players.length) * 100) / 100 : 0

/** The sides' "visto" on average: the overview's "Cobertura" and the /ia's. */
export const battleCoverage = (b: Pick<BattleSummary, 'players'>): { ours: number; theirs: number } => ({
  ours: averageSeen(b.players.filter((p) => p.friendly)),
  theirs: averageSeen(b.players.filter((p) => !p.friendly)),
})

/** The sides' "visto": as recorded, or the same from the players (a report from before it was recorded). */
export const coverageOf = (b: Pick<BattleSummary, 'players' | 'coverage'>): { ours: number; theirs: number } =>
  b.coverage ?? battleCoverage(b)
