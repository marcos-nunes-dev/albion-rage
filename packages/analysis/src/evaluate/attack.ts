// Our drop (attack/counter/trade): role order, timing against the anchor, where and at whom each skill landed,
// the combo, the setup and the scoreboard after it.

import { median, type Vec2 } from '@ang/albion'
import type { GameData, SpellShape } from '@ang/game-data'
import { cleansedSomething, isCleanse, isPurge } from '../cleanse'
import { type AttackRole, type Comp, SLOTS } from '../comp'
import { ccEnd, ccOfHit, ccSource, HOLDS_POSITION_CC } from '../control'
import { type CooldownInfo, cooldownAt } from '../cooldown'
import { castOrigin, positions, trackPositionAt as trackAt } from '../enemy-attack'
import type { Burst, MajorAction } from '../phases'
import { CORE_MS, type Core, DROP_OWN_MS, inFront, kiteDrop, landingWindowMs, syncedCores } from '../phases'
import { dropReach, type Reach, type ReachUse, skillReach } from '../reach'
import { areaCenter, between, damages, formOwner, inFamily, loadoutRoot, maxOf, minOf, ofSkill } from '../util'
import { weaponRole } from '../weapon-roles'
import {
  acrossSides,
  armedAt,
  bomberTransform,
  type Cast,
  dropSpells,
  isDropSpell,
  isOwnDropCast,
  isPlayerCast,
  markPlayers,
  type Player,
  parentCasts,
  positionAt,
  RESPAWN_CAST,
  type World,
} from '../world'
import {
  cutCast,
  cutIssue,
  cutKind,
  dropUseTime,
  EDGE_SLACK_MS,
  fmtMs,
  HELD_STATUS,
  heldBy,
  inTiming,
  pressedAt,
  whyAbsent,
} from './common'
import { defensiveFreeze, FREEZES_ENEMIES, type FreezeUse, freezeUse, THAW_SLACK_MS } from './freeze'
import { angle, distance, distanceTo, ENGAGE_POSITION_MS, geometricMedian, segmentDistance, unknownDistance } from './geometry'
import {
  type AttackEvaluation,
  type AttackResult,
  type AttackStatus,
  type DropEnemy,
  type DropSetup,
  type DropUse,
  type EnemyDefense,
  NOT_GRADED,
  VIEW_METERS,
} from './types'

/**
 * `theirNext`: their next engage. A long burst of ours that runs into it: a skill of ours that landed once it was
 * on and hit enemies who used a skill in it and were no targets of the drop (a CC peeling their divers) belongs to
 * their engage, never a late part of our drop (2026-12-10: four peel CCs of a 12 s burst read "Usou (atrasado)"). Shown apart ('peel'), never
 * hidden. One that hit only the drop's targets is still our drop, late (2026-12-10: a slam 3,8 s in on 4 enemies,
 * none of them their divers, was left out of the drop).
 */
