// Entry point of the analysis: segments from any number of recorders -> BattleReport, a plain
// JSON-serializable object (the backend stores it, the site and the CLI render it).
// Times: `t` = server tick (ms); `at` = wall clock (ISO), derived from the recorders' clocks.

import type { RecordingSegment, Vec2 } from '@ang/albion'
import type { GameData, Minimap, SpellShape } from '@ang/game-data'
import { fightWindows, inFightOf, type PlayerBreakdown, playerBreakdowns } from './breakdown'
import { type CallerSetup, type DefenseCallerSetup, findCalls, matchCalls } from './calls'
import { isCleanse, isPurge, ownUses } from './cleanse'
import { type Comp, SLOTS } from './comp'
import type { CooldownInfo } from './cooldown'
import type { EnemyAttack } from './enemy-attack'
import {
  type AttackStatus,
  blameLateGroups,
  type DefenseStatus,
  dropGroup,
  evaluateEngagement,
  type PhaseEvaluation,
  type SurvivalKind,
} from './evaluate'
import { type Battle, mergeSegments } from './merge'
import { computeMetricSeries, computeMetrics, type PlayerMetrics } from './metrics'
import { type Engagement, findEngagements, type PhaseKind } from './phases'
import { sendsWhole } from './presence'
import type { Reach } from './reach'
import { battleSideNames } from './side-names'
import { type SingleFall, singleFalls } from './singles'
import { fightStyles, type StyleReport } from './styles'
import {
  type BattleScore,
  battleCoverage,
  battleDrops,
  battleFightSpan,
  battleScore,
  brawlPressure,
  type DropTally,
  type FightSpan,
  type Pressure,
} from './totals'
import { type PlayerRole, playerRole, UNSEEN_WEAPON, type WeaponRole, weaponRole } from './weapon-roles'
import { buildWorld, type Player, sliceWorld, type World } from './world'

/**
 * Version of the analysis. Bump it whenever grading or report fields change: the server rebuilds
 * every report analyzed with another version.
 */
export const ANALYSIS_VERSION = '2026-12-10.88'

export const REPORT_FORMAT = 'ang-battle-report'
export const REPORT_VERSION = 1

export interface BattleReport {
  format: typeof REPORT_FORMAT
  version: typeof REPORT_VERSION
  gameDataVersion: string
  comp: string
  battles: BattleSummary[]
  /** Display name (PT-BR) of every spell named in the report. Absent in older reports. */
  spellNames?: Record<string, string>
  /** Display name (PT-BR, with tier.enchant) of every item in the players' gear and swaps. Absent in older reports. */
  itemNames?: Record<string, string>
  /**
   * Set when more than one side recorded the fight: each recorded side gets its own report from all the
   * recordings, "ours" being that side. Absent when only one side recorded (the usual case).
   */
  perspective?: Perspective
}

/** The side a report is written for, among every side that recorded the same fight. */
export interface Perspective {
  /** Key of this side (in links: ?lado=<key>). */
  key: string
  /** Its alliance (or guild) tag, e.g. "CURE". */
  label: string
  /** Every side that recorded, the default one (most people recording) first. */
  sides: PerspectiveSide[]
}

export interface PerspectiveSide {
  key: string
  label: string
  /** People (accounts) who recorded on this side. */
  accounts: number
}

export interface BattleSummary {
  /** Stable id of the battle (server|cluster). */
  key: string
  server: string | null
  cluster: string | null
  /** Map name of the cluster. Absent in older reports. */
  clusterName?: string | null
  /** The zone's top-down image, drawn under the maps (absent in older reports, null when none). */
  minimap?: Minimap | null
  /** The recordings' stay in the map (the report's timeline): the fight's own span is `fightSpan`. */
  start: string
  end: string
  durationSeconds: number
  /** The fighting, first engagement to last (totals.ts battleFightSpan): read it with fightSpanOf. Absent in older reports. */
  fightSpan?: FightSpan
  /** Each side's "visto" on average (totals.ts battleCoverage): read it with coverageOf. Absent in older reports. */
  coverage?: { ours: number; theirs: number }
  /** Each side's name, its alliances that fought (side-names.ts): read it with sideNamesOf. Absent in older reports. */
  sideNames?: { ours: string[]; theirs: string[] }
  /** Server ticks of the battle bounds (phase `t` values are on the same clock). */
  startT: number
  endT: number
  /** light: it sent only a light copy (merge.ts): it does not see itself nor anyone whole. Absent: whole. */
  recorders: { name: string; segments: number; light?: true }[]
  stats: Battle['stats']
  /** Damage between our side and enemy players per bucket, from startT. */
  damageTimeline: { bucketSeconds: number; dealt: number[]; taken: number[] }
  /**
   * Every death and knockdown of ours and every kill by ours, in time order (offsetMs from startT).
   * Absent in older reports.
   */
  /** Every death and knockdown with its story and the phase it fell in (older reports: only the ones outside every phase). */
  singles?: SingleFall[]
  /** Each of our players over the fight, while there was fighting (breakdown.ts). Absent in older reports. */
  breakdowns?: Record<string, PlayerBreakdown>
  /** When the two sides were fighting, seconds from the start. Absent in older reports. */
  fight?: [number, number][]
  /** The fight's style (with a count, brawl, mixed) and the brawl reading (styles.ts). Absent in older reports. */
  style?: StyleReport
  /** Our side was several guilds: the drops judged only the group on our calls (evaluate.ts dropGroup). */
  dropGroup?: { guilds: string[]; players: number } | null
  falls?: {
    offsetMs: number
    at: string
    type: 'death' | 'knockdown'
    /** true: one of ours went down; false: we killed/downed an enemy. */
    ours: boolean
    victim: string
    victimGuild: string
    by: string | null
    byGuild: string
  }[]
  /** The score (totals.ts battleScore, from `falls`): read it with scoreOf. Absent in older reports. */
  score?: BattleScore
  /** Our drops and their accuracy (totals.ts battleDrops): read it with dropsOf. Absent in older reports. */
  drops?: DropTally
  /** Our damage against their healing on the enemies we hit, in the fight windows (totals.ts brawlPressure): read it with pressureOf. Absent in older reports. */
  pressure?: Pressure | null
  /**
   * The players' numbers per time slice (the damage timeline's), so a report can show any stretch of
   * the fight. Absent in older reports.
   */
  series?: BattleSeries
  /** Side by side: crowd control, purges, cleanses. Absent in older reports. */
  sides?: { ours: SideStats; theirs: SideStats }
  players: PlayerReport[]
  engagements: EngagementReport[]
  /**
   * Several fights read as one (combine.ts): each fight's real span and where it sits on this report's
   * timeline (the fights one after the other). Absent for a single fight.
   */
  parts?: FightPart[]
  /** Several fights read as one: the zones' maps (an engagement's `minimap` points here). */
  minimaps?: Minimap[]
}

