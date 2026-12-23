// Engagements (continuous fighting against other players), bursts (several players of one side
// landing their big skill within a few seconds) and the automatic attack/defense label of each.
//
//   attack  - our burst with no enemy burst on us just before
//   defense - an enemy burst that hit our players
//   counter - our burst within `counterWindowSeconds` after a defense ("absorb and counter")
//   trade   - our burst and an enemy burst starting within `tradeWindowMs` of each other
//
// The caller's drop call (calls.ts) is strong evidence: one of our bursts with a call nearby needs
// only 2 players instead of `burstMinPlayers`; likewise an enemy burst with a defense mark nearby.

import type { GameData, Spell } from '@ang/game-data'
import { type Call, callNear } from './calls'
import { type Comp, type Role, SLOTS } from './comp'
import { distance, geometricMedian } from './evaluate/geometry'
import { CAST_EVENT_LAG_MS, firstAt, formOwner, inFamily, loadoutOwner, maxOf, minOf, namedAfter, ofSkill } from './util'
import { weaponRole } from './weapon-roles'
import {
  acrossSides,
  armedAt,
  bomberTransform,
  type Cast,
  CHILD_CAST_MS,
  dropSpells,
  type Hit,
  isDropSpell,
  isOwnDropCast,
  type Mark,
  markPlayers,
  ownedByOther,
  type Player,
  parentCasts,
  type World,
} from './world'

export type Side = 'ours' | 'theirs'
export type PhaseKind = 'attack' | 'defense' | 'counter' | 'trade'

/** One player's big-skill use inside a burst. */
export interface MajorAction {
  player: Player
  side: Side
  /** When the skill was cast (CastSpell), or the first effect when the cast was not seen. */
  castT: number
  /** First effect on an opponent (damage or CastHit). Null = missed / no visible effect. */
  effectT: number | null
  spell: string
  cast: Cast | null
  /** Opponent entities hit (object ids). */
  targets: Set<number>
  /** A skill that typically opens a fight (comp.detection.engageSpells): weighs more in a burst. */
  engage: boolean
  /**
   * A shapeshifter's form skill (the eagle's Judgment, the imp's Hellfire Barrage) outside the role that opens the
   * drop: it joins a drop it lands in, it neither opens nor stretches one. Their bombers dive on their own time
   * too; as drop openers their free dives made the drops start on them (2026-12-14: the Perma read "atrasado").
   */
  follows?: boolean
  /**
   * Its first effect on them came past the comp's effect window, from what the skill leaves landing (an enemy walking
   * into a Spirit Hunter's trail: landingWindowMs): it hit, but the player's timing is their press, not that hit.
   */
  lingering?: boolean
}

export interface Burst {
  side: Side
  start: number
  end: number
  actions: MajorAction[]
  /** Ours in an alliance fight: the front (a guild of ours that drops on its own) it is the drop of (fronts). */
  front?: string
  /** The fight's fronts (frontsOf): who plays on which (inFront). */
  fronts?: Fronts
  /**
   * A few of a front (under FRONT_MIN_PLAYERS) who did damage of their own in another front's drop (a solo bomb, a
   * duo's burst): shown as theirs, no one judged in it (judgeDrops: a bomb is no call the rest of the guild missed).
   */
  few?: true
  /**
   * Ours: a synced core that hurt no enemy player (an empty drop, emptyDrops): a phase of its own outside every fight
   * window, shown so the caller sees where the drop went; nobody is judged in it (Marcos, 2026-12-23).
   */
  empty?: true
  /**
   * The battle mounts' CC (a Juggernaut's tornado, a Behemoth's sticky barrel) of its side that landed in it (joinMountCc):
   * never a burst of its own nor anyone's drop skill. Ours: the drop's opener and a CC that holds them (evaluate/attack.ts);
   * theirs: their engage opened with it (start).
   */
  mountCc?: MajorAction[]
  /**
   * Theirs: a dive of its own that came right after another one (apartDives), which a merge of stragglers once joined:
   * that one's start. A defender who answered this one is judged on it, never late on the first (evaluate.ts heldForBigger).
   */
  afterDive?: Burst
  /**
   * Theirs: when each later push of the same dive opened (its stragglers, mergeFollowUps). A defensive on time for one
   * of them answered it, not late on the first (evaluate/defense.ts).
   */
  pushes?: number[]
  /**
   * Theirs: when their engage landed on us (landingOf): the first effect of their engage skills, else the first moment
   * 3+ of them hit together, else `start`. A poke opens the burst seconds before the dive; a defensive is timed from the
   * landing, never from the poke (decision 18, 2026-12-21). `start` stays the burst's (phase links, afterDive, until).
   */
  landedAt?: number
}

export interface Phase {
  kind: PhaseKind
  start: number
  end: number
  /** The burst that defines the phase (ours for attack/counter, theirs for defense; both for trade). */
  ours: Burst | null
  theirs: Burst | null
  /** The caller's call matched to our burst, if any. */
  call: Call | null
  /**
   * 1 = a fresh drop; 2, 3… = our next wave shortly after the previous one (re-drop after
   * Assassin Hood / Royal Jacket resets). Null for enemy-only phases.
   */
  wave: number | null
}

export interface Engagement {
  index: number
  start: number
  end: number
  /** Opponent guilds involved. */
  opponents: string[]
  phases: Phase[]
}

/**
 * `group`: the players our calls are for (evaluate.ts dropGroup), when our side is several guilds: in an alliance fight
 * they are a front of their own (frontsOf), so their drop is cut, cored and timed on their own skills.
 */
export function findEngagements(
  world: World,
  gd: GameData,
  comp: Comp,
  calls: Call[] = [],
  group: Set<string> | null = null,
): Engagement[] {
  const d = comp.detection
  // Our players going down count as fighting too: the recorder may see the deaths of allies far
  // away (Died is broadcast) without seeing any of the damage that killed them.
  const falls = allyFalls(world)
  const kills = enemyFalls(world)
  const points = [
    ...world.hits
      .filter((h) => isPlayerVsPlayer(h) && h.change < 0)
      .map((h) => ({ t: h.t, hit: h as Hit | null, fall: null as Mark | null })),
    ...falls.map((m) => ({ t: m.t, hit: null, fall: m })),
    // our kills too: an enemy dying is fighting even when the hits that killed them were not seen
    ...kills.map((m) => ({ t: m.t, hit: null, fall: null })),
  ].sort((a, b) => a.t - b.t)
  const windows: { start: number; end: number; hits: Hit[]; falls: Mark[] }[] = []
  for (const p of points) {
    let last = windows.at(-1)
    if (last && p.t - last.end <= d.engagementGapSeconds * 1000) last.end = p.t
    else {
      last = { start: p.t, end: p.t, hits: [], falls: [] }
      windows.push(last)
    }
    if (p.hit) last.hits.push(p.hit)
    if (p.fall) last.falls.push(p.fall)
  }

  const mountCc: MajorAction[] = []
  const actions = majorActions(world, gd, comp, mountCc)
  const evidence: BurstEvidence = { calls, falls, damage: allyDamage(world), kills, enemyDamage: enemyDamage(world) }
  // an alliance's guilds dropping on their own calls: each one's drop is its own (frontsOf)
  const fronts = frontsOf(
    actions.filter((a) => a.side === 'ours'),
    comp.detection.burstWindowSeconds * 1000,
    group,
  )
  const engagements = windows.map((w, index) => {
    const inside = actions.filter((a) => a.castT >= w.start - 5000 && a.castT <= w.end + 1000)
    let ours = frontBursts(
      inside.filter((a) => a.side === 'ours'),
      fronts,
      comp,
      evidence,
      kills,
    )
    const theirs = bursts(
      inside.filter((a) => a.side === 'theirs'),
      comp,
      evidence,
    )
    ours = splitAtCores(ours, theirs, comp, evidence)
    joinMountCc(ours, mountCc, comp)
    joinMountCc(theirs, mountCc, comp)
    const opponents = new Set<string>()
    // the guilds that fought us: an enemy guild that only fought another enemy (a third party) is not ours to name
    for (const h of w.hits) {
      if (!isPlayerVsPlayer(h)) continue
      for (const e of [h.causerEntity, h.targetEntity]) {
        if (e?.kind === 'player' && !e.player.friendly) opponents.add(e.player.guild || '(sem guilda)')
      }
    }
    for (const m of w.falls) {
      const { victim, by } = markPlayers(world, m)
      if (by && !by.friendly && victim?.friendly) opponents.add(by.guild || '(sem guilda)')
    }
    return { index: index + 1, start: w.start, end: w.end, opponents: [...opponents], phases: classify(ours, theirs, comp) }
  })
  // a drop spent where no enemy was: a phase of its own, in the fight it was part of (the nearest engagement)
  const inFight = (t: number) => windows.some((w) => t >= w.start - 5000 && t <= w.end + 1000)
  for (const b of emptyDrops(
    actions.filter((a) => a.side === 'ours' && !inFight(a.castT)),
    fronts,
    group,
  )) {
    const gapTo = (e: Engagement) => (b.start < e.start ? e.start - b.start : Math.max(0, b.start - e.end))
    const near = engagements.reduce<Engagement | null>((x, e) => (!x || gapTo(e) < gapTo(x) ? e : x), null)
    if (!near || gapTo(near) > d.fightSplitSeconds * 1000) continue
    near.phases.push({ ...phase('attack', b, null), wave: 1 })
    near.phases.sort((x, y) => x.start - y.start)
  }
  return engagements
}

