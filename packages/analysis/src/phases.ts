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
import { formOwner, inFamily } from './util'
import {
  armedAt,
  bomberTransform,
  type Cast,
  CHILD_CAST_MS,
  dropSpells,
  type Hit,
  isDropSpell,
  isOwnDropCast,
  type Mark,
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
}

export interface Burst {
  side: Side
  start: number
  end: number
  actions: MajorAction[]
  /** Ours in an alliance fight: the front (a guild of ours that drops on its own) it is the drop of (fronts). */
  front?: string
  /** …and that front's players (frontsOf): the drop's setup is theirs only. */
  members?: Set<string>
  /**
   * A few of a front (under FRONT_MIN_PLAYERS) who did damage of their own in another front's drop (a solo bomb, a
   * duo's burst): shown as theirs, no one judged in it (judgeDrops: a bomb is no call the rest of the guild missed).
   */
  few?: true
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

export function findEngagements(world: World, gd: GameData, comp: Comp, calls: Call[] = []): Engagement[] {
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

  const actions = majorActions(world, gd, comp)
  const evidence: BurstEvidence = { calls, falls, damage: allyDamage(world), kills, enemyDamage: enemyDamage(world) }
  // an alliance's guilds dropping on their own calls: each one's drop is its own (frontsOf)
  const fronts = frontsOf(
    actions.filter((a) => a.side === 'ours'),
    comp.detection.burstWindowSeconds * 1000,
  )
  return windows.map((w, index) => {
    const inside = actions.filter((a) => a.castT >= w.start - 5000 && a.castT <= w.end + 1000)
    const ours = splitFronts(
      bursts(
        inside.filter((a) => a.side === 'ours'),
        comp,
        evidence,
      ),
      fronts,
      kills,
    )
    const theirs = bursts(
      inside.filter((a) => a.side === 'theirs'),
      comp,
      evidence,
    )
    const opponents = new Set<string>()
    for (const h of w.hits) {
      for (const e of [h.causerEntity, h.targetEntity]) {
        if (e?.kind === 'player' && !e.player.friendly) opponents.add(e.player.guild || '(sem guilda)')
      }
    }
    for (const m of w.falls) if (m.by?.kind === 'player' && !m.by.player.friendly) opponents.add(m.by.player.guild || '(sem guilda)')
    return { index: index + 1, start: w.start, end: w.end, opponents: [...opponents], phases: classify(ours, theirs, comp) }
  })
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
    const victim = m.victim?.kind === 'player' ? m.victim.player : m.victimName ? world.players.get(m.victimName) : undefined
    return victim != null && !victim.friendly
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

/**
 * Big-skill uses of every player: the drop skill of their role, or (no role / enemies) the E and
 * chest skills of their loadout. Each use is linked to its first effect on an opponent.
 */
export function majorActions(world: World, gd: GameData, comp: Comp): MajorAction[] {
  const effectWindow = comp.detection.effectWindowMs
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
    const effects = (effectsByCaster.get(p.name) ?? []).filter((e) => isDropSpell(e.spell, drop))
    const follows = (spell: string) => formOwner(spell) != null && (side === 'theirs' || p.attackRole?.id !== comp.attack.anchorRole)
    const transformOnly = bomberTransform(p, drop, gd, comp.attack.anchorRole)
    const used = new Set<Effect>()

    const casts = world.spellsByPlayer.get(p.name) ?? []
    const children = parentCasts(casts)
    const actionOf = new Map<Cast, MajorAction>()
    for (const c of casts) {
      // the skill itself (its stages and effects): not a W or a stack its tree links to it (Burning Arrows, Heroic Charge)
      if (!c.spellInfo || !isOwnDropCast(c.spellInfo, drop, gd) || c.spellInfo.name === transformOnly) continue
      // the skill this cast belongs to: a child-named cast (COMBATSTAFF_SLASH_EFFECT) is its skill's
      const root = drop.prefixes.find((x) => inFamily(c.spellInfo?.name ?? '', x)) ?? c.spellInfo.name
      const linked = effects.filter(
        (e) => !used.has(e) && e.t >= c.t - 50 && e.t <= c.t + effectWindow && (sameCast(e, c) || inFamily(e.spell.name, root)),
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
      const action: MajorAction = {
        player: p,
        side,
        castT: c.t,
        effectT: landedAt(linked, follows(root)),
        spell: root,
        cast: c,
        targets: new Set(linked.map((e) => e.target)),
        engage: isEngage(root),
        ...(follows(root) ? { follows: true } : {}),
      }
      actionOf.set(c, action)
      out.push(action)
    }
    // Effects whose cast nobody saw (caster off screen when casting): group them into one action each.
    const orphans = effects.filter((e) => !used.has(e)).sort((a, b) => a.t - b.t)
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
      if (group.length && e.t - (group[0] as Effect).t > effectWindow) flush()
      group.push(e)
    }
    flush()
  }
  return out.filter((a) => a.effectT != null || a.engage || offensive(a.spell)).sort((a, b) => a.castT - b.castT)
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
  return Math.min(...(hurt.length ? hurt : linked).map((e) => e.t))
}

interface Effect {
  t: number
  spell: Spell
  seq: number | null
  target: number
  /** Damage dealt (a health event), not a CastHit: a bomber's dive "hits" the ground as it is cast, hurts later. */
  damage?: boolean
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
  const theirs = actions[0]?.side === 'theirs'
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
  const found = groups
    .filter((g) => {
      const players = new Set(g.map((a) => a.player.name)).size
      const start = Math.min(...g.map((a) => a.castT))
      // our drops are confirmed by attack calls, enemy engages by defense marks
      const call = callNear(
        evidence.calls.filter((c) => c.kind === (theirs ? 'defense' : 'attack')),
        start,
      )
      const end = Math.max(...g.map((a) => a.effectT ?? a.castT))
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
    })
    .map((g) => {
      const start = Math.min(...g.map((a) => a.castT))
      const end = Math.max(...g.map((a) => a.effectT ?? a.castT))
      // Misses inside the burst window belong to it too ("used and missed").
      const misses = actions.filter((a) => !a.follows && a.effectT == null && a.castT >= start - window && a.castT <= end)
      return { side: g[0]?.side ?? 'ours', start, end, actions: [...new Set([...g, ...misses])] }
    })
  // a form skill cast in a drop's seconds joins it (judged there: on time, late, early), never shaping it: the nearest
  // drop to its cast, one only (2026-12-14: a Judgment cast as a drop opened went to the drop that had ended 2 s before
  // and read "não acertou ninguém" in its own)
  const gap = (b: { start: number; end: number }, t: number) => (t < b.start ? b.start - t : t > b.end ? t - b.end : 0)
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

/**
 * Enemies who land a few seconds after the opening of their drop are its stragglers, not a new
 * drop (a big skill does not come back that fast): join bursts starting within `gapMs` of the end
 * of the previous one, up to `spanMs` after the drop opened (a long brawl stays several drops).
 */
function mergeFollowUps(found: Burst[], gapMs: number, spanMs: number): Burst[] {
  const merged: Burst[] = []
  for (const b of found) {
    const last = merged.at(-1)
    if (last && b.start - last.end <= gapMs && b.start - last.start <= spanMs) {
      last.end = Math.max(last.end, b.end)
      last.actions = [...new Set([...last.actions, ...b.actions])].sort((x, y) => x.castT - y.castT)
    } else merged.push({ ...b })
  }
  return merged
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
    if (!p.ours) continue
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
  const from = Math.min(...landed.map((a) => a.castT)) - 1000
  const to = Math.max(...landed.map((a) => a.effectT as number)) + FALL_AFTER_MS
  return kills.some((m) => m.t >= from && m.t <= to && m.by?.kind === 'player' && names.has(m.by.player.name))
}

/** A front: a guild of ours with this many players casting drop skills… */
const FRONT_MIN_PLAYERS = 3
/** …and this share of ours who did (a small guild playing on a bigger one's call is no front of its own). */
const FRONT_SHARE = 0.15

/**
 * Our fronts in an alliance fight (Marcos, 2026-12-16: two guilds of the ally dropping on their own calls, a second
 * apart, read as one drop: its 0 was the other guild's first skill, its order mixed both): each guild with
 * FRONT_MIN_PLAYERS+ of its players casting drop skills and FRONT_SHARE+ of ours. A player of a smaller guild (or
 * none) plays on the front whose casts are nearest theirs; else the biggest. Null with fewer than two fronts: one drop is one
 * drop, as always.
 */
export function frontsOf(ours: MajorAction[], windowMs: number): Map<string, string> | null {
  const own = ours.filter((a) => !a.follows)
  const byGuild = new Map<string, Set<string>>()
  for (const a of own) {
    const g = a.player.guild || ''
    if (!g) continue
    const set = byGuild.get(g) ?? new Set<string>()
    set.add(a.player.name)
    byGuild.set(g, set)
  }
  const players = new Set(own.map((a) => a.player.name)).size
  const fronts = [...byGuild]
    .filter(([, set]) => set.size >= FRONT_MIN_PLAYERS && set.size >= players * FRONT_SHARE)
    .sort((x, y) => y[1].size - x[1].size)
  if (fronts.length < 2) return null
  const out = new Map<string, string>()
  for (const [g, set] of fronts) for (const name of set) out.set(name, g)
  const biggest = (fronts[0] as [string, Set<string>])[0]
  const others = new Set(own.map((a) => a.player.name).filter((n) => !out.has(n)))
  for (const name of others) {
    // each of their casts votes for the front of the nearest cast of a front's player (within the burst window)
    const together = new Map<string, number>()
    for (const a of own) {
      if (a.player.name !== name) continue
      let nearest: { front: string; gap: number } | null = null
      for (const b of own) {
        const front = out.get(b.player.name)
        const gap = Math.abs(b.castT - a.castT)
        if (front && gap <= windowMs && (!nearest || gap < nearest.gap)) nearest = { front, gap }
      }
      if (nearest) together.set(nearest.front, (together.get(nearest.front) ?? 0) + 1)
    }
    const best = [...together].sort((x, y) => y[1] - x[1])[0]
    out.set(name, best ? best[0] : biggest)
  }
  return out
}

/** A few of a front (under FRONT_MIN_PLAYERS) did damage of their own when their skills hit this many enemies… */
const FEW_MIN_ENEMIES = 3

/**
 * Each of our bursts split by front (frontsOf): one drop per front in it, timed from its own first skill. A part with
 * fewer than FRONT_MIN_PLAYERS players is no part of another front's drop (2026-12-16: two of The Rugrats shown in a
 * drop of S L I C E D). When it did damage of its own (a solo bomb, a duo's burst: FEW_MIN_ENEMIES+ enemies hit, or an
 * enemy it downed or killed) it is a phase of its own, `few` (no one judged); else it is left out.
 */
export function splitFronts(found: Burst[], fronts: Map<string, string> | null, kills: Mark[] = []): Burst[] {
  if (!fronts) return found
  const members = new Map<string, Set<string>>()
  for (const [name, front] of fronts) members.set(front, (members.get(front) ?? new Set<string>()).add(name))
  const out: Burst[] = []
  for (const b of found) {
    const parts = new Map<string, MajorAction[]>()
    for (const a of b.actions) {
      const key = fronts.get(a.player.name) ?? ''
      parts.set(key, [...(parts.get(key) ?? []), a])
    }
    const size = (list: MajorAction[]) => new Set(list.filter((a) => !a.follows).map((a) => a.player.name)).size
    const ranked = [...parts].sort((x, y) => size(y[1]) - size(x[1]))
    const [mainKey, mainList] = ranked[0] as [string, MajorAction[]]
    const kept: [string, MajorAction[]][] = [[mainKey, [...mainList]]]
    const few = new Set<string>()
    for (const [key, list] of ranked.slice(1)) {
      if (key && size(list) >= FRONT_MIN_PLAYERS) kept.push([key, list])
      // a player of no front (none mapped) stays with the main drop
      else if (!key) (kept[0] as [string, MajorAction[]])[1].push(...list)
      // another front's few: their own phase when they did damage of their own, else out
      else if (didDamage(list, kills)) {
        kept.push([key, list])
        few.add(key)
      }
    }
    for (const [key, list] of kept) {
      const shaping = list.filter((a) => !a.follows)
      if (!shaping.length) continue
      list.sort((x, y) => x.castT - y.castT)
      out.push({
        side: b.side,
        start: Math.min(...shaping.map((a) => a.castT)),
        end: Math.max(...shaping.map((a) => a.effectT ?? a.castT)),
        actions: list,
        ...(key ? { front: key, members: members.get(key) } : {}),
        ...(few.has(key) ? { few: true as const } : {}),
      })
    }
  }
  return out.sort((x, y) => x.start - y.start)
}

function phase(kind: PhaseKind, ours: Burst | null, theirs: Burst | null): Phase {
  const bursts = [ours, theirs].filter((b): b is Burst => b !== null)
  return {
    kind,
    start: Math.min(...bursts.map((b) => b.start)),
    end: Math.max(...bursts.map((b) => b.end)),
    ours,
    theirs,
    call: null,
    wave: null,
  }
}
