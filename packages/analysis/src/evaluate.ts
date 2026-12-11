// Grades each phase against the composition:
//  - attack/counter/trade (our burst): role order, timing against the anchor (the comp's anchorRole),
//    and where/at whom each skill landed (spatial);
//  - defense/trade (their burst): did our defensive roles react inside their window, together?
// Every player of the relevant roles who was in the engagement gets a status, so nobody is
// silently missing: ok | late | early | missed (used, no effect) | notUsed | uncovered (no recorder
// saw them, so we cannot tell) | anchor.
//
// Here: each phase's two sides and whose calls they are. Its parts: evaluate/attack.ts (our drop),
// defense.ts (their engage), geometry.ts (distances, angles), common.ts (why a player could not act),
// types.ts (the statuses and shapes).

import type { GameData } from '@ang/game-data'
import type { Comp } from './comp'
import { evaluateAttack, tally } from './evaluate/attack'
import { evaluateDefense } from './evaluate/defense'
import type { PhaseEvaluation } from './evaluate/types'
import type { Burst, Engagement } from './phases'
import { anyBetween } from './util'
import type { Player, World } from './world'

export { blameLateGroups, gradeTiming, kiteDrop, tally } from './evaluate/attack'
export { fmtMs } from './evaluate/common'
export type {
  AttackEvaluation,
  AttackResult,
  AttackStatus,
  DefenseEvaluation,
  DefenseResult,
  DefenseStatus,
  DropEnemy,
  DropSetup,
  DropUse,
  EnemyDefense,
  EngageStoppers,
  PhaseEvaluation,
  SurvivalEntry,
  SurvivalKind,
} from './evaluate/types'
export { NOT_GRADED } from './evaluate/types'
export { areaCenter } from './util'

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
 * Which of our bursts are judged as drops, once the fight is read (styles.ts readDrops): one confirmed by a call
 * of ours, or a synced drop of our call's group (2+ of the group in the group that dropped together, or a CC
 * of the group in it). A synced drop of another group of our side judges nobody (otherGroup); a burst that was
 * no drop, or any burst of a fight too small to read (`weak`), shows its damage and judges nobody (burst).
 * The judged ones keep who dropped together (`synced`).
 */
export function judgeDrops(
  evaluated: PhaseEvaluation[],
  synced: ReadonlyMap<PhaseEvaluation, ReadonlySet<string>>,
  group: Set<string> | null,
  weak: boolean,
  anchorRole: string,
): void {
  for (const ev of evaluated) {
    const a = ev.attack
    if (!a || !ev.phase.ours) continue
    const users = synced.get(ev)
    if (users) a.synced = [...users].sort()
    if (a.otherGroup || ev.phase.call) continue
    const strip = (flag: 'burst' | 'otherGroup') => {
      ev.attack = { ...a, results: [], ...tally([]), [flag]: true }
    }
    if (weak || !users) {
      strip('burst')
      continue
    }
    if (!group) continue
    const ofGroup = [...users].filter((n) => group.has(n)).length >= GROUP_IN_DROP
    const groupCc = ev.phase.ours.actions.some(
      (x) => x.effectT != null && group.has(x.player.name) && x.player.attackRole?.id === anchorRole,
    )
    if (!ofGroup && !groupCc) strip('otherGroup')
  }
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