/** An empty drop's core: this many of the judged front's drop skills… */
const EMPTY_CORE_PLAYERS = 4
/** …cast within this long (2026-12-23 audit: 4 E in 1,04 s)… */
const EMPTY_CORE_MS = 1200
/** …aimed within this many meters of their middle. */
const EMPTY_CORE_METERS = 15

/**
 * Our drops spent on nothing (Marcos, 2026-12-23): EMPTY_CORE_PLAYERS of the judged players' drop skills (our call's
 * group, `group`; one front's, in an alliance fight) cast within EMPTY_CORE_MS and aimed at one spot (EMPTY_CORE_METERS),
 * among `ours` (the uses outside every fight window: no damage between the sides around them). Each is a burst of its
 * own, `empty`, nobody judged in it (2026-12-23 audit: Prism, Black Hole, Spirit Hunter and a spear in 1 s at one spot,
 * on a mob and a third party, 76 s between two phases: no phase, the caller never saw it).
 */
export function emptyDrops(ours: readonly MajorAction[], fronts: Fronts | null, group: Set<string> | null): Burst[] {
  const judged = ours
    .filter((a) => !a.follows && a.player.attackRole && a.cast?.target && (!group || group.has(a.player.name)))
    .sort((x, y) => x.castT - y.castT)
  const out: Burst[] = []
  let next = 0
  for (let i = 0; i < judged.length; i++) {
    const first = judged[i] as MajorAction
    if (first.castT < next) continue
    const front = fronts ? frontOf(fronts, first.player) : null
    // the first use of each player in the window, of the first one's front
    const seen = new Set<string>()
    const inside: MajorAction[] = []
    for (let j = i; j < judged.length && (judged[j] as MajorAction).castT <= first.castT + EMPTY_CORE_MS; j++) {
      const a = judged[j] as MajorAction
      if (seen.has(a.player.name) || (fronts && frontOf(fronts, a.player) !== front)) continue
      seen.add(a.player.name)
      inside.push(a)
    }
    if (inside.length < EMPTY_CORE_PLAYERS) continue
    const mid = geometricMedian(inside.map((a) => a.cast?.target as [number, number]))
    const core = inside.filter((a) => distance(a.cast?.target as [number, number], mid) <= EMPTY_CORE_METERS)
    if (core.length < EMPTY_CORE_PLAYERS) continue
    out.push({
      side: 'ours',
      start: (core[0] as MajorAction).castT,
      end: maxOf(core.map((a) => a.castT)),
      actions: core,
      empty: true,
      ...(fronts && front ? { front, fronts } : {}),
    })
    next = first.castT + EMPTY_CORE_MS
  }
  return out
}

/** Deaths and knockdowns of our players (Died reaches the recorder even from far away). */
function allyFalls(world: World): Mark[] {
  return world.marks.filter((m) => {
    if (m.type !== 'death' && m.type !== 'knockdown') return false
    const victim = m.victim?.kind === 'player' ? m.victim.player : m.victimName ? world.players.get(m.victimName) : undefined
    return victim?.friendly === true
  })
}

/** Deaths and knockdowns of enemy players. */
function enemyFalls(world: World): Mark[] {
  return world.marks.filter((m) => {
    if (m.type !== 'death' && m.type !== 'knockdown' && m.type !== 'kill') return false
    const { victim, by } = markPlayers(world, m)
    // an enemy downed by another enemy (a third party) is not one of our falls on them (a killer nobody saw: ours to read)
    return victim != null && !victim.friendly && acrossSides(by, victim)
  })
}

/** Damage our players dealt to enemies: time and victim of each hit, in time order. */
function enemyDamage(world: World): { t: number; victim: string }[] {
  return world.hits.flatMap((h) =>
    h.change < 0 &&
    h.targetEntity?.kind === 'player' &&
    !h.targetEntity.player.friendly &&
    h.causerEntity?.kind === 'player' &&
    h.causerEntity.player.friendly
      ? [{ t: h.t, victim: h.targetEntity.player.name }]
      : [],
  )
}

/** Damage enemies dealt to our players: time and victim of each hit, in time order. */
function allyDamage(world: World): { t: number; victim: string }[] {
  return world.hits.flatMap((h) =>
    h.change < 0 &&
    h.targetEntity?.kind === 'player' &&
    h.targetEntity.player.friendly &&
    h.causerEntity?.kind === 'player' &&
    !h.causerEntity.player.friendly
      ? [{ t: h.t, victim: h.targetEntity.player.name }]
      : [],
  )
}

function isPlayerVsPlayer(h: Hit): boolean {
  return (
    h.causerEntity?.kind === 'player' &&
    h.targetEntity?.kind === 'player' &&
    h.causerEntity.player.friendly !== h.targetEntity.player.friendly
  )
}

/** After a skill's effects can last land (GameData.landingSeconds): the hits' jitter, the server's tick. */
const LANDING_SLACK_MS = 500

/**
 * How long after a cast of `spell` its effects are still that use's: the comp's effect window, longer for a skill whose
 * areas or channel keep landing (a Spirit Hunter's 4 s trail: 2026-12-23 audit, an enemy walking into it 3,06 s after
 * the cast read "não acertou nenhum inimigo"). One rule for linking a use's effects and for asking what it hit.
 */
export function landingWindowMs(spell: string, gd: GameData, comp: Comp): number {
  const seconds = gd.landingSeconds(spell)
  return Math.max(comp.detection.effectWindowMs, seconds > 0 ? seconds * 1000 + LANDING_SLACK_MS : 0)
}

/**
 * Big-skill uses of every player: the drop skill of their role, or (no role / enemies) the E and
 * chest skills of their loadout. Each use is linked to its first effect on an opponent.
 */
