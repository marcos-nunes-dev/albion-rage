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
import { callConfirmsDrop } from './calls'
import type { Comp, DefenseRole } from './comp'
import { evaluateAttack, FREEZE_ROLE_ID, tally } from './evaluate/attack'
import { fmtMs } from './evaluate/common'
import { answeredOwnHarm, ENGAGE_AFTER_MS, evaluateDefense, judgeUseAfter } from './evaluate/defense'
import type { DefenseEvaluation, DefenseResult, PhaseEvaluation } from './evaluate/types'
import { type Burst, type Engagement, inFront } from './phases'
import { anyBetween } from './util'
import { dropSpells, isDropSpell, type Player, positionAt, type World } from './world'

export {
  blameLateGroups,
  type CcHold,
  CHAIN_GAP_MS,
  coreSpread,
  ELSEWHERE_METERS,
  FOLLOW_UP_MS,
  gradeTiming,
  OTHER_CC_MIN,
  tally,
} from './evaluate/attack'
export { fmtMs } from './evaluate/common'
export { DANGER_HP } from './evaluate/defense'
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
export { NO_DATA, NOT_GRADED, VIEW_METERS } from './evaluate/types'
export { areaCenter } from './util'

/** A cast seen this close to a burst action's cast is that action (two recorders' clocks). */
const SAME_CAST_MS = 100

/** Players of the call's group in a burst for it to be the group's drop. */
const GROUP_IN_DROP = 2
/** Enemies the group's opening CC must catch for a burst of another group to be the group's drop. */
const GROUP_CC_ENEMIES = 3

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
    !dropGroup ||
    new Set(burst.actions.filter((a) => dropGroup.has(a.player.name) && inFront(burst, a.player)).map((a) => a.player.name)).size >=
      GROUP_IN_DROP
  // a front's drop (an alliance's guild on its own call, phases.ts splitFronts) judges only that front: another guild
  // is never asked for a call it did not follow (2026-12-16 review: 40 "não usou" of one guild in the other's drops)
  const judgedIn = (burst: Burst) => (burst.front ? onCall.filter((p) => inFront(burst, p)) : onCall)
  const theirs = engagement.phases.flatMap((p) => (p.theirs ? [p.theirs] : []))
  const enemyStarts = theirs.map((b) => b.start)
  // when each of their engages landed (phases.ts landingOf): a freeze in our drop answering one is timed from it
  const enemyLandings = theirs.map((b) => b.landedAt ?? b.start)
  // their engage that opened while our drop was still going: what peeled it is theirs (evaluateAttack)
  const nextEnemy = (ours: Burst) => theirs.find((b) => b.start > ours.start) ?? null
  // a cast is one drop's use: the waves next to it never judge it again, whether it is an action of theirs or a cast
  // an earlier drop already judged (a late use, a cut cast, a freeze: 2026-12-18 audit, one cast judged in two waves)
  const bursts = engagement.phases.flatMap((p) => (p.ours ? [p.ours] : []))
  const judged: { player: string; t: number }[] = []
  const usedOutside = (ours: Burst) => (player: string, t: number) =>
    bursts.some((b) => b !== ours && b.actions.some((x) => x.player.name === player && Math.abs(x.castT - t) <= SAME_CAST_MS)) ||
    judged.some((x) => x.player === player && Math.abs(x.t - t) <= SAME_CAST_MS)
  const attacks = engagement.phases.map((phase) => {
    if (!phase.ours) return null
    // a drop spent on nothing (phases.ts emptyDrops): shown with who dropped together, nobody judged
    if (phase.ours.empty) {
      const shown = evaluateAttack(phase.ours, [], world, gd, comp, null, enemyLandings, usedOutside(phase.ours))
      return {
        ...shown,
        results: [],
        ...tally([]),
        burst: true,
        empty: true,
        synced: [...new Set(phase.ours.actions.map((x) => x.player.name))].sort(),
      }
    }
    const evaluation =
      phase.call || ofGroup(phase.ours)
        ? evaluateAttack(phase.ours, judgedIn(phase.ours), world, gd, comp, nextEnemy(phase.ours), enemyLandings, usedOutside(phase.ours))
        : {
            ...evaluateAttack(phase.ours, [], world, gd, comp, nextEnemy(phase.ours), enemyLandings, usedOutside(phase.ours)),
            otherGroup: true,
          }
    for (const r of evaluation.results) if (r.castT != null) judged.push({ player: r.player.name, t: r.castT })
    return evaluation
  })
  // a freeze cast is shown once: the drop that shows it keeps it, the engages leave it
  const inOurDrop = new Set(
    attacks.flatMap((a) =>
      (a?.results ?? []).flatMap((r) => (r.role.id === FREEZE_ROLE_ID && r.castT != null ? [`${r.player.name}|${r.castT}`] : [])),
    ),
  )
  // the defensive casts each engage judged, in order: a later engage never judges one again (2026-12-22 audit A-22-3)
  const judgedCasts = new Map<string, number>()
  const evaluated: PhaseEvaluation[] = engagement.phases.map((phase, i) => ({
    phase,
    attack: attacks[i] ?? null,
    defense: phase.theirs
      ? evaluateDefense(
          phase.theirs,
          present,
          onCall,
          world,
          gd,
          comp,
          enemyStarts.find((t) => t > (phase.theirs as Burst).start) ?? null,
          inOurDrop,
          bursts,
          judgedCasts,
        )
      : null,
  }))
  // the first use of a defensive's skill after a moment, and whether our drop showed it: what "held it" says
  const nextUse = (p: Player, role: DefenseRole, after: number) => {
    const drop = dropSpells(p, role, gd)
    const c = (world.spellsByPlayer.get(p.name) ?? []).find((x) => x.t > after && x.spellInfo != null && isDropSpell(x.spellInfo, drop))
    return c == null ? null : { t: c.t, inOurDrop: inOurDrop.has(`${p.name}|${c.t}`), spell: c.spellInfo?.name ?? null }
  }
  heldForBigger(evaluated, nextUse)
  oneCastOneDefense(evaluated, (spell) => gd.spellLabel(spell))
  oneUseOneVerdict(evaluated, nextUse, (spell) => gd.spellLabel(spell))
  return evaluated
}

