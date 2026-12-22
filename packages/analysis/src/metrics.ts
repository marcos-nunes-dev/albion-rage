// Whole-battle numbers per player. CC is "nominal": the spell's duration from spells.xml for every
// opponent it hit, before diminishing returns / tenacity / cleanses (not visible on the wire yet).

import type { GameData } from '@ang/game-data'
import { mountSpans } from './battle-mounts'
import { ccEnd, ccOfHit, shownAsHit } from './control'
import { type Span, seenTime, shareOf } from './presence'
import { consumableUse, effectiveHeal, loadoutRoot, maxOf } from './util'
import { acrossSides, type Cast, type Entity, type Player, type World } from './world'

/** A KilledPlayer and a Died this close apart about the same victim are one kill. */
const KILL_MATCH_MS = 3000
/** CC hits of one skill on one target this close together are one use (the skill and its effect). */
const CC_SAME_USE_MS = 1000

/**
 * The CC seconds a skill's hit put on an opponent, counted once per use: the data lists every variant of a
 * skill's CC on players (the mobs' left out: game-data player-cc.json; an Arcane Orb's silence counted 3,36 s, the
 * mobs', for 1,68 s until 2026-12-16) and a skill's CC again under its effect, and both arrive as hits.
 * Summed, a Heavy Mace read 197 s of CC in a 2:28 fight (2026-12-10). The longest one counts, once per use of
 * the skill on that target (hits within CC_SAME_USE_MS); a later hit only adds what it holds longer. Feed the
 * hits in time order; one counter per pass.
 */
export function ccHolds(gd: GameData, world: World | null = null): (c: Cast, caster: Player) => { type: string; seconds: number } | null {
  const holds = new Map<string, { t: number; seconds: number }>()
  return (c, caster) => {
    const name = c.spellInfo?.name
    const cc = name ? ccOfHit(gd, name) : null
    if (!name || !cc) return null
    const type = cc.kind
    // credited for what it really held on a player (control.ts ccEnd: an area's end, a cleanse, their own next skill)
    const seconds = (world && c.targetEntity?.kind === 'player' ? ccEnd(world, gd, c, cc.ms, cc.kind) - c.t : cc.ms) / 1000
    const key = `${caster.name}|${c.targetObject}|${loadoutRoot(gd, caster, name)}`
    const before = holds.get(key)
    if (before && c.t - before.t <= CC_SAME_USE_MS) {
      if (seconds <= before.seconds) return null
      const more = seconds - before.seconds
      before.seconds = seconds
      return { type, seconds: more }
    }
    holds.set(key, { t: c.t, seconds })
    return { type, seconds }
  }
}

export interface PlayerMetrics {
  damageToPlayers: number
  damageToMobs: number
  healing: number
  overhealing: number
  damageTaken: number
  /** Damage taken from the other side's players (damageTaken also counts third parties and mobs). */
  damageFromOpponents: number
  reflectTaken: number
  /** Seconds of crowd control applied to opponents, by type (stun, root, silence, knockback…). */
  ccSeconds: Record<string, number>
  ccTotalSeconds: number
  /** Seconds of crowd control the other side's skills put on this player (nominal, like ccTotalSeconds). */
  ccReceivedSeconds: number
  /** Armor / magic resistance reductions applied to opponents. */
  pierceApplications: number
  pierceSeconds: number
  pushesCaused: number
  pushesSuffered: number
  kills: number
  deaths: number
  knockdowns: number
  knockedDown: number
  /** Primary casts (CastSpell) by spell name. */
  spells: Record<string, number>
  potions: number
  foods: number
  mountedSeconds: number
  /** "Visto": share of the fighting in which this player was alive and some recorder saw them (presence.ts seenShare). */
  coverage: number
  /** Its time (presence.ts seenTime): alive in the fighting, and of it seen, in seconds. Absent in older reports. */
  aliveSeconds?: number
  seenSeconds?: number
}

