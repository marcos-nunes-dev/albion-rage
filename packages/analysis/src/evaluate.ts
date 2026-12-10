// Grades each phase against the composition:
//  - attack/counter/trade (our burst): role order, timing against the anchor (the comp's anchorRole),
//    and where/at whom each skill landed (spatial);
//  - defense/trade (their burst): did our defensive roles react inside their window, together?
// Every player of the relevant roles who was in the engagement gets a status, so nobody is
// silently missing: ok | late | early | missed (used, no effect) | notUsed | uncovered (no recorder
// saw them, so we cannot tell) | anchor.

import { median, type Vec2 } from '@ang/albion'
import type { GameData } from '@ang/game-data'
import { isCleanse, isPurge } from './cleanse'
import { type AttackRole, type Comp, type DefenseRole, ENGAGE_SPELLS, type Role, SLOTS } from './comp'
import { type CooldownInfo, cooldownAt, describeCooldown } from './cooldown'
import { type DefenseHelp, defenseHelp } from './defense-help'
import { protectsTeam } from './defense-scope'
import { castOrigin, type EnemyAttack, enemyAttack, positions, trackPositionAt as trackAt } from './enemy-attack'
import type { Burst, Engagement, MajorAction, Phase } from './phases'
import { covered } from './presence'
import { dropReach, type Reach } from './reach'
import { anyBetween, areaCenter, between, consumableUse, damages, inFamily, loadoutRoot } from './util'

export { areaCenter }

import { weaponRole } from './weapon-roles'
import {
  armedAt,
  type Cast,
  deadAt,
  dropSpells,
  isDropSpell,
  isOwnDropCast,
  mountedAt,
  type Player,
  parentCasts,
  positionAt,
  type World,
} from './world'

/**
 * dead: died and not back yet. mounted: still riding in. support: a support weapon that was cleansing or
 * shielding allies in the drop instead. unseenHit: used, aimed where no recorder could see the hits.
 */
export type AttackStatus =
  | 'ok'
  | 'late'
  | 'early'
  | 'missed'
  | 'notUsed'
  | 'cooldown'
  | 'maybeCooldown'
  | 'down'
  | 'dead'
  | 'mounted'
  | 'support'
  | 'unseenHit'
  | 'uncovered'
  | 'far'
  | 'anchor'
/** calm: not used in an engage that put no one in danger (nobody fell nor dropped under half health). */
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
  | 'uncovered'
  | 'far'
  | 'calm'

/** Statuses that are not the player's fault: excluded from the score (and counted as excused; tally; the page script gets the list). */
export const NOT_GRADED: ReadonlySet<string> = new Set([
  'anchor',
  'uncovered',
  'down',
  'dead',
  'mounted',
  'support',
  'unseenHit',
  'cooldown',
  'maybeCooldown',
  'far',
  'calm',
])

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
  /** Set when the only fault is landing before the previous group (its role id): that group may be the late one. */
  behind: string | null
  /** Players who did not drop: how far from the drop they were when it started, and how far they could have come. */
  distance: number | null
  reach: Reach | null
}

export interface AttackEvaluation {
  anchor: number | null
  reference: Vec2 | null
  /** Radius (m) around the reference containing 80% of the aims. */
  spread80: number | null
  results: AttackResult[]
  /** Share of graded players on time, in order and on target; null when nobody could be graded. */
  score: number | null
  /** Another of our groups' drop (not the call's group, no call of ours): nobody judged (evaluateEngagement). */
  otherGroup?: boolean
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
  /** When they went down (death, else knockdown) and who did it, if seen. */
  fall: { t: number; type: 'death' | 'knockdown'; by: string | null } | null
}

