// A phase's grades: the statuses, and what the attack and the defense evaluations hold.

import type { Vec2 } from '@ang/albion'
import type { AttackRole, DefenseRole } from '../comp'
import type { CooldownInfo } from '../cooldown'
import type { DefenseHelp } from '../defense-help'
import type { EnemyAttack } from '../enemy-attack'
import type { Phase } from '../phases'
import type { Reach } from '../reach'
import type { Player } from '../world'

/**
 * dead: died and not back yet. mounted: still riding in. battleMount: fighting on a battle mount (its spells, not the
 * weapon's). support: a support weapon that was cleansing or
 * shielding allies in the drop instead. unseenHit: used, aimed where no recorder could see the hits.
 * unplaced: did not use it, ready, but nobody saw where they were (in reach or not): not graded. otherPack: a CC of
 * the drop's role that landed seconds late on enemies the drop never hit (another pack): shown apart, not graded.
 * froze: a Time Freeze on enemies in our drop that nothing of the group landed on, frozen or as they thawed.
 */
export type AttackStatus =
  | 'ok'
  | 'late'
  | 'early'
  | 'missed'
  | 'notUsed'
  | 'unplaced'
  | 'cooldown'
  | 'maybeCooldown'
  | 'down'
  | 'dead'
  | 'mounted'
  | 'battleMount'
  | 'support'
  | 'unseenHit'
  | 'uncovered'
  | 'far'
  | 'elsewhere'
  | 'peel'
  | 'pick'
  | 'otherPack'
  | 'froze'
  | 'interrupted'
  | 'controlled'
  | 'anchor'
  | 'calm'
/**
 * calm: not used in an engage that put no one in danger (nobody fell nor dropped under half health). unplaced: seen
 * acting, but no event placed them near the engage, which caught few of the group: in reach or not is unknown.
 */
export type DefenseStatus =
  | 'ok'
  | 'late'
  | 'early'
  | 'notUsed'
  | 'cooldown'
  | 'maybeCooldown'
  | 'down'
  | 'dead'
  | 'mounted'
  | 'battleMount'
  | 'uncovered'
  | 'unplaced'
  | 'far'
  | 'calm'
  | 'interrupted'
  | 'controlled'
  | 'usedLater'
  | 'form'

/** Statuses that are not the player's fault: excluded from the score (and counted as excused; tally; the page script gets the list). */
export const NOT_GRADED: ReadonlySet<string> = new Set([
  'anchor',
  'uncovered',
  'down',
  'dead',
  'mounted',
  'battleMount',
  'form',
  'support',
  'unseenHit',
  'unplaced',
  'cooldown',
  'maybeCooldown',
  'far',
  'elsewhere',
  'calm',
  'peel',
  'pick',
  'otherPack',
  'froze',
  'interrupted',
  'controlled',
  'usedLater',
])

/**
 * Verdicts with no data behind them: the player out of every recorder's view (uncovered), or seen but their
 * position (unplaced) or their hit (unseenHit) not. The game sends only the recorder's own position; another
 * player's comes from an event that places them (a skill aimed at them, a push), so a player seen the whole fight
 * (coverage 100%) can still have no position at a drop. Never judged; counted and shown (the user's decision, 2026-12-10: "not seen" in plain sight, to get
 * more people recording).
 */
export const NO_DATA: ReadonlySet<string> = new Set(['uncovered', 'unplaced', 'unseenHit'])

/** About how far around a recorder the game sends what happens: what one recorder sees. */
export const VIEW_METERS = 40