/** One fight of several read as one (BattleSummary.parts). */
export interface FightPart {
  /** The fight's id where it came from (the site's battle). */
  id: string
  cluster: string | null
  clusterName: string | null
  /** The real moments of the stretch kept (the fighting, a little before and after). */
  start: string
  end: string
  /** Seconds from this report's start where the stretch begins, and its length. */
  offsetS: number
  seconds: number
}

export interface PlayerReport {
  name: string
  guild: string
  alliance: string
  friendly: boolean
  hasApp: boolean
  weapon: string | null
  /** Main hand unique name with tier/enchant (T8_MAIN_HOLYSTAFF_AVALON@3), for its icon. Absent in older reports. */
  weaponId?: string | null
  /** The role the weapon usually plays in a ZvZ (weapon-roles.ts); 'Arma não vista' when nobody saw it. Absent in older reports. */
  weaponRole?: PlayerRole
  /** Spell unique name per key (Q, W, E, R chest, D head, F shoes, 1 potion, 2 food), as seen. Absent in older reports. */
  loadout?: Record<string, string>
  /** The gear they fought with, item unique name per slot (only the slots seen). Absent in older reports. */
  gear?: Partial<Record<GearSlot, string>>
  /** Gear changed while in the map (weapon, off hand, armor, cape), in time order. Absent in older reports. */
  swaps?: GearSwap[]
  attackRole: string | null
  defenseRole: string | null
  metrics: PlayerMetrics
  /** Took part in the fight (inFight); false: stayed for their guild, idle. Absent in older reports. */
  fought?: boolean
}

/** The equipment slots, in the game's order. */
export const GEAR_SLOTS = ['main', 'off', 'head', 'chest', 'shoes', 'bag', 'cape', 'mount', 'potion', 'food'] as const
export type GearSlot = (typeof GEAR_SLOTS)[number]
/** The slots whose change is a swap worth showing (a new potion stack or a mount is not). */
const SWAP_SLOTS: GearSlot[] = ['main', 'off', 'head', 'chest', 'shoes', 'cape']

export interface GearSwap {
  /** ms from the battle's start (negative: before it, in the same stay in the map). */
  offsetMs: number
  slot: GearSlot
  /** Item unique names; null = the slot was empty. */
  from: string | null
  to: string | null
}

export interface EngagementReport {
  /** Several fights read as one: its zone's map, in BattleSummary.minimaps. */
  minimap?: number
  index: number
  start: string
  end: string
  durationSeconds: number
  opponents: string[]
  phases: PhaseReport[]
}

export interface PhaseReport {
  kind: PhaseKind
  /**
   * 'confirmed' = a signal of the session (a role someone set: key, skill) agreed with the burst. Roles
   * are only hints that may be wrong: the report never says whose signal it was.
   */
  confidence: 'confirmed' | 'auto'
  t: number
  at: string
  durationMs: number
  /** 1 = fresh drop, 2+ = re-drop wave right after the previous one; null for enemy-only phases. */
  wave: number | null
  attack: AttackReport | null
  defense: DefenseReport | null
}

export interface AttackReport {
  reference: Vec2 | null
  /** Several only for a split drop set manually. */
  spread80: number | null
  score: number | null
  /** The score as counts: right executions out of the graded ones; excused = cooldown/down/out of view (not counted). */
  good: number
  graded: number
  excused: number
  /** Another of our groups' drop (not our call's group, no call of ours): nobody is judged in it. */
  otherGroup?: boolean
  /** Enemy defensive skills around the drop: burned before it (bait worked) or up as it landed. */
  enemyDefenses: { name: string; guild: string; label: string; spell: string; offsetMs: number; timing: 'burned' | 'active' }[]
  /** Enemies knocked down / killed within 5 s of the drop landing. */
  followUp: {
    knockdowns: number
    kills: number
    /** Each enemy that fell, ms relative to the phase start (absent in older reports). */
    falls?: { name: string; type: 'death' | 'knockdown'; by: string | null; offsetMs: number }[]
  }
  enemiesHit: number
  damage: number
  /** The first CC landed alone before the bulk of the drop: who, with what, how long before (the drop is timed from the bulk). */
  earlyOpen?: { name: string; spell: string; leadMs: number }
  players: {
    name: string
    role: string
    roleLabel: string
    color: string
    status: AttackStatus
    /** ms relative to the phase start. */
    castMs: number | null
    effectMs: number | null
    spell: string | null
    targets: number
    damage: number
    reflected: number
    aim: Vec2 | null
    distanceToReference: number | null
    outlier: boolean
    directionErrorDeg: number | null
    wrongDirection: boolean
    targetOverlap: number | null
    cooldown: CooldownInfo | null
    /** Cooldown resets / rate buffs since the previous use of the drop skill (Assassin Hood…). */
    boosts: CooldownInfo['boosts']
    issues: string[]
    /** Did not drop: meters from the drop when it started, and how far they could have come (absent in older reports). */
    distance?: number | null
    reach?: Reach | null
  }[]
  /** CC and purges our players put on enemies around the drop (not the drop skills), ms from the phase start (absent in older reports). */
  setup?: { name: string; spell: string; castMs: number; effect: string; enemies: string[]; role: string | null; job?: string | null }[]
  /** Where the enemies were when the drop landed (absent in older reports). */
  enemies?: { name: string; guild: string; position: Vec2; approx: boolean; hitBy: number[]; fell: 'death' | 'knockdown' | null }[]
  /** Every skill each player of the drop used around it (their combo), ms from the phase start (absent in older reports). */
  combos?: Record<string, { spell: string; castMs: number }[]>
  /** Every big skill of ours in the drop, in the order it landed (absent in older reports). */
  sequence?: {
    name: string
    /** The comp role, null for allies outside it. */
    role: string | null
    roleLabel: string | null
    /** Allies with no drop role: their weapon's usual job (Suporte, Cura…); absent in older reports. */
    job?: string | null
    color: string | null
    spell: string
    /** ms relative to the phase start. */
    castMs: number
    effectMs: number | null
    damage: number
    enemies: number
    victims?: string[]
    aim?: Vec2 | null
    /** Radius (m) of the area the game draws for the skill (display only, names/spell-areas.json). */
    radius?: number | null
    /** The area's shape as the game draws it (circle, cone, line), and where the caster stood. */
    shape?: SpellShape | null
    from?: Vec2 | null
    /** Where its area was (circle center, middle of a cone/line), see DropUse.at. */
    at?: Vec2 | null
  }[]
}

