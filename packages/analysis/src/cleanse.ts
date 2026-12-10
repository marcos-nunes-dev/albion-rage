// What cleanses and what purges, read from the game's own data (spells.xml, via the spell tree) instead of
// the skills' names: a cleanse is a skill that puts the game's CLEANSE on allies (it removes crowd control
// and debuffs), or one that removes damage effects from allies; a purge is one that puts the game's purge
// on enemies. The names alone missed Fallen staff's Salvation, the Avalonian helmet's Purifying Smoke
// (a cleanse AND a purge), the Guardian helmet, Locus and others (checked 2026-12-10).

import { inFamily } from './util'
import { type Cast, parentCasts, type World } from './world'

/** The game's cleanse: every skill that cleanses allies applies it (Motivating Cleanse, Purification, Salvation…). */
const CLEANSE_ROOTS = ['CLEANSE']
/** Skills that remove damage effects (burns, bleeds, poisons) from allies without the CLEANSE spell. */
const DAMAGE_CLEANSES = [
  'EMERGENCY_SHIELD', // Elmo de Guardião
  'HOLY_ULTIMATE', // Cajado Corrompido (also applies CLEANSE)
]
/**
 * The game's purges (buffs, shields, movement buffs removed from enemies). Not Sanctify (HOLY_DISPEL): it removes
 * the enemy's ground areas and heals allies, it takes no buff off anyone.
 */
const PURGE_ROOTS = ['PURGE', 'PURGE_BUFFS', 'PURGE_DAMAGESHIELD', 'PURGE_MOVEMENTBUFFS']

/** A skill that cleanses (allies, or its user: Purification, the cleanse potions). inFamily keeps the answers. */
export function isCleanse(spell: string): boolean {
  return (
    /CLEANSE/.test(spell) || CLEANSE_ROOTS.some((root) => inFamily(root, spell)) || DAMAGE_CLEANSES.some((root) => inFamily(spell, root))
  )
}

/** A skill that purges the enemy (Arcane Orb, Purge helmet, Purifying Smoke, Shriek of the Battle Mace…). */
export function isPurge(spell: string): boolean {
  return /PURGE/.test(spell) || PURGE_ROOTS.some((root) => inFamily(root, spell))
}

/**
 * The game puts its cleanse's and purges' work on someone only when there was something to take off: CLEANSE
 * applies CLEANSE_EFFECT if the ally has crowd control or a debuff on, PURGE applies PURGE_EFFECT (and
 * PURGE_BUFFS its _EFFECT…) if the enemy has a buff, a shield, a heal or a movement buff on. Each of these hits
 * is one effective cleanse or purge: one that served.
 */
export const cleansedSomething = (spell: string): boolean => spell === 'CLEANSE_EFFECT'
export const purgedSomething = (spell: string): boolean => /^PURGE(_[A-Z]+)*_EFFECT$/.test(spell)

/**
 * The casts that are a use of their own: a skill's follow-ups (IRONBREAKER_EFFECT after IRONBREAKER,
 * HOLY_ULTIMATE_INVULNERABILITY after HOLY_ULTIMATE) and passive procs (the Fort Sterling cape) are not
 * one more cleanse or purge.
 */
export function ownUses(world: World): Set<Cast> {
  const uses = new Set<Cast>()
  for (const list of world.spellsByPlayer.values()) {
    const parents = parentCasts(list)
    for (const c of list) if (!parents.has(c) && !c.spellInfo?.name.startsWith('PASSIVE_')) uses.add(c)
  }
  return uses
}
