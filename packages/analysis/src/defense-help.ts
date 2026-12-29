// Who helped hold an enemy engage: healing on the other allies (effective and overheal), and the
// support skills each one put on the others (cleanses, runes, shields, buffs, heals), when; and for
// each ally hit, who helped them (for the dead: in the seconds before they died).

import type { GameData } from '@ang/game-data'
import { readyBounds, stageRecast } from './cooldown'
import { positions, trackPositionAt } from './enemy-attack'
import type { Burst } from './phases'
import { skillReach } from './reach'
import { between, consumableFamily, effectiveHeal, inFamily, loadoutRoot, lowerBound } from './util'
import type { Cast, EffectGain, Hit, Player, World } from './world'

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
  /**
   * Per helper (name): every ally of ours they helped in the engage: a heal that landed on a victim, a shield, a
   * cleanse, a buff or a protective area on any ally, hit or not. The helpers' numbers above count only the victims;
   * "did a support help hold it" reads this (an area on the allies the dive did not reach held it all the same:
   * 2026-12-23 audit).
   */
  aided: Map<string, Set<string>>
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
 * A helper's casts of one skill's family, in time order, kept per world: every help of an engage asked
 * for them again, filtering all the helper's casts (55% of a 213-player fight's analysis, 2026-12-10).
 */
const familyUses = new WeakMap<World, Map<string, Cast[]>>()
function usesOf(world: World, helper: Player, spell: string): Cast[] {
  let byKey = familyUses.get(world)
  if (!byKey) {
    byKey = new Map()
    familyUses.set(world, byKey)
  }
  const key = `${helper.name}|${spell}`
  let list = byKey.get(key)
  if (!list) {
    list = (world.spellsByPlayer.get(helper.name) ?? []).filter((c) => c.spellInfo && inFamily(c.spellInfo.name, spell))
    byKey.set(key, list)
  }
  return list
}

/**
 * Our players' area and spell casts (what can put an effect on an ally with no CastHit), per world: by the skill
 * cast, and for each effect seen on an ally the casts of its family (the effect is the skill or one of its
 * children), in the fight's order. Each effect asked for every cast of the 12 s before it, and an inFamily
 * check on each (35% of a big fight's analysis, 2026-12-10): now the family is found once per effect and the
 * window by binary search. Only allies' casts: an enemy's never gives an ally an effect we count.
 */
const areaCasts = new WeakMap<World, { byName: Map<string, number[]>; family: Map<string, Cast[]> }>()
function familyCasts(world: World, effect: string): Cast[] {
  let w = areaCasts.get(world)
  if (!w) {
    const byName = new Map<string, number[]>()
    world.casts.forEach((c, i) => {
      if ((c.kind !== 'spell' && c.kind !== 'area') || c.spellInfo == null || !ally(c.casterEntity)) return
      const list = byName.get(c.spellInfo.name)
      if (list) list.push(i)
      else byName.set(c.spellInfo.name, [i])
    })
    w = { byName, family: new Map() }
    areaCasts.set(world, w)
  }
  let list = w.family.get(effect)
  if (!list) {
    const at: number[] = []
    for (const [name, indexes] of w.byName) if (inFamily(effect, name)) for (const i of indexes) at.push(i)
    // the fight's own order (time, then as the casts came)
    at.sort((a, b) => a - b)
    list = at.map((i) => world.casts[i] as Cast)
    w.family.set(effect, list)
  }
  return list
}

/**
 * Another ally's cast that put `g`, an effect of an ally's skill shown on an ally of ours, on them (a Guard Rune, a
 * Judicator's field, a Force Shield: the game sends no CastHit for them, only the effect on the ally): that ally's cast of
 * the effect's skill shortly before (AREA_SOURCE_MS), the nearest one to where the ally stood. Null: none, or the ally's own
 * skill gave it (their cleanse potion, their own rune), or a skill that helps no ally by the game's data (two allies
 * drinking the same potion). The one reading of "whose area reached them" (the engage's help, a cleanser's own group
 * defensive on the held: evaluate/defense.ts ownCover).
 */
