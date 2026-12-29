// Their engage (defense/trade): did our defensive roles react inside their window, together, from where; who
// was in danger, who stopped it, and how everyone hit came through.

import type { Vec2 } from '@ang/albion'
import { type GameData, shapeExtent } from '@ang/game-data'
import { battleMountAt, mountedThrough } from '../battle-mounts'
import { type Comp, type DefenseRole, ENGAGE_SPELLS, type Role } from '../comp'
import {
  CC_CHAIN_GAP_MS,
  ccEnd,
  ccOfHit,
  ccSource,
  chainSpans,
  controlOn,
  couldActIn,
  FREE_MIN_MS,
  freezesEnemies,
  HOLDS_POSITION_CC,
  ownChannels,
  shownAsHit,
  unableOn,
} from '../control'
import { cooldownAt, onlyBoostsCooldowns } from '../cooldown'
import { defenseHelp, helpSource } from '../defense-help'
import { protectsTeam } from '../defense-scope'
import { type EnemyAttack, enemyAttack, positions, trackPositionAt as trackAt } from '../enemy-attack'
import type { Burst } from '../phases'
import { deadAt, formSpans } from '../presence'
import { dropReach, skillReach } from '../reach'
import { areaCenter, between, consumableUse, inFamily, loadoutRoot, maxOf, minOf, mobOnlyEffect } from '../util'
import { weaponRole } from '../weapon-roles'
import { armedAt, type Cast, dropSpells, isDropSpell, isPlayerCast, type Player, type World } from '../world'
import {
  cutCast,
  cutIssue,
  cutKind,
  deadIssue,
  EDGE_SLACK_MS,
  fmtMs,
  HELD_STATUS,
  heldBy,
  heldWithAllies,
  inTiming,
  movesCaster,
  otherChannel,
  pressedAt,
  whyAbsent,
} from './common'
import { distance, distanceTo, ENGAGE_POSITION_MS, unknownDistance } from './geometry'
import { anchorName, isCall, judgeLateUse, OWED_WINDOW_MS } from './late-use'
import type { DefenseEvaluation, DefenseResult, DefenseStatus, EngageStoppers, SurvivalEntry, SurvivalKind } from './types'

/** A defense started this long after its window and cut still answered the engage (a cast starts under the CC it answers). */
const CUT_SLACK_MS = 1000
/**
 * On the mount this soon after the engage opened: its cast began before it, they were riding already (whyAbsent). Later,
 * they saw it and chose the mount: theirs to judge (shorter than the drop's: the engage is not theirs to time).
 */
const MOUNT_GRACE_MS = 500

/**
 * `nextEnemyStart`: the next enemy engage; deaths and potions from then on belong to it. `judged`: whose
 * reactions are graded (the call's group); survival and who stopped the engage count everyone present.
 */
/**
 * An ally the engage hit and took under this share of their health was in danger: the engage was real and
 * the defensives were due (they are timed to the engage, not to a low health). Above it for everyone hit,
 * the engage was a poke.
 */
export const DANGER_HP = 0.7

/** Why a personal defensive was due: the text, when (its first moment) and whether it was the wearer going down. */
interface PersonalDue {
  why: string
  t: number
  fell: boolean
}

/** A personal defensive pressed this soon after its wearer could act is on time; past it, late (ruling 2026-12-22). */
const PERSONAL_LIMIT_MS = 2000
/** …and on time without a word up to this after a CC chain ended (a burst with no CC: PERSONAL_BURST_OK_MS). */
const PERSONAL_CC_OK_MS = 1000
const PERSONAL_BURST_OK_MS = 1500
/** cleanseHold's `short`: the group held, each one freed before FREE_MIN_MS went by (the time read from it, never typed). */
const CLEANSE_SHORT = `o CC deles soltou os aliados em menos de ${(FREE_MIN_MS / 1000).toFixed(1).replace('.', ',')} s (acabou, ou outro limpou antes): não dava tempo de limpar`
/** cleanseHold's `onlyHeld`: of the group held in their reach, one ally only stayed held FREE_MIN_MS. */
const cleanseOnlyHeld = (name: string) =>
  `só ${name} ficou preso ${(FREE_MIN_MS / 1000).toFixed(1).replace('.', ',')} s+ ao alcance dele; o resto soltou antes (acabou, ou outro limpou)`
/** A personal defensive's reason was only a CC on them that let go before FREE_MIN_MS (heldLong): said so. */
const SELF_SHORT = `o CC deles nele soltou em menos de ${(FREE_MIN_MS / 1000).toFixed(1).replace('.', ',')} s (acabou, ou outro limpou antes): nada a responder; segurar para o próximo estava certo`
/** Their CC landing this long after their engage ended is still its own (a hit a beat after its last skill). */
const CLEANSE_AFTER_END_MS = 1000
/**
 * A cleanser's own channel over the owed CC (ownCover, albion-expert 2026-12-29): started this long after 2+ were already
 * held, they could have cleansed first (the cleanse is instant) and then channeled.
 */
const CHANNEL_AFTER_HELD_MS = 500
/** A group this big held this long, none of them reached by the cleanser's channel: maybe theirs to cleanse, never late. */
const BIG_HOLD_ALLIES = 5
const BIG_HOLD_MS = 2000
/** A skill's cast and the area it lays (FORCESHIELD's spell, then its area) this close together are one use. */
const SAME_USE_MS = 1000

/** A personal defensive's reasons are looked for this long after the window (the burst it should have answered lands late). */
const PERSONAL_AFTER_MS = 3000
/** Purity answers displacement and stuns (its push and displacement immunity), never a health drop. */
const PURITY_ANSWERS: ReadonlySet<string> = new Set(['pull', 'knockback', 'forcedmovement', 'stun'])
/** …of them, the displacements (owed for where they left them); a stun alone, only when it held them (heldLong). */
const PURITY_DISPLACES: ReadonlySet<string> = new Set(['pull', 'knockback', 'forcedmovement'])
/** Their CC on one of ours this long around a hit can chain with it (the longest stun or root, and some). */
const CC_LOOKBACK_MS = 8000
/** [share of the health lost, within, ending under]: a burst that makes the save due. */
const DRAGON_BURST = [0.4, 3000, 0.5] as const
const CLERIC_BURST = [0.5, 2000, 0.4] as const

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

/**
 * The late gate of a not-used row (judgeLate, late-use.ts): what a use at `t` after the engage reads. heldForBigger
 * (evaluate.ts) asks it, never writing "late" by itself (Marcos, 2026-12-21: late only with position seen and readiness
 * certain).
 */
const LATE_GATES = new WeakMap<DefenseResult, (t: number, spell: string | null) => DefenseResult>()
/**
 * Rows on time for the harm near them that made the defensive owed, after the window (late-use gate 'owed'): one cast also
 * on time in the next engage stays this one's answer (evaluate.ts oneCastOneDefense), never "já para o engage seguinte".
 */
const ANSWERED_HARM = new WeakSet<DefenseResult>()
export const answeredOwnHarm = (r: DefenseResult): boolean => ANSWERED_HARM.has(r)
/** Gives a not-used row its late gate (evaluateDefense does, for every not-used row). */
export function setLateGate(r: DefenseResult, gate: (t: number, spell: string | null) => DefenseResult): void {
  LATE_GATES.set(r, gate)
}
/** A not-used row's use at `t`, through the late gate; null when the row has none (not a not-used row). */
export function judgeUseAfter(r: DefenseResult, t: number, spell: string | null): DefenseResult | null {
  return LATE_GATES.get(r)?.(t, spell) ?? null
}

