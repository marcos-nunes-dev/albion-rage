// Small helpers shared by the analysis modules.
import { median, type Vec2 } from '@ang/albion'
import type { GameData, SpellShape } from '@ang/game-data'
import { SLOTS } from './comp'
import type { Hit, Player, World } from './world'

/** Named after the skill: FROST_ULTIMATE_EFFECT, DIVINE_JUMP_COOLDOWN_REDUCTION, ARROWRAIN#CHANNEL. */
export const namedAfter = (spell: string, root: string): boolean =>
  spell === root || (spell.startsWith(root) && (spell[root.length] === '_' || spell[root.length] === '#'))

/** How far up the game's tree a spell is followed (skill → area → its pulse → the damage is 3). */
const TREE_DEPTH = 4
/** The game data's tree of which spell sets off which (useSpellTree), and the answers so far. */
let parentsOf: ((spell: string) => string[]) | null = null
/** By root, then by spell: no key string built per call (inFamily runs millions of times in a big fight). */
const descends = new Map<string, Map<string, boolean>>()
/** The game data's forms (formOf: a shapeshifter's E for each form spell), and the answers so far. */
let formOfSpell: ((spell: string) => string | null) | null = null
const formOwners = new Map<string, string | null>()
/** The game data's spell names by index (a loadout's skills, for ofSkill). */
let spellNameOf: ((index: number) => string) | null = null

/**
 * The game's tree for inFamily, from the game data in use (buildWorld sets it: one game data at a time).
 * Without it, only the names tell a skill's family.
 */
export function useSpellTree(gd: Pick<GameData, 'spellParents'> & Partial<Pick<GameData, 'formOf' | 'spell'>>): void {
  spellNameOf = gd.spell ? (i) => (gd.spell as GameData['spell'])(i).name : null
  if (parentsOf === gd.spellParents && formOfSpell === (gd.formOf ?? null)) return
  parentsOf = gd.spellParents
  formOfSpell = gd.formOf ?? null
  descends.clear()
  formOwners.clear()
}

/**
 * The transforming skill (a shapeshifter's E) whose form a spell, or the spell that set it off, belongs to: the
 * Lightcaller's AVALON_EAGLE_AIR_STRIKE_HIT -> SHAPESHIFT_AVALONIAN_EAGLE. Not inFamily: a form spell is no effect
 * of the E (its own casts and recast), only the slot it is used from; null for any other spell.
 */
export function formOwner(spell: string): string | null {
  if (!formOfSpell) return null
  let known = formOwners.get(spell)
  if (known === undefined) {
    known = formUp(spell.split('#')[0] as string, TREE_DEPTH, new Set())
    formOwners.set(spell, known)
  }
  return known
}

/** The forms up the tree from a spell: one when every branch that reaches a form reaches the same one. */
function formUp(spell: string, depth: number, seen: Set<string>): string | null {
  const forms = new Set<string>()
  const walk = (name: string, left: number) => {
    const own = formOfSpell?.(name) ?? null
    if (own) {
      forms.add(own)
      return
    }
    if (left === 0 || seen.has(name) || !parentsOf) return
    seen.add(name)
    for (const parent of parentsOf(name)) walk(parent, left - 1)
  }
  walk(spell, depth)
  // a stack or immunity many skills set off (SHAPE_FEROCITY_STACK, in every form) belongs to none of them
  return forms.size === 1 ? ([...forms][0] as string) : null
}

/**
 * A spell of a skill's family: the skill itself or one of its children, named after it (FROST_ULTIMATE_EFFECT,
 * ARROWRAIN#CHANNEL) or set off by it in the game's tree, whatever their names (the Cursed staff's skeleton
 * CURSE_SKELETON_BARF_FDHR hurts through CURSE_SKELETON_BARF_DAMAGE_FDHR, its Q through CURSEDOT_EFFECT).
 */
/**
 * A hit of `spell` at `t` is one of `skill`'s (inFamily). One named after another of the player's skills (the bow's W
 * proc BURNINGARROWS_EFFECT, which rides the Q's and the E's arrows; the game's tree hangs it under both) rides the last
 * of the two the player fired before it: `skill`'s only when that was `skill`. 2026-12-21 audit: the proc on the Q's
 * arrow counted as the E's hits and use.
 */
