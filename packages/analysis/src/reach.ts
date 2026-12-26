// How far from the drop a player could still have taken part in it: the drop skill's cast range and
// area, the ground they could cover on foot in the time the drop allows, and their boots (a dash, or
// a speed buff) when the boots were ready. Farther than that, nobody could ask them to drop.

import type { GameData } from '@ang/game-data'
import type { Role } from './comp'
import { heldInPlaceMs } from './control'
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
  /**
   * Gained with the boots (0 when on cooldown or none seen). Blaming, always 0: nobody is asked to use the boots to
   * reach a drop (albion-expert, 2026-12-25); `bootsLeftOut` then says they were there and not counted.
   */
  boots: number
  bootsLeftOut?: true
  bootsSpell: string | null
  bootsState: CooldownState | null
  /** Time the drop allowed to get there (s). */
  seconds: number
  /** Of it, held in place by their CC (s): no walking, no boots then. Absent in older reports. */
  heldS?: number
}

/** A wall's depth past where it stands: a step in, its tips never count as reach. */
const WALL_STEP_METERS = 1.5

/**
 * What a reach is for: crediting (could they have helped, did it reach them: the larger) or blaming ("dava para chegar",
 * "não reagiu": the smaller). Uncertainty never blames (albion-expert, 2026-12-20).
 */
export type ReachUse = 'credit' | 'blame'

/**
 * How far from its caster a skill lands its effect (m): its cast range and its area, read from the game data's
 * footprint (its own, a child's, a parent's: the area of a cast's _EFFECT was read as none, 2026-12-20 audit). One
 * reading for the drop's reach, the defense's and the help's. `area` is what adds to the range for that use.
 */
export function skillReach(gd: GameData, spell: string, use: ReachUse): { range: number; area: number; known: boolean } {
  // cast on themselves (a Demon Armor's aura, a Mist Walker's): its "range" is what the game shows, not where it lands
  const range = gd.spellEffects(spell).targeting === 'self' ? 0 : (gd.spellReach(spell)?.range ?? 0)
  // its area's radius (its own, a child's, a parent's: gd.spellArea; an aura's around its caster)
  const radius = gd.spellArea(spell)
  if (radius != null) return { range, area: radius, known: true }
  // else the shape it draws, forward from where it is cast (albion-expert, 2026-12-20): a line its far end; a wall
  // (wider than deep) its offset and a step, never its tips; a cone its offset and radius. A width is never a reach.
  const shape = gd.spellShape(spell)
  if (!shape) return { range, area: 0, known: false }
  const forward =
    shape.kind === 'circle'
      ? shape.radius
      : shape.kind === 'cone'
        ? shape.offset + shape.radius
        : shape.width > shape.length
          ? shape.offset + WALL_STEP_METERS
          : shape.offset + shape.length
  // a shape drawn where the skill lands after its range (a gauntlet's dash then its cone): whether the two add up is not
  // known. Crediting, they do; blaming, the farther of the two only (2026-12-20: an Impulse Punch's 13 m + 12 m read
  // "dava para chegar" at 35,8 m)
  const area = use === 'credit' ? Math.max(0, forward) : Math.max(0, forward - range)
  return { range, area, known: true }
}

const SHOES: Pick<Role, 'drop'> = { drop: { slots: ['shoes'], spells: [], any: false } }

/**
 * How far from the drop `p` could have taken part in it (m). `use` (skillReach's): blaming ("dava para chegar", "podia
 * parar o engage") reads the smaller skill and never the boots; crediting the larger, with the boots not seen on
 * cooldown (ready, maybe, unknown: uncertainty never blames, but may credit).
 */
export function dropReach(
  p: Player,
  role: Pick<Role, 'drop'>,
  at: number,
  seconds: number,
  world: World,
  gd: GameData,
  coverageMs: number,
  use: ReachUse,
): Reach {
  // the player's own skill (a comp's generic name like SHAPESHIFT has no range)
  const own = dropSpells(p, role, gd)
  const spell = own.names[0] ?? own.prefixes[0] ?? null
  // how far they could have dropped from (blaming: the smaller reading)
  const { range: skill, area } = spell ? skillReach(gd, spell, use) : { range: 0, area: 0 }
  // held in place by their CC (a root, a freeze) part of that time: they walked only the rest, and dashed only if free
  const heldS = Math.min(seconds, heldInPlaceMs(world, p, at, at + seconds * 1000, gd) / 1000)
  const free = seconds - heldS
  const walk = BASE_SPEED_MPS * free

  const bootsSpell = dropSpells(p, SHOES, gd).prefixes[0] ?? null
  const bootsReach = bootsSpell ? gd.spellReach(bootsSpell) : null
  const bootsState = bootsSpell ? cooldownAt(p, SHOES, at, world, gd, coverageMs).state : null
  // the boots when not seen on cooldown and free to dash; blaming, never (a 'maybe'/'unknown' once counted too)
  const usable = bootsReach != null && bootsState !== 'cooldown' && free > 0
  const gain = !usable ? 0 : bootsReach.dash || BASE_SPEED_MPS * bootsReach.speedBonus * Math.min(free, bootsReach.speedSeconds)
  const boots = use === 'credit' ? gain : 0

  return {
    total: skill + area + walk + boots,
    skill,
    area,
    walk,
    boots,
    ...(use === 'blame' && gain > 0 ? { bootsLeftOut: true as const } : {}),
    bootsSpell,
    bootsState,
    seconds,
    ...(heldS > 0 ? { heldS } : {}),
  }
}