export function evaluateDefense(
  burst: Burst,
  present: Player[],
  judged: Player[],
  world: World,
  gd: GameData,
  comp: Comp,
  nextEnemyStart: number | null,
  /** Freeze casts our drops show (`name|t`, evaluate.ts): judged there, never here too. */
  inOurDrop: ReadonlySet<string> = new Set(),
  /**
   * Our drops (their seconds, and their actions when known): a defensive cast in one opened after this engage is the
   * drop's, never late here; one that was an action of a drop is the drop's, never early here.
   */
  ourDrops: readonly {
    start: number
    end: number
    actions?: readonly { player: { name: string }; castT: number; spell?: string }[]
  }[] = [],
  /**
   * The defensive casts earlier engages judged (`name|t` → that engage's landing): one cast, one verdict (2026-12-22 audit
   * A-22-3). This engage adds its own.
   */
  judgedCasts: Map<string, number> = new Map(),
): DefenseEvaluation {
  const coverage = comp.detection.coverageWindowSeconds * 1000
  const start = burst.start
  // when their engage landed on us (phases.ts landingOf): a defensive is timed from it, never from the poke that
  // opened the burst seconds earlier (decision 18, 2026-12-21); the engage's seconds (until, danger) stay the burst's
  const landedAt = burst.landedAt ?? start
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
  // was anyone in danger? someone fell, or an ally dropped under DANGER_HP: else holding the defensive for the
  // next engage was right (a Holy Intervention burnt on a poke is missing on the real dive)
  const danger = attack.deaths.length > 0 || inDanger(world, start - ENGAGE_BEFORE_MS, until, struck)
  /**
   * The danger a defensive answers: a group one, anyone's (above); a personal one, its wearer's own reason to press it
   * (personalDue). Another ally's near-death never makes it due (2026-12-21 audit A-21-1: 10 of 18 "foi atingido e não
   * se protegeu" never went under 70%).
   */
  const dangerFor = (name: string, personal: string | null, from: number, to: number) =>
    personal ? personalDue(name, personal, from, to) != null : danger
  /**
   * A player's uses of a skill: their casts with a server sequence (or none known). A sub-effect the game sends with seq 0
   * (DIVINE_JUMP_EFFECT, _COOLDOWN_REDUCTION) is its cast's, never a press of its own (2026-12-22 audit A-22-3: the
   * Hallowfall "reagiu 4,94 s antes" was its seq-0 effect, the cast 5,54 s before).
   */
  const usesCache = new Map<string, Cast[]>()
  const usesOf = (name: string): Cast[] => {
    let list = usesCache.get(name)
    if (!list) {
      list = (world.spellsByPlayer.get(name) ?? []).filter(isPlayerCast)
      usesCache.set(name, list)
    }
    return list
  }

  const track = positions(world)
  const posOf = (name: string, t: number) => trackAt(track.get(name), t, ENGAGE_POSITION_MS, ENGAGE_POSITION_MS)
  /**
   * Where the defender stood at `t`: their own track then, else a reference position (`ref`, where they were seen near
   * the window) only when it is that recent. Unknown otherwise: never a position seconds stale (2026-12-22 review: a
   * Hallowfall's distance to falls measured from 10 s before, 6-15 m read for 15-24 m).
   */
  const whereAt = (who: string, t: number, ref: Ref): Vec2 | null =>
    posOf(who, t) ?? (ref && Math.abs(t - ref.t) <= ENGAGE_POSITION_MS ? ref.at : null)
  /**
   * `name` within `reach` of the defender `who` at `t`, both where they were at that moment (themselves: always). A
   * reference known only to within `slack` m (inside a skill's area, nearRefOf) is near only that much closer: surely in
   * reach, never maybe (uncertainty never blames).
   */
  const nearAt = (who: string, name: string, t: number, reach: number, ref: Ref): boolean => {
    if (name === who) return true
    const own = posOf(who, t)
    const mine = own ?? whereAt(who, t, ref)
    const at = posOf(name, t)
    return mine != null && at != null && distance(at, mine) <= reach - (own ? 0 : (ref?.slack ?? 0))
  }
  /** One of ours was already dead at `t` (presence.ts deadAt: a CC landing on a corpse asks no cleanse). */
  const deadThen = (target: Player, t: number) => deadAt(world, target, t) != null
  /**
   * Their CC on one of ours, alive then, that a cleanse removes (spells.xml: the spell carrying it of category
   * crowdcontrol or debuff; a Time Freeze is not): its hits, and the CC the game only showed on them (world.ccShown,
   * decision 20: a Smoke Bomb's silence no hit tells). The one reading of what a cleanse answers.
   */
  const cleansableCc = (from: number, to: number): Cast[] => {
    const fx = (name: string) => {
      const e = gd.spellEffects(name)
      return e.cc.length > 0 && e.cleansable && !mobOnlyEffect(name)
    }
    const hits = between(world.casts, from, to).filter(
      (c) =>
        c.kind === 'hit' &&
        c.spellInfo != null &&
        enemyOn(c) &&
        fx(c.spellInfo.name) &&
        !deadThen((c.targetEntity as { player: Player }).player, c.t),
    )
    const shown = (world.ccShown ?? [])
      .filter(
        (x) =>
          x.t >= from && x.t <= to && x.by != null && !x.by.friendly && x.target.friendly && fx(x.spell.name) && !deadThen(x.target, x.t),
      )
      .map((x) => {
        const hit = shownAsHit(x)
        shownSure.set(hit, x.sure)
        return hit
      })
    return [...hits, ...shown].sort((a, b) => a.t - b.t)
  }
  /** A CC only shown on them (cleansableCc): the last moment it surely showed (world.ccShown `sure`). */
  const shownSure = new WeakMap<Cast, number>()
  const enemyOn = (h: { causerEntity?: Cast['casterEntity']; casterEntity?: Cast['casterEntity']; targetEntity: Cast['targetEntity'] }) => {
    const by = h.causerEntity ?? h.casterEntity
    return h.targetEntity?.kind === 'player' && h.targetEntity.player.friendly && by?.kind === 'player' && !by.player.friendly
  }
  /** Their skills still on them in [from, to] (a hit or a CC of theirs): the pressure a personal defensive answers. */
  const enemyStillOn = (who: string, from: number, to: number) =>
    between(world.hits, from, to).some((h) => h.change < 0 && enemyOn(h) && (h.targetEntity as { player: Player }).player.name === who) ||
    between(world.casts, from, to).some(
      (c) =>
        c.kind === 'hit' &&
        c.spellInfo != null &&
        enemyOn(c) &&
        (c.targetEntity as { player: Player }).player.name === who &&
        gd.spellEffects(c.spellInfo.name).cc.length > 0 &&
        !freezesEnemies(c.spellInfo.name),
    )
  // a cleanse answers their CC that fell in the engage, a beat after its end at most: a root seconds later is the next
  // fight's (2026-12-23 audit A-23-8: a DPS in our counter-drop owed a cleanse for a root 1,5 s after their engage)
  const cleanseUntil = Math.min(until, burst.end + CLEANSE_AFTER_END_MS)
  // when the engage first held one of us (a stun, a root, a silence…): a cleanse answers that, nothing else,
  // and is timed from it (null: it held nobody, there was nothing to clean)
  const ccAt = cleansableCc(start - ENGAGE_BEFORE_MS, cleanseUntil)[0]?.t ?? null
  /** A cast that was an action of one of our drops (the drop lists it). */
  const ourDropAction = (name: string, c: Cast) =>
    ourDrops.some((d) => d.actions?.some((a) => a.player.name === name && Math.abs(a.castT - c.t) <= SAME_CAST_MS))
  /**
   * A cast whose skill struck their players other than this engage's (a freeze on the pack of our drop, a slam): spent on
   * them, not on a defense. On this engage's own divers it was this defense, early or not.
   */
  const divers = new Set(burst.actions.map((a) => a.player.name))
  const struckTheirs = (name: string, c: Cast) => {
    const spell = c.spellInfo?.name
    if (!spell) return false
    const theirs = (e: Cast['targetEntity']) => e?.kind === 'player' && !e.player.friendly && !divers.has(e.player.name)
    const own = (e: Cast['casterEntity']) => e?.kind === 'player' && e.player.name === name
    return (
      between(world.casts, c.t, c.t + EFFECT_MS).some(
        (h) =>
          h.kind === 'hit' && h.spellInfo != null && own(h.casterEntity) && theirs(h.targetEntity) && inFamily(h.spellInfo.name, spell),
      ) ||
      between(world.hits, c.t, c.t + EFFECT_MS).some(
        (h) => h.spellInfo != null && own(h.causerEntity) && theirs(h.targetEntity) && inFamily(h.spellInfo.name, spell),
      )
    )
  }
  /**
   * How far the defender was from the allies their CC held, each where both were when it landed (a cleanse is asked
   * near them, not near the engage's other skills); null when no such pair was placed.
   */
  const ccAway = (who: string, ref: Ref): number | null => {
    if (ccAt == null) return null
    let best: number | null = null
    for (const c of cleansableCc(ccAt, cleanseUntil)) {
      const at = posOf((c.targetEntity as { player: Player }).player.name, c.t)
      const mine = whereAt(who, c.t, ref)
      if (at && mine) best = Math.min(best ?? Number.POSITIVE_INFINITY, distance(at, mine))
    }
    return best
  }
  /** One of ours went down (died or knocked down) in [from, to) within `reach` of the defender `who` then. */
  const fellNear = (from: number, to: number, who: string, me: Ref, reach: number, anywhere = false) =>
    world.marks.some((m) => {
      if (m.t < from || m.t >= to || (m.type !== 'death' && m.type !== 'knockdown')) return false
      const v = m.victim?.kind === 'player' ? m.victim.player : m.victimName ? world.players.get(m.victimName) : undefined
      return v?.friendly === true && (anywhere || (me != null && nearAt(who, v.name, m.t, reach, me)))
    })
  /** They themselves went down (died or knocked down) in [from, to): when. */
  const ownFell = (name: string, from: number, to: number) =>
    world.marks.find((m) => {
      if (m.t < from || m.t >= to || (m.type !== 'death' && m.type !== 'knockdown')) return false
      const v = m.victim?.kind === 'player' ? m.victim.player : m.victimName ? world.players.get(m.victimName) : undefined
      return v?.name === name
    })?.t ?? null
  /** How much of [from, to] they spent in a shapeshifter's form (presence.ts formSpans: transform until back or its end). */
  const formCover = (name: string, from: number, to: number): number =>
    formSpans(usesOf(name), gd, []).reduce((n, [a, b]) => n + Math.max(0, Math.min(b, to) - Math.max(a, from)), 0)
  /**
   * Busy with our own drop (ruling 2026-12-22): from their first action of one of our drops to 1,5 s after their last;
   * for Purity also while any pull of our drop held its pack (popping it there knocks our enemies out of the hole).
   */
  const OWN_DROP_AFTER_MS = 1500
  const inOwnDrop = (who: string, t: number): boolean =>
    ourDrops.some((d) => {
      const mine = (d.actions ?? []).filter((a) => a.player.name === who)
      return mine.length > 0 && t >= minOf(mine.map((a) => a.castT)) && t <= maxOf(mine.map((a) => a.castT)) + OWN_DROP_AFTER_MS
    })
  const busy = (who: string, t: number, skill: string): boolean =>
    inOwnDrop(who, t) ||
    ourDrops.some((d) => {
      if (!inFamily(skill, 'CASTBUBBLE')) return false
      return (d.actions ?? []).some((a) => {
        const pull = a.spell ? gd.spellEffects(a.spell).cc.find(([k]) => k === 'pull' || k === 'forcedmovement') : undefined
        return pull != null && t >= a.castT && t <= a.castT + Math.max(1000, pull[1] * 1000 + 1000)
      })
    })
  /**
   * Until when a CC of theirs really held its target, the reading of a cleanse owed (control.ts ccEnd: cut by a cleanse,
   * one in its own tick too, their own skill, leaving its area); one only shown on them, up to when it surely showed
   * (uncertainty never asks a cleanse).
   */
  const heldUntil = (c: Cast): number => {
    const cc = c.spellInfo ? ccOfHit(gd, c.spellInfo.name) : null
    if (!cc) return c.t
    const end = ccEnd(world, gd, c, cc.ms, cc.kind, undefined, undefined, true)
    const sure = shownSure.get(c)
    return sure != null ? Math.min(end, sure) : end
  }
  /**
   * Their CC hit `c` on one of ours held them FREE_MIN_MS or more: the chain of their holds on them it is part of
   * (control.ts chainSpans; each cut by any cleanse, one in its own tick too, or their own skill: heldUntil). The one
   * reading of "a CC that held them" for a defensive answering a CC on oneself, as cleanseHold is for the group's
   * (2026-12-28 review: a 1 s stun another's cleanse took off 0,67 s in read Purity "levou o CC e não se protegeu").
   */
  const heldLong = (c: Cast): boolean => {
    const who = (c.targetEntity as { player: Player }).player.name
    const holds = between(world.casts, c.t - CC_LOOKBACK_MS, c.t + CC_LOOKBACK_MS)
      .filter(
        (h) =>
          h.kind === 'hit' &&
          h.spellInfo != null &&
          enemyOn(h) &&
          (h.targetEntity as { player: Player }).player.name === who &&
          ccOfHit(gd, h.spellInfo.name, HOLDS_POSITION_CC) != null,
      )
      .map((h) => [h.t, heldUntil(h)] as const)
    return chainSpans(holds).some(([a, b]) => a <= c.t && b >= c.t && b - a >= FREE_MIN_MS)
  }
  /**
   * How their CC in `ccs` (cleansableCc's) held the group around the cleanser `who` (`near`: an ally in its reach then),
   * each one's holds chained (CC_CHAIN_GAP_MS) into the longest stretch held. One rule for "não usou" and for late
   * (harmBefore), and for when it is owed:
   * - `owed` (Marcos, 2026-12-23): 2+ allies held FREE_MIN_MS or more, or the cleanser held that long too with
   *   another one held that long. An ally freed sooner (their CC ended, another cleanse took it) left no time to see it
   *   and press (2026-12-28 audit A-28-2: a 0,6 s stun another cleanser took off at 0,67 s read "não usou");
   * - `short`: the group was held (2+, or the cleanser with one), but too briefly for it: no fault, said so.
   * One player held is that player's; a CC landing while the cleanser was busy in our drop (inOwnDrop) never asks it.
   */
  /** Each one's (the cleanser too) longest chain of their holds in `ccs` around `who` (control.ts chainSpans). */
  const holdsAround = (
    ccs: readonly Cast[],
    who: string,
    near: (name: string, t: number) => boolean,
  ): Map<string, readonly [number, number]> => {
    const spans = new Map<string, [number, number][]>()
    for (const c of ccs) {
      if (inOwnDrop(who, c.t)) continue
      const name = (c.targetEntity as { player: Player }).player.name
      if (name !== who && !near(name, c.t)) continue
      const list = spans.get(name) ?? []
      list.push([c.t, heldUntil(c)])
      spans.set(name, list)
    }
    const out = new Map<string, readonly [number, number]>()
    for (const [name, list] of spans) {
      const chain = chainSpans(list).reduce((a, b) => (b[1] - b[0] > a[1] - a[0] ? b : a))
      out.set(name, chain)
    }
    return out
  }
  const cleanseHold = (
    ccs: readonly Cast[],
    who: string,
    near: (name: string, t: number) => boolean,
  ): { owed: boolean; short: boolean; onlyHeld: string | null } => {
    const holds = holdsAround(ccs, who, near)
    const longest = (span: readonly [number, number] | undefined): number => (span ? span[1] - span[0] : 0)
    const others = [...holds].filter(([name]) => name !== who).map(([name, span]) => [name, longest(span)] as const)
    const self = holds.get(who)
    const held = others.filter(([, ms]) => ms >= FREE_MIN_MS)
    const owed = held.length >= 2 || (self != null && longest(self) >= FREE_MIN_MS && held.length >= 1)
    const group = others.length >= 2 || (self != null && others.length >= 1)
    return {
      owed,
      // every ally in reach freed sooner; one of them held FREE_MIN_MS: that one's, named (albion-expert review of f454 #4:
      // "soltou os aliados em menos de 1,5 s" with JoabeNV held 1,9 s)
      short: !owed && group && held.length === 0,
      onlyHeld: !owed && others.length >= 2 && held.length === 1 ? (held[0] as readonly [string, number])[0] : null,
    }
  }
  const cleanseOwed = (ccs: readonly Cast[], who: string, near: (name: string, t: number) => boolean): boolean =>
    cleanseHold(ccs, who, near).owed
  /**
   * A cleanse owed while the cleanser was answering it with another defensive of theirs (albion-expert, 2026-12-29 audit
   * A-29-1: "limpeza atrasada 7,88 s" through her Raio Protetor's channel, the CC wholly inside it). Their own only: one of
   * their defensive jobs may excuse another of theirs, never someone else's.
   * - their channel of a skill that protects allies (control.ts ownChannels) over the owed CC: cutting it to cleanse
   *   wastes the one they chose. Wholly inside it: `covered`; outlasting it: owed again only when 2+ stay held
   *   FREE_MIN_MS after it ended, timed from then (`from`); a big group held (BIG_HOLD_ALLIES held BIG_HOLD_MS) none of
   *   whom the channel reached: `maybe`, never late. Started with 2+ already held CHANNEL_AFTER_HELD_MS (the cleanse is
   *   instant: cleanse, then channel): still theirs, said (`charged`);
   * - an instant group defensive of theirs whose effect reached one of the held while held: `covered`. Not one only on
   *   themselves (boots, a potion, their armor), one that reached none of the held, nor one after the CC was over.
   */
  type OwnCover = { kind: 'covered' | 'maybe' | 'charged'; issue: string } | { kind: 'from'; t: number; label: string }
  const ownCover = (
    p: Player,
    drop: ReturnType<typeof dropSpells>,
    ccs: readonly Cast[],
    near: (name: string, t: number) => boolean,
  ): OwnCover | null => {
    const held = [...holdsAround(ccs, p.name, near)]
      .filter(([name, [a, b]]) => name !== p.name && b - a >= FREE_MIN_MS)
      .map(([name, [a, b]]) => ({ name, a, b }))
    if (!held.length) return null
    const lo = minOf(held.map((h) => h.a))
    const hi = maxOf(held.map((h) => h.b))
    const theirs = otherChannel(p, drop, gd)
    const channel = ownChannels(world, p).find((ch) => theirs(ch.spell) && ch.t <= hi && ch.end >= lo)
    if (channel) {
      const label = gd.spellLabel(channel.spell.name)
      const already = held.filter((h) => h.a <= channel.t - CHANNEL_AFTER_HELD_MS && h.b > channel.t).length
      if (already >= 2) return { kind: 'charged', issue: `começou o ${label} com ${already} já presos, sem limpar antes` }
      if (held.filter((h) => h.b - Math.max(h.a, channel.end) >= FREE_MIN_MS).length >= 2) return { kind: 'from', t: channel.end, label }
      const big = held.filter((h) => h.b - h.a >= BIG_HOLD_MS)
      if (big.length >= BIG_HOLD_ALLIES && !held.some((h) => channel.reached.has(h.name)))
        return { kind: 'maybe', issue: `canalizando ${label}; ${big.length} presos fora do escudo` }
      return { kind: 'covered', issue: `canalizando ${label} durante o CC` }
    }
    // an instant group defensive of another job of theirs, on one of the held while held
    const heldAt = new Map(held.map((h) => [h.name, h] as const))
    for (const role of p.defenseRoles) {
      const other = dropSpells(p, role, gd)
      const root = other.prefixes[0]
      if (!root || !protectsTeam(root) || other.prefixes.some((x) => drop.prefixes.includes(x))) continue
      for (const c of usesOf(p.name)) {
        if (c.t < lo || c.t > hi || !c.spellInfo || !isDropSpell(c.spellInfo, other) || isDropSpell(c.spellInfo, drop)) continue
        const spell = c.spellInfo.name
        const heldThen = (name: string, t: number) => {
          const on = heldAt.get(name)
          return on != null && t >= on.a && t <= on.b
        }
        // its hit on one of the held while held, or its effect shown on them that this very cast put there (an area:
        // defense-help.ts helpSource, the engage's help's reading)
        const reached =
          between(world.casts, c.t, hi).some(
            (h) =>
              h.kind === 'hit' &&
              h.casterEntity?.kind === 'player' &&
              h.casterEntity.player.name === p.name &&
              h.targetEntity?.kind === 'player' &&
              h.spellInfo != null &&
              inFamily(h.spellInfo.name, spell) &&
              heldThen(h.targetEntity.player.name, h.t),
          ) ||
          between(world.gains ?? [], c.t, hi).some((g) => {
            if (!heldThen(g.target.name, g.t)) return false
            const source = helpSource(world, gd, g)
            // this use: its cast or the area it laid (both are its family's, a beat apart)
            return (
              source != null &&
              source.casterEntity?.kind === 'player' &&
              source.casterEntity.player.name === p.name &&
              source.spellInfo != null &&
              inFamily(source.spellInfo.name, spell) &&
              source.t >= c.t &&
              source.t <= c.t + SAME_USE_MS
            )
          })
        if (reached) return { kind: 'covered', issue: `respondeu com ${gd.spellLabel(spell)} nos presos` }
      }
    }
    return null
  }
  /** A stun of theirs on `who` in [from, to] that Purity would answer but let go before FREE_MIN_MS (heldLong). */
  const shortStunOn = (who: string, from: number, to: number): boolean =>
    between(world.casts, from, to).some(
      (c) =>
        c.kind === 'hit' &&
        c.spellInfo != null &&
        enemyOn(c) &&
        (c.targetEntity as { player: Player }).player.name === who &&
        gd.spellEffects(c.spellInfo.name).cc.some(([k]) => PURITY_ANSWERS.has(k)) &&
        !freezesEnemies(c.spellInfo.name) &&
        ccOfHit(gd, c.spellInfo.name, PURITY_DISPLACES) == null &&
        !heldLong(c),
    )
  /**
   * Why a personal defensive was due in [from, to] (null: it was not), per what it does (albion-expert, 2026-12-21): a
   * personal one is no "under 70%" button. Down (died, knocked down) makes any due. Purity (displacement immunity and a
   * push): pulled, pushed or stunned by their skill while not silenced (a Time Freeze, a stasis, never). Dragonslayer: 40% of the health lost within 3 s,
   * ending under half. Cleric (a 1.5 s armed save): 50% within 2 s, ending under 40%. Health alone never makes Purity due;
   * health unseen proves nothing.
   */
  const personalDue = (who: string, skill: string, from: number, to: number): PersonalDue | null => {
    const fell = ownFell(who, from, to)
    if (fell != null) return { why: 'caiu no engage', t: fell, fell: true }
    const p = world.players.get(who)
    if (inFamily(skill, 'CASTBUBBLE')) {
      if (!p) return null
      const silenced = controlOn(world, p, from, to, gd).filter((c) => c.kind === 'silence')
      const hit = between(world.casts, from, to).find(
        (c) =>
          c.kind === 'hit' &&
          c.spellInfo != null &&
          enemyOn(c) &&
          (c.targetEntity as { player: Player }).player.name === who &&
          gd.spellEffects(c.spellInfo.name).cc.some(([k]) => PURITY_ANSWERS.has(k)) &&
          // their Time Freeze (a stun in the game data) froze them invulnerable: nothing to answer (99b3e8fa)
          !freezesEnemies(c.spellInfo.name) &&
          // a stun answered only when it held them (heldLong); a pull or a push is answered for where it left them,
          // however short its airtime
          (ccOfHit(gd, c.spellInfo.name, PURITY_DISPLACES) != null || heldLong(c)) &&
          !silenced.some((x) => x.t <= c.t && x.end > c.t) &&
          !busy(who, c.t, skill),
      )
      return hit
        ? {
            why: `levou o CC de ${(hit.casterEntity as { player: Player }).player.name} (${gd.spellLabel((hit.spellInfo as { name: string }).name)})`,
            t: hit.t,
            fell: false,
          }
        : null
    }
    const [share, withinMs, under] = inFamily(skill, 'LIFESAVIOR') ? CLERIC_BURST : DRAGON_BURST
    // the damage their skills did to them inside [from, to] only (2026-12-22 audit A-22-5: "perdeu 116% em 3 s" counted the
    // previous engage's burst before the window and a max-health potion wearing off as lost health)
    const own = between(world.hits, from, to).filter(
      (h) =>
        h.change < 0 &&
        enemyOn(h) &&
        h.targetEntity?.kind === 'player' &&
        h.targetEntity.player.name === who &&
        h.newHealth != null &&
        !!h.max &&
        !busy(who, h.t, skill),
    )
    // the largest max health of the window: a lower one later is a potion wearing off, never lost health
    const topMax = maxOf(own.map((h) => h.max as number))
    for (const h of own) {
      if ((h.newHealth as number) / (h.max as number) >= under) continue
      // the health before the hits of the last `withinMs` (in the window): each hit's health after, plus what it took
      const burst = own.filter((x) => x.t >= h.t - withinMs && x.t <= h.t)
      const before = maxOf(burst.map((x) => (x.newHealth as number) - x.change))
      const lost = Math.min(1, (before - (h.newHealth as number)) / topMax)
      if (lost >= share)
        return { why: `perdeu ${Math.round(lost * 100)}% da vida em ${fmtMs(withinMs)}`, t: burst[0]?.t ?? h.t, fell: false }
    }
    return null
  }
  /**
   * Real harm this engage did before `t`, within the defender's reach (albion-expert, 2026-12-21): a group defensive, one
   * of ours down or 3+ under DANGER_HP; a personal one, the defender hit under DANGER_HP; a cleanse, their CC that took
   * the group (cleanseOwed) longer than the window and a second before. Never proven without the defender's position.
   */
  const harmBefore = (
    t: number,
    role: DefenseRole,
    who: string,
    me: Ref,
    reach: number,
    personal: string | null,
    anywhere = false,
    /** From when the harm counts (the engage's start; the next engage's, asking whether a use answered that one). */
    from = start,
  ): boolean => {
    // each ally where they were then, the defender where they were then (whereAt): never a position seconds stale
    const near = (name: string, at: number) => anywhere || (me != null && nearAt(who, name, at, reach, me))
    if (personal) return personalDue(who, personal, from, t) != null
    if (role.answersCc) return cleanseOwed(cleansableCc(from, Math.min(t - (role.windowMs[1] + 1000), cleanseUntil)), who, near)
    if (anywhere ? fellNear(from, t, who, null, Number.POSITIVE_INFINITY, true) : fellNear(from, t, who, me, reach)) return true
    const low = new Set<string>()
    for (const h of between(world.hits, from, t))
      if (h.change < 0 && enemyOn(h) && h.newHealth != null && h.max && h.newHealth / h.max < DANGER_HP) {
        const name = (h.targetEntity as { player: Player }).player.name
        if (near(name, h.t)) low.add(name)
      }
    return low.size >= 3
  }
  /**
   * Their first hit or CC in [from, to] on `who` or an ally near them then (a group defensive answers the push reaching
   * the group around them); `self`: on them only (a Holy Fall is the healer's own peel, owed when the dive reaches them:
   * albion-expert, 2026-12-24). Null: none seen.
   */
  const firstStruck = (who: string, from: number, to: number, me: Ref, reach: number, self: boolean): number | null => {
    const on = (h: { t: number; targetEntity: Cast['targetEntity'] }) => {
      const name = (h.targetEntity as { player?: Player } | null)?.player?.name
      return name != null && (name === who || (!self && nearAt(who, name, h.t, reach, me)))
    }
    const hit = between(world.hits, from, to).find((h) => h.change < 0 && enemyOn(h) && on(h))?.t
    const cc = between(world.casts, from, to).find(
      (c) =>
        c.kind === 'hit' &&
        c.spellInfo != null &&
        enemyOn(c) &&
        on(c) &&
        gd.spellEffects(c.spellInfo.name).cc.length > 0 &&
        !freezesEnemies(c.spellInfo.name),
    )?.t
    return hit == null ? (cc ?? null) : cc == null ? hit : Math.min(hit, cc)
  }
  /**
   * When the harm near them began (harmBefore turned true): the first death or hit after which it holds. harmBefore only
   * grows with time, so the moments are searched in halves. Null: it never did.
   */
  const firstHarm = (role: DefenseRole, who: string, me: Ref, reach: number): number | null => {
    const moments = [
      ...between(world.hits, start, until).map((h) => h.t),
      ...world.marks.filter((m) => (m.type === 'death' || m.type === 'knockdown') && m.t >= start && m.t <= until).map((m) => m.t),
    ].sort((a, b) => a - b)
    let lo = 0
    let hi = moments.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (harmBefore((moments[mid] as number) + 1, role, who, me, reach, null)) hi = mid
      else lo = mid + 1
    }
    return moments[lo] ?? null
  }
  /**
   * Their position: seen near the window, else inside the area of a skill of theirs that struck them, at that moment, when
   * that area places them within `reach` (struckAt: never the aim of a 26 m throw).
   */
  const nearRefOf = (who: string, ref: Ref, reach: number): Ref => {
    if (ref) return ref
    for (const e of attack.sequence) {
      if (!e.victims.includes(who)) continue
      const at = struckAt(e, gd, reach)
      // anywhere in the area: up to its size off its middle (nearAt takes it off the reach)
      if (at) return { at, t: e.t, slack: shapeExtent(gd.spellShape(e.spell)) }
    }
    return null
  }
  // their later pushes of this dive (mergeFollowUps): a defensive on time for one of them answered it
  const pushes = (burst.pushes ?? []).filter((t) => t > start)
  /** Other players' team defensives pressed with this one (late-use.ts isCall): the call (A-18-8). */
  const callAt = (who: string, role: DefenseRole, t: number, me: Ref, reach: number) => {
    const partners: { name: string; near: boolean | null }[] = []
    for (const q of judged) {
      if (q.name === who) continue
      const qa = armedAt(q, start, comp, gd)
      for (const r of qa.defenseRoles) {
        const d = dropSpells(qa, r, gd)
        if (!d.prefixes[0] || !protectsTeam(d.prefixes[0])) continue
        // any sign of their press, its seq-0 effect too (the effect is the press, a beat later)
        const cast = (world.spellsByPlayer.get(q.name) ?? []).find(
          (c) => c.spellInfo != null && isDropSpell(c.spellInfo, d) && Math.abs((pressedAt(world, c) ?? c.t) - t) <= role.togetherMs,
        )
        if (cast) partners.push({ name: q.name, near: me == null ? null : nearAt(who, q.name, cast.t, reach, me) })
      }
    }
    return isCall(partners, role.minTogether)
  }

  for (const fighter of judged) {
    // as armed at the engage: after a weapon swap, the old weapon's defenses are not asked for
    const p = armedAt(fighter, start, comp, gd)
    for (const role of p.defenseRoles) {
      // a cleanse is expected only when the engage held allies, and from when it did: with nobody under
      // CC there was nothing to clean
      if (role.answersCc && ccAt == null) continue
      const drop = dropSpells(p, role, gd)
      // a personal defense (Purity, Dragonslayer, Cleric…) protects only who uses it: it is expected
      // from those the engage struck, never as help for the others
      const skill = drop.prefixes[0]
      const personal = skill != null && !protectsTeam(skill) ? skill : null
      const [from, roleTo] = role.windowMs
      // a personal one timed from when its wearer could act (below): pressed within PERSONAL_LIMIT_MS of it is on time
      let to = roleTo
      // a personal defensive answers what the engage did to its wearer: timed from its first reason (the CC, the burst on
      // them), never from the landing seconds before it (2026-12-22 audit A-22-14: a Purity "atrasado 8,83 s" from the
      // landing, the stun it answered 3,8 s later); going down is no moment to time from (the landing stays)
      const dueFirst = personal ? personalDue(p.name, personal, landedAt + from, landedAt + to + PERSONAL_AFTER_MS) : null
      // when the wearer could act on it (ruling 2026-12-22): a CC chain on them (stun, silence…) ends it, a burst starts
      // it; down before ever free, they could not
      let free: number | null = null
      let neverFree = false
      if (dueFirst && !dueFirst.fell) {
        // the chain of their CC on them (control.ts chainSpans) holding them as it became due, else none
        const due = dueFirst.t
        const chain = chainSpans(controlOn(world, p, due - 50, due + 15_000, gd).map((c) => [c.t, c.end] as const)).find(
          ([a, b]) => a < due + CC_CHAIN_GAP_MS && b > due,
        )
        const end = chain ? chain[1] : due
        free = end
        neverFree = end > dueFirst.t && ownFell(p.name, dueFirst.t, end + 1) != null
      }
      const anchor = role.answersCc ? (ccAt as number) : free != null ? Math.max(landedAt, free) : landedAt
      if (free != null) to = Math.max(roleTo, PERSONAL_LIMIT_MS)
      const timing: [number, number] = [from, to]
      // dead at the engage: dead in every job they hold (a cleanse cast before dying is no reaction to it)
      const dead = deadIssue(world, p, anchor)
      if (dead) {
        results.push({ player: fighter, role, status: 'dead', castT: null, offsetMs: null, spell: null, issues: [dead], cooldown: null })
        continue
      }
      if (personal && !struck.has(p.name)) continue
      if (neverFree) {
        results.push({
          player: fighter,
          role,
          status: 'controlled',
          castT: null,
          offsetMs: null,
          spell: null,
          issues: ['caiu preso no CC deles, sem ficar livre: não teve como usar'],
          cooldown: null,
        })
        continue
      }
      // in a shapeshifter's form the bar is the form's (no armor, head, shoes nor potion): only their human time is asked
      // (albion-expert, 2026-12-22: a Golem read "não usou" the armor through its form)
      if (formCover(p.name, anchor + from, anchor + to) >= (to - from) / 2) {
        results.push({
          player: fighter,
          role,
          status: 'form',
          castT: null,
          offsetMs: null,
          spell: null,
          issues: ['em forma de metamorfo: a forma troca a barra toda, a armadura não sai nela'],
          cooldown: null,
        })
        continue
      }
      const candidates = usesOf(p.name).filter(
        (c) => c.spellInfo != null && isDropSpell(c.spellInfo, drop) && c.t >= anchor + from - 5000 && c.t <= anchor + to + 5000,
      )
      // a defensive on time for the burst's first skill, before their dive landed (one up on their opening poke): its
      // use on this engage, never an earlier cast picked instead (decision 18: the landing only ever spares)
      const onTimeAtStart = (c: Cast) =>
        !role.answersCc &&
        anchor > start &&
        [c.t, pressedAt(world, c), effectOf(world, p.name, c)].some((x) => x != null && inTiming(x, start, timing))
      const atStart = usesOf(p.name).find(
        (c) => c.spellInfo != null && isDropSpell(c.spellInfo, drop) && c.t < anchor + from - 5000 && onTimeAtStart(c),
      )
      // used later in the same engage (before the next one's): late, never "não usou", when they were in reach
      // (2026-12-13/14 audits: ~95 verdicts with the skill cast 6-16 s into the engage); a far one came later (far)
      const lateUse = usesOf(p.name).find(
        (c) => c.spellInfo != null && isDropSpell(c.spellInfo, drop) && c.t > anchor + to + 5000 && c.t <= until,
      )
      // on time when its cast or its effect fell in the window: a skill cast just before it whose effect landed in it
      // (a freeze's ground lands half a second after the cast) reacted on time (2026-12-10: a Time Freeze cast 2,66 s
      // before the engage, its effect 2,14 s before, read "reagiu 2,66 s antes", early)
      // a personal one timed from its reason was on time too when it answered the landing (pressed as the dive came in)
      const within = (t: number | null) =>
        inTiming(t, anchor, timing) ||
        // pressed between their dive landing and the moment it was due for them (ahead of the CC or burst): on time
        (personal != null && anchor !== landedAt && t != null && t >= landedAt + from && t <= anchor + to)
      // where they were when it landed, else when it opened (a sample at the landing missed: the same seconds)
      // (a personal one timed from when its wearer could act: else where they were as it landed)
      const meAt = [anchor, ...(anchor > landedAt ? [landedAt] : []), ...(anchor > start ? [start] : [])].find(
        (t) => posOf(p.name, t) != null,
      )
      const me = meAt != null ? posOf(p.name, meAt) : null
      /** Where they were seen near the window, and when: the reference an event's distance may lean on (whereAt). */
      const meRef: Ref = me != null && meAt != null ? { at: me, t: meAt } : null
      const blameReach = defenseReach(role, drop.prefixes, gd).meters
      /**
       * When a group defensive became owed: from the push of theirs that did the harm near them (firstHarm; the last push
       * before it), as soon as it reached them (their first hit or CC on them) or did the harm, whichever came first
       * (`owed`); and when that harm was done (`done`, never before `owed`). Its time runs OWED_WINDOW_MS from `owed` for a
       * "não usou", and a use within that of `done` answered it (the harm made it owed only then: 2026-12-28 audit A-28-5,
       * 3 under 70% 2,2 s before the engage's period ended, the Holy Fall 0,2 s after it). Null: no harm near them.
       */
      const owedAt = (near: Ref): { owed: number; done: number } | null => {
        const harmAt = firstHarm(role, p.name, near, blameReach)
        if (harmAt == null) return null
        const pushStart = pushes.filter((t) => t > anchor && t <= harmAt).at(-1) ?? anchor + from
        const reached = firstStruck(p.name, pushStart, harmAt, near, blameReach, movesCaster(drop, gd))
        const owed = Math.max(anchor + from, pushStart, Math.min(harmAt, reached ?? harmAt))
        return { owed, done: Math.max(owed, harmAt) }
      }
      /** Struck by one of their skills inside the window: they were in the engage (placed, in reach). */
      const struckInWindow = between(world.hits, anchor + from, anchor + to + EDGE_SLACK_MS).some(
        (h) => h.change < 0 && enemyOn(h) && h.targetEntity?.kind === 'player' && h.targetEntity.player.name === p.name,
      )
      /**
       * A use after the window (late-use.ts judgeLateUse reads the facts gathered here): on time for a later push of the dive
       * or, a cleanse, for a newer CC near them; otherwise late only when everything says they had it, could and should
       * have used it sooner (albion-expert, 2026-12-21). `cut`: the cut cast's text.
       */
      const judgeLate = (t: number, c: Cast | null, spell: string | null, cut: string | null): DefenseResult => {
        const offsetMs = t - anchor
        const onTime = (at: number) =>
          inTiming(t, at, timing) ||
          (c != null && (inTiming(pressedAt(world, c), at, timing) || inTiming(effectOf(world, p.name, c), at, timing)))
        // the CC it cleansed: the last one on an ally near them when it landed (they move: 2026-12-21, ~40 m), up to
        // the engage's own CC (cleanseUntil): a root seconds after its end opens the next one (2026-12-24 audit A-24-9:
        // "limpou o CC de 12.46s depois do engage", the next engage's root)
        // ...and a CC after that one (past cleanseUntil, up to `until`, as far as a late use is looked for): the next CC's,
        // no credit nor blame here (2026-12-28 audit A-28-6: credit shorter than the late call read the best cleanse
        // "atrasado 9,95 s")
        const newer = role.answersCc
          ? between(world.casts, anchor + 1, Math.min(t, until))
              .filter(
                (h) =>
                  h.kind === 'hit' &&
                  h.spellInfo != null &&
                  enemyOn(h) &&
                  gd.spellEffects(h.spellInfo.name).cc.length > 0 &&
                  nearAt(p.name, (h.targetEntity as { player: Player }).player.name, h.t, blameReach, meRef),
              )
              .at(-1)
          : undefined
        // the engage's own CC owed this cleanse (cleanseHold: held the group long enough, nobody else took it off): a use
        // on a later CC leaves that miss standing, judged as any late use (albion-expert review of A-28-6: a 2 s stun on 4
        // nobody cleansed, then an unrelated silence cleansed 8 s later, read neutral)
        const ownCcOwed = () =>
          cleanseHold(cleansableCc(anchor + from, Math.min(anchor + to + EDGE_SLACK_MS, cleanseUntil)), p.name, (name, at) =>
            nearAt(p.name, name, at, blameReach, meRef),
          ).owed
        const k = role.answersCc ? -1 : pushes.findIndex((at) => onTime(at))
        const pushAt = k >= 0 ? (pushes[k] as number) : null
        // readiness at the window's end; when it came back inside the window, lateness counts from then
        const ready = whyAbsent(p, role, anchor + to, coverage, world, gd, { graceMs: MOUNT_GRACE_MS, until: anchor + to }, anchor + to)
        const opening = cooldownAt(p, role, anchor + from, world, gd, coverage)
        const backMs =
          opening.state === 'ready' ? null : opening.state === 'cooldown' && opening.readyInMs != null ? from + opening.readyInMs : to
        const away = distanceTo(where, me)
        const placed = away != null || struckInWindow
        const nearMe = meRef
        // their CC on 2+ of ours near them that it was on time for (a Black Hole on 8 of ours a beat before): the defense's
        // answer, not our drop's
        const ccNear = between(world.casts, t - (to - Math.min(0, from)) - EDGE_SLACK_MS, t).filter(
          (h) =>
            h.kind === 'hit' &&
            h.spellInfo != null &&
            enemyOn(h) &&
            gd.spellEffects(h.spellInfo.name).cc.length > 0 &&
            (nearMe == null || nearAt(p.name, (h.targetEntity as { player: Player }).player.name, h.t, blameReach, nearMe)) &&
            onTime(h.t),
        )
        const answered = new Set(ccNear.map((h) => (h.targetEntity as { player: Player }).player.name)).size >= 2 ? ccNear[0] : undefined
        // a group defensive: when the harm near them (where they were seen, else where their skill struck them) made it owed
        const groupRef = !personal && !role.answersCc ? nearRefOf(p.name, meRef, blameReach) : null
        const owedNear = groupRef != null ? (owedAt(groupRef)?.done ?? null) : null
        const harmNearAt = (at: number) =>
          nearMe != null
            ? harmBefore(at, role, p.name, nearMe, blameReach, personal)
            : struckInWindow
              ? harmBefore(at, role, p.name, null, Number.POSITIVE_INFINITY, personal, true)
              : false
        // pressed in the next enemy engage's period after that one's own harm near them: its answer, judged there, no
        // credit nor blame here (albion-expert review of A-28-5: a dense brawl's next period opens a second after this harm)
        const nextRef = groupRef ?? meRef
        if (
          nextEnemyStart != null &&
          t > nextEnemyStart &&
          nextRef != null &&
          harmBefore(t, role, p.name, nextRef, blameReach, personal, false, nextEnemyStart)
        )
          return {
            player: fighter,
            role,
            castT: null,
            offsetMs: null,
            spell: null,
            cooldown: null,
            status: 'usedLater',
            issues: [`usou ${spell ? gd.spellLabel(spell) : 'a skill'} ${fmtMs(t - landedAt)} depois, no engage seguinte (julgado lá)`],
          }
        // the engage's own CC owed it while another defensive of theirs answered it (ownCover): no lateness from it
        const cover =
          role.answersCc && ownCcOwed()
            ? ownCover(p, drop, cleansableCc(anchor + from, Math.min(anchor + to + EDGE_SLACK_MS, cleanseUntil)), (name, at) =>
                nearAt(p.name, name, at, blameReach, meRef),
              )
            : null
        const coverRow = (status: DefenseStatus, issue: string, shown = offsetMs): DefenseResult => ({
          player: fighter,
          role,
          castT: t,
          spell,
          cooldown: null,
          status,
          offsetMs: shown,
          issues: [issue],
        })
        const owedLater = owedNear != null && owedNear > anchor + Math.max(0, from)
        const freeFrom = owedLater ? (owedNear as number) : anchor + Math.max(0, from)
        const freeTo = owedLater ? Math.max(freeFrom + 1, Math.min(t, freeFrom + OWED_WINDOW_MS)) : anchor + to
        const verdict = judgeLateUse(
          {
            offsetMs,
            windowMs: timing,
            cleansedNewerMs: newer && onTime(newer.t) && newer.t <= cleanseUntil ? newer.t - anchor : null,
            cleansedNextMs: newer && onTime(newer.t) && newer.t > cleanseUntil && !ownCcOwed() ? newer.t - anchor : null,
            owedMs: owedNear != null ? owedNear - anchor : null,
            push:
              pushAt != null
                ? {
                    n: k + 2,
                    harmAnywhere: harmBefore(pushAt, role, p.name, null, Number.POSITIVE_INFINITY, personal, true),
                    harmNear: nearMe != null ? harmBefore(pushAt, role, p.name, nearMe, blameReach, personal) : null,
                  }
                : null,
            ready: { status: ready.status, issue: ready.issue },
            backMs,
            danger: dangerFor(p.name, personal, anchor + from, anchor + to + PERSONAL_AFTER_MS),
            // a personal defensive protects its wearer: where they stood says nothing (they were struck)
            placed: personal != null || placed,
            inReach: personal != null || (away == null ? struckInWindow : away <= blameReach),
            // free to act from when it was owed (the engage; the part of the window before it is leeway for an early
            // press, never a duty) to the window's end, min(FREE_MIN_MS, that stretch): held there is no lateness
            // (albion-expert, 2026-12-26; was half the whole window, chained CCs' gaps counted free)
            // (their own channel of another defensive too, control.ts unableOn `channels`: a cleanse's is ownCover's)
            // ...from when the harm near them made it owed, when that came later: the stretch its lateness is timed from
            // (2026-12-29 audit A-29-2), up to OWED_WINDOW_MS of it
            free: couldActIn(
              unableOn(world, p, freeFrom, freeTo, gd, false, role.answersCc ? undefined : otherChannel(p, drop, gd)),
              freeFrom,
              freeTo,
            ),
            inOurDrop: ourDrops.some((d) => d.start > start && t >= d.start - 1000 && t <= d.end),
            answeredHarmMs: answered ? answered.t - anchor : null,
            // a personal one past its limit is late only with their enemy still on them (ruling 2026-12-22): hit or held
            // between the limit and the press; else the pressure was over, no fault
            harmNear: personal && free != null ? enemyStillOn(p.name, anchor + PERSONAL_LIMIT_MS, t) : harmNearAt(t),
            fellNear: nearMe != null && fellNear(start, t, p.name, nearMe, blameReach),
            synced: !role.answersCc && callAt(p.name, role, t, nearMe, blameReach),
            cleanse: !!role.answersCc,
            unknownWhere: unknownDistance('engage', where),
          },
          (x) => reactionIssue(x, role),
        )
        // only a late one: their own other defensive never takes a credit (an answer to a newer CC, the skill back…)
        if (verdict.status === 'late') {
          if (cover?.kind === 'covered') return coverRow('usedLater', cover.issue)
          if (cover?.kind === 'maybe') return coverRow('maybeCooldown', cover.issue)
          // owed again after their channel ended: timed from its end, the role's window's length (as from the engage)
          if (cover?.kind === 'from' && t - cover.t <= to - Math.max(0, from) + EDGE_SLACK_MS)
            return coverRow('ok', `usou ${fmtMs(t - cover.t)} depois do fim do ${cover.label}`, t - cover.t)
        }
        // what held them meanwhile, as a "não usou" says it (heldBy, from the engage to the use): a late use under a silence
        // reads with it, never as if they slept through (2026-12-29 audit A-29-2). Held through it, the free gate excused it
        const heldLate =
          verdict.status === 'late'
            ? heldBy(
                p,
                drop,
                anchor + Math.max(0, from),
                t,
                'engage',
                world,
                gd,
                anchor + from,
                anchor + Math.max(0, from),
                !role.answersCc,
              )
            : null
        // what else is said with it: a cut cast's text; their channel started with the group already held, or ended with it
        // still held (ownCover)
        const extra = [
          heldLate?.kind === 'partial' ? heldLate.issue : null,
          cut,
          verdict.status === 'late' && cover?.kind === 'charged' ? cover.issue : null,
          verdict.status === 'late' && cover?.kind === 'from'
            ? `${cover.label} até ${fmtMs(cover.t - anchor)} depois do 1º CC deles`
            : null,
        ].filter((x): x is string => x != null)
        const row: DefenseResult = {
          player: fighter,
          role,
          castT: t,
          spell,
          cooldown: ready.status === 'notUsed' ? null : ready.cooldown,
          status: verdict.status,
          offsetMs: verdict.offsetMs,
          issues: extra.length
            ? verdict.issues.map((x, i) => (i === verdict.issues.length - 1 ? [x, ...extra].join(' · ') : x))
            : verdict.issues,
        }
        if (verdict.gate === 'owed') ANSWERED_HARM.add(row)
        return row
      }
      // ...or its press (pressedAt): a cast time ending past the window was a reaction on time
      const inWindow =
        candidates.find((c) => within(c.t) || within(pressedAt(world, c))) ??
        candidates.find((c) => within(effectOf(world, p.name, c))) ??
        candidates.find(onTimeAtStart) ??
        atStart
      const cast = inWindow ?? candidates[0]
      // a freeze out of this engage's window that our drop shows (whatever came of it): judged in the drop, never a
      // second time here as a late or early reaction. Only that: one the drop does not show is this engage's (2026-12-10:
      // any E of anyone at the thaw made a freeze "of our drop" here, while the drop showed it only for our group's)
      if (!inWindow && cast && inOurDrop.has(`${p.name}|${cast.t}`)) continue
      if (!cast) {
        // started and not finished (cutKind): cut by their CC (a silence, a pull) on the engage, they reacted, never "não
        // usou" nor late for a use after it (2026-12-15 audit: a Guard Rune started 0,8 s in and silenced read "não
        // reagiu"; another one read "atrasado 15,5 s" from the next use); cut later in it, a late reaction; cancelled
        // with no CC seen, not used (below)
        const broken = cutCast(p, drop, anchor + from, Math.max(until, anchor + to + CUT_SLACK_MS), world, gd)
        const kind = broken ? cutKind(broken, anchor + to + CUT_SLACK_MS) : null
        const lateCut = kind === 'late' ? broken : null
        if (broken && kind === 'interrupted') {
          results.push({
            player: fighter,
            role,
            status: 'interrupted',
            castT: broken.t,
            offsetMs: broken.t - anchor,
            spell: broken.spell,
            issues: [cutIssue(broken, gd)],
            cooldown: null,
          })
          continue
        }
        // cancelled with no CC seen (cutKind): the skill was ready and they were there, it is not used, said so
        const cancelled = kind === 'cancelled' ? broken : null
        const absent = cancelled
          ? { status: 'notUsed' as const, cooldown: null, issue: cutIssue(cancelled, gd) }
          : whyAbsent(p, role, anchor, coverage, world, gd, { graceMs: MOUNT_GRACE_MS, until: anchor + to }, anchor + Math.min(0, from))
        // its use later in the engage: with the skill ready when it opened, someone in danger, late (on cooldown then: the
        // cooldown says it; a weak engage: holding it was right)
        const late =
          lateCut && (!lateUse || lateCut.t < lateUse.t)
            ? { t: lateCut.t, spell: lateCut.spell, cut: cutIssue(lateCut, gd) }
            : lateUse
              ? { t: lateUse.t, spell: lateUse.spellInfo?.name ?? null, cut: null }
              : null
        // down, mounted or out of every recorder's view: said first, never a distance nobody measured (2026-12-22 audit
        // A-22-10: riders the whole window read "posição não vista" and "a 21 m"); surely on cooldown and not used later in
        // the engage too: the cooldown is the reason, never "posição não vista" nor "longe" (2026-12-23 audit A-23-17)
        if (DATA_EXCUSES.has(absent.status) || (absent.status === 'cooldown' && !late)) {
          results.push({
            player: fighter,
            role,
            status: absent.status,
            castT: null,
            offsetMs: null,
            spell: null,
            issues: [absent.issue],
            cooldown: absent.cooldown,
          })
          continue
        }
        // too far from where the engage landed (a cleanse: from the allies their CC held, where they were held), no one
        // could ask them to react (2026-12-22 audit A-22-4: a cleanse asked of a defender 18-32 m from the held allies)
        // a cleanse: from the held allies, each where both stood as their CC landed (never the window's position)
        const away = role.answersCc ? ccAway(p.name, meRef) : distanceTo(where, me)
        const { meters: reach, known: reachKnown } = defenseReach(role, drop.prefixes, gd)
        if (away != null && away > reach) {
          results.push({
            player: fighter,
            role,
            status: 'far',
            castT: null,
            offsetMs: null,
            spell: null,
            issues: [
              `estava a ${Math.ceil(away)} m do engage (${reachKnown ? `alcance ~${reach} m` : `alcance desconhecido, ~${reach} m`}): não tinha como ajudar${arrivedLate(p, drop, anchor + to, until, world, gd, anchor)}`,
            ],
            cooldown: null,
          })
          continue
        }
        // seen acting, but no event placed them (the game hides others' positions): the attack's "unplaced". Struck only
        // later in the engage (their next push) places them then, never in this window; a cleanse is asked near the held
        // allies, which a hit on them never tells (2026-12-22 audit A-22-4: a Prism hit only on the 2nd push, silenced and
        // dead 1,2 s later, read "não reagiu")
        if (!personal && away == null && (role.answersCc || !struckInWindow)) {
          results.push({
            player: fighter,
            role,
            status: 'unplaced',
            castT: null,
            offsetMs: null,
            spell: null,
            issues: [
              role.answersCc
                ? 'posição não vista: não dá para saber se estava perto dos aliados presos'
                : // "no hit of theirs on them" only when the engage never hit them (2026-12-23 audit A-23-3: four hits
                  // came after the window)
                  between(world.hits, start - ENGAGE_BEFORE_MS, until).some(
                      (h) => h.change < 0 && enemyOn(h) && (h.targetEntity as { player: Player }).player.name === p.name,
                    )
                  ? 'posição não vista e nenhum acerto deles nele na janela: não dá para saber se estava perto'
                  : 'posição não vista e nenhum acerto deles nele: não dá para saber se estava perto',
            ],
            cooldown: null,
          })
          continue
        }
        // the enemy's CC on them in the window (heldBy, as the drop): a press the game refused, they reacted; held
        // through it, they could not; held for part of it, said with the verdict. A weak engage stays calm
        // (a death or knockdown: the time they had counts from the engage's landing, never from the early credit before it)
        const held =
          absent.status === 'notUsed' && !cancelled && dangerFor(p.name, personal, anchor + from, anchor + to + PERSONAL_AFTER_MS)
            ? heldBy(
                p,
                drop,
                anchor + from,
                anchor + to,
                'engage',
                world,
                gd,
                anchor + from,
                Math.max(anchor, anchor + from),
                !role.answersCc,
              )
            : null
        if (held && held.kind !== 'partial') {
          results.push({
            player: fighter,
            role,
            status: HELD_STATUS[held.kind],
            castT: held.kind === 'refused' ? held.t : null,
            offsetMs: held.kind === 'refused' ? held.t - anchor : null,
            spell: null,
            issues: [held.issue],
            cooldown: absent.cooldown,
          })
          continue
        }
        // used later in the engage with the skill ready when it opened, someone in danger: late (`late` above)
        if (late && !cancelled) {
          results.push(judgeLate(late.t, lateUse && late.t === lateUse.t ? lateUse : null, late.spell, late.cut))
          continue
        }
        const { cooldown, issue } = absent
        // the same evidence as a late use: no harm near them (placed) in the engage, holding it was right
        // the same reason that timed it (dueFirst): one reading of what made it due
        const due = dueFirst
        // a group defensive (Marcos, 2026-12-21): due only with real harm near them, one of ours down or 3+ under DANGER_HP
        // in reach; an ally low alone is that ally's position. Their position: seen, else where the skill of theirs that
        // struck them was aimed; neither, the harm near them cannot be told (no data is never a fault)
        const group = !personal && !role.answersCc
        const near = nearRefOf(p.name, meRef, blameReach)
        if (group && absent.status === 'notUsed' && near == null) {
          results.push({
            player: fighter,
            role,
            status: 'unplaced',
            castT: null,
            offsetMs: null,
            spell: null,
            issues: ['posição não vista: não dá para saber se o engage fez estrago perto dele'],
            cooldown: null,
          })
          continue
        }
        const harmNear = group && near != null && harmBefore(until, role, p.name, near, blameReach, null)
        // held from when it was owed (the harm near them began): the free time before it, healing, asks nothing
        // (albion-expert, 2026-12-24 audit A-24-8: rooted, then silenced, as the dive reached them, read "não usou")
        if (harmNear && absent.status === 'notUsed' && !cancelled) {
          const owedBy = owedAt(near)
          const owed = owedBy?.owed ?? null
          const heldOwed =
            owed == null
              ? null
              : heldBy(p, drop, owed, Math.max(anchor + to, owed + OWED_WINDOW_MS), 'engage', world, gd, anchor + from, owed, true)
          // used past the engage's period within OWED_WINDOW_MS of when the harm was done: that answer, judged as any later
          // use (late-use.ts: on time for that harm), never "não usou" (2026-12-28 audit A-28-5: a Holy Fall 0,14 s past
          // `until`, 2,6 s after the harm near them). Into the next enemy engage's period too (a dense brawl: it starts a
          // second after this harm): when that engage's own harm is what it answered (on time there too), one cast one
          // verdict (evaluate.ts oneCastOneDefense) credits it there and says here it went to the next one
          const answer =
            owedBy != null && !late
              ? usesOf(p.name).find(
                  (c) =>
                    c.spellInfo != null &&
                    isDropSpell(c.spellInfo, drop) &&
                    c.t > until &&
                    c.t <= owedBy.done + OWED_WINDOW_MS + EDGE_SLACK_MS,
                )
              : undefined
          if (answer) {
            results.push(judgeLate(answer.t, answer, answer.spellInfo?.name ?? null, null))
            continue
          }
          // owed with under FREE_MIN_MS of the engage left: no time to use it in this one, nothing asked
          if (owed != null && until - owed < FREE_MIN_MS) {
            results.push({
              player: fighter,
              role,
              status: 'calm',
              castT: null,
              offsetMs: null,
              spell: null,
              issues: [`o estrago perto dele veio no fim do engage (+${fmtMs(owed - anchor)}): sem tempo para usar nele`],
              cooldown: absent.cooldown,
            })
            continue
          }
          if (heldOwed && heldOwed.kind !== 'partial') {
            results.push({
              player: fighter,
              role,
              status: HELD_STATUS[heldOwed.kind],
              castT: heldOwed.kind === 'refused' ? heldOwed.t : null,
              offsetMs: heldOwed.kind === 'refused' ? heldOwed.t - anchor : null,
              spell: null,
              issues: [heldOwed.issue],
              cooldown: absent.cooldown,
            })
            continue
          }
        }
        // a cleanse is owed for their CC that took the group in its reach in the window (cleanseOwed: one it removes; each
        // where they stood then), never for health: else holding it was right
        const heldNear = (name: string, t: number) => nearAt(p.name, name, t, blameReach, meRef)
        const cleansable = role.answersCc ? cleansableCc(anchor + from, Math.min(anchor + to + EDGE_SLACK_MS, cleanseUntil)) : []
        const hold = role.answersCc ? cleanseHold(cleansable, p.name, heldNear) : null
        const ccNearMe = hold?.owed === true
        // owed, but held themselves while the allies were (the same Orb, the last one freed; stunned then polymorphed):
        // no time to cleanse them, whatever the health (2026-12-24 audit A-24-2/3: their CC was only read in danger)
        const heldTogether =
          absent.status === 'notUsed' && ccNearMe && !cancelled
            ? heldWithAllies(
                p,
                cleansable
                  .filter((c) => {
                    const name = (c.targetEntity as { player: Player }).player.name
                    return name !== p.name && heldNear(name, c.t)
                  })
                  .map((c) => [c.t, heldUntil(c)] as const),
                anchor + from,
                anchor + to + EDGE_SLACK_MS,
                world,
                gd,
              )
            : null
        if (heldTogether) {
          results.push({
            player: fighter,
            role,
            status: HELD_STATUS.held,
            castT: null,
            offsetMs: null,
            spell: null,
            issues: [heldTogether.issue],
            cooldown: absent.cooldown,
          })
          continue
        }
        // owed while another defensive of theirs answered it (ownCover: their channel over it, a group defensive on the
        // held): no fault; started their channel with the group already held: still theirs, said with the verdict
        const cover = absent.status === 'notUsed' && ccNearMe && !cancelled ? ownCover(p, drop, cleansable, heldNear) : null
        if (cover?.kind === 'covered' || cover?.kind === 'maybe') {
          results.push({
            player: fighter,
            role,
            status: cover.kind === 'covered' ? 'calm' : 'maybeCooldown',
            castT: null,
            offsetMs: null,
            spell: null,
            issues: [cover.issue],
            cooldown: absent.cooldown,
          })
          continue
        }
        const coverNote = cover?.kind === 'charged' ? ` · ${cover.issue}` : ''
        const status: DefenseStatus =
          absent.status === 'notUsed' && (personal ? due == null : group ? !harmNear : !ccNearMe) ? 'calm' : absent.status
        if (status === 'calm') {
          results.push({
            player: fighter,
            role,
            status,
            castT: null,
            offsetMs: null,
            spell: null,
            issues: [
              personal
                ? inFamily(personal, 'CASTBUBBLE') && shortStunOn(p.name, landedAt + from, landedAt + to + PERSONAL_AFTER_MS)
                  ? SELF_SHORT
                  : 'engage fraco para ele: não caiu, não levou CC nem um burst que pedia a skill; segurar para o próximo estava certo'
                : role.answersCc
                  ? hold?.short
                    ? CLEANSE_SHORT
                    : hold?.onlyHeld
                      ? cleanseOnlyHeld(hold.onlyHeld)
                      : cleansable.some((c) => heldNear((c.targetEntity as { player: Player }).player.name, c.t))
                        ? // one held (an ally, or the cleanser a moment): that player's, no call for the cleanse (Marcos, 2026-12-23)
                          'o CC deles não pegou o grupo (2+ presos ao alcance dele): segurar para o próximo estava certo'
                        : 'nenhum CC deles que a limpeza tira em aliado ao alcance dele: segurar para o próximo estava certo'
                  : danger
                    ? // someone got low, but alone and away from him: that is the victim's position, not a call for a
                      // group defensive (Marcos, 2026-12-21)
                      `engage fraco perto dele: ninguém caiu nem 3+ ficaram abaixo de ${Math.round(DANGER_HP * 100)}% ao alcance dele; segurar para o próximo estava certo`
                    : `engage fraco: ninguém caiu nem ficou abaixo de ${Math.round(DANGER_HP * 100)}% de vida; segurar para o próximo estava certo`,
            ],
            cooldown,
          })
          continue
        }
        // the moment it was owed: the push of their dive that did the harm (or held the allies), when a later one did,
        // never "the engage" seconds before it (2026-12-22 review: a Hallowfall owed on a bomb 10 s into the engage)
        const owedIn = (): string | null => {
          // a cleanse is timed from their first CC: only the pushes after it (2026-12-23 audit A-23-10: "na 2ª investida
          // deles (+-1.36s)", a push before the CC the cleanse would remove), each numbered in their dive
          const after = pushes.map((t, i) => ({ t, n: i + 2 })).filter((x) => !role.answersCc || x.t > anchor)
          if (status !== 'notUsed' || personal || !after.length) return null
          const harmBy = (t: number) => harmBefore(t, role, p.name, role.answersCc ? meRef : near, blameReach, null)
          if (harmBy((after[0] as { t: number }).t)) return null
          for (let i = 0; i < after.length; i++) {
            const push = after[i] as { t: number; n: number }
            if (harmBy(after[i + 1]?.t ?? until + 1)) return `na ${push.n}ª investida deles (+${fmtMs(Math.max(0, push.t - anchor))})`
          }
          return null
        }
        const pushNote = owedIn()
        // they did act in it (a defensive of another job, a heal, a shield on allies): never "não reagiu", just what they
        // did not use
        const acted = usesOf(p.name).some(
          (c) => c.t >= landedAt && c.t <= until && c.spellInfo != null && gd.spellEffects(c.spellInfo.name).helpsAllies,
        )
        const lead = pushNote ? `${pushNote}: ` : acted ? '' : NO_REACTION
        const notUsedRow: DefenseResult = {
          player: fighter,
          role,
          status,
          castT: null,
          offsetMs: null,
          spell: null,
          issues: [
            status === 'notUsed'
              ? personal
                ? `${due?.why} e não se protegeu · ${issue}${held ? ` · ${held.issue}` : ''}`
                : // placed by a skill of theirs that struck them (nearRefOf): seen, never "posição não vista" (A-24-8)
                  `${lead}${issue}${held ? ` · ${held.issue}` : ''}${coverNote}${away == null && near == null ? ` · ${unknownDistance('engage', where)}` : ''}`
              : issue,
          ],
          cooldown,
        }
        // its use after this engage (evaluate.ts heldForBigger) is judged by the same late gate as any other
        if (status === 'notUsed')
          setLateGate(notUsedRow, (t, spell) => judgeLate(t, usesOf(p.name).find((c) => c.t === t) ?? null, spell, null))
        results.push(notUsedRow)
        continue
      }
      const landed = effectOf(world, p.name, cast)
      const pressed = pressedAt(world, cast)
      const offset = (within(cast.t) ? cast.t : within(pressed) ? pressed : within(landed) ? (landed as number) : cast.t) - anchor
      // cast before the window but still on when the engage landed, covering a good part of it (a Guard
      // Rune or a Demon Armor up on the way in): it held the engage, not early
      // on time for the burst's first skill, before their dive landed (a defensive up on their opening poke): never
      // early for it; the landing only ever spares (decision 18: a later anchor, never a new blame)
      const onTimeAny = within(cast.t) || within(pressed) || within(landed)
      // a cleanse pressed in time after their CC on an ally of any kind (a knockback it cannot remove, before the stun it
      // could): it answered their engage, never "early" for the removable CC that came after it (uncertainty never blames)
      const answeredAnyCc =
        !!role.answersCc &&
        between(world.casts, cast.t - role.windowMs[1], cast.t).some(
          (c) => c.kind === 'hit' && c.spellInfo != null && enemyOn(c) && gd.spellEffects(c.spellInfo.name).cc.length > 0,
        )
      const early = !onTimeAny && offset < from - EDGE_SLACK_MS && !onTimeAtStart(cast) && !answeredAnyCc
      // still up when their dive landed (a landing after a poke): it held the engage (decision 18)
      const stillOn = early && offset + role.activeMs >= (anchor > start ? 0 : STILL_ON_MS)
      if (early && !stillOn) {
        // used before the window: early only when it was this engage's to answer (2026-12-22 audit A-22-3: 9 "reagiu N s
        // antes" for a freeze or a slam of our drop, and a Hallowfall on an engage that asked for nothing). An action of our
        // drop, or one that struck their players, was spent there: on cooldown here, said where
        const label = cast.spellInfo ? gd.spellLabel(cast.spellInfo.name) : 'a skill'
        const ago = fmtMs(anchor - cast.t)
        const near = nearRefOf(p.name, meRef, blameReach)
        const demanded = personal
          ? dueFirst != null
          : role.answersCc
            ? true
            : near != null && harmBefore(until, role, p.name, near, blameReach, null)
        const before = judgedCasts.get(`${p.name}|${cast.t}`)
        const inDrop = ourDropAction(p.name, cast)
        const spent = before != null || inDrop || struckTheirs(p.name, cast)
        if (spent || !demanded) {
          results.push({
            player: fighter,
            role,
            status: 'cooldown',
            castT: null,
            offsetMs: null,
            spell: null,
            issues: [
              before != null
                ? `usou ${label} no engage anterior (${ago} antes): estava em recarga`
                : inDrop
                  ? `usou ${label} no nosso drop ${ago} antes ${anchorName(!!role.answersCc)}: estava em recarga`
                  : `usou ${label} ${ago} antes ${anchorName(!!role.answersCc)}${spent ? '' : ', que não pedia a defensiva'}: estava em recarga`,
            ],
            cooldown: null,
          })
          continue
        }
      }
      const status: DefenseStatus = early && !stillOn ? 'early' : !onTimeAny && offset > to + EDGE_SLACK_MS ? 'late' : 'ok'
      if (status === 'late') {
        results.push(judgeLate(cast.t, cast, cast.spellInfo?.name ?? null, null))
        continue
      }
      // a personal one pressed past the quick reaction after its wearer could act, still in time: said (no limit kept silent)
      const okMs = free != null && dueFirst != null ? (free > dueFirst.t ? PERSONAL_CC_OK_MS : PERSONAL_BURST_OK_MS) : null
      const issues =
        status === 'ok'
          ? okMs != null && offset > okMs
            ? [`no limite: ${fmtMs(offset)} depois de poder agir`]
            : []
          : [reactionIssue(offset, role)]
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

  // a player with several jobs who reacted with one of them did react to the engage: the job not used says only that
  // (2026-12-10: "não reagiu ao engage inimigo" on a Judicator armor whose wearer froze the engage with the staff)
  for (const r of results)
    if (r.status === 'notUsed' && results.some((x) => x !== r && x.player === r.player && x.castT != null))
      r.issues = r.issues.map((x) => (x.startsWith(NO_REACTION) ? x.slice(NO_REACTION.length) : x))

  for (const r of results)
    if (r.castT != null && !judgedCasts.has(`${r.player.name}|${r.castT}`)) judgedCasts.set(`${r.player.name}|${r.castT}`, landedAt)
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

  const nextFrom = (nextEnemyStart ?? Number.POSITIVE_INFINITY) - ENGAGE_BEFORE_MS
  const survivalUntil = survivalEnd(burst, nextFrom)
  const lived = survival(burst, present, world, gd, comp, survivalUntil, nextFrom)
  const deaths = new Map(lived.flatMap((s) => (s.died && s.fall ? [[s.player.name, s.fall.t] as const] : [])))
  const victims = new Set(lived.filter((s) => s.hit).map((s) => s.player.name))
  return {
    enemyStart: start,
    enemyLanded: landedAt,
    enemies: burst.actions.map((x) => ({ name: x.player.name, guild: x.player.guild, spell: x.spell, t: x.castT })),
    ourPlayersHit: hitOurs.size,
    damageTaken,
    results,
    groups,
    survival: lived,
    survivalUntil,
    help: defenseHelp(burst, world, gd, until, deaths, victims),
    stoppers: engageStoppers(
      burst,
      attack,
      present.map((q) => armedAt(q, burst.start, comp, gd)),
      world,
      gd,
      coverage,
    ),
    attack,
  }
}

/** Absences the data tells (down, mounted, out of every recorder's view): said before any distance or position. */
const DATA_EXCUSES: ReadonlySet<DefenseStatus> = new Set(['dead', 'down', 'mounted', 'battleMount', 'uncovered'])

/** What a defensive job not used on an engage says first, when its player did not react with any other job either. */
const NO_REACTION = 'não reagiu ao engage inimigo · '

/** A skill's effect landing this long after its cast is that cast's (a freeze's ground, a thrown shield). */
const EFFECT_MS = 1500
/** A cast this close to a drop action's cast is that action (two recorders' clocks; as evaluate.ts). */
const SAME_CAST_MS = 100

/** When a defensive cast's effect first landed (a CastHit of its skill from its caster, on anyone); null when not seen. */
function effectOf(world: World, name: string, c: Cast): number | null {
  const spell = c.spellInfo?.name
  if (!spell) return null
  const hit = between(world.casts, c.t, c.t + EFFECT_MS).find(
    (h) =>
      h.kind === 'hit' &&
      h.spellInfo != null &&
      h.casterEntity?.kind === 'player' &&
      h.casterEntity.player.name === name &&
      inFamily(h.spellInfo.name, spell),
  )
  return hit?.t ?? null
}

/** A reaction out of the role's window, said as the offset from the engage and the window. */
/**
 * "reagiu N antes/depois", from the moment it is timed from (late-use.ts anchorName). A cleanse early: nobody of ours was
 * held by a CC of theirs then (defense.ts answeredAnyCc), said so.
 */
export const reactionIssue = (offset: number, role: DefenseRole): string =>
  `reagiu ${fmtMs(Math.abs(offset))} ${offset < 0 ? 'antes' : 'depois'} ${anchorName(!!role.answersCc)} (${
    offset < 0 && role.answersCc ? 'nenhum aliado preso; ' : ''
  }janela ${role.windowMs[0]}…${role.windowMs[1]}ms)`

/** A defense cast before its window still holds the engage when it stays on this long into it. */
const STILL_ON_MS = 1500
/** Where the defender was seen near the window, and when: used for an event only that close in time (whereAt). */
type Ref = { at: Vec2; t: number; slack?: number } | null

/** An engage's effects on us: from this long before it starts… */
const ENGAGE_BEFORE_MS = 1000
/** …to this long after it ends (unless the next enemy engage starts first). */
export const ENGAGE_AFTER_MS = 6000

/** A defensive role's reach when neither the comp nor the game data gives one. */
/** Over a skill's own reach: a few steps the player could have taken to get it there. */
const DEFENSE_STEP_METERS = 5

/**
 * How far from the engage a defense could still help: the comp's, else its skill's cast range plus its area
 * from the game data (a cowl's Purification 4 m around its user, a Guard Rune 14 m away and 5 m wide) and a
 * few steps.
 */
function defenseReach(role: DefenseRole, spells: string[], gd: GameData): { meters: number; known: boolean } {
  if (role.reachMeters != null) return { meters: role.reachMeters, known: true }
  // too far to react is never blamed: the smaller reading
  const reaches = spells.map((s) => skillReach(gd, s, 'blame'))
  const known = reaches.filter((r) => r.known)
  // how far it covers unknown: judged only within its cast range and a few steps; farther is "alcance desconhecido",
  // never "não reagiu" (albion-expert, 2026-12-20: a fixed 15 m judged some too far and others too close)
  if (!known.length) return { meters: Math.round(maxOf([0, ...reaches.map((r) => r.range)]) + DEFENSE_STEP_METERS), known: false }
  return { meters: Math.round(maxOf(known.map((r) => r.range + r.area)) + DEFENSE_STEP_METERS), known: true }
}

/** A line or cone whose cast range is past the area it draws by more than this is thrown: its target anywhere on the way. */
const THROWN_SLACK_M = 2

/**
 * Where one of their skills that struck a player places that player (2026-12-23 audit A-23-3): inside its area, so at the
 * area's middle, only when the area is no wider than `reach` (the reach a defender is judged by): a circle on the ground
 * (around its aim), one around its caster (where they stood), a line or a cone from where its caster stood when its cast
 * range is no longer than what it draws. A thrown skill (a 26 m throw drawing a 6 m line: the victim anywhere on the
 * way), one that moves its caster (a charge hits on its path), an area wider than the reach, or a line with its caster
 * unseen places no one (null).
 */
function struckAt(e: EnemyAttack['sequence'][number], gd: GameData, reach: number): Vec2 | null {
  const shape = gd.spellShape(e.spell)
  const reachOf = gd.spellReach(e.spell)
  // a charge or a leap hits on its way too (a Charge's root 13 m from its aim): anywhere on its path
  if (!shape || shapeExtent(shape) > reach || (reachOf?.dash ?? 0) > 0) return null
  if (shape.kind === 'circle') return shape.atCaster ? (e.from ? areaCenter(shape, e.aim, e.from) : null) : e.aim
  if (!e.from || !e.aim) return null
  if ((reachOf?.range ?? 0) > shapeExtent(shape) + THROWN_SLACK_M) return null
  return areaCenter(shape, e.aim, e.from)
}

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
    (c) => isPlayerCast(c) && c.t > after && c.t <= until && c.spellInfo != null && isDropSpell(c.spellInfo, drop),
  )
  return later
    ? ` · chegou e usou ${later.spellInfo ? gd.spellLabel(later.spellInfo.name) : 'a skill'} aos +${((later.t - start) / 1000).toFixed(1)}s`
    : ''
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
  // while it opened: from just before its first skill to a few seconds after it landed (landingOf)
  const from = burst.start - 1000
  const to = (burst.landedAt ?? burst.start) + STOP_WINDOW_MS
  const engagers = new Set(attack.sequence.filter((e) => e.t <= to).map((e) => e.player.name))
  // a skill's CC, its own or what it sets off's (a Mace's leap: MACELEAP_EFFECT): ccSource, as the drop reads it
  const cc = (name: string) => ccSource(gd, name) != null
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
    // an E that is a defense of the comp (the Bedrock Mace's knock-back peel) is judged by that defense on each engage,
    // never twice, nor asked to walk up to who opened it (2026-12-14: a peeler read "podia parar" 32 times)
    const base = p.equipment[0]?.base
    if (base && p.defenseRoles.some((r) => r.match.weapons.includes(base))) continue
    if (cooldownAt(p, E, burst.start, world, gd, coverage).state !== 'ready') continue
    // out of the fight (dead, riding in), on a battle mount (no E of theirs) or busy with another CC on them (a Q's
    // root, a W's silence)
    if (
      deadAt(world, p, burst.start) != null ||
      mountedThrough(world, p.name, burst.start, MOUNT_GRACE_MS, burst.start + STOP_WINDOW_MS) ||
      battleMountAt(world, p.name, burst.start) ||
      ccBy.has(p.name)
    )
      continue
    // held by their CC through the window, or a press the game refused under it: as the drop and defense verdicts (heldBy)
    const held = heldBy(p, dropSpells(p, E, gd), burst.start, to, 'engage', world, gd)
    if (held && held.kind !== 'partial') continue
    // the E saved for our answer and used in it right after (the counter-drop of a counted fight): held, not missed
    const usedIt = (world.spellsByPlayer.get(p.name) ?? []).some(
      (c) => c.t >= from && c.t <= to + HELD_FOR_COUNTER_MS && c.spellInfo && inFamily(c.spellInfo.name, spell),
    )
    if (usedIt) continue
    // the CC has to land on the enemies opening the engage: measured to where they were as it opened
    // (unseen engagers or tank: not claimed)
    const distance = distanceTo(engagerPoints, trackAt(positions(world).get(p.name), burst.start, ENGAGE_POSITION_MS, ENGAGE_POSITION_MS))
    // "podia parar" blames: the blame reach (no boots)
    const reach = dropReach(p, E, burst.start, STOP_WINDOW_MS / 1000 - 1, world, gd, coverage, 'blame').total
    if (distance != null && distance <= reach) could.push({ player: p, spell, distance, reach })
  }
  return {
    did: [...did.values()].map((d) => ({ player: d.player, spell: d.spell, t: d.t, enemies: [...d.enemies] })).sort((a, b) => a.t - b.t),
    could: could.sort((a, b) => a.distance - b.distance),
  }
}

