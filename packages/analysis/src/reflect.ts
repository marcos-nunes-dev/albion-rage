// The damage the Demon Armor sent back: its skill (Proteção dos Malévolos, REFLECTAREA) channels an aura in which
// allies reflect the enemies' hits (REFLECTAREA_EFFECT), the Demon too (REFLECTAREA#CHANNEL). The game names as its
// causer whoever reflected it (the ally the enemy hit, often the focused tank), never the Demon: the damage is the
// Demon's, found by the Demon of that side whose channel pulsed in the last 6,5 s. In a ZvZ the Demons pop together on
// the drop: then it is theirs together (2026-12-16: about 60% of a 103-player fight's reflect), never an owner made up.

import type { Hit, Player, World } from './world'

const DEMON = 'REFLECTAREA'
/**
 * Its channel pulses (the cast, then REFLECTAREA#CHANNEL 6 s later), each leaving the reflect 6 s on the allies in it:
 * a Demon's aura is on up to this long after its last pulse seen.
 */
const DEMON_WINDOW_MS = 6500

/** Who the reflect is credited to: the Demon, or two or more of that side channeling together, or none seen. */
export type DemonCredit = Player | 'together' | 'unseen'

const isDemonSpell = (name: string) => name === DEMON || name.startsWith(`${DEMON}_`) || name.startsWith(`${DEMON}#`)

/**
 * A Demon Armor's reflect on an enemy player: the damage, the side's player who reflected it and the Demon it is
 * credited to; null for anything else (another reflect, a mob, an ally).
 */
export function demonReflects(world: World): (h: Hit) => { damage: number; reflector: Player; demon: DemonCredit } | null {
  const casts: { t: number; player: Player }[] = []
  for (const [, list] of world.spellsByPlayer)
    for (const c of list)
      if (c.spellInfo && (c.spellInfo.name === DEMON || c.spellInfo.name.startsWith(`${DEMON}#`)) && c.casterEntity?.kind === 'player')
        casts.push({ t: c.t, player: c.casterEntity.player })
  casts.sort((a, b) => a.t - b.t)
  return (h) => {
    if (h.origin !== 'reflect' || h.change >= 0 || !isDemonSpell(h.spellInfo.name)) return null
    if (h.causerEntity?.kind !== 'player' || h.targetEntity?.kind !== 'player') return null
    const reflector = h.causerEntity.player
    if (reflector.friendly === h.targetEntity.player.friendly) return null
    const damage = -h.change
    // the Demon's own reflect (its channel) is its own
    if (h.spellInfo.name.startsWith(`${DEMON}#`)) return { damage, reflector, demon: reflector }
    const on = new Set(
      casts.filter((c) => c.t <= h.t && h.t - c.t <= DEMON_WINDOW_MS && c.player.friendly === reflector.friendly).map((c) => c.player),
    )
    const demon: DemonCredit = on.size === 1 ? ([...on][0] as Player) : on.size > 1 ? 'together' : 'unseen'
    return { damage, reflector, demon }
  }
}