export interface AttackResult {
  player: Player
  role: AttackRole
  status: AttackStatus
  castT: number | null
  effectT: number | null
  spell: string | null
  targets: number
  damage: number
  reflected: number
  issues: string[]
  /** Where the skill was aimed (world position), when the cast was seen. */
  aim: Vec2 | null
  distanceToReference: number | null
  outlier: boolean
  /** Angle between the aim and the reference as seen from the caster (directional skills only). */
  directionErrorDeg: number | null
  wrongDirection: boolean
  /** Share of this player's targets that the anchor (or the rest of the drop) also hit. */
  targetOverlap: number | null
  /** For players who did not use the skill: was it ready? */
  cooldown: CooldownInfo | null
  /** Cooldown resets / rate buffs since the previous use of the drop skill (Assassin Hood, Royal Jacket…). */
  boosts: CooldownInfo['boosts']
  /**
   * Landed ahead of the previous group (its role id), by effect and by cast: not marked here, the battle pass
   * (blameLateGroups) blames this player only when their group ran early against its own usual timing.
   */
  behind: string | null
  /** Late only for landing after the next group (its role id): taken back when that group was the one that ran early. */
  orderLate?: string | null
  /** Players who did not drop: how far from the drop they were when it started, and how far they could have come. */
  distance: number | null
  reach: Reach | null
  /** Did not drop, position unseen, but hit this enemy of the drop during it: close, proven ("Não usou"). */
  near?: string
  /**
   * Another skill's CC that was not the drop's own (a W pull, no E): the E's verdict to take if it lands late
   * (gradeTiming). Internal: removed once graded, never in a report.
   */
  fallback?: { result: AttackResult | null; label: string; enemies: number }
  /** It landed only through what the skill leaves landing (MajorAction.lingering): timed by its press (timedAt). */
  lingering?: boolean
}

export interface AttackEvaluation {
  anchor: number | null
  reference: Vec2 | null
  /** Radius (m) around the reference containing 80% of the aims. */
  spread80: number | null
  /**
   * The same over the drop's core only (coreSpread): the players of its biggest synced core (phases.ts syncedCores); null
   * when the drop has no core. A drop lands its core in one spot; a straggler or a first wave elsewhere is no part of it
   * (2026-12-20 audit: 9 E with the 3 CCs in 1,5 s read "rajada sem drop" by a whole-phase spread of 27 m).
   */
  coreSpread80: number | null
  results: AttackResult[]
  /** Share of graded players on time, in order and on target; null when nobody could be graded. */
  score: number | null
  /** Another of our groups' drop (not the call's group, no call of ours): nobody judged (evaluate.ts judgeDrops). */
  otherGroup?: boolean
  /**
   * A burst of ours that was no drop: not synced (styles.ts readDrops) nor confirmed by a call, or a fight too
   * small to read. Its damage shows, nobody is judged in it (judgeDrops).
   */
  burst?: boolean
  /** A drop spent on nothing (phases.ts emptyDrops, a `burst` too): who dropped together shows (`synced`), nobody judged. */
  empty?: boolean
  /** A synced drop: who dropped together in it (the drop's group, the "Grupo junto" of the page). */
  synced?: string[]
  /** The score as counts: right executions of the graded ones, and how many were not graded (cooldown, down, out of view). */
  good: number
  graded: number
  excused: number
  /**
   * Enemy defensive skills (the comp's defense roles, worn by them) around our drop: burned before it
   * (bait worked, the drop met an open target) or used as it landed (it hit a defense).
   */
  enemyDefenses: EnemyDefense[]
  /** What the drop converted into within FOLLOW_UP_MS: enemies knocked down and killed (unique names). */
  followUp: { knockdowns: number; kills: number; falls: { name: string; type: 'death' | 'knockdown'; t: number; by: string | null }[] }
  enemiesHit: number
  damage: number
  /** Every big skill of ours in the drop, in the order it landed (players outside the comp too). */
  sequence: DropUse[]
  /** Where the enemies were when the drop landed: hit by it or not, fell after it. */
  enemies: DropEnemy[]
  /** Crowd control and purges on the enemies around the drop, from skills other than the drop skills. */
  setup: DropSetup[]
  /**
   * Every skill each player of the drop used around it (Q, W, armor, helmet, boots, potion…), in
   * time order: the whole combo before and after their drop skill. Per player name.
   */
  combos: Map<string, { spell: string; t: number }[]>
  /**
   * The first CC landed long before the bulk of the drop (a tank opening alone): the drop is timed from the
   * bulk, and this says who opened and how long before it.
   */
  earlyOpen?: { player: Player; spell: string; leadMs: number }
}

