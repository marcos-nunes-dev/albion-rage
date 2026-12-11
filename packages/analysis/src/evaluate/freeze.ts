// The Great Arcane's Time Freeze: the enemies it holds turn invulnerable for its stun. On the divers of their
// engage it is a defense; on the enemies of our drop it is the drop's set-up when our big skills land as they
// thaw (a Meteor timed to its end), and an error only when our drop skills land on them while frozen.

import type { GameData } from '@ang/game-data'
import { between, inFamily } from '../util'
import type { Player, World } from '../world'

/** Skills that make the enemies they hold invulnerable (root spell names). */
export const FREEZES_ENEMIES = ['TIME_FREEZE']

/** The freeze's stun when the game data does not tell it. */
const FREEZE_MS = 2500
/** A hit this close before the thaw is the thaw (tick jitter), not a hit on a frozen enemy. */
const THAW_SLACK_MS = 150
/** Our skills landing on the frozen up to this long after they thawed were timed to it: the drop's set-up. */
export const FREEZE_SET_UP_MS = 1000
/** The frozen were hitting us this long before the freeze… */
const DEFENSE_LOOKBACK_MS = 3000
/** …for at least this much damage: the freeze stopped their engage (a defense, not part of our drop). */
const DEFENSE_DAMAGE = 500

export interface FreezeUse {
  spell: string
  /** Its first landing on an enemy. */
  t: number
  /** When the last of them thawed. */
  end: number
  /** The enemies it held and when. */
  frozen: Map<string, number>
  /** Our players whose drop skills landed on the frozen while they were frozen (wasted on invulnerable enemies). */
  wasted: Set<string>
  /** Our players whose drop skills landed on the frozen as they thawed: the combo it set up (first landing each). */
  setUp: Map<string, number>
  /** Damage the frozen did to us in the seconds before: their engage, frozen. */
  theirDamage: number
}

/** Whether a freeze stopped the enemies that were hitting us (a defense). */
export const defensiveFreeze = (use: FreezeUse): boolean => use.theirDamage >= DEFENSE_DAMAGE

/**
 * A freeze `caster` landed on enemy players between from and to (its first one), and what our side did to the
 * frozen around it. `dropSkill(player, spell)`: whether a hit of an ally of ours is one of their drop skills.
 */
export function freezeUse(
  world: World,
  gd: GameData,
  caster: Player,
  from: number,
  to: number,
  dropSkill: (player: Player, spell: string) => boolean,
): FreezeUse | null {
  let spell: string | null = null
  const frozen = new Map<string, number>()
  for (const c of between(world.casts, from, to)) {
    if (c.kind !== 'hit' || !c.spellInfo || c.casterEntity?.kind !== 'player' || c.casterEntity.player.name !== caster.name) continue
    if (c.targetEntity?.kind !== 'player' || c.targetEntity.player.friendly === caster.friendly) continue
    const root = FREEZES_ENEMIES.find((f) => inFamily(c.spellInfo?.name ?? '', f))
    if (!root) continue
    // one freeze: the casts of its first landing (a second one is another use)
    const first = frozen.size ? Math.min(...frozen.values()) : c.t
    if (c.t - first > FREEZE_SET_UP_MS) break
    spell ??= root
    if (!frozen.has(c.targetEntity.player.name)) frozen.set(c.targetEntity.player.name, c.t)
  }
  if (!spell) return null
  const ms = Math.max(0, ...gd.spellEffects(spell).cc.map(([, s]) => s * 1000)) || FREEZE_MS
  const t = Math.min(...frozen.values())
  const end = Math.max(...frozen.values()) + ms
  const wasted = new Set<string>()
  const setUp = new Map<string, number>()
  const landed = (who: Player | null, target: Player | null, name: string, at: number) => {
    if (!who || !target || who.name === caster.name || who.friendly !== caster.friendly) return
    const since = frozen.get(target.name)
    if (since == null || !dropSkill(who, name)) return
    const thaw = since + ms
    if (at > since && at < thaw - THAW_SLACK_MS) wasted.add(who.name)
    else if (at >= thaw - THAW_SLACK_MS && at <= thaw + FREEZE_SET_UP_MS) setUp.set(who.name, Math.min(setUp.get(who.name) ?? at, at))
  }
  const player = (e: unknown) => ((e as { kind?: string } | null)?.kind === 'player' ? (e as { player: Player }).player : null)
  for (const h of between(world.hits, t, end + FREEZE_SET_UP_MS))
    if (h.change < 0 && h.spellInfo) landed(player(h.causerEntity), player(h.targetEntity), h.spellInfo.name, h.t)
  for (const c of between(world.casts, t, end + FREEZE_SET_UP_MS))
    if (c.kind === 'hit' && c.spellInfo) landed(player(c.casterEntity), player(c.targetEntity), c.spellInfo.name, c.t)
  let theirDamage = 0
  for (const h of between(world.hits, t - DEFENSE_LOOKBACK_MS, t - 1)) {
    const by = player(h.causerEntity)
    const on = player(h.targetEntity)
    if (h.change < 0 && by && on && frozen.has(by.name) && on.friendly === caster.friendly) theirDamage -= h.change
  }
  return { spell, t, end, frozen, wasted, setUp, theirDamage }
}