/**
 * How much later a cast's CastSpell event can arrive than its first hit: a charged or channelled skill's CastHit comes
 * with its end (finished), ~60 ms before the CastSpell (IMPULSE_PUNCH, CURSEULTIMATE in the 2026-12-22 data).
 */
export const CAST_EVENT_LAG_MS = 150
/** A proc rides a use of a skill only this long after its cast (a channel like Arrow Rain keeps landing). */
const PROC_OWNER_MS = 4000

export function ofSkill(
  p: Pick<Player, 'loadout' | 'name'>,
  spell: string,
  skill: string,
  world: Pick<World, 'spellsByPlayer'>,
  t: number,
): boolean {
  if (!inFamily(spell, skill)) return false
  if (namedAfter(spell, skill) || !spellNameOf) return true
  const nameOf = spellNameOf
  const loadout = p.loadout.map((i) => (i > 0 ? nameOf(i) : ''))
  if (!loadout.some((n) => n && n !== skill && namedAfter(spell, n))) return true
  // every other skill of theirs the proc rides (the one it is named after, and those whose tree holds it: the Q's arrow
  // carries the W's proc too; 2026-12-22 audit, the proc on the Q after an Arrow Rain read as the Rain's)
  const carriers = loadout.filter((n) => n && n !== skill && inFamily(spell, n))
  const casts = world.spellsByPlayer.get(p.name) ?? []
  // (a cast's CastSpell event can arrive a moment after its first hit: CAST_EVENT_LAG_MS)
  const last = (root: string) =>
    casts.findLast((c) => c.t <= t + CAST_EVENT_LAG_MS && c.spellInfo != null && namedAfter(c.spellInfo.name, root))?.t ??
    Number.NEGATIVE_INFINITY
  const mine = last(skill)
  // no use of the skill seen in the moments before it (its hits' span): a proc proves no use of it (it rides an
  // auto-attack as well: 2026-12-22 audit, a W proc on an auto-attack made a phantom Arrow Rain)
  if (t - mine > PROC_OWNER_MS) return false
  return mine > maxOf(carriers.map(last))
}

/**
 * An effect the game data puts on mobs (spells.xml target="enemymobs": the Arcane Orb's ARCANEORB2_SILENCE_MOBS, 3.36 s,
 * twice the players' 1.68 s). The game showed it on players too (2026-12-24 audit), for how long it held them unknown: it
 * may excuse whoever it was on, never make a cleanse owed (uncertainty never blames).
 */
export function mobOnlyEffect(spell: string): boolean {
  return /_MOBS?$/.test(spell)
}

export function inFamily(spell: string, root: string): boolean {
  if (namedAfter(spell, root)) return true
  if (!parentsOf) return false
  let byRoot = descends.get(root)
  if (!byRoot) {
    byRoot = new Map()
    descends.set(root, byRoot)
  }
  let known = byRoot.get(spell)
  if (known == null) {
    known = upTree(spell.split('#')[0] as string, root, TREE_DEPTH, new Set())
    byRoot.set(spell, known)
  }
  return known
}

function upTree(spell: string, root: string, depth: number, seen: Set<string>): boolean {
  if (depth === 0 || seen.has(spell) || !parentsOf) return false
  seen.add(spell)
  for (const parent of parentsOf(spell)) if (namedAfter(parent, root) || upTree(parent, root, depth - 1, seen)) return true
  return false
}

/** Index of the first item whose key is >= x (items sorted by that key). */
export function lowerBound<T>(items: readonly T[], x: number, key: (item: T) => number): number {
  let lo = 0
  let hi = items.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (key(items[mid] as T) < x) lo = mid + 1
    else hi = mid
  }
  return lo
}

/** Index of the first event at or after t (events in time order). */
export const firstAt = (events: readonly { t: number }[], t: number): number => lowerBound(events, t, (e) => e.t)