export function majorActions(world: World, gd: GameData, comp: Comp, mountCc: MajorAction[] = []): MajorAction[] {
  const effectWindow = comp.detection.effectWindowMs
  const windowOf = (spell: string) => landingWindowMs(spell, gd, comp)
  const engageSpells = comp.detection.engageSpells
  const isEngage = (name: string) => engageSpells.some((e) => inFamily(name, e))
  const out: MajorAction[] = []
  const effectsByCaster = new Map<string, Effect[]>()

  const addEffect = (caster: Player, effect: Effect) => {
    const list = effectsByCaster.get(caster.name) ?? []
    list.push(effect)
    effectsByCaster.set(caster.name, list)
  }
  for (const h of world.hits) {
    if (h.change >= 0 || h.causerEntity?.kind !== 'player' || !isOpponent(h.causerEntity.player, h.targetEntity)) continue
    addEffect(h.causerEntity.player, { t: h.t, spell: h.spellInfo, seq: null, target: h.target, damage: true })
  }
  for (const c of world.casts) {
    if (c.kind !== 'hit' || c.casterEntity?.kind !== 'player' || !c.spellInfo || !isOpponent(c.casterEntity.player, c.targetEntity))
      continue
    addEffect(c.casterEntity.player, { t: c.t, spell: c.spellInfo, seq: c.seq, target: c.targetObject ?? -1 })
  }
  // their skills that landed on another enemy (a third party's fight): a use of theirs whose only landing was there never
  // becomes an engage on us (Marcos, 2026-12-22: enemies fighting each other never feed our data)
  const elsewhere = new Map<string, { t: number; spell: string }[]>()
  const landedElsewhere = (caster: Player, target: Hit['targetEntity'], t: number, spell: Spell | null) => {
    if (!spell || caster.friendly || target?.kind !== 'player' || target.player === caster || target.player.friendly) return
    const list = elsewhere.get(caster.name) ?? []
    list.push({ t, spell: spell.name })
    elsewhere.set(caster.name, list)
  }
  for (const h of world.hits)
    if (h.change < 0 && h.causerEntity?.kind === 'player' && h.origin !== 'reflect')
      landedElsewhere(h.causerEntity.player, h.targetEntity, h.t, h.spellInfo)
  for (const c of world.casts)
    if (c.kind === 'hit' && c.casterEntity?.kind === 'player') landedElsewhere(c.casterEntity.player, c.targetEntity, c.t, c.spellInfo)
  // a pull or a knockback of ours on them, by caster: it lands a use that left no hit at all (a Black Hole that pulled an
  // enemy who died in the pull: 2026-12-22 audit, its caster read "não acertou nenhum inimigo"). Only then: a knockback
  // starts before the damage of the same use, and its landing must not move (ours only: their engages' landing, and
  // every defense timed from it, stay the hits')
  const pushesByCaster = new Map<string, Effect[]>()
  for (const x of world.pushes) {
    if (
      !x.spellInfo ||
      x.casterEntity?.kind !== 'player' ||
      !x.casterEntity.player.friendly ||
      !isOpponent(x.casterEntity.player, x.movedEntity)
    )
      continue
    const list = pushesByCaster.get(x.casterEntity.player.name) ?? []
    list.push({ t: x.t, spell: x.spellInfo, seq: null, target: x.objectId, push: true })
    pushesByCaster.set(x.casterEntity.player.name, list)
  }

  // Skills seen hurting an opponent at least once in the fight (under their own name or a child's).
  // A cast with no hit seen counts only if its skill is one of these: a healer's E (Hallowfall,
  // a nature staff) never hits an enemy and is not part of a drop.
  const hurting = new Set<string>()
  for (const list of effectsByCaster.values()) for (const e of list) hurting.add(e.spell.name)
  const offensive = (name: string) => hurting.has(name) || [...hurting].some((n) => inFamily(n, name))

  for (const p of world.players.values()) {
    // Bursts are built from offensive big skills: the attack role's drop skill, otherwise the E.
    const drop = dropSpells(p, p.attackRole ?? DEFAULT_MAJOR, gd)
    // a weapon swapped in the fight: each weapon's drop skill counts while it was in hand (2026-12-14 audit: an
    // Arcane ↔ Glacial player's Avalanche that pushed an enemy read "não acertou nenhum inimigo": the bursts only knew
    // the last weapon's E)
    for (const g of p.gearLog) {
      const view = armedAt(p, g.t, comp, gd)
      if (view === p) continue
      const other = dropSpells(view, view.attackRole ?? DEFAULT_MAJOR, gd)
      for (const i of other.indices) drop.indices.add(i)
      for (const x of other.prefixes) if (!drop.prefixes.includes(x)) drop.prefixes.push(x)
      for (const x of other.names) if (!drop.names.includes(x)) drop.names.push(x)
    }
    const side: Side = p.friendly ? 'ours' : 'theirs'
    // Enemies have no role: their engage skills count even when their loadout was never seen; a bomber's form skills
    // (their eagle's Judgment) too, following their engage like ours (2026-12-14: never in their engage's sequence)
    if (side === 'theirs') {
      drop.prefixes.push(...engageSpells)
      const e = (p.loadout[SLOTS.E] ?? 0) > 0 ? gd.spell(p.loadout[SLOTS.E] as number).name : null
      const form = e ? gd.formSpells(e) : []
      for (const x of form) if (!drop.prefixes.includes(x)) drop.prefixes.push(x)
    }
    // the drop skill's effects; a proc named after another of their skills (the bow's W rides every arrow) only when the
    // drop skill was the last of its carriers they fired (ofSkill): one owner rule for actions and hits (2026-12-21/22
    // audits: the W proc on the W itself or on the Q read as the E, a phantom use and a phase made of a proc)
    // (ours: what our drop skill did; their engages keep the older proc rule below, the defenses timed from them unchanged)
    const effects = (effectsByCaster.get(p.name) ?? []).filter((e) => {
      if (!isDropSpell(e.spell, drop)) return false
      if (side === 'theirs') return true
      const root = drop.prefixes.find((x) => inFamily(e.spell.name, x))
      return root == null || ofSkill(p, e.spell.name, root, world, e.t)
    })
    const follows = (spell: string) => formOwner(spell) != null && (side === 'theirs' || p.attackRole?.id !== comp.attack.anchorRole)
    const transformOnly = bomberTransform(p, drop, gd, comp.attack.anchorRole)
    const used = new Set<Effect>()

    const casts = world.spellsByPlayer.get(p.name) ?? []
    const children = parentCasts(casts)
    const actionOf = new Map<Cast, MajorAction>()
    const rootOf = (c: Cast) => drop.prefixes.find((x) => inFamily(c.spellInfo?.name ?? '', x)) ?? c.spellInfo?.name ?? ''
    for (const [i, c] of casts.entries()) {
      // the skill itself (its stages and effects): not a W or a stack its tree links to it (Burning Arrows, Heroic Charge)
      if (!c.spellInfo || !isOwnDropCast(c.spellInfo, drop, gd) || c.spellInfo.name === transformOnly) continue
      // the skill this cast belongs to: a child-named cast (COMBATSTAFF_SLASH_EFFECT) is its skill's
      const root = rootOf(c)
      // its effects land up to its landing window (a lingering area's longer), never on its next cast's: past the comp's
      // window, an effect after the skill was cast again is that cast's (ours: what our drop skill did; their engages'
      // landing, and every defense timed from it, keep the comp's window)
      const reach = side === 'ours' ? c.t + Math.max(windowOf(root), windowOf(c.spellInfo.name)) : c.t + effectWindow
      let again = Number.POSITIVE_INFINITY
      for (let j = i + 1; j < casts.length && (casts[j] as Cast).t <= reach; j++) {
        const x = casts[j] as Cast
        if (x.t > c.t && x.spellInfo != null && !children.has(x) && rootOf(x) === root) {
          again = x.t
          break
        }
      }
      const until = Math.max(c.t + effectWindow, Math.min(reach, again - CAST_EVENT_LAG_MS))
      // (from a little before its CastSpell event: a charged skill's hit comes with its end, before the event; missed,
      // it made a second use of its own, 2026-12-22 audit)
      const linked = effects.filter(
        (e) => !used.has(e) && e.t >= c.t - CAST_EVENT_LAG_MS && e.t <= until && (sameCast(e, c) || inFamily(e.spell.name, root)),
      )
      for (const e of linked) used.add(e)
      // ...and a child-named cast a little after a use of its skill is that use going on, not a new one
      const recentUse =
        root !== c.spellInfo.name
          ? out.findLast((a) => a.player === p && a.spell === root && c.t - a.castT <= CHILD_CAST_MS + effectWindow)
          : undefined
      const parent = children.get(c)
      const parentAction = parent ? actionOf.get(parent) : recentUse
      if (parent || recentUse) {
        // the follow-up's hits belong to the use that started it
        if (parentAction && linked.length) {
          const first = landedAt(linked, parentAction.follows === true) as number
          parentAction.effectT = parentAction.effectT == null ? first : Math.min(parentAction.effectT, first)
          for (const e of linked) parentAction.targets.add(e.target)
        }
        continue
      }
      const effectT = landedAt(linked, follows(root))
      const action: MajorAction = {
        player: p,
        side,
        castT: c.t,
        effectT,
        spell: root,
        cast: c,
        targets: new Set(linked.map((e) => e.target)),
        engage: isEngage(root),
        ...(follows(root) ? { follows: true } : {}),
        ...(effectT != null && effectT > c.t + effectWindow ? { lingering: true } : {}),
      }
      actionOf.set(c, action)
      out.push(action)
    }
    // a use of ours whose only landing was a pull or a knockback on them (no hit at all): it landed then
    for (const action of actionOf.values()) {
      if (action.effectT != null || !action.cast) continue
      const pulls = (pushesByCaster.get(p.name) ?? []).filter(
        (e) =>
          e.t >= action.castT - 50 &&
          e.t <= action.castT + windowOf(action.spell) &&
          inFamily(e.spell.name, action.spell) &&
          ofSkill(p, e.spell.name, action.spell, world, e.t),
      )
      if (!pulls.length) continue
      action.effectT = landedAt(pulls, action.follows === true)
      for (const e of pulls) action.targets.add(e.target)
    }
    // Effects whose cast nobody saw (caster off screen when casting): group them into one action each (ours: a proc that
    // rode another skill was left out above). Theirs: a proc on the heels of another skill they fired (their Q a moment
    // before it) rode that skill, never a use of the drop skill.
    const ridesOther = (e: Effect) =>
      side === 'theirs' &&
      ownedByOther(e.spell.name, drop) &&
      casts.some(
        (c) =>
          c.t <= e.t &&
          e.t - c.t <= PROC_RIDE_MS &&
          c.spellInfo != null &&
          !isDropSpell(c.spellInfo, drop) &&
          (drop.others ?? []).some((o) => !namedAfter(e.spell.name, o) && namedAfter(c.spellInfo?.name ?? '', o)),
      )
    // ours: an effect another of their skills owns (loadoutOwner: a bleed or a proc that skill shares with the drop's in
    // the game's tree) never makes a use of the drop skill on its own (2026-12-22 audit: an axe's bleed tick made an E)
    const loadoutNames = p.loadout.filter((i) => i > 0).map((i) => gd.spell(i).name)
    const eName = (p.loadout[SLOTS.E] ?? 0) > 0 ? gd.spell(p.loadout[SLOTS.E] as number).name : null
    const ownsIt = (e: Effect) => {
      if (side === 'theirs' || !loadoutNames.length) return true
      const owner = loadoutOwner(loadoutNames, e.spell.name, eName)
      return owner == null || drop.names.includes(owner) || drop.prefixes.some((x) => inFamily(owner, x))
    }
    const orphans = effects.filter((e) => !used.has(e) && !ridesOther(e) && ownsIt(e)).sort((a, b) => a.t - b.t)
    let group: typeof orphans = []
    const flush = () => {
      if (!group.length) return
      const first = group[0] as Effect
      // the late effects of a use already seen (its cast's hits came after the effect window): that use's
      const owner = out.find(
        (a) => a.player === p && first.t >= a.castT && first.t - a.castT <= CHILD_CAST_MS && inFamily(first.spell.name, a.spell),
      )
      if (owner) {
        owner.effectT ??= first.t
        for (const e of group) owner.targets.add(e.target)
        group = []
        return
      }
      // named by the skill, not by the effect seen (GLACIALFIELD, not GLACIALFIELD_EFFECT)
      const spell = drop.prefixes.find((x) => inFamily(first.spell.name, x)) ?? first.spell.name
      out.push({
        player: p,
        side,
        castT: first.t,
        effectT: first.t,
        spell,
        cast: null,
        targets: new Set(group.map((e) => e.target)),
        engage: isEngage(spell),
        ...(follows(spell) ? { follows: true } : {}),
      })
      group = []
    }
    for (const e of orphans) {
      if (group.length && e.t - (group[0] as Effect).t > (side === 'ours' ? windowOf((group[0] as Effect).spell.name) : effectWindow))
        flush()
      group.push(e)
    }
    flush()
    // a battle mount's CC that landed on the other side (the Juggernaut's tornado, a Behemoth's barrel): apart
    // (findEngagements joins it to the bursts), never anyone's drop skill nor a burst of its own
    const linkedMount = new Set<Effect>()
    for (const c of casts) {
      const name = c.spellInfo?.name
      if (!name || children.has(c) || !gd.battleMountsOf(name).length || !gd.spellEffects(name).cc.length) continue
      const linked = (effectsByCaster.get(p.name) ?? []).filter(
        (e) => !linkedMount.has(e) && e.t >= c.t - 50 && e.t <= c.t + effectWindow && inFamily(e.spell.name, name),
      )
      if (!linked.length) continue
      for (const e of linked) linkedMount.add(e)
      mountCc.push({
        player: p,
        side,
        castT: c.t,
        effectT: landedAt(linked, false),
        spell: name,
        cast: c,
        targets: new Set(linked.map((e) => e.target)),
        engage: false,
      })
    }
  }
  mountCc.sort((a, b) => a.castT - b.castT)
  // theirs that landed nothing on us but did on another enemy: that fight, not ours
  const onOtherEnemy = (a: MajorAction) =>
    a.side === 'theirs' &&
    a.effectT == null &&
    (elsewhere.get(a.player.name) ?? []).some(
      (x) => x.t >= a.castT - CAST_EVENT_LAG_MS && x.t <= a.castT + effectWindow && inFamily(x.spell, a.spell),
    )
  return out.filter((a) => (a.effectT != null || a.engage || offensive(a.spell)) && !onOtherEnemy(a)).sort((a, b) => a.castT - b.castT)
}