export interface DefenseReport {
  enemies: { name: string; guild: string; spell: string; offsetMs: number }[]
  ourPlayersHit: number
  damageTaken: number
  groups: { role: string; label: string; required: number; together: number; ok: boolean }[]
  players: {
    name: string
    role: string
    roleLabel: string
    color: string
    status: DefenseStatus
    offsetMs: number | null
    spell: string | null
    cooldown: CooldownInfo | null
    issues: string[]
  }[]
  /** Allies hit by (or reacting to) the engage, and what they used to survive. offsetMs relative to the engage. */
  survival: {
    name: string
    hit: boolean
    damageTaken: number
    actions: { kind: SurvivalKind; spell: string; offsetMs: number }[]
    knockedDown: boolean
    died: boolean
    /** When they went down (relative to the engage) and who did it. Absent in older reports. */
    fall?: { offsetMs: number; type: 'death' | 'knockdown'; by: string | null } | null
    /** Who helped them (for the dead: in the seconds before). Absent in older reports. */
    helpedBy?: { name: string; healing: number; spells: string[] }[]
    /**
     * Each help on this ally in time order (offsets from the engage start); readyMs: when the helper's
     * skill had come off cooldown (null = ready all along). Absent in older reports.
     */
    helpTimeline?: {
      name: string
      spell: string
      offsetMs: number
      healing: number
      readyMs?: number | null
      /** The earliest the help could have come (ready and the ally hit), the helper's distance then and the skill's reach. */
      earliest?: { offsetMs: number; distance: number | null; reach: number } | null
    }[]
  }[]
  /** Who helped hold the engage: healing and support skills on the other allies. Absent in older reports. */
  help?: { name: string; healing: number; overheal: number; support: { spell: string; allies: number; offsetMs: number }[] }[]
  /** Who put CC on the enemies opening the engage while it opened; who could have (ready, in reach). Absent in older reports. */
  stoppers?: {
    did: { name: string; spell: string; offsetMs: number; enemies: string[] }[]
    could: { name: string; spell: string; distance: number; reach: number }[]
  }
  /** Start of the enemy engage relative to the phase's start (a trade opens with either side). Absent in older reports. */
  startOffsetMs?: number
  /** The enemy's side of the engage (offsets relative to its start). Absent in older reports. */
  enemyAttack?: {
    sequence: {
      name: string
      guild: string
      spell: string
      offsetMs: number
      damage: number
      allies: number
      victims?: string[]
      aim: Vec2 | null
      /** Radius (m) of the skill's area, when it has one. */
      radius?: number | null
      /** The area's shape (circle, cone, line) and where the enemy stood when casting. */
      shape?: SpellShape | null
      from?: Vec2 | null
      /** Where its area landed (a leap's area is where the enemy landed). Absent in older reports. */
      at?: Vec2 | null
    }[]
    byEnemy: { name: string; guild: string; damage: number; kills: number; spells: { spell: string; damage: number }[] }[]
    deaths: {
      name: string
      offsetMs: number
      by: string | null
      position?: Vec2 | null
      approx?: boolean
      sources: { name: string; spell: string; damage: number }[]
    }[]
    map: {
      allies?: { name: string; offsetMs: number; position: Vec2; outcome: 'died' | 'down' | 'alive' | 'other'; approx?: boolean }[]
      enemies?: { name: string; offsetMs: number; position: Vec2 }[]
      pulls: { name: string; victim: string; spell: string; offsetMs: number; from: Vec2; to: Vec2 }[]
    }
  }
}

export interface BattleAnalysis {
  report: BattleReport
  /** In-memory model, for callers that want more than the report (CLI preview, tests). */
  worlds: World[]
  evaluations: PhaseEvaluation[][][]
}

export interface AnalyzeOptions {
  /** Session callers (from the app's session or `--caller`). */
  callers?: CallerSetup[]
  /** Players whose skill/key marks defenses (session roles). */
  defenseCallers?: DefenseCallerSetup[]
  /** The other side's callers, when they recorded the same fight: their drop calls mark the engages we defend. */
  enemyCallers?: CallerSetup[]
}

export function battleKey(server: string | null, cluster: string | null): string {
  return `${server ?? '?'}|${cluster ?? '?'}`
}

/**
 * The fights of one map stay: its engagements grouped where the sides did not fight for `splitMs`. A group
 * with no phase and under 2 deaths (a lone death, a stray hit minutes away) is not a fight of its own: it
 * joins the nearest group. Indices into `engagements`, in order.
 */
export function fightGroups(engagements: Engagement[], world: World, splitMs: number): number[][] {
  const groups: number[][] = []
  engagements.forEach((e, i) => {
    const last = groups.at(-1)
    const prev = last ? (engagements[last.at(-1) as number] as Engagement) : null
    if (last && prev && e.start - prev.end < splitMs) last.push(i)
    else groups.push([i])
  })
  const deathsIn = (g: number[]) => {
    const a = (engagements[g[0] as number] as Engagement).start
    const b = (engagements[g.at(-1) as number] as Engagement).end
    return world.marks.filter((m) => m.type === 'death' && m.t >= a - 5000 && m.t <= b + 5000).length
  }
  const real = (g: number[]) => g.some((i) => (engagements[i] as Engagement).phases.length > 0) || deathsIn(g) >= 2
  // fold the groups that are not fights into their nearest neighbor, until none is left (or one group)
  for (let k = groups.findIndex((g) => !real(g)); k >= 0 && groups.length > 1; k = groups.findIndex((g) => !real(g))) {
    const g = groups[k] as number[]
    const start = (engagements[g[0] as number] as Engagement).start
    const end = (engagements[g.at(-1) as number] as Engagement).end
    const before = k > 0 ? start - (engagements[(groups[k - 1] as number[]).at(-1) as number] as Engagement).end : Number.POSITIVE_INFINITY
    const after =
      k < groups.length - 1 ? (engagements[(groups[k + 1] as number[])[0] as number] as Engagement).start - end : Number.POSITIVE_INFINITY
    if (before <= after) (groups[k - 1] as number[]).push(...g)
    else (groups[k + 1] as number[]).unshift(...g)
    groups.splice(k, 1)
  }
  return groups
}