/** The events from `from` to `to` (inclusive), by binary search: a phase reads its seconds, not the whole fight. */
export const between = <T extends { t: number }>(events: readonly T[], from: number, to: number): readonly T[] =>
  events.slice(firstAt(events, from), firstAt(events, to + 1))

/** Whether any time in `times` (sorted) falls from `from` to `to`, by binary search. */
export function anyBetween(times: readonly number[], from: number, to: number): boolean {
  const i = lowerBound(times, from, (t) => t)
  return i < times.length && (times[i] as number) <= to
}

/** Component-wise median: one far-off point does not drag the estimate. */
export const middle = (points: Vec2[]): Vec2 => [median(points.map((p) => p[0])), median(points.map((p) => p[1]))]

/** Health below this share is "low": the low-health note and the Brawl tab's near kills. */
export const LOW_HP = 0.3

/**
 * A potion that gives health back when drunk (Healing, Gigantify): the one a player low on health is
 * expected to drink. A Cleanse, Resistance or Energy potion in the slot is not for that.
 */
export const isHealthPotion = (spell: string | null | undefined): boolean => !!spell && /^POTION_(HEAL|MAXHP)(_|$)/.test(spell)

/** The share of the healing that went on full health: overheal / (effective + overheal), 0 with no healing. */
export const overhealShare = (healing: number, overheal: number): number => (healing + overheal > 0 ? overheal / (healing + overheal) : 0)

/** Healing that filled missing health (worked out once, in buildWorld); the rest of h.change is overheal. */
export const effectiveHeal = (h: Hit): number => h.healed

/** A potion's or a food's spell, its own effects included (POTION_TORNADO_EFFECT_P5 is the tornado potion's). */
export function consumableFamily(spell: string): 'potion' | 'food' | null {
  if (spell.startsWith('POTION_')) return 'potion'
  if (spell.startsWith('FOOD_') || spell.startsWith('MEAL_')) return 'food'
  return null
}

/**
 * Drinking a potion or eating a food: the consumable's own cast (…_P<tier>), never one of the effects it
 * sets off (…_EFFECT_P5, …_P1_SLOW), which would count one potion twice.
 */
export function consumableUse(spell: string): 'potion' | 'food' | null {
  const family = consumableFamily(spell)
  return family && /_P\d+$/.test(spell) && !/_(EFFECT|DEBUFF)(_|$)/.test(spell) ? family : null
}

const damagingCache = new WeakMap<World, Set<string>>()
/** A skill seen doing damage at least once in the fight (under its own name or a child's, e.g. X_EFFECT). */
export function damages(world: World, spell: string): boolean {
  let names = damagingCache.get(world)
  if (!names) {
    names = new Set()
    for (const h of world.hits) if (h.change < 0 && h.spellInfo) names.add(h.spellInfo.name)
    damagingCache.set(world, names)
  }
  if (names.has(spell)) return true
  for (const n of names) if (inFamily(n, spell)) return true
  return false
}

/**
 * Where a skill's area was (see DropUse.at): its shape, the aim (cursor) and the caster's position.
 * `dash`: a jump or dash moves the caster up to this far toward the aim before its area lands, so an
 * area "around the caster" is around where they landed (Aftershock: a 10 m leap, then 4 m around).
 */
export function areaCenter(shape: SpellShape | null, aim: Vec2 | null, from: Vec2 | null, dash = 0): Vec2 | null {
  if (!aim) return from && shape?.kind === 'circle' && shape.atCaster ? from : null
  if (!shape) return aim
  if (shape.kind === 'circle') return shape.atCaster && from ? landing(from, aim, dash) : aim
  if (!from) return aim
  const dx = aim[0] - from[0]
  const dy = aim[1] - from[1]
  const len = Math.hypot(dx, dy)
  if (len < 0.1) return from
  const along = shape.offset + (shape.kind === 'cone' ? (shape.inner + shape.radius) / 2 : shape.length / 2)
  return [from[0] + (dx / len) * along, from[1] + (dy / len) * along]
}