/**
 * The battle mounts' CC of a side that landed in one of its bursts: up to a burst window before it opened, up to its end.
 * Their engage opened by it starts there (a defender answering the tornado was not early); ours keeps its start (the
 * drop's anchor reads it: evaluate/attack.ts). Never a burst of its own.
 */
export function joinMountCc(found: Burst[], mountCc: MajorAction[], comp: Comp): void {
  const window = comp.detection.burstWindowSeconds * 1000
  for (const a of mountCc) {
    const b = found.find((x) => x.side === a.side && a.castT >= x.start - window && a.castT <= x.end)
    if (!b) continue
    b.mountCc = [...(b.mountCc ?? []), a]
    if (b.side === 'theirs' && a.castT < b.start) b.start = a.castT
    // their mount's CC landing on us is their engage landing (a Juggernaut's tornado before the clap)
    if (b.side === 'theirs' && a.effectT != null) b.landedAt = Math.min(b.landedAt ?? landingOf(b), Math.max(b.start, a.effectT))
  }
}

/**
 * How far a use stretches its burst: its landing, or its press when it landed only through what its skill leaves landing
 * (MajorAction.lingering: an enemy walking into a trail seconds later stretches no drop).
 */
function reachedAt(a: MajorAction): number {
  return a.lingering ? a.castT : (a.effectT ?? a.castT)
}

function isOpponent(p: Player, target: Hit['targetEntity']): boolean {
  return target?.kind === 'player' && target.player.friendly !== p.friendly
}

/**
 * When a use landed: its first effect on an enemy. A form skill that follows the drop (the eagle's Judgment, cast in
 * the air, falling ~1.2 s later) by its first damage when it did any: its CastHit marks the cast, not the landing.
 */
function landedAt(linked: Effect[], formSkill: boolean): number | null {
  if (!linked.length) return null
  const hurt = formSkill ? linked.filter((e) => e.damage) : []
  return minOf((hurt.length ? hurt : linked).map((e) => e.t))
}

interface Effect {
  t: number
  spell: Spell
  seq: number | null
  target: number
  /** Damage dealt (a health event), not a CastHit: a bomber's dive "hits" the ground as it is cast, hurts later. */
  damage?: boolean
  /** A pull or a knockback (ForcedMovement), no hit. */
  push?: boolean
}

const DEFAULT_MAJOR: Pick<Role, 'drop'> = { drop: { slots: ['E'], spells: [], any: false } }

/** An effect belongs to a cast when the seq matches, or (no seq) the spell family matches. */
function sameCast(effect: Effect, cast: Cast): boolean {
  if (effect.seq != null && effect.seq > 0 && cast.seq != null && cast.seq > 0) return effect.seq === cast.seq
  const name = cast.spellInfo?.name ?? ''
  return inFamily(effect.spell.name, name)
}

/** With a caller's call nearby, this many players are enough for our burst. */
const MIN_PLAYERS_WITH_CALL = 2

