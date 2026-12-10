// Who helped hold an enemy engage: healing on the other allies (effective and overheal), and the
// support skills each one put on the others (cleanses, runes, shields, buffs, heals), when; and for
// each ally hit, who helped them (for the dead: in the seconds before they died).

import type { GameData } from '@ang/game-data'
import { positions, trackPositionAt } from './enemy-attack'
import type { Burst } from './phases'
import { between, effectiveHeal, inFamily, loadoutRoot } from './util'
import type { Cast, Hit, Player, World } from './world'

export interface DefenseHelp {
  /** Our players who helped others during the engage, most healing first. */
  helpers: {
    player: Player
    healing: number
    overheal: number
    support: { spell: string; allies: number; t: number }[]
  }[]
  /** Per ally (name): who helped them, most healing first. */
  received: Map<string, { name: string; healing: number; spells: string[] }[]>
  /** Per ally (name): each help in time order — who, with what, when it first came, how much it healed. */
  timeline: Map<string, HelpEvent[]>
}

export interface HelpEvent {
  name: string
  spell: string
  t: number
  healing: number
  /**
   * When the helper's skill had come off cooldown before this use (their previous use + its recast,
   * estimated; cooldown reductions make it earlier). Null = no previous use seen: ready all along.
   */
  readyAt: number | null
  /**
   * When the help could have come at the earliest (the skill ready and the ally already hit), and how
   * far the helper was from the ally then, against the skill's reach (null when a position is unknown).
   */
  earliest: { t: number; distance: number | null; reach: number } | null
}

/** A position seen this close to a moment counts as where the player was. */
const POSITION_MS = 2000
/** Slack over a skill's reach (players move, the ally may step in). */
const REACH_SLACK = 2

/** Casts this close together are one use of a skill (the skill and its children). */
const THIS_USE_MS = 2500

/** An effect showing up on an ally comes from an area cast at most this long before (Guard Rune lasts 5 s, others up to ~10 s). */
const AREA_SOURCE_MS = 12_000
/** A protective effect that showed up this long before the engage started still held it (cast on the way in). */
const PREVENTIVE_MS = 3000

/** Help this long before a death counts as trying to save them. */
const BEFORE_DEATH_MS = 6000

const ally = (e: Hit['causerEntity']): Player | null => (e?.kind === 'player' && e.player.friendly ? e.player : null)

/**
 * `victims`: our players the engage hit or dropped. Help counts only on them: two healers topping
 * each other up during an engage on someone else did not help hold it.
 */