export interface DropEnemy {
  name: string
  guild: string
  position: Vec2
  /** No position seen: placed where the skill that hit them was aimed. */
  approx: boolean
  /** Numbers (1-based, in `sequence`) of our uses that hit them. */
  hitBy: number[]
  fell: 'death' | 'knockdown' | null
}

export interface DropUse {
  player: Player
  spell: string
  castT: number
  /** First hit on an enemy; null = no hit seen. */
  effectT: number | null
  /** Damage of this use on enemy players (its hits within SEQUENCE_HIT_MS). */
  damage: number
  enemies: number
  /** Enemy players it hit (damage or a landed effect seen). */
  victims: string[]
  /** Where it was aimed (ground skills), when the cast was seen. */
  aim: Vec2 | null
  /** Where the caster was when casting (cones and lines start there), when seen. */
  from: Vec2 | null
  /**
   * Where its area was: a circle's center (at the aim, or on the caster for skills around them), the
   * middle of a cone or a line (they start on the caster and only take their direction from the aim:
   * the aim is the cursor). The aim when the shape or the caster's position is unknown.
   */
  at: Vec2 | null
}

export interface EnemyDefense {
  name: string
  guild: string
  label: string
  spell: string
  /** Cast time - our first effect (ms): negative = before the drop landed. */
  offsetMs: number
  /** 'burned': used and over before the drop; 'active': up when the drop landed. */
  timing: 'burned' | 'active'
}

export interface DefenseResult {
  player: Player
  role: DefenseRole
  status: DefenseStatus
  castT: number | null
  /** castT - enemy burst start (ms). */
  offsetMs: number | null
  spell: string | null
  issues: string[]
  cooldown: CooldownInfo | null
}

export type SurvivalKind = 'potion' | 'armor' | 'head' | 'shoes' | 'food'

/** What each ally did to survive an enemy engage (potion, armor/helmet/boots skills…). */
export interface SurvivalEntry {
  player: Player
  hit: boolean
  damageTaken: number
  actions: { kind: SurvivalKind; spell: string; t: number }[]
  knockedDown: boolean
  died: boolean
  /**
   * In danger in it: went down, or their health seen under DANGER_HP (70%) from their hits. A few hits of ~100 ask no
   * reaction (2026-12-24 audit A-24-7: "atingido em 16 engages" for a healer who lost 73-460 in 12 of them).
   */
  pressed: boolean
  /** When they went down (death, else knockdown) and who did it, if seen. */
  fall: { t: number; type: 'death' | 'knockdown'; by: string | null } | null
}

export interface DefenseEvaluation {
  enemyStart: number
  /** When their engage landed (phases.ts landingOf; `enemyStart` when not known): defense offsets count from it. */
  enemyLanded: number
  enemies: { name: string; guild: string; spell: string; t: number }[]
  ourPlayersHit: number
  damageTaken: number
  results: DefenseResult[]
  groups: { role: string; label: string; required: number; together: number; ok: boolean }[]
  survival: SurvivalEntry[]
  /** The end of the window the reactions (survival) are counted in: the burst's end + ENGAGE_AFTER_MS, or the next engage. */
  survivalUntil: number
  /** Our side's help: healing and support skills on the others, and who helped each ally hit. */
  help: DefenseHelp
  /** The enemy's side of the engage: order, damage, what killed our dead, where. */
  attack: EnemyAttack
  /** Who put crowd control on the enemies opening the engage in time, and who could have (in reach, ready). */
  stoppers: EngageStoppers
}

export interface EngageStoppers {
  /** Our players whose CC landed on the engage's casters while it opened. */
  did: { player: Player; spell: string; t: number; enemies: string[] }[]
  /** Front-line players with a CC skill ready and an enemy opening the engage within reach (skill + area + on foot + boots) who did not use it. */
  could: { player: Player; spell: string; distance: number; reach: number }[]
}

export interface PhaseEvaluation {
  phase: Phase
  attack: AttackEvaluation | null
  defense: DefenseEvaluation | null
}

export interface DropSetup {
  player: Player
  /** The caster's skill (its loadout name). */
  spell: string
  /** First time it landed on an enemy. */
  t: number
  /** What it did: a crowd control type (stun, root, silence, knockback, pull…) or 'purge'. */
  effect: string
  enemies: string[]
}