export function analyzeBattles(segments: RecordingSegment[], gd: GameData, comp: Comp, options: AnalyzeOptions = {}): BattleAnalysis {
  const battles = mergeSegments(segments)
  const callers = options.callers ?? []
  const worlds: World[] = []
  const evaluations: PhaseEvaluation[][][] = []
  const summaries = battles.flatMap((battle) => {
    const world = buildWorld(battle, gd, comp)
    const key = battleKey(battle.server, battle.cluster)
    const calls = findCalls(battle, callers, options.defenseCallers ?? [], options.enemyCallers ?? [], { world, gd })
    const engagements = findEngagements(world, gd, comp, calls)
    const phases = engagements.flatMap((e) => e.phases)
    // drop calls confirm our drops; defense marks confirm the enemy engages we defended
    const attack = matchCalls(
      calls.filter((c) => c.kind === 'attack'),
      phases.flatMap((p) => (p.ours ? [p.ours.start] : [])),
    )
    const defense = matchCalls(
      calls.filter((c) => c.kind === 'defense'),
      phases.flatMap((p) => (p.theirs && !p.ours ? [p.theirs.start] : [])),
    )
    for (const p of phases) {
      p.call = p.ours ? (attack.byStart.get(p.ours.start) ?? null) : p.theirs ? (defense.byStart.get(p.theirs.start) ?? null) : null
    }
    const group = dropGroup(
      world,
      callers.map((c) => c.name),
    )
    const evaluated = engagements.map((e) => evaluateEngagement(e, world, gd, comp, group))
    blameLateGroups(
      evaluated.flat().flatMap((ev) => (ev.attack ? [ev.attack] : [])),
      comp,
    )
    // A "wave" without any reset is just the next drop.
    for (const ev of evaluated.flat()) {
      if (ev.phase.wave && ev.phase.wave > 1 && !ev.attack?.results.some((r) => r.boosts.length > 0)) ev.phase.wave = 1
    }
    // One map stay may hold several fights (no fighting between the sides for fightSplitSeconds): each
    // is its own battle, summarized on its slice of the stay's world (see sliceWorld).
    const fights = fightGroups(engagements, world, comp.detection.fightSplitSeconds * 1000)
    if (fights.length < 2) {
      worlds.push(world)
      evaluations.push(evaluated)
      return [summarize(world, engagements, evaluated, gd, comp, key, group)]
    }
    return fights.map((indices, i) => {
      const first = engagements[indices[0] as number] as Engagement
      const last = engagements[indices.at(-1) as number] as Engagement
      const prev = i > 0 ? (engagements[(fights[i - 1] as number[]).at(-1) as number] as Engagement) : null
      const next = i < fights.length - 1 ? (engagements[(fights[i + 1] as number[])[0] as number] as Engagement) : null
      // cut halfway through each quiet stretch; the first and last fights keep the stay's ends
      const from = prev ? Math.round((prev.end + first.start) / 2) : battle.start
      // windows never share an instant: one ends a millisecond before the next starts
      const to = next ? Math.round((last.end + next.start) / 2) - 1 : battle.end
      const slice = sliceWorld(world, from, to)
      const mine = indices.map((x) => engagements[x] as Engagement)
      const evals = indices.map((x) => evaluated[x] as PhaseEvaluation[])
      worlds.push(slice)
      evaluations.push(evals)
      return summarize(slice, mine, evals, gd, comp, `${key}#${i + 1}`, group)
    })
  })
  return {
    report: {
      format: REPORT_FORMAT,
      version: REPORT_VERSION,
      gameDataVersion: gd.version,
      comp: comp.name,
      battles: summaries,
      spellNames: spellNamesOf(summaries, gd),
      itemNames: itemNamesOf(summaries, gd),
    },
    worlds,
    evaluations,
  }
}

function enemyAttackReport(a: EnemyAttack, start: number, gd: GameData): NonNullable<DefenseReport['enemyAttack']> {
  const rel = (t: number) => Math.round(t - start)
  const round = (v: Vec2): Vec2 => [Math.round(v[0] * 10) / 10, Math.round(v[1] * 10) / 10]
  return {
    sequence: a.sequence.map((e) => ({
      name: e.player.name,
      guild: e.player.guild,
      spell: e.spell,
      offsetMs: rel(e.t),
      damage: Math.round(e.damage),
      allies: e.allies,
      victims: e.victims,
      aim: e.aim ? round(e.aim) : null,
      radius: gd.spellArea(e.spell),
      shape: gd.spellShape(e.spell),
      from: e.from ? round(e.from) : null,
      at: e.at ? round(e.at) : null,
    })),
    byEnemy: a.byEnemy.map((e) => ({
      name: e.player.name,
      guild: e.player.guild,
      damage: Math.round(e.damage),
      kills: e.kills,
      spells: e.spells.map((s) => ({ spell: s.spell, damage: Math.round(s.damage) })),
    })),
    deaths: a.deaths.map((d) => ({
      name: d.name,
      offsetMs: rel(d.t),
      by: d.by,
      position: d.position ? round(d.position) : null,
      approx: d.approx,
      sources: d.sources.map((s) => ({ ...s, damage: Math.round(s.damage) })),
    })),
    map: {
      allies: a.map.allies.map((x) => ({
        name: x.name,
        offsetMs: rel(x.t),
        position: round(x.position),
        outcome: x.outcome,
        approx: x.approx,
      })),
      enemies: a.map.enemies.map((x) => ({ name: x.name, offsetMs: rel(x.t), position: round(x.position) })),
      pulls: a.map.pulls.map(({ t, from, to, ...p }) => ({ ...p, offsetMs: rel(t), from: round(from), to: round(to) })),
    },
  }
}

/** The display names of the items in the players' gear and swaps. */
function itemNamesOf(summaries: BattleSummary[], gd: GameData): Record<string, string> {
  const names: Record<string, string> = {}
  const add = (id: string | null | undefined) => {
    if (!id || id in names) return
    names[id] = gd.itemLabel({ index: -1, uniqueName: id, name: id, base: id.replace(/^T\d_/, '').replace(/@\d$/, '') })
  }
  for (const b of summaries)
    for (const p of b.players) {
      // the weapon read from the casts when no gear was seen (shown in the Comps tab's tooltip)
      add(p.weaponId)
      for (const id of Object.values(p.gear ?? {})) add(id)
      for (const x of p.swaps ?? []) {
        add(x.from)
        add(x.to)
      }
      // what they took from the ground (the player's page lists it)
      for (const l of b.breakdowns?.[p.name]?.loot ?? []) add(l.item)
    }
  return names
}