/**
 * One cast, one defense verdict: a defensive cast two engages both read (a Hallowfall "na 2ª investida" on one and
 * "reagiu 2,81 s antes" on the next: 2026-12-22 audit A-22-3) is judged where it was on time, else in the first; the
 * other one says it was spent there (on cooldown, never a fault).
 */
export function oneCastOneDefense(evaluated: PhaseEvaluation[], label: (spell: string) => string = (s) => s): void {
  const seen = new Map<string, { r: DefenseResult; d: DefenseEvaluation }>()
  const onTime = (r: DefenseResult) => r.status === 'ok'
  for (const ev of evaluated) {
    const d = ev.defense
    if (!d) continue
    for (const r of d.results) {
      if (r.castT == null) continue
      const key = `${r.player.name}|${r.castT}`
      const first = seen.get(key)
      if (!first) {
        seen.set(key, { r, d })
        continue
      }
      // the later engage keeps it when it was on time there and not in the first; on time in both, the engage it answered:
      // the last one that had landed when it was cast
      const t0 = r.castT
      // (the first one's answer to the harm that made it owed past its window stays there: late-use gate 'owed')
      const keepLater = onTime(r) && (!onTime(first.r) || (!answeredOwnHarm(first.r) && landing(d) <= t0 && landing(d) > landing(first.d)))
      const [loser, keeper, loserD, keeperD] = keepLater ? [first.r, r, first.d, d] : [r, first.r, d, first.d]
      const name = loser.spell ? label(loser.spell) : 'a skill'
      const t = loser.castT as number
      // pressed after this engage landed, on time for the next one's own harm (a dense brawl: the next engage's period
      // opens a second after this one's harm, 2026-12-28 review of A-28-5): it was no cooldown here, just used for the
      // next one, judged there (oneUseOneVerdict's words)
      if (landing(keeperD) > landing(loserD) && t > landing(loserD)) {
        Object.assign(loser, {
          status: 'usedLater',
          castT: null,
          offsetMs: null,
          spell: null,
          cooldown: null,
          issues: [`usou ${name} ${fmtMs(t - landing(loserD))} depois, no engage seguinte (julgado lá)`],
        })
        if (keepLater) seen.set(key, { r: keeper, d: keeperD })
        continue
      }
      Object.assign(loser, {
        status: 'cooldown',
        castT: null,
        offsetMs: null,
        spell: null,
        cooldown: null,
        issues: [
          landing(keeperD) > landing(loserD)
            ? `usou ${name} já para o engage seguinte`
            : landing(loserD) > t
              ? `usou ${name} no engage anterior (${fmtMs(landing(loserD) - t)} antes): estava em recarga`
              : `usou ${name} no engage anterior: estava em recarga`,
        ],
      })
      if (keepLater) seen.set(key, { r: keeper, d: keeperD })
    }
  }
}

