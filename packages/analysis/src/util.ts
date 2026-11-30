// Small helpers shared by the analysis modules.
import { median, type Vec2 } from '@ang/albion'
import type { Hit, World } from './world'

/**
 * A spell of a skill's family: the skill itself or one of its children, named with `_` (FROST_ULTIMATE_EFFECT,
 * DIVINE_JUMP_COOLDOWN_REDUCTION) or `#` (ARROWRAIN#CHANNEL, REFLECTAREA#CHANNEL).
 */
export const inFamily = (spell: string, root: string): boolean =>
  spell === root || (spell.startsWith(root) && (spell[root.length] === '_' || spell[root.length] === '#'))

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

/** Component-wise median: one far-off point does not drag the estimate. */
export const middle = (points: Vec2[]): Vec2 => [median(points.map((p) => p[0])), median(points.map((p) => p[1]))]

const maxHpCache = new WeakMap<World, Map<number, number>>()
/** Max health of each object, from the HP events (computed once per world). */
export function maxHpOf(world: World): Map<number, number> {
  let map = maxHpCache.get(world)
  if (!map) {
    map = new Map()
    for (const e of world.battle.events) if (e.type === 'hitPoints') map.set(e.objectId, e.max)
    maxHpCache.set(world, map)
  }
  return map
}

/** Healing that filled missing health; the rest of h.change is overheal. Unknown health: all of it. */
export function effectiveHeal(h: Hit, maxHp: Map<number, number>): number {
  const max = maxHp.get(h.target)
  const before = h.newHealth != null ? h.newHealth - h.change : null
  return max != null && before != null ? Math.max(0, Math.min(h.change, max - before)) : h.change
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
