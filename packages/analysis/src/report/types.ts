// The report's shapes: a battle report, its summaries, players, phases and per-slice series (JSON-serializable).

import type { Vec2 } from '@ang/albion'
import type { Minimap, SpellShape } from '@ang/game-data'
import type { PlayerBreakdown } from '../breakdown'
import type { CallerSetup, DefenseCallerSetup } from '../calls'
import type { CooldownInfo } from '../cooldown'
import type { AttackStatus, DefenseStatus, PhaseEvaluation, SurvivalKind } from '../evaluate'
import type { AccountOf, Battle } from '../merge'
import type { PlayerMetrics } from '../metrics'
import type { PhaseKind } from '../phases'
import type { Reach } from '../reach'
import type { REPORT_FORMAT, REPORT_VERSION } from '../report'
import type { MountedRetreat } from '../retreats'
import type { PhaseFeats } from '../side-feats'
import type { SingleFall } from '../singles'
import type { DeclaredMark, StyleReport } from '../styles'
import type { BattleScore, DropTally, FightSpan, Pressure, Unseen } from '../totals'
import type { PlayerRole } from '../weapon-roles'
import type { World } from '../world'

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
  /** Our side's players and verdicts with no data (totals.ts battleUnseen): read it with unseenOf. Absent in older reports. */
  unseen?: Unseen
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
  /**
   * Our mounted retreats with one of ours dead on foot after them (retreats.ts mountedRetreats): a fact, never a verdict.
   * Absent in older reports.
   */
  retreats?: MountedRetreat[]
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
  /** The fight's own fighting span (totals.ts fightSpanOf), without the stretch's padding. Absent in older reports. */
  fightSeconds?: number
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
  /**
   * The job they did (world.ts fightingRole): the role the weapon usually plays in a ZvZ (weapon-roles.ts), 'Montaria
   * de batalha' when a battle mount was it, 'Arma não vista' when nobody saw the weapon. Absent in older reports.
   */
  weaponRole?: PlayerRole
  /** Spell unique name per key (Q, W, E, R chest, D head, F shoes, 1 potion, 2 food), as seen. Absent in older reports. */
  loadout?: Record<string, string>
  /** The gear they fought with, item unique name per slot (only the slots seen). Absent in older reports. */
  gear?: Partial<Record<GearSlot, string>>
  /** Gear changed while in the map (weapon, off hand, armor, cape), in time order. Absent in older reports. */
  swaps?: GearSwap[]
  /**
   * What their battle mount (Tower Chariot, Juggernaut…) did in the fight: the mount's unique name (itemNames) and its
   * spells with how many times each was cast, most used first (world.ts battleMountWork); several fights read as one with
   * another mount too: its uses name it (`mount`). Absent when they cast none,
   * and in older reports.
   */
  battleMount?: { mount: string; uses: { spell: string; count: number; mount?: string }[] }
  attackRole: string | null
  defenseRole: string | null
  metrics: PlayerMetrics
  /** Took part in the fight (inFight); false: stayed for their guild, idle. Absent in older reports. */
  fought?: boolean
}

/** The equipment slots, in the game's order. */
export const GEAR_SLOTS = ['main', 'off', 'head', 'chest', 'shoes', 'bag', 'cape', 'mount', 'potion', 'food'] as const
export type GearSlot = (typeof GEAR_SLOTS)[number]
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
  /** An alliance fight's drop: the guild of ours (front) whose drop it is (phases.ts frontsOf). Absent with one front, and in older reports. */
  front?: string
  /** A few of a front's own damage in another front's drop (a solo bomb, phases.ts splitFronts): shown, no drop. */
  few?: true
  /** The silences that took and the Demon Armors' reflect in the phase, both sides (side-feats.ts). Absent in older reports and when none. */
  feats?: PhaseFeats
  attack: AttackReport | null
  defense: DefenseReport | null
}

export interface AttackReport {
  reference: Vec2 | null
  /** Several only for a split drop set manually. */
  spread80: number | null
  /** The same for the drop's synced core alone (evaluate attack.ts coreSpread); absent without a core or in older reports. */
  coreSpread80?: number | null
  score: number | null
  /** The score as counts: right executions out of the graded ones; excused = cooldown/down/out of view (not counted). */
  good: number
  graded: number
  excused: number
  /** Another of our groups' drop (not our call's group, no call of ours): nobody is judged in it. */
  otherGroup?: boolean
  /** A burst that was no drop (not synced, no call): its damage shows, nobody is judged. Absent in older reports. */
  burst?: boolean
  /**
   * A drop spent on nothing: the judged group's drop skills at one spot, no enemy player hurt (a `burst` too: nobody
   * judged). Its group is `synced`. Absent in older reports.
   */
  empty?: true
  /** A synced drop's group: who dropped together in it. Absent in older reports (and in bursts). */
  synced?: string[]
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
    /** Did not drop, position unseen, but hit this enemy of the drop during it: close, proven (absent in older reports). */
    near?: string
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
    /** From the engage's landing (landedOffsetMs), or from the CC a cleanse answered. */
    offsetMs: number | null
    /** The use on the engage's timeline (from its first skill). Absent in older reports. */
    atMs?: number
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
  /**
   * When their engage landed, relative to its start (its first skill): a poke opens the engage seconds before the dive,
   * and the defenses' offsetMs count from the landing. Absent in older reports (0).
   */
  landedOffsetMs?: number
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
  /** The account that uploaded each segment (the server's record): with the character, the recorder (merge.ts). */
  accountOf?: AccountOf
  /** What each sender of our side marked when sending the fight (a clue for the style, styles.ts). */
  declared?: DeclaredMark[]
}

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
   * Per player (either side) who lost a second or more of damage time to an enemy's damage cut (damage-down.ts
   * fightDamageCut): the seconds lost over the fight, and each stretch under a cut [from, to, cut] in seconds from the
   * start. The role duel divides both sides' damage per minute by it (a stretch: damageLostIn). Absent in older reports.
   */
  damageCut?: Record<string, { lostS: number; lost: [number, number, number][] }>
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