/**
 * One use, one verdict across engages: a defensive not used on an engage and used later, the next engage judging that
 * use late, is one delay blamed once (2026-12-22 review: a Hallowfall "não usou" at 307 s and "atrasado 7,24 s" at
 * 322 s for the same use at 330 s). The later engage keeps the verdict; this one says where it went (neutral).
 */
export function oneUseOneVerdict(
  evaluated: PhaseEvaluation[],
  nextUse: (p: Player, role: DefenseRole, after: number) => { t: number; spell?: string | null } | null,
  label: (spell: string) => string = (s) => s,
): void {
  const defenses = evaluated.flatMap((ev) => (ev.defense ? [ev.defense] : []))
  defenses.forEach((d, i) => {
    for (const r of d.results) {
      if (r.status !== 'notUsed') continue
      const next = nextUse(r.player, r.role, landing(d))
      if (!next) continue
      // the very next engage only: a use judged engages later is another moment, this one stays as it was
      const later = defenses[i + 1]?.results.find((x) => x.player.name === r.player.name && x.role.id === r.role.id && x.castT === next.t)
      if (later?.status !== 'late') continue
      const name = next.spell ? label(next.spell) : 'a skill'
      Object.assign(r, {
        status: 'usedLater',
        castT: null,
        offsetMs: null,
        spell: null,
        issues: [`usou ${name} ${fmtMs(next.t - landing(d))} depois, no engage seguinte (julgado lá)`],
      })
    }
  })
}

/** When an engage landed (its defense offsets count from it); older evaluations only know its start. */
const landing = (d: { enemyStart: number; enemyLanded?: number }) => d.enemyLanded ?? d.enemyStart

/** A defensive this long to come back is worth holding for the engage that matters. */
const HOLD_RECAST_MS = 45_000

/** An engage held through took under this share of the damage of the one the defensive was kept for: small next to it. */
const HELD_SHARE = 0.5

/**
 * A long-recast defensive (a Time Freeze's 72 s) not used on an engage and used later, before it would have been
 * back (2026-12-10: "did not use" on two pokes, then the freeze on the engage of 23 that followed):
 * - used while this engage was still on (after its window): late on this one, and never counted again on the next
 *   one (a cast is worth one engage: 2026-12-10, a freeze 8,2 s into an engage of 18 read "held" here and
 *   "early 4 s" on the next);
 * - used after it ended (or on time for the next one), on an engage it was small next to (none of ours fell and it
 *   took under HELD_SHARE of the other's damage): held for it, which was right;
 * - otherwise it stays "did not use" (2026-12-10: "held" on 7,5k for an engage of 8,1k).
 * "Used it N s later" is its next use, its first cast after the engage (`nextUse`), wherever it was: our drop says so
 * (2026-12-10: "held for a bigger engage: used it 39 s later" for a freeze used 9 s later in our drop; the 39 s were
 * the engage where it was used again).
 */