/** Where a dash of up to `dash` m from `from` toward `aim` ends (no dash: where it started). */
function landing(from: Vec2, aim: Vec2, dash: number): Vec2 {
  const dx = aim[0] - from[0]
  const dy = aim[1] - from[1]
  const len = Math.hypot(dx, dy)
  if (dash <= 0 || len < 0.1) return from
  const k = Math.min(len, dash) / len
  return [from[0] + dx * k, from[1] + dy * k]
}

/** A child named with a part inside its parent's name: CURSE_SKELETON_BARF_DAMAGE_FDHR of CURSE_SKELETON_BARF_FDHR. */
function infix(spell: string, parent: string): boolean {
  const cut = parent.lastIndexOf('_')
  if (cut <= 0 || parent.indexOf('_') === cut) return false
  return spell.startsWith(`${parent.slice(0, cut)}_`) && spell.endsWith(parent.slice(cut))
}

const loadoutNames = new WeakMap<Player, string[]>()
/**
 * The loadout skill a spell belongs to: a skill's damage, CC and effects arrive under child spells
 * (FLAMEPILLAR_EFFECT, CHARGE_ROOT_EFFECT, BLADE_AREA_EFFECT3…), named here by the skill the player used. A
 * form's spells keep their own name (the eagle's Judgment is its own use); their slot is the transform's (formOwner).
 * One rule for every part of the report (five copies disagreed on the child named inside its parent's
 * name). The loadout's names are read once per player.
 */
export function loadoutRoot(gd: GameData, p: Player | null, spell: string): string {
  if (!p) return spell
  let names = loadoutNames.get(p)
  if (!names) {
    names = p.loadout.filter((i) => i > 0).map((i) => gd.spell(i).name)
    loadoutNames.set(p, names)
  }
  return loadoutOwner(names, spell, (p.loadout[SLOTS.E] ?? 0) > 0 ? gd.spell(p.loadout[SLOTS.E] as number).name : null) ?? spell
}

/**
 * Which of a loadout's skills a spell belongs to. The one it is named after wins (the longest name): BURNINGARROWS_EFFECT
 * is the W's proc though the game's tree also hangs it under the E's arrow (2026-12-21 audit: a W proc on the Q read as
 * the E). Else the skills whose tree holds it: one is it; several (a shared effect) are never the E's while another
 * holds it too (`e`: the E's name). Else a child named inside the skill's name. Null when none.
 */
export function loadoutOwner(names: readonly string[], spell: string, e: string | null = null): string | null {
  let named: string | null = null
  for (const n of names) if (namedAfter(spell, n) && (!named || n.length > named.length)) named = n
  if (named) return named
  const family = names.filter((n) => inFamily(spell, n))
  if (family.length > 1) return family.find((n) => n !== e) ?? (family[0] as string)
  return family[0] ?? names.find((n) => infix(spell, n)) ?? null
}

/**
 * Math.max(...xs) without the spread: a spread over a recording-sized array (a crafted upload) overflows the call
 * stack. Same results: -Infinity when empty, NaN when any is NaN, +0 over -0.
 */
export function maxOf(xs: Iterable<number>): number {
  let m = Number.NEGATIVE_INFINITY
  for (const x of xs) {
    if (Number.isNaN(x)) return Number.NaN
    if (x > m || (x === 0 && m === 0 && Object.is(m, -0))) m = x
  }
  return m
}

/** Math.min(...xs) without the spread (maxOf): Infinity when empty, NaN when any is NaN, -0 under +0. */
export function minOf(xs: Iterable<number>): number {
  let m = Number.POSITIVE_INFINITY
  for (const x of xs) {
    if (Number.isNaN(x)) return Number.NaN
    if (x < m || (x === 0 && m === 0 && Object.is(x, -0))) m = x
  }
  return m
}

/** A stage's suffix: _MULTI (the 2nd stage when no number: BLOOD_BLADE_MULTI, HOLYSHIELD_MULTI), _MULTI2, _MULTI_2. */
export const STAGE = /_MULTI_?(\d*)$/

/** The first stage's name of a multi-stage skill (BLOOD_BLADE for BLOOD_BLADE_MULTI2), else the name itself. */
export function stageRoot(name: string): string {
  return name.replace(STAGE, '')
}