export interface DefenseEvaluation {
  enemyStart: number
  enemies: { name: string; guild: string; spell: string; t: number }[]
  ourPlayersHit: number
  damageTaken: number
  results: DefenseResult[]
  groups: { role: string; label: string; required: number; together: number; ok: boolean }[]
  survival: SurvivalEntry[]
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

/** An enemy engage that struck this share of the judged group caught the whole group. */
const GROUP_CAUGHT = 0.25

/** Players of the call's group in a burst for it to be the group's drop. */
const GROUP_IN_DROP = 2

/**
 * `dropGroup`: the players our calls are for (dropGroup below); the drops and the reactions to enemy
 * engages judge only them. The others still count in the phase (damage, deaths, survival, who held the engage).
 */
export function evaluateEngagement(
  engagement: Engagement,
  world: World,
  gd: GameData,
  comp: Comp,
  dropGroup: Set<string> | null = null,
): PhaseEvaluation[] {
  const present = playersIn(engagement, world)
  const onCall = dropGroup ? present.filter((p) => dropGroup.has(p.name)) : present
  // a burst by another of our groups (another guild's drop, a brawl push) is not our call's drop: the
  // group is not judged on it, unless a call of ours confirms it or the group took part
  const ofGroup = (burst: Burst) =>
    !dropGroup || new Set(burst.actions.filter((a) => dropGroup.has(a.player.name)).map((a) => a.player.name)).size >= GROUP_IN_DROP
  const enemyStarts = engagement.phases.flatMap((p) => (p.theirs ? [p.theirs.start] : []))
  return engagement.phases.map((phase) => ({
    phase,
    attack: phase.ours
      ? phase.call || ofGroup(phase.ours)
        ? evaluateAttack(phase.ours, onCall, world, gd, comp)
        : { ...evaluateAttack(phase.ours, [], world, gd, comp), otherGroup: true }
      : null,
    defense: phase.theirs
      ? evaluateDefense(phase.theirs, present, onCall, world, gd, comp, enemyStarts.find((t) => t > (phase.theirs as Burst).start) ?? null)
      : null,
  }))
}

/**
 * Who plays on our calls when our side is several guilds (an alliance, allies joining): the recorders'
 * parties, and the guilds of the recorders and of the callers. A caller's call is for their group,
 * never for a whole alliance of 100+. Null (everyone) when that tells nothing apart.
 */
export function dropGroup(world: World, callers: string[]): Set<string> | null {
  const ours = [...world.players.values()].filter((p) => p.friendly)
  const guilds = new Set(ours.flatMap((p) => ((p.recorder != null || callers.includes(p.name)) && p.guild ? [p.guild] : [])))
  const group = new Set(ours.flatMap((p) => (world.squad.has(p.name) || guilds.has(p.guild) ? [p.name] : [])))
  return group.size && group.size < ours.length ? group : null
}

/** Friendly players seen at some point of the engagement. */
function playersIn(engagement: Engagement, world: World): Player[] {
  return [...world.players.values()].filter((p) => p.friendly && anyBetween(p.seen, engagement.start - 10_000, engagement.end + 10_000))
}

function evaluateAttack(burst: Burst, present: Player[], world: World, gd: GameData, compIn: Comp): AttackEvaluation {
  // a kite drop (see kiteAnchor) is graded against the role that closed it
  const comp: Comp = kiteDrop(burst, compIn)
    ? {
        ...compIn,
        attack: { ...compIn.attack, anchorRole: compIn.attack.kiteAnchor as string, anchorMode: 'end', kiteDrop: true } as KiteAttack,
      }
    : compIn
  const a = comp.attack
  const coverage = comp.detection.coverageWindowSeconds * 1000
  const firstAction = new Map<string, MajorAction>()
  for (const action of burst.actions) {
    const known = firstAction.get(action.player.name)
    // Prefer an action that landed; then the earliest.
    if (!known || (known.effectT == null && action.effectT != null)) firstAction.set(action.player.name, action)
  }

  const anchorTimes = burst.actions
    .filter((x) => x.player.attackRole?.id === a.anchorRole && x.effectT != null)
    .map((x) => x.effectT as number)
  // 'start' mode without the anchor's own skill (no clap this time): the drop opens with its first hit,
  // by a player of the comp (allies outside it cast on their own: a loose skill seconds before the
  // drop would make the whole drop "late")
  const firstHit = (xs: MajorAction[]) => Math.min(...xs.flatMap((x) => (x.effectT == null ? [] : [x.effectT])))
  const byComp = firstHit(burst.actions.filter((x) => x.player.attackRole))
  const opener = Number.isFinite(byComp) ? byComp : firstHit(burst.actions)
  const firstAnchor = anchorTimes.length ? Math.min(...anchorTimes) : a.anchorMode === 'start' && Number.isFinite(opener) ? opener : null
  // a CC landed alone well before the bulk of the drop (the tank opening early): the drop is timed from its bulk
  const bulk = (comp.attack as KiteAttack).kiteDrop || firstAnchor == null ? null : dropBulk(burst, a.anchorRole, firstAnchor)
  const anchor = bulk?.t ?? firstAnchor
  const anchorMissing = !anchorTimes.length

  // where the drop was aimed: the ground points of our skills in it
  const dropPoints = burst.actions.flatMap((x) => (x.cast?.target ? [x.cast.target] : []))
  // the drop opens with its first skill landing (its first cast when nothing landed)
  const landed = burst.actions.flatMap((x) => (x.effectT == null ? [] : [x.effectT]))
  const opened = landed.length ? Math.min(...landed) : burst.start
  const results: AttackResult[] = []
  for (const fighter of present) {
    // as armed at the drop: a weapon swapped mid-fight changes what they can be asked for
    const p = armedAt(fighter, burst.start, comp, gd)
    const role = p.attackRole ?? autoAttackRole(p)
    if (!role) continue
    const action = firstAction.get(p.name)
    if (!action) {
      // used it with no hit seen (a transform, hits out of view) or after the drop was over: not absent
      // (nor far: they came). Measured from the drop's first skill, never from a comp's anchor.
      const drop = dropSpells(p, role, gd)
      // (also just before it opened: a transform or a buff the drop's hits did not pick up). Only the skill
      // itself: a buff or stack other skills leave (Heroic Charge after a sword's Q) is no use of it.
      const lateCast = (world.spellsByPlayer.get(p.name) ?? []).find(
        (c) =>
          c.t >= burst.start - EARLY_CAST_MS &&
          c.t <= opened + LATE_CAST_MS &&
          (c.seq == null || c.seq > 0) &&
          c.spellInfo != null &&
          isOwnDropCast(c.spellInfo, drop, gd),
      )
      if (lateCast?.spellInfo) {
        const offset = lateCast.t - opened
        const when = `usou ${gd.spellLabel(lateCast.spellInfo.name)} ${(Math.abs(offset) / 1000).toFixed(1)}s ${offset < 0 ? 'antes' : 'depois'} da primeira skill do drop`
        // after the drop ended: late; a damage skill with no hit: missed; a transform or buff: used
        const [status, issue]: [AttackStatus, string] =
          lateCast.t > burst.end
            ? ['late', `${when}, com o drop já acabado`]
            : damages(world, lateCast.spellInfo.name)
              ? ['missed', `${when}: não acertou nenhum inimigo`]
              : ['ok', `${when} (skill sem dano: só o tempo conta)`]
        results.push({
          ...emptyResult(p, role, status, issue, null),
          castT: lateCast.t,
          spell: lateCast.spellInfo.name,
          aim: lateCast.target ?? null,
        })
        continue
      }
      const absent = whyAbsent(p, role, burst.start, coverage, world, gd)
      // dead or riding in: not in the fight yet (or any more), whatever the distance
      if (absent.status === 'dead' || absent.status === 'mounted') {
        results.push(emptyResult(p, role, absent.status, absent.issue, absent.cooldown))
        continue
      }
      // the CC job done with another skill: a Q or W that held enemies in the drop (a Heavy Mace's root)
      const otherCc = role.id === compIn.attack.anchorRole ? ccInDrop(p, burst, world, gd) : null
      if (otherCc) {
        results.push({
          ...emptyResult(p, role, 'ok', `CC com ${gd.spellLabel(otherCc.spell)} no drop (não a E)`, null),
          castT: otherCc.t,
          spell: otherCc.spell,
        })
        continue
      }
      // a support weapon (weapon-roles) is not asked for its E in the drop: judged when it used it (its
      // timing, its aim), never "did not use". Cleansing or shielding allies in it shows as their work.
      const support = weaponRole(p.equipment[0]?.base) === 'Suporte'
      const helped = support ? supportInDrop(p, burst, world, gd) : null
      if (support && !helped) continue
      if (helped) {
        const n = helped.allies
        results.push({
          ...emptyResult(
            p,
            role,
            'support',
            `fez suporte no drop: ${gd.spellLabel(helped.spell)} em ${n} ${n === 1 ? 'aliado' : 'aliados'}`,
            null,
          ),
          castT: helped.t,
          spell: helped.spell,
        })
        continue
      }
      // where they were when the drop opened, and how far they could have come to drop: skill range +
      // area + on foot in DROP_JOIN_SECONDS + boots (when ready). Farther: out of the drop.
      const away = distanceTo(dropPoints, trackAt(positions(world).get(p.name), opened, ENGAGE_POSITION_MS, ENGAGE_POSITION_MS))
      const reach = dropReach(p, role, opened, DROP_JOIN_SECONDS, world, gd, coverage)
      const limit = role.reachMeters ?? reach.total
      const placed = { distance: away, reach }
      const { status, cooldown, issue } = absent
      if (away != null && away > limit) {
        const why = role.reachMeters ? `alcance ~${limit} m` : `alcance ≈ ${limit.toFixed(1)} m: ${describeReach(reach, gd)}`
        results.push({
          ...emptyResult(p, role, 'far', `estava a ${away.toFixed(1)} m do drop (${why}): não dava para chegar`, cooldown),
          ...placed,
        })
        continue
      }
      const where =
        away == null
          ? unknownDistance('drop', dropPoints)
          : `estava a ${away.toFixed(1)} m do drop, dava para chegar (alcance ≈ ${limit.toFixed(1)} m)`
      results.push({ ...emptyResult(p, role, status, status === 'notUsed' ? `${issue} · ${where}` : issue, cooldown), ...placed })
      continue
    }
    results.push({
      player: p,
      role,
      status: action.effectT == null ? 'missed' : 'ok',
      castT: action.castT,
      effectT: action.effectT,
      spell: action.spell,
      targets: action.targets.size,
      damage: 0,
      reflected: 0,
      issues: action.effectT == null ? ['usou a skill mas não acertou nenhum inimigo'] : [],
      aim: action.cast?.target ?? null,
      distanceToReference: null,
      outlier: false,
      directionErrorDeg: null,
      wrongDirection: false,
      targetOverlap: null,
      cooldown: null,
      // the skill was used, so only the resets that made it possible matter
      boosts: cooldownAt(p, role, action.castT, world, gd, coverage).boosts,
      behind: null,
      distance: null,
      reach: null,
    })
  }
  // the players themselves (armedAt gave a copy to whoever swapped weapons): everything later compares them
  for (const r of results) r.player = world.players.get(r.player.name) ?? r.player

  gradeTiming(results, anchor, comp, bulk ? 'grosso do drop' : anchorMissing ? 'primeira skill do drop' : null)
  const earlyOpen = bulk ? openedEarly(results, bulk, firstAnchor as number, a.anchorRole) : undefined
  addDamage(results, burst, world)
  const sequence = dropSequence(burst, world, gd)
  const spatial = addSpatial(results, burst, world, gd, comp, sequence)
  hitsOutOfView(results, sequence, world)

  const fu = followUp(burst, world)
  return {
    anchor,
    reference: spatial.reference,
    spread80: spatial.spread80,
    results: results.sort(
      (x, y) => (x.effectT ?? x.castT ?? Number.POSITIVE_INFINITY) - (y.effectT ?? y.castT ?? Number.POSITIVE_INFINITY),
    ),
    ...tally(results),
    enemyDefenses: enemyDefenses(burst, world, gd, comp),
    followUp: fu,
    sequence,
    setup: dropSetup(burst, world, gd, sequence),
    combos: dropCombos(burst, world, sequence),
    enemies: dropEnemies(world, sequence, fu),
    enemiesHit: new Set(burst.actions.flatMap((x) => [...x.targets])).size,
    damage: results.reduce((sum, r) => sum + r.damage, 0),
    ...(earlyOpen ? { earlyOpen } : {}),
  }
}

/** The bulk of a drop: the most of our skills landing within this long of each other. */
const BULK_WINDOW_MS = 2000
/** A first CC landing more than this before the bulk of the drop opened alone (the drop is timed from the bulk). */
const EARLY_OPEN_MS = 2000
/** Landed skills of the comp in the bulk for it to set the drop's time. */
const BULK_MIN = 3

/**
 * The drop's bulk when its first CC (`first`) landed alone, EARLY_OPEN_MS or more before it: when the most
 * skills of the comp's players landed within BULK_WINDOW_MS. Timed from the first CC in it (a second
 * tank's clap), else from its first skill. Null when the first CC opened together with the drop.
 * (2026-12-10: a tank's pull at 0.35 s, the 15 others at 3.6–4.4 s: everyone read as late.)
 */
function dropBulk(burst: Burst, anchorRole: string, first: number): { t: number; size: number } | null {
  const hits = burst.actions
    .filter((x) => x.player.attackRole && x.effectT != null)
    .map((x) => ({ t: x.effectT as number, cc: x.player.attackRole?.id === anchorRole }))
    .sort((x, y) => x.t - y.t)
  let best: { from: number; size: number } | null = null
  for (let i = 0, j = 0; i < hits.length; i++) {
    while (j < hits.length && (hits[j] as { t: number }).t - (hits[i] as { t: number }).t <= BULK_WINDOW_MS) j++
    if (!best || j - i > best.size) best = { from: i, size: j - i }
  }
  if (!best || best.size < BULK_MIN) return null
  const bulk = hits.slice(best.from, best.from + best.size)
  const start = (bulk[0] as { t: number }).t
  // the first CC opened with the drop (inside its first seconds, or the bulk itself): nothing to move
  if (start - first <= EARLY_OPEN_MS) return null
  // only CC before the bulk (tanks opening alone): a wave of damage before it is a drop in two waves, where
  // the bulk is no better a start than the first CC
  if (hits.some((x) => x.t < start && !x.cc)) return null
  return { t: bulk.find((x) => x.cc)?.t ?? start, size: best.size }
}

/** Who opened the drop alone before its bulk: their row says so (and nobody else is late for it). */
function openedEarly(
  results: AttackResult[],
  bulk: { t: number },
  first: number,
  anchorRole: string,
): AttackEvaluation['earlyOpen'] | undefined {
  const opener = results.find((r) => r.role.id === anchorRole && r.effectT === first)
  if (!opener) return undefined
  const leadMs = bulk.t - first
  opener.issues.push(`abriu ${fmtMs(leadMs)} antes do grosso do drop`)
  return { player: opener.player, spell: opener.spell ?? '', leadMs }
}

/** The weapon's skills: a CC tank's Q, W and E. */
const WEAPON_SLOTS: number[] = [SLOTS.Q, SLOTS.W, SLOTS.E]

/**
 * A CC in an area the player landed on an enemy in the drop with a skill of their weapon (a Heavy Mace's W
 * root, a Q's silence), named by that skill. Not the helmet's or the cape's: the CC job is the weapon's.
 */
function ccInDrop(p: Player, burst: Burst, world: World, gd: GameData): { spell: string; t: number } | null {
  const from = burst.start - EARLY_CAST_MS
  const to = burst.end
  const enemy = (e: Cast['targetEntity']) => e?.kind === 'player' && !e.player.friendly
  const weaponCc = (name: string) => {
    if (!gd.spellEffects(name).cc.length) return null
    const root = loadoutRoot(gd, p, name)
    const slot = p.loadout.findIndex((i) => i > 0 && gd.spell(i).name === root)
    return WEAPON_SLOTS.includes(slot) && gd.spellArea(root) != null ? root : null
  }
  for (const c of between(world.casts, from, to)) {
    if (c.kind !== 'hit' || !c.spellInfo || c.casterEntity?.kind !== 'player' || c.casterEntity.player.name !== p.name) continue
    const spell = enemy(c.targetEntity) ? weaponCc(c.spellInfo.name) : null
    if (spell) return { spell, t: c.t }
  }
  for (const h of between(world.hits, from, to)) {
    if (h.causerEntity?.kind !== 'player' || h.causerEntity.player.name !== p.name || !enemy(h.targetEntity)) continue
    const spell = weaponCc(h.spellInfo.name)
    if (spell) return { spell, t: h.t }
  }
  return null
}

/**
 * Support work in the drop: a cleanse, shield or buff the player put on other allies (CastHits of a skill the
 * data marks as helping allies, or a cleanse). Heals alone are not it (every staff heals a little).
 */
function supportInDrop(p: Player, burst: Burst, world: World, gd: GameData): { spell: string; t: number; allies: number } | null {
  const from = burst.start - EARLY_CAST_MS
  const to = burst.end
  const by = new Map<string, { t: number; allies: Set<string> }>()
  for (const c of between(world.casts, from, to)) {
    if (c.kind !== 'hit' || !c.spellInfo || c.casterEntity?.kind !== 'player' || c.casterEntity.player.name !== p.name) continue
    const ally = c.targetEntity?.kind === 'player' && c.targetEntity.player.friendly ? c.targetEntity.player : null
    if (!ally || ally.name === p.name) continue
    const name = c.spellInfo.name
    if (!isCleanse(name) && !gd.spellEffects(name).helpsAllies) continue
    const spell = loadoutRoot(gd, p, name)
    const entry = by.get(spell) ?? { t: c.t, allies: new Set<string>() }
    entry.allies.add(ally.name)
    by.set(spell, entry)
  }
  const best = [...by].sort((x, y) => y[1].allies.size - x[1].allies.size)[0]
  return best ? { spell: best[0], t: best[1].t, allies: best[1].allies.size } : null
}

/** No recorder this close to where a skill landed: its hits there may never have reached a recorder. */
const VIEW_METERS = 40

/**
 * "Used it and hit no one" only when some recorder could see where it landed: aimed farther than VIEW_METERS
 * from every recorder (2026-12-10: 71 of 239 misses), the hits may simply not have reached anyone recording.
 */
function hitsOutOfView(results: AttackResult[], sequence: DropUse[], world: World): void {
  const recorders = [...world.players.values()].filter((p) => p.recorder != null)
  for (const r of results) {
    if (r.status !== 'missed' || r.castT == null) continue
    const use = sequence.find((x) => x.player.name === r.player.name && x.castT === r.castT)
    const at = use?.at ?? r.aim
    if (!at) continue
    const near = recorders.flatMap((x) => {
      const pos = positionAt(world, x.name, r.castT as number)
      return pos ? [distance(pos, at)] : []
    })
    // no recorder position at all: nothing tells whether it was out of view
    if (!near.length || Math.min(...near) <= VIEW_METERS) continue
    r.status = 'unseenHit'
    r.issues = [`mirou a ${Math.round(Math.min(...near))} m do gravador mais perto: acerto fora da visão, não dá para saber se acertou`]
  }
}

/** Hitting at least this share of the anchor's targets = same pack. */
const SAME_PACK = 0.5

/** A drop's grade over these players: who did it well, out of those who could. */
export function tally(results: readonly Pick<AttackResult, 'status' | 'outlier' | 'wrongDirection'>[]): {
  score: number | null
  good: number
  graded: number
  excused: number
} {
  const graded = results.filter((r) => !NOT_GRADED.has(r.status))
  const good = graded.filter((r) => r.status === 'ok' && !r.outlier && !r.wrongDirection).length
  const excused = results.filter((r) => NOT_GRADED.has(r.status) && r.status !== 'anchor').length
  return { score: graded.length ? good / graded.length : null, good, graded: graded.length, excused }
}

/**
 * Battle-level pass: a group that lands much later than it usually does in this fight is the late
 * one, not the players who kept their usual timing and so "landed before" it. Needs ≥ 2 drops.
 */
export function blameLateGroups(evals: AttackEvaluation[], comp: Comp, slackMs = 500): void {
  if (evals.length < 2) return
  const offsets = (e: AttackEvaluation) => {
    const landed = e.results.flatMap((r) => (r.effectT == null ? [] : [r.effectT]))
    // from the drop's bulk when a CC opened alone long before it (its pierce was not seconds late)
    const t0 = e.earlyOpen && e.anchor != null ? e.anchor : landed.length ? Math.min(...landed) : 0
    const byRole = new Map<string, number[]>()
    for (const r of e.results) if (r.effectT != null) byRole.set(r.role.id, [...(byRole.get(r.role.id) ?? []), r.effectT - t0])
    return new Map([...byRole].map(([id, list]) => [id, median(list)]))
  }
  const perDrop = evals.map(offsets)
  const typical = new Map<string, number>()
  for (const role of comp.attack.roles) {
    const values = perDrop.flatMap((m) => (m.has(role.id) ? [m.get(role.id) as number] : []))
    if (values.length >= 2) typical.set(role.id, median(values))
  }
  evals.forEach((e, i) => {
    const drop = perDrop[i] as Map<string, number>
    for (const [roleId, offset] of drop) {
      const usual = typical.get(roleId)
      if (usual == null || offset - usual <= slackMs) continue
      const label = comp.attack.roles.find((r) => r.id === roleId)?.label ?? roleId
      const followers = e.results.filter((r) => r.behind === roleId && r.status === 'early')
      if (!followers.length) continue
      for (const r of e.results) {
        if (r.role.id !== roleId || r.effectT == null) continue
        r.status = 'late'
        r.issues.push(`${label} atrasou ~${fmtMs(offset - usual)} em relação ao normal desta luta`)
      }
      for (const r of followers) {
        r.status = 'ok'
        r.behind = null
        r.issues = r.issues.map((x) =>
          x.includes(`antes do grupo ${label}`) ? `caiu antes de ${label} porque ${label} atrasou (não é erro seu)` : x,
        )
      }
    }
    Object.assign(e, tally(e.results))
  })
}

function emptyResult(p: Player, role: AttackRole, status: AttackStatus, issue: string, cooldown: CooldownInfo | null): AttackResult {
  return {
    player: p,
    role,
    status,
    castT: null,
    effectT: null,
    spell: null,
    targets: 0,
    damage: 0,
    reflected: 0,
    issues: [issue],
    aim: null,
    distanceToReference: null,
    outlier: false,
    directionErrorDeg: null,
    wrongDirection: false,
    targetOverlap: null,
    cooldown,
    boosts: cooldown?.boosts ?? [],
    behind: null,
    distance: null,
    reach: null,
  }
}

/**
 * A kite drop: the comp's anchor role landed nothing in it, and its kiteAnchor role landed after every
 * other role's first hit (the Perma closing a drop with no pull). The Perma alone is no kite: nothing
 * to land before it.
 */
export function kiteDrop(burst: Burst, comp: Comp): boolean {
  const a = comp.attack
  if (!a.kiteAnchor || a.kiteAnchor === a.anchorRole) return false
  const firstHit = new Map<string, number>()
  for (const x of burst.actions) {
    if (x.effectT == null || !x.player.attackRole) continue
    const id = x.player.attackRole.id
    if (id === a.anchorRole) return false
    firstHit.set(id, Math.min(firstHit.get(id) ?? Number.POSITIVE_INFINITY, x.effectT))
  }
  const kite = firstHit.get(a.kiteAnchor)
  if (kite == null || firstHit.size < 2) return false
  return [...firstHit].every(([id, t]) => id === a.kiteAnchor || t <= kite)
}

/** The comp's attack setup turned around a kite drop: the roles' own windows (set against the comp's anchor) do not apply. */
type KiteAttack = Comp['attack'] & { kiteDrop?: true }
const ownWindow = (role: AttackRole, comp: Comp) => ((comp.attack as KiteAttack).kiteDrop ? undefined : role.windowMs)

/** When a role must land, relative to the anchor: its own window, else the anchor mode's rule. */
function roleWindow(role: AttackRole, comp: Comp): [number, number] {
  const a = comp.attack
  return (
    ownWindow(role, comp) ??
    (a.anchorMode === 'start' ? [-a.orderToleranceMs, a.followWindowMs] : [Number.NEGATIVE_INFINITY, -a.deadlineBeforeAnchorMs])
  )
}

/**
 * Timing against the anchor. 'end' (kite): every role lands before the anchor, at least
 * deadlineBeforeAnchorMs before it. 'start' (clap): the anchor opens the drop and every role lands
 * after it, within followWindowMs. A role's own windowMs overrides the mode. Anchor players must land
 * together (anchorSyncMs). Equal-order groups keep their order relative to the previous group.
 */
export function gradeTiming(results: AttackResult[], anchor: number | null, comp: Comp, labelOverride: string | null): void {
  const a = comp.attack
  const anchorLabel = labelOverride ?? a.roles.find((r) => r.id === a.anchorRole)?.label ?? a.anchorRole
  const landed = results.filter((r) => r.effectT != null)
  for (const r of landed) {
    const t = r.effectT as number
    if (r.role.id === a.anchorRole) {
      r.status = 'anchor'
      if (anchor != null && t - anchor > a.anchorSyncMs) {
        r.status = 'late'
        // the anchor role's own name: the players out of sync with the first of them
        const label = a.roles.find((x) => x.id === a.anchorRole)?.label ?? a.anchorRole
        r.issues.push(`${label} fora de sincronia: ${fmtMs(t - anchor)} depois do primeiro`)
      }
      continue
    }
    if (anchor != null) {
      const offset = t - anchor
      const [from, to] = roleWindow(r.role, comp)
      if (offset > to) {
        r.status = 'late'
        r.issues.push(
          ownWindow(r.role, comp) || a.anchorMode === 'start'
            ? `caiu ${fmtMs(offset)} depois da âncora (${anchorLabel}; janela até ${fmtMs(to)})`
            : offset > 0
              ? `caiu ${fmtMs(offset)} DEPOIS da âncora (${anchorLabel})`
              : `caiu a ${fmtMs(-offset)} da âncora (${anchorLabel}; meta: ≥ ${a.deadlineBeforeAnchorMs}ms antes)`,
        )
      } else if (offset < from) {
        r.status = 'early'
        r.issues.push(
          a.anchorMode === 'start' && !ownWindow(r.role, comp)
            ? `caiu ${fmtMs(-offset)} ANTES da âncora (${anchorLabel}): o drop começa por ela`
            : `caiu ${fmtMs(-offset)} antes da âncora (${anchorLabel}; janela a partir de ${fmtMs(from)})`,
        )
      }
    }
    // Must not land before the median of the previous role group (e.g. spiked before the pierce).
    const previousOrder = Math.max(
      Number.NEGATIVE_INFINITY,
      ...landed.filter((o) => o.role.order < r.role.order && o.role.id !== a.anchorRole).map((o) => o.role.order),
    )
    if (Number.isFinite(previousOrder)) {
      const previous = landed.filter((o) => o.role.order === previousOrder)
      const reference = median(previous.map((o) => o.effectT as number))
      if (t < reference - a.orderToleranceMs) {
        if (r.status === 'ok') r.behind = previous[0]?.role.id ?? null
        if (r.status !== 'late') r.status = 'early'
        r.issues.push(`caiu ${fmtMs(reference - t)} antes do grupo ${previous[0]?.role.label}`)
      }
    }
    // Nor after the next group has landed (e.g. pierce after the bomb: the bomb hit full armor).
    const nextOrder = Math.min(
      Number.POSITIVE_INFINITY,
      ...landed.filter((o) => o.role.order > r.role.order && o.role.id !== a.anchorRole).map((o) => o.role.order),
    )
    if (Number.isFinite(nextOrder) && r.status !== 'early') {
      const next = landed.filter((o) => o.role.order === nextOrder)
      const reference = median(next.map((o) => o.effectT as number))
      if (t > reference + a.orderToleranceMs) {
        r.status = 'late'
        r.issues.push(`caiu ${fmtMs(t - reference)} depois do grupo ${next[0]?.role.label}`)
      }
    }
  }
}

function addDamage(results: AttackResult[], burst: Burst, world: World): void {
  const byName = new Map(results.map((r) => [r.player.name, r]))
  for (const h of between(world.hits, burst.start - 1000, burst.end + 1500)) {
    if (h.change >= 0) continue
    if (
      h.causerEntity?.kind === 'player' &&
      h.targetEntity?.kind === 'player' &&
      !h.targetEntity.player.friendly &&
      h.origin !== 'reflect'
    ) {
      const r = byName.get(h.causerEntity.player.name)
      if (r) r.damage += -h.change
    }
    if (h.origin === 'reflect' && h.targetEntity?.kind === 'player') {
      const r = byName.get(h.targetEntity.player.name)
      if (r) r.reflected += -h.change
    }
  }
}

function addSpatial(results: AttackResult[], burst: Burst, world: World, gd: GameData, comp: Comp, sequence: DropUse[]) {
  const s = comp.spatial
  // The drop's center: where our skills' areas concentrate (the geometric median of each area's
  // middle, players outside the comp too: one far-off skill does not drag it). Not a "should": a fact.
  const areas = sequence.flatMap((x) => (x.at ? [x.at] : []))
  const reference = areas.length ? geometricMedian(areas) : null
  const areaOf = new Map<string, Vec2>()
  for (const x of sequence) if (x.at && !areaOf.has(x.player.name)) areaOf.set(x.player.name, x.at)

  const actions = new Map(burst.actions.map((x) => [x.player.name, x]))

  for (const r of results) {
    const action = actions.get(r.player.name)
    const at = areaOf.get(r.player.name)
    if (reference && r.aim && at) {
      const target = reference
      r.distanceToReference = distance(at, target)
      r.outlier = r.distanceToReference > s.outlierMeters

      // Direction only makes sense for directional skills, and needs the caster's own position (app installed).
      const targeting = r.spell ? gd.spellEffects(r.spell).targeting : 'other'
      const from = r.castT != null ? positionAt(world, r.player.name, r.castT) : null
      if (targeting === 'direction' && from && distance(from, target) > 1) {
        r.directionErrorDeg = angle(from, r.aim, target)
        r.wrongDirection = r.directionErrorDeg > s.directionToleranceDegrees
        if (r.wrongDirection) r.issues.push(`direção ${Math.round(r.directionErrorDeg)}° fora do ponto do drop`)
      }
    }
    if (action?.targets.size) {
      const others = new Set(burst.actions.filter((x) => x.player !== r.player).flatMap((x) => [...x.targets]))
      if (others.size) {
        const shared = [...action.targets].filter((t) => others.has(t)).length
        r.targetOverlap = shared / action.targets.size
      }
    }
  }

  // Far from the point but hitting the same pack is not a miss (the pack moved, or the aim point is the edge).
  for (const r of results) {
    if (r.outlier && r.targetOverlap != null && r.targetOverlap >= SAME_PACK) r.outlier = false
    if (r.outlier) r.issues.push(`mirou a ${(r.distanceToReference as number).toFixed(1)} m do ponto do drop`)
  }

  const distances = results.flatMap((r) => (r.distanceToReference == null ? [] : [r.distanceToReference])).sort((x, y) => x - y)
  const spread80 = distances.length ? (distances[Math.min(distances.length - 1, Math.ceil(distances.length * 0.8) - 1)] as number) : null
  return { reference, spread80 }
}

/** The scoreboard a caller reads after a drop: who went down and who died right after it. */
const FOLLOW_UP_MS = 5000

function followUp(burst: Burst, world: World): AttackEvaluation['followUp'] {
  const landed = burst.actions.flatMap((x) => (x.effectT == null ? [] : [x.effectT]))
  const t0 = landed.length ? Math.min(...landed) : burst.start
  const enemy = (m: World['marks'][number]) => {
    if (m.victim?.kind === 'player') return !m.victim.player.friendly
    const p = world.players.get(m.victimName)
    return p ? !p.friendly : false
  }
  const name = (m: World['marks'][number]) => (m.victim?.kind === 'player' ? m.victim.player.name : m.victimName)
  // downed by another enemy group (a fight of three sides): not the drop's doing
  const byOtherEnemy = (m: World['marks'][number]) => {
    const killer = m.by?.kind === 'player' ? m.by.player : m.byName ? world.players.get(m.byName) : undefined
    return killer != null && !killer.friendly
  }
  const knocked = new Set<string>()
  const killed = new Set<string>()
  const falls: AttackEvaluation['followUp']['falls'] = []
  for (const m of world.marks) {
    if (m.t < t0 || m.t > t0 + FOLLOW_UP_MS || !enemy(m) || byOtherEnemy(m)) continue
    // a kill arrives as 'kill' and 'death' (two recorders, two events): count the victim once
    const type = m.type === 'knockdown' ? 'knockdown' : 'death'
    const seen = type === 'knockdown' ? knocked : killed
    if (seen.has(name(m))) continue
    seen.add(name(m))
    falls.push({ name: name(m), type, t: m.t, by: m.by?.kind === 'player' ? m.by.player.name : m.byName || null })
  }
  return { knockdowns: knocked.size, kills: killed.size, falls }
}

function enemyDefenses(burst: Burst, world: World, gd: GameData, comp: Comp): EnemyDefense[] {
  const landed = burst.actions.flatMap((x) => (x.effectT == null ? [] : [x.effectT]))
  const t0 = landed.length ? Math.min(...landed) : burst.start
  const from = t0 - comp.detection.baitWindowSeconds * 1000
  const out: EnemyDefense[] = []
  for (const p of world.players.values()) {
    if (p.friendly || !p.answers.length) continue
    const casts = world.spellsByPlayer.get(p.name) ?? []
    const children = parentCasts(casts)
    for (const c of casts) {
      if (c.t < from || c.t > t0 + 500 || !c.spellInfo || children.has(c)) continue
      const role = p.answers.find((r) => isDropSpell(c.spellInfo as NonNullable<typeof c.spellInfo>, dropSpells(p, r, gd)))
      if (!role) continue
      const offsetMs = c.t - t0
      out.push({
        name: p.name,
        guild: p.guild,
        label: role.label,
        spell: c.spellInfo.name,
        offsetMs,
        timing: offsetMs < -role.activeMs ? 'burned' : 'active',
      })
    }
  }
  return out.sort((a, b) => a.offsetMs - b.offsetMs)
}

/**
 * `nextEnemyStart`: the next enemy engage; deaths and potions from then on belong to it. `judged`: whose
 * reactions are graded (the call's group); survival and who stopped the engage count everyone present.
 */
/**
 * An ally the engage hit and took under this share of their health was in danger: the engage was real and
 * the defensives were due (they are timed to the engage, not to a low health). Above it for everyone hit,
 * the engage was a poke.
 */
const DANGER_HP = 0.7

/**
 * Did any of the allies the engage hit (`struck`) drop under DANGER_HP between from and to? Calm only when
 * their health was seen (hits on them with the health after): without it nothing tells the engage was harmless.
 */
function inDanger(world: World, from: number, to: number, struck: Set<string>): boolean {
  let seen = false
  for (const h of between(world.hits, from, to)) {
    if (h.change >= 0 || h.targetEntity?.kind !== 'player' || !h.targetEntity.player.friendly || h.newHealth == null) continue
    if (!struck.has(h.targetEntity.player.name)) continue
    const m = h.max
    if (!m) continue
    seen = true
    if (h.newHealth / m < DANGER_HP) return true
  }
  return !seen
}

function evaluateDefense(
  burst: Burst,
  present: Player[],
  judged: Player[],
  world: World,
  gd: GameData,
  comp: Comp,
  nextEnemyStart: number | null,
): DefenseEvaluation {
  const coverage = comp.detection.coverageWindowSeconds * 1000
  const start = burst.start
  // one period for everything this engage did to us (damage, deaths, potions, the enemy's side):
  // from just before it to a few seconds after, cut where the next enemy engage starts
  // ...and the next engage's period starts ENGAGE_BEFORE_MS before it: stop there, so no second counts twice
  // (never before the engage itself: two engages starting together still get their own seconds)
  const until = Math.max(
    burst.start,
    Math.min(burst.end + ENGAGE_AFTER_MS, (nextEnemyStart ?? Number.POSITIVE_INFINITY) - ENGAGE_BEFORE_MS),
  )
  const attack = enemyAttack(burst, world, gd, until)
  const where = engagePoints(attack, world, burst.start, until)
  const results: DefenseResult[] = []
  // who this engage struck: the allies its skills hit, and its dead
  const struck = new Set([...attack.sequence.flatMap((e) => e.victims), ...attack.deaths.map((d) => d.name)])
  // an engage on a few of the group (one flank of a big fight): someone whose position nobody saw may have
  // been far from it; one that caught a good part of the group caught everyone near it
  const local = judged.length > 0 && judged.filter((p) => struck.has(p.name)).length < judged.length * GROUP_CAUGHT
  // was anyone in danger? someone fell, or an ally dropped under DANGER_HP: else holding the defensive for the
  // next engage was right (a Holy Intervention burnt on a poke is missing on the real dive)
  const danger = attack.deaths.length > 0 || inDanger(world, start - ENGAGE_BEFORE_MS, until, struck)

  // when the engage first held one of us (a stun, a root, a silence…): a cleanse answers that, nothing else,
  // and is timed from it (null: it held nobody, there was nothing to clean)
  const ccAt =
    between(world.casts, start - ENGAGE_BEFORE_MS, until).find(
      (c) =>
        c.kind === 'hit' &&
        c.spellInfo != null &&
        c.casterEntity?.kind === 'player' &&
        !c.casterEntity.player.friendly &&
        c.targetEntity?.kind === 'player' &&
        c.targetEntity.player.friendly &&
        gd.spellEffects(c.spellInfo.name).cc.length > 0,
    )?.t ?? null

  for (const fighter of judged) {
    // as armed at the engage: after a weapon swap, the old weapon's defenses are not asked for
    const p = armedAt(fighter, start, comp, gd)
    for (const role of p.defenseRoles) {
      // a cleanse is expected only when the engage held allies, and from when it did: with nobody under
      // CC there was nothing to clean
      if (role.answersCc && ccAt == null) continue
      const anchor = role.answersCc ? (ccAt as number) : start
      const drop = dropSpells(p, role, gd)
      // a personal defense (Purity, Dragonslayer, Cleric…) protects only who uses it: it is expected
      // from those the engage struck, never as help for the others
      const skill = drop.prefixes[0]
      const personal = skill != null && !protectsTeam(skill)
      if (personal && !struck.has(p.name)) continue
      const [from, to] = role.windowMs
      const candidates = (world.spellsByPlayer.get(p.name) ?? []).filter(
        (c) => c.spellInfo != null && isDropSpell(c.spellInfo, drop) && c.t >= anchor + from - 5000 && c.t <= anchor + to + 5000,
      )
      const cast = candidates.find((c) => c.t >= anchor + from && c.t <= anchor + to) ?? candidates[0]
      if (!cast) {
        // too far from where the engage landed: no one could ask them to react
        const away = distanceTo(where, trackAt(positions(world).get(p.name), anchor, ENGAGE_POSITION_MS, ENGAGE_POSITION_MS))
        const reach = defenseReach(role, drop.prefixes, gd)
        if (away != null && away > reach) {
          results.push({
            player: fighter,
            role,
            status: 'far',
            castT: null,
            offsetMs: null,
            spell: null,
            issues: [
              `estava a ${Math.ceil(away)} m do engage (alcance ~${reach} m): não tinha como ajudar${arrivedLate(p, drop, anchor + to, until, world, gd, anchor)}`,
            ],
            cooldown: null,
          })
          continue
        }
        if (away == null && local && !struck.has(p.name)) {
          results.push({
            player: fighter,
            role,
            status: 'uncovered',
            castT: null,
            offsetMs: null,
            spell: null,
            issues: ['posição não vista e o engage pegou poucos do grupo: não dá para saber se estava perto'],
            cooldown: null,
          })
          continue
        }
        const absent = whyAbsent(p, role, anchor, coverage, world, gd)
        const { cooldown, issue } = absent
        const status: DefenseStatus = absent.status === 'notUsed' && !danger ? 'calm' : absent.status
        if (status === 'calm') {
          results.push({
            player: fighter,
            role,
            status,
            castT: null,
            offsetMs: null,
            spell: null,
            issues: [
              `engage fraco: ninguém caiu nem ficou abaixo de ${Math.round(DANGER_HP * 100)}% de vida; segurar para o próximo estava certo`,
            ],
            cooldown,
          })
          continue
        }
        results.push({
          player: fighter,
          role,
          status,
          castT: null,
          offsetMs: null,
          spell: null,
          issues: [
            status === 'notUsed'
              ? `${personal ? 'foi atingido e não se protegeu' : 'não reagiu ao engage inimigo'} · ${issue}${away == null ? ` · ${unknownDistance('engage', where)}` : ''}`
              : issue,
          ],
          cooldown,
        })
        continue
      }
      const offset = cast.t - anchor
      // cast before the window but still on when the engage landed, covering a good part of it (a Guard
      // Rune or a Demon Armor up on the way in): it held the engage, not early
      const stillOn = offset < from && offset + role.activeMs >= STILL_ON_MS
      const status: DefenseStatus = offset < from && !stillOn ? 'early' : offset > to ? 'late' : 'ok'
      const issues =
        status === 'ok' ? [] : [`reagiu ${fmtMs(Math.abs(offset))} ${offset < 0 ? 'antes' : 'depois'} do engage (janela ${from}…${to}ms)`]
      results.push({
        player: fighter,
        role,
        status,
        castT: cast.t,
        offsetMs: offset,
        spell: cast.spellInfo?.name ?? null,
        issues,
        cooldown: null,
      })
    }
  }

  const groups = comp.defense.roles.map((role) => {
    const times = results
      .filter((r) => r.role.id === role.id && r.status === 'ok')
      .map((r) => r.castT as number)
      .sort((x, y) => x - y)
    let together = times.length ? 1 : 0
    for (let i = 0; i < times.length; i++) {
      let j = i
      while (j + 1 < times.length && (times[j + 1] as number) - (times[i] as number) <= role.togetherMs) j++
      together = Math.max(together, j - i + 1)
    }
    return { role: role.id, label: role.label, required: role.minTogether, together, ok: together >= role.minTogether }
  })

  const hitOurs = new Set<string>()
  let damageTaken = 0
  for (const h of between(world.hits, start - ENGAGE_BEFORE_MS, until)) {
    if (h.change >= 0) continue
    if (
      h.targetEntity?.kind === 'player' &&
      h.targetEntity.player.friendly &&
      h.causerEntity?.kind === 'player' &&
      !h.causerEntity.player.friendly
    ) {
      hitOurs.add(h.targetEntity.player.name)
      damageTaken += -h.change
    }
  }

  const lived = survival(burst, present, world, comp, (nextEnemyStart ?? Number.POSITIVE_INFINITY) - ENGAGE_BEFORE_MS)
  const deaths = new Map(lived.flatMap((s) => (s.died && s.fall ? [[s.player.name, s.fall.t] as const] : [])))
  const victims = new Set(lived.filter((s) => s.hit).map((s) => s.player.name))
  return {
    enemyStart: start,
    enemies: burst.actions.map((x) => ({ name: x.player.name, guild: x.player.guild, spell: x.spell, t: x.castT })),
    ourPlayersHit: hitOurs.size,
    damageTaken,
    results,
    groups,
    survival: lived,
    help: defenseHelp(burst, world, gd, until, deaths, victims),
    stoppers: engageStoppers(burst, attack, present, world, gd, coverage),
    attack,
  }
}

/** A defense cast before its window still holds the engage when it stays on this long into it. */
const STILL_ON_MS = 1500

/** An engage's effects on us: from this long before it starts… */
const ENGAGE_BEFORE_MS = 1000
/** …to this long after it ends (unless the next enemy engage starts first). */
const ENGAGE_AFTER_MS = 6000

/** A defensive role's reach when neither the comp nor the game data gives one. */
const DEFENSE_REACH_METERS = 15
/** Over a skill's own reach: a few steps the player could have taken to get it there. */
const DEFENSE_STEP_METERS = 5

/**
 * How far from the engage a defense could still help: the comp's, else its skill's cast range plus its area
 * from the game data (a cowl's Purification 4 m around its user, a Guard Rune 14 m away and 5 m wide) and a
 * few steps.
 */
function defenseReach(role: DefenseRole, spells: string[], gd: GameData): number {
  if (role.reachMeters != null) return role.reachMeters
  // only a skill whose area the data knows: without it, how far it covers is unknown
  const known = spells.filter((s) => gd.spellArea(s) != null)
  if (!known.length) return DEFENSE_REACH_METERS
  return Math.round(Math.max(...known.map((s) => (gd.spellReach(s)?.range ?? 0) + (gd.spellArea(s) ?? 0))) + DEFENSE_STEP_METERS)
}
/** A drop skill used this long after the drop opened, once the drop was over, is late (not "did not use"). */
const LATE_CAST_MS = 6000
/** A drop skill used this long before the drop's first cast still belongs to it (a transform, a buff). */
const EARLY_CAST_MS = 2000
/** Time a player has to get into a drop after it opens (on foot + boots, then cast). */
const DROP_JOIN_SECONDS = 3

/** A position seen this close to the engage's start is where the player was at it. */
const ENGAGE_POSITION_MS = 3000

/**
 * Where the engage landed on us: the aim of the enemy skills that hurt us, where our hit players
 * were seen (around the hit) and where our dead died.
 */
function engagePoints(attack: EnemyAttack, world: World, from: number, until: number): Vec2[] {
  const points: Vec2[] = []
  for (const e of attack.sequence) if (e.damage > 0 && e.aim) points.push(e.aim)
  for (const d of attack.deaths) if (d.position && !d.approx) points.push(d.position)
  const track = positions(world)
  for (const h of between(world.hits, from, until)) {
    if (h.change >= 0 || h.targetEntity?.kind !== 'player' || !h.targetEntity.player.friendly) continue
    if (h.causerEntity?.kind !== 'player' || h.causerEntity.player.friendly) continue
    const at = trackAt(track.get(h.targetEntity.player.name), h.t, 1500, 1500)
    if (at) points.push(at)
  }
  return points
}

/** A far defender who came and used the skill later in the engage: say when (the reaction came, late). */
function arrivedLate(
  p: Player,
  drop: ReturnType<typeof dropSpells>,
  after: number,
  until: number,
  world: World,
  gd: GameData,
  start: number,
): string {
  const later = (world.spellsByPlayer.get(p.name) ?? []).find(
    (c) => c.t > after && c.t <= until && c.spellInfo != null && isDropSpell(c.spellInfo, drop),
  )
  return later
    ? ` · chegou e usou ${later.spellInfo ? gd.spellLabel(later.spellInfo.name) : 'a skill'} aos +${((later.t - start) / 1000).toFixed(1)}s`
    : ''
}

/** The combo around a drop: skills used from this long before its first skill… */
const COMBO_BEFORE_MS = 4000
/** …to this long after its last one. */
const COMBO_AFTER_MS = 3000
/** Casts that are not part of a combo: mounting, respawn, passives, auto attacks, stacks and late effects of a skill. */
const NOT_COMBO = /^(AUTO_ATTACK|PASSIVE_|MOUNT|DISMOUNT|T\d_MOUNT|HIDEOUT|SPAWN_)|MOUNTED$|_STACKS?$|_EFFECT\d*$|_BUFF$/

/**
 * Every skill each player of the drop used around it, in time order: what they did before and after
 * their drop skill (boots in, helmet, Q/W, potion…). Follow-up casts of a skill (its children) are
 * left out: they are the same use.
 */
function dropCombos(burst: Burst, world: World, sequence: DropUse[]): Map<string, { spell: string; t: number }[]> {
  const out = new Map<string, { spell: string; t: number }[]>()
  if (!sequence.length) return out
  const from = Math.min(...sequence.map((x) => x.castT)) - COMBO_BEFORE_MS
  const to = Math.max(...sequence.map((x) => x.effectT ?? x.castT), burst.end) + COMBO_AFTER_MS
  for (const name of new Set(sequence.map((x) => x.player.name))) {
    const casts = world.spellsByPlayer.get(name) ?? []
    const children = parentCasts(casts)
    const combo = casts
      .filter((c) => c.t >= from && c.t <= to && c.spellInfo && !children.has(c) && !NOT_COMBO.test(c.spellInfo.name))
      .map((c) => ({ spell: c.spellInfo?.name ?? '', t: c.t }))
    if (combo.length) out.set(name, combo)
  }
  return out
}

/** A use's hits count this long after its cast (channels like Arrow Rain keep hitting). */
const SEQUENCE_HIT_MS = 4000

/** Our big skills in the drop, in the order they landed, with the damage each did. */
function dropSequence(burst: Burst, world: World, gd: GameData): DropUse[] {
  return burst.actions
    .map((x) => {
      let damage = 0
      const victims = new Set<string>()
      const enemy = (e: World['hits'][number]['targetEntity']) =>
        e?.kind === 'player' && e.player.friendly !== x.player.friendly ? e.player : null
      for (const h of between(world.hits, x.castT - 50, x.castT + SEQUENCE_HIT_MS)) {
        if (h.change >= 0 || h.causerEntity?.kind !== 'player' || h.causerEntity.player !== x.player || !h.spellInfo) continue
        const target = enemy(h.targetEntity)
        if (!target || !inFamily(h.spellInfo.name, x.spell)) continue
        damage -= h.change
        victims.add(target.name)
      }
      // landed effects with no damage (a stun, a pull) name their targets too
      for (const c of between(world.casts, x.castT - 50, x.castT + SEQUENCE_HIT_MS)) {
        if (c.kind !== 'hit' || c.casterEntity?.kind !== 'player' || c.casterEntity.player !== x.player || !c.spellInfo) continue
        const target = enemy(c.targetEntity)
        if (target && inFamily(c.spellInfo.name, x.spell)) victims.add(target.name)
      }
      const enemies = Math.max(x.targets.size, victims.size)
      return {
        player: x.player,
        spell: x.spell,
        castT: x.castT,
        effectT: x.effectT,
        damage,
        enemies,
        victims: [...victims],
        aim: x.cast?.target ?? null,
        from: castOrigin(world, gd, x.player.name, x.spell, x.castT, x.cast?.target ?? null),
        at: null as Vec2 | null,
      }
    })
    .map((x) => Object.assign(x, { at: areaCenter(gd.spellShape(x.spell), x.aim, x.from, gd.spellReach(x.spell)?.dash ?? 0) }))
    .sort((p, q) => (p.effectT ?? p.castT) - (q.effectT ?? q.castT))
}

/** An enemy position seen this close to the drop landing counts as where they were. */
const ENEMY_POSITION_MS = 3000

/**
 * Where the enemies were when our drop landed (the position seen closest to it: skills aimed at
 * them, their self-cast skills, pulls and knockbacks), hit by it or not. Hit ones never seen are
 * placed where the skill that hit them was aimed (approx).
 */
function dropEnemies(world: World, sequence: DropUse[], fu: AttackEvaluation['followUp']): DropEnemy[] {
  const landed = sequence.flatMap((x) => (x.effectT == null ? [] : [x.effectT]))
  if (!landed.length) return []
  const t0 = Math.min(...landed)
  const hitBy = new Map<string, number[]>()
  sequence.forEach((x, i) => {
    for (const v of x.victims) hitBy.set(v, [...(hitBy.get(v) ?? []), i + 1])
  })
  const fell = new Map(fu.falls.map((f) => [f.name, f.type]))
  const track = positions(world)
  const out: DropEnemy[] = []
  for (const p of world.players.values()) {
    if (p.friendly) continue
    const by = hitBy.get(p.name) ?? []
    let position = trackAt(track.get(p.name), t0, ENEMY_POSITION_MS, ENEMY_POSITION_MS)
    let approx = false
    if (!position && by.length) {
      position = sequence[(by[0] as number) - 1]?.aim ?? null
      approx = position != null
    }
    if (position) out.push({ name: p.name, guild: p.guild, position, approx, hitBy: by, fell: fell.get(p.name) ?? null })
  }
  return out
}

/** How a reach adds up: "skill 15 m + área 5 m + 16 m a pé em 3 s + Bota 7 m". */
function describeReach(r: Reach, gd: GameData): string {
  const parts = [`skill ${r.skill} m`]
  if (r.area) parts.push(`área ${r.area} m`)
  parts.push(`${Math.round(r.walk)} m a pé em ${r.seconds.toFixed(0)} s`)
  if (r.bootsSpell) {
    const boots = gd.spellLabel(r.bootsSpell)
    parts.push(r.boots ? `${boots} ${Math.round(r.boots)} m` : r.bootsState === 'cooldown' ? `${boots} em recarga` : `${boots} 0 m`)
  }
  return parts.join(' + ')
}

/** Ids of the roles given to allies outside the comp (autoAttackRole). */
const AUTO_ROLE = 'auto:'

/**
 * An ally outside the comp who carries a damage or front-line weapon is still expected to drop with
 * their E (healers and supports are not): judged like the comp's roles, labeled as outside it. An ally
 * whose weapon no recorder saw is judged the same way, labeled as such (the automatic comp maps every
 * weapon: there, nobody else is outside it).
 */
function autoAttackRole(p: Player): AttackRole | null {
  const base = p.equipment[0]?.base
  const kind = weaponRole(base)
  if (kind !== 'Dano' && kind !== 'Tanque / engage') return null
  return {
    id: `${AUTO_ROLE}${base ? kind : 'unseen'}`,
    label: base ? `${kind} (fora da comp)` : 'Arma não vista',
    color: '#8a8f99',
    match: { weapons: [], items: [], spells: [] },
    drop: { slots: ['E'], spells: [], any: false },
    order: 99,
  }
}

/** Setup: crowd control and purges on the enemies from this long before the drop's first cast… */
const SETUP_BEFORE_MS = 3000
/** …to this long after its end. */
const SETUP_AFTER_MS = 2000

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

/**
 * The setup of a drop: crowd control and purges our players put on enemies around it (a stun so they
 * cannot defend, a silence, a pull, their buffs stripped) from any skill but the drop skill already in
 * the sequence. Players who only set up (no drop skill) count too.
 */
function dropSetup(burst: Burst, world: World, gd: GameData, sequence: DropUse[]): DropSetup[] {
  const from = burst.start - SETUP_BEFORE_MS
  const to = burst.end + SETUP_AFTER_MS
  const dropSpell = new Map<string, string[]>()
  for (const x of sequence) dropSpell.set(x.player.name, [...(dropSpell.get(x.player.name) ?? []), x.spell])
  const rootOf = (p: Player, spell: string) => loadoutRoot(gd, p, spell)
  const out = new Map<string, DropSetup & { set: Set<string> }>()
  const mark = (caster: Player, name: string, t: number, enemy: Player) => {
    const cc = gd.spellEffects(name).cc
    const effect = cc.length ? (cc[0] as [string, number])[0] : isPurge(name) ? 'purge' : null
    if (!effect) return
    const spell = rootOf(caster, name)
    if ((dropSpell.get(caster.name) ?? []).some((d) => inFamily(spell, d) || inFamily(d, spell))) return
    const key = `${caster.name}|${spell}`
    const e = out.get(key) ?? { player: caster, spell, t, effect, enemies: [], set: new Set<string>() }
    e.t = Math.min(e.t, t)
    e.set.add(enemy.name)
    out.set(key, e)
  }
  for (const c of between(world.casts, from, to)) {
    if (c.kind !== 'hit' || !c.spellInfo || c.casterEntity?.kind !== 'player' || !c.casterEntity.player.friendly) continue
    if (c.targetEntity?.kind === 'player' && !c.targetEntity.player.friendly)
      mark(c.casterEntity.player, c.spellInfo.name, c.t, c.targetEntity.player)
  }
  for (const h of between(world.hits, from, to)) {
    if (!h.spellInfo || h.causerEntity?.kind !== 'player' || !h.causerEntity.player.friendly) continue
    if (h.targetEntity?.kind === 'player' && !h.targetEntity.player.friendly)
      mark(h.causerEntity.player, h.spellInfo.name, h.t, h.targetEntity.player)
  }
  return [...out.values()].map(({ set, ...e }) => ({ ...e, enemies: [...set] })).sort((a, b) => a.t - b.t)
}

/** An E used this long after the stop window was saved for our answer to the engage (the counter-drop), not missed. */
const HELD_FOR_COUNTER_MS = 5000

/** CC on the engage's casters this long after it opened stops it (or its follow-up). */
const STOP_WINDOW_MS = 3000

/**
 * Who stopped the enemy engage: our players whose crowd control (stun, knockback, pull, silence…)
 * landed on the enemies opening it, while it opened. And who could have: players whose E applies
 * crowd control, ready (cooldown), with the engage within its reach (skill range + area + 2 s on foot
 * + boots), who did not use it.
 */
function engageStoppers(
  burst: Burst,
  attack: EnemyAttack,
  present: Player[],
  world: World,
  gd: GameData,
  coverage: number,
): EngageStoppers {
  const from = burst.start - 1000
  const to = burst.start + STOP_WINDOW_MS
  const engagers = new Set(attack.sequence.filter((e) => e.t <= to).map((e) => e.player.name))
  const cc = (name: string) => gd.spellEffects(name).cc.length > 0
  const did = new Map<string, { player: Player; spell: string; t: number; enemies: Set<string> }>()
  // a CC lands under a child spell (CHARGE_ROOT_EFFECT): name it by the caster's skill
  const rootOf = (p: Player, spell: string) => loadoutRoot(gd, p, spell)
  const mark = (caster: Player, cast: string, t: number, enemy: string) => {
    const spell = rootOf(caster, cast)
    const key = `${caster.name}|${spell}`
    const entry = did.get(key) ?? { player: caster, spell, t, enemies: new Set<string>() }
    entry.enemies.add(enemy)
    did.set(key, entry)
  }
  for (const c of between(world.casts, from, to)) {
    if (c.kind !== 'hit' || !c.spellInfo || c.casterEntity?.kind !== 'player' || !c.casterEntity.player.friendly) continue
    const target = c.targetEntity?.kind === 'player' ? c.targetEntity.player : null
    if (target && !target.friendly && engagers.has(target.name) && cc(c.spellInfo.name))
      mark(c.casterEntity.player, c.spellInfo.name, c.t, target.name)
  }
  for (const h of between(world.hits, from, to)) {
    if (!h.spellInfo || h.causerEntity?.kind !== 'player' || !h.causerEntity.player.friendly) continue
    const target = h.targetEntity?.kind === 'player' ? h.targetEntity.player : null
    if (target && !target.friendly && engagers.has(target.name) && cc(h.spellInfo.name))
      mark(h.causerEntity.player, h.spellInfo.name, h.t, target.name)
  }
  const doers = new Set([...did.values()].map((d) => d.player.name))
  // any CC of theirs on any enemy in the window (not only on the engagers: they were stopping someone)
  const ccBy = new Set<string>()
  for (const c of between(world.casts, from, to))
    if (
      c.kind === 'hit' &&
      c.spellInfo &&
      c.casterEntity?.kind === 'player' &&
      c.targetEntity?.kind === 'player' &&
      !c.targetEntity.player.friendly &&
      cc(c.spellInfo.name)
    )
      ccBy.add(c.casterEntity.player.name)
  const track = positions(world)
  const engagerPoints = [...engagers].flatMap((name) => {
    const at = trackAt(track.get(name), burst.start, ENGAGE_POSITION_MS, ENGAGE_POSITION_MS)
    return at ? [at] : []
  })
  const E: Pick<Role, 'drop'> = { drop: { slots: ['E'], spells: [], any: false } }
  const could: EngageStoppers['could'] = []
  for (const p of present) {
    if (doers.has(p.name)) continue
    const spell = dropSpells(p, E, gd).prefixes[0]
    // the front line: tank / engage weapons, or an E that opens fights (a damage bomb with a knockback is not a stop)
    const frontLine =
      weaponRole(p.equipment[0]?.base) === 'Tanque / engage' || (spell != null && ENGAGE_SPELLS.some((x) => inFamily(spell, x)))
    if (!spell || !frontLine || !cc(spell)) continue
    if (cooldownAt(p, E, burst.start, world, gd, coverage).state !== 'ready') continue
    // out of the fight (dead, riding in) or busy with another CC on them (a Q's root, a W's silence)
    if (deadAt(world, p, burst.start) != null || mountedAt(world, p.name, burst.start) || ccBy.has(p.name)) continue
    // the E saved for our answer and used in it right after (the counter-drop of a counted fight): held, not missed
    const usedIt = (world.spellsByPlayer.get(p.name) ?? []).some(
      (c) => c.t >= from && c.t <= to + HELD_FOR_COUNTER_MS && c.spellInfo && inFamily(c.spellInfo.name, spell),
    )
    if (usedIt) continue
    // the CC has to land on the enemies opening the engage: measured to where they were as it opened
    // (unseen engagers or tank: not claimed)
    const distance = distanceTo(engagerPoints, trackAt(positions(world).get(p.name), burst.start, ENGAGE_POSITION_MS, ENGAGE_POSITION_MS))
    const reach = dropReach(p, E, burst.start, STOP_WINDOW_MS / 1000 - 1, world, gd, coverage).total
    if (distance != null && distance <= reach) could.push({ player: p, spell, distance, reach })
  }
  return {
    did: [...did.values()].map((d) => ({ player: d.player, spell: d.spell, t: d.t, enemies: [...d.enemies] })).sort((a, b) => a.t - b.t),
    could: could.sort((a, b) => a.distance - b.distance),
  }
}

/** Why a distance could not be measured (call when distanceTo gave null): where the skills landed, or where the player was. */
function unknownDistance(what: 'drop' | 'engage', points: Vec2[]): string {
  return !points.length ? `local do ${what} desconhecido (distância não medida)` : `distância do ${what} desconhecida (posição não vista)`
}

/** Distance from a position to the nearest point of the engage (null when either is unknown). */
function distanceTo(points: Vec2[], at: Vec2 | null): number | null {
  if (!at || !points.length) return null
  return Math.min(...points.map((q) => distance(q, at)))
}

/** A knocked-down player stays down for a while; do not blame them for not dropping. */
const DOWN_WINDOW_MS = 15_000

const ABSENCE_ISSUE = {
  down: 'estava derrubado (knockdown) no momento',
  mounted: 'estava montado (chegando na luta)',
  uncovered: 'nenhum gravador viu este jogador neste momento',
} as const

/**
 * Why a player of the role has no action: knocked down, out of every recorder's view, skill on
 * cooldown, or they simply did not use it (with whether the skill was ready, when we can tell).
 */
function whyAbsent(
  p: Player,
  role: AttackRole | DefenseRole,
  t: number,
  coverage: number,
  world: World,
  gd: GameData,
): {
  status: 'notUsed' | 'cooldown' | 'maybeCooldown' | 'down' | 'dead' | 'mounted' | 'uncovered'
  cooldown: CooldownInfo | null
  issue: string
} {
  // died and not back (no new character of theirs, nothing cast since): out of the fight
  const died = deadAt(world, p, t)
  if (died != null) return { status: 'dead', cooldown: null, issue: `estava morto (morreu ${Math.round((t - died) / 1000)}s antes)` }
  const down = world.marks.some(
    (m) =>
      m.type === 'knockdown' && m.victim?.kind === 'player' && m.victim.player.name === p.name && m.t <= t && t - m.t <= DOWN_WINDOW_MS,
  )
  if (down) return { status: 'down', cooldown: null, issue: ABSENCE_ISSUE.down }
  // still on the mount: riding in, no skill to cast yet
  if (mountedAt(world, p.name, t)) return { status: 'mounted', cooldown: null, issue: ABSENCE_ISSUE.mounted }
  const cooldown = cooldownAt(p, role, t, world, gd, coverage)
  if (cooldown.state === 'cooldown') return { status: 'cooldown', cooldown, issue: describeCooldown(cooldown, gd.spellLabel) }
  if (!covered(world, p, t, coverage)) return { status: 'uncovered', cooldown, issue: ABSENCE_ISSUE.uncovered }
  // out of view before (cooldown unknown) is no proof they could: not blamed, like a maybe
  if (cooldown.state === 'maybe' || cooldown.state === 'unknown')
    return { status: 'maybeCooldown', cooldown, issue: describeCooldown(cooldown, gd.spellLabel) }
  // name what they did not use: the skill itself when known (Meteoro), else the role (Robe da Pureza)
  // (a drop: the player's own E, never the comp's generic name for a family of weapons)
  const drop = dropSpells(p, role, gd)
  const spell = cooldown.spell ?? ('order' in role ? drop.names[0] : undefined) ?? drop.prefixes[0]
  const skill = spell ? gd.spellLabel(spell) : null
  const what =
    'order' in role
      ? `a skill de drop${skill ? ` (${skill})` : ''}`
      : skill && skill !== role.label
        ? `${skill} (${role.label})`
        : role.label
  return { status: 'notUsed', cooldown, issue: `não usou ${what} · ${describeCooldown(cooldown, gd.spellLabel)}` }
}

const SURVIVAL_SLOTS: Record<number, SurvivalKind> = { 3: 'armor', 4: 'head', 5: 'shoes', 12: 'potion', 13: 'food' }

function survival(burst: Burst, present: Player[], world: World, comp: Comp, next: number): SurvivalEntry[] {
  const from = burst.start - 2000
  const to = Math.min(burst.end + ENGAGE_AFTER_MS, next)
  // Potions are drunk when the health is already low, often well after the engage: their own window.
  const potionTo = Math.min(burst.end + comp.detection.potionWindowSeconds * 1000, next)
  const damage = new Map<string, number>()
  for (const h of between(world.hits, burst.start - ENGAGE_BEFORE_MS, to)) {
    if (h.change >= 0) continue
    if (h.targetEntity?.kind !== 'player' || !h.targetEntity.player.friendly) continue
    if (h.causerEntity?.kind !== 'player' || h.causerEntity.player.friendly) continue
    damage.set(h.targetEntity.player.name, (damage.get(h.targetEntity.player.name) ?? 0) - h.change)
  }
  // allies who went down count even when the recorder never saw them alive around the engage
  const fallen = world.marks.flatMap((m) => {
    if ((m.type !== 'death' && m.type !== 'knockdown') || m.t < burst.start - 1000 || m.t > to) return []
    const p = m.victim?.kind === 'player' ? m.victim.player : world.players.get(m.victimName)
    return p?.friendly && !present.includes(p) ? [p] : []
  })
  const entries: SurvivalEntry[] = []
  for (const p of new Set([...present, ...fallen])) {
    const fall = (type: 'knockdown' | 'death') =>
      world.marks.find(
        (m) =>
          m.type === type &&
          m.t >= burst.start - 1000 &&
          m.t <= to &&
          ((m.victim?.kind === 'player' && m.victim.player === p) || m.victimName === p.name),
      )
    const death = fall('death')
    const actions: SurvivalEntry['actions'] = []
    for (const c of world.spellsByPlayer.get(p.name) ?? []) {
      if (c.t < from || !c.spellInfo || c.spell == null) continue
      const name = c.spellInfo.name
      const kind = SURVIVAL_SLOTS[p.loadout.indexOf(c.spell)] ?? consumableUse(name) ?? undefined
      if (!kind) continue
      const end = kind === 'potion' || kind === 'food' ? Math.min(potionTo, death?.t ?? potionTo) : to
      if (c.t > end) continue
      actions.push({ kind, spell: name, t: c.t })
    }
    const knockdown = fall('knockdown')
    const knockedDown = knockdown != null
    const down = death ?? knockdown
    const by = down ? (down.by?.kind === 'player' ? down.by.player.name : down.byName || null) : null
    const hit = damage.has(p.name)
    // a death or knockdown is a hit too, even when the damage itself was out of the recorder's view
    if (!hit && !actions.length && !death && !knockedDown) continue
    entries.push({
      player: p,
      hit: hit || death != null || knockedDown,
      damageTaken: damage.get(p.name) ?? 0,
      actions,
      knockedDown,
      died: death != null,
      fall: down ? { t: down.t, type: down.type === 'death' ? 'death' : 'knockdown', by } : null,
    })
  }
  return entries.sort((a, b) => b.damageTaken - a.damageTaken)
}

function distance(a: Vec2, b: Vec2): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1])
}