export function heldForBigger(
  evaluated: PhaseEvaluation[],
  nextUse: (p: Player, role: DefenseRole, after: number) => { t: number; inOurDrop: boolean; spell?: string | null } | null = () => null,
): void {
  const defenses = evaluated.flatMap((ev) =>
    ev.defense ? [{ d: ev.defense, end: ev.phase.theirs?.end ?? ev.defense.enemyStart, burst: ev.phase.theirs }] : [],
  )
  defenses.forEach(({ d, end, burst }, i) => {
    // their next dive, when it came right after this one somewhere else (phases.ts apartDives): one answered there on
    // time was no late answer to this one (2026-12-20: once one engage, "reagiu 7 s depois"); held for it when this one
    // was small next to it, else not used here, saying where it went
    const nextDive = defenses[i + 1]
    const split = nextDive && burst && nextDive.burst?.afterDive === burst ? nextDive : null
    for (const r of d.results) {
      if (split && r.status === 'notUsed') {
        const used = split.d.results.find(
          (x) =>
            x.player.name === r.player.name && x.role.id === r.role.id && x.castT != null && (x.status === 'ok' || x.status === 'early'),
        )
        if (used) {
          const after = fmtMs((used.castT as number) - landing(d))
          if (!d.survival.some((s) => s.fall) && d.damageTaken < split.d.damageTaken * HELD_SHARE) {
            r.status = 'calm'
            r.issues = [`segurou para a investida seguinte deles: usou ${after} depois`]
          } else r.issues = [...r.issues, `usou ${after} depois, na investida seguinte deles`]
          continue
        }
        // used in the seconds both dives once shared, and the next dive did not judge it (it never struck them): the late
        // answer to this one it was before they were split, never a harsher "não usou"
        const next = nextUse(r.player, r.role, d.enemyStart)
        const horizon = (split.burst?.end ?? split.d.enemyStart) + ENGAGE_AFTER_MS
        // one cast, one verdict: judged in the next dive (late there), it is that one's; here, where it went
        const there = next && split.d.results.some((x) => x.player.name === r.player.name && x.role.id === r.role.id && x.castT === next.t)
        if (next && there) {
          r.issues = [...r.issues, `usou ${fmtMs(next.t - landing(d))} depois, na investida seguinte deles`]
          continue
        }
        if (next && next.t <= horizon) {
          // through the late gate (judgeUseAfter): late only with position seen and readiness certain
          const judged = judgeUseAfter(r, next.t, next.spell ?? null)
          if (judged) Object.assign(r, { ...judged, player: r.player, role: r.role })
          continue
        }
      }
      const recast = r.cooldown?.recastMs
      if (r.status !== 'notUsed' || recast == null || recast < HOLD_RECAST_MS) continue
      for (const { d: later } of defenses.slice(i + 1)) {
        if (later.enemyStart - d.enemyStart >= recast) break
        const used = later.results.find(
          (x) => x.player.name === r.player.name && x.role.id === r.role.id && x.castT != null && x.status !== 'interrupted',
        )
        if (!used) continue
        const t = used.castT as number
        // inside this engage but on time for the next one (two engages back to back): the next one's
        if (t <= end && used.status !== 'ok') {
          // this engage's use, through the late gate (judgeUseAfter); the next one never judges it again
          const judged = judgeUseAfter(r, t, used.spell)
          if (judged) Object.assign(r, { ...judged, player: r.player, role: r.role })
          Object.assign(used, {
            status: 'cooldown',
            castT: null,
            offsetMs: null,
            spell: null,
            issues: [`usou ${fmtMs(landing(later) - t)} antes, ainda no engage anterior`],
          })
        } else if (!d.survival.some((s) => s.fall) && d.damageTaken < later.damageTaken * HELD_SHARE) {
          // used again before that engage (in our drop): its next use is that one
          const next = nextUse(r.player, r.role, d.enemyStart)
          const use = next && next.t > end && next.t < t ? next : { t, inOurDrop: false }
          r.status = 'calm'
          r.issues = [
            `segurou para ${use.inOurDrop ? 'o nosso drop' : 'um engage maior'}: usou ${Math.round((use.t - landing(d)) / 1000)} s depois`,
          ]
        }
        break
      }
    }
  })
}