/**
 * `fight`: when the sides were fighting (breakdown.ts fightWindows). Coverage is the part of it each player
 * was alive and seen in (presence.ts): over the recordings' whole stay in the map (a recorder may enter 10
 * min before the fight) every player read as "barely seen" (35%, 2026-12-04), and a dead player is not unseen.
 */
export function computeMetrics(
  world: World,
  gd: GameData,
  coverageWindowMs: number,
  fight: Span[] | null = null,
): Map<string, PlayerMetrics> {
  const out = accumulate(world, gd, () => 0).get(0) ?? new Map<string, PlayerMetrics>()
  const get = (p: Player): PlayerMetrics => {
    let m = out.get(p.name)
    if (!m) {
      m = empty()
      out.set(p.name, m)
    }
    return m
  }
  // world.ts mountSpans: the same "montado" as the verdicts and the player's page
  for (const name of world.mounts.keys()) {
    const p = world.players.get(name)
    if (!p) continue
    get(p).mountedSeconds = mountSpans(world, name).reduce((n, [a, b]) => n + b - a, 0) / 1000
  }

  const within: Span[] = fight?.length ? fight : [[world.battle.start, world.battle.end]]
  for (const p of world.players.values()) {
    const m = get(p)
    const time = seenTime(world, p, within, coverageWindowMs)
    m.coverage = shareOf(time)
    m.aliveSeconds = time.aliveS
    m.seenSeconds = time.seenS
  }
  return out
}

/** The numbers each player did in each time slice (instant events: damage, healing, CC, casts, kills…). */
export function computeMetricSeries(world: World, gd: GameData, sliceMs: number): Map<number, Map<string, PlayerMetrics>> {
  return accumulate(world, gd, (t) => Math.max(0, Math.floor((t - world.battle.start) / sliceMs)))
}