/** This many of our players taking enemy damage during an enemy burst: it was on us. */
const MIN_ALLIES_DAMAGED = 3
/** Ally deaths/knockdowns this long after the enemy burst ends still belong to it. */
const FALL_AFTER_MS = 6000

export interface BurstEvidence {
  calls: Call[]
  /** Deaths and knockdowns of our players. */
  falls: Mark[]
  /** Enemy damage on our players. */
  damage: { t: number; victim: string }[]
  /** Deaths and knockdowns of enemies. */
  kills: Mark[]
  /** Our damage on enemy players. */
  enemyDamage: { t: number; victim: string }[]
}

/** The engage-skill weight counts from this many players on. */
const MIN_ENGAGE_GROUP = 3
/** Our burst with an enemy killed in it needs this many players. */
const OURS_WITH_KILL = 3
/** Ours with no hit seen: this many players above burstMinPlayers opening together. */
const OURS_UNSEEN_EXTRA = 2

/** Two sides opening this close are a trade. Saved session comps carry the old 1 s default: a floor. */
const TRADE_MIN_MS = 2500

export function bursts(actions: MajorAction[], comp: Comp, evidence: BurstEvidence): Burst[] {
  const d = comp.detection
  const window = d.burstWindowSeconds * 1000
  // Every cast counts, landed or not: the hits of a drop are often out of the recorder's view (or
  // under a follow-up spell), while the deaths of its victims always arrive.
  const groups: MajorAction[][] = []
  for (const a of actions) {
    if (a.follows) continue
    const last = groups.at(-1)
    // Chained by gaps, but a burst never spans more than twice the window from its first cast:
    // a steady stream of skills over a long brawl must not become one endless "drop".
    if (last && a.castT - (last.at(-1) as MajorAction).castT <= window && a.castT - (last[0] as MajorAction).castT <= 2 * window)
      last.push(a)
    else groups.push([a])
  }
  const accepted = groups.filter((g) => acceptsGroup(g, comp, evidence))
  const found: Burst[] = accepted.map((g) => ({
    side: g[0]?.side ?? 'ours',
    start: minOf(g.map((a) => a.castT)),
    end: maxOf(g.map(reachedAt)),
    actions: [...g],
  }))
  const gap = (b: { start: number; end: number }, t: number) => (t < b.start ? b.start - t : t > b.end ? t - b.end : 0)
  // Misses inside a burst's window belong to it too ("used and missed"), but a cast is one drop's use: only a miss no
  // accepted burst holds, and to the nearest one (2026-12-18 audit: a missed E 1,8 s into a drop, inside the next
  // burst's window, was judged "errou" in both and made a wave of its own, 0 hits)
  const held = new Set(accepted.flat())
  for (const a of actions) {
    if (a.follows || a.effectT != null || held.has(a)) continue
    const near = found.filter((b) => a.castT >= b.start - window && a.castT <= b.end)
    const best = near.reduce<Burst | null>((x, b) => (!x || gap(b, a.castT) < gap(x, a.castT) ? b : x), null)
    best?.actions.push(a)
  }
  // a form skill cast in a drop's seconds joins it (judged there: on time, late, early), never shaping it: the nearest
  // drop to its cast, one only (2026-12-14: a Judgment cast as a drop opened went to the drop that had ended 2 s before
  // and read "não acertou ninguém" in its own)
  for (const a of actions) {
    if (!a.follows) continue
    const near = found.filter((b) => a.castT >= b.start - window && a.castT <= b.end + window)
    const best = near.reduce<(typeof found)[number] | null>((x, b) => (!x || gap(b, a.castT) < gap(x, a.castT) ? b : x), null)
    best?.actions.push(a)
  }
  for (const b of found) b.actions.sort((x, y) => x.castT - y.castT)
  // the drop's stragglers join it, ours as well as theirs
  return mergeFollowUps(found, d.enemyFollowUpSeconds * 1000, 2 * window + d.enemyFollowUpSeconds * 1000)
}

/** A group of one side's skills is a burst (bursts): enough players, landing on the other side, a kill or a call. */
function acceptsGroup(g: MajorAction[], comp: Comp, evidence: BurstEvidence): boolean {
  const d = comp.detection
  const theirs = g[0]?.side === 'theirs'
  const players = new Set(g.map((a) => a.player.name)).size
  const start = minOf(g.map((a) => a.castT))
  // our drops are confirmed by attack calls, enemy engages by defense marks
  const call = callNear(
    evidence.calls.filter((c) => c.kind === (theirs ? 'defense' : 'attack')),
    start,
  )
  const end = maxOf(g.map(reachedAt))
  // the other side going down / taking damage shows the burst reached them
  const fell = theirs ? evidence.falls : evidence.kills
  const falls = new Set(fell.filter((m) => m.t >= start - 1000 && m.t <= end + FALL_AFTER_MS).map((m) => m.victimName || m.t)).size
  const damage = theirs ? evidence.damage : evidence.enemyDamage
  const damaged = new Set(damage.filter((h) => h.t >= start - 500 && h.t <= end + 1500).map((h) => h.victim)).size
  // an engage skill (black hole, HoJ pull…) weighs as two players, in a group of 3+ (two players
  // with a big skill each are not a drop)
  const score = players + (players >= MIN_ENGAGE_GROUP ? new Set(g.filter((a) => a.engage).map((a) => a.player.name)).size : 0)
  if (!theirs) {
    // Ours, seen up close: the drop must land somewhere (two players' skills hitting), or kill.
    // In a long brawl single skills keep flowing; without this every few seconds is a "drop".
    const landed = new Set(g.filter((a) => a.effectT != null).map((a) => a.player.name)).size
    if (score >= d.burstMinPlayers && landed >= MIN_PLAYERS_WITH_CALL) return true
    if (players >= OURS_WITH_KILL && falls > 0) return true
    // a small bomb squad (2 players diving with burst) that drops several enemies is a drop too
    if (players >= MIN_PLAYERS_WITH_CALL && landed >= MIN_PLAYERS_WITH_CALL && falls >= d.fallClusterPlayers) return true
    // many of ours opening together is a drop even when nothing it hit was seen (it missed)
    if (players >= d.burstMinPlayers + OURS_UNSEEN_EXTRA) return true
    return players >= MIN_PLAYERS_WITH_CALL && call !== null
  }
  const onUs = g.some((a) => a.effectT != null) || falls > 0 || damaged >= MIN_ALLIES_DAMAGED
  if (onUs && score >= d.burstMinPlayers) return true
  // a defense mark or several of ours falling together confirm a smaller engage
  return players >= MIN_PLAYERS_WITH_CALL && (call !== null || falls >= d.fallClusterPlayers)
}
/**
 * Enemies who land a few seconds after the opening of their drop are its stragglers, not a new
 * drop (a big skill does not come back that fast): join bursts starting within `gapMs` of the end
 * of the previous one, up to `spanMs` after the drop opened (a long brawl stays several drops).
 */
function mergeFollowUps(found: Burst[], gapMs: number, spanMs: number): Burst[] {
  const merged: Burst[] = []
  // theirs: each dive's landing from its own skills, before a merge adds its stragglers' (a later push never moves it)
  const landed = (b: Burst) => (b.side === 'theirs' ? { landedAt: landingOf(b) } : {})
  for (const b of found) {
    const last = merged.at(-1)
    if (last && b.start - last.end <= gapMs && b.start - last.start <= spanMs) {
      // their second dive somewhere else (or on others of ours) is an engage of its own, never a straggler of the first
      if (b.side === 'theirs' && last.side === 'theirs' && apartDives(last, b)) {
        merged.push({ ...b, ...landed(b), afterDive: last })
        continue
      }
      // a later push of theirs: when it landed, as the dive's own landing
      if (b.side === 'theirs') last.pushes = [...(last.pushes ?? []), landingOf(b)]
      last.end = Math.max(last.end, b.end)
      last.actions = [...new Set([...last.actions, ...b.actions])].sort((x, y) => x.castT - y.castT)
    } else merged.push({ ...b, ...landed(b) })
  }
  return merged
}

/** 3+ of them hitting within this long is their dive landing (no engage skill seen land). */
const DIVE_LAND_MS = 2000

