// How far from the drop a player could still have taken part in it: the drop skill's cast range and
// area, the ground they could cover on foot in the time the drop allows, and their boots (a dash, or
// a speed buff) when the boots were ready. Farther than that, nobody could ask them to drop.

import type { GameData } from '@ang/game-data'
import type { Role } from './comp'
import { type CooldownState, cooldownAt } from './cooldown'
import { dropSpells, type Player, type World } from './world'

/** On-foot run speed in a fight (m/s), no mount: an estimate (heavy armor and slows make it less). */
export const BASE_SPEED_MPS = 5.5

export interface Reach {
  /** Sum of the parts (m). */
  total: number
  /** The drop skill's cast range. */
  skill: number
  /** Its area radius. */
  area: number
  /** Ground covered on foot in `seconds`. */
  walk: number
  /** Gained with the boots (0 when on cooldown or none seen). */
  boots: number
  bootsSpell: string | null
  bootsState: CooldownState | null
  /** Time the drop allowed to get there (s). */
  seconds: number
}

/**
 * How far from its caster a skill lands its effect (m): its cast range and its area, read from the game data's
 * footprint (its own, a child's, a parent's: the area of a cast's _EFFECT was read as none, 2026-12-20 audit). One
 * reading for the drop's reach, the defense's and the help's.
 */
export function skillReach(gd: GameData, spell: string): { range: number; area: number; known: boolean } {
  const range = gd.spellReach(spell)?.range ?? 0
  // its area's radius (its own, a child's, a parent's: gd.spellArea). A drawn line or cone is no radius: a wall 12 m wide
  // and 1.5 m deep, a pull 12 m long; read as one it moved the reach both ways (2026-12-20 review), so it stays out
  const radius = gd.spellArea(spell)
  return { range, area: radius ?? 0, known: radius != null }
}

const SHOES: Pick<Role, 'drop'> = { drop: { slots: ['shoes'], spells: [], any: false } }

export function dropReach(
  p: Player,
  role: Pick<Role, 'drop'>,
  at: number,
  seconds: number,
  world: World,
  gd: GameData,
  coverageMs: number,
): Reach {
  // the player's own skill (a comp's generic name like SHAPESHIFT has no range)
  const own = dropSpells(p, role, gd)
  const spell = own.names[0] ?? own.prefixes[0] ?? null
  const { range: skill, area } = spell ? skillReach(gd, spell) : { range: 0, area: 0 }
  const walk = BASE_SPEED_MPS * seconds

  const bootsSpell = dropSpells(p, SHOES, gd).prefixes[0] ?? null
  const bootsReach = bootsSpell ? gd.spellReach(bootsSpell) : null
  const bootsState = bootsSpell ? cooldownAt(p, SHOES, at, world, gd, coverageMs).state : null
  const usable = bootsReach != null && bootsState !== 'cooldown'
  const boots = !usable ? 0 : bootsReach.dash || BASE_SPEED_MPS * bootsReach.speedBonus * Math.min(seconds, bootsReach.speedSeconds)

  return { total: skill + area + walk + boots, skill, area, walk, boots, bootsSpell, bootsState, seconds }
}