/**
 * Which of our bursts are judged as drops, once the fight is read (styles.ts readDrops): one confirmed by a call
 * of ours, or a synced drop of our call's group (2+ of the group in the group that dropped together, or the
 * group's CC opening it on GROUP_CC_ENEMIES or more). A synced drop of another group of our side judges nobody
 * (otherGroup); a burst that was no drop, or any burst of a fight too small to read (`weak`), shows its damage and
 * judges nobody (burst).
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
    if (!a || !ev.phase.ours || a.empty) continue
    const users = synced.get(ev)
    if (users) a.synced = [...users].sort()
    const strip = (flag: 'burst' | 'otherGroup') => {
      ev.attack = { ...a, results: [], ...tally([]), [flag]: true }
    }
    // a front's drop with none of our group in its front is another guild's, a call nearby or not (matchCalls already
    // gives a front only its own guild's calls)
    if (group && ev.phase.ours.front && !a.otherGroup && !ev.phase.ours.actions.some((x) => group.has(x.player.name))) {
      strip('otherGroup')
      continue
    }
    // a few of a front's own damage in another's drop (a solo bomb, phases.ts splitFronts): shown, no one judged, call
    // or not (the rest of their guild missed no call)
    if (ev.phase.ours.few && !a.otherGroup) {
      strip('burst')
      continue
    }
    if (a.otherGroup || callConfirmsDrop(ev.phase.call)) continue
    if (weak || !users) {
      strip('burst')
      continue
    }
    if (!group) continue
    const ofGroup = [...users].filter((n) => group.has(n)).length >= GROUP_IN_DROP
    // a CC of the group that opened the drop (its first CC) and caught a pack: one loose CC of ours on one enemy
    // never makes another guild's drop ours (2026-12-10: a slam on 1 enemy for 64 damage, two "Não usou")
    const opener = ev.phase.ours.actions
      .filter((x) => x.effectT != null && x.player.attackRole?.id === anchorRole)
      .sort((x, y) => (x.effectT as number) - (y.effectT as number))[0]
    const groupCc = opener != null && group.has(opener.player.name) && opener.targets.size >= GROUP_CC_ENEMIES
    if (!ofGroup && !groupCc) strip('otherGroup')
  }
}

/** An enemy Demon Armor's reflect counts at a drop's point when its aura was cast this long before (reflect.ts window)… */
const REFLECT_BEFORE_MS = 6500
/** …this close to the point. */
const REFLECT_NEAR_M = 15

/**
 * A front's drop (styles.ts readDrops) asks the drop skill only of who was
 * part of it (albion-expert, 2026-12-22): a drop member of the front (one who dropped with it at least once; a damage
 * dealer with no drop skill seen), and never under an enemy Demon's reflect at the point (holding it there is right).
 * Others' "não usou" leave the drop (not of this call). Under the reflect, in any drop, it says so, not graded (5410
 * #18, 2026-12-21: two bows held their E while the enemy Demon reflected at the point: right). The rest of the
 * verdict (alive, on foot, ready, placed in reach) is the drop's own (evaluate/attack.ts).
 */
export function trimHeldDrops(
  drops: readonly { ev: PhaseEvaluation; front?: { members: ReadonlySet<string>; at: [number, number] | null } }[],
  world: World,
): void {
  for (const d of drops) {
    const a = d.ev.attack
    const burst = d.ev.phase.ours
    if (!a || !burst || a.burst || a.otherGroup) continue
    // the drop's point: where the front's part landed, else the drop's reference
    const at = d.front?.at ?? (a.reference ? [a.reference[0], a.reference[1]] : null)
    const reflect =
      at != null &&
      [...world.players.values()].some(
        (p) =>
          !p.friendly &&
          (world.spellsByPlayer.get(p.name) ?? []).some((c) => {
            if (c.t < burst.start - REFLECT_BEFORE_MS || c.t > burst.end || !isDemonCast(c.spellInfo?.name)) return false
            const where = c.target ?? positionAt(world, p.name, c.t)
            return where != null && Math.hypot(where[0] - at[0], where[1] - at[1]) <= REFLECT_NEAR_M
          }),
      )
    const results = a.results.flatMap((r) => {
      if (r.status !== 'notUsed') return [r]
      if (d.front && !d.front.members.has(r.player.name)) return []
      if (reflect)
        return [
          { ...r, status: 'calm' as const, issues: ['segurou a skill de drop: a Armadura Demoníaca deles refletia no ponto do drop'] },
        ]
      return [r]
    })
    if (results.length !== a.results.length || results.some((r, i) => r !== a.results[i]))
      d.ev.attack = { ...a, results, ...tally(results) }
  }
}

const isDemonCast = (name: string | undefined) => name === 'REFLECTAREA' || (name?.startsWith('REFLECTAREA#') ?? false)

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