/**
 * When their engage landed (Burst.landedAt): the first effect of their engage skills (a black hole, a HoJ pull,
 * comp.detection.engageSpells); else the first moment 3+ of them hit within DIVE_LAND_MS; else the burst's start. Never
 * before it.
 */
export function landingOf(b: Burst): number {
  const engage = b.actions.filter((a) => a.engage && a.effectT != null).map((a) => a.effectT as number)
  if (engage.length) return Math.max(b.start, minOf(engage))
  const hits = b.actions.filter((a) => a.effectT != null).sort((x, y) => (x.effectT as number) - (y.effectT as number))
  for (const [i, a] of hits.entries()) {
    const t = a.effectT as number
    const who = new Set(
      hits
        .slice(i)
        .filter((x) => (x.effectT as number) <= t + DIVE_LAND_MS)
        .map((x) => x.player.name),
    )
    if (who.size >= MIN_ENGAGE_GROUP) return Math.max(b.start, t)
  }
  return b.start
}

/** Two of their dives whose aims' centers are this far apart are two engages (albion-expert, 2026-12-20)… */
const DIVE_APART_M = 15
/** …or that hit this little of the same players of ours (a share of the smaller set of the two)… */
const DIVE_SAME_TARGETS = 1 / 3
/** …or, where no aim of either was seen, after this long without a skill of theirs. */
const DIVE_BLIND_GAP_MS = 5000

/** Where a dive went: the middle of its skills' aims (a cast carries its target point). Null: none seen. */
function diveCenter(b: Burst): [number, number] | null {
  const aims = b.actions.flatMap((a) => (a.cast?.target ? [a.cast.target as [number, number]] : []))
  if (!aims.length) return null
  const mid = (i: 0 | 1) => {
    const v = aims.map((x) => x[i]).sort((x, y) => x - y)
    return v[Math.floor(v.length / 2)] as number
  }
  return [mid(0), mid(1)]
}

/**
 * Two of their bursts are two dives, not one with its stragglers (mergeFollowUps): WAVE_GAP_MS or more without a skill
 * of theirs between them, and the second went somewhere else (DIVE_APART_M), or onto others of ours (DIVE_SAME_TARGETS),
 * or nothing says where either went and DIVE_BLIND_GAP_MS passed. Ours split the same way at their synced cores
 * (splitAtCores): a dive answered on time is never "late" on the one before it (2026-12-20 audit, A-18-9).
 */
export function apartDives(first: Burst, next: Burst): boolean {
  const gap = next.start - first.end
  if (gap < WAVE_GAP_MS) return false
  const a = diveCenter(first)
  const b = diveCenter(next)
  if (a && b && Math.hypot(a[0] - b[0], a[1] - b[1]) >= DIVE_APART_M) return true
  const hitA = new Set(first.actions.flatMap((x) => [...x.targets]))
  const hitB = new Set(next.actions.flatMap((x) => [...x.targets]))
  if (hitA.size && hitB.size) {
    const shared = [...hitB].filter((x) => hitA.has(x)).length
    if (shared <= Math.min(hitA.size, hitB.size) * DIVE_SAME_TARGETS) return true
  }
  return !a && !b && gap >= DIVE_BLIND_GAP_MS
}

/** Our drop's own first seconds: their engage opening inside them is a trade, not the end of our drop (evaluate/attack.ts). */
export const DROP_OWN_MS = 2500
/** A synced core: drop-role players' first casts this close together (styles.ts reads a count the same way). */
/** How long after another skill's cast an enemy's proc on it lands (an arrow's flight). */
const PROC_RIDE_MS = 1500

export const CORE_MS = 2000
/**
 * …this many of them with one of the comp's CC (its anchor role), or CORE_PLAIN without one: the needed players of a
 * group the size of a call's (styles.ts needOf caps at 4), so a few stragglers landing after a drop are no core.
 */
const CORE_WITH_CC = 4
const CORE_PLAIN = 5
/** A core starting this long after the drop's own core is the next drop (a wave), not the same one… */
const WAVE_LEAD_MS = 4000
/** …and so is one after this long without a drop skill of ours, when the drop had no core of its own (loose skills). */
const WAVE_GAP_MS = 3500
/** A core up to this long after their engage opened inside our drop answers it: our counter-drop, its own phase. */
const COUNTER_AFTER_MS = 6000

/** A synced core of ours: when it opened and who fired in it. */
export interface Core {
  t: number
  players: Set<string>
}

/** Whether these players' drop skills are a core: CORE_WITH_CC with one of the comp's CC, or CORE_PLAIN. */
function isCore(list: readonly MajorAction[], comp: Comp): boolean {
  const players = new Set(list.map((a) => a.player.name))
  const cc = list.some((a) => a.player.attackRole?.id === comp.attack.anchorRole)
  return players.size >= CORE_PLAIN || (cc && players.size >= CORE_WITH_CC)
}

/**
 * Our synced cores in these actions, in time order (isCore inside CORE_MS; one core's players fire in no other core of
 * the same seconds). A core is a drop's heart: it is judged as a drop of its own, never cut away as peel nor diluted in
 * the seconds before it (2026-12-20 audit: 9 E with the 3 CCs in 1,4 s, 5 kills, in no phase; a drop of 9 read
 * "rajada sem drop" behind a first wave 7 s earlier).
 */
export function syncedCores(actions: readonly MajorAction[], comp: Comp): Core[] {
  const cores: Core[] = []
  const used = new Map<string, number>()
  const sorted = [...actions].filter((a) => !a.follows && a.player.attackRole).sort((x, y) => x.castT - y.castT)
  // a window sliding over the sorted actions (big fights: thousands of drop skills)
  let lo = 0
  let hi = 0
  for (const first of sorted) {
    const t = first.castT
    while (lo < sorted.length && (sorted[lo] as MajorAction).castT < t) lo++
    while (hi < sorted.length && (sorted[hi] as MajorAction).castT <= t + CORE_MS) hi++
    const last = cores.at(-1)
    if (last && t < last.t + CORE_MS) continue
    const inside = sorted.slice(lo, hi).filter((a) => (used.get(a.player.name) ?? Number.NEGATIVE_INFINITY) < t)
    if (!isCore(inside, comp)) continue
    cores.push({ t, players: new Set(inside.map((a) => a.player.name)) })
    for (const a of inside) used.set(a.player.name, t + CORE_MS)
  }
  return cores
}

/**
 * Our bursts split where a synced core (syncedCores) opens a drop of its own:
 * - a wave: a core WAVE_LEAD_MS after the part's own core, or WAVE_GAP_MS after its last drop skill when it has none
 *   (chained to it by loose skills);
 * - a counter-drop: a core up to COUNTER_AFTER_MS after their engage opened inside our drop (DROP_OWN_MS in), fired by
 *   players who had not dropped yet in it (isCore on them; stragglers and second uses are no new drop). Hitting their
 *   divers is what a counter-drop does: never peel (albion-expert, 2026-12-20). Their engage must open after our own
 *   core was over: our drop still landing as they came is one drop.
 * The skills up to CORE_MS before a core open it with it (a tank a little ahead), never those of the part's own core. A
 * part before a core that is no burst on its own (acceptsGroup) is left out, as loose skills are. A kite drop (the perma
 * lands first, the kite anchor closes it) is one drop: never split. Fronts were split before (splitFronts): each part
 * stays its front's.
 */