const SURVIVAL_SLOTS: Record<number, SurvivalKind> = { 3: 'armor', 4: 'head', 5: 'shoes', 12: 'potion', 13: 'food' }

/** The end of the window an engage's reactions count in (survival; breakdown.ts reads it for "could act in it"). */
const survivalEnd = (burst: Burst, next: number) => Math.min(burst.end + ENGAGE_AFTER_MS, next)

/** `to`: survivalEnd; `next`: the next engage's start (a potion's own window stops there too). */
function survival(burst: Burst, present: Player[], world: World, gd: GameData, comp: Comp, to: number, next: number): SurvivalEntry[] {
  const from = burst.start - 2000
  // Potions are drunk when the health is already low, often well after the engage: their own window.
  const potionTo = Math.min(burst.end + comp.detection.potionWindowSeconds * 1000, next)
  const damage = new Map<string, number>()
  // the lowest share of their health their hits left them at, when seen (inDanger's reading)
  const lowest = new Map<string, number>()
  for (const h of between(world.hits, burst.start - ENGAGE_BEFORE_MS, to)) {
    if (h.change >= 0) continue
    if (h.targetEntity?.kind !== 'player' || !h.targetEntity.player.friendly) continue
    if (h.causerEntity?.kind !== 'player' || h.causerEntity.player.friendly) continue
    const name = h.targetEntity.player.name
    damage.set(name, (damage.get(name) ?? 0) - h.change)
    if (h.newHealth != null && h.max) lowest.set(name, Math.min(lowest.get(name) ?? 1, h.newHealth / h.max))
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
      // the slot in the kit worn then (armedAt), never the last one seen: boots swapped mid-fight (2026-12-23 audit
      // A-23-16: a CC_BLOCK cast with the old boots on read no reaction)
      const kit = armedAt(p, c.t, comp, gd).loadout
      const kind = SURVIVAL_SLOTS[(kit.length ? kit : p.loadout).indexOf(c.spell)] ?? consumableUse(name) ?? undefined
      // a cooldown boost (Assassin Hood, the Royal Jacket's banner) protects nobody: no reaction (A-23-9, as the death notes)
      if (!kind || onlyBoostsCooldowns(gd, name)) continue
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
      pressed: death != null || knockedDown || (lowest.get(p.name) ?? 1) < DANGER_HP,
      fall: down ? { t: down.t, type: down.type === 'death' ? 'death' : 'knockdown', by } : null,
    })
  }
  return entries.sort((a, b) => b.damageTaken - a.damageTaken)
}
