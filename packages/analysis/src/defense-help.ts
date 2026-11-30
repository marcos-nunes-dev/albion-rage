// Who helped hold an enemy engage: healing on the other allies (effective and overheal), and the
// support skills each one put on the others (cleanses, runes, shields, buffs, heals), when; and for
// each ally hit, who helped them (for the dead: in the seconds before they died).

import type { GameData } from '@ang/game-data'
import type { Burst } from './phases'
import { between, effectiveHeal, inFamily, maxHpOf } from './util'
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
}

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
  const maxHp = maxHpOf(world)
  const roots = new Map<Player, string[]>()
  // a skill's effects arrive under child spells (HOLYORB_EFFECT…): name them by the loadout spell
  const rootOf = (p: Player, spell: string) => {
    let names = roots.get(p)
    if (!names) {
      names = p.loadout.filter((i) => i > 0).map((i) => gd.spell(i).name)
      roots.set(p, names)
    }
    return names.find((n) => inFamily(spell, n)) ?? spell
  }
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
    else byKey.set(key, { name: from.name, spell, t, healing })
  }

  // healing on another ally
  for (const h of between(world.hits, from, until)) {
    if (h.change <= 0) continue
    const healer = ally(h.causerEntity)
    const target = ally(h.targetEntity)
    if (!healer || !target || healer === target || !victims.has(target.name)) continue
    const done = effectiveHeal(h, maxHp)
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
    const support = helper(caster).support
    const s = support.get(spell) ?? { allies: new Set<string>(), t: c.t }
    s.allies.add(target.name)
    support.set(spell, s)
    if (counts(target.name, c.t)) {
      gotFrom(target.name, caster).spells.add(spell)
      helpAt(target.name, caster, spell, c.t, 0)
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