/** The display names of the spells the report mentions (every `spell` field, at any depth). */
function spellNamesOf(value: unknown, gd: GameData): Record<string, string> {
  const names: Record<string, string> = {}
  const visit = (v: unknown): void => {
    if (Array.isArray(v)) for (const x of v) visit(x)
    else if (v && typeof v === 'object')
      for (const [k, x] of Object.entries(v)) {
        if (k === 'spell' && typeof x === 'string' && !(x in names)) {
          const label = gd.spellLabel(x)
          if (label !== x) names[x] = label
        } else if (k === 'loadout' && x && typeof x === 'object') {
          // the skills each player picked (the comps show them)
          for (const id of Object.values(x))
            if (typeof id === 'string' && !(id in names) && gd.spellLabel(id) !== id) names[id] = gd.spellLabel(id)
        } else visit(x)
      }
  }
  visit(value)
  return names
}

/** A guild with this many players in the fight fought: its idle players stay in the report. */
const FIGHTING_GUILD = 2

/**
 * Someone who took part in the fight: hurt or was hurt by the other side, healed, controlled or was
 * controlled, killed, died or went down. Idle players stay when their guild fought (summarize); the rest
 * only passed by (a lone ganker on a mount, a gatherer, a scout) and leave the report, its counts and comps.
 * One rule for every "who fought" (PlayerReport.fought; the page script counts a stretch the same way).
 */
export function inFight(m: Partial<PlayerMetrics> | undefined): boolean {
  return (
    m != null &&
    ((m.damageToPlayers ?? 0) > 0 ||
      (m.damageFromOpponents ?? 0) > 0 ||
      (m.healing ?? 0) + (m.overhealing ?? 0) > 0 ||
      (m.ccTotalSeconds ?? 0) > 0 ||
      (m.ccReceivedSeconds ?? 0) > 0 ||
      (m.kills ?? 0) + (m.deaths ?? 0) + (m.knockdowns ?? 0) + (m.knockedDown ?? 0) > 0)
  )
}

/** A group of the other side with this many players is a real part of it, even if it fought little. */
export const REAL_GROUP = 5

function summarize(
  world: World,
  engagements: ReturnType<typeof findEngagements>,
  evaluated: PhaseEvaluation[][],
  gd: GameData,
  comp: Comp,
  key: string,
  group: Set<string> | null = null,
): BattleSummary {
  const { battle } = world
  const at = (t: number) => new Date(t + battle.clockOffset).toISOString()
  // "visto" over the fighting (presence.ts), not the recordings' whole stay in the map
  const windows = fightWindows(world)
  const metrics = computeMetrics(world, gd, comp.detection.coverageWindowSeconds * 1000, windows)

  // who fought, and the guilds that fought (FIGHTING_GUILD of their players did something): an idle
  // player of such a guild stays (AFK in the middle of the fight is worth seeing); an idle one of a guild
  // that only passed by, or with no guild, is noise
  const active = new Set([...world.players.values()].filter((p) => inFight(metrics.get(p.name))).map((p) => p.name))
  const activeByGuild = new Map<string, number>()
  for (const p of world.players.values())
    if (p.guild && active.has(p.name)) activeByGuild.set(p.guild, (activeByGuild.get(p.guild) ?? 0) + 1)
  // in the score (falls): a death of ours known only from its message (never seen, no hit) was in the
  // header and not in the players' table
  const inScore = (p: Player) => (metrics.get(p.name)?.deaths ?? 0) + (metrics.get(p.name)?.kills ?? 0) > 0
  const stays = (p: Player) =>
    p.recorder != null ||
    active.has(p.name) ||
    inScore(p) ||
    (p.guild !== '' && (activeByGuild.get(p.guild) ?? 0) >= FIGHTING_GUILD) ||
    (p.friendly && group?.has(p.name) === true)
  const players = [...world.players.values()]
    .filter((p) => (p.seen.length > 0 || p.recorder != null || inScore(p)) && stays(p))
    .map((p) => playerReport(p, metrics.get(p.name), gd, battle))
    .sort((a, b) => Number(b.friendly) - Number(a.friendly) || b.metrics.damageToPlayers - a.metrics.damageToPlayers)

  const falls = fallsOf(world, at)
  const phaseReports = engagements.map((e, i) => ({
    // numbered within the fight (a fight cut from a longer stay starts at its own first)
    index: i,
    start: at(e.start),
    end: at(e.end),
    durationSeconds: Math.round((e.end - e.start) / 1000),
    opponents: e.opponents,
    phases: (evaluated[i] ?? []).map((ev) => phaseReport(ev, at, gd)),
  }))
  const style = fightStyles(world, gd, evaluated.flat())
  const fightSecs = windows.map(([a, b]): [number, number] => [
    Math.round((a - battle.start) / 100) / 10,
    Math.round((b - battle.start) / 100) / 10,
  ])
  return {
    key,
    server: battle.server,
    cluster: battle.cluster,
    clusterName: gd.clusterName(battle.cluster),
    minimap: gd.minimap(battle.cluster),
    start: at(battle.start),
    end: at(battle.end),
    durationSeconds: Math.round((battle.end - battle.start) / 1000),
    startT: battle.start,
    endT: battle.end,
    // a fight cut from a longer stay: only the recorders that were there (sliceWorld)
    recorders: battle.recorders
      .filter((r) => r.segments > 0)
      .map((r) => ({ name: r.name, segments: r.segments, ...(r.light ? { light: true as const } : {}) })),
    stats: battle.stats,
    damageTimeline: damageTimeline(world, TIMELINE_BUCKET_SECONDS),
    falls,
    score: battleScore({ falls, players }),
    singles: singleFalls(
      world,
      gd,
      engagements.flatMap((e) => e.phases),
      at,
    ),
    sides: sidesOf(world, metrics),
    breakdowns: playerBreakdowns(world, gd, comp.detection.coverageWindowSeconds * 1000, evaluated.flat(), metrics),
    fight: fightSecs,
    style,
    drops: battleDrops({ engagements: phaseReports, style }),
    pressure: brawlPressure({ style, fight: fightSecs }),
    // the call group's players in this fight (a fight cut from a longer stay may miss some)
    dropGroup: group
      ? {
          guilds: [
            ...new Set([...group].filter((n) => world.players.has(n)).map((n) => world.players.get(n)?.guild || '(sem guilda)')),
          ].sort(),
          players: [...group].filter((n) => world.players.has(n)).length,
        }
      : null,
    series: {
      ...seriesOf(world, gd, TIMELINE_BUCKET_SECONDS * 1000),
      active: Object.fromEntries(
        players.map((p) => {
          const player = world.players.get(p.name) as Player
          const spans = inFightOf(world, player, windows, comp.detection.coverageWindowSeconds * 1000).active
          return [
            p.name,
            spans.map(([a, b]): [number, number] => [Math.round((a - battle.start) / 100) / 10, Math.round((b - battle.start) / 100) / 10]),
          ]
        }),
      ),
    },
    players,
    engagements: phaseReports,
    coverage: battleCoverage({ players }),
    sideNames: battleSideNames({ players }),
    fightSpan: battleFightSpan({
      engagements: phaseReports,
      start: at(battle.start),
      end: at(battle.end),
      durationSeconds: Math.round((battle.end - battle.start) / 1000),
    }),
  }
}