export function evaluateAttack(
  whole: Burst,
  present: Player[],
  world: World,
  gd: GameData,
  compIn: Comp,
  theirNext: Burst | null = null,
  /** When each of their engages of the fight opened: a freeze in one's window is its defense, not our drop's. */
  enemyStarts: readonly number[] = [],
  /**
   * A cast of `player` at `t` that is a use of another drop of ours (a neighbour wave's action): judged there, never
   * again here (2026-12-15 audit: one Arcane Orb read "atrasado" in one wave and "acertou só mob" in the next).
   */
  usedElsewhere: (player: string, t: number) => boolean = () => false,
): AttackEvaluation {
  const cut = theirNext != null && theirNext.start >= whole.start + DROP_OWN_MS && theirNext.start < whole.end ? theirNext.start : null
  const landedBy = (x: MajorAction) => x.effectT ?? x.castT
  const beforeCut = (x: MajorAction) => cut == null || landedBy(x) < cut
  // who used a skill in their engage and was no target of our drop (its skills' victims, as the drop's sequence
  // shows them): hitting them once it was on is peeling it. A drop target that also dived is still the drop's
  // (2026-12-10: a slam 8,1 s in on 5 targets of the drop)
  const peeled = new Map<MajorAction, string[]>()
  // ...and the uses that hit their divers too but stayed the drop's (onDropStill): in its sequence and score, never late
  const kept = new Set<MajorAction>()
  // a use's own hits: up to the player's next use (two slams 3 s apart are two uses)
  const next = (x: MajorAction) =>
    Math.min(x.castT + SEQUENCE_HIT_MS, minOf(whole.actions.filter((y) => y.player === x.player && y.castT > x.castT).map((y) => y.castT)))
  // a synced core's skills are a drop, never peel (phases.ts splitAtCores gives a core after their engage its own phase;
  // one opening just before the cut keeps its skills here)
  const cores = cut == null ? [] : syncedCores(whole.actions, compIn)
  const inCore = (x: MajorAction) =>
    !x.follows &&
    x.player.attackRole != null &&
    cores.some((c) => c.players.has(x.player.name) && x.castT >= c.t && x.castT <= c.t + CORE_MS)
  if (cut != null) {
    const targets = new Set(whole.actions.filter(beforeCut).flatMap((x) => [...victimsOf(x, world).victims]))
    const divers = new Set(theirNext?.actions.map((x) => x.player.name).filter((n) => !targets.has(n)))
    for (const x of whole.actions) {
      if (beforeCut(x) || inCore(x)) continue
      const hit = [...victimsOf(x, world, next(x)).victims]
      const on = hit.filter((v) => divers.has(v))
      // still the drop's (onDropStill: 2026-12-28 audit A-28-14, a blade circle on 6, 2 of them divers, killing 3 of the
      // drop's targets, was taken out as peel and shown nowhere)
      if (!on.length) continue
      if (onDropStill(x, hit, targets, on.length, next(x), world, compIn.attack.anchorRole)) kept.add(x)
      else peeled.set(x, on)
    }
  }
  // the drop ends where their engage opened; its own skills landing after that stay in it, late
  const burst: Burst = cut == null ? whole : { ...whole, end: cut, actions: whole.actions.filter((x) => !peeled.has(x)) }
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

  // the drop is timed by those it judges (our call's group): another guild's tank or CC in the same burst is
  // no anchor of ours (2026-12-10: another guild's CC opened "our" drop and our brawlers read late/not used)
  const judgedNames = new Set(present.map((p) => p.name))
  const ours = present.length ? burst.actions.filter((x) => judgedNames.has(x.player.name)) : burst.actions
  // the drop's time is set by those who open and carry it: a form skill that only joined it (MajorAction.follows) is
  // judged against it, never moves it (2026-12-14: a Lightcaller's free dive in a drop made the Perma "atrasado")
  const shapers = ours.filter((x) => !x.follows)
  // our battle mounts' CC that held them in it (a Juggernaut's tornado): it opens the drop like the comp's CC and holds
  // them for the next one (albion-expert, 2026-12-19: bombers diving on our tornado read "adiantado"); never judged
  const mountHolds = (burst.mountCc ?? [])
    .filter((x) => x.effectT != null && (!present.length || judgedNames.has(x.player.name)) && beforeCut(x))
    .flatMap((x) => {
      const hold = ccHoldOf(x, world, gd)
      return hold ? [{ x, hold }] : []
    })
  const anchorCcs = [
    ...shapers.filter((x) => x.player.attackRole?.id === a.anchorRole && x.effectT != null),
    ...mountHolds.filter((m) => holdsInPlace(m.hold)).map((m) => m.x),
  ].sort((x, y) => (x.effectT as number) - (y.effectT as number))
  const anchorTimes = anchorCcs.map((x) => x.effectT as number)
  // when the group's drop was over: each player's first skill (before their engage cut it), in a run with no gap over
  // DROP_GAP_MS (a lone Orb 3 s after the bombing, a second use, is no part of it), and a beat to react
  const firstBy = new Map<string, number>()
  for (const x of ours.filter(beforeCut))
    firstBy.set(x.player.name, Math.min(firstBy.get(x.player.name) ?? Number.POSITIVE_INFINITY, landedBy(x)))
  const firsts = [...firstBy.values()].sort((a, b) => a - b)
  let groupLast = firsts[0] ?? Number.NaN
  for (const t of firsts.slice(1)) {
    if (t - groupLast > DROP_GAP_MS) break
    groupLast = t
  }
  const groupDropEnd = Number.isFinite(groupLast) ? groupLast + DROP_OVER_MS : Number.POSITIVE_INFINITY
  // 'start' mode without the anchor's own skill (no clap this time): the drop opens with its first hit,
  // by a player of the comp (allies outside it cast on their own: a loose skill seconds before the
  // drop would make the whole drop "late")
  const firstHit = (xs: MajorAction[]) => minOf(xs.flatMap((x) => (x.effectT == null ? [] : [x.effectT])))
  const byComp = firstHit(shapers.filter((x) => x.player.attackRole))
  const opener = Number.isFinite(byComp) ? byComp : firstHit(shapers)
  const firstCc = anchorTimes.length ? (anchorTimes[0] as number) : a.anchorMode === 'start' && Number.isFinite(opener) ? opener : null
  const bulkOf = (first: number | null) =>
    (comp.attack as KiteAttack).kiteDrop || first == null ? null : dropBulk({ ...burst, actions: shapers }, a.anchorRole, first)
  // the drop's point (where its skills' areas concentrate), each skill's area and the enemies each use hit
  const sequence = dropSequence(burst, world, gd)
  const point = dropPoint(sequence, cut, judgedNames)
  const useOf = (x: MajorAction) => sequence.find((y) => y.player === x.player && y.castT === x.castT) ?? null
  // a use on the drop's pack by where it fell (spotGap, ReachUse as skillReach): blaming (on the pack, so timed and maybe
  // late) its area's middle within PACK_METERS; crediting (a skill at the point that hit nobody went in with the bulk)
  // its footprint within it
  const onPackPlace = (use: Pick<DropUse, 'spell' | 'at' | 'from' | 'aim'> | null, at: Vec2 | null, how: ReachUse) =>
    use != null && at != null && spotGap(use, at, gd, how) <= PACK_METERS
  const areaOf = (x: MajorAction) => useOf(x)?.at ?? null
  const victims = new Map(burst.actions.map((x) => [x, victimsOf(x, world, next(x)).victims]))
  // the drop's targets: the enemies its skills hit (never one only a setup CC or an auto attack hit)
  const dropTargets = new Set(burst.actions.filter(beforeCut).flatMap((x) => [...(victims.get(x) ?? [])]))
  // the enemies the drop's skills hit, but those of `xs` (before their engage cut it)
  const hitByOthers = (...xs: MajorAction[]) =>
    new Set(burst.actions.filter((y) => !xs.includes(y) && beforeCut(y)).flatMap((y) => [...(victims.get(y) ?? [])]))
  /**
   * Where the drop was when `x` landed: the middle of the areas of the drop's other uses that landed within PACK_NOW_MS
   * of it on the drop's enemies (most of theirs hit by the rest of the drop; a pick elsewhere at that moment is no part
   * of it). The pack moves: seconds in, the drop's first point may be 20 m behind it. Null when no such use.
   */
  const pointAt = (x: MajorAction): Vec2 | null => {
    const t = landedBy(x)
    const near = burst.actions.flatMap((y) => {
      if (y === x || Math.abs(landedBy(y) - t) > PACK_NOW_MS) return []
      const at = areaOf(y)
      return at && (targetsShared(victims.get(y) ?? [], hitByOthers(x, y)).mostly ?? 0) > 0.5 ? [at] : []
    })
    return near.length ? geometricMedian(near) : null
  }
  /**
   * The pack a use fell on, one rule for every question (a late CC apart, the CC that opened the drop): on the drop's
   * when its area landed within PACK_METERS of the drop's point, else when more than half of its enemies were hit by the
   * rest of the drop's skills (before their engage cut it). Half of them: the drop's when its area reached where the
   * drop was at that moment (pointAt; a cone or a line along its whole length, from the caster), else another pack.
   * The blaming reading (on the pack is timed, maybe late): the area's middle, never only its footprint touching the
   * point (2026-12-28: an Orb's 27 m line through the spot, its middle 13 m off, on 2 of the drop's enemies and 7 others,
   * read on the pack and "fora de sincronia"). Never the middle alone for a direction either (2026-12-10: a curse cone
   * whose middle was 21,6 m off the point hit the drop's central target, and read as another pack; an Avalanche 4,6 s in,
   * 27 m from the drop's first point where the drop then was, on 1 enemy of the drop and 1 more read "outro pack" while a
   * Leap at the same place and moment read late). Its enemies outside the drop (`away`) and the drop's (`ofDrop`); null
   * when neither told it (its area or its enemies not seen).
   */
  const packOf = (x: MajorAction): { on: boolean; away: string[]; ofDrop: string[] } | null => {
    const use = useOf(x)
    const own = [...(victims.get(x) ?? [])]
    if (!use?.at || !point) return null
    if (onPackPlace(use, point, 'blame')) return { on: true, away: [], ofDrop: [] }
    if (!own.length) return null
    const hit = hitByOthers(x)
    const ofDrop = own.filter((v) => hit.has(v))
    const away = own.filter((v) => !hit.has(v))
    const mostly = targetsShared(own, hit).mostly as number
    if (mostly !== 0.5) return { on: mostly > 0.5, away, ofDrop }
    // where the drop then was: along the whole line or cone from the caster (its footprint), the original reading
    const here = pointAt(x)
    const at = use.at
    const from = gd.spellEffects(x.spell).targeting === 'direction' ? use.from : null
    const reach = here == null ? null : from ? segmentDistance(here, from, [2 * at[0] - from[0], 2 * at[1] - from[1]]) : distance(at, here)
    return { on: reach != null && reach <= PACK_METERS, away, ofDrop }
  }
  /** A use on another pack than the drop's (packOf): its enemies outside the drop and the drop's; null when on it or not seen. */
  const offPack = (x: MajorAction): OffPack | null => {
    const pack = packOf(x)
    return pack && !pack.on ? { away: pack.away, ofDrop: pack.ofDrop } : null
  }
  // the first CC on another pack than the drop's opens nothing of it: the first one on the pack does (packOpener)
  const onPack = bulkOf(firstCc)
    ? null
    : packOpener(
        anchorCcs,
        (x) => packOf(x)?.on ?? null,
        (x) => ccHoldOf(x, world, gd),
        (bulkSpan(burst.actions.filter(beforeCut))?.from ?? Number.POSITIVE_INFINITY) + a.anchorSyncMs,
      )
  const firstAnchor = onPack ?? firstCc
  // a CC landed alone well before the bulk of the drop (the tank opening early): the drop is timed from its bulk
  const bulk = bulkOf(firstAnchor)
  // the bulk of the drop landed before its first CC (3+ skills, the CC seconds after): the drop counts from the
  // bulk and the CC is the late one, never the bulk early (2026-12-10: four "adiantado 2,5 s" for a CC at 3,6 s)
  const ahead =
    bulk || a.anchorMode !== 'start' || !anchorTimes.length || firstAnchor == null
      ? null
      : bulkBeforeCc({ ...burst, actions: shapers }, a.anchorRole, firstAnchor, (x) => onPackPlace(useOf(x), point, 'credit'))
  const anchor = bulk?.t ?? ahead?.t ?? firstAnchor
  const anchorMissing = !anchorTimes.length

  // where the drop was aimed: the ground points of our skills in it
  // (our drop roles' skills: a healer's jump that opened the phase is no point of the drop; 2026-12-22 audit, a distance
  // read to a Hallowfall 46 m from the drop; none of them aimed: every skill's)
  // (the judged group's when it aimed any, as dropPoint: another front's skills are no point of this drop)
  const allAimed = burst.actions.filter(beforeCut).filter((x) => x.cast?.target)
  const ownAimed = allAimed.filter((x) => judgedNames.has(x.player.name))
  const aimed = ownAimed.length ? ownAimed : allAimed
  const roleAimed = aimed.filter((x) => x.player.attackRole != null)
  const dropPoints = (roleAimed.length ? roleAimed : aimed).flatMap((x) => (x.cast?.target ? [x.cast.target] : []))
  const opened = dropOpened(burst)
  // how long after it opened a use of the drop skill is still this drop's: LATE_CAST_MS from its first skill or from its
  // anchor, whichever came later, and never before the burst ended (2026-12-15 audit: a wave opened by another group,
  // our CC 11,7 s in and three Es 1-2,5 s after it read "não usou")
  const lateEnd = Math.max(Math.max(opened, anchor ?? opened) + LATE_CAST_MS, burst.end)
  const results: AttackResult[] = []
  /** Who landed another skill's CC (not the E, not a declared key nor a form's): its spell and how many it caught. */
  const followUps = new Map<string, { spell: string; label: string; enemies: number }>()
  // our drop skills, by player: what a freeze wasted or set up (freeze.ts)
  const dropSkillsOf = new Map<string, string[]>()
  for (const x of burst.actions) dropSkillsOf.set(x.player.name, [...(dropSkillsOf.get(x.player.name) ?? []), x.spell])
  const dropSkill = (who: Player, spell: string) => (dropSkillsOf.get(who.name) ?? []).some((s) => inFamily(spell, s))
  // who landed on enemies a freeze held, as they thawed: timed from the thaw when the freeze set the drop up, apart
  // from the drop when it was a pick of its own
  const setUp = new Map<string, ThawUse>()
  // our call's group's players whose drop skill landed, and when it first did: where the drop's bulk fell
  const firstLanded = new Map<string, number>()
  for (const x of ours)
    if (x.effectT != null) firstLanded.set(x.player.name, Math.min(firstLanded.get(x.player.name) ?? x.effectT, x.effectT))
  const groupLanded = [...firstLanded].map(([name, t]) => ({ name, t }))
  const thawedBy = (froze: FreezeUse, who: string) =>
    froze.setUp.has(who) && groupLanded.some((x) => x.name === who) && !froze.wasted.has(who)
  const ofTheDrop = (froze: FreezeUse) =>
    froze.wasted.size > 0 || [...froze.setUp.keys()].some((who) => thawedBy(froze, who)) || froze.t - opened <= DROP_OWN_MS
  // the drop's bulk (before their engage cut it), and whether `who`'s use landing at t (on a freeze's thaw) was part of
  // it: landed by its end, mostly on enemies the rest of the drop hit (a freeze aside)
  const dropBulkSpan = bulkSpan(burst.actions.filter(beforeCut))
  const inBulk = (who: string, t: number) => {
    const x = burst.actions.find(
      (y) => y.player.name === who && y.effectT != null && y.effectT <= t + THAW_USE_SLACK_MS && t - y.effectT <= BULK_WINDOW_MS,
    )
    if (!x || !dropBulkSpan || (x.effectT as number) > dropBulkSpan.to + THAW_USE_SLACK_MS) return false
    const isFreeze = (y: MajorAction) => FREEZES_ENEMIES.some((f) => inFamily(y.spell, f))
    const hit = new Set(burst.actions.filter((y) => y !== x && beforeCut(y) && !isFreeze(y)).flatMap((y) => [...(victims.get(y) ?? [])]))
    return (targetsShared(victims.get(x) ?? [], hit).mostly ?? 0) > 0.5
  }
  for (const fighter of present) {
    // as armed at the drop: a weapon swapped mid-fight changes what they can be asked for
    const p = armedAt(fighter, burst.start, comp, gd)
    // a Great Arcane's Time Freeze on enemies of our drop (freeze.ts): an error only when our drop skills landed
    // on them while frozen; the set-up of the drop when they landed as they thawed; a defense when the frozen
    // were hitting us (no part of the drop, nothing said here)
    const froze = freezeUse(world, gd, p, burst.start - EARLY_CAST_MS, burst.end, dropSkill)
    // a freeze of the drop is shown here, and only here (the defense leaves it: evaluate.ts): one the drop's skills landed
    // on (frozen or as they thawed), or one in the drop's own first seconds whatever came of it. Later in a long burst
    // with nothing of the group on the frozen it is no part of the drop (an engage may judge it)
    if (
      froze &&
      !defensiveFreeze(froze) &&
      !inEngageWindow(p, froze.t, enemyStarts, world, gd) &&
      ofTheDrop(froze) &&
      // shown once: an earlier drop that showed it keeps it
      !usedElsewhere(p.name, freezeCast(p, froze.t, world)?.t ?? froze.t)
    ) {
      const n = froze.frozen.size
      const label = gd.spellLabel(froze.spell)
      const wasted = froze.wasted.size > 0
      // the set-up of the drop only when the bulk of the group's drop (half of its skills that landed, the freezer's
      // aside, THAW_BULK_MIN at least) fell as they thawed; else the group's skills on the frozen at the thaw are a
      // pick of its own, apart from the drop (2026-12-10: 2 Meteors on 1 enemy frozen 5 s after the drop opened made
      // the drop 4/8 read 7/11; one hit of another guild at the thaw read "preparou o drop" for a freeze the whole
      // drop had landed during)
      const drop = groupLanded.filter((x) => x.name !== p.name)
      const atThaw = drop.filter((x) => x.t >= froze.thaw - THAW_SLACK_MS && x.t <= froze.end + BULK_WINDOW_MS).length
      const prepared = atThaw >= THAW_BULK_MIN && atThaw * 2 >= drop.length
      const thawed = [...froze.setUp].filter(([name]) => drop.some((x) => x.name === name) && !froze.wasted.has(name))
      // a use at the thaw that landed by the end of the drop's bulk, mostly on the drop's enemies, is the drop's own:
      // on time (with the bulk, and on the thaw), never a pick apart (2026-12-10: a Meteor on 4 of the Cataclysm's
      // targets inside the bulk read "Pick à parte")
      const ofBulk = prepared ? [] : thawed.filter(([name, t]) => inBulk(name, t))
      const picks = thawed.filter((x) => !ofBulk.includes(x))
      const away = froze.t - opened
      const when = `${fmtMs(Math.abs(away))} ${away < 0 ? 'antes' : 'depois'} do drop abrir`
      for (const [name, t] of ofBulk) setUp.set(name, { t, status: 'ok', issue: `caiu no fim do ${label} de ${p.name}, no grosso do drop` })
      for (const [name, t] of picks)
        setUp.set(name, {
          t,
          status: prepared ? 'ok' : 'pick',
          issue: `caiu no fim do ${label} de ${p.name}: ${prepared ? 'o drop conta dali' : 'pick à parte, fora do drop'}`,
        })
      const enemies = `${n} ${n === 1 ? 'inimigo' : 'inimigos'}`
      // nothing of the group on the frozen, while or as they thawed: a line of its own, out of the grade (2026-12-10:
      // a freeze on 5 in the middle of our drop showed nowhere, neither here nor in the defense)
      const [status, issue]: [AttackStatus, string] = wasted
        ? [
            'missed',
            `usou ${label} no nosso drop: ${n} ${n === 1 ? 'inimigo ficou invulnerável' : 'inimigos ficaram invulneráveis'} ao drop`,
          ]
        : !thawed.length
          ? ['froze', `${label} em ${enemies}, ${when}: ninguém do grupo caiu neles no degelo`]
          : !picks.length
            ? ['froze', `${label} em ${enemies}, ${when}: o grosso do drop caiu neles no degelo`]
            : prepared
              ? ['ok', `${label} preparou o drop: ${n} ${n === 1 ? 'inimigo congelado' : 'inimigos congelados'} e o drop caiu no fim`]
              : ['pick', `${label} em ${enemies}, ${when}: pick à parte, fora do drop`]
      results.push({
        ...emptyResult(p, { ...FREEZE_ROLE, label }, status, issue, null),
        // its cast (the defense knows it by it) and when it landed
        castT: freezeCast(p, froze.t, world)?.t ?? froze.t,
        effectT: froze.t,
        spell: froze.spell,
        targets: n,
      })
      continue
    }
    const role = p.attackRole ?? autoAttackRole(p)
    if (!role) continue
    const action = firstAction.get(p.name)
    // used it only on their engage's divers: shown apart, out of the grade (their engage, not our drop)
    const peel = action ? null : [...peeled].find(([x]) => x.player.name === p.name)
    if (peel) {
      const [x, on] = peel
      const n = on.length
      results.push({
        ...emptyResult(
          p,
          role,
          'peel',
          `usou ${gd.spellLabel(x.spell)} ${fmtMs(landedBy(x) - (cut as number))} depois do engage deles abrir, em ${n} ${n === 1 ? 'inimigo que entrou' : 'inimigos que entraram'} (${on.join(', ')})`,
          null,
        ),
        spell: x.spell,
      })
      continue
    }
    if (!action) {
      // used it with no hit seen (a transform, hits out of view) or after the drop was over: not absent
      // (nor far: they came). Measured from the drop's first skill, never from a comp's anchor.
      const drop = dropSpells(p, role, gd)
      // (also just before it opened: a transform or a buff the drop's hits did not pick up). Only the skill
      // itself: a buff or stack other skills leave (Heroic Charge after a sword's Q) is no use of it, nor a bomber's
      // transform when its drop is the form's skill (bomberTransform)
      const transformOnly = bomberTransform(p, drop, gd, compIn.attack.anchorRole)
      const ownCasts = (world.spellsByPlayer.get(p.name) ?? []).filter(
        (c) =>
          c.t >= burst.start - EARLY_CAST_MS &&
          c.t <= lateEnd &&
          isPlayerCast(c) &&
          c.spellInfo != null &&
          c.spellInfo.name !== transformOnly &&
          // a bomber's form skill is judged in the drop it joined (bursts), never again in a neighbour's
          !(transformOnly != null && formOwner(c.spellInfo.name) === transformOnly) &&
          isOwnDropCast(c.spellInfo, drop, gd),
      )
      // a use of a neighbour drop of ours (a wave overlapping this one) is judged there, once: their next one is this one's
      const lateCast = ownCasts.find((c) => !usedElsewhere(p.name, c.t))
      if (!lateCast && ownCasts.length) continue
      // used once their engage was on: theirs to judge
      if (lateCast && cut != null && lateCast.t >= cut) continue
      if (lateCast?.spellInfo) {
        const name = lateCast.spellInfo.name
        // it hit enemies (a silence on 8 just before the drop's first skill): a use of the drop, timed like one, never
        // "missed" (2026-12-15 audit: an Arcane Orb on 8 enemies read "acertou só mob")
        const hit = lateCast.t <= burst.end ? enemiesHit(p, name, lateCast.t, world, landingWindowMs(name, gd, comp)) : null
        // ...on the drop's pack: one of its enemies, or aimed at its point; else another pack's, apart from the grade
        const aim = lateCast.target
        const onDrop =
          hit != null &&
          (!dropTargets.size ||
            [...hit.names].some((n) => dropTargets.has(n)) ||
            (aim != null && onPackPlace(castArea(world, gd, p.name, name, lateCast.t, aim), point, 'blame')))
        if (hit && !onDrop) {
          const n = hit.names.size
          const offset = lateCast.t - opened
          results.push({
            ...emptyResult(
              p,
              role,
              'otherPack',
              `usou ${gd.spellLabel(name)} ${(Math.abs(offset) / 1000).toFixed(1)}s ${offset < 0 ? 'antes' : 'depois'} da primeira skill do drop: acertou ${n} ${n === 1 ? 'inimigo' : 'inimigos'} fora do drop (${[...hit.names].join(', ')})`,
              null,
            ),
            castT: lateCast.t,
            spell: name,
            targets: n,
            aim: aim ?? null,
          })
          continue
        }
        if (hit) {
          results.push({
            ...emptyResult(p, role, 'ok', '', null),
            issues: [],
            castT: lateCast.t,
            effectT: hit.t,
            spell: name,
            targets: hit.names.size,
            aim: lateCast.target ?? null,
          })
          continue
        }
        const offset = lateCast.t - opened
        const when = `usou ${gd.spellLabel(name)} ${(Math.abs(offset) / 1000).toFixed(1)}s ${offset < 0 ? 'antes' : 'depois'} da primeira skill do drop`
        // after the drop ended: late; a damage skill with no hit: missed; a transform or buff: used
        const [status, issue]: [AttackStatus, string] =
          lateCast.t > burst.end
            ? ['late', `${when}, com o drop já acabado`]
            : damages(world, name)
              ? [
                  'missed',
                  `${when}: ${onMobOnly(p, name, lateCast.t, world, landingWindowMs(name, gd, comp)) ? 'acertou só mob' : 'não acertou nenhum inimigo'}`,
                ]
              : ['ok', `${when} (skill sem dano: só o tempo conta)`]
        results.push({
          ...emptyResult(p, role, status, issue, null),
          castT: lateCast.t,
          spell: lateCast.spellInfo.name,
          aim: lateCast.target ?? null,
        })
        continue
      }
      // getting on the mount as it opened and riding through it: riding in too
      const absent = whyAbsent(
        p,
        role,
        burst.start,
        coverage,
        world,
        gd,
        { graceMs: MOUNT_GRACE_MS, until: burst.end },
        burst.start - EARLY_CAST_MS,
      )
      // dead, riding in or on a battle mount: not in the fight yet (or any more), or not with the weapon, whatever the distance
      if (absent.status === 'dead' || absent.status === 'mounted' || absent.status === 'battleMount') {
        results.push(emptyResult(p, role, absent.status, absent.issue, absent.cooldown))
        continue
      }
      // started the drop skill in the drop and not finished: cut by their CC or a knock-back, they did go for it
      // (cutKind, as the defense: cut after the drop ended is a late use; cancelled with no CC seen is not used)
      const cutTry = cutCast(p, drop, burst.start - EARLY_CAST_MS, lateEnd, world, gd)
      // (one an earlier drop judged is that drop's)
      const broken = cutTry && !usedElsewhere(p.name, cutTry.t) ? cutTry : null
      if (broken) {
        const kind = cutKind(broken, burst.end)
        results.push({
          ...emptyResult(p, role, kind === 'cancelled' ? 'notUsed' : kind, cutIssue(broken, gd), null),
          ...(kind === 'cancelled' ? {} : { castT: broken.t }),
          spell: broken.spell,
        })
        continue
      }
      // the CC job done with another skill: a Q or W that held enemies in the drop (a Heavy Mace's root or pull), timed
      // like the E (its landing is graded with the drop's CCs: gradeTiming)
      const isCc = role.id === compIn.attack.anchorRole
      const bySlot = isCc ? ccBySlot(p, burst, world, gd, usedElsewhere) : new Map<number, SlotCc>()
      const need = isCc ? otherCcMin(world, dropTargets) : OTHER_CC_MIN
      const otherCc = isCc ? ccInDrop(bySlot, need, world.dropSlots?.get(p.name)) : null
      if (otherCc) {
        const what = `CC com ${gd.spellLabel(otherCc.spell)} no drop`
        // the drop's own CC (the E, the key they declared, a form's): timed, late stays late. Another skill's is their
        // drop use only on time; late, it was a follow-up and the E's verdict below is theirs (followUps, gradeTiming)
        const own = otherCc.slot === SLOTS.E || otherCc.declared || otherCc.form
        results.push({
          ...emptyResult(p, role, 'ok', otherCc.slot === SLOTS.E || otherCc.declared ? what : `${what} (não a E)`, null),
          castT: otherCc.t,
          effectT: otherCc.t,
          spell: otherCc.spell,
          targets: otherCc.enemies,
        })
        if (own) continue
        followUps.set(p.name, { spell: otherCc.spell, label: gd.spellLabel(otherCc.spell), enemies: otherCc.enemies })
      }
      // opened it with the helmet's or the armor's CC: the drop skill is still the E's job, said with the verdict; the E
      // on cooldown, that CC was their part (albion-expert, 2026-12-20)
      const helmet = isCc && !followUps.has(p.name) ? helmetCc(bySlot, need) : null
      if (helmet && (absent.status === 'cooldown' || absent.status === 'maybeCooldown')) {
        results.push({
          // the E's verdict (excused): accuracy measures the E's job only (albion-expert, 2026-12-20)
          // the helmet is no use of the drop skill: said in the verdict only (no castT: never in the drop's order, its chart
          // or the player's timeline as a drop use, and listed with who did not drop; 2026-12-20 review)
          ...emptyResult(p, role, absent.status, `CC com ${helmetText(helmet, gd)} · ${absent.issue}`, absent.cooldown),
        })
        continue
      }
      const opening = helmet ? `abriu com ${helmetText(helmet, gd)} · ` : ''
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
      // the enemy's CC on them in the drop (heldBy): a press the game refused, they went for it; held through it, they
      // could not; held for part of it, said with the verdict
      // from when their skill was due (the anchor's window for their role): a lone opener seconds ahead of the drop is
      // no time they should have dropped in (2026-12-20: frozen from the anchor through the bombing, free only before it)
      const due = anchor == null ? opened : Math.max(opened, anchor + roleWindow(role, comp)[0])
      const held =
        absent.status === 'notUsed'
          ? // at least the time to get into the drop: a tight drop of 0,5 s made any short stun "held through it" (2026-12-16 review);
            // at most until the group's drop was over (its last skill and a beat): free time after it asks no lone re-drop
            // (albion-expert, 2026-12-24 audit A-24-6: frozen through the whole bombing, 2,7 s free after it read "não usou")
            heldBy(
              p,
              drop,
              due,
              Math.max(Math.min(burst.end, groupDropEnd), anchor ?? opened, due + DROP_JOIN_SECONDS * 1000),
              'drop',
              world,
              gd,
              opened - EARLY_CAST_MS,
            )
          : null
      if (held && held.kind !== 'partial') {
        results.push({
          ...emptyResult(p, role, HELD_STATUS[held.kind], held.issue, absent.cooldown),
          ...(held.kind === 'refused' ? { castT: held.t } : {}),
        })
        continue
      }
      // where they were when the drop opened, and how far they could have come to drop: skill range +
      // area + on foot in DROP_JOIN_SECONDS (the blame reach: never the boots). Farther: out of the drop.
      const away = distanceTo(dropPoints, trackAt(positions(world).get(p.name), opened, ENGAGE_POSITION_MS, ENGAGE_POSITION_MS))
      const reach = dropReach(p, role, opened, DROP_JOIN_SECONDS, world, gd, coverage, 'blame')
      const limit = role.reachMeters ?? reach.total
      const placed = { distance: away, reach }
      const { status, cooldown, issue } = absent
      if (away != null && away > limit) {
        // within reach only with the boots (crediting: not seen on cooldown): said, never blamed (albion-expert, 2026-12-25)
        const boots =
          role.reachMeters || !reach.bootsSpell ? 0 : dropReach(p, role, opened, DROP_JOIN_SECONDS, world, gd, coverage, 'credit').boots
        const why = role.reachMeters ? `alcance ~${limit} m` : `alcance ≈ ${limit.toFixed(1)} m: ${describeReach(reach, gd)}`
        const text =
          boots > 0 && away <= limit + boots
            ? `estava a ${away.toFixed(1)} m do drop: só chegava com a bota (${gd.spellLabel(reach.bootsSpell as string)}; alcance ≈ ${limit.toFixed(1)} m sem ela)`
            : `estava a ${away.toFixed(1)} m do drop (${why}): não dava para chegar`
        results.push({ ...emptyResult(p, role, 'far', text, cooldown), ...placed })
        continue
      }
      // nobody saw where they were, but they were hitting an enemy of the drop in it: close, proven
      const near = away == null && status === 'notUsed' ? hitDropEnemy(p, burst, opened, world, dropTargets) : null
      const where =
        away != null
          ? `estava a ${away.toFixed(1)} m do drop, dava para chegar (alcance ≈ ${limit.toFixed(1)} m)`
          : near
            ? `acertou ${near}, alvo do drop, durante o drop: estava perto`
            : unknownDistance('drop', dropPoints)
      // nobody saw where they were: maybe in reach, maybe not. Said, never counted against them
      const final: AttackStatus = status === 'notUsed' && away == null && !near ? 'unplaced' : status
      // their W thrown in the drop that hit nobody: said, so the row is not read as doing nothing (2026-12-10: an
      // Armor Piercer at the point as the drop opened, on no one, missing from "não usou · estava perto")
      const wMiss = status === 'notUsed' ? missedW(p, burst, opened, world, gd) : null
      // a shapeshifter's human W is their part of the drop (the Earthrune's pull, its setup): thrown on no one, it
      // was used and missed, not "não usou" (2026-12-14: a Golem's pull on nobody read "sem usar com a skill pronta")
      if (wMiss && formWIsDrop(p, gd)) {
        results.push({ ...emptyResult(p, role, 'missed', wMiss, cooldown), ...placed })
        continue
      }
      const tried = `${wMiss ? ` · ${wMiss}` : ''}${held ? ` · ${held.issue}` : ''}`
      results.push({
        ...emptyResult(p, role, final, status === 'notUsed' ? `${opening}${issue}${tried} · ${where}` : `${opening}${issue}`, cooldown),
        ...placed,
        ...(near ? { near } : {}),
      })
      continue
    }
    results.push({
      player: p,
      role,
      status: action.effectT == null ? 'missed' : 'ok',
      castT: action.castT,
      effectT: action.effectT,
      ...(action.lingering ? { lingering: true } : {}),
      spell: action.spell,
      targets: action.targets.size,
      damage: 0,
      reflected: 0,
      issues:
        action.effectT == null
          ? [
              onMobOnly(p, action.spell, action.castT, world, landingWindowMs(action.spell, gd, comp))
                ? 'usou a skill e acertou só mob (nenhum inimigo)'
                : 'usou a skill mas não acertou nenhum inimigo',
            ]
          : [],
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
  // another skill's CC that was no drop CC of theirs (followUps): the E's verdict, judged on the way down, goes with it
  // and replaces it if it landed late (gradeTiming)
  for (const [name, use] of followUps) {
    const own = results.find((r) => r.player.name === name && r.effectT != null && r.spell === use.spell)
    const fallback = results.find((r) => r.player.name === name && r !== own)
    if (!own) continue
    if (fallback) results.splice(results.indexOf(fallback), 1)
    own.fallback = { result: fallback ?? null, label: use.label, enemies: use.enemies }
  }
  // the players themselves (armedAt gave a copy to whoever swapped weapons): everything later compares them
  for (const r of results) r.player = world.players.get(r.player.name) ?? r.player

  // a late CC that caught another pack (offPack) is no late part of this drop (2026-12-10: a slam 7,9 s in, 18 m off
  // the point, on 4 enemies of whom 1 was the drop's). Near the point, or mostly on the drop's enemies: late.
  const elsewhere = (r: AttackResult): OffPack | null => {
    const x = burst.actions.find((y) => y.player.name === r.player.name && y.castT === r.castT)
    return x ? offPack(x) : null
  }
  // a CC of our drop's CC players that held the drop's pack after the anchor (the tank's W root seconds after the E):
  // the drop's core going in together on it is on time with it, never late against the E (2026-12-28 audit A-28-3:
  // four DPS "atrasado" 4-7 s after the E, all of them within 1,6 s of the root the same tank put on 4)
  // when each use was used, for lateness: one source (common.ts dropUseTime) for every timing of the drop's uses
  const usedAt = (x: MajorAction) => dropUseTime(world, gd, x)
  const resultTime = (r: AttackResult) => {
    const x = burst.actions.find((y) => y.player.name === r.player.name && y.castT === r.castT)
    return x ? (usedAt(x) ?? (r.effectT as number)) : (r.effectT as number)
  }
  // only when the anchor's own window had no core (BULK_MIN of the drop's other roles): a core on the E and another on the
  // root 5 s later is a drop split in two, the second one late (albion-expert, 2026-12-28)
  const onAnchor =
    anchor == null
      ? 0
      : new Set(
          shapers
            .filter((y) => y.player.attackRole && y.player.attackRole.id !== a.anchorRole)
            .filter((y) => inTiming(usedAt(y), anchor, roleWindow(y.player.attackRole as AttackRole, comp)))
            .map((y) => y.player.name),
        ).size
  const holds =
    anchor == null || onAnchor >= BULK_MIN ? [] : packHolds(burst, world, gd, a.anchorRole, judgedNames, dropTargets, anchor, cut)
  // once the core went in on one, that hold is the drop's time for everyone landing from its window on: one anchor per
  // use, never the E for some and the root for others (2026-12-28: the fourth DPS read "7.42s depois da âncora" from
  // the E, 3.12 s after the root the three others were timed from)
  const resync = (r: AttackResult, window: readonly [number, number]): PackHold | null => {
    if (r.effectT == null) return null
    const t = resultTime(r)
    const x = burst.actions.find((y) => y.player.name === r.player.name && y.castT === r.castT)
    const own = x ? victims.get(x) : undefined
    // the latest hold it landed in or after the window of
    const on = holds.filter((h) => {
      if (t < h.t + window[0] - EDGE_SLACK_MS) return false
      // on the held pack: its enemies the drop's or the held ones (unseen: assumed; 2026-12-28 audit: a Scythe 1 s
      // after the root on one of the E's targets the root missed)
      if (own?.size && ![...own].some((v) => h.targets.has(v) || dropTargets.has(v))) return false
      // the core that went in on it: BULK_MIN of the group's other roles landing in its window
      const core = new Set(
        shapers.filter((y) => y.player.attackRole?.id !== a.anchorRole && inTiming(usedAt(y), h.t, window)).map((y) => y.player.name),
      )
      return core.size >= BULK_MIN
    })
    return on.at(-1) ?? null
  }
  gradeTiming(
    results,
    anchor,
    comp,
    bulk || ahead ? BULK_LABEL : anchorMissing ? 'primeira skill do drop' : null,
    (r) => ccHoldOf(r, world, gd),
    setUp,
    elsewhere,
    (r) => ahead?.members.has(r.player.name) ?? false,
    // (a pseudo result: the chain's texts read only its player; its press and landing, when it opened the drop)
    mountHolds.map((m) => ({ r: { player: m.x.player, castT: m.x.castT, effectT: m.x.effectT } as AttackResult, hold: m.hold })),
    resync,
    resultTime,
  )
  // a use kept in the drop past their engage's opening on the drop's targets (onDropStill) went in where the drop was:
  // never late for landing in their engage (albion-expert, 2026-12-28: whoever killed 3 read "atrasado" against the E)
  for (const r of results) {
    const x = burst.actions.find((y) => kept.has(y) && y.player.name === r.player.name && y.castT === r.castT)
    if (!x || r.status !== 'late') continue
    r.status = 'ok'
    delete r.orderLate
    r.issues = [`caiu ${fmtMs(landedBy(x) - (cut as number))} depois do engage deles abrir, nos alvos do drop`]
  }
  // on time, another skill's CC was their drop use: the E's verdict it carried is dropped
  for (const r of results) delete r.fallback
  // the rider whose mount's CC was in it took part: said, never graded (their job is the mount's: battleMount)
  for (const r of results) {
    if (r.status !== 'battleMount') continue
    const used = (burst.mountCc ?? []).find((x) => x.player.name === r.player.name && x.effectT != null)
    if (!used) continue
    r.issues = [`usou ${gd.spellLabel(used.spell)} da montaria no drop`]
    r.spell = used.spell
    r.castT = used.castT
    r.effectT = used.effectT
  }
  const earlyOpen = bulk ? openedEarly(results, bulk, firstAnchor as number, a.anchorRole) : undefined
  addDamage(results, { ...burst, end: Math.max(burst.end, maxOf(burst.actions.map(landedBy))) }, world)
  // the drop's center from the drop itself: a late CC landing on their engage does not move it
  const spatial = addSpatial(results, burst, world, gd, comp, sequence, judgedNames, cut)
  hitsOutOfView(results, sequence, world)
  missedElsewhere(results, spatial.reference, world, gd)

  const fu = followUp(burst, world)
  return {
    anchor,
    reference: spatial.reference,
    spread80: spatial.spread80,
    coreSpread80: coreSpread(results, syncedCores(burst.actions, comp)),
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

/** What a drop's absentee kept from acting (heldBy) reads as. */

/** A use landing this close before its first hit at the thaw is that use (its effect and its hit, a tick apart). */
const THAW_USE_SLACK_MS = 300

/** The bulk of a drop: the most of our skills landing within this long of each other. */
const BULK_WINDOW_MS = 2000
/** A first CC landing more than this before the bulk of the drop opened alone (the drop is timed from the bulk). */
const EARLY_OPEN_MS = 2000
/** Landed skills of the comp in the bulk for it to set the drop's time. */
const BULK_MIN = 3

/**
 * The CC that opened the pack the drop fell on, when the first CC of the drop's role (`ccs`, in landing order) landed
 * on another pack (`onPack` false: the drop's own pack rule, packOf; null when not seen), and the first one on it
 * landing as the drop's bulk began (by `by`) and not while the other one still held (then the two are one chain, the
 * first opening it). Null when the first CC is the drop's. Judged by its enemies, never its area alone (2026-12-10:
 * the area of a curse cone 21,6 m off the point made the Orb 1,14 s after it the anchor, while the cone had hit the
 * drop's central target: the Orb's "fora de sincronia" was lost and a Black Hole 1,95 s in read "encadeou").
 */
function packOpener(
  ccs: readonly MajorAction[],
  onPack: (x: MajorAction) => boolean | null,
  hold: (x: MajorAction) => CcHold | null,
  by: number,
): number | null {
  const first = ccs[0]
  if (!first || onPack(first) !== false) return null
  const near = ccs.find((x) => onPack(x) === true)
  if (!near || (near.effectT as number) > by) return null
  const held = hold(first)
  if (holdsInPlace(held) && stillHeld(held, near.effectT as number)) return null
  return near.effectT as number
}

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

/** Skills of the group landing as a freeze thawed (within BULK_WINDOW_MS) for it to have set the drop up, and half of the group's. */
const THAW_BULK_MIN = 2

/**
 * A skill of ours that landed on enemies a freeze held as they thawed (freeze.ts setUp), from `t`: timed from the
 * thaw when the freeze set the drop up ('ok'), or a pick of its own apart from the drop ('pick').
 */
export interface ThawUse {
  t: number
  status: 'ok' | 'pick'
  issue: string
}

/** The drop's bulk as the drop's time (gradeTiming's anchor label). */
const BULK_LABEL = 'grosso do drop'

/**
 * The bulk of a drop that went in before its first CC (`first`): BULK_MIN or more of the comp's other skills within
 * BULK_WINDOW_MS, all of them before the CC landed. A skill that hit nobody counts too when it was cast at the drop's
 * point (`atPoint`), from its cast: the bulk went in there, whether the enemies were held for it or not (2026-12-10: six
 * skills cast at the point in 1,1 s, the CCs 5,5 s later 21 m away; only one of the six hit, it read "adiantado 4,80 s"
 * and the CCs "Âncora" with no note). Null when the CC opened it or came inside its bulk.
 */
function bulkBeforeCc(
  burst: Burst,
  anchorRole: string,
  first: number,
  atPoint: (x: MajorAction) => boolean,
): { t: number; size: number; members: Set<string> } | null {
  const uses = burst.actions.filter(
    (x) => x.player.attackRole && x.player.attackRole.id !== anchorRole && (x.effectT != null || atPoint(x)),
  )
  const hits = uses
    .map((x) => x.effectT ?? x.castT)
    .filter((t) => t < first)
    .sort((x, y) => x - y)
  for (let i = 0, j = 0; i < hits.length; i++) {
    while (j < hits.length && (hits[j] as number) - (hits[i] as number) <= BULK_WINDOW_MS) j++
    // the earliest group of BULK_MIN: the drop opened there
    const t = hits[i] as number
    if (j - i < BULK_MIN || first - t <= BULK_WINDOW_MS) continue
    // who went in with it: cast by its end, landing (or cast, when it hit nobody) from its start
    const members = new Set(uses.filter((x) => x.castT <= t + BULK_WINDOW_MS && (x.effectT ?? x.castT) >= t).map((x) => x.player.name))
    return { t, size: j - i, members }
  }
  return null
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
 * A shapeshifter staff's family skills (the human W pull SHAPE_W_AREA_PULL): the transform's, whatever the loadout shows.
 * An Earthrune's W pull is at times the drop's setup (Marcos, 2026-12-10 and 2026-12-14): it is their part of the drop.
 */
const SHAPESHIFTER_HUMAN_SKILL = 'SHAPE_'

/** A use that hurt a mob within this long and no enemy player: the drop fell on a mob. */
const MOB_HIT_MS = 3000

/**
 * The skill hurt a mob (a camp, a boss) and no enemy: said, so the caller reads where the drop fell, not a bad aim
 * (2026-12-14 audit: a drop on a mob read seven "não acertou nenhum inimigo").
 */
function onMobOnly(p: Player, spell: string, t: number, world: World, effectMs: number): boolean {
  return (
    !enemiesHit(p, spell, t, world, effectMs) &&
    between(world.hits, t, t + MOB_HIT_MS).some(
      (h) =>
        h.change < 0 &&
        h.causerEntity?.kind === 'player' &&
        h.causerEntity.player.name === p.name &&
        h.targetEntity?.kind === 'mob' &&
        ofSkill(p, h.spellInfo.name, spell, world, h.t),
    )
  )
}

/**
 * The enemy players a use of `spell` cast at `t` reached within `windowMs` (landingWindowMs: what makes a
 * burst's action landed, phases.ts) (its damage or a landed effect with none: a
 * silence, a stun) and when it first did; null when none.
 */
function enemiesHit(p: Player, spell: string, t: number, world: World, windowMs: number): { t: number; names: Set<string> } | null {
  const names = new Set<string>()
  let first = Number.POSITIVE_INFINITY
  const reach = (caster: string | null, target: Player | null, at: number, name: string | undefined) => {
    if (caster !== p.name || !target || target.friendly === p.friendly || !name || !ofSkill(p, name, spell, world, at)) return
    names.add(target.name)
    first = Math.min(first, at)
  }
  for (const h of between(world.hits, t, t + windowMs))
    if (h.change < 0)
      reach(
        h.causerEntity?.kind === 'player' ? h.causerEntity.player.name : null,
        h.targetEntity?.kind === 'player' ? h.targetEntity.player : null,
        h.t,
        h.spellInfo?.name,
      )
  for (const c of between(world.casts, t, t + windowMs))
    if (c.kind === 'hit')
      reach(
        c.casterEntity?.kind === 'player' ? c.casterEntity.player.name : null,
        c.targetEntity?.kind === 'player' ? c.targetEntity.player : null,
        c.t,
        c.spellInfo?.name,
      )
  // a pull or a knockback reached them too, hit or not (2026-12-22 audit: a Black Hole that pulled an enemy to his death)
  for (const x of between(world.pushes, t, t + windowMs))
    reach(
      x.casterEntity?.kind === 'player' ? x.casterEntity.player.name : null,
      x.movedEntity?.kind === 'player' ? x.movedEntity.player : null,
      x.t,
      x.spellInfo?.name,
    )
  return names.size ? { t: first, names } : null
}

/** A shapeshifter whose human W (SHAPE_W_AREA_PULL) counts as their use of the drop (ccInDrop). */
function formWIsDrop(p: Player, gd: GameData): boolean {
  const e = p.loadout[SLOTS.E] ?? 0
  const w = p.loadout[SLOTS.W] ?? 0
  return e > 0 && w > 0 && gd.formSeconds(gd.spell(e).name) != null && gd.spell(w).name.startsWith(SHAPESHIFTER_HUMAN_SKILL)
}

/** Enemies a CC of another skill must catch to be the CC player's drop: a pick of 1 or 2 is not it (albion-expert, 2026-12-20). */
export const OTHER_CC_MIN = 3
/** Below this many players on a side, half the drop's targets is enough. */
const SMALL_FIGHT = 10

/** A CC skill of the player's loadout that landed on enemies in the drop: its slot, when, on how many, in an area or not. */
/** How far back a CC hit is traced to the cast it came from (a channel or an area's last pulse lands seconds later). */
const CC_CAST_BACK_MS = 8000

interface SlotCc {
  spell: string
  slot: number
  t: number
  enemies: number
  /** Its area (its own, a child's, or a line/cone it draws: gd.spellShape), or a transform's: the drop's kind of CC. */
  area: boolean
  /** A transform's form skill (the Golem's stun) or a shapeshifter's human W: the transform's slot's own use. */
  form: boolean
}

/**
 * The CC skills the player landed on enemies in the drop, one per loadout slot (the first landing, its enemies). A
 * transform's form skills with CC are its slot's (2026-12-10: a Golem's W pull on 3 enemies of the drop read "não usou
 * a Transformação"). The area is read from the hit's own spell or the loadout's (gd.spellShape: its own, else a child's,
 * else a parent's): the game data often has a cast's area only on its _EFFECT (2026-12-20 audit: a Mace's W pull on 5,
 * PBAOE_PULL_EFFECT's 7 m, read no area and "não usou o Salto, estava a 2 m").
 */
function ccBySlot(
  p: Player,
  burst: Burst,
  world: World,
  gd: GameData,
  usedElsewhere: (player: string, t: number) => boolean = () => false,
): Map<number, SlotCc> {
  const from = burst.start - EARLY_CAST_MS
  const to = burst.end
  // the cast a hit came from (their last cast of that skill before it): a cast another drop judged is that drop's, its
  // CC still landing here is no use of this one (2026-12-21: a Black Hole judged in its drop, its pull seconds later
  // read again "CC com Buraco Negro no drop" in the next)
  const own = world.spellsByPlayer.get(p.name) ?? []
  const castOf = (root: string, t: number) =>
    own.findLast((c) => c.t <= t && t - c.t <= CC_CAST_BACK_MS && c.spellInfo != null && loadoutRoot(gd, p, c.spellInfo.name) === root)
  // the slot of a transform (its E): its form's skills are that slot's use (2026-12-10: a Golem's pull read "(não a E)")
  const transform = WEAPON_SLOTS.find((s) => (p.loadout[s] ?? 0) > 0 && gd.formSeconds(gd.spell(p.loadout[s] as number).name) != null)
  const slotOf = (name: string): Omit<SlotCc, 't' | 'enemies'> | null => {
    if (!gd.spellEffects(name).cc.length) return null
    const root = loadoutRoot(gd, p, name)
    const area = gd.spellShape(name) != null || gd.spellShape(root) != null
    if (transform != null && root.startsWith(SHAPESHIFTER_HUMAN_SKILL)) return { spell: root, slot: transform, area, form: true }
    // the form's own skills (the Golem's Boulder Crash stun): named by themselves, used from the transform's slot
    const form = formOwner(name)
    if (transform != null && form != null && form === gd.spell(p.loadout[transform] as number).name)
      return { spell: root, slot: transform, area, form: true }
    const slot = p.loadout.findIndex((i) => i > 0 && gd.spell(i).name === root)
    return slot >= 0 ? { spell: root, slot, area, form: false } : null
  }
  const got = new Map<number, Omit<SlotCc, 'enemies'> & { names: Set<string> }>()
  const add = (name: string, target: string, t: number) => {
    const s = slotOf(name)
    if (!s) return
    const cast = castOf(s.spell, t)
    if (cast && usedElsewhere(p.name, cast.t)) return
    const g = got.get(s.slot) ?? { ...s, t, names: new Set<string>() }
    g.names.add(target)
    g.area ||= s.area
    got.set(s.slot, g)
  }
  const enemy = (e: Cast['targetEntity']) => (e?.kind === 'player' && !e.player.friendly ? e.player.name : null)
  for (const c of between(world.casts, from, to)) {
    if (c.kind !== 'hit' || !c.spellInfo || c.casterEntity?.kind !== 'player' || c.casterEntity.player.name !== p.name) continue
    const target = enemy(c.targetEntity)
    if (target) add(c.spellInfo.name, target, c.t)
  }
  for (const h of between(world.hits, from, to)) {
    const target = enemy(h.targetEntity)
    if (h.causerEntity?.kind !== 'player' || h.causerEntity.player.name !== p.name || !target) continue
    add(h.spellInfo.name, target, h.t)
  }
  return new Map([...got].map(([slot, g]) => [slot, { spell: g.spell, slot, t: g.t, enemies: g.names.size, area: g.area, form: g.form }]))
}

/** How many enemies another skill's CC must catch: 3, or half the drop's targets when a side is under 10 players. */
function otherCcMin(world: World, dropTargets: ReadonlySet<string>): number {
  const { ours, theirs } = fighters(world)
  return Math.min(ours, theirs) < SMALL_FIGHT ? Math.min(OTHER_CC_MIN, Math.max(1, Math.ceil(dropTargets.size / 2))) : OTHER_CC_MIN
}

const fighterCache = new WeakMap<World, { ours: number; theirs: number }>()
/**
 * Players of each side who fought: dealt or took damage from a player of the other side (public-battle.ts fightersOf
 * reads the same of a summary). A fight's size is never the map's passers-by (2026-12-20 review).
 */
function fighters(world: World): { ours: number; theirs: number } {
  const cached = fighterCache.get(world)
  if (cached) return cached
  const names = new Set<string>()
  for (const h of world.hits) {
    const c = h.causerEntity?.kind === 'player' ? h.causerEntity.player : null
    const t = h.targetEntity?.kind === 'player' ? h.targetEntity.player : null
    if (!c || !t || c.friendly === t.friendly || h.change >= 0) continue
    names.add(c.name)
    names.add(t.name)
  }
  let ours = 0
  let theirs = 0
  for (const n of names) world.players.get(n)?.friendly ? ours++ : theirs++
  const out = { ours, theirs }
  fighterCache.set(world, out)
  return out
}

/**
 * The CC job done with a weapon skill that is not the drop's (a Heavy Mace's W pull or root, a Q's silence): in an
 * area, on enough of the drop's enemies (otherCcMin), named by that skill. The key the player declared as their drop
 * (their own session's dropSlot, a CC skill there) is their drop skill: one cast is the call and the use, any enemy.
 * A transform's form skills keep counting on any enemy (the form's CC is the drop's). Not the helmet's or the
 * armor's: the CC job is the weapon's (helmetCc says it).
 */
function ccInDrop(
  bySlot: ReadonlyMap<number, SlotCc>,
  need: number,
  declared: { slot: number; spell: string } | undefined,
): (SlotCc & { declared: boolean }) | null {
  const fits = [...bySlot.values()]
    .filter((c) => WEAPON_SLOTS.includes(c.slot))
    // the key they declared, while it holds the skill they declared it with (another weapon's W is not it)
    .map((c) => ({ ...c, declared: declared?.slot === c.slot && declared.spell === c.spell }))
    .filter((c) => c.declared || c.form || (c.area && c.enemies >= need))
  return fits.reduce<(typeof fits)[number] | null>((a, b) => (!a || b.t < a.t ? b : a), null)
}

/** The helmet's or the armor's CC on enough of the drop's enemies (an Electric Shock on 5): the opening, said. */
function helmetCc(bySlot: ReadonlyMap<number, SlotCc>, need: number): SlotCc | null {
  const fits = [SLOTS.head, SLOTS.armor].flatMap((s) => {
    const c = bySlot.get(s)
    return c && c.enemies >= need ? [c] : []
  })
  return fits.reduce<SlotCc | null>((a, b) => (!a || b.t < a.t ? b : a), null)
}

/** "o capacete (Choque Elétrico em 5)": the item piece and what it did. */
function helmetText(c: SlotCc, gd: GameData): string {
  return `${c.slot === SLOTS.head ? 'o capacete' : 'a armadura'} (${gd.spellLabel(c.spell)} em ${c.enemies})`
}

/**
 * A freeze cast (the last one before it landed at `t`) inside the window its defensive role gives on one of their
 * engages, or landing in it (as the defense times it: defense.ts): that engage's defense, judged there (a cast is worth
 * one engage), never again in our drop.
 */
function inEngageWindow(p: Player, t: number, enemyStarts: readonly number[], world: World, gd: GameData): boolean {
  const freezes = (name: string) => FREEZES_ENEMIES.some((f) => inFamily(name, f))
  const cast = freezeCast(p, t, world)
  const role = p.defenseRoles.find((r) => dropSpells(p, r, gd).prefixes.some(freezes))
  if (!cast || !role) return false
  // timed as the defense times it (its press, its cast, its landing; inWindow)
  const pressed = pressedAt(world, cast)
  return enemyStarts.some((s) => [cast.t, pressed, t].some((x) => inTiming(x, s, role.windowMs)))
}

/** The freeze cast of `p` that landed at `t`: their last one before it. */
function freezeCast(p: Player, t: number, world: World): Cast | undefined {
  const freezes = (name: string) => FREEZES_ENEMIES.some((f) => inFamily(name, f))
  return (world.spellsByPlayer.get(p.name) ?? []).filter((c) => c.t <= t && c.spellInfo != null && freezes(c.spellInfo.name)).at(-1)
}

/** The role id of a freeze's row in our drop (FREEZE_ROLE). */
export const FREEZE_ROLE_ID = 'auto:freeze'

/** The row of whoever froze the enemies of our drop (no comp role asks for it); labeled by the skill itself. */
const FREEZE_ROLE: AttackRole = {
  id: FREEZE_ROLE_ID,
  label: '',
  color: '#9a7fd5',
  match: { weapons: [], items: [], spells: [] },
  drop: { slots: ['E'], spells: [], any: false },
  order: 99,
}

/** Allies a support skill must reach in the drop to count as the job (one shield on one ally is no drop's support). */
const SUPPORT_MIN_ALLIES = 2

/**
 * Support work in the drop: a cleanse, shield or buff the player put on SUPPORT_MIN_ALLIES or more other allies
 * (CastHits of a skill the data marks as helping allies, or a cleanse), or a cleanse that took something off an
 * ally (the game's CLEANSE_EFFECT: cleansedSomething). Heals alone are not it (every staff heals a little).
 */
function supportInDrop(p: Player, burst: Burst, world: World, gd: GameData): { spell: string; t: number; allies: number } | null {
  const from = burst.start - EARLY_CAST_MS
  const to = burst.end
  const by = new Map<string, { t: number; allies: Set<string> }>()
  let cleansed = false
  for (const c of between(world.casts, from, to)) {
    if (c.kind !== 'hit' || !c.spellInfo || c.casterEntity?.kind !== 'player' || c.casterEntity.player.name !== p.name) continue
    const ally = c.targetEntity?.kind === 'player' && c.targetEntity.player.friendly ? c.targetEntity.player : null
    if (!ally || ally.name === p.name) continue
    const name = c.spellInfo.name
    if (cleansedSomething(name)) cleansed = true
    if (!isCleanse(name) && !gd.spellEffects(name).helpsAllies) continue
    const spell = loadoutRoot(gd, p, name)
    const entry = by.get(spell) ?? { t: c.t, allies: new Set<string>() }
    entry.allies.add(ally.name)
    by.set(spell, entry)
  }
  const best = [...by].sort((x, y) => y[1].allies.size - x[1].allies.size)[0]
  if (!best || (best[1].allies.size < SUPPORT_MIN_ALLIES && !cleansed)) return null
  return { spell: best[0], t: best[1].t, allies: best[1].allies.size }
}

/** Proof of being at the drop: a hit of theirs from this long before it opened (or before its bulk)… */
const NEAR_BEFORE_MS = 1000
/** …to this long after its bulk (later, they may have walked in after it). */
const NEAR_AFTER_MS = 1500
/** Hits that prove nothing about where their author stood: a damage over time ticking on, a reflect. */
const REMOTE_HITS = new Set(['dot', 'reflect'])

/**
 * The bulk of a drop as it landed: the most of its skills landing within BULK_WINDOW_MS of each other (a freeze
 * aside: it holds enemies, it is no part of the damage; a form skill that only joined it neither), from its first
 * landing to its last. Null when nothing landed.
 */
export function bulkSpan(actions: readonly MajorAction[]): { from: number; to: number } | null {
  const ts = actions
    .filter((x) => x.effectT != null && !x.follows && !FREEZES_ENEMIES.some((f) => inFamily(x.spell, f)))
    .map((x) => x.effectT as number)
    .sort((x, y) => x - y)
  let best: { from: number; to: number; n: number } | null = null
  for (let i = 0, j = 0; i < ts.length; i++) {
    while (j < ts.length && (ts[j] as number) - (ts[i] as number) <= BULK_WINDOW_MS) j++
    if (!best || j - i > best.n) best = { from: ts[i] as number, to: ts[j - 1] as number, n: j - i }
  }
  return best && { from: best.from, to: best.to }
}

/**
 * An enemy the drop's skills hit (`targets`: never one only a setup CC or an auto attack of someone in the drop hit,
 * like a diver in our blob) that `p` hit too, directly, while the drop landed (NEAR_BEFORE_MS before it opened to
 * NEAR_AFTER_MS after its bulk): they were at the drop, whatever no recorder saw of their position (2026-12-10: a curse
 * on the drop's targets, read "posição não vista"). A DoT tick or a reflect proves nothing (2026-12-10: one curse tick
 * 5,5 s in read "estava perto"), nor a hit seconds after the bulk (they may have arrived after it: 8,8 s in), nor a hit
 * on an enemy only a setup skill touched (2026-12-10: a Searing Flame on a diver only a setup stun had hit read "acertou
 * X, alvo do drop"). The bulk, not only the first skill: a freeze opening a drop 2 s before its bulk closed the window
 * before a Frost Lance hit 3 of its targets in it (2026-12-10). Null when nothing proves it.
 */
function hitDropEnemy(p: Player, burst: Burst, opened: number, world: World, targets: ReadonlySet<string>): string | null {
  // the drop's own bulk: what landed before their engage opened (burst.end, when it cut the drop)
  const bulk = bulkSpan(burst.actions.filter((x) => (x.effectT ?? x.castT) <= burst.end))
  const from = Math.min(opened, bulk?.from ?? opened) - NEAR_BEFORE_MS
  const to = Math.max(opened, bulk?.to ?? opened) + NEAR_AFTER_MS
  for (const h of between(world.hits, from, to)) {
    if (h.causerEntity?.kind !== 'player' || h.causerEntity.player.name !== p.name || h.change >= 0 || REMOTE_HITS.has(h.origin)) continue
    if (h.targetEntity?.kind === 'player' && targets.has(h.targetEntity.player.name)) return h.targetEntity.player.name
  }
  return null
}

/**
 * The W of `p` used while the drop landed (the window hitDropEnemy reads) that hit no enemy, where a recorder could see
 * it (VIEW_METERS from its aim), as the line says it: "usou X 0.7s depois da primeira skill do drop: não acertou nenhum
 * inimigo". Only a skill that does damage (a buff hits no one by design). Null when there was none.
 */
function missedW(p: Player, burst: Burst, opened: number, world: World, gd: GameData): string | null {
  const id = p.loadout[SLOTS.W] ?? 0
  if (id <= 0) return null
  const w = gd.spell(id).name
  const bulk = bulkSpan(burst.actions.filter((x) => (x.effectT ?? x.castT) <= burst.end))
  const from = Math.min(opened, bulk?.from ?? opened) - NEAR_BEFORE_MS
  const to = Math.max(opened, bulk?.to ?? opened) + NEAR_AFTER_MS
  const recorders = [...world.players.values()].filter((x) => x.recorder != null)
  const seen = (t: number, aim: Vec2) =>
    recorders.some((r) => {
      const pos = positionAt(world, r.name, t)
      return pos != null && distance(pos, aim) <= VIEW_METERS
    })
  for (const c of world.spellsByPlayer.get(p.name) ?? []) {
    if (c.t < from || c.t > to || !isPlayerCast(c) || !c.spellInfo || !c.target) continue
    if (loadoutRoot(gd, p, c.spellInfo.name) !== w || !damages(world, w) || !seen(c.t, c.target)) continue
    const use = { player: p, castT: c.t, spell: w } as MajorAction
    if (victimsOf(use, world).victims.size) continue
    const offset = c.t - opened
    return `usou ${gd.spellLabel(w)} ${(Math.abs(offset) / 1000).toFixed(1)}s ${offset < 0 ? 'antes' : 'depois'} da primeira skill do drop: não acertou nenhum inimigo`
  }
  return null
}

/** A miss cast this far from the drop's point (or twice the skill's reach, if more) was somewhere else. */
export const ELSEWHERE_METERS = 30

/**
 * A use that hit no one, cast far from the drop's point (ELSEWHERE_METERS, or twice the skill's cast range and area): it
 * was no part of this drop (another pack, a chase), as a player that far is 'far' when they did not use it. Never
 * "usou e errou" here (2026-12-20 audit: a slam 109 m from a drop's point read "não acertou ninguém" in it). Where the
 * caster stood decides when it is known: one in the drop who threw it the wrong way did miss it. A question of reach
 * (could it land there from where they stood: skillReach, the radius source spotGap reads too), not of where its area
 * fell: spotGap and targetsShared judge that, for a use that hit someone.
 */
function missedElsewhere(results: AttackResult[], reference: Vec2 | null, world: World, gd: GameData): void {
  for (const r of results) {
    // (a use that landed only through what its skill leaves landing, seconds later, hit no one in the drop either: a
    // Phoenix cast 38 m away whose flight caught someone 4 s on read "atrasado 7,9 s" in it, 2026-12-23)
    if ((r.status !== 'missed' && !r.lingering) || r.distanceToReference == null || r.castT == null || r.role.id === FREEZE_ROLE.id)
      continue
    // a miss within it is blamed as this drop's: the smaller reading
    const reach = r.spell ? skillReach(gd, r.spell, 'blame') : { range: 0, area: 0 }
    const limit = Math.max(ELSEWHERE_METERS, 2 * (reach.range + reach.area))
    const from = reference ? positionAt(world, r.player.name, r.castT) : null
    const away = from && reference ? distance(from, reference) : r.distanceToReference
    if (away <= limit) continue
    // used, somewhere else: its own verdict (not 'far', which says they could not reach the drop)
    r.status = 'elsewhere'
    r.outlier = false
    r.issues = [
      `usou ${r.spell ? gd.spellLabel(r.spell) : 'a skill'} a ${away.toFixed(1)} m do ponto do drop: em outro lugar, não neste drop`,
    ]
  }
}

/**
 * "Used it and hit no one" only when some recorder could see where it landed: aimed farther than VIEW_METERS
 * from every recorder (2026-12-10: 71 of 239 misses), the hits may simply not have reached anyone recording.
 */
function hitsOutOfView(results: AttackResult[], sequence: DropUse[], world: World): void {
  const recorders = [...world.players.values()].filter((p) => p.recorder != null)
  for (const r of results) {
    // a freeze's waste is seen on the frozen (freeze.ts), wherever it was aimed
    if (r.status !== 'missed' || r.castT == null || r.role.id === FREEZE_ROLE.id) continue
    const use = sequence.find((x) => x.player.name === r.player.name && x.castT === r.castT)
    const at = use?.at ?? r.aim
    if (!at) continue
    const near = recorders.flatMap((x) => {
      const pos = positionAt(world, x.name, r.castT as number)
      return pos ? [distance(pos, at)] : []
    })
    // no recorder position at all: nothing tells whether it was out of view
    if (!near.length || minOf(near) <= VIEW_METERS) continue
    r.status = 'unseenHit'
    r.issues = [`mirou a ${Math.round(minOf(near))} m do gravador mais perto: acerto fora da visão, não dá para saber se acertou`]
  }
}

/**
 * A use whose area landed farther than this from the drop's point may have fallen on another pack (packOf): how wide a
 * pack is, a question apart from the aim's tolerance (comp.spatial.outlierMeters, "fora do ponto").
 */
const PACK_METERS = 10
/** Where the drop was at a moment: its uses landing this close to it (pointAt). */
const PACK_NOW_MS = 2000
/** A CC on another pack: its enemies outside the drop, and those of the drop it hit too (half of them at most). */
export interface OffPack {
  away: string[]
  ofDrop: string[]
}

/** A use's `cover` of the rest of the drop's targets (targetsShared) from which it hit the same pack. */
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
 * Battle-level pass over an order inversion (a group landing after the next one): one side is blamed, never
 * both. The group that landed later stays late (gradeTiming), unless the fight's own timing (≥ 2 drops)
 * shows the next group ran early more than the first ran late: then the next group's players who landed
 * ahead of it are 'early' and the first group's lateness from the order is taken back.
 */
export function blameLateGroups(evals: AttackEvaluation[], comp: Comp, slackMs = 500): void {
  if (evals.length < 2) return
  const startOf = (e: AttackEvaluation) => {
    const landed = e.results.flatMap((r) => (r.effectT == null ? [] : [r.effectT]))
    // from the drop's bulk when a CC opened alone long before it (its pierce was not seconds late)
    return e.earlyOpen && e.anchor != null ? e.anchor : landed.length ? minOf(landed) : 0
  }
  const offsets = (e: AttackEvaluation) => {
    const t0 = startOf(e)
    const byRole = new Map<string, number[]>()
    // (a use that landed only through what its skill leaves landing tells nothing of its group's timing: gradeTiming)
    for (const r of e.results)
      if (r.effectT != null && !r.lingering) byRole.set(r.role.id, [...(byRole.get(r.role.id) ?? []), r.effectT - t0])
    return new Map([...byRole].map(([id, list]) => [id, median(list)]))
  }
  const perDrop = evals.map(offsets)
  const typical = new Map<string, number>()
  for (const role of comp.attack.roles) {
    const values = perDrop.flatMap((m) => (m.has(role.id) ? [m.get(role.id) as number] : []))
    if (values.length >= 2) typical.set(role.id, median(values))
  }
  const labelOf = (id: string) => comp.attack.roles.find((r) => r.id === id)?.label ?? id
  evals.forEach((e, i) => {
    const drop = perDrop[i] as Map<string, number>
    // each inversion once: the group that landed after (P) and the group it landed after (N)
    const pairs = new Map<string, [string, string]>()
    for (const r of e.results) if (r.orderLate) pairs.set(`${r.role.id}|${r.orderLate}`, [r.role.id, r.orderLate])
    for (const [late, ahead] of pairs.values()) {
      const lateUsual = typical.get(late)
      const aheadUsual = typical.get(ahead)
      const lateness = lateUsual == null ? null : (drop.get(late) ?? lateUsual) - lateUsual
      const earliness = aheadUsual == null ? null : aheadUsual - (drop.get(ahead) ?? aheadUsual)
      if (earliness != null && earliness > slackMs && earliness > (lateness ?? 0)) {
        // the next group ran early: its players ahead of the first group carry it
        for (const r of e.results) {
          if (r.orderLate === ahead && r.role.id === late) {
            r.status = 'ok'
            r.orderLate = null
            r.issues = r.issues.filter((x) => !x.endsWith(`depois do grupo ${labelOf(ahead)}`))
          }
          if (r.role.id === ahead && r.behind === late && r.status === 'ok') {
            r.status = 'early'
            r.issues.push(
              `${labelOf(ahead)} adiantou ~${fmtMs(earliness)} em relação ao normal desta luta: caiu antes do grupo ${labelOf(late)}`,
            )
          }
        }
      } else if (lateness != null && lateness > slackMs) {
        for (const r of e.results)
          if (r.role.id === late && r.orderLate === ahead)
            r.issues.push(`${labelOf(late)} atrasou ~${fmtMs(lateness)} em relação ao normal desta luta`)
      }
    }
    // ahead of the previous group with no one late after it: early only when their own group ran early
    for (const r of e.results) {
      if (!r.behind || r.status !== 'ok' || pairs.has(`${r.behind}|${r.role.id}`)) continue
      // the player's own landing against their group's usual: whoever fled their own timing
      const usual = typical.get(r.role.id)
      const earliness = usual == null || r.effectT == null ? null : usual - (r.effectT - startOf(e))
      if (earliness == null || earliness <= slackMs) continue
      r.status = 'early'
      r.issues.push(
        `${labelOf(r.role.id)} adiantou ~${fmtMs(earliness)} em relação ao normal desta luta: caiu antes do grupo ${labelOf(r.behind)}`,
      )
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
/**
 * Another skill's CC that landed late (a W pull 1,6 s after the drop's CCs let go): a follow-up, not the CC player's
 * drop use (albion-expert, 2026-12-20). The E's own verdict replaces it: ready and unused, "não usou" with what they
 * did; on cooldown, excused, with what they followed up with.
 */
function followedUp(r: AttackResult, when: string): void {
  const f = r.fallback
  if (!f) return
  const did = `${f.label} em ${f.enemies}`
  const e = f.result
  if (e) {
    r.status = e.status
    r.cooldown = e.cooldown
    r.distance = e.distance
    r.reach = e.reach
    // what they did comes right after the verdict's first part (the /ia doc cuts long reasons: markdown.ts)
    const [first = '', ...rest] = e.issues
    r.issues =
      e.status === 'notUsed' || e.status === 'far' || e.status === 'unplaced'
        ? [[first, `entrou com ${did}, ${when}`, ...rest].filter(Boolean).join(' · ')]
        : [`seguiu com ${did} · ${e.issues.join(' · ')}`]
  } else {
    r.status = 'late'
    r.issues = [`entrou com ${did}, ${when}`]
  }
  r.castT = null
  r.effectT = null
  r.fallback = undefined
}

export function gradeTiming(
  results: AttackResult[],
  anchor: number | null,
  comp: Comp,
  labelOverride: string | null,
  hold: (r: AttackResult) => CcHold | null = () => null,
  /** Players whose skill landed as a freeze thawed (freeze.ts): the set-up's or a pick's, with what to say. */
  setUp: ReadonlyMap<string, ThawUse> = new Map(),
  /** A CC's enemies outside the drop and the drop's, when it fell on another pack (packOf); else null. */
  elsewhere: (r: AttackResult) => OffPack | null = () => null,
  /**
   * Who went in with the drop's bulk when it opened before the CCs (bulkBeforeCc): a use of theirs landing later (a
   * second one, or one whose hit came seconds after the cast) is no late one: they dropped on time.
   */
  withBulk: (r: AttackResult) => boolean = () => false,
  /** Our battle mounts' CC in the drop (Burst.mountCc): holding them from the start, never graded. */
  mountHolds: { r: AttackResult; hold: CcHold }[] = [],
  /**
   * A later CC of the drop's CC players that held its pack and that the drop's core went in on, with `r` in its window
   * (packHolds): `r` is timed from it, never late against the anchor. Null when none.
   */
  resync: (r: AttackResult, window: readonly [number, number]) => PackHold | null = () => null,
  /** When a landed use was used, for lateness (dropUseTime); without the world, its press when it landed only through what it leaves, else its landing. */
  timeOf: (r: AttackResult) => number = (r) => (r.lingering && r.castT != null ? r.castT : (r.effectT as number)),
): void {
  const a = comp.attack
  const anchorLabel = labelOverride ?? a.roles.find((r) => r.id === a.anchorRole)?.label ?? a.anchorRole
  // a freeze in our drop is a part of its own, not a group of the drop's order; who landed as it thawed was on
  // the freeze's time, not the drop's order (2026-12-10: a Meteor 300 ms after the thaw read "atrasado 7,7 s")
  // (only a use that landed at the thaw: one in the drop before it is judged there)
  const thawed = (r: AttackResult) => {
    const use = r.role.id === FREEZE_ROLE.id || r.effectT == null ? undefined : setUp.get(r.player.name)
    return use && (r.effectT as number) >= use.t - THAW_USE_SLACK_MS ? use : undefined
  }
  for (const r of results) {
    const use = thawed(r)
    if (!use) continue
    r.status = use.status
    r.issues.push(use.issue)
  }
  const landed = results.filter((r) => r.effectT != null && r.role.id !== FREEZE_ROLE.id && !thawed(r))
  // the CC that held the enemies so far: a later CC landing inside one of these chained it
  const holding: { r: AttackResult; hold: CcHold }[] = [...mountHolds]
  // a CC of the drop's set-up on a freeze's thaw (judged by the freeze above) holds them like any CC on time: one
  // landing as it lets go chained it (2026-12-19 audit: a Plague 0,15 s after a thaw stun ended, on the same 3, read
  // "fora de sincronia 5,39 s" from an earlier CC). A pick of its own, apart from the drop, holds nothing of it.
  const onThaw = (r: AttackResult) => r.effectT != null && r.role.id === a.anchorRole && thawed(r)?.status === 'ok'
  const anchors = [...landed.filter((r) => r.role.id === a.anchorRole), ...results.filter(onThaw)].sort(
    (x, y) => (x.effectT as number) - (y.effectT as number),
  )
  // CCs are in sync by their press, not by their landing (Marcos, 2026-12-23): a Black Hole pressed with the call pulls
  // ~1 s later by nature and is on time (2026-12-23 audit: 21 of a fight's 34 "fora de sincronia" were pressed within
  // 0,5 s of the first CC). The drop's press is the one of the CC that opened it (its landing is the anchor); a bulk or a
  // first hit with no CC of its own is its landing. The landing still tells a chain (stillHeld) and the order of the
  // groups below.
  const pressOf = (r: AttackResult) => r.castT ?? (r.effectT as number)
  const openerCc =
    anchor == null
      ? undefined
      : [...anchors.filter((r) => !onThaw(r)), ...mountHolds.map((m) => m.r)].find((r) => r.effectT === anchor && r.castT != null)
  const anchorPress = anchor == null ? null : openerCc ? Math.min(pressOf(openerCc), anchor) : anchor
  let opened: { t: number; press: number; name: string } | null = null
  for (const r of anchors) {
    const t = r.effectT as number
    const press = pressOf(r)
    const own = hold(r)
    if (onThaw(r)) {
      if (own) holding.push({ r, hold: own })
      continue
    }
    r.status = 'anchor'
    // the drop's first CC that held them, when an opener's silence covered it: the others are in sync with it
    if (anchor != null && anchorPress != null && press - Math.max(anchorPress, opened?.press ?? anchorPress) > a.anchorSyncMs) {
      // landed while an earlier CC still held them (stillHeld): chained, not out of sync. Two displacements (pull,
      // knockback) must land together: the second moves a clump the first already moved. On the enemies it held
      // (chainsOn), or at least on the drop's pack: one recorder sees only part of a CC's targets (2026-12-18: a Black
      // Hole on an enemy the stun was not seen hitting, the stun seen on 2), so only another pack breaks the chain
      const offPack = elsewhere(r)
      const onPack = holding.filter((h) => !offPack || chainsOn(h.hold, own))
      // only a CC that held them in place makes a chain: silenced enemies keep walking (albion-expert, 2026-12-19)
      const into = onPack.filter((h) => holdsInPlace(h.hold) && !(h.hold.displace && own?.displace))
      const chained = into.find((h) => stillHeld(h.hold, t))
      // the last of them to let go before it landed: out of sync is counted from there, never from the first CC
      // (2026-12-18 audit: a Black Hole 14 ms after a 2,7 s stun ended read "2.95s depois do primeiro")
      const after = chained ? null : into.reduce<(typeof into)[number] | null>((x, h) => (!x || h.hold.until > x.hold.until ? h : x), null)
      const gap = after ? t - after.hold.until : null
      // an opener's silence (an Orb opening the clap) before the drop's first CC that held them: the CC landing in it
      // is the drop's on time, never "out of sync after the first"; once a CC held them, a silence extends nothing
      const silenced = (h: (typeof onPack)[number]) => h.hold.silence != null && t <= h.hold.silence.until + CHAIN_SLACK_MS
      const cover = holding.some((h) => holdsInPlace(h.hold)) ? undefined : onPack.find(silenced)
      const away = chained || cover || (gap != null && gap <= CHAIN_GAP_MS) ? null : offPack
      if (chained) r.issues.push(`encadeou o CC: caiu enquanto o de ${chained.r.player.name} ainda segurava`)
      else if (after && gap != null && gap <= CHAIN_GAP_MS)
        // free for under a second: no one got away yet, chained with a gap
        r.issues.push(`encadeou o CC: caiu ${fmtMs(gap)} depois do fim do de ${after.r.player.name}`)
      else if (cover) r.issues.push(`caiu no silêncio de ${cover.r.player.name} (${cover.hold.silence?.label})`)
      else if (away) {
        // seconds late on another pack: shown apart, out of the drop's grade, with the drop's enemies it hit too
        r.status = 'otherPack'
        const n = away.away.length
        const m = away.ofDrop.length
        r.issues.push(
          `caiu ${fmtMs(t - anchor)} depois do ${labelOverride === BULK_LABEL ? BULK_LABEL : 'primeiro CC'}, em ${n} ${n === 1 ? 'inimigo' : 'inimigos'} fora do drop (${away.away.join(', ')})${m ? ` e ${m} do drop (${away.ofDrop.join(', ')})` : ''}`,
        )
      } else if (r.fallback) {
        // another skill's CC, late: a follow-up, not their drop use. The E's verdict is theirs, said with it
        const when =
          after && gap != null
            ? `${fmtMs(gap)} depois do fim do CC de ${after.r.player.name}`
            : opened && opened.press > anchorPress
              ? `${fmtMs(press - opened.press)} depois do CC de ${opened.name}`
              : `${fmtMs(press - anchorPress)} depois do ${labelOverride === BULK_LABEL ? BULK_LABEL : 'primeiro'}`
        followedUp(r, when)
        continue
      } else {
        r.status = 'late'
        // the anchor role's own name: the players out of sync with the first of them
        const label = a.roles.find((x) => x.id === a.anchorRole)?.label ?? a.anchorRole
        r.issues.push(
          after && gap != null
            ? `${label} fora de sincronia: ${fmtMs(gap)} depois do fim do CC de ${after.r.player.name}`
            : opened && opened.press > anchorPress
              ? `${label} fora de sincronia: ${fmtMs(press - opened.press)} depois do CC de ${opened.name}`
              : `${label} fora de sincronia: ${fmtMs(press - anchorPress)} depois do ${labelOverride === BULK_LABEL ? BULK_LABEL : 'primeiro'}`,
        )
        // still silenced: they could not use a skill, but they could walk off
        const still = onPack.find(silenced)
        if (still) r.issues.push(`inimigos ainda silenciados por ${still.r.player.name} (${still.hold.silence?.label})`)
      }
    }
    // a CC on time (the first, in sync, or chained into one on time) holding them: the next one landing inside it
    // chained it. A late CC chains nothing: a CC landing in it is as late as it (2026-12-10: a slam 5,7 s in read
    // "encadeou" on a CC itself "atrasado 3,2 s")
    if (own && r.status === 'anchor') {
      // the first that held them after a silence opened the drop: the CCs after it are in sync with it, not the silence
      if (!opened && holdsInPlace(own) && !holding.some((h) => holdsInPlace(h.hold)) && holding.some((h) => h.hold.silence))
        opened = { t, press, name: r.player.name }
      holding.push({ r, hold: own })
    }
  }
  // order between groups: by the effect, and by the cast for skills that land later than cast (a Camlann's
  // pull, a Damnation): an inversion counts only when both say so. Only the side that broke its own timing is
  // blamed (blameLateGroups); here, the group that landed after the next one is (its job was to be first),
  // and the next group's players are only marked as ahead of it, for the battle pass.
  const castOf = (o: AttackResult) => o.castT ?? (o.effectT as number)
  // the kite drop's closer (the Perma) outside a kite drop: a CC that holds them (its crystal stuns before it
  // bursts), not the drop's last group (2026-12-10: "atrasado 778 ms" inside its stun, "adiantou 1 s" for it)
  const holdRole = (comp.attack as KiteAttack).kiteDrop ? null : (a.kiteAnchor ?? null)
  for (const r of landed) {
    const t = r.effectT as number
    if (r.role.id === a.anchorRole) continue
    if (anchor != null) {
      // late by when it was used (dropUseTime: its press and nominal cast, never a cast time or what its skill leaves
      // landing seconds later, 2026-12-23/28 audits), early by its landing
      // (a kite drop's deadline before its closer is an order of landings: the damage must be on them before it, so
      // it reads the landing)
      const deadline = !ownWindow(r.role, comp) && a.anchorMode !== 'start'
      const used = deadline && !r.lingering ? t : timeOf(r)
      const offset = used - anchor
      const [from, to] = roleWindow(r.role, comp)
      if (offset > to + EDGE_SLACK_MS && withBulk(r)) {
        // 2026-12-10: two Phoenixes cast with the bulk 5 s before the CCs hit nobody, the next ones landed with the CCs
        // and read "atrasado 5,1 s"
        r.issues.push(`soltou com o ${anchorLabel} e acertou ${fmtMs(t - anchor)} depois`)
      } else if (offset > to + EDGE_SLACK_MS && resync(r, [from, to])) {
        // timed from the hold the core went in on, the same window and slack as against the anchor
        const h = resync(r, [from, to]) as PackHold
        const gap = used - h.t
        const cc = `do CC de ${h.player} (${h.label}), que segurou o pack`
        if (gap > to + EDGE_SLACK_MS) {
          r.status = 'late'
          r.issues.push(`caiu ${fmtMs(gap)} depois ${cc} (janela até ${fmtMs(to)})`)
        } else r.issues.push(`caiu ${fmtMs(Math.abs(gap))} ${gap < 0 ? 'antes' : 'depois'} ${cc}`)
      } else if (offset > to + EDGE_SLACK_MS) {
        r.status = 'late'
        r.issues.push(
          ownWindow(r.role, comp) || a.anchorMode === 'start'
            ? `caiu ${fmtMs(offset)} depois da âncora (${anchorLabel}; janela até ${fmtMs(to)})`
            : offset > 0
              ? `caiu ${fmtMs(offset)} DEPOIS da âncora (${anchorLabel})`
              : `caiu a ${fmtMs(-offset)} da âncora (${anchorLabel}; meta: ≥ ${a.deadlineBeforeAnchorMs}ms antes)`,
        )
      } else if (t - anchor < from - EDGE_SLACK_MS) {
        r.status = 'early'
        r.issues.push(
          a.anchorMode === 'start' && !ownWindow(r.role, comp)
            ? `caiu ${fmtMs(anchor - t)} ANTES da âncora (${anchorLabel}): o drop começa por ela`
            : `caiu ${fmtMs(anchor - t)} antes da âncora (${anchorLabel}; janela a partir de ${fmtMs(from)})`,
        )
      }
    }
    // Must not land before the median of the previous role group (e.g. spiked before the pierce).
    const previousOrder = Math.max(
      Number.NEGATIVE_INFINITY,
      maxOf(landed.filter((o) => o.role.order < r.role.order && o.role.id !== a.anchorRole).map((o) => o.role.order)),
    )
    if (Number.isFinite(previousOrder)) {
      const previous = landed.filter((o) => o.role.order === previousOrder)
      const reference = median(previous.map((o) => o.effectT as number))
      const byCast = median(previous.map(castOf))
      // ahead of the previous group: recorded, judged by the battle pass (blameLateGroups) only. A holding CC
      // (holdRole) landing ahead holds them for the rest: no fault
      if (r.role.id !== holdRole && t < reference - a.orderToleranceMs && castOf(r) < byCast - a.orderToleranceMs && r.status === 'ok')
        r.behind = previous[0]?.role.id ?? null
    }
    // Nor after the next group has landed (e.g. pierce after the bomb: the bomb hit full armor).
    const nextOrder = Math.min(
      Number.POSITIVE_INFINITY,
      minOf(landed.filter((o) => o.role.order > r.role.order && o.role.id !== a.anchorRole).map((o) => o.role.order)),
    )
    if (Number.isFinite(nextOrder) && r.status !== 'early') {
      const next = landed.filter((o) => o.role.order === nextOrder)
      const reference = median(next.map((o) => o.effectT as number))
      const byCast = median(next.map(castOf))
      // a holding CC's group: landing while one of it still held them (stillHeld: until it let go, the slack included)
      // is chaining into it, not late after it; both checks move by as long as it held past the group's median
      const holds = next[0]?.role.id === holdRole ? next.map(hold).filter(holdsInPlace) : []
      const held = holds.length ? Math.max(0, maxOf(holds.map((h) => h.until)) + CHAIN_SLACK_MS - reference) : 0
      if (t > reference + held + a.orderToleranceMs && castOf(r) > byCast + held + a.orderToleranceMs) {
        // only this fault: the battle pass may take it back when the next group was the one that ran early
        if (r.status === 'ok') r.orderLate = next[0]?.role.id ?? null
        r.status = 'late'
        r.issues.push(`caiu ${fmtMs(t - reference)} depois do grupo ${next[0]?.role.label}`)
      }
    }
  }
}

/**
 * How long a CC skill held its targets (its longest CC, ms), until when (the last hit plus its CC: the game's base
 * duration), whether it moved them (pull, knockback) and whom it held (names; empty when no hit of it was seen).
 */
export interface CcHold {
  ms: number
  until: number
  displace: boolean
  targets: ReadonlySet<string>
  /** Its silence (they kept walking, so it holds no chain), until when, and the skill's name. */
  silence?: { until: number; label: string }
}

/** It held them in place (HOLDS_POSITION_CC): a silence alone does not. */
function holdsInPlace(h: CcHold | null | undefined): h is CcHold {
  return !!h && (h.ms > 0 || h.displace)
}

/**
 * A CC landing this soon after the previous one let go still chained it: the freed enemy needs a reaction and a key
 * press, and the hits arrive tens of ms apart (2026-12-18 audit: a Black Hole 14 ms after a 2,7 s stun ended).
 */
const CHAIN_SLACK_MS = 300
/** Landing up to this long after it let go is a chain with a gap (no one got away yet); later, out of sync. */
export const CHAIN_GAP_MS = 1000

/** A CC landing at t while `h` still held them (CHAIN_SLACK_MS after it let go included). */
function stillHeld(h: CcHold, t: number): boolean {
  return t <= h.until + CHAIN_SLACK_MS
}

/** A CC on the enemies `h` held: a third of the smaller of the two at least (unseen: assumed). */
function chainsOn(h: CcHold, own: CcHold | null): boolean {
  if (!own?.targets.size || !h.targets.size) return true
  let shared = 0
  for (const x of own.targets) if (h.targets.has(x)) shared++
  return shared * 3 >= Math.min(h.targets.size, own.targets.size)
}

const DISPLACE = new Set(['pull', 'knockback', 'knockup', 'forcedmovement'])
const SILENCE_CC: ReadonlySet<string> = new Set(['silence'])

/**
 * The CC a player's drop skill put on enemies around when it landed (its CastHits, the skill's family): what of it held
 * them in place (HOLDS_POSITION_CC) and its silence apart.
 */
function ccHoldOf(r: Pick<AttackResult, 'player' | 'spell' | 'effectT'>, world: World, gd: GameData): CcHold | null {
  if (r.effectT == null || !r.spell) return null
  let ms = 0
  let until = r.effectT
  let displace = false
  let silenced = Number.NEGATIVE_INFINITY
  const targets = new Set<string>()
  // each hit holds from when it landed (a later one holds later), for its longest CC of each question (ccOfHit)
  // the game's seconds: this hold excuses the next CC of ours (chained), the generous reading (control.ts ccEnd)
  const add = (spell: string, at: number): boolean => {
    const holds = ccOfHit(gd, spell, HOLDS_POSITION_CC)
    const silence = ccOfHit(gd, spell, SILENCE_CC)
    if (holds) {
      ms = Math.max(ms, holds.ms)
      until = Math.max(until, at + holds.ms)
      if (gd.spellEffects(spell).cc.some(([kind]) => DISPLACE.has(kind))) displace = true
    }
    if (silence) silenced = Math.max(silenced, at + silence.ms)
    return holds != null || silence != null
  }
  for (const c of between(world.casts, r.effectT - 100, r.effectT + 1500)) {
    if (c.kind !== 'hit' || !c.spellInfo || c.casterEntity?.kind !== 'player' || c.casterEntity.player.name !== r.player.name) continue
    if (c.targetEntity?.kind !== 'player' || c.targetEntity.player.friendly || !ofSkill(r.player, c.spellInfo.name, r.spell, world, c.t))
      continue
    if (add(c.spellInfo.name, c.t)) targets.add(c.targetEntity.player.name)
  }
  // a CC of it the game only showed on them (control.ts ccShownOn: a conditional root no hit tells)
  for (const s of world.ccShown ?? []) {
    if (s.t < r.effectT - 100) continue
    if (s.t > r.effectT + 1500) break
    if (s.by?.name !== r.player.name || s.target.friendly || !ofSkill(r.player, s.spell.name, r.spell, world, s.t)) continue
    if (add(s.spell.name, s.t)) targets.add(s.target.name)
  }
  // no CastHit of it seen (a Perma's crystal shows only its burst): the skill's own CC from the game data, else what it
  // sets off's (a Mace's leap has its stun on MACELEAP_EFFECT only: read on the cast, it held nobody; 2026-12-20 review)
  const landed = r.effectT
  const source = targets.size ? null : ccSource(gd, r.spell)
  if (source) add(source, landed)
  const silence = Number.isFinite(silenced) ? { silence: { until: silenced, label: gd.spellLabel(r.spell) } } : {}
  if (!ms && !displace && !Number.isFinite(silenced)) return null
  return { ms, until, displace, targets, ...silence }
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

/** After the group's last drop skill landed, a beat more in which a held player could still have joined it. */
const DROP_OVER_MS = 1000
/** A gap this long between the group's skills ends its drop (groupDropEnd). */
const DROP_GAP_MS = 1500

/**
 * The drop's point: where our skills' areas concentrate (the geometric median of each area's middle, players outside
 * the comp too: one far-off skill does not drag it), from what landed before `until` (their engage opening). Only the
 * judged group's (`judged`, the drop's front) when it cast any: another front's guilds, casting first or in numbers,
 * pulled it 70 m off our 10 E (2026-12-24 audit A-24-4: the fight's best drop read "mirou a 70-88 m").
 */
function dropPoint(sequence: DropUse[], until: number | null, judged: ReadonlySet<string>): Vec2 | null {
  const areas = (xs: DropUse[], cut: number | null) =>
    xs.flatMap((x) => (x.at && (cut == null || (x.effectT ?? x.castT) < cut) ? [x.at] : []))
  const own = sequence.filter((x) => judged.has(x.player.name))
  // ours all after their engage opened (a counter-drop): still ours, never the other front's casts before it
  const all = [areas(own, until), areas(own, null), areas(sequence, until)].find((x) => x.length) ?? []
  return all.length ? geometricMedian(all) : null
}

function addSpatial(
  results: AttackResult[],
  burst: Burst,
  world: World,
  gd: GameData,
  comp: Comp,
  sequence: DropUse[],
  judged: ReadonlySet<string>,
  until: number | null = null,
) {
  const s = comp.spatial
  // The drop's center (dropPoint). Not a "should": a fact.
  const reference = dropPoint(sequence, until, judged)
  const useOf = new Map<string, DropUse>()
  for (const x of sequence) if (x.at && !useOf.has(x.player.name)) useOf.set(x.player.name, x)

  const actions = new Map(burst.actions.map((x) => [x.player.name, x]))
  // the drop itself (before `until`): the pack its skills hit
  const drop = burst.actions.filter((x) => until == null || (x.effectT ?? x.castT) < until)

  for (const r of results) {
    // a use after `until` (a late CC on their engage) is compared by itself, never another use of theirs
    const action =
      until != null && r.castT != null
        ? burst.actions.find((x) => x.player.name === r.player.name && x.castT === r.castT)
        : actions.get(r.player.name)
    const use = useOf.get(r.player.name)
    const at = use?.at
    if (reference && r.aim && use && at) {
      const target = reference
      r.distanceToReference = distance(at, target)
      // off the point only when the point is outlierMeters past the edge of the skill's own area (spotGap): a 15 m blade
      // circle whose middle is 6,3 m off the point covers it (2026-12-28 audit A-28-4: the drop's top damage read "mirou
      // a 6.3 m do ponto do drop")
      r.outlier = spotGap(use, target, gd, 'credit') > s.outlierMeters

      // Direction only makes sense for directional skills, and needs the caster's own position (app installed). A CC
      // on another pack was aimed at that pack, not the drop's point: no direction note (2026-12-10: "direção 163° fora
      // do ponto do drop" on an Orb shown apart as another pack's)
      const targeting = r.spell ? gd.spellEffects(r.spell).targeting : 'other'
      const from = r.castT != null ? positionAt(world, r.player.name, r.castT) : null
      if (targeting === 'direction' && from && distance(from, target) > 1 && r.status !== 'otherPack') {
        r.directionErrorDeg = angle(from, r.aim, target)
        r.wrongDirection = r.directionErrorDeg > s.directionToleranceDegrees
        if (r.wrongDirection) r.issues.push(`direção ${Math.round(r.directionErrorDeg)}° fora do ponto do drop`)
      }
    }
    if (action?.targets.size) {
      const others = new Set(drop.filter((x) => x.player !== r.player).flatMap((x) => [...x.targets]))
      r.targetOverlap = targetsShared(action.targets, others).cover
    }
  }

  // Far from the point but hitting the same pack is not a miss (the pack moved, or the aim point is the edge).
  for (const r of results) {
    if (r.outlier && r.targetOverlap != null && r.targetOverlap >= SAME_PACK) r.outlier = false
    // a CC on another pack is apart from the drop: being away from its point is what it says, no aim note
    if (r.status === 'otherPack') r.outlier = false
    if (r.outlier) r.issues.push(`mirou a ${(r.distanceToReference as number).toFixed(1)} m do ponto do drop`)
  }

  return { reference, spread80: spread80Of(results) }
}

/**
 * How far `point` is from where a use fell (m), the one reading of "on the drop's spot" and "on its pack", by what it is
 * for (ReachUse, as skillReach):
 * - 'credit' (excusing: addSpatial's "fora do ponto", a skill at the point that hit nobody): from its real footprint, 0
 *   inside it. A circle: its radius from the same source as skillReach (gd.spellArea, else its shape). A line or a cone
 *   from the caster toward the aim, as the game draws it (2026-12-28 review: half a line's length in every direction
 *   made a sideways miss "on the spot"); its direction not known, around its middle by its largest half (areaHalf);
 * - 'blame' (on the pack, so timed and maybe late: packOf): from its middle. A long area touching the point says nothing
 *   of which pack it caught (2026-12-28: an Orb's 27 m line through the spot, its middle 13 m off).
 */
export function spotGap(use: Pick<DropUse, 'spell' | 'at' | 'from' | 'aim'>, point: Vec2, gd: GameData, how: ReachUse): number {
  const at = use.at
  if (!at) return Number.POSITIVE_INFINITY
  if (how === 'blame') return distance(at, point)
  const shape = gd.spellShape(use.spell)
  const radius = gd.spellArea(use.spell)
  if (!shape || shape.kind === 'circle') return Math.max(0, distance(at, point) - (radius ?? shape?.radius ?? 0))
  const from = use.from
  const aim = use.aim
  const len = from && aim ? Math.hypot(aim[0] - from[0], aim[1] - from[1]) : 0
  if (!from || !aim || len < 0.1) return Math.max(0, distance(at, point) - areaHalf(shape))
  const dir: Vec2 = [(aim[0] - from[0]) / len, (aim[1] - from[1]) / len]
  const apex: Vec2 = [from[0] + dir[0] * shape.offset, from[1] + dir[1] * shape.offset]
  if (shape.kind === 'line') {
    const end: Vec2 = [apex[0] + dir[0] * shape.length, apex[1] + dir[1] * shape.length]
    return Math.max(0, segmentDistance(point, apex, end) - shape.width / 2)
  }
  // a cone: its ring sector [inner, radius] within half its angle of the aim. Inside: 0; else the nearest of its two
  // straight edges and, within its angle, its two arcs
  const v: Vec2 = [point[0] - apex[0], point[1] - apex[1]]
  const r = Math.hypot(v[0], v[1])
  const theta = Math.atan2(dir[0] * v[1] - dir[1] * v[0], dir[0] * v[0] + dir[1] * v[1])
  const half = (shape.angle / 2) * (Math.PI / 180)
  if (Math.abs(theta) <= half) {
    if (r >= shape.inner && r <= shape.radius) return 0
    return r < shape.inner ? shape.inner - r : r - shape.radius
  }
  const edge = (a: number) => {
    const d: Vec2 = [dir[0] * Math.cos(a) - dir[1] * Math.sin(a), dir[0] * Math.sin(a) + dir[1] * Math.cos(a)]
    return segmentDistance(
      point,
      [apex[0] + d[0] * shape.inner, apex[1] + d[1] * shape.inner],
      [apex[0] + d[0] * shape.radius, apex[1] + d[1] * shape.radius],
    )
  }
  return Math.min(edge(half), edge(-half))
}

/** A shape's largest half around its middle (DropUse.at): spotGap's reading when its direction is not known. */
function areaHalf(shape: SpellShape): number {
  if (shape.kind === 'circle') return shape.radius
  if (shape.kind === 'line') return Math.max(shape.length, shape.width) / 2
  const mid = (shape.inner + shape.radius) / 2
  return Math.max((shape.radius - shape.inner) / 2, mid * Math.sin(((shape.angle / 2) * Math.PI) / 180))
}

/** Enemies two uses (or a use and the rest of the drop) must share before the share of the smaller set says anything. */
const SHARED_MIN = 2

/**
 * The enemies a use hit (`own`) that the rest of the drop hit too (`others`), one count for every question, read two ways
 * because the questions blame in opposite directions (uncertainty never blames):
 * - `cover`, did it hit the drop's pack (addSpatial: "fora do ponto" excused): over the smaller of the two sets, so hitting
 *   more enemies than the rest is never less of the pack (2026-12-28 audit A-28-4), once SHARED_MIN are shared (one of a
 *   few is no pack); else over its own;
 * - `mostly`, were its enemies the drop's (packOf, pointAt, inBulk: on the pack, so timed and maybe late): over its own,
 *   so a CC that caught 2 of the drop's 3 and 7 others is another pack's, never late in this one (99b3e8fa #25).
 * Null when either set is empty.
 */
export function targetsShared<T>(
  own: Iterable<T>,
  others: ReadonlySet<T>,
): { shared: number; cover: number | null; mostly: number | null } {
  const mine = new Set(own)
  let shared = 0
  for (const x of mine) if (others.has(x)) shared++
  if (!mine.size) return { shared, cover: null, mostly: null }
  const mostly = shared / mine.size
  if (!others.size) return { shared, cover: null, mostly }
  return { shared, cover: shared >= SHARED_MIN ? shared / Math.min(mine.size, others.size) : mostly, mostly }
}

/** Radius (m) around the drop's point holding 80% of these uses' aims. */
function spread80Of(results: readonly AttackResult[]): number | null {
  const distances = results.flatMap((r) => (r.distanceToReference == null ? [] : [r.distanceToReference])).sort((x, y) => x - y)
  return distances.length ? (distances[Math.min(distances.length - 1, Math.ceil(distances.length * 0.8) - 1)] as number) : null
}

/**
 * spread80 of the drop's core: the uses of the players of its biggest synced core (phases.ts syncedCores, the one
 * definition of a core). No core in the drop: null (only the whole drop's spread counts).
 */
export function coreSpread(results: readonly AttackResult[], cores: readonly Core[]): number | null {
  const core = cores.reduce<Core | null>((best, c) => (!best || c.players.size > best.players.size ? c : best), null)
  if (!core) return null
  const inside = results.filter((r) => r.castT != null && r.distanceToReference != null && core.players.has(r.player.name))
  return inside.length ? spread80Of(inside) : null
}

/**
 * When the drop opened: its first skill landing (its start when nothing landed). One for every question (the drop's
 * own window, its follow-up, the enemy's defenses against it): never a form skill that only joined it (follows),
 * a bomber's dive seconds ahead of the drop is no opening of it.
 */
function dropOpened(burst: Burst): number {
  const landed = burst.actions.flatMap((x) => (x.effectT == null || x.follows ? [] : [x.effectT]))
  return landed.length ? minOf(landed) : burst.start
}

/** The scoreboard a caller reads after a drop: who went down and who died right after it. */
export const FOLLOW_UP_MS = 5000

function followUp(burst: Burst, world: World): AttackEvaluation['followUp'] {
  const t0 = dropOpened(burst)
  const enemy = (m: World['marks'][number]) => {
    if (m.victim?.kind === 'player') return !m.victim.player.friendly
    const p = world.players.get(m.victimName)
    return p ? !p.friendly : false
  }
  const name = (m: World['marks'][number]) => (m.victim?.kind === 'player' ? m.victim.player.name : m.victimName)
  // downed by another enemy group (a fight of three sides): not the drop's doing
  // (a killer nobody saw still counts: the drop just hit them)
  const byOtherEnemy = (m: World['marks'][number]) => {
    const { victim, by } = markPlayers(world, m)
    return by != null && victim != null && !acrossSides(by, victim)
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
  const t0 = dropOpened(burst)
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

/** A drop skill used this long after the drop opened, once the drop was over, is late (not "did not use"). */
const LATE_CAST_MS = 6000
/** A drop skill used this long before the drop's first cast still belongs to it (a transform, a buff). */
const EARLY_CAST_MS = 2000
/** On the mount this soon after the drop opened (its cast began before) and riding through it: riding in (whyAbsent). */
const MOUNT_GRACE_MS = 1500
/** Time a player has to get into a drop after it opens (on foot + boots, then cast). */
const DROP_JOIN_SECONDS = 3

/** The combo around a drop: skills used from this long before its first skill… */
const COMBO_BEFORE_MS = 4000
/** …to this long after its last one. */
const COMBO_AFTER_MS = 3000
/** Casts that are not part of a combo: mounting, respawn (RESPAWN_CAST), passives, auto attacks, stacks and late effects of a skill. */
const NOT_COMBO = new RegExp(
  `${RESPAWN_CAST.source}|^(AUTO_ATTACK|PASSIVE_|MOUNT|DISMOUNT|T\\d_MOUNT)|MOUNTED$|_STACKS?$|_EFFECT\\d*$|_BUFF$`,
)

/**
 * Every skill each player of the drop used around it, in time order: what they did before and after
 * their drop skill (boots in, helmet, Q/W, potion…). Follow-up casts of a skill (its children) are
 * left out: they are the same use.
 */
function dropCombos(burst: Burst, world: World, sequence: DropUse[]): Map<string, { spell: string; t: number }[]> {
  const out = new Map<string, { spell: string; t: number }[]>()
  if (!sequence.length) return out
  const from = minOf(sequence.map((x) => x.castT)) - COMBO_BEFORE_MS
  const to = Math.max(maxOf(sequence.map((x) => x.effectT ?? x.castT)), burst.end) + COMBO_AFTER_MS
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
/** The enemies a use of a skill hit (its damage, or its landed effects with no damage: a stun, a pull) and its damage. */
function victimsOf(x: MajorAction, world: World, until = x.castT + SEQUENCE_HIT_MS): { damage: number; victims: Set<string> } {
  let damage = 0
  const victims = new Set<string>()
  const enemy = (e: World['hits'][number]['targetEntity']) =>
    e?.kind === 'player' && e.player.friendly !== x.player.friendly ? e.player : null
  for (const h of between(world.hits, x.castT - 50, until)) {
    if (h.change >= 0 || h.causerEntity?.kind !== 'player' || h.causerEntity.player !== x.player || !h.spellInfo) continue
    const target = enemy(h.targetEntity)
    if (!target || !ofSkill(x.player, h.spellInfo.name, x.spell, world, h.t)) continue
    damage -= h.change
    victims.add(target.name)
  }
  for (const c of between(world.casts, x.castT - 50, until)) {
    if (c.kind !== 'hit' || c.casterEntity?.kind !== 'player' || c.casterEntity.player !== x.player || !c.spellInfo) continue
    const target = enemy(c.targetEntity)
    if (target && ofSkill(x.player, c.spellInfo.name, x.spell, world, c.t)) victims.add(target.name)
  }
  for (const m of between(world.pushes, x.castT - 50, until)) {
    if (m.casterEntity?.kind !== 'player' || m.casterEntity.player !== x.player || !m.spellInfo) continue
    const target = enemy(m.movedEntity)
    if (target && ofSkill(x.player, m.spellInfo.name, x.spell, world, m.t)) victims.add(target.name)
  }
  return { damage, victims }
}

/** Where a cast's area was: its aim, the caster's position at the cast (castOrigin) and the area's middle (areaCenter). */
function castArea(
  world: World,
  gd: GameData,
  player: string,
  spell: string,
  t: number,
  aim: Vec2 | null,
): Pick<DropUse, 'spell' | 'aim' | 'from' | 'at'> {
  const from = castOrigin(world, gd, player, spell, t, aim)
  return { spell, aim, from, at: areaCenter(gd.spellShape(spell), aim, from, gd.spellReach(spell)?.dash ?? 0) }
}

function dropSequence(burst: Burst, world: World, gd: GameData): DropUse[] {
  return burst.actions
    .map((x) => {
      const { damage, victims } = victimsOf(x, world)
      const enemies = Math.max(x.targets.size, victims.size)
      return {
        player: x.player,
        castT: x.castT,
        effectT: x.effectT,
        damage,
        enemies,
        victims: [...victims],
        ...castArea(world, gd, x.player.name, x.spell, x.castT, x.cast?.target ?? null),
      }
    })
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
  const t0 = minOf(landed)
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
    parts.push(
      r.boots
        ? `${boots} ${Math.round(r.boots)} m`
        : r.bootsLeftOut
          ? `${boots} fora da conta`
          : r.bootsState === 'cooldown'
            ? `${boots} em recarga`
            : `${boots} 0 m`,
    )
  }
  return parts.join(' + ')
}

/** Ids of the roles given to allies outside the comp (autoAttackRole). */
const AUTO_ROLE = 'auto:'

/**
 * An ally outside the comp who carries a damage or front-line weapon is still expected to drop with
 * their E (healers and supports are not): judged like the comp's roles, labeled as outside it. An ally
 * whose weapon no recorder saw is never judged (the user's decision, 2026-12-10: an unseen weapon is no
 * damage dealer by default, UNSEEN_WEAPON stays out of everything). The automatic comp maps every weapon.
 */
function autoAttackRole(p: Player): AttackRole | null {
  const base = p.equipment[0]?.base
  if (!base) return null
  const kind = weaponRole(base)
  if (kind !== 'Dano' && kind !== 'Tanque / engage') return null
  // a weapon whose E is a defense of the comp (the Bedrock Mace's knockback): judged on their engages, never our drop
  if (p.defenseRoles.some((r) => r.match.weapons.includes(base))) return null
  return {
    id: `${AUTO_ROLE}${kind}`,
    label: `${kind} (fora da comp)`,
    color: '#8a8f99',
    match: { weapons: [], items: [], spells: [] },
    drop: { slots: ['E'], spells: [], any: false },
    order: 99,
  }
}

/**
 * A use landing once their engage was on that is still the drop's (never peel): one of the drop's targets died by its
 * player from its cast to `until` (its own hits' end), or a damage skill (not the drop's CC role: a CC landing on their
 * engage is peeling it, the generous reading) that hit 2+ of the drop's targets and more of them than of their divers.
 */
function onDropStill(
  x: MajorAction,
  hit: readonly string[],
  targets: ReadonlySet<string>,
  divers: number,
  until: number,
  world: World,
  ccRole: string,
): boolean {
  const ofDrop = hit.filter((v) => targets.has(v)).length
  if (x.player.attackRole?.id !== ccRole && ofDrop >= 2 && ofDrop > divers) return true
  return world.marks.some((m) => {
    if (m.type === 'knockdown' || m.t < x.castT || m.t > until) return false
    const victim = m.victim?.kind === 'player' ? m.victim.player.name : m.victimName
    const by = m.by?.kind === 'player' ? m.by.player.name : m.byName
    return by === x.player.name && targets.has(victim)
  })
}

/** A CC of ours holding the drop's pack in place after its anchor (packHolds): when, whose, its name and whom it held. */
export interface PackHold {
  t: number
  player: string
  label: string
  targets: ReadonlySet<string>
}

/** Hits of one skill this far apart are two uses of it. */
const HOLD_USE_GAP_MS = 1000
/** A CC holding a target at least this long (ccEnd) held them: one cleansed or purged at once held nothing. */
const HOLD_MIN_MS = 1000

/**
 * The uses of a CC that held enemies in place (HOLDS_POSITION_CC) by our drop's CC players (`ccRole`, of the judged
 * group) landing after the drop's anchor and before their engage cut it, holding 2+ of the drop's targets HOLD_MIN_MS or
 * more (ccEnd): the pack held again (a tank's W root after the E). From the casts' hits, each use from its first hit.
 */
function packHolds(
  burst: Burst,
  world: World,
  gd: GameData,
  ccRole: string,
  judged: ReadonlySet<string>,
  dropTargets: ReadonlySet<string>,
  anchor: number,
  cut: number | null,
): PackHold[] {
  const uses: (PackHold & { last: number; key: string; targets: Set<string>; held: Set<string> })[] = []
  for (const c of between(world.casts, anchor + 1, cut ?? burst.end)) {
    if (c.kind !== 'hit' || !c.spellInfo || c.casterEntity?.kind !== 'player') continue
    const caster = c.casterEntity.player
    if (!caster.friendly || caster.attackRole?.id !== ccRole || (judged.size && !judged.has(caster.name))) continue
    if (c.targetEntity?.kind !== 'player' || c.targetEntity.player.friendly) continue
    const cc = ccOfHit(gd, c.spellInfo.name, HOLDS_POSITION_CC)
    if (!cc) continue
    const spell = loadoutRoot(gd, caster, c.spellInfo.name)
    const key = `${caster.name}|${spell}`
    const name = c.targetEntity.player.name
    // how long it really held them (ccEnd: cut by a cleanse or a purge on them, their own skill)
    const held = ccEnd(world, gd, c, cc.ms, cc.kind) - c.t >= HOLD_MIN_MS
    const use = uses.findLast((u) => u.key === key)
    if (use && c.t - use.last <= HOLD_USE_GAP_MS) {
      use.last = c.t
      use.targets.add(name)
      if (held) use.held.add(name)
    } else
      uses.push({
        t: c.t,
        last: c.t,
        key,
        player: caster.name,
        label: gd.spellLabel(spell),
        targets: new Set([name]),
        held: new Set(held ? [name] : []),
      })
  }
  return uses
    .filter((u) => [...u.held].filter((v) => dropTargets.has(v)).length >= 2)
    .map(({ t, player, label, targets }) => ({ t, player, label, targets }))
}

/** Setup: crowd control and purges on the enemies from this long before the drop's first cast… */
const SETUP_BEFORE_MS = 3000
/** …to this long after its end. */
const SETUP_AFTER_MS = 2000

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
    // an alliance fight's drop: its own front's setup only (phases.ts inFront)
    if (!inFront(burst, caster)) return
    const effect = ccOfHit(gd, name)?.kind ?? (isPurge(name) ? 'purge' : null)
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