export function splitAtCores(ours: Burst[], theirs: Burst[], comp: Comp, evidence: BurstEvidence): Burst[] {
  const out: Burst[] = []
  for (const b of ours) {
    if (b.few || kiteDrop(b, comp)) {
      out.push(b)
      continue
    }
    // where each part starts: a cut at a core, and the floor of the skills that open it with it
    const cuts: { at: number; floor: number }[] = []
    let from = b.start
    let own: Core | null = null
    for (const c of syncedCores(b.actions, comp)) {
      const earlier = b.actions.filter((a) => !a.follows && a.castT >= from && a.castT < c.t)
      // the last drop skill fired with another's (a lone straggler's skill never chains a first wave to a core seconds
      // later: 2026-12-21, one E 1.9 s before a drop of 9 kept a first wave 7.5 s earlier in its phase, "atrasado 7 s")
      const drops = earlier.filter((a) => a.player.attackRole)
      const lastDrop = maxOf(
        drops.filter((a) => drops.some((o) => o.player !== a.player && Math.abs(o.castT - a.castT) <= CORE_MS)).map((a) => a.castT),
      )
      const wave = own ? c.t - own.t >= WAVE_LEAD_MS : c.t - (Number.isFinite(lastDrop) ? lastDrop : from) >= WAVE_GAP_MS
      const before = new Set(earlier.map((a) => a.player.name))
      const fresh = b.actions.filter((a) => !a.follows && a.player.attackRole && c.players.has(a.player.name) && !before.has(a.player.name))
      const counter =
        c.t - from >= DROP_OWN_MS &&
        // their engage opened after our own core was over (a drop still landing when they came is one drop)
        theirs.some(
          (e) =>
            e.start >= from + DROP_OWN_MS &&
            e.start >= (own ? own.t + CORE_MS : from) &&
            e.start <= c.t &&
            c.t - e.start <= COUNTER_AFTER_MS,
        ) &&
        isCore(fresh, comp)
      if (wave || counter) {
        cuts.push({ at: c.t, floor: Math.max(c.t - CORE_MS, own ? own.t + CORE_MS : Number.NEGATIVE_INFINITY) })
        from = c.t
        own = c
      } else own ??= c
    }
    if (!cuts.length) {
      out.push(b)
      continue
    }
    const bounds = [Number.NEGATIVE_INFINITY, ...cuts.map((c) => c.floor), Number.POSITIVE_INFINITY]
    for (let i = 0; i + 1 < bounds.length; i++) {
      const lo = bounds[i] as number
      const hi = bounds[i + 1] as number
      const list = b.actions.filter((a) => a.castT >= lo && a.castT < hi)
      const shaping = list.filter((a) => !a.follows)
      if (!shaping.length) continue
      // the first part (before a core) stands only as a burst of its own; the cores always do
      if (i === 0 && !acceptsGroup(shaping, comp, evidence)) continue
      out.push({
        ...b,
        start: minOf(shaping.map((a) => a.castT)),
        end: maxOf(list.map(reachedAt)),
        actions: list,
      })
    }
  }
  return out.sort((x, y) => x.start - y.start)
}

/**
 * A kite drop: the comp's kite anchor (the perma) lands after every other role, and no anchor-role CC opens it. The
 * drop is graded against the kite anchor (evaluate/attack.ts) and is one drop (splitAtCores never splits it).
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

function classify(ours: Burst[], theirs: Burst[], comp: Comp): Phase[] {
  const d = comp.detection
  const phases: Phase[] = []
  const tradedTheirs = new Set<Burst>()
  for (const o of ours) {
    const trade = theirs.find((e) => !tradedTheirs.has(e) && Math.abs(e.start - o.start) <= Math.max(d.tradeWindowMs, TRADE_MIN_MS))
    if (trade) {
      tradedTheirs.add(trade)
      phases.push(phase('trade', o, trade))
      continue
    }
    const before = theirs.find((e) => e.start < o.start && o.start - e.start <= d.counterWindowSeconds * 1000)
    phases.push(phase(before ? 'counter' : 'attack', o, null))
  }
  for (const e of theirs) if (!tradedTheirs.has(e)) phases.push(phase('defense', null, e))
  phases.sort((a, b) => a.start - b.start)
  assignWaves(phases, d.waveGapSeconds * 1000)
  return phases
}

/** Waves: our burst within `gapMs` of the end of our previous one continues that drop (re-drop); per front (fronts). */
export function assignWaves(phases: Phase[], gapMs: number): void {
  const previous = new Map<string, { burst: Burst; wave: number }>()
  for (const p of phases) {
    // a few's own damage (splitFronts) is no drop of its front: no wave, and the next drop is no re-drop of it
    if (!p.ours || p.ours.few) continue
    const key = p.ours.front ?? ''
    const last = previous.get(key)
    const wave = last && p.ours.start - last.burst.end <= gapMs ? last.wave + 1 : 1
    p.wave = wave
    previous.set(key, { burst: p.ours, wave })
  }
}

/** A few players' skills that did damage of their own: FEW_MIN_ENEMIES+ enemies hit, or an enemy they downed or killed. */
function didDamage(list: MajorAction[], kills: Mark[]): boolean {
  const landed = list.filter((a) => a.effectT != null && !a.follows)
  if (!landed.length) return false
  const enemies = new Set(landed.flatMap((a) => [...a.targets]))
  if (enemies.size >= FEW_MIN_ENEMIES) return true
  const names = new Set(landed.map((a) => a.player.name))
  const from = minOf(landed.map((a) => a.castT)) - 1000
  const to = maxOf(landed.map((a) => a.effectT as number)) + FALL_AFTER_MS
  return kills.some((m) => m.t >= from && m.t <= to && m.by?.kind === 'player' && names.has(m.by.player.name))
}

/** A front: a guild of ours with this many players casting drop skills… */
const FRONT_MIN_PLAYERS = 3
/** …and this share of ours who did (a small guild playing on a bigger one's call is no front of its own). */
const FRONT_SHARE = 0.15
/**
 * Fronts opening this close (their first skills) dropped on one call: one drop, as before (Marcos, 2026-12-16: an
 * alliance's zerg on one caller is no drop per guild; its 0 stays the call's, a guild late on it stays late).
 */
const FRONT_APART_MS = 700

/** Our fronts in an alliance fight (frontsOf): each player's, the front guilds, and the biggest. */
export interface Fronts {
  /** Who cast drop skills, and on which front they play. */
  of: Map<string, string>
  guilds: Set<string>
  biggest: string
}

/**
 * The front a player of ours plays on, one rule for every reader (the drop's judged players, its setup, its synced
 * count, its silences and reflect, the call it takes): the one they were put on (frontsOf); one who cast no drop skill,
 * their guild when it is a front; else the biggest.
 */
export function frontOf(fronts: Fronts, p: Pick<Player, 'name' | 'guild'>): string {
  return fronts.of.get(p.name) ?? (fronts.guilds.has(p.guild) ? p.guild : fronts.biggest)
}

/** Whether a player of ours is of this drop's front (always, for a drop with no front). */
export function inFront(b: Pick<Burst, 'front' | 'fronts'>, p: Pick<Player, 'name' | 'guild'>): boolean {
  return !b.front || !b.fronts || frontOf(b.fronts, p) === b.front
}

/**
 * Our fronts in an alliance fight (Marcos, 2026-12-16: two guilds of the ally dropping on their own calls, a second
 * apart, read as one drop: its 0 was the other guild's first skill, its order mixed both): each guild with
 * FRONT_MIN_PLAYERS+ of its players casting drop skills and FRONT_SHARE+ of ours. A player of a smaller guild (or
 * none) plays on the front whose casts are nearest theirs; else the biggest. Null with fewer than two fronts: one drop
 * is one drop, as always.
 */
