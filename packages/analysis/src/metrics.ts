// Whole-battle numbers per player. CC is "nominal": the spell's duration from spells.xml for every
// opponent it hit, before diminishing returns / tenacity / cleanses (not visible on the wire yet).

import type { GameData } from '@ang/game-data'
import { effectiveHeal, loadoutRoot } from './util'
import type { Cast, Entity, Player, World } from './world'

/** A KilledPlayer and a Died this close apart about the same victim are one kill. */
const KILL_MATCH_MS = 3000
/** CC hits of one skill on one target this close together are one use (the skill and its effect). */
const CC_SAME_USE_MS = 1000

/**
 * The CC seconds a skill's hit put on an opponent, counted once per use: the data lists every variant of a
 * skill's CC (a root of 2.56 s and of 5.11 s) and a skill's CC again under its effect, and both arrive as hits.
 * Summed, a Heavy Mace read 197 s of CC in a 2:28 fight (2026-12-10). The longest one counts, once per use of
 * the skill on that target (hits within CC_SAME_USE_MS); a later hit only adds what it holds longer. Feed the
 * hits in time order; one counter per pass.
 */
export function ccHolds(gd: GameData): (c: Cast, caster: Player) => { type: string; seconds: number } | null {
  const holds = new Map<string, { t: number; seconds: number }>()
  return (c, caster) => {
    const name = c.spellInfo?.name
    const cc = name ? gd.spellEffects(name).cc : []
    if (!name || !cc.length) return null
    const [type, seconds] = cc.reduce((a, b) => (b[1] > a[1] ? b : a))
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
  /** Share of the battle during which some recorder saw this player. */
  coverage: number
}

/**
 * `fight`: when the fighting was (first engagement to last). Coverage is the part of it each player was
 * seen in: over the recordings' whole stay in the map (a recorder may enter 10 min before the fight)
 * every player read as "barely seen" (35%, 2026-12-04).
 */
export function computeMetrics(
  world: World,
  gd: GameData,
  coverageWindowMs: number,
  fight: [number, number] | null = null,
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
  for (const [name, changes] of world.mounts) {
    const p = world.players.get(name)
    if (!p) continue
    let since: number | null = null
    let total = 0
    for (const c of changes) {
      if (c.mounted && since == null) since = c.t
      else if (!c.mounted && since != null) {
        total += c.t - since
        since = null
      }
    }
    if (since != null) total += world.battle.end - since
    get(p).mountedSeconds = total / 1000
  }

  const [from, to] = fight ?? [world.battle.start, world.battle.end]
  const duration = Math.max(1, to - from)
  for (const p of world.players.values()) {
    const m = get(p)
    // a recorder always sees itself
    m.coverage = p.recorder != null ? 1 : coveredTime(p.seen, coverageWindowMs, from, to) / duration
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

  const ccHold = ccHolds(gd)
  for (const c of world.casts) {
    at = slot(c.t)
    const caster = asPlayer(c.casterEntity)
    if (!caster || !c.spellInfo) continue
    if (c.kind === 'spell' && (c.seq == null || c.seq > 0)) {
      const m = get(caster)
      m.spells[c.spellInfo.name] = (m.spells[c.spellInfo.name] ?? 0) + 1
      if (c.spellInfo.name.startsWith('POTION_')) m.potions++
      if (c.spellInfo.name.startsWith('FOOD_') || c.spellInfo.name.startsWith('MEAL_')) m.foods++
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
        m.pierceSeconds += Math.max(...effects.pierce.map((x) => x[2]))
      }
    }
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
    if (mark.type === 'knockdown') {
      if (victim) get(victim).knockedDown++
      if (by) get(by).knockdowns++
    } else if (mark.type === 'kill') {
      // The Died event names the killer too (and is the one a real session had): count the kill once.
      const died = deathsOf.get(mark.victimName)?.some((t) => Math.abs(t - mark.t) < KILL_MATCH_MS) ?? false
      if (by && !died) get(by).kills++
    } else {
      if (victim) get(victim).deaths++
      if (by && by !== victim) get(by).kills++
    }
  }

  return slots
}

/** Length of the union of [t - window, t + window] around each sighting, clipped to the battle. */
function coveredTime(seen: number[], window: number, start: number, end: number): number {
  let total = 0
  let from: number | null = null
  let to = 0
  for (const t of seen) {
    const a = Math.max(start, t - window)
    const b = Math.min(end, t + window)
    // seen outside the span (before the fighting began, or after it)
    if (b <= a) continue
    if (from == null) {
      from = a
      to = b
    } else if (a <= to) to = Math.max(to, b)
    else {
      total += to - from
      from = a
      to = b
    }
  }
  if (from != null) total += to - from
  return total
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