const TIMELINE_BUCKET_SECONDS = 5

/** Columns of a player's slice in `BattleSeries.players` (after the slice index). */
export const SERIES_COLUMNS = [
  'damageToPlayers',
  'healing',
  'overhealing',
  'damageTaken',
  'ccTotalSeconds',
  'potions',
  'foods',
  'kills',
  'deaths',
  'pierceApplications',
  'pushesCaused',
  'damageFromOpponents',
  'ccReceivedSeconds',
] as const

export interface BattleSeries {
  sliceSeconds: number
  slices: number
  /** Per player: [slice, ...SERIES_COLUMNS] for every slice where they did something. */
  players: Record<string, number[][]>
  /** Per player: the slices in which some recorder saw them (a recorder that sent its whole recording: all). */
  seen: Record<string, number[]>
  /** Per side: [slice, purges, cleanses]. */
  sides: { ours: number[][]; theirs: number[][] }
  /**
   * Per player (either side): when they were in combat (breakdown.ts inFightOf), seconds from the start: the
   * role duel's time in combat, the same as the player's page "Na luta". Absent in older reports.
   */
  active?: Record<string, [number, number][]>
  /**
   * Who hit each enemy: `rows[enemy]` = [slice, index in `names`, damage]. What isn't here of their
   * damageTaken came from no player (mobs).
   */
  takenFrom?: { names: string[]; rows: Record<string, number[][]> }
}

export interface SideStats {
  /** Seconds of crowd control applied to the other side. */
  cc: number
  /** Buffs removed from the other side (Holy Dispel…). */
  purges: number
  /** Cleanses used (own or allies'). */
  cleanses: number
}

/**
 * Per side: CC applied, purges, cleanses. No "dismounted": DISMOUNTED_HOSTILE is a player getting off
 * their own mount in a PvP zone (none of 75 followed enemy damage in the 2026-11-29 session).
 */
function sidesOf(world: World, metrics: Map<string, PlayerMetrics>): { ours: SideStats; theirs: SideStats } {
  const empty = (): SideStats => ({ cc: 0, purges: 0, cleanses: 0 })
  const ours = empty()
  const theirs = empty()
  for (const p of world.players.values()) (p.friendly ? ours : theirs).cc += metrics.get(p.name)?.ccTotalSeconds ?? 0
  const uses = ownUses(world)
  for (const c of world.casts) {
    if (!uses.has(c)) continue
    // one use per cast, as the players' numbers and the Brawl tab count them (a cast's seq 0 repeats it)
    if (c.kind !== 'spell' || c.casterEntity?.kind !== 'player' || !c.spellInfo || (c.seq != null && c.seq <= 0)) continue
    const side = c.casterEntity.player.friendly ? ours : theirs
    const name = c.spellInfo.name
    // one skill can do both (Purifying Smoke cleanses allies and purges enemies)
    if (isPurge(name)) side.purges++
    if (isCleanse(name)) side.cleanses++
  }
  ours.cc = Math.round(ours.cc)
  theirs.cc = Math.round(theirs.cc)
  return { ours, theirs }
}

function seriesOf(world: World, gd: GameData, sliceMs: number): BattleSeries {
  const { start, end } = world.battle
  const slices = Math.max(1, Math.ceil((end - start + 1) / sliceMs))
  const slotOf = (t: number) => Math.min(slices - 1, Math.max(0, Math.floor((t - start) / sliceMs)))
  const players: Record<string, number[][]> = {}
  for (const [slot, byPlayer] of computeMetricSeries(world, gd, sliceMs)) {
    for (const [name, m] of byPlayer) {
      const row = SERIES_COLUMNS.map((c) =>
        c === 'ccTotalSeconds' || c === 'ccReceivedSeconds' ? Math.round(m[c] * 10) / 10 : Math.round(m[c]),
      )
      if (!row.some((v) => v !== 0)) continue
      const rows = players[name] ?? []
      rows.push([slot, ...row])
      players[name] = rows
    }
  }
  for (const rows of Object.values(players)) rows.sort((a, b) => (a[0] as number) - (b[0] as number))
  const seen: Record<string, number[]> = {}
  for (const p of world.players.values()) {
    // only the sightings of this battle (a fight cut from a longer stay: the others would clamp onto its edges)
    const mine = p.seen.filter((t) => t >= world.battle.start && t <= world.battle.end)
    seen[p.name] = sendsWhole(world, p) ? Array.from({ length: slices }, (_, i) => i) : [...new Set(mine.map(slotOf))].sort((a, b) => a - b)
  }
  const side = { ours: new Map<number, number[]>(), theirs: new Map<number, number[]>() }
  const uses = ownUses(world)
  for (const c of world.casts) {
    if (!uses.has(c)) continue
    if (c.kind !== 'spell' || c.casterEntity?.kind !== 'player' || !c.spellInfo || (c.seq != null && c.seq <= 0)) continue
    const name = c.spellInfo.name
    const purge = isPurge(name)
    const cleanse = isCleanse(name)
    if (!purge && !cleanse) continue
    const map = c.casterEntity.player.friendly ? side.ours : side.theirs
    const slot = slotOf(c.t)
    const row = map.get(slot) ?? [slot, 0, 0]
    if (purge) row[1] = (row[1] ?? 0) + 1
    if (cleanse) row[2] = (row[2] ?? 0) + 1
    map.set(slot, row)
  }
  const rows = (m: Map<number, number[]>) => [...m.values()].sort((a, b) => (a[0] as number) - (b[0] as number))
  return {
    sliceSeconds: sliceMs / 1000,
    slices,
    players,
    seen,
    sides: { ours: rows(side.ours), theirs: rows(side.theirs) },
    takenFrom: takenFromOf(world, slotOf),
  }
}