export function frontsOf(ours: MajorAction[], windowMs: number, group: Set<string> | null = null): Fronts | null {
  const own = ours.filter((a) => !a.follows)
  const byGuild = new Map<string, Set<string>>()
  const byPlayer = new Map<string, MajorAction[]>()
  for (const a of own) {
    const list = byPlayer.get(a.player.name) ?? []
    list.push(a)
    byPlayer.set(a.player.name, list)
    const g = a.player.guild || ''
    if (!g) continue
    const set = byGuild.get(g) ?? new Set<string>()
    set.add(a.player.name)
    byGuild.set(g, set)
  }
  // the guilds of the group our calls are for (dropGroup) are fronts whatever their share: a guild of 9 dropping on its
  // own call inside a 250-player alliance was cut and cored with the big guild next to it, its drop judged on the
  // other's skills or lost (2026-12-21 audit: a Black Hole and a Prism on 21 in no judged phase)
  const fronts = [...byGuild]
    .filter(
      ([, set]) =>
        set.size >= FRONT_MIN_PLAYERS && (set.size >= byPlayer.size * FRONT_SHARE || (group != null && [...set].some((n) => group.has(n)))),
    )
    .sort((x, y) => y[1].size - x[1].size)
  if (fronts.length < 2) return null
  const of = new Map<string, string>()
  for (const [g, set] of fronts) for (const name of set) of.set(name, g)
  const biggest = (fronts[0] as [string, Set<string>])[0]
  // each front's casts in time order: the nearest one to a cast by binary search
  const castsOf = new Map<string, { t: number }[]>()
  for (const a of own) {
    const front = of.get(a.player.name)
    if (!front) continue
    const list = castsOf.get(front) ?? []
    list.push({ t: a.castT })
    castsOf.set(front, list)
  }
  for (const list of castsOf.values()) list.sort((x, y) => x.t - y.t)
  const nearestGap = (list: { t: number }[], t: number) => {
    const i = firstAt(list, t)
    const gaps = [list[i - 1], list[i]].filter((x): x is { t: number } => x != null).map((x) => Math.abs(x.t - t))
    return gaps.length ? minOf(gaps) : Number.POSITIVE_INFINITY
  }
  for (const [name, casts] of byPlayer) {
    if (of.has(name)) continue
    // each of their casts votes for the front whose nearest cast is the nearest (within the burst window)
    const votes = new Map<string, number>()
    for (const a of casts) {
      let best: { front: string; gap: number } | null = null
      for (const [front, list] of castsOf) {
        const gap = nearestGap(list, a.castT)
        if (gap <= windowMs && (!best || gap < best.gap)) best = { front, gap }
      }
      if (best) votes.set(best.front, (votes.get(best.front) ?? 0) + 1)
    }
    const best = [...votes].sort((x, y) => y[1] - x[1])[0]
    of.set(name, best ? best[0] : biggest)
  }
  return { of, guilds: new Set(fronts.map(([g]) => g)), biggest }
}

/**
 * A healer's or a support's skill (a Hallowfall's jump, an Arcane's corridor): no drop of its own. A front's part made of
 * them alone is no phase (2026-12-22 audit: three "drops" of one guild, each one healer's jump, one shown with "9 synced"
 * of the guild next to it). The same weapon reading as the drop test's (styles.ts readDrops drops).
 */
function supportAction(a: MajorAction): boolean {
  const role = weaponRole(a.player.equipment?.[0]?.base)
  return role === 'Cura' || (role === 'Suporte' && !a.player.attackRole)
}

/** A few of a front (under FRONT_MIN_PLAYERS) did damage of their own when their skills hit this many enemies… */
const FEW_MIN_ENEMIES = 3

/**
 * Each of our bursts split by front (frontsOf): one drop per front in it, timed from its own first skill. Fronts
 * opening within FRONT_APART_MS of the main one dropped on the same call: they stay one drop with it (no front then
 * when it mixes fronts). A part with fewer than FRONT_MIN_PLAYERS players is no part of another front's drop
 * (2026-12-16: two of another guild shown in a drop of ours). When it did damage of its own (a solo bomb, a duo's
 * burst: FEW_MIN_ENEMIES+ enemies hit, or an enemy it downed or killed) it is a phase of its own, `few` (no one
 * judged); else it is left out.
 */
export function splitFronts(found: Burst[], fronts: Fronts | null, kills: Mark[] = []): Burst[] {
  if (!fronts) return found
  const out: Burst[] = []
  for (const b of found) {
    const parts = new Map<string, MajorAction[]>()
    for (const a of b.actions) {
      const key = fronts.of.get(a.player.name) ?? ''
      const list = parts.get(key) ?? []
      list.push(a)
      parts.set(key, list)
    }
    const size = (list: MajorAction[]) => new Set(list.filter((a) => !a.follows).map((a) => a.player.name)).size
    const opens = (list: MajorAction[]) => minOf(list.filter((a) => !a.follows).map((a) => a.effectT ?? a.castT))
    const ranked = [...parts].sort((x, y) => size(y[1]) - size(x[1]))
    const [mainKey, mainList] = ranked[0] as [string, MajorAction[]]
    const main = { keys: new Set([mainKey]), list: [...mainList] }
    const own: { key: string; list: MajorAction[]; few: boolean }[] = []
    for (const [key, list] of ranked.slice(1)) {
      const big = size(list) >= FRONT_MIN_PLAYERS
      // a player of no front (none mapped), or a front opening on the same call: the main drop
      if (!key || (big && Math.abs(opens(list) - opens(mainList)) < FRONT_APART_MS)) {
        for (const x of list) main.list.push(x)
        if (key) main.keys.add(key)
      } else if (big) own.push({ key, list, few: false })
      // another front's few: their own phase when they did damage of their own, else out
      else if (didDamage(list, kills)) own.push({ key, list, few: true })
    }
    // one front's drop is that front's; a drop on one call of several fronts is no front's (judged as before)
    const mainFront = main.keys.size === 1 && mainKey ? mainKey : ''
    for (const part of [{ key: mainFront, list: main.list, few: false }, ...own]) {
      const shaping = part.list.filter((a) => !a.follows)
      // a front's part of healers' and supports' skills alone is no drop: left out, as loose skills are
      if (!shaping.length || (part.key && shaping.every(supportAction))) continue
      part.list.sort((x, y) => x.castT - y.castT)
      out.push({
        side: b.side,
        start: minOf(shaping.map((a) => a.castT)),
        end: maxOf(shaping.map((a) => a.effectT ?? a.castT)),
        actions: part.list,
        ...(part.key ? { front: part.key, fronts } : {}),
        ...(part.few ? { few: true as const } : {}),
      })
    }
  }
  return out.sort((x, y) => x.start - y.start)
}

/**
 * Our bursts in an alliance fight: each front's skills chained on their own (bursts), so another front opening in the
 * same seconds never takes a front's casts into its phase (2026-12-22 audit: a guild of 9's drop, 4 E in 1.9 s, lost
 * to the other guild's phase that opened 0.9 s into it, its casts then dropped as another front's). Fronts opening
 * within FRONT_APART_MS of each other dropped on one call: one drop, no front (Marcos, 2026-12-16). Another front's
 * few in a drop, with damage of their own: their own phase (`few`), as splitFronts reads them. One front (or none): as
 * always, bursts then splitFronts.
 */
export function frontBursts(ours: MajorAction[], fronts: Fronts | null, comp: Comp, evidence: BurstEvidence, kills: Mark[] = []): Burst[] {
  const all = bursts(ours, comp, evidence)
  if (!fronts) return all
  const byFront = new Map<string, MajorAction[]>()
  for (const a of ours) {
    const key = frontOf(fronts, a.player)
    const list = byFront.get(key) ?? []
    list.push(a)
    byFront.set(key, list)
  }
  const own: Burst[] = []
  for (const [key, list] of byFront)
    for (const b of bursts(list, comp, evidence)) {
      const shaping = b.actions.filter((a) => !a.follows)
      // a front's part of healers' and supports' skills alone is no drop (splitFronts)
      if (!shaping.length || shaping.every(supportAction)) continue
      own.push({ ...b, front: key, fronts })
    }
  own.sort((x, y) => x.start - y.start)
  // fronts opening on one call: one drop, no front
  const opens = (b: Burst) => minOf(b.actions.filter((a) => !a.follows).map((a) => a.effectT ?? a.castT))
  const out: Burst[] = []
  for (const b of own) {
    const joined = out.find(
      (o) => o.front !== b.front && Math.abs(opens(o) - opens(b)) < FRONT_APART_MS && b.start <= o.end && o.start <= b.end,
    )
    if (!joined) {
      out.push(b)
      continue
    }
    joined.actions = [...joined.actions, ...b.actions].sort((x, y) => x.castT - y.castT)
    joined.start = Math.min(joined.start, b.start)
    joined.end = Math.max(joined.end, b.end)
    delete joined.front
    delete joined.fronts
  }
  // another front's few with damage of their own inside a drop (splitFronts' few), when no burst of their own holds them
  const held = new Set(out.flatMap((b) => b.actions))
  for (const f of splitFronts(all, fronts, kills)) if (f.few && f.actions.every((a) => !held.has(a))) out.push(f)
  return out.sort((x, y) => x.start - y.start)
}

function phase(kind: PhaseKind, ours: Burst | null, theirs: Burst | null): Phase {
  const bursts = [ours, theirs].filter((b): b is Burst => b !== null)
  return {
    kind,
    start: minOf(bursts.map((b) => b.start)),
    end: maxOf(bursts.map((b) => b.end)),
    ours,
    theirs,
    call: null,
    wave: null,
  }
}