export function helpSource(world: World, gd: GameData, g: EffectGain): Cast | null {
  if (!g.target.friendly) return null
  const name = g.spell.name
  if (name.startsWith('PASSIVE_') || consumableFamily(name)) return null
  // our casts of the effect's skill (itself, like Arcane Protection on one ally, or a parent, like Guard Rune's)
  const recent = between(familyCasts(world, name), g.t - AREA_SOURCE_MS, g.t)
  if (recent.some((c) => ally(c.casterEntity) === g.target)) return null
  const sources = recent.filter((c) => {
    const caster = ally(c.casterEntity)
    return caster != null && caster !== g.target && gd.spellEffects(c.spellInfo?.name ?? '').helpsAllies
  })
  if (!sources.length) return null
  const at = trackPositionAt(positions(world).get(g.target.name), g.t, POSITION_MS, POSITION_MS)
  const distance = (c: Cast) => (at && c.target ? Math.hypot(c.target[0] - at[0], c.target[1] - at[1]) : Number.POSITIVE_INFINITY)
  return sources.reduce((best, c) => (distance(c) < distance(best) || (distance(c) === distance(best) && c.t > best.t) ? c : best))
}

/**
 * `victims`: our players the engage hit or dropped. Healing counts only on them: two healers topping each other up
 * during an engage on someone else did not help hold it. A support skill (shield, cleanse, buff, protective area) on
 * any ally of ours is help all the same (`aided`): put on the allies the dive did not reach, it held them.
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
  const aided = new Map<string, Set<string>>()
  const aid = (from: Player, target: Player) => {
    const set = aided.get(from.name) ?? new Set<string>()
    set.add(target.name)
    aided.set(from.name, set)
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

  // the helper's skill came off cooldown at: their previous use of it, read as every "when was it ready" is
  // (cooldown.ts readyBounds: the server's recalculation, resets, cooldown-rate buffs, stages) (null: no use seen)
  const readyBefore = (helper: Player, spell: string, t: number): number | null => {
    const index = gd.spellIndex(spell)
    const skill = index > 0 ? gd.spell(index) : null
    if (!skill || !stageRecast(gd, skill).recast) return null
    // the help is when it landed: the latest cast of that skill before it is this very use (a heal
    // that pulses lands seconds after its cast), the previous use is one well before it (a skill casts
    // children at the same instant)
    const all = usesOf(world, helper, spell)
    const end = lowerBound(all, t + 1, (c) => c.t)
    const own = all[end - 1]
    if (!own) return null
    let i = end - 2
    while (i >= 0 && (all[i] as Cast).t >= own.t - THIS_USE_MS) i--
    const previous = i >= 0 ? all[i] : undefined
    // they used it, so it was ready by then at the latest (cooldown reductions make the estimate long)
    if (!previous) return null
    const slot = helper.loadout.indexOf(index)
    return Math.min(readyBounds(helper, previous, slot, own.t, world, gd, { spell: skill }).latest, own.t)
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
    const { range, area } = skillReach(gd, spell, 'credit')
    const reach = range + area + REACH_SLACK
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
    if (done > 0) aid(healer, target)
    const entry = helper(healer)
    entry.healing += done
    entry.overheal += h.change - done
    if (done > 0 && counts(target.name, h.t)) {
      gotFrom(target.name, healer).healing += done
      helpAt(target.name, healer, rootOf(healer, h.spellInfo?.name ?? 'HEAL'), h.t, done)
    }
  }
  // skills applied on another ally (CastHit on a friendly target): cleanses, runes, shields, buffs
  for (const c of between(world.casts as Cast[], from, until)) {
    if (c.kind !== 'hit' || !c.spellInfo) continue
    const caster = ally(c.casterEntity)
    const target = ally(c.targetEntity)
    if (!caster || !target || caster === target) continue
    const name = c.spellInfo.name
    if (name === 'AUTO_ATTACK' || name.startsWith('PASSIVE_')) continue
    const spell = rootOf(caster, name)
    // only a skill that helps allies by the game's data (a blink's or a taunt's hit on a friend is no help)
    if (!helps(spell) && !helps(name)) continue
    aid(caster, target)
    if (!victims.has(target.name)) continue
    const support = helper(caster).support
    const s = support.get(spell) ?? { allies: new Set<string>(), t: c.t }
    s.allies.add(target.name)
    support.set(spell, s)
    if (counts(target.name, c.t)) {
      gotFrom(target.name, caster).spells.add(spell)
      helpAt(target.name, caster, spell, c.t, 0)
    }
  }

  // effects of an ally's ground area that showed up on another ally (helpSource)
  // a preventive area (a Guard Rune before the dive lands) counts from a little before the engage
  for (const g of between(world.gains ?? [], burst.start - PREVENTIVE_MS, until)) {
    const source = helpSource(world, gd, g)
    if (!source) continue
    const name = g.spell.name
    const caster = ally(source.casterEntity) as Player
    aid(caster, g.target)
    if (!victims.has(g.target.name)) continue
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
    aided,
  }
}