/** Instant events of the battle, counted per player in the slot `slot(t)` of each. */
function accumulate(world: World, gd: GameData, slot: (t: number) => number): Map<number, Map<string, PlayerMetrics>> {
  const slots = new Map<number, Map<string, PlayerMetrics>>()
  let at = 0
  const get = (p: Player): PlayerMetrics => {
    let out = slots.get(at)
    if (!out) {
      out = new Map()
      slots.set(at, out)
    }
    let m = out.get(p.name)
    if (!m) {
      m = empty()
      out.set(p.name, m)
    }
    return m
  }
  const asPlayer = (e: Entity | null): Player | null => (e?.kind === 'player' ? e.player : null)
  const opponents = (a: Player, b: Entity | null) => {
    const other = asPlayer(b)
    return other != null && other.friendly !== a.friendly
  }

  for (const h of world.hits) {
    at = slot(h.t)
    const causer = asPlayer(h.causerEntity)
    const target = asPlayer(h.targetEntity)
    if (h.change < 0) {
      if (causer && h.origin !== 'reflect') {
        if (target && opponents(causer, h.targetEntity)) get(causer).damageToPlayers += -h.change
        else if (h.targetEntity?.kind === 'mob') get(causer).damageToMobs += -h.change
      }
      if (target) {
        get(target).damageTaken += -h.change
        if (h.origin === 'reflect') get(target).reflectTaken += -h.change
        if (causer && opponents(target, h.causerEntity)) get(target).damageFromOpponents += -h.change
      }
    } else if (h.change > 0 && causer) {
      const effective = effectiveHeal(h)
      get(causer).healing += effective
      get(causer).overhealing += h.change - effective
    }
  }

  const ccHold = ccHolds(gd, world)
  for (const c of world.casts) {
    at = slot(c.t)
    const caster = asPlayer(c.casterEntity)
    if (!caster || !c.spellInfo) continue
    if (c.kind === 'spell' && (c.seq == null || c.seq > 0)) {
      const m = get(caster)
      m.spells[c.spellInfo.name] = (m.spells[c.spellInfo.name] ?? 0) + 1
      const use = consumableUse(c.spellInfo.name)
      if (use === 'potion') m.potions++
      if (use === 'food') m.foods++
    }
    if (c.kind === 'hit' && opponents(caster, c.targetEntity)) {
      const effects = gd.spellEffects(c.spellInfo.name)
      const m = get(caster)
      const held = ccHold(c, caster)
      if (held) {
        m.ccSeconds[held.type] = (m.ccSeconds[held.type] ?? 0) + held.seconds
        m.ccTotalSeconds += held.seconds
      }
      const target = asPlayer(c.targetEntity)
      if (target && held) get(target).ccReceivedSeconds += held.seconds
      if (effects.pierce.length) {
        m.pierceApplications++
        m.pierceSeconds += maxOf(effects.pierce.map((x) => x[2]))
      }
    }
  }

  // the CC the game only showed on an opponent (control.ts ccShownOn: a conditional root or stun no hit tells), credited
  // for its sure part (shown to the last snapshot that still had it), cut like a hit's (ccEnd)
  for (const s of world.ccShown ?? []) {
    if (!s.by || s.by.friendly === s.target.friendly) continue
    const cc = ccOfHit(gd, s.spell.name)
    if (!cc || s.sure <= s.t) continue
    const seconds = (ccEnd(world, gd, shownAsHit(s), s.sure - s.t, cc.kind) - s.t) / 1000
    if (seconds <= 0) continue
    at = slot(s.t)
    const m = get(s.by)
    m.ccSeconds[cc.kind] = (m.ccSeconds[cc.kind] ?? 0) + seconds
    m.ccTotalSeconds += seconds
    get(s.target).ccReceivedSeconds += seconds
  }

  for (const push of world.pushes) {
    at = slot(push.t)
    const caster = asPlayer(push.casterEntity)
    const moved = asPlayer(push.movedEntity)
    if (caster && moved && caster.friendly !== moved.friendly) get(caster).pushesCaused++
    if (moved && (!caster || caster.friendly !== moved.friendly)) get(moved).pushesSuffered++
  }

  // each victim's death times: a kill is matched to its Died event without scanning every mark
  const deathsOf = new Map<string, number[]>()
  for (const m of world.marks) {
    if (m.type !== 'death') continue
    const list = deathsOf.get(m.victimName)
    if (list) list.push(m.t)
    else deathsOf.set(m.victimName, [m.t])
  }

  for (const mark of world.marks) {
    at = slot(mark.t)
    const victim = asPlayer(mark.victim) ?? world.players.get(mark.victimName) ?? null
    const by = asPlayer(mark.by) ?? (mark.byName ? (world.players.get(mark.byName) ?? null) : null)
    // a kill or a knockdown is credited across the sides only: an enemy downing another enemy (a third party) is no kill
    // of "eles" in our fight (Marcos, 2026-12-22); the victim's death still counts (every death the recordings saw)
    const credit = by != null && by !== victim && acrossSides(by, victim)
    if (mark.type === 'knockdown') {
      if (victim) get(victim).knockedDown++
      if (credit && by) get(by).knockdowns++
    } else if (mark.type === 'kill') {
      // The Died event names the killer too (and is the one a real session had): count the kill once.
      const died = deathsOf.get(mark.victimName)?.some((t) => Math.abs(t - mark.t) < KILL_MATCH_MS) ?? false
      if (credit && by && !died) get(by).kills++
    } else {
      if (victim) get(victim).deaths++
      if (credit && by) get(by).kills++
    }
  }

  return slots
}

function empty(): PlayerMetrics {
  return {
    damageToPlayers: 0,
    damageToMobs: 0,
    healing: 0,
    overhealing: 0,
    damageTaken: 0,
    damageFromOpponents: 0,
    reflectTaken: 0,
    ccSeconds: {},
    ccTotalSeconds: 0,
    ccReceivedSeconds: 0,
    pierceApplications: 0,
    pierceSeconds: 0,
    pushesCaused: 0,
    pushesSuffered: 0,
    kills: 0,
    deaths: 0,
    knockdowns: 0,
    knockedDown: 0,
    spells: {},
    potions: 0,
    foods: 0,
    mountedSeconds: 0,
    coverage: 0,
  }
}