export function defenseHelp(
  burst: Burst,
  world: World,
  gd: GameData,
  until: number,
  deaths: Map<string, number>,
  victims: Set<string>,
): DefenseHelp {
  const from = burst.start - 1000
  // a skill's effects arrive under child spells (HOLYORB_EFFECT…): name them by the loadout spell
  const rootOf = (p: Player, spell: string) => loadoutRoot(gd, p, spell)
  const helps = (spell: string) => gd.spellEffects(spell).helpsAllies
  // for the dead only what came in the seconds before they died
  const counts = (target: string, t: number) => {
    const died = deaths.get(target)
    return died == null || (t <= died && t >= died - BEFORE_DEATH_MS)
  }

  type Helper = { player: Player; healing: number; overheal: number; support: Map<string, { allies: Set<string>; t: number }> }
  const helpers = new Map<Player, Helper>()
  const helper = (p: Player) => {
    let h = helpers.get(p)
    if (!h) {
      h = { player: p, healing: 0, overheal: 0, support: new Map() }
      helpers.set(p, h)
    }
    return h
  }
  const received = new Map<string, Map<string, { name: string; healing: number; spells: Set<string> }>>()
  const gotFrom = (target: string, from: Player) => {
    let byHelper = received.get(target)
    if (!byHelper) {
      byHelper = new Map()
      received.set(target, byHelper)
    }
    let r = byHelper.get(from.name)
    if (!r) {
      r = { name: from.name, healing: 0, spells: new Set() }
      byHelper.set(from.name, r)
    }
    return r
  }

  // the helper's skill came off cooldown at: their previous use of it + its recast (null: no use seen)
  const readyBefore = (helper: Player, spell: string, t: number): number | null => {
    const index = gd.spellIndex(spell)
    const recast = index > 0 ? gd.spell(index).recast * 1000 : 0
    if (!recast) return null
    // the help is when it landed: the latest cast of that skill before it is this very use (a heal
    // that pulses lands seconds after its cast), the previous use is one well before it (a skill casts
    // children at the same instant)
    const uses = (world.spellsByPlayer.get(helper.name) ?? []).filter((c) => c.t <= t && c.spellInfo && inFamily(c.spellInfo.name, spell))
    const own = uses.at(-1)
    if (!own) return null
    const previous = uses.findLast((c) => c.t < own.t - THIS_USE_MS)
    // they used it, so it was ready by then at the latest (cooldown reductions make the estimate long)
    return previous ? Math.min(previous.t + recast, own.t) : null
  }
  // the first time an enemy hurt each ally in the engage
  const firstHit = new Map<string, number>()
  for (const h of between(world.hits, from, until)) {
    if (h.change >= 0 || h.causerEntity?.kind !== 'player' || h.causerEntity.player.friendly) continue
    const target = ally(h.targetEntity)
    if (target && !firstHit.has(target.name)) firstHit.set(target.name, h.t)
  }
  const track = positions(world)
  const earliestHelp = (helper: Player, target: string, spell: string, readyAt: number | null): HelpEvent['earliest'] => {
    const hit = firstHit.get(target)
    if (hit == null) return null
    const t = Math.max(hit, readyAt ?? hit)
    const a = trackPositionAt(track.get(helper.name), t, POSITION_MS, POSITION_MS)
    const b = trackPositionAt(track.get(target), t, POSITION_MS, POSITION_MS)
    // a skill reaches its cast range, or its own area for one cast around the helper
    const reach = Math.max(gd.spellReach(spell)?.range ?? 0, gd.spellArea(spell) ?? 0) + REACH_SLACK
    return { t, distance: a && b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : null, reach }
  }
  // when each help came: one event per helper and skill on each ally (its first time, its healing)
  const timeline = new Map<string, Map<string, HelpEvent>>()
  const helpAt = (target: string, from: Player, spell: string, t: number, healing: number) => {
    let byKey = timeline.get(target)
    if (!byKey) {
      byKey = new Map()
      timeline.set(target, byKey)
    }
    const key = `${from.name}|${spell}`
    const e = byKey.get(key)
    if (e) e.healing += healing
    else {
      const readyAt = readyBefore(from, spell, t)
      byKey.set(key, { name: from.name, spell, t, healing, readyAt, earliest: earliestHelp(from, target, spell, readyAt) })
    }
  }

  // healing on another ally
  for (const h of between(world.hits, from, until)) {
    if (h.change <= 0) continue
    const healer = ally(h.causerEntity)
    const target = ally(h.targetEntity)
    if (!healer || !target || healer === target || !victims.has(target.name)) continue
    const done = effectiveHeal(h)
    const entry = helper(healer)
    entry.healing += done
    entry.overheal += h.change - done
    if (done > 0 && counts(target.name, h.t)) {
      gotFrom(target.name, healer).healing += done
      helpAt(target.name, healer, rootOf(healer, h.spellInfo?.name ?? 'HEAL'), h.t, done)
    }
  }
  // skills applied on another ally (CastHit on a friendly target): cleanses, runes, shields, buffs
  for (const c of world.casts as Cast[]) {
    if (c.t < from || c.t > until || c.kind !== 'hit' || !c.spellInfo) continue
    const caster = ally(c.casterEntity)
    const target = ally(c.targetEntity)
    if (!caster || !target || caster === target || !victims.has(target.name)) continue
    const name = c.spellInfo.name
    if (name === 'AUTO_ATTACK' || name.startsWith('PASSIVE_')) continue
    const spell = rootOf(caster, name)
    // only a skill that helps allies by the game's data (a blink's or a taunt's hit on a friend is no help)
    if (!helps(spell) && !helps(name)) continue
    const support = helper(caster).support
    const s = support.get(spell) ?? { allies: new Set<string>(), t: c.t }
    s.allies.add(target.name)
    support.set(spell, s)
    if (counts(target.name, c.t)) {
      gotFrom(target.name, caster).spells.add(spell)
      helpAt(target.name, caster, spell, c.t, 0)
    }
  }

  // effects of an ally's ground area that showed up on another ally (Guard Rune, Judicator's field…):
  // the game sends no CastHit for them, only the effect on the ally, so the source is the ally's cast of
  // that effect's skill shortly before, the nearest one to where the ally stood
  for (const g of world.gains ?? []) {
    // a preventive area (a Guard Rune before the dive lands) counts from a little before the engage
    if (g.t < burst.start - PREVENTIVE_MS || g.t > until || !g.target.friendly || !victims.has(g.target.name)) continue
    const name = g.spell.name
    if (name.startsWith('PASSIVE_') || name.startsWith('POTION_') || name.startsWith('FOOD_')) continue
    const recent = between(world.casts, g.t - AREA_SOURCE_MS, g.t).filter(
      (c) =>
        (c.kind === 'spell' || c.kind === 'area') &&
        c.spellInfo != null &&
        // the effect is the skill itself (Arcane Protection on one ally) or one of its children (Guard Rune's)
        inFamily(name, c.spellInfo.name),
    )
    // the ally's own skill gave it (their cleanse potion, their own rune): nobody helped them
    if (recent.some((c) => ally(c.casterEntity) === g.target)) continue
    // a skill of another ally that helps allies by the game's data (not two allies drinking the same potion)
    const sources = recent.filter((c) => {
      const caster = ally(c.casterEntity)
      return caster != null && caster !== g.target && helps(c.spellInfo?.name ?? '')
    })
    if (!sources.length) continue
    const at = trackPositionAt(track.get(g.target.name), g.t, POSITION_MS, POSITION_MS)
    const distance = (c: Cast) => (at && c.target ? Math.hypot(c.target[0] - at[0], c.target[1] - at[1]) : Number.POSITIVE_INFINITY)
    const source = sources.reduce((best, c) =>
      distance(c) < distance(best) || (distance(c) === distance(best) && c.t > best.t) ? c : best,
    )
    const caster = ally(source.casterEntity) as Player
    const spell = rootOf(caster, source.spellInfo?.name ?? name)
    const support = helper(caster).support
    const s = support.get(spell) ?? { allies: new Set<string>(), t: g.t }
    s.allies.add(g.target.name)
    support.set(spell, s)
    if (counts(g.target.name, g.t)) {
      gotFrom(g.target.name, caster).spells.add(spell)
      helpAt(g.target.name, caster, spell, g.t, 0)
    }
  }

  return {
    helpers: [...helpers.values()]
      .filter((h) => h.healing > 0 || h.support.size > 0)
      .map((h) => ({
        player: h.player,
        healing: h.healing,
        overheal: h.overheal,
        support: [...h.support].map(([spell, s]) => ({ spell, allies: s.allies.size, t: s.t })).sort((a, b) => a.t - b.t),
      }))
      .sort((a, b) => b.healing - a.healing || b.support.length - a.support.length),
    received: new Map(
      [...received].map(([target, byHelper]) => [
        target,
        [...byHelper.values()]
          .map((r) => ({ name: r.name, healing: r.healing, spells: [...r.spells] }))
          .sort((a, b) => b.healing - a.healing || b.spells.length - a.spells.length),
      ]),
    ),
    timeline: new Map([...timeline].map(([target, byKey]) => [target, [...byKey.values()].sort((a, b) => a.t - b.t)])),
  }
}