/** Every damage an enemy took from a player (reflect included, as in damageTaken), per slice and causer. */
function takenFromOf(world: World, slotOf: (t: number) => number): NonNullable<BattleSeries['takenFrom']> {
  const names: string[] = []
  const index = new Map<string, number>()
  const cells = new Map<string, Map<string, number[]>>()
  for (const h of world.hits) {
    if (h.change >= 0 || h.targetEntity?.kind !== 'player' || h.targetEntity.player.friendly) continue
    if (h.causerEntity?.kind !== 'player') continue
    const causer = h.causerEntity.player.name
    let i = index.get(causer)
    if (i == null) {
      i = names.length
      index.set(causer, i)
      names.push(causer)
    }
    const victim = h.targetEntity.player.name
    const byCell = cells.get(victim) ?? new Map<string, number[]>()
    cells.set(victim, byCell)
    const slot = slotOf(h.t)
    const key = `${slot}|${i}`
    const cell = byCell.get(key) ?? [slot, i, 0]
    cell[2] = (cell[2] as number) - h.change
    byCell.set(key, cell)
  }
  const rows: Record<string, number[][]> = {}
  for (const [victim, byCell] of cells) {
    rows[victim] = [...byCell.values()]
      .map((c) => [c[0] as number, c[1] as number, Math.round(c[2] as number)])
      .filter((c) => c[2])
      .sort((a, b) => (a[0] as number) - (b[0] as number))
  }
  return { names, rows }
}

/** Our deaths/knockdowns and our kills/knockdowns of enemies, each with who did it. */
function fallsOf(world: World, at: (t: number) => string): NonNullable<BattleSummary['falls']> {
  const out: NonNullable<BattleSummary['falls']> = []
  for (const m of world.marks) {
    if (m.type !== 'death' && m.type !== 'knockdown') continue
    const victim = m.victim?.kind === 'player' ? m.victim.player : m.victimName ? world.players.get(m.victimName) : undefined
    const by = m.by?.kind === 'player' ? m.by.player : m.byName ? world.players.get(m.byName) : undefined
    if (!victim) continue
    const ours = victim.friendly
    // enemies killing enemies (a third party) are not our fight
    if (!ours && !by?.friendly) continue
    out.push({
      offsetMs: Math.round(m.t - world.battle.start),
      at: at(m.t),
      type: m.type,
      ours,
      victim: victim.name,
      victimGuild: victim.guild,
      by: by?.name ?? (m.byName || null),
      byGuild: by?.guild ?? '',
    })
  }
  return out
}

function damageTimeline(world: World, bucketSeconds: number): BattleSummary['damageTimeline'] {
  const { start, end } = world.battle
  const size = Math.max(1, Math.ceil((end - start + 1) / (bucketSeconds * 1000)))
  const dealt = new Array<number>(size).fill(0)
  const taken = new Array<number>(size).fill(0)
  for (const h of world.hits) {
    if (h.change >= 0 || h.origin === 'reflect' || h.causerEntity?.kind !== 'player' || h.targetEntity?.kind !== 'player') continue
    const causer = h.causerEntity.player
    const target = h.targetEntity.player
    if (causer.friendly === target.friendly) continue
    const i = Math.min(size - 1, Math.floor((h.t - start) / (bucketSeconds * 1000)))
    if (causer.friendly) dealt[i] = (dealt[i] ?? 0) - h.change
    else taken[i] = (taken[i] ?? 0) - h.change
  }
  return { bucketSeconds, dealt: dealt.map(Math.round), taken: taken.map(Math.round) }
}

/** In-game key of each loadout slot. */
const SLOT_KEYS: [keyof typeof SLOTS, string][] = [
  ['Q', 'Q'],
  ['W', 'W'],
  ['E', 'E'],
  ['armor', 'R'],
  ['head', 'D'],
  ['shoes', 'F'],
  ['potion', '1'],
  ['food', '2'],
]

function playerReport(p: Player, metrics: PlayerMetrics | undefined, gd: GameData, battle: World['battle']): PlayerReport {
  const gear: Partial<Record<GearSlot, string>> = {}
  GEAR_SLOTS.forEach((slot, i) => {
    const item = p.equipment[i]
    if (item && !item.guessed) gear[slot] = item.uniqueName
  })
  const loadout: Record<string, string> = {}
  for (const [slot, key] of SLOT_KEYS) {
    const index = p.loadout[SLOTS[slot]]
    if (index != null && index > 0) loadout[key] = gd.spell(index).name
  }
  return {
    name: p.name,
    guild: p.guild,
    alliance: p.alliance,
    friendly: p.friendly,
    hasApp: p.recorder != null,
    weapon: p.equipment[0] ? gd.itemLabel(p.equipment[0]) : null,
    weaponId: p.equipment[0]?.uniqueName || null,
    weaponRole: playerRole(p.equipment[0]?.base),
    loadout,
    gear,
    swaps: swapsOf(p, gd, battle),
    attackRole: p.attackRole?.label ?? null,
    // every defense they hold (a tank's Guard Rune besides its armor): one player can do several jobs
    defenseRole: p.defenseRoles.map((r) => r.label).join(' + ') || null,
    metrics: metrics as PlayerMetrics,
    fought: inFight(metrics),
  }
}

/**
 * The gear a player changed while in the map: each update of theirs against the one before, on the
 * slots that matter in a fight. The stay only (a fight cut from a longer stay keeps its own window).
 */
function swapsOf(p: Player, gd: GameData, battle: World['battle']): GearSwap[] {
  const log = [...p.gearLog].sort((a, b) => a.t - b.t)
  const out: GearSwap[] = []
  const name = (i: number | undefined) => (i && i > 0 ? (gd.item(i)?.uniqueName ?? null) : null)
  for (let k = 1; k < log.length; k++) {
    const before = log[k - 1] as (typeof log)[number]
    const now = log[k] as (typeof log)[number]
    if (now.t < battle.start || now.t > battle.end) continue
    for (const slot of SWAP_SLOTS) {
      const i = GEAR_SLOTS.indexOf(slot)
      const from = name(before.equipment[i]),
        to = name(now.equipment[i])
      if (from !== to) out.push({ offsetMs: Math.round(now.t - battle.start), slot, from, to })
    }
  }
  return out
}