/** Angle (degrees) at `from` between the directions to `a` and to `b`. */
function angle(from: Vec2, a: Vec2, b: Vec2): number {
  const a1 = Math.atan2(a[1] - from[1], a[0] - from[0])
  const b1 = Math.atan2(b[1] - from[1], b[0] - from[0])
  const diff = Math.abs(a1 - b1) % (2 * Math.PI)
  return (Math.min(diff, 2 * Math.PI - diff) * 180) / Math.PI
}

/** Weiszfeld's algorithm: point minimizing the sum of distances (robust to one far-off aim). */
function geometricMedian(points: Vec2[]): Vec2 {
  let x = points.reduce((s, p) => s + p[0], 0) / points.length
  let y = points.reduce((s, p) => s + p[1], 0) / points.length
  for (let i = 0; i < 50; i++) {
    let nx = 0
    let ny = 0
    let w = 0
    for (const p of points) {
      const d = Math.max(Math.hypot(p[0] - x, p[1] - y), 1e-6)
      nx += p[0] / d
      ny += p[1] / d
      w += 1 / d
    }
    x = nx / w
    y = ny / w
  }
  return [x, y]
}

export function fmtMs(ms: number): string {
  return Math.abs(ms) >= 1000 ? `${(ms / 1000).toFixed(2)}s` : `${Math.round(ms)}ms`
}