function phaseReport({ phase, attack, defense }: PhaseEvaluation, at: (t: number) => string, gd: GameData): PhaseReport {
  const rel = (t: number | null) => (t == null ? null : Math.round(t - phase.start))
  return {
    kind: phase.kind,
    confidence: phase.call ? 'confirmed' : 'auto',
    t: phase.start,
    at: at(phase.start),
    durationMs: Math.round(phase.end - phase.start),
    wave: phase.wave,
    attack: attack && {
      reference: attack.reference,
      spread80: attack.spread80,
      score: attack.score,
      good: attack.good,
      graded: attack.graded,
      excused: attack.excused,
      ...(attack.otherGroup ? { otherGroup: true } : {}),
      enemyDefenses: attack.enemyDefenses.map((d) => ({ ...d, offsetMs: Math.round(d.offsetMs) })),
      followUp: {
        knockdowns: attack.followUp.knockdowns,
        kills: attack.followUp.kills,
        falls: attack.followUp.falls.map((f) => ({ name: f.name, type: f.type, by: f.by, offsetMs: Math.round(f.t - phase.start) })),
      },
      enemiesHit: attack.enemiesHit,
      damage: Math.round(attack.damage),
      ...(attack.earlyOpen
        ? { earlyOpen: { name: attack.earlyOpen.player.name, spell: attack.earlyOpen.spell, leadMs: Math.round(attack.earlyOpen.leadMs) } }
        : {}),
      players: attack.results.map((r) => ({
        name: r.player.name,
        role: r.role.id,
        roleLabel: r.role.label,
        color: r.role.color,
        status: r.status,
        castMs: rel(r.castT),
        effectMs: rel(r.effectT),
        spell: r.spell,
        targets: r.targets,
        damage: Math.round(r.damage),
        reflected: Math.round(r.reflected),
        aim: r.aim,
        distanceToReference: r.distanceToReference,
        outlier: r.outlier,
        directionErrorDeg: r.directionErrorDeg,
        wrongDirection: r.wrongDirection,
        targetOverlap: r.targetOverlap,
        cooldown: r.cooldown,
        boosts: r.boosts,
        issues: r.issues,
        // to 0.1 m: rounded apart, 16.6 m away and 17.4 m of reach would both read "17 m"
        distance: r.distance == null ? null : Math.round(r.distance * 10) / 10,
        reach: r.reach && {
          ...r.reach,
          total: Math.round(r.reach.total * 10) / 10,
          walk: Math.round(r.reach.walk),
          boots: Math.round(r.reach.boots),
        },
      })),
      enemies: attack.enemies,
      setup: attack.setup.map((x) => ({
        name: x.player.name,
        spell: x.spell,
        castMs: Math.round(x.t - phase.start),
        effect: x.effect,
        enemies: x.enemies,
        role: x.player.attackRole?.label ?? null,
        job: jobOf(x.player),
      })),
      combos: Object.fromEntries(
        [...attack.combos].map(([name, list]) => [name, list.map((c) => ({ spell: c.spell, castMs: Math.round(c.t - phase.start) }))]),
      ),
      sequence: attack.sequence.map((x) => ({
        name: x.player.name,
        role: x.player.attackRole?.id ?? null,
        roleLabel: x.player.attackRole?.label ?? null,
        job: jobOf(x.player),
        color: x.player.attackRole?.color ?? null,
        spell: x.spell,
        castMs: Math.round(x.castT - phase.start),
        effectMs: x.effectT == null ? null : Math.round(x.effectT - phase.start),
        damage: Math.round(x.damage),
        enemies: x.enemies,
        victims: x.victims,
        aim: x.aim,
        radius: gd.spellArea(x.spell),
        shape: gd.spellShape(x.spell),
        from: x.from,
        at: x.at,
      })),
    },
    defense: defense && {
      enemies: defense.enemies.map((e) => ({
        name: e.name,
        guild: e.guild,
        spell: e.spell,
        offsetMs: Math.round(e.t - defense.enemyStart),
      })),
      ourPlayersHit: defense.ourPlayersHit,
      damageTaken: Math.round(defense.damageTaken),
      groups: defense.groups,
      players: defense.results.map((r) => ({
        name: r.player.name,
        role: r.role.id,
        roleLabel: r.role.label,
        color: r.role.color,
        status: r.status,
        offsetMs: r.offsetMs,
        spell: r.spell,
        cooldown: r.cooldown,
        issues: r.issues,
      })),
      survival: defense.survival.map((s) => ({
        name: s.player.name,
        hit: s.hit,
        damageTaken: Math.round(s.damageTaken),
        actions: s.actions.map((a) => ({ kind: a.kind, spell: a.spell, offsetMs: Math.round(a.t - defense.enemyStart) })),
        knockedDown: s.knockedDown,
        died: s.died,
        fall: s.fall ? { offsetMs: Math.round(s.fall.t - defense.enemyStart), type: s.fall.type, by: s.fall.by } : null,
        helpedBy: (defense.help.received.get(s.player.name) ?? []).map((r) => ({ ...r, healing: Math.round(r.healing) })),
        helpTimeline: (defense.help.timeline.get(s.player.name) ?? []).map((e) => ({
          name: e.name,
          spell: e.spell,
          offsetMs: Math.round(e.t - defense.enemyStart),
          healing: Math.round(e.healing),
          readyMs: e.readyAt == null ? null : Math.round(e.readyAt - defense.enemyStart),
          earliest: e.earliest && {
            offsetMs: Math.round(e.earliest.t - defense.enemyStart),
            distance: e.earliest.distance == null ? null : Math.round(e.earliest.distance * 10) / 10,
            reach: Math.round(e.earliest.reach * 10) / 10,
          },
        })),
      })),
      stoppers: {
        did: defense.stoppers.did.map((x) => ({
          name: x.player.name,
          spell: x.spell,
          offsetMs: Math.round(x.t - defense.enemyStart),
          enemies: x.enemies,
        })),
        could: defense.stoppers.could.map((x) => ({
          name: x.player.name,
          spell: x.spell,
          distance: Math.round(x.distance * 10) / 10,
          reach: Math.round(x.reach * 10) / 10,
        })),
      },
      help: defense.help.helpers.map((h) => ({
        name: h.player.name,
        healing: Math.round(h.healing),
        overheal: Math.round(h.overheal),
        support: h.support.map((x) => ({ spell: x.spell, allies: x.allies, offsetMs: Math.round(x.t - defense.enemyStart) })),
      })),
      startOffsetMs: Math.round(defense.enemyStart - phase.start),
      enemyAttack: enemyAttackReport(defense.attack, defense.enemyStart, gd),
    },
  }
}

/** The usual job of an ally with no drop role (a healer's or a support's skill in the drop), else null. */
const jobOf = (p: Player): PlayerRole | null => {
  if (p.attackRole) return null
  const base = p.equipment[0]?.base
  if (!base) return UNSEEN_WEAPON
  // a damage dealer outside an old custom comp stays "fora da comp" (the report's fallback)
  const job = weaponRole(base)
  return job === 'Cura' || job === 'Suporte' ? job : null
}
